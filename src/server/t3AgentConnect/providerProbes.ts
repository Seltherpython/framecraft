import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AgentProviderId,
  ProviderAuthInfo,
  ProviderConnectivitySettings,
  ProviderProbeSnapshot
} from './contracts.js';
import type { ProviderCredentialStore } from './credentialStore.js';
import { isAgentMcpConfigured } from './mcpWiring.js';
import { expandTilde } from './providerSettingsStore.js';

const DEFAULT_PROBE_TIMEOUT_MS = 4_500;
const MAX_PROBE_OUTPUT_BYTES = 2 * 1024 * 1024;
const ANSI_RE = /\x1B\[[0-?]*[ -/]*[@-~]/g;

export interface ProbeCommandResult {
  stdout: string;
  stderr: string;
  code: number | null;
  timedOut: boolean;
  notFound: boolean;
}

/**
 * Probe environment adapted from T3 Code's `providerProbeEnvironment` (prevents mise auto-downloads).
 */
export function providerProbeEnvironment(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...env, MISE_OFFLINE: '1', NO_COLOR: '1' };
}

export function stripAnsi(value: string): string {
  return value.replace(ANSI_RE, '');
}

/**
 * Generic CLI semver parser adapted from T3 Code's `parseGenericCliVersion`.
 */
export function parseGenericCliVersion(output: string): string | null {
  const clean = stripAnsi(output);
  const match = clean.match(/(?:^|\s)v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)(?=\s|$)/u);
  return match?.[1] ?? null;
}

/**
 * Bounded command collector with SIGTERM -> SIGKILL timeout escalation (T3 Code `spawnAndCollect`).
 */
export function spawnAndCollect(
  command: string,
  args: string[],
  opts?: { timeoutMs?: number; env?: NodeJS.ProcessEnv; cwd?: string }
): Promise<ProbeCommandResult> {
  const timeoutMs = opts?.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;

    const finish = (res: ProbeCommandResult) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    let proc;
    try {
      proc = spawn(command, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: process.platform === 'win32',
        cwd: opts?.cwd,
        env: opts?.env ?? providerProbeEnvironment()
      });
    } catch {
      finish({ stdout: '', stderr: 'ENOENT', code: null, timedOut: false, notFound: true });
      return;
    }

    const killTimer = setTimeout(() => {
      timedOut = true;
      try {
        proc.kill('SIGTERM');
      } catch {
        // ignore
      }
      setTimeout(() => {
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
      }, 1000).unref();
    }, timeoutMs);
    killTimer.unref();

    proc.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_PROBE_OUTPUT_BYTES) {
        stdout += chunk.toString('utf8');
      }
    });
    proc.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_PROBE_OUTPUT_BYTES) {
        stderr += chunk.toString('utf8');
      }
    });

    proc.on('error', (err: NodeJS.ErrnoException) => {
      clearTimeout(killTimer);
      finish({
        stdout,
        stderr: err.message,
        code: null,
        timedOut,
        notFound: err.code === 'ENOENT'
      });
    });

    proc.on('close', (code) => {
      clearTimeout(killTimer);
      const isWinNotFound =
        process.platform === 'win32' &&
        (code === 9009 || /is not recognized as an internal or external command/i.test(stderr));
      finish({
        stdout,
        stderr,
        code,
        timedOut,
        notFound: isWinNotFound
      });
    });
  });
}

/**
 * Resolves a CLI binary:
 * 1) Explicit T3 Code `binaryPath` override (from Connectivity Settings),
 * 2) Private sandbox (`~/.framecraft/agents/<id>/node_modules/.bin`),
 * 3) System `$PATH`.
 */
export function resolveProviderBinary(
  agentsRoot: string,
  agentId: AgentProviderId,
  binaryNames: string[],
  binaryPathOverride?: string
): string | null {
  const override = binaryPathOverride ? expandTilde(binaryPathOverride) : '';
  if (override) {
    if (fs.existsSync(override)) return override;
    // Allow bare command name in override (e.g. "codex-beta")
    const checker = process.platform === 'win32' ? 'where' : 'which';
    try {
      const out = execFileSync(checker, [override], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 2000
      });
      const first = out.split(/\r?\n/)[0]?.trim();
      if (first) return first;
    } catch {
      return null;
    }
    return null;
  }

  const sandboxBinDir = path.join(agentsRoot, agentId, 'node_modules', '.bin');
  for (const binName of binaryNames) {
    const candidates =
      process.platform === 'win32'
        ? [path.join(sandboxBinDir, `${binName}.cmd`), path.join(sandboxBinDir, binName)]
        : [path.join(sandboxBinDir, binName)];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
  }

  const checker = process.platform === 'win32' ? 'where' : 'which';
  for (const binName of binaryNames) {
    try {
      const out = execFileSync(checker, [binName], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 2000
      });
      const first = out.split(/\r?\n/)[0]?.trim();
      if (first) return first;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

/**
 * T3 Code Codex plan label mapper (`codexPlanLabel`).
 */
export function codexPlanLabel(planType: string | null | undefined): string {
  switch (planType) {
    case 'free':
      return 'ChatGPT Free Subscription';
    case 'go':
      return 'ChatGPT Go Subscription';
    case 'plus':
      return 'ChatGPT Plus Subscription';
    case 'pro':
      return 'ChatGPT Pro Subscription';
    case 'team':
    case 'business':
      return 'ChatGPT Business Subscription';
    case 'enterprise':
      return 'ChatGPT Enterprise Subscription';
    case 'edu':
      return 'ChatGPT Edu Subscription';
    default:
      return 'ChatGPT Subscription';
  }
}

/**
 * Lightweight Codex `app-server` JSON-RPC handshake probe adapted from T3 Code's `CodexProvider.ts`.
 * Sends `initialize` -> `account/read` -> `model/list` over stdio NDJSON.
 */
async function probeCodexAppServer(binaryPath: string): Promise<{
  auth?: ProviderAuthInfo;
  models?: string[];
  version?: string;
} | null> {
  return new Promise((resolve) => {
    let proc: ReturnType<typeof spawn> | undefined;
    let settled = false;
    const done = (val: { auth?: ProviderAuthInfo; models?: string[]; version?: string } | null) => {
      if (settled) return;
      settled = true;
      try {
        proc?.kill('SIGTERM');
      } catch {
        // ignore
      }
      resolve(val);
    };

    try {
      proc = spawn(binaryPath, ['app-server'], {
        stdio: ['pipe', 'pipe', 'ignore'],
        shell: process.platform === 'win32',
        env: providerProbeEnvironment()
      });
    } catch {
      resolve(null);
      return;
    }

    const timer = setTimeout(() => done(null), 6_000);
    timer.unref();

    let buf = '';
    const result: { auth?: ProviderAuthInfo; models?: string[]; version?: string } = {};
    let gotAccount = false;
    let gotModels = false;

    const sendReq = (id: number, method: string, params: Record<string, unknown>) => {
      proc.stdin?.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    };

    proc.stdout?.on('data', (chunk: Buffer) => {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('{')) continue;
        try {
          const msg = JSON.parse(trimmed) as { id?: number; result?: Record<string, unknown> };
          if (msg.id === 1 && msg.result) {
            const info = msg.result.serverInfo as { version?: string } | undefined;
            if (info?.version) result.version = info.version;
            sendReq(2, 'account/read', {});
            sendReq(3, 'model/list', {});
          } else if (msg.id === 2) {
            gotAccount = true;
            const acc = msg.result?.account as
              | { type?: string; email?: string; planType?: string }
              | null
              | undefined;
            if (acc) {
              result.auth = {
                status: 'authenticated',
                type: acc.type ?? 'chatgpt',
                label:
                  acc.type === 'apiKey'
                    ? 'OpenAI API Key'
                    : codexPlanLabel(acc.planType),
                ...(acc.email ? { email: acc.email } : {})
              };
            } else if (msg.result?.requiresOpenaiAuth === true) {
              result.auth = { status: 'unauthenticated' };
            }
          } else if (msg.id === 3) {
            gotModels = true;
            const data = (msg.result?.data ?? msg.result?.models) as Array<{ id?: string; slug?: string }> | undefined;
            if (Array.isArray(data)) {
              const slugs = data.map((m) => m.id ?? m.slug).filter((x): x is string => Boolean(x));
              if (slugs.length > 0) result.models = slugs;
            }
          }
          if (gotAccount && gotModels) {
            clearTimeout(timer);
            done(result);
          }
        } catch {
          // Ignore non-JSON lines
        }
      }
    });

    proc.on('error', () => {
      clearTimeout(timer);
      done(null);
    });
    proc.on('close', () => {
      clearTimeout(timer);
      done(gotAccount || gotModels ? result : null);
    });

    sendReq(1, 'initialize', {
      clientInfo: { name: 'framecraft', version: '0.1.0' }
    });
  });
}

function readJsonFileSafe(filePath: string): Record<string, unknown> | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function probeProvider(opts: {
  agentId: AgentProviderId;
  agentsRoot: string;
  credentialStore: ProviderCredentialStore;
  defaultModels: string[];
  binaryCandidates: string[];
  busConnectedAgentName?: string;
  settings?: ProviderConnectivitySettings;
  providerEnv?: NodeJS.ProcessEnv;
}): Promise<ProviderProbeSnapshot> {
  const t0 = Date.now();
  const checkedAt = new Date().toISOString();
  const customModels = opts.settings?.customModels ?? [];
  const mergedDefaultModels = Array.from(new Set([...customModels, ...opts.defaultModels]));
  const probeEnv = providerProbeEnvironment(opts.providerEnv ?? process.env);
  const binaryPath = resolveProviderBinary(
    opts.agentsRoot,
    opts.agentId,
    opts.binaryCandidates,
    opts.settings?.binaryPath
  );
  const mcpConfigured = isAgentMcpConfigured(opts.agentId);
  const storedCreds = opts.credentialStore.readCredentials(opts.agentId);
  const storedMeta = opts.credentialStore.readMetadata(opts.agentId);

  // Version probe if binary exists
  let version: string | null = null;
  if (binaryPath) {
    const ver = await spawnAndCollect(binaryPath, ['--version'], {
      timeoutMs: 4_000,
      env: probeEnv
    });
    if (ver.code === 0) {
      version = parseGenericCliVersion(ver.stdout || ver.stderr);
    }
  }

  // ── CODEX PROBE (T3 Code CodexChatGptAuth + CodexProvider app-server) ──
  if (opts.agentId === 'codex') {
    let auth: ProviderAuthInfo = { status: 'unauthenticated' };
    let models = mergedDefaultModels;

    if (storedCreds && storedCreds.accessToken && storedCreds.expiresAt > Date.now() - 60_000) {
      auth = {
        status: 'authenticated',
        type: 'chatgpt-oauth',
        label: storedCreds.planLabel ?? 'ChatGPT OAuth (PKCE)',
        ...(storedCreds.email ? { email: storedCreds.email } : {})
      };
    }

    if (binaryPath) {
      const appProbe = await probeCodexAppServer(binaryPath);
      if (appProbe?.version && !version) version = appProbe.version;
      if (appProbe?.models && appProbe.models.length > 0) {
        models = Array.from(new Set([...customModels, ...appProbe.models]));
      }
      if (appProbe?.auth && auth.status !== 'authenticated') {
        auth = appProbe.auth;
      }
    }

    if (auth.status !== 'authenticated') {
      const codexHome = probeEnv.CODEX_HOME || path.join(os.homedir(), '.codex');
      const authJson = readJsonFileSafe(path.join(codexHome, 'auth.json'));
      if (authJson && (authJson.tokens || authJson.OPENAI_API_KEY)) {
        auth = {
          status: 'authenticated',
          type: authJson.tokens ? 'chatgpt' : 'apiKey',
          label: authJson.tokens ? 'Codex CLI Session' : 'OpenAI API Key'
        };
      }
    }

    const ready = auth.status === 'authenticated';
    return {
      providerId: 'codex',
      installed: Boolean(binaryPath),
      binaryPath,
      version,
      status: ready ? 'ready' : binaryPath ? 'warning' : 'warning',
      auth,
      models,
      checkedAt,
      mcpConfigured,
      latencyMs: Date.now() - t0,
      message: ready
        ? `Authenticated${auth.email ? ` as ${auth.email}` : ''}${version ? ` · codex ${version}` : ''}`
        : binaryPath
          ? 'Codex CLI installed — sign in with ChatGPT OAuth or Codex CLI login.'
          : 'Not installed — click Connect to sign in with ChatGPT OAuth or auto-install @openai/codex.'
    };
  }

  // ── CLAUDE CODE PROBE (T3 Code ClaudeProvider) ──
  if (opts.agentId === 'claude') {
    let auth: ProviderAuthInfo = { status: 'unauthenticated' };
    if (binaryPath) {
      const statusProbe = await spawnAndCollect(binaryPath, ['auth', 'status', '--json'], {
        timeoutMs: 5_000
      });
      if (statusProbe.code === 0) {
        try {
          const parsed = JSON.parse(stripAnsi(statusProbe.stdout).trim()) as {
            loggedIn?: boolean;
            authMethod?: string;
            email?: string;
            subscriptionType?: string;
          };
          if (parsed.loggedIn) {
            auth = {
              status: 'authenticated',
              type: parsed.authMethod ?? 'claude-oauth',
              label: parsed.subscriptionType
                ? `Claude ${parsed.subscriptionType}`
                : 'Claude Code Account',
              ...(parsed.email ? { email: parsed.email } : {})
            };
          }
        } catch {
          // Fallback to credential file check
        }
      }
    }

    if (auth.status !== 'authenticated') {
      const claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
      const creds = readJsonFileSafe(path.join(claudeDir, '.credentials.json'));
      if (creds && Object.keys(creds).length > 0) {
        auth = { status: 'authenticated', type: 'claude-oauth', label: 'Claude Code Local Session' };
      } else if (process.env.ANTHROPIC_API_KEY) {
        auth = { status: 'authenticated', type: 'apiKey', label: 'Anthropic Environment Key' };
      }
    }

    const ready = Boolean(binaryPath) && auth.status === 'authenticated';
    return {
      providerId: 'claude',
      installed: Boolean(binaryPath),
      binaryPath,
      version,
      status: ready ? 'ready' : 'warning',
      auth,
      models: mergedDefaultModels,
      checkedAt,
      mcpConfigured,
      latencyMs: Date.now() - t0,
      message: ready
        ? `Authenticated${auth.email ? ` as ${auth.email}` : ''}${version ? ` · v${version}` : ''}`
        : binaryPath
          ? 'Claude CLI detected — click Connect to sign in with `claude auth login`.'
          : 'Not installed — click Connect to auto-install @anthropic-ai/claude-code & sign in.'
    };
  }

  // ── OPENCODE PROBE (T3 Code provider-opencode/status.ts) ──
  if (opts.agentId === 'opencode') {
    let auth: ProviderAuthInfo = { status: 'unauthenticated' };
    let models = mergedDefaultModels;

    const xdgData = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
    const authJson = readJsonFileSafe(path.join(xdgData, 'opencode', 'auth.json'));
    if (authJson && Object.keys(authJson).length > 0) {
      const providers = Object.keys(authJson);
      auth = {
        status: 'authenticated',
        type: 'opencode-auth',
        label: `OpenCode (${providers.slice(0, 2).join(', ')})`
      };
    }

    if (binaryPath) {
      const mRes = await spawnAndCollect(binaryPath, ['models'], { timeoutMs: 4_500 });
      if (mRes.code === 0) {
        const discovered = stripAnsi(mRes.stdout)
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.includes('/') && !l.startsWith('#'))
          .slice(0, 20);
        if (discovered.length > 0) models = discovered;
      }
    }

    const ready = Boolean(binaryPath) && (auth.status === 'authenticated' || storedMeta.connected === true);
    return {
      providerId: 'opencode',
      installed: Boolean(binaryPath),
      binaryPath,
      version,
      status: ready ? 'ready' : 'warning',
      auth,
      models,
      checkedAt,
      mcpConfigured,
      latencyMs: Date.now() - t0,
      message: ready
        ? `OpenCode ready${version ? ` · v${version}` : ''}`
        : binaryPath
          ? 'OpenCode CLI installed — click Connect to run `opencode auth login`.'
          : 'Not installed — click Connect to auto-install opencode-ai & configure provider.'
    };
  }

  // ── ANTIGRAVITY PROBE (T3 Code AntigravityProvider) ──
  if (opts.agentId === 'antigravity') {
    const geminiHome = process.env.GEMINI_HOME || path.join(os.homedir(), '.gemini');
    const hasAgyAuth =
      fs.existsSync(path.join(geminiHome, 'antigravity', 'oauth_creds.json')) ||
      fs.existsSync(path.join(geminiHome, 'oauth_creds.json'));

    const auth: ProviderAuthInfo = hasAgyAuth
      ? { status: 'authenticated', type: 'oauth-personal', label: 'Google Antigravity Account' }
      : storedMeta.connected
        ? { status: 'authenticated', type: 'mcp-bridge', label: 'Antigravity Local MCP Bridge' }
        : { status: 'unauthenticated' };

    const ready = auth.status === 'authenticated';
    return {
      providerId: 'antigravity',
      installed: Boolean(binaryPath) || fs.existsSync(path.join(geminiHome, 'antigravity')),
      binaryPath,
      version,
      status: ready ? 'ready' : 'warning',
      auth,
      models: mergedDefaultModels,
      checkedAt,
      mcpConfigured,
      latencyMs: Date.now() - t0,
      message: ready
        ? `Antigravity linked${mcpConfigured ? ' · MCP configured' : ''}`
        : binaryPath
          ? 'Antigravity CLI detected — click Connect to sign in & wire local MCP.'
          : 'Click Connect to register framecraft SKILL.md & MCP bridge for Antigravity.'
    };
  }

  // ── CURSOR PROBE (T3 Code provider-cursor/status.ts) ──
  if (opts.agentId === 'cursor') {
    const cursorDir = path.join(os.homedir(), '.cursor');
    const cliCfg = readJsonFileSafe(path.join(cursorDir, 'cli-config.json'));
    const hasKey = Boolean(process.env.CURSOR_API_KEY);
    const hasAuth = hasKey || Boolean(cliCfg?.auth || cliCfg?.accessToken);

    const auth: ProviderAuthInfo = hasAuth
      ? {
          status: 'authenticated',
          type: hasKey ? 'api-key' : 'browser',
          label: hasKey ? 'Cursor API Key' : 'Cursor Account'
        }
      : storedMeta.connected
        ? { status: 'authenticated', type: 'mcp-bridge', label: 'Cursor Local MCP Bridge' }
        : { status: 'unauthenticated' };

    const ready = auth.status === 'authenticated';
    return {
      providerId: 'cursor',
      installed: Boolean(binaryPath) || fs.existsSync(cursorDir),
      binaryPath,
      version,
      status: ready ? 'ready' : 'warning',
      auth,
      models: mergedDefaultModels,
      checkedAt,
      mcpConfigured,
      latencyMs: Date.now() - t0,
      message: ready
        ? `Cursor connected${mcpConfigured ? ' · ~/.cursor/mcp.json wired' : ''}`
        : 'Click Connect to wire ~/.cursor/mcp.json & install framecraft SKILL.md.'
    };
  }

  // ── ARENA CLOUD SANDBOX PROBE ──
  const activeArena =
    Boolean(opts.busConnectedAgentName?.toLowerCase().includes('arena')) ||
    Boolean(storedMeta.connected && storedMeta.tunnelUrl);
  return {
    providerId: 'arena',
    installed: Boolean(binaryPath),
    binaryPath,
    version,
    status: activeArena ? 'ready' : 'warning',
    auth: activeArena
      ? {
          status: 'authenticated',
          type: 'tunnel-mcp',
          label: 'Arena Tunnel MCP',
          ...(storedMeta.tunnelUrl ? { endpoint: storedMeta.tunnelUrl } : {})
        }
      : { status: 'unauthenticated' },
    models: mergedDefaultModels,
    checkedAt,
    mcpConfigured: activeArena,
    latencyMs: Date.now() - t0,
    message: activeArena
      ? `Arena bridge active${storedMeta.tunnelUrl ? ` · ${storedMeta.tunnelUrl}` : ''}`
      : 'Connect Arena cloud agents by supplying a public loopback tunnel URL for /mcp.'
  };
}

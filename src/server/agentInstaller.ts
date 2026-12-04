import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { getDataDir } from './config.js';
import type { CommandBus } from './commandBus.js';

export type AgentConnectionState =
  | 'not_installed'
  | 'installed'
  | 'installing'
  | 'authenticating'
  | 'connected'
  | 'error';

export interface AgentCardState {
  id: 'codex' | 'claude' | 'opencode' | 'antigravity' | 'cursor' | 'arena';
  name: string;
  tagline: string;
  npmPackage?: string;
  binaryName: string;
  status: AgentConnectionState;
  statusDetail: string;
  authUrl?: string;
  needsCodeInput?: boolean;
  selectedModel: string;
  models: string[];
}

interface RegistryEntry {
  id: AgentCardState['id'];
  name: string;
  tagline: string;
  npmPackage?: string;
  binaryName: string;
  loginArgs?: string[];
  models: string[];
}

const REGISTRY: RegistryEntry[] = [
  {
    id: 'codex',
    name: 'OpenAI Codex',
    tagline: 'Auto-installs @openai/codex in private sandbox & signs in with ChatGPT/OpenAI OAuth.',
    npmPackage: '@openai/codex',
    binaryName: 'codex',
    loginArgs: ['login'],
    models: ['gpt-5', 'o3', 'o4-mini', 'codex-mini-latest']
  },
  {
    id: 'claude',
    name: 'Claude Code',
    tagline: 'Auto-installs @anthropic-ai/claude-code in private sandbox & signs in via browser OAuth.',
    npmPackage: '@anthropic-ai/claude-code',
    binaryName: 'claude',
    loginArgs: ['login'],
    models: ['claude-sonnet-4-20250514', 'claude-opus-4-20250514', 'claude-3-5-haiku-latest']
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    tagline: 'Auto-installs opencode-ai in private sandbox with multi-provider account login.',
    npmPackage: 'opencode-ai',
    binaryName: 'opencode',
    loginArgs: ['auth', 'login'],
    models: ['Provider Default', 'Claude Sonnet', 'GPT-5', 'Gemini Pro']
  },
  {
    id: 'antigravity',
    name: 'Antigravity (AG)',
    tagline: 'One-click local skill & MCP bridge for your signed-in Antigravity workspace.',
    binaryName: 'agy',
    models: ['Gemini Pro', 'Gemini Flash', 'Claude Sonnet (via AG)', 'Any AG Model']
  },
  {
    id: 'cursor',
    name: 'Cursor',
    tagline: 'One-click local MCP & skill setup for your signed-in Cursor editor.',
    binaryName: 'cursor',
    models: ['Cursor Auto', 'Claude Sonnet', 'GPT-5', 'Gemini Pro']
  },
  {
    id: 'arena',
    name: 'Arena (Cloud Sandbox)',
    tagline: 'Connects Arena cloud agents to your local studio through a loopback tunnel.',
    binaryName: 'cloudflared',
    models: ['Any Arena Agent Model']
  }
];

interface PersistedAgentRecord {
  connected?: boolean;
  selectedModel?: string;
}

const ANSI_RE = /\x1B\[[0-?]*[ -/]*[@-~]/g;
const URL_RE = /https:\/\/[^\s"'<>)\]]+/gi;

function stripAnsi(s: string): string {
  return s.replace(ANSI_RE, '');
}

function openExternalBrowser(url: string): void {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    // UI also displays clickable authUrl button as backup
  }
}

export class AgentInstallerService {
  private agentsRoot: string;
  private statePath: string;
  private persisted: Record<string, PersistedAgentRecord> = {};
  private liveState = new Map<string, Partial<AgentCardState>>();
  private authProcs = new Map<string, ChildProcess>();

  constructor(
    private bus: CommandBus,
    private installSkillFn: (agentId: string) => void
  ) {
    this.agentsRoot = path.join(getDataDir(), 'agents');
    fs.mkdirSync(this.agentsRoot, { recursive: true });
    this.statePath = path.join(this.agentsRoot, 'state.json');
    this.loadPersisted();
    this.ensureBrowserCaptureHelper();
  }

  private loadPersisted(): void {
    if (fs.existsSync(this.statePath)) {
      try {
        this.persisted = JSON.parse(fs.readFileSync(this.statePath, 'utf8'));
      } catch {
        this.persisted = {};
      }
    }
  }

  private savePersisted(): void {
    fs.writeFileSync(this.statePath, JSON.stringify(this.persisted, null, 2), { mode: 0o600 });
  }

  private ensureBrowserCaptureHelper(): string {
    const scriptPath = path.join(this.agentsRoot, 'capture-browser.mjs');
    const code = `#!/usr/bin/env node
const url = process.argv[2];
if (url) {
  process.stdout.write("__FRAMECRAFT_AUTH_URL__:" + url + "\\n");
}
`;
    fs.writeFileSync(scriptPath, code, 'utf8');
    return scriptPath;
  }

  getSandboxDir(agentId: string): string {
    const dir = path.join(this.agentsRoot, agentId);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  /**
   * Checks private sandbox `<DATA_DIR>/agents/<id>/node_modules/.bin/<bin>` first,
   * then falls back to global system `$PATH`.
   */
  resolveBinaryPath(agentId: string): string | null {
    const entry = REGISTRY.find((r) => r.id === agentId);
    if (!entry) return null;

    const sandboxBinDir = path.join(this.agentsRoot, agentId, 'node_modules', '.bin');
    const candidates =
      process.platform === 'win32'
        ? [path.join(sandboxBinDir, `${entry.binaryName}.cmd`), path.join(sandboxBinDir, entry.binaryName)]
        : [path.join(sandboxBinDir, entry.binaryName)];

    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }

    try {
      const checker = process.platform === 'win32' ? 'where' : 'which';
      const out = execFileSync(checker, [entry.binaryName], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 2000
      });
      const first = out.split(/\r?\n/)[0]?.trim();
      if (first) return first;
    } catch {
      // Not installed globally either
    }
    return null;
  }

  listAgentCards(): AgentCardState[] {
    return REGISTRY.map((entry) => {
      const bin = this.resolveBinaryPath(entry.id);
      const saved = this.persisted[entry.id] ?? {};
      const live = this.liveState.get(entry.id) ?? {};

      let baseStatus: AgentConnectionState = bin ? 'installed' : 'not_installed';
      let baseDetail = bin ? 'Runtime ready — click Connect to sign in' : entry.npmPackage ? 'Not installed — 1-click auto-install ready' : 'Click Connect to configure local bridge';

      if (saved.connected && (bin || !entry.npmPackage)) {
        baseStatus = 'connected';
        baseDetail = 'Connected & ready inside studio';
      }

      return {
        id: entry.id,
        name: entry.name,
        tagline: entry.tagline,
        npmPackage: entry.npmPackage,
        binaryName: entry.binaryName,
        status: live.status ?? baseStatus,
        statusDetail: live.statusDetail ?? baseDetail,
        authUrl: live.authUrl,
        needsCodeInput: live.needsCodeInput,
        selectedModel: saved.selectedModel ?? entry.models[0],
        models: entry.models
      };
    });
  }

  private updateLive(agentId: string, patch: Partial<AgentCardState>): void {
    const prev = this.liveState.get(agentId) ?? {};
    this.liveState.set(agentId, { ...prev, ...patch });
    this.bus.emit({
      actor: 'system',
      action: 'agent_cards_updated',
      payload: { cards: this.listAgentCards() }
    });
  }

  setModel(agentId: string, modelName: string): AgentCardState[] {
    const entry = REGISTRY.find((r) => r.id === agentId);
    if (!entry) return this.listAgentCards();
    this.persisted[agentId] = {
      ...this.persisted[agentId],
      selectedModel: modelName
    };
    this.savePersisted();
    if (this.persisted[agentId]?.connected) {
      this.bus.markAgentActivity({ agentName: entry.name, modelName });
    }
    const cards = this.listAgentCards();
    this.bus.emit({ actor: 'user', action: 'agent_cards_updated', payload: { cards } });
    return cards;
  }

  /**
   * T3-Code Zero-Setup Connect Flow:
   * 1. Silently installs npm package into `~/.framecraft/agents/<id>` if missing.
   * 2. Spawns headless OAuth login (`codex login`, `claude login`, etc.), intercepts
   *    the browser auth URL, opens the user's browser automatically, and transitions
   *    to `connected` once authentication completes.
   */
  async connectAgent(agentId: string): Promise<AgentCardState[]> {
    const entry = REGISTRY.find((r) => r.id === agentId);
    if (!entry) throw new Error(`Unknown agent: ${agentId}`);

    // Local IDE / MCP-native agents connect immediately + install skill
    if (!entry.npmPackage) {
      this.installSkillFn(entry.id);
      this.persisted[entry.id] = {
        ...this.persisted[entry.id],
        connected: true,
        selectedModel: this.persisted[entry.id]?.selectedModel ?? entry.models[0]
      };
      this.savePersisted();
      this.liveState.delete(entry.id);
      this.bus.markAgentActivity({
        agentName: entry.name,
        modelName: this.persisted[entry.id].selectedModel
      });
      const cards = this.listAgentCards();
      this.bus.emit({ actor: 'system', action: 'agent_cards_updated', payload: { cards } });
      return cards;
    }

    // Kick off async silent install -> headless OAuth pipeline
    void this.runInstallAndAuthPipeline(entry);
    return this.listAgentCards();
  }

  private async runInstallAndAuthPipeline(entry: RegistryEntry): Promise<void> {
    try {
      let binPath = this.resolveBinaryPath(entry.id);

      // Step 1: Silent npm install into private sandbox if not present
      if (!binPath && entry.npmPackage) {
        const sandboxDir = this.getSandboxDir(entry.id);
        this.updateLive(entry.id, {
          status: 'installing',
          statusDetail: `Installing ${entry.name} runtime into private sandbox...`,
          authUrl: undefined,
          needsCodeInput: false
        });

        await new Promise<void>((resolve, reject) => {
          const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
          const proc = spawn(
            npmCmd,
            ['install', `${entry.npmPackage}@latest`, '--prefix', sandboxDir, '--no-audit', '--no-fund'],
            {
              stdio: ['ignore', 'pipe', 'pipe'],
              shell: process.platform === 'win32'
            }
          );
          let errOut = '';
          proc.stderr?.on('data', (d: Buffer) => {
            errOut += stripAnsi(d.toString('utf8'));
          });
          proc.on('error', reject);
          proc.on('close', (code) => {
            if (code === 0) resolve();
            else reject(new Error(errOut.trim() || `npm install exited with code ${code}`));
          });
        });

        binPath = this.resolveBinaryPath(entry.id);
        if (!binPath) {
          throw new Error(`Installed ${entry.npmPackage}, but binary "${entry.binaryName}" was not found.`);
        }
      }

      // Install the framecraft SKILL.md for this agent
      this.installSkillFn(entry.id);

      // Step 2: Headless OAuth Sign-In Interception
      if (!binPath || !entry.loginArgs) return;

      this.updateLive(entry.id, {
        status: 'authenticating',
        statusDetail: `Waiting for ${entry.name} browser sign-in...`,
        needsCodeInput: true
      });

      const existingProc = this.authProcs.get(entry.id);
      if (existingProc) existingProc.kill();

      const helperScript = this.ensureBrowserCaptureHelper();
      const authProc = spawn(binPath, entry.loginArgs, {
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: process.platform === 'win32',
        env: {
          ...process.env,
          BROWSER: `node "${helperScript}"`
        }
      });
      this.authProcs.set(entry.id, authProc);

      let openedBrowser = false;
      const inspectOutput = (raw: string) => {
        const clean = stripAnsi(raw);

        // Check custom BROWSER helper marker first, then general URL regex
        const markerMatch = clean.match(/__FRAMECRAFT_AUTH_URL__:(https:\/\/\S+)/);
        const urlMatch = markerMatch ? [markerMatch[1]] : clean.match(URL_RE);
        if (urlMatch && urlMatch[0]) {
          const url = urlMatch[0];
          this.updateLive(entry.id, {
            status: 'authenticating',
            statusDetail: 'Complete sign-in in your browser (or paste verification code below)',
            authUrl: url,
            needsCodeInput: true
          });
          if (!openedBrowser) {
            openedBrowser = true;
            openExternalBrowser(url);
          }
        }

        if (/login successful|successfully logged in|authenticated|logged in as/i.test(clean)) {
          this.markConnected(entry);
        }
      };

      authProc.stdout?.on('data', (d: Buffer) => inspectOutput(d.toString('utf8')));
      authProc.stderr?.on('data', (d: Buffer) => inspectOutput(d.toString('utf8')));

      authProc.on('close', (code) => {
        this.authProcs.delete(entry.id);
        if (code === 0 || this.persisted[entry.id]?.connected) {
          this.markConnected(entry);
        } else {
          const cur = this.liveState.get(entry.id);
          if (cur?.status !== 'connected') {
            this.updateLive(entry.id, {
              status: 'installed',
              statusDetail: 'Sign-in closed before completion. Click Connect to retry.',
              needsCodeInput: false
            });
          }
        }
      });
    } catch (err) {
      this.updateLive(entry.id, {
        status: 'error',
        statusDetail: err instanceof Error ? err.message : String(err),
        needsCodeInput: false
      });
    }
  }

  private markConnected(entry: RegistryEntry): void {
    const model = this.persisted[entry.id]?.selectedModel ?? entry.models[0];
    this.persisted[entry.id] = {
      connected: true,
      selectedModel: model
    };
    this.savePersisted();
    this.liveState.set(entry.id, {
      status: 'connected',
      statusDetail: 'Connected & authenticated',
      authUrl: undefined,
      needsCodeInput: false
    });
    this.bus.markAgentActivity({ agentName: entry.name, modelName: model });
    this.bus.emit({
      actor: 'system',
      action: 'agent_cards_updated',
      payload: { cards: this.listAgentCards() }
    });
  }

  sendAuthInput(agentId: string, input: string): boolean {
    const proc = this.authProcs.get(agentId);
    if (!proc || !proc.stdin) return false;
    proc.stdin.write(`${input}\r\n`);
    return true;
  }

  disconnectAgent(agentId: string): AgentCardState[] {
    const proc = this.authProcs.get(agentId);
    if (proc) {
      proc.kill();
      this.authProcs.delete(agentId);
    }
    this.persisted[agentId] = {
      ...this.persisted[agentId],
      connected: false
    };
    this.savePersisted();
    this.liveState.delete(agentId);
    const cards = this.listAgentCards();
    this.bus.emit({ actor: 'user', action: 'agent_cards_updated', payload: { cards } });
    return cards;
  }
}

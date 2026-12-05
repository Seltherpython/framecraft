import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getDataDir } from '../config.js';
import type { CommandBus } from '../commandBus.js';
import {
  forwardLoopbackCallback,
  validateOAuthCallbackUrl
} from './callbackPage.js';
import {
  revokeCodexChatGptCredentials,
  startCodexChatGptOAuthFlow,
  type ActiveCodexOAuthSession
} from './codexOAuthFlow.js';
import type {
  AgentCardState,
  AgentConnectionState,
  AgentProviderId,
  ConnectionDiagnosis,
  ConnectionDiagnosisHop,
  ConnectivitySettingsBundle,
  GlobalConnectivitySettings,
  ProviderAuthInteraction,
  ProviderAuthMethod,
  ProviderAuthResponse,
  ProviderAuthState,
  ProviderConnectivitySettings,
  ProviderProbeSnapshot
} from './contracts.js';
import { ProviderCredentialStore } from './credentialStore.js';
import { ProviderSettingsStore } from './providerSettingsStore.js';
import { isAgentMcpConfigured, wireAgentMcpConfig } from './mcpWiring.js';
import { probeProvider, resolveProviderBinary, stripAnsi } from './providerProbes.js';

const AUTH_TIMEOUT_MS = 300_000;
const MAX_TERMINAL_OUTPUT = 16_000;
const URL_RE = /https?:\/\/[^\s"'<>)\]]+/gi;
const DEVICE_CODE_RE = /\b([A-Z0-9]{4}-[A-Z0-9]{4,5})\b/;
const ANTIGRAVITY_PREFIX = 'Open the following link to authenticate the ACP server: ';

interface ProviderDefinition {
  id: AgentProviderId;
  name: string;
  tagline: string;
  npmPackage?: string;
  binaryName: string;
  binaryCandidates: string[];
  models: string[];
  methods: ProviderAuthMethod[];
}

export const PROVIDER_CATALOG: ProviderDefinition[] = [
  {
    id: 'codex',
    name: 'OpenAI Codex',
    tagline: 'ChatGPT OAuth (PKCE) & local @openai/codex CLI with app-server discovery and MCP wiring.',
    npmPackage: '@openai/codex',
    binaryName: 'codex',
    binaryCandidates: ['codex'],
    models: ['gpt-5', 'gpt-5-codex', 'o3', 'o4-mini', 'codex-mini-latest'],
    methods: [
      {
        id: 'chatgpt-oauth',
        name: 'Sign in with ChatGPT (Browser OAuth)',
        description: 'T3 Code PKCE S256 OAuth flow with local callback & manual redirect paste.',
        type: 'agent'
      },
      {
        id: 'codex-cli-login',
        name: 'Codex CLI Login (Auto-Install)',
        description: 'Installs @openai/codex into private sandbox and runs `codex login`.',
        type: 'terminal'
      },
      {
        id: 'verify-local',
        name: 'Use Existing Local Codex Session',
        description: 'Probes `codex app-server` & `~/.codex/auth.json` and wires framecraft MCP.',
        type: 'agent'
      }
    ]
  },
  {
    id: 'claude',
    name: 'Claude Code',
    tagline: 'Connects your local Claude CLI account, probes subscription status, and wires ~/.claude.json MCP.',
    npmPackage: '@anthropic-ai/claude-code',
    binaryName: 'claude',
    binaryCandidates: ['claude'],
    models: ['claude-sonnet-4-20250514', 'claude-opus-4-20250514', 'claude-3-5-haiku-latest'],
    methods: [
      {
        id: 'claude-auth-login',
        name: 'Claude Code Browser Login',
        description: 'Auto-installs @anthropic-ai/claude-code if needed and runs claude auth login.',
        type: 'terminal'
      },
      {
        id: 'verify-local',
        name: 'Use Existing Local Claude Login',
        description: 'Runs claude auth status --json and registers framecraft MCP immediately.',
        type: 'agent'
      }
    ]
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    tagline: 'Multi-provider coding agent CLI with interactive terminal auth and automatic model discovery.',
    npmPackage: 'opencode-ai',
    binaryName: 'opencode',
    binaryCandidates: ['opencode'],
    models: ['Provider Default', 'anthropic/claude-sonnet-4-5', 'openai/gpt-5', 'google/gemini-2.5-pro'],
    methods: [
      {
        id: 'opencode-auth-login',
        name: 'OpenCode Auth Login',
        description: 'Auto-installs opencode-ai if needed and runs interactive opencode auth login.',
        type: 'terminal'
      },
      {
        id: 'verify-local',
        name: 'Use Existing OpenCode Auth',
        description: 'Detects ~/.local/share/opencode/auth.json, discovers models, and wires MCP.',
        type: 'agent'
      }
    ]
  },
  {
    id: 'antigravity',
    name: 'Antigravity (AG)',
    tagline: 'Google Antigravity ACP login + one-click local SKILL.md & MCP bridge.',
    binaryName: 'agy',
    binaryCandidates: ['agy', 'antigravity'],
    models: ['Gemini 2.5 Pro', 'Gemini 2.5 Flash', 'Claude Sonnet (via AG)', 'Any AG Model'],
    methods: [
      {
        id: 'antigravity-mcp',
        name: 'Link Local Antigravity + MCP',
        description: 'Installs SKILL.md and wires ~/.gemini/antigravity/mcp_config.json.',
        type: 'agent'
      },
      {
        id: 'antigravity-acp-login',
        name: 'Sign in with Google (agy acp --login)',
        description: 'Launches Antigravity OAuth with browser capture & loopback callback forwarding.',
        type: 'terminal'
      }
    ]
  },
  {
    id: 'cursor',
    name: 'Cursor',
    tagline: 'One-click ~/.cursor/mcp.json & SKILL.md bridge plus Cursor CLI account probing.',
    binaryName: 'cursor',
    binaryCandidates: ['cursor-agent', 'cursor'],
    models: ['Cursor Auto', 'Claude Sonnet', 'GPT-5', 'Gemini Pro'],
    methods: [
      {
        id: 'cursor-mcp',
        name: 'Wire Cursor MCP & Local Account',
        description: 'Registers framecraft in ~/.cursor/mcp.json and installs Cursor skill.',
        type: 'agent'
      },
      {
        id: 'cursor-cli-login',
        name: 'Cursor Agent CLI Login',
        description: 'Runs cursor-agent login with live browser URL & terminal stream.',
        type: 'terminal'
      }
    ]
  },
  {
    id: 'arena',
    name: 'Arena (Cloud Sandbox)',
    tagline: 'Connects Arena cloud agents to your local studio through a loopback tunnel URL.',
    binaryName: 'cloudflared',
    binaryCandidates: ['cloudflared', 'ngrok'],
    models: ['Any Arena Agent Model'],
    methods: [
      {
        id: 'arena-tunnel',
        name: 'Configure Public Tunnel URL',
        description: 'Enter your cloudflared/ngrok HTTPS URL forwarding to local `/mcp`.',
        type: 'credentials'
      },
      {
        id: 'arena-direct',
        name: 'Use Local MCP Bridge',
        description: 'Marks Arena bridge ready using local MCP URL.',
        type: 'agent'
      }
    ]
  }
];

interface ActiveAuthFlow {
  flowId: string;
  agentId: AgentProviderId;
  methodId: string;
  expiresAtMs: number;
  timer: ReturnType<typeof setTimeout>;
  proc?: ChildProcess;
  codexOAuth?: ActiveCodexOAuthSession;
  pendingRedirectUri?: string;
  pendingState?: string;
  terminalBuffer: string;
  onCredentials?: (values: Record<string, string>) => Promise<void>;
  cancel: () => void;
}

function openExternalBrowser(url: string): void {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    // UI always displays clickable Open Browser & Copy Link buttons
  }
}

export class ProviderAuthService {
  private agentsRoot: string;
  private credentialStore: ProviderCredentialStore;
  private settingsStore: ProviderSettingsStore;
  private probes = new Map<AgentProviderId, ProviderProbeSnapshot>();
  private diagnoses = new Map<AgentProviderId, ConnectionDiagnosis>();
  private authStates = new Map<AgentProviderId, ProviderAuthState>();
  private activeFlows = new Map<AgentProviderId, ActiveAuthFlow>();
  private installingAgents = new Set<AgentProviderId>();

  constructor(
    private bus: CommandBus,
    private port: number,
    private installSkillFn: (agentId: string) => void
  ) {
    this.agentsRoot = path.join(getDataDir(), 'agents');
    fs.mkdirSync(this.agentsRoot, { recursive: true });
    this.credentialStore = new ProviderCredentialStore(this.agentsRoot);
    this.settingsStore = new ProviderSettingsStore(getDataDir());
    this.ensureBrowserCaptureHelper();
  }

  getCredentialStore(): ProviderCredentialStore {
    return this.credentialStore;
  }

  getSettingsStore(): ProviderSettingsStore {
    return this.settingsStore;
  }

  getConnectivitySettings(): ConnectivitySettingsBundle {
    return this.settingsStore.readAll();
  }

  updateGlobalConnectivitySettings(patch: Partial<GlobalConnectivitySettings>): ConnectivitySettingsBundle {
    const updated = this.settingsStore.updateGlobalSettings(patch);
    this.broadcastCards();
    return updated;
  }

  async updateProviderSettings(
    agentId: AgentProviderId,
    patch: Partial<ProviderConnectivitySettings>
  ): Promise<{ settings: ProviderConnectivitySettings; card: AgentCardState | undefined }> {
    const settings = this.settingsStore.updateProviderSettings(agentId, patch);
    await this.probeOne(agentId);
    const card = this.listAgentCards().find((c) => c.id === agentId);
    return { settings, card };
  }

  async resetProviderSettings(
    agentId: AgentProviderId
  ): Promise<{ settings: ProviderConnectivitySettings; card: AgentCardState | undefined }> {
    const settings = this.settingsStore.resetProviderSettings(agentId);
    await this.probeOne(agentId);
    const card = this.listAgentCards().find((c) => c.id === agentId);
    return { settings, card };
  }

  async rewireMcp(agentId: AgentProviderId): Promise<{ ok: boolean; mcpConfigured: boolean; card?: AgentCardState }> {
    wireAgentMcpConfig(agentId, this.port);
    try {
      this.installSkillFn(agentId);
    } catch {
      // non-fatal
    }
    await this.probeOne(agentId);
    const card = this.listAgentCards().find((c) => c.id === agentId);
    return { ok: true, mcpConfigured: isAgentMcpConfigured(agentId), card };
  }

  /**
   * Multi-hop connection diagnosis adapted from T3 Code's `ConnectionDiagnosisDetails`.
   */
  async diagnoseProvider(agentId: AgentProviderId): Promise<ConnectionDiagnosis> {
    const def = PROVIDER_CATALOG.find((p) => p.id === agentId);
    if (!def) throw new Error(`Unknown provider: ${agentId}`);
    const t0 = Date.now();
    const settings = this.settingsStore.getProviderSettings(agentId);
    const snap = await this.probeOne(agentId);
    const hops: ConnectionDiagnosisHop[] = [];

    // Hop 1: Provider enabled state
    hops.push({
      id: 'enabled',
      label: 'Provider Enabled',
      status: settings.enabled ? 'ok' : 'warning',
      detail: settings.enabled
        ? `${def.name} is enabled in Connectivity Settings.`
        : `${def.name} is toggled off in Connectivity Settings.`,
      remediation: settings.enabled ? undefined : 'Turn on "Enable Provider" under Connectivity Settings.'
    });

    // Hop 2: Binary path resolution
    const hasExplicitPath = Boolean(settings.binaryPath);
    if (snap.binaryPath) {
      hops.push({
        id: 'binary',
        label: 'CLI Binary Resolution',
        status: 'ok',
        detail: `${hasExplicitPath ? 'Custom binary path' : 'Auto-detected binary'}: ${snap.binaryPath}`
      });
    } else if (!def.npmPackage) {
      hops.push({
        id: 'binary',
        label: 'CLI Binary Resolution',
        status: 'ok',
        detail: `No local CLI binary required for ${def.name} MCP bridge.`
      });
    } else {
      hops.push({
        id: 'binary',
        label: 'CLI Binary Resolution',
        status: hasExplicitPath ? 'failed' : 'warning',
        detail: hasExplicitPath
          ? `Configured binary path not found: ${settings.binaryPath}`
          : `Could not find \`${def.binaryName}\` on PATH or sandbox.`,
        remediation: hasExplicitPath
          ? 'Verify the absolute Binary Path in Connectivity Settings or clear it to auto-detect.'
          : `Install ${def.npmPackage} or set an explicit Binary Path in Connectivity Settings.`
      });
    }

    // Hop 3: Version & CLI reachability
    if (snap.version) {
      hops.push({
        id: 'version',
        label: 'Runtime Reachability',
        status: 'ok',
        detail: `${def.binaryName} v${snap.version} responded cleanly (${snap.latencyMs ?? 0}ms).`
      });
    } else if (!def.npmPackage) {
      hops.push({
        id: 'version',
        label: 'Runtime Reachability',
        status: 'ok',
        detail: 'Local HTTP MCP transport ready.'
      });
    } else {
      hops.push({
        id: 'version',
        label: 'Runtime Reachability',
        status: snap.binaryPath ? 'warning' : 'unchecked',
        detail: snap.binaryPath
          ? `Binary exists at ${snap.binaryPath} but did not report a semver version.`
          : 'Skipped until binary is installed or configured.'
      });
    }

    // Hop 4: Authentication & credentials
    if (snap.auth.status === 'authenticated') {
      hops.push({
        id: 'auth',
        label: 'Account Authentication',
        status: 'ok',
        detail: `Authenticated${snap.auth.label ? ` (${snap.auth.label})` : ''}${snap.auth.email ? ` · ${snap.auth.email}` : ''}.`
      });
    } else {
      hops.push({
        id: 'auth',
        label: 'Account Authentication',
        status: 'failed',
        detail: `Not signed in to ${def.name}.`,
        remediation:
          def.id === 'codex'
            ? 'Use ChatGPT Browser OAuth or run `codex login`.'
            : def.id === 'claude'
              ? 'Run `claude auth login` or click Connect in the Connect & Auth tab.'
              : `Open the Connect & Auth tab to sign in to ${def.name}.`
      });
    }

    // Hop 5: HyperFrames MCP Wiring
    hops.push({
      id: 'mcp',
      label: 'HyperFrames MCP Config',
      status: snap.mcpConfigured ? 'ok' : 'warning',
      detail: snap.mcpConfigured
        ? `Frame Craft MCP endpoint (http://127.0.0.1:${this.port}/mcp) is registered.`
        : 'Frame Craft MCP endpoint is not yet written to this provider config.',
      remediation: snap.mcpConfigured ? undefined : 'Click "Re-wire MCP Config" below to register Frame Craft automatically.'
    });

    const failed = hops.filter((h) => h.status === 'failed');
    const warnings = hops.filter((h) => h.status === 'warning');
    const ok = failed.length === 0 && snap.auth.status === 'authenticated';
    const headline = ok
      ? `${def.name} is connected and ready for HyperFrames.`
      : failed[0]?.detail ?? warnings[0]?.detail ?? `${def.name} needs setup.`;

    const diagnosis: ConnectionDiagnosis = {
      providerId: agentId,
      ok,
      headline,
      checkedAt: new Date().toISOString(),
      latencyMs: Date.now() - t0,
      hops
    };
    this.diagnoses.set(agentId, diagnosis);
    this.broadcastCards();
    return diagnosis;
  }

  getSandboxDir(agentId: AgentProviderId): string {
    const dir = path.join(this.agentsRoot, agentId);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  private ensureBrowserCaptureHelper(): string {
    const scriptPath = path.join(this.agentsRoot, 'capture-browser.mjs');
    const code = `#!/usr/bin/env node
const url = process.argv[2];
if (url) {
  process.stderr.write("__FRAMECRAFT_AUTH_URL__:" + url + "\\n");
  process.stdout.write("__FRAMECRAFT_AUTH_URL__:" + url + "\\n");
}
`;
    fs.writeFileSync(scriptPath, code, { encoding: 'utf8', mode: 0o755 });
    return scriptPath;
  }

  resolveBinaryPath(agentId: string): string | null {
    const def = PROVIDER_CATALOG.find((p) => p.id === agentId);
    if (!def) return null;
    const settings = this.settingsStore.getProviderSettings(def.id);
    return resolveProviderBinary(this.agentsRoot, def.id, def.binaryCandidates, settings.binaryPath);
  }

  private defaultAuthState(def: ProviderDefinition): ProviderAuthState {
    return {
      instanceId: def.id,
      phase: 'idle',
      flowId: null,
      authorizationUrl: null,
      expiresAt: null,
      message: null,
      methods: def.methods,
      interaction: null,
      credentialOwner: def.id === 'codex' ? 'framecraft' : 'provider'
    };
  }

  getAuthState(agentId: AgentProviderId): ProviderAuthState {
    const def = PROVIDER_CATALOG.find((p) => p.id === agentId);
    if (!def) throw new Error(`Unknown provider: ${agentId}`);
    return this.authStates.get(agentId) ?? this.defaultAuthState(def);
  }

  private setAuthState(agentId: AgentProviderId, patch: Partial<ProviderAuthState>): ProviderAuthState {
    const prev = this.getAuthState(agentId);
    const next: ProviderAuthState = { ...prev, ...patch };
    this.authStates.set(agentId, next);
    this.broadcastCards();
    return next;
  }

  private broadcastCards(): void {
    this.bus.emit({
      actor: 'system',
      action: 'agent_cards_updated',
      payload: { cards: this.listAgentCards() }
    });
  }

  async probeOne(agentId: AgentProviderId): Promise<ProviderProbeSnapshot> {
    const def = PROVIDER_CATALOG.find((p) => p.id === agentId);
    if (!def) throw new Error(`Unknown provider: ${agentId}`);
    const settings = this.settingsStore.getProviderSettings(def.id);
    const providerEnv = this.settingsStore.buildProviderEnv(def.id, process.env);
    const snap = await probeProvider({
      agentId: def.id,
      agentsRoot: this.agentsRoot,
      credentialStore: this.credentialStore,
      defaultModels: def.models,
      binaryCandidates: def.binaryCandidates,
      busConnectedAgentName: this.bus.getAgentSession().agentName,
      settings,
      providerEnv
    });
    this.probes.set(def.id, snap);

    // Sync active bus session if this provider is authenticated & marked connected
    const meta = this.credentialStore.readMetadata(def.id);
    if (snap.auth.status === 'authenticated' && meta.connected) {
      const selectedModel = meta.selectedModel ?? snap.models[0] ?? def.models[0];
      if (!this.bus.getAgentSession().connected) {
        this.bus.markAgentActivity({ agentName: def.name, modelName: selectedModel });
      }
    }

    this.broadcastCards();
    return snap;
  }

  async probeAll(): Promise<AgentCardState[]> {
    await Promise.all(PROVIDER_CATALOG.map((def) => this.probeOne(def.id)));
    return this.listAgentCards();
  }

  async testConnection(agentId: AgentProviderId): Promise<{
    ok: boolean;
    providerId: AgentProviderId;
    installed: boolean;
    version: string | null;
    authStatus: string;
    authLabel?: string;
    email?: string;
    mcpConfigured: boolean;
    latencyMs: number;
    message: string;
  }> {
    const snap = await this.probeOne(agentId);
    const ok = snap.auth.status === 'authenticated' || (snap.installed && snap.status === 'ready');
    return {
      ok,
      providerId: agentId,
      installed: snap.installed,
      version: snap.version,
      authStatus: snap.auth.status,
      authLabel: snap.auth.label,
      email: snap.auth.email,
      mcpConfigured: snap.mcpConfigured,
      latencyMs: snap.latencyMs ?? 0,
      message: snap.message ?? (ok ? 'Connection healthy' : 'Not authenticated')
    };
  }

  listAgentCards(): AgentCardState[] {
    return PROVIDER_CATALOG.map((def) => {
      const snap = this.probes.get(def.id);
      const authState = this.getAuthState(def.id);
      const meta = this.credentialStore.readMetadata(def.id);
      const settings = this.settingsStore.getProviderSettings(def.id);
      const diagnosis = this.diagnoses.get(def.id);
      const bin = snap ? snap.binaryPath : this.resolveBinaryPath(def.id);
      const baseModels = snap && snap.models.length > 0 ? snap.models : def.models;
      const models = Array.from(new Set([...settings.customModels, ...baseModels]));
      const selectedModel = meta.selectedModel ?? models[0]!;
      const mcpConfigured = snap ? snap.mcpConfigured : isAgentMcpConfigured(def.id);

      let status: AgentConnectionState;
      let statusDetail: string;

      if (this.installingAgents.has(def.id)) {
        status = 'installing';
        statusDetail = authState.message ?? `Installing ${def.name} into private sandbox...`;
      } else if (
        authState.phase === 'starting' ||
        authState.phase === 'waiting' ||
        authState.phase === 'verifying'
      ) {
        status = 'authenticating';
        statusDetail = authState.message ?? `Completing ${def.name} sign-in...`;
      } else if (authState.phase === 'failed') {
        status = 'error';
        statusDetail = authState.message ?? 'Sign-in failed. Click Connect to retry.';
      } else if (
        snap?.auth.status === 'authenticated' ||
        (meta.connected && (Boolean(bin) || !def.npmPackage || Boolean(this.credentialStore.readCredentials(def.id))))
      ) {
        status = 'connected';
        const parts = [snap?.auth.label ?? 'Connected & authenticated'];
        if (snap?.auth.email) parts.push(snap.auth.email);
        if (snap?.version) parts.push(`v${snap.version}`);
        if (mcpConfigured) parts.push('MCP wired');
        statusDetail = parts.join(' · ');
      } else if (bin) {
        status = 'installed';
        statusDetail =
          snap?.message ??
          `Runtime detected${snap?.version ? ` (v${snap.version})` : ''} — click Connect to sign in.`;
      } else {
        status = 'not_installed';
        statusDetail =
          snap?.message ??
          (def.npmPackage
            ? 'Not installed — 1-click auto-install & OAuth ready.'
            : 'Click Connect to configure local MCP bridge.');
      }

      const authUrl =
        authState.interaction?.type === 'browser' || authState.interaction?.type === 'deviceCode'
          ? authState.interaction.url
          : (authState.authorizationUrl ?? undefined);

      return {
        id: def.id,
        name: def.name,
        tagline: def.tagline,
        npmPackage: def.npmPackage,
        binaryName: def.binaryName,
        status,
        statusDetail,
        authUrl,
        needsCodeInput:
          authState.interaction?.type === 'terminal' ||
          (authState.interaction?.type === 'browser' && Boolean(authState.interaction.acceptsCallback)),
        selectedModel,
        models,
        version: snap?.version ?? null,
        binaryPath: bin,
        auth: snap?.auth ?? { status: status === 'connected' ? 'authenticated' : 'unauthenticated' },
        authState,
        methods: def.methods,
        mcpConfigured,
        checkedAt: snap?.checkedAt,
        settings,
        diagnosis
      };
    });
  }

  setModel(agentId: AgentProviderId, modelName: string): AgentCardState[] {
    const def = PROVIDER_CATALOG.find((p) => p.id === agentId);
    if (!def) return this.listAgentCards();
    this.credentialStore.updateMetadata(agentId, { selectedModel: modelName });
    const snap = this.probes.get(agentId);
    const meta = this.credentialStore.readMetadata(agentId);
    if (meta.connected || snap?.auth.status === 'authenticated') {
      this.bus.markAgentActivity({ agentName: def.name, modelName });
    }
    this.broadcastCards();
    return this.listAgentCards();
  }

  private clearActiveFlow(agentId: AgentProviderId, cancelUnderlying = true): void {
    const existing = this.activeFlows.get(agentId);
    if (!existing) return;
    clearTimeout(existing.timer);
    this.activeFlows.delete(agentId);
    if (cancelUnderlying) {
      try {
        existing.cancel();
      } catch {
        // ignore
      }
    }
  }

  /**
   * Starts a T3-Code-style authenticated connection flow for the chosen provider & method.
   */
  async startAuth(opts: {
    agentId: AgentProviderId;
    methodId?: string;
    returnUrl?: string;
  }): Promise<{ cards: AgentCardState[]; authState: ProviderAuthState }> {
    const def = PROVIDER_CATALOG.find((p) => p.id === opts.agentId);
    if (!def) throw new Error(`Unknown provider: ${opts.agentId}`);

    // Cancel any stale in-flight flow for this provider
    this.clearActiveFlow(def.id, true);

    const methodId = opts.methodId ?? def.methods[0]!.id;
    const flowId = `flow_${crypto.randomBytes(8).toString('hex')}`;
    const expiresAtMs = Date.now() + AUTH_TIMEOUT_MS;
    const expiresAt = new Date(expiresAtMs).toISOString();

    // ── Instant local bridge methods (Antigravity MCP, Cursor MCP, Arena direct) ──
    if (methodId === 'antigravity-mcp' || methodId === 'cursor-mcp' || methodId === 'arena-direct') {
      this.installSkillFn(def.id);
      const wire = wireAgentMcpConfig(def.id, this.port);
      const meta = this.credentialStore.updateMetadata(def.id, {
        connected: true,
        selectedModel: this.credentialStore.readMetadata(def.id).selectedModel ?? def.models[0]
      });
      this.bus.markAgentActivity({ agentName: def.name, modelName: meta.selectedModel });
      const authState = this.setAuthState(def.id, {
        phase: 'succeeded',
        flowId: null,
        authorizationUrl: null,
        expiresAt: null,
        interaction: null,
        message: wire.detail
      });
      await this.probeOne(def.id);
      return { cards: this.listAgentCards(), authState };
    }

    // ── Verify existing local CLI session ──
    if (methodId === 'verify-local') {
      this.setAuthState(def.id, {
        phase: 'verifying',
        flowId,
        authorizationUrl: null,
        expiresAt,
        interaction: null,
        message: `Probing local ${def.name} credentials & version...`
      });
      const snap = await this.probeOne(def.id);
      if (snap.auth.status === 'authenticated') {
        this.installSkillFn(def.id);
        wireAgentMcpConfig(def.id, this.port);
        const meta = this.credentialStore.updateMetadata(def.id, {
          connected: true,
          selectedModel: this.credentialStore.readMetadata(def.id).selectedModel ?? snap.models[0] ?? def.models[0]
        });
        this.bus.markAgentActivity({ agentName: def.name, modelName: meta.selectedModel });
        const authState = this.setAuthState(def.id, {
          phase: 'succeeded',
          flowId: null,
          authorizationUrl: null,
          expiresAt: null,
          interaction: null,
          message: `Verified local ${def.name} session & wired MCP.`
        });
        await this.probeOne(def.id);
        return { cards: this.listAgentCards(), authState };
      }

      const authState = this.setAuthState(def.id, {
        phase: 'failed',
        flowId: null,
        authorizationUrl: null,
        expiresAt: null,
        interaction: null,
        message: snap.installed
          ? `${def.name} CLI is installed, but no active sign-in was found. Choose Browser/CLI Login instead.`
          : `${def.name} CLI is not installed yet. Choose Browser OAuth or Auto-Install Login.`
      });
      return { cards: this.listAgentCards(), authState };
    }

    // ── Arena Tunnel Credentials Form ──
    if (methodId === 'arena-tunnel') {
      const timer = setTimeout(() => {
        this.clearActiveFlow(def.id, true);
        this.setAuthState(def.id, {
          phase: 'failed',
          flowId: null,
          interaction: null,
          message: 'Tunnel setup timed out. Click Connect to try again.'
        });
      }, AUTH_TIMEOUT_MS);
      timer.unref();

      const interaction: ProviderAuthInteraction = {
        type: 'credentials',
        id: flowId,
        fields: [
          {
            name: 'tunnelUrl',
            label: 'Public Tunnel URL (forwarding to /mcp)',
            secret: false,
            placeholder: 'https://your-tunnel.trycloudflare.com/mcp'
          }
        ]
      };

      const flow: ActiveAuthFlow = {
        flowId,
        agentId: def.id,
        methodId,
        expiresAtMs,
        timer,
        terminalBuffer: '',
        onCredentials: async (values) => {
          const rawUrl = (values.tunnelUrl ?? '').trim();
          let parsed: URL;
          try {
            parsed = new URL(rawUrl);
            if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
              throw new Error('Must be http:// or https://');
            }
          } catch {
            throw new Error('Enter a valid tunnel URL (e.g. https://demo.trycloudflare.com/mcp).');
          }
          this.clearActiveFlow(def.id, false);
          this.installSkillFn(def.id);
          const meta = this.credentialStore.updateMetadata(def.id, {
            connected: true,
            tunnelUrl: parsed.toString(),
            selectedModel: this.credentialStore.readMetadata(def.id).selectedModel ?? def.models[0]
          });
          this.bus.markAgentActivity({ agentName: def.name, modelName: meta.selectedModel });
          this.setAuthState(def.id, {
            phase: 'succeeded',
            flowId: null,
            authorizationUrl: null,
            expiresAt: null,
            interaction: null,
            message: `Arena tunnel MCP saved: ${parsed.toString()}`
          });
          await this.probeOne(def.id);
        },
        cancel: () => {
          // nothing to kill
        }
      };

      this.activeFlows.set(def.id, flow);
      const authState = this.setAuthState(def.id, {
        phase: 'waiting',
        flowId,
        authorizationUrl: null,
        expiresAt,
        interaction,
        message: 'Enter your public tunnel URL for Arena cloud agents.'
      });
      return { cards: this.listAgentCards(), authState };
    }

    // ── Codex ChatGPT OAuth (PKCE S256) extracted directly from T3 Code ──
    if (def.id === 'codex' && methodId === 'chatgpt-oauth') {
      this.setAuthState(def.id, {
        phase: 'starting',
        flowId,
        authorizationUrl: null,
        expiresAt,
        interaction: null,
        message: 'Starting ChatGPT PKCE OAuth loopback server...'
      });

      try {
        const session = await startCodexChatGptOAuthFlow({
          flowId,
          credentialStore: this.credentialStore,
          returnUrl: opts.returnUrl,
          onInteraction: (interaction) => {
            this.setAuthState(def.id, {
              phase: 'waiting',
              flowId,
              authorizationUrl: interaction.type === 'browser' ? interaction.url : null,
              expiresAt,
              interaction,
              message:
                'Sign in with ChatGPT in your browser, or paste the final http://127.0.0.1 redirect URL below.'
            });
            if (interaction.type === 'browser') {
              openExternalBrowser(interaction.url);
            }
          },
          onVerifying: () => {
            this.setAuthState(def.id, {
              phase: 'verifying',
              flowId,
              expiresAt,
              message: 'Exchanging PKCE authorization code & verifying ChatGPT identity...'
            });
          }
        });

        const timer = setTimeout(() => {
          this.clearActiveFlow(def.id, true);
          this.setAuthState(def.id, {
            phase: 'failed',
            flowId: null,
            authorizationUrl: null,
            expiresAt: null,
            interaction: null,
            message: 'ChatGPT sign-in expired after 5 minutes. Start sign-in again.'
          });
        }, AUTH_TIMEOUT_MS);
        timer.unref();

        this.activeFlows.set(def.id, {
          flowId,
          agentId: def.id,
          methodId,
          expiresAtMs,
          timer,
          codexOAuth: session,
          pendingRedirectUri: session.redirectUri,
          pendingState: session.state,
          terminalBuffer: '',
          cancel: () => session.cancel()
        });

        // Background completion watcher
        void session.finished
          .then(async (creds) => {
            this.clearActiveFlow(def.id, false);
            this.installSkillFn(def.id);
            wireAgentMcpConfig(def.id, this.port);
            const selectedModel =
              this.credentialStore.readMetadata(def.id).selectedModel ?? def.models[0];
            this.bus.markAgentActivity({ agentName: def.name, modelName: selectedModel });
            this.setAuthState(def.id, {
              phase: 'succeeded',
              flowId: null,
              authorizationUrl: null,
              expiresAt: null,
              interaction: null,
              message: `Signed in with ChatGPT${creds.email ? ` (${creds.email})` : ''} & wired MCP.`
            });
            await this.probeOne(def.id);
          })
          .catch((err) => {
            const current = this.getAuthState(def.id);
            if (current.phase === 'cancelled' || current.phase === 'idle') return;
            this.clearActiveFlow(def.id, false);
            this.setAuthState(def.id, {
              phase: 'failed',
              flowId: null,
              authorizationUrl: null,
              expiresAt: null,
              interaction: null,
              message: err instanceof Error ? err.message : String(err)
            });
          });

        return { cards: this.listAgentCards(), authState: this.getAuthState(def.id) };
      } catch (err) {
        const authState = this.setAuthState(def.id, {
          phase: 'failed',
          flowId: null,
          authorizationUrl: null,
          expiresAt: null,
          interaction: null,
          message: err instanceof Error ? err.message : String(err)
        });
        return { cards: this.listAgentCards(), authState };
      }
    }

    // ── CLI Auto-Install + Interactive Terminal / Browser OAuth Pipeline ──
    const authState = this.setAuthState(def.id, {
      phase: 'starting',
      flowId,
      authorizationUrl: null,
      expiresAt,
      interaction: null,
      message: `Preparing ${def.name} runtime...`
    });
    void this.runCliAuthPipeline(def, methodId, flowId, expiresAtMs);
    return { cards: this.listAgentCards(), authState };
  }

  private async runCliAuthPipeline(
    def: ProviderDefinition,
    methodId: string,
    flowId: string,
    expiresAtMs: number
  ): Promise<void> {
    const expiresAt = new Date(expiresAtMs).toISOString();
    try {
      let binPath = this.resolveBinaryPath(def.id);

      // Step 1: Silent npm sandbox install if missing and package is known
      if (!binPath && def.npmPackage) {
        this.installingAgents.add(def.id);
        this.setAuthState(def.id, {
          phase: 'starting',
          flowId,
          expiresAt,
          message: `Installing ${def.npmPackage}@latest into private sandbox...`
        });

        const sandboxDir = this.getSandboxDir(def.id);
        await new Promise<void>((resolve, reject) => {
          const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
          const proc = spawn(
            npmCmd,
            ['install', `${def.npmPackage}@latest`, '--prefix', sandboxDir, '--no-audit', '--no-fund'],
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

        this.installingAgents.delete(def.id);
        binPath = this.resolveBinaryPath(def.id);
        if (!binPath) {
          throw new Error(`Installed ${def.npmPackage}, but binary "${def.binaryName}" was not found.`);
        }
      }

      if (!binPath) {
        throw new Error(`Binary "${def.binaryName}" is not installed on this machine.`);
      }

      // Wire SKILL.md & MCP config right away
      this.installSkillFn(def.id);
      wireAgentMcpConfig(def.id, this.port);

      // Determine exact login args per provider (T3 Code commands)
      const loginArgs =
        def.id === 'claude'
          ? ['auth', 'login']
          : def.id === 'opencode'
            ? ['auth', 'login']
            : def.id === 'antigravity'
              ? ['acp', '--login']
              : ['login'];

      const helperScript = this.ensureBrowserCaptureHelper();
      const proc = spawn(binPath, loginArgs, {
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: process.platform === 'win32',
        env: {
          ...process.env,
          BROWSER: `node "${helperScript}"`,
          FORCE_COLOR: '0',
          NO_COLOR: '1'
        }
      });

      const timer = setTimeout(() => {
        this.clearActiveFlow(def.id, true);
        this.setAuthState(def.id, {
          phase: 'failed',
          flowId: null,
          authorizationUrl: null,
          expiresAt: null,
          interaction: null,
          message: `${def.name} sign-in timed out after 5 minutes. Click Connect to retry.`
        });
      }, Math.max(5_000, expiresAtMs - Date.now()));
      timer.unref();

      const flow: ActiveAuthFlow = {
        flowId,
        agentId: def.id,
        methodId,
        expiresAtMs,
        timer,
        proc,
        terminalBuffer: `$ ${path.basename(binPath)} ${loginArgs.join(' ')}\n`,
        cancel: () => {
          try {
            proc.kill('SIGTERM');
          } catch {
            // ignore
          }
        }
      };
      this.activeFlows.set(def.id, flow);

      this.setAuthState(def.id, {
        phase: 'waiting',
        flowId,
        expiresAt,
        interaction: {
          type: 'terminal',
          id: flowId,
          output: flow.terminalBuffer,
          outputOffset: 0
        },
        message: `Waiting for ${def.name} sign-in...`
      });

      let openedBrowser = false;
      let capturedUrl: string | undefined;

      const handleChunk = (raw: string) => {
        const clean = stripAnsi(raw);
        flow.terminalBuffer = `${flow.terminalBuffer}${clean}`.slice(-MAX_TERMINAL_OUTPUT);

        // Extract auth URL from BROWSER helper marker, Antigravity prefix, or generic HTTPS URL
        const markerMatch = clean.match(/__FRAMECRAFT_AUTH_URL__:(https?:\/\/\S+)/);
        const agyIdx = clean.indexOf(ANTIGRAVITY_PREFIX);
        const agyUrl =
          agyIdx >= 0
            ? clean.slice(agyIdx + ANTIGRAVITY_PREFIX.length).trim().split(/\s+/)[0]
            : undefined;
        const genericUrl = clean.match(URL_RE)?.[0];
        const foundUrl = markerMatch?.[1] ?? agyUrl ?? genericUrl;

        const deviceMatch = clean.match(DEVICE_CODE_RE);

        if (foundUrl && foundUrl.startsWith('http')) {
          capturedUrl = foundUrl;
          // Capture redirect_uri & state if this URL uses a loopback callback (Antigravity / OAuth)
          try {
            const parsed = new URL(foundUrl);
            const rUri = parsed.searchParams.get('redirect_uri');
            const st = parsed.searchParams.get('state');
            if (rUri && /^http:\/\/(127\.0\.0\.1|localhost):/i.test(rUri)) {
              flow.pendingRedirectUri = rUri;
              flow.pendingState = st ?? undefined;
            }
          } catch {
            // ignore malformed URL
          }

          if (!openedBrowser) {
            openedBrowser = true;
            openExternalBrowser(foundUrl);
          }
        }

        // Update interaction with richest captured UI (deviceCode > browser+callback > terminal)
        let interaction: ProviderAuthInteraction;
        if (capturedUrl && deviceMatch?.[1]) {
          interaction = {
            type: 'deviceCode',
            id: flowId,
            url: capturedUrl,
            userCode: deviceMatch[1]
          };
        } else if (capturedUrl && flow.pendingRedirectUri) {
          interaction = {
            type: 'browser',
            id: flowId,
            url: capturedUrl,
            requiresConsent: false,
            acceptsCallback: true
          };
        } else {
          interaction = {
            type: 'terminal',
            id: flowId,
            output: flow.terminalBuffer,
            outputOffset: 0
          };
        }

        this.setAuthState(def.id, {
          phase: 'waiting',
          flowId,
          authorizationUrl: capturedUrl ?? null,
          expiresAt,
          interaction,
          message: capturedUrl
            ? 'Complete sign-in in your browser, paste callback URL, or reply in the terminal below.'
            : `Follow the ${def.name} CLI sign-in prompt below.`
        });

        if (/login successful|successfully logged in|authenticated as|logged in as/i.test(clean)) {
          void this.finalizeConnected(def);
        }
      };

      proc.stdout?.on('data', (d: Buffer) => handleChunk(d.toString('utf8')));
      proc.stderr?.on('data', (d: Buffer) => handleChunk(d.toString('utf8')));

      proc.on('error', (err) => {
        this.clearActiveFlow(def.id, false);
        this.setAuthState(def.id, {
          phase: 'failed',
          flowId: null,
          authorizationUrl: null,
          expiresAt: null,
          interaction: null,
          message: err.message
        });
      });

      proc.on('close', (code) => {
        const stillActive = this.activeFlows.get(def.id)?.flowId === flowId;
        if (!stillActive) return;
        this.clearActiveFlow(def.id, false);
        if (code === 0) {
          void this.finalizeConnected(def);
        } else {
          const cur = this.getAuthState(def.id);
          if (cur.phase !== 'succeeded' && cur.phase !== 'cancelled') {
            this.setAuthState(def.id, {
              phase: 'failed',
              flowId: null,
              authorizationUrl: null,
              expiresAt: null,
              interaction: {
                type: 'terminal',
                id: flowId,
                output: flow.terminalBuffer,
                outputOffset: 0
              },
              message: `${def.name} sign-in exited (code ${code}). Check output above or retry.`
            });
          }
        }
      });
    } catch (err) {
      this.installingAgents.delete(def.id);
      this.clearActiveFlow(def.id, false);
      this.setAuthState(def.id, {
        phase: 'failed',
        flowId: null,
        authorizationUrl: null,
        expiresAt: null,
        interaction: null,
        message: err instanceof Error ? err.message : String(err)
      });
    }
  }

  private async finalizeConnected(def: ProviderDefinition): Promise<void> {
    this.clearActiveFlow(def.id, false);
    const meta = this.credentialStore.updateMetadata(def.id, {
      connected: true,
      selectedModel: this.credentialStore.readMetadata(def.id).selectedModel ?? def.models[0]
    });
    this.bus.markAgentActivity({ agentName: def.name, modelName: meta.selectedModel });
    this.setAuthState(def.id, {
      phase: 'succeeded',
      flowId: null,
      authorizationUrl: null,
      expiresAt: null,
      interaction: null,
      message: `${def.name} connected & MCP wired.`
    });
    await this.probeOne(def.id);
  }

  /**
   * Handles T3-style interactive responses (`terminal` stdin, `credentials` form, `browser` accept/decline).
   */
  async respondAuth(opts: {
    agentId: AgentProviderId;
    flowId?: string;
    response: ProviderAuthResponse;
  }): Promise<{ ok: boolean; cards: AgentCardState[]; authState: ProviderAuthState }> {
    const flow = this.activeFlows.get(opts.agentId);
    if (!flow || (opts.flowId && flow.flowId !== opts.flowId)) {
      throw new Error('This sign-in flow is no longer active.');
    }

    if (opts.response.type === 'terminal') {
      if (!flow.proc?.stdin) throw new Error('Sign-in process is not accepting terminal input.');
      flow.proc.stdin.write(`${opts.response.data}\r\n`);
      return { ok: true, cards: this.listAgentCards(), authState: this.getAuthState(opts.agentId) };
    }

    if (opts.response.type === 'credentials') {
      if (!flow.onCredentials) throw new Error('This sign-in flow does not accept credentials.');
      await flow.onCredentials(opts.response.values);
      return { ok: true, cards: this.listAgentCards(), authState: this.getAuthState(opts.agentId) };
    }

    if (opts.response.type === 'browser' && opts.response.action === 'decline') {
      return { ok: true, ...(await this.cancelAuth(opts.agentId)) };
    }

    return { ok: true, cards: this.listAgentCards(), authState: this.getAuthState(opts.agentId) };
  }

  /**
   * Completes a browser OAuth flow when the user pastes the loopback callback URL
   * (adapted from T3 Code's `ProviderAuthService.complete` + `forwardAntigravityCallback`).
   */
  async completeAuth(opts: {
    agentId: AgentProviderId;
    flowId?: string;
    callbackUrl: string;
  }): Promise<{ cards: AgentCardState[]; authState: ProviderAuthState }> {
    const flow = this.activeFlows.get(opts.agentId);
    if (!flow || (opts.flowId && flow.flowId !== opts.flowId)) {
      throw new Error('This sign-in flow is no longer active.');
    }

    if (flow.codexOAuth) {
      await flow.codexOAuth.completeFromCallbackUrl(opts.callbackUrl);
      return { cards: this.listAgentCards(), authState: this.getAuthState(opts.agentId) };
    }

    if (flow.pendingRedirectUri) {
      const validated = validateOAuthCallbackUrl(
        opts.callbackUrl,
        flow.pendingRedirectUri,
        flow.pendingState
      );
      this.setAuthState(opts.agentId, {
        phase: 'verifying',
        message: 'Forwarding OAuth callback to local CLI listener...'
      });
      await forwardLoopbackCallback(validated);
      return { cards: this.listAgentCards(), authState: this.getAuthState(opts.agentId) };
    }

    // Fallback: write callback URL or code into stdin if terminal process is open
    if (flow.proc?.stdin) {
      flow.proc.stdin.write(`${opts.callbackUrl.trim()}\r\n`);
      return { cards: this.listAgentCards(), authState: this.getAuthState(opts.agentId) };
    }

    throw new Error('This sign-in flow does not expect a callback URL.');
  }

  async cancelAuth(agentId: AgentProviderId): Promise<{
    cards: AgentCardState[];
    authState: ProviderAuthState;
  }> {
    this.installingAgents.delete(agentId);
    this.clearActiveFlow(agentId, true);
    const authState = this.setAuthState(agentId, {
      phase: 'cancelled',
      flowId: null,
      authorizationUrl: null,
      expiresAt: null,
      interaction: null,
      message: 'Sign-in cancelled.'
    });
    return { cards: this.listAgentCards(), authState };
  }

  async logout(agentId: AgentProviderId): Promise<{
    cards: AgentCardState[];
    authState: ProviderAuthState;
  }> {
    this.clearActiveFlow(agentId, true);
    const def = PROVIDER_CATALOG.find((p) => p.id === agentId);
    if (agentId === 'codex') {
      await revokeCodexChatGptCredentials(this.credentialStore);
    } else {
      this.credentialStore.clearCredentials(agentId);
    }
    this.credentialStore.updateMetadata(agentId, { connected: false, tunnelUrl: undefined });
    this.probes.delete(agentId);
    if (def) {
      this.bus.clearAgentSession(def.name);
    }
    const authState = this.setAuthState(agentId, {
      phase: 'idle',
      flowId: null,
      authorizationUrl: null,
      expiresAt: null,
      interaction: null,
      message: 'Signed out.'
    });
    await this.probeOne(agentId);
    return { cards: this.listAgentCards(), authState };
  }

  disconnectSync(agentId: AgentProviderId): AgentCardState[] {
    this.clearActiveFlow(agentId, true);
    const def = PROVIDER_CATALOG.find((p) => p.id === agentId);
    this.credentialStore.clearCredentials(agentId);
    this.credentialStore.updateMetadata(agentId, { connected: false, tunnelUrl: undefined });
    this.probes.delete(agentId);
    if (def) {
      this.bus.clearAgentSession(def.name);
    }
    this.setAuthState(agentId, {
      phase: 'idle',
      flowId: null,
      authorizationUrl: null,
      expiresAt: null,
      interaction: null,
      message: 'Signed out.'
    });
    if (agentId === 'codex') {
      void revokeCodexChatGptCredentials(this.credentialStore);
    }
    return this.listAgentCards();
  }

  async wireMcpOnly(agentId: AgentProviderId): Promise<{
    ok: boolean;
    configPath?: string;
    detail: string;
    cards: AgentCardState[];
  }> {
    this.installSkillFn(agentId);
    const wire = wireAgentMcpConfig(agentId, this.port);
    await this.probeOne(agentId);
    return {
      ok: wire.configured,
      configPath: wire.configPath,
      detail: wire.detail,
      cards: this.listAgentCards()
    };
  }

  /** Backwards-compatible wrapper for legacy `/api/agents/auth-input`. */
  sendAuthInput(agentId: string, input: string): boolean {
    const flow = this.activeFlows.get(agentId as AgentProviderId);
    if (!flow) return false;
    if (input.trim().startsWith('http://127.0.0.1') || input.trim().startsWith('http://localhost')) {
      void this.completeAuth({
        agentId: agentId as AgentProviderId,
        callbackUrl: input.trim()
      }).catch(() => {
        // surfaced via authState
      });
      return true;
    }
    if (flow.proc?.stdin) {
      flow.proc.stdin.write(`${input}\r\n`);
      return true;
    }
    return false;
  }
}

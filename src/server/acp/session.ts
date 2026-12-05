import type { CommandBus } from '../commandBus.js';
import type { FramecraftDb } from '../db.js';
import { getDataDir } from '../config.js';
import type { ProviderSettingsStore } from '../t3AgentConnect/index.js';
import {
  AcpClientRuntime,
  type AcpNormalizedEvent,
  type AcpSessionState,
  type PermissionMode
} from './client.js';
import { CodexAppServerRuntime } from './codexAppServer.js';
import { getAcpProvider, type AcpTransportKind } from './providers.js';
import { resolveManagedBinary, resolveOnPath } from './registry.js';

export interface ResolvedAgent {
  providerId: string;
  transport: AcpTransportKind;
  /** Command to launch, or null when the agent is not installed. */
  command: string | null;
  source: 'override' | 'managed' | 'path' | 'none';
}

export interface AttachedSession {
  projectId: string;
  providerId: string;
  transport: AcpTransportKind;
  agentName: string;
  startedAt: number;
  state: AcpSessionState | null;
}

/**
 * Owns every headless agent connection.
 *
 * One live connection per project, kept open across prompts so conversation
 * context survives — this is the behavioural difference from the old
 * spawn-per-prompt runtime. Closing or replacing a connection is explicit.
 */
export class AcpSessionManager {
  /** Set on shutdown so late agent output cannot touch a closed database. */
  private closed = false;

  private clients = new Map<string, AcpClientRuntime | CodexAppServerRuntime>();
  private sessions = new Map<string, AttachedSession>();
  /** Normalised events, kept in memory so the UI can replay the latest turn. */
  private eventLog = new Map<string, AcpNormalizedEvent[]>();

  constructor(
    private db: FramecraftDb,
    private bus: CommandBus,
    private port: number,
    private settingsStore?: ProviderSettingsStore,
    private host?: string,
    private localToken?: string
  ) {}

  setSettingsStore(store: ProviderSettingsStore): void {
    this.settingsStore = store;
  }

  /** Resolves how an agent would be launched, honouring settings overrides. */
  async resolveAgent(providerId: string): Promise<ResolvedAgent> {
    const def = getAcpProvider(providerId);
    if (!def) throw new Error(`Unknown agent provider: ${providerId}`);
    const override = this.settingsStore?.getProviderSettings(providerId as never)?.binaryPath;

    if (override && override.trim()) {
      return { providerId, transport: def.transport, command: override, source: 'override' };
    }
    const managed = resolveManagedBinary(providerId, def.binaryCandidates);
    if (managed) return { providerId, transport: def.transport, command: managed, source: 'managed' };

    for (const name of def.binaryCandidates) {
      const onPath = await resolveOnPath(name);
      if (onPath) return { providerId, transport: def.transport, command: onPath, source: 'path' };
    }
    return { providerId, transport: def.transport, command: null, source: 'none' };
  }

  getSession(projectId: string): AttachedSession | null {
    const session = this.sessions.get(projectId);
    if (!session) return null;
    const client = this.clients.get(projectId);
    const alive = client ? client.isAlive() : false;
    if (!alive) return null;
    return session;
  }

  listSessions(): AttachedSession[] {
    return [...this.sessions.values()].filter((s) => this.getSession(s.projectId) !== null);
  }

  getEvents(projectId: string): AcpNormalizedEvent[] {
    return this.eventLog.get(projectId) ?? [];
  }

  /**
   * Opens a persistent connection for a project. Re-uses a live session on the
   * same provider, and replaces it when the provider changes.
   */
  async attach(opts: {
    projectId: string;
    providerId: string;
    agentName?: string;
    cwd?: string;
    permissionMode?: PermissionMode;
    modelId?: string;
  }): Promise<AttachedSession> {
    const existing = this.sessions.get(opts.projectId);
    if (existing && existing.providerId === opts.providerId && this.getSession(opts.projectId)) {
      return existing;
    }
    // Provider changed (or dead session): tear the old one down first.
    this.detach(opts.projectId);

    const resolved = await this.resolveAgent(opts.providerId);
    if (!resolved.command) {
      throw new Error(
        `${opts.agentName ?? opts.providerId} is not installed. Install its ACP adapter from the Connect Agent panel, or set an executable override in Connectivity Settings.`
      );
    }

    const def = getAcpProvider(opts.providerId)!;
    const agentName = opts.agentName ?? def.name;
    const project = this.db.getProject(opts.projectId);
    const cwd = opts.cwd ?? project?.outputDir ?? getDataDir();
    const launchArgs =
      this.settingsStore?.getProviderSettings(opts.providerId as never)?.launchArgs
        ?.split(/\s+/)
        .filter(Boolean) ?? [];
    const env = this.settingsStore?.buildProviderEnv(opts.providerId as never, {
      ...process.env,
      NO_COLOR: '1'
    });

    const onEvent = (event: AcpNormalizedEvent) => this.handleEvent(opts.projectId, agentName, event);
    const log: AcpNormalizedEvent[] = [];
    this.eventLog.set(opts.projectId, log);

    if (def.transport === 'codex-app-server') {
      const runtime = new CodexAppServerRuntime({
        providerId: opts.providerId,
        cwd,
        binaryPath: resolved.command,
        launchArgs,
        env,
        modelId: opts.modelId,
        permissionMode: opts.permissionMode,
        onEvent,
        onStderr: (chunk) => this.handleStderr(opts.projectId, agentName, chunk)
      });
      this.clients.set(opts.projectId, runtime);
      const { threadId, model } = await runtime.start();
      const session: AttachedSession = {
        projectId: opts.projectId,
        providerId: opts.providerId,
        transport: def.transport,
        agentName,
        startedAt: Date.now(),
        state: {
          sessionId: threadId,
          modes: null,
          configOptions: null,
          agentInfo: { name: 'codex', title: 'OpenAI Codex' },
          capabilities: {},
          authMethods: [],
          authenticated: true,
          // The native Codex app-server transport has no auth handshake; the
          // CLI owns credentials, so we never claim a signed-in state we cannot see.
          authStatus: 'unknown'
        }
      };
      if (model) session.state!.agentInfo = { ...session.state!.agentInfo, version: model };
      this.sessions.set(opts.projectId, session);
      this.bus.markAgentActivity({ agentName, modelName: opts.modelId });
      this.bus.recordActivity({
        projectId: opts.projectId,
        actor: 'system',
        kind: 'system',
        title: `${agentName} connected (codex app-server)`,
        detail: `Thread ${threadId} opened in ${cwd}. Conversation context persists across prompts.`
      });
      return session;
    }

    const runtime = new AcpClientRuntime({
      onEvent,
      onStderr: (chunk) => this.handleStderr(opts.projectId, agentName, chunk)
    });
    this.clients.set(opts.projectId, runtime);
    const state = await runtime.start({
      providerId: opts.providerId,
      projectId: opts.projectId,
      cwd,
      port: this.port,
      host: this.host,
      localToken: this.localToken,
      permissionMode: opts.permissionMode,
      binaryPath: resolved.command,
      launchArgs,
      env,
      modelId: opts.modelId
    });

    const session: AttachedSession = {
      projectId: opts.projectId,
      providerId: opts.providerId,
      transport: def.transport,
      agentName,
      startedAt: Date.now(),
      state
    };
    this.sessions.set(opts.projectId, session);
    this.bus.markAgentActivity({ agentName, modelName: opts.modelId });
    this.bus.recordActivity({
      projectId: opts.projectId,
      actor: 'system',
      kind: 'system',
      title: `${agentName} connected (ACP)`,
      detail: [
        `Session ${state.sessionId} opened in ${cwd}.`,
        state.agentInfo?.version ? `Adapter ${state.agentInfo.name ?? ''} ${state.agentInfo.version}.` : '',
        state.authMethods.length ? `Sign-in required: ${state.authMethods.map((a) => a.name).join(', ')}.` : ''
      ]
        .filter(Boolean)
        .join(' ')
    });
    return session;
  }

  async prompt(projectId: string, text: string): Promise<{ stopReason: string; durationMs: number }> {
    const client = this.clients.get(projectId);
    if (!client) throw new Error('No agent session is attached to this project. Connect an agent first.');
    this.bus.recordActivity({
      projectId,
      actor: 'user',
      kind: 'action',
      title: 'Prompt',
      detail: text
    });
    return client.prompt(text);
  }

  async cancel(projectId: string): Promise<boolean> {
    const client = this.clients.get(projectId);
    if (!client) return false;
    await client.cancel();
    return true;
  }

  /** Answers a supervised permission request that the UI surfaced. */
  resolvePermission(projectId: string, optionId: string | null): boolean {
    const client = this.clients.get(projectId);
    if (!(client instanceof AcpClientRuntime)) return false;
    return client.resolvePermission(optionId);
  }

  async authenticate(projectId: string, methodId?: string): Promise<void> {
    const client = this.clients.get(projectId);
    if (!(client instanceof AcpClientRuntime)) throw new Error('Only ACP sessions support authenticate');
    await client.authenticate(methodId);
  }

  detach(projectId: string): boolean {
    const client = this.clients.get(projectId);
    if (!client) return false;
    client.close();
    this.clients.delete(projectId);
    this.sessions.delete(projectId);
    return true;
  }

  shutdown(): void {
    // Agents keep writing to stderr while their process unwinds. Once shutdown
    // starts, the database may close underneath us, so stop reading events.
    this.closed = true;
    for (const id of [...this.clients.keys()]) this.detach(id);
  }

  private handleEvent(projectId: string, agentName: string, event: AcpNormalizedEvent): void {
    if (this.closed) return;
    const log = this.eventLog.get(projectId);
    if (log) {
      log.push(event);
      // Bound memory: keep the last 500 protocol events per project.
      if (log.length > 500) log.splice(0, log.length - 500);
    }

    switch (event.type) {
      case 'agent_message_chunk':
        this.bus.recordActivity({
          projectId,
          actor: 'agent',
          agentId: agentName,
          kind: 'thought',
          title: `${agentName} · Message`,
          detail: event.text.slice(0, 4000)
        });
        break;
      case 'agent_thought_chunk':
        this.bus.recordActivity({
          projectId,
          actor: 'agent',
          agentId: agentName,
          kind: 'thought',
          title: `${agentName} · Thinking`,
          detail: event.text.slice(0, 4000)
        });
        break;
      case 'tool_call':
        this.bus.recordActivity({
          projectId,
          actor: 'agent',
          agentId: agentName,
          kind: 'action',
          title: `Tool: ${event.title}`,
          detail: event.rawInput ? JSON.stringify(event.rawInput).slice(0, 1200) : ''
        });
        break;
      case 'tool_call_update':
        this.bus.recordActivity({
          projectId,
          actor: 'agent',
          agentId: agentName,
          kind: event.status === 'failed' ? 'error' : 'action',
          title: `Tool ${event.status ?? 'update'}`,
          detail: event.rawOutput ? JSON.stringify(event.rawOutput).slice(0, 1200) : ''
        });
        break;
      case 'permission_request': {
        const session = this.sessions.get(projectId);
        if (session?.state) session.state.authenticated = session.state.authenticated;
        this.bus.recordActivity({
          projectId,
          actor: 'system',
          kind: 'system',
          title: 'Approval requested',
          detail: `${event.title} — ${event.options.map((o) => o.name).join(' / ')}`
        });
        break;
      }
      case 'auth_required':
        this.bus.recordActivity({
          projectId,
          actor: 'system',
          kind: 'system',
          title: 'Sign-in required',
          detail: event.authMethods.map((m) => m.name).join(', ')
        });
        break;
      case 'auth_status':
        // Only surface the negative case; a signed-in agent should not spam
        // the feed every time it re-probes its credentials.
        if (!event.loggedIn) {
          this.bus.recordActivity({
            projectId,
            actor: 'system',
            kind: 'system',
            title: 'Agent not signed in',
            detail: `${event.status}. Sign in from the Headless (ACP) tab before sending a prompt.`
          });
        }
        break;
      case 'turn_finished':
        this.bus.recordActivity({
          projectId,
          actor: 'agent',
          agentId: agentName,
          kind: event.stopReason === 'end_turn' ? 'system' : 'error',
          title:
            event.stopReason === 'end_turn'
              ? `Agent turn finished (${(event.durationMs / 1000).toFixed(1)}s)`
              : `Turn ended: ${event.stopReason}`,
          detail: 'Session stays open — context is preserved for the next prompt.'
        });
        break;
      default:
        break;
    }

    // Mirror the normalised event onto the SSE bus for the live UI.
    this.bus.emit({
      actor: 'agent',
      agentId: agentName,
      action: 'acp_event',
      target: projectId,
      payload: event
    });
  }

  private handleStderr(projectId: string, agentName: string, chunk: string): void {
    if (this.closed) return;
    // Agents dump progress logs on stderr, and chunks span several lines. Match
    // line by line so one interesting word does not drag a dozen routine lines
    // into the activity feed with it.
    const interesting = chunk
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .filter((line) => /error|fail|denied|refus|unauthori[sz]ed|401|403|exception/i.test(line));

    for (const line of interesting.slice(0, 3)) {
      this.bus.recordActivity({
        projectId,
        actor: 'agent',
        agentId: agentName,
        kind: 'error',
        title: `${agentName} stderr`,
        detail: line.slice(0, 1500)
      });
    }
  }
}

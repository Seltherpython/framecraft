import fs from 'node:fs';
import path from 'node:path';
import type { ChildProcess } from 'node:child_process';
import { client, ndJsonStream, PROTOCOL_VERSION } from '@agentclientprotocol/sdk';
import type { ClientApp, ClientConnection, ClientContext } from '@agentclientprotocol/sdk';
import {
  buildFramecraftMcpServer,
  childProcessToNdJsonStreams,
  spawnAcpAgent,
  stripAnsi,
  type FramecraftMcpServerEntry
} from './transport.js';
import { getAcpProvider, type AcpProviderDefinition } from './providers.js';

/** Frame Craft's permission posture, mirroring T3 Code's thread modes. */
export type PermissionMode = 'supervised' | 'auto-accept-edits' | 'auto' | 'full-access';

export interface AcpRuntimeCallbacks {
  /** Fired for every normalized protocol event so the studio bus can mirror it. */
  onEvent: (event: AcpNormalizedEvent) => void;
  /** Raw stderr tail, useful when an agent dies before it ever handshakes. */
  onStderr?: (chunk: string) => void;
}

export type AcpNormalizedEvent =
  | { type: 'agent_message_chunk'; text: string }
  | { type: 'agent_thought_chunk'; text: string }
  | { type: 'tool_call'; toolCallId: string; title: string; kind?: string; status?: string; rawInput?: unknown }
  | { type: 'tool_call_update'; toolCallId: string; status?: string; title?: string; rawOutput?: unknown }
  | { type: 'plan'; entries: unknown[] }
  | { type: 'current_mode_update'; modeId: string }
  | { type: 'permission_request'; toolCallId: string; title: string; options: Array<{ optionId: string; name: string; kind: string }> }
  | { type: 'auth_required'; authMethods: Array<{ id: string; name: string; description?: string }> }
  | { type: 'auth_status'; status: string; loggedIn: boolean }
  | { type: 'turn_finished'; stopReason: string; durationMs: number }
  | { type: 'session_started'; sessionId: string; modes?: unknown; configOptions?: unknown };

export interface AcpSessionState {
  sessionId: string | null;
  modes: unknown;
  configOptions: unknown;
  agentInfo: { name?: string; title?: string; version?: string } | null;
  capabilities: Record<string, unknown>;
  authMethods: Array<{ id: string; name: string; description?: string }>;
  authenticated: boolean;
  /** 'unknown' until the adapter reports in; then it is authoritative. */
  authStatus: 'unknown' | 'logged-in' | 'logged-out';
}

export interface StartSessionOptions {
  providerId: string;
  projectId: string;
  /** Working directory handed to the agent (`session/new` cwd). */
  cwd: string;
  port: number;
  host?: string;
  localToken?: string;
  permissionMode?: PermissionMode;
  /** Explicit executable override from Connectivity Settings. */
  binaryPath?: string;
  /** Extra CLI args from Connectivity Settings. */
  launchArgs?: string[];
  env?: NodeJS.ProcessEnv;
  modelId?: string;
  /** Wall-clock ceiling for one prompt turn. Defaults to 15 minutes. */
  turnTimeoutMs?: number;
}

const AUTH_401_HINT = /401|unauthorized|forbidden/i;

export class AcpClientRuntime {
  private proc: ChildProcess | null = null;
  private app: ClientApp | null = null;
  private connection: ClientConnection | null = null;
  private stderrTail = '';
  private closed = false;

  state: AcpSessionState = {
    sessionId: null,
    modes: null,
    configOptions: null,
    agentInfo: null,
    capabilities: {},
    authMethods: [],
    authenticated: false,
    authStatus: 'unknown'
  };

  constructor(private callbacks: AcpRuntimeCallbacks) {}

  get provider(): AcpProviderDefinition | undefined {
    return this.providerDef;
  }

  private providerDef: AcpProviderDefinition | undefined;
  private permissionMode: PermissionMode = 'supervised';
  private pendingPermission: ((optionId: string | null) => void) | null = null;
  private mcpServers: FramecraftMcpServerEntry[] = [];
  private turnStartedAt = 0;
  /** Aborts the in-flight turn; also lets cancel() unwind a stuck request. */
  private turnAbort: AbortController | null = null;
  private turnTimeoutMs = 15 * 60 * 1000;
  /** Set only when the adapter explicitly reports a signed-out state. */
  private authStatusLoggedOut = false;

  /** Resolves the executable: explicit override, managed install, then PATH names. */
  static resolveBinary(providerId: string, override?: string): string | null {
    if (override && override.trim()) {
      const expanded = override.startsWith('~/')
        ? path.join(process.env.HOME ?? '', override.slice(2))
        : override;
      return expanded;
    }
    const def = getAcpProvider(providerId);
    if (!def) return null;
    // An override of "provider id" style binaries still resolves on PATH via shell.
    return def.binaryCandidates[0] ?? null;
  }

  /**
   * Spawns the agent, performs `initialize`, and opens a session.
   * Everything here is headless: no TTY, no interactive prompt.
   */
  async start(opts: StartSessionOptions): Promise<AcpSessionState> {
    const def = getAcpProvider(opts.providerId);
    if (!def) throw new Error(`Unknown ACP provider: ${opts.providerId}`);
    this.providerDef = def;
    this.permissionMode = opts.permissionMode ?? 'supervised';
    if (opts.turnTimeoutMs && opts.turnTimeoutMs > 0) this.turnTimeoutMs = opts.turnTimeoutMs;
    this.turnStartedAt = Date.now();

    const command = AcpClientRuntime.resolveBinary(opts.providerId, opts.binaryPath) ?? def.id;
    const env = { ...(def.defaultEnv ?? {}), ...(opts.env ?? {}) };

    this.proc = spawnAcpAgent({
      command,
      args: def.defaultArgs,
      launchArgs: opts.launchArgs,
      env,
      cwd: opts.cwd
    });

    this.proc.stderr?.on('data', (chunk: Buffer) => {
      const text = stripAnsi(chunk.toString('utf8'));
      this.stderrTail = (this.stderrTail + text).slice(-4000);
      this.callbacks.onStderr?.(text);
    });

    this.proc.on('exit', (code, signal) => {
      this.closed = true;
      const tail = this.stderrTail.trim().slice(-600);
      const hint = AUTH_401_HINT.test(tail) ? ' The agent rejected its credentials or MCP token — sign in again.' : '';
      this.callbacks.onEvent({
        type: 'turn_finished',
        stopReason: code === 0 ? 'end_turn' : 'error',
        durationMs: 0
      });
      if (code !== 0 && code !== null) {
        this.callbacks.onStderr?.(`\nAgent exited (code ${code}${signal ? `, ${signal}` : ''}).${hint}\n`);
      }
    });

    const { output, input } = childProcessToNdJsonStreams(this.proc);

    this.app = client();
    this.registerHandlers(this.app);

    const stream = ndJsonStream(output, input);
    this.connection = this.app.connect(stream);

    // initialize
    const init = await this.connection.agent.request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      clientCapabilities: {
        fs: { readTextFile: true, writeTextFile: true },
        terminal: true
      },
      clientInfo: { name: 'framecraft', title: 'Frame Craft', version: '0.1.0' }
    });

    this.state.agentInfo = (init.agentInfo as AcpSessionState['agentInfo']) ?? null;
    this.state.capabilities = (init.agentCapabilities as Record<string, unknown>) ?? {};
    this.state.authMethods = (init.authMethods ?? []).map((m) => ({
      id: m.id,
      name: m.name,
      description: (m as { description?: string }).description
    }));
    this.state.authenticated = this.state.authMethods.length === 0;

    // Attach Frame Craft's MCP server so the agent can author scenes.
    this.mcpServers = [buildFramecraftMcpServer({ port: opts.port, host: opts.host, localToken: opts.localToken })];

    const session = await this.connection.agent.request<
      { sessionId: string; modes?: unknown; configOptions?: unknown },
      { cwd: string; mcpServers: Array<{ type: 'http'; name: string; url: string; headers: Array<{ name: string; value: string }> }> }
    >('session/new', {
      cwd: opts.cwd,
      mcpServers: this.mcpServers.map((m) => ({
        type: 'http' as const,
        name: m.name,
        url: m.url,
        headers: m.headers
      }))
    });

    this.state.sessionId = session.sessionId;
    this.state.modes = session.modes ?? null;
    this.state.configOptions = session.configOptions ?? null;

    this.callbacks.onEvent({
      type: 'session_started',
      sessionId: session.sessionId,
      modes: session.modes,
      configOptions: session.configOptions
    });

    if (this.state.authMethods.length > 0 && !this.state.authenticated) {
      this.callbacks.onEvent({ type: 'auth_required', authMethods: this.state.authMethods });
    }

    // Apply a model selection if the agent advertises one.
    if (opts.modelId) {
      await this.selectModel(opts.modelId).catch(() => undefined);
    }

    return this.state;
  }

  private registerHandlers(app: ClientApp): void {
    // The SDK hands handlers a request envelope
    // `{ method, params, requestId, signal, agent }`, and notifications a
    // `{ method, params }` envelope — never the bare ACP payload.
    app.onRequest('session/request_permission', async (incoming: unknown) => {
      const params = unwrapParams(incoming);
      const toolCall = (params.toolCall ?? {}) as {
        toolCallId?: string;
        title?: string;
        name?: string;
      };
      const options = ((params.options ?? []) as Array<{ optionId: string; name: string; kind: string }>) ?? [];

      this.callbacks.onEvent({
        type: 'permission_request',
        toolCallId: String(toolCall.toolCallId ?? ''),
        // Prefer the human title, fall back to the programmatic name.
        title: String(toolCall.title ?? toolCall.name ?? 'Tool request'),
        options
      });

      const decision = this.decidePermission(options);
      if (decision) {
        return { outcome: { outcome: 'selected', optionId: decision } };
      }

      // Supervised: hand control to whoever is listening (the studio UI).
      const chosen = await new Promise<string | null>((resolve) => {
        this.pendingPermission = resolve;
      });
      this.pendingPermission = null;
      if (!chosen) return { outcome: { outcome: 'cancelled' } };
      return { outcome: { outcome: 'selected', optionId: chosen } };
    });

    app.onNotification('session/update', (incoming: unknown) => {
      const params = unwrapParams(incoming);
      const update = (params.update ?? {}) as Record<string, unknown>;
      const kind = String(update.sessionUpdate ?? '');
      switch (kind) {
        case 'agent_message_chunk': {
          const text = extractText(update.content);
          if (text) this.callbacks.onEvent({ type: 'agent_message_chunk', text });
          break;
        }
        case 'agent_thought_chunk': {
          const text = extractText(update.content);
          if (text) this.callbacks.onEvent({ type: 'agent_thought_chunk', text });
          break;
        }
        case 'tool_call':
          this.callbacks.onEvent({
            type: 'tool_call',
            toolCallId: String(update.toolCallId ?? ''),
            title: String(update.title ?? 'Tool call'),
            kind: update.kind ? String(update.kind) : undefined,
            status: update.status ? String(update.status) : undefined,
            rawInput: update.rawInput
          });
          break;
        case 'tool_call_update':
          this.callbacks.onEvent({
            type: 'tool_call_update',
            toolCallId: String(update.toolCallId ?? ''),
            status: update.status ? String(update.status) : undefined,
            title: update.title ? String(update.title) : undefined,
            rawOutput: update.rawOutput
          });
          break;
        case 'plan':
          this.callbacks.onEvent({ type: 'plan', entries: (update.entries as unknown[]) ?? [] });
          break;
        case 'current_mode_update':
          this.callbacks.onEvent({ type: 'current_mode_update', modeId: String(update.currentModeId ?? update.modeId ?? '') });
          break;
        default:
          break;
      }
    });

    // Claude's adapter reports sign-in state out of band. Without this the UI
    // cannot tell "agent is thinking" apart from "agent will never answer
    // because nobody is logged in".
    app.onNotification('*', (incoming: unknown) => {
      const envelope = (incoming ?? {}) as { method?: string; params?: unknown };
      if (envelope.method !== '_auth/status_update') return;
      const params = unwrapParams(incoming);
      const authStatus = (params.authStatus ?? {}) as { kind?: string; label?: string };
      const kind = String(authStatus.kind ?? '');
      if (!kind) return;
      const loggedIn = kind !== 'none' && kind !== 'logged_out' && kind !== 'error';
      this.state.authenticated = loggedIn;
      this.state.authStatus = loggedIn ? 'logged-in' : 'logged-out';
      this.authStatusLoggedOut = !loggedIn;
      this.callbacks.onEvent({
        type: 'auth_status',
        status: String(authStatus.label ?? kind),
        loggedIn
      });
    });
  }

  /**
   * Auto-answers based on the T3 Code permission posture. Anything that needs a
   * human returns null and falls through to the pending resolver.
   */
  private decidePermission(options: Array<{ optionId: string; kind: string }>): string | null {
    if (this.permissionMode === 'supervised') return null;
    const byKind = (kind: string) => options.find((o) => o.kind === kind)?.optionId;

    if (this.permissionMode === 'full-access' || this.permissionMode === 'auto') {
      return byKind('allow_always') ?? byKind('allow_once') ?? null;
    }
    // auto-accept-edits: allow edits/reads, ask before executing commands.
    const allowAlways = byKind('allow_always');
    const allowOnce = byKind('allow_once');
    const looksLikeEdit = options.some((o) => /edit|write|read|create|diff/i.test(o.kind));
    if (looksLikeEdit) return allowAlways ?? allowOnce ?? null;
    return null;
  }

  /** Resolves a pending supervised permission request from the UI. */
  resolvePermission(optionId: string | null): boolean {
    if (!this.pendingPermission) return false;
    this.pendingPermission(optionId);
    return true;
  }

  async selectModel(modelId: string): Promise<boolean> {
    if (!this.connection || !this.state.sessionId) return false;
    const configOptions = this.state.configOptions as
      | Array<{ id: string; category?: string; options?: Array<{ value: string }> }>
      | undefined;
    const modelOption = Array.isArray(configOptions)
      ? configOptions.find((o) => o.id === 'model' || o.category === 'model')
      : undefined;
    if (!modelOption) return false;
    await this.connection.agent.request('session/set_config_option', {
      sessionId: this.state.sessionId,
      configId: modelOption.id,
      value: modelId
    } as never);
    return true;
  }

  async setMode(modeId: string): Promise<void> {
    if (!this.connection || !this.state.sessionId) return;
    await this.connection.agent.request('session/set_mode', {
      sessionId: this.state.sessionId,
      modeId
    } as never);
  }

  async authenticate(methodId?: string): Promise<void> {
    if (!this.connection) throw new Error('Agent is not connected');
    const method = methodId ?? this.state.authMethods[0]?.id;
    await this.connection.agent.request('authenticate', { methodId: method } as never);
    this.state.authenticated = true;
    this.state.authStatus = 'logged-in';
    this.authStatusLoggedOut = false;
  }

  /** Sends a prompt and resolves when the agent reports the turn is done. */
  async prompt(text: string): Promise<{ stopReason: string; durationMs: number }> {
    if (!this.connection || !this.state.sessionId) {
      throw new Error('ACP session is not open. Start the agent first.');
    }
    if (this.authStatusLoggedOut) {
      // The adapter told us it has no credentials; a prompt would be accepted
      // and then wait forever. Say so up front instead.
      throw new Error(
        `${this.state.agentInfo?.title ?? this.state.agentInfo?.name ?? 'The agent'} is not signed in. ` +
          'Complete its sign-in flow, then send the prompt again.'
      );
    }
    this.turnStartedAt = Date.now();
    this.turnAbort?.abort();
    const abort = new AbortController();
    this.turnAbort = abort;

    // A logged-out adapter accepts `session/prompt` and then waits forever for a
    // credential it will never get. Fail the turn with an actionable message
    // instead of leaving the UI spinning.
    const watchdog = setTimeout(() => {
      if (abort.signal.aborted) return;
      abort.abort();
    }, this.turnTimeoutMs);

    try {
      const res = await this.connection.agent.request(
        'session/prompt',
        {
          sessionId: this.state.sessionId,
          prompt: [{ type: 'text', text }]
        },
        // `stopWaitingOnCancel` matters here: we want the local promise to
        // settle immediately instead of waiting for a response the peer may
        // never send.
        { cancellationSignal: abort.signal, stopWaitingOnCancel: true }
      );
      const durationMs = Date.now() - this.turnStartedAt;
      this.callbacks.onEvent({ type: 'turn_finished', stopReason: res.stopReason, durationMs });
      return { stopReason: res.stopReason, durationMs };
    } catch (err) {
      if (abort.signal.aborted && !this.state.authenticated) {
        throw new Error(
          `${this.state.agentInfo?.name ?? 'The agent'} is not signed in. Run its sign-in flow, then send the prompt again.`
        );
      }
      if (abort.signal.aborted) {
        throw new Error(`The agent did not finish within ${Math.round(this.turnTimeoutMs / 1000)}s.`);
      }
      throw err;
    } finally {
      clearTimeout(watchdog);
      if (this.turnAbort === abort) this.turnAbort = null;
    }
  }

  /** Cancels the in-flight turn and settles any pending permission request. */
  async cancel(): Promise<void> {
    if (this.pendingPermission) {
      this.pendingPermission(null);
      this.pendingPermission = null;
    }
    if (!this.connection || !this.state.sessionId) return;
    await this.connection.agent.notify('session/cancel', { sessionId: this.state.sessionId });
    // Give the agent a moment to settle the turn itself so its own stop reason
    // (`cancelled`) wins. Only unwind locally if it stays silent, which some
    // adapters do.
    const abort = this.turnAbort;
    if (abort) {
      setTimeout(() => {
        if (this.turnAbort === abort) abort.abort();
      }, 2000).unref?.();
    }
  }

  getStderrTail(): string {
    return this.stderrTail;
  }

  isAlive(): boolean {
    return Boolean(this.proc) && !this.closed && this.proc?.exitCode === null;
  }

  close(): void {
    this.closed = true;
    if (this.pendingPermission) {
      this.pendingPermission(null);
      this.pendingPermission = null;
    }
    try {
      this.connection?.close();
    } catch {
      /* connection already closed */
    }
    if (this.proc && this.proc.exitCode === null) {
      try {
        this.proc.kill();
      } catch {
        /* already gone */
      }
    }
    this.proc = null;
    this.connection = null;
    this.app = null;
  }
}

/**
 * Unwraps an SDK dispatch envelope into the ACP params payload.
 *
 * `onRequest` handlers receive `{ method, params, requestId, signal, agent }`
 * and `onNotification` handlers receive `{ method, params }`. Passing the
 * envelope straight through means every field reads as undefined, which fails
 * silently rather than loudly — so unwrap in exactly one place.
 */
export function unwrapParams(incoming: unknown): Record<string, unknown> {
  if (!incoming || typeof incoming !== 'object') return {};
  const envelope = incoming as { params?: unknown };
  if (envelope.params && typeof envelope.params === 'object') {
    return envelope.params as Record<string, unknown>;
  }
  return incoming as Record<string, unknown>;
}

/** Pulls plain text out of an ACP ContentBlock, tolerating shape drift. */
export function extractText(content: unknown): string {
  if (!content || typeof content !== 'object') return '';
  const block = content as { type?: string; text?: string };
  if (block.type === 'text' && typeof block.text === 'string') return block.text;
  if (typeof block.text === 'string') return block.text;
  return '';
}

/** Reads a credential-adjacent marker file without ever exposing the secret. */
export function hasAgentStore(dir: string): boolean {
  try {
    return fs.existsSync(dir);
  } catch {
    return false;
  }
}

export type { ClientContext };

import type { ChildProcess } from 'node:child_process';
import { spawnAcpAgent, attachLineReader, stripAnsi } from './transport.js';
import { getAcpProvider } from './providers.js';
import type { AcpNormalizedEvent, PermissionMode } from './client.js';

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

export interface CodexStartOptions {
  providerId?: string;
  cwd: string;
  binaryPath?: string;
  launchArgs?: string[];
  env?: NodeJS.ProcessEnv;
  modelId?: string;
  permissionMode?: PermissionMode;
  onEvent: (event: AcpNormalizedEvent) => void;
  onStderr?: (chunk: string) => void;
}

/**
 * Native `codex app-server` transport.
 *
 * T3 Code drives Codex through this JSON-RPC protocol rather than ACP, so Frame
 * Craft keeps the same split. Method names and payload shapes below are taken
 * from t3code's generated app-server schema
 * (`packages/effect-codex-app-server/src/_generated/schema.gen.ts`).
 */
export class CodexAppServerRuntime {
  private proc: ChildProcess | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingRequest>();
  private detachLines: (() => void) | null = null;
  private stderrTail = '';
  private closed = false;
  private startedAt = 0;

  threadId: string | null = null;
  turnId: string | null = null;
  model: string | null = null;

  constructor(private opts: CodexStartOptions) {}

  async start(): Promise<{ threadId: string; model: string | null }> {
    const def = getAcpProvider(this.opts.providerId ?? 'codex');
    const command = this.opts.binaryPath?.trim() || def?.binaryCandidates[0] || 'codex';

    this.proc = spawnAcpAgent({
      command,
      args: ['app-server'],
      launchArgs: this.opts.launchArgs,
      env: this.opts.env,
      cwd: this.opts.cwd
    });

    this.proc.stderr?.on('data', (chunk: Buffer) => {
      const text = stripAnsi(chunk.toString('utf8'));
      this.stderrTail = (this.stderrTail + text).slice(-4000);
      this.opts.onStderr?.(text);
    });

    this.proc.on('exit', (code) => {
      this.closed = true;
      for (const [, p] of this.pending) {
        p.reject(new Error(`codex app-server exited (code ${code ?? 'null'})`));
      }
      this.pending.clear();
    });

    this.detachLines = attachLineReader(this.proc.stdout, (line) => this.handleLine(line));

    // 1. initialize
    await this.request('initialize', {
      clientInfo: { name: 'framecraft', title: 'Frame Craft', version: '0.1.0' }
    });

    // 2. start a thread in the project cwd
    const threadRes = await this.request<{ thread: { id: string }; model?: string }>('thread/start', {
      cwd: this.opts.cwd,
      approvalPolicy: this.mapApprovalPolicy(),
      ...(this.opts.modelId ? { model: this.opts.modelId } : {})
    });

    this.threadId = threadRes.thread?.id ?? null;
    this.model = threadRes.model ?? null;
    if (!this.threadId) throw new Error('codex app-server did not return a thread id');

    this.opts.onEvent({
      type: 'session_started',
      sessionId: this.threadId,
      modes: null,
      configOptions: null
    });

    return { threadId: this.threadId, model: this.model };
  }

  /**
   * T3 Code's permission posture mapped onto Codex's approval policy enum:
   * `untrusted` | `on-request` | `never`.
   */
  private mapApprovalPolicy(): string {
    switch (this.opts.permissionMode) {
      case 'full-access':
      case 'auto':
        return 'never';
      case 'auto-accept-edits':
        return 'on-request';
      default:
        return 'on-request';
    }
  }

  async prompt(text: string): Promise<{ stopReason: string; durationMs: number }> {
    if (!this.threadId) throw new Error('Codex thread is not open');
    this.startedAt = Date.now();

    const res = await this.request<{ turn: { id: string } }>('turn/start', {
      threadId: this.threadId,
      input: [{ type: 'text', text }],
      ...(this.opts.modelId ? { model: this.opts.modelId } : {})
    });
    this.turnId = res.turn?.id ?? null;

    return new Promise((resolve) => {
      this.turnResolve = resolve;
    });
  }

  private turnResolve: ((v: { stopReason: string; durationMs: number }) => void) | null = null;

  async cancel(): Promise<void> {
    if (!this.threadId || !this.turnId) return;
    await this.request('turn/interrupt', { threadId: this.threadId, turnId: this.turnId }).catch(() => undefined);
  }

  private handleLine(line: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(line) as Record<string, unknown>;
    } catch {
      this.opts.onStderr?.(`${line}\n`);
      return;
    }

    // JSON-RPC response
    if (typeof msg.id === 'number' && ('result' in msg || 'error' in msg)) {
      const pending = this.pending.get(msg.id);
      if (!pending) return;
      this.pending.delete(msg.id);
      if ('error' in msg && msg.error) {
        const err = msg.error as { message?: string };
        pending.reject(new Error(err.message ?? 'codex app-server error'));
      } else {
        pending.resolve(msg.result);
      }
      return;
    }

    // Server notifications
    const method = String(msg.method ?? '');
    const params = (msg.params ?? {}) as Record<string, unknown>;

    switch (method) {
      case 'thread/started': {
        const thread = params.thread as { id?: string } | undefined;
        if (thread?.id) this.threadId = thread.id;
        break;
      }
      case 'turn/started': {
        const turn = params.turn as { id?: string } | undefined;
        if (turn?.id) this.turnId = turn.id;
        break;
      }
      case 'item/started':
      case 'item/completed': {
        this.handleItem(params, method === 'item/completed');
        break;
      }
      case 'turn/completed': {
        const durationMs = this.startedAt ? Date.now() - this.startedAt : 0;
        this.opts.onEvent({ type: 'turn_finished', stopReason: 'end_turn', durationMs });
        this.turnResolve?.({ stopReason: 'end_turn', durationMs });
        this.turnResolve = null;
        this.turnId = null;
        break;
      }
      case 'error': {
        const err = params as { message?: string };
        this.opts.onStderr?.(`${err.message ?? 'agent error'}\n`);
        break;
      }
      default:
        break;
    }
  }

  private handleItem(params: Record<string, unknown>, completed: boolean): void {
    const item = params.item as Record<string, unknown> | undefined;
    if (!item) return;
    const type = String(item.type ?? '');
    const id = String(item.id ?? '');

    if (type === 'agentMessage') {
      const text = typeof item.text === 'string' ? item.text : '';
      if (text) this.opts.onEvent({ type: 'agent_message_chunk', text });
      return;
    }
    if (type === 'reasoning') {
      // Codex streams reasoning as summary/content arrays.
      const summary = Array.isArray(item.summary) ? item.summary : [];
      for (const part of summary) {
        if (typeof part === 'string' && part.trim()) {
          this.opts.onEvent({ type: 'agent_thought_chunk', text: part });
        }
      }
      return;
    }
    if (type === 'commandExecution' || type === 'mcpToolCall' || type === 'fileChange' || type === 'webSearch') {
      if (!completed) {
        this.opts.onEvent({
          type: 'tool_call',
          toolCallId: id,
          title: this.describeItem(type, item),
          kind: this.itemKind(type),
          status: 'in_progress',
          rawInput: item.command ?? item.query ?? item.arguments
        });
      } else {
        this.opts.onEvent({
          type: 'tool_call_update',
          toolCallId: id,
          status: String(item.status ?? 'completed'),
          rawOutput: item.output ?? item.result
        });
      }
    }
  }

  private itemKind(type: string): string {
    switch (type) {
      case 'commandExecution':
        return 'execute';
      case 'fileChange':
        return 'edit';
      case 'webSearch':
        return 'fetch';
      default:
        return 'other';
    }
  }

  private describeItem(type: string, item: Record<string, unknown>): string {
    if (type === 'commandExecution' && typeof item.command === 'string') return item.command;
    if (type === 'mcpToolCall' && typeof item.tool === 'string') return `MCP ${item.tool}`;
    if (type === 'webSearch' && typeof item.query === 'string') return `Search: ${item.query}`;
    return type;
  }

  private request<T = unknown>(method: string, params: unknown): Promise<T> {
    if (!this.proc || this.closed) {
      return Promise.reject(new Error('codex app-server is not running'));
    }
    const id = this.nextId++;
    const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params });
    this.proc.stdin?.write(`${payload}\n`);
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (v) => resolve(v as T),
        reject
      });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`codex app-server request timed out: ${method}`));
        }
      }, 30_000).unref?.();
    });
  }

  getStderrTail(): string {
    return this.stderrTail;
  }

  isAlive(): boolean {
    return Boolean(this.proc) && !this.closed && this.proc?.exitCode === null;
  }

  close(): void {
    this.detachLines?.();
    this.detachLines = null;
    this.closed = true;
    if (this.proc && this.proc.exitCode === null) {
      try {
        this.proc.kill();
      } catch {
        /* already gone */
      }
    }
    this.proc = null;
  }
}

/**
 * A real, minimal ACP agent used to verify the Frame Craft client end-to-end.
 *
 * Run as a subprocess:  node dist/server/acp/mockAcpAgent.js
 *
 * It speaks genuine newline-delimited JSON-RPC 2.0 on stdio and implements the
 * subset of ACP v1 that Frame Craft drives: initialize, session/new,
 * session/prompt (streamed agent_message_chunk + tool_call +
 * session/request_permission), session/cancel and authenticate.
 *
 * This exists so protocol behaviour can be proven without any account, network
 * access, or third-party agent installed.
 */
import readline from 'node:readline';

interface JsonRpcMessage {
  jsonrpc?: string;
  id?: number | string;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: { code: number; message: string };
}

function send(payload: unknown): void {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

function respond(id: number | string, result: unknown): void {
  send({ jsonrpc: '2.0', id, result });
}

function respondError(id: number | string, code: number, message: string): void {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

function notify(method: string, params: unknown): void {
  send({ jsonrpc: '2.0', method, params });
}

const MOCK_TOOL_CALL_ID = 'mock-tool-1';
const PERMISSION_ID = 4242;

export class MockAcpAgent {
  private sessionId: string | null = null;
  private authenticated = false;
  /** Prompt request awaiting our final response, settled after permission. */
  private pendingPromptId: number | string | null = null;
  private permissionGranted = false;

  start(): void {
    const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let msg: JsonRpcMessage;
      try {
        msg = JSON.parse(trimmed) as JsonRpcMessage;
      } catch {
        return;
      }
      this.handleMessage(msg);
    });
    rl.on('close', () => process.exit(0));
  }

  private handleMessage(msg: JsonRpcMessage): void {
    // 1. A response from the client to OUR permission request.
    if (msg.method === undefined && msg.id === PERMISSION_ID) {
      this.onPermissionResponse(msg);
      return;
    }

    // 2. Requests / notifications from the client.
    switch (msg.method) {
      case 'initialize':
        this.respondInit(msg.id!);
        break;
      case 'authenticate':
        this.authenticated = true;
        respond(msg.id!, {});
        break;
      case 'session/new':
        this.sessionId = 'mock-session-1';
        respond(msg.id!, {
          sessionId: this.sessionId,
          modes: { currentModeId: 'default', availableModes: [{ id: 'default', name: 'Default' }] },
          configOptions: [
            {
              id: 'model',
              category: 'model',
              name: 'Model',
              options: [{ value: 'mock-model-a', name: 'Mock Model A' }]
            }
          ]
        });
        // Mirrors the real Claude adapter, which reports sign-in state out of
        // band. MOCK_ACP_AUTH=none simulates a logged-out agent.
        notify('_auth/status_update', {
          authStatus: {
            kind: process.env.MOCK_ACP_AUTH === 'none' ? 'none' : 'authenticated',
            label: process.env.MOCK_ACP_AUTH === 'none' ? 'Not logged in' : 'Signed in'
          }
        });
        break;
      case 'session/set_config_option':
      case 'session/set_mode':
        respond(msg.id!, {});
        break;
      case 'session/prompt':
        this.onPrompt(msg);
        break;
      case 'session/cancel':
        this.onCancel();
        break;
      default:
        if (msg.id !== undefined) {
          respondError(msg.id, -32601, `Method not found: ${msg.method}`);
        }
        break;
    }
  }

  private respondInit(id: number | string): void {
    respond(id, {
      protocolVersion: 1,
      agentInfo: { name: 'mock-acp-agent', title: 'Mock ACP Agent', version: '1.0.0' },
      authMethods: this.authenticated ? [] : [{ id: 'mock-login', name: 'Mock Sign In', description: 'Test sign-in' }],
      agentCapabilities: {
        loadSession: true,
        promptCapabilities: { image: true, embeddedContext: true },
        mcpCapabilities: { http: true, sse: false }
      }
    });
  }

  private onPrompt(msg: JsonRpcMessage): void {
    const blocks = (msg.params?.prompt ?? []) as Array<{ type: string; text?: string }>;
    const userText = blocks.map((b) => b.text ?? '').join(' ').trim();
    if (process.env.MOCK_ACP_HANG === '1') {
      // Accept the request and never answer it, exactly like an adapter that is
      // waiting for a credential it will never receive.
      this.pendingPromptId = msg.id!;
      return;
    }
    this.pendingPromptId = msg.id!;
    this.permissionGranted = false;

    // Stream a thought, then a tool call awaiting approval.
    notify('session/update', {
      sessionId: this.sessionId,
      update: { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'Planning the response…' } }
    });
    notify('session/update', {
      sessionId: this.sessionId,
      update: {
        sessionUpdate: 'tool_call',
        toolCallId: MOCK_TOOL_CALL_ID,
        title: 'upsert_scenes',
        kind: 'edit',
        status: 'pending',
        rawInput: { sceneCount: 1 }
      }
    });

    send({
      jsonrpc: '2.0',
      id: PERMISSION_ID,
      method: 'session/request_permission',
      params: {
        sessionId: this.sessionId,
        toolCall: { toolCallId: MOCK_TOOL_CALL_ID, title: 'upsert_scenes' },
        options: [
          { optionId: 'allow-once', name: 'Allow once', kind: 'allow_once' },
          { optionId: 'allow-always', name: 'Always allow', kind: 'allow_always' },
          { optionId: 'reject-once', name: 'Reject', kind: 'reject_once' }
        ]
      }
    });
  }

  /** The client answered our permission request. */
  private onPermissionResponse(msg: JsonRpcMessage): void {
    const outcome = (msg.result as { outcome?: { outcome?: string; optionId?: string } })?.outcome;
    const promptId = this.pendingPromptId;

    if (outcome?.outcome === 'cancelled') {
      this.finishPrompt(promptId, 'cancelled');
      return;
    }

    const optionId = outcome?.optionId ?? '';
    this.permissionGranted = optionId.startsWith('allow');

    notify('session/update', {
      sessionId: this.sessionId,
      update: {
        sessionUpdate: 'tool_call_update',
        toolCallId: MOCK_TOOL_CALL_ID,
        status: this.permissionGranted ? 'completed' : 'failed',
        rawOutput: { approved: this.permissionGranted, optionId }
      }
    });

    if (!this.permissionGranted) {
      this.finishPrompt(promptId, 'refusal');
      return;
    }

    notify('session/update', {
      sessionId: this.sessionId,
      update: {
        sessionUpdate: 'agent_message_chunk',
        content: { type: 'text', text: 'Mock agent: scenes upserted and the studio is up to date.' }
      }
    });
    this.finishPrompt(promptId, 'end_turn');
  }

  private onCancel(): void {
    notify('session/update', {
      sessionId: this.sessionId,
      update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Cancelled.' } }
    });
    this.finishPrompt(this.pendingPromptId, 'cancelled');
  }

  private finishPrompt(id: number | string | null, stopReason: string): void {
    if (id === null) return;
    respond(id, { stopReason });
    this.pendingPromptId = null;
  }
}

const isDirect = process.argv[1] && /mockAcpAgent\.(js|ts)$/.test(process.argv[1]);
if (isDirect) {
  new MockAcpAgent().start();
}

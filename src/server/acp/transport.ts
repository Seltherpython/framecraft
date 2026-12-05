import { spawn, type ChildProcess } from 'node:child_process';

/**
 * Frame Craft's own MCP server exposes a bearer-authenticated `/mcp` endpoint
 * (see `localToken` in `config.ts`). ACP agents that Frame Craft spawns must
 * present that token, exactly like the `mcp-stdio` bridge does — otherwise the
 * agent's MCP tool calls are rejected with 401 and the studio appears inert.
 *
 * We hand agents an HTTP MCP server entry whose headers carry the token rather
 * than teaching them about Frame Craft auth.
 */
export interface FramecraftMcpServerEntry {
  type: 'http';
  name: string;
  url: string;
  headers: Array<{ name: string; value: string }>;
}

export function buildFramecraftMcpServer(opts: {
  port: number;
  host?: string;
  localToken?: string;
  name?: string;
}): FramecraftMcpServerEntry {
  const host = opts.host && opts.host !== '0.0.0.0' ? opts.host : '127.0.0.1';
  const headers: Array<{ name: string; value: string }> = [];
  if (opts.localToken) {
    headers.push({ name: 'Authorization', value: `Bearer ${opts.localToken}` });
  }
  return {
    type: 'http',
    name: opts.name ?? 'framecraft',
    url: `http://${host}:${opts.port}/mcp`,
    headers
  };
}

const ANSI_REGEX = /\x1B\[[0-?]*[ -/]*[@-~]/g;

export function stripAnsi(text: string): string {
  return text.replace(ANSI_REGEX, '');
}

export interface SpawnAcpAgentOptions {
  command: string;
  args?: string[];
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  /** Extra args prepended before the agent's own args (user launch args). */
  launchArgs?: string[];
}

/**
 * Spawns an ACP agent as a child process with piped stdio.
 *
 * Windows needs `shell` for `.cmd` shims (npm-installed adapters are `.cmd`
 * files). That mirrors how the rest of the server launches agent CLIs.
 */
export function spawnAcpAgent(opts: SpawnAcpAgentOptions): ChildProcess {
  const args = [...(opts.launchArgs ?? []), ...(opts.args ?? [])];
  const proc = spawn(opts.command, args, {
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
    env: { ...process.env, NO_COLOR: '1', ...(opts.env ?? {}) },
    cwd: opts.cwd,
    windowsHide: true
  });
  return proc;
}

/**
 * Wraps a child process' stdio as a WHATWG stream pair suitable for
 * `ndJsonStream` from `@agentclientprotocol/sdk`.
 */
export function childProcessToNdJsonStreams(proc: ChildProcess): {
  output: WritableStream<Uint8Array>;
  input: ReadableStream<Uint8Array>;
} {
  const input = new ReadableStream<Uint8Array>({
    start(controller) {
      proc.stdout?.on('data', (chunk: Buffer) => {
        try {
          controller.enqueue(new Uint8Array(chunk));
        } catch {
          // Stream already closed; ignore late chunks.
        }
      });
      proc.stdout?.on('end', () => {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      });
      proc.stdout?.on('error', (err) => {
        try {
          controller.error(err);
        } catch {
          /* already errored */
        }
      });
    }
  });

  const output = new WritableStream<Uint8Array>({
    write(chunk) {
      proc.stdin?.write(chunk);
    },
    close() {
      try {
        proc.stdin?.end();
      } catch {
        /* already closed */
      }
    },
    abort() {
      try {
        proc.stdin?.destroy();
      } catch {
        /* already destroyed */
      }
    }
  });

  return { output, input };
}

export type AgentLineListener = (line: string) => void;

/**
 * Buffers stdout into complete NDJSON lines for the hand-rolled Codex
 * transport, which speaks newline-delimited JSON but not ACP.
 */
export function attachLineReader(stream: NodeJS.ReadableStream | null, onLine: AgentLineListener): () => void {
  let buffer = '';
  const handler = (chunk: Buffer) => {
    buffer += stripAnsi(chunk.toString('utf8'));
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed) onLine(trimmed);
    }
  };
  stream?.on('data', handler);
  return () => {
    stream?.off('data', handler);
    const rest = buffer.trim();
    buffer = '';
    if (rest) onLine(rest);
  };
}

import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { AcpClientRuntime, extractText, type AcpNormalizedEvent } from './client.js';
import { buildFramecraftMcpServer, stripAnsi, attachLineReader } from './transport.js';
import { getAcpProvider, ACP_PROVIDERS, getManagedToolDir } from './providers.js';
import { resolveOnPath } from './registry.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Path to the compiled mock agent (this file lives next to it in dist). */
const MOCK_AGENT = path.join(__dirname, 'mockAcpAgent.js');

function collectEvents(): { events: AcpNormalizedEvent[]; runtime: AcpClientRuntime } {
  const events: AcpNormalizedEvent[] = [];
  const runtime = new AcpClientRuntime({
    onEvent: (e) => events.push(e),
    onStderr: () => undefined
  });
  return { events, runtime };
}

test('transport: builds an authenticated MCP server entry for the agent', () => {
  const entry = buildFramecraftMcpServer({ port: 4321, host: '0.0.0.0', localToken: 'secret-token' });
  assert.equal(entry.type, 'http');
  assert.equal(entry.url, 'http://127.0.0.1:4321/mcp');
  assert.deepEqual(entry.headers, [{ name: 'Authorization', value: 'Bearer secret-token' }]);

  const noToken = buildFramecraftMcpServer({ port: 4321 });
  assert.deepEqual(noToken.headers, []);
});

test('transport: stripAnsi + attachLineReader reassemble NDJSON across chunks', () => {
  assert.equal(stripAnsi('\u001B[31mred\u001B[0m'), 'red');

  const lines: string[] = [];
  const handlers: Record<string, (c: Buffer) => void> = {};
  const fakeStream = {
    on: (ev: string, fn: (c: Buffer) => void) => {
      handlers[ev] = fn;
      return fakeStream;
    },
    off: () => fakeStream
  } as unknown as NodeJS.ReadableStream;

  const detach = attachLineReader(fakeStream, (l) => lines.push(l));
  handlers.data(Buffer.from('{"a":1}\n{"b"'));
  handlers.data(Buffer.from(':2}\n'));
  detach();

  assert.deepEqual(lines, ['{"a":1}', '{"b":2}']);
});

test('providers: registry describes every agent with a transport and binary', () => {
  assert.ok(ACP_PROVIDERS.length >= 5);
  for (const def of ACP_PROVIDERS) {
    assert.ok(def.id, 'provider has id');
    assert.ok(['acp-stdio', 'codex-app-server'].includes(def.transport), `${def.id} has a known transport`);
    assert.ok(def.binaryCandidates.length > 0, `${def.id} lists binary candidates`);
  }
  assert.equal(getAcpProvider('codex')?.transport, 'codex-app-server');
  assert.equal(getAcpProvider('claude')?.transport, 'acp-stdio');
  assert.match(getManagedToolDir('claude'), /tools[/\\]claude[/\\]current$/);
});

test('registry: resolveOnPath reports honestly for a missing binary', async () => {
  const found = await resolveOnPath('definitely-not-a-real-binary-xyz-123');
  assert.equal(found, null);
});

test('acp: initialize handshake reports agent info, capabilities and auth methods', async () => {
  const { runtime } = collectEvents();
  try {
    const state = await runtime.start({
      providerId: 'claude',
      projectId: 'proj-1',
      cwd: __dirname,
      port: 4321,
      binaryPath: process.execPath,
      launchArgs: [MOCK_AGENT]
    });

    assert.equal(state.sessionId, 'mock-session-1');
    assert.equal(state.agentInfo?.name, 'mock-acp-agent');
    assert.equal(state.agentInfo?.version, '1.0.0');
    assert.equal(state.authenticated, false);
    assert.equal(state.authMethods[0]?.id, 'mock-login');
    assert.equal((state.capabilities as { loadSession?: boolean }).loadSession, true);
  } finally {
    runtime.close();
  }
});

test('acp: authenticate clears the sign-in requirement', async () => {
  const { runtime } = collectEvents();
  try {
    await runtime.start({
      providerId: 'claude',
      projectId: 'proj-auth',
      cwd: __dirname,
      port: 4321,
      binaryPath: process.execPath,
      launchArgs: [MOCK_AGENT]
    });
    await runtime.authenticate('mock-login');
    assert.equal(runtime.state.authenticated, true);
  } finally {
    runtime.close();
  }
});

test('acp: supervised prompt surfaces a permission request and streams the tool call', async () => {
  const { runtime, events } = collectEvents();
  try {
    await runtime.start({
      providerId: 'claude',
      projectId: 'proj-2',
      cwd: __dirname,
      port: 4321,
      permissionMode: 'supervised',
      binaryPath: process.execPath,
      launchArgs: [MOCK_AGENT]
    });

    const promptPromise = runtime.prompt('build me a 16:9 launch video');

    // Wait for the permission request to surface, then approve it as the UI would.
    await waitFor(() => events.some((e) => e.type === 'permission_request'), 5000);
    const permEvent = events.find((e) => e.type === 'permission_request');
    assert.ok(permEvent && permEvent.type === 'permission_request');
    assert.equal(permEvent.title, 'upsert_scenes');
    assert.deepEqual(
      permEvent.options.map((o) => o.kind),
      ['allow_once', 'allow_always', 'reject_once']
    );

    assert.equal(runtime.resolvePermission('allow-once'), true);
    const result = await promptPromise;
    assert.equal(result.stopReason, 'end_turn');

    await waitFor(() => events.some((e) => e.type === 'agent_message_chunk'), 5000);
    const message = events.find((e) => e.type === 'agent_message_chunk');
    assert.ok(message && message.type === 'agent_message_chunk');
    assert.match(message.text, /scenes upserted/);

    // The tool call lifecycle must be observable for the Agent Stream UI.
    assert.ok(events.some((e) => e.type === 'tool_call'));
    assert.ok(events.some((e) => e.type === 'tool_call_update'));
    assert.ok(events.some((e) => e.type === 'agent_thought_chunk'));
  } finally {
    runtime.close();
  }
});

test('acp: rejecting the permission request ends the turn as a refusal', async () => {
  const { runtime, events } = collectEvents();
  try {
    await runtime.start({
      providerId: 'claude',
      projectId: 'proj-3',
      cwd: __dirname,
      port: 4321,
      permissionMode: 'supervised',
      binaryPath: process.execPath,
      launchArgs: [MOCK_AGENT]
    });

    const promptPromise = runtime.prompt('do something risky');
    await waitFor(() => events.some((e) => e.type === 'permission_request'), 5000);
    runtime.resolvePermission('reject-once');

    const result = await promptPromise;
    assert.equal(result.stopReason, 'refusal');
  } finally {
    runtime.close();
  }
});

test('acp: auto permission mode answers without human involvement', async () => {
  const { runtime, events } = collectEvents();
  try {
    await runtime.start({
      providerId: 'claude',
      projectId: 'proj-4',
      cwd: __dirname,
      port: 4321,
      permissionMode: 'full-access',
      binaryPath: process.execPath,
      launchArgs: [MOCK_AGENT]
    });

    // No resolvePermission() call here: the runtime must answer on its own.
    const result = await runtime.prompt('build it');
    assert.equal(result.stopReason, 'end_turn');
    assert.ok(events.some((e) => e.type === 'permission_request'));
  } finally {
    runtime.close();
  }
});

test('acp: cancel settles the turn as cancelled', async () => {
  const { runtime, events } = collectEvents();
  try {
    await runtime.start({
      providerId: 'claude',
      projectId: 'proj-5',
      cwd: __dirname,
      port: 4321,
      permissionMode: 'supervised',
      binaryPath: process.execPath,
      launchArgs: [MOCK_AGENT]
    });

    const promptPromise = runtime.prompt('long running task');
    await waitFor(() => events.some((e) => e.type === 'permission_request'), 5000);
    await runtime.cancel();

    const result = await promptPromise;
    assert.equal(result.stopReason, 'cancelled');
  } finally {
    runtime.close();
  }
});

test('acp: a second prompt reuses the same session (context preserved)', async () => {
  const { runtime, events } = collectEvents();
  try {
    const state = await runtime.start({
      providerId: 'claude',
      projectId: 'proj-6',
      cwd: __dirname,
      port: 4321,
      permissionMode: 'full-access',
      binaryPath: process.execPath,
      launchArgs: [MOCK_AGENT]
    });

    await runtime.prompt('first');
    await runtime.prompt('second');

    assert.equal(runtime.state.sessionId, state.sessionId, 'session id is stable across prompts');
    const turns = events.filter((e) => e.type === 'turn_finished');
    assert.equal(turns.length, 2, 'both turns reported completion');
    assert.equal(runtime.isAlive(), true, 'agent process is still running after two turns');
  } finally {
    runtime.close();
  }
});

test('acp: extractText tolerates text blocks and odd shapes', () => {
  assert.equal(extractText({ type: 'text', text: 'hello' }), 'hello');
  assert.equal(extractText({ text: 'loose' }), 'loose');
  assert.equal(extractText({ type: 'image' }), '');
  assert.equal(extractText(null), '');
  assert.equal(extractText('string'), '');
});

async function waitFor(predicate: () => boolean, timeoutMs: number): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('Timed out waiting for condition');
}

test('acp: a logged-out agent reports auth status instead of failing silently', async () => {
  const { events, runtime } = collectEvents();
  process.env.MOCK_ACP_AUTH = 'none';
  try {
    await runtime.start({
      providerId: 'claude',
      projectId: 'p1',
      cwd: process.cwd(),
      port: 4321,
      localToken: 'test-token-0123456789abcdef',
      permissionMode: 'full-access',
      binaryPath: process.execPath,
      launchArgs: [MOCK_AGENT]
    });
    // The adapter reports sign-in state out of band, after session/new.
    await waitUntil(() => events.some((e) => e.type === 'auth_status'), 3000);

    const status = events.find((e) => e.type === 'auth_status');
    assert.ok(status && status.type === 'auth_status');
    assert.equal(status.loggedIn, false);
    assert.equal(status.status, 'Not logged in');
    assert.equal(runtime.state.authenticated, false);
  } finally {
    runtime.close();
    delete process.env.MOCK_ACP_AUTH;
  }
});

test('acp: a turn that never settles fails with an actionable message, not a hang', async () => {
  const { runtime } = collectEvents();
  process.env.MOCK_ACP_HANG = '1';
  try {
    await runtime.start({
      providerId: 'claude',
      projectId: 'p1',
      cwd: process.cwd(),
      port: 4321,
      localToken: 'test-token-0123456789abcdef',
      permissionMode: 'full-access',
      binaryPath: process.execPath,
      launchArgs: [MOCK_AGENT],
      turnTimeoutMs: 400
    });

    const startedAt = Date.now();
    await assert.rejects(
      () => runtime.prompt('This will never finish'),
      (err: Error) => {
        assert.match(err.message, /sign|finish/i);
        return true;
      }
    );
    // The watchdog must fire near its budget, not hang for the suite timeout.
    assert.ok(Date.now() - startedAt < 5000, 'watchdog fired promptly');
  } finally {
    runtime.close();
    delete process.env.MOCK_ACP_HANG;
  }
});

/** Polls until `predicate` is true or the budget runs out. */
async function waitUntil(predicate: () => boolean, timeoutMs: number): Promise<void> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('Timed out waiting for condition');
}

test('acp: a known signed-out agent refuses prompts immediately', async () => {
  const { runtime } = collectEvents();
  process.env.MOCK_ACP_AUTH = 'none';
  process.env.MOCK_ACP_HANG = '1';
  try {
    await runtime.start({
      providerId: 'claude',
      projectId: 'p1',
      cwd: process.cwd(),
      port: 4321,
      localToken: 'test-token-0123456789abcdef',
      permissionMode: 'full-access',
      binaryPath: process.execPath,
      launchArgs: [MOCK_AGENT]
    });
    await waitUntil(() => runtime.state.authStatus !== 'unknown', 3000);
    assert.equal(runtime.state.authStatus, 'logged-out');

    const startedAt = Date.now();
    await assert.rejects(() => runtime.prompt('do work'), /not signed in/i);
    // No waiting on a watchdog: the refusal is immediate.
    assert.ok(Date.now() - startedAt < 1000, 'prompt refused without waiting');
  } finally {
    runtime.close();
    delete process.env.MOCK_ACP_AUTH;
    delete process.env.MOCK_ACP_HANG;
  }
});

test('registry: managed install refuses a hostile version spec', async () => {
  const { installManagedAcpAgent } = await import('./registry.js');
  for (const bad of ['1.0.0 && rm -rf /', 'file:/etc/passwd', 'git+https://x/y', '../escape', '$(id)']) {
    const result = await installManagedAcpAgent('claude', { version: bad });
    assert.equal(result.ok, false, `${bad} must be rejected`);
    assert.match(String(result.error), /invalid version/i);
  }
});

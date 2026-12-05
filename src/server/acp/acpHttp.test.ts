import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createFramecraftServer } from '../http.js';
import { CommandBus } from '../commandBus.js';
import { FramecraftDb } from '../db.js';
import type { AppConfig } from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOCK_AGENT = path.join(__dirname, 'mockAcpAgent.js');

function makeConfig(port: number, dataDir: string): AppConfig {
  return {
    port,
    host: '127.0.0.1',
    localToken: 'test-token-0123456789abcdef',
    tourCompleted: true,
    recentProjectIds: [],
    defaultStyleId: 'warm-porcelain-espresso',
    defaultAspectRatio: '16:9'
  };
}

/** Minimal JSON fetch helper against a live ephemeral server. */
async function call(base: string, pathName: string, init?: RequestInit): Promise<{ status: number; body: any }> {
  const res = await fetch(`${base}${pathName}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) }
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

test('acp HTTP: connect, prompt, real streaming, permission and disconnect', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-acp-'));
  process.env.FRAMECRAFT_DATA_DIR = dataDir;

  const db = new FramecraftDb(path.join(dataDir, 'test.db'));
  const bus = new CommandBus(db);
  const server = createFramecraftServer({ config: makeConfig(0, dataDir), db, bus });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;

  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    delete process.env.FRAMECRAFT_DATA_DIR;
  });

  // Create a project to attach the agent to.
  const created = await call(base, '/api/projects', {
    method: 'POST',
    body: JSON.stringify({
      title: 'ACP E2E',
      aspectRatio: '16:9',
      prompt: 'A ten second launch cut'
    })
  });
  assert.ok([200, 201].includes(created.status), `unexpected status ${created.status}`);
  const projectId = created.body.project.id as string;

  // Provider inventory is honest before anything is installed.
  const providers = await call(base, '/api/acp/providers');
  assert.equal(providers.status, 200);
  assert.ok(Array.isArray(providers.body.providers));
  assert.ok(providers.body.providers.length >= 5);
  const claudeCard = providers.body.providers.find((p: { id: string }) => p.id === 'claude');
  assert.ok(claudeCard, 'claude provider is listed');
  assert.equal(typeof claudeCard.installed, 'boolean');
  assert.ok(['override', 'managed', 'path', 'none'].includes(claudeCard.source));

  // Temporarily point the "claude" provider at the mock agent so the HTTP layer
  // is exercised end-to-end without a real account.
  const originalPath = process.env.PATH;
  const shimDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-shim-'));
  const shim = path.join(shimDir, 'claude-agent-acp');
  fs.writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${MOCK_AGENT}"\n`, 'utf8');
  fs.chmodSync(shim, 0o755);
  process.env.PATH = `${shimDir}${path.delimiter}${originalPath}`;

  t.after(() => {
    process.env.PATH = originalPath;
    fs.rmSync(shimDir, { recursive: true, force: true });
  });

  // Connect
  const connect = await call(base, '/api/acp/connect', {
    method: 'POST',
    body: JSON.stringify({ projectId, providerId: 'claude', permissionMode: 'full-access' })
  });
  assert.equal(connect.status, 200, JSON.stringify(connect.body));
  assert.equal(connect.body.sessionId, 'mock-session-1');
  assert.equal(connect.body.agentName, 'Claude Code');
  assert.equal(connect.body.transport, 'acp-stdio');

  // A live session is reported back.
  const session = await call(base, `/api/acp/session?projectId=${projectId}`);
  assert.equal(session.status, 200);
  assert.equal(session.body.session.sessionId, 'mock-session-1');

  // Prompt (accepted asynchronously, streamed over SSE/activity bus).
  const prompt = await call(base, '/api/acp/prompt', {
    method: 'POST',
    body: JSON.stringify({ projectId, prompt: 'Build a launch video' })
  });
  assert.equal(prompt.status, 202);

  // Wait for the agent's streamed message to land in the activity feed.
  await waitFor(async () => {
    const boot = await call(base, '/api/bootstrap');
    const activity = (boot.body.activity ?? []) as Array<{ title?: string; detail?: string }>;
    return activity.some((a) => /scenes upserted/.test(a.detail ?? ''));
  }, 10_000, 'agent message to appear in the activity feed');

  // Required parameters are validated.
  const badConnect = await call(base, '/api/acp/connect', { method: 'POST', body: JSON.stringify({}) });
  assert.equal(badConnect.status, 400);
  const badPrompt = await call(base, '/api/acp/prompt', { method: 'POST', body: JSON.stringify({ projectId }) });
  assert.equal(badPrompt.status, 400);

  // Disconnect tears the session down.
  const disconnect = await call(base, '/api/acp/disconnect', {
    method: 'POST',
    body: JSON.stringify({ projectId })
  });
  assert.equal(disconnect.status, 200);
  assert.equal(disconnect.body.disconnected, true);

  const after = await call(base, `/api/acp/session?projectId=${projectId}`);
  assert.equal(after.body.session, null);
});

test('acp HTTP: connecting an unknown provider fails with a clear error', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-acp2-'));
  process.env.FRAMECRAFT_DATA_DIR = dataDir;
  const db = new FramecraftDb(path.join(dataDir, 'test2.db'));
  const bus = new CommandBus(db);
  const server = createFramecraftServer({ config: makeConfig(0, dataDir), db, bus });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;

  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    delete process.env.FRAMECRAFT_DATA_DIR;
  });

  const created = await call(base, '/api/projects', {
    method: 'POST',
    body: JSON.stringify({ title: 'Unknown agent', aspectRatio: '1:1' })
  });
  const projectId = created.body.project.id as string;

  const result = await call(base, '/api/acp/connect', {
    method: 'POST',
    body: JSON.stringify({ projectId, providerId: 'not-a-real-agent' })
  });
  assert.equal(result.status, 500);
  assert.match(String(result.body.error), /Unknown agent provider/i);
});

async function waitFor(predicate: () => Promise<boolean>, timeoutMs: number, label: string): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await predicate()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

test('acp HTTP: a signed-out agent is refused up front, not after a long wait', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-acp3-'));
  process.env.FRAMECRAFT_DATA_DIR = dataDir;

  const db = new FramecraftDb(path.join(dataDir, 'test3.db'));
  const bus = new CommandBus(db);
  const server = createFramecraftServer({ config: makeConfig(0, dataDir), db, bus });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;

  const originalPath = process.env.PATH;
  const shimDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-shim3-'));
  const shim = path.join(shimDir, 'claude-agent-acp');
  fs.writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${MOCK_AGENT}"\n`, 'utf8');
  fs.chmodSync(shim, 0o755);
  process.env.PATH = `${shimDir}${path.delimiter}${originalPath}`;
  process.env.MOCK_ACP_AUTH = 'none';

  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(shimDir, { recursive: true, force: true });
    process.env.PATH = originalPath;
    delete process.env.FRAMECRAFT_DATA_DIR;
    delete process.env.MOCK_ACP_AUTH;
  });

  const created = await call(base, '/api/projects', {
    method: 'POST',
    body: JSON.stringify({ title: 'Signed out', aspectRatio: '16:9' })
  });
  const projectId = created.body.project.id as string;

  const connect = await call(base, '/api/acp/connect', {
    method: 'POST',
    body: JSON.stringify({ projectId, providerId: 'claude', permissionMode: 'full-access' })
  });
  assert.equal(connect.status, 200);

  await waitFor(
    async () => {
      const session = await call(base, `/api/acp/session?projectId=${projectId}`);
      return session.body.session?.authStatus === 'logged-out';
    },
    5000,
    'auth status to settle'
  );

  const prompt = await call(base, '/api/acp/prompt', {
    method: 'POST',
    body: JSON.stringify({ projectId, prompt: 'do the thing' })
  });
  assert.equal(prompt.status, 409);
  assert.match(String(prompt.body.error), /credentials|sign in/i);

  // Prompting a project with no attached agent is a different, explicit error.
  const other = await call(base, '/api/projects', {
    method: 'POST',
    body: JSON.stringify({ title: 'Detached', aspectRatio: '16:9' })
  });
  const detachedPrompt = await call(base, '/api/acp/prompt', {
    method: 'POST',
    body: JSON.stringify({ projectId: other.body.project.id, prompt: 'hello' })
  });
  assert.equal(detachedPrompt.status, 409);
  assert.match(String(detachedPrompt.body.error), /no agent is attached/i);
});

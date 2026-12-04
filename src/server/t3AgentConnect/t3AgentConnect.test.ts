import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { CommandBus } from '../commandBus.js';
import { FramecraftDb } from '../db.js';
import {
  ProviderAuthService,
  ProviderCredentialStore,
  renderAuthCallbackPage,
  validateOAuthCallbackUrl,
  writeRuntimeMcpConfigFile
} from './index.js';

function withTempEnv<T>(fn: (dir: string) => Promise<T> | T): Promise<T> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'framecraft-t3connect-'));
  const prevData = process.env.FRAMECRAFT_DATA_DIR;
  process.env.FRAMECRAFT_DATA_DIR = dir;
  return Promise.resolve()
    .then(() => fn(dir))
    .finally(() => {
      if (prevData === undefined) delete process.env.FRAMECRAFT_DATA_DIR;
      else process.env.FRAMECRAFT_DATA_DIR = prevData;
      fs.rmSync(dir, { recursive: true, force: true });
    });
}

test('validateOAuthCallbackUrl enforces exact loopback origin, path, state, and code', () => {
  const expected = 'http://127.0.0.1:45123/auth/callback';
  const ok = validateOAuthCallbackUrl(
    'http://127.0.0.1:45123/auth/callback?code=abc123&state=st-xyz',
    expected,
    'st-xyz'
  );
  assert.equal(ok.searchParams.get('code'), 'abc123');
  assert.equal(ok.searchParams.get('state'), 'st-xyz');

  // Accepts localhost alias for 127.0.0.1
  const alias = validateOAuthCallbackUrl(
    'http://localhost:45123/auth/callback?code=abc123&state=st-xyz',
    expected,
    'st-xyz'
  );
  assert.equal(alias.hostname, '127.0.0.1');

  // Rejects state mismatch
  assert.throws(
    () =>
      validateOAuthCallbackUrl(
        'http://127.0.0.1:45123/auth/callback?code=abc123&state=wrong',
        expected,
        'st-xyz'
      ),
    /does not match/i
  );

  // Rejects non-loopback host
  assert.throws(
    () =>
      validateOAuthCallbackUrl(
        'https://evil.example.com/auth/callback?code=abc123&state=st-xyz',
        expected,
        'st-xyz'
      ),
    /must match/i
  );

  // Rejects missing code
  assert.throws(
    () =>
      validateOAuthCallbackUrl(
        'http://127.0.0.1:45123/auth/callback?state=st-xyz',
        expected,
        'st-xyz'
      ),
    /missing the authorization code/i
  );
});

test('renderAuthCallbackPage renders safe HTML with CSP nonce and escaped fields', () => {
  const html = renderAuthCallbackPage(
    true,
    'http://127.0.0.1:4321/studio',
    'testnonce123',
    'Codex <script>alert(1)</script>'
  );
  assert.ok(html.includes('nonce="testnonce123"'));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('#FAF7F2'));
});

test('ProviderCredentialStore persists and clears OAuth tokens & metadata', async () => {
  await withTempEnv((dir) => {
    const store = new ProviderCredentialStore(dir);
    store.writeCredentials({
      providerId: 'codex',
      accessToken: 'tok_access_123',
      refreshToken: 'tok_refresh_456',
      expiresAt: Date.now() + 3600_000,
      scopes: ['openid', 'profile', 'email'],
      email: 'maker@framecraft.dev',
      planLabel: 'plus',
      updatedAt: new Date().toISOString()
    });

    const loaded = store.readCredentials('codex');
    assert.equal(loaded?.email, 'maker@framecraft.dev');
    assert.equal(loaded?.accessToken, 'tok_access_123');

    store.updateMetadata('codex', { selectedModel: 'gpt-5-codex', connected: true });
    const meta = store.readMetadata('codex');
    assert.equal(meta.selectedModel, 'gpt-5-codex');
    assert.equal(meta.connected, true);

    store.clearCredentials('codex');
    assert.equal(store.readCredentials('codex'), null);
  });
});

test('writeRuntimeMcpConfigFile emits valid framecraft MCP server config', async () => {
  await withTempEnv((dir) => {
    const cfgPath = writeRuntimeMcpConfigFile(dir, 4321);
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      mcpServers: Record<string, { url: string }>;
    };
    assert.equal(parsed.mcpServers.framecraft.url, 'http://127.0.0.1:4321/mcp');
  });
});

test('ProviderAuthService manages Arena credentials flow, cancellation, model selection, and probes', async () => {
  await withTempEnv(async (dir) => {
    const db = new FramecraftDb(path.join(dir, 'test.sqlite'));
    const bus = new CommandBus(db);
    const installedSkills: string[] = [];
    const svc = new ProviderAuthService(bus, 4321, (id) => installedSkills.push(id));

    const cards = svc.listAgentCards();
    assert.equal(cards.length, 6);
    const codex = cards.find((c) => c.id === 'codex')!;
    assert.ok(codex.methods?.some((m) => m.id === 'chatgpt-oauth'));

    // Start Arena tunnel credentials flow
    const started = await svc.startAuth({ agentId: 'arena', methodId: 'arena-tunnel' });
    assert.equal(started.authState.phase, 'waiting');
    assert.equal(started.authState.interaction?.type, 'credentials');

    // Reject invalid URL
    await assert.rejects(
      () =>
        svc.respondAuth({
          agentId: 'arena',
          flowId: started.authState.flowId!,
          response: { type: 'credentials', values: { tunnelUrl: 'not-a-url' } }
        }),
      /valid tunnel URL/i
    );

    // Accept valid tunnel URL
    const completed = await svc.respondAuth({
      agentId: 'arena',
      flowId: started.authState.flowId!,
      response: {
        type: 'credentials',
        values: { tunnelUrl: 'https://demo.trycloudflare.com/mcp' }
      }
    });
    assert.equal(completed.authState.phase, 'succeeded');
    assert.ok(installedSkills.includes('arena'));

    const arenaCard = completed.cards.find((c) => c.id === 'arena')!;
    assert.equal(arenaCard.status, 'connected');

    // Test connection probe
    const testRes = await svc.testConnection('arena');
    assert.equal(testRes.ok, true);
    assert.equal(testRes.authStatus, 'authenticated');

    // Sign out
    const loggedOut = await svc.logout('arena');
    assert.equal(loggedOut.authState.phase, 'idle');
    assert.notEqual(loggedOut.cards.find((c) => c.id === 'arena')!.status, 'connected');

    // Cancel flow cleanly
    const started2 = await svc.startAuth({ agentId: 'arena', methodId: 'arena-tunnel' });
    assert.equal(started2.authState.phase, 'waiting');
    const cancelled = await svc.cancelAuth('arena');
    assert.equal(cancelled.authState.phase, 'cancelled');

    db.close();
  });
});

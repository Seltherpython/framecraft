import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { AddressInfo } from 'node:net';
import { CommandBus } from './commandBus.js';
import { FramecraftDb } from './db.js';
import { createFramecraftServer } from './http.js';
import type { AppConfig } from './config.js';
import type { Scene } from '../shared/contracts.js';

test('HTTP API & MCP Server: bootstrap, agent cards, scene reordering, and MCP tools', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'framecraft-http-test-'));
  const originalHome = process.env.USERPROFILE || process.env.HOME || '';
  process.env.USERPROFILE = tmpDir;
  process.env.HOME = tmpDir;

  const db = new FramecraftDb(path.join(tmpDir, 'test.db'));
  const bus = new CommandBus(db);

  const testConfig: AppConfig = {
    port: 0,
    host: '127.0.0.1',
    localToken: 'test_token_1234567890123456',
    tourCompleted: false,
    recentProjectIds: [],
    defaultStyleId: 'editorial-dark',
    defaultAspectRatio: '16:9'
  };

  const server = createFramecraftServer({
    config: testConfig,
    db,
    bus
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });

  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. GET /api/bootstrap
    const bootRes = await fetch(`${baseUrl}/api/bootstrap`);
    assert.equal(bootRes.status, 200);
    const bootData = (await bootRes.json()) as {
      projects: unknown[];
      agentCards: Array<{ id: string; name: string }>;
      styles: unknown[];
    };
    assert.ok(Array.isArray(bootData.projects));
    assert.equal(bootData.agentCards.length, 6);
    assert.ok(bootData.styles.length >= 4);

    // 2. GET /api/agents
    const agentsRes = await fetch(`${baseUrl}/api/agents`);
    assert.equal(agentsRes.status, 200);
    const agentsData = (await agentsRes.json()) as { cards: Array<{ id: string }> };
    assert.equal(agentsData.cards.length, 6);

    // 3. POST /api/agents/model
    const modelRes = await fetch(`${baseUrl}/api/agents/model`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId: 'codex', modelName: 'o3' })
    });
    assert.equal(modelRes.status, 200);
    const modelData = (await modelRes.json()) as { cards: Array<{ id: string; selectedModel: string }> };
    const codex = modelData.cards.find((c) => c.id === 'codex');
    assert.equal(codex?.selectedModel, 'o3');

    // 4. POST /api/projects
    const projRes = await fetch(`${baseUrl}/api/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Integration Test Project', aspectRatio: '16:9' })
    });
    assert.equal(projRes.status, 201);
    const projData = (await projRes.json()) as { project: { id: string; title: string } };
    const projectId = projData.project.id;
    assert.ok(projectId.startsWith('proj_'));

    // 5. Add scenes and test POST /api/projects/:id/scenes/reorder
    const scenesToAdd: Scene[] = [
      { id: 's1', order: 0, title: 'Scene 1', startMs: 0, endMs: 2000, kind: 'title', html: '<h1>1</h1>', css: '', overlays: [] },
      { id: 's2', order: 1, title: 'Scene 2', startMs: 2000, endMs: 4000, kind: 'custom', html: '<h1>2</h1>', css: '', overlays: [] }
    ];

    bus.mutateProject({
      projectId,
      actor: 'user',
      action: 'add_scenes',
      mutate: (cur) => {
        if (!cur) throw new Error('Not found');
        return {
          ...cur,
          scenes: scenesToAdd
        };
      }
    });

    const reorderRes = await fetch(`${baseUrl}/api/projects/${projectId}/scenes/reorder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sceneIds: ['s2', 's1'] })
    });
    assert.equal(reorderRes.status, 200);
    const reorderData = (await reorderRes.json()) as { project: { scenes: Array<{ id: string; order: number }> } };
    assert.equal(reorderData.project.scenes[0].id, 's2');
    assert.equal(reorderData.project.scenes[0].order, 0);
    assert.equal(reorderData.project.scenes[1].id, 's1');
    assert.equal(reorderData.project.scenes[1].order, 1);

    // 6. POST /mcp tools/list
    const mcpListRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    });
    assert.equal(mcpListRes.status, 200);
    const mcpListData = (await mcpListRes.json()) as {
      result: { tools: Array<{ name: string }> };
    };
    assert.ok(mcpListData.result.tools.length >= 10);
    const toolNames = mcpListData.result.tools.map((t) => t.name);
    assert.ok(toolNames.includes('create_video'));
    assert.ok(toolNames.includes('upsert_scenes'));
    assert.ok(toolNames.includes('stream_activity'));

    // 7. GET /skill.md
    const skillRes = await fetch(`${baseUrl}/skill.md`);
    assert.equal(skillRes.status, 200);
    const skillText = await skillRes.text();
    assert.ok(skillText.includes('framecraft'));
    assert.ok(skillText.includes('create_video'));

  } finally {
    server.close();
    db.close();
    process.env.USERPROFILE = originalHome;
    process.env.HOME = originalHome;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

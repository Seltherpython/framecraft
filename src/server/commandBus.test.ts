import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { CommandBus } from './commandBus.js';
import { FramecraftDb } from './db.js';
import { McpHandler } from './mcp.js';

test('CommandBus + McpHandler: batch upsert_scenes, dual-UI activity, and piggybacked notes', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'framecraft-test-'));
  const db = new FramecraftDb(path.join(tmpDir, 'test.db'));
  const bus = new CommandBus(db);
  const mcp = new McpHandler(db, bus, 4321, '127.0.0.1');

  const reg = await mcp.callTool('register_agent', { agentName: 'TestAgent', modelName: 'AnyModel', supportsTts: false });
  assert.equal(reg.ok, true);
  assert.equal(bus.getAgentSession().connected, true);

  const created = await mcp.callTool('create_video', {
    title: 'Launch Demo',
    aspectRatio: '16:9',
    thought: 'Setting up a crisp 16:9 launch composition.'
  });
  const projectId = String(created.projectId);
  assert.ok(projectId.startsWith('proj_'));

  // User adds a live note while agent is working
  bus.addUserNote(projectId, 'Make the headline bigger', 0, 3000);

  // Agent calls upsert_scenes and receives the note automatically without polling
  const upserted = await mcp.callTool('upsert_scenes', {
    projectId,
    thought: 'Building opening title scene.',
    scenes: [
      {
        id: 'sc_1',
        order: 0,
        title: 'Intro',
        startMs: 0,
        endMs: 4000,
        kind: 'title',
        html: '<h1 class="fc-rise">framecraft</h1>',
        css: 'h1 { font-size: 96px; }'
      }
    ]
  });

  assert.equal(upserted.sceneCount, 1);
  assert.ok(Array.isArray(upserted.pendingNotes));
  assert.equal((upserted.pendingNotes as Array<{ text: string }>)[0].text, 'Make the headline bigger');

  // Verify dual-UI activity log recorded thought + code + user note
  const activity = db.listActivity(projectId);
  assert.ok(activity.some((a) => a.kind === 'code' && a.code?.includes('framecraft')));
  assert.ok(activity.some((a) => a.kind === 'note' && a.detail === 'Make the headline bigger'));

  // Verify undo restores previous empty scenes
  const undone = bus.undo(projectId);
  assert.equal(undone?.scenes.length, 0);

  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

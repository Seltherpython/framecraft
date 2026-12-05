import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { CommandBus } from './commandBus.js';
import { FramecraftDb } from './db.js';
import type { Project, Scene } from '../shared/contracts.js';

test('Scene Reordering: updating order indices, emitting SSE, and persisting to SQLite', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'framecraft-reorder-test-'));
  const db = new FramecraftDb(path.join(tmpDir, 'test.db'));
  const bus = new CommandBus(db);

  const projectId = 'proj_test_reorder';
  const initialProject: Project = {
    id: projectId,
    title: 'Reorder Test',
    prompt: 'Reorder test brief',
    mode: 'create',
    aspectRatio: '16:9',
    fps: 30,
    targetDurationMs: 9000,
    styleId: 'warm-porcelain-espresso',
    effortHint: 'medium',
    exportFormat: 'mp4',
    connectedFolders: [],
    scenes: [
      {
        id: 'sc_a',
        order: 0,
        title: 'Scene A',
        startMs: 0,
        endMs: 3000,
        kind: 'title',
        html: '<h1>Scene A</h1>',
        css: '',
        overlays: []
      },
      {
        id: 'sc_b',
        order: 1,
        title: 'Scene B',
        startMs: 3000,
        endMs: 6000,
        kind: 'kinetic',
        html: '<h1>Scene B</h1>',
        css: '',
        overlays: []
      },
      {
        id: 'sc_c',
        order: 2,
        title: 'Scene C',
        startMs: 6000,
        endMs: 9000,
        kind: 'custom',
        html: '<h1>Scene C</h1>',
        css: '',
        overlays: []
      }
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  db.saveProject(initialProject);

  // Track SSE events
  const sseEvents: Array<{ action: string; payload: unknown }> = [];
  const unsubscribe = bus.subscribe((event) => {
    sseEvents.push({ action: event.action, payload: event.payload });
  });

  // Reorder to: Scene C, Scene A, Scene B using bus.mutateProject
  const ids = ['sc_c', 'sc_a', 'sc_b'];
  const updatedProject = bus.mutateProject({
    projectId,
    actor: 'user',
    action: 'reorder_scenes',
    mutate: (cur) => {
      if (!cur) throw new Error('Project not found');
      const map = new Map(cur.scenes.map((s) => [s.id, s]));
      const ordered = ids.map((id) => map.get(id)).filter((s): s is Scene => Boolean(s));
      for (const s of cur.scenes) {
        if (!ids.includes(s.id)) ordered.push(s);
      }
      let cursorMs = 0;
      const normalized = ordered.map((s, idx) => {
        const dur = Math.max(500, s.endMs - s.startMs);
        const next = { ...s, order: idx, startMs: cursorMs, endMs: cursorMs + dur };
        cursorMs += dur;
        return next;
      });
      return { ...cur, scenes: normalized };
    }
  });

  assert.ok(updatedProject);
  assert.equal(updatedProject.scenes[0].id, 'sc_c');
  assert.equal(updatedProject.scenes[0].order, 0);
  assert.equal(updatedProject.scenes[0].startMs, 0);
  assert.equal(updatedProject.scenes[1].id, 'sc_a');
  assert.equal(updatedProject.scenes[1].order, 1);
  assert.equal(updatedProject.scenes[1].startMs, 3000);
  assert.equal(updatedProject.scenes[2].id, 'sc_b');
  assert.equal(updatedProject.scenes[2].order, 2);
  assert.equal(updatedProject.scenes[2].startMs, 6000);

  // Verify SSE event was emitted
  assert.ok(sseEvents.some((e) => e.action === 'reorder_scenes'));

  // Verify SQLite persistence directly from a fresh read
  const fresh = db.getProject(projectId);
  assert.ok(fresh);
  const freshIds = fresh.scenes.slice().sort((a, b) => a.order - b.order).map((s) => s.id);
  assert.deepEqual(freshIds, ['sc_c', 'sc_a', 'sc_b']);

  unsubscribe();
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

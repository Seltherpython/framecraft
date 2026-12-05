import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { compileCompositionHtml } from '../engine/index.js';
import { CommandBus } from './commandBus.js';
import { FramecraftDb } from './db.js';
import {
  browseConnectedFolder,
  readLocalFileInConnectedFolders,
  resolvePathInsideConnectedFolders,
  summarizeConnectedFolders
} from './localFolders.js';
import { McpHandler } from './mcp.js';

test('Local Folders: browse, read, summarize, and strictly reject path traversal', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'framecraft-folders-test-'));
  const allowedDir = path.join(root, 'brand-assets');
  const outsideDir = path.join(root, 'secrets');
  fs.mkdirSync(allowedDir, { recursive: true });
  fs.mkdirSync(outsideDir, { recursive: true });

  const copyFile = path.join(allowedDir, 'copy.md');
  const logoFile = path.join(allowedDir, 'logo.png');
  const secretFile = path.join(outsideDir, 'private.txt');
  fs.writeFileSync(copyFile, '# Brand Launch\nFast motion graphics.', 'utf8');
  fs.writeFileSync(logoFile, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  fs.writeFileSync(secretFile, 'TOP SECRET', 'utf8');

  const listing = browseConnectedFolder([allowedDir]);
  assert.equal(listing.entries.length, 2);
  assert.ok(listing.entries.some((e) => e.name === 'copy.md' && e.kind === 'text'));
  assert.ok(listing.entries.some((e) => e.name === 'logo.png' && e.kind === 'image'));

  const readCopy = readLocalFileInConnectedFolders('proj_1', [allowedDir], copyFile);
  assert.equal(readCopy.kind, 'text');
  assert.ok(readCopy.content?.includes('Brand Launch'));

  const readLogo = readLocalFileInConnectedFolders('proj_1', [allowedDir], logoFile);
  assert.equal(readLogo.kind, 'image');
  assert.ok(readLogo.assetUrl.startsWith('/api/projects/proj_1/local-asset?path='));

  const summaries = summarizeConnectedFolders('proj_1', [allowedDir]);
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].entryCount, 2);

  // Path traversal outside connected folder must be rejected
  assert.equal(
    resolvePathInsideConnectedFolders([allowedDir], path.join(allowedDir, '..', 'secrets', 'private.txt')),
    null
  );
  assert.equal(resolvePathInsideConnectedFolders([allowedDir], secretFile), null);
  assert.throws(
    () => readLocalFileInConnectedFolders('proj_1', [allowedDir], secretFile),
    /outside the project's connected local folders/i
  );

  fs.rmSync(root, { recursive: true, force: true });
});

test('MCP 6-Step Workflow: create_video with folders/outputDir, browse/read local assets, upsert scenes', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'framecraft-mcp-workflow-'));
  const brandDir = path.join(root, 'brand');
  const videosDir = path.join(root, 'videos');
  fs.mkdirSync(brandDir, { recursive: true });
  fs.writeFileSync(path.join(brandDir, 'brief.txt'), 'Launch 2026 in 9:16 vertical format', 'utf8');

  const db = new FramecraftDb(path.join(root, 'test.db'));
  const bus = new CommandBus(db);
  const mcp = new McpHandler(db, bus, 4321, '127.0.0.1');

  const callTool = async (name: string, args: Record<string, unknown>) => {
    const res = (await mcp.handleJsonRpc({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args }
    })) as { result?: { content?: Array<{ text: string }> }; error?: { message: string } };
    assert.ok(!res.error, `MCP error for ${name}: ${res.error?.message}`);
    const text = res.result?.content?.[0]?.text ?? '{}';
    return JSON.parse(text) as Record<string, unknown>;
  };

  // Step 2–4: Create project with prompt, aspect ratio, local folder, and output folder
  const created = await callTool('create_video', {
    title: 'Vertical Launch',
    prompt: 'Kinetic typography reel using our local brief',
    aspectRatio: '9:16',
    connectedFolders: [brandDir],
    outputDir: videosDir
  });
  assert.equal(created.ok, true);
  assert.equal(created.aspectRatio, '9:16');
  const projectId = String(created.projectId);

  // Step 5: Agent lists, browses, and reads connected local folder
  const listed = await callTool('list_connected_folders', { projectId });
  assert.equal(listed.ok, true);
  assert.equal((listed.connectedFolders as string[]).length, 1);

  const browsed = await callTool('browse_connected_folder', { projectId });
  assert.equal(browsed.ok, true);
  const entries = browsed.entries as Array<{ name: string; path: string }>;
  assert.equal(entries.length, 1);
  assert.equal(entries[0].name, 'brief.txt');

  const read = await callTool('read_local_file', { projectId, filePath: entries[0].path });
  assert.equal(read.ok, true);
  assert.ok(((read.file as { content?: string }).content ?? '').includes('9:16 vertical'));

  // Agent creates HyperFrames scenes
  const upserted = await callTool('upsert_scenes', {
    projectId,
    scenes: [
      {
        title: 'Hero Reveal',
        startMs: 0,
        endMs: 2000,
        html: '<div class="title">LAUNCH 2026</div>'
      }
    ]
  });
  assert.equal(upserted.ok, true);
  assert.equal(upserted.sceneCount, 1);

  const uiState = await callTool('get_ui_state', { projectId });
  assert.equal(uiState.outputDir, fs.realpathSync(videosDir));
  assert.deepEqual(uiState.dimensions, { width: 1080, height: 1920 });

  // Verify assetRewriter rewrites local-asset URLs cleanly for render staging
  const project = db.getProject(projectId)!;
  const localUrl = `/api/projects/${encodeURIComponent(projectId)}/local-asset?path=${encodeURIComponent(path.join(brandDir, 'brief.txt'))}`;
  project.scenes[0].html = `<img src="${localUrl}" />`;
  const html = compileCompositionHtml(project, 0, {
    assetRewriter: () => 'assets/local_0.png'
  });
  assert.ok(html.includes('assets/local_0.png'));
  assert.ok(!html.includes('/api/projects/'));

  fs.rmSync(root, { recursive: true, force: true });
});

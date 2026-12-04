import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { AgentInstallerService } from './agentInstaller.js';
import { CommandBus } from './commandBus.js';
import { FramecraftDb } from './db.js';

test('AgentInstallerService: cards listing, model configuration, and native agent connection', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'framecraft-installer-test-'));
  const originalHome = process.env.USERPROFILE || process.env.HOME || '';
  // Point HOME/USERPROFILE to temp dir so agent sandbox and state live in isolated test directory
  process.env.USERPROFILE = tmpDir;
  process.env.HOME = tmpDir;

  const db = new FramecraftDb(path.join(tmpDir, 'test.db'));
  const bus = new CommandBus(db);

  let installedSkillFor: string | null = null;
  const installer = new AgentInstallerService(bus, (agentId) => {
    installedSkillFor = agentId;
  });

  // Verify all 6 expected agent cards are listed with initial states
  const cards = installer.listAgentCards();
  assert.equal(cards.length, 6);
  const ids = cards.map((c) => c.id);
  assert.deepEqual(ids, ['codex', 'claude', 'opencode', 'antigravity', 'cursor', 'arena']);

  // Verify model update
  const updatedCards = installer.setModel('claude', 'claude-3-5-haiku-latest');
  const claudeCard = updatedCards.find((c) => c.id === 'claude');
  assert.equal(claudeCard?.selectedModel, 'claude-3-5-haiku-latest');

  // Verify native agent connect flow
  const connectedCards = await installer.connectAgent('antigravity');
  assert.equal(installedSkillFor, 'antigravity');
  const agCard = connectedCards.find((c) => c.id === 'antigravity');
  assert.equal(agCard?.status, 'connected');

  // Verify disconnect flow
  const disconnectedCards = installer.disconnectAgent('antigravity');
  const agCardAfter = disconnectedCards.find((c) => c.id === 'antigravity');
  assert.notEqual(agCardAfter?.status, 'connected');

  // Restore env & cleanup
  process.env.USERPROFILE = originalHome;
  process.env.HOME = originalHome;
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

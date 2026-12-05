#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { runChecklist } from './server/checklist.js';
import { CommandBus } from './server/commandBus.js';
import { getConfigPath, getDataDir, getPublicConfig, loadConfig } from './server/config.js';
import { FramecraftDb } from './server/db.js';
import { createFramecraftServer } from './server/http.js';
import { generateSkillMarkdown } from './server/mcp.js';
import { probeAcpProviders, installManagedAcpAgent } from './server/acp/registry.js';

function parseFlag(args: string[], name: string): string | undefined {
  const idx = args.indexOf(name);
  return idx >= 0 ? args[idx + 1] : undefined;
}

async function runStdioBridge(port: number, host: string, localToken?: string): Promise<void> {
  const url = `http://${host}:${port}/mcp`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (localToken) {
    headers.Authorization = `Bearer ${localToken}`;
  }
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: trimmed
      });
      const text = await res.text();
      process.stdout.write(`${text}\n`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32000, message: msg } })}\n`);
    }
  }
}

function installSkillForAgent(agent: string, port: number): void {
  const md = generateSkillMarkdown(port);
  const home = os.homedir();
  const targets: Record<string, string> = {
    claude: path.join(home, '.claude', 'skills', 'framecraft', 'SKILL.md'),
    codex: path.join(home, '.codex', 'skills', 'framecraft', 'SKILL.md'),
    opencode: path.join(process.cwd(), '.opencode', 'skills', 'framecraft', 'SKILL.md'),
    antigravity: path.join(home, '.gemini', 'antigravity', 'skills', 'framecraft', 'SKILL.md'),
    cursor: path.join(home, '.cursor', 'skills', 'framecraft', 'SKILL.md')
  };

  if (agent === 'arena') {
    console.log('Arena runs in a remote cloud sandbox and cannot reach 127.0.0.1 directly.');
    console.log(`Expose http://127.0.0.1:${port}/mcp with a local tunnel (e.g. cloudflared/ngrok) and add that URL as an MCP server in Arena.`);
    return;
  }

  const dest = targets[agent] ?? targets.claude;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, md, 'utf8');
  console.log(`Installed framecraft SKILL.md for ${agent} at: ${dest}`);
  console.log(`MCP Streamable HTTP endpoint: http://127.0.0.1:${port}/mcp`);
  console.log(`MCP stdio bridge command:     npx @framecraft/cli mcp-stdio`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const cmd = args[0] ?? 'start';
  const cfg = loadConfig();
  const port = Number(parseFlag(args, '--port') ?? cfg.port);
  const host = parseFlag(args, '--host') ?? cfg.host;

  if (cmd === 'checklist') {
    const items = await runChecklist({ port, host });
    if (args.includes('--json')) {
      console.log(JSON.stringify({ items }, null, 2));
    } else {
      for (const item of items) {
        console.log(`[${item.status.toUpperCase()}] (${item.group}) ${item.label} — ${item.detail}`);
      }
    }
    return;
  }

  if (cmd === 'init') {
    // Set up the local workspace and report what this machine can actually do.
    // Deliberately passive: creates directories and an empty database, never
    // starts a server or downloads anything.
    const dataDir = getDataDir();
    const db = new FramecraftDb();
    db.close();

    console.log('framecraft is ready.\n');
    console.log(`  Data directory  ${dataDir}`);
    console.log(`  Config file     ${getConfigPath()}`);
    console.log(`  Database        ${path.join(dataDir, 'framecraft.db')}`);
    console.log(`  Node            ${process.version}`);
    console.log(`  Platform        ${process.platform} ${process.arch}`);

    const providers = await probeAcpProviders();
    const ready = providers.filter((p) => p.installed);
    console.log(`\n  Headless agents ${ready.length} of ${providers.length} ready`);
    for (const p of ready) console.log(`    - ${p.id} (${p.version ?? p.source})`);
    if (ready.length === 0) {
      console.log('    Install one with: framecraft acp install claude');
    }

    console.log('\nNext:');
    console.log(`  framecraft start            open the studio at http://127.0.0.1:${port}`);
    console.log('  framecraft checklist        verify Chrome, FFmpeg and disk space');
    console.log('  framecraft acp install <id> add a headless agent adapter\n');
    return;
  }

  if (cmd === 'config') {
    console.log(JSON.stringify(getPublicConfig({ ...cfg, port, host }), null, 2));
    return;
  }

  if (cmd === 'acp') {
    const action = args[1] ?? 'list';

    if (action === 'list') {
      const providers = await probeAcpProviders();
      for (const p of providers) {
        const where = p.binaryPath ?? 'not installed';
        const ver = p.version ? ` (${p.version})` : '';
        console.log(`[${p.installed ? 'READY' : '  -- '}] ${p.id.padEnd(12)} ${p.transport.padEnd(18)} ${where}${ver}`);
      }
      console.log('\nInstall an adapter with: framecraft acp install <id>');
      return;
    }

    if (action === 'install') {
      const providerId = args[2];
      if (!providerId) {
        console.error('Usage: framecraft acp install <claude|opencode|cursor|antigravity>');
        process.exitCode = 1;
        return;
      }
      console.log(`Installing ACP adapter for ${providerId} into the managed tools directory...`);
      const result = await installManagedAcpAgent(providerId, {
        version: parseFlag(args, '--version'),
        onLog: (line) => {
          const trimmed = line.trim();
          if (trimmed) console.log(trimmed);
        }
      });
      if (result.ok) {
        console.log(`\nInstalled: ${result.binaryPath}`);
        if (result.version) console.log(`Version:   ${result.version}`);
        console.log(`Directory: ${result.dir}`);
      } else {
        console.error(`\nInstall failed: ${result.error}`);
        process.exitCode = 1;
      }
      return;
    }

    console.error('Unknown acp action. Use: framecraft acp list | framecraft acp install <id>');
    process.exitCode = 1;
    return;
  }

  if (cmd === 'install-skill') {
    const agent = (parseFlag(args, '--agent') ?? 'claude').toLowerCase();
    installSkillForAgent(agent, port);
    return;
  }

  if (cmd === 'mcp-stdio') {
    await runStdioBridge(port, host, cfg.localToken);
    return;
  }

  // Default: start local server
  const db = new FramecraftDb();
  const bus = new CommandBus(db);
  const server = createFramecraftServer({ config: { ...cfg, port, host }, db, bus });

  server.listen(port, host, () => {
    console.log(`framecraft running at http://${host}:${port}`);
    console.log(`MCP endpoint:         http://${host}:${port}/mcp`);
    console.log(`Agent skill doc:      http://${host}:${port}/skill.md`);
  });

  const shutdown = () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

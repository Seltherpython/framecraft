import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { getDataDir } from './config.js';
import type { AgentSessionInfo, ChecklistItem } from '../shared/contracts.js';

function commandExists(cmd: string, args: string[] = ['-version']): string | null {
  try {
    const out = execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 4000 });
    return out.split(/\r?\n/)[0]?.trim() || 'found';
  } catch {
    return null;
  }
}

function findChrome(): string | null {
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
        ]
      : process.platform === 'darwin'
        ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
        : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function checkPortFree(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => {
      srv.close(() => resolve(true));
    });
    srv.listen(port, host);
  });
}

export async function runChecklist(opts: {
  port: number;
  host: string;
  serverRunning?: boolean;
  agentSession?: AgentSessionInfo;
  viewerCount?: number;
}): Promise<ChecklistItem[]> {
  const items: ChecklistItem[] = [];

  // 1. Node version >= 22.19
  const [major, minor] = process.versions.node.split('.').map(Number);
  const nodeOk = major > 22 || (major === 22 && minor >= 19);
  items.push({
    id: 'render.node',
    group: 'RENDER',
    label: 'Node.js >= 22.19',
    status: nodeOk ? 'pass' : 'fail',
    blocking: true,
    autoFixable: false,
    userAction: nodeOk ? undefined : 'Install Node.js 22.19 or newer.',
    helpUrl: 'https://nodejs.org/',
    detail: `Detected Node v${process.versions.node}`
  });

  // 2. Chrome / Edge for headless frame capture
  const chromePath = findChrome();
  items.push({
    id: 'render.chrome',
    group: 'RENDER',
    label: 'Chromium / Chrome browser',
    status: chromePath ? 'pass' : 'warn',
    blocking: false,
    autoFixable: false,
    userAction: chromePath ? undefined : 'Install Google Chrome or Chromium for local video export.',
    helpUrl: 'https://www.google.com/chrome/',
    detail: chromePath ?? 'Not found in default paths (live browser preview still works)'
  });

  // 3. FFmpeg
  const ffmpegVer = commandExists('ffmpeg', ['-version']);
  items.push({
    id: 'render.ffmpeg',
    group: 'RENDER',
    label: 'FFmpeg encoder',
    status: ffmpegVer ? 'pass' : 'warn',
    blocking: false,
    autoFixable: false,
    userAction: ffmpegVer ? undefined : 'Install FFmpeg and add it to PATH to export MP4/WebM/MOV/GIF.',
    helpUrl: 'https://ffmpeg.org/download.html',
    detail: ffmpegVer ?? 'Not found on PATH (live browser preview still works)'
  });

  // 4. Data directory writable
  const dataDir = getDataDir();
  let writable = false;
  try {
    const probe = path.join(dataDir, '.write-probe');
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    writable = true;
  } catch {
    writable = false;
  }
  items.push({
    id: 'storage.datadir',
    group: 'STORAGE',
    label: 'Local data directory writable',
    status: writable ? 'pass' : 'fail',
    blocking: true,
    autoFixable: false,
    detail: dataDir
  });

  // 5. Port availability
  const portOk = opts.serverRunning ? true : await checkPortFree(opts.port, opts.host);
  items.push({
    id: 'render.port',
    group: 'RENDER',
    label: `Local port ${opts.port} (${opts.host})`,
    status: portOk ? 'pass' : 'fail',
    blocking: true,
    autoFixable: false,
    detail: opts.serverRunning
      ? `Listening on http://${opts.host}:${opts.port}`
      : portOk
        ? 'Port is free'
        : `Port ${opts.port} is already in use`
  });

  // 6. Agent connection
  const agentConnected = Boolean(opts.agentSession?.connected);
  items.push({
    id: 'agent.mcp',
    group: 'AGENT',
    label: 'MCP coding agent connected',
    status: agentConnected ? 'pass' : 'warn',
    blocking: false,
    autoFixable: true,
    fixCommand: 'npx @framecraft/cli install-skill',
    userAction: agentConnected
      ? undefined
      : 'Connect any MCP-capable agent to /mcp or run `npx @framecraft/cli install-skill`.',
    detail: agentConnected
      ? `Connected: ${opts.agentSession?.agentName ?? 'MCP Agent'}${opts.agentSession?.modelName ? ` (${opts.agentSession.modelName})` : ''}`
      : 'No agent connected yet (viewer mode)'
  });

  // 7. Browser viewer
  const viewers = opts.viewerCount ?? 0;
  items.push({
    id: 'viewer.tab',
    group: 'VIEWER',
    label: 'Browser preview tab connected',
    status: viewers > 0 ? 'pass' : 'warn',
    blocking: false,
    autoFixable: false,
    detail: viewers > 0 ? `${viewers} active preview tab(s)` : 'Open the local URL in your browser to watch live'
  });

  return items;
}

import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { CommandBus } from './commandBus.js';
import type { FramecraftDb } from './db.js';
import { generateSkillMarkdown } from './mcp.js';

const execFileAsync = promisify(execFile);

export type AgentRunState = 'idle' | 'thinking' | 'executing_tool' | 'error';

export interface AgentRuntimeStatus {
  state: AgentRunState;
  providerId?: string;
  providerName?: string;
  modelName?: string;
  pid?: number;
  startedAt?: string;
  lastError?: string;
  turnsCompleted: number;
  lastDurationMs?: number;
}

const ANSI_REGEX = /\x1B\[[0-?]*[ -/]*[@-~]/g;

function stripAnsi(text: string): string {
  return text.replace(ANSI_REGEX, '');
}

export class HeadlessAgentRuntime {
  private activeProc: ChildProcess | null = null;
  private status: AgentRuntimeStatus = {
    state: 'idle',
    turnsCompleted: 0
  };

  constructor(
    private db: FramecraftDb,
    private bus: CommandBus,
    private port: number
  ) {}

  getStatus(): AgentRuntimeStatus {
    return { ...this.status };
  }

  private broadcastStatus(): void {
    this.bus.emit({
      actor: 'system',
      action: 'runtime_status',
      payload: this.getStatus()
    });
  }

  /**
   * Real local CLI health check: runs `<cli> --version` and measures latency.
   * Zero fake data; reports exact OS result.
   */
  async testProvider(cliCommand: string): Promise<{
    ok: boolean;
    latencyMs: number;
    version?: string;
    error?: string;
  }> {
    const t0 = Date.now();
    try {
      const { stdout, stderr } = await execFileAsync(cliCommand, ['--version'], {
        timeout: 6000,
        shell: process.platform === 'win32'
      });
      const out = stripAnsi((stdout || stderr || '').trim()).split(/\r?\n/)[0] || 'CLI ready';
      return { ok: true, latencyMs: Date.now() - t0, version: out };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - t0,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }

  /**
   * One-click server-side skill installation for local coding agents.
   */
  installSkill(agentId: string): { ok: boolean; path?: string; message: string } {
    const md = generateSkillMarkdown(this.port);
    const home = os.homedir();
    const targets: Record<string, string> = {
      claude: path.join(home, '.claude', 'skills', 'framecraft', 'SKILL.md'),
      codex: path.join(home, '.codex', 'skills', 'framecraft', 'SKILL.md'),
      opencode: path.join(process.cwd(), '.opencode', 'skills', 'framecraft', 'SKILL.md'),
      antigravity: path.join(home, '.gemini', 'antigravity', 'skills', 'framecraft', 'SKILL.md'),
      cursor: path.join(home, '.cursor', 'skills', 'framecraft', 'SKILL.md')
    };

    if (agentId === 'arena') {
      return {
        ok: true,
        message: `Arena runs in a remote cloud sandbox. Expose http://127.0.0.1:${this.port}/mcp via a local tunnel (cloudflared/ngrok) and register it in Arena.`
      };
    }

    const dest = targets[agentId] ?? targets.claude;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, md, 'utf8');
    return { ok: true, path: dest, message: `Installed framecraft SKILL.md at ${dest}` };
  }

  /**
   * Spawns the user's selected local coding agent CLI headlessly (T3 Code pattern)
   * using their existing local CLI login (zero API keys in framecraft).
   */
  startHeadlessRun(opts: {
    projectId: string;
    prompt: string;
    providerId: string;
    providerName: string;
    cliCommand: string;
    modelName?: string;
  }): AgentRuntimeStatus {
    if (this.activeProc) {
      throw new Error('An agent run is already in progress. Stop it first.');
    }

    const project = this.db.getProject(opts.projectId);
    if (!project) {
      throw new Error(`Project not found: ${opts.projectId}`);
    }

    const notes = this.bus.consumePendingNotes(opts.projectId);
    const notesBlock =
      notes.length > 0
        ? `\nPending user notes:\n${notes.map((n) => `- ${n.text}`).join('\n')}`
        : '';

    const fullPrompt = [
      `You are connected to framecraft (local MCP server at http://127.0.0.1:${this.port}/mcp).`,
      `Active project: "${project.title}" (id: ${project.id}, mode: ${project.mode}, aspect: ${project.aspectRatio}, style: ${project.styleId}, scenes: ${project.scenes.length}).`,
      notesBlock,
      `User instruction: ${opts.prompt}`,
      `Use the framecraft MCP tools (especially upsert_scenes with thought) to update the composition live, and print concise reasoning.`
    ]
      .filter(Boolean)
      .join('\n');

    const { cmd, args } = this.buildCliArgs(opts.providerId, opts.cliCommand, fullPrompt, opts.modelName);

    const startedAt = Date.now();
    this.status = {
      state: 'thinking',
      providerId: opts.providerId,
      providerName: opts.providerName,
      modelName: opts.modelName,
      startedAt: new Date(startedAt).toISOString(),
      turnsCompleted: this.status.turnsCompleted
    };
    this.bus.markAgentActivity({ agentName: opts.providerName, modelName: opts.modelName });
    this.bus.recordActivity({
      projectId: opts.projectId,
      actor: 'user',
      kind: 'action',
      title: `Prompt → ${opts.providerName}${opts.modelName ? ` (${opts.modelName})` : ''}`,
      detail: opts.prompt
    });
    this.broadcastStatus();

    const proc = spawn(cmd, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32'
    });
    this.activeProc = proc;
    this.status.pid = proc.pid;
    this.broadcastStatus();

    let stdoutBuffer = '';
    let stderrBuffer = '';

    proc.stdout?.on('data', (chunk: Buffer) => {
      const text = stripAnsi(chunk.toString('utf8'));
      stdoutBuffer += text;
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        this.handleStreamLine(opts.projectId, opts.providerName, trimmed);
      }
    });

    proc.stderr?.on('data', (chunk: Buffer) => {
      stderrBuffer += stripAnsi(chunk.toString('utf8'));
    });

    proc.on('error', (err) => {
      this.activeProc = null;
      this.status = {
        ...this.status,
        state: 'error',
        pid: undefined,
        lastError: err.message,
        lastDurationMs: Date.now() - startedAt
      };
      this.bus.recordActivity({
        projectId: opts.projectId,
        actor: 'system',
        kind: 'error',
        title: `Failed to launch ${opts.cliCommand}`,
        detail: `${err.message}. Ensure "${opts.cliCommand}" is installed and signed in on your machine, or connect via MCP directly.`
      });
      this.broadcastStatus();
    });

    proc.on('close', (code) => {
      this.activeProc = null;
      if (stdoutBuffer.trim()) {
        this.handleStreamLine(opts.projectId, opts.providerName, stdoutBuffer.trim());
      }
      const durationMs = Date.now() - startedAt;
      if (code === 0) {
        this.status = {
          ...this.status,
          state: 'idle',
          pid: undefined,
          turnsCompleted: this.status.turnsCompleted + 1,
          lastDurationMs: durationMs
        };
        this.bus.recordActivity({
          projectId: opts.projectId,
          actor: 'agent',
          agentId: opts.providerName,
          kind: 'system',
          title: `Agent turn finished (${(durationMs / 1000).toFixed(1)}s)`,
          detail: 'Ready for next instruction.'
        });
      } else {
        const errDetail = stderrBuffer.trim() || `Process exited with code ${code}`;
        const isQuota = /quota|rate.?limit|429|credit|billing/i.test(errDetail);
        this.status = {
          ...this.status,
          state: 'error',
          pid: undefined,
          lastError: errDetail,
          lastDurationMs: durationMs
        };
        this.bus.recordActivity({
          projectId: opts.projectId,
          actor: 'agent',
          agentId: opts.providerName,
          kind: 'error',
          title: isQuota ? 'Agent Quota / Rate Limit Reached' : `${opts.providerName} exited (${code})`,
          detail: errDetail.slice(0, 1200)
        });
      }
      this.broadcastStatus();
    });

    return this.getStatus();
  }

  private handleStreamLine(projectId: string, providerName: string, line: string): void {
    // Try NDJSON structured output first (e.g. Claude Code stream-json)
    if (line.startsWith('{') && line.endsWith('}')) {
      try {
        const obj = JSON.parse(line) as Record<string, unknown>;
        if (obj.type === 'tool_use' || obj.tool) {
          this.status.state = 'executing_tool';
          this.broadcastStatus();
          this.bus.recordActivity({
            projectId,
            actor: 'agent',
            agentId: providerName,
            kind: 'action',
            title: `Tool: ${String(obj.name ?? obj.tool ?? 'invocation')}`,
            detail: JSON.stringify(obj.input ?? obj.arguments ?? {}).slice(0, 600)
          });
          return;
        }
        const text =
          (typeof obj.text === 'string' && obj.text) ||
          (typeof obj.content === 'string' && obj.content) ||
          (typeof obj.message === 'string' && obj.message);
        if (text) {
          this.bus.recordActivity({
            projectId,
            actor: 'agent',
            agentId: providerName,
            kind: 'thought',
            title: `${providerName} · Thinking`,
            detail: text.slice(0, 1200)
          });
          return;
        }
      } catch {
        // Fall through to plain line
      }
    }

    this.bus.recordActivity({
      projectId,
      actor: 'agent',
      agentId: providerName,
      kind: 'thought',
      title: `${providerName}`,
      detail: line.slice(0, 1200)
    });
  }

  private buildCliArgs(
    providerId: string,
    cliCommand: string,
    prompt: string,
    modelName?: string
  ): { cmd: string; args: string[] } {
    if (providerId === 'claude') {
      const args = ['-p', prompt, '--output-format', 'stream-json'];
      if (modelName && !modelName.toLowerCase().includes('any')) {
        args.push('--model', modelName);
      }
      return { cmd: cliCommand, args };
    }
    if (providerId === 'codex') {
      const args = ['exec', prompt];
      if (modelName && !modelName.toLowerCase().includes('any')) {
        args.push('-m', modelName);
      }
      return { cmd: cliCommand, args };
    }
    if (providerId === 'opencode') {
      return { cmd: cliCommand, args: ['run', prompt] };
    }
    return { cmd: cliCommand, args: [prompt] };
  }

  stop(): AgentRuntimeStatus {
    if (this.activeProc) {
      this.activeProc.kill();
      this.activeProc = null;
    }
    this.status = { ...this.status, state: 'idle', pid: undefined };
    this.broadcastStatus();
    return this.getStatus();
  }
}

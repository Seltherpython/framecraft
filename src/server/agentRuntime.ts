import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { DimensionsByAspect } from '../shared/contracts.js';
import type { CommandBus } from './commandBus.js';
import { getDataDir, getDefaultVideosDir } from './config.js';
import type { FramecraftDb } from './db.js';
import { summarizeConnectedFolders } from './localFolders.js';
import { generateSkillMarkdown } from './mcp.js';
import {
  expandTilde,
  parseLaunchArgs,
  wireAgentMcpConfig,
  writeRuntimeMcpConfigFile,
  type AgentProviderId,
  type ProviderCredentialStore,
  type ProviderSettingsStore
} from './t3AgentConnect/index.js';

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
    private port: number,
    private credentialStore?: ProviderCredentialStore,
    private settingsStore?: ProviderSettingsStore
  ) {}

  setCredentialStore(store: ProviderCredentialStore): void {
    this.credentialStore = store;
  }

  setSettingsStore(store: ProviderSettingsStore): void {
    this.settingsStore = store;
  }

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
   * One-click server-side skill & MCP installation for local coding agents.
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
    wireAgentMcpConfig(agentId as AgentProviderId, this.port);
    return { ok: true, path: dest, message: `Installed framecraft SKILL.md & MCP config at ${dest}` };
  }

  /**
   * Spawns the user's selected local coding agent CLI headlessly using T3 Code's
   * structured streaming flags (`stream-json`, `codex exec --json`, `opencode run --format json`)
   * with framecraft's local MCP server auto-attached.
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
        ? `Pending user notes:\n${notes.map((n) => `- ${n.text}`).join('\n')}`
        : '';

    const dims = DimensionsByAspect[project.aspectRatio];
    const connectedFolders = project.connectedFolders ?? [];
    const folderSummaries = summarizeConnectedFolders(project.id, connectedFolders, 15);
    const foldersBlock =
      connectedFolders.length > 0
        ? [
            `Connected local folders (${connectedFolders.length}):`,
            ...folderSummaries.map((s) => {
              const items = s.sampleEntries
                .map((e) => `${e.name} [${e.kind}]${e.assetUrl ? ` (${e.assetUrl})` : ''}`)
                .join(', ');
              return `- ${s.folder} (${s.entryCount} items): ${items || '(empty)'}`;
            }),
            `Browse these folders with browse_connected_folder and read_local_file if you need logos, images, copy, or assets for the motion graphics.`
          ].join('\n')
        : 'Connected local folders: none.';

    const outputDir = project.outputDir || getDefaultVideosDir();

    const fullPrompt = [
      `You are connected to Frame Craft (local HyperFrames MCP studio at http://127.0.0.1:${this.port}/mcp).`,
      `Engine: HyperFrames (@hyperframes/core + @hyperframes/engine + @hyperframes/producer) — author all motion graphics as deterministic HyperFrames HTML/CSS/SVG tailored to ${project.aspectRatio} (${dims.width}x${dims.height} at ${project.fps}fps).`,
      `Active project: "${project.title}" (id: ${project.id}, aspect: ${project.aspectRatio} [${dims.width}x${dims.height}], style: ${project.styleId}, fps: ${project.fps}, scenes: ${project.scenes.length}).`,
      project.prompt ? `Project video brief: ${project.prompt}` : '',
      foldersBlock,
      `Local output folder for rendered MP4 videos: ${outputDir}`,
      notesBlock,
      `User instruction: ${opts.prompt}`,
      `Use Frame Craft MCP tools (list_connected_folders, browse_connected_folder, read_local_file, upsert_scenes with thought, and export_video when asked to render MP4) to build the HyperFrames motion graphics live.`
    ]
      .filter(Boolean)
      .join('\n');

    const providerId = opts.providerId as AgentProviderId;
    const providerSettings = this.settingsStore?.getProviderSettings(providerId);
    const globalSettings = this.settingsStore?.getGlobalSettings();

    // Ensure MCP config is wired before spawning when autoWireMcpOnConnect is enabled (T3 Code setting)
    if (globalSettings?.autoWireMcpOnConnect !== false) {
      wireAgentMcpConfig(providerId, this.port);
    }
    const mcpConfigPath = writeRuntimeMcpConfigFile(path.join(getDataDir(), 'runtime'), this.port);
    const effectiveCli = providerSettings?.binaryPath
      ? expandTilde(providerSettings.binaryPath)
      : opts.cliCommand;
    const { cmd, args: baseArgs } = this.buildCliArgs(
      opts.providerId,
      effectiveCli,
      fullPrompt,
      opts.modelName,
      mcpConfigPath
    );
    const extraArgs = providerSettings?.launchArgs ? parseLaunchArgs(providerSettings.launchArgs) : [];
    const args = [...extraArgs, ...baseArgs];

    const env: NodeJS.ProcessEnv = this.settingsStore
      ? this.settingsStore.buildProviderEnv(providerId, { ...process.env, NO_COLOR: '1' })
      : { ...process.env, NO_COLOR: '1' };
    // Forward Codex PKCE OAuth access token if present and not overridden
    if (opts.providerId === 'codex' && this.credentialStore) {
      const creds = this.credentialStore.readCredentials('codex');
      if (creds?.accessToken && creds.expiresAt > Date.now() && !env.OPENAI_ACCESS_TOKEN) {
        env.OPENAI_ACCESS_TOKEN = creds.accessToken;
      }
    }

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
      shell: process.platform === 'win32',
      env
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
        detail: `${err.message}. Open Connect Agent to install/sign in to ${opts.providerName}, or connect via MCP directly.`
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
    if (line.startsWith('{') && line.endsWith('}')) {
      try {
        const obj = JSON.parse(line) as Record<string, unknown>;

        // Claude stream-json assistant blocks
        if (obj.type === 'assistant' && obj.message && typeof obj.message === 'object') {
          const msg = obj.message as { content?: Array<Record<string, unknown>> };
          if (Array.isArray(msg.content)) {
            for (const block of msg.content) {
              if (block.type === 'tool_use') {
                this.status.state = 'executing_tool';
                this.broadcastStatus();
                this.bus.recordActivity({
                  projectId,
                  actor: 'agent',
                  agentId: providerName,
                  kind: 'action',
                  title: `Tool: ${String(block.name ?? 'invocation')}`,
                  detail: JSON.stringify(block.input ?? {}).slice(0, 600)
                });
              } else if (block.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
                this.bus.recordActivity({
                  projectId,
                  actor: 'agent',
                  agentId: providerName,
                  kind: 'thought',
                  title: `${providerName} · Response`,
                  detail: block.text.slice(0, 1200)
                });
              }
            }
            return;
          }
        }

        // Codex exec --json item events
        if (
          (obj.type === 'item.completed' || obj.type === 'item.started') &&
          obj.item &&
          typeof obj.item === 'object'
        ) {
          const item = obj.item as Record<string, unknown>;
          if (item.type === 'mcp_tool_call' || item.type === 'command_execution') {
            this.status.state = 'executing_tool';
            this.broadcastStatus();
            this.bus.recordActivity({
              projectId,
              actor: 'agent',
              agentId: providerName,
              kind: 'action',
              title: `Tool: ${String(item.tool ?? item.command ?? item.type)}`,
              detail: JSON.stringify(item.arguments ?? item.output ?? '').slice(0, 600)
            });
            return;
          }
          if (typeof item.text === 'string' && item.text.trim()) {
            this.bus.recordActivity({
              projectId,
              actor: 'agent',
              agentId: providerName,
              kind: 'thought',
              title: `${providerName} · ${item.type === 'reasoning' ? 'Thinking' : 'Message'}`,
              detail: item.text.slice(0, 1200)
            });
            return;
          }
        }

        // Generic tool_use / text JSON events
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
          (typeof obj.result === 'string' && obj.result) ||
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
        return;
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
    modelName?: string,
    mcpConfigPath?: string
  ): { cmd: string; args: string[] } {
    if (providerId === 'claude') {
      const args = ['-p', prompt, '--output-format', 'stream-json', '--verbose'];
      if (mcpConfigPath) {
        args.push('--mcp-config', mcpConfigPath);
      }
      if (modelName && !modelName.toLowerCase().includes('any')) {
        args.push('--model', modelName);
      }
      return { cmd: cliCommand, args };
    }
    if (providerId === 'codex') {
      const args = ['exec', '--json', prompt];
      if (modelName && !modelName.toLowerCase().includes('any')) {
        args.push('-m', modelName);
      }
      return { cmd: cliCommand, args };
    }
    if (providerId === 'opencode') {
      const args = ['run', '--format', 'json', prompt];
      if (modelName && !modelName.toLowerCase().includes('default')) {
        args.push('-m', modelName);
      }
      return { cmd: cliCommand, args };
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

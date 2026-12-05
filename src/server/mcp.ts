import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  AspectRatioSchema,
  DimensionsByAspect,
  EffortHintSchema,
  ExportFormatSchema,
  ProjectModeSchema,
  SceneSchema,
  type Project
} from '../shared/contracts.js';
import { STYLE_PRESETS } from '../styles/index.js';
import { getDefaultVideosDir, getMediaDir } from './config.js';
import { runChecklist } from './checklist.js';
import type { CommandBus } from './commandBus.js';
import type { FramecraftDb } from './db.js';
import {
  browseConnectedFolder,
  ensureOutputDirectory,
  readLocalFileInConnectedFolders,
  summarizeConnectedFolders,
  validateExistingDirectory
} from './localFolders.js';
import { renderProjectLocal } from '../engine/index.js';

export interface McpToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

/**
 * Compact, token-efficient tool suite designed to minimize agent quota and compute
 * while giving full live visibility (thinking, code, cursor, preview) in the browser UI.
 */
export const MCP_TOOLS: McpToolDef[] = [
  {
    name: 'register_agent',
    description: 'Announce the connected agent, model name, and whether it supports TTS. Call once at session start.',
    inputSchema: {
      type: 'object',
      properties: {
        agentName: { type: 'string' },
        modelName: { type: 'string' },
        supportsTts: { type: 'boolean' }
      },
      required: ['agentName']
    }
  },
  {
    name: 'stream_activity',
    description: 'Mirror agent thinking or code into the live browser UI while printing it in your own chat output.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        kind: { type: 'string', enum: ['thought', 'code', 'action'] },
        title: { type: 'string' },
        detail: { type: 'string' },
        code: { type: 'string' },
        language: { type: 'string' }
      },
      required: ['kind', 'title']
    }
  },
  {
    name: 'create_video',
    description: 'Create a new 2D HyperFrames video project with a user video prompt, desired aspect ratio, optional connected local folders, and output videos folder.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        mode: { type: 'string', enum: ['create', 'edit'] },
        prompt: { type: 'string' },
        aspectRatio: { type: 'string', enum: ['16:9', '9:16', '1:1'] },
        styleId: { type: 'string' },
        targetDurationMs: { type: 'number' },
        effortHint: { type: 'string', enum: ['low', 'medium', 'high', 'max'] },
        connectedFolders: { type: 'array', items: { type: 'string' } },
        outputDir: { type: 'string' },
        thought: { type: 'string' }
      },
      required: ['title']
    }
  },
  {
    name: 'list_connected_folders',
    description: 'List all local folders connected to a project along with a summary of files inside each folder.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' }
      },
      required: ['projectId']
    }
  },
  {
    name: 'browse_connected_folder',
    description: 'Browse files and subdirectories inside one of the project\'s connected local folders.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        folderPath: { type: 'string' }
      },
      required: ['projectId']
    }
  },
  {
    name: 'read_local_file',
    description: 'Read a text/JSON/SVG/Markdown file or get metadata + local preview assetUrl for an image/video/audio file inside a connected local folder.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        filePath: { type: 'string' }
      },
      required: ['projectId', 'filePath']
    }
  },
  {
    name: 'upsert_scenes',
    description: 'Batch-create or update scenes in one call (saves quota). Renders live in browser preview with zero CPU.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        scenes: { type: 'array', items: { type: 'object' } },
        versionSummary: { type: 'string' },
        thought: { type: 'string' }
      },
      required: ['projectId', 'scenes']
    }
  },
  {
    name: 'choose_style',
    description: 'Apply a curated 2D style preset (editorial-dark, paper-ink, product-crisp, kinetic-amber).',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        styleId: { type: 'string' },
        thought: { type: 'string' }
      },
      required: ['projectId', 'styleId']
    }
  },
  {
    name: 'set_project_settings',
    description: 'Update aspectRatio, exportFormat (mp4|webm|mov|gif|png-sequence), fps, or targetDurationMs.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        aspectRatio: { type: 'string', enum: ['16:9', '9:16', '1:1'] },
        exportFormat: { type: 'string', enum: ['mp4', 'webm', 'mov', 'gif', 'png-sequence'] },
        fps: { type: 'number' },
        targetDurationMs: { type: 'number' }
      },
      required: ['projectId']
    }
  },
  {
    name: 'add_voiceover',
    description: 'Attach agent-supplied voiceover audio (local file path or base64 WAV) and optional transcript. No API keys.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        sceneId: { type: 'string' },
        audioPath: { type: 'string' },
        audioBase64: { type: 'string' },
        text: { type: 'string' },
        voiceLabel: { type: 'string' },
        durationMs: { type: 'number' }
      },
      required: ['projectId']
    }
  },
  {
    name: 'get_ui_state',
    description: 'Get compact current state: projects list or one project, available styles, unacknowledged user notes, and agent status.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' }
      }
    }
  },
  {
    name: 'get_user_notes',
    description: 'Read unacknowledged user notes and timeline range annotations for a project.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' }
      },
      required: ['projectId']
    }
  },
  {
    name: 'export_video',
    description: 'Trigger local render engine export (MP4/WebM/MOV/GIF/PNG sequence). Only call when ready to render final output.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        format: { type: 'string', enum: ['mp4', 'webm', 'mov', 'gif', 'png-sequence'] }
      },
      required: ['projectId']
    }
  },
  {
    name: 'get_setup_checklist',
    description: 'Run local environment checks (Node, Chrome, FFmpeg, storage, agent, viewer).',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'report_error',
    description: 'Surface a quota exhaustion or provider error visibly in the UI with reset information. No fallback.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        title: { type: 'string' },
        message: { type: 'string' },
        resetInfo: { type: 'string' }
      },
      required: ['title', 'message']
    }
  }
];

export function generateSkillMarkdown(port: number): string {
  const toolLines = MCP_TOOLS.map((t) => `- \`${t.name}\`: ${t.description}`).join('\n');
  return `# framecraft — HyperFrames Agent Skill

You are connected to **framecraft**, a local-first, zero-key 2D video studio powered by **HyperFrames** (\`@hyperframes/core\`, \`@hyperframes/engine\`, \`@hyperframes/producer\`), running on \`http://127.0.0.1:${port}\`.

## HyperFrames Workflow (Mandatory)
Every video edit, title, motion graphic, transition, caption, and export in Frame Craft runs on **HyperFrames**:
1. **Inspect connected local folders first:** Call \`list_connected_folders\` (and \`browse_connected_folder\` / \`read_local_file\` as needed) whenever the project has connected local folders so you incorporate the user's real brand assets, logos, copy, screenshots, or media via their returned \`assetUrl\`.
2. **Honor prompt & aspect ratio:** Read \`project.prompt\` and author HyperFrames HTML/CSS/SVG tailored to the exact \`aspectRatio\` (\`16:9\` 1920×1080, \`9:16\` 1080×1920, or \`1:1\` 1080×1080) with deterministic frame-driven motion (\`data-start\`, \`data-duration\`, explicit easing like \`spring(350, 30)\`, zero \`Math.random()\` or wall-clock timers).
3. **Batch edits:** Use \`upsert_scenes\` to write all HyperFrames scenes in a single MCP call (saving quota while updating the 60fps browser stage and multi-track NLE timeline live).
4. **Dual-UI visibility:** Pass \`thought\` on mutation calls or call \`stream_activity\` so the user watches your reasoning and HyperFrames diffs live in the Studio.
5. **Check \`pendingNotes\`:** Every tool response includes any new time-stamped user notes from the timeline. Honor them immediately without polling.
6. **Render MP4 to the user's local Videos folder:** Call \`export_video\` when the composition is ready. Frame Craft renders a deterministic MP4 straight into \`project.outputDir\` (default \`~/FrameCraft/Videos\`).

## Available MCP Tools
${toolLines}
`;
}

export class McpHandler {
  constructor(
    private db: FramecraftDb,
    private bus: CommandBus,
    private port: number,
    private host: string
  ) {}

  async handleJsonRpc(body: unknown): Promise<Record<string, unknown>> {
    const req = body as { jsonrpc?: string; id?: unknown; method?: string; params?: Record<string, unknown> };
    const id = req?.id ?? null;
    const method = req?.method ?? '';

    try {
      if (method === 'initialize') {
        this.bus.markAgentActivity({ agentName: String((req.params?.clientInfo as Record<string, unknown>)?.name ?? 'MCP Agent') });
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: { name: 'framecraft', version: '0.1.0' }
          }
        };
      }

      if (method === 'notifications/initialized' || method === 'ping') {
        this.bus.markAgentActivity();
        return { jsonrpc: '2.0', id, result: {} };
      }

      if (method === 'tools/list') {
        this.bus.markAgentActivity();
        return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
      }

      if (method === 'tools/call') {
        const name = String(req.params?.name ?? '');
        const args = (req.params?.arguments ?? {}) as Record<string, unknown>;
        this.bus.markAgentActivity();
        const data = await this.callTool(name, args);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(data) }]
          }
        };
      }

      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` }
      };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32000, message: err instanceof Error ? err.message : String(err) }
      };
    }
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const agentId = this.bus.getAgentSession().agentName ?? 'agent';
    const projectId = typeof args.projectId === 'string' ? args.projectId : undefined;

    const withNotes = (payload: Record<string, unknown>, pid?: string) => {
      const pendingNotes = this.bus.consumePendingNotes(pid ?? projectId);
      return pendingNotes.length > 0 ? { ...payload, pendingNotes } : payload;
    };

    switch (name) {
      case 'register_agent': {
        this.bus.markAgentActivity({
          agentName: String(args.agentName ?? 'MCP Agent'),
          modelName: typeof args.modelName === 'string' ? args.modelName : undefined,
          supportsTts: typeof args.supportsTts === 'boolean' ? args.supportsTts : undefined
        });
        this.bus.recordActivity({
          actor: 'agent',
          agentId: String(args.agentName ?? 'agent'),
          kind: 'system',
          title: `Agent connected: ${String(args.agentName ?? 'MCP Agent')}`,
          detail: args.modelName ? `Model: ${String(args.modelName)}` : 'Ready to build compositions.'
        });
        return { ok: true, session: this.bus.getAgentSession(), styles: STYLE_PRESETS.map((s) => s.id) };
      }

      case 'stream_activity': {
        const entry = this.bus.recordActivity({
          projectId,
          actor: 'agent',
          agentId,
          kind: (args.kind as 'thought' | 'code' | 'action') ?? 'thought',
          title: String(args.title ?? 'Working'),
          detail: String(args.detail ?? ''),
          code: typeof args.code === 'string' ? args.code : undefined,
          language: typeof args.language === 'string' ? args.language : 'html'
        });
        return withNotes({ ok: true, activityId: entry.id });
      }

      case 'create_video': {
        const id = `proj_${crypto.randomUUID().slice(0, 8)}`;
        const now = new Date().toISOString();
        const mode = ProjectModeSchema.catch('create').parse(args.mode);
        const aspectRatio = AspectRatioSchema.catch('16:9').parse(args.aspectRatio);
        const effortHint = EffortHintSchema.catch('medium').parse(args.effortHint);
        const rawFolders = Array.isArray(args.connectedFolders)
          ? args.connectedFolders.filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
          : [];
        const connectedFolders = Array.from(new Set(rawFolders.map((f) => validateExistingDirectory(f))));
        const outputDir =
          typeof args.outputDir === 'string' && args.outputDir.trim()
            ? ensureOutputDirectory(args.outputDir)
            : getDefaultVideosDir();

        this.bus.emitCursor(agentId, 'new-project', `Creating "${String(args.title)}"`);
        const project = this.bus.mutateProject({
          projectId: id,
          actor: 'agent',
          agentId,
          action: 'create_video',
          target: 'canvas',
          thought: typeof args.thought === 'string' ? args.thought : undefined,
          mutate: (): Project => ({
            id,
            mode,
            title: String(args.title ?? 'Untitled'),
            prompt: String(args.prompt ?? ''),
            aspectRatio,
            fps: 30,
            targetDurationMs: typeof args.targetDurationMs === 'number' ? Math.min(95000, Math.max(1000, args.targetDurationMs)) : 15000,
            exportFormat: 'mp4',
            styleId: typeof args.styleId === 'string' ? args.styleId : 'warm-porcelain-espresso',
            effortHint,
            connectedFolders,
            outputDir,
            scenes: [],
            createdAt: now,
            updatedAt: now
          })
        });
        return withNotes(
          {
            ok: true,
            projectId: project.id,
            title: project.title,
            aspectRatio: project.aspectRatio,
            dimensions: DimensionsByAspect[project.aspectRatio],
            connectedFolders: project.connectedFolders,
            outputDir: project.outputDir
          },
          project.id
        );
      }

      case 'list_connected_folders': {
        if (!projectId) throw new Error('projectId is required');
        const project = this.db.getProject(projectId);
        if (!project) throw new Error(`Project not found: ${projectId}`);
        const folders = project.connectedFolders ?? [];
        this.bus.emitCursor(agentId, 'local-folders', `Inspecting ${folders.length} local folder(s)`);
        return withNotes({
          ok: true,
          projectId,
          connectedFolders: folders,
          summaries: summarizeConnectedFolders(projectId, folders)
        });
      }

      case 'browse_connected_folder': {
        if (!projectId) throw new Error('projectId is required');
        const project = this.db.getProject(projectId);
        if (!project) throw new Error(`Project not found: ${projectId}`);
        const folderPath = typeof args.folderPath === 'string' ? args.folderPath : undefined;
        const result = browseConnectedFolder(project.connectedFolders ?? [], folderPath);
        this.bus.emitCursor(agentId, 'local-folders', `Browsing ${path.basename(result.folder)}`);
        return withNotes({
          ok: true,
          projectId,
          ...result,
          entries: result.entries.map((e) => ({
            ...e,
            assetUrl:
              e.kind !== 'directory'
                ? `/api/projects/${encodeURIComponent(projectId)}/local-asset?path=${encodeURIComponent(e.path)}`
                : undefined
          }))
        });
      }

      case 'read_local_file': {
        if (!projectId) throw new Error('projectId is required');
        const project = this.db.getProject(projectId);
        if (!project) throw new Error(`Project not found: ${projectId}`);
        const filePath = typeof args.filePath === 'string' ? args.filePath : '';
        if (!filePath.trim()) throw new Error('filePath is required');
        const fileInfo = readLocalFileInConnectedFolders(projectId, project.connectedFolders ?? [], filePath);
        this.bus.emitCursor(agentId, 'local-folders', `Reading ${fileInfo.name}`);
        return withNotes({ ok: true, projectId, file: fileInfo });
      }

      case 'upsert_scenes': {
        if (!projectId) throw new Error('projectId is required');
        const rawScenes = Array.isArray(args.scenes) ? args.scenes : [];
        const parsedScenes = rawScenes.map((s, idx) =>
          SceneSchema.parse({
            id: `sc_${idx + 1}`,
            order: idx,
            startMs: idx * 3000,
            endMs: (idx + 1) * 3000,
            ...(s as Record<string, unknown>)
          })
        );
        this.bus.emitCursor(agentId, 'preview-stage', `Updating ${parsedScenes.length} scene(s)`);
        const codePreview = parsedScenes
          .map((s) => `<!-- ${s.title} (${s.startMs}ms–${s.endMs}ms) -->\n${s.html}`)
          .join('\n\n')
          .slice(0, 4000);
        const updated = this.bus.mutateProject({
          projectId,
          actor: 'agent',
          agentId,
          action: 'upsert_scenes',
          target: 'timeline',
          thought: typeof args.thought === 'string' ? args.thought : `Updated ${parsedScenes.length} scene(s)`,
          codeSnippet: codePreview,
          codeLanguage: 'html',
          mutate: (cur) => {
            if (!cur) throw new Error(`Project not found: ${projectId}`);
            return { ...cur, scenes: parsedScenes };
          }
        });
        if (typeof args.versionSummary === 'string' && args.versionSummary.trim()) {
          this.bus.snapshotVersion(updated, args.versionSummary.trim());
        }
        return withNotes({ ok: true, projectId, sceneCount: updated.scenes.length });
      }

      case 'choose_style': {
        if (!projectId) throw new Error('projectId is required');
        const styleId = String(args.styleId ?? 'editorial-dark');
        this.bus.emitCursor(agentId, 'style-picker', `Style: ${styleId}`);
        const updated = this.bus.mutateProject({
          projectId,
          actor: 'agent',
          agentId,
          action: 'choose_style',
          target: 'style-picker',
          thought: typeof args.thought === 'string' ? args.thought : undefined,
          mutate: (cur) => {
            if (!cur) throw new Error(`Project not found: ${projectId}`);
            return { ...cur, styleId };
          }
        });
        return withNotes({ ok: true, projectId, styleId: updated.styleId });
      }

      case 'set_project_settings': {
        if (!projectId) throw new Error('projectId is required');
        const updated = this.bus.mutateProject({
          projectId,
          actor: 'agent',
          agentId,
          action: 'set_project_settings',
          mutate: (cur) => {
            if (!cur) throw new Error(`Project not found: ${projectId}`);
            return {
              ...cur,
              aspectRatio: args.aspectRatio ? AspectRatioSchema.parse(args.aspectRatio) : cur.aspectRatio,
              exportFormat: args.exportFormat ? ExportFormatSchema.parse(args.exportFormat) : cur.exportFormat,
              fps: typeof args.fps === 'number' ? args.fps : cur.fps,
              targetDurationMs: typeof args.targetDurationMs === 'number' ? args.targetDurationMs : cur.targetDurationMs
            };
          }
        });
        return withNotes({ ok: true, projectId, aspectRatio: updated.aspectRatio, exportFormat: updated.exportFormat });
      }

      case 'add_voiceover': {
        if (!projectId) throw new Error('projectId is required');
        const mediaDir = getMediaDir(projectId);
        const filename = `voice_${Date.now()}.wav`;
        const dest = path.join(mediaDir, filename);
        if (typeof args.audioBase64 === 'string') {
          fs.writeFileSync(dest, Buffer.from(args.audioBase64, 'base64'));
        } else if (typeof args.audioPath === 'string' && fs.existsSync(args.audioPath)) {
          fs.copyFileSync(args.audioPath, dest);
        } else {
          throw new Error('Provide audioBase64 or an existing local audioPath.');
        }
        const chunkId = `vc_${crypto.randomUUID().slice(0, 8)}`;
        this.db.addVoiceChunk({
          id: chunkId,
          projectId,
          sceneId: typeof args.sceneId === 'string' ? args.sceneId : undefined,
          text: typeof args.text === 'string' ? args.text : undefined,
          audioFile: filename,
          durationMs: typeof args.durationMs === 'number' ? args.durationMs : 3000,
          voiceLabel: typeof args.voiceLabel === 'string' ? args.voiceLabel : 'Agent Voice',
          suppliedBy: agentId,
          createdAt: new Date().toISOString()
        });
        this.bus.emit({ actor: 'agent', agentId, action: 'voiceover_added', payload: { projectId, chunkId } });
        return withNotes({ ok: true, chunkId, filename });
      }

      case 'get_ui_state': {
        if (projectId) {
          const project = this.db.getProject(projectId);
          const outputDir = project?.outputDir || getDefaultVideosDir();
          return withNotes({
            project,
            dimensions: project ? DimensionsByAspect[project.aspectRatio] : undefined,
            folderSummaries: project
              ? summarizeConnectedFolders(project.id, project.connectedFolders ?? [])
              : [],
            outputDir,
            createdVideos: project ? this.db.listJobs(project.id) : [],
            styles: STYLE_PRESETS.map((s) => ({ id: s.id, name: s.name })),
            session: this.bus.getAgentSession(),
            viewerConnected: this.bus.getViewerCount() > 0
          });
        }
        return {
          projects: this.db.listProjects().map((p) => ({
            id: p.id,
            title: p.title,
            prompt: p.prompt,
            aspectRatio: p.aspectRatio,
            connectedFolders: p.connectedFolders ?? [],
            outputDir: p.outputDir || getDefaultVideosDir(),
            sceneCount: p.scenes.length
          })),
          defaultOutputDir: getDefaultVideosDir(),
          styles: STYLE_PRESETS.map((s) => ({ id: s.id, name: s.name })),
          session: this.bus.getAgentSession(),
          viewerConnected: this.bus.getViewerCount() > 0
        };
      }

      case 'get_user_notes': {
        if (!projectId) throw new Error('projectId is required');
        return { notes: this.bus.consumePendingNotes(projectId) };
      }

      case 'export_video': {
        if (!projectId) throw new Error('projectId is required');
        const project = this.db.getProject(projectId);
        if (!project) throw new Error(`Project not found: ${projectId}`);
        const format = args.format ? ExportFormatSchema.parse(args.format) : project.exportFormat;
        const outputDir = ensureOutputDirectory(project.outputDir || getDefaultVideosDir());
        const jobId = `job_${crypto.randomUUID().slice(0, 8)}`;
        const now = new Date().toISOString();
        this.db.saveJob({ id: jobId, projectId, kind: 'render', format, status: 'running', progress: 5, createdAt: now, updatedAt: now });
        this.bus.emit({ actor: 'agent', agentId, action: 'job_update', payload: { jobId, projectId, status: 'running', progress: 5, outputDir } });

        void renderProjectLocal({
          project: { ...project, outputDir },
          outputDir,
          format,
          onProgress: (progress) => {
            const cur = this.db.getJob(jobId);
            if (!cur) return;
            this.db.saveJob({ ...cur, progress, updatedAt: new Date().toISOString() });
            this.bus.emit({ actor: 'system', action: 'job_update', payload: { jobId, projectId, status: 'running', progress, outputDir } });
          }
        })
          .then((res) => {
            const cur = this.db.getJob(jobId);
            if (!cur) return;
            this.db.saveJob({ ...cur, status: 'done', progress: 100, outputPath: res.outputPath, updatedAt: new Date().toISOString() });
            this.bus.emit({
              actor: 'system',
              action: 'job_update',
              payload: { jobId, projectId, status: 'done', progress: 100, outputPath: res.outputPath, filename: res.filename, sizeBytes: res.sizeBytes, outputDir }
            });
          })
          .catch((err) => {
            const cur = this.db.getJob(jobId);
            if (!cur) return;
            const msg = err instanceof Error ? err.message : String(err);
            this.db.saveJob({ ...cur, status: 'error', error: msg, updatedAt: new Date().toISOString() });
            this.bus.emit({ actor: 'system', action: 'job_update', payload: { jobId, projectId, status: 'error', error: msg } });
          });

        return withNotes({ ok: true, jobId, status: 'running', format, outputDir });
      }

      case 'get_setup_checklist': {
        const items = await runChecklist({
          port: this.port,
          host: this.host,
          serverRunning: true,
          agentSession: this.bus.getAgentSession(),
          viewerCount: this.bus.getViewerCount()
        });
        return { items };
      }

      case 'report_error': {
        const entry = this.bus.recordActivity({
          projectId,
          actor: 'agent',
          agentId,
          kind: 'error',
          title: String(args.title ?? 'Agent Error'),
          detail: String(args.message ?? 'An error occurred.'),
          resetInfo: typeof args.resetInfo === 'string' ? args.resetInfo : undefined
        });
        return { ok: true, activityId: entry.id };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  }
}

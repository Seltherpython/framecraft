import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  AspectRatioSchema,
  EffortHintSchema,
  ExportFormatSchema,
  ProjectModeSchema,
  SceneSchema,
  type Project
} from '../shared/contracts.js';
import { STYLE_PRESETS } from '../styles/index.js';
import { getExportsDir, getMediaDir } from './config.js';
import { runChecklist } from './checklist.js';
import type { CommandBus } from './commandBus.js';
import type { FramecraftDb } from './db.js';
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
    description: 'Create a new 2D video project (create or edit mode). Returns compact project id and state.',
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
        isProductDemo: { type: 'boolean' },
        thought: { type: 'string' }
      },
      required: ['title']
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

## HyperFrames Composition Architecture (Mandatory)
Every video edit, title, motion graphic, transition, caption, and export in framecraft runs on **HyperFrames**:
1. **HyperFrames-native scenes:** Author every scene's HTML/CSS/SVG for deterministic HyperFrames playback (\`data-start\`, \`data-duration\`, explicit frame-driven easing such as \`spring(350, 30)\`, zero non-deterministic \`Math.random()\` or wall-clock \`Date.now()\` animations).
2. **Batch edits:** Use \`upsert_scenes\` to write all HyperFrames scenes in a single MCP call (saving quota while updating the 60fps browser stage and multi-track NLE timeline live).
3. **Dual-UI visibility:** Always pass \`thought\` on mutation calls or call \`stream_activity\` so the user sees your reasoning, scene diffs, and HyperFrames HTML/CSS live in the Agent Stream while you print concise updates in your chat output.
4. **Check \`pendingNotes\`:** Every tool response automatically includes any new time-stamped user notes from the NLE timeline. Honor them immediately without polling.
5. **Zero-compute 60fps preview → HyperFrames render:** The Studio renders your HyperFrames composition live at 60fps in the cinema stage. Call \`export_video\` to render deterministic MP4, WebM, MOV, GIF, or PNG sequences through HyperFrames locally.
6. **Voiceover & Audio:** Attach real audio via \`add_voiceover\` when your agent supports TTS; otherwise generate clean captions and state plainly that TTS is unavailable.
7. **Quota/provider errors:** If your model hits a quota limit, call \`report_error\` with reset info so the UI surfaces it honestly.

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
            styleId: typeof args.styleId === 'string' ? args.styleId : 'editorial-dark',
            effortHint,
            isProductDemo: Boolean(args.isProductDemo),
            scenes: [],
            createdAt: now,
            updatedAt: now
          })
        });
        return withNotes({ ok: true, projectId: project.id, title: project.title, aspectRatio: project.aspectRatio }, project.id);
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
          return withNotes({
            project,
            styles: STYLE_PRESETS.map((s) => ({ id: s.id, name: s.name })),
            session: this.bus.getAgentSession(),
            viewerConnected: this.bus.getViewerCount() > 0
          });
        }
        return {
          projects: this.db.listProjects().map((p) => ({ id: p.id, title: p.title, mode: p.mode, sceneCount: p.scenes.length })),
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
        const jobId = `job_${crypto.randomUUID().slice(0, 8)}`;
        const now = new Date().toISOString();
        this.db.saveJob({ id: jobId, projectId, kind: 'render', format, status: 'running', progress: 5, createdAt: now, updatedAt: now });
        this.bus.emit({ actor: 'agent', agentId, action: 'job_update', payload: { jobId, status: 'running', progress: 5 } });

        void renderProjectLocal({
          project,
          outputDir: getExportsDir(projectId),
          format,
          onProgress: (progress) => {
            const cur = this.db.getJob(jobId);
            if (!cur) return;
            this.db.saveJob({ ...cur, progress, updatedAt: new Date().toISOString() });
            this.bus.emit({ actor: 'system', action: 'job_update', payload: { jobId, status: 'running', progress } });
          }
        })
          .then((res) => {
            const cur = this.db.getJob(jobId);
            if (!cur) return;
            this.db.saveJob({ ...cur, status: 'done', progress: 100, outputPath: res.outputPath, updatedAt: new Date().toISOString() });
            this.bus.emit({ actor: 'system', action: 'job_update', payload: { jobId, status: 'done', progress: 100, outputPath: res.outputPath } });
          })
          .catch((err) => {
            const cur = this.db.getJob(jobId);
            if (!cur) return;
            const msg = err instanceof Error ? err.message : String(err);
            this.db.saveJob({ ...cur, status: 'error', error: msg, updatedAt: new Date().toISOString() });
            this.bus.emit({ actor: 'system', action: 'job_update', payload: { jobId, status: 'error', error: msg } });
          });

        return withNotes({ ok: true, jobId, status: 'running', format });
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

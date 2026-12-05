import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileCompositionHtml, renderProjectLocal } from '../engine/index.js';
import { AspectRatioSchema, ExportFormatSchema, ProjectModeSchema, type Project } from '../shared/contracts.js';
import { STYLE_PRESETS } from '../styles/index.js';
import { runChecklist } from './checklist.js';
import type { CommandBus } from './commandBus.js';
import { getExportsDir, getMediaDir, getPublicConfig, type AppConfig } from './config.js';
import type { FramecraftDb } from './db.js';
import { generateSkillMarkdown, McpHandler } from './mcp.js';
import { detectLocalProviders } from './providers.js';
import { HeadlessAgentRuntime } from './agentRuntime.js';
import { AgentInstallerService } from './agentInstaller.js';
import type { AgentProviderId, ProviderAuthResponse } from './t3AgentConnect/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIST_DIR = path.resolve(__dirname, '..', 'web');

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.wav': 'audio/wav',
  '.json': 'application/json; charset=utf-8'
};

async function readBody(req: http.IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

export function createFramecraftServer(opts: {
  config: AppConfig;
  db: FramecraftDb;
  bus: CommandBus;
}): http.Server {
  const { config, db, bus } = opts;
  const mcp = new McpHandler(db, bus, config.port, config.host);
  const runtime = new HeadlessAgentRuntime(db, bus, config.port);
  const installer = new AgentInstallerService(
    bus,
    (agentId) => {
      runtime.installSkill(agentId);
    },
    config.port
  );
  runtime.setCredentialStore(installer.authService.getCredentialStore());
  void installer.probeAll().catch(() => {
    // Non-blocking startup probe
  });

  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
    const pathname = url.pathname;
    const method = req.method ?? 'GET';

    // Agent-readable docs
    if (method === 'GET' && (pathname === '/skill.md' || pathname === '/llms.txt')) {
      const md = generateSkillMarkdown(config.port);
      res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8' });
      res.end(md);
      return;
    }

    // MCP Streamable HTTP endpoint
    if (pathname === '/mcp') {
      if (config.host !== '127.0.0.1' && config.host !== 'localhost') {
        const auth = req.headers.authorization;
        if (auth !== `Bearer ${config.localToken}`) {
          sendJson(res, 401, { error: 'Unauthorized' });
          return;
        }
      }
      if (method === 'POST') {
        try {
          const raw = (await readBody(req)).toString('utf8');
          const parsed = JSON.parse(raw);
          const reply = await mcp.handleJsonRpc(parsed);
          sendJson(res, 200, reply);
        } catch (err) {
          sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: String(err) } });
        }
        return;
      }
      sendJson(res, 200, { status: 'ready', endpoint: '/mcp', protocol: 'MCP Streamable HTTP' });
      return;
    }

    // SSE live stream
    if (method === 'GET' && pathname === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive'
      });
      res.write(`data: ${JSON.stringify({ actor: 'system', action: 'hello', payload: { session: bus.getAgentSession() }, timestamp: new Date().toISOString() })}\n\n`);
      const unsub = bus.subscribe((ev) => {
        res.write(`data: ${JSON.stringify(ev)}\n\n`);
      });
      const keepAlive = setInterval(() => res.write(': ping\n\n'), 15000);
      req.on('close', () => {
        clearInterval(keepAlive);
        unsub();
      });
      return;
    }

    // API routes
    if (pathname.startsWith('/api/')) {
      try {
        if (method === 'GET' && pathname === '/api/bootstrap') {
          const session = bus.getAgentSession();
          sendJson(res, 200, {
            config: getPublicConfig(config),
            projects: db.listProjects(),
            styles: STYLE_PRESETS,
            session,
            runtimeStatus: runtime.getStatus(),
            agentCards: installer.listAgentCards(),
            providers: detectLocalProviders(session.agentName),
            activity: db.listActivity(undefined, 80),
            mcpUrl: `http://${config.host}:${config.port}/mcp`
          });
          return;
        }

        if (method === 'GET' && pathname === '/api/agents') {
          if (url.searchParams.get('refresh') === '1') {
            const cards = await installer.probeAll();
            sendJson(res, 200, { cards });
            return;
          }
          sendJson(res, 200, { cards: installer.listAgentCards() });
          return;
        }

        if (method === 'POST' && pathname === '/api/agents/probe') {
          const raw = (await readBody(req)).toString('utf8').trim();
          const body = raw ? (JSON.parse(raw) as { agentId?: AgentProviderId }) : {};
          if (body.agentId) {
            const probe = await installer.probeOne(body.agentId);
            sendJson(res, 200, { probe, cards: installer.listAgentCards() });
          } else {
            const cards = await installer.probeAll();
            sendJson(res, 200, { cards });
          }
          return;
        }

        if (method === 'POST' && pathname === '/api/agents/test') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as { agentId?: AgentProviderId };
          if (!body.agentId) return sendJson(res, 400, { error: 'agentId is required' });
          const result = await installer.testConnection(body.agentId);
          sendJson(res, 200, { ...result, cards: installer.listAgentCards() });
          return;
        }

        if (method === 'POST' && pathname === '/api/agents/connect') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as {
            agentId?: string;
            methodId?: string;
            returnUrl?: string;
          };
          if (!body.agentId) return sendJson(res, 400, { error: 'agentId is required' });
          const cards = await installer.connectAgent(body.agentId, {
            methodId: body.methodId,
            returnUrl: body.returnUrl
          });
          sendJson(res, 200, { cards });
          return;
        }

        if (method === 'POST' && pathname === '/api/agents/respond') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as {
            agentId?: AgentProviderId;
            flowId?: string;
            response?: ProviderAuthResponse;
          };
          if (!body.agentId || !body.response) {
            return sendJson(res, 400, { error: 'agentId and response are required' });
          }
          const result = await installer.respondAuth({
            agentId: body.agentId,
            flowId: body.flowId,
            response: body.response
          });
          sendJson(res, 200, result);
          return;
        }

        if (method === 'POST' && pathname === '/api/agents/complete') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as {
            agentId?: AgentProviderId;
            flowId?: string;
            callbackUrl?: string;
          };
          if (!body.agentId || !body.callbackUrl) {
            return sendJson(res, 400, { error: 'agentId and callbackUrl are required' });
          }
          const result = await installer.completeAuth({
            agentId: body.agentId,
            flowId: body.flowId,
            callbackUrl: body.callbackUrl
          });
          sendJson(res, 200, result);
          return;
        }

        if (method === 'POST' && pathname === '/api/agents/cancel') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as {
            agentId?: AgentProviderId;
          };
          if (!body.agentId) return sendJson(res, 400, { error: 'agentId is required' });
          const result = await installer.cancelAuth(body.agentId);
          sendJson(res, 200, result);
          return;
        }

        if (method === 'POST' && pathname === '/api/agents/mcp-wire') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as {
            agentId?: AgentProviderId;
          };
          if (!body.agentId) return sendJson(res, 400, { error: 'agentId is required' });
          const result = await installer.authService.wireMcpOnly(body.agentId);
          sendJson(res, 200, result);
          return;
        }

        if (method === 'POST' && pathname === '/api/agents/auth-input') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as { agentId?: string; input?: string };
          if (!body.agentId) return sendJson(res, 400, { error: 'agentId is required' });
          const ok = installer.sendAuthInput(body.agentId, body.input ?? '');
          sendJson(res, 200, { ok });
          return;
        }

        if (method === 'POST' && pathname === '/api/agents/model') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as { agentId?: string; modelName?: string };
          if (!body.agentId || !body.modelName) return sendJson(res, 400, { error: 'agentId and modelName are required' });
          const cards = installer.setModel(body.agentId, body.modelName);
          sendJson(res, 200, { cards, session: bus.getAgentSession() });
          return;
        }

        if (method === 'POST' && pathname === '/api/agents/disconnect') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as { agentId?: AgentProviderId };
          if (!body.agentId) return sendJson(res, 400, { error: 'agentId is required' });
          const cards = await installer.logoutAgent(body.agentId);
          sendJson(res, 200, { cards });
          return;
        }

        if (method === 'POST' && pathname === '/api/providers/test') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as { cliCommand?: string };
          if (!body.cliCommand) return sendJson(res, 400, { error: 'cliCommand is required' });
          const result = await runtime.testProvider(body.cliCommand);
          sendJson(res, 200, result);
          return;
        }

        if (method === 'POST' && pathname === '/api/providers/install-skill') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as { agentId?: string };
          const result = runtime.installSkill(body.agentId ?? 'claude');
          sendJson(res, 200, result);
          return;
        }

        if (method === 'POST' && pathname === '/api/agent/run') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as {
            projectId?: string;
            prompt?: string;
            providerId?: string;
            providerName?: string;
            cliCommand?: string;
            modelName?: string;
          };
          if (!body.projectId || !body.prompt?.trim()) {
            return sendJson(res, 400, { error: 'projectId and prompt are required' });
          }
          const providers = detectLocalProviders(bus.getAgentSession().agentName);
          const chosen =
            providers.find((p) => p.id === body.providerId) ??
            providers.find((p) => p.connected) ??
            providers.find((p) => p.installed) ??
            providers[0];
          const providerId = body.providerId ?? chosen.id;
          const resolvedBin = installer.resolveBinaryPath(providerId) ?? body.cliCommand ?? chosen.cliCommand;
          const status = runtime.startHeadlessRun({
            projectId: body.projectId,
            prompt: body.prompt.trim(),
            providerId,
            providerName: body.providerName ?? chosen.name,
            cliCommand: resolvedBin,
            modelName: body.modelName ?? bus.getAgentSession().modelName
          });
          sendJson(res, 202, { status });
          return;
        }

        if (method === 'POST' && pathname === '/api/agent/stop') {
          sendJson(res, 200, { status: runtime.stop() });
          return;
        }

        if (method === 'GET' && pathname === '/api/providers') {
          const session = bus.getAgentSession();
          sendJson(res, 200, { providers: detectLocalProviders(session.agentName), session });
          return;
        }

        if (method === 'POST' && pathname === '/api/providers/select') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as {
            providerName?: string;
            modelName?: string;
          };
          bus.markAgentActivity({
            agentName: body.providerName || 'MCP Agent',
            modelName: body.modelName || undefined
          });
          bus.recordActivity({
            actor: 'user',
            kind: 'system',
            title: `Selected provider: ${body.providerName ?? 'Agent'}`,
            detail: body.modelName ? `Model preference set to ${body.modelName}` : 'Ready for MCP session.'
          });
          const session = bus.getAgentSession();
          sendJson(res, 200, { session, providers: detectLocalProviders(session.agentName) });
          return;
        }

        if (method === 'GET' && pathname === '/api/checklist') {
          const items = await runChecklist({
            port: config.port,
            host: config.host,
            serverRunning: true,
            agentSession: bus.getAgentSession(),
            viewerCount: bus.getViewerCount()
          });
          sendJson(res, 200, { items });
          return;
        }

        if (method === 'POST' && pathname === '/api/projects') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as Record<string, unknown>;
          const id = `proj_${crypto.randomUUID().slice(0, 8)}`;
          const now = new Date().toISOString();
          const project = bus.mutateProject({
            projectId: id,
            actor: 'user',
            action: 'create_project',
            mutate: (): Project => ({
              id,
              mode: ProjectModeSchema.catch('create').parse(body.mode),
              title: String(body.title ?? 'Untitled video').trim() || 'Untitled video',
              prompt: String(body.prompt ?? ''),
              aspectRatio: AspectRatioSchema.catch('16:9').parse(body.aspectRatio),
              fps: 30,
              targetDurationMs: 15000,
              exportFormat: 'mp4',
              styleId: typeof body.styleId === 'string' ? body.styleId : 'editorial-dark',
              effortHint: 'medium',
              isProductDemo: Boolean(body.isProductDemo),
              scenes: [],
              createdAt: now,
              updatedAt: now
            })
          });
          sendJson(res, 201, { project });
          return;
        }

        const projMatch = pathname.match(/^\/api\/projects\/([^/]+)$/);
        if (projMatch && method === 'GET') {
          const project = db.getProject(projMatch[1]);
          if (!project) return sendJson(res, 404, { error: 'Not found' });
          sendJson(res, 200, {
            project,
            versions: db.listVersions(project.id),
            media: db.listMediaAssets(project.id),
            voiceChunks: db.listVoiceChunks(project.id),
            notes: db.listUserNotes(project.id),
            jobs: db.listJobs(project.id),
            activity: db.listActivity(project.id, 100)
          });
          return;
        }

        // Live zero-compute HTML preview iframe
        const previewMatch = pathname.match(/^\/api\/projects\/([^/]+)\/preview$/);
        if (previewMatch && method === 'GET') {
          const project = db.getProject(previewMatch[1]);
          if (!project) return sendJson(res, 404, { error: 'Not found' });
          const html = compileCompositionHtml(project);
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(html);
          return;
        }

        // Seed 3 editorial starter scenes so users can inspect live 60fps playback immediately
        const seedMatch = pathname.match(/^\/api\/projects\/([^/]+)\/seed-demo$/);
        if (seedMatch && method === 'POST') {
          const existing = db.getProject(seedMatch[1]);
          if (!existing) return sendJson(res, 404, { error: 'Not found' });
          const starterScenes = [
            {
              id: 'scene_01_title',
              order: 0,
              title: '01 · Opening Title',
              kind: 'title' as const,
              startMs: 0,
              endMs: 4500,
              css: '',
              overlays: [],
              notes: `${existing.title} — directed locally at 60fps.`,
              html: `<div style="display:flex;flex-direction:column;justify-content:center;height:100%;padding:8%;background:#FAF7F2;color:#1F1C18;font-family:Georgia,serif;">
                <div style="font-family:monospace;font-size:16px;letter-spacing:0.18em;text-transform:uppercase;color:#D95D39;margin-bottom:20px;">SCENE 01 / HYPERFRAMES STAGE</div>
                <h1 style="font-size:74px;line-height:1.02;margin:0;letter-spacing:-0.03em;">${existing.title.replace(/</g, '&lt;')}</h1>
                <p style="font-family:system-ui,sans-serif;font-size:24px;color:#5F574C;max-width:68%;margin-top:24px;line-height:1.45;">Local-first kinetic 2D composition driven by your connected coding agent.</p>
                <div style="margin-top:36px;display:flex;gap:14px;font-family:monospace;font-size:15px;">
                  <span style="background:#211D19;color:#FAF7F2;padding:8px 16px;border-radius:999px;">60 FPS STAGE</span>
                  <span style="border:1px solid #DFD7C7;background:#F3EFE6;color:#1F1C18;padding:8px 16px;border-radius:999px;">${existing.aspectRatio} · ${existing.styleId}</span>
                </div>
              </div>`
            },
            {
              id: 'scene_02_metrics',
              order: 1,
              title: '02 · Architecture Telemetry',
              kind: 'chart' as const,
              startMs: 4500,
              endMs: 9500,
              css: '',
              overlays: [],
              notes: 'Zero API keys, local MCP bridge, deterministic HyperFrames export.',
              html: `<div style="display:flex;flex-direction:column;justify-content:space-between;height:100%;padding:8%;background:#211D19;color:#FAF7F2;font-family:system-ui,sans-serif;">
                <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #3A332C;padding-bottom:20px;">
                  <span style="font-family:monospace;font-size:15px;letter-spacing:0.16em;color:#A69C8E;">02 / HYPERFRAMES TELEMETRY</span>
                  <span style="font-family:monospace;font-size:15px;color:#3D7A6E;">● 127.0.0.1:${config.port}/mcp</span>
                </div>
                <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin:auto 0;">
                  <div style="background:#2B2621;border:1px solid #3A332C;border-radius:20px;padding:30px;">
                    <div style="font-family:monospace;font-size:14px;color:#A69C8E;">RENDER RATE</div>
                    <div style="font-family:Georgia,serif;font-size:62px;color:#D95D39;margin-top:10px;">60fps</div>
                    <div style="font-size:17px;color:#C8BFB2;margin-top:8px;">Native HyperFrames stage</div>
                  </div>
                  <div style="background:#2B2621;border:1px solid #3A332C;border-radius:20px;padding:30px;">
                    <div style="font-family:monospace;font-size:14px;color:#A69C8E;">API KEYS</div>
                    <div style="font-family:Georgia,serif;font-size:62px;color:#FAF7F2;margin-top:10px;">Zero</div>
                    <div style="font-size:17px;color:#C8BFB2;margin-top:8px;">T3 Code PKCE OAuth</div>
                  </div>
                  <div style="background:#2B2621;border:1px solid #3A332C;border-radius:20px;padding:30px;">
                    <div style="font-family:monospace;font-size:14px;color:#A69C8E;">EXPORTS</div>
                    <div style="font-family:Georgia,serif;font-size:62px;color:#8FD1C2;margin-top:10px;">5×</div>
                    <div style="font-size:17px;color:#C8BFB2;margin-top:8px;">MP4 · WebM · MOV · GIF</div>
                  </div>
                </div>
                <div style="font-family:monospace;font-size:14px;color:#A69C8E;">HYPERFRAMES ENGINE · DETERMINISTIC COMMAND BUS</div>
              </div>`
            },
            {
              id: 'scene_03_outro',
              order: 2,
              title: '03 · Kinetic Sign-Off',
              kind: 'kinetic' as const,
              startMs: 9500,
              endMs: 14000,
              css: '',
              overlays: [],
              notes: 'Edit any scene live or export locally via HyperFrames.',
              html: `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;height:100%;padding:8%;background:#F3EFE6;color:#1F1C18;font-family:Georgia,serif;">
                <div style="width:68px;height:68px;border-radius:18px;background:#D95D39;color:#FAF7F2;display:flex;align-items:center;justify-content:center;font-family:monospace;font-size:32px;font-weight:700;margin-bottom:28px;">F</div>
                <h2 style="font-size:68px;margin:0;letter-spacing:-0.03em;">Direct Video Like Code.</h2>
                <p style="font-family:system-ui,sans-serif;font-size:24px;color:#5F574C;margin-top:20px;">framecraft · HyperFrames local motion studio</p>
              </div>`
            }
          ];
          const updated = bus.mutateProject({
            projectId: existing.id,
            actor: 'user',
            action: 'upsert_scenes(hyperframes_starter)',
            thought: 'Loaded 3-scene HyperFrames editorial starter composition.',
            codeSnippet: 'upsert_scenes(3 scenes) -> 00:00:00:00 – 00:00:14:00\n+ engine: hyperframes (60fps)\n+ easing: spring(350, 30)',
            mutate: (p) => {
              const base = p ?? existing;
              return {
                ...base,
                targetDurationMs: Math.max(base.targetDurationMs, 14000),
                scenes: starterScenes,
                updatedAt: new Date().toISOString()
              };
            }
          });
          sendJson(res, 200, { project: updated });
          return;
        }

        // User notes (including timeline range notes)
        const notesMatch = pathname.match(/^\/api\/projects\/([^/]+)\/notes$/);
        if (notesMatch && method === 'POST') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as Record<string, unknown>;
          const note = bus.addUserNote(
            notesMatch[1],
            String(body.text ?? '').trim(),
            typeof body.startMs === 'number' ? body.startMs : undefined,
            typeof body.endMs === 'number' ? body.endMs : undefined
          );
          sendJson(res, 201, { note });
          return;
        }

        // Media upload (optional in Create, mandatory in Edit/Product Demo)
        const uploadMatch = pathname.match(/^\/api\/projects\/([^/]+)\/upload$/);
        if (uploadMatch && method === 'POST') {
          const pid = uploadMatch[1];
          const filename = String(req.headers['x-file-name'] ?? `upload_${Date.now()}.bin`).replace(/[^a-zA-Z0-9._-]/g, '_');
          const mimeType = String(req.headers['content-type'] ?? 'application/octet-stream');
          const role = String(req.headers['x-media-role'] ?? 'source') as 'source' | 'reference' | 'music' | 'voice' | 'logo';
          const buf = await readBody(req);
          const dir = getMediaDir(pid);
          fs.writeFileSync(path.join(dir, filename), buf);
          const asset = {
            id: `med_${crypto.randomUUID().slice(0, 8)}`,
            projectId: pid,
            filename,
            mimeType,
            sizeBytes: buf.length,
            role,
            createdAt: new Date().toISOString()
          };
          db.addMediaAsset(asset);
          bus.emit({ actor: 'user', action: 'media_uploaded', payload: { projectId: pid, asset } });
          sendJson(res, 201, { asset });
          return;
        }

        // Export trigger
        const exportMatch = pathname.match(/^\/api\/projects\/([^/]+)\/export$/);
        if (exportMatch && method === 'POST') {
          const pid = exportMatch[1];
          const project = db.getProject(pid);
          if (!project) return sendJson(res, 404, { error: 'Not found' });
          const body = JSON.parse((await readBody(req)).toString('utf8')) as Record<string, unknown>;
          const format = ExportFormatSchema.catch(project.exportFormat).parse(body.format);
          const jobId = `job_${crypto.randomUUID().slice(0, 8)}`;
          const now = new Date().toISOString();
          db.saveJob({ id: jobId, projectId: pid, kind: 'render', format, status: 'running', progress: 5, createdAt: now, updatedAt: now });
          void renderProjectLocal({
            project,
            outputDir: getExportsDir(pid),
            format,
            onProgress: (progress) => {
              const cur = db.getJob(jobId);
              if (cur) db.saveJob({ ...cur, progress, updatedAt: new Date().toISOString() });
              bus.emit({ actor: 'system', action: 'job_update', payload: { jobId, status: 'running', progress } });
            }
          })
            .then((r) => {
              const cur = db.getJob(jobId);
              if (cur) db.saveJob({ ...cur, status: 'done', progress: 100, outputPath: r.outputPath, updatedAt: new Date().toISOString() });
              bus.emit({ actor: 'system', action: 'job_update', payload: { jobId, status: 'done', progress: 100, outputPath: r.outputPath } });
            })
            .catch((err) => {
              const cur = db.getJob(jobId);
              const msg = err instanceof Error ? err.message : String(err);
              if (cur) db.saveJob({ ...cur, status: 'error', error: msg, updatedAt: new Date().toISOString() });
              bus.emit({ actor: 'system', action: 'job_update', payload: { jobId, status: 'error', error: msg } });
            });
          sendJson(res, 202, { jobId, format });
          return;
        }

        // Undo / Redo / Style / Aspect / Split
        const undoMatch = pathname.match(/^\/api\/projects\/([^/]+)\/undo$/);
        if (undoMatch && method === 'POST') {
          const project = bus.undo(undoMatch[1]);
          sendJson(res, 200, { project });
          return;
        }

        const redoMatch = pathname.match(/^\/api\/projects\/([^/]+)\/redo$/);
        if (redoMatch && method === 'POST') {
          const project = bus.redo(redoMatch[1]);
          sendJson(res, 200, { project });
          return;
        }

        const styleMatch = pathname.match(/^\/api\/projects\/([^/]+)\/style$/);
        if (styleMatch && method === 'POST') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as { styleId?: string };
          const project = bus.mutateProject({
            projectId: styleMatch[1],
            actor: 'user',
            action: 'choose_style',
            mutate: (cur) => {
              if (!cur) throw new Error('Project not found');
              return { ...cur, styleId: body.styleId ?? cur.styleId };
            }
          });
          sendJson(res, 200, { project });
          return;
        }

        const aspectMatch = pathname.match(/^\/api\/projects\/([^/]+)\/aspect$/);
        if (aspectMatch && method === 'POST') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as { aspectRatio?: string };
          const project = bus.mutateProject({
            projectId: aspectMatch[1],
            actor: 'user',
            action: 'set_aspect_ratio',
            mutate: (cur) => {
              if (!cur) throw new Error('Project not found');
              return { ...cur, aspectRatio: AspectRatioSchema.catch(cur.aspectRatio).parse(body.aspectRatio) };
            }
          });
          sendJson(res, 200, { project });
          return;
        }

        const splitMatch = pathname.match(/^\/api\/projects\/([^/]+)\/split$/);
        if (splitMatch && method === 'POST') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as { atMs?: number };
          const atMs = Number(body.atMs ?? 0);
          const project = bus.mutateProject({
            projectId: splitMatch[1],
            actor: 'user',
            action: 'split_scene',
            mutate: (cur) => {
              if (!cur) throw new Error('Project not found');
              const nextScenes: Project['scenes'] = [];
              for (const sc of cur.scenes) {
                if (atMs > sc.startMs + 200 && atMs < sc.endMs - 200) {
                  nextScenes.push({ ...sc, endMs: atMs });
                  nextScenes.push({
                    ...sc,
                    id: `${sc.id}_b`,
                    title: `${sc.title} (Part 2)`,
                    startMs: atMs
                  });
                } else {
                  nextScenes.push(sc);
                }
              }
              return { ...cur, scenes: nextScenes.map((s, i) => ({ ...s, order: i })) };
            }
          });
          sendJson(res, 200, { project });
          return;
        }

        const reorderMatch = pathname.match(/^\/api\/projects\/([^/]+)\/scenes\/reorder$/);
        if (reorderMatch && method === 'POST') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as { sceneIds?: string[] };
          const ids = Array.isArray(body.sceneIds) ? body.sceneIds : [];
          const project = bus.mutateProject({
            projectId: reorderMatch[1],
            actor: 'user',
            action: 'reorder_scenes',
            mutate: (cur) => {
              if (!cur) throw new Error('Project not found');
              const map = new Map(cur.scenes.map((s) => [s.id, s]));
              const ordered = ids.map((id) => map.get(id)).filter((s): s is NonNullable<typeof s> => Boolean(s));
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
          sendJson(res, 200, { project });
          return;
        }

        // Pause / Resume / Take over
        if (method === 'POST' && pathname === '/api/agent/control') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as { action?: string };
          if (body.action === 'pause') return sendJson(res, 200, { session: bus.setPaused(true, 'user') });
          if (body.action === 'resume') return sendJson(res, 200, { session: bus.setPaused(false, 'user') });
          if (body.action === 'take_over') return sendJson(res, 200, { session: bus.setTakeOver(true) });
          return sendJson(res, 400, { error: 'Invalid control action' });
        }

        sendJson(res, 404, { error: 'API route not found' });
      } catch (err) {
        sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    // Static web bundle (SPA fallback)
    const filePath = path.join(WEB_DIST_DIR, pathname === '/' ? 'index.html' : pathname);
    const resolved = fs.existsSync(filePath) && fs.statSync(filePath).isFile()
      ? filePath
      : path.join(WEB_DIST_DIR, 'index.html');
    if (fs.existsSync(resolved)) {
      const ext = path.extname(resolved);
      res.writeHead(200, { 'Content-Type': MIME_MAP[ext] ?? 'application/octet-stream' });
      fs.createReadStream(resolved).pipe(res);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Web UI not built yet. Run `npm run build`.');
  });
}

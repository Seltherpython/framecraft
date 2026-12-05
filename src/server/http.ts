import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileCompositionHtml, renderProjectLocal } from '../engine/index.js';
import {
  AspectRatioSchema,
  ExportFormatSchema,
  ProjectModeSchema,
  type CreatedVideo,
  type Job,
  type Project
} from '../shared/contracts.js';
import { STYLE_PRESETS } from '../styles/index.js';
import { runChecklist } from './checklist.js';
import type { CommandBus } from './commandBus.js';
import { getDefaultVideosDir, getMediaDir, getPublicConfig, type AppConfig } from './config.js';
import type { FramecraftDb } from './db.js';
import {
  browseFilesystemDirectory,
  ensureOutputDirectory,
  getMimeTypeForFile,
  resolvePathInsideConnectedFolders,
  summarizeConnectedFolders,
  validateExistingDirectory
} from './localFolders.js';
import { generateSkillMarkdown, McpHandler } from './mcp.js';
import { detectLocalProviders } from './providers.js';
import { HeadlessAgentRuntime } from './agentRuntime.js';
import { AcpSessionManager } from './acp/session.js';
import { probeAcpProviders, installManagedAcpAgent } from './acp/registry.js';
import { ACP_PROVIDERS } from './acp/providers.js';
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

function jobToCreatedVideo(job: Job, fallbackOutputDir: string): CreatedVideo {
  const outputPath = job.outputPath ?? '';
  const existsOnDisk = Boolean(outputPath && fs.existsSync(outputPath));
  let sizeBytes = 0;
  if (existsOnDisk) {
    try {
      const st = fs.statSync(outputPath);
      sizeBytes = st.isFile() ? st.size : 0;
    } catch {
      sizeBytes = 0;
    }
  }
  return {
    jobId: job.id,
    projectId: job.projectId,
    filename: outputPath ? path.basename(outputPath) : `${job.id}.${job.format}`,
    outputPath,
    outputDir: outputPath ? path.dirname(outputPath) : fallbackOutputDir,
    format: job.format,
    sizeBytes,
    existsOnDisk,
    status: job.status,
    progress: job.progress,
    error: job.error,
    createdAt: job.createdAt
  };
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
  runtime.setSettingsStore(installer.authService.getSettingsStore());

  // Headless ACP connectivity: one persistent agent connection per project.
  const acp = new AcpSessionManager(
    db,
    bus,
    config.port,
    installer.authService.getSettingsStore(),
    config.host,
    config.localToken
  );
  void installer.probeAll().catch(() => {
    // Non-blocking startup probe
  });

  const server = http.createServer(async (req, res) => {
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
          const defaultOutputDir = getDefaultVideosDir(config.defaultOutputDir);
          sendJson(res, 200, {
            config: getPublicConfig(config),
            defaultOutputDir,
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

        // Local filesystem directory browser for UI Folder Picker
        if (method === 'GET' && pathname === '/api/fs/browse') {
          const targetPath = url.searchParams.get('path') ?? undefined;
          const listing = browseFilesystemDirectory(targetPath);
          sendJson(res, 200, listing);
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

        // T3 Code Agent Connectivity Settings & Multi-Hop Connection Diagnosis
        if (method === 'GET' && pathname === '/api/agents/settings') {
          sendJson(res, 200, {
            settings: installer.authService.getConnectivitySettings(),
            cards: installer.listAgentCards()
          });
          return;
        }

        if (method === 'PATCH' && pathname === '/api/agents/settings') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as Record<string, unknown>;
          const updated = installer.authService.updateGlobalConnectivitySettings(body);
          sendJson(res, 200, {
            settings: updated,
            cards: installer.listAgentCards()
          });
          return;
        }

        const agentSettingsMatch = pathname.match(/^\/api\/agents\/([^/]+)\/settings$/);
        if (agentSettingsMatch && method === 'PATCH') {
          const agentId = agentSettingsMatch[1] as AgentProviderId;
          const body = JSON.parse((await readBody(req)).toString('utf8')) as Record<string, unknown>;
          const resData = await installer.authService.updateProviderSettings(agentId, body);
          sendJson(res, 200, {
            ...resData,
            allSettings: installer.authService.getConnectivitySettings(),
            cards: installer.listAgentCards()
          });
          return;
        }

        const agentSettingsResetMatch = pathname.match(/^\/api\/agents\/([^/]+)\/settings\/reset$/);
        if (agentSettingsResetMatch && method === 'POST') {
          const agentId = agentSettingsResetMatch[1] as AgentProviderId;
          const resData = await installer.authService.resetProviderSettings(agentId);
          sendJson(res, 200, {
            ...resData,
            allSettings: installer.authService.getConnectivitySettings(),
            cards: installer.listAgentCards()
          });
          return;
        }

        const agentDiagnoseMatch = pathname.match(/^\/api\/agents\/([^/]+)\/diagnose$/);
        if (agentDiagnoseMatch && method === 'POST') {
          const agentId = agentDiagnoseMatch[1] as AgentProviderId;
          const diagnosis = await installer.authService.diagnoseProvider(agentId);
          sendJson(res, 200, {
            diagnosis,
            cards: installer.listAgentCards()
          });
          return;
        }

        const agentRewireMatch = pathname.match(/^\/api\/agents\/([^/]+)\/rewire-mcp$/);
        if (agentRewireMatch && method === 'POST') {
          const agentId = agentRewireMatch[1] as AgentProviderId;
          const resData = await installer.authService.rewireMcp(agentId);
          sendJson(res, 200, {
            ...resData,
            cards: installer.listAgentCards()
          });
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
          if (providerId === 'arena') {
            const proj = db.getProject(body.projectId);
            const mcpPrompt = [
              `Use the connected Frame Craft MCP server (http://127.0.0.1:${config.port}/mcp) on project "${proj?.title ?? body.projectId}" (id: ${body.projectId}).`,
              `Task: ${body.prompt.trim()}`,
              proj?.connectedFolders?.length
                ? `Connected local folders: ${proj.connectedFolders.join(', ')} (use browse_connected_folder & read_local_file).`
                : '',
              `Author HyperFrames scenes with upsert_scenes and export MP4 with export_video when ready.`
            ]
              .filter(Boolean)
              .join('\n');
            return sendJson(res, 400, {
              code: 'REMOTE_MCP_AGENT',
              error:
                'Arena (Cloud Sandbox) is a remote MCP client and cannot be spawned as a local CLI. Copy the MCP prompt into your Arena chat, or switch to a local CLI agent (OpenAI Codex, Claude Code, OpenCode, or Cursor) to run headlessly inside Frame Craft.',
              mcpPrompt
            });
          }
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

        // ── Headless ACP connectivity ───────────────────────────────────────
        if (method === 'GET' && pathname === '/api/acp/providers') {
          const overrides: Record<string, string | undefined> = {};
          for (const def of ACP_PROVIDERS) {
            overrides[def.id] = installer.authService
              .getSettingsStore()
              .getProviderSettings(def.id as never)?.binaryPath;
          }
          const providers = await probeAcpProviders({ overrides });
          const sessions = acp.listSessions();
          sendJson(res, 200, { providers, sessions });
          return;
        }

        if (method === 'POST' && pathname === '/api/acp/install') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as {
            providerId?: string;
            version?: string;
          };
          if (!body.providerId) {
            sendJson(res, 400, { error: 'providerId is required' });
            return;
          }
          const result = await installManagedAcpAgent(body.providerId, {
            version: body.version,
            onLog: (line) =>
              bus.recordActivity({
                actor: 'system',
                kind: 'system',
                title: `Installing ${body.providerId} ACP adapter`,
                detail: line.slice(-1200)
              })
          });
          sendJson(res, result.ok ? 200 : 500, result);
          return;
        }

        if (method === 'POST' && pathname === '/api/acp/connect') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as {
            projectId?: string;
            providerId?: string;
            permissionMode?: 'supervised' | 'auto-accept-edits' | 'auto' | 'full-access';
            modelId?: string;
            cwd?: string;
          };
          if (!body.projectId || !body.providerId) {
            sendJson(res, 400, { error: 'projectId and providerId are required' });
            return;
          }
          try {
            const session = await acp.attach({
              projectId: body.projectId,
              providerId: body.providerId,
              permissionMode: body.permissionMode,
              modelId: body.modelId,
              cwd: body.cwd
            });
            sendJson(res, 200, {
              sessionId: session.state?.sessionId ?? null,
              authStatus: session.state?.authStatus ?? 'unknown',
              providerId: session.providerId,
              transport: session.transport,
              agentName: session.agentName,
              agentInfo: session.state?.agentInfo ?? null,
              authMethods: session.state?.authMethods ?? [],
              capabilities: session.state?.capabilities ?? {}
            });
          } catch (err) {
            sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
          }
          return;
        }

        if (method === 'POST' && pathname === '/api/acp/prompt') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as {
            projectId?: string;
            prompt?: string;
          };
          if (!body.projectId || !body.prompt?.trim()) {
            sendJson(res, 400, { error: 'projectId and prompt are required' });
            return;
          }
          const attached = acp.getSession(body.projectId);
          if (!attached) {
            sendJson(res, 409, { error: 'No agent is attached to this project. Connect one first.' });
            return;
          }
          if (attached.state?.authStatus === 'logged-out') {
            sendJson(res, 409, {
              error: 'The attached agent reports no credentials. Sign in with its CLI, then reconnect.'
            });
            return;
          }
          try {
            // Respond 202 immediately: the turn streams over SSE as acp_event.
            void acp
              .prompt(body.projectId, body.prompt.trim())
              .catch((err) =>
                bus.recordActivity({
                  projectId: body.projectId,
                  actor: 'agent',
                  kind: 'error',
                  title: 'Agent turn failed',
                  detail: err instanceof Error ? err.message : String(err)
                })
              );
            sendJson(res, 202, { accepted: true });
          } catch (err) {
            sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
          }
          return;
        }

        if (method === 'POST' && pathname === '/api/acp/cancel') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as { projectId?: string };
          if (!body.projectId) {
            sendJson(res, 400, { error: 'projectId is required' });
            return;
          }
          const cancelled = await acp.cancel(body.projectId);
          sendJson(res, 200, { cancelled });
          return;
        }

        if (method === 'POST' && pathname === '/api/acp/permission') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as {
            projectId?: string;
            optionId?: string | null;
          };
          if (!body.projectId) {
            sendJson(res, 400, { error: 'projectId is required' });
            return;
          }
          const resolved = acp.resolvePermission(body.projectId, body.optionId ?? null);
          sendJson(res, 200, { resolved });
          return;
        }

        if (method === 'POST' && pathname === '/api/acp/authenticate') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as {
            projectId?: string;
            methodId?: string;
          };
          if (!body.projectId) {
            sendJson(res, 400, { error: 'projectId is required' });
            return;
          }
          try {
            await acp.authenticate(body.projectId, body.methodId);
            sendJson(res, 200, { authenticated: true });
          } catch (err) {
            sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
          }
          return;
        }

        if (method === 'GET' && pathname === '/api/acp/session') {
          const projectId = url.searchParams.get('projectId');
          if (!projectId) {
            sendJson(res, 400, { error: 'projectId is required' });
            return;
          }
          const session = acp.getSession(projectId);
          sendJson(res, 200, {
            session: session
              ? {
                  projectId: session.projectId,
                  providerId: session.providerId,
                  transport: session.transport,
                  agentName: session.agentName,
                  startedAt: session.startedAt,
                  sessionId: session.state?.sessionId ?? null,
                  authMethods: session.state?.authMethods ?? [],
                  authStatus: session.state?.authStatus ?? 'unknown'
                }
              : null,
            events: acp.getEvents(projectId).slice(-100)
          });
          return;
        }

        if (method === 'POST' && pathname === '/api/acp/disconnect') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as { projectId?: string };
          if (!body.projectId) {
            sendJson(res, 400, { error: 'projectId is required' });
            return;
          }
          const disconnected = acp.detach(body.projectId);
          sendJson(res, 200, { disconnected });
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

          const rawFolders = Array.isArray(body.connectedFolders)
            ? body.connectedFolders.filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
            : [];
          const connectedFolders = Array.from(
            new Set(rawFolders.map((f) => validateExistingDirectory(f)))
          );

          const resolvedOutputDir =
            typeof body.outputDir === 'string' && body.outputDir.trim()
              ? ensureOutputDirectory(body.outputDir)
              : getDefaultVideosDir(config.defaultOutputDir);

          const project = bus.mutateProject({
            projectId: id,
            actor: 'user',
            action: 'create_project',
            mutate: (): Project => ({
              id,
              mode: ProjectModeSchema.catch('create').parse(body.mode),
              title: String(body.title ?? 'Untitled video').trim() || 'Untitled video',
              prompt: String(body.prompt ?? '').trim(),
              aspectRatio: AspectRatioSchema.catch('16:9').parse(body.aspectRatio),
              fps: 30,
              targetDurationMs: 15000,
              exportFormat: 'mp4',
              styleId: typeof body.styleId === 'string' ? body.styleId : 'warm-porcelain-espresso',
              effortHint: 'medium',
              connectedFolders,
              outputDir: resolvedOutputDir,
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
          const fallbackOut = project.outputDir || getDefaultVideosDir(config.defaultOutputDir);
          const jobs = db.listJobs(project.id);
          sendJson(res, 200, {
            project,
            versions: db.listVersions(project.id),
            media: db.listMediaAssets(project.id),
            voiceChunks: db.listVoiceChunks(project.id),
            notes: db.listUserNotes(project.id),
            jobs,
            videos: jobs.map((j) => jobToCreatedVideo(j, fallbackOut)),
            folderSummaries: summarizeConnectedFolders(project.id, project.connectedFolders ?? []),
            activity: db.listActivity(project.id, 100)
          });
          return;
        }

        if (projMatch && method === 'PATCH') {
          const existing = db.getProject(projMatch[1]);
          if (!existing) return sendJson(res, 404, { error: 'Not found' });
          const body = JSON.parse((await readBody(req)).toString('utf8')) as Record<string, unknown>;
          const nextFolders = Array.isArray(body.connectedFolders)
            ? Array.from(
                new Set(
                  body.connectedFolders
                    .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
                    .map((f) => validateExistingDirectory(f))
                )
              )
            : existing.connectedFolders ?? [];
          const nextOutputDir =
            typeof body.outputDir === 'string' && body.outputDir.trim()
              ? ensureOutputDirectory(body.outputDir)
              : existing.outputDir || getDefaultVideosDir(config.defaultOutputDir);

          const project = bus.mutateProject({
            projectId: existing.id,
            actor: 'user',
            action: 'update_project',
            mutate: (p) => {
              const cur = p ?? existing;
              return {
                ...cur,
                title: typeof body.title === 'string' && body.title.trim() ? body.title.trim() : cur.title,
                prompt: typeof body.prompt === 'string' ? body.prompt.trim() : cur.prompt,
                aspectRatio: body.aspectRatio ? AspectRatioSchema.catch(cur.aspectRatio).parse(body.aspectRatio) : cur.aspectRatio,
                styleId: typeof body.styleId === 'string' ? body.styleId : cur.styleId,
                connectedFolders: nextFolders,
                outputDir: nextOutputDir,
                updatedAt: new Date().toISOString()
              };
            }
          });
          sendJson(res, 200, {
            project,
            folderSummaries: summarizeConnectedFolders(project.id, project.connectedFolders ?? [])
          });
          return;
        }

        if (projMatch && method === 'DELETE') {
          const existing = db.getProject(projMatch[1]);
          if (!existing) return sendJson(res, 404, { error: 'Not found' });
          db.deleteProject(existing.id);
          bus.emit({ actor: 'user', action: 'project_deleted', payload: { projectId: existing.id } });
          sendJson(res, 200, { ok: true, deletedId: existing.id });
          return;
        }

        // Connected local folders management for a project
        const foldersMatch = pathname.match(/^\/api\/projects\/([^/]+)\/folders$/);
        if (foldersMatch && method === 'GET') {
          const project = db.getProject(foldersMatch[1]);
          if (!project) return sendJson(res, 404, { error: 'Not found' });
          sendJson(res, 200, {
            connectedFolders: project.connectedFolders ?? [],
            folderSummaries: summarizeConnectedFolders(project.id, project.connectedFolders ?? [])
          });
          return;
        }

        if (foldersMatch && method === 'POST') {
          const project = db.getProject(foldersMatch[1]);
          if (!project) return sendJson(res, 404, { error: 'Not found' });
          const body = JSON.parse((await readBody(req)).toString('utf8')) as { folderPath?: string };
          if (!body.folderPath?.trim()) return sendJson(res, 400, { error: 'folderPath is required' });
          const canonical = validateExistingDirectory(body.folderPath);
          const updated = bus.mutateProject({
            projectId: project.id,
            actor: 'user',
            action: 'connect_folder',
            mutate: (p) => {
              const cur = p ?? project;
              const merged = Array.from(new Set([...(cur.connectedFolders ?? []), canonical]));
              return { ...cur, connectedFolders: merged, updatedAt: new Date().toISOString() };
            }
          });
          sendJson(res, 200, {
            project: updated,
            folderSummaries: summarizeConnectedFolders(updated.id, updated.connectedFolders ?? [])
          });
          return;
        }

        if (foldersMatch && method === 'DELETE') {
          const project = db.getProject(foldersMatch[1]);
          if (!project) return sendJson(res, 404, { error: 'Not found' });
          const body = JSON.parse((await readBody(req)).toString('utf8')) as { folderPath?: string };
          const target = body.folderPath?.trim();
          const updated = bus.mutateProject({
            projectId: project.id,
            actor: 'user',
            action: 'disconnect_folder',
            mutate: (p) => {
              const cur = p ?? project;
              const filtered = (cur.connectedFolders ?? []).filter((f) => f !== target);
              return { ...cur, connectedFolders: filtered, updatedAt: new Date().toISOString() };
            }
          });
          sendJson(res, 200, {
            project: updated,
            folderSummaries: summarizeConnectedFolders(updated.id, updated.connectedFolders ?? [])
          });
          return;
        }

        // Safely serve media files from connected local folders into live HyperFrames previews
        const localAssetMatch = pathname.match(/^\/api\/projects\/([^/]+)\/local-asset$/);
        if (localAssetMatch && method === 'GET') {
          const project = db.getProject(localAssetMatch[1]);
          if (!project) return sendJson(res, 404, { error: 'Not found' });
          const reqPath = url.searchParams.get('path') ?? '';
          const canonical = resolvePathInsideConnectedFolders(project.connectedFolders ?? [], reqPath);
          if (!canonical || !fs.existsSync(canonical) || !fs.statSync(canonical).isFile()) {
            return sendJson(res, 403, { error: 'File not found or outside connected local folders' });
          }
          const data = fs.readFileSync(canonical);
          res.writeHead(200, {
            'Content-Type': getMimeTypeForFile(canonical),
            'Content-Length': data.length,
            'Cache-Control': 'no-cache'
          });
          res.end(data);
          return;
        }

        // Accounted Created Videos list for a project
        const videosMatch = pathname.match(/^\/api\/projects\/([^/]+)\/videos$/);
        if (videosMatch && method === 'GET') {
          const project = db.getProject(videosMatch[1]);
          if (!project) return sendJson(res, 404, { error: 'Not found' });
          const outputDir = project.outputDir || getDefaultVideosDir(config.defaultOutputDir);
          const videos = db.listJobs(project.id).map((j) => jobToCreatedVideo(j, outputDir));
          sendJson(res, 200, { outputDir, videos });
          return;
        }

        // Serve a rendered video file from disk for preview/download
        const videoFileMatch = pathname.match(/^\/api\/videos\/([^/]+)\/file$/);
        if (videoFileMatch && method === 'GET') {
          const job = db.getJob(videoFileMatch[1]);
          if (!job || !job.outputPath || !fs.existsSync(job.outputPath)) {
            return sendJson(res, 404, { error: 'Rendered video file not found on disk' });
          }
          const st = fs.statSync(job.outputPath);
          if (!st.isFile()) return sendJson(res, 400, { error: 'Output is a directory' });
          const mime = getMimeTypeForFile(job.outputPath);
          const isDownload = url.searchParams.get('download') === '1';
          const headers: Record<string, string | number> = {
            'Content-Type': mime,
            'Content-Length': st.size
          };
          if (isDownload) {
            headers['Content-Disposition'] = `attachment; filename="${path.basename(job.outputPath)}"`;
          }
          res.writeHead(200, headers);
          fs.createReadStream(job.outputPath).pipe(res);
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

        // Media upload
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

        // Export trigger — renders MP4 (or chosen format) directly into the user's local Videos folder
        const exportMatch = pathname.match(/^\/api\/projects\/([^/]+)\/export$/);
        if (exportMatch && method === 'POST') {
          const pid = exportMatch[1];
          const project = db.getProject(pid);
          if (!project) return sendJson(res, 404, { error: 'Not found' });
          if (project.scenes.length === 0) {
            return sendJson(res, 400, { error: 'Add or generate scenes before rendering a video.' });
          }
          const raw = (await readBody(req)).toString('utf8').trim();
          const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
          const format = ExportFormatSchema.catch(project.exportFormat).parse(body.format);
          const targetOutputDir =
            typeof body.outputDir === 'string' && body.outputDir.trim()
              ? ensureOutputDirectory(body.outputDir)
              : ensureOutputDirectory(project.outputDir || getDefaultVideosDir(config.defaultOutputDir));

          if (targetOutputDir !== project.outputDir) {
            db.saveProject({ ...project, outputDir: targetOutputDir, updatedAt: new Date().toISOString() });
          }

          const jobId = `job_${crypto.randomUUID().slice(0, 8)}`;
          const now = new Date().toISOString();
          db.saveJob({ id: jobId, projectId: pid, kind: 'render', format, status: 'running', progress: 5, createdAt: now, updatedAt: now });
          bus.recordActivity({
            projectId: pid,
            actor: 'system',
            kind: 'render',
            title: `Rendering ${format.toUpperCase()} via HyperFrames`,
            detail: `Saving output to ${targetOutputDir}`
          });

          void renderProjectLocal({
            project: { ...project, outputDir: targetOutputDir },
            outputDir: targetOutputDir,
            format,
            onProgress: (progress) => {
              const cur = db.getJob(jobId);
              if (cur) db.saveJob({ ...cur, progress, updatedAt: new Date().toISOString() });
              bus.emit({ actor: 'system', action: 'job_update', payload: { jobId, projectId: pid, status: 'running', progress, outputDir: targetOutputDir } });
            }
          })
            .then((r) => {
              const cur = db.getJob(jobId);
              if (cur) db.saveJob({ ...cur, status: 'done', progress: 100, outputPath: r.outputPath, updatedAt: new Date().toISOString() });
              bus.recordActivity({
                projectId: pid,
                actor: 'system',
                kind: 'render',
                title: `Saved ${r.filename} (${Math.max(1, Math.round(r.sizeBytes / 1024))} KB)`,
                detail: `Local folder: ${r.outputPath}`
              });
              bus.emit({
                actor: 'system',
                action: 'job_update',
                payload: { jobId, projectId: pid, status: 'done', progress: 100, outputPath: r.outputPath, filename: r.filename, sizeBytes: r.sizeBytes, outputDir: targetOutputDir }
              });
            })
            .catch((err) => {
              const cur = db.getJob(jobId);
              const msg = err instanceof Error ? err.message : String(err);
              if (cur) db.saveJob({ ...cur, status: 'error', error: msg, updatedAt: new Date().toISOString() });
              bus.recordActivity({
                projectId: pid,
                actor: 'system',
                kind: 'error',
                title: `Render failed (${format.toUpperCase()})`,
                detail: msg
              });
              bus.emit({ actor: 'system', action: 'job_update', payload: { jobId, projectId: pid, status: 'error', error: msg } });
            });
          sendJson(res, 202, { jobId, format, outputDir: targetOutputDir });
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

        const scenesMatch = pathname.match(/^\/api\/projects\/([^/]+)\/scenes$/);
        if (scenesMatch && method === 'POST') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as {
            id?: string;
            title?: string;
            durationMs?: number;
            html?: string;
            notes?: string;
          };
          const sceneId = body.id?.trim() || `scene_${Date.now().toString(36)}`;
          const durationMs = Math.max(500, Math.min(120000, Number(body.durationMs) || 4000));
          const project = bus.mutateProject({
            projectId: scenesMatch[1],
            actor: 'user',
            action: 'upsert_scene',
            mutate: (cur) => {
              if (!cur) throw new Error('Project not found');
              const existingIdx = cur.scenes.findIndex((s) => s.id === sceneId);
              const nextTitle = body.title?.trim() || `Scene ${cur.scenes.length + 1}`;
              const safeTitle = nextTitle.replace(/</g, '&lt;').replace(/>/g, '&gt;');
              const defaultHtml =
                body.html ??
                `<div style="width:100%;height:100%;display:flex;flex-direction:column;justify-content:center;align-items:center;padding:64px;box-sizing:border-box;background:#1A1714;color:#FAF7F2;font-family:system-ui,sans-serif;text-align:center;">\n  <h1 style="margin:0;font-size:64px;font-weight:700;letter-spacing:-0.02em;">${safeTitle}</h1>\n</div>`;
              const updated = [...cur.scenes];
              if (existingIdx >= 0) {
                const prev = updated[existingIdx];
                updated[existingIdx] = {
                  ...prev,
                  title: body.title?.trim() || prev.title,
                  html: body.html ?? prev.html,
                  notes: body.notes ?? prev.notes,
                  endMs: prev.startMs + durationMs
                };
              } else {
                const lastEnd = updated.reduce((acc, s) => Math.max(acc, s.endMs), 0);
                updated.push({
                  id: sceneId,
                  kind: 'custom',
                  title: nextTitle,
                  order: updated.length,
                  startMs: lastEnd,
                  endMs: lastEnd + durationMs,
                  html: defaultHtml,
                  css: '',
                  overlays: [],
                  notes: body.notes
                });
              }
              let cursorMs = 0;
              const normalized = updated.map((s, idx) => {
                const dur = Math.max(500, s.endMs - s.startMs);
                const next = { ...s, order: idx, startMs: cursorMs, endMs: cursorMs + dur };
                cursorMs += dur;
                return next;
              });
              return { ...cur, scenes: normalized, targetDurationMs: Math.max(cur.targetDurationMs, cursorMs) };
            }
          });
          sendJson(res, 200, { project, sceneId });
          return;
        }

        const sceneDeleteMatch = pathname.match(/^\/api\/projects\/([^/]+)\/scenes\/([^/]+)$/);
        if (sceneDeleteMatch && method === 'DELETE') {
          const targetSceneId = decodeURIComponent(sceneDeleteMatch[2]);
          const project = bus.mutateProject({
            projectId: sceneDeleteMatch[1],
            actor: 'user',
            action: 'delete_scene',
            mutate: (cur) => {
              if (!cur) throw new Error('Project not found');
              const remaining = cur.scenes.filter((s) => s.id !== targetSceneId);
              let cursorMs = 0;
              const normalized = remaining.map((s, idx) => {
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

  // Close every headless agent connection when the server shuts down.
  server.on('close', () => acp.shutdown());
  return server;
}

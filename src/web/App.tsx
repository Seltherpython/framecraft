"use client";

import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  Film,
  FolderOpen,
  Home,
  Info,
  Palette,
  Plug,
  Plus,
  X
} from 'lucide-react';
import type {
  ActivityEntry,
  AgentSessionInfo,
  AspectRatio,
  ChecklistItem,
  ExportFormat,
  Project
} from '../shared/contracts';
import type { StylePreset } from '../styles/index';
import { AgentConnectModal, type AgentCardState, type AgentProviderInfo } from './components/AgentConnectModal';
import { AgentCursorOverlay, type CursorState } from './components/AgentCursorOverlay';
import { HowToUsePage, InfoPage, LandingPage, type PageRoute } from './components/MarketingPages';
import { MicroNoiseOverlay, SPRING_TRANSITION, TopEdgeHighlight } from './components/Primitives';
import { StudioWorkspace, type AgentRuntimeStatus } from './components/StudioWorkspace';
import { Badge, Button } from './components/ui';
import { cn } from './lib/cn';

function initialRoute(): PageRoute {
  const p = window.location.pathname;
  if (p === '/studio') return 'studio';
  if (p === '/info') return 'info';
  if (p === '/how-to-use') return 'how-to-use';
  if (p === '/styles') return 'styles';
  return 'landing';
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<PageRoute>(initialRoute);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [styles, setStyles] = useState<StylePreset[]>([]);
  const [providers, setProviders] = useState<AgentProviderInfo[]>([]);
  const [agentCards, setAgentCards] = useState<AgentCardState[]>([]);
  const [session, setSession] = useState<AgentSessionInfo>({
    connected: false,
    paused: false,
    takenOverByUser: false
  });
  const [runtimeStatus, setRuntimeStatus] = useState<AgentRuntimeStatus>({
    state: 'idle',
    turnsCompleted: 0
  });
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [mcpUrl, setMcpUrl] = useState('http://127.0.0.1:4321/mcp');

  // Modals
  const [showConnect, setShowConnect] = useState(false);
  const [showChecklist, setShowChecklist] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);

  // Project creation
  const [newTitle, setNewTitle] = useState('');
  const [newMode, setNewMode] = useState<'create' | 'edit'>('create');
  const [newAspect, setNewAspect] = useState<AspectRatio>('16:9');
  const [newDemo, setNewDemo] = useState(false);

  // Playback & Export
  const [playheadMs, setPlayheadMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('mp4');
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [cursor, setCursor] = useState<CursorState>({ visible: false, x: 240, y: 200, label: 'Agent' });
  const noteInputRef = useRef<HTMLInputElement | null>(null);

  const navigate = (next: PageRoute) => {
    setRoute(next);
    const pathMap: Record<PageRoute, string> = {
      landing: '/',
      studio: '/studio',
      info: '/info',
      'how-to-use': '/how-to-use',
      styles: '/styles'
    };
    window.history.pushState({}, '', pathMap[next]);
  };

  useEffect(() => {
    const load = async () => {
      const res = await fetch('/api/bootstrap');
      if (!res.ok) return;
      const data = await res.json();
      setProjects(data.projects ?? []);
      setStyles(data.styles ?? []);
      setProviders(data.providers ?? []);
      setSession(data.session ?? { connected: false, paused: false, takenOverByUser: false });
      if (data.runtimeStatus) setRuntimeStatus(data.runtimeStatus);
      if (data.agentCards) {
        setAgentCards(data.agentCards);
      } else {
        const aRes = await fetch('/api/agents');
        if (aRes.ok) {
          const aData = await aRes.json();
          if (aData.cards) setAgentCards(aData.cards);
        }
      }
      setActivity(data.activity ?? []);
      if (data.mcpUrl) setMcpUrl(data.mcpUrl);
    };
    void load();

    const es = new EventSource('/api/events');
    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (
          msg.action === 'agent_status' ||
          msg.action === 'agent_paused' ||
          msg.action === 'agent_resumed' ||
          msg.action === 'user_take_over'
        ) {
          setSession(msg.payload);
        } else if (msg.action === 'agent_cards_updated' && msg.payload?.cards) {
          setAgentCards(msg.payload.cards);
        } else if (msg.action === 'runtime_status') {
          setRuntimeStatus(msg.payload);
        } else if (msg.action === 'activity') {
          setActivity((prev) => [...prev.slice(-120), msg.payload]);
        } else if (msg.action === 'cursor_move') {
          setCursor({
            visible: true,
            x: 380 + Math.round(Math.random() * 220),
            y: 160 + Math.round(Math.random() * 140),
            label: `${msg.agentId ?? 'Agent'} · ${msg.payload?.label ?? 'Working'}`
          });
        } else if (msg.payload?.project) {
          const updated = msg.payload.project as Project;
          setProjects((prev) => {
            const exists = prev.some((p) => p.id === updated.id);
            return exists ? prev.map((p) => (p.id === updated.id ? updated : p)) : [updated, ...prev];
          });
          setActiveProject((cur) => (cur && cur.id === updated.id ? updated : cur));
          setPreviewKey((k) => k + 1);
        } else if (msg.action === 'job_update') {
          const p = msg.payload;
          if (p.status === 'done') setExportStatus(`Export complete: ${p.outputPath}`);
          else if (p.status === 'error') setExportStatus(`Export failed: ${p.error}`);
          else setExportStatus(`Rendering... ${p.progress ?? 0}%`);
        }
      } catch {
        // Ignore malformed SSE event
      }
    };
    return () => es.close();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
      if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        noteInputRef.current?.focus();
      } else if (e.code === 'Space' && activeProject && route === 'studio') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeProject, route]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(initialRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!isPlaying || !activeProject) return;
    const total = Math.max(activeProject.targetDurationMs, ...activeProject.scenes.map((s) => s.endMs), 1000);
    const id = setInterval(() => {
      setPlayheadMs((prev) => (prev + 50 >= total ? 0 : prev + 50));
    }, 50);
    return () => clearInterval(id);
  }, [isPlaying, activeProject]);

  const openChecklist = async () => {
    setShowChecklist(true);
    const res = await fetch('/api/checklist');
    if (res.ok) {
      const data = await res.json();
      setChecklist(data.items ?? []);
    }
  };

  const createProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: newTitle.trim() || 'Untitled video',
        mode: newMode,
        aspectRatio: newAspect,
        isProductDemo: newDemo
      })
    });
    if (res.ok) {
      const { project } = await res.json();
      setActiveProject(project);
      setNewTitle('');
    }
  };

  const sendControl = async (action: 'pause' | 'resume' | 'take_over') => {
    const res = await fetch('/api/agent/control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action })
    });
    if (res.ok) {
      const data = await res.json();
      setSession(data.session);
    }
  };

  const triggerExport = async () => {
    if (!activeProject) return;
    setExportStatus('Starting local render engine...');
    const res = await fetch(`/api/projects/${activeProject.id}/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ format: exportFormat })
    });
    if (!res.ok) setExportStatus('Failed to start export.');
  };

  const connectedCard = agentCards.find((c) => c.status === 'connected');
  const agentDisplayName =
    session.agentName ??
    connectedCard?.name ??
    (session.connected ? 'Agent' : null);

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF7F2] text-[#1F1C18]">
      <MicroNoiseOverlay />
      <AgentCursorOverlay cursor={cursor} />

      {/* Top Navigation Bar — Warm Porcelain Editorial Paper */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-[#DFD7C7] bg-[#FAF7F2]/92 px-4 backdrop-blur-md">
        <div className="flex items-center gap-6">
          <button
            onClick={() => {
              setActiveProject(null);
              navigate('landing');
            }}
            className="flex items-center gap-2.5 text-sm font-bold text-[#1F1C18] cursor-pointer"
          >
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#D95D39] font-display text-sm font-black text-[#FAF7F2] shadow-sm">
              F
            </span>
            <span className="font-display text-base tracking-tight text-[#1F1C18]">framecraft</span>
          </button>

          <nav className="hidden items-center gap-1 md:flex">
            {(
              [
                ['studio', 'Studio', Home],
                ['info', 'Info', Info],
                ['how-to-use', 'How to Use', BookOpen],
                ['styles', 'Styles', Palette]
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                onClick={() => navigate(id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  route === id
                    ? 'border border-[#DFD7C7] bg-[#F3EFE6] font-semibold text-[#1F1C18] shadow-xs'
                    : 'text-[#5F574C] hover:bg-[#EAE3D5]/60 hover:text-[#1F1C18]'
                )}
              >
                <Icon className={cn('h-3.5 w-3.5', route === id && 'text-[#D95D39]')} />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {session.connected || connectedCard ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowConnect(true)}
              className="gap-2 border-[#3D7A6E]/40 bg-[#3D7A6E]/10 text-[#2B5D53] shadow-xs"
            >
              <span className="h-2 w-2 rounded-full bg-[#3D7A6E] animate-pulse" />
              <span>
                {agentDisplayName}
                {session.modelName ? ` · ${session.modelName}` : ''}
              </span>
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowConnect(true)}
              className="gap-1.5"
            >
              <Plug className="h-3.5 w-3.5 text-[#D95D39]" />
              <span>Connect Agent</span>
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => void openChecklist()}
            className="gap-1.5"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-[#3D7A6E]" />
            <span>Checklist</span>
          </Button>

          {activeProject && route === 'studio' && (
            <Button
              variant="accent"
              size="sm"
              onClick={() => setShowExport(true)}
              className="gap-1.5 shadow-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export</span>
            </Button>
          )}
        </div>
      </header>

      {/* Pages */}
      {route === 'landing' && (
        <LandingPage onNavigate={navigate} onOpenConnect={() => setShowConnect(true)} />
      )}
      {route === 'info' && <InfoPage onNavigate={navigate} />}
      {route === 'how-to-use' && (
        <HowToUsePage onNavigate={navigate} onOpenConnect={() => setShowConnect(true)} />
      )}

      {route === 'styles' && (
        <main className="mx-auto w-full max-w-6xl px-6 py-12">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#867C6E]">Motion Presets</p>
          <h1 className="mt-2 font-display text-4xl font-bold tracking-tight text-[#1F1C18]">Curated 2D Style Library</h1>
          <p className="mt-2 text-sm text-[#5F574C]">
            Token-efficient motion presets so any connected model produces crisp 2D compositions.
          </p>
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {styles.map((s) => (
              <div
                key={s.id}
                className="relative overflow-hidden rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6] p-4 shadow-[0_1px_3px_rgba(31,28,24,0.04)]"
              >
                <TopEdgeHighlight />
                <div
                  className="mb-4 flex h-24 items-center rounded-xl border px-4 font-display text-lg font-bold"
                  style={{ background: s.palette.bg, borderColor: s.palette.accent, color: s.palette.ink }}
                >
                  <span className="mr-2.5 h-2.5 w-2.5 rounded-full border border-[#DFD7C7]" style={{ background: s.palette.accent }} />
                  {s.name}
                </div>
                <div className="font-mono text-xs font-semibold text-[#D95D39]">{s.id}</div>
                <p className="mt-1 text-xs leading-relaxed text-[#5F574C]">{s.tagline}</p>
              </div>
            ))}
          </div>
        </main>
      )}

      {route === 'studio' && !activeProject && (
        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#867C6E]">Studio Workspace</p>
              <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#1F1C18]">Projects</h1>
            </div>
            <Badge tone="accent">100% local · Zero API keys</Badge>
          </div>

          <form
            onSubmit={createProject}
            className="relative mb-8 flex flex-wrap items-center gap-3 overflow-hidden rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6] p-4 shadow-[0_1px_3px_rgba(31,28,24,0.04)]"
          >
            <TopEdgeHighlight />
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="New video title (e.g. Product Launch Reel)"
              className="min-w-[240px] flex-1 rounded-xl border border-[#DFD7C7] bg-[#FCFBF8] px-3.5 py-2 text-xs text-[#1F1C18] outline-none focus:border-[#D95D39] transition-colors"
            />
            <select
              value={newMode}
              onChange={(e) => setNewMode(e.target.value as 'create' | 'edit')}
              className="rounded-xl border border-[#DFD7C7] bg-[#FCFBF8] px-3 py-2 text-xs text-[#1F1C18] outline-none"
            >
              <option value="create">Create mode</option>
              <option value="edit">Edit mode</option>
            </select>
            <select
              value={newAspect}
              onChange={(e) => setNewAspect(e.target.value as AspectRatio)}
              className="rounded-xl border border-[#DFD7C7] bg-[#FCFBF8] px-3 py-2 text-xs text-[#1F1C18] outline-none"
            >
              <option value="16:9">16:9</option>
              <option value="9:16">9:16</option>
              <option value="1:1">1:1</option>
            </select>
            <label className="flex items-center gap-2 text-xs text-[#5F574C] cursor-pointer">
              <input
                type="checkbox"
                checked={newDemo}
                onChange={(e) => setNewDemo(e.target.checked)}
                className="accent-[#D95D39]"
              />
              <span>Product demo</span>
            </label>
            <Button type="submit" variant="accent" size="sm" className="gap-1.5 font-semibold">
              <Plus className="h-3.5 w-3.5" />
              <span>New Project</span>
            </Button>
          </form>

          {projects.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#CEC3AE] bg-[#F3EFE6]/70 py-20 text-center text-[#5F574C]">
              <FolderOpen className="mb-3 h-8 w-8 text-[#867C6E]" />
              <p className="font-display text-base font-bold text-[#1F1C18]">No compositions yet</p>
              <p className="mt-1 text-xs text-[#5F574C]">Create a project above or connect your coding agent.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {projects.map((p) => (
                <motion.button
                  key={p.id}
                  whileHover={{ y: -2 }}
                  transition={SPRING_TRANSITION}
                  onClick={() => setActiveProject(p)}
                  className="relative overflow-hidden rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6] p-5 text-left shadow-[0_1px_3px_rgba(31,28,24,0.04)] hover:border-[#D95D39]/70 cursor-pointer transition-colors"
                >
                  <TopEdgeHighlight />
                  <div className="flex items-center justify-between">
                    <span className="font-display text-lg font-bold text-[#1F1C18]">{p.title}</span>
                    <Badge tone="accent" className="font-mono text-[10px]">{p.aspectRatio}</Badge>
                  </div>
                  <div className="mt-2.5 flex items-center gap-2 text-xs text-[#5F574C]">
                    <Film className="h-3.5 w-3.5 text-[#D95D39]" />
                    <span>
                      {p.mode.toUpperCase()} · {p.scenes.length} scene(s) · {p.styleId}
                    </span>
                  </div>
                </motion.button>
              ))}
            </div>
          )}
        </main>
      )}

      {route === 'studio' && activeProject && (
        <StudioWorkspace
          project={activeProject}
          styles={styles}
          providers={providers}
          agentCards={agentCards}
          session={session}
          runtimeStatus={runtimeStatus}
          activity={activity}
          previewKey={previewKey}
          playheadMs={playheadMs}
          isPlaying={isPlaying}
          noteInputRef={noteInputRef}
          onBack={() => setActiveProject(null)}
          onSetPlayhead={setPlayheadMs}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onSendControl={sendControl}
          onOpenConnect={() => setShowConnect(true)}
          onRefreshProject={(p) => {
            setActiveProject(p);
            setPreviewKey((k) => k + 1);
          }}
        />
      )}

      {/* Modals */}
      {showConnect && (
        <AgentConnectModal
          cards={agentCards}
          session={session}
          mcpUrl={mcpUrl}
          onUpdateCards={setAgentCards}
          onClose={() => setShowConnect(false)}
        />
      )}

      {showChecklist && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1C18]/50 p-4 backdrop-blur-sm"
          onClick={() => setShowChecklist(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#DFD7C7] bg-[#FAF7F2] p-6 shadow-2xl"
          >
            <TopEdgeHighlight />
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-[#1F1C18]">Local Setup Checklist</h3>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setShowChecklist(false)}
                className="h-8 w-8 p-0"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="space-y-2.5">
              {checklist.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#DFD7C7] bg-[#F3EFE6] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span className="text-[#1F1C18]">[{item.group}] {item.label}</span>
                    <Badge
                      tone={
                        item.status === 'pass'
                          ? 'emerald'
                          : item.status === 'warn'
                            ? 'amber'
                            : 'red'
                      }
                      className="text-[9px]"
                    >
                      {item.status.toUpperCase()}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[#5F574C]">{item.detail}</p>
                  {item.userAction && <p className="mt-1 font-medium text-[#1F1C18]">{item.userAction}</p>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {showExport && activeProject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1C18]/50 p-4 backdrop-blur-sm"
          onClick={() => setShowExport(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-lg rounded-2xl border border-[#DFD7C7] bg-[#FAF7F2] p-6 shadow-2xl"
          >
            <TopEdgeHighlight />
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-[#1F1C18]">Export Composition</h3>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setShowExport(false)}
                className="h-8 w-8 p-0"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="mb-4 flex flex-wrap gap-2">
              {(['mp4', 'webm', 'mov', 'gif', 'png-sequence'] as ExportFormat[]).map((fmt) => (
                <Button
                  key={fmt}
                  variant={exportFormat === fmt ? 'primary' : 'outline'}
                  size="sm"
                  onClick={() => setExportFormat(fmt)}
                >
                  {fmt.toUpperCase()}
                </Button>
              ))}
            </div>
            <Button
              variant="accent"
              size="lg"
              onClick={() => void triggerExport()}
              className="w-full font-bold"
            >
              Start Local Render ({exportFormat.toUpperCase()})
            </Button>
            {exportStatus && (
              <div className="mt-3 rounded-xl border border-[#3A332C] bg-[#211D19] p-3 font-mono text-xs text-[#F3EFE6]">
                {exportStatus}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

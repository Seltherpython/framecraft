"use client";

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clapperboard,
  Download,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  Info,
  Menu,
  Palette,
  Plug,
  Plus,
  Sparkles,
  X
} from 'lucide-react';
import type {
  ActivityEntry,
  AgentSessionInfo,
  AspectRatio,
  ChecklistItem,
  CreatedVideo,
  ExportFormat,
  Project
} from '../shared/contracts';
import type { StylePreset } from '../styles/index';
import { AgentConnectModal, type AgentCardState, type AgentProviderInfo } from './components/AgentConnectModal';
import { BrandLogo } from './components/BrandLogo';
import { AgentCursorOverlay, type CursorState } from './components/AgentCursorOverlay';
import { FolderPickerModal } from './components/FolderPickerModal';
import { HowToUsePage, InfoPage, LandingPage, type PageRoute } from './components/MarketingPages';
import {
  MicroNoiseOverlay,
  PageTransition,
  SPRING_SNAPPY,
  SPRING_TRANSITION,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
  TopEdgeHighlight
} from './components/Primitives';
import { SmoothScroll } from './components/SmoothScroll';
import { StudioWorkspace, type AgentRuntimeStatus } from './components/StudioWorkspace';
import { Badge, Button } from './components/ui';
import { cn } from './lib/cn';

function initialRoute(): PageRoute {
  const p = window.location.pathname;
  if (p === '/about') return 'landing';
  if (p === '/info') return 'info';
  if (p === '/how-to-use') return 'how-to-use';
  if (p === '/styles') return 'styles';
  return 'studio';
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
  const [defaultOutputDir, setDefaultOutputDir] = useState('~/FrameCraft/Videos');
  const [createdVideos, setCreatedVideos] = useState<CreatedVideo[]>([]);

  // Modals & mobile nav
  const [showConnect, setShowConnect] = useState(false);
  const [showChecklist, setShowChecklist] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [folderPickerTarget, setFolderPickerTarget] = useState<
    null | 'new-source' | 'new-output' | 'active-output'
  >(null);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);

  // Project creation (Clean 6-step workflow: Title + Video Prompt + Aspect Ratio + Local Folders + Output Folder)
  const [newTitle, setNewTitle] = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [newAspect, setNewAspect] = useState<AspectRatio>('16:9');
  const [newConnectedFolders, setNewConnectedFolders] = useState<string[]>([]);
  const [newOutputDir, setNewOutputDir] = useState('');
  const [createError, setCreateError] = useState('');

  // Playback & Export
  const [playheadMs, setPlayheadMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('mp4');
  const [exportProgress, setExportProgress] = useState<number | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [cursor, setCursor] = useState<CursorState>({ visible: false, x: 240, y: 200, label: 'Agent' });
  const noteInputRef = useRef<HTMLInputElement | null>(null);

  const navigate = (next: PageRoute) => {
    setRoute(next);
    const pathMap: Record<PageRoute, string> = {
      landing: '/about',
      studio: '/',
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
      if (data.defaultOutputDir) {
        setDefaultOutputDir(data.defaultOutputDir);
        setNewOutputDir((cur) => cur || data.defaultOutputDir);
      }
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
          if (p.status === 'done') {
            setExportProgress(100);
            setExportStatus(`Saved to local folder: ${p.outputPath}`);
            if (p.projectId) void refreshCreatedVideos(p.projectId);
          } else if (p.status === 'error') {
            setExportProgress(null);
            setExportStatus(`Render failed: ${p.error}`);
            if (p.projectId) void refreshCreatedVideos(p.projectId);
          } else {
            setExportProgress(typeof p.progress === 'number' ? p.progress : 10);
            setExportStatus(`Rendering via HyperFrames... ${p.progress ?? 0}%`);
          }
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

  const refreshCreatedVideos = async (projectId: string) => {
    const res = await fetch(`/api/projects/${projectId}/videos`);
    if (res.ok) {
      const data = await res.json();
      setCreatedVideos(data.videos ?? []);
    }
  };

  useEffect(() => {
    if (activeProject) {
      void refreshCreatedVideos(activeProject.id);
    } else {
      setCreatedVideos([]);
    }
  }, [activeProject?.id]);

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
    setCreateError('');
    const title = newTitle.trim() || (newPrompt.trim() ? newPrompt.trim().slice(0, 42) : 'Untitled Video');
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        prompt: newPrompt.trim(),
        aspectRatio: newAspect,
        connectedFolders: newConnectedFolders,
        outputDir: newOutputDir.trim() || defaultOutputDir
      })
    });
    const data = await res.json();
    if (!res.ok) {
      setCreateError(data.error ?? 'Could not create project');
      return;
    }
    setActiveProject(data.project);
    setNewTitle('');
    setNewPrompt('');
    setNewConnectedFolders([]);
  };

  const createProjectWithStyle = async (styleId: string, styleName: string) => {
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: `${styleName} Video`,
        aspectRatio: '16:9',
        styleId,
        outputDir: defaultOutputDir
      })
    });
    if (res.ok) {
      const { project } = await res.json();
      setActiveProject(project);
      navigate('studio');
    }
  };

  const updateActiveProjectOutputDir = async (dir: string) => {
    if (!activeProject) return;
    const res = await fetch(`/api/projects/${activeProject.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ outputDir: dir })
    });
    if (res.ok) {
      const { project } = await res.json();
      setActiveProject(project);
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
    setExportProgress(5);
    setExportStatus('Starting local HyperFrames render...');
    const res = await fetch(`/api/projects/${activeProject.id}/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        format: exportFormat,
        outputDir: activeProject.outputDir || defaultOutputDir
      })
    });
    const data = await res.json();
    if (!res.ok) {
      setExportProgress(null);
      setExportStatus(data.error ?? 'Failed to start render.');
    }
  };

  const connectedCard = agentCards.find((c) => c.status === 'connected');
  const agentDisplayName =
    session.agentName ??
    connectedCard?.name ??
    (session.connected ? 'Agent' : null);

  return (
    <div className="flex min-h-screen w-full flex-col overflow-x-clip bg-[#FAF7F2] text-[#1F1C18]">
      <MicroNoiseOverlay />
      <AgentCursorOverlay cursor={cursor} />

      {/* Top Navigation Bar — Warm Porcelain Editorial Paper (100% Responsive) */}
      <header className="sticky top-0 z-40 flex h-14 w-full items-center justify-between gap-2 border-b border-[#DFD7C7] bg-[#FAF7F2]/92 px-3 backdrop-blur-md sm:px-4">
        <div className="flex min-w-0 items-center gap-3 md:gap-6">
          <button
            onClick={() => {
              setMobileMenuOpen(false);
              setActiveProject(null);
              navigate('studio');
            }}
            className="flex shrink-0 items-center cursor-pointer"
          >
            <BrandLogo size="md" />
          </button>

          <nav className="hidden items-center gap-1 lg:flex">
            {(
              [
                ['studio', 'Studio', Clapperboard],
                ['styles', 'Styles', Palette],
                ['how-to-use', 'How to Use', BookOpen],
                ['info', 'Architecture', Info]
              ] as const
            ).map(([id, label, Icon]) => {
              const active = route === id;
              return (
                <button
                  key={id}
                  onClick={() => navigate(id)}
                  className={cn(
                    'relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                    active ? 'font-semibold text-[#1F1C18]' : 'text-[#5F574C] hover:text-[#1F1C18]'
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-active-pill"
                      transition={SPRING_TRANSITION}
                      className="absolute inset-0 rounded-lg border border-[#DFD7C7] bg-[#F3EFE6] shadow-xs"
                    />
                  )}
                  <Icon className={cn('relative z-10 h-3.5 w-3.5', active && 'text-[#D95D39]')} />
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {session.connected || connectedCard ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowConnect(true)}
              className="max-w-[140px] gap-1.5 border-[#3D7A6E]/40 bg-[#3D7A6E]/10 text-[#2B5D53] shadow-xs sm:max-w-none sm:gap-2"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#3D7A6E] animate-pulse" />
              <span className="truncate">
                {agentDisplayName}
                {session.modelName ? ` · ${session.modelName}` : ''}
              </span>
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowConnect(true)}
              className="gap-1.5 px-2.5 sm:px-3"
            >
              <Plug className="h-3.5 w-3.5 shrink-0 text-[#D95D39]" />
              <span className="hidden sm:inline">Connect Agent</span>
              <span className="sm:hidden">Agent</span>
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => void openChecklist()}
            className="hidden gap-1.5 sm:inline-flex"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-[#3D7A6E]" />
            <span>Checklist</span>
          </Button>

          {activeProject && route === 'studio' && (
            <Button
              variant="accent"
              size="sm"
              onClick={() => setShowExport(true)}
              className="gap-1.5 px-2.5 font-semibold shadow-xs sm:px-3"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export</span>
            </Button>
          )}

          {/* Mobile/Tablet Menu Toggle (< lg) */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DFD7C7] bg-[#F3EFE6] text-[#1F1C18] lg:hidden cursor-pointer"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Animated Mobile/Tablet Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-b border-[#DFD7C7] bg-[#F3EFE6] lg:hidden"
          >
            <div className="flex flex-col gap-1 p-3">
              {(
                [
                  ['studio', 'Studio', Clapperboard],
                  ['styles', 'Styles', Palette],
                  ['how-to-use', 'How to Use', BookOpen],
                  ['info', 'Architecture', Info]
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    navigate(id);
                    setMobileMenuOpen(false);
                  }}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium cursor-pointer',
                    route === id
                      ? 'border border-[#DFD7C7] bg-[#FCFBF8] font-semibold text-[#1F1C18]'
                      : 'text-[#5F574C]'
                  )}
                >
                  <Icon className={cn('h-4 w-4', route === id && 'text-[#D95D39]')} />
                  <span>{label}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void openChecklist();
                }}
                className="flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-[#5F574C] cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4 text-[#3D7A6E]" />
                <span>Local Setup Checklist</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pages with Smooth Route Transitions */}
      <AnimatePresence mode="wait">
        {route === 'landing' && (
          <PageTransition key="landing" routeKey="landing">
            <LandingPage onNavigate={navigate} onOpenConnect={() => setShowConnect(true)} />
          </PageTransition>
        )}
        {route === 'info' && (
          <PageTransition key="info" routeKey="info">
            <InfoPage onNavigate={navigate} />
          </PageTransition>
        )}
        {route === 'how-to-use' && (
          <PageTransition key="how-to-use" routeKey="how-to-use">
            <HowToUsePage onNavigate={navigate} onOpenConnect={() => setShowConnect(true)} />
          </PageTransition>
        )}

        {route === 'styles' && (
          <PageTransition key="styles" routeKey="styles">
            <SmoothScroll>
              <main className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-14">
                <div className="flex flex-col justify-between gap-4 border-b border-[#DFD7C7] pb-7 md:flex-row md:items-end">
                  <div>
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#867C6E]">
                      HyperFrames Motion Presets
                    </p>
                    <h1 className="mt-2 font-display text-3xl font-semibold text-[#1F1C18] sm:text-5xl">
                      Curated 2D Style Library
                    </h1>
                  </div>
                  <p className="max-w-md text-sm leading-relaxed text-[#5F574C]">
                    Token-efficient design systems your connected agent applies directly inside HyperFrames compositions.
                  </p>
                </div>

                <motion.div
                  variants={STAGGER_CONTAINER}
                  initial="hidden"
                  animate="visible"
                  className="mt-9 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3"
                >
                  {styles.map((s) => (
                    <motion.div
                      key={s.id}
                      variants={STAGGER_ITEM}
                      whileHover={{ y: -4 }}
                      transition={SPRING_SNAPPY}
                      className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6] p-4 shadow-[0_2px_8px_rgba(31,28,24,0.04)]"
                    >
                      <TopEdgeHighlight />
                      <div>
                        <div
                          className="relative mb-4 flex h-36 flex-col justify-between overflow-hidden rounded-xl border p-4 transition-transform duration-300 group-hover:scale-[1.01]"
                          style={{
                            background: s.palette.bg,
                            borderColor: `${s.palette.accent}55`,
                            color: s.palette.ink
                          }}
                        >
                          <div className="flex items-center justify-between font-mono text-[10px] opacity-75">
                            <span>01 / HYPERFRAMES</span>
                            <span>60 FPS</span>
                          </div>
                          <div>
                            <div className="font-display text-2xl font-bold tracking-tight">
                              {s.name}
                            </div>
                            <div className="mt-2 flex items-center gap-1.5">
                              <span
                                className="h-2.5 w-6 rounded-full"
                                style={{ background: s.palette.accent }}
                              />
                              <span
                                className="h-2.5 w-2.5 rounded-full border border-current/25"
                                style={{ background: s.palette.ink }}
                              />
                              <span
                                className="h-2.5 w-2.5 rounded-full border border-current/25"
                                style={{ background: s.palette.bg }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="font-mono text-[11px] font-semibold text-[#D95D39]">{s.id}</div>
                        <p className="mt-1 text-xs leading-relaxed text-[#5F574C]">{s.tagline}</p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-[#DFD7C7] pt-3">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-[#867C6E]">
                          16:9 · 9:16 · 1:1
                        </span>
                        <button
                          type="button"
                          onClick={() => void createProjectWithStyle(s.id, s.name)}
                          className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#1F1C18] hover:text-[#D95D39] transition-colors cursor-pointer"
                        >
                          <span>Use in Studio</span>
                          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </motion.div>
              </main>
            </SmoothScroll>
          </PageTransition>
        )}

        {route === 'studio' && !activeProject && (
          <PageTransition key="studio-list" routeKey="studio-list">
            <SmoothScroll>
              <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
                <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DFD7C7] pb-5">
                  <div>
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#867C6E]">
                      Frame Craft Studio
                    </p>
                    <h1 className="mt-1 font-display text-3xl font-semibold text-[#1F1C18] sm:text-4xl">
                      Your Video Projects
                    </h1>
                  </div>
                  {!agentDisplayName ? (
                    <Button
                      variant="accent"
                      size="sm"
                      onClick={() => setShowConnect(true)}
                      className="gap-1.5 font-semibold"
                    >
                      <Plug className="h-3.5 w-3.5" />
                      <span>Step 1: Connect Your Agent</span>
                    </Button>
                  ) : (
                    <div className="inline-flex items-center gap-2 rounded-full border border-[#3D7A6E]/35 bg-[#3D7A6E]/10 px-3 py-1 font-mono text-[11px] font-semibold text-[#2E6258]">
                      <span className="h-2 w-2 rounded-full bg-[#3D7A6E]" />
                      <span>{agentDisplayName} Connected</span>
                    </div>
                  )}
                </div>

                {/* Clean Guided New Project Form (Steps 2–4 + Step 6 Local Output Folder) */}
                <form
                  onSubmit={createProject}
                  className="relative mt-6 space-y-4 overflow-hidden rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6] p-5 shadow-[0_2px_12px_rgba(31,28,24,0.04)] sm:p-6"
                >
                  <TopEdgeHighlight />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-xl font-semibold text-[#1F1C18]">
                        Start a New Video
                      </h2>
                      <p className="text-xs text-[#5F574C]">
                        Explain the video you want, pick an aspect ratio, and optionally connect local folders for your agent to browse.
                      </p>
                    </div>
                  </div>

                  {/* Row 1: Title + Aspect Ratio */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                    <div className="md:col-span-7">
                      <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#5F574C]">
                        Project Name
                      </label>
                      <input
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        placeholder="e.g. Launch Announcement, Feature Reveal, Social Reel"
                        className="h-10 w-full rounded-xl border border-[#DFD7C7] bg-[#FCFBF8] px-3.5 text-sm text-[#1F1C18] placeholder-[#867C6E] outline-none focus:border-[#D95D39] transition-colors"
                      />
                    </div>
                    <div className="md:col-span-5">
                      <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#5F574C]">
                        Aspect Ratio
                      </label>
                      <div className="grid h-10 grid-cols-3 rounded-xl border border-[#DFD7C7] bg-[#EAE3D5] p-1 font-mono text-xs">
                        {(
                          [
                            { id: '16:9', label: '16:9 Wide' },
                            { id: '9:16', label: '9:16 Reel' },
                            { id: '1:1', label: '1:1 Square' }
                          ] as const
                        ).map((ar) => (
                          <button
                            key={ar.id}
                            type="button"
                            onClick={() => setNewAspect(ar.id)}
                            className={cn(
                              'relative flex items-center justify-center rounded-lg px-2 transition-colors cursor-pointer',
                              newAspect === ar.id ? 'font-semibold text-[#1F1C18]' : 'text-[#5F574C]'
                            )}
                          >
                            {newAspect === ar.id && (
                              <motion.span
                                layoutId="composer-aspect-pill"
                                transition={SPRING_SNAPPY}
                                className="absolute inset-0 rounded-lg bg-[#FCFBF8] shadow-xs"
                              />
                            )}
                            <span className="relative z-10">{ar.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Row 2: Video Brief / Prompt */}
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#5F574C]">
                      What type of video do you want?
                    </label>
                    <textarea
                      rows={3}
                      value={newPrompt}
                      onChange={(e) => setNewPrompt(e.target.value)}
                      placeholder="Describe the motion graphics, pacing, headline moments, colors, and how your agent should use any files in your connected local folders..."
                      className="w-full resize-none rounded-xl border border-[#DFD7C7] bg-[#FCFBF8] px-3.5 py-2.5 text-sm text-[#1F1C18] placeholder-[#867C6E] outline-none focus:border-[#D95D39] transition-colors"
                    />
                  </div>

                  {/* Row 3: Optional Local Folders + Save MP4 Folder */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="rounded-xl border border-[#DFD7C7] bg-[#FAF7F2] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#5F574C]">
                          Local Folders (Optional)
                        </span>
                        <button
                          type="button"
                          onClick={() => setFolderPickerTarget('new-source')}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#DFD7C7] bg-[#FCFBF8] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#1F1C18] hover:border-[#D95D39] cursor-pointer transition-colors"
                        >
                          <FolderPlus className="h-3.5 w-3.5 text-[#D95D39]" />
                          <span>Connect Folder</span>
                        </button>
                      </div>
                      {newConnectedFolders.length === 0 ? (
                        <p className="mt-2 text-xs text-[#867C6E]">
                          Optional — let your agent browse local logos, images, copy, or brand kits.
                        </p>
                      ) : (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {newConnectedFolders.map((folder) => (
                            <span
                              key={folder}
                              className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[#DFD7C7] bg-[#FCFBF8] px-2.5 py-1 font-mono text-[11px] text-[#1F1C18]"
                            >
                              <Folder className="h-3 w-3 shrink-0 text-[#D95D39]" />
                              <span className="truncate max-w-[200px]" title={folder}>
                                {folder}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setNewConnectedFolders((prev) => prev.filter((f) => f !== folder))
                                }
                                className="text-[#867C6E] hover:text-[#D95D39] cursor-pointer"
                                aria-label={`Remove ${folder}`}
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border border-[#DFD7C7] bg-[#FAF7F2] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#5F574C]">
                          Save Rendered MP4s To
                        </span>
                        <button
                          type="button"
                          onClick={() => setFolderPickerTarget('new-output')}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#DFD7C7] bg-[#FCFBF8] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#1F1C18] hover:border-[#D95D39] cursor-pointer transition-colors"
                        >
                          <FolderOpen className="h-3.5 w-3.5 text-[#3D7A6E]" />
                          <span>Change</span>
                        </button>
                      </div>
                      <p
                        className="mt-2 truncate font-mono text-xs text-[#1F1C18]"
                        title={newOutputDir || defaultOutputDir}
                      >
                        {newOutputDir || defaultOutputDir}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#867C6E]">
                        Every rendered MP4 is saved here and tracked in Created Videos.
                      </p>
                    </div>
                  </div>

                  {createError && (
                    <div className="rounded-xl border border-[#D95D39]/40 bg-[#D95D39]/10 px-3 py-2 text-xs text-[#A93C1E]">
                      {createError}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span className="font-mono text-[11px] text-[#867C6E]">
                      Engine: HyperFrames · 100% Local · No Demo Templates
                    </span>
                    <Button
                      type="submit"
                      variant="accent"
                      size="md"
                      className="h-10 gap-1.5 px-6 font-semibold"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Create &amp; Open Studio</span>
                    </Button>
                  </div>
                </form>

                {projects.length === 0 ? (
                  <div className="mt-8 flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#CEC3AE] bg-[#F3EFE6]/70 py-16 text-center text-[#5F574C]">
                    <FolderOpen className="mb-3 h-8 w-8 text-[#867C6E]" />
                    <p className="font-display text-lg font-semibold text-[#1F1C18]">
                      No projects yet
                    </p>
                    <p className="mt-1 text-xs text-[#5F574C]">
                      Describe your video above to create your first HyperFrames project.
                    </p>
                  </div>
                ) : (
                  <motion.div
                    variants={STAGGER_CONTAINER}
                    initial="hidden"
                    animate="visible"
                    className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3"
                  >
                    {projects.map((p) => (
                      <motion.button
                        key={p.id}
                        variants={STAGGER_ITEM}
                        whileHover={{ y: -4 }}
                        whileTap={{ scale: 0.988 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => setActiveProject(p)}
                        className="group relative flex flex-col overflow-hidden rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6] text-left shadow-[0_2px_8px_rgba(31,28,24,0.04)] hover:border-[#D95D39]/70 cursor-pointer transition-colors"
                      >
                        <div className="relative flex h-32 w-full flex-col justify-between border-b border-[#342E28] bg-[#1A1714] p-4 text-[#FAF7F2]">
                          <div className="flex items-center justify-between font-mono text-[10px] text-[#8E8477]">
                            <span>HYPERFRAMES · {(p.connectedFolders?.length ?? 0)} FOLDER{(p.connectedFolders?.length ?? 0) === 1 ? '' : 'S'}</span>
                            <span className="rounded bg-[#2A241F] px-1.5 py-0.5 text-[#DFD7C7]">
                              {p.aspectRatio}
                            </span>
                          </div>
                          {p.prompt ? (
                            <p className="line-clamp-2 text-xs leading-relaxed text-[#CFC6B8]">
                              {p.prompt}
                            </p>
                          ) : (
                            <p className="text-xs italic text-[#8E8477]">Ready for your agent prompt</p>
                          )}
                          <div className="flex items-end justify-between">
                            <span className="truncate pr-3 font-mono text-xs text-[#D97757]">
                              {p.scenes.length} scene{p.scenes.length === 1 ? '' : 's'} · {p.fps}fps
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#68B8A4]">
                              <Sparkles className="h-3 w-3" /> Open Studio
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 p-4">
                          <div className="min-w-0">
                            <div className="truncate font-display text-lg font-semibold text-[#1F1C18]">
                              {p.title}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-[#867C6E]">
                              <Film className="h-3 w-3 text-[#D95D39]" />
                              <span className="truncate">{p.outputDir || defaultOutputDir}</span>
                            </div>
                          </div>
                          <ArrowRight className="h-4 w-4 shrink-0 text-[#867C6E] transition-transform group-hover:translate-x-1 group-hover:text-[#D95D39]" />
                        </div>
                      </motion.button>
                    ))}
                  </motion.div>
                )}
              </main>
            </SmoothScroll>
          </PageTransition>
        )}

        {route === 'studio' && activeProject && (
          <PageTransition key={`studio-${activeProject.id}`} routeKey={`studio-${activeProject.id}`}>
            <StudioWorkspace
              project={activeProject}
              styles={styles}
              providers={providers}
              agentCards={agentCards}
              session={session}
              runtimeStatus={runtimeStatus}
              activity={activity}
              createdVideos={createdVideos}
              defaultOutputDir={defaultOutputDir}
              mcpUrl={mcpUrl}
              previewKey={previewKey}
              playheadMs={playheadMs}
              isPlaying={isPlaying}
              noteInputRef={noteInputRef}
              onBack={() => setActiveProject(null)}
              onSetPlayhead={setPlayheadMs}
              onTogglePlay={() => setIsPlaying((p) => !p)}
              onSendControl={sendControl}
              onOpenConnect={() => setShowConnect(true)}
              onOpenExport={() => setShowExport(true)}
              onRefreshVideos={() => void refreshCreatedVideos(activeProject.id)}
              onRefreshProject={(p) => {
                setActiveProject(p);
                setPreviewKey((k) => k + 1);
              }}
            />
          </PageTransition>
        )}
      </AnimatePresence>

      {/* Modals */}
      <AnimatePresence>
        {showConnect && (
          <AgentConnectModal
            cards={agentCards}
            session={session}
            mcpUrl={mcpUrl}
            projectId={activeProject?.id ?? null}
            onUpdateCards={setAgentCards}
            onClose={() => setShowConnect(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showChecklist && (
          <motion.div
            role="dialog"
            aria-modal="true"
            data-lenis-prevent
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1C18]/50 p-3 backdrop-blur-sm sm:p-4"
            onClick={() => setShowChecklist(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={SPRING_TRANSITION}
              onClick={(e) => e.stopPropagation()}
              data-lenis-prevent
              className="relative max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#DFD7C7] bg-[#FAF7F2] p-5 shadow-2xl sm:p-6"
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
              <motion.div
                variants={STAGGER_CONTAINER}
                initial="hidden"
                animate="visible"
                className="space-y-2.5"
              >
                {checklist.map((item) => (
                  <motion.div
                    key={item.id}
                    variants={STAGGER_ITEM}
                    className="rounded-xl border border-[#DFD7C7] bg-[#F3EFE6] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span className="text-[#1F1C18]">[{item.group}] {item.label}</span>
                      <Badge
                        tone={
                          item.status === 'pass'
                            ? 'emerald'
                            : item.status === 'warn'
                              ? 'amber'
                              : 'red'
                        }
                        className="shrink-0 text-[9px]"
                      >
                        {item.status.toUpperCase()}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[#5F574C]">{item.detail}</p>
                    {item.userAction && <p className="mt-1 font-medium text-[#1F1C18]">{item.userAction}</p>}
                  </motion.div>
                ))}
              </motion.div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showExport && activeProject && (
          <motion.div
            role="dialog"
            aria-modal="true"
            data-lenis-prevent
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1C18]/50 p-3 backdrop-blur-sm sm:p-4"
            onClick={() => setShowExport(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={SPRING_TRANSITION}
              onClick={(e) => e.stopPropagation()}
              data-lenis-prevent
              className="relative max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#DFD7C7] bg-[#FAF7F2] p-5 shadow-2xl sm:p-6"
            >
              <TopEdgeHighlight />
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-xl font-bold text-[#1F1C18]">
                    Render &amp; Created Videos
                  </h3>
                  <p className="text-xs text-[#5F574C]">
                    HyperFrames renders deterministic video files straight into your local folder.
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => setShowExport(false)}
                  className="h-8 w-8 p-0"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>

              {/* Local Destination Folder */}
              <div className="mb-4 rounded-xl border border-[#DFD7C7] bg-[#F3EFE6] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#5F574C]">
                    Destination Local Folder
                  </span>
                  <button
                    type="button"
                    onClick={() => setFolderPickerTarget('active-output')}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DFD7C7] bg-[#FCFBF8] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#1F1C18] hover:border-[#D95D39] cursor-pointer"
                  >
                    <FolderOpen className="h-3.5 w-3.5 text-[#3D7A6E]" />
                    <span>Change Folder</span>
                  </button>
                </div>
                <div className="mt-1.5 truncate font-mono text-xs text-[#1F1C18]">
                  {activeProject.outputDir || defaultOutputDir}
                </div>
              </div>

              {/* Format Selection */}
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
                disabled={activeProject.scenes.length === 0}
                onClick={() => void triggerExport()}
                className="w-full font-bold"
              >
                {activeProject.scenes.length === 0
                  ? 'Add scenes with your agent before rendering'
                  : `Render ${exportFormat.toUpperCase()} to Local Folder`}
              </Button>

              {exportStatus && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-3 rounded-xl border border-[#3A332C] bg-[#211D19] p-3 font-mono text-xs text-[#F3EFE6]"
                >
                  <div>{exportStatus}</div>
                  {exportProgress !== null && exportProgress < 100 && (
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#3A332C]">
                      <div
                        className="h-full bg-[#D95D39] transition-all duration-300"
                        style={{ width: `${Math.max(5, exportProgress)}%` }}
                      />
                    </div>
                  )}
                </motion.div>
              )}

              {/* Accounted Created Videos List */}
              <div className="mt-5 border-t border-[#DFD7C7] pt-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#5F574C]">
                    Created Videos ({createdVideos.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => void refreshCreatedVideos(activeProject.id)}
                    className="font-mono text-[11px] font-medium text-[#D95D39] hover:underline cursor-pointer"
                  >
                    Refresh
                  </button>
                </div>

                {createdVideos.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#CEC3AE] bg-[#F3EFE6]/60 px-3 py-4 text-center text-xs text-[#867C6E]">
                    No rendered videos for this project yet. Click Render above to generate your MP4.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {createdVideos.map((v) => (
                      <div
                        key={v.jobId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DFD7C7] bg-[#F3EFE6] px-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-semibold text-[#1F1C18]">
                              {v.filename}
                            </span>
                            <Badge
                              tone={
                                v.status === 'done'
                                  ? 'emerald'
                                  : v.status === 'error'
                                    ? 'red'
                                    : 'amber'
                              }
                              className="text-[9px]"
                            >
                              {v.status.toUpperCase()}
                            </Badge>
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[10px] text-[#5F574C]" title={v.outputPath}>
                            {v.outputPath}
                          </div>
                          {typeof v.sizeBytes === 'number' && v.sizeBytes > 0 && (
                            <div className="mt-0.5 font-mono text-[10px] text-[#867C6E]">
                              {(v.sizeBytes / (1024 * 1024)).toFixed(2)} MB · {v.existsOnDisk ? 'Verified on disk' : 'File moved'}
                            </div>
                          )}
                        </div>
                        {v.status === 'done' && v.existsOnDisk && (
                          <a
                            href={`/api/videos/${v.jobId}/file`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#1F1C18] px-2.5 py-1.5 font-mono text-[11px] font-semibold text-[#FAF7F2] hover:bg-[#342E28]"
                          >
                            <Download className="h-3 w-3" />
                            <span>Open</span>
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Local Folder Picker Modal */}
      <AnimatePresence>
        {folderPickerTarget && (
          <FolderPickerModal
            title={
              folderPickerTarget === 'new-source'
                ? 'Connect a Local Folder'
                : 'Choose Folder for Rendered Videos'
            }
            subtitle={
              folderPickerTarget === 'new-source'
                ? 'Your connected agent can browse files in this folder to create your HyperFrames motion graphics.'
                : 'Rendered MP4 files will be written straight into this local folder.'
            }
            initialPath={
              folderPickerTarget === 'active-output'
                ? activeProject?.outputDir || defaultOutputDir
                : folderPickerTarget === 'new-output'
                  ? newOutputDir || defaultOutputDir
                  : undefined
            }
            confirmLabel={
              folderPickerTarget === 'new-source' ? 'Connect Folder' : 'Save Videos Here'
            }
            onSelect={(selectedPath) => {
              if (folderPickerTarget === 'new-source') {
                setNewConnectedFolders((prev) =>
                  prev.includes(selectedPath) ? prev : [...prev, selectedPath]
                );
              } else if (folderPickerTarget === 'new-output') {
                setNewOutputDir(selectedPath);
              } else if (folderPickerTarget === 'active-output') {
                void updateActiveProjectOutputDir(selectedPath);
              }
              setFolderPickerTarget(null);
            }}
            onClose={() => setFolderPickerTarget(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

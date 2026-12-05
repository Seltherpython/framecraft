"use client";

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Download,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Layers,
  Palette,
  Pause,
  Play,
  Plug,
  Redo2,
  RotateCcw,
  Scissors,
  Send,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  Upload,
  X
} from 'lucide-react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  horizontalListSortingStrategy,
  useSortable
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type {
  ActivityEntry,
  AgentSessionInfo,
  AspectRatio,
  CreatedVideo,
  Project,
  Scene
} from '../../shared/contracts';
import type { StylePreset } from '../../styles/index';
import type { AgentCardState } from './AgentConnectModal';
import { FolderPickerModal } from './FolderPickerModal';
import { SPRING_SNAPPY } from './Primitives';
import { cn } from '../lib/cn';

export interface AgentRuntimeStatus {
  state: 'idle' | 'thinking' | 'executing_tool' | 'error';
  providerId?: string;
  providerName?: string;
  modelName?: string;
  pid?: number;
  turnsCompleted: number;
  lastDurationMs?: number;
  lastError?: string;
}

type FeedFilter = 'all' | 'diff' | 'note';
type ComposerMode = 'run' | 'note';

function formatTimecode(ms: number, fps: number): string {
  const safeFps = Math.max(12, fps || 30);
  const totalFrames = Math.floor((ms / 1000) * safeFps);
  const frames = totalFrames % safeFps;
  const totalSec = Math.floor(totalFrames / safeFps);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `00:${pad(mins)}:${pad(secs)}:${pad(frames)}`;
}

function toProjectFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return `${slug || 'untitled_cut'}.fcraft`;
}

const WAVEFORM_BARS = [
  28, 56, 78, 64, 42, 18, 8, 8, 52, 86, 94, 72, 60, 78, 92, 66, 36, 12,
  10, 62, 88, 96, 74, 58, 82, 70, 48, 22, 10, 68, 92, 84, 76, 54, 40,
  62, 74, 44, 34, 68, 82, 56, 38, 50, 64, 48, 72, 60, 42, 32, 54, 46
];

function DarkResizer({ direction = 'horizontal' }: { direction?: 'horizontal' | 'vertical' }) {
  return (
    <Separator
      className={cn(
        'group relative flex items-center justify-center bg-[#2B2621] transition-colors hover:bg-[#D95D39]/50',
        direction === 'horizontal' ? 'w-px cursor-col-resize' : 'h-px cursor-row-resize'
      )}
    />
  );
}

function SortableTimelineClip({
  scene,
  isActive,
  widthPct,
  onSelect
}: {
  scene: Scene;
  isActive: boolean;
  widthPct: number;
  onSelect: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: scene.id
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    width: `${Math.max(14, widthPct)}%`,
    opacity: isDragging ? 0.6 : 1,
    zIndex: isDragging ? 30 : 'auto'
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onSelect}
      className={cn(
        'group relative flex h-8 shrink-0 items-center justify-between gap-1.5 rounded-[5px] border px-2.5 text-left transition-colors cursor-pointer select-none',
        isActive
          ? 'border-[#D95D39] bg-[#2F2621] text-[#FAF7F2]'
          : 'border-[#39322B] bg-[#28231E] text-[#DFD7C7] hover:border-[#52483E]'
      )}
    >
      <span className="truncate font-mono text-[11px] font-medium">{scene.title}</span>
      <button
        {...attributes}
        {...listeners}
        type="button"
        onClick={(e) => e.stopPropagation()}
        className="rounded p-0.5 text-[#756C61] opacity-0 transition-opacity group-hover:opacity-100 hover:text-[#FAF7F2] cursor-grab active:cursor-grabbing"
        title="Drag to reorder scene"
      >
        <GripVertical className="h-3 w-3" />
      </button>
    </div>
  );
}

export function StudioWorkspace({
  project,
  styles,
  providers = [],
  agentCards = [],
  session,
  runtimeStatus,
  activity,
  createdVideos = [],
  defaultOutputDir = '~/FrameCraft/Videos',
  previewKey,
  playheadMs,
  isPlaying,
  noteInputRef,
  onBack,
  onSetPlayhead,
  onTogglePlay,
  onSendControl,
  onOpenConnect,
  onOpenExport,
  onRefreshVideos,
  onRefreshProject
}: {
  project: Project;
  styles: StylePreset[];
  providers?: any[];
  agentCards?: AgentCardState[];
  session: AgentSessionInfo;
  runtimeStatus: AgentRuntimeStatus;
  activity: ActivityEntry[];
  createdVideos?: CreatedVideo[];
  defaultOutputDir?: string;
  previewKey: number;
  playheadMs: number;
  isPlaying: boolean;
  noteInputRef: React.RefObject<HTMLInputElement | null>;
  onBack: () => void;
  onSetPlayhead: (ms: number) => void;
  onTogglePlay: () => void;
  onSendControl: (action: 'pause' | 'resume' | 'take_over') => Promise<void>;
  onOpenConnect: () => void;
  onOpenExport?: () => void;
  onRefreshVideos?: () => void;
  onRefreshProject: (p: Project) => void;
}) {
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [composerMode, setComposerMode] = useState<ComposerMode>('run');
  const [inputText, setInputText] = useState('');
  const [runError, setRunError] = useState<string | null>(null);
  const [showDrawer, setShowDrawer] = useState(false);
  const [showFolderPicker, setShowFolderPicker] = useState(false);
  const [briefDraft, setBriefDraft] = useState(project.prompt ?? '');
  const [briefSaved, setBriefSaved] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [expandedDiffs, setExpandedDiffs] = useState<Record<string, boolean>>({});
  const [vuLevel, setVuLevel] = useState<[number, number]>([64, 58]);
  const [mobilePane, setMobilePane] = useState<'stage' | 'stream' | 'timeline'>('stage');
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    setBriefDraft(project.prompt ?? '');
  }, [project.id, project.prompt]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setIsDesktop(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const totalMs = Math.max(project.targetDurationMs, ...project.scenes.map((s) => s.endMs), 15000);
  const playheadPct = Math.max(0, Math.min(100, (playheadMs / totalMs) * 100));

  // Animate dual-channel VU meter organically during playback
  useEffect(() => {
    if (!isPlaying) {
      setVuLevel([project.scenes.length > 0 ? 52 : 66, project.scenes.length > 0 ? 48 : 60]);
      return;
    }
    const id = setInterval(() => {
      const base = 46 + Math.sin(Date.now() / 160) * 22;
      setVuLevel([
        Math.max(18, Math.min(92, Math.round(base + (Math.random() * 16 - 8)))),
        Math.max(18, Math.min(92, Math.round(base + (Math.random() * 14 - 7))))
      ]);
    }, 110);
    return () => clearInterval(id);
  }, [isPlaying, project.scenes.length]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const seek = (ms: number) => {
    const clamped = Math.max(0, Math.min(totalMs, ms));
    onSetPlayhead(clamped);
    iframeRef.current?.contentWindow?.postMessage({ type: 'fc-seek', ms: clamped }, '*');
  };

  const handleRulerScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seek(Math.round(pct * totalMs));
  };

  const handleUndo = async () => {
    const res = await fetch(`/api/projects/${project.id}/undo`, { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      if (data.project) onRefreshProject(data.project);
    }
  };

  const handleRedo = async () => {
    const res = await fetch(`/api/projects/${project.id}/redo`, { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      if (data.project) onRefreshProject(data.project);
    }
  };

  const handleStyle = async (styleId: string) => {
    const res = await fetch(`/api/projects/${project.id}/style`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ styleId })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.project) onRefreshProject(data.project);
    }
  };

  const handleAspect = async (aspectRatio: AspectRatio) => {
    const res = await fetch(`/api/projects/${project.id}/aspect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ aspectRatio })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.project) onRefreshProject(data.project);
    }
  };

  const handleSplit = async () => {
    const res = await fetch(`/api/projects/${project.id}/split`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ atMs: playheadMs })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.project) onRefreshProject(data.project);
    }
  };

  const handleSaveBrief = async () => {
    const res = await fetch(`/api/projects/${project.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: briefDraft.trim() })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.project) onRefreshProject(data.project);
      setBriefSaved(true);
      setTimeout(() => setBriefSaved(false), 2000);
    }
  };

  const handleConnectFolder = async (folderPath: string) => {
    setFolderError(null);
    const res = await fetch(`/api/projects/${project.id}/folders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: folderPath })
    });
    const data = await res.json();
    if (!res.ok) {
      setFolderError(data.error ?? 'Could not connect folder');
      return;
    }
    if (data.project) onRefreshProject(data.project);
  };

  const handleRemoveFolder = async (folderPath: string) => {
    setFolderError(null);
    const res = await fetch(`/api/projects/${project.id}/folders`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: folderPath })
    });
    const data = await res.json();
    if (res.ok && data.project) onRefreshProject(data.project);
  };

  const triggerAgentPrompt = async (promptText: string) => {
    setRunError(null);
    const activeProv =
      providers.find((p) => p.connected) ?? providers.find((p) => p.installed) ?? providers[0];

    const providerId = connectedCard?.id ?? activeProv?.id;
    const providerName = session.agentName ?? connectedCard?.name ?? activeProv?.name;
    const cliCommand = connectedCard?.binaryPath ?? connectedCard?.binaryName ?? activeProv?.cliCommand;
    const modelName = session.modelName ?? connectedCard?.selectedModel;

    if (!providerId || !cliCommand) {
      onOpenConnect();
      setRunError('Connect an AI agent first so it can build your HyperFrames video.');
      return false;
    }

    const res = await fetch('/api/agent/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: project.id,
        prompt: promptText,
        providerId,
        providerName,
        cliCommand,
        modelName
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Failed to start HyperFrames agent run' }));
      setRunError(err.error ?? 'Failed to start HyperFrames agent run');
      return false;
    }
    return true;
  };

  const handleGenerateFromBrief = async () => {
    const promptText =
      project.prompt.trim() ||
      `Create HyperFrames motion graphics for "${project.title}" in ${project.aspectRatio} aspect ratio${
        (project.connectedFolders?.length ?? 0) > 0
          ? ', browsing my connected local folders for logos, media, and copy.'
          : '.'
      }`;
    await triggerAgentPrompt(promptText);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = project.scenes.findIndex((s) => s.id === active.id);
    const newIndex = project.scenes.findIndex((s) => s.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const newScenes = arrayMove(project.scenes, oldIndex, newIndex);
    onRefreshProject({ ...project, scenes: newScenes });
    try {
      const res = await fetch(`/api/projects/${project.id}/scenes/reorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sceneIds: newScenes.map((s) => s.id) })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.project) onRefreshProject(data.project);
      }
    } catch {
      // Keep optimistic order
    }
  };

  const handleUpload = async (file: File) => {
    const res = await fetch(`/api/projects/${project.id}/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'x-file-name': file.name,
        'x-media-role': 'source'
      },
      body: file
    });
    if (res.ok) {
      setUploadNotice(`Uploaded ${file.name}`);
      setTimeout(() => setUploadNotice(null), 3000);
    }
  };

  const handleStopAgent = async () => {
    await fetch('/api/agent/stop', { method: 'POST' });
  };

  const connectedCard =
    agentCards.find((c) => c.status === 'connected') ??
    agentCards.find((c) => c.status === 'installed');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = inputText.trim();
    if (!text) return;
    setRunError(null);

    if (composerMode === 'note') {
      await fetch(`/api/projects/${project.id}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, startMs: playheadMs })
      });
      setInputText('');
      return;
    }

    const ok = await triggerAgentPrompt(text);
    if (ok) setInputText('');
  };

  const filteredActivity = activity.filter((a) => {
    if (a.projectId && a.projectId !== project.id) return false;
    if (feedFilter === 'all') return true;
    if (feedFilter === 'diff') return a.kind === 'code' || a.kind === 'action';
    return a.kind === 'note';
  });

  const isRunning = runtimeStatus.state === 'thinking' || runtimeStatus.state === 'executing_tool';
  const activeAgentLabel = session.connected
    ? `${session.agentName ?? connectedCard?.name ?? 'Agent'}${session.modelName ? ` · ${session.modelName}` : ''}`
    : connectedCard
      ? `${connectedCard.name} (${connectedCard.selectedModel})`
      : 'Connect HyperFrames Agent';

  const resolutionLabel =
    project.aspectRatio === '9:16'
      ? '1080×1920'
      : project.aspectRatio === '1:1'
        ? '1080×1080'
        : '1920×1080';

  const rulerMarks = 5;
  const ticks = Array.from({ length: rulerMarks + 1 }, (_, i) =>
    Math.round((i / rulerMarks) * totalMs)
  );

  const activeScene =
    project.scenes.find((s) => playheadMs >= s.startMs && playheadMs <= s.endMs) ??
    project.scenes[0];

  const keyframePositions =
    project.scenes.length > 0
      ? project.scenes.map((s) => Math.max(4, Math.min(96, (s.startMs / totalMs) * 100)))
      : [18, 42, 62, 84];

  const stageElement = (
    <section className="flex h-full flex-col bg-[#171411]">
      {/* Stage Telemetry Strip */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[#26211C] px-3.5 font-mono text-[11px] text-[#8E8477] sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="truncate">
            Comp 01 · {resolutionLabel} · HyperFrames
          </span>
          <div className="hidden items-center rounded-md border border-[#2E2823] bg-[#1F1B17] p-0.5 sm:inline-flex">
            {(['16:9', '9:16', '1:1'] as AspectRatio[]).map((ar) => (
              <button
                key={ar}
                type="button"
                onClick={() => void handleAspect(ar)}
                className={cn(
                  'rounded px-1.5 py-0.5 text-[10px] transition-colors cursor-pointer',
                  project.aspectRatio === ar
                    ? 'bg-[#332C25] font-semibold text-[#FAF7F2]'
                    : 'text-[#867C6E] hover:text-[#DFD7C7]'
                )}
              >
                {ar}
              </button>
            ))}
          </div>
        </div>
        <span className="shrink-0 text-[#8E8477]">{project.fps}.0 fps locked</span>
      </div>

      {/* Stage Canvas + Dual VU Meter */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center gap-3 p-3 sm:gap-3.5 sm:p-4">
        <div
          className={cn(
            'relative flex items-center justify-center overflow-hidden rounded-xl border border-[#2C2722] bg-[#14110E] shadow-inner',
            project.aspectRatio === '9:16' ? 'h-full max-w-full' : 'w-full max-h-full'
          )}
          style={{
            aspectRatio:
              project.aspectRatio === '9:16'
                ? '9 / 16'
                : project.aspectRatio === '1:1'
                  ? '1 / 1'
                  : '16 / 9'
          }}
        >
          {/* Subtle Rule-of-Thirds Composition Grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 grid grid-cols-3 grid-rows-3"
          >
            {Array.from({ length: 9 }).map((_, idx) => (
              <div key={idx} className="border border-[#FAF7F2]/[0.025]" />
            ))}
          </div>

          {project.scenes.length > 0 ? (
            <iframe
              ref={iframeRef}
              key={`${project.id}-${previewKey}`}
              src={`/api/projects/${project.id}/preview`}
              title="HyperFrames 60fps Live Composition"
              className="h-full w-full border-0 bg-[#14110E]"
            />
          ) : (
            <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden px-4 text-center sm:px-6">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(ellipse 60% 45% at 50% 50%, rgba(217,93,57,0.08), transparent 72%)'
                }}
              />

              <svg
                aria-hidden="true"
                viewBox="0 0 600 220"
                className="pointer-events-none absolute h-[65%] w-[86%] opacity-40"
                fill="none"
              >
                <motion.path
                  d="M 20 175 C 180 195, 290 25, 570 65"
                  stroke="#867C6E"
                  strokeWidth="1.2"
                  strokeDasharray="4 5"
                  initial={{ pathLength: 0.15 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
                />
              </svg>

              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className="relative z-20 max-w-full"
              >
                <div className="mb-1.5 text-left font-mono text-[10px] text-[#D97757] sm:text-[11px]">
                  #title_01 · spring(350, 30) · hyperframes
                </div>
                <div
                  className={cn(
                    'relative max-w-full border border-[#D95D39]/80',
                    project.aspectRatio === '9:16'
                      ? 'px-4 py-3 sm:px-6 sm:py-4'
                      : 'px-6 py-4 sm:px-12 sm:py-6'
                  )}
                >
                  {[
                    '-top-1 -left-1',
                    '-top-1 left-1/2 -translate-x-1/2',
                    '-top-1 -right-1',
                    'top-1/2 -left-1 -translate-y-1/2',
                    'top-1/2 -right-1 -translate-y-1/2',
                    '-bottom-1 -left-1',
                    '-bottom-1 left-1/2 -translate-x-1/2',
                    '-bottom-1 -right-1'
                  ].map((pos) => (
                    <span
                      key={pos}
                      className={`absolute ${pos} h-2 w-2 border border-[#D95D39] bg-[#FAF7F2]`}
                    />
                  ))}

                  <div
                    className={cn(
                      'break-words font-sans font-bold text-[#FAF7F2]',
                      project.aspectRatio === '9:16'
                        ? 'text-lg tracking-[0.14em] sm:text-2xl'
                        : 'text-xl tracking-[0.2em] sm:text-4xl lg:text-5xl'
                    )}
                  >
                    {project.title.slice(0, 14).toUpperCase()}
                  </div>
                </div>
              </motion.div>

              {project.prompt && (
                <p className="relative z-20 mt-4 max-w-md line-clamp-2 text-xs leading-relaxed text-[#CFC6B8]">
                  “{project.prompt}”
                </p>
              )}

              <div className="relative z-20 mt-5 flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
                <motion.button
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  disabled={isRunning}
                  onClick={() => void handleGenerateFromBrief()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#D95D39] px-3.5 text-xs font-semibold text-[#FAF7F2] hover:bg-[#C24D2B] transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {isRunning ? 'Agent Generating...' : 'Generate Video with Agent'}
                </motion.button>
                <motion.button
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  onClick={() => setShowFolderPicker(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#3A332C] bg-[#241F1B] px-3.5 text-xs font-medium text-[#E7DFD3] hover:border-[#554B40] transition-colors cursor-pointer"
                >
                  <FolderPlus className="h-3.5 w-3.5 text-[#68B8A4]" />
                  <span>
                    {(project.connectedFolders?.length ?? 0) > 0
                      ? `${project.connectedFolders?.length} Folder${project.connectedFolders?.length === 1 ? '' : 's'} Connected`
                      : 'Connect Local Folder'}
                  </span>
                </motion.button>
                <motion.button
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  onClick={onOpenConnect}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#3A332C] bg-[#241F1B] px-3.5 text-xs font-medium text-[#E7DFD3] hover:border-[#554B40] transition-colors cursor-pointer"
                >
                  <Plug className="h-3.5 w-3.5 text-[#D95D39]" />
                  {session.connected ? 'Agent Ready' : 'Connect Agent'}
                </motion.button>
              </div>
            </div>
          )}
        </div>

        {/* Dual-Channel Pine Teal Audio VU Meter */}
        <div
          title="Master Audio Level (dBFS)"
          className="hidden h-full w-3.5 shrink-0 items-end gap-[2px] rounded-sm border border-[#2C2722] bg-[#1F1B17] p-[2px] sm:flex"
        >
          <div className="relative flex h-full flex-1 flex-col justify-end overflow-hidden rounded-[1px] bg-[#292420]">
            <div
              className="w-full rounded-[1px] bg-[#5DA997] transition-all duration-100"
              style={{ height: `${vuLevel[0]}%` }}
            />
          </div>
          <div className="relative flex h-full flex-1 flex-col justify-end overflow-hidden rounded-[1px] bg-[#292420]">
            <div
              className="w-full rounded-[1px] bg-[#529988] transition-all duration-100"
              style={{ height: `${vuLevel[1]}%` }}
            />
          </div>
        </div>
      </div>
    </section>
  );

  const streamElement = (
    <aside className="flex h-full flex-col bg-[#1C1815]" data-lenis-prevent>
      {/* Stream Header */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-[#2A241F] px-4 font-mono text-[11px]">
        <div className="flex items-center gap-2">
          <span className="font-medium text-[#A69C8E]">Agent Stream</span>
          {isRunning && (
            <span className="h-1.5 w-1.5 rounded-full bg-[#D95D39] animate-pulse" />
          )}
        </div>
        <div className="flex items-center gap-2.5 text-[#756C61]">
          <span>
            {runtimeStatus.pid ? `stdio · pid ${runtimeStatus.pid}` : 'hyperframes · mcp'}
          </span>
          {isRunning && (
            <button
              type="button"
              onClick={() => void handleStopAgent()}
              className="inline-flex items-center gap-1 rounded bg-[#D95D39]/20 px-1.5 py-0.5 text-[10px] text-[#F08A6C] hover:bg-[#D95D39]/30 cursor-pointer"
            >
              <Square className="h-2.5 w-2.5 fill-current" /> Stop
            </button>
          )}
        </div>
      </div>

      {/* Subtle Filter Tabs */}
      <div className="flex shrink-0 items-center justify-between border-b border-[#26211C] px-4 py-1.5 font-mono text-[10px]">
        <div className="flex items-center gap-3">
          {(
            [
              ['all', 'All'],
              ['diff', 'Edits & Diffs'],
              ['note', 'Notes']
            ] as Array<[FeedFilter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFeedFilter(id)}
              className={cn(
                'relative pb-1 transition-colors cursor-pointer',
                feedFilter === id
                  ? 'font-semibold text-[#FAF7F2]'
                  : 'text-[#7E7468] hover:text-[#DFD7C7]'
              )}
            >
              {label}
              {feedFilter === id && (
                <motion.span
                  layoutId="stream-filter-underline"
                  transition={SPRING_SNAPPY}
                  className="absolute right-0 bottom-0 left-0 h-[1.5px] bg-[#D95D39]"
                />
              )}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void onSendControl(session.paused ? 'resume' : 'pause')}
          className="text-[#7E7468] hover:text-[#FAF7F2] cursor-pointer"
        >
          {session.paused ? 'Resume' : 'Pause'}
        </button>
      </div>

      {/* Stream Entries */}
      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {filteredActivity.length === 0 ? (
          <div className="space-y-4">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-[#7E7468]">
                HYPERFRAMES ENGINE READY
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-[#E7DFD3]">
                Instruct your connected coding agent below to author scenes, apply spring curves, sync audio, and export deterministically via HyperFrames.
              </p>
            </div>

            <div className="space-y-2 border-t border-[#28231E] pt-3.5">
              <div className="flex items-center gap-2 font-mono text-xs text-[#D97757]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#D95D39]" />
                <span>hyperframes.upsert_scenes(kinetic_pop)</span>
              </div>
              <div className="border-l border-[#342E28] pl-3 font-mono text-[11px] leading-6 text-[#9B9184]">
                <div>runtime: @hyperframes/engine · 60fps</div>
                <div className="text-[#D97762]">- easing: linear</div>
                <div className="text-[#68B8A4]">+ easing: spring(350, 30)</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {[
                'Build a 3-scene HyperFrames launch reel with spring titles',
                'Tighten scene pacing and add lower-third captions',
                'Sync transitions to beat markers'
              ].map((prompt) => (
                <motion.button
                  whileHover={{ x: 2 }}
                  whileTap={{ scale: 0.98 }}
                  key={prompt}
                  type="button"
                  onClick={() => setInputText(prompt)}
                  className="rounded-md border border-[#302A24] bg-[#221E1A] px-2.5 py-1 text-left text-[11px] text-[#BEB4A6] hover:border-[#D95D39]/60 hover:text-[#FAF7F2] transition-colors cursor-pointer"
                >
                  {prompt}
                </motion.button>
              ))}
            </div>
          </div>
        ) : (
          filteredActivity.map((entry) => {
            const isUser = entry.actor === 'user';
            const isDiff = entry.kind === 'action' || entry.kind === 'code';
            const expanded = expandedDiffs[entry.id] ?? true;

            if (isUser) {
              return (
                <motion.div
                  key={entry.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22 }}
                >
                  <div className="font-mono text-[10px] uppercase tracking-widest text-[#7E7468]">
                    {entry.kind === 'note' ? 'TIMELINE NOTE' : 'YOU'}
                  </div>
                  <p className="mt-1 text-[13px] leading-relaxed text-[#FAF7F2]">
                    {entry.detail || entry.title}
                  </p>
                </motion.div>
              );
            }

            if (isDiff) {
              return (
                <motion.div
                  key={entry.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24 }}
                  className="space-y-1.5"
                >
                  <div className="flex items-center gap-2 font-mono text-xs text-[#E07C5D]">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#D95D39]" />
                    <span className="truncate">{entry.title}</span>
                  </div>
                  {(entry.detail || entry.code) && (
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedDiffs((p) => ({
                            ...p,
                            [entry.id]: !expanded
                          }))
                        }
                        className="flex w-full items-center justify-between py-1 font-mono text-[11px] text-[#8E8477] hover:text-[#DFD7C7] cursor-pointer"
                      >
                        <span>Scene diff · HyperFrames edit applied</span>
                        {expanded ? (
                          <ChevronDown className="h-3 w-3" />
                        ) : (
                          <ChevronRight className="h-3 w-3" />
                        )}
                      </button>
                      <AnimatePresence initial={false}>
                        {expanded && (
                          <motion.pre
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="mt-1 overflow-x-auto whitespace-pre-wrap border-l border-[#342E28] pl-3 font-mono text-[11px] leading-relaxed text-[#B5ABA0]"
                          >
                            {entry.code ?? entry.detail}
                          </motion.pre>
                        )}
                      </AnimatePresence>
                    </div>
                  )}
                </motion.div>
              );
            }

            return (
              <motion.div
                key={entry.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-1"
              >
                <div
                  className={cn(
                    'font-mono text-[10px] uppercase tracking-wider',
                    entry.kind === 'error' ? 'text-[#E36A5A]' : 'text-[#68B8A4]'
                  )}
                >
                  {entry.title}
                </div>
                {entry.detail && (
                  <p className="text-xs leading-relaxed text-[#C6BCB0]">{entry.detail}</p>
                )}
              </motion.div>
            );
          })
        )}
      </div>

      {/* Minimalist Bottom Command Bar */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="shrink-0 border-t border-[#2A241F] bg-[#191512] px-4 py-3"
      >
        {runError && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-md border border-[#D95D39]/40 bg-[#D95D39]/12 px-2.5 py-1.5 text-[11px] text-[#F09A7E]">
            <span>{runError}</span>
            <button
              type="button"
              onClick={onOpenConnect}
              className="shrink-0 font-semibold underline cursor-pointer"
            >
              Connect
            </button>
          </div>
        )}

        <div className="mb-2 flex items-center justify-between font-mono text-[10px]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setComposerMode('run')}
              className={cn(
                'rounded px-1.5 py-0.5 transition-colors cursor-pointer',
                composerMode === 'run'
                  ? 'bg-[#2C2620] text-[#FAF7F2]'
                  : 'text-[#7E7468] hover:text-[#DFD7C7]'
              )}
            >
              HyperFrames Agent
            </button>
            <button
              type="button"
              onClick={() => setComposerMode('note')}
              className={cn(
                'rounded px-1.5 py-0.5 transition-colors cursor-pointer',
                composerMode === 'note'
                  ? 'bg-[#2C2620] text-[#FAF7F2]'
                  : 'text-[#7E7468] hover:text-[#DFD7C7]'
              )}
            >
              Drop Note [C]
            </button>
          </div>
          <button
            type="button"
            onClick={onOpenConnect}
            className="truncate pl-2 text-[#D97757] hover:underline cursor-pointer"
          >
            {connectedCard?.selectedModel ?? 'Select Agent'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={noteInputRef}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={
              composerMode === 'note'
                ? `Note at ${formatTimecode(playheadMs, project.fps)}...`
                : 'Ask your agent to recut, grade, or animate...'
            }
            className="h-8 flex-1 bg-transparent font-mono text-xs text-[#FAF7F2] placeholder-[#6B6258] outline-none"
          />
          <motion.button
            whileTap={{ scale: 0.9 }}
            type="submit"
            disabled={!inputText.trim() || isRunning}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#D95D39] text-[#FAF7F2] hover:bg-[#C24D2B] disabled:opacity-35 transition-colors cursor-pointer"
            title="Send instruction"
          >
            <Send className="h-3.5 w-3.5" />
          </motion.button>
        </div>
      </form>
    </aside>
  );

  const timelineElement = (
    <section className="flex h-full flex-col bg-[#1A1714] select-none" data-lenis-prevent>
      {/* Ruler Row */}
      <div className="flex h-8 shrink-0 items-center border-b border-[#2A241F] bg-[#1E1A16]">
        <div className="flex w-28 shrink-0 items-center justify-between border-r border-[#2A241F] px-3 font-mono text-[10px] font-semibold tracking-widest text-[#7E7468] sm:w-36 sm:px-3.5">
          <span>TIMELINE</span>
          <button
            type="button"
            onClick={() => void handleSplit()}
            disabled={project.scenes.length === 0}
            title="Split scene at playhead"
            className="rounded p-1 text-[#8E8477] hover:bg-[#2F2A24] hover:text-[#FAF7F2] disabled:opacity-30 cursor-pointer"
          >
            <Scissors className="h-3 w-3" />
          </button>
        </div>

        <div
          onClick={handleRulerScrub}
          className="relative flex h-full flex-1 cursor-ew-resize items-center justify-between px-3 font-mono text-[10px] text-[#7E7468] sm:px-4"
        >
          {ticks.map((ms, i) => (
            <span
              key={ms}
              className={cn(
                i % 2 === 1 && 'hidden sm:inline',
                i === Math.floor(ticks.length / 2) && 'font-semibold text-[#DFD7C7]'
              )}
            >
              {formatTimecode(ms, project.fps)}
            </span>
          ))}

          <div
            className="pointer-events-none absolute top-0 bottom-0 z-20 -translate-x-1/2"
            style={{ left: `${playheadPct}%` }}
          >
            <div className="mt-4 h-2.5 w-2.5 rounded-t-[2px] bg-[#D95D39] [clip-path:polygon(0_0,100%_0,100%_65%,50%_100%,0_65%)]" />
          </div>
        </div>
      </div>

      {/* Multi-Track Lanes */}
      <div className="relative flex flex-1 flex-col divide-y divide-[#25201B] overflow-hidden">
        <div
          className="pointer-events-none absolute top-0 bottom-0 z-20 hidden sm:block"
          style={{ left: `calc(9rem + (100% - 9rem) * ${playheadPct / 100})` }}
        >
          <div className="h-full w-[1.5px] -translate-x-1/2 bg-[#D95D39] shadow-[0_0_8px_rgba(217,93,57,0.7)]" />
        </div>

        {/* V1 · Footage */}
        <div className="flex min-h-[42px] flex-1 items-center">
          <div className="w-28 shrink-0 border-r border-[#2A241F] px-3 font-mono text-[10px] text-[#8E8477] sm:w-36 sm:px-3.5 sm:text-[11px]">
            V1 · Footage
          </div>
          <div
            onClick={handleRulerScrub}
            className="relative flex h-full flex-1 items-center gap-1.5 overflow-x-auto px-3 py-1.5"
          >
            {project.scenes.length === 0 ? (
              <div className="flex w-full items-center gap-1.5 opacity-60">
                {['01_Opening.hf', '02_Architecture.hf', '03_Kinetic_Outro.hf'].map(
                  (placeholder, idx) => (
                    <div
                      key={placeholder}
                      className="flex h-8 min-w-[110px] items-center rounded-[5px] border border-[#342E28] bg-[#25201C] px-2.5 font-mono text-[11px] text-[#8E8477]"
                      style={{ flex: idx === 1 ? 1.3 : 1 }}
                    >
                      <span className="truncate">{placeholder}</span>
                    </div>
                  )
                )}
              </div>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={(e) => void handleDragEnd(e)}
              >
                <SortableContext
                  items={project.scenes.map((s) => s.id)}
                  strategy={horizontalListSortingStrategy}
                >
                  {project.scenes.map((scene) => {
                    const durPct = ((scene.endMs - scene.startMs) / totalMs) * 100;
                    const isActive = playheadMs >= scene.startMs && playheadMs <= scene.endMs;
                    return (
                      <SortableTimelineClip
                        key={scene.id}
                        scene={scene}
                        isActive={isActive}
                        widthPct={durPct}
                        onSelect={() => seek(scene.startMs)}
                      />
                    );
                  })}
                </SortableContext>
              </DndContext>
            )}
          </div>
        </div>

        {/* T1 · Titles */}
        <div className="flex min-h-[40px] flex-1 items-center">
          <div className="w-28 shrink-0 border-r border-[#2A241F] px-3 font-mono text-[10px] text-[#8E8477] sm:w-36 sm:px-3.5 sm:text-[11px]">
            T1 · Titles
          </div>
          <div
            onClick={handleRulerScrub}
            className="relative flex h-full flex-1 cursor-ew-resize items-center px-3 py-1.5"
          >
            <div className="relative flex h-7 w-full items-center overflow-hidden rounded-[5px] border border-[#5A3122] bg-[#3B2118] px-3">
              <span className="truncate font-mono text-[11px] text-[#F0D5C8]">
                {activeScene ? `${activeScene.id} · hyperframes` : 'title_01 · kinetic_pop'}
              </span>

              {keyframePositions.map((pct, idx) => {
                const nearPlayhead = Math.abs(pct - playheadPct) < 6;
                return (
                  <span
                    key={idx}
                    style={{ left: `${pct}%` }}
                    className={cn(
                      'absolute top-1/2 hidden h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border transition-colors sm:block',
                      nearPlayhead
                        ? 'border-[#FAF7F2] bg-[#D95D39] shadow-[0_0_8px_rgba(217,93,57,0.8)]'
                        : 'border-[#D97757] bg-[#3B2118]'
                    )}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* A1 · Dialogue */}
        <div className="flex min-h-[40px] flex-1 items-center">
          <div className="w-28 shrink-0 border-r border-[#2A241F] px-3 font-mono text-[10px] text-[#8E8477] sm:w-36 sm:px-3.5 sm:text-[11px]">
            A1 · Dialogue
          </div>
          <div
            onClick={handleRulerScrub}
            className="relative flex h-full flex-1 cursor-ew-resize items-center gap-[2px] px-3 py-1.5 sm:gap-[3px]"
          >
            {WAVEFORM_BARS.map((height, i) => {
              const barPct = (i / WAVEFORM_BARS.length) * 100;
              const lit = Math.abs(barPct - playheadPct) < 4;
              return (
                <div key={i} className="flex h-6 flex-1 items-center justify-center">
                  <div
                    className={cn(
                      'w-full rounded-[1px] transition-colors',
                      lit ? 'bg-[#8FD1C2]' : 'bg-[#5DA997]/80'
                    )}
                    style={{ height: `${Math.max(10, Math.round(height * 0.24))}px` }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );

  return (
    <div className="h-[calc(100vh-3.5rem)] w-full overflow-hidden bg-[#FAF7F2] p-2 sm:p-3">
      {/* Full Dark Roast Cinema NLE Shell — matching /home/user/uploads/image-2.png */}
      <div className="relative flex h-full w-full flex-col overflow-hidden rounded-2xl border border-[#342E28] bg-[#1A1714] text-[#F3EFE6] shadow-[0_20px_60px_rgba(31,28,24,0.22)]">
        {/* Top Transport & Session Bar */}
        <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[#2E2823] bg-[#221E1A] px-2.5 sm:px-3.5">
          {/* Left: Back + Filename + Agent Dropdown Pill */}
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
            <motion.button
              whileTap={{ scale: 0.9 }}
              type="button"
              onClick={onBack}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#A69C8E] hover:bg-[#2F2A24] hover:text-[#FAF7F2] transition-colors cursor-pointer"
              title="Back to Projects"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </motion.button>

            <span className="hidden truncate font-mono text-xs font-medium text-[#A69C8E] sm:inline">
              {toProjectFilename(project.title)}
            </span>

            <span className="hidden h-3.5 w-px bg-[#3A332C] sm:inline-block" />

            <button
              type="button"
              onClick={onOpenConnect}
              className="inline-flex max-w-[165px] items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#F3EFE6] hover:bg-[#2F2A24] transition-colors cursor-pointer sm:max-w-[260px]"
              title="Configure connected AI agent & HyperFrames MCP bridge"
            >
              <span
                className={cn(
                  'h-2 w-2 shrink-0 rounded-full',
                  session.connected
                    ? 'bg-[#3D7A6E] shadow-[0_0_8px_rgba(61,122,110,0.8)]'
                    : 'bg-[#D95D39]'
                )}
              />
              <span className="truncate">{activeAgentLabel}</span>
              <ChevronDown className="h-3 w-3 shrink-0 text-[#867C6E]" />
            </button>
          </div>

          {/* Center: Play / Reset + Live Timecode */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-1">
              <motion.button
                whileTap={{ scale: 0.88 }}
                type="button"
                onClick={onTogglePlay}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#FAF7F2] hover:bg-[#2F2A24] transition-colors cursor-pointer"
                title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              >
                {isPlaying ? (
                  <Pause className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current" />
                )}
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.88 }}
                type="button"
                onClick={() => seek(0)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#A69C8E] hover:bg-[#2F2A24] hover:text-[#FAF7F2] transition-colors cursor-pointer"
                title="Jump to start"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </motion.button>
            </div>

            <div className="flex items-baseline gap-2 font-mono">
              <span className="text-[11px] font-semibold tracking-wider text-[#FAF7F2] sm:text-xs">
                {formatTimecode(playheadMs, project.fps)}
              </span>
              <span className="hidden text-[11px] text-[#7E7468] md:inline">{project.fps}fps</span>
            </div>
          </div>

          {/* Right: Undo/Redo + Drawer + HyperFrames Meter */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <div className="hidden items-center gap-0.5 md:flex">
              <button
                type="button"
                onClick={() => void handleUndo()}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#8E8477] hover:bg-[#2F2A24] hover:text-[#FAF7F2] cursor-pointer"
                title="Undo"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void handleRedo()}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#8E8477] hover:bg-[#2F2A24] hover:text-[#FAF7F2] cursor-pointer"
                title="Redo"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowDrawer((v) => !v)}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-md border px-2 font-mono text-[11px] transition-colors cursor-pointer sm:px-2.5',
                showDrawer
                  ? 'border-[#D95D39] bg-[#D95D39]/15 text-[#FAF7F2]'
                  : 'border-[#342E28] bg-[#28231E] text-[#BEB4A6] hover:text-[#FAF7F2]'
              )}
            >
              <FolderOpen className="h-3 w-3 text-[#D95D39]" />
              <span className="hidden sm:inline">Folders &amp; Videos</span>
              {(project.connectedFolders?.length ?? 0) > 0 && (
                <span className="rounded bg-[#342E28] px-1 text-[10px] text-[#68B8A4]">
                  {project.connectedFolders?.length}
                </span>
              )}
            </button>

            <div className="hidden items-center gap-2.5 pl-1 lg:flex">
              <span className="font-mono text-[11px] text-[#A69C8E]">
                HyperFrames · {project.scenes.length} scene{project.scenes.length === 1 ? '' : 's'}
              </span>
              <div className="h-1.5 w-14 overflow-hidden rounded-full bg-[#312B25]">
                <div
                  className="h-full rounded-full bg-[#D95D39] transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(24, project.scenes.length * 24))}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Mobile / Tablet Pane Switcher (< 1024px) */}
        {!isDesktop && (
          <div className="flex shrink-0 items-center justify-between gap-1 border-b border-[#2A241F] bg-[#1E1A16] p-1.5">
            {(
              [
                ['stage', 'Stage'],
                ['stream', 'Agent Stream'],
                ['timeline', 'Timeline']
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMobilePane(id)}
                className={cn(
                  'relative flex-1 rounded-lg py-1.5 font-mono text-[11px] font-medium transition-colors cursor-pointer',
                  mobilePane === id ? 'text-[#FAF7F2]' : 'text-[#8E8477]'
                )}
              >
                {mobilePane === id && (
                  <motion.span
                    layoutId="mobile-nle-tab"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-lg border border-[#3E372F] bg-[#2A241F]"
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            ))}
          </div>
        )}

        {/* Workspace Content */}
        <div className="relative min-h-0 flex-1">
          {/* Collapsible Floating Drawer for Local Folders, Video Brief, Created Videos & Styles */}
          <AnimatePresence>
            {showDrawer && (
              <motion.aside
                data-lenis-prevent
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={SPRING_SNAPPY}
                className="absolute top-3 bottom-3 left-3 z-30 flex w-80 max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-xl border border-[#3A332C] bg-[#211D19]/96 shadow-2xl backdrop-blur-md"
              >
                <div className="flex items-center justify-between border-b border-[#2E2823] px-3.5 py-2.5">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#A69C8E]">
                    Folders, Brief &amp; Videos
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowDrawer(false)}
                    className="rounded p-1 text-[#867C6E] hover:bg-[#2F2A24] hover:text-[#FAF7F2] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex-1 space-y-4 overflow-y-auto p-3.5">
                  {/* Video Brief */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#867C6E]">
                      <span>Video Brief</span>
                      {briefSaved && <span className="text-[#68B8A4]">Saved</span>}
                    </div>
                    <textarea
                      rows={3}
                      value={briefDraft}
                      onChange={(e) => setBriefDraft(e.target.value)}
                      placeholder="Describe the motion graphics you want..."
                      className="w-full resize-none rounded-lg border border-[#352F29] bg-[#181512] px-2.5 py-2 text-xs text-[#FAF7F2] placeholder-[#756C61] outline-none focus:border-[#D95D39]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveBrief()}
                      className="mt-1.5 w-full rounded-lg border border-[#3A332C] bg-[#28231E] py-1.5 font-mono text-[11px] font-medium text-[#E7DFD3] hover:border-[#D95D39] hover:text-[#FAF7F2] cursor-pointer"
                    >
                      Save Video Brief
                    </button>
                  </div>

                  {/* Connected Local Folders */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#867C6E]">
                      <span>Connected Local Folders ({project.connectedFolders?.length ?? 0})</span>
                      <button
                        type="button"
                        onClick={() => setShowFolderPicker(true)}
                        className="inline-flex items-center gap-1 text-[#D97757] hover:text-[#FAF7F2] cursor-pointer"
                      >
                        <FolderPlus className="h-3 w-3" /> Add
                      </button>
                    </div>
                    {folderError && (
                      <p className="mb-1.5 text-[11px] text-[#E07A5F]">{folderError}</p>
                    )}
                    {(project.connectedFolders ?? []).length === 0 ? (
                      <button
                        type="button"
                        onClick={() => setShowFolderPicker(true)}
                        className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#463E36] bg-[#181512] px-3 py-2.5 text-xs text-[#C6BCB0] hover:border-[#D95D39] hover:text-[#FAF7F2] cursor-pointer transition-colors"
                      >
                        <FolderPlus className="h-3.5 w-3.5 text-[#68B8A4]" />
                        <span>Connect Local Folder</span>
                      </button>
                    ) : (
                      <div className="space-y-1.5">
                        {(project.connectedFolders ?? []).map((folder) => (
                          <div
                            key={folder}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[#302A24] bg-[#181512] px-2.5 py-2 text-xs text-[#DFD7C7]"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              <Folder className="h-3.5 w-3.5 shrink-0 text-[#68B8A4]" />
                              <span className="truncate font-mono text-[11px]" title={folder}>
                                {folder}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleRemoveFolder(folder)}
                              className="shrink-0 text-[#867C6E] hover:text-[#E07A5F] cursor-pointer"
                              title="Disconnect folder"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Created Videos & Output Folder */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#867C6E]">
                      <span>Created Videos ({createdVideos.length})</span>
                      {onOpenExport && (
                        <button
                          type="button"
                          onClick={onOpenExport}
                          className="inline-flex items-center gap-1 text-[#68B8A4] hover:text-[#FAF7F2] cursor-pointer"
                        >
                          <Film className="h-3 w-3" /> Render MP4
                        </button>
                      )}
                    </div>
                    <div className="mb-2 truncate rounded-lg border border-[#302A24] bg-[#181512] px-2.5 py-1.5 font-mono text-[10px] text-[#A69C8E]" title={project.outputDir || defaultOutputDir}>
                      Output: {project.outputDir || defaultOutputDir}
                    </div>
                    {createdVideos.length === 0 ? (
                      <p className="text-[11px] text-[#7E7468]">
                        No rendered MP4s yet. Render when your scenes are ready.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {createdVideos.slice(0, 5).map((v) => (
                          <div
                            key={v.jobId}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[#302A24] bg-[#1A1714] px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-medium text-[#FAF7F2]">{v.filename}</div>
                              <div className="truncate font-mono text-[10px] text-[#8E8477]">
                                {v.status}
                                {typeof v.sizeBytes === 'number' && v.sizeBytes > 0
                                  ? ` · ${(v.sizeBytes / (1024 * 1024)).toFixed(2)} MB`
                                  : ''}
                              </div>
                            </div>
                            {v.status === 'done' && v.existsOnDisk && (
                              <a
                                href={`/api/videos/${v.jobId}/file`}
                                target="_blank"
                                rel="noreferrer"
                                className="shrink-0 rounded bg-[#2F2A24] p-1 text-[#68B8A4] hover:text-[#FAF7F2]"
                                title="Open MP4"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Direct Clip Upload */}
                  <div>
                    <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-[#867C6E]">
                      Direct File Upload
                    </div>
                    <label className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#463E36] bg-[#181512] px-3 py-2 text-xs text-[#C6BCB0] hover:border-[#D95D39] hover:text-[#FAF7F2] cursor-pointer transition-colors">
                      <Upload className="h-3.5 w-3.5 text-[#D95D39]" />
                      <span>Upload Clip / Audio</span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUpload(f);
                        }}
                      />
                    </label>
                    {uploadNotice && (
                      <p className="mt-1.5 font-mono text-[10px] text-[#68B8A4]">✓ {uploadNotice}</p>
                    )}
                  </div>

                  {/* 2D Style Presets */}
                  <div>
                    <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#867C6E]">
                      <Palette className="h-3 w-3 text-[#D95D39]" /> 2D Style Presets
                    </div>
                    <div className="space-y-1">
                      {styles.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => void handleStyle(s.id)}
                          className={cn(
                            'flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer',
                            project.styleId === s.id
                              ? 'border-[#D95D39] bg-[#D95D39]/14 font-semibold text-[#FAF7F2]'
                              : 'border-[#302A24] bg-[#1A1714] text-[#B8AFA3] hover:border-[#463E36] hover:text-[#FAF7F2]'
                          )}
                        >
                          <span className="truncate pr-2">{s.name}</span>
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full border border-[#4A4138]"
                            style={{ background: s.palette.accent }}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.aside>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {showFolderPicker && (
              <FolderPickerModal
                title="Connect Local Folder to Project"
                subtitle="Your connected agent can inspect files inside this folder when building your HyperFrames motion graphics."
                confirmLabel="Connect Folder"
                onSelect={(selected) => {
                  setShowFolderPicker(false);
                  void handleConnectFolder(selected);
                }}
                onClose={() => setShowFolderPicker(false)}
              />
            )}
          </AnimatePresence>

          {isDesktop ? (
            <Group orientation="vertical" className="h-full w-full">
              <Panel defaultSize="72%" minSize="45%">
                <Group orientation="horizontal" className="h-full w-full">
                  <Panel defaultSize="67%" minSize="42%">
                    {stageElement}
                  </Panel>
                  <DarkResizer direction="horizontal" />
                  <Panel defaultSize="33%" minSize="24%" maxSize="48%">
                    {streamElement}
                  </Panel>
                </Group>
              </Panel>
              <DarkResizer direction="vertical" />
              <Panel defaultSize="28%" minSize="20%" maxSize="45%">
                {timelineElement}
              </Panel>
            </Group>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={mobilePane}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
                className="h-full w-full"
              >
                {mobilePane === 'stage' && stageElement}
                {mobilePane === 'stream' && streamElement}
                {mobilePane === 'timeline' && timelineElement}
              </motion.div>
            </AnimatePresence>
          )}
        </div>
      </div>
    </div>
  );
}

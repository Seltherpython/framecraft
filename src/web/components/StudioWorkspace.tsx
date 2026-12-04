"use client";

import React, { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  GripVertical,
  Palette,
  Pause,
  Play,
  Redo2,
  Scissors,
  Send,
  Sparkles,
  Square,
  Undo2,
  Upload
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
  Project,
  Scene
} from '../../shared/contracts';
import type { StylePreset } from '../../styles/index';
import type { AgentCardState } from './AgentConnectModal';
import { Kbd, TopEdgeHighlight } from './Primitives';
import { Badge, Button } from './ui';
import { cn } from '../lib/cn';

export interface AgentRuntimeStatus {
  state: 'idle' | 'thinking' | 'executing_tool' | 'error';
  providerId?: string;
  providerName?: string;
  modelName?: string;
  turnsCompleted: number;
  lastDurationMs?: number;
  lastError?: string;
}

type FeedFilter = 'all' | 'thought' | 'code' | 'note';
type ComposerMode = 'run' | 'note';

function formatTimecode(ms: number, fps: number): string {
  const totalFrames = Math.floor((ms / 1000) * fps);
  const frames = totalFrames % fps;
  const totalSec = Math.floor(totalFrames / fps);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `00:${pad(mins)}:${pad(secs)}:${pad(frames)}`;
}

function Resizer({ direction = 'horizontal' }: { direction?: 'horizontal' | 'vertical' }) {
  return (
    <Separator
      className={cn(
        'group relative flex items-center justify-center transition-colors',
        direction === 'horizontal'
          ? 'w-2 cursor-col-resize hover:bg-[#D95D39]/12'
          : 'h-2 cursor-row-resize hover:bg-[#D95D39]/12'
      )}
    >
      <div
        className={cn(
          'rounded-full bg-[#DFD7C7] transition-colors group-hover:bg-[#D95D39]',
          direction === 'horizontal' ? 'h-8 w-1' : 'h-1 w-8'
        )}
      />
    </Separator>
  );
}

function SortableSceneCard({
  scene,
  isActive,
  onSelect
}: {
  scene: Scene;
  isActive: boolean;
  onSelect: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: scene.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : 1,
    zIndex: isDragging ? 20 : 'auto'
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'group relative flex h-20 min-w-[184px] select-none flex-col justify-between rounded-xl border p-2.5 transition-all',
        isActive
          ? 'border-[#D95D39] bg-[#302822] shadow-[0_0_0_1px_rgba(217,93,57,0.45),0_4px_16px_rgba(217,93,57,0.16)]'
          : 'border-[#3A332C] bg-[#2B2621] hover:border-[#51473D]'
      )}
    >
      {/* Active top accent bar */}
      {isActive && (
        <div className="pointer-events-none absolute inset-x-3 top-0 h-[2px] rounded-full bg-[#D95D39]" />
      )}

      <div className="flex items-center justify-between gap-1.5">
        <span
          className="truncate font-mono text-xs font-semibold text-[#FAF7F2] cursor-pointer hover:text-[#F09A7E]"
          onClick={onSelect}
          title={scene.title}
        >
          {scene.title}
        </span>
        <button
          {...attributes}
          {...listeners}
          type="button"
          className="rounded p-0.5 text-[#867C6E] hover:bg-[#3A332C] hover:text-[#FAF7F2] cursor-grab active:cursor-grabbing"
          title="Drag to reorder scene"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </button>
      </div>

      <div
        className="flex cursor-pointer items-center justify-between font-mono text-[10px] text-[#A69C8E]"
        onClick={onSelect}
      >
        <span>
          {(scene.startMs / 1000).toFixed(1)}s – {(scene.endMs / 1000).toFixed(1)}s
        </span>
        <div className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rotate-45 rounded-[1px] bg-[#3D7A6E]" />
          <span
            className={cn(
              'inline-block h-2 w-2 rotate-45 rounded-[1px]',
              isActive ? 'bg-[#D95D39]' : 'bg-[#D95D39]/55'
            )}
          />
          <Badge tone="nle" className="px-1.5 py-0 text-[9px]">
            {scene.kind}
          </Badge>
        </div>
      </div>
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
  previewKey,
  playheadMs,
  isPlaying,
  noteInputRef,
  onBack,
  onSetPlayhead,
  onTogglePlay,
  onSendControl,
  onOpenConnect,
  onRefreshProject
}: {
  project: Project;
  styles: StylePreset[];
  providers?: any[];
  agentCards?: AgentCardState[];
  session: AgentSessionInfo;
  runtimeStatus: AgentRuntimeStatus;
  activity: ActivityEntry[];
  previewKey: number;
  playheadMs: number;
  isPlaying: boolean;
  noteInputRef: React.RefObject<HTMLInputElement | null>;
  onBack: () => void;
  onSetPlayhead: (ms: number) => void;
  onTogglePlay: () => void;
  onSendControl: (action: 'pause' | 'resume' | 'take_over') => Promise<void>;
  onOpenConnect: () => void;
  onRefreshProject: (p: Project) => void;
}) {
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [composerMode, setComposerMode] = useState<ComposerMode>('run');
  const [inputText, setInputText] = useState('');
  const [runError, setRunError] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const totalMs = Math.max(project.targetDurationMs, ...project.scenes.map((s) => s.endMs), 1000);
  const frameStepMs = Math.round(1000 / Math.max(12, project.fps));
  const playheadPct = Math.max(0, Math.min(100, (playheadMs / totalMs) * 100));

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 4
      }
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates
    })
  );

  const seek = (ms: number) => {
    const clamped = Math.max(0, Math.min(totalMs, ms));
    onSetPlayhead(clamped);
    iframeRef.current?.contentWindow?.postMessage({ type: 'fc-seek', ms: clamped }, '*');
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

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = project.scenes.findIndex((s) => s.id === active.id);
    const newIndex = project.scenes.findIndex((s) => s.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const newScenes = arrayMove(project.scenes, oldIndex, newIndex);
    const sceneIds = newScenes.map((s) => s.id);

    onRefreshProject({
      ...project,
      scenes: newScenes
    });

    try {
      const res = await fetch(`/api/projects/${project.id}/scenes/reorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sceneIds })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.project) onRefreshProject(data.project);
      }
    } catch {
      // Keep optimistic update
    }
  };

  const handleUpload = async (file: File) => {
    await fetch(`/api/projects/${project.id}/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'x-file-name': file.name,
        'x-media-role': 'source'
      },
      body: file
    });
  };

  const handleStopAgent = async () => {
    await fetch('/api/agent/stop', { method: 'POST' });
  };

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

    const connectedCard =
      agentCards.find((c) => c.status === 'connected') ??
      agentCards.find((c) => c.status === 'installed') ??
      agentCards[0];

    const activeProv =
      providers.find((p) => p.connected) ??
      providers.find((p) => p.installed) ??
      providers[0];

    const providerId = connectedCard?.id ?? activeProv?.id;
    const providerName = session.agentName ?? connectedCard?.name ?? activeProv?.name;
    const cliCommand = connectedCard?.binaryName ?? activeProv?.cliCommand;
    const modelName = session.modelName ?? connectedCard?.selectedModel;

    const res = await fetch('/api/agent/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: project.id,
        prompt: text,
        providerId,
        providerName,
        cliCommand,
        modelName
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Failed to start agent run' }));
      setRunError(err.error ?? 'Failed to start agent run');
      return;
    }
    setInputText('');
  };

  const filteredActivity = activity.filter((a) => {
    if (a.projectId && a.projectId !== project.id) return false;
    if (feedFilter === 'all') return true;
    return a.kind === feedFilter;
  });

  const isRunning = runtimeStatus.state === 'thinking' || runtimeStatus.state === 'executing_tool';

  return (
    <div className="h-[calc(100vh-3.5rem)] bg-[#FAF7F2] p-3 text-[#1F1C18]">
      <Group orientation="horizontal" className="h-full w-full">
        {/* Quadrant 1: Left Asset & 2D Style Drawer (Editorial Paper) */}
        <Panel defaultSize="18%" minSize="14%" maxSize="28%">
          <aside className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6] shadow-[0_1px_3px_rgba(31,28,24,0.04)]">
            <TopEdgeHighlight />
            <div className="border-b border-[#DFD7C7] px-4 py-3">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#867C6E]">
                Assets &amp; 2D Styles
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-3.5">
              <div>
                <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-[#5F574C]">
                  <span>Source Footage / Audio</span>
                  {(project.mode === 'edit' || project.isProductDemo) && (
                    <Badge tone="amber" className="text-[9px]">Required</Badge>
                  )}
                </div>
                <label className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#CEC3AE] bg-[#FAF7F2] px-3 py-3 text-xs text-[#5F574C] hover:border-[#D95D39] hover:bg-[#FCFBF8] hover:text-[#1F1C18] cursor-pointer transition-colors">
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
              </div>

              <div>
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[#5F574C]">
                  <Palette className="h-3.5 w-3.5 text-[#D95D39]" /> Curated 2D Styles
                </div>
                <div className="space-y-1.5">
                  {styles.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => void handleStyle(s.id)}
                      className={cn(
                        'flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer',
                        project.styleId === s.id
                          ? 'border-[#D95D39] bg-[#D95D39]/12 font-semibold text-[#1F1C18] shadow-sm'
                          : 'border-[#DFD7C7] bg-[#FAF7F2] text-[#5F574C] hover:border-[#CEC3AE] hover:text-[#1F1C18]'
                      )}
                    >
                      <span className="truncate pr-2">{s.name}</span>
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-[#CEC3AE]"
                        style={{ background: s.palette.accent }}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#DFD7C7] bg-[#EAE3D5]/70 p-3 text-[11px] text-[#5F574C]">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#867C6E]">
                  Shortcuts
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span>Play / Pause</span> <Kbd>Space</Kbd>
                </div>
                <div className="mt-1.5 flex items-center justify-between">
                  <span>Focus Composer</span> <Kbd>C</Kbd>
                </div>
              </div>
            </div>
          </aside>
        </Panel>

        <Resizer direction="horizontal" />

        {/* Quadrant 2 & 3: Center Viewport + Contrasting Dark Roast NLE Dock */}
        <Panel defaultSize="52%" minSize="35%">
          <Group orientation="vertical" className="h-full w-full">
            {/* Center-Top: 60fps Live Canvas Viewport */}
            <Panel defaultSize="66%" minSize="40%">
              <section className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-[#DFD7C7] bg-[#FCFBF8] shadow-[0_1px_3px_rgba(31,28,24,0.05)]">
                <TopEdgeHighlight />

                {/* Editorial Paper Viewport Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFD7C7] bg-[#F3EFE6] px-4 py-2.5">
                  <div className="flex items-center gap-2 text-xs">
                    <Button variant="ghost" size="xs" onClick={onBack} className="text-[#5F574C] hover:text-[#1F1C18]">
                      ← Projects
                    </Button>
                    <span className="text-[#CEC3AE]">/</span>
                    <strong className="font-display text-sm text-[#1F1C18]">{project.title}</strong>
                    <div className="ml-2 flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => void handleUndo()}
                        title="Undo"
                        className="h-7 w-7 p-0"
                      >
                        <Undo2 className="h-3.5 w-3.5 text-[#5F574C]" />
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => void handleRedo()}
                        title="Redo"
                        className="h-7 w-7 p-0"
                      >
                        <Redo2 className="h-3.5 w-3.5 text-[#5F574C]" />
                      </Button>
                    </div>
                  </div>

                  {/* Aspect Ratio Switcher */}
                  <div className="flex items-center gap-1 rounded-lg border border-[#DFD7C7] bg-[#EAE3D5] p-0.5">
                    {(['16:9', '9:16', '1:1'] as AspectRatio[]).map((ar) => (
                      <button
                        key={ar}
                        onClick={() => void handleAspect(ar)}
                        className={cn(
                          'rounded-md px-2.5 py-0.5 font-mono text-[11px] font-medium transition-colors cursor-pointer',
                          project.aspectRatio === ar
                            ? 'bg-[#FCFBF8] text-[#1F1C18] shadow-sm'
                            : 'text-[#5F574C] hover:text-[#1F1C18]'
                        )}
                      >
                        {ar}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 60fps Live Viewport */}
                <div className="bg-dot-grid flex flex-1 items-center justify-center overflow-auto bg-[#FAF7F2] p-5">
                  {project.scenes.length === 0 ? (
                    <div className="max-w-sm rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6] p-6 text-center text-xs text-[#5F574C] shadow-sm">
                      <p className="font-display text-base font-bold text-[#1F1C18]">Composition stage ready</p>
                      <p className="mt-1.5 leading-relaxed">
                        Type an instruction in the Agent Control Room on the right, or connect your coding agent to stream scenes live at 60fps.
                      </p>
                      <div className="mt-4 flex justify-center gap-2">
                        <Button variant="accent" size="sm" onClick={onOpenConnect}>
                          Connect Agent
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div
                      className="relative overflow-hidden rounded-xl border-2 border-[#211D19] bg-[#14110E] shadow-[0_14px_34px_rgba(31,28,24,0.22)]"
                      style={{
                        width: project.aspectRatio === '9:16' ? 252 : project.aspectRatio === '1:1' ? 380 : 608,
                        height: project.aspectRatio === '9:16' ? 448 : project.aspectRatio === '1:1' ? 380 : 342
                      }}
                    >
                      <iframe
                        key={previewKey}
                        ref={iframeRef}
                        src={`/api/projects/${project.id}/preview`}
                        title="Live composition preview"
                        style={{
                          width: project.aspectRatio === '9:16' ? 1080 : project.aspectRatio === '1:1' ? 1080 : 1920,
                          height: project.aspectRatio === '9:16' ? 1920 : project.aspectRatio === '1:1' ? 1080 : 1080,
                          transform: `scale(${project.aspectRatio === '9:16' ? 252 / 1080 : project.aspectRatio === '1:1' ? 380 / 1080 : 608 / 1920})`,
                          transformOrigin: 'top left',
                          border: 0,
                          pointerEvents: 'none'
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* Dark Roast Transport Bar */}
                <div className="flex items-center gap-2.5 border-t border-[#3A332C] bg-[#211D19] px-4 py-2.5 text-[#F3EFE6]">
                  <Button
                    variant="nle"
                    size="xs"
                    onClick={() => seek(playheadMs - frameStepMs)}
                    title="Previous frame"
                    className="h-8 w-8 p-0"
                  >
                    <ChevronLeft className="h-3.5 w-3.5 text-[#F3EFE6]" />
                  </Button>
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={onTogglePlay}
                    className="gap-1.5 px-3.5 font-semibold"
                  >
                    {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    <span>{isPlaying ? 'Pause' : 'Play'}</span>
                  </Button>
                  <Button
                    variant="nle"
                    size="xs"
                    onClick={() => seek(playheadMs + frameStepMs)}
                    title="Next frame"
                    className="h-8 w-8 p-0"
                  >
                    <ChevronRight className="h-3.5 w-3.5 text-[#F3EFE6]" />
                  </Button>
                  <input
                    type="range"
                    min={0}
                    max={totalMs}
                    value={playheadMs}
                    onChange={(e) => seek(Number(e.target.value))}
                    className="nle-scrubber flex-1"
                  />
                  <span className="font-mono text-[11px] font-medium tracking-wider text-[#A69C8E]">
                    <span className="text-[#FAF7F2]">{formatTimecode(playheadMs, project.fps)}</span>
                    {' / '}
                    {formatTimecode(totalMs, project.fps)}
                  </span>
                </div>
              </section>
            </Panel>

            <Resizer direction="vertical" />

            {/* Quadrant 3: Contrasting Dark Roast NLE Timeline Dock */}
            <Panel defaultSize="34%" minSize="22%">
              <section className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-[#3A332C] bg-[#211D19] text-[#F3EFE6] shadow-[0_8px_24px_rgba(31,28,24,0.18)]">
                <div className="flex items-center justify-between border-b border-[#3A332C] bg-[#1B1814] px-4 py-2 text-xs">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#FAF7F2]">
                      NLE Timeline Dock
                    </span>
                    <Badge tone="nle">{project.scenes.length} scene(s)</Badge>
                    <div className="hidden items-center gap-1.5 sm:flex">
                      <span className="inline-block h-2 w-2 rotate-45 rounded-[1px] bg-[#3D7A6E]" />
                      <span className="inline-block h-2 w-2 rotate-45 rounded-[1px] bg-[#D95D39]" />
                    </div>
                  </div>
                  <Button
                    variant="nle"
                    size="xs"
                    onClick={() => void handleSplit()}
                    disabled={project.scenes.length === 0}
                    className="gap-1.5"
                  >
                    <Scissors className="h-3 w-3 text-[#D95D39]" /> Split at Playhead
                  </Button>
                </div>

                {/* Timeline track area with vertical burnt-persimmon playhead indicator */}
                <div className="bg-nle-grid relative flex flex-1 items-center gap-2.5 overflow-x-auto px-4 py-3">
                  {/* Playhead hairline */}
                  <div
                    className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-[#D95D39] shadow-[0_0_10px_rgba(217,93,57,0.7)]"
                    style={{ left: `calc(16px + ${playheadPct}% * 0.92)` }}
                  />

                  {project.scenes.length === 0 ? (
                    <div className="flex w-full items-center justify-between rounded-xl border border-[#3A332C] bg-[#2B2621]/70 px-4 py-3 font-mono text-xs text-[#A69C8E]">
                      <span>No scenes on timeline yet · waiting for agent upsert_scenes()</span>
                      <div className="flex items-center gap-2">
                        <span className="inline-block h-2.5 w-2.5 rotate-45 rounded-[1px] bg-[#3D7A6E]" />
                        <span className="inline-block h-2.5 w-2.5 rotate-45 rounded-[1px] bg-[#D95D39]" />
                      </div>
                    </div>
                  ) : (
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={handleDragEnd}
                    >
                      <SortableContext
                        items={project.scenes.map((s) => s.id)}
                        strategy={horizontalListSortingStrategy}
                      >
                        {project.scenes.map((sc) => {
                          const isActive = playheadMs >= sc.startMs && playheadMs <= sc.endMs;
                          return (
                            <SortableSceneCard
                              key={sc.id}
                              scene={sc}
                              isActive={isActive}
                              onSelect={() => seek(sc.startMs)}
                            />
                          );
                        })}
                      </SortableContext>
                    </DndContext>
                  )}
                </div>
              </section>
            </Panel>
          </Group>
        </Panel>

        <Resizer direction="horizontal" />

        {/* Quadrant 4: Right AI Agent Control Room (Editorial Paper) */}
        <Panel defaultSize="30%" minSize="22%" maxSize="45%">
          <aside className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6] shadow-[0_1px_3px_rgba(31,28,24,0.04)]">
            <TopEdgeHighlight />
            <div className="flex items-center justify-between border-b border-[#DFD7C7] px-4 py-3">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'h-2 w-2 rounded-full',
                    isRunning
                      ? 'bg-[#D95D39] animate-pulse'
                      : runtimeStatus.state === 'error'
                        ? 'bg-[#A8381B]'
                        : session.connected
                          ? 'bg-[#3D7A6E]'
                          : 'bg-[#CEC3AE]'
                  )}
                />
                <span className="font-display text-sm font-bold text-[#1F1C18]">Agent Control Room</span>
                <Badge
                  tone={
                    isRunning
                      ? 'accent'
                      : runtimeStatus.state === 'error'
                        ? 'red'
                        : 'neutral'
                  }
                  className="text-[9px]"
                >
                  {runtimeStatus.state}
                </Badge>
              </div>

              <div className="flex items-center gap-1.5">
                {isRunning && (
                  <Button
                    variant="danger"
                    size="xs"
                    onClick={() => void handleStopAgent()}
                    className="gap-1"
                  >
                    <Square className="h-2.5 w-2.5" /> Stop
                  </Button>
                )}
                {session.paused ? (
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => void onSendControl('resume')}
                    className="text-[#2B5D53]"
                  >
                    Resume
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => void onSendControl('pause')}
                  >
                    Pause
                  </Button>
                )}
              </div>
            </div>

            {/* Filter Tabs + Turns Counter */}
            <div className="flex items-center justify-between border-b border-[#DFD7C7] bg-[#EAE3D5]/70 px-3 py-1.5">
              <div className="flex gap-1">
                {(['all', 'thought', 'code', 'note'] as FeedFilter[]).map((f) => (
                  <button
                    key={f}
                    onClick={() => setFeedFilter(f)}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                      feedFilter === f
                        ? 'border border-[#DFD7C7] bg-[#FCFBF8] text-[#1F1C18] shadow-sm font-semibold'
                        : 'text-[#5F574C] hover:text-[#1F1C18]'
                    )}
                  >
                    {f === 'all' ? 'All' : f === 'thought' ? 'Thinking' : f === 'code' ? 'Code' : 'Notes'}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[10px] font-semibold text-[#867C6E]">
                {runtimeStatus.turnsCompleted} turns
              </span>
            </div>

            {/* Live Stream */}
            <div className="flex-1 space-y-2.5 overflow-y-auto bg-[#FAF7F2] p-3.5">
              {filteredActivity.length === 0 ? (
                <div className="rounded-xl border border-[#DFD7C7] bg-[#F3EFE6] p-4 text-xs leading-relaxed text-[#5F574C]">
                  <div className="flex items-center gap-1.5 font-semibold text-[#1F1C18]">
                    <Sparkles className="h-3.5 w-3.5 text-[#D95D39]" /> Ready for instructions
                  </div>
                  <p className="mt-1.5">
                    Use <strong>Run Agent</strong> below to invoke your local coding agent headlessly, or{' '}
                    <button onClick={onOpenConnect} className="font-semibold text-[#D95D39] underline cursor-pointer">
                      configure your agent account
                    </button>
                    .
                  </p>
                </div>
              ) : (
                filteredActivity.map((item) => (
                  <div
                    key={item.id}
                    className={cn(
                      'rounded-xl border p-3 text-xs',
                      item.kind === 'error'
                        ? 'border-[#EAC1B4] bg-[#FBEAE5] text-[#A8381B]'
                        : 'border-[#DFD7C7] bg-[#F3EFE6]'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold text-[#1F1C18]">
                      <span>{item.title}</span>
                      <Badge
                        tone={item.kind === 'error' ? 'red' : item.kind === 'code' ? 'accent' : 'neutral'}
                        className="text-[9px]"
                      >
                        {item.kind}
                      </Badge>
                    </div>
                    {item.detail && <p className="mt-1 whitespace-pre-wrap text-[#5F574C]">{item.detail}</p>}
                    {item.resetInfo && <p className="mt-1 font-medium text-[#8C4E12]">Reset: {item.resetInfo}</p>}
                    {item.code && (
                      <pre className="mt-2 max-h-40 overflow-auto rounded-lg border border-[#3A332C] bg-[#211D19] p-2.5 font-mono text-[11px] text-[#F0B99E]">
                        <Code2 className="mr-1 inline h-3 w-3 text-[#D95D39]" />
                        {item.code}
                      </pre>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Composer */}
            <div className="border-t border-[#DFD7C7] bg-[#F3EFE6] p-3">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex gap-1 rounded-lg border border-[#DFD7C7] bg-[#EAE3D5] p-0.5">
                  <button
                    onClick={() => setComposerMode('run')}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                      composerMode === 'run' ? 'bg-[#FCFBF8] text-[#1F1C18] shadow-sm font-semibold' : 'text-[#5F574C]'
                    )}
                  >
                    Run Agent
                  </button>
                  <button
                    onClick={() => setComposerMode('note')}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                      composerMode === 'note' ? 'bg-[#FCFBF8] text-[#1F1C18] shadow-sm font-semibold' : 'text-[#5F574C]'
                    )}
                  >
                    Drop Note [C]
                  </button>
                </div>
                <button
                  onClick={onOpenConnect}
                  className="font-mono text-[10px] font-semibold text-[#D95D39] hover:underline cursor-pointer"
                >
                  {session.modelName ?? session.agentName ?? 'Select Model'}
                </button>
              </div>

              <div className="mb-2 flex flex-wrap gap-1.5">
                {['Build 3-scene kinetic intro', 'Tighten pacing', 'Add clean captions'].map((pill) => (
                  <button
                    key={pill}
                    type="button"
                    onClick={() => setInputText(pill)}
                    className="rounded-md border border-[#DFD7C7] bg-[#FAF7F2] px-2 py-0.5 text-[10px] text-[#5F574C] hover:border-[#CEC3AE] hover:text-[#1F1C18] cursor-pointer transition-colors"
                  >
                    {pill}
                  </button>
                ))}
              </div>

              {runError && <p className="mb-2 text-[11px] font-medium text-[#A8381B]">{runError}</p>}

              <form onSubmit={handleSubmit} className="flex gap-2">
                <input
                  ref={noteInputRef}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={
                    composerMode === 'run'
                      ? 'Instruct your agent to build or edit scenes...'
                      : 'Leave a time-stamped note for your agent...'
                  }
                  className="flex-1 rounded-xl border border-[#DFD7C7] bg-[#FCFBF8] px-3 py-2 text-xs text-[#1F1C18] outline-none focus:border-[#D95D39] transition-colors"
                />
                <Button
                  type="submit"
                  variant="accent"
                  size="sm"
                  disabled={!inputText.trim() || (composerMode === 'run' && isRunning)}
                  className="px-3"
                >
                  <Send className="h-3.5 w-3.5" />
                </Button>
              </form>
            </div>
          </aside>
        </Panel>
      </Group>
    </div>
  );
}

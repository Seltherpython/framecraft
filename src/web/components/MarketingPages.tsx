"use client";

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useScroll, useTransform } from 'motion/react';
import {
  ArrowRight,
  Check,
  Copy,
  Pause,
  Play,
  Plug,
  ShieldCheck,
  Terminal
} from 'lucide-react';
import {
  BlurIn,
  Kbd,
  QUINTIC_REVEAL,
  SpotlightSurface,
  SPRING_SNAPPY,
  STAGGER_CONTAINER,
  STAGGER_ITEM
} from './Primitives';
import { Button } from './ui';
import { SmoothScroll } from './SmoothScroll';

export type PageRoute = 'studio' | 'landing' | 'info' | 'how-to-use' | 'styles';

const DEMO_SCENES = [
  {
    id: '#title_01',
    label: 'VELOCITY',
    spring: 'spring(350, 30)',
    diffTitle: 'apply_motion_preset(kinetic_pop)',
    diffLines: [
      'strip_silence(A1, -42dB) -> 4 cuts',
      'snap_to_transients(60-110Hz) -> 3 drops'
    ],
    removed: '- easing: linear',
    added: '+ easing: spring(350, 30)'
  },
  {
    id: '#metric_02',
    label: '60 FPS LOCKED',
    spring: 'hyperframes.render()',
    diffTitle: 'upsert_scenes(telemetry_cards)',
    diffLines: [
      'bind_mcp("127.0.0.1:4321/mcp") -> ok',
      'compile_hyperframes(1920x1080) -> 0 errors'
    ],
    removed: '- cloud_api_key: required',
    added: '+ auth: t3_code_pkce_oauth'
  },
  {
    id: '#export_03',
    label: 'LOCAL DISK',
    spring: 'crf(16) · h264',
    diffTitle: 'export_video(format="mp4")',
    diffLines: [
      'capture_frames(900 frames) -> deterministic',
      'mux_aac_audio(A1) -> output.mp4'
    ],
    removed: '- render_host: remote',
    added: '+ render_host: local_hyperframes'
  }
];

const HERO_WAVEFORM = [
  32, 62, 84, 68, 46, 20, 12, 58, 90, 96, 74, 60, 80, 92, 68, 38,
  14, 64, 88, 94, 72, 58, 84, 70, 48, 22, 68, 90, 82, 74, 54, 42,
  66, 76, 48, 36, 70, 82, 56, 44
];

function formatDemoTimecode(percent: number): string {
  const totalFrames = Math.round((percent / 100) * 60 * 14);
  const frames = totalFrames % 60;
  const totalSec = Math.floor(totalFrames / 60);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `00:${pad(mins)}:${pad(secs)}:${pad(frames)}`;
}

function CopyCommand({ cmd }: { cmd: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <motion.div
      whileHover={{ y: -1 }}
      transition={SPRING_SNAPPY}
      className="flex w-full max-w-full items-center justify-between gap-3 rounded-xl border border-[#342E28] bg-[#1E1A16] px-3.5 py-2.5 font-mono text-xs text-[#FAF7F2] sm:inline-flex sm:w-auto"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <Terminal className="h-3.5 w-3.5 shrink-0 text-[#D95D39]" />
        <code className="truncate">{cmd}</code>
      </div>
      <motion.button
        whileTap={{ scale: 0.9 }}
        type="button"
        onClick={() => {
          void navigator.clipboard.writeText(cmd);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#342E28] bg-[#28231E] text-[#A69C8E] hover:text-[#FAF7F2] transition-colors cursor-pointer"
        title="Copy command"
      >
        <AnimatePresence mode="wait">
          {copied ? (
            <motion.span
              key="check"
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
            >
              <Check className="h-3 w-3 text-[#68B8A4]" />
            </motion.span>
          ) : (
            <motion.span
              key="copy"
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
            >
              <Copy className="h-3 w-3" />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
    </motion.div>
  );
}

export function LandingPage({
  onNavigate,
  onOpenConnect
}: {
  onNavigate: (page: PageRoute) => void;
  onOpenConnect: () => void;
}) {
  const [playheadPct, setPlayheadPct] = useState(28);
  const [playing, setPlaying] = useState(true);
  const showcaseRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: showcaseRef,
    offset: ['start end', 'end start']
  });
  const showcaseY = useTransform(scrollYProgress, [0, 1], [16, -18]);
  const showcaseScale = useTransform(scrollYProgress, [0, 0.35, 1], [0.985, 1, 0.99]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setPlayheadPct((p) => (p >= 96 ? 4 : +(p + 0.45).toFixed(2)));
    }, 55);
    return () => clearInterval(id);
  }, [playing]);

  const sceneIdx = playheadPct < 36 ? 0 : playheadPct < 69 ? 1 : 2;
  const activeDemo = DEMO_SCENES[sceneIdx]!;

  return (
    <SmoothScroll>
      <div className="min-h-screen w-full overflow-x-clip bg-[#FAF7F2] text-[#1F1C18]">
        {/* Editorial Hero */}
        <SpotlightSurface className="border-b border-[#DFD7C7]">
          <section className="mx-auto max-w-6xl px-4 pt-12 pb-16 sm:px-6 sm:pt-20 sm:pb-24">
            <div className="mx-auto max-w-3xl text-center">
              <motion.p
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={QUINTIC_REVEAL}
                className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#867C6E] sm:text-[11px]"
              >
                Local-First HyperFrames Studio · Zero API Keys
              </motion.p>

              <BlurIn
                word="Direct Video Like Code."
                className="mt-4 text-4xl font-semibold tracking-tight text-[#1F1C18] sm:text-6xl lg:text-7xl"
              />

              <motion.p
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...QUINTIC_REVEAL, delay: 0.14 }}
                className="mx-auto mt-5 max-w-2xl text-sm leading-relaxed text-[#5F574C] sm:text-base lg:text-lg"
              >
                Bind Claude Code, OpenAI Codex, OpenCode, Cursor, or Antigravity straight to a 60fps HyperFrames stage and multi-track Dark Roast timeline—rendered locally on your own disk.
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...QUINTIC_REVEAL, delay: 0.22 }}
                className="mt-8 flex flex-wrap items-center justify-center gap-3"
              >
                <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} transition={SPRING_SNAPPY}>
                  <Button
                    variant="accent"
                    size="lg"
                    onClick={() => onNavigate('studio')}
                    className="gap-2 px-6 font-semibold sm:px-7"
                  >
                    <span>Open Studio</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </motion.div>
                <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} transition={SPRING_SNAPPY}>
                  <Button
                    variant="outline"
                    size="lg"
                    onClick={onOpenConnect}
                    className="gap-2"
                  >
                    <Plug className="h-4 w-4 text-[#D95D39]" />
                    <span>Connect AI Agent</span>
                  </Button>
                </motion.div>
              </motion.div>
            </div>

            {/* Scroll-Linked Live Interactive Dark Roast NLE Showcase */}
            <motion.div
              ref={showcaseRef}
              style={{ y: showcaseY, scale: showcaseScale }}
              initial={{ opacity: 0, y: 26 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...QUINTIC_REVEAL, delay: 0.26 }}
              className="mt-12 overflow-hidden rounded-2xl border border-[#342E28] bg-[#1A1714] text-[#F3EFE6] shadow-[0_28px_80px_rgba(31,28,24,0.22)] sm:mt-14"
            >
              {/* Top Window Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2823] bg-[#221E1A] px-3.5 py-2.5 font-mono text-[11px] sm:px-4">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#D95D39]/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#D99B4E]/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#3D7A6E]/80" />
                  </div>
                  <span className="truncate text-[#8E8477]">short_film_cut.fcraft</span>
                  <span className="hidden h-3 w-px bg-[#342E28] md:inline-block" />
                  <span className="hidden items-center gap-1.5 text-[#FAF7F2] md:inline-flex">
                    <span className="h-2 w-2 rounded-full bg-[#D95D39] animate-pulse" />
                    Claude &amp; Codex (HyperFrames)
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                  <motion.button
                    whileTap={{ scale: 0.88 }}
                    type="button"
                    onClick={() => setPlaying((p) => !p)}
                    className="inline-flex h-6 w-6 items-center justify-center rounded bg-[#2D2721] text-[#FAF7F2] hover:bg-[#3A332C] cursor-pointer"
                    aria-label={playing ? 'Pause demo' : 'Play demo'}
                  >
                    {playing ? (
                      <Pause className="h-3 w-3 fill-current" />
                    ) : (
                      <Play className="h-3 w-3 fill-current" />
                    )}
                  </motion.button>
                  <span className="font-semibold text-[#FAF7F2]">
                    {formatDemoTimecode(playheadPct)}
                  </span>
                  <span className="hidden text-[#7E7468] sm:inline">60fps</span>
                </div>
              </div>

              {/* Split Stage + Agent Stream */}
              <div className="grid grid-cols-1 divide-y divide-[#2E2823] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                {/* Cinema Stage Preview */}
                <div className="flex flex-col bg-[#161311] p-3.5 sm:p-4 lg:col-span-8">
                  <div className="mb-3 flex items-center justify-between font-mono text-[10px] text-[#7E7468]">
                    <span className="truncate">Comp 01 · 1920×1080 · HyperFrames</span>
                    <span className="shrink-0">60.0 fps locked</span>
                  </div>

                  <div className="relative flex h-48 items-center justify-center overflow-hidden rounded-xl border border-[#2C2722] bg-[#14110E] sm:h-64">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3"
                    >
                      {Array.from({ length: 9 }).map((_, i) => (
                        <div key={i} className="border border-[#FAF7F2]/[0.025]" />
                      ))}
                    </div>

                    <svg
                      aria-hidden="true"
                      viewBox="0 0 600 200"
                      className="pointer-events-none absolute h-[75%] w-[86%] opacity-35"
                      fill="none"
                    >
                      <motion.path
                        d="M 20 165 C 180 185, 290 20, 575 60"
                        stroke="#867C6E"
                        strokeWidth="1.2"
                        strokeDasharray="4 5"
                        initial={{ pathLength: 0.2, opacity: 0.4 }}
                        animate={{ pathLength: 1, opacity: 0.85 }}
                        transition={{ duration: 1.6, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </svg>

                    <AnimatePresence mode="wait">
                      <motion.div
                        key={activeDemo.id}
                        initial={{ opacity: 0, scale: 0.93, y: 8 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 1.03, y: -6 }}
                        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                        className="relative z-10 px-4 text-center"
                      >
                        <div className="mb-1.5 text-left font-mono text-[10px] text-[#D97757]">
                          {activeDemo.id} · {activeDemo.spring}
                        </div>
                        <div className="relative border border-[#D95D39]/80 px-5 py-3.5 sm:px-12 sm:py-4">
                          <span className="absolute -top-1 -left-1 h-2 w-2 border border-[#D95D39] bg-[#FAF7F2]" />
                          <span className="absolute -top-1 -right-1 h-2 w-2 border border-[#D95D39] bg-[#FAF7F2]" />
                          <span className="absolute -bottom-1 -left-1 h-2 w-2 border border-[#D95D39] bg-[#FAF7F2]" />
                          <span className="absolute -bottom-1 -right-1 h-2 w-2 border border-[#D95D39] bg-[#FAF7F2]" />
                          <span className="font-sans text-xl font-bold tracking-[0.22em] text-[#FAF7F2] sm:text-4xl">
                            {activeDemo.label}
                          </span>
                        </div>
                      </motion.div>
                    </AnimatePresence>
                  </div>
                </div>

                {/* Live Agent Stream Preview */}
                <div className="flex flex-col justify-between bg-[#1C1815] p-4 text-left lg:col-span-4">
                  <div>
                    <div className="mb-3 flex items-center justify-between border-b border-[#2A241F] pb-2 font-mono text-[10px] text-[#8E8477]">
                      <span>Agent Stream</span>
                      <span>hyperframes · mcp</span>
                    </div>

                    <div className="font-mono text-[10px] uppercase tracking-widest text-[#7E7468]">
                      YOU
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#FAF7F2]">
                      Cut silences in Track 1, sync transitions to the beat, and give the title a crisp spring pop.
                    </p>

                    <AnimatePresence mode="wait">
                      <motion.div
                        key={activeDemo.id}
                        initial={{ opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.22 }}
                        className="mt-4 space-y-1.5"
                      >
                        <div className="flex items-center gap-2 font-mono text-[11px] text-[#E07C5D]">
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#D95D39]" />
                          <span className="truncate">{activeDemo.diffTitle}</span>
                        </div>
                        <div className="border-l border-[#342E28] pl-3 font-mono text-[10px] leading-5 text-[#9B9184]">
                          {activeDemo.diffLines.map((l) => (
                            <div key={l} className="truncate">
                              {l}
                            </div>
                          ))}
                          <div className="text-[#D97762]">{activeDemo.removed}</div>
                          <div className="text-[#68B8A4]">{activeDemo.added}</div>
                        </div>
                      </motion.div>
                    </AnimatePresence>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigate('studio')}
                    className="group mt-4 flex items-center justify-between border-t border-[#2A241F] pt-3 font-mono text-[11px] text-[#A69C8E] hover:text-[#FAF7F2] transition-colors cursor-pointer"
                  >
                    <span>Open full HyperFrames editor...</span>
                    <ArrowRight className="h-3.5 w-3.5 text-[#D95D39] transition-transform group-hover:translate-x-1" />
                  </button>
                </div>
              </div>

              {/* Interactive Multi-Track Timeline Strip */}
              <div
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const pct = Math.max(4, Math.min(96, ((e.clientX - rect.left) / rect.width) * 100));
                  setPlayheadPct(pct);
                }}
                className="relative cursor-ew-resize border-t border-[#2E2823] bg-[#181512] px-3.5 py-3 sm:px-4"
              >
                <div
                  className="pointer-events-none absolute top-0 bottom-0 z-20 w-[1.5px] bg-[#D95D39] shadow-[0_0_8px_rgba(217,93,57,0.75)]"
                  style={{ left: `${playheadPct}%` }}
                />
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="hidden w-20 shrink-0 font-mono text-[10px] text-[#7E7468] sm:inline">
                      V1 · Scenes
                    </span>
                    <div className="grid flex-1 grid-cols-3 gap-1.5 font-mono text-[10px] text-[#DFD7C7]">
                      {['01_Velocity.hf', '02_Telemetry.hf', '03_Export.hf'].map((clip, i) => (
                        <div
                          key={clip}
                          className={`truncate rounded border px-2 py-1 transition-colors ${
                            sceneIdx === i
                              ? 'border-[#D95D39]/70 bg-[#2E241E] text-[#FAF7F2]'
                              : 'border-[#3A332C] bg-[#28231E]'
                          }`}
                        >
                          {clip}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="hidden w-20 shrink-0 font-mono text-[10px] text-[#7E7468] sm:inline">
                      T1 · Titles
                    </span>
                    <div className="relative flex h-6 flex-1 items-center overflow-hidden rounded border border-[#5A3122] bg-[#3B2118] px-2.5 font-mono text-[10px] text-[#F0D5C8]">
                      <span className="truncate">
                        {activeDemo.id} · {activeDemo.spring}
                      </span>
                      {[48, 70, 90].map((pos) => (
                        <span
                          key={pos}
                          style={{ left: `${pos}%` }}
                          className="absolute top-1/2 hidden h-2 w-2 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-[#D97757] bg-[#3B2118] sm:block"
                        />
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="hidden w-20 shrink-0 font-mono text-[10px] text-[#7E7468] sm:inline">
                      A1 · Audio
                    </span>
                    <div className="flex h-5 flex-1 items-center gap-[2px]">
                      {HERO_WAVEFORM.map((h, i) => {
                        const barPct = (i / HERO_WAVEFORM.length) * 100;
                        const active = Math.abs(barPct - playheadPct) < 5;
                        return (
                          <div
                            key={i}
                            className={`flex-1 rounded-[1px] transition-all duration-150 ${
                              active ? 'bg-[#8FD1C2]' : 'bg-[#5DA997]/75'
                            }`}
                            style={{
                              height: `${Math.max(4, Math.round(h * (active ? 0.22 : 0.17)))}px`
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </section>
        </SpotlightSurface>

        {/* Editorial 3-Pillar Architecture Section */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <div className="flex flex-col justify-between gap-4 border-b border-[#DFD7C7] pb-8 md:flex-row md:items-end">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#867C6E]">
                Architecture
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold text-[#1F1C18] sm:text-5xl">
                One studio. Every local coding agent.
              </h2>
            </div>
            <p className="max-w-md text-sm leading-relaxed text-[#5F574C]">
              Built on T3 Code&apos;s multi-provider authentication engine and HyperFrames&apos; deterministic 2D render pipeline.
            </p>
          </div>

          <motion.div
            variants={STAGGER_CONTAINER}
            initial="hidden"
            animate="visible"
            className="grid grid-cols-1 divide-y divide-[#DFD7C7] md:grid-cols-3 md:divide-x md:divide-y-0"
          >
            <motion.div variants={STAGGER_ITEM} className="py-7 md:py-8 md:pr-8">
              <div className="font-mono text-xs font-semibold text-[#D95D39]">01 / T3 CODE AUTH</div>
              <h3 className="mt-3 font-display text-2xl font-semibold text-[#1F1C18]">
                Account-Native OAuth &amp; CLI Probing
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-[#5F574C]">
                Sign in with ChatGPT PKCE S256, Claude Code, OpenCode, Cursor, or Antigravity directly from Studio. Live CLI probes discover models and auto-wire your MCP config.
              </p>
              <button
                type="button"
                onClick={onOpenConnect}
                className="group mt-5 inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#1F1C18] hover:text-[#D95D39] transition-colors cursor-pointer"
              >
                <span>Open Provider Studio</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </button>
            </motion.div>

            <motion.div variants={STAGGER_ITEM} className="py-7 md:px-8 md:py-8">
              <div className="font-mono text-xs font-semibold text-[#D95D39]">02 / HYPERFRAMES ENGINE</div>
              <h3 className="mt-3 font-display text-2xl font-semibold text-[#1F1C18]">
                60fps Stage, Local Deterministic Render
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-[#5F574C]">
                Every scene your agent authors is deterministic HyperFrames HTML/CSS/SVG. Preview live in the cinema stage at zero render cost, then export crisp MP4, WebM, MOV, GIF, or PNG.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#5F574C]">
                <span>Play/Pause</span> <Kbd>Space</Kbd>
                <span className="ml-2">Note</span> <Kbd>C</Kbd>
              </div>
            </motion.div>

            <motion.div variants={STAGGER_ITEM} className="py-7 md:py-8 md:pl-8">
              <div className="font-mono text-xs font-semibold text-[#D95D39]">03 / ZERO QUOTA WASTE</div>
              <h3 className="mt-3 font-display text-2xl font-semibold text-[#1F1C18]">
                Piggybacked Notes &amp; Batch Scene Diffs
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-[#5F574C]">
                Drop time-stamped feedback at any frame while your agent works. Notes ride back automatically on the next MCP tool response without burning extra polling turns.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('how-to-use')}
                className="group mt-5 inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#1F1C18] hover:text-[#D95D39] transition-colors cursor-pointer"
              >
                <span>Read Quickstart</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </button>
            </motion.div>
          </motion.div>

          {/* Local Quickstart Command Strip */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...QUINTIC_REVEAL, delay: 0.25 }}
            className="mt-8 flex flex-col items-start justify-between gap-5 rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6] p-5 sm:mt-10 sm:flex-row sm:items-center sm:p-8"
          >
            <div>
              <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#3D7A6E]">
                <ShieldCheck className="h-4 w-4" /> 100% Local Disk · Zero Telemetry
              </div>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#5F574C]">
                Projects, source footage, voiceovers, OAuth credentials, and rendered exports never leave your machine.
              </p>
            </div>
            <CopyCommand cmd="npx @framecraft/cli start" />
          </motion.div>
        </section>

        {/* Clean Editorial Footer */}
        <footer className="border-t border-[#DFD7C7] bg-[#F3EFE6]/60">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-7 text-xs text-[#5F574C] sm:flex-row sm:items-center sm:px-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#D95D39] font-mono text-xs font-bold text-[#FAF7F2]">
                F
              </span>
              <span className="font-display text-base font-bold text-[#1F1C18]">framecraft</span>
              <span className="text-[#CEC3AE]">·</span>
              <span className="font-mono text-[11px] text-[#867C6E]">HyperFrames + T3 Code Auth</span>
            </div>
            <div className="flex flex-wrap items-center gap-5 font-medium">
              <button type="button" onClick={() => onNavigate('studio')} className="hover:text-[#1F1C18] cursor-pointer">
                Studio
              </button>
              <button type="button" onClick={() => onNavigate('styles')} className="hover:text-[#1F1C18] cursor-pointer">
                Styles
              </button>
              <button type="button" onClick={() => onNavigate('how-to-use')} className="hover:text-[#1F1C18] cursor-pointer">
                How to Use
              </button>
              <button type="button" onClick={() => onNavigate('info')} className="hover:text-[#1F1C18] cursor-pointer">
                Architecture
              </button>
            </div>
          </div>
        </footer>
      </div>
    </SmoothScroll>
  );
}

export function InfoPage({ onNavigate }: { onNavigate: (page: PageRoute) => void }) {
  const specs = [
    {
      num: '01',
      eyebrow: 'Security & Privacy',
      title: 'Zero API Keys, Local Credentials Only',
      body: 'framecraft never asks for LLM or TTS API keys. Your connected coding agent supplies reasoning and optional voiceover through its own local CLI or PKCE OAuth session.'
    },
    {
      num: '02',
      eyebrow: 'HyperFrames Engine',
      title: 'Deterministic 60fps Stage & Export',
      body: 'Every scene compiles into deterministic HyperFrames HTML/CSS/SVG. Preview natively in the cinema stage at zero render cost, then render 1080p MP4, WebM, MOV, GIF, or PNG locally.'
    },
    {
      num: '03',
      eyebrow: 'Create & Edit Modes',
      title: 'Motion Graphics or Real Footage Editing',
      body: 'Create mode starts from a blank HyperFrames stage or optional assets. Edit mode and Product Demos bind real source footage clips onto V1 so your agent cuts real media.'
    },
    {
      num: '04',
      eyebrow: 'Honest Diagnostics',
      title: 'Transparent Voiceover & Quota States',
      body: 'Agents with TTS attach voice tracks to A1 via add_voiceover. Otherwise framecraft generates clean timed captions with an explicit notice and surfaces any provider quota reset times.'
    }
  ];

  return (
    <SmoothScroll>
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Sticky Editorial Summary */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={QUINTIC_REVEAL}
            className="lg:sticky lg:top-24 lg:col-span-5 lg:self-start"
          >
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#867C6E]">
              Architecture &amp; Specification
            </p>
            <h1 className="mt-3 font-display text-3xl font-semibold text-[#1F1C18] sm:text-5xl">
              Video engineering separated from AI reasoning.
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-[#5F574C]">
              framecraft owns the local SQLite project store, deterministic command bus, live 60fps cinema stage, and HyperFrames render engine—while your coding agent owns planning, copy, motion curves, and edits.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button variant="accent" onClick={() => onNavigate('how-to-use')} className="gap-2">
                <span>Read Quickstart</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
              <Button variant="outline" onClick={() => onNavigate('studio')}>
                Open Studio
              </Button>
            </div>
          </motion.div>

          {/* Right Numbered Spec List */}
          <motion.div
            variants={STAGGER_CONTAINER}
            initial="hidden"
            animate="visible"
            className="divide-y divide-[#DFD7C7] border-t border-[#DFD7C7] lg:col-span-7"
          >
            {specs.map((s) => (
              <motion.div
                key={s.num}
                variants={STAGGER_ITEM}
                className="py-7"
              >
                <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-wider">
                  <span className="font-bold text-[#D95D39]">{s.num}</span>
                  <span className="text-[#867C6E]">{s.eyebrow}</span>
                </div>
                <h3 className="mt-2 font-display text-2xl font-semibold text-[#1F1C18]">
                  {s.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#5F574C]">{s.body}</p>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </div>
    </SmoothScroll>
  );
}

export function HowToUsePage({
  onNavigate,
  onOpenConnect
}: {
  onNavigate: (page: PageRoute) => void;
  onOpenConnect: () => void;
}) {
  const steps = [
    {
      num: '01',
      title: 'Boot the local studio',
      body: 'Start framecraft on 127.0.0.1 with local SQLite storage and the HyperFrames MCP bridge.',
      cmd: 'npx @framecraft/cli start'
    },
    {
      num: '02',
      title: 'Connect your AI agent with T3 Code Auth',
      body: 'Open Connect Agent in the header, choose OpenAI Codex (ChatGPT PKCE OAuth), Claude Code, OpenCode, Cursor, Antigravity, or Arena, and click Wire HyperFrames MCP.',
      cmd: 'npx @framecraft/cli install-skill --agent claude'
    },
    {
      num: '03',
      title: 'Direct HyperFrames scenes live',
      body: 'Instruct your agent from the right-hand Agent Stream or your own terminal. Scene diffs and HTML/CSS stream live into the cinema stage and multi-track NLE timeline.'
    },
    {
      num: '04',
      title: 'Drop frame-accurate notes without polling',
      body: 'Press C anytime while scrubbing the Dark Roast timeline. Time-stamped notes attach automatically to the agent’s next tool response.'
    },
    {
      num: '05',
      title: 'Render deterministically with HyperFrames',
      body: 'Click Export to render crisp 1080p MP4, WebM, MOV, GIF, or PNG sequences straight to your local disk.'
    }
  ];

  return (
    <SmoothScroll>
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={QUINTIC_REVEAL}
            className="lg:sticky lg:top-24 lg:col-span-4 lg:self-start"
          >
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#867C6E]">
              Quickstart Guide
            </p>
            <h1 className="mt-3 font-display text-3xl font-semibold text-[#1F1C18] sm:text-5xl">
              From local boot to 1080p export in five steps.
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-[#5F574C]">
              Everything runs locally through HyperFrames and your connected agent&apos;s own account.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button variant="accent" onClick={onOpenConnect} className="gap-2">
                <Plug className="h-4 w-4" />
                <span>Connect Agent Now</span>
              </Button>
              <Button variant="outline" onClick={() => onNavigate('studio')}>
                Open Studio
              </Button>
            </div>
          </motion.div>

          <motion.div
            variants={STAGGER_CONTAINER}
            initial="hidden"
            animate="visible"
            className="divide-y divide-[#DFD7C7] border-t border-[#DFD7C7] lg:col-span-8"
          >
            {steps.map((s) => (
              <motion.div
                key={s.num}
                variants={STAGGER_ITEM}
                className="flex flex-col gap-3 py-7 sm:flex-row sm:gap-6"
              >
                <span className="w-10 shrink-0 font-mono text-sm font-bold text-[#D95D39]">
                  {s.num}
                </span>
                <div className="min-w-0 flex-1 space-y-2.5">
                  <h3 className="font-display text-2xl font-semibold text-[#1F1C18]">{s.title}</h3>
                  <p className="text-sm leading-relaxed text-[#5F574C]">{s.body}</p>
                  {s.cmd && <CopyCommand cmd={s.cmd} />}
                </div>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </div>
    </SmoothScroll>
  );
}

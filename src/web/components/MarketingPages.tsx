"use client";

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useScroll, useTransform } from 'motion/react';
import {
  ArrowRight,
  Check,
  Clapperboard,
  Clock,
  Copy,
  Download,
  Film,
  MessageSquarePlus,
  Pause,
  Play,
  Plug,
  ShieldCheck,
  Sparkles,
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
import { BrandLogo } from './BrandLogo';

export type PageRoute = 'studio' | 'landing' | 'info' | 'how-to-use' | 'styles';

const DEMO_SCENES = [
  {
    id: '#title_01',
    shortTab: '01 · Spring Title Pop',
    prompt: 'Cut silences in Track 1, sync transitions to the beat, and give the title a crisp spring pop.',
    label: 'VELOCITY',
    subtitle: 'SCENE 01 / BEAT-SYNCED KINETIC OPENER',
    spring: 'spring(350, 30)',
    diffTitle: 'apply_motion_preset(kinetic_pop)',
    diffLines: [
      'strip_silence(A1, -42dB) -> 4 cuts',
      'snap_to_transients(60-110Hz) -> 3 drops'
    ],
    removed: '- easing: linear',
    added: '+ easing: spring(350, 30)',
    jumpPct: 16
  },
  {
    id: '#metric_02',
    shortTab: '02 · Live 60fps Cards',
    prompt: 'Swap in editorial telemetry cards, bind HyperFrames MCP, and lock the stage to 60fps.',
    label: '60 FPS LOCKED',
    subtitle: 'SCENE 02 / ZERO-COMPUTE STAGE PREVIEW',
    spring: 'hyperframes.render()',
    diffTitle: 'upsert_scenes(telemetry_cards)',
    diffLines: [
      'bind_mcp("127.0.0.1:4321/mcp") -> ok',
      'compile_hyperframes(1920x1080) -> 0 errors'
    ],
    removed: '- cloud_api_key: required',
    added: '+ auth: t3_code_pkce_oauth',
    jumpPct: 50
  },
  {
    id: '#export_03',
    shortTab: '03 · Local 1080p Print',
    prompt: 'Verify audio peaks on A1 and print a deterministic 1080p H.264 master straight to disk.',
    label: 'LOCAL DISK',
    subtitle: 'SCENE 03 / DETERMINISTIC FFMPEG EXPORT',
    spring: 'crf(16) · h264',
    diffTitle: 'export_video(format="mp4")',
    diffLines: [
      'capture_frames(900 frames) -> deterministic',
      'mux_aac_audio(A1) -> output.mp4'
    ],
    removed: '- render_host: remote',
    added: '+ render_host: local_hyperframes',
    jumpPct: 82
  }
];

const HERO_WAVEFORM = [
  32, 62, 84, 68, 46, 20, 12, 58, 90, 96, 74, 60, 80, 92, 68, 38,
  14, 64, 88, 94, 72, 58, 84, 70, 48, 22, 68, 90, 82, 74, 54, 42,
  66, 76, 48, 36, 70, 82, 56, 44
];

const SUPPORTED_AGENTS = [
  'Claude Code',
  'OpenAI Codex',
  'OpenCode',
  'Cursor',
  'Antigravity'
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

/**
 * Shared 4-Act Storytelling Walkthrough used on both the Landing Page and How-to-Use Page.
 */
function StoryWalkthrough({
  onNavigate,
  onOpenConnect,
  compactHeader = false
}: {
  onNavigate: (page: PageRoute) => void;
  onOpenConnect: () => void;
  compactHeader?: boolean;
}) {
  return (
    <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
      {/* Story Prologue */}
      <div className="flex flex-col justify-between gap-5 border-b border-[#DFD7C7] pb-9 lg:flex-row lg:items-end">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D95D39]">
            <Film className="h-3.5 w-3.5" />
            <span>How It Works · A Six-Minute Cut in Four Acts</span>
          </div>
          {compactHeader ? (
            <h1 className="mt-3 font-display text-3xl font-semibold text-[#1F1C18] sm:text-5xl">
              From blank terminal to shipped 1080p film—told frame by frame.
            </h1>
          ) : (
            <h2 className="mt-3 font-display text-3xl font-semibold text-[#1F1C18] sm:text-5xl">
              From blank terminal to shipped 1080p film—in six minutes.
            </h2>
          )}
        </div>
        <p className="max-w-md text-sm leading-relaxed text-[#5F574C]">
          It&apos;s <span className="font-mono font-semibold text-[#1F1C18]">08:58 AM</span>. You need a crisp 45-second launch cut before standup—without cloud upload queues, timeline tedium, or pasting a single API key. Here is how a session unfolds inside Frame Craft.
        </p>
      </div>

      {/* 4 Narrative Chapters */}
      <motion.div
        variants={STAGGER_CONTAINER}
        initial="hidden"
        animate="visible"
        className="mt-10 space-y-6 sm:mt-12 sm:space-y-8"
      >
        {/* ACT 01 */}
        <motion.article
          variants={STAGGER_ITEM}
          className="grid grid-cols-1 gap-6 rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6]/75 p-5 sm:p-7 lg:grid-cols-12 lg:items-center lg:gap-8"
        >
          <div className="lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11px]">
              <span className="rounded-full bg-[#D95D39]/12 px-2.5 py-0.5 font-semibold text-[#D95D39]">
                ACT 01
              </span>
              <span className="inline-flex items-center gap-1 text-[#867C6E]">
                <Clock className="h-3 w-3" /> 08:58 AM
              </span>
              <span className="text-[#CEC3AE]">·</span>
              <span className="uppercase tracking-wider text-[#5F574C]">Wake the Local Studio</span>
            </div>
            <h3 className="mt-3 font-display text-2xl font-semibold text-[#1F1C18] sm:text-3xl">
              One command opens your editing room—entirely on your own machine.
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[#5F574C]">
              You run <code className="rounded bg-[#EAE3D5] px-1.5 py-0.5 font-mono text-xs text-[#1F1C18]">npx @framecraft/cli start</code>. In less than a second, Frame Craft creates a local SQLite project room, mounts a 60fps HyperFrames stage on <code className="font-mono text-xs text-[#1F1C18]">127.0.0.1</code>, and arms its MCP bridge. Your source clips and drafts never touch an external server.
            </p>
          </div>

          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-xl border border-[#342E28] bg-[#1A1714] p-4 font-mono text-xs text-[#F3EFE6] shadow-md">
              <div className="mb-3 flex items-center justify-between border-b border-[#2A241F] pb-2 text-[10px] text-[#8E8477]">
                <span>local-terminal</span>
                <span className="text-[#68B8A4]">● 127.0.0.1:4321</span>
              </div>
              <CopyCommand cmd="npx @framecraft/cli start" />
              <div className="mt-3 space-y-1 text-[11px] leading-relaxed text-[#9B9184]">
                <div><span className="text-[#68B8A4]">✓</span> SQLite workspace ready</div>
                <div><span className="text-[#68B8A4]">✓</span> HyperFrames 60fps cinema stage live</div>
                <div><span className="text-[#D97757]">→</span> MCP endpoint armed at <span className="text-[#FAF7F2]">/mcp</span></div>
              </div>
            </div>
          </div>
        </motion.article>

        {/* ACT 02 */}
        <motion.article
          variants={STAGGER_ITEM}
          className="grid grid-cols-1 gap-6 rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6]/75 p-5 sm:p-7 lg:grid-cols-12 lg:items-center lg:gap-8"
        >
          <div className="lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11px]">
              <span className="rounded-full bg-[#D95D39]/12 px-2.5 py-0.5 font-semibold text-[#D95D39]">
                ACT 02
              </span>
              <span className="inline-flex items-center gap-1 text-[#867C6E]">
                <Clock className="h-3 w-3" /> 08:59 AM
              </span>
              <span className="text-[#CEC3AE]">·</span>
              <span className="uppercase tracking-wider text-[#5F574C]">Hand the Keys to Your Agent</span>
            </div>
            <h3 className="mt-3 font-display text-2xl font-semibold text-[#1F1C18] sm:text-3xl">
              Bring the coding agent you already pay for—zero API keys pasted.
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[#5F574C]">
              Click <strong className="font-semibold text-[#1F1C18]">Connect AI Agent</strong>. Powered by T3 Code&apos;s provider auth engine, Frame Craft probes your local Claude Code, OpenAI Codex (ChatGPT PKCE OAuth), OpenCode, Cursor, or Antigravity session and wires the HyperFrames MCP skill automatically. Your agent immediately understands your timeline, aspect ratio, and curated 2D style presets.
            </p>
            <div className="mt-4">
              <button
                type="button"
                onClick={onOpenConnect}
                className="group inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#1F1C18] hover:text-[#D95D39] transition-colors cursor-pointer"
              >
                <span>Open Provider Auth Studio</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-xl border border-[#DFD7C7] bg-[#FCFBF8] p-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#EAE3D5] pb-2.5 font-mono text-[10px] uppercase tracking-wider text-[#867C6E]">
                <span>T3 Code Auth Bridge</span>
                <span className="text-[#3D7A6E]">MCP Auto-Wired</span>
              </div>
              <div className="mt-3 space-y-2">
                {[
                  { name: 'OpenAI Codex', detail: 'ChatGPT PKCE S256 · ~/.codex/config.toml', tone: 'bg-[#3D7A6E]' },
                  { name: 'Claude Code', detail: 'Local CLI Session · HyperFrames Skill', tone: 'bg-[#D95D39]' },
                  { name: 'Cursor & OpenCode', detail: 'One-click MCP Endpoint Binding', tone: 'bg-[#867C6E]' }
                ].map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#EAE3D5] bg-[#F3EFE6]/70 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${item.tone}`} />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[#1F1C18]">{item.name}</div>
                        <div className="truncate font-mono text-[10px] text-[#867C6E]">{item.detail}</div>
                      </div>
                    </div>
                    <Check className="h-3.5 w-3.5 shrink-0 text-[#3D7A6E]" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </motion.article>

        {/* ACT 03 */}
        <motion.article
          variants={STAGGER_ITEM}
          className="grid grid-cols-1 gap-6 rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6]/75 p-5 sm:p-7 lg:grid-cols-12 lg:items-center lg:gap-8"
        >
          <div className="lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11px]">
              <span className="rounded-full bg-[#D95D39]/12 px-2.5 py-0.5 font-semibold text-[#D95D39]">
                ACT 03
              </span>
              <span className="inline-flex items-center gap-1 text-[#867C6E]">
                <Clock className="h-3 w-3" /> 09:01 AM
              </span>
              <span className="text-[#CEC3AE]">·</span>
              <span className="uppercase tracking-wider text-[#5F574C]">Direct While Watching Live</span>
            </div>
            <h3 className="mt-3 font-display text-2xl font-semibold text-[#1F1C18] sm:text-3xl">
              Speak like a director. Catch every beat with zero-quota frame notes.
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[#5F574C]">
              You write your creative direction in the Agent Stream: <em>&ldquo;Open bold on Warm Porcelain, cut dead air on Track 1, and snap each title onto the drum hit.&rdquo;</em> Your agent streams batched HyperFrames HTML/CSS/SVG diffs onto the 60fps stage in real time. Notice a cut feeling 120ms slow? Hit <Kbd>C</Kbd> at that exact frame to drop a note—it piggybacks automatically onto the agent&apos;s next MCP response without wasting polling turns.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#5F574C]">
              <span>Play / Pause <Kbd>Space</Kbd></span>
              <span>Drop Frame Note <Kbd>C</Kbd></span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-xl border border-[#342E28] bg-[#1A1714] p-4 font-mono text-xs text-[#F3EFE6] shadow-md">
              <div className="flex items-center justify-between border-b border-[#2A241F] pb-2 text-[10px] text-[#8E8477]">
                <span className="inline-flex items-center gap-1.5 text-[#D97757]">
                  <MessageSquarePlus className="h-3 w-3" /> Piggybacked Frame Note
                </span>
                <span>@ 00:00:08:14</span>
              </div>
              <div className="mt-3 rounded-lg border border-[#5A3122] bg-[#2D1B14] px-3 py-2 text-[11px] text-[#F5DCD1]">
                &ldquo;Beat 2 arrives a hair late—tighten transition by 120ms and bump title spring.&rdquo;
              </div>
              <div className="mt-3 border-l border-[#342E28] pl-3 text-[10px] leading-5 text-[#9B9184]">
                <div className="text-[#D97762]">- startMs: 4620, easing: ease-out</div>
                <div className="text-[#68B8A4]">+ startMs: 4500, easing: spring(350, 30)</div>
                <div className="mt-1 text-[#8E8477]">↳ Attached to next MCP response · 0 extra turns</div>
              </div>
            </div>
          </div>
        </motion.article>

        {/* ACT 04 */}
        <motion.article
          variants={STAGGER_ITEM}
          className="grid grid-cols-1 gap-6 rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6]/75 p-5 sm:p-7 lg:grid-cols-12 lg:items-center lg:gap-8"
        >
          <div className="lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11px]">
              <span className="rounded-full bg-[#3D7A6E]/15 px-2.5 py-0.5 font-semibold text-[#2A5E54]">
                ACT 04
              </span>
              <span className="inline-flex items-center gap-1 text-[#867C6E]">
                <Clock className="h-3 w-3" /> 09:04 AM
              </span>
              <span className="text-[#CEC3AE]">·</span>
              <span className="uppercase tracking-wider text-[#5F574C]">Print the Master to Disk</span>
            </div>
            <h3 className="mt-3 font-display text-2xl font-semibold text-[#1F1C18] sm:text-3xl">
              Scrub the Dark Roast timeline, then render deterministic pixels locally.
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[#5F574C]">
              Once <code className="rounded bg-[#EAE3D5] px-1.5 py-0.5 font-mono text-xs text-[#1F1C18]">V1 · Footage</code>, <code className="rounded bg-[#EAE3D5] px-1.5 py-0.5 font-mono text-xs text-[#1F1C18]">T1 · Titles</code>, and <code className="rounded bg-[#EAE3D5] px-1.5 py-0.5 font-mono text-xs text-[#1F1C18]">A1 · Dialogue</code> lock cleanly on stage, click <strong className="font-semibold text-[#1F1C18]">Export</strong>. HyperFrames + local FFmpeg capture frame-accurate 1080p MP4, WebM, MOV, GIF, or PNG sequences right to your drive. Standup hasn&apos;t even started—and your video is already done.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button
                variant="accent"
                size="md"
                onClick={() => onNavigate('studio')}
                className="gap-2 font-semibold"
              >
                <Clapperboard className="h-4 w-4" />
                <span>Start Your First Cut</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="md" onClick={() => onNavigate('styles')}>
                Browse 2D Styles
              </Button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-xl border border-[#342E28] bg-[#1A1714] p-4 font-mono text-xs text-[#F3EFE6] shadow-md">
              <div className="flex items-center justify-between border-b border-[#2A241F] pb-2 text-[10px] text-[#8E8477]">
                <span className="inline-flex items-center gap-1.5 text-[#68B8A4]">
                  <Download className="h-3 w-3" /> Local HyperFrames Render
                </span>
                <span>1920×1080 · 30fps</span>
              </div>
              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#FAF7F2]">launch_cut_master.mp4</span>
                  <span className="text-[#68B8A4]">100% · 900/900f</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#2B2621]">
                  <div className="h-full w-full rounded-full bg-gradient-to-r from-[#D95D39] to-[#68B8A4]" />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] text-[#8E8477]">
                  <span>H.264 CRF 16 · AAC 192k</span>
                  <span className="text-[#DFD7C7]">Saved to local disk</span>
                </div>
              </div>
            </div>
          </div>
        </motion.article>
      </motion.div>

      {/* Local Guarantee Strip */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...QUINTIC_REVEAL, delay: 0.25 }}
        className="mt-10 flex flex-col items-start justify-between gap-5 rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6] p-5 sm:flex-row sm:items-center sm:p-8"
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
  );
}

export function LandingPage({
  onNavigate,
  onOpenConnect
}: {
  onNavigate: (page: PageRoute) => void;
  onOpenConnect: () => void;
}) {
  const [playheadPct, setPlayheadPct] = useState(18);
  const [playing, setPlaying] = useState(true);
  const showcaseRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: showcaseRef,
    offset: ['start end', 'end start']
  });
  const showcaseY = useTransform(scrollYProgress, [0, 1], [14, -18]);
  const showcaseScale = useTransform(scrollYProgress, [0, 0.35, 1], [0.988, 1, 0.992]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setPlayheadPct((p) => (p >= 96 ? 4 : +(p + 0.4).toFixed(2)));
    }, 55);
    return () => clearInterval(id);
  }, [playing]);

  const sceneIdx = playheadPct < 36 ? 0 : playheadPct < 69 ? 1 : 2;
  const activeDemo = DEMO_SCENES[sceneIdx]!;

  return (
    <SmoothScroll>
      <div className="min-h-screen w-full overflow-x-clip bg-[#FAF7F2] text-[#1F1C18]">
        {/* Elevated Editorial Hero */}
        <SpotlightSurface className="border-b border-[#DFD7C7]">
          <section className="mx-auto max-w-6xl px-4 pt-10 pb-16 sm:px-6 sm:pt-16 sm:pb-24">
            <div className="mx-auto max-w-4xl text-center">
              {/* Live Status Pill */}
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={QUINTIC_REVEAL}
                className="inline-flex max-w-full flex-wrap items-center justify-center gap-2 rounded-full border border-[#DFD7C7] bg-[#F3EFE6]/90 px-3.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#5F574C] shadow-xs sm:text-[11px]"
              >
                <span className="h-2 w-2 rounded-full bg-[#3D7A6E] animate-pulse" />
                <span>Local-First HyperFrames 60fps</span>
                <span className="hidden text-[#CEC3AE] sm:inline">·</span>
                <span className="text-[#D95D39]">Zero API Keys</span>
              </motion.div>

              {/* Editorial Two-Tone Headline */}
              <div className="mt-6">
                <BlurIn
                  word="Direct Video"
                  className="text-4xl font-semibold tracking-tight text-[#1F1C18] sm:text-6xl lg:text-[74px]"
                />
                <motion.div
                  initial={{ opacity: 0, y: 12, filter: 'blur(6px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  transition={{ ...QUINTIC_REVEAL, delay: 0.1 }}
                  className="font-display text-4xl font-semibold italic tracking-tight text-[#D95D39] sm:text-6xl lg:text-[74px]"
                >
                  Like Code.
                </motion.div>
              </div>

              <motion.p
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...QUINTIC_REVEAL, delay: 0.16 }}
                className="mx-auto mt-5 max-w-2xl text-sm leading-relaxed text-[#5F574C] sm:text-base lg:text-lg"
              >
                Turn your coding agent into a 60fps motion director. Bind Claude Code, OpenAI Codex, OpenCode, Cursor, or Antigravity straight to a live HyperFrames cinema stage and multi-track Dark Roast timeline—rendered deterministically on your own disk.
              </motion.p>

              {/* Primary CTA Row */}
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
                    className="gap-2 px-7 font-semibold shadow-sm"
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
                    className="gap-2 bg-[#FCFBF8]"
                  >
                    <Plug className="h-4 w-4 text-[#D95D39]" />
                    <span>Connect AI Agent</span>
                  </Button>
                </motion.div>
                <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} transition={SPRING_SNAPPY}>
                  <Button
                    variant="ghost"
                    size="lg"
                    onClick={() => onNavigate('how-to-use')}
                    className="gap-1.5 text-[#5F574C] hover:text-[#1F1C18]"
                  >
                    <Sparkles className="h-4 w-4 text-[#3D7A6E]" />
                    <span>Read the 4-Act Story</span>
                  </Button>
                </motion.div>
              </motion.div>

              {/* Supported Local Agents Ribbon */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.5, delay: 0.3 }}
                className="mt-7 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 font-mono text-[11px] text-[#867C6E]"
              >
                <span className="uppercase tracking-widest text-[#A69C8E]">Works natively with</span>
                {SUPPORTED_AGENTS.map((agent) => (
                  <span
                    key={agent}
                    className="rounded-md border border-[#E5DEC9] bg-[#F3EFE6]/80 px-2.5 py-0.5 text-[#5F574C]"
                  >
                    {agent}
                  </span>
                ))}
              </motion.div>
            </div>

            {/* Interactive Director's Prompt Switcher */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...QUINTIC_REVEAL, delay: 0.28 }}
              className="mx-auto mt-10 flex max-w-3xl flex-wrap items-center justify-center gap-2 sm:mt-12"
            >
              {DEMO_SCENES.map((scene, idx) => {
                const active = sceneIdx === idx;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => setPlayheadPct(scene.jumpPct)}
                    className={`relative rounded-full px-3.5 py-1.5 font-mono text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'text-[#FAF7F2]'
                        : 'border border-[#DFD7C7] bg-[#F3EFE6]/80 text-[#5F574C] hover:text-[#1F1C18]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="hero-prompt-pill"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-full bg-[#211D19] shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{scene.shortTab}</span>
                  </button>
                );
              })}
            </motion.div>

            {/* Scroll-Linked Live Interactive Dark Roast NLE Showcase */}
            <motion.div
              ref={showcaseRef}
              style={{ y: showcaseY, scale: showcaseScale }}
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...QUINTIC_REVEAL, delay: 0.3 }}
              className="mt-4 overflow-hidden rounded-2xl border border-[#342E28] bg-[#1A1714] text-[#F3EFE6] shadow-[0_28px_80px_rgba(31,28,24,0.22)]"
            >
              {/* Top Window Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2823] bg-[#221E1A] px-3.5 py-2.5 font-mono text-[11px] sm:px-4">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#D95D39]/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#D99B4E]/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#3D7A6E]/80" />
                  </div>
                  <span className="truncate text-[#8E8477]">launch_cut_v3.fcraft</span>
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
                    <span className="shrink-0 text-[#68B8A4]">● 60.0 fps locked</span>
                  </div>

                  <div className="flex items-stretch gap-3">
                    <div className="relative flex h-52 flex-1 items-center justify-center overflow-hidden rounded-xl border border-[#2C2722] bg-[#14110E] sm:h-68">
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
                          <div className="mt-2 font-mono text-[9px] tracking-[0.18em] text-[#8E8477]">
                            {activeDemo.subtitle}
                          </div>
                        </motion.div>
                      </AnimatePresence>
                    </div>

                    {/* Mini Live Stereo VU Meter */}
                    <div
                      aria-hidden="true"
                      className="hidden w-3.5 shrink-0 items-end justify-center gap-[2px] rounded-md border border-[#2C2722] bg-[#14110E] p-1 sm:flex"
                    >
                      <div
                        className="w-1 rounded-full bg-gradient-to-t from-[#3D7A6E] via-[#68B8A4] to-[#D97757] transition-all duration-150"
                        style={{ height: `${38 + (Math.round(playheadPct * 3) % 52)}%` }}
                      />
                      <div
                        className="w-1 rounded-full bg-gradient-to-t from-[#3D7A6E] via-[#68B8A4] to-[#D97757] transition-all duration-150"
                        style={{ height: `${30 + (Math.round(playheadPct * 5) % 58)}%` }}
                      />
                    </div>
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
                      DIRECTOR PROMPT
                    </div>
                    <AnimatePresence mode="wait">
                      <motion.p
                        key={activeDemo.id + '-prompt'}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2 }}
                        className="mt-1 text-xs leading-relaxed text-[#FAF7F2]"
                      >
                        {activeDemo.prompt}
                      </motion.p>
                    </AnimatePresence>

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

        {/* Storytelling 4-Act Walkthrough */}
        <StoryWalkthrough onNavigate={onNavigate} onOpenConnect={onOpenConnect} />

        {/* Clean Editorial Footer */}
        <footer className="border-t border-[#DFD7C7] bg-[#F3EFE6]/60">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-7 text-xs text-[#5F574C] sm:flex-row sm:items-center sm:px-6">
            <div className="flex items-center gap-2.5">
              <BrandLogo size="sm" />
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
      body: 'Frame Craft never asks for LLM or TTS API keys. Your connected coding agent supplies reasoning and optional voiceover through its own local CLI or PKCE OAuth session.'
    },
    {
      num: '02',
      eyebrow: 'HyperFrames Engine',
      title: 'Deterministic 60fps Stage & Export',
      body: 'Every scene compiles into deterministic HyperFrames HTML/CSS/SVG. Preview natively in the cinema stage at zero render cost, then render 1080p MP4, WebM, MOV, GIF, or PNG locally.'
    },
    {
      num: '03',
      eyebrow: 'Local Folders & Delivery',
      title: 'Browse Local Assets & Save MP4s Locally',
      body: 'Connect any local folders to a project so your coding agent can inspect your real logos, images, copy, and footage via MCP. When ready, HyperFrames renders crisp MP4 videos straight into your chosen local Videos folder and accounts for every created video.'
    },
    {
      num: '04',
      eyebrow: 'Honest Diagnostics',
      title: 'Transparent Voiceover & Quota States',
      body: 'Agents with TTS attach voice tracks to A1 via add_voiceover. Otherwise Frame Craft generates clean timed captions with an explicit notice and surfaces any provider quota reset times.'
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
              Frame Craft owns the local SQLite project store, deterministic command bus, live 60fps cinema stage, and HyperFrames render engine—while your coding agent owns planning, copy, motion curves, and edits.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button variant="accent" onClick={() => onNavigate('how-to-use')} className="gap-2">
                <span>Read the 4-Act Story</span>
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
  return (
    <SmoothScroll>
      <div className="min-h-screen w-full overflow-x-clip bg-[#FAF7F2] text-[#1F1C18]">
        <StoryWalkthrough
          onNavigate={onNavigate}
          onOpenConnect={onOpenConnect}
          compactHeader
        />
      </div>
    </SmoothScroll>
  );
}

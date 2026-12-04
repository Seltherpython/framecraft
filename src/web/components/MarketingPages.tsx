"use client";

import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Cpu,
  Film,
  Layers,
  Lock,
  Plug,
  ShieldCheck,
  Terminal
} from 'lucide-react';
import {
  BlurIn,
  Kbd,
  QUINTIC_REVEAL,
  SpotlightSurface,
  SurfaceCard
} from './Primitives';
import { Badge, Button } from './ui';
import { SmoothScroll } from './SmoothScroll';

export type PageRoute = 'studio' | 'landing' | 'info' | 'how-to-use' | 'styles';

function formatDemoTimecode(percent: number): string {
  const totalFrames = Math.round((percent / 100) * 30 * 140); // up to 00:02:20:00
  const frames = totalFrames % 30;
  const totalSec = Math.floor(totalFrames / 30);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `00:${pad(mins)}:${pad(secs)}:${pad(frames)}`;
}

export function LandingPage({
  onNavigate,
  onOpenConnect
}: {
  onNavigate: (page: PageRoute) => void;
  onOpenConnect: () => void;
}) {
  const [playheadPct, setPlayheadPct] = useState(60);

  return (
    <SmoothScroll>
      <div className="min-h-screen w-full bg-[#FAF7F2] text-[#1F1C18]">
        {/* Hero with Warm Porcelain Editorial Paper & Contrasting Dark Roast NLE Dock */}
        <SpotlightSurface className="border-b border-[#DFD7C7]">
          <section className="mx-auto flex min-h-[84vh] max-w-5xl flex-col items-center justify-center px-6 py-20 text-center">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={QUINTIC_REVEAL}
              className="mb-7 flex flex-wrap items-center justify-center gap-2.5"
            >
              <Badge tone="neutral" className="px-3 py-1 text-[11px] font-bold text-[#1F1C18]">
                STUDIO 01
              </Badge>
              <Badge tone="accent" className="gap-2 px-3.5 py-1 text-[11px]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#D95D39] animate-pulse" />
                Local-First · Zero API Keys · Open Source
              </Badge>
            </motion.div>

            <BlurIn
              word="Direct Video Like Code."
              className="mb-5 max-w-4xl text-5xl font-extrabold tracking-tight text-[#1F1C18] sm:text-7xl"
            />

            <p className="mb-9 max-w-2xl text-base font-normal leading-relaxed text-[#5F574C]">
              framecraft binds your local coding agent account to a 60fps browser composition stage and local render engine. Inspect reasoning and scene HTML live, drop time-stamped notes, and export MP4, WebM, MOV, GIF, or PNG sequences on your own disk.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                variant="accent"
                size="lg"
                onClick={() => onNavigate('studio')}
                className="gap-2 px-7 font-semibold"
              >
                <span>Open Studio</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="lg"
                onClick={onOpenConnect}
                className="gap-2"
              >
                <Plug className="h-4 w-4 text-[#D95D39]" />
                <span>Connect Agent Account</span>
              </Button>
            </div>

            {/* Signature Editorial Paper + Dark Roast NLE Dock Showcase */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...QUINTIC_REVEAL, delay: 0.14 }}
              className="mt-14 w-full max-w-4xl overflow-hidden rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6] text-left shadow-[0_14px_40px_rgba(31,28,24,0.08)]"
            >
              {/* Editorial Paper Top Strip */}
              <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 sm:px-7">
                <div>
                  <h2 className="font-display text-2xl font-extrabold tracking-tight text-[#1F1C18]">
                    Deterministic 2D Stage.
                  </h2>
                  <p className="mt-0.5 text-sm text-[#5F574C]">
                    Headless Claude Code &amp; Codex bridge · 60fps live canvas
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="rounded-full border border-[#DFD7C7] bg-[#EAE3D5] px-3.5 py-1.5 font-mono text-xs font-medium text-[#5F574C]">
                    842k / 1M
                  </span>
                  <Button
                    variant="accent"
                    size="md"
                    onClick={() => onNavigate('studio')}
                    className="font-semibold"
                  >
                    Launch Studio
                  </Button>
                </div>
              </div>

              {/* Contrasting Dark Roast NLE Dock */}
              <div
                className="bg-nle-grid relative border-t border-[#3A332C] bg-[#211D19] px-5 py-4 text-[#F3EFE6] sm:px-6"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const pct = Math.max(8, Math.min(92, ((e.clientX - rect.left) / rect.width) * 100));
                  setPlayheadPct(Math.round(pct));
                }}
              >
                <div className="flex items-center gap-4">
                  <span className="shrink-0 font-mono text-xs font-medium tracking-wider text-[#A69C8E]">
                    {formatDemoTimecode(playheadPct)}
                  </span>

                  {/* Clip Track */}
                  <div className="relative flex h-11 flex-1 items-center overflow-hidden rounded-xl border border-[#3A332C] bg-[#2B2621] px-4 cursor-ew-resize">
                    <span className="truncate font-mono text-xs font-medium text-[#F3EFE6]">
                      title_01 <span className="text-[#D95D39]">·</span> spring(350, 30)
                    </span>
                    <span className="ml-auto hidden font-mono text-[10px] text-[#A69C8E] sm:inline">
                      60 FPS · 1920×1080
                    </span>

                    {/* Burnt Persimmon Playhead */}
                    <div
                      className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#D95D39] shadow-[0_0_10px_rgba(217,93,57,0.75)] transition-all duration-150"
                      style={{ left: `${playheadPct}%` }}
                    >
                      <div className="absolute -top-0.5 -left-[4px] h-2 w-2.5 rounded-b-sm bg-[#D95D39]" />
                    </div>
                  </div>

                  {/* Keyframe Diamonds (Pine Teal + Burnt Persimmon) */}
                  <div className="flex shrink-0 items-center gap-2.5 pr-1">
                    <span
                      title="Ease-in keyframe"
                      className="inline-block h-2.5 w-2.5 rotate-45 rounded-[1px] bg-[#3D7A6E]"
                    />
                    <span
                      title="Active spring keyframe"
                      className="inline-block h-2.5 w-2.5 rotate-45 rounded-[1px] bg-[#D95D39] shadow-[0_0_8px_rgba(217,93,57,0.55)]"
                    />
                  </div>
                </div>
              </div>
            </motion.div>
          </section>
        </SpotlightSurface>

        {/* High-Density Asymmetric Bento Grid */}
        <section className="mx-auto max-w-6xl px-6 py-24">
          <div className="mb-12">
            <p className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#867C6E]">
              System Architecture
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#1F1C18] sm:text-5xl">
              Engineered for Low Quota and Local Execution.
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Card 1: 2-col with dark-roast mini-terminal */}
            <SurfaceCard onClick={onOpenConnect} className="flex flex-col justify-between p-7 md:col-span-2">
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#867C6E]">
                    MCP Transport
                  </span>
                  <Badge tone="emerald" className="gap-1.5 font-mono text-[11px]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#3D7A6E] animate-pulse" />
                    127.0.0.1:4321/mcp
                  </Badge>
                </div>
                <h3 className="font-display text-2xl font-bold text-[#1F1C18]">
                  Account-Native Agent Connect
                </h3>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#5F574C]">
                  Link Antigravity, Claude Code, Codex, OpenCode, Cursor, or Arena via your local CLI session. Pick models directly inside the studio without pasting API keys.
                </p>
              </div>
              <div className="mt-6 rounded-xl border border-[#3A332C] bg-[#211D19] p-4 font-mono text-xs text-[#F3EFE6]">
                <div className="flex items-center gap-2 text-[#A69C8E]">
                  <Terminal className="h-3.5 w-3.5 text-[#D95D39]" /> local shell
                </div>
                <div className="mt-2 font-semibold text-[#FAF7F2]">
                  <span className="text-[#D95D39]">$</span> npx @framecraft/cli start
                </div>
                <div className="mt-1 text-[#A69C8E]">
                  <span className="text-[#3D7A6E]">$</span> npx @framecraft/cli install-skill --agent claude
                </div>
              </div>
            </SurfaceCard>

            {/* Card 2: 1-col with physical Kbd shortcuts */}
            <SurfaceCard onClick={() => onNavigate('studio')} className="flex flex-col justify-between p-7 md:col-span-1">
              <div>
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#867C6E]">
                  Zero-Polling Notes
                </span>
                <h3 className="mt-3 font-display text-2xl font-bold text-[#1F1C18]">
                  Live Note Piggybacking
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#5F574C]">
                  Drop a time-stamped note while the agent works. Notes ride back automatically on the next tool response.
                </p>
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-[#DFD7C7] pt-4 text-xs text-[#5F574C]">
                <span>Focus note:</span> <Kbd>C</Kbd>
                <span className="ml-2">Play/Pause:</span> <Kbd>Space</Kbd>
              </div>
            </SurfaceCard>

            {/* Card 3: 1-col Zero-compute preview */}
            <SurfaceCard onClick={() => onNavigate('info')} className="flex flex-col justify-between p-7 md:col-span-1">
              <div>
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#867C6E]">
                  Render Pipeline
                </span>
                <h3 className="mt-3 font-display text-2xl font-bold text-[#1F1C18]">
                  Zero-Compute 60fps Preview
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#5F574C]">
                  Compositions run natively in a scaled browser iframe during editing. Headless capture and local rendering run only on Export.
                </p>
              </div>
              <div className="mt-6 flex items-center justify-between border-t border-[#DFD7C7] pt-4 font-mono text-[11px] text-[#5F574C]">
                <span className="font-semibold text-[#1F1C18]">MP4 · WEBM · MOV · GIF · PNG</span>
                <Cpu className="h-3.5 w-3.5 text-[#D95D39]" />
              </div>
            </SurfaceCard>

            {/* Card 4: 2-col Dual-UI stream */}
            <SurfaceCard onClick={() => onNavigate('how-to-use')} className="flex flex-col justify-between p-7 md:col-span-2">
              <div>
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#867C6E]">
                  Dual-UI Observability
                </span>
                <h3 className="mt-3 font-display text-2xl font-bold text-[#1F1C18]">
                  Live Thinking &amp; Scene Code Stream
                </h3>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#5F574C]">
                  Every batch scene write mirrors the agent&apos;s reasoning and HTML/CSS inside the studio feed while printing concurrently in the agent&apos;s own chat output.
                </p>
              </div>
              <div className="mt-6 grid grid-cols-1 gap-2 font-mono text-[11px] sm:grid-cols-3">
                <div className="rounded-xl border border-[#DFD7C7] bg-[#EAE3D5] px-3 py-2 text-[#1F1C18]">
                  <span className="font-bold text-[#D95D39]">01</span> upsert_scenes
                </div>
                <div className="rounded-xl border border-[#DFD7C7] bg-[#EAE3D5] px-3 py-2 text-[#1F1C18]">
                  <span className="font-bold text-[#D95D39]">02</span> stream_activity
                </div>
                <div className="rounded-xl border border-[#DFD7C7] bg-[#EAE3D5] px-3 py-2 text-[#1F1C18]">
                  <span className="font-bold text-[#D95D39]">03</span> export_video
                </div>
              </div>
            </SurfaceCard>
          </div>
        </section>

        {/* Plain-Language Privacy Note */}
        <section className="mx-auto max-w-6xl px-6 pb-24">
          <SurfaceCard className="p-8">
            <div className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#D95D39]">
              <ShieldCheck className="h-4 w-4" /> Plain-Language Privacy Note
            </div>
            <p className="max-w-3xl text-sm leading-relaxed text-[#5F574C]">
              framecraft has no accounts, no telemetry, no API keys, and no cloud uploads. Projects, uploaded clips, voiceovers, and exported videos remain on your local disk. Any model or TTS provider connected through your coding agent is governed by your agent&apos;s own terms.
            </p>
          </SurfaceCard>
        </section>
      </div>
    </SmoothScroll>
  );
}

export function InfoPage({ onNavigate }: { onNavigate: (page: PageRoute) => void }) {
  const specs = [
    {
      icon: Lock,
      eyebrow: 'Security',
      title: '100% Local & Zero Keys',
      body: 'framecraft never asks for, reads, or stores LLM or TTS API keys. Your connected coding agent supplies all reasoning and optional voiceover.'
    },
    {
      icon: Film,
      eyebrow: 'Output',
      title: 'Multi-Format Local Export',
      body: 'Export 2D compositions up to 1080p in 16:9, 9:16, or 1:1 as MP4, WebM, MOV, GIF, or PNG image sequences via the local render engine.'
    },
    {
      icon: Layers,
      eyebrow: 'Workflows',
      title: 'Create & Edit Modes',
      body: 'Create mode accepts optional media uploads; Edit mode and Product Demos require source footage so your agent edits real clips.'
    },
    {
      icon: ShieldCheck,
      eyebrow: 'Transparency',
      title: 'Honest Voice & Error States',
      body: 'Agents with TTS attach audio via add_voiceover. Otherwise framecraft renders crisp captions with a visible notice. Quota limits surface with reset info.'
    }
  ];

  return (
    <SmoothScroll>
      <div className="mx-auto max-w-5xl px-6 py-16">
        <p className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#867C6E]">
          Architecture &amp; Specification
        </p>
        <h1 className="font-display text-4xl font-bold tracking-tight text-[#1F1C18] sm:text-6xl">About framecraft</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#5F574C]">
          framecraft separates video engineering from AI reasoning: framecraft owns the local SQLite store, deterministic command bus, live 60fps preview, and local render engine — while your coding agent owns planning, copy, motion design, and voiceover.
        </p>

        <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-2">
          {specs.map((s) => (
            <SurfaceCard key={s.title} className="p-6">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#867C6E]">{s.eyebrow}</span>
                <s.icon className="h-4 w-4 text-[#D95D39]" />
              </div>
              <h3 className="font-display text-xl font-bold text-[#1F1C18]">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5F574C]">{s.body}</p>
            </SurfaceCard>
          ))}
        </div>

        <div className="mt-10 flex gap-3">
          <Button
            variant="accent"
            onClick={() => onNavigate('how-to-use')}
            className="gap-2"
          >
            <span>Read How to Use</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            onClick={() => onNavigate('studio')}
          >
            Open Studio
          </Button>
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
      title: 'Start framecraft locally',
      body: 'Boot the local server on 127.0.0.1 with zero cloud sign-up.',
      cmd: 'npx @framecraft/cli start'
    },
    {
      num: '02',
      title: 'Connect your agent account & pick a model',
      body: 'Open Connect Agent in the top bar, pick your installed agent CLI (Antigravity, Claude Code, Codex, OpenCode, Cursor, or Arena via tunnel), and choose your model.',
      cmd: 'npx @framecraft/cli install-skill --agent antigravity'
    },
    {
      num: '03',
      title: 'Direct scenes and monitor live',
      body: 'Your agent batches scene updates via upsert_scenes while mirroring reasoning and HTML/CSS in the Agent Stream panel.'
    },
    {
      num: '04',
      title: 'Drop time-stamped notes while working',
      body: 'Press C anytime to send a note. Notes piggyback onto the agent’s next tool response automatically.'
    },
    {
      num: '05',
      title: 'Export locally',
      body: 'Click Export to render MP4, WebM, MOV, GIF, or PNG sequences on your machine.'
    }
  ];

  return (
    <SmoothScroll>
      <div className="mx-auto max-w-4xl px-6 py-16">
        <p className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#867C6E]">
          Quickstart Guide
        </p>
        <h1 className="font-display text-4xl font-bold tracking-tight text-[#1F1C18] sm:text-6xl">How to Use framecraft</h1>
        <p className="mt-4 text-base text-[#5F574C]">
          Five steps from local boot to rendered 2D video — driven by your own coding agent.
        </p>

        <div className="mt-10 flex flex-col gap-4">
          {steps.map((s) => (
            <SurfaceCard key={s.num} className="p-6">
              <div className="flex items-start gap-4">
                <span className="font-mono text-sm font-bold text-[#D95D39]">{s.num}</span>
                <div className="flex-1">
                  <h3 className="font-display text-xl font-bold text-[#1F1C18]">{s.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#5F574C]">{s.body}</p>
                  {s.cmd && (
                    <div className="mt-3 inline-flex items-center gap-2 rounded-xl border border-[#3A332C] bg-[#211D19] px-3.5 py-2 font-mono text-xs font-medium text-[#FAF7F2]">
                      <Terminal className="h-3.5 w-3.5 text-[#D95D39]" /> {s.cmd}
                    </div>
                  )}
                </div>
              </div>
            </SurfaceCard>
          ))}
        </div>

        <div className="mt-10 flex gap-3">
          <Button
            variant="accent"
            onClick={onOpenConnect}
            className="gap-2"
          >
            <Plug className="h-4 w-4" />
            <span>Connect Agent Now</span>
          </Button>
          <Button
            variant="outline"
            onClick={() => onNavigate('studio')}
          >
            Go to Studio
          </Button>
        </div>
      </div>
    </SmoothScroll>
  );
}

"use client";

import React from 'react';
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

export function LandingPage({
  onNavigate,
  onOpenConnect
}: {
  onNavigate: (page: PageRoute) => void;
  onOpenConnect: () => void;
}) {
  return (
    <SmoothScroll>
      <div className="min-h-screen w-full bg-[#FAF8F5] text-zinc-900">
        {/* Hero with Hardware-Accelerated Spotlight Micro-Grid */}
        <SpotlightSurface className="border-b border-stone-200/90">
          <section className="mx-auto flex min-h-[82vh] max-w-5xl flex-col items-center justify-center px-6 py-24 text-center">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={QUINTIC_REVEAL}
              className="mb-8"
            >
              <Badge tone="emerald" className="gap-2 px-3.5 py-1 text-xs">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" />
                Local-First · Zero API Keys · Open Source
              </Badge>
            </motion.div>

            <BlurIn
              word="Deterministic 2D Video Driven by Your Coding Agent."
              className="mb-6 max-w-4xl text-5xl font-extrabold tracking-tight text-zinc-900 sm:text-7xl"
            />

            <p className="mb-10 max-w-2xl text-base font-normal leading-relaxed text-stone-600">
              framecraft binds your local coding agent account to a 60fps browser composition stage and local render engine. Inspect reasoning and scene HTML live, drop time-stamped notes, and export MP4, WebM, MOV, GIF, or PNG sequences on your own disk.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                variant="primary"
                size="lg"
                onClick={() => onNavigate('studio')}
                className="gap-2 shadow-sm"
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
                <Plug className="h-4 w-4 text-emerald-600" />
                <span>Connect Agent Account</span>
              </Button>
            </div>
          </section>
        </SpotlightSurface>

        {/* High-Density Asymmetric Bento Grid */}
        <section className="mx-auto max-w-6xl px-6 py-24">
          <div className="mb-12">
            <p className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              System Architecture
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-zinc-900 sm:text-5xl">
              Engineered for Low Quota and Local Execution.
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Card 1: 2-col with embedded mini-terminal */}
            <SurfaceCard onClick={onOpenConnect} className="flex flex-col justify-between p-7 md:col-span-2">
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                    MCP Transport
                  </span>
                  <Badge tone="emerald" className="gap-1.5 font-mono text-[11px]">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" />
                    127.0.0.1:4321/mcp
                  </Badge>
                </div>
                <h3 className="font-display text-2xl font-bold text-zinc-900">
                  Account-Native Agent Connect
                </h3>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-stone-600">
                  Link Antigravity, Claude Code, Codex, OpenCode, Cursor, or Arena via your local CLI session. Pick models directly inside the studio without pasting API keys.
                </p>
              </div>
              <div className="mt-6 rounded-xl border border-stone-200/90 bg-[#F3F0EA] p-4 font-mono text-xs text-stone-800">
                <div className="flex items-center gap-2 text-stone-500">
                  <Terminal className="h-3.5 w-3.5" /> local shell
                </div>
                <div className="mt-2 font-semibold text-emerald-700">$ npx @framecraft/cli start</div>
                <div className="mt-1 text-stone-600">$ npx @framecraft/cli install-skill --agent antigravity</div>
              </div>
            </SurfaceCard>

            {/* Card 2: 1-col with physical Kbd shortcuts */}
            <SurfaceCard onClick={() => onNavigate('studio')} className="flex flex-col justify-between p-7 md:col-span-1">
              <div>
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  Zero-Polling Notes
                </span>
                <h3 className="mt-3 font-display text-2xl font-bold text-zinc-900">
                  Live Note Piggybacking
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-stone-600">
                  Drop a time-stamped note while the agent works. Notes ride back automatically on the next tool response.
                </p>
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-stone-200/90 pt-4 text-xs text-stone-600">
                <span>Focus note:</span> <Kbd>C</Kbd>
                <span className="ml-2">Play/Pause:</span> <Kbd>Space</Kbd>
              </div>
            </SurfaceCard>

            {/* Card 3: 1-col Zero-compute preview */}
            <SurfaceCard onClick={() => onNavigate('info')} className="flex flex-col justify-between p-7 md:col-span-1">
              <div>
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  Render Pipeline
                </span>
                <h3 className="mt-3 font-display text-2xl font-bold text-zinc-900">
                  Zero-Compute 60fps Preview
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-stone-600">
                  Compositions run natively in a scaled browser iframe during editing. Headless capture and local rendering run only on Export.
                </p>
              </div>
              <div className="mt-6 flex items-center justify-between border-t border-stone-200/90 pt-4 font-mono text-[11px] text-stone-600">
                <span className="font-semibold">MP4 · WEBM · MOV · GIF · PNG</span>
                <Cpu className="h-3.5 w-3.5 text-emerald-600" />
              </div>
            </SurfaceCard>

            {/* Card 4: 2-col Dual-UI stream */}
            <SurfaceCard onClick={() => onNavigate('how-to-use')} className="flex flex-col justify-between p-7 md:col-span-2">
              <div>
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  Dual-UI Observability
                </span>
                <h3 className="mt-3 font-display text-2xl font-bold text-zinc-900">
                  Live Thinking &amp; Scene Code Stream
                </h3>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-stone-600">
                  Every batch scene write mirrors the agent&apos;s reasoning and HTML/CSS inside the studio feed while printing concurrently in the agent&apos;s own chat output.
                </p>
              </div>
              <div className="mt-6 grid grid-cols-3 gap-2 font-mono text-[11px]">
                <div className="rounded-xl border border-stone-200/90 bg-[#F3F0EA] px-3 py-2 text-stone-800">
                  <span className="font-bold text-emerald-700">01</span> upsert_scenes
                </div>
                <div className="rounded-xl border border-stone-200/90 bg-[#F3F0EA] px-3 py-2 text-stone-800">
                  <span className="font-bold text-emerald-700">02</span> stream_activity
                </div>
                <div className="rounded-xl border border-stone-200/90 bg-[#F3F0EA] px-3 py-2 text-stone-800">
                  <span className="font-bold text-emerald-700">03</span> export_video
                </div>
              </div>
            </SurfaceCard>
          </div>
        </section>

        {/* Plain-Language Privacy Note */}
        <section className="mx-auto max-w-6xl px-6 pb-24">
          <SurfaceCard className="p-8">
            <div className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
              <ShieldCheck className="h-4 w-4" /> Plain-Language Privacy Note
            </div>
            <p className="max-w-3xl text-sm leading-relaxed text-stone-600">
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
        <p className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-500">
          Architecture &amp; Specification
        </p>
        <h1 className="font-display text-4xl font-bold tracking-tight text-zinc-900 sm:text-6xl">About framecraft</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-stone-600">
          framecraft separates video engineering from AI reasoning: framecraft owns the local SQLite store, deterministic command bus, live 60fps preview, and local render engine — while your coding agent owns planning, copy, motion design, and voiceover.
        </p>

        <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-2">
          {specs.map((s) => (
            <SurfaceCard key={s.title} className="p-6">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-500">{s.eyebrow}</span>
                <s.icon className="h-4 w-4 text-emerald-600" />
              </div>
              <h3 className="font-display text-xl font-bold text-zinc-900">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-stone-600">{s.body}</p>
            </SurfaceCard>
          ))}
        </div>

        <div className="mt-10 flex gap-3">
          <Button
            variant="primary"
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
        <p className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-500">
          Quickstart Guide
        </p>
        <h1 className="font-display text-4xl font-bold tracking-tight text-zinc-900 sm:text-6xl">How to Use framecraft</h1>
        <p className="mt-4 text-base text-stone-600">
          Five steps from local boot to rendered 2D video — driven by your own coding agent.
        </p>

        <div className="mt-10 flex flex-col gap-4">
          {steps.map((s) => (
            <SurfaceCard key={s.num} className="p-6">
              <div className="flex items-start gap-4">
                <span className="font-mono text-sm font-bold text-emerald-700">{s.num}</span>
                <div className="flex-1">
                  <h3 className="font-display text-xl font-bold text-zinc-900">{s.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-stone-600">{s.body}</p>
                  {s.cmd && (
                    <div className="mt-3 inline-flex items-center gap-2 rounded-xl border border-stone-200/90 bg-[#F3F0EA] px-3 py-2 font-mono text-xs font-semibold text-emerald-800">
                      <Terminal className="h-3.5 w-3.5" /> {s.cmd}
                    </div>
                  )}
                </div>
              </div>
            </SurfaceCard>
          ))}
        </div>

        <div className="mt-10 flex gap-3">
          <Button
            variant="primary"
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

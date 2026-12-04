"use client";

import React, { useRef, useState } from 'react';
import { motion } from 'motion/react';
import { cn } from '../lib/cn';

export const SPRING_TRANSITION = {
  type: 'spring' as const,
  stiffness: 240,
  damping: 22
};

export const QUINTIC_REVEAL = {
  duration: 0.6,
  ease: [0.16, 1, 0.3, 1] as const
};

export function MicroNoiseOverlay() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-50 opacity-[0.025] mix-blend-multiply"
      aria-hidden="true"
      style={{
        backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`
      }}
    />
  );
}

export function TopEdgeHighlight() {
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#FAF7F2] to-transparent"
      aria-hidden="true"
    />
  );
}

export function SurfaceCard({
  children,
  className,
  onClick
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <motion.div
      whileHover={onClick ? { y: -2 } : undefined}
      transition={SPRING_TRANSITION}
      onClick={onClick}
      className={cn(
        'relative overflow-hidden rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6] shadow-[0_1px_3px_rgba(31,28,24,0.05)] transition-colors hover:border-[#CEC3AE]',
        onClick && 'cursor-pointer',
        className
      )}
    >
      <TopEdgeHighlight />
      {children}
    </motion.div>
  );
}

export function SpotlightSurface({
  children,
  className
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ x: -999, y: -999 });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setPos({ x: -999, y: -999 })}
      className={cn('relative overflow-hidden bg-[#FAF7F2]', className)}
    >
      <div
        className="pointer-events-none absolute inset-0"
        aria-hidden="true"
        style={{
          backgroundImage: 'radial-gradient(rgba(31, 28, 24, 0.11) 1px, transparent 1px)',
          backgroundSize: '24px 24px'
        }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        aria-hidden="true"
        style={{
          background: `radial-gradient(620px circle at ${pos.x}px ${pos.y}px, rgba(217,93,57,0.08), transparent 48%)`
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex items-center rounded-md border border-[#CEC3AE] bg-[#FCFBF8] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#1F1C18] shadow-[0_1px_0_rgba(31,28,24,0.09)]">
      {children}
    </kbd>
  );
}

export function BlurIn({
  word,
  className
}: {
  word: string;
  className?: string;
}) {
  return (
    <motion.h1
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={QUINTIC_REVEAL}
      className={cn('font-display font-bold tracking-[-0.035em] leading-[1.06]', className)}
    >
      {word}
    </motion.h1>
  );
}

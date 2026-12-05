"use client";

import React from 'react';
import { motion, useMotionTemplate, useMotionValue } from 'motion/react';
import { cn } from '../lib/cn';

export const SPRING_TRANSITION = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 32,
  mass: 0.9
};

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 34,
  mass: 0.75
};

export const QUINTIC_REVEAL = {
  duration: 0.58,
  ease: [0.22, 1, 0.36, 1] as const
};

export const STAGGER_CONTAINER = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.065,
      delayChildren: 0.05
    }
  }
};

export const STAGGER_ITEM = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.48, ease: [0.22, 1, 0.36, 1] as const }
  }
};

export function PageTransition({
  children,
  routeKey,
  className = ''
}: {
  children: React.ReactNode;
  routeKey: string;
  className?: string;
}) {
  return (
    <motion.div
      key={routeKey}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
      className={cn('flex flex-1 flex-col', className)}
    >
      {children}
    </motion.div>
  );
}

export function MicroNoiseOverlay() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 opacity-[0.025] mix-blend-multiply"
      style={{
        backgroundImage:
          'url("data:image/svg+xml,%3Csvg viewBox=%270 0 200 200%27 xmlns=%27http://www.w3.org/2000/svg%27%3E%3Cfilter id=%27n%27%3E%3CfeTurbulence type=%27fractalNoise%27 baseFrequency=%270.85%27 numOctaves=%272%27 stitchTiles=%27stitch%27/%3E%3C/filter%3E%3Crect width=%27100%25%27 height=%27100%25%27 filter=%27url(%23n)%27/%3E%3C/svg%3E")'
      }}
    />
  );
}

export function TopEdgeHighlight() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#FFFFFF]/80 to-transparent"
    />
  );
}

export function BlurIn({
  word,
  className = '',
  delay = 0
}: {
  word: string;
  className?: string;
  delay?: number;
}) {
  const words = word.split(' ');
  return (
    <motion.h1
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: { staggerChildren: 0.06, delayChildren: delay }
        }
      }}
      className={cn('font-display tracking-tight', className)}
    >
      {words.map((w, idx) => (
        <motion.span
          key={`${w}-${idx}`}
          variants={{
            hidden: { filter: 'blur(7px)', opacity: 0, y: 12 },
            visible: {
              filter: 'blur(0px)',
              opacity: 1,
              y: 0,
              transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] }
            }
          }}
          className="mr-[0.26em] inline-block last:mr-0"
        >
          {w}
        </motion.span>
      ))}
    </motion.h1>
  );
}

export function SpotlightSurface({
  children,
  className = ''
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const mouseX = useMotionValue(-400);
  const mouseY = useMotionValue(-400);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mouseX.set(e.clientX - rect.left);
    mouseY.set(e.clientY - rect.top);
  };

  const background = useMotionTemplate`radial-gradient(600px circle at ${mouseX}px ${mouseY}px, rgba(217, 93, 57, 0.075), transparent 72%)`;

  return (
    <div
      onMouseMove={handleMouseMove}
      className={cn('relative overflow-hidden bg-[#FAF7F2]', className)}
    >
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ background }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

export function SurfaceCard({
  children,
  className = '',
  onClick
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  const interactive = Boolean(onClick);
  return (
    <motion.div
      whileHover={interactive ? { y: -3 } : undefined}
      whileTap={interactive ? { scale: 0.988 } : undefined}
      transition={SPRING_SNAPPY}
      onClick={onClick}
      className={cn(
        'relative overflow-hidden rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6] shadow-[0_1px_2px_rgba(31,28,24,0.04)] transition-colors',
        interactive && 'cursor-pointer hover:border-[#CEC3AE] hover:bg-[#F5F1E9]',
        className
      )}
    >
      <TopEdgeHighlight />
      {children}
    </motion.div>
  );
}

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'inline-flex items-center justify-center rounded-md border border-[#CEC3AE] bg-[#FCFBF8] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#1F1C18] shadow-[0_1px_0_#CEC3AE]',
        className
      )}
    >
      {children}
    </kbd>
  );
}

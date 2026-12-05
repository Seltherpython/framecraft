"use client";

import React, { useEffect } from 'react';
import Lenis from 'lenis';
import { motion, useScroll, useSpring } from 'motion/react';

export function ScrollProgressBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 32,
    restDelta: 0.001
  });

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX }}
      className="pointer-events-none fixed top-14 right-0 left-0 z-40 h-[2px] origin-left bg-gradient-to-r from-[#D95D39] via-[#E57C58] to-[#3D7A6E]"
    />
  );
}

export function SmoothScroll({
  children,
  showProgress = true
}: {
  children: React.ReactNode;
  showProgress?: boolean;
}) {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const lenis = new Lenis({
      lerp: 0.11,
      duration: 0.9,
      easing: (t) => 1 - Math.pow(1 - t, 3),
      orientation: 'vertical',
      gestureOrientation: 'vertical',
      smoothWheel: true,
      wheelMultiplier: 1.05,
      touchMultiplier: 1.5,
      prevent: (node) => {
        if (!(node instanceof Element)) return false;
        return Boolean(
          node.closest('[data-lenis-prevent], [role="dialog"], .overflow-y-auto, .overflow-auto, pre')
        );
      }
    });

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, []);

  return (
    <>
      {showProgress && <ScrollProgressBar />}
      {children}
    </>
  );
}

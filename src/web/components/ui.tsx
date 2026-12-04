"use client";

import React from 'react';
import { cn } from '../lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'accent' | 'danger';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-zinc-900 text-[#FAF8F5] border border-zinc-900 hover:bg-zinc-800 shadow-[0_1px_2px_rgba(24,24,27,0.12)]',
  accent:
    'bg-emerald-600 text-white border border-emerald-700/80 hover:bg-emerald-700 shadow-[0_1px_2px_rgba(5,150,105,0.18)]',
  secondary:
    'bg-[#F3F0EA] text-zinc-900 border border-stone-200/90 hover:bg-[#EAE5DC] hover:border-stone-300',
  outline:
    'bg-white text-zinc-800 border border-stone-200/90 hover:bg-[#FAF8F5] hover:border-stone-300 shadow-[0_1px_2px_rgba(24,24,27,0.03)]',
  ghost:
    'bg-transparent text-stone-600 border border-transparent hover:bg-[#F3F0EA] hover:text-zinc-900',
  danger:
    'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-[11px] rounded-lg gap-1.5',
  sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
  md: 'h-9 px-4 text-xs rounded-xl gap-2',
  lg: 'h-11 px-6 text-sm rounded-xl gap-2'
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'outline', size = 'md', type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex items-center justify-center font-medium transition-all duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none whitespace-nowrap',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    />
  )
);
Button.displayName = 'Button';

export function Badge({
  children,
  tone = 'neutral',
  className
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'emerald' | 'amber' | 'red';
  className?: string;
}) {
  const tones = {
    neutral: 'bg-[#F3F0EA] text-stone-700 border-stone-200',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    amber: 'bg-amber-50 text-amber-800 border-amber-200',
    red: 'bg-red-50 text-red-700 border-red-200'
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider',
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

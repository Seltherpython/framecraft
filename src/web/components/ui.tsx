"use client";

import React from 'react';
import { cn } from '../lib/cn';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'accent'
  | 'danger'
  | 'nle';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#1F1C18] text-[#FAF7F2] border border-[#1F1C18] hover:bg-[#312C26] shadow-[0_1px_2px_rgba(31,28,24,0.16)]',
  accent:
    'bg-[#D95D39] text-[#FAF7F2] border border-[#C24D2B] hover:bg-[#C24D2B] shadow-[0_1px_2px_rgba(217,93,57,0.28)]',
  secondary:
    'bg-[#EAE3D5] text-[#1F1C18] border border-[#DFD7C7] hover:bg-[#E1D8C7] hover:border-[#CEC3AE]',
  outline:
    'bg-[#FCFBF8] text-[#1F1C18] border border-[#DFD7C7] hover:bg-[#F3EFE6] hover:border-[#CEC3AE] shadow-[0_1px_2px_rgba(31,28,24,0.03)]',
  ghost:
    'bg-transparent text-[#5F574C] border border-transparent hover:bg-[#EAE3D5]/70 hover:text-[#1F1C18]',
  danger:
    'bg-[#FBEAE5] text-[#A8381B] border border-[#EAC1B4] hover:bg-[#F6D7CD]',
  nle:
    'bg-[#2B2621] text-[#F3EFE6] border border-[#3A332C] hover:bg-[#352F29] hover:border-[#4D443B]'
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
  tone?: 'neutral' | 'accent' | 'emerald' | 'amber' | 'red' | 'nle';
  className?: string;
}) {
  const tones = {
    neutral: 'bg-[#EAE3D5] text-[#5F574C] border-[#DFD7C7]',
    accent: 'bg-[#D95D39]/12 text-[#B84523] border-[#D95D39]/30',
    emerald: 'bg-[#3D7A6E]/12 text-[#2B5D53] border-[#3D7A6E]/30',
    amber: 'bg-[#D9822B]/14 text-[#8C4E12] border-[#D9822B]/30',
    red: 'bg-[#FBEAE5] text-[#A8381B] border-[#EAC1B4]',
    nle: 'bg-[#2B2621] text-[#D8CEC0] border-[#3A332C]'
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

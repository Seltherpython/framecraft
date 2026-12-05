import { motion } from 'motion/react';
import logoMark from '../assets/logo-mark.png';
import { cn } from '../lib/cn';
import { SPRING_SNAPPY } from './Primitives';

export function BrandLogo({
  size = 'md',
  showWordmark = true,
  className
}: {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}) {
  const heightClass =
    size === 'sm' ? 'h-6' : size === 'lg' ? 'h-9' : 'h-7';
  const textClass =
    size === 'sm'
      ? 'text-[15px]'
      : size === 'lg'
        ? 'text-xl'
        : 'text-[17px]';

  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <motion.img
        src={logoMark}
        alt="Frame Craft logo"
        whileHover={{ scale: 1.06, rotate: -2 }}
        transition={SPRING_SNAPPY}
        className={cn(heightClass, 'w-auto shrink-0 object-contain')}
        draggable={false}
      />
      {showWordmark && (
        <span
          className={cn(
            'font-sans font-semibold tracking-[-0.025em] text-[#1F1C18] leading-none',
            textClass
          )}
        >
          Frame Craft
        </span>
      )}
    </span>
  );
}

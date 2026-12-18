'use client';

import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { haptic } from '@/lib/interactions';

const iconButtonStyles = cva(
  [
    'inline-flex items-center justify-center rounded-lg border transition-[background,color,border-color,transform]',
    'duration-150 ease-out active:scale-95 touch-manipulation',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]',
    'disabled:pointer-events-none disabled:opacity-40',
  ],
  {
    variants: {
      intent: {
        secondary: 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]',
        ghost: 'bg-transparent border-transparent text-[var(--text-muted)] hover:bg-[rgba(255,255,255,0.05)] hover:text-[var(--text-primary)]',
        danger: 'bg-transparent border-transparent text-[rgba(248,113,113,0.85)] hover:bg-[rgba(248,113,113,0.08)]',
      },
      size: {
        sm: 'h-8 w-8',
        md: 'h-10 w-10',
        lg: 'h-11 w-11',
      },
    },
    defaultVariants: { intent: 'secondary', size: 'md' },
  },
);

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof iconButtonStyles> {
  'aria-label': string; // require this — icon-only buttons must be labeled
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { className, intent, size, onClick, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      onClick={(e) => { haptic('light'); onClick?.(e); }}
      className={cn(iconButtonStyles({ intent, size }), className)}
      {...rest}
    />
  );
});

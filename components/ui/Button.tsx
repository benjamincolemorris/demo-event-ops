'use client';

import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { Loader2 } from 'lucide-react';
import { haptic } from '@/lib/interactions';

// Uniform button surface. All variants share the same size heuristics —
// 40px min-height for tap targets, 8px radius, font-josefin for uppercase
// small caps, no drop-shadow unless intent=primary or destructive.
const buttonStyles = cva(
  [
    'inline-flex items-center justify-center gap-2 select-none',
    'font-[var(--font-josefin)] tracking-[0.12em] uppercase whitespace-nowrap',
    'rounded-lg border transition-[background,color,border-color,box-shadow,transform] duration-200 ease-out',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]',
    'active:scale-[0.98]',
    'disabled:pointer-events-none disabled:opacity-50',
  ],
  {
    variants: {
      intent: {
        primary: 'bg-[var(--accent-bg-strong)] border-[var(--accent-border-strong)] text-[var(--accent-light)] hover:bg-[rgba(var(--accent-rgb),0.28)] shadow-[0_1px_0_var(--surface-highlight-top)_inset,0_4px_18px_rgba(var(--accent-rgb),0.14)]',
        success: 'bg-[rgba(120,200,140,0.14)] border-[rgba(120,200,140,0.45)] text-[rgba(140,220,160,0.98)] hover:bg-[rgba(120,200,140,0.22)]',
        secondary: 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]',
        ghost: 'bg-transparent border-transparent text-[var(--text-muted)] hover:bg-[var(--surface-tint-3)] hover:text-[var(--text-primary)]',
        danger: 'bg-[rgba(248,113,113,0.10)] border-[rgba(248,113,113,0.42)] text-[rgba(252,150,150,0.96)] hover:bg-[rgba(248,113,113,0.18)]',
      },
      size: {
        sm: 'text-[10px] px-3 min-h-[32px]',
        md: 'text-[12px] px-4 min-h-[40px] font-medium',
        lg: 'text-[13px] px-6 min-h-[48px] font-medium',
      },
      fullWidth: { true: 'w-full', false: '' },
    },
    defaultVariants: {
      intent: 'secondary',
      size: 'md',
      fullWidth: false,
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonStyles> {
  loading?: boolean;
  /** Fires a tiny haptic tap on iOS/Android before onClick. Default true. */
  hapticFeedback?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, intent, size, fullWidth, loading, disabled, children, onClick, hapticFeedback = true, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      onClick={(e) => {
        if (hapticFeedback) haptic('light');
        onClick?.(e);
      }}
      className={cn(buttonStyles({ intent, size, fullWidth }), 'touch-manipulation', className)}
      {...rest}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  );
});

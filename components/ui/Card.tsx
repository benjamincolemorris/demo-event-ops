'use client';

import { forwardRef, type HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const cardStyles = cva(
  [
    'rounded-xl border transition-[background,border-color,box-shadow]',
    'shadow-[0_1px_0_rgba(255,255,255,0.02)_inset,0_6px_24px_rgba(0,0,0,0.15)]',
  ],
  {
    variants: {
      intent: {
        default: 'bg-[var(--surface)] border-[var(--border-subtle)]',
        elevated: 'bg-[var(--surface-elevated)] border-[var(--border)]',
        subtle: 'bg-[rgba(255,255,255,0.02)] border-[var(--border-subtle)]',
        interactive: 'bg-[var(--surface)] border-[var(--border-subtle)] hover:border-[var(--border)] hover:bg-[var(--surface-elevated)] cursor-pointer',
      },
      pad: {
        none: 'p-0',
        sm: 'p-3',
        md: 'p-5',
        lg: 'p-6',
      },
    },
    defaultVariants: { intent: 'default', pad: 'md' },
  },
);

export interface CardProps extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof cardStyles> {}

export const Card = forwardRef<HTMLDivElement, CardProps>(function Card({ className, intent, pad, ...rest }, ref) {
  return <div ref={ref} className={cn(cardStyles({ intent, pad }), className)} {...rest} />;
});

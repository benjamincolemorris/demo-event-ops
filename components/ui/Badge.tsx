import { type HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeStyles = cva(
  [
    'inline-flex items-center gap-1.5 select-none whitespace-nowrap',
    'font-[var(--font-josefin)] tracking-[0.14em] uppercase font-medium',
    'border rounded-full',
  ],
  {
    variants: {
      tone: {
        neutral: 'bg-[rgba(255,255,255,0.04)] border-[var(--border)] text-[var(--text-muted)]',
        available: 'bg-[rgba(120,200,140,0.10)] border-[rgba(120,200,140,0.28)] text-[rgba(140,220,160,0.98)]',
        assigned: 'bg-[rgba(100,160,210,0.10)] border-[rgba(100,160,210,0.28)] text-[rgba(140,180,220,0.98)]',
        warning: 'bg-[rgba(220,160,80,0.08)] border-[rgba(220,160,80,0.28)] text-[rgba(240,190,120,0.98)]',
        danger: 'bg-[rgba(248,113,113,0.08)] border-[rgba(248,113,113,0.28)] text-[rgba(252,150,150,0.96)]',
        orlando: 'bg-[rgba(100,160,210,0.10)] border-[rgba(100,160,210,0.28)] text-[rgba(140,180,220,0.98)]',
        dallas: 'bg-[rgba(210,160,80,0.10)] border-[rgba(210,160,80,0.28)] text-[rgba(240,190,120,0.98)]',
      },
      size: {
        sm: 'text-[9px] px-2 py-[3px]',
        md: 'text-[10px] px-2.5 py-1',
      },
    },
    defaultVariants: { tone: 'neutral', size: 'md' },
  },
);

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeStyles> {
  /** If true, prefixes the badge with a small colored dot */
  dot?: boolean;
}

export function Badge({ className, tone, size, dot, children, ...rest }: BadgeProps) {
  return (
    <span className={cn(badgeStyles({ tone, size }), className)} {...rest}>
      {dot && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current opacity-90" />}
      {children}
    </span>
  );
}

'use client';

import { haptic } from '@/lib/interactions';
import { cn } from '@/lib/utils';

interface Option<T extends string> {
  value: T;
  label: string;
  accent?: string;
}

interface SegmentedControlProps<T extends string> {
  options: Option<T>[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  ariaLabel?: string;
}

/**
 * iOS-style segmented control. Single unified surface, animated indicator.
 * Preferred over ad-hoc chip rows because the active state is unambiguous.
 */
export function SegmentedControl<T extends string>({
  options, value, onChange, className, size = 'md', fullWidth, ariaLabel,
}: SegmentedControlProps<T>) {
  const pad = size === 'sm' ? 'p-[3px]' : 'p-1';
  const btnPad = size === 'sm' ? 'px-3 min-h-[30px] text-[11px]' : 'px-4 min-h-[36px] text-[12px]';
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex rounded-[10px] border border-[var(--border)] bg-[var(--surface-elevated)] gap-[2px]',
        pad,
        fullWidth && 'w-full',
        className,
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            role="tab"
            aria-selected={active}
            onClick={() => { haptic('light'); onChange(opt.value); }}
            className={cn(
              btnPad,
              'flex-1 rounded-[7px] font-[var(--font-josefin)] tracking-[0.12em] uppercase whitespace-nowrap',
              'transition-[background,color,border-color] duration-200 ease-out',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--surface-elevated)]',
              active
                ? 'bg-[var(--surface)] border border-[var(--border)] font-medium'
                : 'bg-transparent border border-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]',
            )}
            style={active && opt.accent ? { color: opt.accent } : undefined}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

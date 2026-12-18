'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export interface NumberProps extends React.HTMLAttributes<HTMLSpanElement> {
  value: number;
  /** Set to true to spring-animate on change instead of snapping. Default: true. */
  animate?: boolean;
  /** Animation duration in ms (default 700). */
  duration?: number;
  /** Currency code — renders as Intl currency ("USD" → "$1,234"). */
  currency?: string;
  /** Decimal places (default 0 for integers, 2 for currency). */
  fractionDigits?: number;
  /** BCP-47 locale (default 'en-US'). */
  locale?: string;
  /** Optional singular/plural label appended after the number ("2 cases"). */
  unit?: { singular: string; plural: string };
  /** Custom formatter; when provided, currency/fractionDigits are ignored. */
  format?: (n: number) => string;
}

/**
 * Tabular-aligned number that animates smoothly between values. Solves three
 * papercuts in one component:
 *   1. Numbers stay column-aligned via font-variant-numeric: tabular-nums.
 *   2. Value changes ease over `duration` ms instead of snapping.
 *   3. Currency / plural formatting is uniform across the app.
 *
 * Uses `requestAnimationFrame` with an out-quint ease so counters feel like
 * they weigh something. Instant on first mount so the reveal doesn't lag.
 */
export function Number({
  value,
  animate = true,
  duration = 700,
  currency,
  fractionDigits,
  locale = 'en-US',
  unit,
  format,
  className,
  ...rest
}: NumberProps) {
  const [display, setDisplay] = useState(value);
  const rafRef = useRef<number | null>(null);
  const firstRenderRef = useRef(true);

  useEffect(() => {
    if (firstRenderRef.current || !animate) {
      firstRenderRef.current = false;
      setDisplay(value);
      return;
    }
    const start = display;
    const delta = value - start;
    if (delta === 0) return;
    const t0 = performance.now();
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / duration);
      // ease-out quint
      const eased = 1 - Math.pow(1 - t, 5);
      setDisplay(start + delta * eased);
      if (t < 1) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // Intentionally omit `display` — we only re-run when the target changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, animate, duration]);

  const formatted = (() => {
    if (format) return format(display);
    if (currency) {
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        maximumFractionDigits: fractionDigits ?? 2,
        minimumFractionDigits: fractionDigits ?? 2,
      }).format(display);
    }
    return new Intl.NumberFormat(locale, {
      maximumFractionDigits: fractionDigits ?? 0,
      minimumFractionDigits: fractionDigits ?? 0,
    }).format(display);
  })();

  const unitLabel = unit ? (Math.round(display) === 1 ? unit.singular : unit.plural) : null;

  return (
    <span className={cn('tnum tabular-nums', className)} {...rest}>
      {formatted}
      {unitLabel && <span className="ml-1 opacity-70">{unitLabel}</span>}
    </span>
  );
}

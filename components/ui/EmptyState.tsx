import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  icon?: LucideIcon;
  /** Custom illustration override (typically an <EmptyIllustration variant="..." />). */
  illustration?: ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

/**
 * The four elements every empty state needs: icon or illustration, title,
 * why-it-matters, a nudge to fill it. No more "No results found." dead ends.
 */
export function EmptyState({ icon: Icon, illustration, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center justify-center text-center py-16 px-6', className)}>
      {illustration ?? (
        Icon && (
          <div
            className="flex items-center justify-center h-14 w-14 rounded-2xl mb-5 border border-[var(--border-subtle)] bg-[rgba(255,255,255,0.02)]"
            aria-hidden
          >
            <Icon className="h-6 w-6 text-[var(--text-dim)]" strokeWidth={1.6} />
          </div>
        )
      )}
      <h3 className="font-[var(--font-josefin)] text-[19px] font-light tracking-[0.01em] text-[var(--text-primary)]">
        {title}
      </h3>
      {description && (
        <p className="mt-2 max-w-[340px] text-[13px] leading-relaxed text-[var(--text-muted)] font-[var(--font-urbanist)] font-light">
          {description}
        </p>
      )}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

// ─── Branded SVG illustrations ─────────────────────────────────────────────
// Line-art, single-color (currentColor) drawings tuned to feel intentional and
// hand-crafted. Pass `variant` matching the domain: `events`, `receipts`,
// `inventory`, `search`, `filter`. They inherit the parent color, so the
// EmptyState wrapper's `text-[var(--text-dim)]` gets applied.

interface EmptyIllustrationProps {
  variant: 'events' | 'receipts' | 'inventory' | 'search' | 'filter';
  size?: number;
  className?: string;
}

export function EmptyIllustration({ variant, size = 96, className }: EmptyIllustrationProps) {
  return (
    <div
      className={cn('mb-6 text-[var(--text-dim)]', className)}
      style={{ width: size, height: size * 0.75 }}
      aria-hidden
    >
      {variant === 'events'    && <EventsIllustration />}
      {variant === 'receipts'  && <ReceiptsIllustration />}
      {variant === 'inventory' && <InventoryIllustration />}
      {variant === 'search'    && <SearchIllustration />}
      {variant === 'filter'    && <FilterIllustration />}
    </div>
  );
}

function EventsIllustration() {
  // A miniature stage: truss with three tiny pin-spots, empty stage floor below.
  return (
    <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" width="100%" height="100%">
      <line x1="8"   y1="12" x2="112" y2="12" />
      <line x1="12"  y1="12" x2="12"  y2="20" />
      <line x1="108" y1="12" x2="108" y2="20" />
      {[28, 60, 92].map((x) => (
        <g key={x}>
          <rect x={x - 5} y="14" width="10" height="7" rx="1.5" />
          <path d={`M${x - 4} 21 L${x - 10} 60 L${x + 10} 60 L${x + 4} 21 Z`} opacity="0.4" />
        </g>
      ))}
      <line x1="4" y1="78" x2="116" y2="78" />
      <line x1="4" y1="78" x2="4" y2="82" opacity="0.5" />
      <line x1="116" y1="78" x2="116" y2="82" opacity="0.5" />
    </svg>
  );
}

function ReceiptsIllustration() {
  // A single receipt curling at the bottom with three horizontal lines.
  return (
    <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" width="100%" height="100%">
      <path d="M40 8 h40 v66 l-6 -6 l-6 6 l-6 -6 l-6 6 l-6 -6 l-6 6 l-4 -4 Z" />
      <line x1="48" y1="24" x2="72" y2="24" />
      <line x1="48" y1="34" x2="72" y2="34" />
      <line x1="48" y1="44" x2="68" y2="44" opacity="0.7" />
      <line x1="48" y1="56" x2="72" y2="56" strokeWidth="1.4" />
    </svg>
  );
}

function InventoryIllustration() {
  // Three flight cases stacked slightly askew.
  return (
    <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" width="100%" height="100%">
      <rect x="16" y="52" width="46" height="24" rx="2" />
      <line x1="20" y1="60" x2="24" y2="60" />
      <line x1="54" y1="60" x2="58" y2="60" />
      <rect x="52" y="30" width="52" height="24" rx="2" />
      <line x1="56" y1="38" x2="60" y2="38" />
      <line x1="96" y1="38" x2="100" y2="38" />
      <rect x="28" y="10" width="42" height="20" rx="2" />
      <line x1="32" y1="18" x2="36" y2="18" />
      <line x1="62" y1="18" x2="66" y2="18" />
    </svg>
  );
}

function SearchIllustration() {
  // Magnifier over a card grid.
  return (
    <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" width="100%" height="100%">
      {[0, 1, 2].map((r) =>
        [0, 1, 2].map((c) => (
          <rect key={`${r}-${c}`} x={16 + c * 20} y={14 + r * 18} width="14" height="12" rx="1.5" opacity={0.35} />
        )),
      )}
      <circle cx="80" cy="58" r="16" strokeWidth="1.6" />
      <line x1="92" y1="70" x2="106" y2="84" strokeWidth="1.6" />
    </svg>
  );
}

function FilterIllustration() {
  // Funnel with three particles falling through.
  return (
    <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" width="100%" height="100%">
      <path d="M28 14 h64 l-22 28 v30 l-20 8 v-38 Z" />
      <circle cx="60" cy="82" r="2.5" opacity="0.7" />
      <circle cx="52" cy="86" r="1.8" opacity="0.5" />
      <circle cx="68" cy="86" r="1.5" opacity="0.5" />
    </svg>
  );
}

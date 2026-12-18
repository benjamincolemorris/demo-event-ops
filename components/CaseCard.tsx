'use client';

import { getCaseColor, displayType } from '@/lib/caseColors';
import { DisplayCard } from '@/lib/types';

interface CaseCardProps {
  card: DisplayCard;
  onClick: () => void;
  compact?: boolean;
  draggable?: boolean;
  onDragStart?: (card: DisplayCard, e: React.DragEvent<HTMLButtonElement>) => void;
  onDragEnd?: () => void;
  onTouchStart?: (card: DisplayCard, e: React.TouchEvent<HTMLButtonElement>) => void;
  onTouchMove?: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onTouchEnd?: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onTouchCancel?: (e: React.TouchEvent<HTMLButtonElement>) => void;
  isDragging?: boolean;
}

export default function CaseCard({
  card,
  onClick,
  compact = false,
  draggable,
  onDragStart,
  onDragEnd,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onTouchCancel,
  isDragging,
}: CaseCardProps) {
  const color = getCaseColor(card.type, card.customColor);
  const hasNotes = !!(card.notes && card.notes.trim());
  const hasImages = !!(card.images && card.images.length > 0);
  const hasToolsWarning = card.type === 'Tools' && card.has_tools_warning;
  const typeLabel = displayType(card.type);

  return (
    <button
      type="button"
      onClick={onClick}
      draggable={draggable}
      onDragStart={onDragStart ? (e) => onDragStart(card, e) : undefined}
      onDragEnd={onDragEnd}
      onTouchStart={onTouchStart ? (e) => onTouchStart(card, e) : undefined}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchCancel}
      className="case-card w-full text-left relative select-none"
      style={{
        // Layered glass: base tint → inset highlight → ambient glow
        background: `
          linear-gradient(180deg, ${color.bg}, ${color.bg.replace(/[\d.]+\)$/, '0.02)')}),
          radial-gradient(120% 80% at 30% 0%, ${color.glow}, transparent 60%)
        `,
        border: `1px solid ${color.border}`,
        borderRadius: '10px',
        overflow: 'hidden',
        backdropFilter: 'blur(14px) saturate(160%)',
        WebkitBackdropFilter: 'blur(14px) saturate(160%)',
        boxShadow: `
          inset 0 1px 0 ${color.highlight},
          inset 0 -1px 0 rgba(0,0,0,0.22),
          0 2px 6px rgba(0,0,0,0.30),
          0 0 0 1px rgba(255,255,255,0.02)
        `,
        WebkitTapHighlightColor: 'transparent',
        cursor: draggable ? 'grab' : 'pointer',
        touchAction: draggable ? 'none' : undefined,
        opacity: isDragging ? 0.35 : 1,
        transform: isDragging ? 'scale(0.98)' : undefined,
        transition: 'transform 320ms cubic-bezier(0.25,0.46,0.45,0.94), border-color 320ms ease, box-shadow 320ms ease, background 320ms ease, opacity 200ms ease',
      }}
    >
      {/* Left accent rail — gradient for depth */}
      <div
        aria-hidden
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: '3px',
          background: `linear-gradient(180deg, ${color.accent}, ${color.accent}CC 50%, ${color.accent}88)`,
          boxShadow: `0 0 12px ${color.accent}, 0 0 4px ${color.accent}`,
        }}
      />

      {/* Top highlight sheen — subtle specular edge */}
      <div
        aria-hidden
        style={{
          position: 'absolute',
          left: 3,
          right: 0,
          top: 0,
          height: '1px',
          background: `linear-gradient(90deg, transparent, ${color.highlight} 40%, ${color.highlight} 60%, transparent)`,
          pointerEvents: 'none',
        }}
      />

      {/* Tools warning dot */}
      {hasToolsWarning && (
        <div
          aria-label="Tools warning"
          style={{
            position: 'absolute',
            top: '8px',
            right: '8px',
            width: '6px',
            height: '6px',
            borderRadius: '50%',
            background: 'rgba(251,191,36,0.95)',
            boxShadow: '0 0 10px rgba(251,191,36,0.65), 0 0 2px rgba(251,191,36,0.9)',
            flexShrink: 0,
            zIndex: 2,
          }}
        />
      )}

      <div
        className={compact ? 'py-2.5' : 'py-3'}
        style={{ paddingLeft: '16px', paddingRight: '12px', position: 'relative', zIndex: 1 }}
      >
        <div
          className="text-[9.5px] tracking-[0.24em] uppercase leading-none truncate"
          style={{
            color: color.text,
            fontFamily: 'var(--font-josefin)',
            fontWeight: 500,
            opacity: 0.92,
            textShadow: `0 0 12px ${color.glow}`,
          }}
        >
          {typeLabel}
        </div>
        <div
          className={`leading-none mt-1.5 tracking-wide ${compact ? 'text-[15px]' : 'text-base'}`}
          style={{
            color: 'var(--text-primary)',
            fontFamily: 'var(--font-josefin)',
            fontWeight: 300,
            letterSpacing: '0.02em',
          }}
        >
          {card.isCustom ? card.displayName : card.letter}
        </div>

        {(hasNotes || hasImages) && (
          <div className="flex items-center gap-1.5 mt-2">
            {hasNotes && (
              <div
                className="w-1 h-1 rounded-full"
                style={{ background: color.accent, opacity: 0.85, boxShadow: `0 0 4px ${color.accent}` }}
              />
            )}
            {hasImages && (
              <div className="flex items-center gap-1">
                <div
                  className="w-1 h-1 rounded-full"
                  style={{ background: color.accent, opacity: 0.85, boxShadow: `0 0 4px ${color.accent}` }}
                />
                <span
                  className="text-[9px] tnum"
                  style={{ color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}
                >
                  {card.images!.length}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </button>
  );
}

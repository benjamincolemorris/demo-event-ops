'use client';

import { DisplayCard, Stage } from '@/lib/types';
import { STAGE_COLORS } from '@/lib/caseColors';
import CaseCard from './CaseCard';

interface StageColumnProps {
  stage: Stage;
  cards: DisplayCard[];
  onCardClick: (card: DisplayCard) => void;
  // ── Drag & drop (optional) ────────────────────────────────────────────────
  dragMode?: boolean;
  draggingKey?: string | null;
  dragOverStage?: Stage | null;
  onCardDragStart?: (card: DisplayCard, e: React.DragEvent<HTMLButtonElement>) => void;
  onCardDragEnd?: () => void;
  onCardTouchStart?: (card: DisplayCard, e: React.TouchEvent<HTMLButtonElement>) => void;
  onCardTouchMove?: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onCardTouchEnd?: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onCardTouchCancel?: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onDragOverStage?: (stage: Stage, e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeaveStage?: (stage: Stage) => void;
  onDropStage?: (stage: Stage, e: React.DragEvent<HTMLDivElement>) => void;
}

export default function StageColumn({
  stage,
  cards,
  onCardClick,
  dragMode,
  draggingKey,
  dragOverStage,
  onCardDragStart,
  onCardDragEnd,
  onCardTouchStart,
  onCardTouchMove,
  onCardTouchEnd,
  onCardTouchCancel,
  onDragOverStage,
  onDragLeaveStage,
  onDropStage,
}: StageColumnProps) {
  const sc = STAGE_COLORS[stage];
  const isOver = dragOverStage === stage;

  return (
    <div
      className="flex flex-col h-full"
      data-dropzone
      data-dropzone-kind="stage"
      data-dropzone-stage={stage}
      onDragOver={onDragOverStage ? (e) => onDragOverStage(stage, e) : undefined}
      onDragLeave={onDragLeaveStage ? () => onDragLeaveStage(stage) : undefined}
      onDrop={onDropStage ? (e) => onDropStage(stage, e) : undefined}
      style={{
        borderRadius: '10px',
        padding: isOver ? '6px' : '0',
        margin: isOver ? '-6px' : '0',
        background: isOver ? `${sc.accent}14` : undefined,
        outline: isOver ? `1px solid ${sc.accent}66` : undefined,
        transition: 'background 180ms ease, outline-color 180ms ease, padding 180ms ease, margin 180ms ease',
      }}
    >
      <div className="flex items-center justify-between pb-3 mb-3" style={{ position: 'relative' }}>
        <div className="flex items-center gap-2.5">
          <div style={{ width: '3px', height: '12px', borderRadius: '2px', background: sc.accent, boxShadow: `0 0 8px ${sc.accent}` }} />
          <span
            className="text-[10px] tracking-[0.22em] uppercase"
            style={{ color: sc.accent, fontFamily: 'var(--font-josefin)', fontWeight: 500 }}
          >
            {sc.label}
          </span>
        </div>
        {cards.length > 0 && (
          <span
            className="tnum text-[10px]"
            style={{
              color: 'var(--text-muted)',
              fontFamily: 'var(--font-josefin)',
              padding: '2px 8px',
              borderRadius: '999px',
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              minWidth: '22px',
              textAlign: 'center',
            }}
          >
            {cards.length}
          </span>
        )}
        {/* gradient hairline under header */}
        <div aria-hidden style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '1px', background: `linear-gradient(90deg, ${sc.accent}33, var(--border-subtle) 35%, transparent)` }} />
      </div>

      <div className="flex flex-col gap-1.5 flex-1">
        {cards.length === 0 ? (
          <div
            className="flex-1 flex items-center justify-center min-h-14"
            style={{
              borderRadius: '8px',
              border: `1px dashed ${isOver ? sc.accent : 'var(--border-subtle)'}`,
              background: isOver
                ? `${sc.accent}0D`
                : 'linear-gradient(180deg, transparent, rgba(255,255,255,0.012))',
              transition: 'border-color 180ms ease, background 180ms ease',
            }}
          >
            <span
              className="text-[9px] tracking-[0.28em] uppercase"
              style={{ color: isOver ? sc.accent : 'var(--text-faint)', fontFamily: 'var(--font-josefin)' }}
            >
              {isOver ? 'Drop here' : 'Empty'}
            </span>
          </div>
        ) : (
          cards.map(card => (
            <CaseCard
              key={card.displayId}
              card={card}
              onClick={() => onCardClick(card)}
              compact
              draggable={dragMode}
              onDragStart={onCardDragStart}
              onDragEnd={onCardDragEnd}
              onTouchStart={onCardTouchStart}
              onTouchMove={onCardTouchMove}
              onTouchEnd={onCardTouchEnd}
              onTouchCancel={onCardTouchCancel}
              isDragging={draggingKey === card.displayId}
            />
          ))
        )}
      </div>
    </div>
  );
}

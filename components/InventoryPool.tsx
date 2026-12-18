'use client';

import { DisplayCard } from '@/lib/types';
import CaseCard from './CaseCard';
import { displayType } from '@/lib/caseColors';

interface InventoryPoolProps {
  cards: DisplayCard[];
  onCardClick: (card: DisplayCard) => void;
  // ── Drag & drop (optional) ────────────────────────────────────────────────
  dragMode?: boolean;
  draggingKey?: string | null;
  dragOverPool?: boolean;
  onCardDragStart?: (card: DisplayCard, e: React.DragEvent<HTMLButtonElement>) => void;
  onCardDragEnd?: () => void;
  onCardTouchStart?: (card: DisplayCard, e: React.TouchEvent<HTMLButtonElement>) => void;
  onCardTouchMove?: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onCardTouchEnd?: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onCardTouchCancel?: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onDragOverPool?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeavePool?: () => void;
  onDropPool?: (e: React.DragEvent<HTMLDivElement>) => void;
}

function groupByType(cards: DisplayCard[]): Record<string, DisplayCard[]> {
  const groups: Record<string, DisplayCard[]> = {};
  for (const card of cards) {
    const key = card.isCustom ? '__custom__' : card.type;
    if (!groups[key]) groups[key] = [];
    groups[key].push(card);
  }
  return groups;
}

// Inventory pool ordering by usage frequency.
// Anything matching one of these (case-insensitive) sorts in this order at the top;
// "bracket"-named types are pinned to the bottom alphabetically; everything else
// fills the middle alphabetically.
const PRIORITY_ORDER = [
  'pinspot',
  'dacore',
  'pixel brick',
  'tools',
  'ax5',
  'ax5 etc',
  'pixel tube',
  'ax2',
];

function isBracket(type: string) {
  return /bracket/i.test(type);
}

function priorityIndex(type: string): number {
  const t = type.toLowerCase();
  // Match longest priority entry first so "ax5 etc" wins over "ax5"
  let bestIdx = -1;
  let bestLen = -1;
  for (let i = 0; i < PRIORITY_ORDER.length; i++) {
    const p = PRIORITY_ORDER[i];
    if (t === p && p.length > bestLen) { bestIdx = i; bestLen = p.length; }
  }
  return bestIdx;
}

export default function InventoryPool({
  cards,
  onCardClick,
  dragMode,
  draggingKey,
  dragOverPool,
  onCardDragStart,
  onCardDragEnd,
  onCardTouchStart,
  onCardTouchMove,
  onCardTouchEnd,
  onCardTouchCancel,
  onDragOverPool,
  onDragLeavePool,
  onDropPool,
}: InventoryPoolProps) {
  const groups = groupByType(cards);
  const groupKeys = Object.keys(groups).sort((a, b) => {
    // Custom always last-of-last
    if (a === '__custom__') return 1;
    if (b === '__custom__') return -1;

    const aBracket = isBracket(a);
    const bBracket = isBracket(b);
    // Brackets sort to bottom (above custom), alphabetical among themselves
    if (aBracket && !bBracket) return 1;
    if (!aBracket && bBracket) return -1;
    if (aBracket && bBracket) return a.localeCompare(b);

    const aPri = priorityIndex(a);
    const bPri = priorityIndex(b);
    // Both prioritized → use priority order
    if (aPri !== -1 && bPri !== -1) return aPri - bPri;
    // Only a is prioritized → a comes first
    if (aPri !== -1) return -1;
    if (bPri !== -1) return 1;
    // Neither prioritized, neither bracket → alphabetical
    return a.localeCompare(b);
  });

  return (
    <div
      data-dropzone
      data-dropzone-kind="pool"
      onDragOver={onDragOverPool}
      onDragLeave={onDragLeavePool}
      onDrop={onDropPool}
      style={{
        borderRadius: '10px',
        padding: dragOverPool ? '12px' : '0',
        margin: dragOverPool ? '-12px' : '0',
        background: dragOverPool ? 'var(--accent-bg-subtle)' : undefined,
        outline: dragOverPool ? '1px solid var(--accent-border-strong)' : undefined,
        transition: 'background 180ms ease, outline-color 180ms ease, padding 180ms ease, margin 180ms ease',
      }}
    >
      <div className="flex items-center gap-3 mb-5" style={{ borderBottom: '1px solid var(--border-subtle)', paddingBottom: '16px' }}>
        <div className="w-px h-3" style={{ background: 'var(--text-dim)' }} />
        <span
          className="text-[10px] font-light tracking-[0.28em] uppercase"
          style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}
        >
          Inventory Pool
        </span>
        {cards.length > 0 && (
          <span
            className="text-[10px] font-light"
            style={{ color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}
          >
            {cards.length} cases
          </span>
        )}
      </div>

      {cards.length === 0 ? (
        <div
          className="flex flex-col items-center justify-center py-14"
          style={{ border: '1px dashed var(--border-subtle)', borderRadius: '2px' }}
        >
          <div className="w-6 h-px mb-4" style={{ background: 'var(--border)' }} />
          <p
            className="text-[10px] tracking-[0.25em] uppercase font-light"
            style={{ color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}
          >
            All cases in staging
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {groupKeys.map(key => {
            const groupCards = groups[key];
            const label = key === '__custom__' ? 'Custom' : displayType(key);
            return (
              <div key={key}>
                <div
                  className="text-[9px] font-light tracking-[0.22em] uppercase mb-2"
                  style={{ color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}
                >
                  {label}
                </div>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8">
                  {groupCards.map(card => (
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
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

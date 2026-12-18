'use client';

/**
 * Whiteboard-inspired multi-event prep board.
 *
 * Layout:
 *   ┌──────────┬─────────┬──────────┬─────────┬────────┐
 *   │          │ INVOICE │ CHARGING │ PREPPED │ LOADED │
 *   ├──────────┼─────────┼──────────┼─────────┼────────┤
 *   │  Bend    │ [mag…]  │ [mag…]   │ [mag…]  │ [mag…] │
 *   │  ORC     │ [mag…]  │ [mag…]   │ [mag…]  │ [mag…] │
 *   │  Monroe  │ [mag…]  │ [mag…]   │ [mag…]  │ [mag…] │
 *   └──────────┴─────────┴──────────┴─────────┴────────┘
 *
 * Each "magnet" is a colored chip (case type → color). Tap to move via a
 * popover; long-press to drag-and-drop between cells. Below the grid is a
 * mega pool of unassigned cards from all displayed events.
 *
 * Mobile-first: left column sticks while the user scrolls horizontally
 * through the stages, and the header row sticks while they scroll vertically
 * through events.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion, LayoutGroup } from 'framer-motion';
import { ArrowLeft, ChevronLeft, ChevronRight, RefreshCcw, X, Layers, Move, Plus } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Event, EventCard, InventoryCase, Stage, STAGES, STAGE_META } from '@/lib/types';
import { getCaseColor, STAGE_COLORS, displayType } from '@/lib/caseColors';
import { getWeekendRange, shiftWeekend, eventOverlapsWeekend, WeekendRange } from '@/lib/weekend';
import { useToast } from '@/lib/toastContext';
import { useAuth } from '@/lib/authContext';
import { haptic, EASE_OUT_APPLE } from '@/lib/interactions';

// ─── Types ────────────────────────────────────────────────────────────────────
type ShopFilter = 'All' | 'Orlando' | 'Dallas';

interface Magnet {
  /** event_cards.id — null only for pool cards (which have no event_cards row yet). */
  eventCardId: string | null;
  eventId: string | null;
  inventoryCaseId: string | null;
  isCustom: boolean;
  customColor?: string;
  /** Real type ("Pinspot") or "Custom" */
  type: string;
  /** "A", "B", … — empty for custom cards */
  letter: string;
  /** "Pinspot A" or the custom name */
  displayName: string;
  stage: Stage | null; // null = pool
  shop?: string;
}

// Drop targets (also dropzone identifiers in the DOM)
type DropTarget =
  | { kind: 'cell'; eventId: string; stage: Stage }
  | { kind: 'pool' };

function dropKey(t: DropTarget): string {
  return t.kind === 'pool' ? 'pool' : `${t.eventId}:${t.stage}`;
}

function magnetKey(m: Magnet): string {
  if (m.eventCardId) return `c:${m.eventCardId}`;
  if (m.inventoryCaseId) return `i:${m.inventoryCaseId}`;
  return `x:${m.type}:${m.letter}`;
}

const CARD_TYPE_ORDER: Record<string, number> = {
  'Pinspot': 1, 'Dacore': 2, 'Pixel Brick': 3, 'AX5': 4, 'AX5 ETC': 5,
  'Pixel Tube': 6, 'AX2': 7, 'Dual Beam': 8, 'Gobo': 9, 'Super Spot': 10,
  'Plutos': 11, 'Chandelier': 12, 'Dome Lights': 13, 'Haze Machines': 14,
  'LED': 15, 'Charging': 16, 'Poles': 17, 'Rigging Kit': 18, 'Pulley': 19,
  'Tabletop': 20, 'First Aid': 21, 'Tools': 22, 'Carts': 23,
  'Circle Brackets': 24, 'Air Wall Track': 25, 'Clamp Brackets Tree': 26,
  'Custom': 99,
};

function sortMagnets(a: Magnet, b: Magnet): number {
  const ao = CARD_TYPE_ORDER[a.type] ?? 50;
  const bo = CARD_TYPE_ORDER[b.type] ?? 50;
  if (ao !== bo) return ao - bo;
  if (a.letter && b.letter) return a.letter.localeCompare(b.letter);
  return a.displayName.localeCompare(b.displayName);
}

// ─── Readiness ────────────────────────────────────────────────────────────────
function readinessFor(cards: Magnet[]): number {
  const staged = cards.filter((c) => c.stage);
  if (staged.length === 0) return 0;
  const weights: Record<Stage, number> = { invoice: 0, charging: 33, prepped: 66, loaded: 100 };
  const sum = staged.reduce((acc, c) => acc + (c.stage ? weights[c.stage] : 0), 0);
  return Math.round(sum / staged.length);
}

// ─── Magnet chip ──────────────────────────────────────────────────────────────
// On mobile (< 600px) we shrink the chip so 4 stage columns + an event label
// all fit on a 360px-wide phone without horizontal scroll.
function MagnetChip({
  magnet,
  onTap,
  draggable,
  onDragStart,
  onDragEnd,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  isDragging,
  dim,
  compact,
}: {
  magnet: Magnet;
  onTap: (m: Magnet, evt: { x: number; y: number }) => void;
  draggable: boolean;
  onDragStart: (m: Magnet, e: React.DragEvent<HTMLButtonElement>) => void;
  onDragEnd: () => void;
  onTouchStart: (m: Magnet, e: React.TouchEvent<HTMLButtonElement>) => void;
  onTouchMove: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onTouchEnd: (e: React.TouchEvent<HTMLButtonElement>) => void;
  isDragging: boolean;
  dim?: boolean;
  /** True for the in-grid chip on mobile — shows letter only to save space. */
  compact?: boolean;
}) {
  const color = getCaseColor(magnet.type, magnet.isCustom ? magnet.customColor : undefined);
  // Compact label keeps the type readable: single-word types take their first
  // 3 chars ("Pinspot" → "Pin"); multi-word types use word initials ("Pixel
  // Brick" → "PB", "Dual Beam" → "DB"). Letter is appended ("Pin B", "PB C").
  const compactType = (() => {
    const words = displayType(magnet.type).split(/\s+/).filter(Boolean);
    if (words.length >= 2) return words.map((w) => w[0]?.toUpperCase() ?? '').join('').slice(0, 3);
    return (words[0] ?? magnet.type).slice(0, 3);
  })();
  const fullLabel = magnet.isCustom
    ? magnet.displayName
    : (magnet.letter ? `${displayType(magnet.type)} ${magnet.letter}` : displayType(magnet.type));
  const label = compact
    ? (magnet.isCustom
        ? magnet.displayName.slice(0, 7)
        : (magnet.letter ? `${compactType} ${magnet.letter}` : compactType))
    : fullLabel;

  // Stable identity across cells so framer-motion animates the chip flying
  // between stages when its stage changes.
  const layoutId = magnetKey(magnet);
  return (
    <motion.button
      type="button"
      layout
      layoutId={layoutId}
      transition={{ layout: { duration: 0.34, ease: EASE_OUT_APPLE } }}
      whileTap={{ scale: 0.94 }}
      draggable={draggable}
      onDragStart={(e) => onDragStart(magnet, e as unknown as React.DragEvent<HTMLButtonElement>)}
      onDragEnd={onDragEnd}
      onTouchStart={(e) => onTouchStart(magnet, e)}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onClick={(e) => {
        haptic('light');
        const rect = (e.currentTarget as HTMLButtonElement).getBoundingClientRect();
        onTap(magnet, { x: rect.left + rect.width / 2 + window.scrollX, y: rect.bottom + window.scrollY });
      }}
      style={{
        appearance: 'none',
        padding: compact ? '4px 7px' : '6px 9px',
        minHeight: compact ? 28 : 32,
        minWidth: compact ? 44 : 48,
        borderRadius: 6,
        background: color.bg,
        border: `1px solid ${color.border}`,
        color: color.text,
        fontFamily: 'var(--font-josefin)',
        fontSize: compact ? 10 : 11,
        letterSpacing: compact ? '0.02em' : '0.04em',
        fontWeight: 500,
        textAlign: 'center',
        cursor: draggable ? 'grab' : 'pointer',
        opacity: isDragging ? 0.4 : dim ? 0.5 : 1,
        boxShadow: `inset 0 1px 0 ${color.highlight}, 0 1px 2px ${color.shadow}`,
        touchAction: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        whiteSpace: 'nowrap',
      }}
      title={fullLabel}
      aria-label={fullLabel}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: compact ? 3 : 5 }}>
        <span aria-hidden style={{ width: compact ? 4 : 6, height: compact ? 4 : 6, borderRadius: '50%', background: color.accent }} />
        {label}
      </span>
    </motion.button>
  );
}

// ─── Cell (an event×stage intersection) ───────────────────────────────────────
function Cell({
  eventId,
  stage,
  magnets,
  onTap,
  draggable,
  draggingKey,
  dragOverKey,
  onDragStart,
  onDragEnd,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onCellDragOver,
  onCellDragLeave,
  onCellDrop,
  compact,
  minHeight,
}: {
  eventId: string;
  stage: Stage;
  magnets: Magnet[];
  onTap: (m: Magnet, evt: { x: number; y: number }) => void;
  draggable: boolean;
  draggingKey: string | null;
  dragOverKey: string | null;
  onDragStart: (m: Magnet, e: React.DragEvent<HTMLButtonElement>) => void;
  onDragEnd: () => void;
  onTouchStart: (m: Magnet, e: React.TouchEvent<HTMLButtonElement>) => void;
  onTouchMove: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onTouchEnd: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onCellDragOver: (t: DropTarget, e: React.DragEvent<HTMLDivElement>) => void;
  onCellDragLeave: (t: DropTarget) => void;
  onCellDrop: (t: DropTarget, e: React.DragEvent<HTMLDivElement>) => void;
  compact: boolean;
  minHeight: number;
}) {
  const target: DropTarget = { kind: 'cell', eventId, stage };
  const key = dropKey(target);
  const isOver = dragOverKey === key;
  const sc = STAGE_COLORS[stage];

  return (
    <div
      data-dropzone
      data-dropzone-kind="cell"
      data-dropzone-event-id={eventId}
      data-dropzone-stage={stage}
      onDragOver={(e) => onCellDragOver(target, e)}
      onDragLeave={() => onCellDragLeave(target)}
      onDrop={(e) => onCellDrop(target, e)}
      style={{
        padding: compact ? 6 : 10,
        minHeight,
        background: isOver ? sc.bg : 'transparent',
        boxShadow: isOver ? `inset 0 0 0 2px ${sc.accent}` : 'inset 0 0 0 1px var(--border-subtle)',
        transition: 'background 200ms ease, box-shadow 200ms ease',
        display: 'flex',
        flexWrap: 'wrap',
        alignContent: 'flex-start',
        gap: compact ? 4 : 6,
        overflow: 'hidden',
      }}
    >
      {magnets.length === 0 ? (
        <span
          aria-hidden
          style={{
            color: isOver ? sc.accent : 'var(--text-faint)',
            fontFamily: 'var(--font-josefin)',
            fontSize: 10,
            letterSpacing: '0.16em',
            textTransform: 'uppercase',
            opacity: isOver ? 1 : 0.45,
            alignSelf: 'center',
            margin: '0 auto',
          }}
        >
          {isOver ? '⤓' : '—'}
        </span>
      ) : (
        magnets.map((m) => (
          <MagnetChip
            key={magnetKey(m)}
            magnet={m}
            onTap={onTap}
            draggable={draggable}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            isDragging={draggingKey === magnetKey(m)}
            compact={compact}
          />
        ))
      )}
    </div>
  );
}

// ─── Move popover ─────────────────────────────────────────────────────────────
function MovePopover({
  magnet,
  anchor,
  events,
  onClose,
  onMove,
  onMoveToPool,
  defaultEventId,
}: {
  magnet: Magnet;
  anchor: { x: number; y: number };
  events: Event[];
  /** Single-event view: pool cards can be staged straight into this event. */
  defaultEventId?: string;
  onClose: () => void;
  onMove: (m: Magnet, eventId: string, stage: Stage) => void;
  onMoveToPool: (m: Magnet) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pickEvent, setPickEvent] = useState(false);
  const [pos, setPos] = useState({ left: anchor.x, top: anchor.y });

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose(); }
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 12;
    const maxLeft = window.scrollX + window.innerWidth - rect.width - pad;
    const left = Math.max(window.scrollX + pad, Math.min(anchor.x - rect.width / 2, maxLeft));
    const wouldOverflow = anchor.y + rect.height > window.scrollY + window.innerHeight - pad;
    const top = wouldOverflow ? Math.max(window.scrollY + pad, anchor.y - rect.height - 30) : anchor.y;
    setPos({ left, top });
  }, [anchor.x, anchor.y, pickEvent]);

  const stageTargetId = magnet.eventId ?? defaultEventId ?? null;
  const currentEvent = events.find((e) => e.id === stageTargetId);
  const targetEvents = events.filter((e) => e.id !== magnet.eventId);

  return (
    <div
      ref={ref}
      style={{
        position: 'absolute',
        left: pos.left,
        top: pos.top,
        zIndex: 60,
        minWidth: 270,
        maxWidth: 320,
        background: 'var(--modal-bg)',
        border: '1px solid var(--border-strong)',
        borderRadius: 12,
        padding: 14,
        boxShadow: '0 30px 60px rgba(0,0,0,0.45)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <div style={{ flex: 1, fontSize: 14, fontWeight: 400, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)' }}>
          {magnet.displayName}
        </div>
        <button onClick={onClose} aria-label="Close" style={{ color: 'var(--text-muted)', background: 'transparent', border: 'none', cursor: 'pointer', padding: 2 }}>
          <X size={14} />
        </button>
      </div>

      {!pickEvent && (
        <>
          <div style={{ fontSize: 9, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', marginBottom: 8 }}>
            Move {currentEvent ? `within ${currentEvent.name}` : 'to'}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            {STAGES.map((stage) => {
              const sc = STAGE_COLORS[stage];
              const active = magnet.stage === stage && magnet.eventId === stageTargetId;
              return (
                <button
                  key={stage}
                  disabled={active || !stageTargetId}
                  onClick={() => stageTargetId && onMove(magnet, stageTargetId, stage)}
                  style={{
                    padding: '10px 10px',
                    borderRadius: 8,
                    border: `1px solid ${active ? sc.accent : 'var(--border)'}`,
                    background: active ? sc.bg : 'var(--surface)',
                    color: 'var(--text-primary)',
                    fontFamily: 'var(--font-josefin)',
                    fontSize: 11,
                    letterSpacing: '0.14em',
                    textTransform: 'uppercase',
                    cursor: active || !stageTargetId ? 'default' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    minHeight: 44,
                    opacity: active ? 0.7 : 1,
                  }}
                >
                  <span aria-hidden style={{ width: 6, height: 6, borderRadius: '50%', background: sc.accent }} />
                  {sc.label}
                </button>
              );
            })}
          </div>

          <div style={{ height: 1, background: 'var(--border-subtle)', margin: '14px 0 10px' }} />

          <button
            onClick={() => setPickEvent(true)}
            disabled={targetEvents.length === 0}
            style={{
              width: '100%',
              padding: '10px 12px',
              borderRadius: 8,
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-josefin)',
              fontSize: 11,
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
              cursor: targetEvents.length === 0 ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              minHeight: 44,
              opacity: targetEvents.length === 0 ? 0.4 : 1,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Move size={13} /> Move to another event
            </span>
            <ChevronRight size={14} />
          </button>

          {magnet.eventCardId && (
            <button
              onClick={() => onMoveToPool(magnet)}
              style={{
                marginTop: 8,
                width: '100%',
                padding: '10px 12px',
                borderRadius: 8,
                border: '1px solid var(--border-subtle)',
                background: 'transparent',
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-josefin)',
                fontSize: 10,
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                cursor: 'pointer',
                minHeight: 40,
              }}
            >
              Return to pool
            </button>
          )}
        </>
      )}

      {pickEvent && (
        <>
          <button
            onClick={() => setPickEvent(false)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)', background: 'transparent', border: 'none', cursor: 'pointer', fontFamily: 'var(--font-josefin)', fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', marginBottom: 12 }}
          >
            <ArrowLeft size={12} /> Back
          </button>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 320, overflowY: 'auto' }}>
            {targetEvents.map((evt) => (
              <div key={evt.id} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 10, background: 'var(--surface)' }}>
                <div style={{ fontSize: 12, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', marginBottom: 8 }}>{evt.name}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                  {STAGES.map((stage) => {
                    const sc = STAGE_COLORS[stage];
                    return (
                      <button
                        key={stage}
                        onClick={() => onMove(magnet, evt.id, stage)}
                        style={{
                          padding: '8px',
                          borderRadius: 6,
                          border: '1px solid var(--border-subtle)',
                          background: 'var(--bg)',
                          color: 'var(--text-primary)',
                          fontFamily: 'var(--font-josefin)',
                          fontSize: 10,
                          letterSpacing: '0.14em',
                          textTransform: 'uppercase',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          minHeight: 36,
                        }}
                      >
                        <span aria-hidden style={{ width: 5, height: 5, borderRadius: '50%', background: sc.accent }} />
                        {sc.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Responsive viewport hook ────────────────────────────────────────────────
function useIsMobile(breakpoint = 640): boolean {
  const [m, setM] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
    const update = () => setM(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [breakpoint]);
  return m;
}

// ─── Main board ───────────────────────────────────────────────────────────────
export default function EventGridBoard({ eventId: soloEventId }: { eventId?: string } = {}) {
  const toast = useToast();
  const { user } = useAuth();
  const toastRef = useRef(toast);
  useEffect(() => { toastRef.current = toast; }, [toast]);

  const isSolo = !!soloEventId;
  const isMobile = useIsMobile(640);

  const [weekend, setWeekend] = useState<WeekendRange>(() => getWeekendRange());
  const [shopFilter, setShopFilter] = useState<ShopFilter>('All');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [events, setEvents] = useState<Event[]>([]);
  const [inventoryCases, setInventoryCases] = useState<InventoryCase[]>([]);
  const [eventCards, setEventCards] = useState<EventCard[]>([]);

  // Move popover
  const [moveTarget, setMoveTarget] = useState<{ magnet: Magnet; anchor: { x: number; y: number } } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Custom card creation
  const [customOpen, setCustomOpen] = useState(false);

  // Drag state
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const draggingMagnetRef = useRef<Magnet | null>(null);
  const touchRef = useRef<{ magnet: Magnet; startX: number; startY: number; moved: boolean; ghost?: HTMLElement } | null>(null);
  const tapSuppressUntilRef = useRef<number>(0);

  // Reset stuck drag state on dragend anywhere
  useEffect(() => {
    function clear() {
      draggingMagnetRef.current = null;
      if (touchRef.current?.ghost) touchRef.current.ghost.remove();
      touchRef.current = null;
      tapSuppressUntilRef.current = Date.now() + 200;
      setDraggingKey(null);
      setDragOverKey(null);
    }
    document.addEventListener('dragend', clear);
    document.addEventListener('drop', clear);
    window.addEventListener('blur', clear);
    return () => {
      document.removeEventListener('dragend', clear);
      document.removeEventListener('drop', clear);
      window.removeEventListener('blur', clear);
    };
  }, []);

  // ─── Data load ────────────────────────────────────────────────────────────
  const loadData = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true); else setRefreshing(true);
    try {
      const [eventsRes, invRes] = await Promise.all([
        soloEventId
          ? supabase.from('events').select('*').eq('id', soloEventId).limit(1)
          : supabase.from('events').select('*').is('archived_at', null),
        supabase.from('inventory_cases').select('*').order('sort_order', { ascending: true }),
      ]);
      if (eventsRes.error) throw eventsRes.error;
      if (invRes.error) throw invRes.error;

      const all = eventsRes.data as Event[];
      const visible = soloEventId ? all : all.filter((e) => eventOverlapsWeekend(e, weekend));
      setEvents(visible);
      setInventoryCases(invRes.data as InventoryCase[]);

      if (visible.length === 0) {
        setEventCards([]);
      } else {
        const { data: ec, error: ecErr } = await supabase
          .from('event_cards')
          .select('*')
          .in('event_id', visible.map((e) => e.id));
        if (ecErr) throw ecErr;
        setEventCards(ec as EventCard[]);
      }
    } catch (err) {
      console.error('[grid board] load failed', err);
      toastRef.current.error('Could not load board', err instanceof Error ? err.message : 'Check connection');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [weekend, soloEventId]);

  useEffect(() => { loadData(true); }, [loadData]);

  // ─── Derived: magnets per (event, stage) ──────────────────────────────────
  const { byCell, poolMagnets, totalsByEvent } = useMemo(() => {
    const invById = new Map(inventoryCases.map((i) => [i.id, i]));
    const byCell = new Map<string, Magnet[]>();
    const totalsByEvent = new Map<string, Magnet[]>();
    for (const e of events) totalsByEvent.set(e.id, []);

    const stagedInvByEvent = new Map<string, Set<string>>(); // event_id → set of inventory_case_ids
    for (const e of events) stagedInvByEvent.set(e.id, new Set());

    for (const ec of eventCards) {
      const evtTotals = totalsByEvent.get(ec.event_id);
      if (!evtTotals) continue;

      if (ec.is_custom) {
        const mag: Magnet = {
          eventCardId: ec.id,
          eventId: ec.event_id,
          inventoryCaseId: null,
          isCustom: true,
          customColor: ec.custom_color ?? undefined,
          type: 'Custom',
          letter: '',
          displayName: ec.custom_name ?? 'Custom',
          stage: ec.stage ?? null,
        };
        evtTotals.push(mag);
        if (mag.stage) {
          const k = dropKey({ kind: 'cell', eventId: ec.event_id, stage: mag.stage });
          const arr = byCell.get(k) ?? [];
          arr.push(mag);
          byCell.set(k, arr);
        }
        continue;
      }

      if (!ec.inventory_case_id) continue;
      const inv = invById.get(ec.inventory_case_id);
      if (!inv) continue;
      if (shopFilter !== 'All' && inv.shop !== shopFilter) continue;

      const mag: Magnet = {
        eventCardId: ec.id,
        eventId: ec.event_id,
        inventoryCaseId: inv.id,
        isCustom: false,
        type: inv.type,
        letter: inv.letter,
        displayName: `${displayType(inv.type)} ${inv.letter}`.trim(),
        stage: ec.stage ?? null,
        shop: inv.shop,
      };
      evtTotals.push(mag);
      stagedInvByEvent.get(ec.event_id)?.add(inv.id);

      if (mag.stage) {
        const k = dropKey({ kind: 'cell', eventId: ec.event_id, stage: mag.stage });
        const arr = byCell.get(k) ?? [];
        arr.push(mag);
        byCell.set(k, arr);
      }
    }

    // Sort each cell
    for (const [k, arr] of byCell) {
      arr.sort(sortMagnets);
      byCell.set(k, arr);
    }

    // Pool = every real inventory case (filtered by shop) that isn't already
    // staged in ANY of the displayed events.
    const stagedAnywhere = new Set<string>();
    for (const set of stagedInvByEvent.values()) for (const id of set) stagedAnywhere.add(id);

    const pool: Magnet[] = inventoryCases
      .filter((inv) => (shopFilter === 'All' || inv.shop === shopFilter) && !stagedAnywhere.has(inv.id))
      .map((inv) => ({
        eventCardId: null,
        eventId: null,
        inventoryCaseId: inv.id,
        isCustom: false,
        type: inv.type,
        letter: inv.letter,
        displayName: `${displayType(inv.type)} ${inv.letter}`.trim(),
        stage: null,
        shop: inv.shop,
      }));
    pool.sort(sortMagnets);

    return { byCell, poolMagnets: pool, totalsByEvent };
  }, [events, eventCards, inventoryCases, shopFilter]);

  // ─── Move actions ─────────────────────────────────────────────────────────
  const moveMagnet = useCallback(async (m: Magnet, eventId: string, stage: Stage) => {
    if (m.stage === stage && m.eventId === eventId) return;
    const key = magnetKey(m);
    setBusyKey(key);
    haptic('medium'); // physical feedback the moment the move commits

    try {
      if (m.eventCardId) {
        // Updating an existing event_cards row
        if (m.isCustom && m.eventId && m.eventId !== eventId) {
          toastRef.current.error('Custom card', 'Custom cards stay with their event. Make a new one if you need it elsewhere.');
          setBusyKey(null);
          return;
        }
        const patch: Record<string, unknown> = { stage };
        if (!m.isCustom && m.eventId !== eventId) patch.event_id = eventId;
        patch.last_updated_by = user?.name ?? null;
        patch.last_updated_at = new Date().toISOString();

        const { data, error } = await supabase
          .from('event_cards')
          .update(patch)
          .eq('id', m.eventCardId)
          .select('*');
        if (error) throw error;
        if (!data || data.length === 0) throw new Error('Update returned no rows — RLS issue?');

        const row = data[0] as EventCard;
        setEventCards((prev) => prev.map((ec) => (ec.id === row.id ? row : ec)));
      } else {
        // Pool → staged: insert a fresh event_cards row
        if (!m.inventoryCaseId) throw new Error('Missing inventory case id');
        const { data, error } = await supabase
          .from('event_cards')
          .insert({
            event_id: eventId,
            inventory_case_id: m.inventoryCaseId,
            stage,
            is_custom: false,
            last_updated_by: user?.name ?? null,
            last_updated_at: new Date().toISOString(),
          })
          .select('*')
          .single();
        if (error) throw error;
        setEventCards((prev) => [...prev, data as EventCard]);
      }
    } catch (err) {
      console.error('[grid board] move failed', err);
      toastRef.current.error('Move failed', err instanceof Error ? err.message : 'Try again');
    } finally {
      setBusyKey(null);
      setMoveTarget(null);
    }
  }, [user]);

  // ─── Create custom card ──────────────────────────────────────────────────
  const createCustomCard = useCallback(async (input: { eventId: string; stage: Stage; name: string; color: string }) => {
    try {
      const { data, error } = await supabase
        .from('event_cards')
        .insert({
          event_id: input.eventId,
          is_custom: true,
          custom_name: input.name,
          custom_color: input.color,
          stage: input.stage,
          last_updated_by: user?.name ?? null,
          last_updated_at: new Date().toISOString(),
        })
        .select('*')
        .single();
      if (error) throw error;
      setEventCards((prev) => [...prev, data as EventCard]);
      const ev = events.find((e) => e.id === input.eventId);
      toastRef.current.success(
        `${STAGE_META[input.stage].label} · ${ev?.name ?? 'event'}`,
        input.name,
      );
      return true;
    } catch (err) {
      console.error('[grid board] create custom failed', err);
      toastRef.current.error('Could not create card', err instanceof Error ? err.message : 'Please try again');
      return false;
    }
  }, [user, events]);

  const returnToPool = useCallback(async (m: Magnet) => {
    if (!m.eventCardId) return;
    const key = magnetKey(m);
    setBusyKey(key);
    try {
      if (m.isCustom) {
        // Custom cards: returning to pool means deletion
        const { error } = await supabase.from('event_cards').delete().eq('id', m.eventCardId);
        if (error) throw error;
        setEventCards((prev) => prev.filter((ec) => ec.id !== m.eventCardId));
      } else {
        const { data, error } = await supabase
          .from('event_cards')
          .delete()
          .eq('id', m.eventCardId)
          .select('id');
        if (error) throw error;
        if (!data || data.length === 0) throw new Error('Delete returned no rows — RLS issue?');
        setEventCards((prev) => prev.filter((ec) => ec.id !== m.eventCardId));
      }
    } catch (err) {
      console.error('[grid board] return-to-pool failed', err);
      toastRef.current.error('Could not return', err instanceof Error ? err.message : 'Try again');
    } finally {
      setBusyKey(null);
      setMoveTarget(null);
    }
  }, []);

  // ─── Tap handler (suppressed right after a drop) ──────────────────────────
  const handleTap = useCallback((m: Magnet, anchor: { x: number; y: number }) => {
    if (Date.now() < tapSuppressUntilRef.current) return;
    setMoveTarget({ magnet: m, anchor });
  }, []);

  // ─── HTML5 drag (desktop) ─────────────────────────────────────────────────
  const handleDragStart = useCallback((m: Magnet, e: React.DragEvent<HTMLButtonElement>) => {
    draggingMagnetRef.current = m;
    setDraggingKey(magnetKey(m));
    try { e.dataTransfer.setData('text/plain', magnetKey(m)); } catch { /* noop */ }
    e.dataTransfer.effectAllowed = 'move';
  }, []);
  const handleDragEnd = useCallback(() => {
    tapSuppressUntilRef.current = Date.now() + 200;
    setDraggingKey(null);
    setDragOverKey(null);
    draggingMagnetRef.current = null;
  }, []);

  const handleCellDragOver = useCallback((t: DropTarget, e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverKey(dropKey(t));
  }, []);
  const handleCellDragLeave = useCallback((t: DropTarget) => {
    setDragOverKey((k) => (k === dropKey(t) ? null : k));
  }, []);
  const handleCellDrop = useCallback((t: DropTarget, e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const m = draggingMagnetRef.current;
    setDragOverKey(null);
    if (!m) return;
    if (t.kind === 'pool') {
      returnToPool(m);
    } else {
      moveMagnet(m, t.eventId, t.stage);
    }
  }, [moveMagnet, returnToPool]);

  // ─── Touch drag (mobile) ──────────────────────────────────────────────────
  const handleTouchStart = useCallback((m: Magnet, e: React.TouchEvent<HTMLButtonElement>) => {
    const t = e.touches[0];
    touchRef.current = { magnet: m, startX: t.clientX, startY: t.clientY, moved: false };
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent<HTMLButtonElement>) => {
    const ref = touchRef.current;
    if (!ref) return;
    const t = e.touches[0];
    const dx = t.clientX - ref.startX;
    const dy = t.clientY - ref.startY;
    if (!ref.moved && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      ref.moved = true;
      setDraggingKey(magnetKey(ref.magnet));
      // Create a tiny ghost so the finger has visual feedback
      const ghost = document.createElement('div');
      const color = getCaseColor(ref.magnet.type, ref.magnet.isCustom ? ref.magnet.customColor : undefined);
      ghost.textContent = ref.magnet.displayName;
      ghost.style.cssText = `position: fixed; z-index: 9999; padding: 6px 10px; border-radius: 7px; background: ${color.bg}; border: 1px solid ${color.accent}; color: ${color.text}; font-family: var(--font-josefin); font-size: 11px; pointer-events: none; box-shadow: 0 6px 20px rgba(0,0,0,0.5); transform: translate(-50%, -110%);`;
      document.body.appendChild(ghost);
      ref.ghost = ghost;
    }
    if (ref.moved && ref.ghost) {
      ref.ghost.style.left = `${t.clientX}px`;
      ref.ghost.style.top = `${t.clientY}px`;
      e.preventDefault();
      // Find what's under the finger
      const el = document.elementFromPoint(t.clientX, t.clientY);
      const zone = el?.closest('[data-dropzone]') as HTMLElement | null;
      if (zone) {
        const kind = zone.dataset.dropzoneKind;
        if (kind === 'pool') setDragOverKey(dropKey({ kind: 'pool' }));
        else if (kind === 'cell') {
          const eid = zone.dataset.dropzoneEventId!;
          const stage = zone.dataset.dropzoneStage as Stage;
          setDragOverKey(dropKey({ kind: 'cell', eventId: eid, stage }));
        }
      } else {
        setDragOverKey(null);
      }
    }
  }, []);

  const handleTouchEnd = useCallback((e: React.TouchEvent<HTMLButtonElement>) => {
    const ref = touchRef.current;
    if (!ref) return;
    const finger = e.changedTouches[0];
    const m = ref.magnet;
    const moved = ref.moved;

    if (ref.ghost) { ref.ghost.remove(); ref.ghost = undefined; }
    touchRef.current = null;
    setDraggingKey(null);
    setDragOverKey(null);

    if (!moved) return; // it was a tap — let onClick handle it

    tapSuppressUntilRef.current = Date.now() + 250;

    const el = document.elementFromPoint(finger.clientX, finger.clientY);
    const zone = el?.closest('[data-dropzone]') as HTMLElement | null;
    if (!zone) return;
    const kind = zone.dataset.dropzoneKind;
    if (kind === 'pool') {
      returnToPool(m);
    } else if (kind === 'cell') {
      const eid = zone.dataset.dropzoneEventId!;
      const stage = zone.dataset.dropzoneStage as Stage;
      moveMagnet(m, eid, stage);
    }
  }, [moveMagnet, returnToPool]);

  // ─── Layout ───────────────────────────────────────────────────────────────
  // Width budget for the grid columns. On mobile we share the viewport between
  // an event label column (or omit it in solo mode) and 4 stage columns, with
  // NO horizontal scroll. On desktop we give each column more breathing room.
  // Cell minimum heights are bumped well above the magnet height so empty cells
  // still feel like a real "slot" you can drop into.
  const showEventLabelCol = !isSolo;
  const eventLabelColPx = isMobile ? 60 : 132;
  const cellMinHeight = isMobile ? 120 : (isSolo ? 320 : 180);
  const gridCols = showEventLabelCol
    ? `${eventLabelColPx}px repeat(${STAGES.length}, minmax(0, 1fr))`
    : `repeat(${STAGES.length}, minmax(0, 1fr))`;

  return (
    <LayoutGroup id="event-grid-board">
    <div style={{ padding: '0 12px 80px' }}>
      {/* ─── Top bar (hidden in solo mode — page header owns the chrome) ─── */}
      {!isSolo && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            padding: '14px 0 14px',
            borderBottom: '1px solid var(--border-subtle)',
            marginBottom: 12,
            position: 'sticky',
            top: 0,
            zIndex: 5,
            background: 'var(--bg)',
          }}
        >
          <button onClick={() => setWeekend((w) => shiftWeekend(w, -1))} aria-label="Previous weekend" className="master-nav-btn" style={navBtn}>
            <ChevronLeft size={14} />
          </button>
          <div style={{ flex: '0 0 auto' }}>
            <div style={{ fontSize: 9, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}>Weekend</div>
            <div style={{ fontSize: 13, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)' }}>{weekend.label}</div>
          </div>
          <button onClick={() => setWeekend((w) => shiftWeekend(w, 1))} aria-label="Next weekend" className="master-nav-btn" style={navBtn}>
            <ChevronRight size={14} />
          </button>
          <button onClick={() => setWeekend(getWeekendRange())} className="master-nav-btn" style={{ ...navBtn, padding: '0 12px', width: 'auto', fontFamily: 'var(--font-josefin)', fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase' }}>
            This
          </button>

          <div style={{ flex: 1 }} />

          <div style={{ display: 'inline-flex', gap: 4, padding: 3, background: 'var(--surface-elevated)', borderRadius: 8 }}>
            {(['All', 'Orlando', 'Dallas'] as ShopFilter[]).map((s) => (
              <button
                key={s}
                onClick={() => setShopFilter(s)}
                style={{
                  padding: '6px 10px',
                  borderRadius: 6,
                  background: shopFilter === s ? 'var(--surface)' : 'transparent',
                  border: shopFilter === s ? '1px solid var(--border)' : '1px solid transparent',
                  color: shopFilter === s ? 'var(--text-primary)' : 'var(--text-muted)',
                  fontFamily: 'var(--font-josefin)',
                  fontSize: 10,
                  letterSpacing: '0.16em',
                  textTransform: 'uppercase',
                  cursor: 'pointer',
                  minHeight: 32,
                }}
              >
                {s}
              </button>
            ))}
          </div>

          <button
            onClick={() => setCustomOpen(true)}
            disabled={events.length === 0}
            className="master-nav-btn"
            style={{ ...navBtn, width: 'auto', padding: '0 12px', gap: 6, color: events.length === 0 ? 'var(--text-dim)' : 'var(--text-primary)', opacity: events.length === 0 ? 0.5 : 1 }}
            title="Add a custom card"
          >
            <Plus size={13} />
            <span style={{ fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', fontFamily: 'var(--font-josefin)' }}>Custom</span>
          </button>

          <button onClick={() => loadData(false)} aria-label="Refresh" className="master-nav-btn" style={navBtn} title="Refresh">
            <RefreshCcw size={13} className={refreshing ? 'animate-spin' : undefined} />
          </button>
        </div>
      )}

      {/* Solo-mode toolbar: just refresh + custom — header above owns the rest */}
      {isSolo && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0 14px' }}>
          <button
            onClick={() => setCustomOpen(true)}
            disabled={events.length === 0}
            style={{ ...navBtn, width: 'auto', padding: '0 14px', gap: 8, color: events.length === 0 ? 'var(--text-dim)' : 'var(--text-primary)' }}
            title="Add a custom card"
          >
            <Plus size={14} />
            <span style={{ fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', fontFamily: 'var(--font-josefin)' }}>Add custom card</span>
          </button>
          <div style={{ flex: 1 }} />
          <button onClick={() => loadData(false)} aria-label="Refresh" style={navBtn} title="Refresh">
            <RefreshCcw size={13} className={refreshing ? 'animate-spin' : undefined} />
          </button>
        </div>
      )}

      {/* ─── Loading / empty ─────────────────────────────────────────────── */}
      {loading ? (
        <div style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading…</div>
      ) : events.length === 0 ? (
        <div style={{ padding: '56px 20px', textAlign: 'center', border: '1px dashed var(--border)', borderRadius: 12, background: 'var(--surface)', color: 'var(--text-muted)', fontSize: 13, fontFamily: 'var(--font-urbanist)' }}>
          {isSolo ? 'Event not found.' : `No active events for ${weekend.label}. Use the arrows to try a different weekend.`}
        </div>
      ) : (
        <>
          {/* ─── Grid (no horizontal scroll on mobile) ─────────────────── */}
          <div
            style={{
              borderRadius: 12,
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04), 0 4px 18px rgba(0,0,0,0.18)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: gridCols,
                width: '100%',
              }}
            >
              {/* Header row */}
              {showEventLabelCol && (
                <div style={headerCell}>
                  <span style={{ fontSize: 9, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'var(--text-faint)', fontFamily: 'var(--font-josefin)' }}>
                    Event
                  </span>
                </div>
              )}
              {STAGES.map((stage) => {
                const meta = STAGE_META[stage];
                const sc = STAGE_COLORS[stage];
                return (
                  <div key={stage} style={{ ...headerCell, background: sc.bg }}>
                    <span aria-hidden style={{ width: 6, height: 6, borderRadius: '50%', background: sc.accent, flexShrink: 0 }} />
                    <span style={{ fontSize: isMobile ? 9 : 10, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {meta.label}
                    </span>
                  </div>
                );
              })}

              {/* Event rows */}
              {events.map((evt) => {
                const evtMagnets = totalsByEvent.get(evt.id) ?? [];
                const readiness = readinessFor(evtMagnets);
                const dateStr = evt.event_start_date
                  ? new Date(evt.event_start_date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
                  : null;
                return (
                  <RowFragment key={evt.id}>
                    {showEventLabelCol && (
                      <div style={eventLabelCell}>
                        <Link href={`/events/${evt.id}`} style={{ display: 'block', fontSize: isMobile ? 10 : 12, fontWeight: 400, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', lineHeight: 1.15, letterSpacing: '0.01em', overflow: 'hidden', textOverflow: 'ellipsis', wordBreak: 'break-word' }}>
                          {evt.name}
                        </Link>
                        {!isMobile && (
                          <div style={{ marginTop: 4, fontSize: 9, color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                            {evt.primary_shop ?? ''}
                            {evt.primary_shop && dateStr ? ' · ' : ''}
                            {dateStr ?? ''}
                          </div>
                        )}
                        <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
                          <span style={{ flex: 1, height: 3, background: 'var(--border-subtle)', borderRadius: 2, overflow: 'hidden', position: 'relative' }}>
                            <span style={{ position: 'absolute', inset: 0, width: `${readiness}%`, background: readiness >= 80 ? 'rgb(120,200,140)' : readiness >= 40 ? 'rgb(220,180,100)' : 'rgba(255,255,255,0.35)', transition: 'width 280ms ease' }} />
                          </span>
                          <span style={{ fontSize: 9, color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}>{readiness}%</span>
                        </div>
                      </div>
                    )}

                    {STAGES.map((stage) => {
                      const cell = byCell.get(dropKey({ kind: 'cell', eventId: evt.id, stage })) ?? [];
                      return (
                        <Cell
                          key={stage}
                          eventId={evt.id}
                          stage={stage}
                          magnets={cell}
                          onTap={handleTap}
                          draggable
                          draggingKey={draggingKey}
                          dragOverKey={dragOverKey}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onTouchStart={handleTouchStart}
                          onTouchMove={handleTouchMove}
                          onTouchEnd={handleTouchEnd}
                          onCellDragOver={handleCellDragOver}
                          onCellDragLeave={handleCellDragLeave}
                          onCellDrop={handleCellDrop}
                          compact={isMobile}
                          minHeight={cellMinHeight}
                        />
                      );
                    })}
                  </RowFragment>
                );
              })}
            </div>
          </div>

          {/* ─── Mega pool ────────────────────────────────────────────── */}
          <div
            data-dropzone
            data-dropzone-kind="pool"
            onDragOver={(e) => handleCellDragOver({ kind: 'pool' }, e)}
            onDragLeave={() => handleCellDragLeave({ kind: 'pool' })}
            onDrop={(e) => handleCellDrop({ kind: 'pool' }, e)}
            style={{
              marginTop: 24,
              padding: 14,
              borderRadius: 12,
              border: dragOverKey === 'pool' ? '1px solid var(--accent)' : '1px dashed var(--border)',
              background: dragOverKey === 'pool' ? 'rgba(var(--accent-rgb),0.06)' : 'var(--surface)',
              transition: 'background 200ms ease, border-color 200ms ease',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <Layers size={13} style={{ color: 'var(--text-muted)' }} />
              <span style={{ fontSize: 10, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}>
                Inventory pool
              </span>
              <span style={{ color: 'var(--text-faint)', fontSize: 11 }}>{poolMagnets.length}</span>
            </div>
            {poolMagnets.length === 0 ? (
              <div style={{ fontSize: 11, color: 'var(--text-faint)', fontStyle: 'italic', fontFamily: 'var(--font-urbanist)' }}>
                All cases are staged on an event.
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: isMobile ? 4 : 6 }}>
                {poolMagnets.map((m) => (
                  <MagnetChip
                    key={magnetKey(m)}
                    magnet={m}
                    onTap={handleTap}
                    draggable
                    onDragStart={handleDragStart}
                    onDragEnd={handleDragEnd}
                    onTouchStart={handleTouchStart}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                    isDragging={draggingKey === magnetKey(m)}
                    dim={busyKey === magnetKey(m)}
                    compact={isMobile}
                  />
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {moveTarget && (
        <MovePopover
          magnet={moveTarget.magnet}
          anchor={moveTarget.anchor}
          events={events}
          onClose={() => setMoveTarget(null)}
          onMove={moveMagnet}
          onMoveToPool={returnToPool}
          defaultEventId={soloEventId}
        />
      )}

      {customOpen && (
        <CustomCardModal
          events={events}
          defaultEventId={soloEventId ?? events[0]?.id}
          lockEvent={isSolo}
          onClose={() => setCustomOpen(false)}
          onCreate={async (input) => {
            const ok = await createCustomCard(input);
            if (ok) setCustomOpen(false);
          }}
        />
      )}
    </div>
    </LayoutGroup>
  );
}

// ─── Inline style atoms ───────────────────────────────────────────────────────
const navBtn: React.CSSProperties = {
  width: 36,
  height: 36,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: 8,
  border: '1px solid var(--border)',
  background: 'var(--surface)',
  color: 'var(--text-muted)',
  cursor: 'pointer',
};

const headerCell: React.CSSProperties = {
  position: 'sticky',
  top: 0,
  zIndex: 4,
  background: 'var(--surface)',
  borderBottom: '1px solid var(--border)',
  padding: '10px 8px',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
};

const eventLabelCell: React.CSSProperties = {
  position: 'sticky',
  left: 0,
  zIndex: 3,
  background: 'var(--surface)',
  borderRight: '1px solid var(--border)',
  borderBottom: '1px solid var(--border-subtle)',
  padding: '10px 8px',
};

// Stage cells need a bottom border so rows look tidy
// (added via inset shadow on the Cell component itself).
function RowFragment({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

// ─── Custom card modal ───────────────────────────────────────────────────────
const CUSTOM_COLORS = [
  '#7AAAD4', '#D4AA7A', '#7ABB94', '#AA8ED4',
  '#D48A7A', '#7AAEDD', '#B85B72', '#7AD4D4',
  '#D4C07A', '#7A94D4', '#AAAADD', '#7ADD7A',
];

function CustomCardModal({
  events,
  defaultEventId,
  lockEvent,
  onClose,
  onCreate,
}: {
  events: Event[];
  defaultEventId: string | undefined;
  lockEvent: boolean;
  onClose: () => void;
  onCreate: (input: { eventId: string; stage: Stage; name: string; color: string }) => Promise<void> | void;
}) {
  const [name, setName] = useState('');
  const [color, setColor] = useState(CUSTOM_COLORS[0]);
  const [eventId, setEventId] = useState(defaultEventId ?? '');
  const [stage, setStage] = useState<Stage>('invoice');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) { setError('Name required'); return; }
    if (!eventId) { setError('Pick an event'); return; }
    setBusy(true);
    setError(null);
    await onCreate({ eventId, stage, name: name.trim(), color });
    setBusy(false);
  }

  return (
    <div
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.78)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 100, padding: 16,
      }}
      onClick={busy ? undefined : onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'var(--surface)', border: '1px solid var(--border)',
          borderRadius: 14, padding: 22, maxWidth: 460, width: '100%',
          maxHeight: '90vh', overflowY: 'auto',
          boxShadow: '0 30px 60px rgba(0,0,0,0.4)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <h2 style={{ fontSize: 17, fontWeight: 300, fontFamily: 'var(--font-josefin)', color: 'var(--text-primary)', margin: 0 }}>
            New custom card
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" style={{ color: 'var(--text-dim)', background: 'transparent', border: 'none', cursor: 'pointer', padding: 2 }}>
            <X size={16} />
          </button>
        </div>

        {!lockEvent && events.length > 1 && (
          <div style={{ marginBottom: 14 }}>
            <label style={modalLabel}>Event</label>
            <select
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
              disabled={busy}
              style={{ ...modalInput, cursor: 'pointer' }}
            >
              {events.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </div>
        )}

        <div style={{ marginBottom: 14 }}>
          <label style={modalLabel}>Name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Confetti cannon, Sparklers"
            disabled={busy}
            autoFocus
            style={modalInput}
          />
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={modalLabel}>Stage</label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 6 }}>
            {STAGES.map((s) => {
              const sc = STAGE_COLORS[s];
              const active = stage === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStage(s)}
                  disabled={busy}
                  style={{
                    padding: '10px 8px', borderRadius: 8, minHeight: 40,
                    border: `1px solid ${active ? sc.accent : 'var(--border)'}`,
                    background: active ? sc.bg : 'var(--bg)',
                    color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                    fontFamily: 'var(--font-josefin)', fontSize: 10,
                    letterSpacing: '0.16em', textTransform: 'uppercase',
                    cursor: 'pointer',
                  }}
                >
                  {sc.label}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <label style={modalLabel}>Color</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6 }}>
            {CUSTOM_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                disabled={busy}
                aria-label={`Color ${c}`}
                style={{
                  height: 32,
                  borderRadius: 6,
                  background: c,
                  border: color === c ? '2px solid #fff' : '1px solid rgba(255,255,255,0.15)',
                  boxShadow: color === c ? `0 0 0 2px ${c}55` : 'none',
                  cursor: 'pointer',
                }}
              />
            ))}
          </div>
        </div>

        {error && (
          <div style={{ marginBottom: 12, padding: '8px 10px', borderRadius: 8, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: 'rgb(239,68,68)', fontFamily: 'var(--font-urbanist)', fontSize: 12 }}>
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={busy || !name.trim() || !eventId}
          style={{
            width: '100%', padding: '12px 16px', borderRadius: 8,
            background: busy || !name.trim() || !eventId ? 'rgba(255,255,255,0.04)' : 'rgb(196,154,42)',
            color: busy || !name.trim() || !eventId ? 'var(--text-dim)' : '#0a0a0a',
            border: 'none',
            fontFamily: 'var(--font-josefin)', fontSize: 11,
            letterSpacing: '0.22em', textTransform: 'uppercase', fontWeight: 500,
            cursor: busy || !name.trim() || !eventId ? 'not-allowed' : 'pointer',
            minHeight: 44,
          }}
        >
          {busy ? 'Adding…' : 'Add card'}
        </button>
      </form>
    </div>
  );
}

const modalLabel: React.CSSProperties = {
  display: 'block',
  fontSize: 10,
  letterSpacing: '0.22em',
  textTransform: 'uppercase',
  color: 'var(--text-muted)',
  fontFamily: 'var(--font-josefin)',
  marginBottom: 6,
};

const modalInput: React.CSSProperties = {
  width: '100%',
  background: 'var(--surface-elevated)',
  border: '1px solid var(--border)',
  color: 'var(--text-primary)',
  padding: '10px 12px',
  borderRadius: 8,
  fontFamily: 'var(--font-urbanist)',
  fontSize: 14,
  outline: 'none',
  colorScheme: 'dark',
};

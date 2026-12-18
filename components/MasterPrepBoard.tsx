'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft, ChevronLeft, ChevronRight, RefreshCcw, Search, X, CheckCircle2,
  Package, Loader2, Move, Plus,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Event, EventCard, InventoryCase, Stage, STAGES, STAGE_META } from '@/lib/types';
import { getCaseColor } from '@/lib/caseColors';
import { getWeekendRange, shiftWeekend, eventOverlapsWeekend, WeekendRange } from '@/lib/weekend';
import { useToast } from '@/lib/toastContext';
import { playCardMove } from '@/lib/sounds';

// ─── Types ───────────────────────────────────────────────────────────────────
type ShopFilter = 'All' | 'Orlando' | 'Dallas';

interface PoolCard {
  kind: 'pool';
  inventoryCaseId: string;
  /** Pool cards are never custom — custom cards are event-scoped only */
  isCustom: false;
  customColor?: undefined;
  type: string;
  letter: string;
  displayName: string;
  shop: string;
  standardCount: number;
  actualCount: number;
}

interface StagedCard {
  kind: 'staged';
  eventCardId: string;
  eventId: string;
  /** Undefined for custom (event-scoped) cards */
  inventoryCaseId?: string;
  /** True when this is an event_cards row flagged is_custom */
  isCustom: boolean;
  /** Custom card accent color (set when isCustom) */
  customColor?: string;
  /** User-visible label: "Pinspot" or the custom name for custom cards */
  type: string;
  /** Letter designator for real cases; empty string for custom */
  letter: string;
  /** Display name — real case: "Pinspot A"; custom: the typed name */
  displayName: string;
  /** Origin shop for inventory cases; undefined for custom */
  shop?: string;
  stage: Stage;
  standardCount: number;
  actualCount: number;
}

type AnyCard = PoolCard | StagedCard;

interface MoveTarget {
  card: AnyCard;
  anchor: { x: number; y: number };
  /** Current notes for this card (only set for staged cards). */
  currentNotes?: string;
  /** Current per-event Dual Beam cover color (staged Dual Beam cards only). */
  currentCoverColor?: string;
}

interface CardDetailsPatch {
  notes?: string | null;
  dual_beam_cover_color?: string | null;
}

/** A drop target — either a specific event+stage, or the mega pool. */
type DropTarget =
  | { kind: 'stage'; eventId: string; stage: Stage }
  | { kind: 'pool' };

function dropKey(t: DropTarget): string {
  return t.kind === 'pool' ? 'pool' : `${t.eventId}:${t.stage}`;
}

// ─── Type sort order (matches EventBoard convention) ─────────────────────────
const CARD_TYPE_ORDER: Record<string, number> = {
  'Pinspot': 1, 'Dacore': 2, 'Pixel Brick': 3, 'AX5': 4, 'AX5 ETC': 5,
  'Pixel Tube': 6, 'AX2': 7, 'Dual Beam': 8, 'Gobo': 9, 'Super Spot': 10,
  'Plutos': 11, 'Chandelier': 12, 'Dome Lights': 13, 'Haze Machines': 14,
  'LED': 15, 'Charging': 16, 'Poles': 17, 'Rigging Kit': 18, 'Pulley': 19,
  'Tabletop': 20, 'First Aid': 21, 'Tools': 22, 'Carts': 23,
  'Circle Brackets': 24, 'Air Wall Track': 25, 'Clamp Brackets Tree': 26,
};

function sortByType<T extends { type: string; letter: string; displayName?: string }>(a: T, b: T): number {
  const ao = CARD_TYPE_ORDER[a.type] ?? 99;
  const bo = CARD_TYPE_ORDER[b.type] ?? 99;
  if (ao !== bo) return ao - bo;
  // For real cases, sort by letter. For custom cards (letter === ''), fall
  // back to displayName so they group alphabetically by name.
  if (a.letter && b.letter) return a.letter.localeCompare(b.letter);
  return (a.displayName ?? '').localeCompare(b.displayName ?? '');
}

// ─── Compact pill card — dense, lots fit on screen ──────────────────────────
function PillCard({
  card,
  onClick,
  selected,
  compact = false,
  draggable,
  onDragStart,
  onDragEnd,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onTouchCancel,
  isDragging,
}: {
  card: AnyCard;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  selected?: boolean;
  compact?: boolean;
  draggable?: boolean;
  onDragStart?: (card: AnyCard, e: React.DragEvent<HTMLButtonElement>) => void;
  onDragEnd?: () => void;
  onTouchStart?: (card: AnyCard, e: React.TouchEvent<HTMLButtonElement>) => void;
  onTouchMove?: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onTouchEnd?: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onTouchCancel?: () => void;
  isDragging?: boolean;
}) {
  // Custom cards get their color from the user-picked customColor; real
  // cases fall back to the type palette in getCaseColor.
  const color = getCaseColor(card.type, card.customColor);
  const partial = !card.isCustom && card.actualCount > 0 && card.actualCount < card.standardCount;
  const missing = !card.isCustom && card.actualCount === 0 && card.standardCount > 0;

  return (
    <button
      onClick={onClick}
      draggable={draggable}
      onDragStart={onDragStart ? (e) => onDragStart(card, e) : undefined}
      onDragEnd={onDragEnd}
      onTouchStart={onTouchStart ? (e) => onTouchStart(card, e) : undefined}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchCancel}
      className="master-pill"
      data-selected={selected || undefined}
      data-dragging={isDragging || undefined}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: compact ? '5px 9px 5px 8px' : '6px 12px 6px 10px',
        borderRadius: 8,
        background: color.bg,
        border: `1px solid ${color.border}`,
        color: color.text,
        fontFamily: 'var(--font-josefin)',
        fontSize: compact ? 11 : 12,
        fontWeight: 400,
        letterSpacing: '0.03em',
        cursor: draggable ? 'grab' : 'pointer',
        // touch-action: none prevents the browser from hijacking the touch
        // for scrolling so our touch handlers can drive the drag.
        touchAction: draggable ? 'none' : undefined,
        transition: 'transform 180ms cubic-bezier(0.25,0.46,0.45,0.94), border-color 200ms, box-shadow 200ms, background 200ms, opacity 200ms',
        boxShadow: selected ? `0 0 0 1px ${color.accent}, 0 4px 14px ${color.shadow}` : 'inset 0 1px 0 rgba(255,255,255,0.04)',
        opacity: isDragging ? 0.35 : 1,
        position: 'relative',
        whiteSpace: 'nowrap',
      }}
    >
      <span
        aria-hidden
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          background: color.accent,
          flexShrink: 0,
          boxShadow: `0 0 6px ${color.glow}`,
        }}
      />
      {card.isCustom ? (
        <span>{card.displayName}</span>
      ) : (
        <>
          <span>{card.type}</span>
          {card.letter && (
            <span style={{ opacity: 0.7, fontSize: compact ? 10 : 11 }}>{card.letter}</span>
          )}
        </>
      )}
      {(partial || missing) && (
        <span
          aria-hidden
          title={missing ? 'In repair' : `${card.actualCount}/${card.standardCount}`}
          style={{
            marginLeft: 2,
            fontSize: 9,
            padding: '1px 5px',
            borderRadius: 999,
            background: missing ? 'rgba(220,100,80,0.18)' : 'rgba(220,180,90,0.16)',
            color: missing ? 'rgb(240,140,120)' : 'rgb(230,190,100)',
            border: missing ? '1px solid rgba(220,100,80,0.3)' : '1px solid rgba(220,180,90,0.3)',
            letterSpacing: '0.02em',
          }}
        >
          {missing ? '!' : `${card.actualCount}/${card.standardCount}`}
        </span>
      )}
    </button>
  );
}

// ─── Main component ─────────────────────────────────────────────────────────
export default function MasterPrepBoard() {
  const [weekend, setWeekend] = useState<WeekendRange>(() => getWeekendRange());
  const [shopFilter, setShopFilter] = useState<ShopFilter>('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [events, setEvents] = useState<Event[]>([]);
  const [inventoryCases, setInventoryCases] = useState<InventoryCase[]>([]);
  const [eventCards, setEventCards] = useState<EventCard[]>([]);
  const [moveTarget, setMoveTarget] = useState<MoveTarget | null>(null);
  const [busyCardId, setBusyCardId] = useState<string | null>(null);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const toast = useToast();
  // Keep toast in a ref so the load/mutation callbacks don't depend on its
  // identity — the provider hands back a fresh object on every render, and
  // putting it in a useCallback dep list causes the effect to re-fire (which
  // flips `loading` back to true, unmounting the board and scrolling to top
  // on every single move).
  const toastRef = useRef(toast);
  useEffect(() => { toastRef.current = toast; }, [toast]);

  // Drag-and-drop state — works on both mouse and touch devices. On mouse
  // we use the HTML5 DnD API, on touch we use a small custom touch handler
  // below that simulates the same flow via elementFromPoint.
  const [canDrag, setCanDrag] = useState(true);
  const [dragMode, setDragMode] = useState(false);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const draggingCardRef = useRef<AnyCard | null>(null);
  const touchDragRef = useRef<{
    card: AnyCard;
    startX: number;
    startY: number;
    moved: boolean;
    ghost?: HTMLElement;
  } | null>(null);
  // Timestamp of the last drag-end event. Used by handleCardClick to
  // suppress the synthetic click that fires immediately after a drop —
  // switched from a boolean ref (which could get stuck if a drag was
  // cancelled without firing dragend) to a time-bounded window so clicks
  // automatically re-enable after 200ms.
  const dragEndAtRef = useRef<number>(0);
  // Auto-scroll state: a RAF loop runs while the finger sits inside a
  // scroll "hot zone" at the top or bottom of the viewport during a drag.
  const touchScrollRafRef = useRef<number | null>(null);
  const touchScrollSpeedRef = useRef<number>(0);

  // Document-level safety net: any time a drag ends anywhere on the page,
  // or the window loses focus, clear all drag state. This catches the edge
  // cases where the pill-level onDragEnd handler doesn't fire (browser
  // cancel, Escape during drag, focus loss mid-drag, etc.) — previously
  // those could leave draggingCardRef stuck set, which silently blocked
  // every subsequent click on the board.
  useEffect(() => {
    const clearDragState = () => {
      draggingCardRef.current = null;
      if (touchDragRef.current?.ghost) {
        touchDragRef.current.ghost.remove();
      }
      touchDragRef.current = null;
      dragEndAtRef.current = Date.now();
      setDraggingKey(null);
      setDragOverKey(null);
    };
    document.addEventListener('dragend', clearDragState);
    document.addEventListener('drop', clearDragState);
    window.addEventListener('blur', clearDragState);
    return () => {
      document.removeEventListener('dragend', clearDragState);
      document.removeEventListener('drop', clearDragState);
      window.removeEventListener('blur', clearDragState);
    };
  }, []);

  // Load saved drag-mode preference
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem('master-prep-drag-mode');
      if (saved === '1') setDragMode(true);
    } catch {}
    // Hide the drag toggle only on extremely narrow viewports (< 380px) —
    // touch-capable phones are fine, drag is enabled there.
    const mq = window.matchMedia('(min-width: 380px)');
    const update = () => setCanDrag(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('master-prep-drag-mode', dragMode ? '1' : '0');
    } catch {}
  }, [dragMode]);

  // ─── Data loading ─────────────────────────────────────────────────────────
  // `loadData` depends ONLY on weekend — not on the unstable toast reference.
  // That keeps its identity stable across unrelated re-renders (e.g. after
  // a move updates eventCards), so the mount effect below does NOT re-fire
  // and the scroll position is preserved.
  const loadData = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    else setRefreshing(true);
    try {
      // Wider fetch — we'll filter by weekend overlap client-side since we
      // need events whose load_by_date OR event dates fall in the range.
      const [eventsRes, invRes] = await Promise.all([
        supabase.from('events').select('*').is('archived_at', null),
        supabase.from('inventory_cases').select('*').order('sort_order', { ascending: true }),
      ]);
      if (eventsRes.error) throw eventsRes.error;
      if (invRes.error) throw invRes.error;

      const allEvents = eventsRes.data as Event[];
      const weekendEvents = allEvents.filter((e) => eventOverlapsWeekend(e, weekend));

      setEvents(weekendEvents);
      setInventoryCases(invRes.data as InventoryCase[]);

      if (weekendEvents.length === 0) {
        setEventCards([]);
      } else {
        const eventIds = weekendEvents.map((e) => e.id);
        const { data: ec, error: ecErr } = await supabase
          .from('event_cards')
          .select('*')
          .in('event_id', eventIds);
        if (ecErr) throw ecErr;
        setEventCards(ec as EventCard[]);
      }
    } catch (err) {
      console.error('[master prep] load failed', err);
      toastRef.current.error('Could not load prep board', err instanceof Error ? err.message : 'Check your connection');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [weekend]);

  useEffect(() => {
    loadData(true);
  }, [loadData]);

  // ─── Derived: staged cards per event + mega pool ─────────────────────────
  const stagedByEvent = useMemo(() => {
    const map = new Map<string, StagedCard[]>();
    for (const e of events) map.set(e.id, []);
    const invById = new Map(inventoryCases.map((i) => [i.id, i]));

    for (const ec of eventCards) {
      if (!ec.stage) continue;
      const arr = map.get(ec.event_id);
      if (!arr) continue;

      if (ec.is_custom) {
        // Custom cards are event-scoped. Always show them regardless of the
        // shop filter (they're not tied to any physical shop). Type stays
        // 'Custom' for sort purposes — the user-visible label is displayName.
        arr.push({
          kind: 'staged',
          eventCardId: ec.id,
          eventId: ec.event_id,
          inventoryCaseId: undefined,
          isCustom: true,
          customColor: ec.custom_color ?? undefined,
          type: 'Custom',
          letter: '',
          displayName: ec.custom_name ?? 'Custom',
          shop: undefined,
          stage: ec.stage,
          standardCount: 0,
          actualCount: 0,
        });
        continue;
      }

      if (!ec.inventory_case_id) continue;
      const inv = invById.get(ec.inventory_case_id);
      if (!inv) continue;
      if (shopFilter !== 'All' && inv.shop !== shopFilter) continue;

      arr.push({
        kind: 'staged',
        eventCardId: ec.id,
        eventId: ec.event_id,
        inventoryCaseId: inv.id,
        isCustom: false,
        type: inv.type,
        letter: inv.letter,
        displayName: `${inv.type} ${inv.letter}`,
        shop: inv.shop,
        stage: ec.stage,
        standardCount: inv.standard_light_count,
        actualCount: inv.actual_light_count,
      });
    }
    // Sort each event's cards
    for (const arr of map.values()) arr.sort(sortByType);
    return map;
  }, [events, eventCards, inventoryCases, shopFilter]);

  const megaPool = useMemo<PoolCard[]>(() => {
    // Cases that are NOT currently staged in any event in view
    const stagedIds = new Set<string>();
    for (const ec of eventCards) {
      if (ec.stage && ec.inventory_case_id) stagedIds.add(ec.inventory_case_id);
    }
    const pool: PoolCard[] = [];
    for (const inv of inventoryCases) {
      if (shopFilter !== 'All' && inv.shop !== shopFilter) continue;
      if (stagedIds.has(inv.id)) continue;
      if (search) {
        const q = search.toLowerCase();
        if (
          !inv.type.toLowerCase().includes(q) &&
          !(`${inv.type} ${inv.letter}`.toLowerCase().includes(q))
        )
          continue;
      }
      pool.push({
        kind: 'pool',
        inventoryCaseId: inv.id,
        isCustom: false,
        type: inv.type,
        letter: inv.letter,
        displayName: `${inv.type} ${inv.letter}`,
        shop: inv.shop,
        standardCount: inv.standard_light_count,
        actualCount: inv.actual_light_count,
      });
    }
    return pool.sort(sortByType);
  }, [inventoryCases, eventCards, shopFilter, search]);

  // ─── Mutations ───────────────────────────────────────────────────────────
  async function performMove(card: AnyCard, targetEventId: string | null, targetStage: Stage | null) {
    const cardKey = card.kind === 'pool' ? `pool-${card.inventoryCaseId}` : `staged-${card.eventCardId}`;
    const label = card.kind === 'pool' || !card.isCustom
      ? `${card.type}${card.letter ? ' ' + card.letter : ''}`
      : card.displayName;
    setBusyCardId(cardKey);
    try {
      // Move to mega pool → DELETE the event_cards row. Custom cards don't
      // live in the mega pool at all, so sending one "back" just removes it.
      if (targetEventId === null || targetStage === null) {
        if (card.kind !== 'staged') return;
        const { error } = await supabase.from('event_cards').delete().eq('id', card.eventCardId);
        if (error) throw error;
        setEventCards((prev) => prev.filter((ec) => ec.id !== card.eventCardId));
        playCardMove();
        toast.success(card.isCustom ? 'Custom card removed' : 'Moved to pool', label);
        return;
      }

      // Pool → Event stage (pool cards are always real inventory cases)
      if (card.kind === 'pool') {
        // Check for existing (stage=null) placeholder row for this case + event
        const existing = eventCards.find(
          (ec) => ec.event_id === targetEventId && ec.inventory_case_id === card.inventoryCaseId,
        );
        if (existing) {
          const { error } = await supabase
            .from('event_cards')
            .update({ stage: targetStage })
            .eq('id', existing.id);
          if (error) throw error;
          setEventCards((prev) =>
            prev.map((ec) => (ec.id === existing.id ? { ...ec, stage: targetStage } : ec)),
          );
        } else {
          const { data, error } = await supabase
            .from('event_cards')
            .insert({
              event_id: targetEventId,
              inventory_case_id: card.inventoryCaseId,
              is_custom: false,
              stage: targetStage,
            })
            .select('*')
            .single();
          if (error) throw error;
          setEventCards((prev) => [...prev, data as EventCard]);
        }
        playCardMove();
        const ev = events.find((e) => e.id === targetEventId);
        toast.success(`${STAGE_META[targetStage].label} · ${ev?.name ?? 'event'}`, label);
        return;
      }

      // Staged → same event, different stage — works for both real & custom
      if (card.eventId === targetEventId) {
        const { error } = await supabase
          .from('event_cards')
          .update({ stage: targetStage })
          .eq('id', card.eventCardId);
        if (error) throw error;
        setEventCards((prev) =>
          prev.map((ec) => (ec.id === card.eventCardId ? { ...ec, stage: targetStage } : ec)),
        );
        playCardMove();
        toast.success(`Moved to ${STAGE_META[targetStage].label}`, label);
        return;
      }

      // Custom staged → different event: just update event_id + stage.
      // No need to check for existing rows since custom cards don't have a
      // physical inventory_case_id that could collide.
      if (card.isCustom) {
        const { error } = await supabase
          .from('event_cards')
          .update({ event_id: targetEventId, stage: targetStage })
          .eq('id', card.eventCardId);
        if (error) throw error;
        setEventCards((prev) =>
          prev.map((ec) =>
            ec.id === card.eventCardId
              ? { ...ec, event_id: targetEventId, stage: targetStage }
              : ec,
          ),
        );
        playCardMove();
        const ev = events.find((e) => e.id === targetEventId);
        toast.success(`Moved · ${ev?.name ?? 'event'}`, label);
        return;
      }

      // Real staged → different event: DELETE old + check for existing at new
      const existing = eventCards.find(
        (ec) =>
          ec.event_id === targetEventId &&
          ec.inventory_case_id === card.inventoryCaseId &&
          ec.id !== card.eventCardId,
      );

      const { error: delErr } = await supabase
        .from('event_cards')
        .delete()
        .eq('id', card.eventCardId);
      if (delErr) throw delErr;

      if (existing) {
        const { error } = await supabase
          .from('event_cards')
          .update({ stage: targetStage })
          .eq('id', existing.id);
        if (error) throw error;
        setEventCards((prev) =>
          prev
            .filter((ec) => ec.id !== card.eventCardId)
            .map((ec) => (ec.id === existing.id ? { ...ec, stage: targetStage } : ec)),
        );
      } else {
        const { data, error } = await supabase
          .from('event_cards')
          .insert({
            event_id: targetEventId,
            inventory_case_id: card.inventoryCaseId,
            is_custom: false,
            stage: targetStage,
          })
          .select('*')
          .single();
        if (error) throw error;
        setEventCards((prev) => [
          ...prev.filter((ec) => ec.id !== card.eventCardId),
          data as EventCard,
        ]);
      }
      playCardMove();
      const ev = events.find((e) => e.id === targetEventId);
      toast.success(`Reassigned · ${ev?.name ?? 'event'}`, label);
    } catch (err) {
      console.error('[master prep] move failed', err);
      toast.error('Move failed', err instanceof Error ? err.message : 'Please try again');
    } finally {
      setBusyCardId(null);
    }
  }

  // ─── Card click handler — opens move popover ─────────────────────────────
  function handleCardClick(card: AnyCard, e: React.MouseEvent<HTMLButtonElement>) {
    e.stopPropagation();
    // Suppress the synthetic click that fires immediately after a drop.
    // Time-bounded (200ms) so a stuck drag state can't permanently block
    // clicks on the board — if the user is actually clicking normally,
    // they're well past the 200ms window from any prior drag.
    if (Date.now() - dragEndAtRef.current < 200) return;
    // Also clear any orphaned drag state that somehow survived — belt and
    // suspenders with the document-level listener above.
    draggingCardRef.current = null;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();

    // For staged cards, look up the current per-event notes and cover color
    // from the underlying event_cards row so the popover's edit form can
    // pre-populate with the saved values.
    let currentNotes: string | undefined;
    let currentCoverColor: string | undefined;
    if (card.kind === 'staged') {
      const ec = eventCards.find((e) => e.id === card.eventCardId);
      if (ec) {
        currentNotes = ec.notes ?? '';
        // dual_beam_cover_color lives on event_cards but isn't in the typed
        // EventCard interface — cast to read it.
        currentCoverColor =
          ((ec as unknown as { dual_beam_cover_color?: string }).dual_beam_cover_color) ?? '';
      }
    }

    setMoveTarget({
      card,
      anchor: {
        x: rect.left + rect.width / 2 + window.scrollX,
        y: rect.bottom + 6 + window.scrollY,
      },
      currentNotes,
      currentCoverColor,
    });
  }

  // ─── Create a custom card on any event + stage ───────────────────────────
  async function createCustomCard(input: {
    eventId: string;
    stage: Stage;
    name: string;
    color: string;
  }): Promise<boolean> {
    try {
      const { data, error } = await supabase
        .from('event_cards')
        .insert({
          event_id: input.eventId,
          is_custom: true,
          custom_name: input.name,
          custom_color: input.color,
          stage: input.stage,
        })
        .select('*')
        .single();
      if (error) throw error;
      setEventCards((prev) => [...prev, data as EventCard]);
      playCardMove();
      const ev = events.find((e) => e.id === input.eventId);
      toastRef.current.success(
        `${STAGE_META[input.stage].label} · ${ev?.name ?? 'event'}`,
        input.name,
      );
      return true;
    } catch (err) {
      console.error('[master prep] create custom failed', err);
      toastRef.current.error('Could not create card', err instanceof Error ? err.message : 'Please try again');
      return false;
    }
  }

  // ─── Save per-event card details ─────────────────────────────────────────
  async function saveCardDetails(eventCardId: string, patch: CardDetailsPatch) {
    try {
      // Normalize empty strings to null so the DB reflects "no value" cleanly
      const payload: Record<string, unknown> = {};
      if (patch.notes !== undefined) payload.notes = patch.notes && patch.notes.length > 0 ? patch.notes : null;
      if (patch.dual_beam_cover_color !== undefined) {
        payload.dual_beam_cover_color =
          patch.dual_beam_cover_color && patch.dual_beam_cover_color.length > 0
            ? patch.dual_beam_cover_color
            : null;
      }
      const { error } = await supabase.from('event_cards').update(payload).eq('id', eventCardId);
      if (error) throw error;
      // Merge into local state so the popover + card reflect saved values
      setEventCards((prev) =>
        prev.map((ec) =>
          ec.id === eventCardId
            ? {
                ...ec,
                ...(patch.notes !== undefined ? { notes: payload.notes as string | undefined } : {}),
                ...(patch.dual_beam_cover_color !== undefined
                  ? { dual_beam_cover_color: payload.dual_beam_cover_color as string | undefined }
                  : {}),
              }
            : ec,
        ),
      );
      toastRef.current.success('Details saved');
      return true;
    } catch (err) {
      console.error('[master prep] save details failed', err);
      toastRef.current.error('Save failed', err instanceof Error ? err.message : 'Please try again');
      return false;
    }
  }

  function closePopover() {
    setMoveTarget(null);
  }

  async function handleMoveChoice(targetEventId: string | null, targetStage: Stage | null) {
    if (!moveTarget) return;
    const card = moveTarget.card;
    setMoveTarget(null);
    await performMove(card, targetEventId, targetStage);
  }

  // ─── Drag handlers ───────────────────────────────────────────────────────
  function handleDragStart(card: AnyCard, e: React.DragEvent<HTMLButtonElement>) {
    if (!dragMode) return;
    draggingCardRef.current = card;
    setDraggingKey(getCardKey(card));
    setMoveTarget(null); // Close any open popover
    try {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', getCardKey(card));
    } catch {}
  }

  function handleDragEnd() {
    // Clear drag state immediately and record the time so the time-bounded
    // click suppression window in handleCardClick can still block the
    // synthetic click that browsers fire after a drop.
    draggingCardRef.current = null;
    dragEndAtRef.current = Date.now();
    setDraggingKey(null);
    setDragOverKey(null);
  }

  function handleDragOverTarget(target: DropTarget, e: React.DragEvent) {
    if (!dragMode || !draggingCardRef.current) return;
    const card = draggingCardRef.current;
    // Disallow no-op drops (same event+stage, or pool→pool)
    if (target.kind === 'pool' && card.kind === 'pool') return;
    if (
      target.kind === 'stage' &&
      card.kind === 'staged' &&
      card.eventId === target.eventId &&
      card.stage === target.stage
    ) {
      return;
    }
    e.preventDefault();
    try {
      e.dataTransfer.dropEffect = 'move';
    } catch {}
    const key = dropKey(target);
    if (dragOverKey !== key) setDragOverKey(key);
  }

  function handleDragLeaveTarget(target: DropTarget) {
    const key = dropKey(target);
    if (dragOverKey === key) setDragOverKey(null);
  }

  function handleDropTarget(target: DropTarget, e: React.DragEvent) {
    if (!dragMode) return;
    e.preventDefault();
    e.stopPropagation();
    const card = draggingCardRef.current;
    setDragOverKey(null);
    setDraggingKey(null);
    if (!card) return;
    if (target.kind === 'pool') {
      if (card.kind !== 'staged') return;
      performMove(card, null, null);
    } else {
      if (
        card.kind === 'staged' &&
        card.eventId === target.eventId &&
        card.stage === target.stage
      ) {
        return;
      }
      performMove(card, target.eventId, target.stage);
    }
  }

  // ─── Touch drag handlers ─────────────────────────────────────────────────
  // HTML5 DnD doesn't fire on touch devices, so we implement the same flow
  // manually. On touchstart we record the card, on touchmove we find the
  // element under the finger via elementFromPoint and look for a data-dropzone
  // ancestor, on touchend we commit the move. A floating "ghost" preview
  // follows the finger so the user can see what they're dragging.
  function findDropTargetAt(clientX: number, clientY: number): DropTarget | null {
    const el = document.elementFromPoint(clientX, clientY);
    if (!el) return null;
    const zone = (el as Element).closest('[data-dropzone]');
    if (!zone) return null;
    const kind = zone.getAttribute('data-dropzone-kind');
    if (kind === 'pool') return { kind: 'pool' };
    if (kind === 'stage') {
      const eventId = zone.getAttribute('data-dropzone-event-id');
      const stage = zone.getAttribute('data-dropzone-stage') as Stage | null;
      if (eventId && stage) return { kind: 'stage', eventId, stage };
    }
    return null;
  }

  function createGhost(sourceEl: HTMLElement, clientX: number, clientY: number): HTMLElement {
    const rect = sourceEl.getBoundingClientRect();
    const clone = sourceEl.cloneNode(true) as HTMLElement;
    clone.style.position = 'fixed';
    clone.style.left = `${clientX - rect.width / 2}px`;
    clone.style.top = `${clientY - rect.height / 2}px`;
    clone.style.width = `${rect.width}px`;
    clone.style.height = `${rect.height}px`;
    clone.style.pointerEvents = 'none';
    clone.style.zIndex = '9999';
    clone.style.opacity = '0.92';
    clone.style.transform = 'scale(1.08)';
    clone.style.transition = 'transform 160ms cubic-bezier(0.25,0.46,0.45,0.94)';
    clone.style.boxShadow = '0 12px 28px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.18)';
    clone.style.borderRadius = '8px';
    clone.setAttribute('aria-hidden', 'true');
    document.body.appendChild(clone);
    return clone;
  }

  // Auto-scroll loop: continuously scrolls while the finger is in the hot
  // zone, even if no new touchmove event has fired. Stops when the speed is
  // set back to 0 or the drag ends.
  function touchScrollStep() {
    const speed = touchScrollSpeedRef.current;
    if (speed === 0 || !touchDragRef.current) {
      touchScrollRafRef.current = null;
      return;
    }
    window.scrollBy(0, speed);
    touchScrollRafRef.current = requestAnimationFrame(touchScrollStep);
  }

  function startTouchScrollLoop() {
    if (touchScrollRafRef.current !== null) return;
    touchScrollRafRef.current = requestAnimationFrame(touchScrollStep);
  }

  function stopTouchScrollLoop() {
    if (touchScrollRafRef.current !== null) {
      cancelAnimationFrame(touchScrollRafRef.current);
      touchScrollRafRef.current = null;
    }
    touchScrollSpeedRef.current = 0;
  }

  function updateTouchScrollSpeed(clientY: number) {
    const SCROLL_ZONE = 110; // px from viewport edge
    const MAX_SPEED = 16;
    const vh = window.innerHeight;
    if (clientY < SCROLL_ZONE) {
      // Closer to the very top = faster scroll
      const factor = 1 - clientY / SCROLL_ZONE; // 0..1
      touchScrollSpeedRef.current = -Math.max(2, Math.ceil(factor * MAX_SPEED));
      startTouchScrollLoop();
    } else if (clientY > vh - SCROLL_ZONE) {
      const factor = (clientY - (vh - SCROLL_ZONE)) / SCROLL_ZONE;
      touchScrollSpeedRef.current = Math.max(2, Math.ceil(factor * MAX_SPEED));
      startTouchScrollLoop();
    } else {
      touchScrollSpeedRef.current = 0;
    }
  }

  function handlePillTouchStart(card: AnyCard, e: React.TouchEvent<HTMLButtonElement>) {
    if (!dragMode) return;
    const touch = e.touches[0];
    if (!touch) return;
    // Don't preventDefault here — that would block the tap-to-open-popover
    // path. We only preventDefault later if the user actually drags.
    touchDragRef.current = {
      card,
      startX: touch.clientX,
      startY: touch.clientY,
      moved: false,
    };
  }

  function handlePillTouchMove(e: React.TouchEvent<HTMLButtonElement>) {
    const state = touchDragRef.current;
    if (!dragMode || !state) return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - state.startX;
    const dy = touch.clientY - state.startY;
    const dist = Math.hypot(dx, dy);

    if (!state.moved && dist > 8) {
      // Crossed the move threshold — commit to a drag
      state.moved = true;
      draggingCardRef.current = state.card;
      setDraggingKey(getCardKey(state.card));
      state.ghost = createGhost(e.currentTarget, touch.clientX, touch.clientY);
    }

    if (state.moved) {
      // Suppress page scroll and native touch handling while dragging
      e.preventDefault();
      if (state.ghost) {
        const r = state.ghost.getBoundingClientRect();
        state.ghost.style.left = `${touch.clientX - r.width / 2}px`;
        state.ghost.style.top = `${touch.clientY - r.height / 2}px`;
      }

      // Auto-scroll when finger is near the top or bottom of the viewport
      updateTouchScrollSpeed(touch.clientY);

      // Temporarily hide ghost so elementFromPoint sees the real drop zone
      const prevDisplay = state.ghost?.style.display ?? '';
      if (state.ghost) state.ghost.style.display = 'none';
      const target = findDropTargetAt(touch.clientX, touch.clientY);
      if (state.ghost) state.ghost.style.display = prevDisplay;

      // Reject no-op targets (same-stage, pool→pool)
      let validKey: string | null = null;
      if (target) {
        const card = state.card;
        if (target.kind === 'pool') {
          if (card.kind === 'staged') validKey = 'pool';
        } else if (target.kind === 'stage') {
          if (
            !(card.kind === 'staged' &&
              card.eventId === target.eventId &&
              card.stage === target.stage)
          ) {
            validKey = `${target.eventId}:${target.stage}`;
          }
        }
      }
      if (validKey !== dragOverKey) setDragOverKey(validKey);
    }
  }

  function handlePillTouchEnd(e: React.TouchEvent<HTMLButtonElement>) {
    const state = touchDragRef.current;
    touchDragRef.current = null;
    stopTouchScrollLoop();
    if (!state) return;

    if (state.ghost) {
      state.ghost.remove();
      state.ghost = undefined;
    }

    if (!state.moved) {
      // Didn't drag — let the normal onClick fire (opens the popover)
      setDraggingKey(null);
      setDragOverKey(null);
      return;
    }

    // Actually dragged — prevent the synthetic click that follows
    e.preventDefault();

    const touch = e.changedTouches[0];
    if (touch) {
      const target = findDropTargetAt(touch.clientX, touch.clientY);
      if (target) {
        const card = state.card;
        if (target.kind === 'pool') {
          if (card.kind === 'staged') performMove(card, null, null);
        } else {
          if (
            !(card.kind === 'staged' &&
              card.eventId === target.eventId &&
              card.stage === target.stage)
          ) {
            performMove(card, target.eventId, target.stage);
          }
        }
      }
    }

    setDragOverKey(null);
    setDraggingKey(null);
    // Clear immediately + record time for the click-suppression window
    draggingCardRef.current = null;
    dragEndAtRef.current = Date.now();
  }

  function handlePillTouchCancel() {
    const state = touchDragRef.current;
    touchDragRef.current = null;
    stopTouchScrollLoop();
    if (state?.ghost) state.ghost.remove();
    setDraggingKey(null);
    setDragOverKey(null);
    draggingCardRef.current = null;
    dragEndAtRef.current = Date.now();
  }

  // ─── Loading state ───────────────────────────────────────────────────────
  if (loading) {
    return (
      <div style={{ padding: '120px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
        <Loader2 size={18} className="animate-spin" style={{ display: 'inline-block' }} />
        <div style={{ marginTop: 14, fontSize: 12, letterSpacing: '0.2em', textTransform: 'uppercase', fontFamily: 'var(--font-josefin)' }}>
          Loading weekend…
        </div>
      </div>
    );
  }

  // ─── Render ──────────────────────────────────────────────────────────────
  return (
    <div style={{ color: 'var(--text-primary)' }}>
      {/* ─── Header bar ─────────────────────────────────────────────────── */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 16,
          alignItems: 'center',
          padding: '20px 24px 16px',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'var(--bg)',
          position: 'sticky',
          top: 60,
          zIndex: 20,
          backdropFilter: 'blur(20px) saturate(180%)',
          WebkitBackdropFilter: 'blur(20px) saturate(180%)',
        }}
      >
        <Link
          href="/events"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 11,
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: 'var(--text-muted)',
            fontFamily: 'var(--font-josefin)',
            padding: '6px 10px',
            border: '1px solid var(--border)',
            borderRadius: 8,
          }}
        >
          <ArrowLeft size={13} strokeWidth={1.5} />
          Events
        </Link>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            onClick={() => setWeekend((w) => shiftWeekend(w, -1))}
            className="master-nav-btn"
            aria-label="Previous weekend"
          >
            <ChevronLeft size={14} />
          </button>
          <div
            style={{
              padding: '8px 14px',
              minWidth: 180,
              textAlign: 'center',
              border: '1px solid var(--border)',
              borderRadius: 10,
              background: 'var(--surface)',
              fontFamily: 'var(--font-josefin)',
              fontSize: 13,
              letterSpacing: '0.06em',
              color: 'var(--text-primary)',
            }}
          >
            {weekend.label}
          </div>
          <button
            onClick={() => setWeekend((w) => shiftWeekend(w, 1))}
            className="master-nav-btn"
            aria-label="Next weekend"
          >
            <ChevronRight size={14} />
          </button>
          <button
            onClick={() => setWeekend(getWeekendRange())}
            className="master-nav-btn"
            title="Jump to current weekend"
            style={{ marginLeft: 4 }}
          >
            <span style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase' }}>Today</span>
          </button>
        </div>

        {/* Shop filter */}
        <div style={{ display: 'flex', gap: 2, padding: 2, border: '1px solid var(--border)', borderRadius: 10, background: 'var(--surface)' }}>
          {(['All', 'Orlando', 'Dallas'] as ShopFilter[]).map((s) => (
            <button
              key={s}
              onClick={() => setShopFilter(s)}
              style={{
                padding: '6px 12px',
                fontSize: 10,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                fontFamily: 'var(--font-josefin)',
                background: shopFilter === s ? 'var(--accent-bg)' : 'transparent',
                color: shopFilter === s ? 'var(--accent-light)' : 'var(--text-muted)',
                border: '1px solid',
                borderColor: shopFilter === s ? 'var(--accent-border)' : 'transparent',
                borderRadius: 7,
                transition: 'all 220ms ease',
              }}
            >
              {s}
            </button>
          ))}
        </div>

        <div style={{ flex: 1 }} />

        <div
          style={{
            fontSize: 11,
            color: 'var(--text-muted)',
            fontFamily: 'var(--font-josefin)',
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
          }}
        >
          {events.length} {events.length === 1 ? 'event' : 'events'} · {megaPool.length} available
        </div>

        {/* Drag mode toggle — fine pointer only */}
        {canDrag && (
          <button
            onClick={() => setDragMode((v) => !v)}
            className="master-nav-btn"
            title={dragMode ? 'Drag mode: ON — drag pills between lanes' : 'Drag mode: OFF — click a pill to move'}
            aria-pressed={dragMode}
            style={{
              gap: 6,
              padding: '8px 12px',
              borderColor: dragMode ? 'var(--accent-border)' : 'var(--border)',
              background: dragMode ? 'var(--accent-bg)' : 'var(--surface)',
              color: dragMode ? 'var(--accent-light)' : 'var(--text-muted)',
            }}
          >
            <Move size={12} strokeWidth={1.75} />
            <span
              style={{
                fontSize: 10,
                letterSpacing: '0.16em',
                textTransform: 'uppercase',
                fontFamily: 'var(--font-josefin)',
              }}
            >
              Drag
            </span>
            <span
              aria-hidden
              style={{
                display: 'inline-block',
                width: 20,
                height: 11,
                borderRadius: 999,
                position: 'relative',
                background: dragMode ? 'var(--accent-solid-soft)' : 'var(--surface-tint-5)',
                transition: 'background 220ms ease',
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  top: 1,
                  left: dragMode ? 10 : 1,
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  background: '#ffffff',
                  transition: 'left 220ms cubic-bezier(0.25,0.46,0.45,0.94)',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.4)',
                }}
              />
            </span>
          </button>
        )}

        {/* Add custom card — disabled when no events in view */}
        <button
          onClick={() => setCustomModalOpen(true)}
          disabled={events.length === 0}
          className="master-nav-btn"
          title={events.length === 0 ? 'No events this weekend' : 'Create a custom card'}
          style={{
            gap: 6,
            padding: '8px 12px',
            borderColor: events.length > 0 ? 'var(--accent-border)' : 'var(--border)',
            background: events.length > 0 ? 'var(--accent-bg)' : 'var(--surface)',
            color: events.length > 0 ? 'var(--accent-light)' : 'var(--text-muted)',
            opacity: events.length > 0 ? 1 : 0.5,
            cursor: events.length > 0 ? 'pointer' : 'not-allowed',
          }}
        >
          <Plus size={12} strokeWidth={1.75} />
          <span
            style={{
              fontSize: 10,
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
              fontFamily: 'var(--font-josefin)',
            }}
          >
            Custom
          </span>
        </button>

        <button
          onClick={() => loadData(false)}
          className="master-nav-btn"
          title="Refresh"
          style={{ opacity: refreshing ? 0.6 : 1 }}
        >
          <RefreshCcw size={13} className={refreshing ? 'animate-spin' : undefined} />
        </button>
      </div>

      {/* ─── Events row (all 4 stage lanes per event) ───────────────────── */}
      <div
        style={{
          padding: '24px 24px 16px',
          overflowX: 'auto',
          scrollSnapType: 'x mandatory',
        }}
      >
        {events.length === 0 ? (
          <div
            style={{
              padding: '56px 24px',
              textAlign: 'center',
              border: '1px dashed var(--border)',
              borderRadius: 16,
              background: 'var(--surface)',
              color: 'var(--text-muted)',
              fontSize: 13,
              fontFamily: 'var(--font-urbanist)',
            }}
          >
            No active events for {weekend.label}. Try a different weekend.
          </div>
        ) : (
          <div
            className="master-events-row"
            style={{
              display: 'grid',
              gridAutoFlow: 'column',
              gridAutoColumns: 'minmax(280px, 1fr)',
              gap: 18,
              minWidth: '100%',
            }}
          >
            {events.map((event) => {
              const cards = stagedByEvent.get(event.id) ?? [];
              return (
                <EventColumn
                  key={event.id}
                  event={event}
                  cards={cards}
                  onCardClick={handleCardClick}
                  selectedCardKey={moveTarget ? getCardKey(moveTarget.card) : null}
                  busyCardId={busyCardId}
                  dragMode={dragMode}
                  draggingKey={draggingKey}
                  dragOverKey={dragOverKey}
                  onPillDragStart={handleDragStart}
                  onPillDragEnd={handleDragEnd}
                  onPillTouchStart={handlePillTouchStart}
                  onPillTouchMove={handlePillTouchMove}
                  onPillTouchEnd={handlePillTouchEnd}
                  onPillTouchCancel={handlePillTouchCancel}
                  onLaneDragOver={handleDragOverTarget}
                  onLaneDragLeave={handleDragLeaveTarget}
                  onLaneDrop={handleDropTarget}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* ─── Mega pool (bottom) ─────────────────────────────────────────── */}
      <div
        data-dropzone
        data-dropzone-kind="pool"
        onDragOver={(e) => handleDragOverTarget({ kind: 'pool' }, e)}
        onDragLeave={() => handleDragLeaveTarget({ kind: 'pool' })}
        onDrop={(e) => handleDropTarget({ kind: 'pool' }, e)}
        style={{
          marginTop: 8,
          borderTop: '1px solid var(--border-subtle)',
          background:
            dragMode && dragOverKey === 'pool'
              ? 'linear-gradient(180deg, rgba(var(--accent-rgb),0.06), rgba(var(--accent-rgb),0.02) 60%)'
              : 'linear-gradient(180deg, var(--bg), var(--surface) 60%)',
          padding: '20px 24px 40px',
          transition: 'background 220ms ease, box-shadow 220ms ease',
          boxShadow:
            dragMode && dragOverKey === 'pool'
              ? 'inset 0 2px 0 var(--accent-border), 0 0 40px var(--accent-bg)'
              : 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 14 }}>
          <Package size={15} strokeWidth={1.5} style={{ color: 'var(--accent-light)' }} />
          <div
            style={{
              fontSize: 11,
              letterSpacing: '0.24em',
              textTransform: 'uppercase',
              fontFamily: 'var(--font-josefin)',
              color: 'var(--text-primary)',
            }}
          >
            Mega Pool
          </div>
          <div
            style={{
              fontSize: 11,
              color: 'var(--text-muted)',
              fontFamily: 'var(--font-josefin)',
              letterSpacing: '0.08em',
            }}
          >
            {megaPool.length} cases · click to assign
          </div>
          <div style={{ flex: 1 }} />
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 12px',
              border: '1px solid var(--border)',
              borderRadius: 10,
              background: 'var(--surface)',
              minWidth: 220,
            }}
          >
            <Search size={12} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search pool..."
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-urbanist)',
                fontSize: 13,
              }}
            />
            {search && (
              <button onClick={() => setSearch('')} style={{ color: 'var(--text-muted)', display: 'flex' }}>
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        {megaPool.length === 0 ? (
          <div
            style={{
              padding: '32px 24px',
              textAlign: 'center',
              color: 'var(--text-muted)',
              fontSize: 12,
              fontFamily: 'var(--font-urbanist)',
            }}
          >
            {search ? 'No matches in pool.' : 'Every case is already assigned this weekend.'}
          </div>
        ) : (
          <PoolByType
            pool={megaPool}
            onCardClick={handleCardClick}
            selectedCardKey={moveTarget ? getCardKey(moveTarget.card) : null}
            dragMode={dragMode}
            draggingKey={draggingKey}
            onPillDragStart={handleDragStart}
            onPillDragEnd={handleDragEnd}
            onPillTouchStart={handlePillTouchStart}
            onPillTouchMove={handlePillTouchMove}
            onPillTouchEnd={handlePillTouchEnd}
            onPillTouchCancel={handlePillTouchCancel}
          />
        )}
      </div>

      {/* ─── Move popover ───────────────────────────────────────────────── */}
      {moveTarget && (
        <MovePopover
          target={moveTarget}
          events={events}
          onClose={closePopover}
          onSelect={handleMoveChoice}
          onSaveDetails={saveCardDetails}
        />
      )}

      {/* ─── Custom card modal ──────────────────────────────────────────── */}
      {customModalOpen && (
        <CustomCardModal
          events={events}
          onClose={() => setCustomModalOpen(false)}
          onCreate={createCustomCard}
        />
      )}

      {/* ─── Styles ─────────────────────────────────────────────────────── */}
      <style jsx global>{`
        .master-nav-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 8px 10px;
          border: 1px solid var(--border);
          border-radius: 10px;
          background: var(--surface);
          color: var(--text-muted);
          transition: color 220ms ease, border-color 220ms ease, background 220ms ease;
          cursor: pointer;
        }
        .master-nav-btn:hover {
          color: var(--text-primary);
          border-color: var(--border-strong);
        }
        .master-pill:hover {
          transform: translateY(-1px);
          border-color: rgba(255,255,255,0.3) !important;
        }
        .master-pill[data-selected] {
          transform: translateY(-1px);
        }
        .master-events-row::-webkit-scrollbar {
          height: 8px;
        }
      `}</style>
    </div>
  );
}

// ─── Event column with 4 stage lanes ────────────────────────────────────────
function EventColumn({
  event,
  cards,
  onCardClick,
  selectedCardKey,
  busyCardId,
  dragMode,
  draggingKey,
  dragOverKey,
  onPillDragStart,
  onPillDragEnd,
  onPillTouchStart,
  onPillTouchMove,
  onPillTouchEnd,
  onPillTouchCancel,
  onLaneDragOver,
  onLaneDragLeave,
  onLaneDrop,
}: {
  event: Event;
  cards: StagedCard[];
  onCardClick: (card: AnyCard, e: React.MouseEvent<HTMLButtonElement>) => void;
  selectedCardKey: string | null;
  busyCardId: string | null;
  dragMode: boolean;
  draggingKey: string | null;
  dragOverKey: string | null;
  onPillDragStart: (card: AnyCard, e: React.DragEvent<HTMLButtonElement>) => void;
  onPillDragEnd: () => void;
  onPillTouchStart: (card: AnyCard, e: React.TouchEvent<HTMLButtonElement>) => void;
  onPillTouchMove: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onPillTouchEnd: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onPillTouchCancel: () => void;
  onLaneDragOver: (target: DropTarget, e: React.DragEvent) => void;
  onLaneDragLeave: (target: DropTarget) => void;
  onLaneDrop: (target: DropTarget, e: React.DragEvent) => void;
}) {
  const countByStage = useMemo(() => {
    const c: Record<Stage, number> = { invoice: 0, charging: 0, prepped: 0, loaded: 0 };
    for (const card of cards) c[card.stage] += 1;
    return c;
  }, [cards]);

  const total = cards.length;
  const readiness = useMemo(() => {
    if (total === 0) return 0;
    const sum =
      countByStage.invoice * 0 +
      countByStage.charging * 33 +
      countByStage.prepped * 66 +
      countByStage.loaded * 100;
    return Math.round(sum / total);
  }, [countByStage, total]);

  return (
    <div
      style={{
        scrollSnapAlign: 'start',
        border: '1px solid var(--border)',
        borderRadius: 14,
        background: 'var(--surface)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04), 0 4px 18px rgba(0,0,0,0.2)',
      }}
    >
      {/* Event header */}
      <div style={{ padding: '14px 16px 12px', borderBottom: '1px solid var(--border-subtle)' }}>
        <div style={{ display: 'flex', alignItems: 'start', justifyContent: 'space-between', gap: 10 }}>
          <Link
            href={`/events/${event.id}`}
            style={{
              fontFamily: 'var(--font-josefin)',
              fontSize: 15,
              fontWeight: 400,
              color: 'var(--text-primary)',
              lineHeight: 1.2,
              letterSpacing: '0.01em',
              flex: 1,
            }}
          >
            {event.name}
          </Link>
          <div
            style={{
              fontSize: 10,
              color: readiness >= 80 ? 'rgb(120,200,140)' : readiness >= 40 ? 'rgb(220,180,100)' : 'var(--text-muted)',
              fontFamily: 'var(--font-josefin)',
              letterSpacing: '0.08em',
              padding: '3px 7px',
              borderRadius: 6,
              border: '1px solid',
              borderColor:
                readiness >= 80 ? 'rgba(120,200,140,0.3)' :
                readiness >= 40 ? 'rgba(220,180,100,0.3)' :
                'var(--border)',
              background: 'var(--bg)',
              flexShrink: 0,
            }}
          >
            {readiness}%
          </div>
        </div>
        <div
          style={{
            marginTop: 6,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 10,
            color: 'var(--text-muted)',
            fontFamily: 'var(--font-josefin)',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
          }}
        >
          {event.primary_shop && <span>{event.primary_shop}</span>}
          {event.primary_shop && event.event_start_date && <span style={{ opacity: 0.3 }}>·</span>}
          {event.event_start_date && (
            <span>
              {new Date(event.event_start_date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
            </span>
          )}
          <span style={{ flex: 1 }} />
          <span style={{ opacity: 0.7 }}>{total}</span>
        </div>
      </div>

      {/* 4 stage lanes */}
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {STAGES.map((stage, idx) => {
          const stageCards = cards.filter((c) => c.stage === stage);
          const meta = STAGE_META[stage];
          const laneTarget: DropTarget = { kind: 'stage', eventId: event.id, stage };
          const isOver = dragOverKey === dropKey(laneTarget);
          const stageTint =
            stage === 'invoice' ? 'rgba(255,255,255,0.04)'
            : stage === 'charging' ? 'rgba(100,160,230,0.08)'
            : stage === 'prepped' ? 'rgba(100,200,130,0.08)'
            : 'rgba(220,190,90,0.08)';
          const stageBorder =
            stage === 'invoice' ? 'rgba(255,255,255,0.32)'
            : stage === 'charging' ? 'rgba(100,160,230,0.55)'
            : stage === 'prepped' ? 'rgba(100,200,130,0.55)'
            : 'rgba(220,190,90,0.55)';
          return (
            <div
              key={stage}
              data-dropzone
              data-dropzone-kind="stage"
              data-dropzone-event-id={event.id}
              data-dropzone-stage={stage}
              onDragOver={(e) => onLaneDragOver(laneTarget, e)}
              onDragLeave={() => onLaneDragLeave(laneTarget)}
              onDrop={(e) => onLaneDrop(laneTarget, e)}
              style={{
                padding: '10px 14px 12px',
                borderBottom: idx < STAGES.length - 1 ? '1px solid var(--border-subtle)' : 'none',
                background: isOver
                  ? stageTint
                  : stage === 'loaded' ? 'rgba(220,190,90,0.02)'
                  : stage === 'prepped' ? 'rgba(100,200,130,0.02)'
                  : 'transparent',
                boxShadow: isOver ? `inset 0 0 0 1px ${stageBorder}` : 'none',
                transition: 'background 220ms ease, box-shadow 220ms ease',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 8,
                  fontSize: 9,
                  letterSpacing: '0.24em',
                  textTransform: 'uppercase',
                  color: 'var(--text-muted)',
                  fontFamily: 'var(--font-josefin)',
                }}
              >
                <div
                  aria-hidden
                  style={{
                    width: 5,
                    height: 5,
                    borderRadius: '50%',
                    background:
                      stage === 'invoice' ? 'rgba(255,255,255,0.45)' :
                      stage === 'charging' ? 'rgba(100,160,230,0.85)' :
                      stage === 'prepped' ? 'rgba(100,200,130,0.85)' :
                      'rgba(220,190,90,0.92)',
                  }}
                />
                <span>{meta.label}</span>
                <span style={{ flex: 1 }} />
                <span style={{ color: 'var(--text-faint)' }}>{stageCards.length}</span>
              </div>
              {stageCards.length === 0 ? (
                <div
                  style={{
                    fontSize: 10,
                    color: isOver ? stageBorder : 'var(--text-faint)',
                    fontFamily: 'var(--font-urbanist)',
                    fontStyle: 'italic',
                    paddingLeft: 13,
                    opacity: isOver ? 0.95 : 0.6,
                    transition: 'color 220ms ease, opacity 220ms ease',
                  }}
                >
                  {isOver ? 'Drop to assign' : '—'}
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {stageCards.map((card) => {
                    const key = getCardKey(card);
                    return (
                      <PillCard
                        key={card.eventCardId}
                        card={card}
                        compact
                        selected={selectedCardKey === key || busyCardId === key}
                        isDragging={draggingKey === key}
                        draggable={dragMode}
                        onDragStart={onPillDragStart}
                        onDragEnd={onPillDragEnd}
                        onTouchStart={onPillTouchStart}
                        onTouchMove={onPillTouchMove}
                        onTouchEnd={onPillTouchEnd}
                        onTouchCancel={onPillTouchCancel}
                        onClick={(e) => onCardClick(card, e)}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Pool grouped by type ───────────────────────────────────────────────────
function PoolByType({
  pool,
  onCardClick,
  selectedCardKey,
  dragMode,
  draggingKey,
  onPillDragStart,
  onPillDragEnd,
  onPillTouchStart,
  onPillTouchMove,
  onPillTouchEnd,
  onPillTouchCancel,
}: {
  pool: PoolCard[];
  onCardClick: (card: AnyCard, e: React.MouseEvent<HTMLButtonElement>) => void;
  selectedCardKey: string | null;
  dragMode: boolean;
  draggingKey: string | null;
  onPillDragStart: (card: AnyCard, e: React.DragEvent<HTMLButtonElement>) => void;
  onPillDragEnd: () => void;
  onPillTouchStart: (card: AnyCard, e: React.TouchEvent<HTMLButtonElement>) => void;
  onPillTouchMove: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onPillTouchEnd: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onPillTouchCancel: () => void;
}) {
  const groups = useMemo(() => {
    const map = new Map<string, PoolCard[]>();
    for (const p of pool) {
      const arr = map.get(p.type) ?? [];
      arr.push(p);
      map.set(p.type, arr);
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      const ao = CARD_TYPE_ORDER[a] ?? 99;
      const bo = CARD_TYPE_ORDER[b] ?? 99;
      return ao - bo;
    });
  }, [pool]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {groups.map(([type, cards]) => {
        const color = getCaseColor(type);
        return (
          <div key={type} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div
              style={{
                minWidth: 120,
                fontSize: 10,
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                fontFamily: 'var(--font-josefin)',
                color: color.text,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <div style={{ width: 5, height: 5, borderRadius: '50%', background: color.accent }} />
              {type}
              <span style={{ color: 'var(--text-faint)', fontWeight: 300 }}>{cards.length}</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, flex: 1 }}>
              {cards.map((card) => {
                const key = getCardKey(card);
                return (
                  <PillCard
                    key={card.inventoryCaseId}
                    card={card}
                    selected={selectedCardKey === key}
                    isDragging={draggingKey === key}
                    draggable={dragMode}
                    onDragStart={onPillDragStart}
                    onDragEnd={onPillDragEnd}
                    onTouchStart={onPillTouchStart}
                    onTouchMove={onPillTouchMove}
                    onTouchEnd={onPillTouchEnd}
                    onTouchCancel={onPillTouchCancel}
                    onClick={(e) => onCardClick(card, e)}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Move popover ───────────────────────────────────────────────────────────
function MovePopover({
  target,
  events,
  onClose,
  onSelect,
  onSaveDetails,
}: {
  target: MoveTarget;
  events: Event[];
  onClose: () => void;
  onSelect: (eventId: string | null, stage: Stage | null) => void;
  onSaveDetails: (eventCardId: string, patch: CardDetailsPatch) => Promise<boolean>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const card = target.card;
  const isStaged = card.kind === 'staged';
  const isDualBeam = card.type === 'Dual Beam';

  // Draft state for the edit section — pre-populated from the current row
  const [notesDraft, setNotesDraft] = useState(target.currentNotes ?? '');
  const [coverColorDraft, setCoverColorDraft] = useState(target.currentCoverColor ?? '');
  const [savingDetails, setSavingDetails] = useState(false);

  // If the popover is opened for a different card, reset drafts
  const lastCardKey = useRef(getCardKey(card));
  useEffect(() => {
    const k = getCardKey(card);
    if (k !== lastCardKey.current) {
      lastCardKey.current = k;
      setNotesDraft(target.currentNotes ?? '');
      setCoverColorDraft(target.currentCoverColor ?? '');
    }
  }, [card, target.currentNotes, target.currentCoverColor]);

  const detailsDirty =
    (notesDraft ?? '') !== (target.currentNotes ?? '') ||
    (coverColorDraft ?? '') !== (target.currentCoverColor ?? '');

  async function handleSaveDetails() {
    if (!isStaged || !detailsDirty || savingDetails) return;
    const patch: CardDetailsPatch = {};
    if ((notesDraft ?? '') !== (target.currentNotes ?? '')) patch.notes = notesDraft;
    if (isDualBeam && (coverColorDraft ?? '') !== (target.currentCoverColor ?? '')) {
      patch.dual_beam_cover_color = coverColorDraft;
    }
    setSavingDetails(true);
    const ok = await onSaveDetails((card as StagedCard).eventCardId, patch);
    setSavingDetails(false);
    if (ok) onClose();
  }

  // Click-outside and Esc to close
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const { x, y } = target.anchor;
  // Clamp X to viewport
  const [pos, setPos] = useState({ left: x, top: y });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 12;
    const maxLeft = window.innerWidth - rect.width - pad + window.scrollX;
    const clampedLeft = Math.max(pad + window.scrollX, Math.min(x - rect.width / 2, maxLeft));
    const shouldFlip = y + rect.height > window.innerHeight + window.scrollY - pad;
    const top = shouldFlip ? y - rect.height - 24 : y;
    setPos({ left: clampedLeft, top });
  }, [x, y]);

  return (
    <div
      ref={ref}
      style={{
        position: 'absolute',
        left: pos.left,
        top: pos.top,
        zIndex: 60,
        minWidth: 300,
        maxWidth: 360,
        maxHeight: 'min(80vh, 640px)',
        overflowY: 'auto',
        padding: 14,
        borderRadius: 14,
        background: 'var(--modal-bg)',
        border: '1px solid var(--border-strong)',
        boxShadow: '0 24px 64px rgba(0,0,0,0.5), 0 8px 24px rgba(0,0,0,0.3)',
        backdropFilter: 'blur(24px) saturate(180%)',
        WebkitBackdropFilter: 'blur(24px) saturate(180%)',
        color: 'var(--text-primary)',
        animation: 'popover-in 220ms cubic-bezier(0.16,1,0.3,1)',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 10,
          paddingBottom: 10,
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div>
          <div style={{ fontSize: 9, letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}>
            Move
          </div>
          <div style={{ fontSize: 14, fontFamily: 'var(--font-josefin)', marginTop: 2 }}>
            {card.type} {card.letter}
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
            {card.kind === 'pool' ? 'Mega Pool' : `Currently ${STAGE_META[card.stage].label}`}
          </div>
        </div>
        <button onClick={onClose} style={{ color: 'var(--text-muted)', padding: 4 }} aria-label="Close">
          <X size={14} />
        </button>
      </div>

      {/* Event list */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 420, overflowY: 'auto' }}>
        {events.map((event) => {
          const isCurrent = card.kind === 'staged' && card.eventId === event.id;
          return (
            <div key={event.id}>
              <div
                style={{
                  fontSize: 10,
                  letterSpacing: '0.16em',
                  textTransform: 'uppercase',
                  color: isCurrent ? 'var(--accent-light)' : 'var(--text-muted)',
                  fontFamily: 'var(--font-josefin)',
                  marginBottom: 6,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {isCurrent && <CheckCircle2 size={10} strokeWidth={2} />}
                <span style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {event.name}
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
                {STAGES.map((stage) => {
                  const currentStage = card.kind === 'staged' && card.eventId === event.id && card.stage === stage;
                  return (
                    <button
                      key={stage}
                      onClick={() => !currentStage && onSelect(event.id, stage)}
                      disabled={currentStage}
                      style={{
                        padding: '7px 6px',
                        fontSize: 9,
                        letterSpacing: '0.12em',
                        textTransform: 'uppercase',
                        fontFamily: 'var(--font-josefin)',
                        borderRadius: 6,
                        border: '1px solid',
                        borderColor: currentStage ? 'var(--accent-border)' : 'var(--border)',
                        background: currentStage ? 'var(--accent-bg)' : 'var(--surface)',
                        color: currentStage ? 'var(--accent-light)' : 'var(--text-secondary)',
                        cursor: currentStage ? 'default' : 'pointer',
                        transition: 'all 180ms ease',
                      }}
                      className={currentStage ? undefined : 'master-move-btn'}
                    >
                      {STAGE_META[stage].label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Remove to pool */}
      {card.kind === 'staged' && (
        <button
          onClick={() => onSelect(null, null)}
          style={{
            marginTop: 12,
            width: '100%',
            padding: '9px 12px',
            fontSize: 10,
            letterSpacing: '0.16em',
            textTransform: 'uppercase',
            fontFamily: 'var(--font-josefin)',
            borderRadius: 8,
            border: '1px solid rgba(220,100,80,0.25)',
            background: 'rgba(220,100,80,0.08)',
            color: 'rgb(240,150,130)',
            transition: 'all 180ms ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(220,100,80,0.14)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'rgba(220,100,80,0.08)';
          }}
        >
          Back to Mega Pool
        </button>
      )}

      {/* Per-event details editor — only for staged cards */}
      {isStaged && (
        <div
          style={{
            marginTop: 14,
            paddingTop: 14,
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          <div
            style={{
              fontSize: 9,
              letterSpacing: '0.22em',
              textTransform: 'uppercase',
              color: 'var(--text-muted)',
              fontFamily: 'var(--font-josefin)',
              marginBottom: 10,
            }}
          >
            Event Details
          </div>

          {/* Notes */}
          <label
            style={{
              display: 'block',
              fontSize: 10,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: 'var(--text-muted)',
              fontFamily: 'var(--font-josefin)',
              marginBottom: 6,
            }}
          >
            Notes
          </label>
          <textarea
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            placeholder="Add notes for this case on this event…"
            rows={2}
            style={{
              width: '100%',
              padding: '8px 10px',
              fontSize: 12,
              fontFamily: 'var(--font-urbanist)',
              color: 'var(--text-primary)',
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              outline: 'none',
              resize: 'vertical',
              minHeight: 52,
              lineHeight: 1.4,
            }}
          />

          {/* Cover color — only for Dual Beam type */}
          {isDualBeam && (
            <>
              <label
                style={{
                  display: 'block',
                  fontSize: 10,
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                  color: 'var(--text-muted)',
                  fontFamily: 'var(--font-josefin)',
                  margin: '12px 0 6px',
                }}
              >
                Dual Beam Cover
              </label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {['Black', 'White', 'Amber', 'Silver'].map((color) => {
                  const selected = coverColorDraft === color;
                  return (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setCoverColorDraft(selected ? '' : color)}
                      style={{
                        padding: '6px 12px',
                        fontSize: 10,
                        letterSpacing: '0.12em',
                        textTransform: 'uppercase',
                        fontFamily: 'var(--font-josefin)',
                        borderRadius: 7,
                        border: '1px solid',
                        borderColor: selected ? 'var(--accent-border)' : 'var(--border)',
                        background: selected ? 'var(--accent-bg)' : 'var(--surface)',
                        color: selected ? 'var(--accent-light)' : 'var(--text-secondary)',
                        transition: 'all 180ms ease',
                      }}
                    >
                      {color}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={coverColorDraft}
                onChange={(e) => setCoverColorDraft(e.target.value)}
                placeholder="Or type a custom color…"
                style={{
                  width: '100%',
                  marginTop: 8,
                  padding: '7px 10px',
                  fontSize: 12,
                  fontFamily: 'var(--font-urbanist)',
                  color: 'var(--text-primary)',
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  outline: 'none',
                }}
              />
            </>
          )}

          <button
            onClick={handleSaveDetails}
            disabled={!detailsDirty || savingDetails}
            style={{
              marginTop: 12,
              width: '100%',
              padding: '9px 12px',
              fontSize: 10,
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
              fontFamily: 'var(--font-josefin)',
              borderRadius: 8,
              border: '1px solid',
              borderColor: detailsDirty ? 'var(--accent-border-strong)' : 'var(--border)',
              background: detailsDirty ? 'var(--accent-bg-strong)' : 'var(--surface)',
              color: detailsDirty ? 'var(--accent-light)' : 'var(--text-muted)',
              cursor: detailsDirty && !savingDetails ? 'pointer' : 'default',
              opacity: savingDetails ? 0.65 : 1,
              transition: 'all 180ms ease',
            }}
          >
            {savingDetails ? 'Saving…' : detailsDirty ? 'Save Details' : 'No Changes'}
          </button>
        </div>
      )}

      <style jsx>{`
        @keyframes popover-in {
          from { opacity: 0; transform: translateY(-6px) scale(0.96); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        :global(.master-move-btn:hover) {
          background: var(--bg-card-hover) !important;
          color: var(--text-primary) !important;
          border-color: var(--border-strong) !important;
        }
      `}</style>
    </div>
  );
}

function getCardKey(card: AnyCard): string {
  return card.kind === 'pool' ? `pool-${card.inventoryCaseId}` : `staged-${card.eventCardId}`;
}

// ─── Custom card modal ──────────────────────────────────────────────────────
// Creates an event_cards row flagged is_custom with a user-picked name,
// color, target event, and stage. Reuses the same color palette as the
// single-event CreateCustomCardModal for visual consistency.
const CUSTOM_COLORS = [
  '#7AAAD4', '#D4AA7A', '#7ABB94', '#AA8ED4',
  '#D48A7A', '#7AAEDD', '#B85B72', '#7AD4D4',
  '#D4C07A', '#7A94D4', '#AAAADD', '#7ADD7A',
];

function CustomCardModal({
  events,
  onClose,
  onCreate,
}: {
  events: Event[];
  onClose: () => void;
  onCreate: (input: { eventId: string; stage: Stage; name: string; color: string }) => Promise<boolean>;
}) {
  const [name, setName] = useState('');
  const [color, setColor] = useState(CUSTOM_COLORS[0]);
  const [eventId, setEventId] = useState(events[0]?.id ?? '');
  const [stage, setStage] = useState<Stage>('invoice');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Close on Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Name required.');
      return;
    }
    if (!eventId) {
      setError('Pick an event.');
      return;
    }
    setError('');
    setSaving(true);
    const ok = await onCreate({ eventId, stage, name: trimmed, color });
    setSaving(false);
    if (ok) onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 80,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: 'absolute',
          inset: 0,
          background: 'rgba(7,12,14,0.88)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          animation: 'custom-backdrop-in 220ms ease',
        }}
      />

      {/* Sheet */}
      <form
        onSubmit={handleSubmit}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 440,
          margin: '0 16px 16px',
          padding: 24,
          background: 'var(--surface)',
          border: '1px solid var(--border-strong)',
          borderRadius: 16,
          boxShadow: '0 24px 64px rgba(0,0,0,0.5), 0 8px 24px rgba(0,0,0,0.3)',
          color: 'var(--text-primary)',
          animation: 'custom-sheet-in 280ms cubic-bezier(0.16,1,0.3,1)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <div>
            <div
              style={{
                fontSize: 9,
                letterSpacing: '0.28em',
                textTransform: 'uppercase',
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-josefin)',
              }}
            >
              New Custom Card
            </div>
            <h3
              style={{
                fontSize: 20,
                fontFamily: 'var(--font-josefin)',
                fontWeight: 200,
                letterSpacing: '0.02em',
                color: 'var(--text-primary)',
                margin: '6px 0 0',
              }}
            >
              Add one-off equipment
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: 32,
              height: 32,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid var(--border)',
              borderRadius: 8,
              color: 'var(--text-secondary)',
              background: 'transparent',
            }}
          >
            <X size={13} />
          </button>
        </div>

        <div style={{ height: 1, background: 'var(--border-subtle)', margin: '18px 0' }} />

        {/* Name */}
        <label
          style={{
            display: 'block',
            fontSize: 10,
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: 'var(--text-muted)',
            fontFamily: 'var(--font-josefin)',
            marginBottom: 8,
          }}
        >
          Name
        </label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Uplighting Rig"
          autoFocus
          style={{
            width: '100%',
            padding: '10px 12px',
            background: 'var(--bg)',
            border: '1px solid var(--border)',
            borderRadius: 10,
            color: 'var(--text-primary)',
            fontFamily: 'var(--font-urbanist)',
            fontSize: 14,
            fontWeight: 300,
            outline: 'none',
          }}
        />

        {/* Event + Stage */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 18 }}>
          <div>
            <label
              style={{
                display: 'block',
                fontSize: 10,
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-josefin)',
                marginBottom: 8,
              }}
            >
              Event
            </label>
            <select
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 12px',
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                borderRadius: 10,
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-josefin)',
                fontSize: 12,
                outline: 'none',
                colorScheme: 'light dark',
              }}
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              style={{
                display: 'block',
                fontSize: 10,
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-josefin)',
                marginBottom: 8,
              }}
            >
              Stage
            </label>
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value as Stage)}
              style={{
                width: '100%',
                padding: '10px 12px',
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                borderRadius: 10,
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-josefin)',
                fontSize: 12,
                outline: 'none',
                colorScheme: 'light dark',
              }}
            >
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {STAGE_META[s].label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Color */}
        <label
          style={{
            display: 'block',
            fontSize: 10,
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: 'var(--text-muted)',
            fontFamily: 'var(--font-josefin)',
            marginTop: 18,
            marginBottom: 8,
          }}
        >
          Color
        </label>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(12, 1fr)',
            gap: 6,
          }}
        >
          {CUSTOM_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              style={{
                aspectRatio: '1 / 1',
                background: c,
                opacity: color === c ? 1 : 0.38,
                outline: color === c ? `1px solid ${c}` : 'none',
                outlineOffset: 2,
                transform: color === c ? 'scale(1.08)' : 'scale(1)',
                transition: 'all 160ms ease',
                borderRadius: 4,
                border: 'none',
                cursor: 'pointer',
              }}
              aria-label={`Color ${c}`}
            />
          ))}
        </div>

        {/* Preview */}
        <div
          style={{
            marginTop: 16,
            padding: '10px 14px',
            border: `1px solid ${color}3A`,
            background: `${color}12`,
            borderRadius: 10,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div style={{ width: 2, height: 24, background: color, borderRadius: 2 }} />
          <div>
            <div
              style={{
                fontSize: 9,
                letterSpacing: '0.22em',
                textTransform: 'uppercase',
                fontFamily: 'var(--font-josefin)',
                color,
              }}
            >
              Custom
            </div>
            <div
              style={{
                fontSize: 14,
                fontFamily: 'var(--font-josefin)',
                fontWeight: 300,
                letterSpacing: '0.02em',
                color: 'var(--text-primary)',
                marginTop: 2,
              }}
            >
              {name || 'Card Name'}
            </div>
          </div>
        </div>

        {error && (
          <p
            style={{
              marginTop: 10,
              fontSize: 11,
              color: 'rgb(240,130,120)',
              fontFamily: 'var(--font-urbanist)',
            }}
          >
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={saving || !name.trim()}
          style={{
            marginTop: 20,
            width: '100%',
            padding: '12px 16px',
            fontSize: 11,
            letterSpacing: '0.24em',
            textTransform: 'uppercase',
            fontFamily: 'var(--font-josefin)',
            borderRadius: 10,
            border: '1px solid',
            borderColor:
              name.trim() && !saving ? 'var(--accent-border-strong)' : 'var(--border)',
            background:
              name.trim() && !saving ? 'var(--accent-bg-strong)' : 'var(--surface)',
            color: name.trim() && !saving ? 'var(--accent-light)' : 'var(--text-muted)',
            cursor: name.trim() && !saving ? 'pointer' : 'not-allowed',
            opacity: saving ? 0.6 : 1,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            transition: 'all 220ms ease',
          }}
        >
          {saving && <Loader2 size={13} className="animate-spin" />}
          {saving ? 'Creating…' : 'Create Card'}
        </button>

        <style jsx>{`
          @keyframes custom-backdrop-in {
            from { opacity: 0; }
            to   { opacity: 1; }
          }
          @keyframes custom-sheet-in {
            from { opacity: 0; transform: translateY(18px) scale(0.98); }
            to   { opacity: 1; transform: translateY(0) scale(1); }
          }
          @media (min-width: 640px) {
            form {
              margin-bottom: auto !important;
              margin-top: auto !important;
            }
          }
        `}</style>
      </form>
    </div>
  );
}

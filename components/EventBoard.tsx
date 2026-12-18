'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Plus, ChevronLeft, MapPin, Calendar, Loader2, ExternalLink, RotateCcw, Trash2, AlertTriangle, PackageOpen, MoreHorizontal, CheckCircle2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { Event, InventoryCase, EventCard, DisplayCard, Stage, STAGES, calcReadiness } from '@/lib/types';
import { playCardMove } from '@/lib/sounds';
import ProgressBar from './ProgressBar';
import StageColumn from './StageColumn';
import InventoryPool from './InventoryPool';
import CardDetailSheet from './CardDetailSheet';
import CreateCustomCardModal from './CreateCustomCardModal';
import PullFromEventModal from './PullFromEventModal';
import Logo from './Logo';
import Link from 'next/link';
import { STAGE_COLORS } from '@/lib/caseColors';
import TeamSelect from './TeamSelect';
import { useToast } from '@/lib/toastContext';
import { DRIVERS, APPROVERS, LEAD_TECHS } from '@/lib/team';

interface EventBoardProps { eventId: string; }

type MobileTab = Stage | 'pool';

const MOBILE_TABS: { id: MobileTab; label: string }[] = [
  { id: 'pool', label: 'Pool' },
  { id: 'invoice', label: 'Invoice' },
  { id: 'charging', label: 'Charging' },
  { id: 'prepped', label: 'Prepped' },
  { id: 'loaded', label: 'Loaded' },
];

function buildDisplayCards(inventoryCases: InventoryCase[], eventCards: EventCard[] | null): DisplayCard[] {
  const cards = eventCards ?? [];
  const result: DisplayCard[] = [];
  for (const ic of inventoryCases) {
    const ec = cards.find(e => e.inventory_case_id === ic.id);
    result.push({
      displayId: `inv-${ic.id}`, inventoryCaseId: ic.id, eventCardId: ec?.id,
      type: ic.type, letter: ic.letter, displayName: `${ic.type} ${ic.letter}`,
      isCustom: false, stage: ec?.stage ?? null,
      notes: ec?.notes, approved_by: ec?.approved_by, prepped_by: ec?.prepped_by,
      images: ec?.images ?? [],
      caseShop: ic.shop,
      standardLightCount: ic.standard_light_count,
      actualLightCount: ic.actual_light_count,
      checklist_state: ec?.checklist_state,
      checklist_packed: ec?.checklist_packed,
      has_tools_warning: ec?.has_tools_warning,
    });
  }
  for (const ec of cards.filter(e => e.is_custom)) {
    result.push({
      displayId: `custom-${ec.id}`, eventCardId: ec.id,
      type: 'Custom', letter: '', displayName: ec.custom_name ?? 'Custom',
      isCustom: true, customColor: ec.custom_color, stage: ec.stage ?? null,
      notes: ec.notes, approved_by: ec.approved_by, prepped_by: ec.prepped_by,
      images: ec.images ?? [],
    });
  }
  return result;
}

function formatDate(dateStr?: string) {
  if (!dateStr) return null;
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const SHOP_ACCENT: Record<string, string> = {
  Orlando: 'rgba(100,160,210,0.7)',
  Dallas:  'rgba(210,160,80,0.7)',
};

// Card sort order by type (Change 4)
const CARD_TYPE_ORDER: Record<string, number> = {
  'Pinspot': 1,
  'Dacore': 2,
  'Pixel Brick': 3,
  'AX5': 4,
  'AX5 ETC': 5,
  'Pixel Tube': 6,
  'AX2': 7,
  'Dual Beam': 8,
  'Gobo': 9,
  'Super Spot': 10,
  'Plutos': 11,
  'Chandelier': 12,
  'Dome Lights': 13,
  'Haze Machines': 14,
  'LED': 15,
  'Charging': 16,
  'Poles': 17,
  'Rigging Kit': 18,
  'Pulley': 19,
  'Tabletop': 20,
  'First Aid': 21,
  'Tools': 22,
  'Carts': 23,
  'Circle Brackets': 24,
  'Air Wall Track': 25,
  'Clamp Brackets Tree': 26,
};

function sortCards(a: DisplayCard, b: DisplayCard): number {
  const aOrder = CARD_TYPE_ORDER[a.type] ?? 99;
  const bOrder = CARD_TYPE_ORDER[b.type] ?? 99;
  if (aOrder !== bOrder) return aOrder - bOrder;
  return a.displayName.localeCompare(b.displayName);
}

const READINESS_COLOR = (score: number) =>
  score >= 80 ? 'rgba(120,200,140,0.8)'
  : score >= 40 ? 'rgba(210,160,80,0.8)'
  : 'rgba(220,100,80,0.7)';

// ─── Cybertruck Panel ─────────────────────────────────────────────────────────

const DRIVER_OPTIONS = DRIVERS;
// Driving events: pick which vehicle is taking the cases.
// "Truck 1" is an EV truck with free fast-charging — preferred for longer drives.
// "Truck 2" is the second EV truck. "Trailer" for big loads (>15 cases).
// (Stored in event.dropoff_driver to avoid a DB migration.)
const VEHICLE_OPTIONS = ['Truck 1', 'Truck 2', 'Trailer', 'U-Haul'] as const;
const VEHICLE_NOTES: Record<(typeof VEHICLE_OPTIONS)[number], string> = {
  'Truck 1': 'Free fast-charging',
  'Truck 2': 'Second EV truck',
  Trailer: 'For loads > 15 cases',
  'U-Haul': 'Rental for overflow',
};

// Distance heuristic: rough mileage from Orlando using location text matching.
// Used to decide which vehicle to suggest when there are multiple driving events.
const ORLANDO_DISTANCE_HINTS: { match: RegExp; miles: number }[] = [
  // Florida (close)
  { match: /\b(orlando|kissimmee|winter park|lake mary|sanford|deltona)\b/i, miles: 15 },
  { match: /\b(tampa|st\.?\s*pete|st\.?\s*petersburg|clearwater|sarasota|longboat|brandon)\b/i, miles: 95 },
  { match: /\b(ocala|gainesville|daytona|melbourne|cocoa|titusville)\b/i, miles: 90 },
  { match: /\b(palm beach|west palm|boca raton|jupiter|stuart)\b/i, miles: 175 },
  { match: /\b(miami|fort lauderdale|ft\.?\s*lauderdale|hollywood\s*fl|naples|fort myers|ft\.?\s*myers|key west)\b/i, miles: 240 },
  { match: /\b(jacksonville|st\.?\s*augustine|tallahassee|panama city|destin|seaside|pensacola)\b/i, miles: 280 },
  // Far southeast
  { match: /\b(savannah|charleston|kiawah|hilton head|atlanta|macon|columbia\s*sc)\b/i, miles: 470 },
  { match: /\b(nashville|chattanooga|knoxville|memphis|birmingham|huntsville|new orleans|baton rouge)\b/i, miles: 700 },
  // Texas / mountain west / northeast (very far)
  { match: /\b(dallas|houston|austin|san antonio|tyler|waco|oklahoma|kansas|denver|aspen|vail|telluride|los angeles|las vegas|phoenix|scottsdale|chicago|detroit|new york|nyc|boston|philadelphia|washington)\b/i, miles: 1100 },
];

function estimateMilesFromOrlando(location: string | null): number {
  if (!location) return 250; // unknown — assume mid-range
  for (const { match, miles } of ORLANDO_DISTANCE_HINTS) {
    if (match.test(location)) return miles;
  }
  // No hint matched — assume average road trip
  return 250;
}

async function suggestDrivingVehicle(currentEventId: string, currentLocation: string | null): Promise<string> {
  // Look up other active driving events that already have a vehicle assigned.
  const { data, error } = await supabase
    .from('events')
    .select('id,location,is_driving,dropoff_driver,archived_at')
    .eq('is_driving', true)
    .is('archived_at', null);
  if (error || !data) return 'Truck 1';

  const others = (data as { id: string; location: string | null; dropoff_driver: string | null }[])
    .filter(e => e.id !== currentEventId && e.dropoff_driver && (e.dropoff_driver === 'Truck 1' || e.dropoff_driver === 'Truck 2'));

  // No other driving events → default to Truck 1 (free supercharging).
  if (others.length === 0) return 'Truck 1';

  // Compare distances. The FURTHER event takes Truck 1 (best for long drives),
  // the CLOSER event takes Truck 2.
  const myMiles = estimateMilesFromOrlando(currentLocation);

  // Find any other event currently assigned to Truck 1
  const otherTruck1 = others.find(e => e.dropoff_driver === 'Truck 1');
  if (otherTruck1) {
    const otherMiles = estimateMilesFromOrlando(otherTruck1.location);
    if (myMiles > otherMiles) {
      // We're further — we should take Truck 1. Hand the existing Truck 1 event
      // off to Truck 2 in the background.
      try {
        await supabase.from('events').update({ dropoff_driver: 'Truck 2' }).eq('id', otherTruck1.id);
      } catch (err) { console.error('vehicle reassignment failed:', err); }
      return 'Truck 1';
    }
    return 'Truck 2';
  }
  // Other event has Truck 2 only → we take Truck 1
  return 'Truck 1';
}

// ── Always-visible compact pill: "Fits in a Cybertruck ✓" / "Use the trailer" ──
// Rendered on both flying and driving events so the user always sees the fit status.
// States:
//   0 cases      → neutral "Add cases to see fit"
//   1–15 cases   → green "Fits in a Cybertruck ✓"
//   > 15 cases   → amber "Use the trailer →"
function CybertruckFitPill({ assignedCount, variant = 'inline' }: { assignedCount: number; variant?: 'inline' | 'header' }) {
  const isEmpty = assignedCount === 0;
  const fits = !isEmpty && assignedCount <= 15;
  const over = assignedCount > 15;

  const color  = isEmpty ? 'rgba(255,255,255,0.55)' : fits ? 'rgba(120,200,140,0.95)' : 'rgba(220,165,60,0.95)';
  const bg     = isEmpty ? 'rgba(255,255,255,0.02)' : fits ? 'rgba(120,200,140,0.07)' : 'rgba(220,165,60,0.07)';
  const border = isEmpty ? 'rgba(255,255,255,0.10)' : fits ? 'rgba(120,200,140,0.32)' : 'rgba(220,165,60,0.32)';
  const glow   = isEmpty ? 'none'
    : fits ? '0 0 0 1px rgba(120,200,140,0.12), 0 8px 24px rgba(120,200,140,0.10), inset 0 1px 0 rgba(255,255,255,0.05)'
    : '0 0 0 1px rgba(220,165,60,0.12), 0 8px 24px rgba(220,165,60,0.10), inset 0 1px 0 rgba(255,255,255,0.05)';

  const label = isEmpty ? 'Add cases to see fit' : fits ? 'Fits in a Cybertruck ✓' : 'Use the trailer →';
  const sub   = isEmpty ? 'Cybertruck calculator' : `${assignedCount} case${assignedCount === 1 ? '' : 's'} assigned`;

  const isHeader = variant === 'header';

  return (
    <div
      role="status"
      aria-label={label}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: isHeader ? '12px' : '10px',
        padding: isHeader ? '10px 16px' : '8px 14px',
        border: `1px solid ${border}`,
        background: bg,
        borderRadius: '12px',
        alignSelf: 'flex-start',
        boxShadow: glow,
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        transition: 'background 320ms ease, border-color 320ms ease, box-shadow 320ms ease',
      }}
    >
      {/* Truck icon — SVG for fits/empty, emoji for over */}
      {over ? (
        <span style={{ fontSize: isHeader ? '20px' : '16px', lineHeight: 1 }}>🚛</span>
      ) : (
        <svg
          width={isHeader ? '26' : '22'}
          height={isHeader ? '16' : '14'}
          viewBox="0 0 22 14"
          fill="none"
          style={{ flexShrink: 0, color }}
        >
          <rect x="0" y="4" width="13" height="8" rx="1" fill="currentColor" opacity="0.65" />
          <path d="M13 5.5 L13 2 L19 2 L22 7 L22 12 L13 12 Z" fill="currentColor" opacity="0.78" />
          <circle cx="4"  cy="12" r="2" fill="currentColor" />
          <circle cx="17" cy="12" r="2" fill="currentColor" />
        </svg>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
        <span style={{
          fontSize: isHeader ? '13px' : '12px',
          fontWeight: 500,
          color,
          fontFamily: 'var(--font-josefin)',
          letterSpacing: '0.03em',
          whiteSpace: 'nowrap',
        }}>
          {label}
        </span>
        <span style={{
          fontSize: isHeader ? '10px' : '10px',
          fontWeight: 400,
          color: 'var(--text-dim)',
          fontFamily: 'var(--font-urbanist)',
          marginTop: '3px',
          letterSpacing: '0.02em',
          whiteSpace: 'nowrap',
        }}>
          {sub}
        </span>
      </div>
    </div>
  );
}

function CybertruckPanel({
  assignedCount,
  event,
  isDriving,
  onDriverChange,
}: {
  assignedCount: number;
  event: Event;
  isDriving: boolean;
  onDriverChange: (field: 'dropoff_driver' | 'pickup_driver', val: string) => void;
}) {
  // ─── Flying event: airport drop-off / pick-up (fit pill lives in the event header now) ──
  if (!isDriving) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {/* Flying to venue + airport drivers */}
        <div style={{ border: '1px solid var(--border-subtle)', background: 'transparent', padding: '10px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '10px' }}>
            <span style={{ fontSize: '18px' }}>✈</span>
            <div>
              <div style={{ fontSize: '12px', fontWeight: 300, color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.04em' }}>
                Flying to venue
              </div>
              <div style={{ fontSize: '9px', fontWeight: 200, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', marginTop: '2px' }}>
                {assignedCount} case{assignedCount !== 1 ? 's' : ''} assigned
              </div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
            {(['dropoff_driver', 'pickup_driver'] as const).map(field => (
              <div key={field}>
                <div style={{ fontSize: '7px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', marginBottom: '3px' }}>
                  {field === 'dropoff_driver' ? 'Airport Drop-off' : 'Airport Pick-up'}
                </div>
                <select
                  value={event[field] ?? ''}
                  onChange={e => onDriverChange(field, e.target.value)}
                  style={{
                    width: '100%', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 0,
                    color: 'var(--text-secondary)', fontSize: '10px', fontFamily: 'var(--font-josefin)',
                    padding: '4px 6px', outline: 'none', cursor: 'pointer', colorScheme: 'light dark',
                  }}
                >
                  <option value="">—</option>
                  {DRIVER_OPTIONS.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ─── Driving event: cybertruck fits/needs-trailer + vehicle picker ──
  const fits = assignedCount > 0 && assignedCount <= 15;
  const needsTrailer = assignedCount > 15;

  const statusText = assignedCount === 0
    ? 'Assign vehicle'
    : fits
      ? 'Fits in a Cybertruck'
      : 'Use the trailer';

  const statusColor = assignedCount === 0
    ? 'var(--text-dim)'
    : fits
      ? 'rgba(120,200,140,0.9)'
      : 'rgba(220,165,60,0.9)';

  const borderColor = assignedCount === 0
    ? 'var(--border-subtle)'
    : fits
      ? 'rgba(120,200,140,0.2)'
      : 'rgba(220,165,60,0.2)';

  const bg = assignedCount === 0
    ? 'transparent'
    : fits
      ? 'rgba(120,200,140,0.04)'
      : 'rgba(220,165,60,0.04)';

  return (
    <div style={{ border: `1px solid ${borderColor}`, background: bg, padding: '10px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '10px' }}>
        {needsTrailer ? (
          <span style={{ fontSize: '18px' }}>🚛</span>
        ) : (
          <svg width="22" height="14" viewBox="0 0 22 14" fill="none" style={{ flexShrink: 0, color: statusColor }}>
            <rect x="0" y="4" width="13" height="8" rx="1" fill="currentColor" opacity="0.6"/>
            <path d="M13 5.5 L13 2 L19 2 L22 7 L22 12 L13 12 Z" fill="currentColor" opacity="0.7"/>
            <circle cx="4" cy="12" r="2" fill="currentColor"/>
            <circle cx="17" cy="12" r="2" fill="currentColor"/>
          </svg>
        )}
        <div>
          <div style={{ fontSize: '12px', fontWeight: 300, color: statusColor, fontFamily: 'var(--font-josefin)', letterSpacing: '0.04em' }}>
            {statusText}{fits ? ' ✓' : needsTrailer ? ' →' : ''}
          </div>
          <div style={{ fontSize: '9px', fontWeight: 200, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', marginTop: '2px' }}>
            {assignedCount} case{assignedCount !== 1 ? 's' : ''} assigned
          </div>
        </div>
      </div>
      <div>
        <div style={{ fontSize: '7px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', marginBottom: '4px' }}>
          Vehicle
        </div>
        <select
          value={event.dropoff_driver ?? ''}
          onChange={e => onDriverChange('dropoff_driver', e.target.value)}
          style={{
            width: '100%',
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: '6px',
            color: 'var(--text-secondary)',
            fontSize: '12px',
            fontFamily: 'var(--font-josefin)',
            padding: '6px 8px',
            outline: 'none',
            cursor: 'pointer',
            colorScheme: 'light dark',
            letterSpacing: '0.04em',
          }}
        >
          <option value="">— Select vehicle —</option>
          {VEHICLE_OPTIONS.map(v => <option key={v} value={v}>{v}</option>)}
        </select>
        {event.dropoff_driver && VEHICLE_NOTES[event.dropoff_driver as keyof typeof VEHICLE_NOTES] && (
          <div style={{
            fontSize: '9px',
            color: 'var(--text-dim)',
            fontFamily: 'var(--font-urbanist)',
            fontWeight: 300,
            marginTop: '4px',
            letterSpacing: '0.04em',
            fontStyle: 'italic',
          }}>
            {VEHICLE_NOTES[event.dropoff_driver as keyof typeof VEHICLE_NOTES]}
          </div>
        )}
      </div>
    </div>
  );
}

export default function EventBoard({ eventId }: EventBoardProps) {
  const router = useRouter();
  const notify = useToast();
  const [event, setEvent] = useState<Event | null>(null);
  const [displayCards, setDisplayCards] = useState<DisplayCard[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedCard, setSelectedCard] = useState<DisplayCard | null>(null);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('pool');
  const [teamMembers, setTeamMembers] = useState<string[]>([]);
  const [quickInvoiceMode, setQuickInvoiceMode] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeletingEvent, setIsDeletingEvent] = useState(false);
  const [conflictModal, setConflictModal] = useState<{
    card: DisplayCard;
    conflictEvent: string;
    conflictDates: string;
    onConfirm: () => void;
  } | null>(null);

  // ── Drag-and-drop state ────────────────────────────────────────────────────
  // Mirrors MasterPrepBoard's pattern. Persisted drag-mode toggle, ghost element
  // for mobile touch drag, time-bounded click suppression, auto-scroll RAF.
  const [dragMode, setDragMode] = useState(true);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<{ kind: 'pool' } | { kind: 'stage'; stage: Stage } | null>(null);
  const draggingCardRef = useRef<DisplayCard | null>(null);
  const touchDragRef = useRef<{
    card: DisplayCard;
    startX: number;
    startY: number;
    moved: boolean;
    ghost: HTMLElement | null;
  } | null>(null);
  const dragEndAtRef = useRef<number>(0);
  const touchScrollRafRef = useRef<number | null>(null);
  const touchScrollSpeedRef = useRef<number>(0);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('event-board-drag-mode');
      if (saved === '0') setDragMode(false);
    }
  }, []);
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('event-board-drag-mode', dragMode ? '1' : '0');
    }
  }, [dragMode]);

  // Safety net: any drag that ends/cancels anywhere clears all drag state
  // AND sweeps any orphaned drag-ghost nodes from the DOM. Ghosts are appended
  // to document.body and tagged with .event-board-drag-ghost so we can find
  // them even after the touch state got out of sync — that's what caused the
  // "stuck card floating in a stage column" bug.
  useEffect(() => {
    const sweepGhosts = () => {
      document.querySelectorAll('.event-board-drag-ghost').forEach(el => el.remove());
    };
    const clearDragState = () => {
      draggingCardRef.current = null;
      if (touchDragRef.current?.ghost) touchDragRef.current.ghost.remove();
      touchDragRef.current = null;
      if (touchScrollRafRef.current !== null) {
        cancelAnimationFrame(touchScrollRafRef.current);
        touchScrollRafRef.current = null;
      }
      touchScrollSpeedRef.current = 0;
      dragEndAtRef.current = Date.now();
      setDraggingKey(null);
      setDragOverTarget(null);
      sweepGhosts();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') clearDragState();
    };
    // Mount-time sweep: kills any ghost left over from a previous mount / hot reload
    sweepGhosts();
    document.addEventListener('dragend', clearDragState);
    document.addEventListener('drop', clearDragState);
    document.addEventListener('touchcancel', clearDragState);
    document.addEventListener('pointercancel', clearDragState);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', clearDragState);
    // Escape key kills a stuck ghost
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') clearDragState(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('dragend', clearDragState);
      document.removeEventListener('drop', clearDragState);
      document.removeEventListener('touchcancel', clearDragState);
      document.removeEventListener('pointercancel', clearDragState);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', clearDragState);
      document.removeEventListener('keydown', onKey);
      sweepGhosts();
    };
  }, []);

  // Change 6: Vehicle assignment
  const [isDriving, setIsDriving] = useState(false);

  // v11: Pull-from-other-event modal
  const [pullModalOpen, setPullModalOpen] = useState(false);

  // v12: Header UI — process action + overflow menu
  const [showProcessConfirm, setShowProcessConfirm] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  async function handleProcessEvent() {
    if (!event) return;
    setIsProcessing(true);
    try {
      const returnedAt = new Date().toISOString();
      const actor = 'Guest User';
      const { data: cards, error: fetchErr } = await supabase
        .from('event_cards')
        .select('id, inventory_case_id')
        .eq('event_id', eventId)
        .is('returned_at', null);
      if (fetchErr) throw fetchErr;
      const count = cards?.length ?? 0;
      if (count > 0) {
        const ids = cards!.map(c => c.id);
        await supabase.from('event_cards').update({
          returned_at: returnedAt, returned_by: actor, return_status: 'ok', stage: null,
        }).in('id', ids);
        const incidents = cards!.filter(c => c.inventory_case_id).map(c => ({
          event_id: eventId, inventory_case_id: c.inventory_case_id!, type: 'ok' as const, last_updated_by: actor,
        }));
        if (incidents.length > 0) await supabase.from('return_incidents').insert(incidents);
      }
      await supabase.from('events').update({ processed_at: returnedAt, processed_by: actor }).eq('id', eventId);
      notify.success(`${event.name} processed`, count > 0 ? `${count} case${count === 1 ? '' : 's'} returned OK — inventory updated` : 'No cases to return');
      router.push('/events');
    } catch (err) {
      notify.error('Process failed', err instanceof Error ? err.message : 'Requires v12 migration');
      setIsProcessing(false);
      setShowProcessConfirm(false);
    }
  }

  // Change 5: Sign-off state
  const [shopSignoffName, setShopSignoffName] = useState('');
  const [shopSignoffTyped, setShopSignoffTyped] = useState('');
  const [leadtechSignoffName, setLeadtechSignoffName] = useState('');
  const [leadtechSignoffTyped, setLeadtechSignoffTyped] = useState('');
  const [shopSigned, setShopSigned] = useState(false);
  const [leadtechSigned, setLeadtechSigned] = useState(false);
  const [signoffSaving, setSignoffSaving] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [eventRes, casesRes, cardsRes] = await Promise.all([
        supabase.from('events').select('*').eq('id', eventId).single(),
        supabase.from('inventory_cases').select('*').order('sort_order'),
        supabase.from('event_cards').select('*, images:event_card_images(*)').eq('event_id', eventId),
      ]);
      if (eventRes.error) throw eventRes.error;
      const evData = eventRes.data as Event;
      setEvent(evData);
      setTeamMembers(evData.team_members ?? []);
      setIsDriving(evData.is_driving ?? false);
      // Load sign-off state
      if (evData.shop_signoff_name && evData.shop_signoff_typed) {
        setShopSignoffName(evData.shop_signoff_name);
        setShopSignoffTyped(evData.shop_signoff_typed);
        setShopSigned(true);
      }
      if (evData.leadtech_signoff_name && evData.leadtech_signoff_typed) {
        setLeadtechSignoffName(evData.leadtech_signoff_name);
        setLeadtechSignoffTyped(evData.leadtech_signoff_typed);
        setLeadtechSigned(true);
      }
      if (cardsRes.error) console.error('event_cards query failed:', cardsRes.error);
      setDisplayCards(buildDisplayCards(
        (casesRes.data ?? []) as InventoryCase[],
        cardsRes.data as EventCard[] | null,
      ));
    } catch (err) { console.error(err); }
    finally { setIsLoading(false); }
  }, [eventId]);

  useEffect(() => { loadData(); }, [loadData]);

  async function handleDeleteEvent() {
    if (!event || isDeletingEvent) return;
    setIsDeletingEvent(true);
    const name = event.name;
    try {
      const { error } = await supabase
        .from('events')
        .update({ archived_at: new Date().toISOString() })
        .eq('id', eventId);
      if (error) throw error;
      notify.success('Event deleted', name);
      router.push('/events');
    } catch (err) {
      console.error(err);
      notify.error('Could not delete event', err instanceof Error ? err.message : 'Please try again');
      setIsDeletingEvent(false);
    }
  }

  async function handleTeamChange(members: string[]) {
    const prev = teamMembers;
    setTeamMembers(members);
    try {
      const { error } = await supabase.from('events').update({ team_members: members }).eq('id', eventId);
      if (error) throw error;
    } catch (err) {
      console.error('team update failed:', err);
      setTeamMembers(prev); // revert optimistic update
      notify.error('Could not update team', err instanceof Error ? err.message : 'Please try again');
    }
  }

  async function handleIsDrivingToggle() {
    const next = !isDriving;
    const prev = isDriving;
    setIsDriving(next);
    try {
      // When turning ON: auto-suggest a vehicle.
      // - Default to Truck 1 (free fast-charging on long drives).
      // - If another driving event already has Truck 1 assigned, compare distances
      //   from Orlando — assign Truck 1 to whichever event is FURTHER, Truck 2 closer.
      let patch: Partial<Event> = { is_driving: next };
      if (next && event) {
        const suggested = await suggestDrivingVehicle(eventId, event.location ?? null);
        patch = { ...patch, dropoff_driver: suggested };
      }
      const { error } = await supabase.from('events').update(patch).eq('id', eventId);
      if (error) throw error;
      setEvent(cur => cur ? { ...cur, ...patch } : cur);
    } catch (err) {
      console.error('is_driving update failed:', err);
      setIsDriving(prev);
      notify.error('Could not update transport', err instanceof Error ? err.message : 'Please try again');
    }
  }

  async function handleDriverChange(field: 'dropoff_driver' | 'pickup_driver', val: string) {
    const prevVal = event?.[field] ?? null;
    setEvent(cur => cur ? { ...cur, [field]: val } : cur);
    try {
      const { error } = await supabase.from('events').update({ [field]: val }).eq('id', eventId);
      if (error) throw error;
    } catch (err) {
      console.error('driver update failed:', err);
      setEvent(cur => cur ? { ...cur, [field]: prevVal } : cur);
      notify.error('Could not update driver', err instanceof Error ? err.message : 'Please try again');
    }
  }

  async function handleSignOff(role: 'shop' | 'leadtech') {
    if (signoffSaving) return;
    setSignoffSaving(true);
    const isShop = role === 'shop';
    const name = isShop ? shopSignoffName : leadtechSignoffName;
    const typed = isShop ? shopSignoffTyped : leadtechSignoffTyped;
    const bothSigned = isShop ? leadtechSigned : shopSigned;
    try {
      const updates: Record<string, unknown> = isShop
        ? { shop_signoff_name: name, shop_signoff_typed: typed }
        : { leadtech_signoff_name: name, leadtech_signoff_typed: typed };
      if (bothSigned) updates.signoff_complete = true;
      const { error } = await supabase.from('events').update(updates).eq('id', eventId);
      if (error) throw error;
      if (isShop) setShopSigned(true);
      else setLeadtechSigned(true);
      setEvent(prev => prev ? { ...prev, ...updates } : prev);
      notify.success(`${isShop ? 'Shop' : 'Lead tech'} signed off`, bothSigned ? 'Event ready to load' : undefined);
    } catch (err) {
      console.error('sign-off failed:', err);
      notify.error('Sign-off failed', err instanceof Error ? err.message : 'Please try again');
    }
    finally { setSignoffSaving(false); }
  }

  function handleCardUpdated(updates: Partial<DisplayCard> & { eventCardId: string }) {
    setDisplayCards(prev => prev.map(card => {
      // Match by eventCardId when both have one (normal case)
      if (card.eventCardId && card.eventCardId === updates.eventCardId) return { ...card, ...updates };
      // Match by displayId when this card doesn't have an eventCardId yet (new card being saved for the first time)
      if (!card.eventCardId && updates.displayId && card.displayId === updates.displayId) return { ...card, ...updates };
      return card;
    }));
    setSelectedCard(prev => prev ? { ...prev, ...updates } : prev);
  }

  function handleCardMoved(movedCard: DisplayCard, newStage: Stage | null) {
    playCardMove();
    setDisplayCards(prev => prev.map(card =>
      card.displayId === movedCard.displayId ? { ...card, eventCardId: movedCard.eventCardId, stage: newStage } : card
    ));
  }

  async function checkConflict(card: DisplayCard): Promise<{ conflictEvent: string; conflictDates: string } | null> {
    if (!card.inventoryCaseId || !event) return null;

    const { data } = await supabase
      .from('event_cards')
      .select('event_id, stage, event:events(id, name, event_start_date, event_end_date, archived_at)')
      .eq('inventory_case_id', card.inventoryCaseId)
      .not('stage', 'is', null);

    if (!data) return null;

    for (const ec of data) {
      const ev = ec.event as any;
      if (!ev || ev.archived_at) continue;
      if (ev.id === event.id) continue;

      if (event.event_start_date && event.event_end_date && ev.event_start_date && ev.event_end_date) {
        const myStart = new Date(event.event_start_date);
        const myEnd = new Date(event.event_end_date);
        const otherStart = new Date(ev.event_start_date);
        const otherEnd = new Date(ev.event_end_date);

        if (myStart <= otherEnd && myEnd >= otherStart) {
          const dateRange = `${formatDate(ev.event_start_date)} – ${formatDate(ev.event_end_date)}`;
          return { conflictEvent: ev.name, conflictDates: dateRange };
        }
      }
    }
    return null;
  }

  async function doQuickInvoice(card: DisplayCard) {
    playCardMove();
    try {
      let ecId = card.eventCardId;
      if (!ecId) {
        const insertData: Record<string, unknown> = { event_id: eventId, is_custom: card.isCustom };
        if (!card.isCustom) insertData.inventory_case_id = card.inventoryCaseId;
        else { insertData.custom_name = card.displayName; insertData.custom_color = card.customColor; }
        const { data, error } = await supabase.from('event_cards').insert(insertData).select('id').single();
        if (error) throw error;
        ecId = data.id;
      }
      const { error } = await supabase.from('event_cards').update({ stage: 'invoice' }).eq('id', ecId);
      if (error) throw error;
      setDisplayCards(prev => prev.map(c =>
        c.displayId === card.displayId ? { ...c, eventCardId: ecId, stage: 'invoice' as Stage } : c
      ));
      const name = card.isCustom ? card.displayName : `${card.type} ${card.letter}`;
      notify.success('Quick-added to Invoice', name);
    } catch (err) {
      console.error(err);
      notify.error('Could not add card', err instanceof Error ? err.message : 'Please try again');
    }
  }

  // ── Drag & drop: core move ───────────────────────────────────────────────
  // Generalizes doQuickInvoice: move a card to any stage, or back to the pool
  // (newStage=null). Handles insert-if-needed, stage update, and mega-pool
  // deletion for custom cards.
  async function performDragMove(card: DisplayCard, newStage: Stage | null) {
    playCardMove();
    try {
      // Moving a custom card back to the pool means deleting it entirely.
      if (newStage === null && card.isCustom) {
        if (card.eventCardId) {
          const { error } = await supabase.from('event_cards').delete().eq('id', card.eventCardId);
          if (error) throw error;
        }
        setDisplayCards(prev => prev.filter(c => c.displayId !== card.displayId));
        return;
      }
      // Moving a non-custom card back to the pool: delete the event_cards row.
      if (newStage === null) {
        if (card.eventCardId) {
          const { error } = await supabase.from('event_cards').delete().eq('id', card.eventCardId);
          if (error) throw error;
        }
        setDisplayCards(prev => prev.map(c =>
          c.displayId === card.displayId ? { ...c, eventCardId: undefined, stage: null } : c
        ));
        return;
      }
      // Otherwise it's a real stage change: create the event_cards row if missing,
      // then update its stage.
      let ecId = card.eventCardId;
      if (!ecId) {
        const insertData: Record<string, unknown> = { event_id: eventId, is_custom: card.isCustom };
        if (!card.isCustom) insertData.inventory_case_id = card.inventoryCaseId;
        else { insertData.custom_name = card.displayName; insertData.custom_color = card.customColor; }
        const { data, error } = await supabase.from('event_cards').insert(insertData).select('id').single();
        if (error) throw error;
        ecId = data.id;
      }
      const { error } = await supabase.from('event_cards').update({ stage: newStage }).eq('id', ecId);
      if (error) throw error;
      setDisplayCards(prev => prev.map(c =>
        c.displayId === card.displayId ? { ...c, eventCardId: ecId, stage: newStage } : c
      ));
    } catch (err) {
      console.error(err);
      notify.error('Could not move card', err instanceof Error ? err.message : 'Please try again');
    }
  }

  // ── Drag & drop: HTML5 handlers (desktop) ────────────────────────────────
  function handleCardDragStart(card: DisplayCard, e: React.DragEvent<HTMLButtonElement>) {
    draggingCardRef.current = card;
    setDraggingKey(card.displayId);
    try {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', card.displayId);
    } catch { /* noop */ }
  }
  function handleCardDragEnd() {
    draggingCardRef.current = null;
    dragEndAtRef.current = Date.now();
    setDraggingKey(null);
    setDragOverTarget(null);
  }
  function handleDragOverStage(stage: Stage, e: React.DragEvent<HTMLDivElement>) {
    if (!draggingCardRef.current) return;
    e.preventDefault();
    try { e.dataTransfer.dropEffect = 'move'; } catch { /* noop */ }
    setDragOverTarget({ kind: 'stage', stage });
  }
  function handleDragLeaveStage(stage: Stage) {
    setDragOverTarget(t => (t && t.kind === 'stage' && t.stage === stage ? null : t));
  }
  async function handleDropStage(stage: Stage, e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    const card = draggingCardRef.current;
    draggingCardRef.current = null;
    dragEndAtRef.current = Date.now();
    setDraggingKey(null);
    setDragOverTarget(null);
    if (!card || card.stage === stage) return;
    // Moving from pool to a stage: check for conflict
    if (!card.stage && !card.isCustom) {
      const conflict = await checkConflict(card);
      if (conflict) {
        setConflictModal({ card, conflictEvent: conflict.conflictEvent, conflictDates: conflict.conflictDates, onConfirm: () => performDragMove(card, stage) });
        return;
      }
    }
    await performDragMove(card, stage);
  }
  function handleDragOverPool(e: React.DragEvent<HTMLDivElement>) {
    if (!draggingCardRef.current) return;
    e.preventDefault();
    try { e.dataTransfer.dropEffect = 'move'; } catch { /* noop */ }
    setDragOverTarget({ kind: 'pool' });
  }
  function handleDragLeavePool() {
    setDragOverTarget(t => (t && t.kind === 'pool' ? null : t));
  }
  async function handleDropPool(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    const card = draggingCardRef.current;
    draggingCardRef.current = null;
    dragEndAtRef.current = Date.now();
    setDraggingKey(null);
    setDragOverTarget(null);
    if (!card) return;
    // Pool→pool is a no-op. Stage→pool unassigns the card.
    if (!card.stage) return;
    await performDragMove(card, null);
  }

  // ── Drag & drop: touch handlers (mobile) ─────────────────────────────────
  function updateTouchScrollSpeed(clientY: number) {
    const hotZone = 110;
    const maxSpeed = 16;
    const vh = window.innerHeight;
    if (clientY < hotZone) {
      const t = 1 - clientY / hotZone;
      touchScrollSpeedRef.current = -Math.round(t * maxSpeed);
    } else if (clientY > vh - hotZone) {
      const t = 1 - (vh - clientY) / hotZone;
      touchScrollSpeedRef.current = Math.round(t * maxSpeed);
    } else {
      touchScrollSpeedRef.current = 0;
    }
  }
  function touchScrollStep() {
    const speed = touchScrollSpeedRef.current;
    if (speed !== 0) window.scrollBy(0, speed);
    touchScrollRafRef.current = requestAnimationFrame(touchScrollStep);
  }
  function findDropTargetAt(clientX: number, clientY: number): HTMLElement | null {
    // Hide ghost so elementFromPoint doesn't return it
    const ghost = touchDragRef.current?.ghost;
    const prevDisplay = ghost?.style.display;
    if (ghost) ghost.style.display = 'none';
    const el = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
    if (ghost && prevDisplay !== undefined) ghost.style.display = prevDisplay;
    if (!el) return null;
    return el.closest('[data-dropzone]') as HTMLElement | null;
  }
  function handleCardTouchStart(card: DisplayCard, e: React.TouchEvent<HTMLButtonElement>) {
    if (!dragMode) return;
    const t = e.touches[0];
    touchDragRef.current = { card, startX: t.clientX, startY: t.clientY, moved: false, ghost: null };
  }
  function handleCardTouchMove(e: React.TouchEvent<HTMLButtonElement>) {
    const state = touchDragRef.current;
    if (!state) return;
    const t = e.touches[0];
    const dx = t.clientX - state.startX;
    const dy = t.clientY - state.startY;
    if (!state.moved) {
      if (Math.hypot(dx, dy) < 8) return;
      // Commit to drag
      state.moved = true;
      draggingCardRef.current = state.card;
      setDraggingKey(state.card.displayId);
      // Create ghost clone of the card. Tagged with a stable class so the
      // safety-net sweep can find orphans if state gets out of sync.
      const source = e.currentTarget as HTMLElement;
      const ghost = source.cloneNode(true) as HTMLElement;
      ghost.classList.add('event-board-drag-ghost');
      const rect = source.getBoundingClientRect();
      Object.assign(ghost.style, {
        position: 'fixed',
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        pointerEvents: 'none',
        transform: 'scale(1.08)',
        opacity: '0.92',
        zIndex: '9999',
        transition: 'none',
      } as CSSStyleDeclaration);
      document.body.appendChild(ghost);
      state.ghost = ghost;
      touchScrollRafRef.current = requestAnimationFrame(touchScrollStep);
    }
    // Block page scroll once dragging
    if (e.cancelable) e.preventDefault();
    if (state.ghost) {
      state.ghost.style.left = `${t.clientX - (state.startX - parseFloat(state.ghost.style.left))}px`;
      state.ghost.style.top = `${t.clientY - (state.startY - parseFloat(state.ghost.style.top))}px`;
    }
    updateTouchScrollSpeed(t.clientY);
    // Update drag-over highlight
    const zone = findDropTargetAt(t.clientX, t.clientY);
    if (!zone) {
      setDragOverTarget(null);
    } else if (zone.dataset.dropzoneKind === 'pool') {
      setDragOverTarget({ kind: 'pool' });
    } else if (zone.dataset.dropzoneKind === 'stage') {
      const s = zone.dataset.dropzoneStage as Stage | undefined;
      if (s) setDragOverTarget({ kind: 'stage', stage: s });
    }
  }
  async function handleCardTouchEnd(e: React.TouchEvent<HTMLButtonElement>) {
    const state = touchDragRef.current;
    if (!state) return;
    // If we never moved, it's a tap — let the click handler run
    if (!state.moved) {
      touchDragRef.current = null;
      return;
    }
    const t = e.changedTouches[0];
    const zone = findDropTargetAt(t.clientX, t.clientY);
    const card = state.card;
    // Cleanup drag UI
    if (state.ghost) state.ghost.remove();
    touchDragRef.current = null;
    if (touchScrollRafRef.current !== null) {
      cancelAnimationFrame(touchScrollRafRef.current);
      touchScrollRafRef.current = null;
    }
    touchScrollSpeedRef.current = 0;
    draggingCardRef.current = null;
    dragEndAtRef.current = Date.now();
    setDraggingKey(null);
    setDragOverTarget(null);
    if (!zone) return;
    if (zone.dataset.dropzoneKind === 'pool') {
      if (!card.stage) return; // pool→pool no-op
      await performDragMove(card, null);
    } else if (zone.dataset.dropzoneKind === 'stage') {
      const s = zone.dataset.dropzoneStage as Stage | undefined;
      if (!s || card.stage === s) return;
      if (!card.stage && !card.isCustom) {
        const conflict = await checkConflict(card);
        if (conflict) {
          setConflictModal({ card, conflictEvent: conflict.conflictEvent, conflictDates: conflict.conflictDates, onConfirm: () => performDragMove(card, s) });
          return;
        }
      }
      await performDragMove(card, s);
    }
  }
  function handleCardTouchCancel() {
    const state = touchDragRef.current;
    if (state?.ghost) state.ghost.remove();
    touchDragRef.current = null;
    if (touchScrollRafRef.current !== null) {
      cancelAnimationFrame(touchScrollRafRef.current);
      touchScrollRafRef.current = null;
    }
    touchScrollSpeedRef.current = 0;
    draggingCardRef.current = null;
    dragEndAtRef.current = Date.now();
    setDraggingKey(null);
    setDragOverTarget(null);
  }

  async function handleQuickInvoice(card: DisplayCard) {
    // Quick Invoice Mode: pool cards instantly move to invoice
    if (!card || card.stage) {
      // Not in pool — open normally
      setSelectedCard(card);
      setIsSheetOpen(true);
      return;
    }
    const conflict = await checkConflict(card);
    if (conflict) {
      setConflictModal({ card, conflictEvent: conflict.conflictEvent, conflictDates: conflict.conflictDates, onConfirm: () => doQuickInvoice(card) });
      return;
    }
    await doQuickInvoice(card);
  }

  async function handlePoolCardClick(card: DisplayCard) {
    // Suppress click that fires right after a drag ends (200ms window).
    if (Date.now() - dragEndAtRef.current < 200) return;
    if (quickInvoiceMode && !card.stage) {
      await handleQuickInvoice(card);
    } else if (!card.stage) {
      // Opening a pool card normally — check for conflict and warn before opening sheet
      const conflict = await checkConflict(card);
      if (conflict) {
        setConflictModal({
          card,
          conflictEvent: conflict.conflictEvent,
          conflictDates: conflict.conflictDates,
          onConfirm: () => { setSelectedCard(card); setIsSheetOpen(true); },
        });
        return;
      }
      setSelectedCard(card);
      setIsSheetOpen(true);
    } else {
      setSelectedCard(card);
      setIsSheetOpen(true);
    }
  }

  const stageCards = (stage: Stage) =>
    displayCards.filter(c => c.stage === stage).sort(sortCards);

  const poolCards = displayCards.filter(c => !c.stage).sort((a, b) => {
    if (a.isCustom && !b.isCustom) return 1;
    if (!a.isCustom && b.isCustom) return -1;
    return sortCards(a, b);
  });

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--bg)' }}>
        <Loader2 size={18} className="animate-spin" style={{ color: 'var(--text-dim)' }} />
      </div>
    );
  }

  if (!event) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--bg)' }}>
        <p className="text-sm font-light" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)' }}>Event not found.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)' }}>
      {/* Top nav */}
      <header
        className="sticky top-0 z-30 flex items-center justify-between px-5 py-4"
        style={{
          background: 'var(--nav-bg)',
          borderBottom: '1px solid var(--nav-border)',
          backdropFilter: 'blur(16px)',
        }}
      >
        <div className="flex items-center gap-4">
          <Link href="/events" className="flex items-center gap-1.5 transition-opacity hover:opacity-50">
            <ChevronLeft size={13} strokeWidth={1.5} style={{ color: 'var(--text-secondary)' }} />
          </Link>
          <div className="w-px h-4" style={{ background: 'var(--border)' }} />
          <Logo size="sm" asLink={false} />
        </div>

        <div className="flex items-center gap-2">
          {/* Primary action: mark this event processed with no issues */}
          {!event.processed_at && (
            <button
              type="button"
              onClick={() => setShowProcessConfirm(true)}
              className="flex items-center gap-2 transition-opacity hover:opacity-80"
              style={{
                padding: '10px 16px',
                border: '1px solid rgba(120,200,140,0.45)',
                borderRadius: 8,
                background: 'rgba(120,200,140,0.10)',
                color: 'rgba(140,220,160,0.95)',
                fontFamily: 'var(--font-josefin)',
                fontSize: 12,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                fontWeight: 500,
                touchAction: 'manipulation',
                minHeight: 40,
              }}
              title="Mark event processed with no issues"
            >
              <CheckCircle2 size={14} strokeWidth={1.8} />
              Process
            </button>
          )}
          {/* Overflow menu — hides secondary actions behind one bigger button */}
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setMenuOpen(o => !o)}
              aria-label="More actions"
              className="flex items-center justify-center transition-opacity hover:opacity-80"
              style={{
                width: 40, height: 40,
                border: '1px solid var(--border)',
                borderRadius: 8,
                background: 'var(--surface)',
                color: 'var(--text-muted)',
                touchAction: 'manipulation',
              }}
            >
              <MoreHorizontal size={16} strokeWidth={1.8} />
            </button>
            {menuOpen && (
              <>
                {/* click-outside catcher */}
                <div style={{ position: 'fixed', inset: 0, zIndex: 40 }} onClick={() => setMenuOpen(false)} />
                <div
                  style={{
                    position: 'absolute', right: 0, top: 46, zIndex: 41,
                    minWidth: 220,
                    background: 'var(--surface-elevated)',
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                    boxShadow: '0 20px 60px rgba(0,0,0,0.45)',
                    padding: 6,
                    display: 'flex', flexDirection: 'column', gap: 2,
                  }}
                >
                  <MenuItem
                    icon={<RotateCcw size={14} strokeWidth={1.6} />}
                    label="Return with issues"
                    hint="Mark some cases missing / damaged"
                    onClick={() => { setMenuOpen(false); router.push(`/return/${eventId}`); }}
                  />
                  <MenuItem
                    icon={<PackageOpen size={14} strokeWidth={1.6} />}
                    label="Pull from another event"
                    hint="Move staged cases here"
                    onClick={() => { setMenuOpen(false); setPullModalOpen(true); }}
                  />
                  <MenuItem
                    icon={<Plus size={14} strokeWidth={1.6} />}
                    label="Add custom card"
                    onClick={() => { setMenuOpen(false); setIsCustomModalOpen(true); }}
                  />
                  <div style={{ height: 1, background: 'var(--border-subtle)', margin: '4px 6px' }} />
                  <MenuItem
                    icon={<Trash2 size={14} strokeWidth={1.6} />}
                    label="Delete event"
                    danger
                    onClick={() => { setMenuOpen(false); setShowDeleteConfirm(true); }}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Event header */}
      <div className="px-5 pt-7 pb-6" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        {/* Google Doc link */}
        {event.google_doc_url && (
          <a href={event.google_doc_url} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-1.5 mb-4 transition-opacity hover:opacity-60 w-fit"
            style={{ fontSize: '10px', letterSpacing: '0.15em', textTransform: 'uppercase', color: 'rgba(100,160,210,0.7)', fontFamily: 'var(--font-josefin)' }}>
            <ExternalLink size={10} strokeWidth={1.5} />
            Production Deck / Doc
          </a>
        )}

        <div className="text-[9px] tracking-[0.3em] uppercase font-light mb-2" style={{ color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}>
          Event
        </div>
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-light tracking-[0.04em]" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)' }}>
              {event.name}
            </h1>
            {event.primary_shop && (
              <span style={{ fontSize: '9px', letterSpacing: '0.2em', textTransform: 'uppercase', color: SHOP_ACCENT[event.primary_shop] ?? 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}>
                {event.primary_shop}
              </span>
            )}
          </div>
          <div className="flex items-center gap-4 flex-wrap">
            {/* Cybertruck fit — prominent header chip */}
            <CybertruckFitPill
              assignedCount={displayCards.filter(c => c.stage).length}
              variant="header"
            />
            {/* Readiness score */}
            {displayCards.filter(c => c.stage).length > 0 && (() => {
              const score = calcReadiness(displayCards);
              return (
                <div className="flex-shrink-0 text-right">
                  <div className="tnum" style={{ fontSize: '22px', fontWeight: 100, color: READINESS_COLOR(score), fontFamily: 'var(--font-josefin)', lineHeight: 1 }}>
                    {score}%
                  </div>
                  <div style={{ fontSize: '8px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', marginTop: '2px' }}>
                    Ready
                  </div>
                </div>
              );
            })()}
            {/* Review & Sign Off — full page review for lead tech */}
            <Link
              href={`/events/${eventId}/review`}
              className="btn-premium"
              style={{
                padding: '9px 14px',
                fontSize: '10px',
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                fontFamily: 'var(--font-josefin)',
                color: 'var(--accent-light)',
                borderColor: 'var(--accent-border)',
                background: 'var(--accent-bg)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
              title="Open the full load-out review page for sign-off"
            >
              Review &amp; Sign
            </Link>
          </div>
        </div>

        {(event.location || event.event_start_date || event.load_by_date) && (
          <div className="flex items-center gap-4 mt-2 flex-wrap">
            {event.location && (
              <span className="flex items-center gap-1.5 text-xs font-light" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', fontWeight: 200 }}>
                <MapPin size={10} strokeWidth={1.5} />{event.location}
              </span>
            )}
            {event.event_start_date && (
              <span className="flex items-center gap-1.5 text-xs font-light" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', fontWeight: 200 }}>
                <Calendar size={10} strokeWidth={1.5} />{formatDate(event.event_start_date)}
              </span>
            )}
            {event.load_by_date && (
              <span className="text-[9px] tracking-[0.15em] uppercase font-light" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}>
                Load {formatDate(event.load_by_date)}
              </span>
            )}
          </div>
        )}

        {/* Team + Cybertruck (side by side on desktop, stacked on mobile) */}
        <div className="mt-5 flex flex-col lg:flex-row lg:items-start gap-4">
          <div className="flex-1">
            <div className="text-[9px] tracking-[0.28em] uppercase font-light mb-2" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}>
              Team
            </div>
            <TeamSelect selected={teamMembers} onChange={handleTeamChange} placeholder="Assign team members..." />
          </div>
          <div className="lg:w-64 flex-shrink-0">
            {/* Driving toggle */}
            <div className="flex items-center gap-2 mb-2">
              <button
                onClick={handleIsDrivingToggle}
                style={{
                  width: 14, height: 14,
                  border: `1px solid ${isDriving ? 'var(--accent)' : 'var(--border)'}`,
                  background: isDriving ? 'var(--accent)' : 'transparent',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  transition: 'all 150ms ease', flexShrink: 0,
                }}
              >
                {isDriving && (
                  <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
                    <path d="M1.5 4L3.2 5.8L6.5 2" stroke="#0a0a0a" strokeWidth="1.2" strokeLinecap="round"/>
                  </svg>
                )}
              </button>
              <span style={{ fontSize: '9px', letterSpacing: '0.2em', textTransform: 'uppercase', fontFamily: 'var(--font-josefin)', color: isDriving ? 'var(--accent)' : 'var(--text-dim)', fontWeight: isDriving ? 400 : 300 }}>
                Driving event
              </span>
            </div>
            <CybertruckPanel
              assignedCount={displayCards.filter(c => c.stage).length}
              event={event}
              isDriving={isDriving}
              onDriverChange={handleDriverChange}
            />
          </div>
        </div>

        {/* Progress */}
        <div className="mt-5">
          <ProgressBar cards={displayCards} />
        </div>

        {/* Sign Off */}
        <div style={{ marginTop: '24px', borderTop: '1px solid var(--border-subtle)', paddingTop: '20px' }}>
          <div style={{ fontSize: '9px', letterSpacing: '0.3em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', marginBottom: '4px' }}>
            Sign Off
          </div>
          {shopSigned && leadtechSigned && (
            <div style={{ fontSize: '13px', color: 'rgba(120,200,140,0.8)', fontFamily: "'Dancing Script', cursive", marginBottom: '12px' }}>
              ✓ Signed off by {shopSignoffName} &amp; {leadtechSignoffName}
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            {/* Shop sign-off */}
            <div>
              <div style={{ fontSize: '8px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', marginBottom: '8px' }}>Shop</div>
              {shopSigned ? (
                <div style={{ fontSize: '14px', color: 'rgba(120,200,140,0.8)', fontFamily: "'Dancing Script', cursive" }}>
                  ✓ Signed off by {shopSignoffName}
                </div>
              ) : (
                <>
                  <select value={shopSignoffName} onChange={e => setShopSignoffName(e.target.value)}
                    style={{ width: '100%', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 0, color: 'var(--text-secondary)', fontSize: '10px', fontFamily: 'var(--font-josefin)', padding: '5px 8px', outline: 'none', marginBottom: '6px', colorScheme: 'light dark' }}>
                    <option value="">Select name</option>
                    {APPROVERS.map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                  <input type="text" value={shopSignoffTyped} onChange={e => setShopSignoffTyped(e.target.value)}
                    placeholder="Type your full name to confirm"
                    style={{ width: '100%', background: 'transparent', border: 'none', borderBottom: '1px solid var(--border)', color: 'var(--text-primary)', fontSize: '15px', fontFamily: "'Dancing Script', cursive", padding: '4px 0', outline: 'none', marginBottom: '8px' }} />
                  <button onClick={() => handleSignOff('shop')} disabled={!shopSignoffName || !shopSignoffTyped || signoffSaving}
                    style={{ fontSize: '9px', letterSpacing: '0.2em', textTransform: 'uppercase', fontFamily: 'var(--font-josefin)', padding: '5px 12px', background: 'transparent', border: `1px solid ${shopSignoffName && shopSignoffTyped ? 'var(--accent)' : 'var(--border)'}`, color: shopSignoffName && shopSignoffTyped ? 'var(--accent)' : 'var(--text-dim)', cursor: shopSignoffName && shopSignoffTyped ? 'pointer' : 'not-allowed', opacity: signoffSaving ? 0.5 : 1 }}>
                    Sign Off
                  </button>
                </>
              )}
            </div>
            {/* Lead Tech sign-off */}
            <div>
              <div style={{ fontSize: '8px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', marginBottom: '8px' }}>Lead Tech</div>
              {leadtechSigned ? (
                <div style={{ fontSize: '14px', color: 'rgba(120,200,140,0.8)', fontFamily: "'Dancing Script', cursive" }}>
                  ✓ Signed off by {leadtechSignoffName}
                </div>
              ) : (
                <>
                  <select value={leadtechSignoffName} onChange={e => setLeadtechSignoffName(e.target.value)}
                    style={{ width: '100%', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 0, color: 'var(--text-secondary)', fontSize: '10px', fontFamily: 'var(--font-josefin)', padding: '5px 8px', outline: 'none', marginBottom: '6px', colorScheme: 'light dark' }}>
                    <option value="">Select name</option>
                    {LEAD_TECHS.map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                  <input type="text" value={leadtechSignoffTyped} onChange={e => setLeadtechSignoffTyped(e.target.value)}
                    placeholder="Type your full name to confirm"
                    style={{ width: '100%', background: 'transparent', border: 'none', borderBottom: '1px solid var(--border)', color: 'var(--text-primary)', fontSize: '15px', fontFamily: "'Dancing Script', cursive", padding: '4px 0', outline: 'none', marginBottom: '8px' }} />
                  <button onClick={() => handleSignOff('leadtech')} disabled={!leadtechSignoffName || !leadtechSignoffTyped || signoffSaving}
                    style={{ fontSize: '9px', letterSpacing: '0.2em', textTransform: 'uppercase', fontFamily: 'var(--font-josefin)', padding: '5px 12px', background: 'transparent', border: `1px solid ${leadtechSignoffName && leadtechSignoffTyped ? 'var(--accent)' : 'var(--border)'}`, color: leadtechSignoffName && leadtechSignoffTyped ? 'var(--accent)' : 'var(--text-dim)', cursor: leadtechSignoffName && leadtechSignoffTyped ? 'pointer' : 'not-allowed', opacity: signoffSaving ? 0.5 : 1 }}>
                    Sign Off
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile tabs */}
      <div
        className="lg:hidden sticky z-20 px-5 py-3 overflow-x-auto"
        style={{ top: '57px', background: 'var(--nav-bg)', borderBottom: '1px solid var(--border-subtle)', backdropFilter: 'blur(12px)' }}
      >
        <div className="flex gap-1 min-w-max">
          {MOBILE_TABS.map(tab => {
            const isActive = mobileTab === tab.id;
            const sc = tab.id !== 'pool' ? STAGE_COLORS[tab.id as Stage] : null;
            const count = tab.id === 'pool' ? poolCards.length : stageCards(tab.id as Stage).length;
            return (
              <button
                key={tab.id}
                onClick={() => setMobileTab(tab.id)}
                className="px-3.5 py-2 text-[9px] tracking-[0.2em] uppercase font-light transition-all whitespace-nowrap flex items-center gap-1.5"
                style={{
                  fontFamily: 'var(--font-josefin)',
                  color: isActive ? (sc ? sc.accent : 'var(--text-secondary)') : 'var(--text-dim)',
                  borderBottom: isActive ? `1px solid ${sc ? sc.accent : 'var(--border-strong)'}` : '1px solid transparent',
                  paddingBottom: '9px',
                }}
              >
                {tab.label}
                {count > 0 && (
                  <span style={{ color: isActive ? (sc ? sc.accent : 'var(--text-secondary)') : 'var(--text-dim)' }}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Board */}
      <div className="p-5">
        {/* Mobile */}
        <div className="lg:hidden">
          {mobileTab === 'pool' && (
            /* Quick Invoice Mode toggle — mobile */
            <button
              onClick={() => setQuickInvoiceMode(v => !v)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                width: '100%',
                minHeight: '48px',
                padding: '12px 0',
                marginBottom: '12px',
                borderBottom: '1px solid var(--border)',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                borderRadius: 0,
              }}
            >
              <div style={{
                width: 18, height: 18, flexShrink: 0,
                border: `1px solid ${quickInvoiceMode ? 'var(--accent)' : 'var(--border)'}`,
                background: quickInvoiceMode ? 'var(--accent)' : 'transparent',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'all 150ms ease',
              }}>
                {quickInvoiceMode && (
                  <svg width="10" height="10" viewBox="0 0 8 8" fill="none">
                    <path d="M1.5 4L3.2 5.8L6.5 2" stroke="#0a0a0a" strokeWidth="1.2" strokeLinecap="round"/>
                  </svg>
                )}
              </div>
              <span style={{
                fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase',
                fontFamily: 'var(--font-josefin)',
                color: quickInvoiceMode ? 'var(--accent)' : 'var(--text-dim)',
                fontWeight: quickInvoiceMode ? 400 : 300,
              }}>
                Quick Invoice Mode
              </span>
              {quickInvoiceMode && (
                <span style={{ fontSize: '9px', color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', fontStyle: 'italic', marginLeft: 'auto' }}>
                  Tap to invoice
                </span>
              )}
            </button>
          )}
          {mobileTab === 'pool'
            ? <InventoryPool
                cards={poolCards}
                onCardClick={handlePoolCardClick}
                dragMode={dragMode}
                draggingKey={draggingKey}
                dragOverPool={dragOverTarget?.kind === 'pool'}
                onCardDragStart={handleCardDragStart}
                onCardDragEnd={handleCardDragEnd}
                onCardTouchStart={handleCardTouchStart}
                onCardTouchMove={handleCardTouchMove}
                onCardTouchEnd={handleCardTouchEnd}
                onCardTouchCancel={handleCardTouchCancel}
                onDragOverPool={handleDragOverPool}
                onDragLeavePool={handleDragLeavePool}
                onDropPool={handleDropPool}
              />
            : <StageColumn
                stage={mobileTab as Stage}
                cards={stageCards(mobileTab as Stage)}
                onCardClick={c => {
                  if (Date.now() - dragEndAtRef.current < 200) return;
                  setSelectedCard(c); setIsSheetOpen(true);
                }}
                dragMode={dragMode}
                draggingKey={draggingKey}
                dragOverStage={dragOverTarget?.kind === 'stage' ? dragOverTarget.stage : null}
                onCardDragStart={handleCardDragStart}
                onCardDragEnd={handleCardDragEnd}
                onCardTouchStart={handleCardTouchStart}
                onCardTouchMove={handleCardTouchMove}
                onCardTouchEnd={handleCardTouchEnd}
                onCardTouchCancel={handleCardTouchCancel}
                onDragOverStage={handleDragOverStage}
                onDragLeaveStage={handleDragLeaveStage}
                onDropStage={handleDropStage}
              />
          }
        </div>

        {/* Desktop */}
        <div className="hidden lg:block space-y-10">
          <div className="grid grid-cols-4 gap-6">
            {STAGES.map(stage => (
              <StageColumn
                key={stage}
                stage={stage}
                cards={stageCards(stage)}
                onCardClick={c => {
                  if (Date.now() - dragEndAtRef.current < 200) return;
                  setSelectedCard(c); setIsSheetOpen(true);
                }}
                dragMode={dragMode}
                draggingKey={draggingKey}
                dragOverStage={dragOverTarget?.kind === 'stage' ? dragOverTarget.stage : null}
                onCardDragStart={handleCardDragStart}
                onCardDragEnd={handleCardDragEnd}
                onCardTouchStart={handleCardTouchStart}
                onCardTouchMove={handleCardTouchMove}
                onCardTouchEnd={handleCardTouchEnd}
                onCardTouchCancel={handleCardTouchCancel}
                onDragOverStage={handleDragOverStage}
                onDragLeaveStage={handleDragLeaveStage}
                onDropStage={handleDropStage}
              />
            ))}
          </div>
          <div className="pt-6" style={{ borderTop: '1px solid var(--border-subtle)' }}>
            {/* Quick Invoice Mode toggle */}
            <div className="flex items-center gap-3 mb-4">
              <button
                onClick={() => setQuickInvoiceMode(v => !v)}
                className="flex items-center gap-2 transition-all"
                style={{ color: quickInvoiceMode ? 'var(--accent)' : 'var(--text-dim)' }}
              >
                <div style={{
                  width: 14, height: 14,
                  border: `1px solid ${quickInvoiceMode ? 'var(--accent)' : 'var(--border)'}`,
                  background: quickInvoiceMode ? 'var(--accent)' : 'transparent',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  transition: 'all 150ms ease',
                }}>
                  {quickInvoiceMode && (
                    <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
                      <path d="M1.5 4L3.2 5.8L6.5 2" stroke="#0a0a0a" strokeWidth="1.2" strokeLinecap="round"/>
                    </svg>
                  )}
                </div>
                <span style={{ fontSize: '9px', letterSpacing: '0.2em', textTransform: 'uppercase', fontFamily: 'var(--font-josefin)', fontWeight: quickInvoiceMode ? 400 : 300 }}>
                  Quick Invoice Mode
                </span>
              </button>
              {quickInvoiceMode && (
                <span style={{ fontSize: '9px', color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', fontStyle: 'italic' }}>
                  Click pool cards to instantly move to Invoice
                </span>
              )}
            </div>
            <InventoryPool
              cards={poolCards}
              onCardClick={handlePoolCardClick}
              dragMode={dragMode}
              draggingKey={draggingKey}
              dragOverPool={dragOverTarget?.kind === 'pool'}
              onCardDragStart={handleCardDragStart}
              onCardDragEnd={handleCardDragEnd}
              onCardTouchStart={handleCardTouchStart}
              onCardTouchMove={handleCardTouchMove}
              onCardTouchEnd={handleCardTouchEnd}
              onCardTouchCancel={handleCardTouchCancel}
              onDragOverPool={handleDragOverPool}
              onDragLeavePool={handleDragLeavePool}
              onDropPool={handleDropPool}
            />
          </div>
        </div>
      </div>

      {showProcessConfirm && event && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 20 }} onClick={() => !isProcessing && setShowProcessConfirm(false)}>
          <div onClick={e => e.stopPropagation()} style={{ background: 'var(--surface)', border: '1px solid rgba(120,200,140,0.35)', padding: 28, borderRadius: 14, maxWidth: 440, width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <CheckCircle2 size={18} strokeWidth={1.6} style={{ color: 'rgba(140,220,160,0.95)' }} />
              <h3 style={{ fontSize: 18, fontWeight: 400, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.02em' }}>Process event?</h3>
            </div>
            <p style={{ fontSize: 14, fontWeight: 300, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', lineHeight: 1.55, marginBottom: 20 }}>
              Marks every case on <strong style={{ color: 'var(--text-primary)' }}>{event.name}</strong> as returned OK. The event moves to Previous and its cases become available in inventory.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button onClick={() => setShowProcessConfirm(false)} disabled={isProcessing}
                style={{ padding: '10px 18px', border: '1px solid var(--border)', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', fontSize: 11, letterSpacing: '0.15em', textTransform: 'uppercase', background: 'transparent', borderRadius: 8, cursor: 'pointer', minHeight: 40 }}>
                Cancel
              </button>
              <button onClick={handleProcessEvent} disabled={isProcessing}
                style={{ padding: '10px 22px', border: '1px solid rgba(120,200,140,0.5)', color: 'rgba(140,220,160,0.98)', fontFamily: 'var(--font-josefin)', fontSize: 11, letterSpacing: '0.15em', textTransform: 'uppercase', fontWeight: 500, background: 'rgba(120,200,140,0.14)', borderRadius: 8, cursor: 'pointer', minHeight: 40, display: 'inline-flex', alignItems: 'center', gap: 8, opacity: isProcessing ? 0.6 : 1 }}>
                {isProcessing && <Loader2 size={12} className="animate-spin" />}
                {isProcessing ? 'Processing' : 'Process'}
              </button>
            </div>
          </div>
        </div>
      )}

      {conflictModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '20px' }}>
          <div style={{ background: 'var(--surface)', border: '1px solid rgba(220,165,60,0.3)', padding: '28px', maxWidth: '440px', width: '100%' }}>
            <div style={{ fontSize: '10px', letterSpacing: '0.25em', textTransform: 'uppercase', color: 'rgba(220,165,60,0.9)', fontFamily: 'var(--font-josefin)', marginBottom: '12px' }}>Equipment Conflict</div>
            <div style={{ fontSize: '15px', fontWeight: 300, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', marginBottom: '8px' }}>{conflictModal.card.displayName}</div>
            <div style={{ fontSize: '13px', fontWeight: 200, color: 'var(--text-secondary)', fontFamily: 'var(--font-urbanist)', marginBottom: '20px', lineHeight: 1.6 }}>
              Already assigned to <strong style={{ color: 'var(--text-primary)' }}>{conflictModal.conflictEvent}</strong> ({conflictModal.conflictDates}).
            </div>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button onClick={() => setConflictModal(null)} style={{ padding: '9px 18px', border: '1px solid var(--border)', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', fontSize: '9px', letterSpacing: '0.15em', textTransform: 'uppercase', background: 'transparent', cursor: 'pointer' }}>Cancel</button>
              <button onClick={() => { conflictModal.onConfirm(); setConflictModal(null); }} style={{ padding: '9px 18px', border: '1px solid rgba(220,165,60,0.5)', color: 'rgba(220,165,60,0.9)', fontFamily: 'var(--font-josefin)', fontSize: '9px', letterSpacing: '0.15em', textTransform: 'uppercase', background: 'rgba(220,165,60,0.06)', cursor: 'pointer' }}>Add Anyway</button>
            </div>
          </div>
        </div>
      )}

      <CardDetailSheet
        card={selectedCard}
        eventId={eventId}
        isOpen={isSheetOpen}
        onClose={() => { setIsSheetOpen(false); setTimeout(() => setSelectedCard(null), 300); }}
        onCardUpdated={handleCardUpdated}
        onCardMoved={handleCardMoved}
      />

      <CreateCustomCardModal
        isOpen={isCustomModalOpen}
        eventId={eventId}
        onClose={() => setIsCustomModalOpen(false)}
        onCreated={card => setDisplayCards(prev => [...prev, card])}
      />

      {pullModalOpen && event && (
        <PullFromEventModal
          currentEventId={eventId}
          currentEventName={event.name}
          onClose={() => setPullModalOpen(false)}
          onPulled={() => { setPullModalOpen(false); loadData(); }}
        />
      )}

      {/* Delete confirmation overlay */}
      {showDeleteConfirm && event && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center"
          onClick={() => !isDeletingEvent && setShowDeleteConfirm(false)}
          style={{ background: 'rgba(4,6,8,0.78)', backdropFilter: 'blur(24px) saturate(180%)', WebkitBackdropFilter: 'blur(24px) saturate(180%)' }}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="relative w-full sm:max-w-sm"
            style={{
              background: 'linear-gradient(180deg, var(--surface-elevated) 0%, var(--surface) 100%)',
              border: '1px solid rgba(248,113,113,0.28)',
              borderTopLeftRadius: '22px',
              borderTopRightRadius: '22px',
              borderBottomLeftRadius: '0',
              borderBottomRightRadius: '0',
              boxShadow: '0 -24px 80px rgba(0,0,0,0.65), 0 0 0 1px rgba(248,113,113,0.14), inset 0 1px 0 rgba(255,255,255,0.06)',
              paddingBottom: 'max(24px, env(safe-area-inset-bottom))',
              animation: 'slide-down 0.36s var(--ease-out-expo) reverse',
            }}
          >
            {/* Top red hairline */}
            <div aria-hidden style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '1px', background: 'linear-gradient(90deg, transparent, rgba(248,113,113,0.45) 50%, transparent)' }} />
            {/* Drag handle */}
            <div className="flex justify-center pt-3 pb-1 sm:hidden">
              <div style={{ width: '40px', height: '4px', borderRadius: '999px', background: 'var(--border-strong)' }} />
            </div>

            <div className="px-6 pt-5 pb-6">
              {/* Warning icon */}
              <div style={{
                width: '52px', height: '52px', borderRadius: '50%',
                background: 'rgba(248,113,113,0.10)',
                border: '1px solid rgba(248,113,113,0.32)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                marginBottom: '18px',
                boxShadow: '0 0 32px rgba(248,113,113,0.18)',
              }}>
                <AlertTriangle size={22} strokeWidth={1.6} style={{ color: 'rgb(248,113,113)' }} />
              </div>

              <div className="section-overline" style={{ marginBottom: '6px', color: 'rgb(248,113,113)', opacity: 0.85 }}>
                Delete Event
              </div>
              <h3 style={{
                fontSize: '22px',
                fontWeight: 300,
                letterSpacing: '0.01em',
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-josefin)',
                lineHeight: 1.2,
                marginBottom: '10px',
              }}>
                {event.name}?
              </h3>
              <p style={{
                fontSize: '13px',
                fontWeight: 300,
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-urbanist)',
                lineHeight: 1.55,
                marginBottom: '24px',
              }}>
                This archives the event and removes it from the events board, calendar, schedule, and war room. All assigned cases will be released back to the inventory pool.
              </p>

              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(false)}
                  disabled={isDeletingEvent}
                  className="btn-premium"
                  style={{ flex: 1, justifyContent: 'center', padding: '14px 20px', opacity: isDeletingEvent ? 0.4 : 1 }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeleteEvent}
                  disabled={isDeletingEvent}
                  style={{
                    flex: 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '10px',
                    padding: '14px 20px',
                    fontSize: '11px',
                    letterSpacing: '0.18em',
                    textTransform: 'uppercase',
                    fontWeight: 500,
                    fontFamily: 'var(--font-josefin)',
                    color: 'rgb(248,113,113)',
                    background: 'rgba(248,113,113,0.10)',
                    border: '1px solid rgba(248,113,113,0.45)',
                    borderRadius: 'var(--r-md)',
                    cursor: isDeletingEvent ? 'not-allowed' : 'pointer',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06), 0 4px 16px rgba(248,113,113,0.18)',
                    transition: 'all 220ms var(--ease-spring)',
                    touchAction: 'manipulation',
                    opacity: isDeletingEvent ? 0.65 : 1,
                  }}
                >
                  {isDeletingEvent ? (
                    <>
                      <Loader2 size={12} className="animate-spin" />
                      Deleting
                    </>
                  ) : (
                    <>
                      <Trash2 size={12} strokeWidth={1.6} />
                      Delete
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Overflow menu item ─────────────────────────────────────────────────────
function MenuItem({ icon, label, hint, onClick, danger }: {
  icon: React.ReactNode; label: string; hint?: string; onClick: () => void; danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full text-left transition-colors"
      style={{
        display: 'flex', alignItems: 'flex-start', gap: 10,
        padding: '10px 12px',
        background: 'transparent',
        border: 'none',
        borderRadius: 8,
        color: danger ? 'rgba(248,113,113,0.9)' : 'var(--text-primary)',
        cursor: 'pointer',
        fontFamily: 'var(--font-urbanist)',
      }}
      onMouseEnter={e => (e.currentTarget.style.background = 'rgba(255,255,255,0.04)')}
      onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
    >
      <span style={{ flexShrink: 0, marginTop: 2, color: danger ? 'rgba(248,113,113,0.85)' : 'var(--text-muted)' }}>{icon}</span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
        <span style={{ fontSize: 13, fontWeight: 400 }}>{label}</span>
        {hint && <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>{hint}</span>}
      </span>
    </button>
  );
}

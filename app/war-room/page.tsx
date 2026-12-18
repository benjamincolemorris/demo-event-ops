'use client';

import { useState, useEffect, useCallback } from 'react';
import { Loader2, Radio } from 'lucide-react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Event, DisplayCard, InventoryCase, EventCard, STAGE_META, calcReadiness } from '@/lib/types';
import Logo from '@/components/Logo';

// ─── Constants ────────────────────────────────────────────────────────────────

const SHOP_COLOR: Record<string, string> = {
  Orlando: 'rgba(100,160,210,0.85)',
  Dallas:  'rgba(210,160,80,0.85)',
};

const DAYS_FULL = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const MONTHS_FULL = ['January','February','March','April','May','June','July','August','September','October','November','December'];

// ─── Live Clock ───────────────────────────────────────────────────────────────

function LiveClock() {
  // null on server + first render to avoid hydration mismatch
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const hh = now ? String(now.getHours()).padStart(2, '0') : '--';
  const mm = now ? String(now.getMinutes()).padStart(2, '0') : '--';
  const ss = now ? String(now.getSeconds()).padStart(2, '0') : '--';
  const dayStr  = now ? DAYS_FULL[now.getDay()].toUpperCase() : '';
  const dateStr = now ? `${MONTHS_FULL[now.getMonth()].toUpperCase()} ${now.getDate()}, ${now.getFullYear()}` : '';

  return (
    <div style={{ textAlign: 'center', padding: '56px 24px 44px', position: 'relative' }}>
      {/* Ambient glow behind the clock */}
      <div
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          background: 'radial-gradient(ellipse 60% 40% at 50% 55%, rgba(255,220,120,0.06) 0%, rgba(255,220,120,0.02) 40%, transparent 85%)',
          pointerEvents: 'none',
        }}
      />
      {/* Subtle hairline above and below */}
      <div aria-hidden style={{ position: 'absolute', top: 0, left: '20%', right: '20%', height: '1px', background: 'linear-gradient(90deg, transparent, rgba(255,220,120,0.12), transparent)' }} />
      <div aria-hidden style={{ position: 'absolute', bottom: 0, left: '30%', right: '30%', height: '1px', background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.06), transparent)' }} />
      <div
        style={{
          position: 'relative',
          fontFamily: 'var(--font-josefin)',
          fontSize: 'clamp(56px, 10vw, 96px)',
          fontWeight: 100,
          letterSpacing: '0.05em',
          color: '#ffffff',
          lineHeight: 1,
          fontVariantNumeric: 'tabular-nums',
          textShadow: '0 0 60px rgba(255,220,120,0.10)',
        }}
      >
        {hh}<span style={{ opacity: 0.35, animation: now ? 'pulse-urgent 2s ease-in-out infinite' : undefined }}>:</span>{mm}
        <span style={{ fontSize: '55%', opacity: 0.55, letterSpacing: '0.04em', marginLeft: '6px' }}>
          <span style={{ opacity: 0.35 }}>:</span>{ss}
        </span>
      </div>
      <div
        style={{
          position: 'relative',
          marginTop: '14px',
          fontSize: '12px',
          letterSpacing: '0.38em',
          color: 'rgba(255,255,255,0.32)',
          fontFamily: 'var(--font-josefin)',
          textTransform: 'uppercase',
        }}
      >
        {dayStr} <span style={{ opacity: 0.4, margin: '0 8px' }}>·</span> {dateStr}
      </div>
      <div
        style={{
          position: 'relative',
          marginTop: '8px',
          fontSize: '10px',
          letterSpacing: '0.32em',
          color: 'rgba(255,255,255,0.18)',
          fontFamily: 'var(--font-josefin)',
          textTransform: 'uppercase',
        }}
      >
        {now ? Intl.DateTimeFormat().resolvedOptions().timeZone : ''}
      </div>
    </div>
  );
}

// ─── Countdown logic ──────────────────────────────────────────────────────────

interface Countdown {
  overdue: boolean;
  lastDay: boolean;
  days: number;
  hours: number;
  mins: number;
  urgency: 'normal' | 'warning' | 'critical';
}

function getCountdown(loadByDate: string | undefined, now: Date): Countdown | null {
  if (!loadByDate) return null;

  // Compare calendar dates (YYYY-MM-DD) to correctly identify "today" and "past"
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const todayStr = `${y}-${m}-${d}`;

  if (todayStr > loadByDate) {
    return { overdue: true, lastDay: false, days: 0, hours: 0, mins: 0, urgency: 'critical' };
  }

  if (todayStr === loadByDate) {
    return { overdue: false, lastDay: true, days: 0, hours: 0, mins: 0, urgency: 'critical' };
  }

  // Future date — compute time remaining
  const loadBy = new Date(loadByDate + 'T00:00:00');
  const diffMs = loadBy.getTime() - now.getTime();
  const days  = Math.floor(diffMs / 86400000);
  const hours = Math.floor((diffMs % 86400000) / 3600000);
  const mins  = Math.floor((diffMs % 3600000) / 60000);

  // Urgency buckets — "Last Day to Load" ONLY when today === load_by_date (handled above).
  // < 3 calendar days away: still urgent (red) but show the day count, not "Last Day".
  const urgency = days < 3 ? 'critical' : days < 7 ? 'warning' : 'normal';
  return { overdue: false, lastDay: false, days, hours, mins, urgency };
}

function CountdownDisplay({ cd }: { cd: Countdown }) {
  const redColor = 'rgba(255,100,90,0.95)';
  const amberColor = 'rgba(220,165,60,0.95)';
  const whiteColor = 'rgba(200,220,240,0.9)';

  // Status icon for color-blind users
  const StatusIcon = ({ urgency }: { urgency: string }) => (
    <span aria-hidden style={{ fontSize: '10px', marginRight: '4px' }}>
      {urgency === 'critical' ? '\u26A0' : urgency === 'warning' ? '\u25CF' : '\u2713'}
    </span>
  );

  if (cd.overdue) {
    return (
      <div
        className="pulse-urgent"
        role="status"
        aria-label="Event is overdue for loading"
        style={{
          fontSize: '13px', letterSpacing: '0.25em', textTransform: 'uppercase',
          fontFamily: 'var(--font-josefin)', fontWeight: 300, color: redColor,
        }}
      >
        <StatusIcon urgency="critical" />
        Overdue
      </div>
    );
  }

  if (cd.lastDay) {
    return (
      <div
        className="pulse-urgent"
        role="status"
        aria-label="Last day to load"
        style={{
          fontSize: '13px', letterSpacing: '0.2em', textTransform: 'uppercase',
          fontFamily: 'var(--font-josefin)', fontWeight: 300, color: redColor,
          textAlign: 'right', maxWidth: '110px',
        }}
      >
        <StatusIcon urgency="critical" />
        Last Day<br />to Load
      </div>
    );
  }

  const color = cd.urgency === 'critical' ? redColor : cd.urgency === 'warning' ? amberColor : whiteColor;
  const label = cd.days > 0
    ? `${cd.days}d ${cd.hours}h`
    : cd.hours > 0
      ? `${cd.hours}h ${cd.mins}m`
      : `${cd.mins}m`;

  const statusText = cd.urgency === 'critical' ? 'Urgent' : cd.urgency === 'warning' ? 'Soon' : 'On Track';

  return (
    <div role="status" aria-label={`Loads in ${label} — ${statusText}`} style={{ display: 'flex', flexDirection: 'column', gap: '4px', transition: 'color 480ms ease' }}>
      <div style={{ fontSize: '11px', letterSpacing: '0.32em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.32)', fontFamily: 'var(--font-josefin)', display: 'flex', alignItems: 'center', gap: '4px' }}>
        <StatusIcon urgency={cd.urgency} />
        Loads in
      </div>
      <div
        className="tnum"
        style={{ fontSize: '24px', fontWeight: 200, letterSpacing: '0.04em', fontFamily: 'var(--font-josefin)', color, lineHeight: 1, transition: 'color 480ms ease', textShadow: cd.urgency === 'critical' ? '0 0 18px rgba(255,100,90,0.35)' : cd.urgency === 'warning' ? '0 0 14px rgba(220,165,60,0.25)' : 'none' }}
      >
        {label}
      </div>
    </div>
  );
}

// ─── Readiness bar ────────────────────────────────────────────────────────────

function ReadinessBar({ score }: { score: number }) {
  const barColor = score >= 80 ? 'rgba(120,200,140,0.85)'
    : score >= 40 ? 'rgba(210,165,70,0.85)'
    : 'rgba(220,100,80,0.75)';
  const statusLabel = score >= 80 ? 'Ready' : score >= 40 ? 'In Progress' : 'Needs Attention';

  return (
    <div role="meter" aria-valuenow={score} aria-valuemin={0} aria-valuemax={100} aria-label={`Readiness: ${score}% — ${statusLabel}`}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '6px' }}>
        <span style={{ fontSize: '28px', fontWeight: 100, color: barColor, fontFamily: 'var(--font-josefin)', lineHeight: 1 }}>
          {score}%
        </span>
        <span style={{ fontSize: '12px', letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.2)', fontFamily: 'var(--font-josefin)' }}>
          {statusLabel}
        </span>
      </div>
      <div style={{ height: '2px', background: 'rgba(255,255,255,0.08)', width: '100%', borderRadius: '1px' }}>
        <div style={{ height: '100%', width: `${score}%`, background: barColor, borderRadius: '1px', transition: 'width 0.5s ease' }} />
      </div>
    </div>
  );
}

// ─── Team chips ───────────────────────────────────────────────────────────────

function TeamChips({ members }: { members: string[] }) {
  if (!members.length) return null;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
      {members.map(m => (
        <span
          key={m}
          style={{
            fontSize: '12px',
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            fontFamily: 'var(--font-josefin)',
            color: 'rgba(255,200,130,0.8)',
            background: 'rgba(255,185,100,0.08)',
            border: '1px solid rgba(255,185,100,0.18)',
            padding: '3px 8px',
            borderRadius: '6px',
          }}
        >
          {m}
        </span>
      ))}
    </div>
  );
}

// ─── Event Card ───────────────────────────────────────────────────────────────

interface WarEventData {
  event: Event;
  displayCards: DisplayCard[];
}

function formatTransportTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}

function isToday(iso: string | null | undefined, now: Date): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return false;
  return d.getFullYear() === now.getFullYear()
    && d.getMonth() === now.getMonth()
    && d.getDate() === now.getDate();
}

function WarEventCard({ data, now }: { data: WarEventData; now: Date }) {
  const { event, displayCards } = data;
  const score = calcReadiness(displayCards);
  const cd    = getCountdown(event.load_by_date, now);
  const shop  = event.primary_shop ?? 'Orlando';
  const shopColor = SHOP_COLOR[shop] ?? 'rgba(255,255,255,0.4)';
  const caseCount = displayCards.filter(c => c.stage).length;

  const isCritical = cd?.urgency === 'critical';

  // Transport alerts — show when dropoff/pickup is today
  const e = event as Event & { dropoff_time?: string; dropoff_driver?: string; pickup_time?: string; pickup_driver?: string };
  const dropoffToday = isToday(e.dropoff_time, now);
  const pickupToday  = isToday(e.pickup_time, now);

  const formatDateRange = () => {
    if (!event.event_start_date) return null;
    const start = new Date(event.event_start_date + 'T00:00:00');
    const end   = event.event_end_date ? new Date(event.event_end_date + 'T00:00:00') : start;
    const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
    if (start.getTime() === end.getTime()) {
      return start.toLocaleDateString('en-US', { ...opts, year: 'numeric' });
    }
    return `${start.toLocaleDateString('en-US', opts)} – ${end.toLocaleDateString('en-US', { ...opts, year: 'numeric' })}`;
  };

  return (
    <Link href={`/events/${event.id}`} style={{ display: 'block', textDecoration: 'none' }}>
      <div
        style={{
          background: 'rgba(12,19,23,0.96)',
          border: isCritical ? '1px solid rgba(255,80,70,0.25)' : '1px solid rgba(255,255,255,0.07)',
          boxShadow: isCritical ? '0 0 24px rgba(255,60,50,0.06), inset 0 0 0 0 transparent' : 'none',
          padding: '28px 28px 24px',
          marginBottom: '16px',
          transition: 'border-color 0.2s',
          borderRadius: '12px',
        }}
      >
        {/* Top row: name + shop badge */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px', marginBottom: '20px' }}>
          <div>
            <div style={{ fontSize: '12px', letterSpacing: '0.28em', textTransform: 'uppercase', color: shopColor, fontFamily: 'var(--font-josefin)', marginBottom: '6px' }}>
              {shop}
            </div>
            <div style={{ fontSize: 'clamp(20px, 3vw, 28px)', fontWeight: 300, letterSpacing: '0.04em', color: '#ffffff', fontFamily: 'var(--font-josefin)', lineHeight: 1.2 }}>
              {event.name}
            </div>
            {formatDateRange() && (
              <div style={{ fontSize: '13px', fontWeight: 200, color: 'rgba(255,255,255,0.25)', fontFamily: 'var(--font-urbanist)', marginTop: '6px' }}>
                {formatDateRange()}
              </div>
            )}
          </div>
          {cd && <CountdownDisplay cd={cd} />}
        </div>

        {/* Readiness */}
        <ReadinessBar score={score} />

        {/* Transport alerts */}
        {(dropoffToday || pickupToday) && (
          <div style={{ display: 'flex', gap: '12px', marginTop: '16px', flexWrap: 'wrap' }}>
            {dropoffToday && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: '8px',
                background: 'rgba(255,185,80,0.08)', border: '1px solid rgba(255,185,80,0.25)',
                padding: '8px 14px',
              }}>
                <div className="pulse-urgent" style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'rgba(255,185,80,0.9)', flexShrink: 0 }} />
                <div>
                  <div style={{ fontSize: '11px', letterSpacing: '0.25em', textTransform: 'uppercase', color: 'rgba(255,185,80,0.6)', fontFamily: 'var(--font-josefin)', marginBottom: '2px' }}>
                    Wheels Up · Drop-off
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 200, color: 'rgba(255,210,120,0.95)', fontFamily: 'var(--font-josefin)' }}>
                    {formatTransportTime(e.dropoff_time)}{e.dropoff_driver ? ` · ${e.dropoff_driver}` : ''}
                  </div>
                </div>
              </div>
            )}
            {pickupToday && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: '8px',
                background: 'rgba(100,180,255,0.06)', border: '1px solid rgba(100,180,255,0.2)',
                padding: '8px 14px',
              }}>
                <div className="pulse-urgent" style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'rgba(100,180,255,0.9)', flexShrink: 0 }} />
                <div>
                  <div style={{ fontSize: '11px', letterSpacing: '0.25em', textTransform: 'uppercase', color: 'rgba(100,180,255,0.6)', fontFamily: 'var(--font-josefin)', marginBottom: '2px' }}>
                    Pick-up Today
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 200, color: 'rgba(160,210,255,0.95)', fontFamily: 'var(--font-josefin)' }}>
                    {formatTransportTime(e.pickup_time)}{e.pickup_driver ? ` · ${e.pickup_driver}` : ''}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Stats row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '24px', marginTop: '16px', flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: '12px', letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.2)', fontFamily: 'var(--font-josefin)', marginBottom: '3px' }}>
              Cases
            </div>
            <div style={{ fontSize: '18px', fontWeight: 200, color: 'rgba(255,255,255,0.6)', fontFamily: 'var(--font-josefin)' }}>
              {caseCount}
            </div>
          </div>
          {(event.team_members?.length ?? 0) > 0 && (
            <div>
              <div style={{ fontSize: '12px', letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.2)', fontFamily: 'var(--font-josefin)', marginBottom: '6px' }}>
                Team
              </div>
              <TeamChips members={event.team_members ?? []} />
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}

// ─── Empty state ──────────────────────────────────────────────────────────────

function EmptyState() {
  return (
    <div style={{ textAlign: 'center', padding: '80px 24px' }}>
      <div style={{ marginBottom: '20px', opacity: 0.15 }}>
        <Radio size={40} strokeWidth={0.8} style={{ margin: '0 auto', color: '#ffffff' }} />
      </div>
      <div style={{ fontSize: '14px', fontWeight: 300, letterSpacing: '0.08em', color: 'rgba(255,255,255,0.25)', fontFamily: 'var(--font-josefin)' }}>
        No active events.
      </div>
      <div style={{ fontSize: '12px', fontWeight: 200, color: 'rgba(255,255,255,0.15)', fontFamily: 'var(--font-urbanist)', marginTop: '8px' }}>
        The stage is clear.
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function WarRoomPage() {
  const [warEvents, setWarEvents] = useState<WarEventData[]>([]);
  const [loading, setLoading]     = useState(true);
  // Initialize as null to avoid SSR/CSR hydration mismatch on time-based content.
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const [now, setNow]                 = useState<Date | null>(null);

  // Tick now every second for countdown accuracy. First tick happens immediately
  // on mount so server-rendered HTML never differs from the first client render.
  useEffect(() => {
    setNow(new Date());
    setLastRefresh(prev => prev ?? new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const loadData = useCallback(async () => {
    try {
      const today = new Date().toISOString().split('T')[0];

      // Fetch active events that haven't ended yet (or have no end date).
      // Exclude events already processed (returned) since those are historical.
      const { data: events, error: evErr } = await supabase
        .from('events')
        .select('*')
        .is('archived_at', null)
        .is('processed_at', null)
        .or(`event_end_date.gte.${today},event_end_date.is.null`)
        .order('load_by_date', { ascending: true, nullsFirst: false });

      if (evErr) throw evErr;
      if (!events?.length) { setWarEvents([]); setLoading(false); return; }

      const eventIds = events.map((e: Event) => e.id);

      // Fetch inventory cases and all event cards
      const [casesRes, cardsRes] = await Promise.all([
        supabase.from('inventory_cases').select('*').order('sort_order'),
        supabase.from('event_cards').select('*').in('event_id', eventIds),
      ]);

      const cases = (casesRes.data ?? []) as InventoryCase[];
      const cards = (cardsRes.data ?? []) as EventCard[];

      // Build display cards per event
      const result: WarEventData[] = events.map((event: Event) => {
        const eventCards = cards.filter(c => c.event_id === event.id);
        const displayCards: DisplayCard[] = eventCards
          .filter(ec => ec.stage)
          .map(ec => {
            const ic = cases.find(c => c.id === ec.inventory_case_id);
            return {
              displayId: ec.id,
              eventCardId: ec.id,
              inventoryCaseId: ec.inventory_case_id,
              type: ic?.type ?? ec.custom_name ?? 'Custom',
              letter: ic?.letter ?? '',
              displayName: ic ? `${ic.type} ${ic.letter}` : (ec.custom_name ?? 'Custom'),
              isCustom: ec.is_custom,
              stage: ec.stage,
            };
          });
        return { event, displayCards };
      });

      setWarEvents(result);
      setLastRefresh(new Date());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  // Auto-refresh every 60 seconds
  useEffect(() => {
    const id = setInterval(() => loadData(), 60000);
    return () => clearInterval(id);
  }, [loadData]);

  return (
    <div data-force-dark style={{ background: '#070c0e', minHeight: '100vh' }}>
      {/* Header bar */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '14px 24px',
          background: 'rgba(7,12,14,0.97)',
          borderBottom: '1px solid rgba(255,255,255,0.05)',
          backdropFilter: 'blur(20px)',
          position: 'sticky',
          top: 0,
          zIndex: 30,
        }}
      >
        <Logo size="sm" asLink />
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div
            style={{
              width: '5px',
              height: '5px',
              borderRadius: '50%',
              background: 'rgba(120,200,140,0.7)',
              animation: 'pulse-urgent 3s ease-in-out infinite',
            }}
          />
          <span style={{ fontSize: '12px', letterSpacing: '0.28em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.2)', fontFamily: 'var(--font-josefin)' }}>
            Live · refreshes every 60s
          </span>
        </div>
      </header>

      {/* Clock */}
      <LiveClock />

      {/* Divider */}
      <div style={{ height: '1px', background: 'rgba(255,255,255,0.05)', margin: '0 24px' }} />

      {/* Event cards */}
      <main id="main-content" style={{ maxWidth: '860px', margin: '0 auto', padding: '32px 24px 60px' }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0' }}>
            <Loader2 size={18} className="animate-spin" style={{ color: 'rgba(255,255,255,0.2)' }} />
          </div>
        ) : warEvents.length === 0 ? (
          <EmptyState />
        ) : (
          warEvents.map(data => (
            <WarEventCard key={data.event.id} data={data} now={now ?? new Date()} />
          ))
        )}

        {/* Last refresh */}
        {!loading && lastRefresh && (
          <div style={{ textAlign: 'center', marginTop: '20px' }}>
            <span style={{ fontSize: '12px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.1)', fontFamily: 'var(--font-josefin)' }}>
              Last updated {lastRefresh.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          </div>
        )}
      </main>
    </div>
  );
}

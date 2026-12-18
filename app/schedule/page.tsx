'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
const pageAnim = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.3, ease: [0.25, 0.1, 0.25, 1] as const } };
import { ChevronLeft, ChevronRight, Loader2, X, Grid3X3, List } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { Event, Shop } from '@/lib/types';
import GlobalNav from '@/components/GlobalNav';
import { notifyError, notifySuccess } from '@/lib/toastContext';
import { TEAM_MEMBERS as APP_TEAM, TEAM_COLORS } from '@/lib/team';

const SHOP_ACCENT: Record<string, string> = {
  Orlando: 'rgba(100,160,210,0.8)',
  Dallas:  'rgba(210,160,80,0.8)',
};

function daysBetween(a: Date, b: Date) {
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function ArchiveConfirm({ event, onConfirm, onCancel, isDeleting }: {
  event: Event; onConfirm: () => void; onCancel: () => void; isDeleting: boolean;
}) {
  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center px-6"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
    >
      <div className="absolute inset-0" style={{ background: 'rgba(7,12,14,0.92)', backdropFilter: 'blur(8px)' }} onClick={onCancel} />
      <motion.div
        className="relative w-full max-w-xs p-8"
        style={{ background: 'var(--surface)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '16px' }}
        initial={{ scale: 0.97, y: 6 }} animate={{ scale: 1, y: 0 }}
        transition={{ type: 'spring', damping: 28, stiffness: 300 }}
      >
        <h3 className="text-base font-light tracking-[0.08em] mb-2" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)' }}>
          Archive Event?
        </h3>
        <p className="text-xs font-light mb-1" style={{ color: 'var(--text-secondary)', fontFamily: 'var(--font-urbanist)', fontWeight: 200 }}>
          This hides the event from the board and schedule.
        </p>
        <p className="text-sm font-light mb-4" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-urbanist)', fontWeight: 200 }}>
          &quot;{event.name}&quot;
        </p>
        <div className="h-px mb-5" style={{ background: 'var(--border)' }} />
        <div className="flex gap-3">
          <button onClick={onCancel} className="flex-1 py-2.5 text-[12px] tracking-[0.25em] uppercase font-light transition-opacity hover:opacity-60"
            style={{ border: '1px solid var(--border-strong)', color: 'var(--text-secondary)', fontFamily: 'var(--font-josefin)', borderRadius: '6px' }}>
            Cancel
          </button>
          <button onClick={onConfirm} disabled={isDeleting}
            className="flex-1 py-2.5 text-[12px] tracking-[0.25em] uppercase font-light flex items-center justify-center gap-1.5 transition-opacity hover:opacity-60"
            style={{ border: '1px solid rgba(255,100,100,0.3)', color: 'rgba(255,110,110,0.8)', fontFamily: 'var(--font-josefin)', borderRadius: '6px' }}>
            {isDeleting && <Loader2 size={10} className="animate-spin" />}
            {isDeleting ? 'Archiving' : 'Archive'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Team roster and colors ───────────────────────────────────────────────────

const TEAM_MEMBERS = [...APP_TEAM].sort();

const MEMBER_COLORS: Record<string, string> = TEAM_COLORS;

// ─── Date helpers ─────────────────────────────────────────────────────────────

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DAYS   = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

function toYMD(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function parseLocal(s: string) {
  const [y,m,d] = s.split('-').map(Number);
  return new Date(y, m-1, d);
}
function sameDay(a: Date, b: Date) {
  return a.getFullYear()===b.getFullYear() && a.getMonth()===b.getMonth() && a.getDate()===b.getDate();
}

// ─── Who's Free logic ─────────────────────────────────────────────────────────

function getAvailabilityForDate(date: Date, events: Event[], selectedMembers: string[]) {
  const dateStr = toYMD(date);
  const busyMap: Record<string, string[]> = {}; // member → event names

  for (const ev of events) {
    if (!(ev.team_members?.length)) continue;
    const start = ev.event_start_date ?? ev.load_by_date;
    const end   = ev.event_end_date ?? start;
    if (!start) continue;
    if (dateStr >= start && dateStr <= (end ?? start)) {
      for (const member of ev.team_members ?? []) {
        if (!busyMap[member]) busyMap[member] = [];
        busyMap[member].push(ev.name);
      }
    }
  }

  const pool = selectedMembers.length > 0 ? selectedMembers : TEAM_MEMBERS;
  const available = pool.filter(m => !busyMap[m]);
  const busy = pool.filter(m => !!busyMap[m]).map(m => ({ name: m, events: busyMap[m] }));
  return { available, busy };
}

// ─── Member selector chip ─────────────────────────────────────────────────────

function MemberChip({ name, selected, onToggle }: { name: string; selected: boolean; onToggle: () => void }) {
  const color = MEMBER_COLORS[name] ?? '#ffffff';
  return (
    <button
      type="button"
      onClick={onToggle}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '5px 10px',
        border: selected ? `1px solid ${color}60` : '1px solid var(--border)',
        background: selected ? `${color}18` : 'transparent',
        color: selected ? color : 'var(--text-dim)',
        fontFamily: 'var(--font-josefin)',
        fontSize: '11px',
        letterSpacing: '0.14em',
        textTransform: 'uppercase',
        borderRadius: '6px',
        transition: 'all 0.15s',
        cursor: 'pointer',
      }}
    >
      {selected && (
        <div style={{ width: '5px', height: '5px', borderRadius: '50%', background: color, flexShrink: 0 }} />
      )}
      {name}
    </button>
  );
}

// ─── Calendar month view ──────────────────────────────────────────────────────

function eventsOnDay(day: Date, events: Event[], selectedMembers: string[]): Event[] {
  const dayStr = toYMD(day);
  return events.filter(ev => {
    // Must have at least one selected team member (or show all if no selection)
    const members = ev.team_members ?? [];
    if (selectedMembers.length > 0 && !members.some(m => selectedMembers.includes(m))) return false;
    const start = ev.event_start_date ?? ev.load_by_date;
    const end   = ev.event_end_date ?? start;
    if (!start) return false;
    return dayStr >= start && dayStr <= (end ?? start);
  });
}

function EventPill({ event, selectedMembers }: { event: Event; selectedMembers: string[] }) {
  const members = (event.team_members ?? []).filter(m =>
    selectedMembers.length === 0 || selectedMembers.includes(m)
  );
  // Use first matching member's color, or generic
  const firstColor = members.length > 0 ? (MEMBER_COLORS[members[0]] ?? 'var(--text-secondary)') : 'var(--text-secondary)';
  const multiColor = members.length > 1;

  return (
    <Link href={`/events/${event.id}`} style={{ display: 'block', textDecoration: 'none' }}>
      <div style={{
        fontSize: '11px',
        fontFamily: 'var(--font-josefin)',
        fontWeight: 300,
        color: firstColor,
        background: `${firstColor}18`,
        padding: '1px 4px',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        letterSpacing: '0.02em',
        display: 'flex',
        alignItems: 'center',
        gap: '3px',
        borderLeft: `2px solid ${firstColor}`,
      }}>
        {multiColor && (
          <div style={{ display: 'flex', gap: '1.5px' }}>
            {members.slice(0, 3).map(m => (
              <div key={m} style={{ width: '4px', height: '4px', borderRadius: '50%', background: MEMBER_COLORS[m] ?? '#fff', flexShrink: 0 }} />
            ))}
          </div>
        )}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{event.name}</span>
      </div>
    </Link>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function SchedulePage() {
  const router = useRouter();
  const today = new Date();
  const [year, setYear]   = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());
  const [events, setEvents]   = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [checkDate, setCheckDate] = useState('');
  const [view, setView] = useState<'month' | 'agenda'>('month');
  const [shopFilter, setShopFilter] = useState<Shop | 'all'>('all');
  const [deletingEvent, setDeletingEvent] = useState<Event | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    supabase.from('events').select('*')
      .is('archived_at', null)
      .order('event_start_date', { ascending: true })
      .then(({ data, error }) => {
        if (!error && data) setEvents(data as Event[]);
        setLoading(false);
      });
  }, []);

  async function handleArchiveConfirm() {
    if (!deletingEvent) return;
    const name = deletingEvent.name;
    setIsDeleting(true);
    try {
      const { error } = await supabase.from('events').update({ archived_at: new Date().toISOString() }).eq('id', deletingEvent.id);
      if (error) throw error;
      setEvents(prev => prev.filter(e => e.id !== deletingEvent.id));
      setDeletingEvent(null);
      notifySuccess('Event archived', name);
    } catch (err) {
      console.error(err);
      notifyError('Archive failed', err instanceof Error ? err.message : 'Please try again');
    }
    finally { setIsDeleting(false); }
  }

  // Apply shop filter to all events
  const shopFiltered = events.filter(e =>
    shopFilter === 'all' || (e.primary_shop ?? 'Orlando') === shopFilter
  );

  function toggleMember(name: string) {
    setSelectedMembers(prev =>
      prev.includes(name) ? prev.filter(m => m !== name) : [...prev, name]
    );
  }

  function prevMonth() {
    if (month === 0) { setMonth(11); setYear(y => y-1); }
    else setMonth(m => m-1);
  }
  function nextMonth() {
    if (month === 11) { setMonth(0); setYear(y => y+1); }
    else setMonth(m => m+1);
  }

  // Calendar grid
  const firstDay  = new Date(year, month, 1);
  const lastDay   = new Date(year, month+1, 0);
  const startPad  = firstDay.getDay();
  const totalCells = Math.ceil((startPad + lastDay.getDate()) / 7) * 7;
  const cells: (Date|null)[] = Array.from({ length: totalCells }, (_, i) => {
    const d = i - startPad + 1;
    if (d < 1 || d > lastDay.getDate()) return null;
    return new Date(year, month, d);
  });

  // Who's free
  const checkDateParsed = checkDate ? parseLocal(checkDate) : null;
  const availability = checkDateParsed ? getAvailabilityForDate(checkDateParsed, events, selectedMembers) : null;

  return (
    <motion.div {...pageAnim} className="min-h-screen" style={{ background: 'var(--bg)' }}>
      <GlobalNav />

      {/* Header */}
      <div id="main-content" className="px-6 pt-8 pb-5 page-enter-v5" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <div className="section-overline">
          Team
        </div>
        <div className="flex items-center justify-between gap-4 flex-wrap mb-5">
          <h1 className="section-title" style={{ marginBottom: 0 }}>
            Schedule
          </h1>
          <div className="flex items-center gap-2">
            {/* Shop filter */}
            {(['all', 'Orlando', 'Dallas'] as const).map(s => (
              <button key={s} onClick={() => setShopFilter(s)}
                className="px-3 py-1.5 text-[11px] tracking-[0.15em] uppercase font-light transition-all"
                style={{
                  fontFamily: 'var(--font-josefin)',
                  borderRadius: '6px',
                  border: shopFilter === s ? `1px solid ${SHOP_ACCENT[s] ?? 'var(--border-strong)'}` : '1px solid var(--border)',
                  color: shopFilter === s ? (SHOP_ACCENT[s] ?? 'var(--text-primary)') : 'var(--text-muted)',
                }}>
                {s === 'all' ? 'All' : s}
              </button>
            ))}
            {/* View toggle */}
            <div className="flex" style={{ border: '1px solid var(--border)', borderRadius: '8px', overflow: 'hidden' }}>
              {([['month', Grid3X3], ['agenda', List]] as const).map(([v, Icon]) => (
                <button key={v} onClick={() => setView(v)}
                  className="w-8 h-8 flex items-center justify-center transition-all"
                  style={{ background: view === v ? 'var(--surface)' : 'transparent', color: view === v ? 'var(--text-muted)' : 'var(--text-dim)' }}>
                  <Icon size={12} strokeWidth={1.5} />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Member selector */}
        <div>
          <div style={{ fontSize: '11px', letterSpacing: '0.28em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', marginBottom: '10px' }}>
            Filter by team member {selectedMembers.length > 0 && `· ${selectedMembers.length} selected`}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
            {TEAM_MEMBERS.map(name => (
              <MemberChip
                key={name}
                name={name}
                selected={selectedMembers.includes(name)}
                onToggle={() => toggleMember(name)}
              />
            ))}
            {selectedMembers.length > 0 && (
              <button
                onClick={() => setSelectedMembers([])}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '5px 10px',
                  border: '1px solid var(--border)',
                  color: 'var(--text-muted)',
                  fontFamily: 'var(--font-josefin)',
                  fontSize: '11px',
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  borderRadius: '6px',
                }}
              >
                <X size={10} /> Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 size={16} className="animate-spin" style={{ color: 'var(--text-dim)' }} />
        </div>
      ) : view === 'agenda' ? (
        <ScheduleAgenda
          events={shopFiltered}
          selectedMembers={selectedMembers}
          onArchive={setDeletingEvent}
        />
      ) : (
        <>
          {/* Month nav */}
          <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
            <button onClick={prevMonth} className="w-8 h-8 flex items-center justify-center transition-opacity hover:opacity-60"
              style={{ border: '1px solid var(--border)', color: 'var(--text-secondary)', borderRadius: '6px' }}>
              <ChevronLeft size={13} strokeWidth={1.5} />
            </button>
            <span style={{ fontFamily: 'var(--font-josefin)', fontSize: '13px', letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--text-primary)', fontWeight: 300 }}>
              {MONTHS[month]} {year}
            </span>
            <button onClick={nextMonth} className="w-8 h-8 flex items-center justify-center transition-opacity hover:opacity-60"
              style={{ border: '1px solid var(--border)', color: 'var(--text-secondary)', borderRadius: '6px' }}>
              <ChevronRight size={13} strokeWidth={1.5} />
            </button>
          </div>

          {/* Day headers */}
          <div className="grid grid-cols-7 px-5 pt-3 pb-1">
            {DAYS.map(d => (
              <div key={d} style={{ fontSize: '11px', letterSpacing: '0.25em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', textAlign: 'center', padding: '4px 0' }}>
                {d}
              </div>
            ))}
          </div>

          {/* Calendar grid */}
          <div className="grid grid-cols-7 px-5 pb-8 gap-px" style={{ background: 'var(--border-subtle)' }}>
            {cells.map((day, i) => {
              const dayEvents = day ? eventsOnDay(day, shopFiltered, selectedMembers) : [];
              const isToday   = day ? sameDay(day, today) : false;
              return (
                <div key={i} style={{ background: 'var(--bg)', minHeight: '80px', padding: '6px 4px' }}>
                  {day && (
                    <>
                      <div style={{
                        fontSize: '13px', fontFamily: 'var(--font-josefin)', fontWeight: 300,
                        color: isToday ? 'var(--text-primary)' : 'var(--text-muted)',
                        background: isToday ? 'var(--surface-elevated)' : 'transparent',
                        borderRadius: isToday ? '50%' : 0,
                        width: '22px', height: '22px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                        marginBottom: '4px',
                      }}>
                        {day.getDate()}
                      </div>
                      <div className="space-y-0.5">
                        {dayEvents.slice(0, 3).map(ev => (
                          <EventPill key={ev.id} event={ev} selectedMembers={selectedMembers} />
                        ))}
                        {dayEvents.length > 3 && (
                          <div style={{ fontSize: '11px', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', padding: '0 2px' }}>
                            +{dayEvents.length - 3}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* Who's Free */}
          <div className="px-5 py-8 max-w-lg" style={{ borderTop: '1px solid var(--border-subtle)' }}>
            <div style={{ fontSize: '11px', letterSpacing: '0.35em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', marginBottom: '8px' }}>
              Availability
            </div>
            <h2 style={{ fontSize: '20px', fontWeight: 300, letterSpacing: '0.05em', color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', marginBottom: '20px' }}>
              Who&apos;s Free?
            </h2>

            <div>
              <label style={{ display: 'block', fontSize: '11px', letterSpacing: '0.28em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', marginBottom: '10px' }}>
                Check availability on
              </label>
              <input
                type="date"
                value={checkDate}
                onChange={e => setCheckDate(e.target.value)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  borderBottom: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                  fontFamily: 'var(--font-urbanist)',
                  fontWeight: 200,
                  fontSize: '14px',
                  padding: '0 0 8px 0',
                  outline: 'none',
                  colorScheme: 'light dark',
                  width: '200px',
                }}
              />
            </div>

            <AnimatePresence>
              {availability && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                  style={{ marginTop: '24px' }}
                  className="space-y-6"
                >
                  {/* Available */}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                      <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'rgba(120,200,140,0.8)' }} />
                      <span style={{ fontSize: '11px', letterSpacing: '0.28em', textTransform: 'uppercase', color: 'rgba(120,200,140,0.7)', fontFamily: 'var(--font-josefin)' }}>
                        Available · {availability.available.length}
                      </span>
                    </div>
                    {availability.available.length === 0 ? (
                      <div style={{ fontSize: '12px', fontWeight: 200, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
                        No one available this day.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                        {availability.available.map(name => {
                          const color = MEMBER_COLORS[name] ?? '#ffffff';
                          return (
                            <span key={name} style={{
                              fontSize: '11px',
                              letterSpacing: '0.14em',
                              textTransform: 'uppercase',
                              fontFamily: 'var(--font-josefin)',
                              color,
                              background: `${color}14`,
                              border: `1px solid ${color}40`,
                              padding: '4px 10px',
                              borderRadius: '6px',
                            }}>
                              {name}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Busy */}
                  {availability.busy.length > 0 && (
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                        <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'rgba(220,110,90,0.7)' }} />
                        <span style={{ fontSize: '11px', letterSpacing: '0.28em', textTransform: 'uppercase', color: 'rgba(220,110,90,0.7)', fontFamily: 'var(--font-josefin)' }}>
                          Assigned · {availability.busy.length}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {availability.busy.map(({ name, events: evs }) => {
                          const color = MEMBER_COLORS[name] ?? '#ffffff';
                          return (
                            <div key={name} style={{ display: 'flex', alignItems: 'baseline', gap: '10px' }}>
                              <span style={{
                                fontSize: '11px', letterSpacing: '0.14em', textTransform: 'uppercase',
                                fontFamily: 'var(--font-josefin)', color, flexShrink: 0,
                                minWidth: '64px',
                              }}>
                                {name}
                              </span>
                              <span style={{ fontSize: '13px', fontWeight: 200, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)' }}>
                                {evs.join(', ')}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Legend */}
          {selectedMembers.length > 0 && (
            <div className="px-5 pb-8" style={{ borderTop: '1px solid var(--border-subtle)' }}>
              <div style={{ paddingTop: '16px', display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                {selectedMembers.map(name => {
                  const color = MEMBER_COLORS[name] ?? '#ffffff';
                  return (
                    <div key={name} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: color }} />
                      <span style={{ fontSize: '11px', letterSpacing: '0.12em', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}>
                        {name}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* Archive confirmation modal */}
      <AnimatePresence>
        {deletingEvent && (
          <ArchiveConfirm
            event={deletingEvent}
            onConfirm={handleArchiveConfirm}
            onCancel={() => setDeletingEvent(null)}
            isDeleting={isDeleting}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ─── Agenda view ──────────────────────────────────────────────────────────────

function ScheduleAgenda({
  events, selectedMembers, onArchive,
}: {
  events: Event[]; selectedMembers: string[]; onArchive: (e: Event) => void;
}) {
  const today = new Date();
  // Filter by member if selected
  const memberFiltered = selectedMembers.length === 0
    ? events
    : events.filter(e => (e.team_members ?? []).some(m => selectedMembers.includes(m)));

  const agenda = memberFiltered
    .filter(e => e.event_start_date)
    .sort((a, b) => (a.event_start_date!).localeCompare(b.event_start_date!));

  const past = agenda.filter(e => parseLocal(e.event_start_date!) < today);
  const future = agenda.filter(e => parseLocal(e.event_start_date!) >= today);

  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
      className="px-5 py-6 max-w-2xl space-y-8"
    >
      {future.length > 0 && (
        <AgendaSection title="Upcoming" events={future} onArchive={onArchive} />
      )}
      {past.length > 0 && (
        <AgendaSection title="Past" events={past} dim onArchive={onArchive} />
      )}
      {agenda.length === 0 && (
        <div style={{ color: 'var(--text-dim)', fontSize: '12px', fontFamily: 'var(--font-urbanist)', fontWeight: 200, paddingTop: '24px' }}>
          No events found.
        </div>
      )}
    </motion.div>
  );
}

function AgendaSection({ title, events, dim, onArchive }: { title: string; events: Event[]; dim?: boolean; onArchive: (e: Event) => void }) {
  return (
    <div>
      <div style={{ fontSize: '11px', letterSpacing: '0.3em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', marginBottom: '12px' }}>
        {title}
      </div>
      <div className="space-y-px">
        {events.map(event => {
          const shop = event.primary_shop ?? 'Orlando';
          const accent = SHOP_ACCENT[shop];
          const start = event.event_start_date ? new Date(event.event_start_date + 'T00:00:00') : null;
          const end   = event.event_end_date   ? new Date(event.event_end_date   + 'T00:00:00') : null;
          const days  = start && end ? daysBetween(start, end) + 1 : 1;
          const dateLabel = start ? start.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'No date';
          const members = event.team_members ?? [];

          return (
            <div key={event.id} className="group relative flex items-center" style={{ borderBottom: '1px solid var(--border-subtle)', opacity: dim ? 0.5 : 1 }}>
              <Link href={`/events/${event.id}`} className="flex-1 min-w-0">
                <div className="flex items-center gap-4 py-4">
                  <div className="w-px self-stretch flex-shrink-0" style={{ background: accent, minHeight: '24px' }} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span style={{ fontSize: '14px', fontWeight: 300, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.03em' }}>
                        {event.name}
                      </span>
                      <span style={{ fontSize: '11px', letterSpacing: '0.18em', textTransform: 'uppercase', color: accent, fontFamily: 'var(--font-josefin)' }}>
                        {shop}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 mt-1 flex-wrap">
                      <span style={{ fontSize: '13px', fontWeight: 200, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)' }}>
                        {dateLabel}{days > 1 ? ` · ${days} days` : ''}
                      </span>
                      {event.location && (
                        <span style={{ fontSize: '13px', fontWeight: 200, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
                          {event.location}
                        </span>
                      )}
                      {event.load_by_date && (
                        <span style={{ fontSize: '11px', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}>
                          Load {new Date(event.load_by_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                        </span>
                      )}
                      {members.length > 0 && (
                        <div className="flex items-center gap-1">
                          {members.slice(0, 4).map(m => (
                            <div key={m} title={m} style={{ width: '6px', height: '6px', borderRadius: '50%', background: MEMBER_COLORS[m] ?? '#888' }} />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <ChevronRight size={12} strokeWidth={1} style={{ color: 'var(--border-strong)', flexShrink: 0 }}
                    className="transition-transform group-hover:translate-x-0.5 duration-150" />
                </div>
              </Link>
              <button
                onClick={() => onArchive(event)}
                className="ml-2 flex-shrink-0 w-7 h-7 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:opacity-60"
                style={{ color: 'rgba(255,100,100,0.6)' }}
              >
                <X size={12} strokeWidth={1.5} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

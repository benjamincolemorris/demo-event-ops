'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Loader2, CheckCircle, AlertTriangle, FileText, Wrench, MessageSquare, Send, X, ChevronDown, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { ReturnIncident, IncidentComment, InventoryCase, Shop } from '@/lib/types';
import GlobalNav from '@/components/GlobalNav';
import { useAuth } from '@/lib/authContext';
import { useToast } from '@/lib/toastContext';

const pageAnim = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.3, ease: [0.25, 0.1, 0.25, 1] as const } };

const INCIDENT_META = {
  missing: { label: 'Missing / Damaged', icon: AlertTriangle, color: 'rgba(220,100,80,0.85)' },
  note:    { label: 'Issue Logged',     icon: FileText,      color: 'rgba(220,160,80,0.85)' },
  ok:      { label: 'Returned OK',      icon: CheckCircle,   color: 'rgba(120,200,140,0.75)' },
};

// ─── Historical event-card row (from event_cards.returned_at) ────────────────

interface ReturnedCardRow {
  id: string;
  event_id: string;
  inventory_case_id: string | null;
  returned_at: string;
  return_status: 'ok' | 'missing' | 'note' | null;
  return_note: string | null;
  return_missing_count: number | null;
  returned_by: string | null;
  event?: { id: string; name: string } | null;
  inventory_case?: { id: string; type: string; letter: string; shop: Shop } | null;
}

interface EventRow { id: string; name: string; event_start_date: string | null }

type Tab = 'incidents' | 'events';

function relTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function IncidentsPage() {
  const notify = useToast();
  const { user } = useAuth();
  const [tab, setTab]                 = useState<Tab>('incidents');
  const [incidents, setIncidents]     = useState<ReturnIncident[]>([]);
  const [returned, setReturned]       = useState<ReturnedCardRow[]>([]);
  const [cases, setCases]             = useState<InventoryCase[]>([]);
  const [events, setEvents]           = useState<EventRow[]>([]);
  const [comments, setComments]       = useState<IncidentComment[]>([]);
  const [loading, setLoading]         = useState(true);
  const [filter, setFilter]           = useState<'all' | 'unresolved'>('unresolved');
  const [resolving, setResolving]     = useState<string | null>(null);
  const [expandedEvents, setExpandedEvents] = useState<Set<string>>(new Set());
  const [addOpen, setAddOpen]         = useState(false);

  function toggleEvent(eventId: string) {
    setExpandedEvents(prev => {
      const n = new Set(prev);
      if (n.has(eventId)) n.delete(eventId); else n.add(eventId);
      return n;
    });
  }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [incRes, retRes, caseRes, eventsRes, commentsRes] = await Promise.all([
        supabase.from('return_incidents')
          .select('*, inventory_case:inventory_cases(id,type,letter,shop), event:events(id,name)')
          .neq('type', 'ok')
          .order('created_at', { ascending: false }),
        supabase.from('event_cards')
          .select('id,event_id,inventory_case_id,returned_at,return_status,return_note,return_missing_count,returned_by, event:events(id,name), inventory_case:inventory_cases(id,type,letter,shop)')
          .not('returned_at', 'is', null)
          .order('returned_at', { ascending: false })
          .limit(500),
        supabase.from('inventory_cases').select('*').order('sort_order', { ascending: true }),
        supabase.from('events').select('id,name,event_start_date').order('event_start_date', { ascending: false }).limit(200),
        supabase.from('incident_comments').select('*').order('created_at', { ascending: true }),
      ]);

      if (!incRes.error) setIncidents(incRes.data as ReturnIncident[]);
      if (!retRes.error) setReturned(retRes.data as unknown as ReturnedCardRow[]);
      else console.warn('[incidents] event history unavailable — run v11 migration.', retRes.error.message);
      if (!caseRes.error) setCases(caseRes.data as InventoryCase[]);
      if (!eventsRes.error) setEvents(eventsRes.data as EventRow[]);
      if (!commentsRes.error) setComments(commentsRes.data as IncidentComment[]);
      else console.warn('[incidents] comments unavailable — run v12 migration.', commentsRes.error.message);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function resolveIncident(id: string) {
    setResolving(id);
    setIncidents(prev => prev.map(i => i.id === id ? { ...i, resolved: true } : i));
    try {
      const { error } = await supabase.from('return_incidents').update({
        resolved: true,
        resolved_at: new Date().toISOString(),
        resolved_by: user?.name ?? 'Guest',
      }).eq('id', id);
      if (error) throw error;
      notify.success('Incident resolved');
    } catch (err) {
      setIncidents(prev => prev.map(i => i.id === id ? { ...i, resolved: false } : i));
      notify.error('Could not resolve', err instanceof Error ? err.message : 'Please try again');
    } finally {
      setResolving(null);
    }
  }

  async function reopenIncident(id: string) {
    setResolving(id);
    setIncidents(prev => prev.map(i => i.id === id ? { ...i, resolved: false } : i));
    try {
      const { error } = await supabase.from('return_incidents').update({
        resolved: false, resolved_at: null, resolved_by: null,
      }).eq('id', id);
      if (error) throw error;
      notify.success('Reopened');
    } catch (err) {
      notify.error('Could not reopen', err instanceof Error ? err.message : 'Please try again');
      void load();
    } finally {
      setResolving(null);
    }
  }

  async function clearCaseFlag(caseId: string) {
    setResolving(caseId);
    setCases(prev => prev.map(c => c.id === caseId ? { ...c, has_issue: false, in_repair_count: 0, issue_note: undefined, repair_note: undefined } : c));
    try {
      const { error } = await supabase.from('inventory_cases').update({
        has_issue: false,
        in_repair_count: 0,
        issue_note: null,
        repair_note: null,
        last_updated_by: user?.name ?? 'Guest',
        last_updated_at: new Date().toISOString(),
      }).eq('id', caseId);
      if (error) throw error;
      notify.success('Cleared');
    } catch (err) {
      notify.error('Could not clear', err instanceof Error ? err.message : 'Please try again');
      void load();
    } finally {
      setResolving(null);
    }
  }

  async function addComment(target: { incidentId?: string; caseId?: string }, content: string) {
    const trimmed = content.trim();
    if (!trimmed) return false;
    try {
      const payload = {
        return_incident_id: target.incidentId ?? null,
        inventory_case_id: target.caseId ?? null,
        content: trimmed,
        author: user?.name ?? 'Guest',
      };
      const { data, error } = await supabase.from('incident_comments').insert(payload).select().single();
      if (error) throw error;
      setComments(prev => [...prev, data as IncidentComment]);
      return true;
    } catch (err) {
      notify.error('Could not post comment', err instanceof Error ? err.message : 'Please try again');
      return false;
    }
  }

  const displayedIncidents = filter === 'unresolved' ? incidents.filter(i => !i.resolved) : incidents;
  const flaggedCases = cases.filter(c => c.has_issue || (c.in_repair_count ?? 0) > 0);
  const unresolvedCount = incidents.filter(i => !i.resolved).length + flaggedCases.length;

  const commentsByIncident = useMemo(() => {
    const m = new Map<string, IncidentComment[]>();
    for (const c of comments) {
      if (!c.return_incident_id) continue;
      const arr = m.get(c.return_incident_id) ?? [];
      arr.push(c);
      m.set(c.return_incident_id, arr);
    }
    return m;
  }, [comments]);

  const commentsByCase = useMemo(() => {
    const m = new Map<string, IncidentComment[]>();
    for (const c of comments) {
      if (!c.inventory_case_id) continue;
      const arr = m.get(c.inventory_case_id) ?? [];
      arr.push(c);
      m.set(c.inventory_case_id, arr);
    }
    return m;
  }, [comments]);

  return (
    <motion.div {...pageAnim} className="min-h-screen" style={{ background: 'var(--bg)' }}>
      <GlobalNav />

      <div className="px-6 pt-12 pb-6 page-enter-v5" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <div className="section-overline" style={{ marginBottom: '10px' }}>Historical Log</div>
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <h1 className="section-title">Incidents &amp; History</h1>
            <p style={{ fontSize: '13px', fontWeight: 300, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', marginTop: 4 }}>
              Log lights out, damages, and issues. Attach comments, shipping info, and repair details.
            </p>
          </div>
          <button
            onClick={() => setAddOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 text-[11px] tracking-[0.18em] uppercase font-light transition-all hover:opacity-85 btn-press"
            style={{
              fontFamily: 'var(--font-josefin)',
              border: '1px solid var(--accent-border)',
              background: 'var(--accent-bg-subtle)',
              color: 'var(--accent)',
              borderRadius: 8,
              minHeight: 40,
            }}
          >
            <AlertTriangle size={13} strokeWidth={1.5} />
            New Entry
          </button>
        </div>

        <div className="flex gap-1 mt-6 flex-wrap">
          {([
            { id: 'incidents', label: 'Open Incidents', badge: unresolvedCount },
            { id: 'events',    label: 'Event Returns',  badge: returned.length },
          ] as const).map(({ id, label, badge }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className="flex items-center gap-2 px-4 py-2 text-[11px] tracking-[0.15em] uppercase font-light transition-all"
              style={{
                fontFamily: 'var(--font-josefin)',
                border: tab === id ? '1px solid var(--border-strong)' : '1px solid var(--border)',
                borderRadius: '8px',
                color: tab === id ? 'var(--text-primary)' : 'var(--text-dim)',
                background: tab === id ? 'rgba(255,255,255,0.04)' : 'transparent',
              }}
            >
              {label}
              {badge > 0 && (
                <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 999, background: 'rgba(255,255,255,0.08)', color: 'var(--text-secondary)' }}>
                  {badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="px-6 py-8 max-w-3xl">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 size={16} className="animate-spin" style={{ color: 'var(--text-dim)' }} />
          </div>
        ) : (
          <>
            {tab === 'incidents' && (
              <>
                <div className="flex gap-2 mb-4">
                  {(['unresolved', 'all'] as const).map(f => (
                    <button key={f} onClick={() => setFilter(f)}
                      className="px-3 py-1.5 text-[10px] tracking-[0.15em] uppercase font-light transition-all"
                      style={{
                        fontFamily: 'var(--font-josefin)',
                        border: filter === f ? '1px solid var(--border-strong)' : '1px solid var(--border)',
                        borderRadius: '6px',
                        color: filter === f ? 'var(--text-primary)' : 'var(--text-dim)',
                        background: filter === f ? 'rgba(255,255,255,0.03)' : 'transparent',
                      }}>
                      {f === 'unresolved' ? 'Open only' : 'All (incl. resolved)'}
                    </button>
                  ))}
                </div>

                {/* Currently flagged cases (specific-case flags from /return or repair) */}
                {flaggedCases.length > 0 && filter === 'unresolved' && (
                  <div className="mb-8">
                    <div style={{ fontSize: 10, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', marginBottom: 10 }}>
                      Currently flagged cases
                    </div>
                    <div className="space-y-px">
                      {flaggedCases.map(c => (
                        <FlaggedCaseRow
                          key={c.id}
                          c={c}
                          resolving={resolving === c.id}
                          onClear={() => clearCaseFlag(c.id)}
                          comments={commentsByCase.get(c.id) ?? []}
                          author={user?.name ?? 'Guest'}
                          onAddComment={(text) => addComment({ caseId: c.id }, text)}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {displayedIncidents.length === 0 && flaggedCases.length === 0 ? (
                  <EmptyState message={filter === 'unresolved' ? 'No open incidents.' : 'No incidents recorded.'} />
                ) : displayedIncidents.length === 0 && filter === 'all' ? (
                  <EmptyState message="No resolved incidents yet — anything resolved will land here." />
                ) : displayedIncidents.length === 0 ? null : (
                  <div className="space-y-px">
                    {flaggedCases.length > 0 && filter === 'unresolved' && (
                      <div style={{ fontSize: 10, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', marginBottom: 10 }}>
                        Reported incidents
                      </div>
                    )}
                    {displayedIncidents.map(inc => (
                      <IncidentRow
                        key={inc.id}
                        inc={inc}
                        resolving={resolving === inc.id}
                        onResolve={() => resolveIncident(inc.id)}
                        onReopen={() => reopenIncident(inc.id)}
                        comments={commentsByIncident.get(inc.id) ?? []}
                        author={user?.name ?? 'Guest'}
                        onAddComment={(text) => addComment({ incidentId: inc.id }, text)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}

            {tab === 'events' && (() => {
              if (returned.length === 0) {
                return <EmptyState message="No processed returns yet. Once a return is submitted, it lands here permanently." />;
              }
              const eventGroups = new Map<string, { event: ReturnedCardRow['event']; latestReturn: string; rows: ReturnedCardRow[] }>();
              for (const row of returned) {
                const key = row.event_id;
                const existing = eventGroups.get(key);
                if (existing) {
                  existing.rows.push(row);
                  if (row.returned_at > existing.latestReturn) existing.latestReturn = row.returned_at;
                } else {
                  eventGroups.set(key, { event: row.event, latestReturn: row.returned_at, rows: [row] });
                }
              }
              const groups = Array.from(eventGroups.values()).sort((a, b) => b.latestReturn.localeCompare(a.latestReturn));
              return (
                <div className="space-y-3">
                  {groups.map(group => {
                    const isExpanded = expandedEvents.has(group.event?.id ?? '');
                    const okCount      = group.rows.filter(r => r.return_status === 'ok').length;
                    const missingCount = group.rows.filter(r => r.return_status === 'missing').length;
                    const noteCount    = group.rows.filter(r => r.return_status === 'note').length;
                    const totalMissingLights = group.rows.reduce((s, r) => s + (r.return_missing_count ?? 0), 0);
                    const eventKey = group.event?.id ?? group.rows[0].id;
                    return (
                      <div key={eventKey} style={{ border: '1px solid var(--border-subtle)', borderRadius: 10, background: 'rgba(255,255,255,0.02)', overflow: 'hidden' }}>
                        <button onClick={() => toggleEvent(eventKey)} className="w-full text-left flex items-center gap-3 px-4 py-3 hover:opacity-90 transition-opacity">
                          {isExpanded
                            ? <ChevronDown size={12} style={{ color: 'var(--text-dim)', flexShrink: 0 }} />
                            : <ChevronRight size={12} style={{ color: 'var(--text-dim)', flexShrink: 0 }} />}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span style={{ fontSize: 15, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', fontWeight: 300, letterSpacing: '0.02em' }}>
                                {group.event?.name ?? 'Unknown event'}
                              </span>
                              <span style={{ fontSize: 11, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
                                {relTime(group.latestReturn)}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 mt-1 flex-wrap">
                              <span style={{ fontSize: 11, color: 'var(--text-secondary)', fontFamily: 'var(--font-urbanist)' }}>
                                {group.rows.length} case{group.rows.length === 1 ? '' : 's'}
                              </span>
                              {okCount > 0 && (
                                <span style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: INCIDENT_META.ok.color, fontFamily: 'var(--font-josefin)' }}>{okCount} ok</span>
                              )}
                              {missingCount > 0 && (
                                <span style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: INCIDENT_META.missing.color, fontFamily: 'var(--font-josefin)' }}>
                                  {missingCount} missing{totalMissingLights > 0 ? ` (${totalMissingLights} lights)` : ''}
                                </span>
                              )}
                              {noteCount > 0 && (
                                <span style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: INCIDENT_META.note.color, fontFamily: 'var(--font-josefin)' }}>{noteCount} note</span>
                              )}
                            </div>
                          </div>
                          {group.event && (
                            <Link
                              href={`/events/${group.event.id}`}
                              onClick={e => e.stopPropagation()}
                              className="flex-shrink-0 px-3 py-1.5 text-[10px] tracking-[0.15em] uppercase font-light transition-opacity hover:opacity-70"
                              style={{ border: '1px solid var(--border)', color: 'var(--text-muted)', borderRadius: 6, fontFamily: 'var(--font-josefin)' }}
                            >
                              Open
                            </Link>
                          )}
                        </button>
                        {isExpanded && (
                          <div style={{ borderTop: '1px solid var(--border-subtle)', padding: '4px 12px 8px 30px' }}>
                            {group.rows
                              .slice()
                              .sort((a, b) => {
                                const order = { missing: 0, note: 1, ok: 2 };
                                const av = order[(a.return_status ?? 'ok') as keyof typeof order];
                                const bv = order[(b.return_status ?? 'ok') as keyof typeof order];
                                if (av !== bv) return av - bv;
                                const an = a.inventory_case ? `${a.inventory_case.type} ${a.inventory_case.letter}` : '';
                                const bn = b.inventory_case ? `${b.inventory_case.type} ${b.inventory_case.letter}` : '';
                                return an.localeCompare(bn);
                              })
                              .map(row => {
                                const meta = row.return_status ? INCIDENT_META[row.return_status] : INCIDENT_META.ok;
                                const Icon = meta.icon;
                                return (
                                  <div key={row.id} style={{ borderBottom: '1px solid var(--border-subtle)', padding: '10px 0' }}>
                                    <div className="flex items-start gap-2.5">
                                      <Icon size={12} strokeWidth={1.5} style={{ color: meta.color, flexShrink: 0, marginTop: 3 }} />
                                      <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span style={{ fontSize: 13, color: 'var(--text-primary)', fontFamily: 'var(--font-urbanist)' }}>
                                            {row.inventory_case ? `${row.inventory_case.type} ${row.inventory_case.letter}` : 'Unknown case'}
                                          </span>
                                          <span style={{ fontSize: 9, letterSpacing: '0.14em', textTransform: 'uppercase', color: meta.color, fontFamily: 'var(--font-josefin)' }}>
                                            {meta.label}
                                          </span>
                                          {row.inventory_case?.shop && (
                                            <span style={{ fontSize: 10, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>{row.inventory_case.shop}</span>
                                          )}
                                          {row.returned_by && (
                                            <span style={{ fontSize: 10, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>· {row.returned_by}</span>
                                          )}
                                        </div>
                                        {row.return_missing_count ? (
                                          <div style={{ fontSize: 12, color: 'rgba(220,100,80,0.75)', fontFamily: 'var(--font-urbanist)', marginTop: 3 }}>
                                            {row.return_missing_count} light{row.return_missing_count === 1 ? '' : 's'} missing
                                          </div>
                                        ) : null}
                                        {row.return_note && (
                                          <div style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', marginTop: 3, lineHeight: 1.5 }}>
                                            {row.return_note}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </>
        )}
      </div>

      {addOpen && (
        <AddEntryModal
          cases={cases}
          events={events}
          actor={user?.name ?? 'Guest'}
          onClose={() => setAddOpen(false)}
          onSaved={() => {
            setAddOpen(false);
            void load();
          }}
        />
      )}
    </motion.div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div style={{ color: 'var(--text-dim)', fontSize: 14, fontFamily: 'var(--font-urbanist)', fontWeight: 300, padding: '32px 0' }}>
      {message}
    </div>
  );
}

// ─── IncidentRow ─────────────────────────────────────────────────────────────
// Renders one return_incidents row with the case-type label or specific case,
// missing count, timestamp, comments thread, and resolve/reopen buttons.

function IncidentRow({
  inc, resolving, onResolve, onReopen, comments, author, onAddComment,
}: {
  inc: ReturnIncident;
  resolving: boolean;
  onResolve: () => void;
  onReopen: () => void;
  comments: IncidentComment[];
  author: string;
  onAddComment: (text: string) => Promise<boolean>;
}) {
  const meta = INCIDENT_META[inc.type];
  const Icon = meta.icon;
  // If the v12 migration hasn't run yet, case_type/title live inside `note`
  // encoded as "Type: Title\n\nDetails". Recover them for display.
  const parsedLegacy = (!inc.case_type && !inc.inventory_case && inc.note)
    ? (() => {
        const m = inc.note.match(/^([A-Za-z][A-Za-z0-9 &+/-]{1,40})\s*:\s*([^\n]+)(?:\n{1,2}([\s\S]+))?$/);
        if (m) return { case_type: m[1].trim(), title: m[2].trim(), note: m[3]?.trim() || null };
        return null;
      })()
    : null;
  const label = inc.case_type ?? parsedLegacy?.case_type
    ?? (inc.inventory_case ? `${inc.inventory_case.type} ${inc.inventory_case.letter}` : 'Unknown Case');
  const displayTitle = inc.title ?? parsedLegacy?.title ?? null;
  const displayNote  = parsedLegacy ? parsedLegacy.note : (inc.title ? inc.note : (inc.case_type ? inc.note : null));

  return (
    <div style={{ borderBottom: '1px solid var(--border-subtle)', padding: '16px 0', opacity: inc.resolved ? 0.55 : 1 }}>
      <div className="flex items-start gap-3">
        <Icon size={16} strokeWidth={1.5} style={{ color: meta.color, flexShrink: 0, marginTop: 2 }} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span style={{ fontFamily: 'var(--font-josefin)', fontSize: 15, color: 'var(--text-primary)', fontWeight: 300 }}>
              {label}
            </span>
            <span style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: meta.color, fontFamily: 'var(--font-josefin)' }}>
              {meta.label}
            </span>
            {inc.resolved && (
              <span style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'rgba(120,200,140,0.6)', fontFamily: 'var(--font-josefin)' }}>Resolved</span>
            )}
          </div>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            {inc.event && (
              <Link href={`/events/${inc.event.id}`} style={{ fontSize: 11, color: 'rgba(100,160,210,0.75)', fontFamily: 'var(--font-urbanist)' }} className="hover:opacity-70 transition-opacity">
                {inc.event.name}
              </Link>
            )}
            {inc.inventory_case?.shop && (
              <span style={{ fontSize: 10, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>{inc.inventory_case.shop}</span>
            )}
            <span style={{ fontSize: 10, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
              {relTime(inc.created_at)}
            </span>
          </div>
          {displayTitle && (
            <div style={{ fontSize: 13, color: 'var(--text-primary)', fontFamily: 'var(--font-urbanist)', marginTop: 6, fontWeight: 400 }}>
              {displayTitle}
            </div>
          )}
          {inc.missing_count ? (
            <div style={{ fontSize: 12, color: 'rgba(220,100,80,0.75)', fontFamily: 'var(--font-urbanist)', marginTop: 4 }}>
              {inc.missing_count} light{inc.missing_count !== 1 ? 's' : ''} affected
            </div>
          ) : null}
          {displayNote && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', marginTop: 4, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
              {displayNote}
            </div>
          )}

          <CommentThread
            comments={comments}
            author={author}
            onAdd={onAddComment}
          />
        </div>
        <div className="flex flex-col gap-2 flex-shrink-0">
          {!inc.resolved ? (
            <button onClick={onResolve} disabled={resolving}
              className="px-3 py-1.5 text-[10px] tracking-[0.15em] uppercase font-light transition-opacity hover:opacity-70"
              style={{ border: '1px solid rgba(120,200,140,0.35)', color: 'rgba(120,200,140,0.8)', fontFamily: 'var(--font-josefin)', borderRadius: 6 }}>
              {resolving ? <Loader2 size={11} className="animate-spin" /> : 'Resolve'}
            </button>
          ) : (
            <button onClick={onReopen} disabled={resolving}
              className="px-3 py-1.5 text-[10px] tracking-[0.15em] uppercase font-light transition-opacity hover:opacity-70"
              style={{ border: '1px solid var(--border)', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', borderRadius: 6 }}>
              {resolving ? <Loader2 size={11} className="animate-spin" /> : 'Reopen'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── FlaggedCaseRow ─────────────────────────────────────────────────────────
// Renders one inventory case with has_issue or in-repair count > 0.

function FlaggedCaseRow({
  c, resolving, onClear, comments, author, onAddComment,
}: {
  c: InventoryCase;
  resolving: boolean;
  onClear: () => void;
  comments: IncidentComment[];
  author: string;
  onAddComment: (text: string) => Promise<boolean>;
}) {
  const inRepair = (c.in_repair_count ?? 0) > 0;
  const Icon = inRepair ? Wrench : AlertTriangle;
  const color = inRepair ? 'rgba(220,160,80,0.85)' : 'rgba(220,100,80,0.85)';
  const label = inRepair ? 'In Repair' : 'Flagged';

  return (
    <div style={{ borderBottom: '1px solid var(--border-subtle)', padding: '16px 0' }}>
      <div className="flex items-start gap-3">
        <Icon size={16} strokeWidth={1.5} style={{ color, flexShrink: 0, marginTop: 2 }} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span style={{ fontFamily: 'var(--font-josefin)', fontSize: 15, color: 'var(--text-primary)', fontWeight: 300 }}>
              {c.type} {c.letter}
            </span>
            <span style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color, fontFamily: 'var(--font-josefin)' }}>
              {label}
            </span>
            <span style={{ fontSize: 10, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>{c.shop}</span>
          </div>
          {inRepair && (
            <div style={{ fontSize: 12, color: 'rgba(220,160,80,0.75)', fontFamily: 'var(--font-urbanist)', marginTop: 4 }}>
              {c.in_repair_count} light{c.in_repair_count === 1 ? '' : 's'} in repair
            </div>
          )}
          {c.repair_note && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', marginTop: 4, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{c.repair_note}</div>
          )}
          {c.issue_note && !c.repair_note && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', marginTop: 4, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{c.issue_note}</div>
          )}

          <CommentThread comments={comments} author={author} onAdd={onAddComment} />
        </div>
        <button onClick={onClear} disabled={resolving}
          className="flex-shrink-0 px-3 py-1.5 text-[10px] tracking-[0.15em] uppercase font-light transition-opacity hover:opacity-70"
          style={{ border: '1px solid rgba(120,200,140,0.35)', color: 'rgba(120,200,140,0.8)', fontFamily: 'var(--font-josefin)', borderRadius: 6 }}>
          {resolving ? <Loader2 size={11} className="animate-spin" /> : 'Clear'}
        </button>
      </div>
    </div>
  );
}

// ─── CommentThread ──────────────────────────────────────────────────────────
// Auto-linkifies URLs in comment bodies so shipping/tracking links are clickable.

function linkify(text: string): React.ReactNode {
  const urlRe = /(https?:\/\/[^\s]+)/g;
  const parts: React.ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = urlRe.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const url = match[0];
    parts.push(
      <a key={match.index} href={url} target="_blank" rel="noopener noreferrer" style={{ color: 'rgba(100,160,210,0.9)', textDecoration: 'underline' }}>
        {url.length > 48 ? url.slice(0, 45) + '…' : url}
      </a>,
    );
    last = match.index + url.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function CommentThread({
  comments, author, onAdd,
}: {
  comments: IncidentComment[];
  author: string;
  onAdd: (text: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [open, setOpen] = useState(comments.length > 0);

  async function submit() {
    if (!draft.trim()) return;
    setPosting(true);
    const ok = await onAdd(draft);
    setPosting(false);
    if (ok) setDraft('');
  }

  return (
    <div style={{ marginTop: 10 }}>
      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.16em] font-light transition-opacity hover:opacity-70"
          style={{ color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}
        >
          <MessageSquare size={10} strokeWidth={1.5} />
          {comments.length > 0 ? `${comments.length} comment${comments.length === 1 ? '' : 's'}` : 'Add comment'}
        </button>
      ) : (
        <div style={{ padding: '10px 12px', background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-subtle)', borderRadius: 8 }}>
          {comments.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              {comments.map(c => (
                <div key={c.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border-subtle)' }}>
                  <div className="flex items-center gap-2" style={{ marginBottom: 3 }}>
                    <span style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)' }}>
                      {c.author ?? 'Someone'}
                    </span>
                    <span style={{ fontSize: 10, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
                      {relTime(c.created_at)}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', fontFamily: 'var(--font-urbanist)', lineHeight: 1.55, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {linkify(c.content)}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="flex items-start gap-2">
            <textarea
              value={draft}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(); }}
              placeholder={`Add a comment as ${author}… (⌘+Enter to post)\nPaste shipping/tracking URLs — they'll be clickable`}
              rows={2}
              style={{
                flex: 1,
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-urbanist)',
                fontSize: 12,
                padding: '8px 10px',
                borderRadius: 6,
                outline: 'none',
                resize: 'vertical',
                lineHeight: 1.5,
              }}
            />
            <button
              onClick={submit}
              disabled={posting || !draft.trim()}
              style={{
                padding: '8px 10px',
                borderRadius: 6,
                background: draft.trim() ? 'rgb(196,154,42)' : 'var(--surface)',
                color: draft.trim() ? '#0a0a0a' : 'var(--text-dim)',
                border: draft.trim() ? 'none' : '1px solid var(--border)',
                cursor: posting || !draft.trim() ? 'default' : 'pointer',
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                minWidth: 34, minHeight: 34,
              }}
              aria-label="Post comment"
            >
              {posting ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── AddEntryModal ────────────────────────────────────────────────────────────
// All three modes share the same shape: pick a light TYPE (e.g. "Pinspots"),
// how many lights, optional event, a title, optional details. The type of
// entry (incident / repair start / repair end) is captured as a small prefix
// on the title so it shows up on the Open Incidents list with the right label.

type EntryType = 'incident' | 'repair_start' | 'repair_end';

const TITLE_PREFIX: Record<EntryType, string> = {
  incident:     '',
  repair_start: '🔧 Sent to Repair — ',
  repair_end:   '✅ Back from Repair — ',
};

function AddEntryModal({ cases, events, onClose, onSaved }: {
  cases: InventoryCase[];
  events: EventRow[];
  actor: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const notify = useToast();
  const [type, setType]        = useState<EntryType>('incident');
  const [caseType, setCaseType] = useState<string>('');
  const [eventId, setEventId]  = useState<string>('');
  const [count, setCount]      = useState<string>('1');
  const [title, setTitle]      = useState('');
  const [note, setNote]        = useState('');
  const [saving, setSaving]    = useState(false);

  const uniqueTypes = useMemo(() => {
    const set = new Set<string>();
    for (const c of cases) if (c.type) set.add(c.type);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [cases]);

  async function submit() {
    setSaving(true);
    try {
      if (!caseType) { notify.error('Pick a light type', 'e.g. Pinspots, Dual Beam, AX2'); setSaving(false); return; }
      if (!title.trim()) {
        notify.error('Give it a title',
          type === 'incident' ? 'One line describing what happened'
          : type === 'repair_start' ? 'e.g. failed control board'
          : 'e.g. driver replaced, back in service');
        setSaving(false); return;
      }
      const parsedCount = Math.max(0, Number(count) || 0);
      const fullTitle = `${TITLE_PREFIX[type]}${title.trim()}`;
      const incidentType = type === 'repair_end' ? 'note' : (parsedCount > 0 ? 'missing' : 'note');
      const encodedNote = `${caseType}: ${fullTitle}${note.trim() ? `\n\n${note.trim()}` : ''}`;
      const rich: Record<string, unknown> = {
        event_id: eventId || null,
        inventory_case_id: null,
        case_type: caseType,
        title: fullTitle,
        type: incidentType,
        missing_count: parsedCount > 0 ? parsedCount : null,
        note: note.trim() || null,
        resolved: type === 'repair_end',
        resolved_at: type === 'repair_end' ? new Date().toISOString() : null,
      };
      let { error } = await supabase.from('return_incidents').insert(rich);
      if (error && (/case_type|title/i.test(error.message ?? '') || error.code === 'PGRST204')) {
        const legacy = {
          event_id: eventId || null,
          inventory_case_id: null,
          type: incidentType,
          missing_count: parsedCount > 0 ? parsedCount : null,
          note: encodedNote,
          resolved: type === 'repair_end',
        };
        ({ error } = await supabase.from('return_incidents').insert(legacy));
        if (!error) notify.success('Logged', 'Run supabase/v12-incidents-comments.sql for the richer format.');
      }
      if (error) throw error;
      else notify.success('Logged', `${caseType} — ${title.trim()}`);
      onSaved();
    } catch (err) {
      notify.error('Could not save', err instanceof Error ? err.message : 'Please try again');
    } finally {
      setSaving(false);
    }
  }

  const OPTIONS: Array<{ id: EntryType; label: string; sub: string; icon: React.ElementType; color: string }> = [
    { id: 'incident',     label: 'Log an Incident',    sub: 'Damage, missing lights, general issue — by type of light', icon: AlertTriangle, color: 'rgba(220,100,80,0.85)' },
    { id: 'repair_start', label: 'Send to Repair',     sub: 'Light(s) of this type heading out for repair', icon: Wrench, color: 'rgba(220,160,80,0.85)' },
    { id: 'repair_end',   label: 'Back from Repair',   sub: 'Light(s) of this type returned and back in service', icon: CheckCircle, color: 'rgba(120,200,140,0.85)' },
  ];

  const titlePlaceholder = type === 'incident'
    ? 'e.g. Fixture stopped strobing at load-out'
    : type === 'repair_start'
      ? 'e.g. Failed control board, shipping to vendor Monday'
      : 'e.g. Driver replaced, bench-tested, back in service';

  const detailsPlaceholder = type === 'repair_start'
    ? 'Tracking numbers, vendor contact, or anything else worth logging. Comments can be added later too.'
    : type === 'repair_end'
      ? 'Anything worth noting — repair vendor, warranty status, cost.'
      : 'Any additional context. You can also add comments later with shipping info, links, etc.';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-entry-title"
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 9985,
        background: 'rgba(0,0,0,0.55)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
        overflowY: 'auto',
        padding: '48px 16px',
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 560,
          background: 'var(--modal-bg)',
          border: '1px solid var(--border)',
          borderRadius: 16,
          boxShadow: '0 40px 80px rgba(0,0,0,0.45)',
          overflow: 'hidden',
        }}
      >
        <div className="flex items-center justify-between" style={{ padding: '18px 22px', borderBottom: '1px solid var(--border-subtle)' }}>
          <div>
            <div style={{ fontSize: 10, letterSpacing: '0.28em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}>
              New Log Entry
            </div>
            <h2 id="add-entry-title" style={{ fontSize: 20, fontWeight: 200, fontFamily: 'var(--font-josefin)', marginTop: 4 }}>
              Record what happened
            </h2>
          </div>
          <button onClick={onClose} aria-label="Close" style={{ padding: 6, color: 'var(--text-dim)', background: 'transparent', border: 'none', cursor: 'pointer' }}>
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: 22 }}>
          <div style={{ display: 'grid', gap: 8, marginBottom: 20 }}>
            {OPTIONS.map(opt => {
              const active = type === opt.id;
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  onClick={() => setType(opt.id)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    padding: '12px 14px',
                    border: active ? `1px solid ${opt.color}` : '1px solid var(--border)',
                    borderRadius: 10,
                    background: active ? 'rgba(255,255,255,0.03)' : 'transparent',
                    color: 'var(--text-primary)',
                    fontFamily: 'var(--font-urbanist)',
                    textAlign: 'left', cursor: 'pointer',
                    transition: 'border-color 180ms ease, background 180ms ease',
                  }}
                >
                  <Icon size={16} strokeWidth={1.5} style={{ color: opt.color, flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 400 }}>{opt.label}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{opt.sub}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Unified form — same fields for all three modes. */}
          <FieldLabel>Light type</FieldLabel>
          <div className="flex flex-wrap gap-2" style={{ marginBottom: 20 }}>
            {uniqueTypes.map(t => (
              <button
                key={t}
                onClick={() => setCaseType(t)}
                style={{
                  padding: '8px 12px',
                  fontSize: 12,
                  border: caseType === t ? '1px solid var(--accent)' : '1px solid var(--border)',
                  background: caseType === t ? 'var(--accent-bg-subtle)' : 'transparent',
                  color: caseType === t ? 'var(--accent)' : 'var(--text-secondary)',
                  borderRadius: 8,
                  fontFamily: 'var(--font-urbanist)',
                  cursor: 'pointer',
                }}
              >
                {t}
              </button>
            ))}
          </div>

          <FieldLabel>
            {type === 'incident' ? 'How many lights affected?' : 'How many lights?'}
          </FieldLabel>
          <input
            type="number"
            min={0}
            value={count}
            onChange={e => setCount(e.target.value)}
            style={INPUT_STYLE}
          />

          <FieldLabel>Event it occurred during <span style={{ opacity: 0.55 }}>(optional)</span></FieldLabel>
          <select
            value={eventId}
            onChange={e => setEventId(e.target.value)}
            style={{ ...INPUT_STYLE, appearance: 'auto' }}
          >
            <option value="">— No event / general —</option>
            {events.map(ev => (
              <option key={ev.id} value={ev.id}>
                {ev.name}{ev.event_start_date ? ` · ${new Date(ev.event_start_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}
              </option>
            ))}
          </select>

          <FieldLabel>
            {type === 'incident' ? 'Title of the issue' : type === 'repair_start' ? 'Repair title' : 'Return title'}
          </FieldLabel>
          <input
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder={titlePlaceholder}
            style={INPUT_STYLE}
          />

          <FieldLabel>Details <span style={{ opacity: 0.55 }}>(optional)</span></FieldLabel>
          <textarea
            value={note}
            onChange={e => setNote(e.target.value)}
            rows={3}
            placeholder={detailsPlaceholder}
            style={{ ...INPUT_STYLE, resize: 'vertical', lineHeight: 1.5 }}
          />

          <div className="flex items-center justify-end gap-2 mt-6">
            <button
              onClick={onClose}
              disabled={saving}
              style={{
                padding: '10px 18px',
                borderRadius: 8,
                background: 'transparent',
                border: '1px solid var(--border)',
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-josefin)',
                fontSize: 11,
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              onClick={submit}
              disabled={saving}
              style={{
                padding: '10px 20px',
                borderRadius: 8,
                background: 'rgb(196,154,42)',
                color: '#0a0a0a',
                border: 'none',
                fontFamily: 'var(--font-josefin)',
                fontSize: 11,
                letterSpacing: '0.22em',
                textTransform: 'uppercase',
                fontWeight: 500,
                cursor: saving ? 'progress' : 'pointer',
                opacity: saving ? 0.55 : 1,
                display: 'inline-flex', alignItems: 'center', gap: 8,
              }}
            >
              {saving ? <Loader2 size={12} className="animate-spin" /> : null}
              Save Entry
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const INPUT_STYLE: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  color: 'var(--text-primary)',
  fontFamily: 'var(--font-urbanist)',
  fontSize: 13,
  borderRadius: 8,
  marginBottom: 20,
  outline: 'none',
};

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label style={{ display: 'block', fontSize: 10, letterSpacing: '0.22em', textTransform: 'uppercase', fontFamily: 'var(--font-josefin)', color: 'var(--text-muted)', marginBottom: 8 }}>
      {children}
    </label>
  );
}

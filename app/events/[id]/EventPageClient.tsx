'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChevronLeft, Calendar, MapPin, ExternalLink,
  CheckCircle2, MoreHorizontal, RotateCcw, PackageOpen, Plus, Trash2, Loader2,
} from 'lucide-react';
import GlobalNav from '@/components/GlobalNav';
import EventGridBoard from '@/components/EventGridBoard';
import PullFromEventModal from '@/components/PullFromEventModal';
import { supabase } from '@/lib/supabase';
import { Event } from '@/lib/types';
import { useToast } from '@/lib/toastContext';

const SHOP_COLOR: Record<string, string> = {
  Orlando: 'rgba(120,170,220,0.9)',
  Dallas:  'rgba(220,170,80,0.9)',
};

export default function EventPageClient({ eventId }: { eventId: string }) {
  const router = useRouter();
  const notify = useToast();
  const [event, setEvent] = useState<Event | null>(null);
  const [loading, setLoading] = useState(true);
  const [gridReloadKey, setGridReloadKey] = useState(0);

  // Header UI state
  const [menuOpen, setMenuOpen] = useState(false);
  const [showProcess, setShowProcess] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [showPull, setShowPull] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadEvent = useCallback(async () => {
    const { data } = await supabase.from('events').select('*').eq('id', eventId).maybeSingle();
    setEvent((data as Event | null) ?? null);
    setLoading(false);
  }, [eventId]);

  useEffect(() => { loadEvent(); }, [loadEvent]);

  async function handleProcess() {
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
      setShowProcess(false);
    }
  }

  async function handleDelete() {
    if (!event) return;
    setIsDeleting(true);
    try {
      const { error } = await supabase.from('events').update({ archived_at: new Date().toISOString() }).eq('id', eventId);
      if (error) throw error;
      notify.success('Event deleted', event.name);
      router.push('/events');
    } catch (err) {
      notify.error('Could not delete', err instanceof Error ? err.message : 'Please try again');
      setIsDeleting(false);
      setShowDelete(false);
    }
  }

  const dateStr = event?.event_start_date
    ? new Date(event.event_start_date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
    : null;

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)' }}>
      <GlobalNav />

      {/* ─── Event header ─────────────────────────────────────────────── */}
      <div style={{ padding: '20px 20px 14px', borderBottom: '1px solid var(--border-subtle)' }}>
        <Link
          href="/events"
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            fontSize: 11, letterSpacing: '0.18em', textTransform: 'uppercase',
            color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)',
            marginBottom: 14, textDecoration: 'none',
          }}
        >
          <ChevronLeft size={13} /> All events
        </Link>

        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          {/* flex-basis lets the action buttons wrap below long titles on phones */}
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <h1
              style={{
                fontFamily: 'var(--font-josefin)',
                fontWeight: 200,
                fontSize: 30,
                letterSpacing: '0.01em',
                color: 'var(--text-primary)',
                lineHeight: 1.1,
                margin: 0,
                wordBreak: 'break-word',
              }}
            >
              {event?.name ?? (loading ? 'Loading…' : 'Event not found')}
            </h1>
            {event && (
              <div style={{
                marginTop: 10, display: 'flex', gap: 16, flexWrap: 'wrap',
                alignItems: 'center', color: 'var(--text-muted)',
                fontFamily: 'var(--font-urbanist)', fontSize: 13,
              }}>
                {event.primary_shop && (
                  <span style={{
                    fontSize: 10, letterSpacing: '0.22em', textTransform: 'uppercase',
                    fontFamily: 'var(--font-josefin)',
                    color: SHOP_COLOR[event.primary_shop] ?? 'var(--text-muted)',
                    fontWeight: 500,
                  }}>
                    {event.primary_shop}
                  </span>
                )}
                {dateStr && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Calendar size={12} /> {dateStr}
                  </span>
                )}
                {event.location && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <MapPin size={12} /> {event.location}
                  </span>
                )}
                {event.google_doc_url && (
                  <a
                    href={event.google_doc_url}
                    target="_blank"
                    rel="noreferrer"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--accent)', textDecoration: 'none' }}
                  >
                    <ExternalLink size={12} /> Run sheet
                  </a>
                )}
                {event.processed_at && (
                  <span style={{
                    display: 'inline-flex', alignItems: 'center', gap: 5,
                    color: 'rgba(120,200,140,0.9)',
                    fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase',
                    fontFamily: 'var(--font-josefin)', fontWeight: 500,
                  }}>
                    <CheckCircle2 size={11} strokeWidth={1.8} />
                    Processed
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Right-side actions */}
          {event && !event.processed_at && (
            <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
              <Link
                href={`/events/${eventId}/review`}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '10px 14px',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  background: 'var(--surface)',
                  color: 'var(--text-muted)',
                  fontFamily: 'var(--font-josefin)',
                  fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase',
                  textDecoration: 'none',
                  minHeight: 40,
                }}
                title="Full case-by-case review page"
              >
                Review
              </Link>
              <button
                onClick={() => setShowProcess(true)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 8,
                  padding: '10px 16px',
                  border: '1px solid rgba(120,200,140,0.45)',
                  borderRadius: 8,
                  background: 'rgba(120,200,140,0.10)',
                  color: 'rgba(140,220,160,0.95)',
                  fontFamily: 'var(--font-josefin)',
                  fontSize: 12, letterSpacing: '0.12em', textTransform: 'uppercase',
                  fontWeight: 500,
                  cursor: 'pointer',
                  minHeight: 40,
                  touchAction: 'manipulation',
                }}
              >
                <CheckCircle2 size={14} strokeWidth={1.8} />
                Process
              </button>
              <div style={{ position: 'relative' }}>
                <button
                  onClick={() => setMenuOpen(o => !o)}
                  aria-label="More actions"
                  style={{
                    width: 40, height: 40,
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    background: 'var(--surface)',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    touchAction: 'manipulation',
                  }}
                >
                  <MoreHorizontal size={16} strokeWidth={1.8} />
                </button>
                {menuOpen && (
                  <>
                    <div style={{ position: 'fixed', inset: 0, zIndex: 40 }} onClick={() => setMenuOpen(false)} />
                    <div
                      style={{
                        position: 'absolute', right: 0, top: 46, zIndex: 41,
                        minWidth: 240,
                        background: 'var(--surface-elevated)',
                        border: '1px solid var(--border)',
                        borderRadius: 12,
                        boxShadow: '0 20px 60px rgba(0,0,0,0.45)',
                        padding: 6,
                        display: 'flex', flexDirection: 'column', gap: 2,
                      }}
                    >
                      <MenuItem
                        icon={<RotateCcw size={14} />}
                        label="Return with issues"
                        hint="Mark cases missing / damaged"
                        onClick={() => { setMenuOpen(false); router.push(`/return/${eventId}`); }}
                      />
                      <MenuItem
                        icon={<PackageOpen size={14} />}
                        label="Pull from another event"
                        hint="Move staged cases here"
                        onClick={() => { setMenuOpen(false); setShowPull(true); }}
                      />
                      <div style={{ height: 1, background: 'var(--border-subtle)', margin: '4px 6px' }} />
                      <MenuItem
                        icon={<Trash2 size={14} />}
                        label="Delete event"
                        danger
                        onClick={() => { setMenuOpen(false); setShowDelete(true); }}
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ─── Grid board ─────────────────────────────────────────────── */}
      <EventGridBoard key={`${eventId}-${gridReloadKey}`} eventId={eventId} />

      {/* ─── Modals ─────────────────────────────────────────────────── */}
      {showProcess && event && (
        <ConfirmModal
          title="Process event?"
          body={<>Marks every case on <strong style={{ color: 'var(--text-primary)' }}>{event.name}</strong> as returned OK. The event moves to Previous and its cases become available in inventory.</>}
          confirmLabel="Process"
          confirmTone="success"
          onConfirm={handleProcess}
          onCancel={() => setShowProcess(false)}
          isBusy={isProcessing}
        />
      )}
      {showDelete && event && (
        <ConfirmModal
          title="Delete event?"
          body={<>Archives <strong style={{ color: 'var(--text-primary)' }}>{event.name}</strong>. You can un-archive from the database if needed.</>}
          confirmLabel="Delete"
          confirmTone="danger"
          onConfirm={handleDelete}
          onCancel={() => setShowDelete(false)}
          isBusy={isDeleting}
        />
      )}
      {showPull && event && (
        <PullFromEventModal
          currentEventId={eventId}
          currentEventName={event.name}
          onClose={() => setShowPull(false)}
          onPulled={() => { setShowPull(false); setGridReloadKey(k => k + 1); }}
        />
      )}
    </div>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────

function MenuItem({ icon, label, hint, onClick, danger }: {
  icon: React.ReactNode; label: string; hint?: string; onClick: () => void; danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'flex-start', gap: 10,
        padding: '10px 12px', textAlign: 'left',
        background: 'transparent', border: 'none', borderRadius: 8,
        color: danger ? 'rgba(248,113,113,0.9)' : 'var(--text-primary)',
        cursor: 'pointer',
        fontFamily: 'var(--font-urbanist)', width: '100%',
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

function ConfirmModal({ title, body, confirmLabel, confirmTone, onConfirm, onCancel, isBusy }: {
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  confirmTone: 'success' | 'danger';
  onConfirm: () => void;
  onCancel: () => void;
  isBusy: boolean;
}) {
  const isSuccess = confirmTone === 'success';
  const accent = isSuccess ? 'rgba(120,200,140,' : 'rgba(248,113,113,';
  const glyph  = isSuccess ? <CheckCircle2 size={18} strokeWidth={1.6} style={{ color: `${accent}0.95)` }} /> : null;
  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 20 }}
      onClick={() => !isBusy && onCancel()}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--surface)',
          border: `1px solid ${accent}0.35)`,
          padding: 28,
          borderRadius: 14,
          maxWidth: 440,
          width: '100%',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          {glyph}
          <h3 style={{ fontSize: 18, fontWeight: 400, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.02em' }}>{title}</h3>
        </div>
        <p style={{ fontSize: 14, fontWeight: 300, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', lineHeight: 1.55, marginBottom: 20 }}>{body}</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button
            onClick={onCancel}
            disabled={isBusy}
            style={{ padding: '10px 18px', border: '1px solid var(--border)', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', fontSize: 11, letterSpacing: '0.15em', textTransform: 'uppercase', background: 'transparent', borderRadius: 8, cursor: 'pointer', minHeight: 40 }}
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={isBusy}
            style={{
              padding: '10px 22px',
              border: `1px solid ${accent}0.5)`,
              color: `${accent}0.98)`,
              fontFamily: 'var(--font-josefin)',
              fontSize: 11, letterSpacing: '0.15em', textTransform: 'uppercase',
              fontWeight: 500,
              background: `${accent}0.14)`,
              borderRadius: 8, cursor: 'pointer',
              minHeight: 40,
              display: 'inline-flex', alignItems: 'center', gap: 8,
              opacity: isBusy ? 0.6 : 1,
            }}
          >
            {isBusy && <Loader2 size={12} className="animate-spin" />}
            {isBusy ? `${confirmLabel}…` : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

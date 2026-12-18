'use client';

import { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence, LayoutGroup } from 'framer-motion';
import { Plus, Trash2, ChevronRight, ChevronDown, MapPin, Calendar, Loader2, LayoutGrid, CheckCircle2, Link2, ExternalLink, CheckCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Event } from '@/lib/types';
import GlobalNav from '@/components/GlobalNav';
import CreateEventModal from '@/components/CreateEventModal';
import Link from 'next/link';
import { notifySuccess, notifyError } from '@/lib/toastContext';
import {
  ContextMenu, ContextMenuTrigger, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuLabel,
} from '@/components/ui/ContextMenu';
import { useLongPress } from '@/lib/useLongPress';
import { PullToRefresh } from '@/components/ui/PullToRefresh';
import { share } from '@/lib/share';
import { Share2 } from 'lucide-react';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState as UIEmptyState, EmptyIllustration } from '@/components/ui/EmptyState';
import { useRealtimeTable } from '@/lib/useRealtime';

function formatDate(dateStr?: string) {
  if (!dateStr) return null;
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const CARD_VARIANTS = { hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0 } };
const CONTAINER_VARIANTS = { hidden: {}, visible: { transition: { staggerChildren: 0.06, delayChildren: 0.05 } } };

const SHOP_COLORS: Record<string, string> = {
  Orlando: 'rgba(100,160,210,0.7)',
  Dallas:  'rgba(210,160,80,0.7)',
};

// v12: Process a single event — mark all its non-returned event_cards as
// returned OK, clear stage, and stamp the event's processed_at. Returns
// the count of cards processed.
async function processEvent(eventId: string): Promise<number> {
  const returnedAt = new Date().toISOString();
  const actor = 'Guest User';

  // Update every un-returned event_card for this event → returned OK.
  const { data: cards, error: fetchErr } = await supabase
    .from('event_cards')
    .select('id, inventory_case_id')
    .eq('event_id', eventId)
    .is('returned_at', null);
  if (fetchErr) throw fetchErr;

  const count = cards?.length ?? 0;
  if (count > 0) {
    const cardIds = cards!.map(c => c.id);
    const { error: upErr } = await supabase
      .from('event_cards')
      .update({
        returned_at: returnedAt,
        returned_by: actor,
        return_status: 'ok',
        stage: null,
      })
      .in('id', cardIds);
    if (upErr) throw upErr;

    // Bulk-log an 'ok' incident per case for the history view
    const incidents = cards!
      .filter(c => c.inventory_case_id)
      .map(c => ({
        event_id: eventId,
        inventory_case_id: c.inventory_case_id,
        type: 'ok' as const,
        last_updated_by: actor,
      }));
    if (incidents.length > 0) {
      await supabase.from('return_incidents').insert(incidents);
    }
  }

  // Stamp the event as processed
  const { error: evErr } = await supabase
    .from('events')
    .update({ processed_at: returnedAt, processed_by: actor })
    .eq('id', eventId);
  if (evErr) throw evErr;

  return count;
}

export default function EventsPage() {
  const [events, setEvents]               = useState<Event[]>([]);
  const [isLoading, setIsLoading]         = useState(true);
  const [isCreateOpen, setIsCreateOpen]   = useState(false);
  const [deletingEvent, setDeletingEvent] = useState<Event | null>(null);
  const [isDeleting, setIsDeleting]       = useState(false);
  const [processingId, setProcessingId]   = useState<string | null>(null);
  const [confirmProcess, setConfirmProcess] = useState<Event | null>(null);
  const [confirmProcessAll, setConfirmProcessAll] = useState(false);
  const [showProcessed, setShowProcessed] = useState(false);

  const loadEvents = useCallback(async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('events')
        .select('*')
        .is('archived_at', null)
        .order('created_at', { ascending: false });
      if (error) throw error;
      setEvents(data as Event[]);
    } catch (err) { console.error(err); }
    finally { setIsLoading(false); }
  }, []);

  useEffect(() => { loadEvents(); }, [loadEvents]);

  // Live updates so a teammate's changes appear immediately.
  useRealtimeTable<Event>('events', {
    onInsert: (row) => setEvents(prev => prev.some(e => e.id === row.id) || row.archived_at ? prev : [row, ...prev]),
    onUpdate: (row) => {
      // Archive → drop from list; otherwise patch in place.
      if (row.archived_at) setEvents(prev => prev.filter(e => e.id !== row.id));
      else setEvents(prev => prev.map(e => e.id === row.id ? { ...e, ...row } : e));
    },
    onDelete: ({ id }) => setEvents(prev => prev.filter(e => e.id !== id)),
  });

  async function handleArchiveConfirm() {
    if (!deletingEvent) return;
    setIsDeleting(true);
    const name = deletingEvent.name;
    try {
      const { error } = await supabase.from('events').update({ archived_at: new Date().toISOString() }).eq('id', deletingEvent.id);
      if (error) throw error;
      setEvents(prev => prev.filter(e => e.id !== deletingEvent.id));
      setDeletingEvent(null);
      notifySuccess('Event archived', name);
    } catch (err) {
      notifyError('Could not archive event', err instanceof Error ? err.message : 'Please try again');
    } finally { setIsDeleting(false); }
  }

  async function handleProcess(event: Event) {
    setProcessingId(event.id);
    try {
      const count = await processEvent(event.id);
      setEvents(prev => prev.map(e => e.id === event.id
        ? { ...e, processed_at: new Date().toISOString(), processed_by: 'Guest User' }
        : e));
      notifySuccess(
        `${event.name} processed`,
        count > 0 ? `${count} case${count === 1 ? '' : 's'} returned OK — inventory updated` : 'No cases to return',
      );
      setConfirmProcess(null);
    } catch (err) {
      notifyError('Process failed', err instanceof Error ? err.message : 'Requires v12 migration');
    } finally { setProcessingId(null); }
  }

  async function handleProcessAll() {
    const activeEvents = events.filter(e => !e.processed_at);
    if (activeEvents.length === 0) return;
    setProcessingId('__all__');
    try {
      let totalCards = 0;
      for (const ev of activeEvents) {
        totalCards += await processEvent(ev.id);
      }
      const now = new Date().toISOString();
      setEvents(prev => prev.map(e => e.processed_at ? e : { ...e, processed_at: now, processed_by: 'Guest User' }));
      notifySuccess(
        `${activeEvents.length} event${activeEvents.length === 1 ? '' : 's'} processed`,
        `${totalCards} total case${totalCards === 1 ? '' : 's'} returned OK`,
      );
      setConfirmProcessAll(false);
    } catch (err) {
      notifyError('Bulk process failed', err instanceof Error ? err.message : 'Requires v12 migration');
    } finally { setProcessingId(null); }
  }

  const activeEvents    = events.filter(e => !e.processed_at);
  const processedEvents = events.filter(e => e.processed_at)
    .sort((a, b) => (b.processed_at ?? '').localeCompare(a.processed_at ?? ''));

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)' }}>
      <GlobalNav />
      <PullToRefresh onRefresh={loadEvents}>

      <div id="main-content" className="px-6 pt-12 pb-10 page-enter-v5" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <div className="section-overline" style={{ marginBottom: '10px' }}>Production Board</div>
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <h1 className="section-title">Events</h1>
          <div className="flex items-center gap-2 flex-wrap">
            {activeEvents.length > 0 && (
              <button
                onClick={() => setConfirmProcessAll(true)}
                disabled={!!processingId}
                className="btn-premium"
                style={{ padding: '9px 14px', color: 'rgba(120,200,140,0.9)', borderColor: 'rgba(120,200,140,0.35)' }}
                title="Mark every active event as processed with no issues"
              >
                <CheckCircle2 size={13} strokeWidth={1.5} />
                <span className="hidden sm:inline">Process All</span>
              </button>
            )}
            <Link href="/events/master" className="btn-premium" style={{ padding: '9px 14px' }}>
              <LayoutGrid size={13} strokeWidth={1.5} />
              <span className="hidden sm:inline">Prep Multiple</span>
            </Link>
            <button onClick={() => setIsCreateOpen(true)} className="btn-premium">
              <Plus size={14} strokeWidth={1.5} />
              New Event
            </button>
          </div>
        </div>
        {!isLoading && (
          <p style={{ fontSize: '14px', fontWeight: 300, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', marginTop: '8px' }}>
            {activeEvents.length} active
            {processedEvents.length > 0 ? ` · ${processedEvents.length} processed` : ''}
          </p>
        )}
      </div>

      <main className="px-6 py-8 max-w-4xl">
        {isLoading ? (
          <EventListSkeleton />
        ) : (
          <LayoutGroup id="events-page">
            {/* Active */}
            {activeEvents.length === 0 && processedEvents.length === 0 ? (
              <EmptyState onCreate={() => setIsCreateOpen(true)} />
            ) : activeEvents.length === 0 ? (
              <div style={{ padding: '32px 0', color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', fontSize: 14 }}>
                No active events. All caught up.
              </div>
            ) : (
              <motion.div className="space-y-px" variants={CONTAINER_VARIANTS} initial="hidden" animate="visible">
                <AnimatePresence initial={false}>
                {activeEvents.map(event => (
                  <EventListCard
                    key={event.id}
                    event={event}
                    onArchive={() => setDeletingEvent(event)}
                    onProcess={() => setConfirmProcess(event)}
                    processing={processingId === event.id}
                  />
                ))}
                </AnimatePresence>
              </motion.div>
            )}

            {/* Processed (collapsed by default) */}
            {processedEvents.length > 0 && (
              <div style={{ marginTop: activeEvents.length > 0 ? 32 : 0, paddingTop: 24, borderTop: '1px solid var(--border-subtle)' }}>
                <button
                  onClick={() => setShowProcessed(s => !s)}
                  className="flex items-center gap-2 hover:opacity-70 transition-opacity"
                  style={{
                    fontSize: 11, letterSpacing: '0.28em', textTransform: 'uppercase',
                    color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', fontWeight: 400,
                    background: 'transparent', border: 'none', padding: 0, cursor: 'pointer',
                  }}
                >
                  {showProcessed ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  Previous Events ({processedEvents.length})
                </button>
                <AnimatePresence>
                  {showProcessed && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="space-y-px mt-4">
                        <AnimatePresence initial={false}>
                        {processedEvents.map(event => (
                          <EventListCard
                            key={event.id}
                            event={event}
                            onArchive={() => setDeletingEvent(event)}
                            onProcess={() => setConfirmProcess(event)}
                            processing={processingId === event.id}
                            processed
                          />
                        ))}
                        </AnimatePresence>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </LayoutGroup>
        )}
      </main>

      <CreateEventModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={e => setEvents(p => [e, ...p])}
      />

      <AnimatePresence>
        {deletingEvent && (
          <DeleteConfirm event={deletingEvent} onConfirm={handleArchiveConfirm} onCancel={() => setDeletingEvent(null)} isDeleting={isDeleting} />
        )}
        {confirmProcess && (
          <ProcessConfirm
            event={confirmProcess}
            onConfirm={() => handleProcess(confirmProcess)}
            onCancel={() => setConfirmProcess(null)}
            isProcessing={processingId === confirmProcess.id}
          />
        )}
        {confirmProcessAll && (
          <ProcessAllConfirm
            count={activeEvents.length}
            onConfirm={handleProcessAll}
            onCancel={() => setConfirmProcessAll(false)}
            isProcessing={processingId === '__all__'}
          />
        )}
      </AnimatePresence>
      </PullToRefresh>
    </div>
  );
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function EventListSkeleton() {
  return (
    <div className="space-y-3 py-2" aria-label="Loading events">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="flex items-center justify-between py-3" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
          <div className="flex-1 min-w-0 pl-4">
            <Skeleton className="h-4 w-56 mb-2" />
            <div className="flex gap-4 mt-1">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-3 w-32" />
            </div>
          </div>
          <Skeleton className="h-10 w-10 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
    >
      <UIEmptyState
        illustration={<EmptyIllustration variant="events" />}
        title="No events yet"
        description="Every event is a project — lights, cases, sign-offs, receipts. Create one to start tracking cases through their production stages."
        action={
          <button onClick={onCreate} className="btn-accent">
            <Plus size={14} strokeWidth={1.5} />
            Create your first event
          </button>
        }
      />
    </motion.div>
  );
}

function EventListCard({ event, onArchive, onProcess, processing, processed }: {
  event: Event; onArchive: () => void; onProcess: () => void; processing: boolean; processed?: boolean;
}) {
  const shopColor = SHOP_COLORS[event.primary_shop ?? 'Orlando'] ?? 'rgba(255,255,255,0.3)';
  const longPress = useLongPress({ hapticStrength: 'medium' });

  async function copyLink() {
    try {
      const url = `${window.location.origin}/events/${event.id}`;
      await navigator.clipboard.writeText(url);
      notifySuccess('Link copied', event.name);
    } catch {
      notifyError('Could not copy link');
    }
  }

  async function shareEvent() {
    const url = `${window.location.origin}/events/${event.id}`;
    await share({ title: event.name, text: `Board: ${event.name}`, url });
  }

  return (
    <motion.div
      layoutId={`event-row-${event.id}`}
      variants={CARD_VARIANTS}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="group relative"
    >
     <ContextMenu>
      <ContextMenuTrigger asChild>
       <Link
         href={`/events/${event.id}`}
         className="block"
         onTouchStart={longPress.onTouchStart}
         onTouchMove={longPress.onTouchMove}
         onTouchEnd={longPress.onTouchEnd}
         onTouchCancel={longPress.onTouchCancel}
         onClickCapture={(e) => { if (longPress.didLongPress()) { e.preventDefault(); e.stopPropagation(); longPress.resetLongPress(); } }}
       >
        <div
          className="list-item-premium flex items-center justify-between relative"
          style={{ opacity: processed ? 0.6 : 1 }}
        >
          <div className="absolute left-0 top-1/2 -translate-y-1/2 w-[2px] transition-all duration-300 opacity-0 group-hover:opacity-100"
            style={{ background: 'var(--accent)', height: '40%', borderRadius: '1px' }} />

          <div className="pl-4 min-w-0 flex-1">
            <div className="flex items-center gap-3 mb-1.5 flex-wrap">
              <h3 style={{ fontSize: '17px', fontWeight: 300, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.03em' }}
                className="truncate">
                {event.name}
              </h3>
              {event.primary_shop && (
                <span style={{ fontSize: '11px', letterSpacing: '0.12em', textTransform: 'uppercase', color: shopColor, fontFamily: 'var(--font-josefin)', flexShrink: 0, fontWeight: 300 }}>
                  {event.primary_shop}
                </span>
              )}
              {processed && (
                <span style={{ fontSize: '10px', letterSpacing: '0.16em', textTransform: 'uppercase', color: 'rgba(120,200,140,0.85)', fontFamily: 'var(--font-josefin)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <CheckCircle2 size={9} strokeWidth={1.8} />
                  Processed
                </span>
              )}
            </div>
            <div className="flex items-center gap-5 flex-wrap">
              {event.location && (
                <span className="flex items-center gap-2" style={{ fontSize: '13px', fontWeight: 300, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
                  <MapPin size={12} strokeWidth={1.5} />{event.location}
                </span>
              )}
              {event.event_start_date && (
                <span className="flex items-center gap-2" style={{ fontSize: '13px', fontWeight: 300, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
                  <Calendar size={12} strokeWidth={1.5} />{formatDate(event.event_start_date)}
                </span>
              )}
              {event.load_by_date && !processed && (
                <span style={{ fontSize: '11px', fontWeight: 300, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}>
                  Load {formatDate(event.load_by_date)}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            {!processed && (
              <button
                type="button"
                onClick={e => { e.preventDefault(); e.stopPropagation(); onProcess(); }}
                disabled={processing}
                title="Mark this event processed with no issues"
                className="flex items-center justify-center transition-opacity hover:opacity-80"
                style={{
                  width: 44, height: 44,
                  border: '1px solid rgba(120,200,140,0.35)',
                  borderRadius: 8,
                  background: 'rgba(120,200,140,0.06)',
                  color: 'rgba(120,200,140,0.85)',
                  touchAction: 'manipulation',
                  opacity: processing ? 0.6 : 1,
                }}
              >
                {processing ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={15} strokeWidth={1.6} />}
              </button>
            )}
            <button
              type="button"
              onClick={e => { e.preventDefault(); e.stopPropagation(); onArchive(); }}
              aria-label="Delete event"
              title="Delete event"
              className="event-delete-btn flex items-center justify-center"
              style={{
                width: '44px', height: '44px',
                border: '1px solid var(--border)', borderRadius: '8px',
                background: 'var(--surface)', color: 'rgba(248,113,113,0.75)',
                transition: 'all 240ms cubic-bezier(0.25,0.46,0.45,0.94)',
                touchAction: 'manipulation',
              }}
            >
              <Trash2 size={15} strokeWidth={1.6} />
            </button>
            <ChevronRight size={16} strokeWidth={1} style={{ color: 'rgba(255,255,255,0.2)' }}
              className="transition-transform group-hover:translate-x-1 duration-200" />
          </div>
        </div>
       </Link>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuLabel>{event.name}</ContextMenuLabel>
        <ContextMenuItem asChild>
          <Link href={`/events/${event.id}`} className="flex items-center gap-2">
            <ExternalLink size={13} strokeWidth={1.6} />
            Open board
          </Link>
        </ContextMenuItem>
        {!processed && (
          <ContextMenuItem onSelect={() => onProcess()} disabled={processing}>
            <CheckCheck size={13} strokeWidth={1.6} />
            Mark processed
          </ContextMenuItem>
        )}
        <ContextMenuItem onSelect={shareEvent}>
          <Share2 size={13} strokeWidth={1.6} />
          Share
        </ContextMenuItem>
        <ContextMenuItem onSelect={copyLink}>
          <Link2 size={13} strokeWidth={1.6} />
          Copy link
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem destructive onSelect={() => onArchive()}>
          <Trash2 size={13} strokeWidth={1.6} />
          Archive event
        </ContextMenuItem>
      </ContextMenuContent>
     </ContextMenu>
    </motion.div>
  );
}

// ─── Confirm dialogs ─────────────────────────────────────────────────────────

function DeleteConfirm({ event, onConfirm, onCancel, isDeleting }: { event: Event; onConfirm: () => void; onCancel: () => void; isDeleting: boolean }) {
  return (
    <motion.div className="fixed inset-0 z-50 flex items-center justify-center px-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="absolute inset-0 backdrop-premium" onClick={onCancel} />
      <motion.div className="relative w-full max-w-sm p-8" style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16 }} initial={{ scale: 0.95, y: 8 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', damping: 28, stiffness: 300 }}>
        <h3 className="section-title" style={{ fontSize: 20, marginBottom: 8 }}>Archive Event?</h3>
        <p style={{ fontSize: 14, fontWeight: 300, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', marginBottom: 4, lineHeight: 1.6 }}>
          This hides the event from lists but keeps it in the database.
        </p>
        <p style={{ fontSize: 15, fontWeight: 300, color: 'var(--text-primary)', fontFamily: 'var(--font-urbanist)', marginBottom: 20 }}>
          &quot;{event.name}&quot;
        </p>
        <div className="flex gap-3">
          <button onClick={onCancel} className="btn-premium flex-1 justify-center" style={{ padding: '14px 16px' }}>Cancel</button>
          <button onClick={onConfirm} disabled={isDeleting}
            className="flex-1 text-[12px] tracking-[0.14em] uppercase font-light flex items-center justify-center gap-2 transition-opacity hover:opacity-60"
            style={{ border: '1px solid rgba(255,100,100,0.3)', color: 'rgba(255,110,110,0.8)', fontFamily: 'var(--font-josefin)', borderRadius: 8, padding: '14px 16px' }}>
            {isDeleting && <Loader2 size={12} className="animate-spin" />}
            {isDeleting ? 'Archiving' : 'Archive'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

function ProcessConfirm({ event, onConfirm, onCancel, isProcessing }: { event: Event; onConfirm: () => void; onCancel: () => void; isProcessing: boolean }) {
  return (
    <motion.div className="fixed inset-0 z-50 flex items-center justify-center px-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="absolute inset-0 backdrop-premium" onClick={onCancel} />
      <motion.div className="relative w-full max-w-sm p-8" style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16 }} initial={{ scale: 0.95, y: 8 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', damping: 28, stiffness: 300 }}>
        <h3 className="section-title" style={{ fontSize: 20, marginBottom: 8 }}>Process Event?</h3>
        <p style={{ fontSize: 14, fontWeight: 300, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', marginBottom: 4, lineHeight: 1.6 }}>
          Marks every case on this event as returned OK. Cases become available in inventory and the event moves to Previous.
        </p>
        <p style={{ fontSize: 15, fontWeight: 300, color: 'var(--text-primary)', fontFamily: 'var(--font-urbanist)', marginBottom: 20 }}>
          &quot;{event.name}&quot;
        </p>
        <p style={{ fontSize: 12, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', marginBottom: 20, lineHeight: 1.5 }}>
          If any case came back damaged or short, use the <strong>Return</strong> button on the event board instead so you can mark specifics.
        </p>
        <div className="flex gap-3">
          <button onClick={onCancel} className="btn-premium flex-1 justify-center" style={{ padding: '14px 16px' }}>Cancel</button>
          <button onClick={onConfirm} disabled={isProcessing}
            className="flex-1 text-[12px] tracking-[0.14em] uppercase font-light flex items-center justify-center gap-2 transition-opacity hover:opacity-60"
            style={{ border: '1px solid rgba(120,200,140,0.4)', color: 'rgba(120,200,140,0.9)', background: 'rgba(120,200,140,0.08)', fontFamily: 'var(--font-josefin)', borderRadius: 8, padding: '14px 16px' }}>
            {isProcessing && <Loader2 size={12} className="animate-spin" />}
            {isProcessing ? 'Processing' : 'Process'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

function ProcessAllConfirm({ count, onConfirm, onCancel, isProcessing }: { count: number; onConfirm: () => void; onCancel: () => void; isProcessing: boolean }) {
  return (
    <motion.div className="fixed inset-0 z-50 flex items-center justify-center px-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="absolute inset-0 backdrop-premium" onClick={onCancel} />
      <motion.div className="relative w-full max-w-sm p-8" style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16 }} initial={{ scale: 0.95, y: 8 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', damping: 28, stiffness: 300 }}>
        <h3 className="section-title" style={{ fontSize: 20, marginBottom: 8 }}>Process All Active?</h3>
        <p style={{ fontSize: 14, fontWeight: 300, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', marginBottom: 20, lineHeight: 1.6 }}>
          Marks all <strong style={{ color: 'var(--text-primary)' }}>{count}</strong> active event{count === 1 ? '' : 's'} as processed with no issues. Every assigned case returns to inventory as available.
        </p>
        <div className="flex gap-3">
          <button onClick={onCancel} className="btn-premium flex-1 justify-center" style={{ padding: '14px 16px' }}>Cancel</button>
          <button onClick={onConfirm} disabled={isProcessing}
            className="flex-1 text-[12px] tracking-[0.14em] uppercase font-light flex items-center justify-center gap-2 transition-opacity hover:opacity-60"
            style={{ border: '1px solid rgba(120,200,140,0.4)', color: 'rgba(120,200,140,0.9)', background: 'rgba(120,200,140,0.08)', fontFamily: 'var(--font-josefin)', borderRadius: 8, padding: '14px 16px' }}>
            {isProcessing && <Loader2 size={12} className="animate-spin" />}
            {isProcessing ? 'Processing…' : `Process ${count}`}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

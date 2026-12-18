'use client';

// Modal for pulling equipment currently staged on OTHER active events into
// the current event. Preserves the event_card row (keeping notes/photos)
// by simply UPDATE'ing its event_id + resetting stage to 'invoice'.

import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/lib/toastContext';
import { X, Loader2, ArrowLeftRight, Package, ChevronDown, ChevronRight } from 'lucide-react';
import { InventoryCase, Stage } from '@/lib/types';

// Local shape for the joined event_cards query — differs from lib/types's
// EventCard because Supabase joins return null (not undefined) for missing rows.
interface EventCardWithCase {
  id: string;
  event_id: string;
  inventory_case_id: string | null;
  is_custom: boolean;
  custom_name: string | null;
  custom_color: string | null;
  stage: Stage | null;
  notes: string | null;
  returned_at: string | null;
  inventory_case: Pick<InventoryCase, 'id' | 'type' | 'letter' | 'shop' | 'standard_light_count'> | null;
  event: { id: string; name: string; event_start_date?: string; event_end_date?: string; archived_at?: string } | null;
}

interface Props {
  currentEventId: string;
  currentEventName: string;
  onClose: () => void;
  onPulled: () => void; // called after successful pull — parent should reload
}

function formatDate(iso?: string): string {
  if (!iso) return '';
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function PullFromEventModal({ currentEventId, currentEventName, onClose, onPulled }: Props) {
  const notify = useToast();
  const [rows, setRows]           = useState<EventCardWithCase[]>([]);
  const [loading, setLoading]     = useState(true);
  const [selected, setSelected]   = useState<Set<string>>(new Set());
  const [expanded, setExpanded]   = useState<Set<string>>(new Set());
  const [pulling, setPulling]     = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Active events only (not archived, not returned). Include their staged
      // (stage != null) event_cards + the joined inventory case for display.
      const { data, error } = await supabase
        .from('event_cards')
        .select('id, event_id, inventory_case_id, is_custom, custom_name, custom_color, stage, notes, returned_at, event:events!inner(id, name, event_start_date, event_end_date, archived_at), inventory_case:inventory_cases(id, type, letter, shop, standard_light_count)')
        .not('stage', 'is', null)
        .is('returned_at', null)
        .neq('event_id', currentEventId)
        .order('stage', { ascending: false });
      if (error) throw error;

      // Filter out cards whose event is archived — the FK join returns the row
      // even when archived_at is set, so we filter client-side.
      const filtered = (data as unknown as EventCardWithCase[]).filter(r => r.event && !r.event.archived_at);
      setRows(filtered);
      // Auto-expand events that have anything to show
      setExpanded(new Set(filtered.map(r => r.event_id)));
    } catch (err) {
      console.error(err);
      notify.error('Could not load other events', err instanceof Error ? err.message : 'Please try again');
    } finally {
      setLoading(false);
    }
  }, [currentEventId, notify]);

  useEffect(() => { load(); }, [load]);

  function toggleSelect(id: string) {
    setSelected(prev => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  function toggleGroup(eventId: string) {
    setExpanded(prev => {
      const n = new Set(prev);
      if (n.has(eventId)) n.delete(eventId); else n.add(eventId);
      return n;
    });
  }

  function selectAllInGroup(eventId: string, cardIds: string[]) {
    const allSelected = cardIds.every(id => selected.has(id));
    setSelected(prev => {
      const n = new Set(prev);
      if (allSelected) cardIds.forEach(id => n.delete(id));
      else cardIds.forEach(id => n.add(id));
      return n;
    });
  }

  async function handlePull() {
    if (selected.size === 0) return;
    setPulling(true);
    const ids = Array.from(selected);
    try {
      // Move each selected event_card to this event and reset stage to 'invoice'
      // (parent can promote to prepped/loaded from there). Preserves notes,
      // photos (via event_card_images FK), checklist state.
      // Note: v11 change-log trigger doesn't fire on event_cards, only inventory_cases.
      const { error } = await supabase
        .from('event_cards')
        .update({
          event_id: currentEventId,
          stage: 'invoice' as Stage,
          updated_at: new Date().toISOString(),
        })
        .in('id', ids);
      if (error) throw error;

      notify.success(
        `Pulled ${ids.length} case${ids.length === 1 ? '' : 's'} into ${currentEventName}`,
        'Reassigned at Invoice stage — move to Charging / Prepped as needed',
      );
      onPulled();
    } catch (err) {
      console.error(err);
      notify.error('Pull failed', err instanceof Error ? err.message : 'Please try again');
    } finally {
      setPulling(false);
    }
  }

  // Group by event
  const grouped = rows.reduce<Record<string, { event: EventCardWithCase['event']; cards: EventCardWithCase[] }>>((acc, r) => {
    const key = r.event_id;
    if (!acc[key]) acc[key] = { event: r.event, cards: [] };
    acc[key].cards.push(r);
    return acc;
  }, {});

  const groupEntries = Object.entries(grouped).sort(([, a], [, b]) => (a.event?.name ?? '').localeCompare(b.event?.name ?? ''));

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.78)', zIndex: 100, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: 12 }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--surface)', border: '1px solid var(--border)',
          borderRadius: '16px 16px 0 0', maxWidth: 560, width: '100%',
          maxHeight: '92vh', display: 'flex', flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div style={{ padding: '20px 22px 14px', borderBottom: '1px solid var(--border-subtle)' }}>
          <div className="flex items-center justify-between mb-1">
            <div className="flex items-center gap-2">
              <ArrowLeftRight size={14} strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
              <h2 style={{ fontSize: 16, fontWeight: 400, fontFamily: 'var(--font-josefin)', color: 'var(--text-primary)', letterSpacing: '0.02em' }}>
                Pull from another event
              </h2>
            </div>
            <button onClick={onClose} style={{ color: 'var(--text-dim)' }}><X size={18} /></button>
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', lineHeight: 1.5 }}>
            Select equipment staged on other active events to reassign it to <strong style={{ color: 'var(--text-primary)' }}>{currentEventName}</strong>. Notes, photos, and prep progress carry over; stage resets to Invoice.
          </p>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '12px 22px' }}>
          {loading ? (
            <div className="flex items-center justify-center py-16" style={{ color: 'var(--text-dim)' }}>
              <Loader2 size={16} className="animate-spin" />
            </div>
          ) : groupEntries.length === 0 ? (
            <div style={{ padding: '48px 12px', textAlign: 'center' }}>
              <Package size={22} style={{ color: 'var(--text-dim)', margin: '0 auto 10px' }} />
              <div style={{ fontSize: 13, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', marginBottom: 4 }}>
                No equipment staged on other events.
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
                Only cards on active (non-archived) events that haven&apos;t been returned show up here.
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {groupEntries.map(([eventId, group]) => {
                const cardIds = group.cards.map(c => c.id);
                const allSelected = cardIds.every(id => selected.has(id));
                const someSelected = cardIds.some(id => selected.has(id));
                const isExpanded = expanded.has(eventId);
                const dateRange = group.event?.event_start_date && group.event?.event_end_date
                  ? `${formatDate(group.event.event_start_date)} – ${formatDate(group.event.event_end_date)}`
                  : '';
                return (
                  <div key={eventId} style={{ border: '1px solid var(--border-subtle)', borderRadius: 8, background: 'rgba(255,255,255,0.02)' }}>
                    <button
                      onClick={() => toggleGroup(eventId)}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2.5 hover:opacity-80 transition-opacity"
                    >
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        {isExpanded ? <ChevronDown size={12} style={{ color: 'var(--text-dim)' }} /> : <ChevronRight size={12} style={{ color: 'var(--text-dim)' }} />}
                        <span style={{ fontFamily: 'var(--font-josefin)', fontSize: 14, color: 'var(--text-primary)', fontWeight: 300 }}>
                          {group.event?.name ?? 'Unknown event'}
                        </span>
                        {dateRange && (
                          <span style={{ fontSize: 11, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
                            {dateRange}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span style={{ fontSize: 11, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
                          {group.cards.length} {group.cards.length === 1 ? 'case' : 'cases'}
                        </span>
                        <button
                          onClick={e => { e.stopPropagation(); selectAllInGroup(eventId, cardIds); }}
                          className="text-[10px] uppercase tracking-[0.15em] font-light px-2 py-1 hover:opacity-70 transition-opacity"
                          style={{
                            border: '1px solid var(--border)',
                            color: allSelected ? 'var(--accent)' : 'var(--text-muted)',
                            borderColor: allSelected ? 'var(--accent-border-strong)' : 'var(--border)',
                            borderRadius: 4,
                            fontFamily: 'var(--font-josefin)',
                          }}
                        >
                          {allSelected ? 'None' : someSelected ? 'All' : 'All'}
                        </button>
                      </div>
                    </button>

                    {isExpanded && (
                      <div style={{ borderTop: '1px solid var(--border-subtle)', padding: '4px 6px 6px' }}>
                        {group.cards.map(card => {
                          const isSelected = selected.has(card.id);
                          const label = card.is_custom
                            ? (card.custom_name ?? 'Custom')
                            : card.inventory_case
                              ? `${card.inventory_case.type} ${card.inventory_case.letter}`
                              : 'Unknown case';
                          return (
                            <label
                              key={card.id}
                              className="flex items-center justify-between gap-3 px-2 py-2 cursor-pointer hover:opacity-80 transition-opacity"
                              style={{
                                background: isSelected ? 'rgba(var(--accent-rgb),0.06)' : 'transparent',
                                borderRadius: 4,
                              }}
                            >
                              <div className="flex items-center gap-2 flex-1 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleSelect(card.id)}
                                  style={{ accentColor: 'var(--accent)' }}
                                />
                                <span style={{ fontSize: 13, color: 'var(--text-primary)', fontFamily: 'var(--font-urbanist)' }}>
                                  {label}
                                </span>
                                {card.inventory_case?.shop && (
                                  <span style={{ fontSize: 10, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
                                    {card.inventory_case.shop}
                                  </span>
                                )}
                              </div>
                              <span style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}>
                                {card.stage}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '14px 22px', borderTop: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)' }}>
            {selected.size} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              disabled={pulling}
              className="px-4 py-2 text-[11px] tracking-[0.2em] uppercase font-light transition-opacity hover:opacity-70"
              style={{ fontFamily: 'var(--font-josefin)', border: '1px solid var(--border)', color: 'var(--text-muted)', borderRadius: 6 }}
            >
              Cancel
            </button>
            <button
              onClick={handlePull}
              disabled={selected.size === 0 || pulling}
              className="flex items-center gap-2 px-4 py-2 text-[11px] tracking-[0.2em] uppercase font-medium transition-opacity"
              style={{
                fontFamily: 'var(--font-josefin)',
                border: '1px solid var(--accent-border-strong)',
                background: selected.size > 0 && !pulling ? 'var(--accent-bg-strong)' : 'rgba(var(--accent-rgb),0.06)',
                color: selected.size > 0 && !pulling ? 'var(--accent-light)' : 'var(--text-dim)',
                borderRadius: 6,
                opacity: pulling ? 0.6 : 1,
              }}
            >
              {pulling && <Loader2 size={11} className="animate-spin" />}
              {pulling ? 'Pulling' : `Pull ${selected.size || ''}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

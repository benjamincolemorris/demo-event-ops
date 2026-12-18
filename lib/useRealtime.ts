'use client';

import { useEffect } from 'react';
import { supabase } from '@/lib/supabase';

interface RealtimeOptions<T> {
  /** Optional row filter — `column=eq.value` (Supabase filter DSL). */
  filter?: string;
  /** Called on new INSERT. Return false to skip integration. */
  onInsert?: (row: T) => void;
  /** Called on UPDATE. */
  onUpdate?: (row: T) => void;
  /** Called on DELETE — receives just `{id}` (Supabase strips the row). */
  onDelete?: (row: { id: string }) => void;
  /** Toggle subscription; useful for gating on auth/route. Default true. */
  enabled?: boolean;
}

/**
 * Generic Supabase realtime subscription. Attach to any table + optional
 * filter and get INSERT / UPDATE / DELETE callbacks. Handles channel
 * lifecycle for you.
 *
 * Usage:
 *   useRealtimeTable<Event>('events', {
 *     onInsert: row => setEvents(prev => [row, ...prev]),
 *     onUpdate: row => setEvents(prev => prev.map(e => e.id === row.id ? row : e)),
 *     onDelete: ({ id }) => setEvents(prev => prev.filter(e => e.id !== id)),
 *   });
 */
export function useRealtimeTable<T extends { id: string }>(
  table: string,
  opts: RealtimeOptions<T>,
) {
  const { filter, onInsert, onUpdate, onDelete, enabled = true } = opts;

  useEffect(() => {
    if (!enabled) return;
    const channel = supabase.channel(`rt-${table}-${filter ?? 'all'}`);

    if (onInsert) {
      channel.on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table, ...(filter ? { filter } : {}) },
        (payload) => onInsert(payload.new as T),
      );
    }
    if (onUpdate) {
      channel.on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table, ...(filter ? { filter } : {}) },
        (payload) => onUpdate(payload.new as T),
      );
    }
    if (onDelete) {
      channel.on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table, ...(filter ? { filter } : {}) },
        (payload) => onDelete(payload.old as { id: string }),
      );
    }

    channel.subscribe();
    return () => { void supabase.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, filter, enabled]);
}

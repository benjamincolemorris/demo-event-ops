'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, ChevronRight, Loader2, ArrowRight, AlertTriangle, ExternalLink, Check, Plus, X, Trash2, Wrench, Package, History } from 'lucide-react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { InventoryCase, EventCard, Event, Shop } from '@/lib/types';
import { displayType } from '@/lib/caseColors';
import GlobalNav from '@/components/GlobalNav';
import { PullToRefresh } from '@/components/ui/PullToRefresh';
import { useRealtimeTable } from '@/lib/useRealtime';
import { notifySuccess, notifyError } from '@/lib/toastContext';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, EmptyIllustration } from '@/components/ui/EmptyState';
import { SegmentedControl } from '@/components/ui/SegmentedControl';

const SHOP_ACCENT: Record<Shop, string> = {
  Orlando: 'rgba(100,160,210,0.8)',
  Dallas:  'rgba(210,160,80,0.8)',
};

// Inventory display priority — matches the events board / inventory pool ordering.
// Lowercase, longest match wins (e.g. "ax5 etc" sorts after "ax5").
const INVENTORY_PRIORITY = [
  'pinspot',
  'dacore',
  'pixel brick',
  'tools',
  'ax5',
  'ax5 etc',
  'pixel tube',
  'ax2',
];

// ─── Price per light (fallback until DB column is populated) ─────────────────
const PRICE_PER_LIGHT: Record<string, number> = {
  'Dacore': 179, 'Pinspot': 150, 'Dual Beam': 189, 'Pixel Brick': 400,
  'Pixel Tube': 500, 'AX2': 1500, 'AX5': 775, 'Plutos': 2000,
  'LED Strips': 100,
  'Gobo': 0, 'Super Spot': 0, 'Chandelier': 0, 'Dome Lights': 0,
  'Circle Brackets': 0, 'Air Wall Track': 0, 'Clamp Brackets Tree': 0,
};

function caseValue(c: { type: string; actual_light_count?: number; standard_light_count?: number; price_per_light?: number }): number {
  const ppl = (c as { price_per_light?: number }).price_per_light ?? PRICE_PER_LIGHT[c.type] ?? 0;
  const lights = c.actual_light_count ?? c.standard_light_count ?? 0;
  return ppl * lights;
}

interface CaseWithContext extends InventoryCase {
  event?: Event;
  stage?: string;
}

interface TypeSummary {
  type: string;
  cases: CaseWithContext[];
  totalLights: number;
  available: number;
  assigned: number;
  issues: number;
  orlandoCount: number;
  dallasCount: number;
}

function pct(actual: number, standard: number): number {
  if (standard === 0) return 100;
  return Math.min(100, Math.round((actual / standard) * 100));
}

// ─── Link Editor ─────────────────────────────────────────────────────────────

function LinkEditor({ caseId, initial, onSave }: {
  caseId: string;
  initial: { label: string; url: string }[];
  onSave: (val: { label: string; url: string }[]) => void;
}) {
  const [rows, setRows] = useState<{ label: string; url: string }[]>(initial.length > 0 ? initial : []);

  function update(idx: number, field: 'label' | 'url', value: string) {
    const next = rows.map((r, i) => i === idx ? { ...r, [field]: value } : r);
    setRows(next);
    onSave(next);
  }

  function addRow() { setRows(prev => [...prev, { label: '', url: '' }]); }

  function removeRow(idx: number) {
    const next = rows.filter((_, i) => i !== idx);
    setRows(next);
    onSave(next);
  }

  return (
    <div className="space-y-1.5">
      {rows.map((row, idx) => (
        <div key={idx} className="flex items-center gap-1.5">
          <input
            type="text"
            value={row.label}
            onChange={e => update(idx, 'label', e.target.value)}
            onBlur={() => onSave(rows)}
            placeholder="Label"
            style={{ flex: '0 0 90px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 0, color: 'rgba(255,255,255,0.7)', fontSize: '12px', fontFamily: 'var(--font-urbanist)', fontWeight: 200, padding: '4px 6px', outline: 'none' }}
          />
          <input
            type="url"
            value={row.url}
            onChange={e => update(idx, 'url', e.target.value)}
            onBlur={() => onSave(rows)}
            placeholder="https://..."
            style={{ flex: 1, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 0, color: 'rgba(100,160,210,0.8)', fontSize: '12px', fontFamily: 'var(--font-urbanist)', fontWeight: 200, padding: '4px 6px', outline: 'none' }}
          />
          <button onClick={() => removeRow(idx)} style={{ color: 'rgba(255,255,255,0.2)', background: 'none', border: 'none', cursor: 'pointer', padding: '2px', flexShrink: 0 }}>
            <X size={11} />
          </button>
        </div>
      ))}
      <button onClick={addRow} className="flex items-center gap-1 transition-opacity hover:opacity-70"
        style={{ fontSize: '11px', color: 'rgba(255,255,255,0.25)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.15em', textTransform: 'uppercase', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
        <Plus size={9} /> Add Link
      </button>
    </div>
  );
}

// ─── Serial Editor ────────────────────────────────────────────────────────────

function SerialEditor({ caseId, initial, onSave }: {
  caseId: string;
  initial: { label: string; serial: string }[];
  onSave: (val: { label: string; serial: string }[]) => void;
}) {
  const [rows, setRows] = useState<{ label: string; serial: string }[]>(initial.length > 0 ? initial : []);

  function update(idx: number, field: 'label' | 'serial', value: string) {
    const next = rows.map((r, i) => i === idx ? { ...r, [field]: value } : r);
    setRows(next);
    onSave(next);
  }

  function addRow() { setRows(prev => [...prev, { label: '', serial: '' }]); }

  function removeRow(idx: number) {
    const next = rows.filter((_, i) => i !== idx);
    setRows(next);
    onSave(next);
  }

  return (
    <div className="space-y-1.5">
      {rows.map((row, idx) => (
        <div key={idx} className="flex items-center gap-1.5">
          <input
            type="text"
            value={row.label}
            onChange={e => update(idx, 'label', e.target.value)}
            onBlur={() => onSave(rows)}
            placeholder="Label"
            style={{ flex: '0 0 80px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 0, color: 'rgba(255,255,255,0.7)', fontSize: '12px', fontFamily: 'var(--font-urbanist)', fontWeight: 200, padding: '4px 6px', outline: 'none' }}
          />
          <input
            type="text"
            value={row.serial}
            onChange={e => update(idx, 'serial', e.target.value)}
            onBlur={() => onSave(rows)}
            placeholder="Serial number"
            style={{ flex: 1, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 0, color: 'rgba(255,255,255,0.6)', fontSize: '12px', fontFamily: 'var(--font-urbanist)', fontWeight: 200, padding: '4px 6px', outline: 'none' }}
          />
          <button onClick={() => removeRow(idx)} style={{ color: 'rgba(255,255,255,0.2)', background: 'none', border: 'none', cursor: 'pointer', padding: '2px', flexShrink: 0 }}>
            <X size={11} />
          </button>
        </div>
      ))}
      <button onClick={addRow} className="flex items-center gap-1 transition-opacity hover:opacity-70"
        style={{ fontSize: '11px', color: 'rgba(255,255,255,0.25)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.15em', textTransform: 'uppercase', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
        <Plus size={9} /> Add Serial
      </button>
    </div>
  );
}

// ─── Editable Field Component ─────────────────────────────────────────────────

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status === 'idle') return null;
  if (status === 'saving') return <Loader2 size={9} className="animate-spin" style={{ color: 'rgba(255,255,255,0.3)' }} />;
  if (status === 'error') return <span style={{ fontSize: '11px', color: 'rgba(220,100,80,0.8)', fontFamily: 'var(--font-urbanist)' }}>Error</span>;
  return (
    <motion.span
      initial={{ opacity: 1 }}
      animate={{ opacity: 0 }}
      transition={{ delay: 1.5, duration: 0.5 }}
      style={{ fontSize: '11px', color: 'rgba(120,200,140,0.8)', fontFamily: 'var(--font-urbanist)' }}
    >
      Saved ✓
    </motion.span>
  );
}

export default function InventoryPage() {
  const [cases, setCases] = useState<CaseWithContext[]>([]);
  const [loading, setLoading] = useState(true);
  const [shop, setShop] = useState<Shop | 'all'>('all');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [transferring, setTransferring] = useState<string | null>(null);
  const [editingCount, setEditingCount] = useState<string | null>(null);
  const [editCountVal, setEditCountVal] = useState('');
  const [savingCount, setSavingCount] = useState<string | null>(null);
  const countInputRef = useRef<HTMLInputElement>(null);
  // Field save status: key = `${caseId}:${field}`
  const [saveStatus, setSaveStatus] = useState<Record<string, SaveStatus>>({});
  // v11: create + delete state
  const [newCaseOpen, setNewCaseOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [casesRes, cardsRes, eventsRes] = await Promise.all([
        supabase.from('inventory_cases').select('*').order('sort_order'),
        supabase.from('event_cards').select('*, event:events(id,name,primary_shop,archived_at)').not('stage', 'is', null),
        supabase.from('events').select('id,name,primary_shop').is('archived_at', null),
      ]);

      const activeCaseMap = new Map<string, { event: Event; stage: string }>();
      (cardsRes.data as (EventCard & { event: Event })[])?.forEach(card => {
        if (card.inventory_case_id && card.event && !card.event.archived_at) {
          activeCaseMap.set(card.inventory_case_id, { event: card.event, stage: card.stage! });
        }
      });

      const enriched: CaseWithContext[] = (casesRes.data as InventoryCase[]).map(c => ({
        ...c,
        ...activeCaseMap.get(c.id),
      }));
      setCases(enriched);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Live updates — teammates transferring cases / repairing shows in real time.
  useRealtimeTable<InventoryCase>('inventory_cases', {
    onUpdate: (row) => setCases(prev => prev.map(c => c.id === row.id ? { ...c, ...row } : c)),
    onInsert: (row) => setCases(prev => prev.some(c => c.id === row.id) ? prev : [...prev, { ...row, assignedCount: 0, assignedEvents: [] } as CaseWithContext]),
    onDelete: ({ id }) => setCases(prev => prev.filter(c => c.id !== id)),
  });

  async function handleTransfer(caseId: string, to: Shop) {
    setTransferring(caseId);
    // Optimistic update
    const prev = cases.find(c => c.id === caseId);
    setCases(cur => cur.map(c => c.id === caseId ? { ...c, shop: to } : c));
    try {
      // .select() so we can verify a row was actually written — Supabase
      // returns { data: [], error: null } when RLS silently blocks an
      // UPDATE, and we want to surface that as a hard failure instead of
      // showing a fake success toast.
      const { data, error } = await supabase
        .from('inventory_cases')
        .update({ shop: to, last_updated_by: 'Guest User', last_updated_at: new Date().toISOString() })
        .eq('id', caseId)
        .select();
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error('Write blocked — check the inventory_cases RLS policy in Supabase.');
      }
      notifySuccess('Transferred', `${prev?.type} ${prev?.letter} → ${to}`);
    } catch (err) {
      console.error(err);
      if (prev) setCases(cur => cur.map(c => c.id === caseId ? prev : c));
      notifyError('Transfer failed', err instanceof Error ? err.message : 'Please try again');
    }
    finally { setTransferring(null); }
  }

  async function saveCount(caseId: string) {
    const newCount = parseInt(editCountVal);
    if (isNaN(newCount) || newCount < 0) { setEditingCount(null); return; }
    setSavingCount(caseId);
    try {
      const { data, error } = await supabase.from('inventory_cases').update({
        actual_light_count: newCount,
        last_updated_by: 'Guest User',
        last_updated_at: new Date().toISOString(),
      }).eq('id', caseId).select();
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error('Write blocked — check the inventory_cases RLS policy in Supabase.');
      }
      setCases(prev => prev.map(c => c.id === caseId ? { ...c, actual_light_count: newCount } : c));
    } catch (err) {
      console.error(err);
      notifyError('Could not save count', err instanceof Error ? err.message : 'Please try again');
    }
    finally { setSavingCount(null); setEditingCount(null); }
  }

  async function saveField(caseId: string, field: string, value: unknown) {
    const key = `${caseId}:${field}`;
    setSaveStatus(prev => ({ ...prev, [key]: 'saving' }));
    try {
      const { data, error } = await supabase.from('inventory_cases')
        .update({ [field]: value, last_updated_by: 'Guest User', last_updated_at: new Date().toISOString() })
        .eq('id', caseId)
        .select();
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error('Write blocked — check the inventory_cases RLS policy in Supabase.');
      }
      setCases(prev => prev.map(c => c.id === caseId ? { ...c, [field]: value } : c));
      setSaveStatus(prev => ({ ...prev, [key]: 'saved' }));
      setTimeout(() => setSaveStatus(prev => ({ ...prev, [key]: 'idle' })), 2500);
    } catch (err) {
      console.error(err);
      setSaveStatus(prev => ({ ...prev, [key]: 'error' }));
      notifyError('Could not save', err instanceof Error ? err.message : 'Please try again');
    }
  }

  // v11: create a new inventory case. The DB trigger auto-logs a 'create' row
  // in inventory_change_log — no client-side log call needed.
  async function createCase(payload: {
    type: string;
    letter: string;
    shop: Shop;
    standard_light_count: number;
    price_per_light: number;
    dimensions: string;
    case_notes: string;
  }) {
    setCreating(true);
    try {
      const nextSort = cases.length > 0 ? Math.max(...cases.map(c => c.sort_order ?? 0)) + 1 : 1;
      const { data, error } = await supabase
        .from('inventory_cases')
        .insert({
          type: payload.type.trim(),
          letter: payload.letter.trim().toUpperCase(),
          shop: payload.shop,
          sort_order: nextSort,
          standard_light_count: payload.standard_light_count,
          actual_light_count: payload.standard_light_count,
          price_per_light: payload.price_per_light || null,
          dimensions: payload.dimensions.trim() || null,
          case_notes: payload.case_notes.trim() || null,
          has_issue: false,
          in_repair_count: 0,
          last_updated_by: 'Guest User',
          last_updated_at: new Date().toISOString(),
        })
        .select()
        .single();
      if (error) throw error;
      if (data) setCases(prev => [...prev, data as CaseWithContext]);
      notifySuccess('Case created', `${payload.type} ${payload.letter.toUpperCase()} @ ${payload.shop}`);
      setNewCaseOpen(false);
    } catch (err) {
      console.error(err);
      notifyError('Create failed', err instanceof Error ? err.message : 'Check that v11 migration has been run.');
    } finally {
      setCreating(false);
    }
  }

  // v11: delete a case. Trigger logs the deletion. Confirms via two-tap
  // (setConfirmDelete arms, second click deletes).
  async function deleteCase(caseId: string) {
    setDeleting(caseId);
    try {
      // Stamp last_updated_by so the trigger records who deleted it
      await supabase.from('inventory_cases')
        .update({ last_updated_by: 'Guest User', last_updated_at: new Date().toISOString() })
        .eq('id', caseId);
      const { error } = await supabase.from('inventory_cases').delete().eq('id', caseId);
      if (error) throw error;
      setCases(prev => prev.filter(c => c.id !== caseId));
      notifySuccess('Case deleted', 'Logged in change history');
      setConfirmDelete(null);
    } catch (err) {
      console.error(err);
      notifyError('Delete failed', err instanceof Error ? err.message : 'Please try again');
    } finally {
      setDeleting(null);
    }
  }

  const q = search.trim().toLowerCase();
  const filtered = (shop === 'all' ? cases : cases.filter(c => c.shop === shop))
    .filter(c => {
      if (!q) return true;
      const haystack = [
        c.type,
        c.letter,
        c.shop,
        c.event?.name,
        c.issue_note,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...((c as any).serial_numbers ?? []).map((s: { label?: string; serial?: string }) => `${s.label ?? ''} ${s.serial ?? ''}`),
      ].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(q);
    });
  // Auto-expand types with matches when searching
  const autoExpanded = q ? new Set(filtered.map(c => c.type)) : null;

  // Group by type — sorted to match the events board / inventory pool order
  // (priority types first by usage frequency, brackets pinned to bottom alphabetically)
  const typeSummaries: TypeSummary[] = [];
  const types = [...new Set(filtered.map(c => c.type))];
  types.sort((a, b) => {
    const aBracket = /bracket/i.test(a);
    const bBracket = /bracket/i.test(b);
    if (aBracket && !bBracket) return 1;
    if (!aBracket && bBracket) return -1;
    if (aBracket && bBracket) return a.localeCompare(b);

    const aPri = INVENTORY_PRIORITY.indexOf(a.toLowerCase());
    const bPri = INVENTORY_PRIORITY.indexOf(b.toLowerCase());
    if (aPri !== -1 && bPri !== -1) return aPri - bPri;
    if (aPri !== -1) return -1;
    if (bPri !== -1) return 1;
    return a.localeCompare(b);
  });
  for (const type of types) {
    const typeCases = filtered.filter(c => c.type === type);
    typeSummaries.push({
      type,
      cases: typeCases,
      totalLights: typeCases.reduce((s, c) => s + (c.actual_light_count ?? c.standard_light_count ?? 0), 0),
      available: typeCases.filter(c => !c.event).length,
      assigned: typeCases.filter(c => !!c.event).length,
      issues: typeCases.filter(c => c.has_issue).length,
      orlandoCount: typeCases.filter(c => c.shop === 'Orlando').length,
      dallasCount: typeCases.filter(c => c.shop === 'Dallas').length,
    });
  }

  function toggleExpand(type: string) {
    setExpanded(prev => {
      const s = new Set(prev);
      if (s.has(type)) s.delete(type); else s.add(type);
      return s;
    });
  }

  // Totals
  const total = {
    cases: filtered.length,
    lights: filtered.reduce((s, c) => s + (c.actual_light_count ?? c.standard_light_count ?? 0), 0),
    available: filtered.filter(c => !c.event).length,
    assigned: filtered.filter(c => !!c.event).length,
    issues: filtered.filter(c => c.has_issue).length,
  };

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)' }}>
      <GlobalNav />
      <PullToRefresh onRefresh={load}>

      {/* Header */}
      <header
        id="main-content"
        className="px-6 pt-10 pb-6 page-enter-v5"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div className="mb-2.5 text-[10px] tracking-[0.32em] uppercase text-[var(--text-dim)] font-[var(--font-josefin)]">
          Case management
        </div>
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <h1 className="font-[var(--font-josefin)] text-[34px] leading-none font-extralight tracking-[0.005em] text-[var(--text-primary)]">
            Inventory
          </h1>
          <div className="flex items-center gap-2 flex-wrap">
            <Link href="/incidents" aria-label="Open history and incidents">
              <Button intent="secondary" size="md">
                <History className="h-3.5 w-3.5" strokeWidth={1.6} />
                History
              </Button>
            </Link>
            <Button intent="primary" size="md" onClick={() => setNewCaseOpen(true)}>
              <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
              New case
            </Button>
          </div>
        </div>

        {/* Shop filter */}
        <div className="mt-5">
          <SegmentedControl
            ariaLabel="Filter by shop"
            options={[
              { value: 'all',     label: 'All shops' },
              { value: 'Orlando', label: 'Orlando', accent: SHOP_ACCENT.Orlando },
              { value: 'Dallas',  label: 'Dallas',  accent: SHOP_ACCENT.Dallas },
            ]}
            value={shop}
            onChange={setShop}
          />
        </div>

        {/* Search — proper labeled input, iOS-style rounded */}
        <div className="mt-5 relative max-w-[540px]">
          <label htmlFor="inventory-search" className="sr-only">Search cases</label>
          <svg
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-dim)]"
            viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            id="inventory-search"
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by type, letter, event, or serial…"
            className="w-full h-11 pl-10 pr-10 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-dim)] font-[var(--font-urbanist)] font-light outline-none focus:border-[var(--border-strong)] focus:bg-[var(--surface-elevated)] transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-dim)] hover:text-[var(--text-primary)] hover:bg-[rgba(255,255,255,0.06)] transition-colors"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
          )}
        </div>

        {/* Summary stats — real number typography, no shrunken chrome */}
        {loading ? (
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map(i => (
              <div key={i} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
                <Skeleton className="h-7 w-16 mb-3 rounded-md" />
                <Skeleton className="h-3 w-20 rounded-md" />
              </div>
            ))}
          </div>
        ) : (
          <>
            {(() => {
              const totalValue = cases.reduce((sum, c) => sum + caseValue(c), 0);
              return totalValue > 0 ? (
                <div className="mt-6 mb-4">
                  <div className="text-[10px] tracking-[0.32em] uppercase text-[var(--text-dim)] font-[var(--font-josefin)] mb-1.5">
                    Total inventory value
                  </div>
                  <div className="tnum text-[36px] leading-none font-extralight tracking-[0.005em] text-[var(--text-primary)] font-[var(--font-josefin)]">
                    ${totalValue.toLocaleString()}
                  </div>
                </div>
              ) : null;
            })()}
            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Cases',     val: total.cases,     color: 'var(--text-primary)' },
                { label: 'Available', val: total.available, color: 'rgba(140,220,160,0.98)' },
                { label: 'Assigned',  val: total.assigned,  color: 'rgba(140,180,220,0.98)' },
                { label: 'Issues',    val: total.issues,    color: total.issues > 0 ? 'rgba(240,190,120,0.98)' : 'var(--text-dim)' },
              ].map(({ label, val, color }) => (
                <div key={label} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
                  <div className="tnum text-[26px] leading-none font-light font-[var(--font-josefin)] tracking-[0.005em]" style={{ color }}>
                    {val}
                  </div>
                  <div className="mt-2 text-[10px] tracking-[0.28em] uppercase text-[var(--text-dim)] font-[var(--font-josefin)] font-medium">
                    {label}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </header>

      {/* Content */}
      <main className="px-5 py-6">
        {loading ? (
          <div className="space-y-3">
            {[0, 1, 2, 3, 4].map(i => (
              <div key={i} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
                <div className="flex items-center gap-4">
                  <Skeleton className="h-4 w-32 rounded-md" />
                  <Skeleton className="h-3 w-20 rounded-md" />
                  <div className="flex-1" />
                  <Skeleton className="h-3 w-16 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        ) : typeSummaries.length === 0 ? (
          <EmptyState
            illustration={<EmptyIllustration variant={q ? 'search' : 'inventory'} />}
            title={q ? 'Nothing matches yet' : 'Inventory is empty'}
            description={q
              ? 'Try a different term, or clear the search to see everything.'
              : 'Add your first case to start tracking cases and lights across shops.'}
            action={!q && (
              <Button intent="primary" size="md" onClick={() => setNewCaseOpen(true)}>
                <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
                Create first case
              </Button>
            )}
          />
        ) : (
          <div className="space-y-px">
            {typeSummaries.map(summary => (
              <div key={summary.type} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                {/* Type header row */}
                <button
                  className="w-full text-left"
                  onClick={() => toggleExpand(summary.type)}
                >
                  <div className="flex items-center gap-4 py-5 hover:opacity-85 transition-opacity">
                    <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-4 items-center">
                      <div className="flex items-center gap-3">
                        {expanded.has(summary.type)
                          ? <ChevronDown size={13} strokeWidth={1.6} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                          : <ChevronRight size={13} strokeWidth={1.6} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />}
                        <span style={{ fontFamily: 'var(--font-josefin)', fontSize: 17, fontWeight: 400, color: 'var(--text-primary)', letterSpacing: '0.01em' }}>
                          {displayType(summary.type)}
                        </span>
                        {summary.issues > 0 && (
                          <AlertTriangle size={13} strokeWidth={1.6} style={{ color: 'rgba(220,160,80,0.85)', flexShrink: 0 }} />
                        )}
                      </div>
                      <div className="flex items-center gap-4">
                        <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--text-secondary)', fontFamily: 'var(--font-urbanist)' }}>
                          {summary.cases.length} {summary.cases.length === 1 ? 'case' : 'cases'}
                        </span>
                        {shop === 'all' && (summary.orlandoCount > 0 || summary.dallasCount > 0) && (
                          <span style={{ fontSize: 12, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
                            {summary.orlandoCount > 0 && (
                              <span style={{ color: SHOP_ACCENT.Orlando }}>{summary.orlandoCount} Orlando</span>
                            )}
                            {summary.orlandoCount > 0 && summary.dallasCount > 0 && (
                              <span style={{ color: 'var(--text-dim)' }}>{' · '}</span>
                            )}
                            {summary.dallasCount > 0 && (
                              <span style={{ color: SHOP_ACCENT.Dallas }}>{summary.dallasCount} Dallas</span>
                            )}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 400, color: 'rgba(120,200,140,0.9)', fontFamily: 'var(--font-urbanist)' }}>
                        {summary.available} available
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 400, color: 'rgba(100,160,210,0.9)', fontFamily: 'var(--font-urbanist)' }}>
                        {summary.assigned} assigned
                      </div>
                    </div>
                  </div>
                </button>

                {/* Expanded cases */}
                <AnimatePresence>
                  {(expanded.has(summary.type) || autoExpanded?.has(summary.type)) && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="pl-2 sm:pl-6 pb-5 space-y-3">
                        {summary.cases.map(c => {
                          const fullPct = pct(c.actual_light_count ?? c.standard_light_count ?? 0, c.standard_light_count ?? 0);
                          const isPartial = c.standard_light_count > 0 && fullPct < 100;
                          const shopAccent = SHOP_ACCENT[c.shop];
                          const otherShop: Shop = c.shop === 'Orlando' ? 'Dallas' : 'Orlando';
                          return (
                            <div key={c.id}
                              style={{
                                border: '1px solid var(--border-subtle)',
                                background: 'var(--surface)',
                                padding: '18px 20px',
                                borderRadius: 12,
                                boxShadow: '0 1px 0 rgba(255,255,255,0.02) inset, 0 6px 24px rgba(0,0,0,0.15)',
                              }}
                            >
                              {/* Row 1 — title + shop badge */}
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="flex items-baseline gap-2 flex-wrap">
                                    <span style={{ fontFamily: 'var(--font-josefin)', fontSize: 20, fontWeight: 300, color: 'var(--text-primary)', letterSpacing: '0.01em' }}>
                                      {displayType(c.type)}
                                    </span>
                                    <span style={{ fontFamily: 'var(--font-josefin)', fontSize: 18, fontWeight: 200, color: 'var(--text-muted)' }}>
                                      {c.letter}
                                    </span>
                                  </div>
                                  {/* Status line */}
                                  <div style={{ marginTop: 8, fontSize: 13, fontFamily: 'var(--font-urbanist)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                    {c.event ? (
                                      <>
                                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'rgba(100,160,210,0.9)', flexShrink: 0 }} />
                                        <span style={{ color: 'var(--text-secondary)', fontWeight: 400 }}>Assigned to</span>
                                        <Link
                                          href={`/events/${c.event.id}`}
                                          onClick={e => e.stopPropagation()}
                                          style={{ color: 'rgba(140,180,220,1)', fontWeight: 400, textDecoration: 'none' }}
                                          className="hover:opacity-80"
                                        >
                                          {c.event.name} →
                                        </Link>
                                        {c.stage && (
                                          <span style={{ marginLeft: 4, padding: '2px 8px', borderRadius: 999, background: 'rgba(255,255,255,0.05)', color: 'var(--text-muted)', fontSize: 11, letterSpacing: '0.08em', textTransform: 'capitalize', fontWeight: 400 }}>
                                            {c.stage}
                                          </span>
                                        )}
                                      </>
                                    ) : (
                                      <>
                                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'rgba(120,200,140,0.9)', flexShrink: 0 }} />
                                        <span style={{ color: 'rgba(140,220,160,0.95)', fontWeight: 400 }}>
                                          Available at {c.shop}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                                <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                                  <span style={{
                                    padding: '4px 10px',
                                    borderRadius: 999,
                                    fontSize: 11, letterSpacing: '0.14em', textTransform: 'uppercase',
                                    fontFamily: 'var(--font-josefin)', fontWeight: 500,
                                    color: shopAccent,
                                    background: `${shopAccent.replace(/[\d.]+\)$/, '0.1)')}`,
                                    border: `1px solid ${shopAccent.replace(/[\d.]+\)$/, '0.28)')}`,
                                  }}>
                                    {c.shop}
                                  </span>
                                  {(isPartial || c.has_issue) && (
                                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                      {isPartial && (
                                        <span style={{
                                          padding: '3px 8px', borderRadius: 999,
                                          fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase',
                                          fontFamily: 'var(--font-josefin)', fontWeight: 500,
                                          color: 'rgba(220,160,80,0.95)',
                                          background: 'rgba(220,160,80,0.08)',
                                          border: '1px solid rgba(220,160,80,0.28)',
                                        }}>Partial</span>
                                      )}
                                      {c.has_issue && (
                                        <span style={{
                                          padding: '3px 8px', borderRadius: 999,
                                          fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase',
                                          fontFamily: 'var(--font-josefin)', fontWeight: 500,
                                          color: 'rgba(220,100,80,0.95)',
                                          background: 'rgba(220,100,80,0.08)',
                                          border: '1px solid rgba(220,100,80,0.28)',
                                        }}>Issue</span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Row 2 — light count meter (full width) */}
                              {c.standard_light_count > 0 && (
                                <div style={{ marginTop: 14 }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
                                    <span style={{ fontSize: 11, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', fontWeight: 500 }}>
                                      Light count
                                    </span>
                                    {editingCount === c.id ? (
                                      <form onSubmit={e => { e.preventDefault(); saveCount(c.id); }} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                        <input
                                          ref={countInputRef}
                                          type="number"
                                          min={0}
                                          value={editCountVal}
                                          onChange={e => setEditCountVal(e.target.value)}
                                          onBlur={() => saveCount(c.id)}
                                          style={{
                                            width: 44, background: 'var(--surface-elevated)',
                                            border: '1px solid var(--border-strong)', borderRadius: 6,
                                            color: 'var(--text-primary)', fontSize: 13, fontFamily: 'var(--font-urbanist)',
                                            outline: 'none', padding: '3px 6px', textAlign: 'right',
                                          }}
                                          autoFocus
                                        />
                                        <span style={{ fontSize: 13, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)' }}>
                                          of {c.standard_light_count}
                                        </span>
                                        {savingCount === c.id
                                          ? <Loader2 size={11} className="animate-spin" style={{ color: 'var(--text-muted)' }} />
                                          : <Check size={11} style={{ color: 'rgba(120,200,140,0.9)' }} />}
                                      </form>
                                    ) : (
                                      <button
                                        onClick={e => { e.stopPropagation(); setEditingCount(c.id); setEditCountVal(String(c.actual_light_count ?? c.standard_light_count ?? 0)); setTimeout(() => countInputRef.current?.focus(), 50); }}
                                        title="Tap to edit count"
                                        style={{ fontSize: 13, fontWeight: 400, color: 'var(--text-secondary)', fontFamily: 'var(--font-urbanist)', cursor: 'text', background: 'none', border: 'none', padding: 0 }}
                                      >
                                        <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{c.actual_light_count ?? c.standard_light_count}</span>
                                        <span style={{ color: 'var(--text-muted)' }}> of {c.standard_light_count}</span>
                                      </button>
                                    )}
                                  </div>
                                  <div style={{ height: 6, background: 'rgba(255,255,255,0.06)', borderRadius: 999, overflow: 'hidden' }}>
                                    <div style={{
                                      height: '100%',
                                      width: `${fullPct}%`,
                                      background: isPartial
                                        ? 'linear-gradient(90deg, rgba(220,160,80,0.85), rgba(220,160,80,0.7))'
                                        : 'linear-gradient(90deg, rgba(120,200,140,0.9), rgba(120,200,140,0.7))',
                                      transition: 'width 400ms cubic-bezier(0.4,0,0.2,1)',
                                      borderRadius: 999,
                                    }} />
                                  </div>
                                </div>
                              )}

                              {/* Notes / value / links */}
                              {(c.issue_note || caseValue(c) > 0 || (Array.isArray((c as InventoryCase & { links?: { label: string; url: string }[] }).links) && ((c as InventoryCase & { links?: { label: string; url: string }[] }).links?.length ?? 0) > 0)) && (
                                <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                                  {c.issue_note && (
                                    <div style={{ fontSize: 12, color: 'rgba(220,120,100,0.9)', fontFamily: 'var(--font-urbanist)', fontWeight: 400, lineHeight: 1.5 }}>
                                      {c.issue_note}
                                    </div>
                                  )}
                                  {caseValue(c) > 0 && (
                                    <div style={{ fontSize: 12, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', fontWeight: 400 }}>
                                      ${caseValue(c).toLocaleString()} case value
                                    </div>
                                  )}
                                  {Array.isArray((c as InventoryCase & { links?: { label: string; url: string }[] }).links) && ((c as InventoryCase & { links?: { label: string; url: string }[] }).links?.length ?? 0) > 0 && (
                                    <div className="flex flex-wrap gap-2 mt-1">
                                      {(c as InventoryCase & { links: { label: string; url: string }[] }).links.map((lnk, i) => (
                                        <a key={i} href={lnk.url} target="_blank" rel="noopener noreferrer"
                                          onClick={e => e.stopPropagation()}
                                          className="hover:opacity-80 transition-opacity"
                                          style={{
                                            display: 'inline-flex', alignItems: 'center', gap: 5,
                                            padding: '4px 10px', borderRadius: 999,
                                            border: '1px solid var(--border)',
                                            background: 'rgba(100,160,210,0.06)',
                                            fontSize: 11, color: 'rgba(140,180,220,0.95)', fontFamily: 'var(--font-urbanist)', textDecoration: 'none',
                                          }}>
                                          <ExternalLink size={10} strokeWidth={1.5} />
                                          {lnk.label || 'Link'}
                                        </a>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Row 3 — transfer button (full width, real button) */}
                              <button
                                onClick={() => handleTransfer(c.id, otherShop)}
                                disabled={!!transferring}
                                style={{
                                  marginTop: 14,
                                  width: '100%',
                                  padding: '10px 14px',
                                  border: '1px solid var(--border)',
                                  borderRadius: 8,
                                  background: 'var(--surface-elevated)',
                                  color: 'var(--text-secondary)',
                                  fontFamily: 'var(--font-josefin)',
                                  fontSize: 12, letterSpacing: '0.10em', textTransform: 'uppercase',
                                  fontWeight: 500,
                                  cursor: transferring ? 'wait' : 'pointer',
                                  opacity: transferring === c.id ? 0.5 : 1,
                                  minHeight: 40, touchAction: 'manipulation',
                                  transition: 'all 200ms ease',
                                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                                }}
                                onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface)')}
                                onMouseLeave={e => (e.currentTarget.style.background = 'var(--surface-elevated)')}
                              >
                                {transferring === c.id ? (
                                  <>
                                    <Loader2 size={12} className="animate-spin" />
                                    Transferring
                                  </>
                                ) : (
                                  <>
                                    <ArrowRight size={13} strokeWidth={1.6} />
                                    Move to {otherShop}
                                  </>
                                )}
                              </button>

                              {/* ── Editable Fields ── */}
                              <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid rgba(255,255,255,0.05)' }}
                                onClick={e => e.stopPropagation()}>

                                {/* Light Count — total capacity + current count */}
                                <div style={{ marginBottom: '10px' }}>
                                  <div className="flex items-center justify-between gap-2 mb-1">
                                    <label style={{ fontSize: '11px', letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.3)', fontFamily: 'var(--font-josefin)' }}>
                                      {c.type} Count
                                    </label>
                                    <SaveIndicator status={
                                      saveStatus[`${c.id}:actual_light_count`] === 'saving' || saveStatus[`${c.id}:standard_light_count`] === 'saving' ? 'saving' :
                                      saveStatus[`${c.id}:actual_light_count`] === 'saved'   || saveStatus[`${c.id}:standard_light_count`] === 'saved'   ? 'saved'   :
                                      saveStatus[`${c.id}:actual_light_count`] === 'error'   || saveStatus[`${c.id}:standard_light_count`] === 'error'   ? 'error'   :
                                      'idle'
                                    } />
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <div style={{ flex: 1 }}>
                                      <div style={{ fontSize: '9px', letterSpacing: '0.18em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.25)', fontFamily: 'var(--font-josefin)', marginBottom: '3px' }}>
                                        Actual
                                      </div>
                                      <input
                                        type="number"
                                        min={0}
                                        defaultValue={c.actual_light_count ?? c.standard_light_count ?? 0}
                                        onBlur={e => {
                                          const v = parseInt(e.target.value);
                                          if (!isNaN(v) && v >= 0) saveField(c.id, 'actual_light_count', v);
                                        }}
                                        style={{
                                          width: '100%', background: 'rgba(255,255,255,0.03)',
                                          border: '1px solid rgba(255,255,255,0.08)', borderRadius: 0,
                                          color: 'rgba(255,255,255,0.85)', fontSize: '13px', fontFamily: 'var(--font-urbanist)',
                                          fontWeight: 200, padding: '5px 8px', outline: 'none',
                                        }}
                                      />
                                    </div>
                                    <div style={{ color: 'rgba(255,255,255,0.25)', fontSize: '14px', paddingTop: '14px' }}>/</div>
                                    <div style={{ flex: 1 }}>
                                      <div style={{ fontSize: '9px', letterSpacing: '0.18em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.25)', fontFamily: 'var(--font-josefin)', marginBottom: '3px' }}>
                                        Capacity
                                      </div>
                                      <input
                                        type="number"
                                        min={0}
                                        defaultValue={c.standard_light_count ?? 0}
                                        onBlur={e => {
                                          const v = parseInt(e.target.value);
                                          if (!isNaN(v) && v >= 0) saveField(c.id, 'standard_light_count', v);
                                        }}
                                        style={{
                                          width: '100%', background: 'rgba(255,255,255,0.03)',
                                          border: '1px solid rgba(255,255,255,0.08)', borderRadius: 0,
                                          color: 'rgba(255,255,255,0.85)', fontSize: '13px', fontFamily: 'var(--font-urbanist)',
                                          fontWeight: 200, padding: '5px 8px', outline: 'none',
                                        }}
                                      />
                                    </div>
                                  </div>
                                </div>

                                {/* Dimensions */}
                                <div style={{ marginBottom: '10px' }}>
                                  <div className="flex items-center justify-between gap-2 mb-1">
                                    <label style={{ fontSize: '11px', letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.3)', fontFamily: 'var(--font-josefin)' }}>
                                      Dimensions
                                    </label>
                                    <SaveIndicator status={saveStatus[`${c.id}:dimensions`] ?? 'idle'} />
                                  </div>
                                  <input
                                    type="text"
                                    defaultValue={c.dimensions ?? ''}
                                    onBlur={e => saveField(c.id, 'dimensions', e.target.value)}
                                    placeholder="e.g. 24″ × 18″ × 14″"
                                    style={{
                                      width: '100%', background: 'rgba(255,255,255,0.03)',
                                      border: '1px solid rgba(255,255,255,0.08)', borderRadius: 0,
                                      color: 'rgba(255,255,255,0.7)', fontSize: '11px', fontFamily: 'var(--font-urbanist)',
                                      fontWeight: 200, padding: '5px 8px', outline: 'none',
                                    }}
                                  />
                                </div>

                                {/* Case Notes */}
                                <div style={{ marginBottom: '10px' }}>
                                  <div className="flex items-center justify-between gap-2 mb-1">
                                    <label style={{ fontSize: '11px', letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.3)', fontFamily: 'var(--font-josefin)' }}>
                                      Case Notes
                                    </label>
                                    <SaveIndicator status={saveStatus[`${c.id}:case_notes`] ?? 'idle'} />
                                  </div>
                                  <textarea
                                    defaultValue={c.case_notes ?? ''}
                                    onBlur={e => saveField(c.id, 'case_notes', e.target.value)}
                                    rows={2}
                                    placeholder="Notes about this case..."
                                    style={{
                                      width: '100%', background: 'rgba(255,255,255,0.03)',
                                      border: '1px solid rgba(255,255,255,0.08)', borderRadius: 0,
                                      color: 'rgba(255,255,255,0.7)', fontSize: '11px', fontFamily: 'var(--font-urbanist)',
                                      fontWeight: 200, padding: '5px 8px', outline: 'none', resize: 'vertical',
                                    }}
                                  />
                                </div>

                                {/* Links */}
                                <div style={{ marginBottom: '10px' }}>
                                  <div className="flex items-center justify-between gap-2 mb-2">
                                    <label style={{ fontSize: '11px', letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.3)', fontFamily: 'var(--font-josefin)' }}>
                                      Links
                                    </label>
                                    <SaveIndicator status={saveStatus[`${c.id}:links`] ?? 'idle'} />
                                  </div>
                                  <LinkEditor
                                    caseId={c.id}
                                    initial={c.links ?? []}
                                    onSave={val => saveField(c.id, 'links', val)}
                                  />
                                </div>

                                {/* Serial Numbers — Pixel Brick & AX5 only */}
                                {(c.type === 'Pixel Brick' || c.type === 'AX5') && (
                                  <div style={{ marginBottom: '10px' }}>
                                    <div className="flex items-center justify-between gap-2 mb-2">
                                      <label style={{ fontSize: '11px', letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.3)', fontFamily: 'var(--font-josefin)' }}>
                                        Serial Numbers
                                      </label>
                                      <SaveIndicator status={saveStatus[`${c.id}:serial_numbers`] ?? 'idle'} />
                                    </div>
                                    <SerialEditor
                                      caseId={c.id}
                                      initial={c.serial_numbers ?? []}
                                      onSave={val => saveField(c.id, 'serial_numbers', val)}
                                    />
                                  </div>
                                )}

                                {/* Price per light */}
                                <div style={{ marginBottom: '10px' }}>
                                  <div className="flex items-center justify-between gap-2 mb-1">
                                    <label style={{ fontSize: '11px', letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.3)', fontFamily: 'var(--font-josefin)' }}>
                                      Price per Light ($)
                                    </label>
                                    <SaveIndicator status={saveStatus[`${c.id}:price_per_light`] ?? 'idle'} />
                                  </div>
                                  <input
                                    type="number"
                                    min={0}
                                    step={0.01}
                                    defaultValue={c.price_per_light ?? PRICE_PER_LIGHT[c.type] ?? ''}
                                    onBlur={e => {
                                      const val = parseFloat(e.target.value);
                                      if (!isNaN(val)) saveField(c.id, 'price_per_light', val);
                                    }}
                                    placeholder="0.00"
                                    style={{
                                      width: '120px', background: 'rgba(255,255,255,0.03)',
                                      border: '1px solid rgba(255,255,255,0.08)', borderRadius: 0,
                                      color: 'rgba(255,255,255,0.7)', fontSize: '11px', fontFamily: 'var(--font-urbanist)',
                                      fontWeight: 200, padding: '5px 8px', outline: 'none',
                                    }}
                                  />
                                </div>

                                {/* v11 — Repair status */}
                                <div style={{ marginBottom: '10px', paddingTop: '10px', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                                  <div className="flex items-center justify-between gap-2 mb-2">
                                    <label style={{ fontSize: '11px', letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(220,160,80,0.75)', fontFamily: 'var(--font-josefin)', display: 'flex', alignItems: 'center', gap: 6 }}>
                                      <Wrench size={10} strokeWidth={1.5} />
                                      In Repair
                                    </label>
                                    <SaveIndicator status={
                                      saveStatus[`${c.id}:in_repair_count`] === 'saving' || saveStatus[`${c.id}:repair_note`] === 'saving' ? 'saving' :
                                      saveStatus[`${c.id}:in_repair_count`] === 'saved'  || saveStatus[`${c.id}:repair_note`] === 'saved'  ? 'saved' :
                                      saveStatus[`${c.id}:in_repair_count`] === 'error'  || saveStatus[`${c.id}:repair_note`] === 'error'  ? 'error' :
                                      'idle'
                                    } />
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="number"
                                      min={0}
                                      max={c.actual_light_count ?? c.standard_light_count ?? 999}
                                      defaultValue={c.in_repair_count ?? 0}
                                      onBlur={e => {
                                        const v = parseInt(e.target.value);
                                        if (!isNaN(v) && v >= 0) saveField(c.id, 'in_repair_count', v);
                                      }}
                                      style={{
                                        width: '64px', background: 'rgba(220,160,80,0.06)',
                                        border: '1px solid rgba(220,160,80,0.2)', borderRadius: 0,
                                        color: 'rgba(255,255,255,0.85)', fontSize: '13px', fontFamily: 'var(--font-urbanist)',
                                        fontWeight: 200, padding: '5px 8px', outline: 'none',
                                      }}
                                    />
                                    <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.35)', fontFamily: 'var(--font-urbanist)' }}>
                                      light{(c.in_repair_count ?? 0) === 1 ? '' : 's'} out for repair
                                    </span>
                                  </div>
                                  <input
                                    type="text"
                                    defaultValue={c.repair_note ?? ''}
                                    onBlur={e => saveField(c.id, 'repair_note', e.target.value || null)}
                                    placeholder="Repair note (vendor, ticket #, expected return…)"
                                    style={{
                                      marginTop: '6px', width: '100%', background: 'rgba(255,255,255,0.03)',
                                      border: '1px solid rgba(255,255,255,0.08)', borderRadius: 0,
                                      color: 'rgba(255,255,255,0.7)', fontSize: '11px', fontFamily: 'var(--font-urbanist)',
                                      fontWeight: 200, padding: '5px 8px', outline: 'none',
                                    }}
                                  />
                                </div>

                                {/* v11 — Delete case (two-tap confirm) */}
                                <div style={{ marginTop: '14px', paddingTop: '10px', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'flex-end' }}>
                                  {confirmDelete === c.id ? (
                                    <div className="flex items-center gap-2">
                                      <button
                                        onClick={() => setConfirmDelete(null)}
                                        disabled={deleting === c.id}
                                        className="px-3 py-1.5 text-[11px] tracking-[0.15em] uppercase font-light transition-opacity hover:opacity-70"
                                        style={{ fontFamily: 'var(--font-josefin)', border: '1px solid rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.6)', borderRadius: '6px' }}
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        onClick={() => deleteCase(c.id)}
                                        disabled={deleting === c.id}
                                        className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] tracking-[0.15em] uppercase font-light transition-opacity hover:opacity-80"
                                        style={{ fontFamily: 'var(--font-josefin)', border: '1px solid rgba(220,100,80,0.5)', color: 'rgb(220,100,80)', background: 'rgba(220,100,80,0.1)', borderRadius: '6px' }}
                                      >
                                        {deleting === c.id ? <Loader2 size={10} className="animate-spin" /> : <Trash2 size={10} strokeWidth={1.5} />}
                                        Yes, delete
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      onClick={() => setConfirmDelete(c.id)}
                                      className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] tracking-[0.15em] uppercase font-light transition-opacity hover:opacity-70"
                                      style={{ fontFamily: 'var(--font-josefin)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.3)', borderRadius: '6px' }}
                                      title="Delete this case (logged in history)"
                                    >
                                      <Trash2 size={10} strokeWidth={1.5} />
                                      Delete
                                    </button>
                                  )}
                                </div>

                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ))}
          </div>
        )}
      </main>

      {newCaseOpen && (
        <NewCaseModal
          onClose={() => setNewCaseOpen(false)}
          onCreate={createCase}
          creating={creating}
          existingTypes={Array.from(new Set(cases.map(c => c.type))).sort()}
        />
      )}
      </PullToRefresh>
    </div>
  );
}

// ─── New Case Modal ──────────────────────────────────────────────────────────

function NewCaseModal({
  onClose, onCreate, creating, existingTypes,
}: {
  onClose: () => void;
  onCreate: (p: { type: string; letter: string; shop: Shop; standard_light_count: number; price_per_light: number; dimensions: string; case_notes: string }) => Promise<void>;
  creating: boolean;
  existingTypes: string[];
}) {
  const [type, setType]         = useState('');
  const [customType, setCustom] = useState('');
  const [letter, setLetter]     = useState('');
  const [shop, setShop]         = useState<Shop>('Orlando');
  const [lightCount, setLC]     = useState('');
  const [pricePer, setPP]       = useState('');
  const [dims, setDims]         = useState('');
  const [notes, setNotes]       = useState('');

  const resolvedType = type === '__custom__' ? customType : type;
  const canSubmit = resolvedType.trim() && letter.trim() && !creating;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    void onCreate({
      type: resolvedType,
      letter,
      shop,
      standard_light_count: parseInt(lightCount) || 0,
      price_per_light: parseFloat(pricePer) || 0,
      dimensions: dims,
      case_notes: notes,
    });
  }

  const inputStyle: React.CSSProperties = {
    width: '100%', background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.12)', borderRadius: '6px',
    color: 'rgba(255,255,255,0.9)', fontSize: '13px', fontFamily: 'var(--font-urbanist)',
    fontWeight: 300, padding: '9px 12px', outline: 'none',
  };
  const labelStyle: React.CSSProperties = {
    fontSize: '10px', letterSpacing: '0.22em', textTransform: 'uppercase',
    color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', display: 'block', marginBottom: '6px',
  };

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.78)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 16 }}
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={e => e.stopPropagation()}
        style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: 24, maxWidth: 480, width: '100%', maxHeight: '90vh', overflowY: 'auto' }}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 style={{ fontSize: 18, fontWeight: 300, fontFamily: 'var(--font-josefin)', color: 'var(--text-primary)' }}>New Case</h2>
          <button type="button" onClick={onClose} style={{ color: 'var(--text-dim)' }}><X size={18} /></button>
        </div>

        <div className="space-y-4">
          <div>
            <label style={labelStyle}>Type</label>
            <select value={type} onChange={e => setType(e.target.value)} style={{ ...inputStyle, colorScheme: 'dark' }} required>
              <option value="" disabled>Pick a type…</option>
              {existingTypes.map(t => <option key={t} value={t}>{t}</option>)}
              <option value="__custom__">+ New type…</option>
            </select>
            {type === '__custom__' && (
              <input
                value={customType}
                onChange={e => setCustom(e.target.value)}
                placeholder="e.g. Fresnel"
                style={{ ...inputStyle, marginTop: 8 }}
                autoFocus
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label style={labelStyle}>Letter</label>
              <input value={letter} onChange={e => setLetter(e.target.value)} placeholder="A" maxLength={4} style={inputStyle} required />
            </div>
            <div>
              <label style={labelStyle}>Shop</label>
              <select value={shop} onChange={e => setShop(e.target.value as Shop)} style={{ ...inputStyle, colorScheme: 'dark' }}>
                <option value="Orlando">Orlando</option>
                <option value="Dallas">Dallas</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label style={labelStyle}>Light count</label>
              <input type="number" min={0} value={lightCount} onChange={e => setLC(e.target.value)} placeholder="0" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Price per light ($)</label>
              <input type="number" min={0} step={0.01} value={pricePer} onChange={e => setPP(e.target.value)} placeholder="0.00" style={inputStyle} />
            </div>
          </div>

          <div>
            <label style={labelStyle}>Dimensions (optional)</label>
            <input value={dims} onChange={e => setDims(e.target.value)} placeholder='24" × 18" × 14"' style={inputStyle} />
          </div>

          <div>
            <label style={labelStyle}>Case notes (optional)</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} style={{ ...inputStyle, resize: 'vertical' }} />
          </div>
        </div>

        {resolvedType && letter && (
          <div style={{ marginTop: 16, padding: '10px 12px', background: 'rgba(196,154,42,0.06)', border: '1px solid rgba(196,154,42,0.2)', borderRadius: 6 }}>
            <div style={{ fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'rgba(196,154,42,0.85)', fontFamily: 'var(--font-josefin)', marginBottom: 4 }}>Preview</div>
            <div style={{ fontSize: 14, color: 'var(--text-primary)', fontFamily: 'var(--font-urbanist)' }}>
              {resolvedType} {letter.toUpperCase()} · {shop}
              {lightCount ? ` · ${lightCount} lights` : ''}
              {pricePer ? ` · $${(parseFloat(pricePer) * (parseInt(lightCount) || 0)).toLocaleString()} value` : ''}
            </div>
          </div>
        )}

        <div className="flex gap-2 mt-5">
          <button type="button" onClick={onClose} disabled={creating}
            className="flex-1 py-2.5 text-[11px] tracking-[0.2em] uppercase font-light transition-opacity hover:opacity-70"
            style={{ fontFamily: 'var(--font-josefin)', border: '1px solid var(--border)', color: 'var(--text-muted)', borderRadius: 6 }}>
            Cancel
          </button>
          <button type="submit" disabled={!canSubmit}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 text-[11px] tracking-[0.2em] uppercase font-medium transition-opacity"
            style={{
              fontFamily: 'var(--font-josefin)',
              border: '1px solid rgba(196,154,42,0.5)',
              background: canSubmit ? 'rgba(196,154,42,0.18)' : 'rgba(196,154,42,0.06)',
              color: canSubmit ? '#ffe6a0' : 'var(--text-dim)',
              borderRadius: 6,
              opacity: creating ? 0.6 : 1,
            }}>
            {creating && <Loader2 size={11} className="animate-spin" />}
            {creating ? 'Creating' : 'Create Case'}
          </button>
        </div>
      </form>
    </div>
  );
}

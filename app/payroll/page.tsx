'use client';

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, Plus, X, Loader2, Upload, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Logo from '@/components/Logo';
import { supabase } from '@/lib/supabase';
import { demoFetch } from '@/lib/demo/api';
import { useAuth } from '@/lib/authContext';
import { TEAM_MEMBERS, isAdminName } from '@/lib/team';
import {
  getRecentPayPeriods, formatPeriodLong, formatDueDate,
  toISO, PayPeriod,
} from '@/lib/payPeriod';

// ─── Types ────────────────────────────────────────────────────────────────────

interface ReimbItem {
  localId: string;
  amount: string;
  description: string;
  file: File | null;
  storagePath: string | null;
  receiptUrl: string | null;
  uploading: boolean;
  uploadError: string | null;
}

function newReimb(): ReimbItem {
  return {
    localId: Math.random().toString(36).slice(2),
    amount: '',
    description: '',
    file: null,
    storagePath: null,
    receiptUrl: null,
    uploading: false,
    uploadError: null,
  };
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const INPUT_STYLE: React.CSSProperties = {
  background: 'rgba(255,255,255,0.03)',
  border: '1px solid rgba(255,255,255,0.12)',
  color: 'rgba(255,255,255,0.95)',
  borderRadius: '10px',
  fontFamily: 'var(--font-urbanist)',
  fontWeight: 300,
  fontSize: '15px',
  padding: '12px 14px',
  width: '100%',
  outline: 'none',
  transition: 'border-color 200ms ease, background 200ms ease',
};

const LABEL_STYLE: React.CSSProperties = {
  display: 'block',
  fontSize: '11px',
  letterSpacing: '0.26em',
  textTransform: 'uppercase',
  fontWeight: 400,
  color: 'rgba(255,255,255,0.75)',
  fontFamily: 'var(--font-josefin)',
  marginBottom: '10px',
};

// Glass card wrapper for each form section — matches landing page quality
const CARD_STYLE: React.CSSProperties = {
  borderRadius: '16px',
  background: 'rgba(255,255,255,0.03)',
  backdropFilter: 'blur(40px) saturate(180%)',
  WebkitBackdropFilter: 'blur(40px) saturate(180%)',
  border: '1px solid rgba(255,255,255,0.08)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06), 0 4px 24px rgba(0,0,0,0.2)',
  padding: '24px 22px',
  marginBottom: '16px',
};

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: '11px', letterSpacing: '0.32em', textTransform: 'uppercase', fontWeight: 400, color: 'var(--accent)', fontFamily: 'var(--font-josefin)', marginBottom: '18px', opacity: 0.9 }}>
      {children}
    </div>
  );
}

function Toggle({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex-1 py-3 text-[12px] tracking-[0.22em] uppercase font-light transition-all"
      style={{
        fontFamily: 'var(--font-josefin)',
        border: active ? '1px solid rgba(196,154,42,0.5)' : '1px solid rgba(255,255,255,0.12)',
        color: active ? '#ffffff' : 'rgba(255,255,255,0.7)',
        background: active ? 'rgba(196,154,42,0.12)' : 'rgba(255,255,255,0.025)',
        borderRadius: '10px',
        fontWeight: 400,
      }}
    >
      {children}
    </button>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function PayrollPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [periods, setPeriods] = useState<PayPeriod[]>([]);
  const [periodIdx, setPeriodIdx] = useState(0);

  // Employee — pre-filled from the signed-in user when their name matches the
  // team list. Guests / unknown names land on the dropdown's empty state.
  const initialName = user && !user.isGuest && TEAM_MEMBERS.includes(user.name as typeof TEAM_MEMBERS[number]) ? user.name : '';
  const [name, setName] = useState(initialName);
  const [role, setRole] = useState('');

  // Events
  const [eventsCount, setEventsCount] = useState('0');
  const [eventsDesc, setEventsDesc] = useState('');

  // Shop hours
  const [shopHours, setShopHours] = useState<'none' | 'yes'>('none');
  const [shopHoursMode, setShopHoursMode] = useState<'workforce' | 'manual' | 'days'>('workforce');
  const [shopHoursManual, setShopHoursManual] = useState('');
  const [shopHoursNote, setShopHoursNote] = useState('');
  const [shopHoursDays, setShopHoursDays] = useState<Array<{ date: string; start: string; end: string }>>([
    { date: '', start: '', end: '' },
  ]);

  function hoursBetween(start: string, end: string): number {
    if (!start || !end) return 0;
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    if ([sh, sm, eh, em].some(n => Number.isNaN(n))) return 0;
    let mins = (eh * 60 + em) - (sh * 60 + sm);
    if (mins < 0) mins += 24 * 60; // wrap past midnight
    return Math.round((mins / 60) * 100) / 100;
  }
  const shopHoursDaysTotal = shopHoursDays.reduce((s, d) => s + hoursBetween(d.start, d.end), 0);

  // Reimbursements
  const [needsReimb, setNeedsReimb] = useState<'no' | 'yes'>('no');
  const [reimbs, setReimbs] = useState<ReimbItem[]>([newReimb()]);

  // General notes
  const [generalNotes, setGeneralNotes] = useState('');

  // Submit
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    setPeriods(getRecentPayPeriods(10));
  }, []);

  const currentPeriod = periods[periodIdx];

  // ── Receipt upload ─────────────────────────────────────────────────────────

  async function uploadReceipt(localId: string, file: File) {
    setReimbs(prev => prev.map(r => r.localId === localId ? { ...r, uploading: true, uploadError: null, file } : r));
    try {
      const ext = file.name.split('.').pop() ?? 'jpg';
      const path = `payroll/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error: upErr } = await supabase.storage.from('payroll-receipts').upload(path, file);
      if (upErr) throw upErr;
      const { data: urlData } = supabase.storage.from('payroll-receipts').getPublicUrl(path);
      setReimbs(prev => prev.map(r => r.localId === localId
        ? { ...r, uploading: false, storagePath: path, receiptUrl: urlData.publicUrl, file }
        : r
      ));
    } catch (err) {
      console.error(err);
      setReimbs(prev => prev.map(r => r.localId === localId
        ? { ...r, uploading: false, uploadError: 'Upload failed. Try again.' }
        : r
      ));
    }
  }

  function removeReceipt(localId: string) {
    setReimbs(prev => prev.map(r => r.localId === localId
      ? { ...r, file: null, storagePath: null, receiptUrl: null, uploadError: null }
      : r
    ));
  }

  function updateReimb(localId: string, patch: Partial<ReimbItem>) {
    setReimbs(prev => prev.map(r => r.localId === localId ? { ...r, ...patch } : r));
  }

  function addReimb() { setReimbs(prev => [...prev, newReimb()]); }

  function removeReimb(localId: string) {
    setReimbs(prev => prev.filter(r => r.localId !== localId));
  }

  // ── Submit ─────────────────────────────────────────────────────────────────

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');

    const resolvedName = name === '__other__' ? '' : name;
    if (!resolvedName.trim()) { setFormError('Employee name is required.'); return; }
    if (!role) { setFormError('Please select your role.'); return; }
    if (!currentPeriod) { setFormError('No pay period selected.'); return; }

    if (needsReimb === 'yes') {
      for (const r of reimbs) {
        if (!r.amount || isNaN(Number(r.amount))) { setFormError('Enter a valid amount for each reimbursement.'); return; }
        if (!r.storagePath) { setFormError('Please upload a receipt for each reimbursement item.'); return; }
        if (r.uploading) { setFormError('Please wait for uploads to finish.'); return; }
      }
    }

    setSubmitting(true);
    try {
      const resolvedName = name === '__other__' ? '' : name;
      const payload = {
        employee_name: resolvedName.trim(),
        employee_role: role,
        pay_period_start: toISO(currentPeriod.start),
        pay_period_end: toISO(currentPeriod.end),
        events_count: parseInt(eventsCount, 10) || 0,
        events_description: eventsDesc.trim() || '',
        shop_hours_type: shopHours === 'none' ? 'none' : shopHoursMode,
        // The manual total column doubles as the day-by-day total for legacy
        // consumers (admin dashboard hours widget, KPIs). Full per-day rows
        // travel in shop_hours_breakdown.
        shop_hours_manual:
          shopHours === 'yes' && shopHoursMode === 'manual' ? parseFloat(shopHoursManual) || null
          : shopHours === 'yes' && shopHoursMode === 'days' ? Math.round(shopHoursDaysTotal * 100) / 100
          : null,
        shop_hours_note: shopHours === 'yes' && shopHoursMode === 'workforce' ? shopHoursNote.trim() : '',
        shop_hours_breakdown:
          shopHours === 'yes' && shopHoursMode === 'days'
            ? shopHoursDays
                .filter(d => d.date && d.start && d.end)
                .map(d => ({ date: d.date, start: d.start, end: d.end, hours: hoursBetween(d.start, d.end) }))
            : [],
        general_notes: generalNotes.trim() || '',
        reimbursements: needsReimb === 'yes'
          ? reimbs.map(r => ({
              amount: parseFloat(r.amount),
              description: r.description.trim(),
              receipt_url: r.receiptUrl!,
              receipt_storage_path: r.storagePath!,
            }))
          : [],
      };

      const res = await demoFetch('/api/payroll/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submission failed');

      router.push('/payroll/success');
    } catch (err) {
      setFormError((err as Error).message || 'Something went wrong. Please try again.');
      setSubmitting(false);
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)' }}>
      {/* Header */}
      <header
        className="sticky top-0 z-30 flex items-center gap-4 px-5 py-4"
        style={{
          background: 'var(--nav-bg)',
          borderBottom: '1px solid var(--nav-border)',
          backdropFilter: 'blur(16px)',
        }}
      >
        <Link href="/" className="flex items-center gap-1.5 transition-opacity hover:opacity-50">
          <ChevronLeft size={13} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
        </Link>
        <div className="w-px h-4" style={{ background: 'var(--border)' }} />
        <Logo size="sm" asLink={false} />
        <div style={{ flex: 1 }} />
        {isAdminName(user?.name) && (
          <Link
            href="/admin/payroll"
            className="transition-all hover:opacity-80"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '7px 12px',
              border: '1px solid var(--border)',
              borderRadius: 9,
              color: 'var(--text-muted)',
              fontFamily: 'var(--font-josefin)',
              fontSize: 10,
              letterSpacing: '0.18em',
              textTransform: 'uppercase',
              background: 'var(--surface)',
            }}
            title="Payroll admin dashboard"
          >
            <ShieldCheck size={12} strokeWidth={1.5} />
            Admin
          </Link>
        )}
      </header>

      {/* Page title */}
      <div className="px-6 pt-14 pb-12 text-center">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
          <div style={{ fontSize: '11px', letterSpacing: '0.42em', textTransform: 'uppercase', fontWeight: 400, color: 'var(--accent)', fontFamily: 'var(--font-josefin)', marginBottom: '16px', opacity: 0.85 }}>
            Demo Event Ops
          </div>
          <h1 style={{ fontSize: 'clamp(36px, 6vw, 54px)', fontWeight: 100, letterSpacing: '0.04em', color: '#ffffff', fontFamily: 'var(--font-josefin)', marginBottom: '14px', lineHeight: 1.1 }}>
            Payroll Submission
          </h1>
          <div style={{ width: '60px', height: '1px', background: 'rgba(196,154,42,0.4)', margin: '0 auto 16px' }} />
          {currentPeriod && (
            <p style={{ fontSize: '14px', fontWeight: 300, color: 'rgba(255,255,255,0.7)', fontFamily: 'var(--font-urbanist)', letterSpacing: '0.02em' }}>
              Due {formatDueDate(currentPeriod)}
            </p>
          )}
        </motion.div>
      </div>

      <form onSubmit={handleSubmit} className="page-enter-v5 px-6 pb-16 max-w-xl mx-auto">

        {/* ── Pay Period ── */}
        <motion.div style={CARD_STYLE} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.05 }}>
          <SectionLabel>Pay Period</SectionLabel>
          {periods.length > 0 ? (
            <div>
              <label style={LABEL_STYLE}>Select Period</label>
              <select
                value={periodIdx}
                onChange={e => setPeriodIdx(Number(e.target.value))}
                style={{ ...INPUT_STYLE, colorScheme: 'light dark', cursor: 'pointer' }}
                className="appearance-none"
              >
                {periods.map((p, i) => (
                  <option key={i} value={i}>
                    {formatPeriodLong(p)}{i === 0 ? ' (most recent)' : ''}
                  </option>
                ))}
              </select>
              {currentPeriod && (
                <p style={{ fontSize: '13px', fontWeight: 300, color: 'rgba(255,255,255,0.65)', fontFamily: 'var(--font-urbanist)', marginTop: '12px', letterSpacing: '0.01em' }}>
                  Submission due {formatDueDate(currentPeriod)}
                </p>
              )}
            </div>
          ) : (
            <div style={{ height: '44px', display: 'flex', alignItems: 'center' }}>
              <Loader2 size={14} className="animate-spin" style={{ color: 'var(--text-dim)' }} />
            </div>
          )}
        </motion.div>

        {/* ── Employee Info ── */}
        <motion.div style={CARD_STYLE} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.1 }}>
          <SectionLabel>Employee</SectionLabel>
          <div className="space-y-6">
            <div>
              <label style={LABEL_STYLE}>Name</label>
              <select
                value={name.startsWith('__other__') ? '__other__' : name}
                onChange={e => {
                  if (e.target.value === '__other__') setName('__other__');
                  else setName(e.target.value);
                }}
                style={{ ...INPUT_STYLE, colorScheme: 'light dark', cursor: 'pointer' }}
                className="appearance-none"
              >
                <option value="" disabled>Select your name</option>
                {TEAM_MEMBERS.map(n => (
                  <option key={n} value={n}>{n}</option>
                ))}
                <option value="__other__">Other...</option>
              </select>
              {(name === '__other__' || (name && !(TEAM_MEMBERS as readonly string[]).includes(name) && name !== '__other__')) && (
                <input
                  value={name === '__other__' ? '' : name}
                  onChange={e => setName(e.target.value)}
                  placeholder="Enter your name"
                  style={{ ...INPUT_STYLE, marginTop: '12px' }}
                  className="placeholder:opacity-40"
                  autoFocus
                />
              )}
            </div>
            <div>
              <label style={LABEL_STYLE}>Role</label>
              <select
                value={role}
                onChange={e => setRole(e.target.value)}
                style={{ ...INPUT_STYLE, colorScheme: 'light dark', cursor: 'pointer' }}
                className="appearance-none"
              >
                <option value="" disabled>Select your role</option>
                <option value="Lead Tech">Lead Tech</option>
                <option value="Assistant Tech / Other">Assistant Tech / Other</option>
              </select>
            </div>
          </div>
        </motion.div>

        {/* ── Events Worked ── */}
        <motion.div style={CARD_STYLE} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.15 }}>
          <SectionLabel>Events Worked</SectionLabel>
          <div className="space-y-6">
            <div>
              <label style={LABEL_STYLE}>Number of Events</label>
              <select
                value={eventsCount}
                onChange={e => setEventsCount(e.target.value)}
                style={{ ...INPUT_STYLE, colorScheme: 'light dark', cursor: 'pointer' }}
                className="appearance-none"
              >
                {Array.from({ length: 16 }, (_, i) => (
                  <option key={i} value={String(i)}>{i === 0 ? '0 — No events' : i}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={LABEL_STYLE}>Event Names / Description <span style={{ opacity: 0.4 }}>(optional)</span></label>
              <textarea
                value={eventsDesc}
                onChange={e => setEventsDesc(e.target.value)}
                placeholder="e.g. Martinez Wedding, Flores Quince"
                rows={2}
                style={{ ...INPUT_STYLE, resize: 'none' }}
                className="placeholder:opacity-40"
              />
            </div>
          </div>
        </motion.div>

        {/* ── Shop Hours ── */}
        <motion.div style={CARD_STYLE} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.2 }}>
          <SectionLabel>Shop Hours</SectionLabel>
          <label style={{ ...LABEL_STYLE, marginBottom: '10px' }}>Worked shop hours this period?</label>
          <div className="flex gap-2 mb-5">
            <Toggle active={shopHours === 'none'} onClick={() => setShopHours('none')}>No</Toggle>
            <Toggle active={shopHours === 'yes'} onClick={() => setShopHours('yes')}>Yes</Toggle>
          </div>

          <AnimatePresence>
            {shopHours === 'yes' && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <label style={{ ...LABEL_STYLE, marginBottom: '10px' }}>Hours tracking method</label>
                <div className="flex gap-2 mb-5 flex-wrap">
                  <Toggle active={shopHoursMode === 'workforce'} onClick={() => setShopHoursMode('workforce')}>
                    Workforce
                  </Toggle>
                  <Toggle active={shopHoursMode === 'days'} onClick={() => setShopHoursMode('days')}>
                    Day-by-Day
                  </Toggle>
                  <Toggle active={shopHoursMode === 'manual'} onClick={() => setShopHoursMode('manual')}>
                    Enter Total
                  </Toggle>
                </div>

                <AnimatePresence mode="wait">
                  {shopHoursMode === 'manual' ? (
                    <motion.div key="manual" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                      <label style={LABEL_STYLE}>Total Hours Worked</label>
                      <input
                        type="number"
                        min="0"
                        step="0.25"
                        value={shopHoursManual}
                        onChange={e => setShopHoursManual(e.target.value)}
                        placeholder="e.g. 12.5"
                        style={INPUT_STYLE}
                        className="placeholder:opacity-40"
                      />
                    </motion.div>
                  ) : shopHoursMode === 'days' ? (
                    <motion.div key="days" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                      <label style={LABEL_STYLE}>Days worked</label>
                      <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', fontFamily: 'var(--font-urbanist)', marginBottom: 12, lineHeight: 1.5 }}>
                        List each day you worked with start and end times. Total hours calculate automatically.
                      </p>

                      <div style={{ display: 'grid', gap: 10, marginBottom: 12 }}>
                        {shopHoursDays.map((day, i) => {
                          const dayHours = hoursBetween(day.start, day.end);
                          return (
                            <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,0.85fr) minmax(0,0.85fr) auto', gap: 8, alignItems: 'end' }}>
                              <div>
                                {i === 0 && <div style={{ ...LABEL_STYLE, marginBottom: 6, fontSize: 10 }}>Date</div>}
                                <input
                                  type="date"
                                  value={day.date}
                                  onChange={e => setShopHoursDays(prev => prev.map((d, j) => j === i ? { ...d, date: e.target.value } : d))}
                                  style={{ ...INPUT_STYLE, padding: '10px 12px', fontSize: 14 }}
                                />
                              </div>
                              <div>
                                {i === 0 && <div style={{ ...LABEL_STYLE, marginBottom: 6, fontSize: 10 }}>Start</div>}
                                <input
                                  type="time"
                                  value={day.start}
                                  onChange={e => setShopHoursDays(prev => prev.map((d, j) => j === i ? { ...d, start: e.target.value } : d))}
                                  style={{ ...INPUT_STYLE, padding: '10px 12px', fontSize: 14 }}
                                />
                              </div>
                              <div>
                                {i === 0 && <div style={{ ...LABEL_STYLE, marginBottom: 6, fontSize: 10 }}>End</div>}
                                <input
                                  type="time"
                                  value={day.end}
                                  onChange={e => setShopHoursDays(prev => prev.map((d, j) => j === i ? { ...d, end: e.target.value } : d))}
                                  style={{ ...INPUT_STYLE, padding: '10px 12px', fontSize: 14 }}
                                />
                              </div>
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, paddingBottom: 2 }}>
                                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.06em', minWidth: 42, textAlign: 'right', height: 20 }}>
                                  {dayHours > 0 ? `${dayHours}h` : ''}
                                </div>
                                {shopHoursDays.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => setShopHoursDays(prev => prev.filter((_, j) => j !== i))}
                                    aria-label="Remove day"
                                    style={{
                                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                      width: 30, height: 30, border: '1px solid rgba(255,255,255,0.12)',
                                      background: 'rgba(255,255,255,0.03)', color: 'rgba(255,255,255,0.6)',
                                      borderRadius: 8, cursor: 'pointer',
                                    }}
                                  >
                                    <X size={12} />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-between gap-3" style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          onClick={() => setShopHoursDays(prev => [...prev, { date: '', start: '', end: '' }])}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 6,
                            padding: '10px 14px',
                            border: '1px dashed rgba(196,154,42,0.4)',
                            background: 'rgba(196,154,42,0.06)',
                            color: 'rgba(196,154,42,0.95)',
                            fontFamily: 'var(--font-josefin)',
                            fontSize: 11,
                            letterSpacing: '0.18em',
                            textTransform: 'uppercase',
                            borderRadius: 8,
                            cursor: 'pointer',
                          }}
                        >
                          <Plus size={12} strokeWidth={1.5} />
                          Add Day
                        </button>
                        <div style={{
                          padding: '10px 14px',
                          background: 'rgba(255,255,255,0.04)',
                          border: '1px solid rgba(255,255,255,0.12)',
                          borderRadius: 8,
                          fontFamily: 'var(--font-josefin)',
                          fontSize: 12,
                          letterSpacing: '0.14em',
                          color: 'rgba(255,255,255,0.85)',
                          textTransform: 'uppercase',
                        }}>
                          Total: <span style={{ color: 'rgba(196,154,42,1)', fontWeight: 500 }}>{shopHoursDaysTotal.toFixed(2)}h</span>
                        </div>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div key="workforce" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                      <label style={LABEL_STYLE}>Note <span style={{ opacity: 0.4 }}>(optional)</span></label>
                      <input
                        value={shopHoursNote}
                        onChange={e => setShopHoursNote(e.target.value)}
                        placeholder="Any caveat or clarification"
                        style={INPUT_STYLE}
                        className="placeholder:opacity-40"
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* ── Reimbursements ── */}
        <motion.div style={CARD_STYLE} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.25 }}>
          <SectionLabel>Reimbursements</SectionLabel>
          <label style={{ ...LABEL_STYLE, marginBottom: '10px' }}>Need reimbursement for any purchases?</label>
          <div className="flex gap-2 mb-5">
            <Toggle active={needsReimb === 'no'} onClick={() => setNeedsReimb('no')}>No</Toggle>
            <Toggle active={needsReimb === 'yes'} onClick={() => setNeedsReimb('yes')}>Yes</Toggle>
          </div>

          <AnimatePresence>
            {needsReimb === 'yes' && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden space-y-4"
              >
                {reimbs.map((item, idx) => (
                  <ReimbursementItemUI
                    key={item.localId}
                    item={item}
                    index={idx}
                    showRemove={reimbs.length > 1}
                    fileRef={(el) => { fileRefs.current[item.localId] = el; }}
                    onAmountChange={v => updateReimb(item.localId, { amount: v })}
                    onDescriptionChange={v => updateReimb(item.localId, { description: v })}
                    onFileChange={file => uploadReceipt(item.localId, file)}
                    onRemoveFile={() => removeReceipt(item.localId)}
                    onRemoveItem={() => removeReimb(item.localId)}
                  />
                ))}

                <button
                  type="button"
                  onClick={addReimb}
                  className="flex items-center gap-2 text-[12px] tracking-[0.2em] uppercase font-light transition-opacity hover:opacity-60 mt-4"
                  style={{ color: 'rgba(196,154,42,0.85)', fontFamily: 'var(--font-josefin)' }}
                >
                  <Plus size={11} strokeWidth={1.5} />
                  Add Another Item
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* ── General Notes ── */}
        <motion.div style={CARD_STYLE} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.3 }}>
          <SectionLabel>Final Notes</SectionLabel>
          <label style={LABEL_STYLE}>Anything else? <span style={{ opacity: 0.4 }}>(optional)</span></label>
          <textarea
            value={generalNotes}
            onChange={e => setGeneralNotes(e.target.value)}
            placeholder="Any final comments or questions"
            rows={3}
            style={{ ...INPUT_STYLE, resize: 'none' }}
            className="placeholder:opacity-40"
          />
        </motion.div>

        {/* ── Submit ── */}
        <div style={{ paddingTop: '32px', paddingBottom: '48px' }}>
          {formError && (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              style={{ fontSize: '14px', color: '#ff6b6b', fontFamily: 'var(--font-urbanist)', marginBottom: '16px' }}
            >
              {formError}
            </motion.p>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="w-full py-4 text-[12px] tracking-[0.35em] uppercase font-light flex items-center justify-center gap-2 transition-all hover:brightness-110"
            style={{
              background: 'linear-gradient(135deg, rgba(196,154,42,0.18) 0%, rgba(196,154,42,0.08) 100%)',
              border: '1px solid rgba(196,154,42,0.4)',
              color: submitting ? 'rgba(255,255,255,0.5)' : '#ffffff',
              fontFamily: 'var(--font-josefin)',
              opacity: submitting ? 0.6 : 1,
              borderRadius: '12px',
              boxShadow: '0 4px 24px rgba(196,154,42,0.15), inset 0 1px 0 rgba(255,255,255,0.08)',
            }}
          >
            {submitting && <Loader2 size={12} className="animate-spin" />}
            {submitting ? 'Submitting' : 'Submit Payroll'}
          </button>
        </div>
      </form>
    </div>
  );
}

// ─── Reimbursement Item Component ─────────────────────────────────────────────

interface ReimbItemUIProps {
  item: ReimbItem;
  index: number;
  showRemove: boolean;
  fileRef: (el: HTMLInputElement | null) => void;
  onAmountChange: (v: string) => void;
  onDescriptionChange: (v: string) => void;
  onFileChange: (file: File) => void;
  onRemoveFile: () => void;
  onRemoveItem: () => void;
}

function ReimbursementItemUI({
  item, index, showRemove, fileRef,
  onAmountChange, onDescriptionChange, onFileChange, onRemoveFile, onRemoveItem,
}: ReimbItemUIProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fileRef(inputRef.current);
  });

  const INPUT_STYLE: React.CSSProperties = {
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.12)',
    color: 'rgba(255,255,255,0.95)',
    borderRadius: '10px',
    fontFamily: 'var(--font-urbanist)',
    fontWeight: 300,
    fontSize: '15px',
    padding: '10px 12px',
    outline: 'none',
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      style={{
        border: '1px solid rgba(255,255,255,0.1)',
        padding: '18px 18px',
        background: 'rgba(255,255,255,0.025)',
        borderRadius: '12px',
      }}
    >
      <div className="flex items-center justify-between mb-4">
        <span style={{ fontSize: '11px', letterSpacing: '0.28em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.75)', fontFamily: 'var(--font-josefin)', fontWeight: 400 }}>
          Item {index + 1}
        </span>
        {showRemove && (
          <button type="button" onClick={onRemoveItem} className="transition-opacity hover:opacity-60">
            <X size={12} style={{ color: 'rgba(255,100,100,0.5)' }} />
          </button>
        )}
      </div>

      <div className="space-y-4">
        {/* Amount */}
        <div className="flex items-center gap-2">
          <span style={{ color: 'rgba(196,154,42,0.85)', fontSize: '16px', fontFamily: 'var(--font-urbanist)', fontWeight: 400 }}>$</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={item.amount}
            onChange={e => onAmountChange(e.target.value)}
            placeholder="0.00"
            style={{ ...INPUT_STYLE, flex: 1 }}
            className="placeholder:opacity-40"
          />
        </div>

        {/* Description */}
        <input
          value={item.description}
          onChange={e => onDescriptionChange(e.target.value)}
          placeholder="Description (optional)"
          style={{ ...INPUT_STYLE, width: '100%' }}
          className="placeholder:opacity-40"
        />

        {/* Receipt */}
        <div>
          {item.storagePath ? (
            <div className="flex items-center gap-3">
              <div
                className="flex-1 flex items-center gap-2 py-2.5 px-3"
                style={{ border: '1px solid rgba(120,200,120,0.3)', background: 'rgba(120,200,120,0.06)', borderRadius: '10px' }}
              >
                <div className="w-1.5 h-1.5 rounded-full" style={{ background: 'rgba(120,200,120,0.9)', flexShrink: 0 }} />
                <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.85)', fontFamily: 'var(--font-urbanist)', fontWeight: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.file?.name ?? 'Receipt uploaded'}
                </span>
              </div>
              <button type="button" onClick={onRemoveFile} className="transition-opacity hover:opacity-60 flex-shrink-0">
                <X size={12} style={{ color: 'rgba(255,100,100,0.5)' }} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={item.uploading}
              className="flex items-center gap-2 py-3 px-3 text-[12px] tracking-[0.2em] uppercase transition-all hover:border-white/25"
              style={{
                border: '1px solid rgba(255,255,255,0.15)',
                color: 'rgba(255,255,255,0.8)',
                background: 'rgba(255,255,255,0.025)',
                fontFamily: 'var(--font-josefin)',
                width: '100%',
                justifyContent: 'center',
                borderRadius: '10px',
                fontWeight: 400,
              }}
            >
              {item.uploading
                ? <><Loader2 size={11} className="animate-spin" /> Uploading</>
                : <><Upload size={11} strokeWidth={1.5} /> Upload Receipt</>
              }
            </button>
          )}
          {item.uploadError && (
            <p style={{ fontSize: '13px', color: '#ff6b6b', marginTop: '6px', fontFamily: 'var(--font-urbanist)' }}>
              {item.uploadError}
            </p>
          )}
          <input
            ref={inputRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={e => { const f = e.target.files?.[0]; if (f) onFileChange(f); }}
          />
        </div>
      </div>
    </motion.div>
  );
}

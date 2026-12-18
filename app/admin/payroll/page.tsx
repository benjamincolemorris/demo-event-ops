'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Loader2, ChevronRight, LogOut, Trash2, Users, Clock, DollarSign, AlertCircle, Check, X, ExternalLink, BarChart2, Download, Receipt, FileText } from 'lucide-react';
import Link from 'next/link';
import Logo from '@/components/Logo';
import AdminGate from '@/components/AdminGate';
import { useAuth } from '@/lib/authContext';
import { supabase } from '@/lib/supabase';
import { notifyError, notifySuccess } from '@/lib/toastContext';
import { getRecentPayPeriods, formatPeriodShort, toISO } from '@/lib/payPeriod';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  AreaChart, Area,
} from 'recharts';
import { TEAM } from '@/lib/team';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Submission {
  id: string;
  employee_name: string;
  employee_role: string;
  pay_period_start: string;
  pay_period_end: string;
  events_count: number;
  shop_hours_type: string;
  shop_hours_manual: number | null;
  status: string;
  submitted_at: string;
  general_notes: string | null;
  review_note: string | null;
}

interface Reimbursement {
  id: string;
  submission_id: string;
  amount: number;
  description: string | null;
  receipt_url: string;
}

const STATUS_LABELS: Record<string, string> = {
  submitted: 'Pending',
  reviewed: 'Reviewed',
  needs_followup: 'Follow-up',
};

const STATUS_COLORS: Record<string, string> = {
  submitted: 'rgba(120,180,220,0.8)',
  reviewed: 'rgba(34,197,94,0.8)',
  needs_followup: 'rgba(251,146,60,0.8)',
};

const STATUS_ORDER: Record<string, number> = {
  needs_followup: 0,
  submitted: 1,
  reviewed: 2,
};

const EXPECTED_SUBMITTERS = TEAM.filter(t => !t.admin).map(t => t.first);

// ─── Stat Card (glass) ────────────────────────────────────────────────────────

function StatCard({ label, value, icon: Icon, color = '#ffffff', sub, accent }: {
  label: string; value: string | number; icon: React.ElementType; color?: string; sub?: string; accent?: string;
}) {
  return (
    <div
      style={{
        flex: 1,
        minWidth: 220,
        position: 'relative',
        borderRadius: '16px',
        background: 'rgba(255,255,255,0.03)',
        backdropFilter: 'blur(40px) saturate(180%)',
        WebkitBackdropFilter: 'blur(40px) saturate(180%)',
        border: '1px solid rgba(255,255,255,0.08)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06), 0 4px 24px rgba(0,0,0,0.25)',
        padding: '22px 24px',
        overflow: 'hidden',
      }}
    >
      {/* Subtle accent glow in corner */}
      {accent && (
        <div aria-hidden style={{
          position: 'absolute', top: -40, right: -40, width: 140, height: 140, borderRadius: '50%',
          background: `radial-gradient(circle, ${accent} 0%, transparent 70%)`,
          opacity: 0.35, pointerEvents: 'none',
        }} />
      )}
      <div className="flex items-start justify-between gap-3" style={{ position: 'relative' }}>
        <div className="min-w-0">
          <div style={{ fontSize: '10px', letterSpacing: '0.32em', textTransform: 'uppercase', fontWeight: 400, color: 'rgba(255,255,255,0.55)', fontFamily: 'var(--font-josefin)', marginBottom: '14px' }}>
            {label}
          </div>
          <div style={{ fontSize: '40px', fontWeight: 100, color, fontFamily: 'var(--font-josefin)', lineHeight: 1, letterSpacing: '0.01em' }}>
            {value}
          </div>
          {sub && (
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.5)', fontFamily: 'var(--font-urbanist)', fontWeight: 300, marginTop: '8px', letterSpacing: '0.02em' }}>
              {sub}
            </div>
          )}
        </div>
        <div style={{
          width: 38, height: 38, borderRadius: '10px',
          background: accent ? `${accent}` : 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(255,255,255,0.08)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
        }}>
          <Icon size={16} strokeWidth={1.5} style={{ color: color === '#ffffff' ? 'rgba(255,255,255,0.7)' : color, opacity: 0.95 }} />
        </div>
      </div>
    </div>
  );
}

// ─── Who Hasn't Submitted ─────────────────────────────────────────────────────

function SubmissionStatus({ submissions }: { submissions: Submission[] }) {
  const latestStart = submissions.length > 0
    ? submissions.reduce((latest, s) => s.pay_period_start > latest ? s.pay_period_start : latest, submissions[0].pay_period_start)
    : null;

  const currentSubs = latestStart ? submissions.filter(s => s.pay_period_start === latestStart) : [];

  function nameMatches(submitted: string, expected: string): boolean {
    const s = submitted.toLowerCase().trim();
    const e = expected.toLowerCase().replace(/\s*\(.*\)/, '').trim();
    return s === expected.toLowerCase().trim() || s === e || s.includes(e) || e.includes(s.split(' ')[0]);
  }

  if (!latestStart) return null;

  const periodLabel = new Date(latestStart + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const submittedCount = EXPECTED_SUBMITTERS.filter(name => currentSubs.some(s => nameMatches(s.employee_name, name))).length;

  const pct = Math.round((submittedCount / EXPECTED_SUBMITTERS.length) * 100);
  const isComplete = submittedCount === EXPECTED_SUBMITTERS.length;

  return (
    <div
      style={{
        marginBottom: '24px',
        position: 'relative',
        borderRadius: '16px',
        background: 'rgba(255,255,255,0.03)',
        backdropFilter: 'blur(40px) saturate(180%)',
        WebkitBackdropFilter: 'blur(40px) saturate(180%)',
        border: '1px solid rgba(255,255,255,0.08)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06), 0 4px 24px rgba(0,0,0,0.25)',
        padding: '24px 26px',
        overflow: 'hidden',
      }}
    >
      <div className="flex items-center justify-between mb-2 gap-4 flex-wrap">
        <div>
          <div style={{ fontSize: '10px', letterSpacing: '0.32em', textTransform: 'uppercase', fontWeight: 400, color: 'var(--accent)', fontFamily: 'var(--font-josefin)', marginBottom: '6px', opacity: 0.85 }}>
            Current Pay Period
          </div>
          <div style={{ fontSize: '20px', fontWeight: 200, color: '#ffffff', fontFamily: 'var(--font-josefin)', letterSpacing: '0.02em' }}>
            Period of {periodLabel}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '32px', fontWeight: 100, color: isComplete ? 'rgba(120,200,140,0.95)' : 'rgba(255,255,255,0.95)', fontFamily: 'var(--font-josefin)', lineHeight: 1 }}>
            {submittedCount}<span style={{ fontSize: '20px', color: 'rgba(255,255,255,0.4)' }}> / {EXPECTED_SUBMITTERS.length}</span>
          </div>
          <div style={{ fontSize: '10px', letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.5)', fontFamily: 'var(--font-josefin)', marginTop: '4px' }}>
            Submitted
          </div>
        </div>
      </div>

      {/* Progress bar */}
      <div style={{
        width: '100%', height: '4px', borderRadius: '2px',
        background: 'rgba(255,255,255,0.05)',
        overflow: 'hidden',
        marginTop: '14px', marginBottom: '20px',
        position: 'relative',
      }}>
        <div style={{
          height: '100%',
          width: `${pct}%`,
          background: isComplete
            ? 'linear-gradient(90deg, rgba(120,200,140,0.7) 0%, rgba(120,200,140,1) 100%)'
            : 'linear-gradient(90deg, rgba(196,154,42,0.6) 0%, rgba(245,215,120,0.95) 100%)',
          boxShadow: isComplete ? '0 0 16px rgba(120,200,140,0.5)' : '0 0 16px rgba(196,154,42,0.4)',
          transition: 'width 0.6s cubic-bezier(0.16,1,0.3,1)',
        }} />
      </div>

      <div className="flex flex-wrap gap-2">
        {EXPECTED_SUBMITTERS.map(name => {
          const submitted = currentSubs.some(s => nameMatches(s.employee_name, name));
          return (
            <div key={name} style={{
              display: 'inline-flex', alignItems: 'center', gap: '8px',
              padding: '8px 14px',
              borderRadius: '8px',
              background: submitted ? 'rgba(120,200,140,0.08)' : 'rgba(255,100,100,0.05)',
              border: `1px solid ${submitted ? 'rgba(120,200,140,0.25)' : 'rgba(255,100,100,0.18)'}`,
            }}>
              <div style={{
                width: 16, height: 16, borderRadius: '50%',
                background: submitted ? 'rgba(120,200,140,0.18)' : 'rgba(255,100,100,0.12)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              }}>
                {submitted
                  ? <Check size={9} strokeWidth={3} style={{ color: 'rgba(120,200,140,0.95)' }} />
                  : <X size={9} strokeWidth={3} style={{ color: 'rgba(255,140,130,0.85)' }} />
                }
              </div>
              <span style={{ fontSize: '12px', fontWeight: 400, color: submitted ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.55)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.04em' }}>
                {name.split(' ')[0]}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Role Pie Chart (SVG) ────────────────────────────────────────────────────

function RolePieChart({ submissions }: { submissions: Submission[] }) {
  const roles: Record<string, number> = {};
  submissions.forEach(s => { roles[s.employee_role] = (roles[s.employee_role] || 0) + 1; });

  const entries = Object.entries(roles).sort((a, b) => b[1] - a[1]);
  const total = submissions.length;
  if (total === 0) return null;

  const COLORS = ['rgba(196,154,42,0.9)', 'rgba(96,165,250,0.9)', 'rgba(34,197,94,0.9)', 'rgba(251,146,60,0.9)', 'rgba(168,85,247,0.9)'];

  let cumulativeAngle = -Math.PI / 2;
  const slices = entries.map(([role, count], i) => {
    const fraction = count / total;
    const startAngle = cumulativeAngle;
    const endAngle = cumulativeAngle + fraction * 2 * Math.PI;
    cumulativeAngle = endAngle;

    const r = 60;
    const x1 = 75 + r * Math.cos(startAngle);
    const y1 = 75 + r * Math.sin(startAngle);
    const x2 = 75 + r * Math.cos(endAngle);
    const y2 = 75 + r * Math.sin(endAngle);
    const largeArc = fraction > 0.5 ? 1 : 0;

    return {
      role, count, fraction,
      path: `M75,75 L${x1},${y1} A${r},${r},0,${largeArc},1,${x2},${y2} Z`,
      color: COLORS[i % COLORS.length],
    };
  });

  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--border)', padding: '20px', borderRadius: '8px' }}>
      <div style={{ fontSize: '12px', letterSpacing: '0.3em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', marginBottom: '16px' }}>
        Role Breakdown
      </div>
      <div className="flex items-center gap-6 flex-wrap">
        <svg width="150" height="150" viewBox="0 0 150 150">
          {slices.map(s => (
            <path key={s.role} d={s.path} fill={s.color} opacity={0.85} />
          ))}
          <circle cx="75" cy="75" r="28" fill="var(--card)" />
          <text x="75" y="70" textAnchor="middle" fill="currentColor" fontSize="9" fontFamily="var(--font-josefin)" style={{ color: 'var(--text-secondary)' }}>{total}</text>
          <text x="75" y="83" textAnchor="middle" fill="currentColor" fontSize="7" fontFamily="var(--font-josefin)" style={{ color: 'var(--text-dim)' }}>TOTAL</text>
        </svg>
        <div className="space-y-2">
          {slices.map(s => (
            <div key={s.role} className="flex items-center gap-2">
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: s.color, flexShrink: 0 }} />
              <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', fontWeight: 200 }}>
                {s.role.split('/')[0].trim()} · {s.count} ({Math.round(s.fraction * 100)}%)
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Analytics dashboard (charts) ─────────────────────────────────────────────

const CARD_STYLE: React.CSSProperties = {
  borderRadius: '16px',
  background: 'rgba(255,255,255,0.03)',
  backdropFilter: 'blur(40px) saturate(180%)',
  WebkitBackdropFilter: 'blur(40px) saturate(180%)',
  border: '1px solid rgba(255,255,255,0.08)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06), 0 4px 24px rgba(0,0,0,0.25)',
  padding: '20px 18px',
  overflow: 'hidden',
  position: 'relative',
  minWidth: 0, // allow flex/grid children to shrink below their content width
};

const CHART_LABEL: React.CSSProperties = {
  fontSize: '10px',
  letterSpacing: '0.32em',
  textTransform: 'uppercase',
  fontWeight: 400,
  color: 'var(--accent)',
  fontFamily: 'var(--font-josefin)',
  opacity: 0.85,
  marginBottom: '14px',
};

function formatPeriodLabel(iso: string): string {
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function AnalyticsSection({ submissions, reimbursements }: { submissions: Submission[]; reimbursements: Reimbursement[] }) {
  // ── Events-per-person (per period) ──
  const { eventsPerPersonData, personKeys } = useMemo(() => {
    const byPeriod = new Map<string, Record<string, number>>();
    for (const s of submissions) {
      if (!byPeriod.has(s.pay_period_start)) byPeriod.set(s.pay_period_start, {});
      const bucket = byPeriod.get(s.pay_period_start)!;
      const name = s.employee_name.split(/\s|\(/)[0]; // first name / nickname
      bucket[name] = (bucket[name] ?? 0) + s.events_count;
    }
    const periods = [...byPeriod.keys()].sort();
    const allPeople = new Set<string>();
    for (const bucket of byPeriod.values()) for (const p of Object.keys(bucket)) allPeople.add(p);
    const peopleArr = [...allPeople].sort();
    const data = periods.map(period => {
      const row: Record<string, string | number> = { period: formatPeriodLabel(period) };
      for (const p of peopleArr) row[p] = byPeriod.get(period)![p] ?? 0;
      return row;
    });
    return { eventsPerPersonData: data, personKeys: peopleArr };
  }, [submissions]);

  // ── Per-person totals (events + shop hours + reimbursements) ──
  const perPerson = useMemo(() => {
    const map = new Map<string, { name: string; events: number; shopHours: number; reimb: number; submissions: number }>();
    for (const s of submissions) {
      const key = s.employee_name;
      if (!map.has(key)) map.set(key, { name: key, events: 0, shopHours: 0, reimb: 0, submissions: 0 });
      const row = map.get(key)!;
      row.events += s.events_count;
      row.submissions += 1;
      if (s.shop_hours_type === 'manual' && s.shop_hours_manual != null) row.shopHours += Number(s.shop_hours_manual);
      for (const r of reimbursements) {
        if (r.submission_id === s.id) row.reimb += Number(r.amount);
      }
    }
    return [...map.values()].sort((a, b) => b.events - a.events);
  }, [submissions, reimbursements]);

  // ── Reimbursements by period (stacked area) ──
  const reimbTimeline = useMemo(() => {
    const byPeriod = new Map<string, number>();
    for (const r of reimbursements) {
      const sub = submissions.find(s => s.id === r.submission_id);
      if (!sub) continue;
      byPeriod.set(sub.pay_period_start, (byPeriod.get(sub.pay_period_start) ?? 0) + Number(r.amount));
    }
    return [...byPeriod.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([period, amount]) => ({ period: formatPeriodLabel(period), amount: Number(amount.toFixed(2)) }));
  }, [submissions, reimbursements]);

  // Consistent palette (sorted for visual harmony)
  const PERSON_COLORS = [
    '#c49a2a', '#60a5fa', '#34d399', '#fb923c', '#a78bfa',
    '#f472b6', '#eab308', '#22d3ee', '#fca5a5', '#86efac',
    '#c084fc', '#fde047',
  ];

  const axisStyle = { fontSize: 10, fontFamily: 'var(--font-josefin)', fill: 'rgba(255,255,255,0.45)', letterSpacing: '0.1em' };
  const gridColor = 'rgba(255,255,255,0.06)';
  const tooltipStyle = {
    background: 'rgba(15,15,15,0.95)',
    border: '1px solid rgba(255,255,255,0.12)',
    borderRadius: '10px',
    fontFamily: 'var(--font-urbanist)',
    fontSize: '12px',
    color: '#ffffff',
    padding: '8px 12px',
    backdropFilter: 'blur(20px)',
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="mb-8"
    >
      <div className="mb-6">
        <div style={{ fontSize: '10px', letterSpacing: '0.32em', textTransform: 'uppercase', fontWeight: 400, color: 'var(--accent)', fontFamily: 'var(--font-josefin)', marginBottom: '6px', opacity: 0.85 }}>
          Insights
        </div>
        <h2 style={{ fontSize: '24px', fontWeight: 200, letterSpacing: '0.02em', color: '#ffffff', fontFamily: 'var(--font-josefin)', lineHeight: 1 }}>
          Analytics
        </h2>
      </div>

      {/* Grid of charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

        {/* Chart 1: Events worked per person per period (stacked bar) */}
        {eventsPerPersonData.length > 0 && (
          <div style={{ ...CARD_STYLE, gridColumn: 'span 2 / span 2' }} className="lg:col-span-2">
            <div className="flex items-center justify-between mb-2">
              <div style={CHART_LABEL}>Events Worked · By Person · Per Period</div>
              <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.45)', fontFamily: 'var(--font-urbanist)' }}>
                {personKeys.length} team member{personKeys.length === 1 ? '' : 's'}
              </div>
            </div>
            <div style={{ width: '100%', height: 280 }}>
              <ResponsiveContainer>
                <BarChart data={eventsPerPersonData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="2 4" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="period" tick={axisStyle} tickLine={false} axisLine={{ stroke: gridColor }} />
                  <YAxis tick={axisStyle} tickLine={false} axisLine={{ stroke: gridColor }} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
                  {personKeys.map((name, i) => (
                    <Bar key={name} dataKey={name} stackId="events" fill={PERSON_COLORS[i % PERSON_COLORS.length]} radius={i === personKeys.length - 1 ? [6, 6, 0, 0] : 0} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
            {/* Legend */}
            <div className="flex flex-wrap gap-3 mt-3">
              {personKeys.map((name, i) => (
                <div key={name} className="flex items-center gap-1.5">
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: PERSON_COLORS[i % PERSON_COLORS.length] }} />
                  <span style={{ fontSize: '10px', letterSpacing: '0.14em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.6)', fontFamily: 'var(--font-josefin)' }}>
                    {name}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Chart 2: Per-person totals table */}
        <div style={{ ...CARD_STYLE, minWidth: 0 }}>
          <div style={CHART_LABEL}>Team Stats</div>
          <div className="space-y-4">
            {perPerson.map((p, i) => {
              const max = perPerson[0]?.events ?? 1;
              const pct = max > 0 ? (p.events / max) * 100 : 0;
              const color = PERSON_COLORS[i % PERSON_COLORS.length];
              const metaParts: string[] = [
                `${p.events} event${p.events === 1 ? '' : 's'}`,
              ];
              if (p.shopHours > 0) metaParts.push(`${p.shopHours}h shop`);
              if (p.reimb > 0)     metaParts.push(`$${p.reimb.toFixed(0)}`);
              return (
                <div key={p.name} style={{ minWidth: 0 }}>
                  {/* Name + count row — name truncates, count stays pinned right */}
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '6px', minWidth: 0 }}>
                    <span
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontSize: '13px',
                        fontWeight: 500,
                        color: 'rgba(255,255,255,0.96)',
                        fontFamily: 'var(--font-josefin)',
                        letterSpacing: '0.02em',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={p.name}
                    >
                      {p.name}
                    </span>
                    <span
                      className="tnum"
                      style={{
                        flexShrink: 0,
                        fontSize: '11px',
                        fontWeight: 500,
                        color,
                        fontFamily: 'var(--font-josefin)',
                        letterSpacing: '0.04em',
                        opacity: 0.95,
                      }}
                    >
                      {p.events}
                    </span>
                  </div>
                  {/* Progress bar */}
                  <div style={{ height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.05)', overflow: 'hidden', marginBottom: '6px' }}>
                    <div style={{
                      height: '100%',
                      width: `${pct}%`,
                      background: `linear-gradient(90deg, ${color}66 0%, ${color} 100%)`,
                      boxShadow: `0 0 10px ${color}55`,
                      transition: 'width 0.6s cubic-bezier(0.16,1,0.3,1)',
                      borderRadius: 2,
                    }} />
                  </div>
                  {/* Meta line — separate row so it never fights the name for space */}
                  <div
                    style={{
                      fontSize: '10.5px',
                      color: 'rgba(255,255,255,0.50)',
                      fontFamily: 'var(--font-urbanist)',
                      fontWeight: 300,
                      letterSpacing: '0.02em',
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '6px 10px',
                    }}
                  >
                    {metaParts.map((part, idx) => (
                      <span key={idx} style={{ whiteSpace: 'nowrap' }}>{part}</span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Chart 3: Reimbursements over time (area) */}
        {reimbTimeline.length > 0 ? (
          <div style={CARD_STYLE}>
            <div style={CHART_LABEL}>Reimbursements Over Time</div>
            <div style={{ width: '100%', height: 240 }}>
              <ResponsiveContainer>
                <AreaChart data={reimbTimeline} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="reimbGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%"   stopColor="#c49a2a" stopOpacity={0.55} />
                      <stop offset="100%" stopColor="#c49a2a" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="2 4" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="period" tick={axisStyle} tickLine={false} axisLine={{ stroke: gridColor }} />
                  <YAxis tick={axisStyle} tickLine={false} axisLine={{ stroke: gridColor }} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ stroke: 'rgba(196,154,42,0.4)', strokeDasharray: '2 4' }} formatter={(v: unknown) => [`$${Number(v).toFixed(2)}`, 'Amount']} />
                  <Area type="monotone" dataKey="amount" stroke="#c49a2a" strokeWidth={2} fill="url(#reimbGradient)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        ) : (
          <div style={CARD_STYLE}>
            <div style={CHART_LABEL}>Reimbursements Over Time</div>
            <div style={{ padding: '48px 0', textAlign: 'center', color: 'rgba(255,255,255,0.35)', fontFamily: 'var(--font-urbanist)', fontSize: '13px' }}>
              No reimbursements yet.
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
}

// ─── Reimbursement Receipts Gallery ───────────────────────────────────────────

type ReceiptRow = { r: Reimbursement; sub: Submission | undefined };

function ReceiptsGallery({ submissions, reimbursements }: { submissions: Submission[]; reimbursements: Reimbursement[] }) {
  const [groupBy, setGroupBy] = useState<'person' | 'date'>('date');

  const rows: ReceiptRow[] = useMemo(() =>
    reimbursements
      .map(r => ({ r, sub: submissions.find(s => s.id === r.submission_id) }))
      .sort((a, b) => {
        // Sort by submission date desc
        const da = a.sub?.submitted_at ?? '';
        const db = b.sub?.submitted_at ?? '';
        return db.localeCompare(da);
      })
  , [submissions, reimbursements]);

  // Group structure
  const groups = useMemo(() => {
    if (groupBy === 'person') {
      const m = new Map<string, ReceiptRow[]>();
      for (const row of rows) {
        const name = row.sub?.employee_name ?? 'Unknown';
        if (!m.has(name)) m.set(name, []);
        m.get(name)!.push(row);
      }
      return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    } else {
      const m = new Map<string, ReceiptRow[]>();
      for (const row of rows) {
        const sub = row.sub;
        const key = sub ? `${sub.pay_period_start}_${sub.pay_period_end}` : 'unknown';
        if (!m.has(key)) m.set(key, []);
        m.get(key)!.push(row);
      }
      return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    }
  }, [rows, groupBy]);

  const totalAmount = reimbursements.reduce((s, r) => s + Number(r.amount), 0);

  function formatPeriodKey(key: string): string {
    if (key === 'unknown') return 'Unknown period';
    const [start, end] = key.split('_');
    const s = new Date(start + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const e = new Date(end + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    return `${s} – ${e}`;
  }

  function isImage(url: string): boolean {
    return url.startsWith('data:image/') || /\.(png|jpe?g|webp|gif|heic)(\?|$)/i.test(url);
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="mb-12"
    >
      <div className="flex items-end justify-between mb-6 gap-4 flex-wrap">
        <div>
          <div style={{ fontSize: '10px', letterSpacing: '0.32em', textTransform: 'uppercase', fontWeight: 400, color: 'var(--accent)', fontFamily: 'var(--font-josefin)', marginBottom: '6px', opacity: 0.85 }}>
            Expenses
          </div>
          <h2 style={{ fontSize: '24px', fontWeight: 200, letterSpacing: '0.02em', color: '#ffffff', fontFamily: 'var(--font-josefin)', lineHeight: 1 }}>
            Reimbursement Receipts
          </h2>
          <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)', fontFamily: 'var(--font-urbanist)', marginTop: '6px' }}>
            {reimbursements.length} receipt{reimbursements.length === 1 ? '' : 's'} · <span style={{ color: 'rgba(196,154,42,0.95)' }}>${totalAmount.toFixed(2)}</span> total
          </div>
        </div>
        <div className="flex" style={{ border: '1px solid rgba(255,255,255,0.12)', borderRadius: '10px', overflow: 'hidden' }}>
          {(['date', 'person'] as const).map(g => (
            <button
              key={g}
              onClick={() => setGroupBy(g)}
              className="px-3.5 py-2 text-[10px] tracking-[0.22em] uppercase font-light transition-colors"
              style={{
                background: groupBy === g ? 'rgba(196,154,42,0.15)' : 'transparent',
                color: groupBy === g ? 'rgba(196,154,42,0.95)' : 'rgba(255,255,255,0.55)',
                fontFamily: 'var(--font-josefin)',
              }}
            >
              By {g}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-6">
        {groups.map(([key, items]) => {
          const groupTotal = items.reduce((s, row) => s + Number(row.r.amount), 0);
          return (
            <div key={key}>
              <div className="flex items-center gap-3 mb-3">
                <div style={{ fontSize: '12px', fontWeight: 400, color: 'rgba(255,255,255,0.85)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.04em' }}>
                  {groupBy === 'person' ? key : formatPeriodKey(key)}
                </div>
                <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.06)' }} />
                <div style={{ fontSize: '11px', color: 'rgba(196,154,42,0.85)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.04em' }}>
                  ${groupTotal.toFixed(2)} · {items.length}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {items.map(({ r, sub }) => {
                  const hasImage = r.receipt_url && isImage(r.receipt_url);
                  return (
                    <a
                      key={r.id}
                      href={r.receipt_url || '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block transition-all hover:brightness-110"
                      style={{
                        borderRadius: '14px',
                        background: 'rgba(255,255,255,0.03)',
                        backdropFilter: 'blur(40px) saturate(180%)',
                        WebkitBackdropFilter: 'blur(40px) saturate(180%)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06), 0 4px 20px rgba(0,0,0,0.2)',
                        overflow: 'hidden',
                      }}
                    >
                      {/* Receipt thumbnail */}
                      <div style={{
                        aspectRatio: '4 / 3',
                        background: hasImage ? '#0a0a0a' : 'rgba(255,255,255,0.02)',
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderBottom: '1px solid rgba(255,255,255,0.05)',
                      }}>
                        {hasImage ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={r.receipt_url}
                            alt={r.description ?? 'Receipt'}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <FileText size={32} strokeWidth={1} style={{ color: 'rgba(255,255,255,0.3)' }} />
                        )}
                        {/* Amount badge */}
                        <div style={{
                          position: 'absolute',
                          top: 10, right: 10,
                          padding: '5px 10px',
                          borderRadius: '8px',
                          background: 'rgba(10,10,10,0.85)',
                          border: '1px solid rgba(196,154,42,0.4)',
                          backdropFilter: 'blur(12px)',
                          fontSize: '12px',
                          fontWeight: 400,
                          color: 'rgba(245,215,120,0.98)',
                          fontFamily: 'var(--font-josefin)',
                          letterSpacing: '0.02em',
                        }}>
                          ${Number(r.amount).toFixed(2)}
                        </div>
                      </div>
                      {/* Meta */}
                      <div style={{ padding: '12px 14px' }}>
                        <div style={{ fontSize: '13px', fontWeight: 400, color: 'rgba(255,255,255,0.92)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.02em', marginBottom: '2px' }}>
                          {sub?.employee_name ?? '—'}
                        </div>
                        <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.5)', fontFamily: 'var(--font-urbanist)', fontWeight: 300 }}>
                          {r.description || 'Expense'}
                        </div>
                        {sub?.submitted_at && (
                          <div style={{ fontSize: '10px', color: 'rgba(255,255,255,0.35)', fontFamily: 'var(--font-urbanist)', fontWeight: 300, marginTop: '6px', letterSpacing: '0.02em' }}>
                            {new Date(sub.submitted_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                          </div>
                        )}
                      </div>
                    </a>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </motion.div>
  );
}

// ─── Delete confirm ────────────────────────────────────────────────────────────

function DeleteConfirm({ sub, onConfirm, onCancel, isDeleting }: {
  sub: Submission; onConfirm: () => void; onCancel: () => void; isDeleting: boolean;
}) {
  return (
    <motion.div className="fixed inset-0 z-50 flex items-center justify-center px-6"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="absolute inset-0" style={{ background: 'var(--modal-bg)', backdropFilter: 'blur(8px)' }} onClick={onCancel} />
      <motion.div className="relative w-full max-w-xs p-8"
        style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
        initial={{ scale: 0.97, y: 6 }} animate={{ scale: 1, y: 0 }}
        transition={{ type: 'spring', damping: 28, stiffness: 300 }}>
        <h3 className="text-base font-light tracking-[0.08em] mb-2" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)' }}>
          Delete Submission?
        </h3>
        <p className="text-xs font-light mb-4" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', fontWeight: 200 }}>
          &quot;{sub.employee_name}&quot; · Permanently removes submission and all reimbursements.
        </p>
        <div className="h-px mb-5" style={{ background: 'var(--border-subtle)' }} />
        <div className="flex gap-3">
          <button onClick={onCancel} className="flex-1 py-2.5 text-[12px] tracking-[0.25em] uppercase font-light"
            style={{ border: '1px solid var(--border)', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', borderRadius: '6px' }}>
            Cancel
          </button>
          <button onClick={onConfirm} disabled={isDeleting}
            className="flex-1 py-2.5 text-[12px] tracking-[0.25em] uppercase font-light flex items-center justify-center gap-1.5"
            style={{ border: '1px solid rgba(255,100,100,0.3)', color: 'rgba(255,110,110,0.8)', fontFamily: 'var(--font-josefin)', borderRadius: '6px' }}>
            {isDeleting && <Loader2 size={10} className="animate-spin" />}
            {isDeleting ? 'Deleting' : 'Delete'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}


// ─── Report Generator ─────────────────────────────────────────────────────────

function ReportModal({ submissions, reimbursements, onClose }: {
  submissions: Submission[];
  reimbursements: Reimbursement[];
  onClose: () => void;
}) {
  const [period, setPeriod] = useState<'current' | '30' | '90' | 'all'>('current');

  const latestStart = submissions.length > 0
    ? submissions.reduce((l, s) => s.pay_period_start > l ? s.pay_period_start : l, submissions[0].pay_period_start)
    : null;

  const now = new Date();
  const filtered = submissions.filter(s => {
    if (period === 'current') return s.pay_period_start === latestStart;
    if (period === '30') return new Date(s.submitted_at) >= new Date(now.getTime() - 30 * 86400000);
    if (period === '90') return new Date(s.submitted_at) >= new Date(now.getTime() - 90 * 86400000);
    return true;
  });

  const totalReimb = reimbursements
    .filter(r => filtered.some(s => s.id === r.submission_id))
    .reduce((sum, r) => sum + Number(r.amount), 0);

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      style={{ pointerEvents: 'auto' }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
    >
      <div className="absolute inset-0" style={{ background: 'rgba(4,6,8,0.78)', backdropFilter: 'blur(24px) saturate(180%)', WebkitBackdropFilter: 'blur(24px) saturate(180%)' }} onClick={onClose} />
      <motion.div
        className="relative w-full sm:max-w-2xl"
        style={{
          background: 'linear-gradient(180deg, var(--surface-elevated) 0%, var(--surface) 100%)',
          border: '1px solid var(--border)',
          borderTopLeftRadius: '22px',
          borderTopRightRadius: '22px',
          borderBottomLeftRadius: 0,
          borderBottomRightRadius: 0,
          maxHeight: '94vh',
          overflowX: 'hidden',
          overflowY: 'auto',
          boxShadow: '0 -24px 80px rgba(0,0,0,0.65), 0 0 0 1px rgba(196,154,42,0.08), inset 0 1px 0 rgba(255,255,255,0.06)',
          paddingBottom: 'max(20px, env(safe-area-inset-bottom))',
        }}
        initial={{ y: '100%', opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: '100%', opacity: 0 }}
        transition={{ type: 'spring', damping: 34, stiffness: 280 }}
      >
        {/* Top hairline + drag handle */}
        <div aria-hidden style={{ position: 'sticky', top: 0, height: '1px', background: 'linear-gradient(90deg, transparent, rgba(196,154,42,0.35) 50%, transparent)', pointerEvents: 'none', zIndex: 2 }} />
        <div className="flex justify-center pt-3 pb-1 sm:hidden">
          <div style={{ width: '40px', height: '4px', borderRadius: '999px', background: 'var(--border-strong)' }} />
        </div>

        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 pt-4 pb-5">
          <div className="min-w-0">
            <div className="section-overline" style={{ marginBottom: '4px' }}>Event Ops</div>
            <div style={{ fontSize: '18px', fontWeight: 300, letterSpacing: '0.02em', color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', lineHeight: 1.1 }}>
              Generate Report
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="nav-action flex-shrink-0"
            style={{ width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border)', borderRadius: '10px', color: 'var(--text-secondary)', background: 'var(--surface)', transition: 'all 280ms cubic-bezier(0.25,0.46,0.45,0.94)' }}
          >
            <X size={15} strokeWidth={1.5} />
          </button>
        </div>

        {/* Gradient divider */}
        <div aria-hidden className="mx-5 sm:mx-6" style={{ height: '1px', background: 'linear-gradient(90deg, transparent, var(--border) 20%, var(--border) 80%, transparent)' }} />

        <div className="px-5 sm:px-6 pt-5 pb-6">
          <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', overflowX: 'auto', WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none', paddingBottom: '4px' }}>
            {([['current', 'This Period'], ['30', 'Last 30 Days'], ['90', 'Last 90 Days'], ['all', 'All Time']] as const).map(([v, l]) => (
              <button
                key={v}
                onClick={() => setPeriod(v)}
                className="field-pill"
                data-active={period === v}
                style={{ flexShrink: 0 }}
              >
                {l}
              </button>
            ))}
          </div>

          {/* Report preview — wrapped in a horizontal scroll container so the table can
              scroll on mobile without pushing the whole modal off-screen. */}
          <div
            style={{
              overflowX: 'auto',
              WebkitOverflowScrolling: 'touch',
              borderRadius: '12px',
              border: '1px solid var(--border-subtle)',
              // Inset gradient edges to hint at scrollable content on mobile.
              maskImage: 'linear-gradient(to right, transparent 0, black 12px, black calc(100% - 12px), transparent 100%)',
              WebkitMaskImage: 'linear-gradient(to right, transparent 0, black 12px, black calc(100% - 12px), transparent 100%)',
            }}
          >
            <div id="report-content" style={{ background: '#ffffff', color: '#000000', padding: '28px 24px', fontFamily: 'var(--font-urbanist)', minWidth: '560px' }}>
              <div style={{ marginBottom: '20px', borderBottom: '2px solid #000', paddingBottom: '14px' }}>
                <div style={{ fontSize: '20px', fontWeight: 300, letterSpacing: '0.06em', color: '#000' }}>Demo Event Ops</div>
                <div style={{ fontSize: '12px', color: '#444', marginTop: '4px' }}>
                  Payroll Report · Generated {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                </div>
                <div style={{ fontSize: '11px', color: '#666', marginTop: '2px' }}>
                  Period: {period === 'current' ? 'Current Pay Period' : period === '30' ? 'Last 30 Days' : period === '90' ? 'Last 90 Days' : 'All Time'}
                </div>
              </div>

              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: '#f5f5f5' }}>
                    {['Name', 'Role', 'Events', 'Shop Hrs', 'Reimbursement', 'Status'].map(h => (
                      <th key={h} style={{ padding: '8px 10px', textAlign: 'left', borderBottom: '1px solid #ddd', fontWeight: 500, letterSpacing: '0.05em', fontSize: '11px', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((s, i) => {
                    const reimb = reimbursements.filter(r => r.submission_id === s.id).reduce((sum, r) => sum + Number(r.amount), 0);
                    return (
                      <tr key={s.id} style={{ background: i % 2 === 0 ? '#fff' : '#fafafa' }}>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', whiteSpace: 'nowrap' }}>{s.employee_name}</td>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', fontSize: '11px', color: '#555', whiteSpace: 'nowrap' }}>{s.employee_role.split('/')[0].trim()}</td>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee' }}>{s.events_count}</td>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', whiteSpace: 'nowrap' }}>{s.shop_hours_type === 'manual' ? `${s.shop_hours_manual}h` : s.shop_hours_type === 'none' ? '—' : 'Workforce'}</td>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', whiteSpace: 'nowrap' }}>{reimb > 0 ? `$${reimb.toFixed(2)}` : '—'}</td>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', fontSize: '11px', whiteSpace: 'nowrap' }}>{STATUS_LABELS[s.status] ?? s.status}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ fontWeight: 500 }}>
                    <td colSpan={4} style={{ padding: '10px 10px 0', borderTop: '2px solid #000', fontSize: '12px' }}>
                      Total Reimbursements
                    </td>
                    <td style={{ padding: '10px 10px 0', borderTop: '2px solid #000', whiteSpace: 'nowrap' }}>${totalReimb.toFixed(2)}</td>
                    <td style={{ borderTop: '2px solid #000' }} />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
            <button
              onClick={() => window.print()}
              className="btn-accent"
              style={{ flex: 1, justifyContent: 'center', padding: '14px 20px' }}
            >
              <Download size={12} strokeWidth={1.5} />
              Export PDF
            </button>
            <button
              onClick={onClose}
              className="btn-premium"
              style={{ flex: 1, justifyContent: 'center', padding: '14px 20px' }}
            >
              Close
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Dashboard ─────────────────────────────────────────────────────────────────

function Dashboard({ onSignOut }: { onSignOut: () => void }) {
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [reimbursements, setReimbursements] = useState<Reimbursement[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterPeriod, setFilterPeriod] = useState<string>('all');
  const [deletingSub, setDeletingSub] = useState<Submission | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const periods = getRecentPayPeriods(10);

  const loadSubmissions = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('payroll_submissions')
        .select('id,employee_name,employee_role,pay_period_start,pay_period_end,events_count,shop_hours_type,shop_hours_manual,status,submitted_at,general_notes,review_note')
        .order('submitted_at', { ascending: false });
      if (filterPeriod !== 'all') query = query.eq('pay_period_start', filterPeriod);
      const { data, error } = await query;
      if (error) throw error;
      setSubmissions(data as Submission[]);

      // Load reimbursements
      const ids = (data as Submission[]).map(s => s.id);
      if (ids.length > 0) {
        const { data: reimbs } = await supabase.from('payroll_reimbursements').select('id,submission_id,amount,description,receipt_url').in('submission_id', ids);
        setReimbursements((reimbs ?? []) as Reimbursement[]);
      }
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [filterPeriod]);

  useEffect(() => { loadSubmissions(); }, [loadSubmissions]);

  async function handleDelete() {
    if (!deletingSub) return;
    const name = deletingSub.employee_name;
    setIsDeleting(true);
    try {
      const { error } = await supabase.from('payroll_submissions').delete().eq('id', deletingSub.id);
      if (error) throw error;
      setSubmissions(prev => prev.filter(s => s.id !== deletingSub.id));
      setDeletingSub(null);
      notifySuccess('Submission deleted', name);
    } catch (err) {
      console.error(err);
      notifyError('Delete failed', err instanceof Error ? err.message : 'Please try again');
    }
    finally { setIsDeleting(false); }
  }

  function formatDate(dateStr: string) {
    return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  function formatPeriodFromDB(start: string, end: string) {
    const s = new Date(start + 'T00:00:00');
    const e = new Date(end + 'T00:00:00');
    const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
    return `${s.toLocaleDateString('en-US', opts)} – ${e.toLocaleDateString('en-US', { ...opts, year: 'numeric' })}`;
  }

  // Stats
  const totalReimbs = reimbursements.filter(r => {
    const sub = submissions.find(s => s.id === r.submission_id);
    return sub?.status === 'reviewed';
  }).reduce((sum, r) => sum + Number(r.amount), 0);

  const pending = submissions.filter(s => s.status === 'submitted');
  const followups = submissions.filter(s => s.status === 'needs_followup');
  const reviewed = submissions.filter(s => s.status === 'reviewed');

  // Group by period for display
  const periodMap: Map<string, Submission[]> = new Map();
  for (const s of submissions) {
    const key = s.pay_period_start;
    if (!periodMap.has(key)) periodMap.set(key, []);
    periodMap.get(key)!.push(s);
  }

  const sortedPeriods = [...periodMap.entries()].sort((a, b) => b[0].localeCompare(a[0]));

  function SubRow({ sub, dim = false }: { sub: Submission; dim?: boolean }) {
    const statusColor = STATUS_COLORS[sub.status] ?? 'var(--text-muted)';
    const initials = sub.employee_name.split(/\s+/).map(s => s[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
    return (
      <div
        className="flex items-center group relative"
        style={{
          marginBottom: '8px',
          borderRadius: '12px',
          background: 'rgba(255,255,255,0.025)',
          border: '1px solid rgba(255,255,255,0.06)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04)',
          opacity: dim ? 0.55 : 1,
          transition: 'all 200ms ease',
        }}
      >
        <Link href={`/admin/payroll/${sub.id}`} className="flex-1 min-w-0 block">
          <motion.div className="flex items-center gap-4 py-3.5 px-4" whileHover={{ x: 2 }} transition={{ duration: 0.12 }}>
            {/* Avatar */}
            <div style={{
              width: 38, height: 38, borderRadius: '10px',
              background: `${statusColor}18`,
              border: `1px solid ${statusColor}30`,
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              fontSize: '12px', fontWeight: 400, color: statusColor, fontFamily: 'var(--font-josefin)', letterSpacing: '0.04em',
            }}>
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-3 flex-wrap">
                <span style={{ fontSize: '14px', fontWeight: 400, color: 'rgba(255,255,255,0.95)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.02em' }}>
                  {sub.employee_name}
                </span>
                <span className="text-[10px] tracking-[0.18em] uppercase font-light px-2 py-0.5"
                  style={{ color: statusColor, background: `${statusColor}12`, border: `1px solid ${statusColor}40`, fontFamily: 'var(--font-josefin)', borderRadius: '5px' }}>
                  {STATUS_LABELS[sub.status] ?? sub.status}
                </span>
              </div>
              <div className="flex items-center gap-3 mt-1 flex-wrap">
                <span style={{ fontSize: '12px', fontWeight: 300, color: 'rgba(255,255,255,0.6)', fontFamily: 'var(--font-urbanist)' }}>
                  {sub.employee_role}
                </span>
                <span style={{ width: '3px', height: '3px', borderRadius: '50%', background: 'rgba(255,255,255,0.2)' }} />
                <span style={{ fontSize: '12px', fontWeight: 300, color: 'rgba(255,255,255,0.5)', fontFamily: 'var(--font-urbanist)' }}>
                  {formatPeriodFromDB(sub.pay_period_start, sub.pay_period_end)}
                </span>
                <span style={{ width: '3px', height: '3px', borderRadius: '50%', background: 'rgba(255,255,255,0.2)' }} />
                <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.4)', fontFamily: 'var(--font-urbanist)', fontWeight: 300 }}>
                  Submitted {formatDate(sub.submitted_at)}
                </span>
              </div>
              {sub.review_note && dim && (
                <p style={{ fontSize: '12px', fontStyle: 'italic', color: 'rgba(255,255,255,0.5)', fontFamily: 'var(--font-urbanist)', marginTop: '6px', fontWeight: 300 }}>
                  &ldquo;{sub.review_note}&rdquo;
                </p>
              )}
            </div>
            <ChevronRight size={14} strokeWidth={1.2} style={{ color: 'rgba(255,255,255,0.3)' }} className="flex-shrink-0" />
          </motion.div>
        </Link>
        <button onClick={e => { e.preventDefault(); setDeletingSub(sub); }}
          className="mr-3 flex-shrink-0 w-8 h-8 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded-md hover:bg-white/[0.04]"
          style={{ color: 'rgba(255,120,120,0.6)' }}>
          <Trash2 size={13} strokeWidth={1.5} />
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative" style={{ background: 'var(--bg)' }}>
      {/* Ambient background gradient */}
      <div aria-hidden style={{
        position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 0,
        background: 'radial-gradient(ellipse at 20% 0%, rgba(196,154,42,0.06) 0%, transparent 50%), radial-gradient(ellipse at 80% 100%, rgba(96,165,250,0.04) 0%, transparent 50%)',
      }} />

      {/* Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between px-4 sm:px-6 py-4 gap-3"
        style={{ background: 'var(--nav-bg)', borderBottom: '1px solid var(--nav-border)', backdropFilter: 'blur(20px) saturate(180%)', minWidth: 0 }}>
        <div className="flex items-center gap-4">
          <Link href="/" className="transition-opacity hover:opacity-70">
            <Logo size="sm" asLink={false} />
          </Link>
          <div className="w-px h-4" style={{ background: 'rgba(255,255,255,0.1)' }} />
          <span style={{ fontSize: '11px', letterSpacing: '0.32em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.65)', fontFamily: 'var(--font-josefin)', fontWeight: 400 }}>
            Payroll Admin
          </span>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => setShowReport(true)}
            className="flex items-center gap-1.5 px-4 py-2 text-[11px] tracking-[0.22em] uppercase font-light transition-all hover:brightness-110"
            style={{
              background: 'linear-gradient(135deg, rgba(196,154,42,0.18) 0%, rgba(196,154,42,0.08) 100%)',
              border: '1px solid rgba(196,154,42,0.4)',
              color: '#ffffff',
              fontFamily: 'var(--font-josefin)',
              borderRadius: '8px',
              boxShadow: '0 2px 16px rgba(196,154,42,0.12), inset 0 1px 0 rgba(255,255,255,0.08)',
            }}>
            <BarChart2 size={11} strokeWidth={1.5} />
            Report
          </button>
          <button onClick={onSignOut} className="flex items-center justify-center w-9 h-9 transition-opacity hover:opacity-60 rounded-lg" style={{ color: 'rgba(255,255,255,0.6)', border: '1px solid rgba(255,255,255,0.08)' }}>
            <LogOut size={13} strokeWidth={1.5} />
          </button>
        </div>
      </header>

      <main className="relative px-4 sm:px-6 pb-16 pt-10 max-w-5xl mx-auto" style={{ zIndex: 1 }}>
        {/* ── Page Hero ── */}
        <motion.div
          initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="mb-12"
        >
          <div style={{ fontSize: '11px', letterSpacing: '0.42em', textTransform: 'uppercase', fontWeight: 400, color: 'var(--accent)', fontFamily: 'var(--font-josefin)', marginBottom: '14px', opacity: 0.85 }}>
            Demo Event Ops
          </div>
          <h1 style={{ fontSize: 'clamp(36px, 5vw, 52px)', fontWeight: 100, letterSpacing: '0.03em', color: '#ffffff', fontFamily: 'var(--font-josefin)', marginBottom: '14px', lineHeight: 1.05 }}>
            Payroll Dashboard
          </h1>
          <div style={{ width: '60px', height: '1px', background: 'rgba(196,154,42,0.4)', marginBottom: '16px' }} />
          <p style={{ fontSize: '14px', fontWeight: 300, color: 'rgba(255,255,255,0.6)', fontFamily: 'var(--font-urbanist)', letterSpacing: '0.02em', maxWidth: '520px' }}>
            Track submissions, review reimbursements, and generate payroll reports for the team.
          </p>
        </motion.div>

        {/* ── Section 1: Stats ── */}
        {!loading && (
          <motion.div
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6"
          >
            <StatCard label="Total Submissions" value={submissions.length} icon={Users} accent="rgba(96,165,250,0.18)" />
            <StatCard label="Pending Review" value={pending.length} icon={Clock} color={pending.length > 0 ? 'rgba(120,180,220,0.95)' : '#ffffff'} accent="rgba(120,180,220,0.18)" />
            <StatCard label="Reimbursements" value={`$${totalReimbs.toFixed(0)}`} icon={DollarSign} color="rgba(120,200,140,0.95)" sub="Approved this view" accent="rgba(120,200,140,0.18)" />
            <StatCard label="Needs Follow-Up" value={followups.length} icon={AlertCircle} color={followups.length > 0 ? 'rgba(251,146,60,0.95)' : '#ffffff'} accent="rgba(251,146,60,0.18)" />
          </motion.div>
        )}

        {/* ── Section 2: Who Hasn't Submitted ── */}
        {!loading && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}>
            <SubmissionStatus submissions={submissions} />
          </motion.div>
        )}

        {/* ── Section 3: Submissions List ── */}
        <div className="mb-8">
          <div className="flex items-end justify-between gap-4 mb-6">
            <div>
              <div style={{ fontSize: '10px', letterSpacing: '0.32em', textTransform: 'uppercase', fontWeight: 400, color: 'var(--accent)', fontFamily: 'var(--font-josefin)', marginBottom: '6px', opacity: 0.85 }}>
                Activity
              </div>
              <h2 style={{ fontSize: '24px', fontWeight: 200, letterSpacing: '0.02em', color: '#ffffff', fontFamily: 'var(--font-josefin)', lineHeight: 1 }}>
                Submissions
              </h2>
            </div>
            <select value={filterPeriod} onChange={e => setFilterPeriod(e.target.value)}
              style={{
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.12)',
                color: 'rgba(255,255,255,0.85)',
                fontFamily: 'var(--font-josefin)',
                fontSize: '11px',
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                padding: '10px 14px',
                outline: 'none',
                colorScheme: 'light dark',
                cursor: 'pointer',
                borderRadius: '10px',
              }}
              className="appearance-none">
              <option value="all">All periods</option>
              {periods.map((p, i) => (
                <option key={i} value={toISO(p.start)}>{formatPeriodShort(p)}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 size={16} className="animate-spin" style={{ color: 'var(--text-dim)' }} />
            </div>
          ) : submissions.length === 0 ? (
            <div className="py-20 text-center" style={{ color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', fontSize: '14px', fontWeight: 200 }}>
              No submissions yet.
            </div>
          ) : (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
              {/* Needs follow-up */}
              {followups.length > 0 && (
                <div className="mb-6">
                  <div className="flex items-center gap-2 mb-3">
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgba(251,146,60,0.9)', boxShadow: '0 0 12px rgba(251,146,60,0.5)' }} />
                    <div style={{ fontSize: '11px', letterSpacing: '0.32em', textTransform: 'uppercase', color: 'rgba(251,146,60,0.85)', fontFamily: 'var(--font-josefin)', fontWeight: 400 }}>
                      Needs Follow-Up · {followups.length}
                    </div>
                  </div>
                  {followups.map(sub => <SubRow key={sub.id} sub={sub} />)}
                </div>
              )}
              {/* Pending */}
              {pending.length > 0 && (
                <div className="mb-6">
                  <div className="flex items-center gap-2 mb-3">
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgba(120,180,220,0.9)', boxShadow: '0 0 12px rgba(120,180,220,0.5)' }} />
                    <div style={{ fontSize: '11px', letterSpacing: '0.32em', textTransform: 'uppercase', color: 'rgba(120,180,220,0.85)', fontFamily: 'var(--font-josefin)', fontWeight: 400 }}>
                      Pending Review · {pending.length}
                    </div>
                  </div>
                  {pending.map(sub => <SubRow key={sub.id} sub={sub} />)}
                </div>
              )}
              {/* Reviewed */}
              {reviewed.length > 0 && (
                <div className="mb-6">
                  <div className="flex items-center gap-2 mb-3">
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgba(120,200,140,0.9)', boxShadow: '0 0 12px rgba(120,200,140,0.4)' }} />
                    <div style={{ fontSize: '11px', letterSpacing: '0.32em', textTransform: 'uppercase', color: 'rgba(120,200,140,0.75)', fontFamily: 'var(--font-josefin)', fontWeight: 400 }}>
                      Reviewed · {reviewed.length}
                    </div>
                  </div>
                  {reviewed.map(sub => <SubRow key={sub.id} sub={sub} dim />)}
                </div>
              )}
            </motion.div>
          )}
        </div>

        {/* ── Section 4: Analytics Dashboard ── */}
        {!loading && submissions.length > 0 && (
          <AnalyticsSection submissions={submissions} reimbursements={reimbursements} />
        )}

        {/* ── Section 5: Reimbursement Receipts Gallery ── */}
        {!loading && reimbursements.length > 0 && (
          <ReceiptsGallery submissions={submissions} reimbursements={reimbursements} />
        )}
      </main>

      <AnimatePresence>
        {deletingSub && (
          <DeleteConfirm sub={deletingSub} onConfirm={handleDelete} onCancel={() => setDeletingSub(null)} isDeleting={isDeleting} />
        )}
        {showReport && (
          <ReportModal submissions={submissions} reimbursements={reimbursements} onClose={() => setShowReport(false)} />
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function AdminPayrollPage() {
  const { signOut } = useAuth();
  const handleSignOut = useCallback(() => {
    signOut();
    window.location.href = '/';
  }, [signOut]);

  return (
    <AdminGate title="Payroll admin">
      <Dashboard onSignOut={handleSignOut} />
    </AdminGate>
  );
}

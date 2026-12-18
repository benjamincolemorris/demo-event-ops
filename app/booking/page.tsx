'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
const pageAnim = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.3, ease: [0.25, 0.1, 0.25, 1] as const } };
import {
  Loader2, Plus, ChevronLeft, ChevronRight, ExternalLink, X, Pencil, Trash2, Check,
} from 'lucide-react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Booking, InventoryCase, Shop, SHOPS } from '@/lib/types';
import GlobalNav from '@/components/GlobalNav';
import AdminGate from '@/components/AdminGate';
import { notifySuccess, notifyError } from '@/lib/toastContext';

// ─── Pricing ──────────────────────────────────────────────────────────────────

// Per-light-per-day price fallback. These values match the company
// invoice (Anouack & Columns Wedding 10/28/25):
//   Wireless LED Uplight                   = $250  (AX2)
//   Wireless LED Accent Uplight            = $100  (AX5)
//   Wireless LED Pinspot / Wash Light      = $75   (Pinspot, Dacore)
//   Wireless LED Pixel Tube                = $100  (Pixel Tube)
//   Wireless LED Pixel Brick               = $100  (Pixel Brick)
//   Wireless Decor Bulbs                   = $50   (Dome Lights)
// The pricing_settings table overrides these at runtime — update there first.
const LIGHT_PRICES: Record<string, number> = {
  'Pinspot': 75, 'Dacore': 75, 'Dual Beam': 50, 'Gobo': 150,
  'Super Spot': 150, 'Pixel Brick': 100, 'Pixel Tube': 100,
  'AX2': 250, 'AX5': 100, 'Plutos': 150, 'Chandelier': 50,
  'Dome Lights': 50, 'Haze': 200, 'LED Strips': 50,
};

// ─── Status config ────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  inquiry:   { label: 'Inquiry',   color: 'rgba(180,180,200,0.7)' },
  quoted:    { label: 'Quoted',    color: 'rgba(120,180,220,0.8)' },
  confirmed: { label: 'Confirmed', color: 'rgba(120,200,140,0.8)' },
  cancelled: { label: 'Cancelled', color: 'rgba(200,100,90,0.7)'  },
};

const EVENT_TYPES = ['Wedding', 'Corporate', 'Private Party', 'Concert', 'Other'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function daysBetween(startStr: string, endStr: string): number {
  const start = new Date(startStr + 'T00:00:00');
  const end   = new Date(endStr   + 'T00:00:00');
  return Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1);
}

// Lighting Design Fee — matches the structure of the company's invoices:
// 10% of the total project, with a $5,000 minimum.
const DESIGN_FEE_RATE = 0.10;
const DESIGN_FEE_MIN  = 5000;

function calcDesignFee(equipmentSubtotal: number): number {
  if (equipmentSubtotal <= 0) return 0;
  return Math.max(DESIGN_FEE_MIN, Math.round(equipmentSubtotal * DESIGN_FEE_RATE));
}

interface EquipmentSelection {
  lightCount: number;
  cases: string[];
  pricePerLight: number;
}

function selectOptimalCases(
  allCases: InventoryCase[],
  unavailableIds: Set<string>,
  type: string,
  lightCount: number,
): { caseIds: string[]; actualLights: number } {
  const available = allCases
    .filter(c => c.type === type && !unavailableIds.has(c.id) && c.actual_light_count > 0)
    .sort((a, b) => b.actual_light_count - a.actual_light_count || a.letter.localeCompare(b.letter));

  const selected: string[] = [];
  let total = 0;
  for (const c of available) {
    if (total >= lightCount) break;
    selected.push(c.id);
    total += c.actual_light_count;
  }
  return { caseIds: selected, actualLights: total };
}

// ─── Step 1: Event Details Form ───────────────────────────────────────────────

interface Step1Data {
  clientName: string;
  clientContact: string;  // legacy — kept in sync with clientEmail for back-compat
  clientEmail: string;
  clientPhone: string;
  clientAddressLine: string;
  clientCity: string;
  clientState: string;
  clientZip: string;
  clientCountry: string;
  eventName: string;
  startDate: string;
  endDate: string;
  venue: string;
  eventType: string;
  budget: string;
  notes: string;
  shop: Shop;
}

function Step1Form({ data, onChange, onNext }: {
  data: Step1Data;
  onChange: (d: Partial<Step1Data>) => void;
  onNext: () => void;
}) {
  const labelStyle: React.CSSProperties = {
    display: 'block', fontSize: '11px', letterSpacing: '0.28em',
    textTransform: 'uppercase', fontWeight: 400,
    color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', marginBottom: '12px',
  };

  // No fields are required on this page. The only soft check is end-date vs
  // start-date ordering when both are present.
  const dateError =
    data.startDate && data.endDate && data.endDate < data.startDate
      ? 'End date must be after start date'
      : null;
  const canProceed = !dateError;

  return (
    <div className="space-y-7 max-w-lg">
      {/* Client Name */}
      <div>
        <label style={labelStyle}>Client Name</label>
        <input value={data.clientName} onChange={e => onChange({ clientName: e.target.value })}
          placeholder="The Martinez Family" className="field-line" autoFocus />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div>
          <label style={labelStyle}>Email</label>
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            value={data.clientEmail}
            onChange={e => onChange({ clientEmail: e.target.value, clientContact: e.target.value })}
            placeholder="client@example.com"
            className="field-line"
          />
        </div>
        <div>
          <label style={labelStyle}>Phone</label>
          <input
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={data.clientPhone}
            onChange={e => onChange({ clientPhone: e.target.value })}
            placeholder="(555) 555-5555"
            className="field-line"
          />
        </div>
      </div>

      {/* Billing address */}
      <div>
        <label style={labelStyle}>Billing Address</label>
        <input
          value={data.clientAddressLine}
          onChange={e => onChange({ clientAddressLine: e.target.value })}
          placeholder="Street address"
          className="field-line"
          autoComplete="street-address"
        />
        <div className="grid gap-4 mt-4" style={{ gridTemplateColumns: 'minmax(0,2fr) minmax(0,1fr) minmax(0,1fr)' }}>
          <input
            value={data.clientCity}
            onChange={e => onChange({ clientCity: e.target.value })}
            placeholder="City"
            className="field-line"
            autoComplete="address-level2"
          />
          <input
            value={data.clientState}
            onChange={e => onChange({ clientState: e.target.value })}
            placeholder="State"
            className="field-line"
            autoComplete="address-level1"
          />
          <input
            value={data.clientZip}
            onChange={e => onChange({ clientZip: e.target.value })}
            placeholder="ZIP"
            className="field-line"
            autoComplete="postal-code"
          />
        </div>
        <input
          value={data.clientCountry}
          onChange={e => onChange({ clientCountry: e.target.value })}
          placeholder="Country"
          className="field-line mt-4"
          autoComplete="country-name"
          style={{ display: 'block' }}
        />
      </div>

      <div>
        <label style={labelStyle}>Event Name</label>
        <input value={data.eventName} onChange={e => onChange({ eventName: e.target.value })}
          placeholder="Martinez Wedding" className="field-line" />
      </div>

      <div>
        <div className="grid grid-cols-2 gap-6">
          {[
            { label: 'Event Start', key: 'startDate' as const, value: data.startDate },
            { label: 'Event End',   key: 'endDate'   as const, value: data.endDate   },
          ].map(f => (
            <div key={f.key}>
              <label style={labelStyle}>{f.label}</label>
              <input type="date" value={f.value} onChange={e => onChange({ [f.key]: e.target.value })}
                className="field-line" style={{ colorScheme: 'light dark' }} />
            </div>
          ))}
        </div>
        {dateError && (
          <div style={{ marginTop: '10px', fontSize: '11px', color: 'rgb(248,113,113)', fontFamily: 'var(--font-urbanist)', letterSpacing: '0.02em' }}>
            {dateError}
          </div>
        )}
      </div>

      <div>
        <label style={labelStyle}>Venue / Location</label>
        <input value={data.venue} onChange={e => onChange({ venue: e.target.value })}
          placeholder="Venue name or address" className="field-line" />
      </div>

      <div>
        <label style={labelStyle}>Event Type</label>
        <div className="flex flex-wrap gap-2">
          {EVENT_TYPES.map(t => (
            <button key={t} type="button" onClick={() => onChange({ eventType: t })}
              className="field-pill"
              data-active={data.eventType === t}>
              {t}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label style={labelStyle}>Budget</label>
        <div style={{ position: 'relative' }}>
          <span className="tnum" style={{ position: 'absolute', left: 0, bottom: '12px', color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', fontWeight: 300, fontSize: '14px' }}>$</span>
          <input type="number" value={data.budget} onChange={e => onChange({ budget: e.target.value })}
            placeholder="0" className="field-line tnum" style={{ paddingLeft: '16px' }} />
        </div>
      </div>

      <div>
        <label style={labelStyle}>Shop</label>
        <div className="flex gap-2">
          {SHOPS.map(s => (
            <button key={s} type="button" onClick={() => onChange({ shop: s })}
              className="field-pill"
              data-active={data.shop === s}
              style={{ flex: 1, justifyContent: 'center' }}>
              {s}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label style={labelStyle}>Notes</label>
        <textarea value={data.notes} onChange={e => onChange({ notes: e.target.value })} rows={2}
          placeholder="Additional details..."
          className="field-line w-full resize-none" />
      </div>

      <div className="pt-2">
        <button
          onClick={onNext}
          disabled={!canProceed}
          className="w-full py-3.5 text-[12px] tracking-[0.3em] uppercase font-light transition-opacity"
          style={{
            border: '1px solid var(--border-strong)', color: 'var(--text-primary)',
            fontFamily: 'var(--font-josefin)', opacity: canProceed ? 1 : 0.35,
            borderRadius: '6px',
          }}
        >
          Select Equipment →
        </button>
      </div>
    </div>
  );
}

// ─── Step 2: Equipment Selection ──────────────────────────────────────────────

interface TypeAvailability {
  type: string;
  cases: InventoryCase[];
  totalLights: number;
  pricePerLight: number;
}

function BudgetTracker({ budget, quoted }: { budget: number; quoted: number }) {
  const pct = budget > 0 ? Math.min(150, (quoted / budget) * 100) : 0;
  const overBudget = quoted > budget && budget > 0;
  const warning = !overBudget && pct >= 80;
  const barColor = overBudget ? 'rgba(220,80,70,0.9)' : warning ? 'rgba(220,165,60,0.9)' : 'rgba(120,200,140,0.85)';

  if (budget <= 0) return null;

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', padding: '20px', marginBottom: '24px', borderRadius: '8px' }}>
      <div style={{ fontSize: '11px', letterSpacing: '0.3em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', marginBottom: '16px' }}>
        Budget
      </div>
      <div className="flex items-baseline gap-4 mb-4">
        <div>
          <div style={{ fontSize: '26px', fontWeight: 100, color: overBudget ? 'rgba(220,80,70,0.9)' : 'var(--text-primary)', fontFamily: 'var(--font-josefin)', lineHeight: 1 }}>
            ${quoted.toLocaleString()}
          </div>
          <div style={{ fontSize: '11px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', marginTop: '4px' }}>
            Quoted
          </div>
        </div>
        <div style={{ fontSize: '14px', fontWeight: 200, color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}>/</div>
        <div>
          <div style={{ fontSize: '18px', fontWeight: 200, color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', lineHeight: 1 }}>
            ${budget.toLocaleString()}
          </div>
          <div style={{ fontSize: '11px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', marginTop: '4px' }}>
            Budget
          </div>
        </div>
        {overBudget && (
          <div style={{ marginLeft: 'auto', fontSize: '13px', fontWeight: 200, color: 'rgba(220,80,70,0.9)', fontFamily: 'var(--font-urbanist)' }}>
            +${(quoted - budget).toLocaleString()} over
          </div>
        )}
      </div>
      <div style={{ height: '3px', background: 'var(--border)', borderRadius: '2px', overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${Math.min(100, pct)}%`, background: barColor, borderRadius: '2px', transition: 'width 0.3s ease, background 0.3s' }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px' }}>
        <span style={{ fontSize: '11px', letterSpacing: '0.15em', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}>
          ${Math.max(0, budget - quoted).toLocaleString()} remaining
        </span>
        <span style={{ fontSize: '11px', letterSpacing: '0.15em', color: overBudget ? 'rgba(220,80,70,0.7)' : 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}>
          {Math.round(pct)}%
        </span>
      </div>
    </div>
  );
}

// ─── Design Fee Row — editable with live 10% preview ─────────────────────────

function DesignFeeRow({ value, isOverride, tenPercentPreview, onChange }: {
  value: number;
  isOverride: boolean;
  tenPercentPreview: number;
  onChange: (val: number | null) => void;
}) {
  const [draft, setDraft] = useState<string>(String(value));
  const [focused, setFocused] = useState(false);

  // Keep draft in sync when external value changes (auto-updates as equipment changes).
  useEffect(() => {
    if (!focused) setDraft(String(value));
  }, [value, focused]);

  function commit(raw: string) {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const n = parseFloat(cleaned);
    if (isNaN(n) || n < 0) {
      onChange(null); // reset to auto
      setDraft(String(value));
      return;
    }
    const rounded = Math.round(n);
    // If user clears it back to the automatic value, drop the override so it
    // resumes tracking equipment changes.
    const auto = Math.max(DESIGN_FEE_MIN, Math.round(tenPercentPreview));
    onChange(rounded === auto ? null : rounded);
  }

  // Hint text — always show what 10% currently is so the user can see it scale.
  const hint = tenPercentPreview >= DESIGN_FEE_MIN
    ? `10% = $${tenPercentPreview.toLocaleString()}`
    : `10% = $${tenPercentPreview.toLocaleString()} · $${DESIGN_FEE_MIN.toLocaleString()} minimum`;

  return (
    <div style={{
      padding: '10px 0 8px',
      borderBottom: '1px solid var(--border-subtle)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontSize: '12px',
            fontWeight: 500,
            color: 'var(--accent)',
            fontFamily: 'var(--font-urbanist)',
          }}>
            Lighting Design Fee
          </div>
          <div className="tnum" style={{
            marginTop: '2px',
            fontSize: '10px',
            color: 'var(--text-dim)',
            fontFamily: 'var(--font-josefin)',
            letterSpacing: '0.02em',
          }}>
            {hint}
            {isOverride && (
              <span style={{ marginLeft: '8px', color: 'var(--accent)', opacity: 0.85 }}>· manual</span>
            )}
          </div>
        </div>
        <div style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
          padding: '6px 12px',
          borderRadius: 'var(--r-md)',
          border: `1px solid ${focused ? 'var(--accent-border-strong)' : 'var(--accent-border-faint)'}`,
          background: focused ? 'var(--accent-bg)' : 'var(--accent-bg-subtle)',
          transition: 'all 220ms var(--ease-spring)',
          boxShadow: focused ? '0 0 0 3px rgba(196,154,42,0.12)' : 'none',
        }}>
          <span style={{ fontSize: '13px', color: 'var(--accent-light)', fontFamily: 'var(--font-josefin)' }}>$</span>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            value={draft}
            onFocus={e => { setFocused(true); e.currentTarget.select(); }}
            onBlur={() => { setFocused(false); commit(draft); }}
            onChange={e => setDraft(e.target.value.replace(/[^0-9.]/g, ''))}
            onKeyDown={e => { if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur(); }}
            className="tnum"
            aria-label="Lighting design fee"
            style={{
              width: '84px',
              background: 'transparent',
              border: 'none',
              outline: 'none',
              textAlign: 'right',
              fontSize: '14px',
              fontWeight: 500,
              color: 'var(--accent-light)',
              fontFamily: 'var(--font-josefin)',
              letterSpacing: '0.01em',
              padding: 0,
            }}
          />
        </div>
      </div>
      {isOverride && (
        <button
          type="button"
          onClick={() => onChange(null)}
          style={{
            marginTop: '6px',
            fontSize: '9px',
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: 'var(--text-dim)',
            fontFamily: 'var(--font-josefin)',
            background: 'transparent',
            border: 'none',
            padding: 0,
            cursor: 'pointer',
            textDecoration: 'underline',
            textUnderlineOffset: '3px',
            opacity: 0.75,
          }}
        >
          Reset to auto
        </button>
      )}
    </div>
  );
}

// ─── Equipment Row — premium glass stepper + typable input + slider ──────────

function EquipmentRow({ type, cases, totalLights, pricePerLight, current, subtotal, days, onChange }: {
  type: string;
  cases: number;
  totalLights: number;
  pricePerLight: number;
  current: number;
  subtotal: number;
  days: number;
  onChange: (n: number) => void;
}) {
  // Local draft while typing so we don't clamp mid-keystroke.
  const [draft, setDraft] = useState<string>(String(current));
  const [focused, setFocused] = useState(false);

  // Sync external value -> local draft when not actively editing.
  useEffect(() => {
    if (!focused) setDraft(String(current));
  }, [current, focused]);

  const active = current > 0;
  const pct = totalLights > 0 ? (current / totalLights) * 100 : 0;

  function commit(val: string) {
    const n = parseInt(val.replace(/[^0-9]/g, ''), 10);
    if (isNaN(n)) { onChange(0); return; }
    onChange(Math.max(0, Math.min(n, totalLights)));
  }

  return (
    <div
      className={`equip-row${active ? ' equip-row-active' : ''}`}
      style={{
        position: 'relative',
        padding: '18px 20px 16px',
        borderRadius: '16px',
        border: `1px solid ${active ? 'var(--accent-border)' : 'var(--border)'}`,
        background: active
          ? 'linear-gradient(180deg, var(--accent-bg-subtle), var(--accent-bg-faint))'
          : 'linear-gradient(180deg, var(--surface-elevated), var(--surface))',
        boxShadow: active
          ? 'inset 0 1px 0 rgba(255,255,255,0.06), 0 10px 30px rgba(196,154,42,0.08), 0 1px 0 rgba(255,255,255,0.03)'
          : 'inset 0 1px 0 rgba(255,255,255,0.04), 0 6px 20px rgba(0,0,0,0.25)',
        backdropFilter: 'blur(12px) saturate(160%)',
        WebkitBackdropFilter: 'blur(12px) saturate(160%)',
        transition: 'border-color 320ms var(--ease-spring), background 320ms ease, box-shadow 320ms ease',
        overflow: 'hidden',
      }}
    >
      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', marginBottom: '14px' }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{
            fontSize: '15px',
            fontWeight: 400,
            color: 'var(--text-primary)',
            fontFamily: 'var(--font-josefin)',
            letterSpacing: '0.02em',
            lineHeight: 1.1,
          }}>
            {type}
          </div>
          <div style={{
            display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap',
            marginTop: '5px',
            fontSize: '11px',
            fontWeight: 300,
            color: 'var(--text-dim)',
            fontFamily: 'var(--font-urbanist)',
          }}>
            <span className="tnum">{totalLights} lights</span>
            <span style={{ width: '3px', height: '3px', borderRadius: '50%', background: 'var(--text-faint)' }} />
            <span className="tnum">{cases} case{cases !== 1 ? 's' : ''}</span>
            <span style={{ width: '3px', height: '3px', borderRadius: '50%', background: 'var(--text-faint)' }} />
            <span className="tnum">${pricePerLight}/light</span>
          </div>
        </div>
        {active && (
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div className="tnum" style={{
              fontSize: '17px',
              fontWeight: 400,
              color: 'var(--accent-light)',
              fontFamily: 'var(--font-josefin)',
              lineHeight: 1,
              letterSpacing: '0.01em',
            }}>
              ${subtotal.toLocaleString()}
            </div>
            <div className="tnum" style={{
              marginTop: '4px',
              fontSize: '9.5px',
              letterSpacing: '0.18em',
              textTransform: 'uppercase',
              color: 'var(--text-dim)',
              fontFamily: 'var(--font-josefin)',
            }}>
              {current}×
            </div>
          </div>
        )}
      </div>

      {/* Stepper — − | input | + */}
      <div className="qty-row" style={{ display: 'flex', alignItems: 'stretch', gap: '10px' }}>
        <button
          type="button"
          onClick={() => onChange(Math.max(0, current - 1))}
          disabled={current <= 0}
          className="qty-btn"
          aria-label="Decrease"
        >
          −
        </button>
        <div
          className="qty-readout"
          style={{
            position: 'relative',
            background: active ? 'rgba(196,154,42,0.06)' : 'rgba(255,255,255,0.02)',
            borderColor: active ? 'var(--accent-border-faint)' : 'var(--border-subtle)',
          }}
        >
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            value={draft}
            onFocus={e => { setFocused(true); e.currentTarget.select(); }}
            onBlur={() => { setFocused(false); commit(draft); }}
            onChange={e => setDraft(e.target.value.replace(/[^0-9]/g, ''))}
            onKeyDown={e => {
              if (e.key === 'Enter') { (e.currentTarget as HTMLInputElement).blur(); }
              if (e.key === 'ArrowUp')   { e.preventDefault(); onChange(Math.min(totalLights, current + 1)); }
              if (e.key === 'ArrowDown') { e.preventDefault(); onChange(Math.max(0, current - 1)); }
            }}
            aria-label={`${type} quantity`}
            className="tnum"
            style={{
              width: '100%',
              height: '100%',
              border: 'none',
              outline: 'none',
              background: 'transparent',
              textAlign: 'center',
              fontSize: '22px',
              fontWeight: 300,
              color: active ? 'var(--text-primary)' : 'var(--text-muted)',
              fontFamily: 'var(--font-josefin)',
              letterSpacing: '0.02em',
              padding: 0,
            }}
          />
          <span style={{
            position: 'absolute',
            right: '10px',
            top: '50%',
            transform: 'translateY(-50%)',
            fontSize: '10px',
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: 'var(--text-faint)',
            fontFamily: 'var(--font-josefin)',
            pointerEvents: 'none',
          }}>
            / {totalLights}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onChange(Math.min(totalLights, current + 1))}
          disabled={current >= totalLights}
          className="qty-btn"
          aria-label="Increase"
        >
          +
        </button>
      </div>

      {/* Slider — filled track shows current progress, draggable thumb */}
      <div style={{ marginTop: '14px', position: 'relative', height: '28px' }}>
        <div
          aria-hidden
          style={{
            position: 'absolute',
            left: 0, right: 0, top: '50%',
            height: '4px',
            transform: 'translateY(-50%)',
            background: 'var(--border)',
            borderRadius: '999px',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${pct}%`,
              height: '100%',
              background: 'linear-gradient(90deg, var(--accent-dark), var(--accent), var(--accent-light))',
              borderRadius: '999px',
              transition: 'width 220ms var(--ease-spring)',
              boxShadow: '0 0 10px rgba(196,154,42,0.35)',
            }}
          />
        </div>
        <input
          type="range"
          min={0}
          max={totalLights}
          value={current}
          onChange={e => onChange(parseInt(e.target.value, 10))}
          className="qty-slider qty-slider-overlay"
          aria-label={`${type} light count slider`}
        />
      </div>
    </div>
  );
}

function Step2Equipment({ step1, allCases, unavailableIds, selection, onChangeSelection, days, priceFor, designFeeOverride, onDesignFeeOverride, onBack, onNext }: {
  step1: Step1Data;
  allCases: InventoryCase[];
  unavailableIds: Set<string>;
  selection: Record<string, EquipmentSelection>;
  onChangeSelection: (s: Record<string, EquipmentSelection>) => void;
  days: number;
  priceFor: (type: string) => number;
  designFeeOverride: number | null;
  onDesignFeeOverride: (val: number | null) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const budget = parseFloat(step1.budget) || 0;

  // Non-chargeable types hidden from booking
  const NON_CHARGEABLE = new Set([
    'Tools', 'Air Wall Track', 'Circle Brackets', 'Clamp Brackets Tree', 'Tools Cases',
    'Carts', 'Charging', 'First Aid', 'Poles', 'Tabletop',
    'Rigging Kit', 'Pulley',
    'AX5 ETC', 'AX5 Etc', 'AX5 etc',
  ]);

  // Group available (chargeable) cases by type
  const byType: Record<string, InventoryCase[]> = {};
  for (const c of allCases) {
    if (NON_CHARGEABLE.has(c.type)) continue;
    if (unavailableIds.has(c.id)) continue;
    if (c.actual_light_count <= 0) continue;
    if (!byType[c.type]) byType[c.type] = [];
    byType[c.type].push(c);
  }

  const availableTypes: TypeAvailability[] = Object.entries(byType).map(([type, cases]) => ({
    type,
    cases,
    totalLights: cases.reduce((s, c) => s + c.actual_light_count, 0),
    pricePerLight: priceFor(type),
  })).sort((a, b) => a.type.localeCompare(b.type));

  const equipmentSubtotal = Object.entries(selection).reduce((sum, [type, sel]) => {
    return sum + sel.lightCount * priceFor(type);
  }, 0);
  const autoDesignFee = calcDesignFee(equipmentSubtotal);
  const designFee = designFeeOverride ?? autoDesignFee;
  const totalQuoted = equipmentSubtotal + designFee;
  // Live 10% preview — shown as a hint so the user knows what 10% of the current equipment subtotal is.
  const tenPercentPreview = Math.round(equipmentSubtotal * DESIGN_FEE_RATE);

  function handleQuantityChange(type: string, lightCount: number, maxLights: number) {
    const clamped = Math.max(0, Math.min(lightCount, maxLights));
    if (clamped === 0) {
      const next = { ...selection };
      delete next[type];
      onChangeSelection(next);
      return;
    }
    const { caseIds } = selectOptimalCases(allCases, unavailableIds, type, clamped);
    onChangeSelection({
      ...selection,
      [type]: { lightCount: clamped, cases: caseIds, pricePerLight: priceFor(type) },
    });
  }

  const selectionEntries = Object.entries(selection);
  const hasSelection = selectionEntries.length > 0;

  return (
    <div>
      {/* Budget tracker (sticky) */}
      <div style={{ position: 'sticky', top: '57px', zIndex: 10, marginBottom: '0' }}>
        <BudgetTracker budget={budget} quoted={totalQuoted} />
      </div>

      {/* Quote breakdown — always visible to prevent layout shift on first add */}
      <div style={{ background: 'var(--card)', border: '1px solid var(--border-subtle)', padding: '16px 20px', marginBottom: '24px', borderRadius: '8px', minHeight: '108px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
          <div style={{ fontSize: '11px', letterSpacing: '0.28em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}>
            Quote Breakdown
          </div>
          {!hasSelection && (
            <div style={{ fontSize: '10px', letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--text-faint)', fontFamily: 'var(--font-josefin)' }}>
              Empty
            </div>
          )}
        </div>
        {!hasSelection ? (
          <div style={{ fontSize: '12px', fontWeight: 300, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', padding: '4px 0 12px', fontStyle: 'italic' }}>
            Add equipment below to build your quote.
          </div>
        ) : (
          <>
            {selectionEntries.map(([type, sel]) => {
              const subtotal = sel.lightCount * sel.pricePerLight;
              return (
                <div key={type} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '6px 0', borderBottom: '1px solid var(--border-subtle)' }}>
                  <span style={{ fontSize: '12px', fontWeight: 300, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)' }}>
                    {type === 'Haze'
                      ? `Haze Machines`
                      : `${type}: ${sel.lightCount} lights × $${sel.pricePerLight}/light`}
                  </span>
                  <span className="tnum" style={{ fontSize: '13px', fontWeight: 400, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', marginLeft: '16px', flexShrink: 0 }}>
                    ${subtotal.toLocaleString()}
                  </span>
                </div>
              );
            })}
            {/* Lighting Design Fee — editable, defaults to $5k / max(10%, $5k) */}
            <DesignFeeRow
              value={designFee}
              isOverride={designFeeOverride !== null}
              tenPercentPreview={tenPercentPreview}
              onChange={onDesignFeeOverride}
            />
            {/* Subtotal breakdown */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: '8px', fontSize: '11px', color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
              <span>Equipment subtotal</span>
              <span className="tnum">${equipmentSubtotal.toLocaleString()}</span>
            </div>
          </>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: '12px', marginTop: '4px', borderTop: hasSelection ? '1px solid var(--border)' : 'none' }}>
          <span style={{ fontSize: '11px', letterSpacing: '0.22em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', fontWeight: 500 }}>Total</span>
          <span className="tnum" style={{ fontSize: '24px', fontWeight: 200, color: hasSelection ? 'var(--text-primary)' : 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}>${totalQuoted.toLocaleString()}</span>
        </div>
      </div>

      {/* Available types */}
      <div className="space-y-4 max-w-lg">
        {availableTypes.length === 0 && (
          <div style={{ fontSize: '13px', fontWeight: 200, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', paddingTop: '16px' }}>
            No equipment available for these dates.
          </div>
        )}
        {availableTypes.map(({ type, cases, totalLights, pricePerLight }) => {
          const sel = selection[type];
          const current = sel?.lightCount ?? 0;
          const subtotal = current * pricePerLight;
          const isHaze = type === 'Haze';
          const hazeOn = isHaze && current > 0;

          if (isHaze) {
            // Haze: binary toggle (machine, not per-light)
            return (
              <button
                key={type}
                type="button"
                onClick={() => {
                  if (hazeOn) {
                    const next = { ...selection }; delete next['Haze']; onChangeSelection(next);
                  } else {
                    const { caseIds } = selectOptimalCases(allCases, unavailableIds, 'Haze', cases[0]?.actual_light_count ?? 1);
                    onChangeSelection({ ...selection, Haze: { lightCount: cases[0]?.actual_light_count ?? 1, cases: caseIds, pricePerLight } });
                  }
                }}
                style={{
                  width: '100%', textAlign: 'left',
                  background: hazeOn ? 'rgba(196,154,42,0.08)' : 'var(--surface)',
                  border: hazeOn ? '1px solid rgba(196,154,42,0.4)' : '1px solid rgba(255,255,255,0.07)',
                  padding: '18px 20px', borderRadius: '8px',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  transition: 'border-color 0.15s, background 0.15s',
                }}
              >
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 300, color: hazeOn ? 'rgba(196,154,42,0.9)' : 'var(--text-primary)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.05em' }}>
                    Haze Machines
                  </div>
                  <div style={{ fontSize: '12px', fontWeight: 200, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', marginTop: '3px' }}>
                    {cases.length} machine{cases.length !== 1 ? 's' : ''} available · ${pricePerLight}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {hazeOn && (
                    <span style={{ fontSize: '13px', fontWeight: 200, color: 'rgba(196,154,42,0.9)', fontFamily: 'var(--font-josefin)' }}>
                      ${subtotal.toLocaleString()}
                    </span>
                  )}
                  <div style={{
                    width: '36px', height: '20px', borderRadius: '10px',
                    background: hazeOn ? 'rgba(196,154,42,0.5)' : 'var(--border)',
                    position: 'relative', transition: 'background 0.2s', flexShrink: 0,
                  }}>
                    <div style={{
                      position: 'absolute', top: '3px', left: hazeOn ? '19px' : '3px',
                      width: '14px', height: '14px', borderRadius: '50%',
                      background: hazeOn ? 'rgba(196,154,42,0.95)' : 'var(--text-muted)',
                      transition: 'left 0.2s, background 0.2s',
                    }} />
                  </div>
                </div>
              </button>
            );
          }

          return (
            <EquipmentRow
              key={type}
              type={type}
              cases={cases.length}
              totalLights={totalLights}
              pricePerLight={pricePerLight}
              current={current}
              subtotal={subtotal}
              days={days}
              onChange={n => handleQuantityChange(type, n, totalLights)}
            />
          );
        })}
      </div>

      {/* Navigation */}
      <div className="max-w-lg mt-8">
        {!hasSelection && (
          <div style={{ marginBottom: '10px', fontSize: '11px', color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', letterSpacing: '0.02em', textAlign: 'center' }}>
            Select at least one item to continue
          </div>
        )}
        <div className="flex gap-3">
          <button onClick={onBack} className="flex-1 py-3 text-[12px] tracking-[0.25em] uppercase font-light transition-opacity hover:opacity-60"
            style={{ border: '1px solid var(--border-strong)', color: 'var(--text-secondary)', fontFamily: 'var(--font-josefin)', borderRadius: '6px' }}>
            ← Back
          </button>
          <button
            onClick={onNext}
            disabled={!hasSelection}
            className="flex-1 py-3 text-[12px] tracking-[0.25em] uppercase font-light transition-all"
            style={{
              border: hasSelection ? '1px solid var(--accent-border-strong)' : '1px solid var(--border)',
              background: hasSelection ? 'var(--accent-bg)' : 'transparent',
              color: hasSelection ? 'var(--accent-light)' : 'var(--text-dim)',
              fontFamily: 'var(--font-josefin)',
              borderRadius: '6px',
              cursor: hasSelection ? 'pointer' : 'not-allowed',
              opacity: hasSelection ? 1 : 0.45,
            }}
          >
            Review Quote →
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Step 3: Summary + Confirm ────────────────────────────────────────────────

function Step3Summary({ step1, selection, days, totalPrice, designFeeOverride, onBack, onSaveQuote, onConfirmBooking, isSaving }: {
  step1: Step1Data;
  selection: Record<string, EquipmentSelection>;
  days: number;
  totalPrice: number;
  designFeeOverride: number | null;
  onBack: () => void;
  onSaveQuote: () => void;
  onConfirmBooking: () => void;
  isSaving: boolean;
}) {
  // Invoice number — short stable identifier derived from today + event name hash.
  // Replaced by the real DB invoice_number once the booking is saved.
  const invoiceNumber = useMemo(() => {
    const base = `${step1.eventName || 'draft'}-${step1.startDate || ''}`;
    let h = 0;
    for (let i = 0; i < base.length; i++) h = (h * 31 + base.charCodeAt(i)) & 0xffff;
    return (h % 900 + 100).toString();
  }, [step1.eventName, step1.startDate]);

  const today = new Date();
  const invoiceDate = `${String(today.getMonth() + 1).padStart(2, '0')}/${String(today.getDate()).padStart(2, '0')}/${String(today.getFullYear()).slice(2)}`;

  // Equipment line items — effective per-unit price is `rate × days` so the
  // invoice reads as a flat `qty × price = subtotal` like the company
  // invoice (no separate "× Nd" column).
  const equipmentLineItems = Object.entries(selection).map(([type, sel]) => ({
    description: type === 'Haze' ? 'Haze Machines' : type,
    subtitle: type === 'Haze'
      ? undefined
      : type === 'Pinspot' ? 'Wireless LED Pinspot / Wash Light'
      : type === 'Dacore'  ? 'Wireless LED Pinspot / Wash Light'
      : type === 'AX2'     ? 'Wireless LED Accent Uplight'
      : type === 'AX5'     ? 'Wireless LED Accent Uplight'
      : type === 'Pixel Brick' ? 'Wireless LED Pixel Brick'
      : type === 'Pixel Tube'  ? 'Wireless LED Pixel Tube'
      : type === 'Dual Beam'   ? 'Wireless LED Dual Beam'
      : undefined,
    qty: type === 'Haze' ? 1 : sel.lightCount,
    price: sel.pricePerLight,
    subtotal: sel.lightCount * sel.pricePerLight,
  }));

  // Subtotal of equipment only (used for the design-fee math).
  const equipmentSubtotal = equipmentLineItems.reduce((s, li) => s + li.subtotal, 0);

  // Lighting Design Fee — manual override (from Step 2) wins, else auto 10%/$5k min.
  const designFeeAmount = designFeeOverride ?? calcDesignFee(equipmentSubtotal);

  // Final line-item list with the design fee prepended (only when any
  // equipment is selected — no fee on an empty quote).
  type InvoiceLine = {
    description: string;
    subtitle?: string;
    qty: number;
    price: number;
    subtotal: number;
  };
  const lineItems: InvoiceLine[] = equipmentLineItems.length > 0
    ? ([
        {
          description: 'Lighting Design Fee',
          subtitle: `10% of total project ($${DESIGN_FEE_MIN.toLocaleString()} minimum)`,
          qty: 1,
          price: designFeeAmount,
          subtotal: designFeeAmount,
        } as InvoiceLine,
        ...equipmentLineItems,
      ])
    : [];

  const subtotal = equipmentSubtotal + designFeeAmount;
  const tax = 0;
  const invoiceTotal = subtotal + tax;

  const hasClientAddress = !!(step1.clientAddressLine || step1.clientCity);

  return (
    <div className="max-w-2xl">
      {/* Invoice card */}
      <div
        style={{
          background: '#ffffff',
          color: '#16110a',
          border: '1px solid rgba(20,16,8,0.12)',
          borderRadius: '14px',
          boxShadow: '0 24px 64px rgba(0,0,0,0.45), 0 0 0 1px rgba(196,154,42,0.10)',
          overflow: 'hidden',
          fontFamily: 'var(--font-urbanist)',
        }}
      >
        {/* Header */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '16px',
          padding: '28px 28px 22px',
          borderBottom: '1px solid rgba(20,16,8,0.08)',
        }}>
          <div>
            <div style={{
              fontFamily: 'var(--font-josefin)',
              fontSize: '10px',
              letterSpacing: '0.34em',
              textTransform: 'uppercase',
              fontWeight: 500,
              color: '#8a5d00',
              marginBottom: '4px',
            }}>
              Demo Event Ops
            </div>
            <div style={{
              fontFamily: 'var(--font-josefin)',
              fontSize: '22px',
              fontWeight: 300,
              letterSpacing: '0.04em',
              color: '#16110a',
              lineHeight: 1,
            }}>
              Creative
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{
              fontFamily: 'var(--font-josefin)',
              fontSize: '16px',
              fontWeight: 400,
              color: '#16110a',
              lineHeight: 1.15,
              marginBottom: '3px',
            }}>
              {step1.eventName || 'New Event'}
            </div>
            <div className="tnum" style={{
              fontFamily: 'var(--font-josefin)',
              fontSize: '11px',
              color: '#6e6553',
              letterSpacing: '0.06em',
            }}>
              Invoice #{invoiceNumber} · {invoiceDate}
            </div>
          </div>
        </div>

        {/* To / From */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '16px',
          padding: '22px 28px',
          borderBottom: '1px solid rgba(20,16,8,0.08)',
        }}>
          <div>
            <div style={{
              fontFamily: 'var(--font-josefin)',
              fontSize: '9px',
              letterSpacing: '0.24em',
              textTransform: 'uppercase',
              color: '#8a5d00',
              fontWeight: 500,
              marginBottom: '8px',
            }}>
              To
            </div>
            <div style={{ fontSize: '13px', fontWeight: 500, color: '#16110a', marginBottom: '3px' }}>
              {step1.clientName || '—'}
            </div>
            {step1.clientPhone && (
              <div className="tnum" style={{ fontSize: '11.5px', color: '#56503f', lineHeight: 1.4 }}>
                {step1.clientPhone}
              </div>
            )}
            {step1.clientEmail && (
              <div style={{ fontSize: '11.5px', color: '#56503f', lineHeight: 1.4, wordBreak: 'break-word' }}>
                {step1.clientEmail}
              </div>
            )}
            {hasClientAddress && (
              <div style={{ fontSize: '11.5px', color: '#56503f', marginTop: '6px', lineHeight: 1.4 }}>
                {step1.clientAddressLine && <div>{step1.clientAddressLine}</div>}
                {(step1.clientCity || step1.clientState || step1.clientZip) && (
                  <div>
                    {[step1.clientCity, step1.clientState].filter(Boolean).join(', ')}
                    {step1.clientZip ? ` ${step1.clientZip}` : ''}
                  </div>
                )}
                {step1.clientCountry && <div>{step1.clientCountry}</div>}
              </div>
            )}
          </div>
          <div>
            <div style={{
              fontFamily: 'var(--font-josefin)',
              fontSize: '9px',
              letterSpacing: '0.24em',
              textTransform: 'uppercase',
              color: '#8a5d00',
              fontWeight: 500,
              marginBottom: '8px',
            }}>
              From
            </div>
            <div style={{ fontSize: '13px', fontWeight: 500, color: '#16110a', marginBottom: '3px' }}>
              Demo Event Ops
            </div>
            <div className="tnum" style={{ fontSize: '11.5px', color: '#56503f', lineHeight: 1.4 }}>
              (555) 010-2400
            </div>
            <div style={{ fontSize: '11.5px', color: '#56503f', lineHeight: 1.4 }}>
              bookings@example.com
            </div>
            <div style={{ fontSize: '11.5px', color: '#56503f', marginTop: '6px', lineHeight: 1.4 }}>
              100 Production Way, Suite 200<br />
              Orlando, FL 32801<br />
              USA
            </div>
          </div>
        </div>

        {/* Line items */}
        <div style={{ padding: '0 10px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <thead>
              <tr style={{ color: '#8a5d00' }}>
                <th style={{ padding: '12px 10px', textAlign: 'left', fontFamily: 'var(--font-josefin)', fontSize: '9.5px', letterSpacing: '0.18em', textTransform: 'uppercase', fontWeight: 500, borderBottom: '1px solid rgba(20,16,8,0.12)' }}>
                  Description
                </th>
                <th style={{ padding: '12px 10px', textAlign: 'right', fontFamily: 'var(--font-josefin)', fontSize: '9.5px', letterSpacing: '0.18em', textTransform: 'uppercase', fontWeight: 500, borderBottom: '1px solid rgba(20,16,8,0.12)', whiteSpace: 'nowrap' }}>
                  Qty/Hrs
                </th>
                <th style={{ padding: '12px 10px', textAlign: 'right', fontFamily: 'var(--font-josefin)', fontSize: '9.5px', letterSpacing: '0.18em', textTransform: 'uppercase', fontWeight: 500, borderBottom: '1px solid rgba(20,16,8,0.12)', whiteSpace: 'nowrap' }}>
                  Price
                </th>
                <th style={{ padding: '12px 10px', textAlign: 'right', fontFamily: 'var(--font-josefin)', fontSize: '9.5px', letterSpacing: '0.18em', textTransform: 'uppercase', fontWeight: 500, borderBottom: '1px solid rgba(20,16,8,0.12)', whiteSpace: 'nowrap' }}>
                  Subtotal
                </th>
              </tr>
            </thead>
            <tbody>
              {lineItems.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: '28px 10px', textAlign: 'center', color: '#9a9183', fontStyle: 'italic', fontSize: '12px' }}>
                    No equipment selected.
                  </td>
                </tr>
              ) : (
                lineItems.map((li, i) => {
                  const isDesignFee = li.description === 'Lighting Design Fee';
                  return (
                    <tr key={i}>
                      <td style={{ padding: '11px 10px', borderBottom: '1px solid rgba(20,16,8,0.06)', verticalAlign: 'top' }}>
                        <div style={{ fontSize: '13px', color: isDesignFee ? '#8a5d00' : '#16110a', fontWeight: isDesignFee ? 500 : 400, lineHeight: 1.3 }}>
                          {li.description}
                        </div>
                        {li.subtitle && (
                          <div style={{ fontSize: '10.5px', color: '#807767', marginTop: '3px', fontStyle: 'italic', lineHeight: 1.35 }}>
                            {li.subtitle}
                          </div>
                        )}
                      </td>
                      <td className="tnum" style={{ padding: '11px 10px', borderBottom: '1px solid rgba(20,16,8,0.06)', textAlign: 'right', fontSize: '13px', color: '#56503f', whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                        {li.qty}
                      </td>
                      <td className="tnum" style={{ padding: '11px 10px', borderBottom: '1px solid rgba(20,16,8,0.06)', textAlign: 'right', fontSize: '13px', color: '#56503f', whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                        ${li.price.toLocaleString()}
                      </td>
                      <td className="tnum" style={{ padding: '11px 10px', borderBottom: '1px solid rgba(20,16,8,0.06)', textAlign: 'right', fontSize: '13px', color: '#16110a', fontWeight: 500, whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                        ${li.subtotal.toLocaleString()}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Totals */}
        <div style={{ padding: '16px 28px 24px', borderTop: '2px solid rgba(20,16,8,0.12)' }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '4px' }}>
            <div style={{ minWidth: '200px', display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#56503f' }}>
              <span>Subtotal</span>
              <span className="tnum">${subtotal.toLocaleString()}</span>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '10px' }}>
            <div style={{ minWidth: '200px', display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#56503f' }}>
              <span>Tax</span>
              <span className="tnum">${tax.toLocaleString()}</span>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '10px', borderTop: '1px solid rgba(20,16,8,0.12)' }}>
            <div style={{ minWidth: '200px', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontFamily: 'var(--font-josefin)', fontSize: '10px', letterSpacing: '0.22em', textTransform: 'uppercase', color: '#8a5d00', fontWeight: 500 }}>Total</span>
              <span className="tnum" style={{ fontFamily: 'var(--font-josefin)', fontSize: '22px', color: '#16110a', fontWeight: 400, letterSpacing: '0.01em' }}>
                ${invoiceTotal.toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        {/* Payment plan placeholder */}
        <div style={{ padding: '18px 28px', borderTop: '1px solid rgba(20,16,8,0.08)', background: 'rgba(138,93,0,0.03)' }}>
          <div style={{
            fontFamily: 'var(--font-josefin)',
            fontSize: '9.5px',
            letterSpacing: '0.24em',
            textTransform: 'uppercase',
            color: '#8a5d00',
            fontWeight: 500,
            marginBottom: '6px',
          }}>
            Payment Plan
          </div>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)',
            gap: '12px',
            fontSize: '11px',
            color: '#6e6553',
          }}>
            <div>
              <div style={{ fontFamily: 'var(--font-josefin)', fontSize: '9px', letterSpacing: '0.16em', textTransform: 'uppercase', color: '#807767', marginBottom: '3px' }}>Status</div>
              <div style={{ fontSize: '12px', color: '#16110a' }}>Pending</div>
            </div>
            <div>
              <div style={{ fontFamily: 'var(--font-josefin)', fontSize: '9px', letterSpacing: '0.16em', textTransform: 'uppercase', color: '#807767', marginBottom: '3px' }}>Due Date</div>
              <div className="tnum" style={{ fontSize: '12px', color: '#16110a' }}>
                {step1.startDate ? new Date(step1.startDate + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
              </div>
            </div>
            <div>
              <div style={{ fontFamily: 'var(--font-josefin)', fontSize: '9px', letterSpacing: '0.16em', textTransform: 'uppercase', color: '#807767', marginBottom: '3px' }}>Amount Due</div>
              <div className="tnum" style={{ fontSize: '12px', color: '#16110a', fontWeight: 500 }}>
                ${invoiceTotal.toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Notes pinned below the invoice */}
      {step1.notes && (
        <div
          style={{
            marginTop: '14px',
            padding: '14px 18px',
            background: 'var(--surface)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '12px',
          }}
        >
          <div className="section-overline" style={{ marginBottom: '6px' }}>Internal Notes</div>
          <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', fontStyle: 'italic', lineHeight: 1.5 }}>
            {step1.notes}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-col sm:flex-row gap-3 mt-6">
        <button
          onClick={onBack}
          className="btn-premium"
          style={{ padding: '14px 24px', justifyContent: 'center' }}
        >
          ← Back
        </button>
        <button
          onClick={onSaveQuote}
          disabled={isSaving}
          className="btn-premium"
          style={{ flex: 1, padding: '14px 24px', justifyContent: 'center', opacity: isSaving ? 0.5 : 1 }}
        >
          {isSaving && <Loader2 size={12} className="animate-spin" />}
          Save as Quote
        </button>
        <button
          onClick={onConfirmBooking}
          disabled={isSaving}
          className="btn-accent"
          style={{ flex: 1, padding: '14px 24px', justifyContent: 'center', opacity: isSaving ? 0.5 : 1 }}
        >
          {isSaving && <Loader2 size={12} className="animate-spin" />}
          Confirm Booking
        </button>
      </div>
    </div>
  );
}

// ─── Booking list ─────────────────────────────────────────────────────────────

function BookingList({ onNew, onEditInFlow }: {
  onNew: () => void;
  onEditInFlow?: (b: Booking) => void;
}) {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading]   = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);

  useEffect(() => {
    supabase.from('bookings').select('*').order('created_at', { ascending: false })
      .then(({ data }) => { if (data) setBookings(data as Booking[]); setLoading(false); });
  }, []);

  const filtered = statusFilter === 'all' ? bookings : bookings.filter(b => b.status === statusFilter);

  function formatDate(d?: string) {
    if (!d) return null;
    return new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  return (
    <div>
      {/* Status filter tabs */}
      <div style={{ display: 'flex', gap: '4px', marginBottom: '24px', flexWrap: 'wrap' }}>
        {(['all', 'inquiry', 'quoted', 'confirmed', 'cancelled'] as const).map(s => {
          const config = s !== 'all' ? STATUS_CONFIG[s] : null;
          return (
            <button key={s} onClick={() => setStatusFilter(s)}
              className="px-3 py-1.5 text-[11px] tracking-[0.15em] uppercase font-light transition-all"
              style={{
                fontFamily: 'var(--font-josefin)',
                borderRadius: '6px',
                border: statusFilter === s
                  ? `1px solid ${config?.color ?? 'var(--border-strong)'}`
                  : '1px solid var(--border)',
                color: statusFilter === s
                  ? (config?.color ?? 'var(--text-primary)')
                  : 'var(--text-muted)',
              }}>
              {s === 'all' ? 'All' : config?.label ?? s}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 size={16} className="animate-spin" style={{ color: 'var(--text-dim)' }} />
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: 'center', paddingTop: '48px', color: 'var(--text-dim)', fontSize: '13px', fontFamily: 'var(--font-urbanist)', fontWeight: 200 }}>
          No bookings found.
        </div>
      ) : (
        <div>
          {filtered.map(b => {
            const cfg = STATUS_CONFIG[b.status];
            return (
              <div
                key={b.id}
                onClick={() => setSelectedBooking(b)}
                className="transition-colors hover:bg-white/[0.02]"
                style={{ borderBottom: '1px solid var(--border-subtle)', padding: '16px 12px', cursor: 'pointer', borderRadius: '6px' }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
                  <div className="min-w-0 flex-1">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '4px' }}>
                      <span style={{ fontSize: '15px', fontWeight: 300, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.03em' }}>
                        {b.event_name}
                      </span>
                      <span className="text-[11px] tracking-[0.12em] uppercase font-light px-2 py-0.5"
                        style={{ color: cfg?.color, border: `1px solid ${cfg?.color}30`, fontFamily: 'var(--font-josefin)', borderRadius: '4px' }}>
                        {cfg?.label ?? b.status}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '13px', fontWeight: 200, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
                        {b.client_name}
                      </span>
                      {b.event_start_date && (
                        <span style={{ fontSize: '13px', fontWeight: 200, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)' }}>
                          {formatDate(b.event_start_date)}
                        </span>
                      )}
                      <span style={{ fontSize: '13px', fontWeight: 200, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
                        {b.primary_shop}
                      </span>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    {b.total_price != null && (
                      <div style={{ fontSize: '20px', fontWeight: 200, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)' }}>
                        ${b.total_price.toLocaleString()}
                      </div>
                    )}
                    {b.event_id && (
                      <Link href={`/events/${b.event_id}`}
                        onClick={e => e.stopPropagation()}
                        style={{ fontSize: '11px', letterSpacing: '0.18em', textTransform: 'uppercase', color: 'rgba(120,180,220,0.7)', fontFamily: 'var(--font-josefin)', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '6px', justifyContent: 'flex-end' }}>
                        Board <ExternalLink size={11} strokeWidth={1.5} />
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Booking detail modal */}
      <AnimatePresence>
        {selectedBooking && (
          <BookingDetailModal
            booking={selectedBooking}
            onClose={() => setSelectedBooking(null)}
            onSave={async (patch) => {
              const { data, error } = await supabase
                .from('bookings')
                .update({ ...patch, last_updated_at: new Date().toISOString() })
                .eq('id', selectedBooking.id)
                .select()
                .single();
              if (error) throw error;
              const updated = data as Booking;
              setBookings(prev => prev.map(b => b.id === updated.id ? updated : b));
              setSelectedBooking(updated);
            }}
            onDelete={async () => {
              const { error } = await supabase.from('bookings').delete().eq('id', selectedBooking.id);
              if (error) throw error;
              setBookings(prev => prev.filter(b => b.id !== selectedBooking.id));
              setSelectedBooking(null);
            }}
            onEditInFlow={onEditInFlow ? () => {
              onEditInFlow(selectedBooking);
              setSelectedBooking(null);
            } : undefined}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Booking detail modal ─────────────────────────────────────────────────────

function BookingDetailModal({
  booking: b, onClose, onSave, onDelete, onEditInFlow,
}: {
  booking: Booking;
  onClose: () => void;
  onSave: (patch: Partial<Booking>) => Promise<void>;
  onDelete: () => Promise<void>;
  onEditInFlow?: () => void;
}) {
  const cfg = STATUS_CONFIG[b.status];
  const formatDate = (d?: string | null) => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '—';

  // Pull equipment_selection if present
  const equipment = (b as unknown as { equipment_selection?: Record<string, { lightCount: number; pricePerLight: number; cases: string[] }> }).equipment_selection ?? null;
  const equipmentEntries = equipment ? Object.entries(equipment) : [];

  // Edit state
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [draft, setDraft] = useState({
    event_name: b.event_name ?? '',
    client_name: b.client_name ?? '',
    client_contact: b.client_contact ?? '',
    event_type: b.event_type ?? '',
    event_start_date: b.event_start_date ?? '',
    event_end_date: b.event_end_date ?? '',
    venue: b.venue ?? '',
    budget: b.budget != null ? String(b.budget) : '',
    notes: b.notes ?? '',
    primary_shop: b.primary_shop ?? 'Orlando',
    status: b.status,
  });

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await onSave({
        event_name: draft.event_name,
        client_name: draft.client_name,
        client_contact: draft.client_contact || undefined,
        event_type: draft.event_type || undefined,
        event_start_date: draft.event_start_date || undefined,
        event_end_date: draft.event_end_date || undefined,
        venue: draft.venue || undefined,
        budget: draft.budget ? Number(draft.budget.replace(/[^0-9.]/g, '')) || undefined : undefined,
        notes: draft.notes || undefined,
        primary_shop: draft.primary_shop as Shop,
        status: draft.status,
      });
      setEditing(false);
      notifySuccess('Booking updated');
    } catch (err) {
      console.error(err);
      const msg = err instanceof Error ? err.message : 'Failed to save changes';
      setError(msg);
      notifyError('Save failed', msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    setError(null);
    try {
      await onDelete();
      notifySuccess('Booking deleted');
    } catch (err) {
      console.error(err);
      const msg = err instanceof Error ? err.message : 'Failed to delete booking';
      setError(msg);
      notifyError('Delete failed', msg);
      setDeleting(false);
    }
  }

  const inputStyle: React.CSSProperties = {
    width: '100%',
    background: 'rgba(255,255,255,0.04)',
    border: '1px solid rgba(255,255,255,0.12)',
    color: 'rgba(255,255,255,0.95)',
    borderRadius: '8px',
    fontFamily: 'var(--font-urbanist)',
    fontWeight: 300,
    fontSize: '13px',
    padding: '8px 10px',
    outline: 'none',
  };

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center px-4 py-8"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <div
        className="absolute inset-0"
        style={{ background: 'rgba(7,12,14,0.92)', backdropFilter: 'blur(20px)' }}
        onClick={() => { if (!editing && !deleting) onClose(); }}
      />
      <motion.div
        className="relative w-full max-w-xl max-h-full overflow-y-auto"
        initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 8, opacity: 0 }}
        transition={{ type: 'spring', damping: 30, stiffness: 320 }}
        style={{
          background: 'rgba(255,255,255,0.03)',
          backdropFilter: 'blur(40px) saturate(180%)',
          WebkitBackdropFilter: 'blur(40px) saturate(180%)',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: '16px',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06), 0 12px 60px rgba(0,0,0,0.6)',
          padding: '28px 28px 24px',
        }}
      >
        {/* Close */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 transition-opacity hover:opacity-60"
          style={{ color: 'rgba(255,255,255,0.5)' }}
        >
          <X size={16} strokeWidth={1.5} />
        </button>

        {/* Header */}
        <div style={{ marginBottom: '24px' }}>
          <div style={{ fontSize: '11px', letterSpacing: '0.32em', textTransform: 'uppercase', fontWeight: 400, color: 'var(--accent)', fontFamily: 'var(--font-josefin)', marginBottom: '10px', opacity: 0.85 }}>
            Booking
          </div>
          {editing ? (
            <input
              value={draft.event_name}
              onChange={e => setDraft({ ...draft, event_name: e.target.value })}
              placeholder="Event name"
              style={{ ...inputStyle, fontSize: '20px', fontFamily: 'var(--font-josefin)', fontWeight: 200, padding: '10px 12px', marginBottom: '10px' }}
            />
          ) : (
            <h2 style={{ fontSize: '26px', fontWeight: 200, letterSpacing: '0.02em', color: '#ffffff', fontFamily: 'var(--font-josefin)', marginBottom: '10px', lineHeight: 1.15 }}>
              {b.event_name}
            </h2>
          )}
          <div className="flex items-center gap-2 flex-wrap">
            {editing ? (
              <>
                <select
                  value={draft.status}
                  onChange={e => setDraft({ ...draft, status: e.target.value as Booking['status'] })}
                  style={{ ...inputStyle, width: 'auto', padding: '6px 10px', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.12em', fontFamily: 'var(--font-josefin)' }}
                >
                  {(['inquiry', 'quoted', 'confirmed', 'cancelled'] as const).map(s => (
                    <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>
                  ))}
                </select>
                <select
                  value={draft.primary_shop}
                  onChange={e => setDraft({ ...draft, primary_shop: e.target.value as Shop })}
                  style={{ ...inputStyle, width: 'auto', padding: '6px 10px', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.12em', fontFamily: 'var(--font-josefin)' }}
                >
                  {SHOPS.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </>
            ) : (
              <>
                <span className="text-[11px] tracking-[0.16em] uppercase font-light px-2.5 py-1"
                  style={{ color: cfg?.color, border: `1px solid ${cfg?.color}50`, background: `${cfg?.color}12`, fontFamily: 'var(--font-josefin)', borderRadius: '6px' }}>
                  {cfg?.label ?? b.status}
                </span>
                <span style={{ fontSize: '12px', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.5)', fontFamily: 'var(--font-josefin)' }}>
                  {b.primary_shop}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Total price */}
        {b.total_price != null && !editing && (
          <div style={{
            background: 'rgba(196,154,42,0.08)',
            border: '1px solid rgba(196,154,42,0.2)',
            borderRadius: '12px',
            padding: '16px 18px',
            marginBottom: '24px',
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
          }}>
            <span style={{ fontSize: '11px', letterSpacing: '0.28em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.7)', fontFamily: 'var(--font-josefin)' }}>
              Total Quote
            </span>
            <span style={{ fontSize: '28px', fontWeight: 200, color: 'var(--accent)', fontFamily: 'var(--font-josefin)' }}>
              ${b.total_price.toLocaleString()}
            </span>
          </div>
        )}

        {/* Details grid */}
        <div className="space-y-4" style={{ marginBottom: '24px' }}>
          {editing ? (
            <>
              <EditRow label="Client">
                <input value={draft.client_name} onChange={e => setDraft({ ...draft, client_name: e.target.value })} style={inputStyle} />
              </EditRow>
              <EditRow label="Contact">
                <input value={draft.client_contact} onChange={e => setDraft({ ...draft, client_contact: e.target.value })} style={inputStyle} placeholder="Phone or email" />
              </EditRow>
              <EditRow label="Event Type">
                <select value={draft.event_type} onChange={e => setDraft({ ...draft, event_type: e.target.value })} style={inputStyle}>
                  <option value="">— Select —</option>
                  {EVENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </EditRow>
              <EditRow label="Start Date">
                <input type="date" value={draft.event_start_date} onChange={e => setDraft({ ...draft, event_start_date: e.target.value })} style={{ ...inputStyle, colorScheme: 'dark' }} />
              </EditRow>
              <EditRow label="End Date">
                <input type="date" value={draft.event_end_date} onChange={e => setDraft({ ...draft, event_end_date: e.target.value })} style={{ ...inputStyle, colorScheme: 'dark' }} />
              </EditRow>
              <EditRow label="Venue">
                <input value={draft.venue} onChange={e => setDraft({ ...draft, venue: e.target.value })} style={inputStyle} />
              </EditRow>
              <EditRow label="Budget">
                <input value={draft.budget} onChange={e => setDraft({ ...draft, budget: e.target.value })} style={inputStyle} placeholder="e.g. $5,000" />
              </EditRow>
              <EditRow label="Notes" multiline>
                <textarea
                  value={draft.notes}
                  onChange={e => setDraft({ ...draft, notes: e.target.value })}
                  rows={3}
                  style={{ ...inputStyle, resize: 'vertical' }}
                />
              </EditRow>
            </>
          ) : (
            <>
              <DetailRow label="Client" value={b.client_name} />
              {b.client_contact && <DetailRow label="Contact" value={b.client_contact} />}
              <DetailRow label="Event Type" value={b.event_type ?? '—'} />
              <DetailRow label="Dates" value={`${formatDate(b.event_start_date)}${b.event_end_date && b.event_end_date !== b.event_start_date ? ` → ${formatDate(b.event_end_date)}` : ''}`} />
              {b.venue && <DetailRow label="Venue" value={b.venue} />}
              {b.budget != null && <DetailRow label="Budget" value={String(b.budget)} />}
              {b.notes && <DetailRow label="Notes" value={b.notes} multiline />}
            </>
          )}
        </div>

        {/* Equipment breakdown */}
        {equipmentEntries.length > 0 && !editing && (
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '20px', marginBottom: '20px' }}>
            <div style={{ fontSize: '11px', letterSpacing: '0.28em', textTransform: 'uppercase', fontWeight: 400, color: 'var(--accent)', fontFamily: 'var(--font-josefin)', marginBottom: '14px', opacity: 0.85 }}>
              Equipment
            </div>
            <div className="space-y-2">
              {equipmentEntries.map(([type, sel]) => (
                <div key={type} className="flex justify-between items-baseline" style={{ fontSize: '13px', fontFamily: 'var(--font-urbanist)', fontWeight: 300 }}>
                  <span style={{ color: 'rgba(255,255,255,0.85)' }}>
                    {type === 'Haze' ? 'Haze Machines' : `${type} × ${sel.lightCount}`}
                  </span>
                  <span style={{ color: 'rgba(255,255,255,0.55)', fontFamily: 'var(--font-josefin)' }}>
                    ${sel.pricePerLight}/{type === 'Haze' ? 'day' : 'light'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Error */}
        {error && (
          <div style={{ fontSize: '12px', color: '#ff8888', fontFamily: 'var(--font-urbanist)', marginBottom: '12px' }}>
            {error}
          </div>
        )}

        {/* Action bar */}
        {confirmDelete ? (
          <div style={{
            border: '1px solid rgba(255,100,100,0.3)',
            background: 'rgba(255,100,100,0.06)',
            borderRadius: '12px',
            padding: '16px',
          }}>
            <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.85)', fontFamily: 'var(--font-urbanist)', marginBottom: '12px' }}>
              Delete this booking permanently? This cannot be undone.
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmDelete(false)}
                disabled={deleting}
                className="flex-1 py-2.5 text-[11px] tracking-[0.22em] uppercase font-light transition-opacity hover:opacity-70"
                style={{ border: '1px solid rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.7)', fontFamily: 'var(--font-josefin)', borderRadius: '8px' }}
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex-1 py-2.5 text-[11px] tracking-[0.22em] uppercase font-light flex items-center justify-center gap-2 transition-opacity hover:opacity-80"
                style={{ background: 'rgba(255,100,100,0.15)', border: '1px solid rgba(255,100,100,0.45)', color: 'rgba(255,140,140,0.95)', fontFamily: 'var(--font-josefin)', borderRadius: '8px' }}
              >
                {deleting && <Loader2 size={11} className="animate-spin" />}
                {deleting ? 'Deleting' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        ) : editing ? (
          <div className="flex gap-2">
            <button
              onClick={() => { setEditing(false); setError(null); }}
              disabled={saving}
              className="flex-1 py-3 text-[11px] tracking-[0.22em] uppercase font-light transition-opacity hover:opacity-70"
              style={{ border: '1px solid rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.7)', fontFamily: 'var(--font-josefin)', borderRadius: '10px' }}
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex-1 py-3 text-[11px] tracking-[0.22em] uppercase font-light flex items-center justify-center gap-2 transition-all hover:brightness-110"
              style={{
                background: 'linear-gradient(135deg, rgba(196,154,42,0.22) 0%, rgba(196,154,42,0.1) 100%)',
                border: '1px solid rgba(196,154,42,0.5)',
                color: '#ffffff',
                fontFamily: 'var(--font-josefin)',
                borderRadius: '10px',
                boxShadow: '0 4px 24px rgba(196,154,42,0.18), inset 0 1px 0 rgba(255,255,255,0.08)',
              }}
            >
              {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} strokeWidth={2} />}
              {saving ? 'Saving' : 'Save Changes'}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex gap-2 items-center">
              <button
                onClick={() => setConfirmDelete(true)}
                className="flex items-center justify-center w-11 h-11 transition-all hover:brightness-110"
                style={{ border: '1px solid rgba(255,100,100,0.3)', color: 'rgba(255,140,140,0.85)', borderRadius: '10px', flexShrink: 0 }}
                title="Delete booking"
              >
                <Trash2 size={14} strokeWidth={1.5} />
              </button>
              <button
                onClick={() => setEditing(true)}
                className="flex items-center justify-center gap-2 px-4 h-11 text-[11px] tracking-[0.22em] uppercase font-light transition-all hover:brightness-110"
                style={{
                  border: '1px solid rgba(255,255,255,0.18)',
                  color: 'rgba(255,255,255,0.85)',
                  fontFamily: 'var(--font-josefin)',
                  borderRadius: '10px',
                  background: 'rgba(255,255,255,0.025)',
                }}
              >
                <Pencil size={12} strokeWidth={1.5} />
                Details
              </button>
              {b.event_id && (
                <Link
                  href={`/events/${b.event_id}`}
                  onClick={onClose}
                  className="flex-1 flex items-center justify-center gap-2 h-11 text-[11px] tracking-[0.22em] uppercase font-light transition-all hover:brightness-110"
                  style={{
                    background: 'linear-gradient(135deg, rgba(196,154,42,0.22) 0%, rgba(196,154,42,0.1) 100%)',
                    border: '1px solid rgba(196,154,42,0.5)',
                    color: '#ffffff',
                    fontFamily: 'var(--font-josefin)',
                    borderRadius: '10px',
                    boxShadow: '0 4px 24px rgba(196,154,42,0.18), inset 0 1px 0 rgba(255,255,255,0.08)',
                  }}
                >
                  Open Board
                  <ExternalLink size={12} strokeWidth={1.5} />
                </Link>
              )}
            </div>
            {onEditInFlow && (
              <button
                onClick={onEditInFlow}
                className="flex items-center justify-center gap-2 w-full h-11 text-[11px] tracking-[0.22em] uppercase font-light transition-all hover:brightness-110"
                style={{
                  border: '1px solid rgba(255,255,255,0.14)',
                  color: 'rgba(255,255,255,0.75)',
                  fontFamily: 'var(--font-josefin)',
                  borderRadius: '10px',
                  background: 'rgba(255,255,255,0.02)',
                }}
              >
                Reopen & Rebuild Quote
              </button>
            )}
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}

function EditRow({ label, children, multiline }: { label: string; children: React.ReactNode; multiline?: boolean }) {
  return (
    <div>
      <div style={{ fontSize: '10px', letterSpacing: '0.26em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.55)', fontFamily: 'var(--font-josefin)', fontWeight: 400, marginBottom: '6px' }}>
        {label}
      </div>
      {children}
    </div>
  );
}

function DetailRow({ label, value, multiline }: { label: string; value: string; multiline?: boolean }) {
  return (
    <div className={multiline ? '' : 'flex items-baseline justify-between gap-4'}>
      <div style={{ fontSize: '10px', letterSpacing: '0.26em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.45)', fontFamily: 'var(--font-josefin)', fontWeight: 400, marginBottom: multiline ? '6px' : 0, flexShrink: 0 }}>
        {label}
      </div>
      <div style={{ fontSize: '14px', color: 'rgba(255,255,255,0.9)', fontFamily: 'var(--font-urbanist)', fontWeight: 300, textAlign: multiline ? 'left' : 'right', whiteSpace: multiline ? 'pre-wrap' : 'normal' }}>
        {value}
      </div>
    </div>
  );
}

// ─── Step indicator ───────────────────────────────────────────────────────────

function StepIndicator({ step }: { step: number }) {
  const steps = [
    { n: 1, label: 'Details' },
    { n: 2, label: 'Equipment' },
    { n: 3, label: 'Confirm' },
  ];
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '36px' }}>
      {steps.map((s, idx) => {
        const active = s.n === step;
        const done = s.n < step;
        return (
          <div key={s.n} style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{
                position: 'relative',
                width: '26px', height: '26px', borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                border: active ? '1px solid var(--accent-border-strong)' : done ? '1px solid var(--accent-border)' : '1px solid var(--border)',
                background: active
                  ? 'linear-gradient(180deg, var(--accent-bg), var(--accent-bg-subtle))'
                  : done ? 'var(--accent-bg-subtle)' : 'var(--surface)',
                fontSize: '11px', fontWeight: 500, fontFamily: 'var(--font-josefin)',
                color: active ? 'var(--accent-light)' : done ? 'var(--accent)' : 'var(--text-dim)',
                boxShadow: active ? '0 0 0 4px var(--accent-bg-faint), inset 0 1px 0 rgba(255,255,255,0.08)' : 'inset 0 1px 0 rgba(255,255,255,0.04)',
                transition: 'all 360ms cubic-bezier(0.25,0.46,0.45,0.94)',
              }}>
                {done ? '✓' : s.n}
              </div>
              <span style={{
                fontSize: '11px', letterSpacing: '0.18em', textTransform: 'uppercase',
                fontFamily: 'var(--font-josefin)',
                color: active ? 'var(--text-primary)' : done ? 'var(--text-secondary)' : 'var(--text-dim)',
                fontWeight: active ? 500 : 400,
                transition: 'color 280ms ease',
              }}>
                {s.label}
              </span>
            </div>
            {idx < steps.length - 1 && (
              <div style={{ width: '32px', height: '1px', position: 'relative', background: 'var(--border)' }}>
                <div style={{
                  position: 'absolute', inset: 0,
                  background: 'var(--accent)',
                  transform: done ? 'scaleX(1)' : 'scaleX(0)',
                  transformOrigin: 'left',
                  transition: 'transform 480ms cubic-bezier(0.16,1,0.3,1)',
                }} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const defaultStep1: Step1Data = {
  clientName: '', clientContact: '', clientEmail: '', clientPhone: '',
  clientAddressLine: '', clientCity: '', clientState: '', clientZip: '', clientCountry: 'USA',
  eventName: '', startDate: '', endDate: '',
  venue: '', eventType: '', budget: '', notes: '', shop: 'Orlando',
};

interface PricingSetting { id: string; light_type: string; price_per_day: number; }

function PricingSettingsTab() {
  const [settings, setSettings] = useState<PricingSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [editVals, setEditVals] = useState<Record<string, string>>({});

  useEffect(() => {
    supabase.from('pricing_settings').select('*').order('light_type').then(({ data }) => {
      const d = (data ?? []) as PricingSetting[];
      setSettings(d);
      const vals: Record<string, string> = {};
      d.forEach(s => { vals[s.id] = String(s.price_per_day); });
      setEditVals(vals);
      setLoading(false);
    });
  }, []);

  async function savePrice(s: PricingSetting) {
    const newPrice = parseFloat(editVals[s.id] ?? String(s.price_per_day));
    if (isNaN(newPrice)) return;
    setSaving(s.id);
    await supabase.from('pricing_settings').update({ price_per_day: newPrice, updated_at: new Date().toISOString() }).eq('id', s.id);
    setSettings(prev => prev.map(p => p.id === s.id ? { ...p, price_per_day: newPrice } : p));
    setSaving(null);
  }

  const labelStyle = { fontSize: '11px', letterSpacing: '0.25em', textTransform: 'uppercase' as const, color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' };

  if (loading) return <div className="flex justify-center py-10"><Loader2 size={14} className="animate-spin" style={{ color: 'var(--text-dim)' }} /></div>;

  return (
    <div className="space-y-1 mt-6">
      <div style={{ ...labelStyle, marginBottom: '16px' }}>Price per Light · per Day</div>
      {settings.map(s => (
        <div key={s.id} className="flex items-center justify-between py-3" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
          <span style={{ fontFamily: 'var(--font-josefin)', fontSize: '13px', fontWeight: 300, color: 'var(--text-primary)', letterSpacing: '0.04em' }}>{s.light_type}</span>
          <div className="flex items-center gap-2">
            <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>$</span>
            <input
              type="number"
              min={0}
              value={editVals[s.id] ?? ''}
              onChange={e => setEditVals(prev => ({ ...prev, [s.id]: e.target.value }))}
              onBlur={() => savePrice(s)}
              style={{
                width: '64px', background: 'transparent', border: 'none',
                borderBottom: '1px solid var(--border-strong)', color: 'var(--text-primary)',
                fontFamily: 'var(--font-urbanist)', fontWeight: 200, fontSize: '14px',
                outline: 'none', textAlign: 'right', padding: '0 0 4px 0',
              }}
            />
            {saving === s.id && <Loader2 size={10} className="animate-spin" style={{ color: 'var(--text-muted)' }} />}
          </div>
        </div>
      ))}
      <p style={{ fontSize: '12px', color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', fontWeight: 200, marginTop: '16px' }}>
        Changes apply to new quotes only. Click outside a field to save.
      </p>
    </div>
  );
}

export default function BookingPage() {
  return (
    <AdminGate title="Bookings">
      <BookingPageInner />
    </AdminGate>
  );
}

function BookingPageInner() {
  const [mode, setMode]   = useState<'list' | 'new' | 'pricing'>('list');
  const [step, setStep]   = useState(1);
  const [step1, setStep1] = useState<Step1Data>(defaultStep1);
  const [selection, setSelection] = useState<Record<string, EquipmentSelection>>({});
  // Design fee override — null means "use the auto value", a number means
  // the user has manually set it. Resets to null when starting a fresh quote.
  const [designFeeOverride, setDesignFeeOverride] = useState<number | null>(null);
  const [allCases, setAllCases]   = useState<InventoryCase[]>([]);
  const [unavailableIds, setUnavailableIds] = useState<Set<string>>(new Set());
  const [loadingCases, setLoadingCases]     = useState(false);
  const [isSaving, setIsSaving]   = useState(false);
  // When editing an existing booking, this holds its id so saveBooking
  // updates instead of inserting a duplicate row.
  const [editingBookingId, setEditingBookingId] = useState<string | null>(null);
  // Live prices loaded from pricing_settings — updates whenever the pricing tab is opened.
  const [livePrices, setLivePrices] = useState<Record<string, number>>({});

  // Helper: look up price with pricing_settings first, then LIGHT_PRICES fallback.
  const priceFor = useCallback((type: string): number => {
    return livePrices[type] ?? LIGHT_PRICES[type] ?? 10;
  }, [livePrices]);

  // Load pricing settings on first mount and whenever returning from pricing tab.
  const loadLivePrices = useCallback(async () => {
    const { data } = await supabase.from('pricing_settings').select('light_type, price_per_day');
    if (!data) return;
    const map: Record<string, number> = {};
    for (const row of data as { light_type: string; price_per_day: number }[]) {
      map[row.light_type] = Number(row.price_per_day);
    }
    setLivePrices(map);
  }, []);
  useEffect(() => { loadLivePrices(); }, [loadLivePrices]);
  // Reload prices whenever user exits the pricing tab back to list/new
  useEffect(() => {
    if (mode !== 'pricing') loadLivePrices();
  }, [mode, loadLivePrices]);

  const days = step1.startDate && step1.endDate
    ? daysBetween(step1.startDate, step1.endDate)
    : step1.startDate ? 1 : 1;

  const equipmentSubtotal = Object.entries(selection).reduce((sum, [type, sel]) => {
    return sum + sel.lightCount * priceFor(type);
  }, 0);
  const autoDesignFee = calcDesignFee(equipmentSubtotal);
  // Manual override wins when it's been explicitly set; otherwise follow the
  // automatic 10%/$5k-min value so the fee scales with the quote.
  const designFee = designFeeOverride ?? autoDesignFee;
  const totalPrice = equipmentSubtotal + designFee;

  // Step1 values — but we sometimes need to load availability for a booking
  // that hasn't been committed to step1 state yet (e.g. "Reopen & Rebuild").
  // So accept an override object and an excludeEventId for the edit flow.
  async function loadAvailability(
    override?: { startDate: string; endDate?: string },
    excludeEventId?: string | null,
  ) {
    setLoadingCases(true);
    try {
      const [casesRes, eventsRes] = await Promise.all([
        supabase.from('inventory_cases').select('*').order('sort_order'),
        supabase.from('events').select('id, event_start_date, event_end_date').is('archived_at', null),
      ]);

      const cases = (casesRes.data ?? []) as InventoryCase[];
      setAllCases(cases);

      // If the user hasn't entered dates we can't check for overlaps — show all
      // cases as available rather than blocking the flow.
      const startDate = override?.startDate ?? step1.startDate;
      const endDate = override?.endDate || override?.startDate || step1.endDate || step1.startDate;
      if (!startDate) {
        setUnavailableIds(new Set());
        return;
      }

      // Find overlapping events — excluding the booking's own linked event
      // when editing, so its cases stay visible as available-to-itself.
      const overlappingIds = (eventsRes.data ?? [])
        .filter((e: { id: string; event_start_date?: string; event_end_date?: string }) => {
          if (excludeEventId && e.id === excludeEventId) return false;
          const eStart = e.event_start_date;
          const eEnd   = e.event_end_date ?? e.event_start_date;
          if (!eStart) return false;
          return eStart <= endDate && (eEnd ?? eStart) >= startDate;
        })
        .map((e: { id: string }) => e.id);

      if (overlappingIds.length > 0) {
        const { data: usedCards } = await supabase
          .from('event_cards')
          .select('inventory_case_id')
          .in('event_id', overlappingIds)
          .not('inventory_case_id', 'is', null);
        setUnavailableIds(new Set((usedCards ?? []).map((c: { inventory_case_id: string }) => c.inventory_case_id)));
      } else {
        setUnavailableIds(new Set());
      }
    } catch (err) {
      console.error(err);
      notifyError('Could not load availability', err instanceof Error ? err.message : 'Please try again');
    }
    finally { setLoadingCases(false); }
  }

  async function handleGoToStep2() {
    await loadAvailability();
    setStep(2);
  }

  async function saveBooking(status: 'quoted' | 'confirmed') {
    setIsSaving(true);
    try {
      const equipmentSelection = Object.fromEntries(
        Object.entries(selection).map(([type, sel]) => [type, sel])
      );

      let eventId: string | undefined;

      // If confirming AND this isn't an edit of an already-confirmed booking,
      // create the underlying event and attach cases.
      if (status === 'confirmed' && !editingBookingId) {
        const { data: newEvent, error: evErr } = await supabase
          .from('events')
          .insert({
            name: step1.eventName,
            primary_shop: step1.shop,
            location: step1.venue || null,
            event_start_date: step1.startDate || null,
            event_end_date: step1.endDate || null,
            notes: step1.notes || null,
            last_updated_by: 'Booking System',
            last_updated_at: new Date().toISOString(),
          })
          .select('id')
          .single();

        if (evErr) throw evErr;
        eventId = newEvent.id;

        // Add all selected cases to Invoice stage
        const cardInserts = Object.values(selection).flatMap(sel =>
          sel.cases.map(caseId => ({
            event_id: eventId,
            inventory_case_id: caseId,
            is_custom: false,
            stage: 'invoice',
            last_updated_by: 'Booking System',
            last_updated_at: new Date().toISOString(),
          }))
        );
        if (cardInserts.length > 0) {
          await supabase.from('event_cards').insert(cardInserts);
        }
      }

      const bookingFields = {
        status,
        client_name: step1.clientName,
        client_contact: step1.clientEmail || step1.clientPhone || step1.clientContact || null,
        client_email: step1.clientEmail || null,
        client_phone: step1.clientPhone || null,
        client_address_line: step1.clientAddressLine || null,
        client_city: step1.clientCity || null,
        client_state: step1.clientState || null,
        client_zip: step1.clientZip || null,
        client_country: step1.clientCountry || null,
        event_name: step1.eventName,
        event_start_date: step1.startDate || null,
        event_end_date: step1.endDate || null,
        venue: step1.venue || null,
        event_type: step1.eventType || null,
        budget: step1.budget ? parseFloat(step1.budget) : null,
        notes: step1.notes || null,
        primary_shop: step1.shop,
        equipment_selection: equipmentSelection,
        total_price: totalPrice,
        last_updated_at: new Date().toISOString(),
      };

      // Attempt save with the new fields; if the DB migration hasn't run yet,
      // the new columns will error — retry without them so existing setups keep working.
      async function writeBooking(fields: Record<string, unknown>) {
        if (editingBookingId) {
          return supabase.from('bookings').update(fields).eq('id', editingBookingId);
        }
        return supabase.from('bookings').insert({ ...fields, event_id: eventId ?? null });
      }
      const first = await writeBooking(bookingFields);
      if (first.error && /column .* does not exist/i.test(first.error.message)) {
        // Fallback: strip unknown columns and retry so it still saves.
        const legacy = { ...bookingFields } as Record<string, unknown>;
        delete legacy.client_email;
        delete legacy.client_phone;
        delete legacy.client_address_line;
        delete legacy.client_city;
        delete legacy.client_state;
        delete legacy.client_zip;
        delete legacy.client_country;
        const retry = await writeBooking(legacy);
        if (retry.error) throw retry.error;
      } else if (first.error) {
        throw first.error;
      }

      // Reset and go to list
      setStep1(defaultStep1);
      setSelection({});
      setDesignFeeOverride(null);
      setStep(1);
      setMode('list');
      setEditingBookingId(null);
      notifySuccess(
        status === 'confirmed' ? 'Booking confirmed' : 'Quote saved',
        step1.eventName,
      );
    } catch (err) {
      console.error(err);
      notifyError('Could not save booking', err instanceof Error ? err.message : 'Please try again');
    }
    finally { setIsSaving(false); }
  }

  return (
    <motion.div {...pageAnim} className="min-h-screen" style={{ background: 'var(--bg)' }}>
      <GlobalNav />

      {/* Header */}
      <div className="px-5 pt-8 pb-5 page-enter-v5" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <div className="section-overline" style={{ marginBottom: '8px' }}>
          Sales Pipeline
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h1 className="section-title">
            {mode === 'list' ? 'Booking' : mode === 'pricing' ? 'Pricing' : 'New Booking'}
          </h1>
          <div className="flex items-center gap-2">
            {mode === 'list' && (
              <>
                <button onClick={() => setMode('pricing')}
                  className="px-3 py-2 text-[11px] tracking-[0.2em] uppercase font-light transition-opacity hover:opacity-70"
                  style={{ border: '1px solid var(--border)', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', borderRadius: '6px' }}>
                  Pricing
                </button>
                <button onClick={() => { setMode('new'); setStep(1); }}
                  className="flex items-center gap-1.5 px-3 py-2 text-[11px] tracking-[0.2em] uppercase font-light transition-opacity hover:opacity-70"
                  style={{ border: '1px solid var(--border)', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', borderRadius: '6px' }}>
                  <Plus size={12} strokeWidth={1.5} /> New
                </button>
              </>
            )}
            {(mode === 'new' || mode === 'pricing') && (
              <button onClick={() => { setMode('list'); setStep(1); }}
                className="flex items-center gap-1.5 transition-opacity hover:opacity-50"
                style={{ color: 'var(--text-muted)' }}>
                <X size={14} strokeWidth={1.5} />
              </button>
            )}
          </div>
        </div>
      </div>

      <main className="px-5 py-6 max-w-2xl">
        {mode === 'pricing' ? (
          <PricingSettingsTab />
        ) : mode === 'list' ? (
          <BookingList
            onNew={() => { setMode('new'); setStep(1); setEditingBookingId(null); setStep1(defaultStep1); setSelection({}); setDesignFeeOverride(null); }}
            onEditInFlow={async b => {
              // Pre-populate the step flow with the booking's existing data.
              setEditingBookingId(b.id);
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const ba = b as any;
              setStep1({
                clientName:    b.client_name ?? '',
                clientContact: b.client_contact ?? '',
                clientEmail:   ba.client_email ?? (b.client_contact && /@/.test(b.client_contact) ? b.client_contact : ''),
                clientPhone:   ba.client_phone ?? (b.client_contact && !/@/.test(b.client_contact) ? b.client_contact : ''),
                clientAddressLine: ba.client_address_line ?? '',
                clientCity:    ba.client_city ?? '',
                clientState:   ba.client_state ?? '',
                clientZip:     ba.client_zip ?? '',
                clientCountry: ba.client_country ?? 'USA',
                eventName:     b.event_name ?? '',
                startDate:     b.event_start_date ?? '',
                endDate:       b.event_end_date ?? b.event_start_date ?? '',
                venue:         b.venue ?? '',
                eventType:     b.event_type ?? '',
                budget:        b.budget != null ? String(b.budget) : '',
                notes:         b.notes ?? '',
                shop:          (b.primary_shop ?? 'Orlando') as Shop,
              });
              // Load equipment selection if present on the booking
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const eq = (b as any).equipment_selection as Record<string, EquipmentSelection> | undefined;
              setSelection(eq ?? {});
              setMode('new');
              // Load availability USING the booking's dates directly (step1 state
              // won't have committed yet this tick), and exclude the booking's own
              // linked event so its cases stay visible as editable.
              if (b.event_start_date) {
                await loadAvailability(
                  { startDate: b.event_start_date, endDate: b.event_end_date ?? b.event_start_date ?? undefined },
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  (b as any).event_id ?? null,
                );
              }
              setStep(2);
            }}
          />
        ) : (
          <>
            <StepIndicator step={step} />

            <AnimatePresence mode="wait">
              {step === 1 && (
                <motion.div key="step1" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.2 }}>
                  <Step1Form
                    data={step1}
                    onChange={d => setStep1(prev => ({ ...prev, ...d }))}
                    onNext={handleGoToStep2}
                  />
                </motion.div>
              )}
              {step === 2 && (
                <motion.div key="step2" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.2 }}>
                  {loadingCases ? (
                    <div className="flex justify-center py-16">
                      <Loader2 size={16} className="animate-spin" style={{ color: 'var(--text-dim)' }} />
                    </div>
                  ) : (
                    <Step2Equipment
                      step1={step1}
                      allCases={allCases}
                      unavailableIds={unavailableIds}
                      selection={selection}
                      onChangeSelection={setSelection}
                      days={days}
                      priceFor={priceFor}
                      designFeeOverride={designFeeOverride}
                      onDesignFeeOverride={setDesignFeeOverride}
                      onBack={() => setStep(1)}
                      onNext={() => setStep(3)}
                    />
                  )}
                </motion.div>
              )}
              {step === 3 && (
                <motion.div key="step3" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.2 }}>
                  <Step3Summary
                    step1={step1}
                    selection={selection}
                    days={days}
                    totalPrice={totalPrice}
                    designFeeOverride={designFeeOverride}
                    onBack={() => setStep(2)}
                    onSaveQuote={() => saveBooking('quoted')}
                    onConfirmBooking={() => saveBooking('confirmed')}
                    isSaving={isSaving}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}
      </main>
    </motion.div>
  );
}

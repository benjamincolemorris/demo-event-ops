'use client';

import { use, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Loader2, AlertTriangle, FileText, ChevronDown, X, Share2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import GlobalNav from '@/components/GlobalNav';
import { Event, EventCard, InventoryCase, Stage, STAGE_META, STANDARD_COUNTS } from '@/lib/types';
import { getCaseColor } from '@/lib/caseColors';
import { useToast } from '@/lib/toastContext';
import { LEAD_TECHS } from '@/lib/team';

// Lead tech sign-off options come from the shared roster (lib/team.ts).

// A type counts as a "light" only if it's in STANDARD_COUNTS (the canonical
// list of actual fixture types). Everything else — Tools, First Aid, Circle
// Brackets, Tabletop, Charging, Carts, Poles, Rigging Kit, etc — is support
// equipment and shouldn't be counted or labeled as lights.
function isLightType(type: string): boolean {
  return type in STANDARD_COUNTS;
}

const SHOP_ACCENT: Record<string, string> = {
  Orlando: 'rgba(100,160,210,0.7)',
  Dallas: 'rgba(210,160,80,0.7)',
};

function formatDate(dateStr?: string) {
  if (!dateStr) return null;
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

// An event_card row joined with its inventory_case for rendering
interface ReviewCard {
  eventCardId: string;
  inventoryCaseId?: string;
  isCustom: boolean;
  type: string;
  letter: string;
  displayName: string;
  customColor?: string;
  stage: Stage;
  lightCount: number;
  notes?: string | null;
  dualBeamCoverColor?: string | null;
  images: { id: string; url: string }[];
  shop?: string;
  approvedBy?: string | null;
}

export default function EventReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: eventId } = use(params);
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [event, setEvent] = useState<Event | null>(null);
  const [cards, setCards] = useState<ReviewCard[]>([]);

  // Sign-off state
  const [leadName, setLeadName] = useState('');
  const [leadTyped, setLeadTyped] = useState('');
  const [leadSigned, setLeadSigned] = useState(false);
  const [shopSignedName, setShopSignedName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Share state — feedback after navigator.share / clipboard fallback
  const [shareState, setShareState] = useState<'idle' | 'copied'>('idle');

  const handleShare = useCallback(async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const title = event?.name ? `${event.name} — Load-Out Review` : 'Load-Out Review';
    const text = `Review and sign off on the load-out for ${event?.name ?? 'this event'}.`;
    // Prefer the native share sheet on mobile (offers SMS, AirDrop, etc.).
    // Falls back to clipboard on desktop / unsupported browsers.
    try {
      if (typeof navigator !== 'undefined' && 'share' in navigator) {
        await navigator.share({ title, text, url });
        return;
      }
    } catch (err) {
      // User cancelled the share sheet — not an error.
      if (err instanceof Error && err.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareState('copied');
      setTimeout(() => setShareState('idle'), 2200);
    } catch {
      toast.error('Could not share link', 'Copy the URL from the address bar');
    }
  }, [event?.name, toast]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [eventRes, casesRes, cardsRes] = await Promise.all([
        supabase.from('events').select('*').eq('id', eventId).single(),
        supabase.from('inventory_cases').select('*'),
        supabase
          .from('event_cards')
          .select('*, images:event_card_images(*)')
          .eq('event_id', eventId),
      ]);
      if (eventRes.error) throw eventRes.error;
      const ev = eventRes.data as Event;
      setEvent(ev);

      if (ev.leadtech_signoff_name && ev.leadtech_signoff_typed) {
        setLeadName(ev.leadtech_signoff_name);
        setLeadTyped(ev.leadtech_signoff_typed);
        setLeadSigned(true);
      }
      setShopSignedName(ev.shop_signoff_name ?? null);

      const cases = (casesRes.data ?? []) as InventoryCase[];
      const caseById = new Map(cases.map((c) => [c.id, c]));
      const eventCards = (cardsRes.data ?? []) as EventCard[];

      // Build the review rows. Only include cards with an assigned stage
      // (not the event's private pool) — the lead tech is reviewing what's
      // actually committed to the event.
      const review: ReviewCard[] = [];
      for (const ec of eventCards) {
        if (!ec.stage) continue;
        if (ec.is_custom) {
          review.push({
            eventCardId: ec.id,
            isCustom: true,
            type: 'Custom',
            letter: '',
            displayName: ec.custom_name ?? 'Custom',
            customColor: ec.custom_color ?? undefined,
            stage: ec.stage,
            lightCount: 0,
            notes: ec.notes,
            dualBeamCoverColor: null,
            images: ((ec.images ?? []) as { id: string; url: string }[]).map((img) => ({ id: img.id, url: img.url })),
            approvedBy: ec.approved_by ?? null,
          });
          continue;
        }
        if (!ec.inventory_case_id) continue;
        const inv = caseById.get(ec.inventory_case_id);
        if (!inv) continue;
        review.push({
          eventCardId: ec.id,
          inventoryCaseId: inv.id,
          isCustom: false,
          type: inv.type,
          letter: inv.letter,
          displayName: `${inv.type} ${inv.letter}`,
          stage: ec.stage,
          lightCount: inv.actual_light_count,
          notes: ec.notes,
          dualBeamCoverColor:
            ((ec as unknown as { dual_beam_cover_color?: string }).dual_beam_cover_color) ?? null,
          images: ((ec.images ?? []) as { id: string; url: string }[]).map((img) => ({ id: img.id, url: img.url })),
          shop: inv.shop,
          approvedBy: ec.approved_by ?? null,
        });
      }

      // Sort: by type (using a consistent order), then letter
      const TYPE_ORDER: Record<string, number> = {
        'Pinspot': 1, 'Dacore': 2, 'Pixel Brick': 3, 'AX5': 4, 'AX5 ETC': 5,
        'Pixel Tube': 6, 'AX2': 7, 'Dual Beam': 8, 'Gobo': 9, 'Super Spot': 10,
        'Plutos': 11, 'Chandelier': 12, 'Dome Lights': 13, 'Haze Machines': 14,
      };
      review.sort((a, b) => {
        const ao = TYPE_ORDER[a.type] ?? 99;
        const bo = TYPE_ORDER[b.type] ?? 99;
        if (ao !== bo) return ao - bo;
        return a.letter.localeCompare(b.letter);
      });

      setCards(review);
    } catch (err) {
      console.error('[review] load failed', err);
      toast.error('Could not load review', err instanceof Error ? err.message : 'Please try again');
    } finally {
      setLoading(false);
    }
  }, [eventId, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // ─── Totals ──────────────────────────────────────────────────────────────
  // Each entry carries the underlying cards so the row can expand to show
  // per-case details (notes, photos, cover color, approver). Custom cards
  // are individualized by displayName instead of bundled under "Custom".
  const totals = useMemo(() => {
    type Group = { count: number; cases: number; rows: ReviewCard[]; color: string; isCustom: boolean };
    const lightTypes = new Map<string, Group>();
    const supportTypes = new Map<string, Group>();
    let grandLights = 0;
    let lightCases = 0;
    let supportCases = 0;

    function bucket(map: Map<string, Group>, key: string, color: string, isCustom: boolean, c: ReviewCard) {
      const cur = map.get(key) ?? { count: 0, cases: 0, rows: [], color, isCustom };
      cur.cases += 1;
      cur.count += c.lightCount;
      cur.rows.push(c);
      map.set(key, cur);
    }

    for (const c of cards) {
      if (c.isCustom) {
        // Each custom card shows up under its own user-typed name. Multiple
        // customs sharing a name (e.g. "Confetti Cannon" used twice) group
        // together so the count makes sense.
        bucket(supportTypes, c.displayName, c.customColor ?? '#8888aa', true, c);
        supportCases += 1;
        continue;
      }
      if (isLightType(c.type)) {
        grandLights += c.lightCount;
        lightCases += 1;
        bucket(lightTypes, c.type, getCaseColor(c.type).accent, false, c);
      } else {
        supportCases += 1;
        bucket(supportTypes, c.type, getCaseColor(c.type).accent, false, c);
      }
    }

    // Stage breakdown
    const perStage: Record<Stage, number> = { invoice: 0, charging: 0, prepped: 0, loaded: 0 };
    for (const c of cards) perStage[c.stage] += 1;

    return {
      lightTypes,
      supportTypes,
      perStage,
      grandLights,
      lightCases,
      supportCases,
      grandCases: lightCases + supportCases,
    };
  }, [cards]);

  // ─── Sign-off submit ─────────────────────────────────────────────────────
  async function handleSignOff() {
    if (!leadName || !leadTyped || saving) return;
    setSaving(true);
    try {
      const updates: Record<string, unknown> = {
        leadtech_signoff_name: leadName,
        leadtech_signoff_typed: leadTyped,
      };
      if (shopSignedName) updates.signoff_complete = true;
      const { error } = await supabase.from('events').update(updates).eq('id', eventId);
      if (error) throw error;
      setLeadSigned(true);
      toast.success('Signed off', shopSignedName ? 'Event ready to load' : 'Waiting on shop sign-off');
    } catch (err) {
      console.error('[review] sign-off failed', err);
      toast.error('Sign-off failed', err instanceof Error ? err.message : 'Please try again');
    } finally {
      setSaving(false);
    }
  }

  // ─── Render ──────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
        <GlobalNav />
        <div style={{ padding: '120px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
          <Loader2 size={20} className="animate-spin" style={{ display: 'inline-block' }} />
          <div style={{ marginTop: 14, fontSize: 12, letterSpacing: '0.2em', textTransform: 'uppercase', fontFamily: 'var(--font-josefin)' }}>
            Loading review…
          </div>
        </div>
      </div>
    );
  }

  if (!event) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
        <GlobalNav />
        <div style={{ padding: '120px 24px', textAlign: 'center', color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)' }}>
          Event not found.
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen page-enter" style={{ background: 'var(--bg)' }}>
      <GlobalNav />

      {/* Breadcrumb */}
      <div style={{ maxWidth: 960, margin: '0 auto', width: '100%', padding: '24px 24px 0' }}>
        <Link
          href={`/events/${eventId}`}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 11,
            letterSpacing: '0.2em',
            textTransform: 'uppercase',
            color: 'var(--text-muted)',
            fontFamily: 'var(--font-josefin)',
          }}
        >
          <ArrowLeft size={13} strokeWidth={1.5} />
          Back to Board
        </Link>
      </div>

      {/* Header */}
      <div
        style={{
          maxWidth: 960,
          margin: '0 auto',
          width: '100%',
          padding: '28px 24px 16px',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: 11,
                letterSpacing: '0.32em',
                textTransform: 'uppercase',
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-josefin)',
                marginBottom: 10,
              }}
            >
              Load-Out Review
            </div>
            <h1
              style={{
                fontFamily: 'var(--font-josefin)',
                fontWeight: 100,
                fontSize: 42,
                letterSpacing: '0.01em',
                color: 'var(--text-primary)',
                lineHeight: 1.1,
                margin: 0,
                wordBreak: 'break-word',
              }}
            >
              {event.name}
            </h1>
            <div
              style={{
                marginTop: 10,
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                flexWrap: 'wrap',
                fontSize: 12,
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-josefin)',
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
              }}
            >
              {event.primary_shop && (
                <span style={{ color: SHOP_ACCENT[event.primary_shop] ?? 'var(--text-muted)' }}>
                  {event.primary_shop}
                </span>
              )}
              {event.event_start_date && <span>{formatDate(event.event_start_date)}</span>}
              {event.load_by_date && (
                <span style={{ color: 'var(--accent-light)' }}>
                  Load by {formatDate(event.load_by_date)}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleShare}
            aria-label="Share review page"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '12px 18px',
              borderRadius: 10,
              border: '1px solid var(--accent-border-strong)',
              background: 'var(--accent-bg-strong)',
              color: 'var(--accent-light)',
              fontFamily: 'var(--font-josefin)',
              fontSize: 11,
              letterSpacing: '0.22em',
              textTransform: 'uppercase',
              fontWeight: 500,
              cursor: 'pointer',
              minHeight: 44,
              transition: 'transform 120ms ease, background 200ms ease',
            }}
          >
            {shareState === 'copied' ? <CheckCircle2 size={14} strokeWidth={1.8} /> : <Share2 size={14} strokeWidth={1.8} />}
            {shareState === 'copied' ? 'Link copied' : 'Share'}
          </button>
        </div>
      </div>

      {/* Stage summary strip */}
      <div
        style={{
          maxWidth: 960,
          margin: '0 auto',
          width: '100%',
          padding: '20px 24px 0',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 10,
          }}
        >
          {(['invoice', 'charging', 'prepped', 'loaded'] as Stage[]).map((stage) => {
            const count = totals.perStage[stage];
            const color =
              stage === 'invoice' ? 'rgba(255,255,255,0.55)'
              : stage === 'charging' ? 'rgba(100,160,230,0.85)'
              : stage === 'prepped' ? 'rgba(100,200,130,0.85)'
              : 'rgba(220,190,90,0.92)';
            return (
              <div
                key={stage}
                style={{
                  padding: '12px 14px',
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  background: 'var(--surface)',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    fontSize: 9,
                    letterSpacing: '0.24em',
                    textTransform: 'uppercase',
                    color: 'var(--text-muted)',
                    fontFamily: 'var(--font-josefin)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <span style={{ width: 5, height: 5, borderRadius: '50%', background: color }} />
                  {STAGE_META[stage].label}
                </div>
                <div
                  style={{
                    marginTop: 6,
                    fontSize: 22,
                    fontFamily: 'var(--font-josefin)',
                    fontWeight: 200,
                    color: 'var(--text-primary)',
                  }}
                >
                  {count}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Equipment Totals — expandable rows replace the old standalone manifest */}
      <div style={{ maxWidth: 960, margin: '0 auto', width: '100%', padding: '32px 24px 0' }}>
        <div
          style={{
            padding: '28px 28px 32px',
            borderRadius: 18,
            background: 'linear-gradient(180deg, rgba(196,154,42,0.06), rgba(196,154,42,0.02))',
            border: '1px solid var(--accent-border)',
          }}
        >
          <div
            style={{
              fontSize: 11,
              letterSpacing: '0.32em',
              textTransform: 'uppercase',
              color: 'var(--accent-light)',
              fontFamily: 'var(--font-josefin)',
              marginBottom: 18,
            }}
          >
            Equipment Totals
          </div>

          {totals.lightTypes.size === 0 && totals.supportTypes.size === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', fontStyle: 'italic' }}>
              Add cases to the event to see totals.
            </div>
          ) : (
            <>
              {/* Lights section */}
              {totals.lightTypes.size > 0 && (
                <>
                  <div
                    style={{
                      fontSize: 9,
                      letterSpacing: '0.24em',
                      textTransform: 'uppercase',
                      color: 'var(--text-muted)',
                      fontFamily: 'var(--font-josefin)',
                      marginBottom: 10,
                    }}
                  >
                    Lights
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {Array.from(totals.lightTypes.entries()).map(([type, t]) => (
                      <ExpandableTypeRow
                        key={type}
                        label={type}
                        accent={t.color}
                        cases={t.cases}
                        lights={t.count}
                        showLights
                        rows={t.rows}
                        isCustom={t.isCustom}
                      />
                    ))}
                  </div>
                </>
              )}

              {/* Support / accessories section */}
              {totals.supportTypes.size > 0 && (
                <>
                  <div
                    style={{
                      fontSize: 9,
                      letterSpacing: '0.24em',
                      textTransform: 'uppercase',
                      color: 'var(--text-muted)',
                      fontFamily: 'var(--font-josefin)',
                      margin: `${totals.lightTypes.size > 0 ? '20' : '0'}px 0 10px`,
                    }}
                  >
                    Support & Accessories
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {Array.from(totals.supportTypes.entries()).map(([type, t]) => (
                      <ExpandableTypeRow
                        key={type}
                        label={type}
                        accent={t.color}
                        cases={t.cases}
                        lights={t.count}
                        showLights={false}
                        rows={t.rows}
                        isCustom={t.isCustom}
                      />
                    ))}
                  </div>
                </>
              )}

              {/* Grand total row */}
              <div
                style={{
                  marginTop: 22,
                  paddingTop: 18,
                  borderTop: '1px solid var(--accent-border)',
                  display: 'flex',
                  alignItems: 'baseline',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    letterSpacing: '0.28em',
                    textTransform: 'uppercase',
                    color: 'var(--text-muted)',
                    fontFamily: 'var(--font-josefin)',
                  }}
                >
                  Grand Total
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 20, flexWrap: 'wrap' }}>
                  {totals.grandLights > 0 && (
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                      <span
                        style={{
                          fontSize: 38,
                          color: 'var(--accent-light)',
                          fontFamily: 'var(--font-josefin)',
                          fontWeight: 100,
                          lineHeight: 1,
                          textShadow: '0 0 30px rgba(196,154,42,0.25)',
                        }}
                      >
                        {totals.grandLights}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          color: 'var(--text-muted)',
                          fontFamily: 'var(--font-josefin)',
                          letterSpacing: '0.22em',
                          textTransform: 'uppercase',
                        }}
                      >
                        {totals.grandLights === 1 ? 'Light' : 'Lights'}
                      </span>
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span
                      style={{
                        fontSize: 28,
                        color: 'var(--text-primary)',
                        fontFamily: 'var(--font-josefin)',
                        fontWeight: 100,
                        lineHeight: 1,
                      }}
                    >
                      {totals.grandCases}
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        color: 'var(--text-muted)',
                        fontFamily: 'var(--font-josefin)',
                        letterSpacing: '0.22em',
                        textTransform: 'uppercase',
                      }}
                    >
                      {totals.grandCases === 1 ? 'Case' : 'Cases'}
                    </span>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Lead Tech Sign-off */}
      <div style={{ maxWidth: 960, margin: '0 auto', width: '100%', padding: '32px 24px 120px' }}>
        <div
          style={{
            padding: '28px 28px 32px',
            borderRadius: 18,
            background: leadSigned ? 'rgba(120,200,140,0.04)' : 'var(--surface)',
            border: `1px solid ${leadSigned ? 'rgba(120,200,140,0.32)' : 'var(--border)'}`,
          }}
        >
          <div
            style={{
              fontSize: 11,
              letterSpacing: '0.32em',
              textTransform: 'uppercase',
              color: leadSigned ? 'rgba(120,200,140,0.85)' : 'var(--text-muted)',
              fontFamily: 'var(--font-josefin)',
              marginBottom: 14,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
            }}
          >
            {leadSigned && <CheckCircle2 size={12} strokeWidth={2} />}
            Lead Tech Sign-off
          </div>

          {leadSigned ? (
            <>
              <div
                style={{
                  fontSize: 32,
                  fontFamily: "'Dancing Script', cursive",
                  color: 'rgba(150,220,170,0.95)',
                  textShadow: '0 0 24px rgba(120,200,140,0.25)',
                  padding: '14px 0',
                  borderBottom: '1px dashed rgba(120,200,140,0.3)',
                }}
              >
                {leadTyped}
              </div>
              <div
                style={{
                  marginTop: 10,
                  fontSize: 11,
                  letterSpacing: '0.18em',
                  textTransform: 'uppercase',
                  color: 'var(--text-muted)',
                  fontFamily: 'var(--font-josefin)',
                }}
              >
                Signed by {leadName}
                {shopSignedName && (
                  <>
                    <span style={{ margin: '0 10px', opacity: 0.5 }}>·</span>
                    Shop: {shopSignedName}
                  </>
                )}
              </div>
              {!shopSignedName && (
                <div
                  style={{
                    marginTop: 16,
                    padding: '10px 14px',
                    borderRadius: 10,
                    border: '1px solid rgba(220,190,90,0.3)',
                    background: 'rgba(220,190,90,0.05)',
                    color: 'rgb(230,200,130)',
                    fontSize: 12,
                    fontFamily: 'var(--font-urbanist)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <AlertTriangle size={14} strokeWidth={1.6} />
                  Waiting on shop sign-off before event is fully approved.
                </div>
              )}
            </>
          ) : (
            <>
              <p
                style={{
                  fontSize: 13,
                  color: 'var(--text-muted)',
                  fontFamily: 'var(--font-urbanist)',
                  lineHeight: 1.6,
                  marginBottom: 20,
                  maxWidth: 620,
                }}
              >
                By signing, you confirm you&apos;ve reviewed every case above, the light totals match the quote,
                and the load is ready to leave the shop.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 14, maxWidth: 480 }}>
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: 10,
                      letterSpacing: '0.18em',
                      textTransform: 'uppercase',
                      color: 'var(--text-muted)',
                      fontFamily: 'var(--font-josefin)',
                      marginBottom: 6,
                    }}
                  >
                    Name
                  </label>
                  <select
                    value={leadName}
                    onChange={(e) => setLeadName(e.target.value)}
                    style={{
                      width: '100%',
                      background: 'var(--bg)',
                      border: '1px solid var(--border)',
                      borderRadius: 10,
                      color: 'var(--text-primary)',
                      fontSize: 13,
                      fontFamily: 'var(--font-josefin)',
                      padding: '10px 12px',
                      outline: 'none',
                      colorScheme: 'light dark',
                    }}
                  >
                    <option value="">Select name</option>
                    {LEAD_TECHS.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: 10,
                      letterSpacing: '0.18em',
                      textTransform: 'uppercase',
                      color: 'var(--text-muted)',
                      fontFamily: 'var(--font-josefin)',
                      marginBottom: 6,
                    }}
                  >
                    Signature
                  </label>
                  <input
                    type="text"
                    value={leadTyped}
                    onChange={(e) => setLeadTyped(e.target.value)}
                    placeholder="Type your full name to sign"
                    style={{
                      width: '100%',
                      background: 'transparent',
                      border: 'none',
                      borderBottom: '1.5px solid var(--border)',
                      color: 'var(--text-primary)',
                      fontSize: 26,
                      fontFamily: "'Dancing Script', cursive",
                      padding: '10px 0',
                      outline: 'none',
                    }}
                  />
                </div>

                <button
                  onClick={handleSignOff}
                  disabled={!leadName || !leadTyped || saving}
                  style={{
                    marginTop: 6,
                    padding: '14px 28px',
                    fontSize: 11,
                    letterSpacing: '0.22em',
                    textTransform: 'uppercase',
                    fontFamily: 'var(--font-josefin)',
                    borderRadius: 10,
                    border: '1px solid',
                    borderColor:
                      leadName && leadTyped && !saving ? 'var(--accent-border-strong)' : 'var(--border)',
                    background:
                      leadName && leadTyped && !saving ? 'var(--accent-bg-strong)' : 'var(--surface)',
                    color:
                      leadName && leadTyped && !saving ? 'var(--accent-light)' : 'var(--text-muted)',
                    cursor: leadName && leadTyped && !saving ? 'pointer' : 'not-allowed',
                    opacity: saving ? 0.6 : 1,
                    transition: 'all 220ms ease',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 10,
                  }}
                >
                  {saving && <Loader2 size={13} className="animate-spin" />}
                  {saving ? 'Signing…' : 'Sign Off & Approve'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Expandable type row ─────────────────────────────────────────────────────
// One row per type ("Pinspot", custom card name, etc.). Tap to expand and see
// the individual cases under it with their photos and notes.
function ExpandableTypeRow({
  label,
  accent,
  cases,
  lights,
  showLights,
  rows,
  isCustom,
}: {
  label: string;
  accent: string;
  cases: number;
  lights: number;
  showLights: boolean;
  rows: ReviewCard[];
  isCustom: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const bg = isCustom ? `${accent}10` : getCaseColor(label).bg;
  const border = isCustom ? `${accent}3A` : getCaseColor(label).border;
  const text = isCustom ? accent : getCaseColor(label).text;

  return (
    <div
      style={{
        borderRadius: 10,
        background: bg,
        border: `1px solid ${border}`,
        overflow: 'hidden',
        transition: 'border-color 200ms ease',
      }}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        style={{
          width: '100%',
          padding: '12px 14px',
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          textAlign: 'left',
          color: 'inherit',
          font: 'inherit',
        }}
      >
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: accent, flexShrink: 0 }} />
        <span style={{ fontSize: 13, color: text, fontFamily: 'var(--font-josefin)', letterSpacing: '0.04em', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {label}
        </span>
        <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.08em' }}>
          {cases} {cases === 1 ? 'case' : 'cases'}
        </span>
        {showLights && (
          <span style={{ fontSize: 15, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', fontWeight: 300, minWidth: 70, textAlign: 'right' }}>
            {lights}{' '}
            <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{lights === 1 ? 'light' : 'lights'}</span>
          </span>
        )}
        <ChevronDown
          size={15}
          strokeWidth={1.5}
          style={{
            color: 'var(--text-muted)',
            transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 220ms cubic-bezier(0.16,1,0.3,1)',
          }}
        />
      </button>

      {expanded && (
        <div style={{ padding: '0 12px 12px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {rows.map((card) => (
            <CaseDetailCard key={card.eventCardId} card={card} />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Per-case detail card inside the expanded type row ──────────────────────
function CaseDetailCard({ card }: { card: ReviewCard }) {
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const color = card.isCustom
    ? { accent: card.customColor ?? '#8888aa', bg: 'rgba(120,120,170,0.06)', border: 'rgba(120,120,170,0.22)', text: '#b8b8d0' }
    : getCaseColor(card.type);

  const stageColor =
    card.stage === 'invoice' ? 'rgba(255,255,255,0.55)'
    : card.stage === 'charging' ? 'rgba(100,160,230,0.85)'
    : card.stage === 'prepped' ? 'rgba(100,200,130,0.85)'
    : 'rgba(220,190,90,0.92)';

  const isLight = isLightType(card.type);
  const hasPhotos = card.images && card.images.length > 0;
  const hasNotes = !!card.notes;

  return (
    <>
      <div
        style={{
          borderRadius: 10,
          background: 'var(--surface)',
          border: `1px solid ${color.border}`,
          padding: '12px 14px',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: 14,
              fontFamily: 'var(--font-josefin)',
              fontWeight: 400,
              color: color.text,
              letterSpacing: '0.02em',
            }}
          >
            {card.displayName}
          </span>
          <span
            style={{
              fontSize: 9,
              letterSpacing: '0.22em',
              textTransform: 'uppercase',
              color: stageColor,
              fontFamily: 'var(--font-josefin)',
              padding: '2px 7px',
              borderRadius: 5,
              border: `1px solid ${stageColor}`,
              opacity: 0.9,
            }}
          >
            {STAGE_META[card.stage].label}
          </span>
          {card.shop && (
            <span
              style={{
                fontSize: 10,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color: SHOP_ACCENT[card.shop] ?? 'var(--text-muted)',
                fontFamily: 'var(--font-josefin)',
              }}
            >
              {card.shop}
            </span>
          )}
          <span style={{ flex: 1 }} />
          {isLight && (
            <span style={{ fontSize: 13, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', fontWeight: 300 }}>
              {card.lightCount}
              <span style={{ fontSize: 10, color: 'var(--text-muted)', marginLeft: 4 }}>
                {card.lightCount === 1 ? 'light' : 'lights'}
              </span>
            </span>
          )}
        </div>

        {/* Photos — only render if there are any (no empty placeholder) */}
        {hasPhotos && (
          <div style={{ marginTop: 12 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
                gap: 8,
              }}
            >
              {card.images!.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setLightboxUrl(img.url)}
                  style={{
                    aspectRatio: '4 / 3',
                    borderRadius: 8,
                    overflow: 'hidden',
                    border: '1px solid var(--border)',
                    background: 'var(--bg)',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  <img
                    src={img.url}
                    alt=""
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    loading="lazy"
                  />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Notes */}
        {hasNotes && (
          <div style={{ marginTop: 12 }}>
            <div
              style={{
                fontSize: 9,
                letterSpacing: '0.22em',
                textTransform: 'uppercase',
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-josefin)',
                marginBottom: 6,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <FileText size={10} strokeWidth={1.5} />
              Notes
            </div>
            <div
              style={{
                fontSize: 12,
                lineHeight: 1.6,
                color: 'var(--text-secondary)',
                fontFamily: 'var(--font-urbanist)',
                fontWeight: 300,
                whiteSpace: 'pre-wrap',
                padding: '10px 12px',
                background: 'var(--bg)',
                borderRadius: 8,
                border: '1px solid var(--border)',
              }}
            >
              {card.notes}
            </div>
          </div>
        )}

        {/* Dual Beam cover */}
        {card.dualBeamCoverColor && (
          <div style={{ marginTop: 12, display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 10px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8 }}>
            <span aria-hidden style={{ width: 12, height: 12, borderRadius: '50%', background: card.dualBeamCoverColor.toLowerCase(), border: '1px solid rgba(255,255,255,0.25)' }} />
            <span style={{ fontSize: 11, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.06em' }}>
              {card.dualBeamCoverColor} cover
            </span>
          </div>
        )}

        {/* Approval */}
        {card.approvedBy && (
          <div style={{ marginTop: 10, fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.06em' }}>
            <span style={{ opacity: 0.6 }}>Approved by</span>{' '}
            <span style={{ color: 'var(--text-primary)' }}>{card.approvedBy}</span>
          </div>
        )}
      </div>

      {/* Lightbox — full-screen overlay for tapping a photo */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100,
            background: 'rgba(0,0,0,0.95)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            cursor: 'zoom-out',
          }}
        >
          <img
            src={lightboxUrl}
            alt=""
            style={{
              maxWidth: '100%',
              maxHeight: '100%',
              objectFit: 'contain',
              display: 'block',
              borderRadius: 8,
              boxShadow: '0 24px 64px rgba(0,0,0,0.6)',
            }}
          />
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setLightboxUrl(null); }}
            aria-label="Close"
            style={{
              position: 'absolute',
              top: 20,
              right: 20,
              width: 40,
              height: 40,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(255,255,255,0.08)',
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: 10,
              color: '#fff',
              cursor: 'pointer',
              backdropFilter: 'blur(12px)',
            }}
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>
      )}
    </>
  );
}

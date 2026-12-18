/**
 * Demo workspace seed.
 *
 * Builds a complete, internally-consistent dataset relative to "today" so the
 * demo always has an event loading this weekend, a pipeline of upcoming
 * shows, and a history of past events with returns, receipts and payroll.
 * Every person, client, event and expense here is fictional.
 */

import { DEMO_INVENTORY } from './inventory';
import { getWeekendRange } from '../weekend';
import { getRecentPayPeriods, toISO } from '../payPeriod';
import { receiptImage } from './receiptArt';

/** Bump to force every visitor's browser to re-seed. */
export const SEED_VERSION = 1;

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// Deterministic PRNG so every visitor sees the same workspace.
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable UUID-shaped id from a label, so URLs survive a re-seed. */
function sid(label: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < label.length; i++) {
    h1 = Math.imul(h1 ^ label.charCodeAt(i), 16777619);
    h2 = Math.imul(h2 ^ label.charCodeAt(i), 2246822519);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  const s = hex(h1) + hex(h2) + hex(h1 ^ h2) + hex(Math.imul(h2, 31) ^ h1);
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-a${s.slice(17, 20)}-${s.slice(20, 32)}`;
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}
const day = (d: Date) => toISO(d);
function at(d: Date, hour: number, minute = 0): string {
  const r = new Date(d);
  r.setHours(hour, minute, 0, 0);
  return r.toISOString();
}

// ─── Event plan ────────────────────────────────────────────────────────────

interface EventPlan {
  key: string;
  name: string;
  location: string;
  shop: 'Orlando' | 'Dallas';
  /** Days from today to event start (negative = past). Ignored if `weekend` is set. */
  start?: number;
  /** Anchor to this weekend: 0 = Friday, 1 = Saturday. */
  weekend?: 0 | 1;
  length: number;
  /** Days before the start that gear must be loaded. */
  loadLead: number;
  team: string[];
  driving: boolean;
  vehicle?: string;
  flyDrop?: string;
  flyPick?: string;
  notes?: string;
  gear: [string, number][];
  custom?: [string, string][];
}

const EVENTS: EventPlan[] = [
  // ── History (processed) ──
  { key: 'harborview', name: 'Harborview Spring Gala', location: 'Tampa, FL', shop: 'Orlando', start: -26, length: 1, loadLead: 1,
    team: ['Marcus', 'Riley', 'Ava'], driving: true, vehicle: 'Truck 1',
    gear: [['Pinspot', 3], ['Dacore', 2], ['Pixel Tube', 2], ['Tools', 1], ['Charging', 1]] },
  { key: 'miller-chen', name: 'Miller–Chen Wedding', location: 'Sarasota, FL', shop: 'Orlando', start: -19, length: 2, loadLead: 1,
    team: ['Diego', 'Owen'], driving: true, vehicle: 'Truck 2',
    gear: [['Pinspot', 2], ['Chandelier', 1], ['Dome Lights', 1], ['Dacore', 1], ['Tools', 1]] },
  { key: 'lonestar', name: 'Lone Star Product Launch', location: 'Austin, TX', shop: 'Dallas', start: -12, length: 2, loadLead: 1,
    team: ['Sam', 'Theo'], driving: true, vehicle: 'Trailer',
    gear: [['AX2', 2], ['AX5', 2], ['Pinspot', 2], ['Haze machine', 1]] },
  // ── Just finished — returns still being checked in ──
  { key: 'sterling', name: 'Sterling Foundation Dinner', location: 'Naples, FL', shop: 'Orlando', start: -5, length: 1, loadLead: 1,
    team: ['Marcus', 'Jordan'], driving: true, vehicle: 'Truck 1',
    gear: [['Pinspot', 2], ['Pixel Brick', 2], ['Gobo', 1], ['Tools', 1]] },
  // ── This weekend ──
  { key: 'summit', name: 'Summit Tech Conference', location: 'Orlando, FL', shop: 'Orlando', weekend: 0, length: 3, loadLead: 0,
    team: ['Marcus', 'Riley', 'Owen'], driving: true, vehicle: 'Trailer',
    notes: 'Main stage + two breakout rooms. Load-in through the dock on the east side; union steward on site from 7am.',
    gear: [['AX5', 3], ['AX5 ETC', 2], ['Pixel Tube', 3], ['Super Spot', 1], ['Haze', 1], ['Tools', 1], ['Charging', 1]],
    custom: [['Stage Truss Kit', '#7AAAD4']] },
  { key: 'alvarez-brooks', name: 'Alvarez–Brooks Wedding', location: 'St. Augustine, FL', shop: 'Orlando', weekend: 1, length: 1, loadLead: 1,
    team: ['Diego', 'Ava'], driving: true, vehicle: 'Truck 1',
    notes: 'Tented reception on the lawn. Warm white throughout; pinspot every centerpiece.',
    gear: [['Pinspot', 3], ['Dacore', 2], ['Chandelier', 1], ['Dual Beam', 1], ['Tools', 1], ['Circle Brackets', 1]] },
  { key: 'magnolia', name: 'Magnolia Estate Wedding', location: 'Fort Worth, TX', shop: 'Dallas', weekend: 1, length: 1, loadLead: 1,
    team: ['Sam', 'Theo'], driving: true, vehicle: 'Truck 2',
    gear: [['Pinspot', 2], ['AX2', 1], ['Dome Lights', 1], ['LED', 1]] },
  // ── Upcoming ──
  { key: 'coastal', name: 'Coastal Wine & Food Festival', location: 'Miami Beach, FL', shop: 'Orlando', start: 9, length: 2, loadLead: 2,
    team: ['Marcus', 'Riley'], driving: true, vehicle: 'Trailer',
    gear: [['Pixel Brick', 3], ['AX2', 2], ['Gobo', 2], ['Tools', 1]] },
  { key: 'aurora', name: 'Aurora Leadership Retreat', location: 'Nashville, TN', shop: 'Orlando', start: 15, length: 3, loadLead: 3,
    team: ['Priya', 'Diego'], driving: false, flyDrop: 'Jordan', flyPick: 'Ava',
    notes: 'Fly-in show — gear ships ahead by freight. Confirm hotel loading dock hours with the venue.',
    gear: [['AX5', 2], ['Pinspot', 2], ['Charging', 1]] },
  { key: 'rivera', name: 'Rivera Quinceañera', location: 'Kissimmee, FL', shop: 'Orlando', start: 20, length: 1, loadLead: 1,
    team: ['Sam', 'Owen'], driving: true, vehicle: 'Truck 2',
    gear: [['Pinspot', 2], ['Pixel Tube', 2], ['Dacore', 1]] },
  { key: 'holiday', name: 'Holiday Lights Gala', location: 'Charleston, SC', shop: 'Orlando', start: 31, length: 2, loadLead: 2,
    team: ['Morgan', 'Marcus', 'Riley'], driving: true, vehicle: 'Trailer',
    gear: [['Chandelier', 2], ['Pinspot', 4], ['Dacore', 3], ['Dome Lights', 2]] },
  { key: 'nye', name: 'New Year’s Eve Celebration', location: 'Dallas, TX', shop: 'Dallas', start: 44, length: 1, loadLead: 1,
    team: ['Sam', 'Theo', 'Ava'], driving: true, vehicle: 'Truck 1',
    gear: [['AX2', 2], ['AX5', 2], ['Pixel Brick', 2]] },
];

const PHOTO_BY_TYPE: Record<string, string> = {
  'Dacore': '/products/dacore2.png',
  'Pinspot': '/products/angle-light.png',
  'Dual Beam': '/products/dual-beam.png',
  'Pixel Brick': '/products/pixelbrick.png',
  'Pixel Tube': '/products/ax1-pixeltube.png',
  'AX2': '/products/ax2-pixelbar.png',
  'AX5': '/products/ax5.png',
  'AX5 ETC': '/products/ax5.png',
  'Plutos': '/products/plutofresnel.png',
};

// ─── Builder ───────────────────────────────────────────────────────────────

export function buildSeed(today: Date): Record<string, Row[]> {
  const rand = rng(20261217);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const now = new Date(today);
  const t0 = new Date(today); t0.setHours(0, 0, 0, 0);
  const weekend = getWeekendRange(t0);

  const inventory: Row[] = DEMO_INVENTORY.map(c => ({
    ...c,
    created_at: addDays(t0, -200).toISOString(),
    last_updated_by: 'System',
    last_updated_at: addDays(t0, -30).toISOString(),
  }));

  const events: Row[] = [];
  const cards: Row[] = [];
  const images: Row[] = [];
  const incidents: Row[] = [];

  // Track which cases are booked over which date windows so overlapping shows never share a case.
  const bookings: { caseId: string; from: number; to: number }[] = [];
  const free = (caseId: string, from: number, to: number) =>
    !bookings.some(b => b.caseId === caseId && b.from <= to + 1 && from <= b.to + 1);

  for (const plan of EVENTS) {
    const start = plan.weekend != null ? addDays(weekend.fridayDate, plan.weekend) : addDays(t0, plan.start ?? 0);
    const startN = Math.round((start.getTime() - t0.getTime()) / 86_400_000);
    const end = addDays(start, plan.length - 1);
    const load = plan.weekend != null ? new Date(Math.max(addDays(start, -plan.loadLead).getTime(), weekend.fridayDate.getTime())) : addDays(start, -plan.loadLead);
    const id = sid(`event:${plan.key}`);
    const isPast = startN + plan.length < 0;
    const isRecent = plan.key === 'sterling';
    const created = addDays(start, -40);

    events.push({
      id, name: plan.name, location: plan.location, primary_shop: plan.shop,
      load_by_date: day(load), event_start_date: day(start), event_end_date: day(end),
      notes: plan.notes ?? null, google_doc_url: null, archived_at: null,
      created_at: created.toISOString(), last_updated_by: plan.team[0], last_updated_at: addDays(t0, Math.min(startN, 0) - 1).toISOString(),
      team_members: plan.team,
      is_driving: plan.driving,
      dropoff_driver: plan.driving ? plan.vehicle ?? null : plan.flyDrop ?? null,
      dropoff_time: plan.driving ? null : at(addDays(load, -1), 9, 30),
      pickup_driver: plan.driving ? null : plan.flyPick ?? null,
      pickup_time: plan.driving ? null : at(addDays(end, 1), 16, 0),
      shop_signoff_name: isPast || isRecent ? 'Marcus' : null,
      shop_signoff_typed: isPast || isRecent ? 'Marcus Reed' : null,
      leadtech_signoff_name: isPast || isRecent ? plan.team[0] : null,
      leadtech_signoff_typed: isPast || isRecent ? plan.team[0] : null,
      signoff_complete: isPast || isRecent,
      processed_at: isPast ? addDays(end, 2).toISOString() : null,
      processed_by: isPast ? 'Jordan' : null,
    });

    // Stage profile by how close the show is.
    const stageFor = (i: number, n: number): string | null => {
      if (isPast || isRecent) return isPast ? null : 'loaded';
      if (startN <= 3) return i < n * 0.55 ? 'loaded' : i < n * 0.85 ? 'prepped' : 'charging';
      if (startN <= 10) return i < n * 0.3 ? 'prepped' : i < n * 0.7 ? 'charging' : 'invoice';
      if (startN <= 21) return i < n * 0.25 ? 'charging' : 'invoice';
      return 'invoice';
    };

    const chosen: Row[] = [];
    for (const [type, count] of plan.gear) {
      const pool = inventory.filter(c => c.type === type && (c.shop === plan.shop || type === 'Tools' || type === 'Charging'));
      const fallback = inventory.filter(c => c.type === type);
      let got = 0;
      for (const c of [...pool, ...fallback]) {
        if (got >= count) break;
        if (chosen.includes(c) || !free(c.id as string, startN - plan.loadLead, startN + plan.length)) continue;
        chosen.push(c);
        bookings.push({ caseId: c.id as string, from: startN - plan.loadLead, to: startN + plan.length });
        got++;
      }
    }

    const total = chosen.length + (plan.custom?.length ?? 0);
    chosen.forEach((c, i) => {
      const stage = stageFor(i, total);
      const cardId = sid(`card:${plan.key}:${c.id}`);
      const touched = addDays(t0, Math.min(startN, 1) - 2 + (i % 3));
      const card: Row = {
        id: cardId, event_id: id, inventory_case_id: c.id, is_custom: false, custom_name: null, custom_color: null,
        stage, notes: null, approved_by: stage === 'prepped' || stage === 'loaded' ? pick(['Marcus', 'Jordan']) : null, prepped_by: null,
        created_at: created.toISOString(), updated_at: touched.toISOString(), last_updated_by: pick(plan.team), last_updated_at: touched.toISOString(),
        checklist_state: {}, checklist_packed: stage === 'loaded' && c.type === 'Tools', has_tools_warning: false,
        dual_beam_cover_color: c.type === 'Dual Beam' ? 'White' : null,
        led_strips_selected: 0, led_connectors_selected: 0, led_batteries_selected: 0,
        returned_at: isPast ? addDays(end, 2).toISOString() : null,
        return_status: isPast ? 'ok' : null, return_note: null, return_missing_count: null,
        returned_by: isPast ? 'Jordan' : null,
      };
      if (c.type === 'Pinspot' && stage === 'prepped' && i === 0) card.notes = 'Swap two lamps with fresh batteries before load-out.';
      if (c.type === 'Chandelier' && !isPast) card.notes = 'Hang height 14 ft — bring the long rigging kit.';
      cards.push(card);

      const photo = PHOTO_BY_TYPE[c.type as string];
      if (photo && (stage === 'prepped' || stage === 'loaded') && (i % 2 === 0)) {
        images.push({ id: sid(`img:${cardId}`), event_card_id: cardId, url: photo, storage_path: `demo/${cardId}.png`, created_at: touched.toISOString() });
      }
      if (isPast) {
        incidents.push({
          id: sid(`inc-ok:${cardId}`), event_id: id, inventory_case_id: c.id, type: 'ok', missing_count: null, note: null,
          resolved: false, resolved_at: null, resolved_by: null, created_at: addDays(end, 2).toISOString(),
          last_updated_by: 'Jordan', last_updated_at: addDays(end, 2).toISOString(), case_type: null, title: null,
        });
      }
    });
    plan.custom?.forEach(([name, color], j) => {
      cards.push({
        id: sid(`card:${plan.key}:custom:${j}`), event_id: id, inventory_case_id: null, is_custom: true, custom_name: name, custom_color: color,
        stage: stageFor(total - 1, total), notes: null, approved_by: null, prepped_by: null,
        created_at: created.toISOString(), updated_at: now.toISOString(), last_updated_by: plan.team[0], last_updated_at: now.toISOString(),
        checklist_state: {}, checklist_packed: false, has_tools_warning: false, dual_beam_cover_color: null,
        led_strips_selected: 0, led_connectors_selected: 0, led_batteries_selected: 0,
        returned_at: null, return_status: null, return_note: null, return_missing_count: null, returned_by: null,
      });
    });
  }

  const ev = (key: string) => events.find(e => e.id === sid(`event:${key}`))!;
  const caseOf = (type: string, letter: string) => inventory.find(c => c.type === type && c.letter === letter);

  // ── Return incidents worth looking at ──
  const issue = (key: string, label: string, eventKey: string, daysAgo: number, extra: Row) => {
    const e = ev(eventKey);
    incidents.push({
      id: sid(`inc:${key}`), event_id: e.id, inventory_case_id: null, type: 'note', missing_count: null, note: null,
      resolved: false, resolved_at: null, resolved_by: null, created_at: addDays(t0, -daysAgo).toISOString(),
      last_updated_by: 'Jordan', last_updated_at: addDays(t0, -daysAgo).toISOString(), case_type: null, title: label, ...extra,
    });
  };
  issue('pinspot-missing', '3 Pinspots Missing', 'sterling', 3, { type: 'missing', missing_count: 3, case_type: 'Pinspot', inventory_case_id: caseOf('Pinspot', 'A')?.id ?? null, note: 'Venue thinks they were boxed with the florist’s rentals — following up Monday.' });
  issue('brick-lens', 'Pixel Brick lens cracked', 'sterling', 3, { case_type: 'Pixel Brick', inventory_case_id: caseOf('Pixel Brick', 'B')?.id ?? null, note: 'Pixel Brick: cracked front lens\n\nStill powers on; needs a replacement lens before next rental.' });
  issue('haze-fluid', 'Haze machine low on fluid', 'lonestar', 10, { case_type: 'Haze machine', note: 'Haze machine: refill before next show', resolved: true, resolved_at: addDays(t0, -8).toISOString(), resolved_by: 'Sam' });
  issue('dacore-missing', '2 Dacores Missing', 'harborview', 24, { type: 'missing', missing_count: 2, case_type: 'Dacore', resolved: true, resolved_at: addDays(t0, -21).toISOString(), resolved_by: 'Marcus', note: 'Found in the venue’s storage room; picked up Tuesday.' });

  const comments: Row[] = [
    { id: sid('cmt:1'), return_incident_id: sid('inc:pinspot-missing'), inventory_case_id: null, content: 'Called the venue coordinator — they’re checking the loading dock cage.', author: 'Priya', created_at: addDays(t0, -2).toISOString() },
    { id: sid('cmt:2'), return_incident_id: sid('inc:brick-lens'), inventory_case_id: null, content: 'Replacement lens ordered, ETA 5 business days.', author: 'Jordan', created_at: addDays(t0, -1).toISOString() },
  ];

  // ── Bookings (sales pipeline) ──
  const sel = (types: [string, number, number][]) => Object.fromEntries(types.map(([type, cases, rate]) => {
    const ids = inventory.filter(c => c.type === type).slice(0, cases).map(c => c.id);
    const lights = inventory.filter(c => ids.includes(c.id)).reduce((s, c) => s + Number(c.actual_light_count ?? 0), 0);
    return [type, { cases: ids, lightCount: lights, pricePerLight: rate }];
  }));
  const priceOf = (s: Record<string, { lightCount: number; pricePerLight: number }>) =>
    Object.values(s).reduce((sum, v) => sum + v.lightCount * v.pricePerLight, 0);
  const booking = (key: string, status: string, client: string, contact: string, email: string, eventName: string, startIn: number, len: number,
    venue: string, type: string, budget: number, s: Record<string, { lightCount: number; pricePerLight: number }>, eventKey?: string, city = 'Orlando', state = 'FL') => ({
    id: sid(`booking:${key}`), status, client_name: client, client_contact: contact, client_email: email, client_phone: '(555) 010-' + String(1000 + Math.floor(rand() * 8999)).slice(0, 4),
    client_address_line: null, client_city: city, client_state: state, client_zip: null, client_country: 'USA',
    event_name: eventName, event_start_date: day(addDays(t0, startIn)), event_end_date: day(addDays(t0, startIn + len - 1)),
    venue, event_type: type, budget, notes: null, primary_shop: 'Orlando', equipment_selection: s, total_price: priceOf(s),
    event_id: eventKey ? sid(`event:${eventKey}`) : null, created_at: addDays(t0, -Math.max(3, 30 - startIn)).toISOString(), last_updated_at: addDays(t0, -2).toISOString(),
  });
  const bookings_: Row[] = [
    booking('coastal', 'confirmed', 'Coastal Events Group', 'Dana Whitfield', 'dana@example.com', 'Coastal Wine & Food Festival', 9, 2, 'Lummus Park Pavilion', 'Festival', 18000,
      sel([['Pixel Brick', 3, 30], ['AX2', 2, 50], ['Gobo', 2, 150]]), 'coastal', 'Miami Beach'),
    booking('holiday', 'confirmed', 'Charleston Arts Council', 'Grace Holloway', 'grace@example.com', 'Holiday Lights Gala', 31, 2, 'Riverside Ballroom', 'Gala', 22000,
      sel([['Chandelier', 2, 50], ['Pinspot', 4, 25], ['Dacore', 3, 10]]), 'holiday', 'Charleston', 'SC'),
    booking('okafor', 'quoted', 'Okafor Family', 'Chidi Okafor', 'chidi@example.com', 'Okafor–Lin Wedding', 52, 1, 'Lakeside Estate', 'Wedding', 9000,
      sel([['Pinspot', 3, 25], ['Dacore', 1, 10], ['Dome Lights', 1, 50]])),
    booking('techforward', 'inquiry', 'TechForward Inc.', 'Marissa Grant', 'marissa@example.com', 'TechForward Product Summit', 67, 2, 'Convention Center Hall C', 'Corporate', 30000,
      sel([['AX5', 3, 100], ['Pixel Tube', 2, 100], ['Super Spot', 1, 150]])),
    booking('sunset', 'cancelled', 'Sunset Yacht Club', 'Leo Marchetti', 'leo@example.com', 'Sunset Regatta Dinner', 12, 1, 'Marina Clubhouse', 'Corporate', 6000,
      sel([['Pinspot', 2, 25]])),
  ];

  // ── Tasks ──
  const task = (key: string, title: string, priority: string, status: string, category: string, assigned: string[], due: number | null, createdBy: string, description: string | null = null) => ({
    id: sid(`task:${key}`), title, description, priority, status, category, assigned_to: assigned,
    due_date: due == null ? null : day(addDays(t0, due)), created_at: addDays(t0, -6).toISOString(),
    completed_at: status === 'done' ? addDays(t0, -1).toISOString() : null, created_by: createdBy,
  });
  const tasks: Row[] = [
    task('truss', 'Build truss kit for Summit main stage', 'urgent', 'in_progress', 'events', ['Marcus', 'Riley'], 0, 'Priya', 'Two 10 ft sections + base plates. Check clamps on the way out.'),
    task('batteries', 'Charge all Pinspot batteries for the weekend', 'high', 'todo', 'shop', ['Owen'], 0, 'Jordan'),
    task('lens', 'Order replacement lens for Pixel Brick B', 'medium', 'done', 'shop', ['Jordan'], 2, 'Jordan'),
    task('invoice-coastal', 'Send deposit invoice — Coastal Festival', 'high', 'todo', 'finance', ['Elena'], 3, 'Priya'),
    task('quote-okafor', 'Follow up on Okafor–Lin quote', 'medium', 'todo', 'admin', ['Nora'], 5, 'Priya'),
    task('freight', 'Book freight for Aurora retreat', 'high', 'in_progress', 'events', ['Jordan', 'Diego'], 7, 'Priya'),
    task('shelving', 'Label new shelving in Dallas shop', 'low', 'todo', 'shop', ['Sam', 'Theo'], 12, 'Marcus'),
    task('insurance', 'Renew equipment insurance policy', 'medium', 'done', 'finance', ['Elena'], -3, 'Morgan'),
    task('training', 'Rigging safety refresher for new techs', 'medium', 'todo', 'other', ['Marcus', 'Ava', 'Theo'], 14, 'Morgan'),
  ];

  // ── Receipts ──
  const VENDORS: { vendor: string; location: string; type: string; min: number; max: number; items: string[] }[] = [
    { vendor: 'Shell', location: 'Orlando, FL', type: 'Fuel', min: 48, max: 92, items: ['Diesel'] },
    { vendor: 'Buc-ee’s', location: 'Daytona Beach, FL', type: 'Fuel', min: 55, max: 110, items: ['Diesel', 'Water 24pk'] },
    { vendor: 'The Home Depot', location: 'Orlando, FL', type: 'Equipment', min: 24, max: 186, items: ['Ratchet straps', 'Zip ties 500ct', 'Gaff tape'] },
    { vendor: 'B&H Photo', location: 'Online', type: 'Equipment', min: 89, max: 420, items: ['DMX cable 25ft', 'Battery pack'] },
    { vendor: 'Ace Hardware', location: 'Fort Worth, TX', type: 'Equipment', min: 12, max: 64, items: ['Carabiners', 'Safety cable'] },
    { vendor: 'Publix', location: 'Sarasota, FL', type: 'Food', min: 18, max: 74, items: ['Crew lunch', 'Ice'] },
    { vendor: 'Chipotle', location: 'Austin, TX', type: 'Food', min: 32, max: 88, items: ['Crew meal'] },
    { vendor: 'Hampton Inn', location: 'Naples, FL', type: 'Lodging', min: 139, max: 289, items: ['1 night'] },
    { vendor: 'Staples', location: 'Orlando, FL', type: 'Office', min: 15, max: 58, items: ['Label tape', 'Clipboards'] },
    { vendor: 'SunPass', location: 'Florida', type: 'Travel', min: 6, max: 22, items: ['Tolls'] },
    { vendor: 'U-Haul', location: 'Dallas, TX', type: 'Travel', min: 79, max: 160, items: ['Trailer rental'] },
  ];
  const uploaders = ['Marcus', 'Diego', 'Sam', 'Jordan', 'Riley', 'Ava', 'Owen', 'Theo'];
  const receipts: Row[] = [];
  for (let i = 0; i < 42; i++) {
    const v = pick(VENDORS);
    const amount = Math.round((v.min + rand() * (v.max - v.min)) * 100) / 100;
    const date = addDays(t0, -Math.floor(rand() * 40) - 1);
    const uploader = pick(uploaders);
    const failed = i === 5;
    receipts.push({
      id: sid(`receipt:${i}`), uploader_name: uploader,
      receipt_date: failed ? null : day(date), vendor: failed ? null : v.vendor, location: failed ? null : v.location,
      total_amount: failed ? null : amount, expense_type: failed ? null : v.type,
      notes: failed ? null : v.items.join(', '),
      image_url: receiptImage({ vendor: v.vendor, location: v.location, date: day(date), items: v.items, total: amount, seed: i }),
      storage_path: `demo/receipt-${i}.svg`, raw_text: null, ai_confidence: failed ? null : pick(['high', 'high', 'high', 'medium']),
      uploaded_at: at(date, 12 + (i % 8), (i * 7) % 60), processing_status: failed ? 'failed' : 'done',
      error_msg: failed ? 'Image too blurry to read — fill in the details manually.' : null, is_receipt: null, rejection_reason: null,
    });
  }

  // ── Payroll ──
  const periods = getRecentPayPeriods(3);
  const payroll: Row[] = [];
  const reimbursements: Row[] = [];
  const submit = (key: string, name: string, role: string, p: number, status: string, events: number, desc: string, hours: number | null, notes: string | null = null, review: string | null = null) => {
    const period = periods[p];
    const submitted = addDays(period.end, p === 0 ? -1 : 1);
    if (submitted > now) submitted.setTime(now.getTime() - 3_600_000);
    payroll.push({
      id: sid(`pay:${key}`), employee_name: name, employee_role: role, pay_period_start: toISO(period.start), pay_period_end: toISO(period.end),
      events_count: events, events_description: desc, shop_hours_type: hours == null ? 'none' : 'manual', shop_hours_manual: hours,
      shop_hours_note: null, shop_hours_breakdown: [], general_notes: notes, status, admin_notes: null, review_note: review,
      submitted_at: submitted.toISOString(), created_at: submitted.toISOString(),
    });
    return sid(`pay:${key}`);
  };
  const reimb = (subId: string, amount: number, description: string, seed: number, vendor: string) => reimbursements.push({
    id: sid(`reimb:${subId}:${seed}`), submission_id: subId, amount, description,
    receipt_url: receiptImage({ vendor, location: 'Orlando, FL', date: day(addDays(t0, -seed)), items: [description], total: amount, seed: 100 + seed }),
    receipt_storage_path: `demo/reimb-${seed}.svg`, created_at: addDays(t0, -seed).toISOString(),
  });
  // Current period
  submit('marcus-0', 'Marcus', 'Lead Tech', 0, 'submitted', 2, 'Sterling Foundation Dinner (lead), Summit Tech Conference prep', 12.5);
  reimb(sid('pay:marcus-0'), 64.18, 'Fuel — Naples run', 4, 'Shell');
  submit('riley-0', 'Riley', 'Assistant Tech / Other', 0, 'submitted', 1, 'Summit Tech Conference prep', 9);
  submit('owen-0', 'Owen', 'Assistant Tech / Other', 0, 'needs_followup', 1, 'Sterling Foundation Dinner', 6, 'Forgot to clock out Thursday — was about 2 extra hours.', 'Can you confirm the Thursday end time with Marcus?');
  // Previous period
  submit('marcus-1', 'Marcus', 'Lead Tech', 1, 'reviewed', 2, 'Lone Star Product Launch support, Miller–Chen Wedding', 10, null, 'Thanks Marcus — all good.');
  submit('diego-1', 'Diego', 'Lead Tech', 1, 'reviewed', 1, 'Miller–Chen Wedding (lead)', 4);
  reimb(sid('pay:diego-1'), 38.6, 'Crew lunch', 18, 'Publix');
  submit('sam-1', 'Sam', 'Lead Tech', 1, 'reviewed', 1, 'Lone Star Product Launch (lead)', 8);
  reimb(sid('pay:sam-1'), 112.4, 'Trailer rental', 13, 'U-Haul');
  submit('ava-1', 'Ava', 'Assistant Tech / Other', 1, 'reviewed', 1, 'Harborview Spring Gala', null);
  submit('theo-1', 'Theo', 'Assistant Tech / Other', 1, 'reviewed', 1, 'Lone Star Product Launch', 5.5);
  // Two periods ago
  submit('riley-2', 'Riley', 'Assistant Tech / Other', 2, 'reviewed', 1, 'Harborview Spring Gala', 7);
  submit('jordan-2', 'Jordan', 'Assistant Tech / Other', 2, 'reviewed', 0, '', 32, 'Inventory recount + new shelving in Orlando shop.');

  const pricing: Row[] = [
    ['Haze', 200], ['Plutos', 150], ['Super Spot', 150], ['Gobo', 150], ['Pinspot', 75], ['Dacore', 75], ['AX2', 250],
    ['AX5', 100], ['Pixel Tube', 100], ['Pixel Brick', 100], ['Dome Lights', 50], ['Dual Beam', 50], ['Chandelier', 50],
  ].map(([light_type, price_per_day]) => ({ id: sid(`price:${light_type}`), light_type, price_per_day, updated_at: addDays(t0, -60).toISOString() }));

  return {
    events,
    inventory_cases: inventory,
    event_cards: cards,
    event_card_images: images,
    return_incidents: incidents,
    incident_comments: comments,
    bookings: bookings_,
    tasks,
    task_comments: [],
    receipts,
    receipt_upload_events: [],
    payroll_submissions: payroll,
    payroll_reimbursements: reimbursements,
    pricing_settings: pricing,
    globe_locations: [],
  };
}

/**
 * In-browser demo database.
 *
 * A drop-in stand-in for the subset of the Supabase JS client this app uses:
 * chained PostgREST-style queries (filters, ordering, embedded relations),
 * Storage uploads, and Realtime `postgres_changes` subscriptions.
 *
 * Every visitor gets their own copy of the seeded workspace, persisted to
 * IndexedDB so edits survive reloads. Nothing ever leaves the browser.
 */

import { buildSeed, SEED_VERSION } from './seed';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Tables = Record<string, Row[]>;

interface PersistedState {
  version: number;
  seededAt: number;
  tables: Tables;
  files: Record<string, string>;
}

/** Re-seed automatically after this long so relative dates stay fresh. */
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const IDB_NAME = 'demo-event-ops';
const IDB_STORE = 'state';
const IDB_KEY = 'workspace';

// ─── Persistence ───────────────────────────────────────────────────────────

function openIdb(): Promise<IDBDatabase | null> {
  return new Promise(resolve => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(): Promise<PersistedState | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const req = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as PersistedState) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(value: PersistedState): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

let state: PersistedState | null = null;
let loading: Promise<PersistedState> | null = null;

function freshState(): PersistedState {
  return { version: SEED_VERSION, seededAt: Date.now(), tables: buildSeed(new Date()), files: {} };
}

function ready(): Promise<PersistedState> {
  if (state) return Promise.resolve(state);
  if (!loading) {
    loading = (async () => {
      const saved = typeof window === 'undefined' ? null : await idbGet();
      const usable = saved && saved.version === SEED_VERSION && Date.now() - saved.seededAt < MAX_AGE_MS;
      state = usable ? saved : freshState();
      if (!usable) void idbPut(state);
      return state;
    })();
  }
  return loading;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSave() {
  if (typeof window === 'undefined') return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { if (state) void idbPut(state); }, 250);
}

/** Wipe every change and restore the original demo workspace. */
export async function resetDemoData(): Promise<void> {
  state = freshState();
  loading = Promise.resolve(state);
  await idbPut(state);
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const clone = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (typeof a === 'boolean' || typeof b === 'boolean') return String(a) === String(b);
  return String(a) === String(b);
}

function compare(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  const na = Number(a), nb = Number(b);
  if (a !== '' && b !== '' && !Number.isNaN(na) && !Number.isNaN(nb) && typeof a !== 'boolean') return na - nb;
  return String(a).localeCompare(String(b));
}

function parseLiteral(v: string): unknown {
  if (v === 'null') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v;
}

function parseList(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  return String(v).replace(/^\(|\)$/g, '').split(',').map(s => parseLiteral(s.trim().replace(/^"|"$/g, '')));
}

function likeToRegex(pattern: string, ci: boolean): RegExp {
  const esc = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
  return new RegExp(`^${esc}$`, ci ? 'i' : '');
}

type Predicate = (row: Row) => boolean;

function opPredicate(col: string, op: string, value: unknown): Predicate {
  switch (op) {
    case 'eq': return r => same(r[col], value);
    case 'neq': return r => !same(r[col], value);
    case 'gt': return r => r[col] != null && compare(r[col], value) > 0;
    case 'gte': return r => r[col] != null && compare(r[col], value) >= 0;
    case 'lt': return r => r[col] != null && compare(r[col], value) < 0;
    case 'lte': return r => r[col] != null && compare(r[col], value) <= 0;
    case 'is': return r => (value === null ? r[col] == null : same(r[col], value));
    case 'in': { const list = parseList(value); return r => list.some(v => same(r[col], v)); }
    case 'like': return r => r[col] != null && likeToRegex(String(value), false).test(String(r[col]));
    case 'ilike': return r => r[col] != null && likeToRegex(String(value), true).test(String(r[col]));
    case 'cs':
    case 'contains': return r => containsValue(r[col], value);
    default: return () => true;
  }
}

function containsValue(haystack: unknown, needle: unknown): boolean {
  if (Array.isArray(haystack)) {
    const list = Array.isArray(needle) ? needle : parseList(needle);
    return list.every(n => haystack.some(h => same(h, n)));
  }
  if (haystack && typeof haystack === 'object' && needle && typeof needle === 'object') {
    return Object.entries(needle as Row).every(([k, v]) => same((haystack as Row)[k], v));
  }
  return false;
}

/** Split on commas that are not inside parentheses. */
function splitTopLevel(s: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map(x => x.trim()).filter(Boolean);
}

const singular = (table: string) => table.replace(/s$/, '');

// ─── Column defaults (mirror the Postgres schema) ──────────────────────────

const DEFAULTS: Record<string, () => Row> = {
  events: () => ({
    location: null, notes: null, google_doc_url: null, archived_at: null, team_members: [],
    dropoff_time: null, dropoff_driver: null, pickup_time: null, pickup_driver: null, is_driving: false,
    shop_signoff_name: null, shop_signoff_typed: null, leadtech_signoff_name: null, leadtech_signoff_typed: null,
    signoff_complete: false, processed_at: null, processed_by: null, last_updated_by: null, last_updated_at: new Date().toISOString(),
  }),
  event_cards: () => ({
    inventory_case_id: null, is_custom: false, custom_name: null, custom_color: null, stage: null, notes: null,
    approved_by: null, prepped_by: null, updated_at: new Date().toISOString(), last_updated_by: null,
    last_updated_at: new Date().toISOString(), checklist_state: {}, checklist_packed: false, has_tools_warning: false,
    dual_beam_cover_color: null, led_strips_selected: 0, led_connectors_selected: 0, led_batteries_selected: 0,
    returned_at: null, return_status: null, return_note: null, return_missing_count: null, returned_by: null,
  }),
  inventory_cases: () => ({
    has_issue: false, issue_note: null, serial_numbers: [], links: [], price_per_light: 0, dimensions: null,
    case_notes: null, led_strips: 0, led_connectors: 0, led_batteries: 0, in_repair_count: 0, repair_note: null,
    last_updated_by: null, last_updated_at: new Date().toISOString(),
  }),
  receipts: () => ({
    receipt_date: null, vendor: null, location: null, total_amount: null, expense_type: null, notes: null,
    raw_text: null, ai_confidence: null, uploaded_at: new Date().toISOString(), processing_status: 'processing',
    error_msg: null, is_receipt: null, rejection_reason: null,
  }),
  payroll_submissions: () => ({
    status: 'submitted', admin_notes: null, review_note: null, submitted_at: new Date().toISOString(), shop_hours_breakdown: [],
  }),
  bookings: () => ({ status: 'inquiry', equipment_selection: {}, event_id: null, last_updated_at: new Date().toISOString() }),
  tasks: () => ({ status: 'todo', priority: 'medium', category: 'other', assigned_to: [], completed_at: null, description: null, due_date: null }),
  return_incidents: () => ({ resolved: false, resolved_at: null, resolved_by: null, note: null, missing_count: null, last_updated_at: new Date().toISOString() }),
};

// ─── Realtime ──────────────────────────────────────────────────────────────

type ChangeEvent = 'INSERT' | 'UPDATE' | 'DELETE';
interface Sub { event: string; table: string; filter?: string; cb: (payload: Row) => void }

class DemoChannel {
  subs: Sub[] = [];
  active = false;
  constructor(public topic: string) {}
  on(_type: string, cfg: { event?: string; table?: string; filter?: string }, cb: (payload: Row) => void) {
    this.subs.push({ event: cfg.event ?? '*', table: cfg.table ?? '*', filter: cfg.filter, cb });
    return this;
  }
  subscribe(cb?: (status: string) => void) {
    this.active = true;
    channels.add(this);
    if (cb) setTimeout(() => cb('SUBSCRIBED'), 0);
    return this;
  }
  unsubscribe() {
    this.active = false;
    channels.delete(this);
    return Promise.resolve('ok');
  }
}

const channels = new Set<DemoChannel>();

function filterMatches(filter: string | undefined, row: Row): boolean {
  if (!filter) return true;
  const m = filter.match(/^([^=]+)=(\w+)\.(.*)$/);
  if (!m) return true;
  return opPredicate(m[1], m[2], m[2] === 'in' ? m[3] : parseLiteral(m[3]))(row);
}

function emit(table: string, eventType: ChangeEvent, newRow: Row | null, oldRow: Row | null) {
  for (const ch of channels) {
    if (!ch.active) continue;
    for (const s of ch.subs) {
      if (s.table !== '*' && s.table !== table) continue;
      if (s.event !== '*' && s.event !== eventType) continue;
      if (!filterMatches(s.filter, (newRow ?? oldRow) as Row)) continue;
      const payload = {
        schema: 'public', table, eventType, commit_timestamp: new Date().toISOString(),
        new: newRow ? clone(newRow) : {}, old: oldRow ? (eventType === 'DELETE' ? { id: oldRow.id } : clone(oldRow)) : {},
        errors: null,
      };
      setTimeout(() => s.cb(payload), 0);
    }
  }
}

// ─── Query builder ─────────────────────────────────────────────────────────

interface Result {
  data: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  error: { message: string; code?: string; details?: string; hint?: string } | null;
  count: number | null;
  status: number;
  statusText: string;
}

type Op = 'select' | 'insert' | 'update' | 'upsert' | 'delete';

class DemoQuery implements PromiseLike<Result> {
  private op: Op = 'select';
  private columns = '*';
  private returning = false;
  private payload: Row[] = [];
  private patch: Row = {};
  private filters: Predicate[] = [];
  private orders: { col: string; asc: boolean; nullsFirst: boolean }[] = [];
  private lim: number | null = null;
  private offset = 0;
  private singleMode: 'none' | 'single' | 'maybe' = 'none';
  private countMode: string | null = null;
  private head = false;
  private onConflict = 'id';

  constructor(private table: string) {}

  // Verbs
  select(columns = '*', opts?: { count?: string; head?: boolean }) {
    if (this.op === 'select') {
      this.columns = columns || '*';
      this.countMode = opts?.count ?? null;
      this.head = !!opts?.head;
    } else {
      this.returning = true;
      this.columns = columns || '*';
    }
    return this;
  }
  insert(values: Row | Row[]) { this.op = 'insert'; this.payload = Array.isArray(values) ? values : [values]; return this; }
  upsert(values: Row | Row[], opts?: { onConflict?: string }) {
    this.op = 'upsert';
    this.payload = Array.isArray(values) ? values : [values];
    if (opts?.onConflict) this.onConflict = opts.onConflict;
    return this;
  }
  update(values: Row) { this.op = 'update'; this.patch = values; return this; }
  delete() { this.op = 'delete'; return this; }

  // Filters
  eq(col: string, v: unknown) { this.filters.push(opPredicate(col, 'eq', v)); return this; }
  neq(col: string, v: unknown) { this.filters.push(opPredicate(col, 'neq', v)); return this; }
  gt(col: string, v: unknown) { this.filters.push(opPredicate(col, 'gt', v)); return this; }
  gte(col: string, v: unknown) { this.filters.push(opPredicate(col, 'gte', v)); return this; }
  lt(col: string, v: unknown) { this.filters.push(opPredicate(col, 'lt', v)); return this; }
  lte(col: string, v: unknown) { this.filters.push(opPredicate(col, 'lte', v)); return this; }
  is(col: string, v: unknown) { this.filters.push(opPredicate(col, 'is', v)); return this; }
  in(col: string, v: unknown[]) { this.filters.push(opPredicate(col, 'in', v)); return this; }
  like(col: string, v: string) { this.filters.push(opPredicate(col, 'like', v)); return this; }
  ilike(col: string, v: string) { this.filters.push(opPredicate(col, 'ilike', v)); return this; }
  contains(col: string, v: unknown) { this.filters.push(opPredicate(col, 'contains', v)); return this; }
  match(obj: Row) { for (const [k, v] of Object.entries(obj)) this.eq(k, v); return this; }
  not(col: string, op: string, v: unknown) {
    const p = opPredicate(col, op, op === 'in' ? v : v);
    this.filters.push(r => !p(r));
    return this;
  }
  filter(col: string, op: string, v: unknown) {
    if (op.startsWith('not.')) return this.not(col, op.slice(4), v);
    this.filters.push(opPredicate(col, op, typeof v === 'string' && op !== 'in' ? parseLiteral(v) : v));
    return this;
  }
  or(expr: string) {
    const parts = splitTopLevel(expr).map(part => {
      const m = part.match(/^([^.]+)\.(not\.)?(\w+)\.(.*)$/);
      if (!m) return () => false;
      const p = opPredicate(m[1], m[3], m[3] === 'in' ? m[4] : parseLiteral(m[4]));
      return m[2] ? (r: Row) => !p(r) : p;
    });
    this.filters.push(r => parts.some(p => p(r)));
    return this;
  }

  // Modifiers
  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean }) {
    const asc = opts?.ascending ?? true;
    this.orders.push({ col, asc, nullsFirst: opts?.nullsFirst ?? !asc });
    return this;
  }
  limit(n: number) { this.lim = n; return this; }
  range(from: number, to: number) { this.offset = from; this.lim = to - from + 1; return this; }
  single() { this.singleMode = 'single'; return this; }
  maybeSingle() { this.singleMode = 'maybe'; return this; }
  abortSignal() { return this; }
  throwOnError() { return this; }
  returns() { return this; }

  then<A = Result, B = never>(onFulfilled?: ((v: Result) => A | PromiseLike<A>) | null, onRejected?: ((e: unknown) => B | PromiseLike<B>) | null): Promise<A | B> {
    return this.execute().then(onFulfilled, onRejected);
  }

  // ── Execution ──

  private async execute(): Promise<Result> {
    const st = await ready();
    const rows = (st.tables[this.table] ??= []);
    const ok = (data: unknown, count: number | null = null): Result => ({ data, error: null, count, status: 200, statusText: 'OK' });

    try {
      switch (this.op) {
        case 'select': {
          let matched = rows.filter(r => this.filters.every(f => f(r)));
          let projected = matched.map(r => this.project(this.table, r, this.columns));
          // !inner embeds drop parents with no match
          projected = projected.filter(p => p !== null);
          matched = [];
          const total = projected.length;
          if (this.head) return ok(null, total);
          projected = this.sort(projected as Row[]);
          if (this.offset || this.lim != null) projected = projected.slice(this.offset, this.lim != null ? this.offset + this.lim : undefined);
          return this.finish(projected as Row[], this.countMode ? total : null);
        }
        case 'insert':
        case 'upsert': {
          const out: Row[] = [];
          for (const value of this.payload) {
            const existing = this.op === 'upsert' ? rows.find(r => same(r[this.onConflict], value[this.onConflict])) : undefined;
            if (existing) {
              const before = clone(existing);
              Object.assign(existing, clone(value));
              out.push(existing);
              emit(this.table, 'UPDATE', existing, before);
            } else {
              const now = new Date().toISOString();
              const row: Row = { id: uuid(), created_at: now, ...(DEFAULTS[this.table]?.() ?? {}), ...clone(value) };
              rows.push(row);
              out.push(row);
              emit(this.table, 'INSERT', row, null);
            }
          }
          scheduleSave();
          return this.finish(this.returning ? out.map(r => this.project(this.table, r, this.columns) as Row) : null);
        }
        case 'update': {
          const out: Row[] = [];
          for (const r of rows) {
            if (!this.filters.every(f => f(r))) continue;
            const before = clone(r);
            Object.assign(r, clone(this.patch));
            out.push(r);
            emit(this.table, 'UPDATE', r, before);
          }
          scheduleSave();
          return this.finish(this.returning ? out.map(r => this.project(this.table, r, this.columns) as Row) : null);
        }
        case 'delete': {
          const removed: Row[] = [];
          st.tables[this.table] = rows.filter(r => {
            if (this.filters.length && this.filters.every(f => f(r))) { removed.push(r); return false; }
            return true;
          });
          removed.forEach(r => emit(this.table, 'DELETE', null, r));
          scheduleSave();
          return this.finish(this.returning ? removed.map(r => this.project(this.table, r, this.columns) as Row) : null);
        }
      }
    } catch (err) {
      return { data: null, error: { message: err instanceof Error ? err.message : String(err) }, count: null, status: 400, statusText: 'Bad Request' };
    }
  }

  private finish(data: Row[] | null, count: number | null = null): Result {
    const base = { error: null, count, status: 200, statusText: 'OK' };
    if (this.singleMode === 'none') return { ...base, data: data === null ? null : clone(data) };
    const list = data ?? [];
    if (list.length === 1) return { ...base, data: clone(list[0]) };
    if (list.length === 0 && this.singleMode === 'maybe') return { ...base, data: null };
    return {
      data: null, count: null, status: 406, statusText: 'Not Acceptable',
      error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${list.length} rows`, hint: '' },
    };
  }

  private sort(rows: Row[]): Row[] {
    if (!this.orders.length) return rows;
    return [...rows].sort((a, b) => {
      for (const o of this.orders) {
        const av = a[o.col], bv = b[o.col];
        if (av == null && bv == null) continue;
        if (av == null) return o.nullsFirst ? -1 : 1;
        if (bv == null) return o.nullsFirst ? 1 : -1;
        const c = compare(av, bv);
        if (c !== 0) return o.asc ? c : -c;
      }
      return 0;
    });
  }

  /** Apply a PostgREST select list (with embedded relations) to one row. Returns null if an !inner embed fails. */
  private project(table: string, row: Row, columns: string): Row | null {
    const st = state as PersistedState;
    const out: Row = {};
    for (const token of splitTopLevel(columns)) {
      if (token === '*') { Object.assign(out, row); continue; }
      const embed = token.match(/^(?:(\w+):)?(\w+)(?:!(\w+))?\s*\(([\s\S]*)\)$/);
      if (embed) {
        const [, alias, child, hint, sub] = embed;
        const key = alias ?? child;
        const childRows = st.tables[child] ?? [];
        const fk = `${singular(child)}_id`;
        if (fk in row) {
          const target = childRows.find(c => same(c.id, row[fk]));
          const projected = target ? this.project(child, target, sub || '*') : null;
          if (hint === 'inner' && !projected) return null;
          out[key] = projected;
        } else {
          const backFk = `${singular(table)}_id`;
          const list = childRows.filter(c => same(c[backFk], row.id)).map(c => this.project(child, c, sub || '*')).filter(Boolean);
          if (hint === 'inner' && list.length === 0) return null;
          out[key] = list;
        }
        continue;
      }
      const [col, alias] = token.split(':').map(s => s.trim()).reverse() as [string, string | undefined];
      out[alias ?? col] = row[col] ?? null;
    }
    return out;
  }
}

// ─── Storage ───────────────────────────────────────────────────────────────

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(file);
  });
}

function bucket(name: string) {
  return {
    async upload(path: string, file: Blob | ArrayBuffer | string) {
      const st = await ready();
      const blob = file instanceof Blob ? file : new Blob([file as BlobPart]);
      st.files[`${name}/${path}`] = await readAsDataUrl(blob);
      scheduleSave();
      return { data: { path, id: path, fullPath: `${name}/${path}` }, error: null };
    },
    getPublicUrl(path: string) {
      const url = state?.files[`${name}/${path}`] ?? path;
      return { data: { publicUrl: url } };
    },
    async remove(paths: string[]) {
      const st = await ready();
      for (const p of paths) delete st.files[`${name}/${p}`];
      scheduleSave();
      return { data: paths.map(p => ({ name: p })), error: null };
    },
  };
}

// ─── Client ────────────────────────────────────────────────────────────────

export function createDemoClient() {
  return {
    from: (table: string) => new DemoQuery(table),
    channel: (topic: string) => new DemoChannel(topic),
    removeChannel: (ch: DemoChannel) => ch.unsubscribe(),
    removeAllChannels: () => { channels.clear(); return Promise.resolve([]); },
    storage: { from: bucket },
  };
}

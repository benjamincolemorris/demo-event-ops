'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import GlobalNav from '@/components/GlobalNav';
import { supabase } from '@/lib/supabase';
import {
  Upload, X, Loader2, Sparkles, Receipt as ReceiptIcon, Calendar, MapPin, User,
  Filter, Trash2, AlertCircle, RotateCw, FileText, Eye, Link2 as LinkIcon, Share2,
} from 'lucide-react';
import { useToast, notifySuccess, notifyError } from '@/lib/toastContext';
import { useAuth } from '@/lib/authContext';
import { TEAM_MEMBERS as APP_TEAM, isAdminName } from '@/lib/team';
import { CloudDownload } from 'lucide-react';
import {
  ContextMenu, ContextMenuTrigger, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuLabel,
} from '@/components/ui/ContextMenu';
import { useLongPress } from '@/lib/useLongPress';
import { PullToRefresh } from '@/components/ui/PullToRefresh';
import { share } from '@/lib/share';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, EmptyIllustration } from '@/components/ui/EmptyState';
import { Button } from '@/components/ui/Button';
import { UploadProgressBanner } from '@/components/UploadProgressBanner';
import { beginUploadRun } from '@/lib/uploadProgress';
import { acquireCategorizeSlot } from '@/lib/categorizeThrottle';
import { compressImage } from '@/lib/imageCompress';
import { demoFetch } from '@/lib/demo/api';

const pageAnim = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.3, ease: [0.25, 0.1, 0.25, 1] as const } };

const TEAM_MEMBERS = APP_TEAM;

const EXPENSE_TYPES = ['Fuel', 'Lodging', 'Equipment', 'Food', 'Office', 'Travel', 'Other'] as const;
type ExpenseType = typeof EXPENSE_TYPES[number];

const TYPE_COLORS: Record<ExpenseType, { color: string; bg: string; border: string }> = {
  Fuel:      { color: 'rgb(251,146,60)',  bg: 'rgba(251,146,60,0.1)',  border: 'rgba(251,146,60,0.25)' },
  Lodging:   { color: 'rgb(167,139,250)', bg: 'rgba(167,139,250,0.1)', border: 'rgba(167,139,250,0.25)' },
  Equipment: { color: 'rgb(96,165,250)',  bg: 'rgba(96,165,250,0.1)',  border: 'rgba(96,165,250,0.25)' },
  Food:      { color: 'rgb(74,222,128)',  bg: 'rgba(74,222,128,0.1)',  border: 'rgba(74,222,128,0.25)' },
  Office:    { color: 'rgb(244,114,182)', bg: 'rgba(244,114,182,0.1)', border: 'rgba(244,114,182,0.25)' },
  Travel:    { color: 'rgb(56,189,248)',  bg: 'rgba(56,189,248,0.1)',  border: 'rgba(56,189,248,0.25)' },
  Other:     { color: 'rgba(255,255,255,0.5)', bg: 'rgba(255,255,255,0.04)', border: 'rgba(255,255,255,0.12)' },
};

type ProcessingStatus = 'processing' | 'done' | 'failed';

interface Receipt {
  id: string;
  uploader_name: string;
  receipt_date: string | null;
  vendor: string | null;
  location: string | null;
  total_amount: number | null;
  expense_type: ExpenseType | null;
  notes: string | null;
  image_url: string;
  storage_path: string;
  raw_text: string | null;
  ai_confidence: string | null;
  uploaded_at: string;
  processing_status: ProcessingStatus;
  error_msg: string | null;
  file_hash: string | null;
  file_name: string | null;
  file_size: number | null;
}

type SortKey = 'receipt_date' | 'uploader_name' | 'expense_type' | 'total_amount' | 'uploaded_at';

function formatDate(dateStr: string | null) {
  if (!dateStr) return '—';
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
function formatMoney(n: number | null) {
  if (n === null || n === undefined) return '—';
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Normalize a vendor string for dedup comparison. The AI writes the same
// place with different casing / "The " prefixes ("ACE Hardware" vs "Ace",
// "The UPS Store" vs "UPS Store"), so exact equality misses obvious dupes.
function normalizeVendor(v: string | null | undefined): string {
  if (!v) return '';
  return String(v).toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Supabase / PostgREST errors are plain objects, not Error instances —
// pull the message out by hand and translate the common setup-missing codes.
function errMessage(e: unknown): string {
  if (!e) return 'Unknown error';
  if (e instanceof Error) return e.message;
  if (typeof e === 'object') {
    const o = e as { code?: string; message?: string; details?: string };
    if (o.code === '42703' || (o.message ?? '').includes('does not exist')) {
      return 'Receipts table is missing the processing columns — run supabase/v10-receipts-status.sql in Supabase.';
    }
    return o.message || o.details || JSON.stringify(o);
  }
  return String(e);
}

// ─── File hashing (SHA-256, lowercase hex) ───────────────────────────────────
// Used for client-side dedup before upload. The same file uploaded twice
// (even via different photo-picker flows) hashes to the same value.

async function hashFile(file: File): Promise<string | null> {
  try {
    const buf = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch (err) {
    console.warn('Hash failed for', file.name, err);
    return null; // dedup not possible — let the upload proceed
  }
}

// ─── Full background upload pipeline ─────────────────────────────────────────
// One file → storage → DB row → AI (if image). Every successful storage upload
// becomes a stored receipt, even if AI fails. Realtime drives the UI updates.
// Resolves to `{ kind: 'inserted' | 'duplicate' | 'failed', error?: string }`.

type UploadOutcome =
  | { kind: 'inserted'; receipt: Receipt }
  | { kind: 'duplicate'; existing: { id: string; vendor: string | null; receipt_date: string | null } }
  | { kind: 'failed'; error: string };

// Detected once per session: does the receipts table actually have the v10-hash
// hash columns? If not, we still store every receipt — just without dedup.
let hashColumnsAvailable: boolean | null = null;
async function detectHashSupport(): Promise<boolean> {
  if (hashColumnsAvailable !== null) return hashColumnsAvailable;
  const probe = await supabase.from('receipts').select('file_hash').limit(1);
  hashColumnsAvailable = !probe.error;
  return hashColumnsAvailable;
}

function isMissingColumn(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false;
  const o = e as { code?: string; message?: string };
  return o.code === '42703' || (o.message ?? '').includes('does not exist');
}

async function uploadReceiptInBackground(rawFile: File, uploader: string): Promise<UploadOutcome> {
  try {
    // 0. Compress client-side — 1600px max side @ ~82% quality. Cuts most iOS
    // photos from ~4MB → ~400KB while staying fully legible for the AI. Never
    // fails the upload: any compression error falls back to the original file.
    const compression = await compressImage(rawFile);
    const file = compression.file;

    const supportsHash = await detectHashSupport();

    // 1. Dedup check (only if the v10-hash columns are present).
    // We hash the COMPRESSED file — as long as the same source gets compressed
    // deterministically it's a stable fingerprint. If we ever change the
    // compression settings we'll get a wave of "new" duplicates, which is fine.
    const file_hash = supportsHash ? await hashFile(file) : null;
    if (supportsHash && file_hash) {
      const { data: existing, error: dupErr } = await supabase
        .from('receipts')
        .select('id, vendor, receipt_date')
        .eq('file_hash', file_hash)
        .limit(1)
        .maybeSingle();
      if (!dupErr && existing) return { kind: 'duplicate', existing };
      // If the dup query errors (rare — RLS or transient), keep going so the
      // user's upload still succeeds. We'd rather have a duplicate than a loss.
    }

    // 2. Storage upload — preserve original extension for friendly URLs
    const safeExt = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'bin';
    const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${safeExt}`;
    const { error: upErr } = await supabase.storage.from('receipts').upload(path, file, { contentType: file.type || 'application/octet-stream' });
    if (upErr) throw upErr;
    const { data: urlData } = supabase.storage.from('receipts').getPublicUrl(path);

    // 3. Insert DB row. Always tries the full row first; if the v10-hash columns
    // are missing we retry with only the baseline fields so the receipt is
    // still stored. Either way every uploaded file becomes a row.
    const baseRow: Record<string, unknown> = {
      uploader_name: uploader,
      image_url: urlData.publicUrl,
      storage_path: path,
      processing_status: 'processing',
    };
    const fullRow = supportsHash
      ? { ...baseRow, file_hash, file_name: file.name, file_size: file.size }
      : baseRow;

    let inserted: Receipt | null = null;
    let insErr: unknown = null;
    {
      const res = await supabase
        .from('receipts')
        .insert(fullRow)
        .select('*')
        .single();
      inserted = res.data as Receipt | null;
      insErr = res.error;
    }
    if (insErr && isMissingColumn(insErr) && supportsHash) {
      // Schema drift: pretend we never had hash support and retry baseline.
      hashColumnsAvailable = false;
      const res = await supabase
        .from('receipts')
        .insert(baseRow)
        .select('*')
        .single();
      inserted = res.data as Receipt | null;
      insErr = res.error;
    }
    if (insErr) throw insErr;
    if (!inserted) throw new Error('Receipt row was not returned after insert');

    // 4. AI categorization (images only). Non-image files stay as 'failed'
    // with a friendly message so the user can fill in the fields manually.
    const isImage = (file.type || '').startsWith('image/');
    if (!isImage) {
      await supabase
        .from('receipts')
        .update({ processing_status: 'failed', error_msg: 'Not an image — AI categorization skipped' })
        .eq('id', inserted.id);
    } else {
      // Fire-and-forget — realtime drives the UI update when this resolves
      void categorizeInBackground(inserted.id, urlData.publicUrl, path, uploader);
    }

    return { kind: 'inserted', receipt: inserted };
  } catch (err) {
    console.error('[receipts] upload failed for', rawFile.name, err);
    return { kind: 'failed', error: errMessage(err) };
  }
}

// ─── Background AI categorization ────────────────────────────────────────────
// Fires without await — the UI updates via the Supabase realtime subscription
// when the row's processing_status flips to 'done' or 'failed'.

async function categorizeInBackground(receiptId: string, imageUrl: string, storagePath: string, uploader: string) {
  // Rate-limit safety: wait for a slot before firing. Under normal load this
  // resolves immediately; during a big batch it spaces calls so we stay under
  // the server's 30/min ceiling.
  await acquireCategorizeSlot();

  // Auto-retry on 429 (throttled), 5xx (upstream Claude/Vercel hiccups) and
  // network errors (offline / dropped connection). Together these cover
  // ~every self-healing failure mode. 4xx other than 429 are treated as
  // permanent — retrying an invalid image would just fail the same way.
  const MAX_RETRIES = 4;
  const BACKOFFS_MS = [8_000, 20_000, 45_000, 90_000];

  async function callApi(): Promise<{ ok: true; res: Response } | { ok: false; res?: Response; networkError: boolean; message: string }> {
    try {
      const res = await demoFetch('/api/receipts/categorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl, uploader }),
      });
      return { ok: true, res };
    } catch (err) {
      // Fetch throws on network failure (offline, DNS, cert, aborted).
      return { ok: false, networkError: true, message: err instanceof Error ? err.message : 'Network error' };
    }
  }

  function shouldRetry(r: { ok: true; res: Response } | { ok: false; networkError: boolean; message: string }): boolean {
    if (!r.ok) return true; // network error → retry
    return r.res.status === 429 || r.res.status >= 500;
  }

  try {
    let call = await callApi();
    for (let attempt = 0; attempt < MAX_RETRIES && shouldRetry(call); attempt++) {
      // Prefer the server's Retry-After for rate limits; use our backoff
      // table for everything else so we don't idle for an hour on 429.
      let waitMs = BACKOFFS_MS[attempt];
      if (call.ok && call.res.status === 429) {
        const body = await call.res.clone().json().catch(() => ({} as { retryAfter?: number }));
        if (typeof body.retryAfter === 'number' && body.retryAfter * 1000 < waitMs) {
          waitMs = body.retryAfter * 1000;
        }
      }
      await new Promise(r => setTimeout(r, waitMs));
      await acquireCategorizeSlot();
      call = await callApi();
    }

    // Exhausted retries — surface a specific reason so the failed chip is diagnostic.
    if (!call.ok) {
      await supabase.from('receipts').update({
        processing_status: 'failed',
        error_msg: `Network — ${call.message}. Retry when back online.`,
      }).eq('id', receiptId);
      return;
    }
    const res = call.res;
    if (res.status === 429) {
      const errBody = await res.json().catch(() => ({ error: 'Rate limit exceeded' }));
      await supabase.from('receipts').update({
        processing_status: 'failed',
        error_msg: errBody.error ?? 'Rate limit exceeded — try again in an hour.',
      }).eq('id', receiptId);
      return;
    }
    if (res.status >= 500) {
      const errBody = await res.json().catch(() => ({ error: `Server ${res.status}` }));
      await supabase.from('receipts').update({
        processing_status: 'failed',
        error_msg: `AI temporarily unavailable — ${errBody.error ?? `HTTP ${res.status}`}. Retry in a minute.`,
      }).eq('id', receiptId);
      return;
    }
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({ error: 'Categorization failed' }));
      throw new Error(errBody.error || `HTTP ${res.status}`);
    }
    const ai = await res.json();

    // Not a receipt → auto-delete. This is what keeps the receipts page from
    // being polluted with Starbucks cups, IDs, memes, etc. that people
    // accidentally (or deliberately) upload.
    if (ai.is_receipt === false) {
      await supabase.storage.from('receipts').remove([storagePath]);
      await supabase.from('receipts').delete().eq('id', receiptId);
      return;
    }

    // Semantic dedup — after AI extraction, if another *done* receipt from the
    // same uploader looks like the same purchase, this is a duplicate (usually
    // iOS re-picking the same photo, which now compresses differently each time
    // so the byte-hash check misses). We compare on normalized vendor + date,
    // with an additional total match when both totals are non-null. Casing and
    // "The " prefixes and stray punctuation are ignored, so "ACE Hardware" and
    // "Ace Hardware" collapse together.
    if (ai.vendor && ai.receipt_date) {
      const { data: sameDayCandidates } = await supabase
        .from('receipts')
        .select('id, vendor, total_amount')
        .eq('uploader_name', uploader)
        .eq('receipt_date', ai.receipt_date)
        .eq('processing_status', 'done')
        .neq('id', receiptId)
        .limit(50);
      const targetVendor = normalizeVendor(ai.vendor);
      const targetTotal = typeof ai.total_amount === 'number' ? ai.total_amount : null;
      const isDup = (sameDayCandidates ?? []).some((c) => {
        if (normalizeVendor(c.vendor) !== targetVendor) return false;
        // If both sides have a total, it must match. If either side is null,
        // vendor + date alone is enough — receipts without a total (some UPS /
        // FedEx / signed slips) still shouldn't be duplicated.
        if (targetTotal != null && c.total_amount != null) {
          return Number(c.total_amount).toFixed(2) === targetTotal.toFixed(2);
        }
        return true;
      });
      if (isDup) {
        await supabase.storage.from('receipts').remove([storagePath]);
        await supabase.from('receipts').delete().eq('id', receiptId);
        return;
      }
    }

    const { error } = await supabase
      .from('receipts')
      .update({
        receipt_date: ai.receipt_date ?? null,
        vendor: ai.vendor ?? null,
        location: ai.location ?? null,
        total_amount: ai.total_amount ?? null,
        expense_type: ai.expense_type ?? null,
        notes: ai.notes ?? null,
        raw_text: ai.raw_text ?? null,
        ai_confidence: ai.confidence ?? null,
        is_receipt: true,
        processing_status: 'done',
        error_msg: null,
      })
      .eq('id', receiptId);
    if (error) throw error;
  } catch (err) {
    console.error('Background categorize failed:', err);
    await supabase
      .from('receipts')
      .update({
        processing_status: 'failed',
        error_msg: err instanceof Error ? err.message : String(err),
      })
      .eq('id', receiptId);
  }
}

// ─── Upload Modal ────────────────────────────────────────────────────────────

function UploadModal({ onClose }: { onClose: () => void }) {
  const notify = useToast();
  const { user } = useAuth();
  // Prefill uploader from the signed-in user when their name matches the team list.
  // Guests / unknown names fall back to the dropdown's "Select your name" prompt.
  const initialUploader = user && !user.isGuest && (TEAM_MEMBERS as readonly string[]).includes(user.name) ? user.name : '';
  const [uploader, setUploader] = useState(initialUploader);
  const [files, setFiles] = useState<File[]>([]);
  const [pickingCount, setPickingCount] = useState(0); // # files iOS is still preparing
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Batch caps chosen for iOS Safari reliability:
  // - 500 files per batch keeps the FileList decode under Safari's ~4GB tab
  //   ceiling even before our client-side compression kicks in.
  // - 15MB per file guards against multi-hundred-MB videos.
  const MAX_PER_BATCH = 500;
  const MAX_FILE_SIZE = 15 * 1024 * 1024;

  async function onFilesPicked(picked: FileList | null) {
    if (!picked) return;
    // CRITICAL: snapshot the FileList into a real array *synchronously* before
    // yielding — the onChange caller resets `input.value = ''` immediately after
    // this function starts, which invalidates the live FileList. If we read it
    // after any await we get an empty array and the modal appears with no files.
    const arr = Array.from(picked);
    // iOS Safari can take several seconds to hand over HEIC → JPEG for big
    // photo picks. Show a spinner + count so the modal never looks frozen.
    setPickingCount(arr.length);
    // Yield to the event loop so React paints the spinner before we filter.
    await new Promise(r => requestAnimationFrame(() => r(null)));
    // Reject anything oversized so we don't upload multi-hundred-MB videos etc.
    const kept = arr.filter(f => {
      if (f.size > MAX_FILE_SIZE) {
        notify.error(`${f.name} skipped`, `File is over ${MAX_FILE_SIZE / 1024 / 1024}MB.`);
        return false;
      }
      return true;
    });
    setFiles(prev => {
      const combined = [...prev, ...kept];
      if (combined.length > MAX_PER_BATCH) {
        notify.error(
          `Only ${MAX_PER_BATCH} files per batch`,
          `Trimmed to the first ${MAX_PER_BATCH} — upload the rest in a follow-up batch.`,
        );
        return combined.slice(0, MAX_PER_BATCH);
      }
      return combined;
    });
    setPickingCount(0);
  }
  function removeFile(i: number) {
    setFiles(prev => prev.filter((_, idx) => idx !== i));
  }

  // Fire-and-forget all uploads, then close the modal immediately.
  // The receipts list updates live via Supabase realtime as rows insert/update.
  function handleQueueAll() {
    if (!uploader) { notify.error('Pick your name first'); return; }
    if (files.length === 0) return;
    const queueSize = files.length;

    notify.success(
      `Queued ${queueSize} receipt${queueSize === 1 ? '' : 's'}`,
      'Uploading in the background — progress bottom-right.',
    );

    // Kick off each upload in parallel without awaiting. The floating
    // UploadProgressBanner listens on the shared progress store and shows
    // live totals; successful inserts also appear via Supabase realtime.
    void runBackgroundQueue(files, uploader, notify);

    setFiles([]);
    onClose();
  }

  const canQueue = uploader && files.length > 0;

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.78)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 20 }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: 28, maxWidth: 540, width: '100%', maxHeight: '85vh', overflowY: 'auto' }}>
        <div className="flex items-center justify-between mb-6">
          <h2 style={{ fontSize: 18, fontWeight: 300, fontFamily: 'var(--font-josefin)', color: 'var(--text-primary)' }}>Upload Receipts</h2>
          <button onClick={onClose} style={{ color: 'var(--text-dim)' }}>
            <X size={18} />
          </button>
        </div>

        {/* Uploader */}
        <div className="mb-4">
          <label style={{ display: 'block', fontSize: 10, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', marginBottom: 8 }}>Uploader</label>
          <select
            value={uploader}
            onChange={e => setUploader(e.target.value)}
            style={{ width: '100%', background: 'var(--surface-elevated)', border: '1px solid var(--border)', color: 'var(--text-primary)', padding: '10px 12px', borderRadius: 8, fontFamily: 'var(--font-urbanist)', fontSize: 14, colorScheme: 'dark' }}
          >
            <option value="" disabled>Select your name</option>
            {TEAM_MEMBERS.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>

        {/* File picker */}
        <div className="mb-4">
          <label style={{ display: 'block', fontSize: 10, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', marginBottom: 8 }}>Photos or PDFs</label>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            multiple
            hidden
            onChange={e => { onFilesPicked(e.target.files); if (fileInputRef.current) fileInputRef.current.value = ''; }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={pickingCount > 0}
            style={{
              width: '100%', padding: '24px', borderRadius: 10,
              border: '1px dashed var(--border)', background: 'rgba(255,255,255,0.02)',
              color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', fontSize: 12,
              letterSpacing: '0.18em', textTransform: 'uppercase',
              cursor: pickingCount > 0 ? 'wait' : 'pointer',
              opacity: pickingCount > 0 ? 0.7 : 1,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
            }}
          >
            {pickingCount > 0 ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Preparing {pickingCount} file{pickingCount === 1 ? '' : 's'}…
              </>
            ) : (
              <>
                <Upload size={16} />
                Tap to pick files
              </>
            )}
          </button>

          {/* Extra hint when a huge iOS batch is loading — HEIC → JPEG can take
              a few seconds per 10 photos on older iPhones. Keeps user informed. */}
          {pickingCount >= 25 && (
            <p style={{ marginTop: 8, fontSize: 11, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', textAlign: 'center' }}>
              iOS is converting your photos — this can take a moment for large picks.
            </p>
          )}
          {/* Guidance for very large batches — iOS converts every photo HEIC → JPEG
              before handing them over, which can take minutes for hundreds of
              files and hits Safari's memory ceiling around ~800. Above 250 we
              suggest splitting; we still accept up to 500 in one batch. */}
          {files.length >= 250 && (
            <p style={{ marginTop: 8, fontSize: 11, color: 'rgba(220,160,80,0.85)', fontFamily: 'var(--font-urbanist)', textAlign: 'center', lineHeight: 1.5 }}>
              Large batch detected ({files.length} files). Uploads still work up to 500,
              but splitting into batches of ~100 is faster and safer on mobile.
            </p>
          )}

          {files.length > 0 && (
            <div style={{ marginTop: 12, maxHeight: 200, overflowY: 'auto' }}>
              {files.map((f, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', borderRadius: 6, background: 'rgba(255,255,255,0.02)', marginBottom: 6 }}>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
                  <button onClick={() => removeFile(i)} style={{ color: 'var(--text-dim)', flexShrink: 0, marginLeft: 8 }}>
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <button
          onClick={handleQueueAll}
          disabled={!canQueue}
          style={{
            width: '100%', padding: '12px 16px', borderRadius: 8,
            background: !canQueue ? 'rgba(255,255,255,0.04)' : 'rgb(196,154,42)',
            color: !canQueue ? 'var(--text-dim)' : '#0a0a0a',
            border: 'none', fontFamily: 'var(--font-josefin)',
            fontSize: 11, letterSpacing: '0.2em', textTransform: 'uppercase', fontWeight: 500,
            cursor: !canQueue ? 'not-allowed' : 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          }}
        >
          <Sparkles size={14} />
          {`Upload ${files.length || ''}`}
        </button>

        <p style={{ marginTop: 12, fontSize: 11, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', textAlign: 'center', lineHeight: 1.5 }}>
          Uploads run in the background — receipts appear in the list as they finish.
          Duplicates are skipped automatically.
        </p>
      </div>
    </div>
  );
}

// ─── Background queue runner (fired by the modal) ────────────────────────────
type ToastApi = ReturnType<typeof useToast>;

async function runBackgroundQueue(files: File[], uploader: string, notify: ToastApi) {
  let inserted = 0;
  let duplicates = 0;
  const failed: { name: string; error: string }[] = [];

  // 6-way concurrency — enough to saturate most connections without hammering
  // the categorize endpoint or storage bucket. Each worker handles its own
  // upload → dedup check → insert → fire-and-forget categorize.
  const POOL = 6;
  let cursor = 0;

  const run = beginUploadRun(files.length);

  async function worker() {
    while (cursor < files.length) {
      const i = cursor++;
      const file = files[i];
      run.setCurrent(file.name);
      const outcome = await uploadReceiptInBackground(file, uploader);
      if (outcome.kind === 'inserted') {
        inserted++;
        run.tickInserted();
      } else if (outcome.kind === 'duplicate') {
        duplicates++;
        run.tickDuplicate();
      } else {
        failed.push({ name: file.name, error: outcome.error });
        run.tickFailed();
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(POOL, files.length) }, worker));
  run.finish();

  if (inserted > 0) {
    notify.success(
      `Uploaded ${inserted} receipt${inserted === 1 ? '' : 's'}`,
      duplicates > 0 ? `${duplicates} duplicate${duplicates === 1 ? '' : 's'} skipped` : 'Categorizing in the background',
    );
  } else if (duplicates > 0 && failed.length === 0) {
    notify.success(`All ${duplicates} already uploaded`, 'Duplicates skipped');
  }
  // Only surface the first few failure toasts individually — anything bigger
  // gets a single summary toast to avoid drowning the user in error stack.
  const MAX_FAILURE_TOASTS = 3;
  for (const f of failed.slice(0, MAX_FAILURE_TOASTS)) {
    notify.error(`Upload failed: ${f.name}`, f.error);
  }
  if (failed.length > MAX_FAILURE_TOASTS) {
    notify.error(
      `${failed.length - MAX_FAILURE_TOASTS} more failed`,
      'See the upload progress banner for full totals.',
    );
  }
}

// ─── Detail Sheet ────────────────────────────────────────────────────────────

function DetailSheet({ receipt, onClose, onDeleted, onRetry }: {
  receipt: Receipt;
  onClose: () => void;
  onDeleted: (id: string) => void;
  onRetry: (r: Receipt) => void;
}) {
  const notify = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    setDeleting(true);
    try {
      await supabase.storage.from('receipts').remove([receipt.storage_path]);
      const { error } = await supabase.from('receipts').delete().eq('id', receipt.id);
      if (error) throw error;
      onDeleted(receipt.id);
      notify.success('Receipt deleted');
      onClose();
    } catch (err) {
      notify.error('Delete failed', errMessage(err));
      setDeleting(false);
    }
  }

  const typeColor = receipt.expense_type ? TYPE_COLORS[receipt.expense_type] : TYPE_COLORS.Other;
  const isProcessing = receipt.processing_status === 'processing';
  const isFailed = receipt.processing_status === 'failed';

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 20 }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: 0, maxWidth: 540, width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
        {/* Image */}
        <div style={{ position: 'relative', background: '#000', borderTopLeftRadius: 12, borderTopRightRadius: 12, overflow: 'hidden', minHeight: 200 }}>
          <DetailImage url={receipt.image_url} />
          <button
            onClick={onClose}
            style={{ position: 'absolute', top: 12, right: 12, width: 32, height: 32, borderRadius: '50%', background: 'rgba(0,0,0,0.6)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: 24 }}>
          {isProcessing && (
            <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 8, background: 'rgba(196,154,42,0.08)', border: '1px solid rgba(196,154,42,0.25)', display: 'flex', alignItems: 'center', gap: 10 }}>
              <Loader2 size={14} className="animate-spin" style={{ color: 'rgb(196,154,42)' }} />
              <span style={{ fontSize: 11, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'rgb(196,154,42)', fontFamily: 'var(--font-josefin)' }}>
                AI is categorizing this receipt…
              </span>
            </div>
          )}

          {isFailed && (
            <div style={{ marginBottom: 16, padding: '12px 14px', borderRadius: 8, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)' }}>
              <div className="flex items-center gap-2" style={{ marginBottom: 6 }}>
                <AlertCircle size={14} style={{ color: 'rgb(239,68,68)' }} />
                <span style={{ fontSize: 11, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'rgb(239,68,68)', fontFamily: 'var(--font-josefin)' }}>
                  AI categorization failed
                </span>
              </div>
              {receipt.error_msg && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', marginBottom: 10 }}>
                  {receipt.error_msg}
                </div>
              )}
              <button
                onClick={() => onRetry(receipt)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '8px 14px', borderRadius: 6,
                  background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', color: 'rgb(239,68,68)',
                  fontFamily: 'var(--font-josefin)', fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', cursor: 'pointer',
                }}
              >
                <RotateCw size={12} /> Retry
              </button>
            </div>
          )}

          <div className="flex items-center justify-between mb-4">
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 12px', borderRadius: 999, background: typeColor.bg, border: `1px solid ${typeColor.border}` }}>
              <span style={{ fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase', color: typeColor.color, fontFamily: 'var(--font-josefin)', fontWeight: 500 }}>
                {isProcessing ? 'Processing' : receipt.expense_type ?? 'Uncategorized'}
              </span>
            </div>
            <div style={{ fontSize: 22, fontWeight: 300, fontFamily: 'var(--font-josefin)', color: 'var(--text-primary)' }}>
              {formatMoney(receipt.total_amount)}
            </div>
          </div>

          <div style={{ fontSize: 16, fontWeight: 300, fontFamily: 'var(--font-josefin)', color: 'var(--text-primary)', marginBottom: 4 }}>
            {receipt.vendor ?? (isProcessing ? 'Reading receipt…' : 'Unknown vendor')}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', marginBottom: 16 }}>
            {receipt.notes ?? ''}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
            <DetailRow icon={<Calendar size={13} />} label="Date" value={formatDate(receipt.receipt_date)} />
            <DetailRow icon={<MapPin size={13} />} label="Location" value={receipt.location ?? '—'} />
            <DetailRow icon={<User size={13} />} label="Uploaded by" value={receipt.uploader_name} />
            <DetailRow icon={<Sparkles size={13} />} label="AI confidence" value={receipt.ai_confidence ?? '—'} />
          </div>

          {receipt.raw_text && (
            <details style={{ marginBottom: 16 }}>
              <summary style={{ fontSize: 10, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', cursor: 'pointer' }}>
                Raw extracted text
              </summary>
              <pre style={{ marginTop: 8, padding: 12, background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-subtle)', borderRadius: 6, fontSize: 11, color: 'var(--text-muted)', fontFamily: 'ui-monospace, monospace', whiteSpace: 'pre-wrap', maxHeight: 180, overflowY: 'auto' }}>
                {receipt.raw_text}
              </pre>
            </details>
          )}

          <div style={{ paddingTop: 16, borderTop: '1px solid var(--border-subtle)' }}>
            {confirmDelete ? (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => setConfirmDelete(false)}
                  disabled={deleting}
                  style={{ flex: 1, padding: '10px', borderRadius: 6, background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  style={{ flex: 1, padding: '10px', borderRadius: 6, background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', color: 'rgb(239,68,68)', fontFamily: 'var(--font-josefin)', fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', cursor: 'pointer' }}
                >
                  {deleting ? 'Deleting…' : 'Yes, delete'}
                </button>
              </div>
            ) : (
              <button
                onClick={() => setConfirmDelete(true)}
                style={{ width: '100%', padding: '10px', borderRadius: 6, background: 'transparent', border: '1px solid var(--border-subtle)', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)', fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              >
                <Trash2 size={12} /> Delete receipt
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function DetailRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-dim)', marginBottom: 4 }}>
        {icon}
        <span style={{ fontSize: 9, letterSpacing: '0.22em', textTransform: 'uppercase', fontFamily: 'var(--font-josefin)' }}>{label}</span>
      </div>
      <div style={{ fontSize: 13, color: 'var(--text-primary)', fontFamily: 'var(--font-urbanist)' }}>{value}</div>
    </div>
  );
}

// Full-size DetailSheet image with the same broken-image fallback as the
// thumbnail. Keeps the sheet from showing the browser's blue "?" icon when a
// storage URL fails to resolve (transient CDN error, expired signed URL, etc.).
function DetailImage({ url }: { url: string }) {
  const [broken, setBroken] = useState(false);
  if (!url || broken) {
    return (
      <div style={{ padding: '48px 24px', textAlign: 'center', color: 'rgb(239,68,68)' }}>
        <AlertCircle size={32} strokeWidth={1.6} style={{ margin: '0 auto 10px' }} />
        <div style={{ fontSize: 12, letterSpacing: '0.18em', textTransform: 'uppercase', fontFamily: 'var(--font-josefin)', marginBottom: 4 }}>
          Image unavailable
        </div>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', fontFamily: 'var(--font-urbanist)' }}>
          The stored file couldn&apos;t be loaded. It may have been removed or the storage URL expired.
        </div>
      </div>
    );
  }
  return (
    <img
      src={url}
      alt="Receipt"
      loading="eager"
      decoding="async"
      onError={() => setBroken(true)}
      style={{ width: '100%', maxHeight: '50vh', objectFit: 'contain', display: 'block' }}
    />
  );
}

// Receipt thumbnail with a graceful fallback for broken/missing images.
// Some storage URLs never resolve (transient CDN errors, expired signed URLs,
// non-image uploads with an image extension). Browsers show a blue "?" icon
// by default — replace it with a small alert glyph that matches the design.
function ReceiptThumb({ url, alt, size, failed }: { url: string; alt: string; size: number; failed?: boolean }) {
  const [broken, setBroken] = useState(false);
  const showFallback = broken || !url;
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: 6,
        overflow: 'hidden',
        background: showFallback || failed ? 'rgba(239,68,68,0.08)' : '#000',
        border: showFallback || failed ? '1px solid rgba(239,68,68,0.3)' : 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      {showFallback ? (
        <AlertCircle size={Math.round(size * 0.4)} strokeWidth={1.6} style={{ color: 'rgb(239,68,68)' }} />
      ) : (
        <img
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      )}
    </div>
  );
}

// Receipt list row wrapped in a ContextMenu — right-click on desktop, long-press
// on mobile (via useLongPress dispatching a synthetic contextmenu event).
function ReceiptRow({
  r, isFailed, onOpen, onRetry, onDelete, onCopyLink, onShare, children,
}: {
  r: Receipt;
  tc: { bg: string; border: string; color: string };
  isProcessing: boolean;
  isFailed: boolean;
  onOpen: () => void;
  onRetry: () => void;
  onDelete: () => void;
  onCopyLink: () => void;
  onShare: () => void;
  children: React.ReactNode;
}) {
  const longPress = useLongPress({ hapticStrength: 'medium' });
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          onClick={(e) => {
            if (longPress.didLongPress()) { e.preventDefault(); e.stopPropagation(); longPress.resetLongPress(); return; }
            onOpen();
          }}
          onTouchStart={longPress.onTouchStart}
          onTouchMove={longPress.onTouchMove}
          onTouchEnd={longPress.onTouchEnd}
          onTouchCancel={longPress.onTouchCancel}
          className="w-full text-left"
          style={{
            display: 'block',
            padding: '12px 16px',
            background: 'transparent',
            borderBottom: '1px solid var(--border-subtle)',
            cursor: 'pointer',
            transition: 'background 150ms ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.02)')}
          onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
        >
          {children}
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuLabel>{r.vendor ?? 'Receipt'}</ContextMenuLabel>
        <ContextMenuItem onSelect={onOpen}>
          <Eye size={13} strokeWidth={1.6} />
          View details
        </ContextMenuItem>
        <ContextMenuItem onSelect={onShare}>
          <Share2 size={13} strokeWidth={1.6} />
          Share
        </ContextMenuItem>
        <ContextMenuItem onSelect={onCopyLink}>
          <LinkIcon size={13} strokeWidth={1.6} />
          Copy image link
        </ContextMenuItem>
        {isFailed && (
          <ContextMenuItem onSelect={onRetry}>
            <RotateCw size={13} strokeWidth={1.6} />
            Retry categorization
          </ContextMenuItem>
        )}
        <ContextMenuSeparator />
        <ContextMenuItem destructive onSelect={onDelete}>
          <Trash2 size={13} strokeWidth={1.6} />
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function ReceiptsPage() {
  const notify = useToast();
  const { user } = useAuth();
  const adminViewing = isAdminName(user?.name);

  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selected, setSelected] = useState<Receipt | null>(null);

  // Filters
  const [filterUploader, setFilterUploader] = useState<string>('all');
  const [filterType, setFilterType] = useState<string>('all');

  // Sort
  const [sortKey, setSortKey] = useState<SortKey>('receipt_date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Drive import (admin-only)
  const [driveImporting, setDriveImporting] = useState(false);
  const [driveProgress, setDriveProgress] = useState<{ processed: number; imported: number; duplicates: number; failed: number } | null>(null);

  async function handleDriveImport() {
    if (driveImporting) return;
    setDriveImporting(true);
    setDriveProgress({ processed: 0, imported: 0, duplicates: 0, failed: 0 });

    type DriveImportResp = {
      ok: boolean;
      error?: string;
      processed?: number;
      imported?: number;
      duplicates?: number;
      failed?: { name: string; error: string }[];
      nextCursor?: string | null;
      done?: boolean;
    };

    let cursor: string | null = null;
    let totalProcessed = 0, totalImported = 0, totalDuplicates = 0, totalFailed = 0;
    const failures: { name: string; error: string }[] = [];

    try {
      // Loop until the endpoint signals done — small batches so each call
      // stays well under the function timeout.
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const res: Response = await demoFetch('/api/receipts/import-drive', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uploader: user?.isGuest === false ? user.name : 'Drive Import',
            cursor,
            limit: 10,
          }),
        });
        const data: DriveImportResp = await res.json();
        if (!res.ok || !data.ok) {
          notify.error('Drive import failed', data.error || `HTTP ${res.status}`);
          break;
        }
        totalProcessed += data.processed ?? 0;
        totalImported += data.imported ?? 0;
        totalDuplicates += data.duplicates ?? 0;
        totalFailed += (data.failed?.length ?? 0);
        if (Array.isArray(data.failed)) failures.push(...data.failed);
        setDriveProgress({ processed: totalProcessed, imported: totalImported, duplicates: totalDuplicates, failed: totalFailed });
        if (data.done || !data.nextCursor) break;
        cursor = data.nextCursor;
      }

      if (totalImported > 0) {
        notify.success(
          `Drive import — ${totalImported} added`,
          totalDuplicates > 0 ? `${totalDuplicates} duplicate${totalDuplicates === 1 ? '' : 's'} skipped` : 'Categorizing in the background',
        );
      } else if (totalDuplicates > 0 && totalFailed === 0) {
        notify.success(`All ${totalDuplicates} already imported`, 'Nothing new in Drive');
      }
      if (failures.length > 0) {
        notify.error(`${failures.length} file${failures.length === 1 ? '' : 's'} failed`, failures[0].error);
        console.error('[drive import] failed files:', failures);
      }
    } finally {
      setDriveImporting(false);
    }
  }

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('receipts').select('*').order('uploaded_at', { ascending: false });
    setReceipts((data ?? []) as Receipt[]);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  // Auto-sweep: any receipt stuck in 'processing' longer than 5 minutes had
  // its categorize call die mid-flight (client tab closed, cold-start
  // timeout, network blip). Mark it failed so the user can retry from the
  // detail sheet instead of watching a spinner forever.
  useEffect(() => {
    if (loading || receipts.length === 0) return;
    const STALE_MS = 5 * 60 * 1000;
    const cutoff = Date.now() - STALE_MS;
    const stale = receipts.filter(r =>
      r.processing_status === 'processing' && new Date(r.uploaded_at).getTime() < cutoff
    );
    if (stale.length === 0) return;
    (async () => {
      const ids = stale.map(r => r.id);
      await supabase
        .from('receipts')
        .update({
          processing_status: 'failed',
          error_msg: 'Categorization stalled — tap Retry to try again.',
        })
        .in('id', ids);
      // Realtime will patch the list; no local state juggling needed.
    })().catch(err => console.warn('[receipts] stale sweep failed:', err));
  }, [loading, receipts]);

  // Keep the selected receipt in sync with list updates from realtime.
  useEffect(() => {
    if (!selected) return;
    const fresh = receipts.find(r => r.id === selected.id);
    if (fresh && fresh !== selected) setSelected(fresh);
  }, [receipts, selected]);

  // Realtime — patches the list as background AI completes.
  useEffect(() => {
    const channel = supabase
      .channel('receipts-changes')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'receipts' }, (payload) => {
        const row = payload.new as Receipt;
        setReceipts(prev => prev.some(r => r.id === row.id) ? prev : [row, ...prev]);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'receipts' }, (payload) => {
        const row = payload.new as Receipt;
        setReceipts(prev => prev.map(r => r.id === row.id ? row : r));
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'receipts' }, (payload) => {
        const row = payload.old as { id: string };
        setReceipts(prev => prev.filter(r => r.id !== row.id));
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, []);

  const handleRetry = useCallback(async (r: Receipt) => {
    // Optimistic flip to 'processing' so the UI shows the spinner instantly.
    setReceipts(prev => prev.map(x => x.id === r.id ? { ...x, processing_status: 'processing', error_msg: null } : x));
    await supabase
      .from('receipts')
      .update({ processing_status: 'processing', error_msg: null })
      .eq('id', r.id);
    void categorizeInBackground(r.id, r.image_url, r.storage_path, r.uploader_name);
  }, []);

  // Delete a receipt end-to-end (storage row + DB row). Used from the row-level
  // context menu; the DetailSheet has its own equivalent.
  const handleDeleteRow = useCallback(async (r: Receipt) => {
    try {
      await supabase.storage.from('receipts').remove([r.storage_path]);
      const { error } = await supabase.from('receipts').delete().eq('id', r.id);
      if (error) throw error;
      setReceipts(prev => prev.filter(x => x.id !== r.id));
      notifySuccess('Receipt deleted');
    } catch (err) {
      notifyError('Delete failed', err instanceof Error ? err.message : 'Please try again');
    }
  }, []);

  const handleCopyImageLink = useCallback(async (r: Receipt) => {
    try {
      await navigator.clipboard.writeText(r.image_url);
      notifySuccess('Image link copied');
    } catch {
      notifyError('Could not copy link');
    }
  }, []);

  const [retryingAll, setRetryingAll] = useState(false);
  const retryAllFailed = useCallback(async () => {
    if (retryingAll) return;
    const failed = receipts.filter(r => r.processing_status === 'failed');
    if (failed.length === 0) return;
    setRetryingAll(true);
    try {
      // Optimistically flip all to 'processing' so the UI reacts immediately.
      const ids = failed.map(r => r.id);
      setReceipts(prev => prev.map(r => ids.includes(r.id) ? { ...r, processing_status: 'processing', error_msg: null } : r));
      await supabase.from('receipts').update({ processing_status: 'processing', error_msg: null }).in('id', ids);
      // Kick off categorize in the background — the throttle in
      // categorizeInBackground keeps us under the 30/min rate limit.
      for (const r of failed) {
        void categorizeInBackground(r.id, r.image_url, r.storage_path, r.uploader_name);
      }
      notifySuccess(`Retrying ${failed.length} receipt${failed.length === 1 ? '' : 's'}`, 'AI categorization queued');
    } catch (err) {
      notifyError('Retry failed', err instanceof Error ? err.message : 'Please try again');
    } finally {
      setRetryingAll(false);
    }
  }, [receipts, retryingAll]);

  const handleShareReceipt = useCallback(async (r: Receipt) => {
    await share({
      title: r.vendor ?? 'Receipt',
      text: [r.vendor, r.receipt_date, r.total_amount && `$${r.total_amount.toFixed(2)}`].filter(Boolean).join(' · '),
      url: r.image_url,
    });
  }, []);

  const filtered = receipts.filter(r => {
    if (filterUploader !== 'all' && r.uploader_name !== filterUploader) return false;
    if (filterType !== 'all' && r.expense_type !== filterType) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    const dir = sortDir === 'asc' ? 1 : -1;
    let av: string | number = '';
    let bv: string | number = '';
    switch (sortKey) {
      case 'receipt_date':
        av = a.receipt_date ?? ''; bv = b.receipt_date ?? '';
        break;
      case 'uploader_name':
        av = a.uploader_name; bv = b.uploader_name;
        break;
      case 'expense_type':
        av = a.expense_type ?? ''; bv = b.expense_type ?? '';
        break;
      case 'total_amount':
        av = a.total_amount ?? 0; bv = b.total_amount ?? 0;
        break;
      case 'uploaded_at':
        av = a.uploaded_at; bv = b.uploaded_at;
        break;
    }
    if (av < bv) return -1 * dir;
    if (av > bv) return 1 * dir;
    return 0;
  });

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir(key === 'total_amount' || key === 'receipt_date' || key === 'uploaded_at' ? 'desc' : 'asc');
    }
  }

  // Group totals by expense type for the summary strip
  const totals: Record<ExpenseType, number> = {} as Record<ExpenseType, number>;
  for (const t of EXPENSE_TYPES) totals[t] = 0;
  let grandTotal = 0;
  for (const r of filtered) {
    if (r.expense_type && r.total_amount) {
      totals[r.expense_type] += r.total_amount;
      grandTotal += r.total_amount;
    }
  }

  const processingCount = receipts.filter(r => r.processing_status === 'processing').length;
  const failedCount = receipts.filter(r => r.processing_status === 'failed').length;
  // Bucket failed receipts by cause so the user gets a diagnostic breakdown
  // instead of an opaque "36 failed" chip. Keywords match error_msg patterns
  // produced by categorizeInBackground and the upload path.
  const failureBreakdown = (() => {
    const buckets = { rate: 0, ai: 0, network: 0, invalid: 0, other: 0 };
    for (const r of receipts) {
      if (r.processing_status !== 'failed') continue;
      const msg = (r.error_msg ?? '').toLowerCase();
      if (msg.includes('rate limit')) buckets.rate++;
      else if (msg.includes('ai temporarily') || msg.includes('claude') || msg.includes('invalid json')) buckets.ai++;
      else if (msg.includes('network') || msg.includes('offline') || msg.includes('fetch')) buckets.network++;
      else if (msg.includes('not an image') || msg.includes('unsupported')) buckets.invalid++;
      else buckets.other++;
    }
    return buckets;
  })();
  const [showFailBreakdown, setShowFailBreakdown] = useState(false);

  const uniqueUploaders = Array.from(new Set(receipts.map(r => r.uploader_name))).sort();

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', color: 'var(--text-primary)' }}>
      <GlobalNav />
      <PullToRefresh onRefresh={load}>

      <motion.main {...pageAnim} className="max-w-6xl mx-auto px-6 pt-32 pb-20">
        {/* Header */}
        <div className="flex items-end justify-between mb-10">
          <div>
            <div style={{ fontSize: 10, letterSpacing: '0.32em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', marginBottom: 8 }}>
              Receipts
            </div>
            <h1 style={{ fontSize: 36, fontWeight: 200, fontFamily: 'var(--font-josefin)', letterSpacing: '0.01em', lineHeight: 1.1 }}>
              Every expense, sorted.
            </h1>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {adminViewing && (
              <button
                onClick={handleDriveImport}
                disabled={driveImporting}
                style={{
                  padding: '12px 18px',
                  background: 'var(--surface)', color: 'var(--text-primary)',
                  border: '1px solid var(--border)', borderRadius: 8,
                  fontFamily: 'var(--font-josefin)', fontSize: 11, letterSpacing: '0.22em', textTransform: 'uppercase', fontWeight: 500,
                  cursor: driveImporting ? 'progress' : 'pointer',
                  display: 'flex', alignItems: 'center', gap: 8,
                  opacity: driveImporting ? 0.7 : 1,
                  minHeight: 44,
                }}
                title="Import every file in the configured Google Drive folder"
              >
                {driveImporting
                  ? <Loader2 size={14} className="animate-spin" />
                  : <CloudDownload size={14} />}
                {driveImporting
                  ? (driveProgress ? `Importing — ${driveProgress.imported} added (${driveProgress.processed} scanned)` : 'Importing…')
                  : 'Import from Drive'}
              </button>
            )}
            <button
              onClick={() => setUploadOpen(true)}
              style={{
                padding: '12px 22px',
                background: 'rgb(196,154,42)', color: '#0a0a0a',
                border: 'none', borderRadius: 8,
                fontFamily: 'var(--font-josefin)', fontSize: 11, letterSpacing: '0.22em', textTransform: 'uppercase', fontWeight: 500,
                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8,
                minHeight: 44,
              }}
            >
              <Upload size={14} /> Upload
            </button>
          </div>
        </div>

        {/* Background status strip */}
        {(processingCount > 0 || failedCount > 0) && (
          <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
            {processingCount > 0 && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderRadius: 999, background: 'rgba(196,154,42,0.08)', border: '1px solid rgba(196,154,42,0.25)' }}>
                <Loader2 size={12} className="animate-spin" style={{ color: 'rgb(196,154,42)' }} />
                <span style={{ fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase', color: 'rgb(196,154,42)', fontFamily: 'var(--font-josefin)' }}>
                  {processingCount} processing
                </span>
              </div>
            )}
            {failedCount > 0 && (
              <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '4px 4px 4px 14px', borderRadius: 999, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)' }}>
                  <AlertCircle size={12} style={{ color: 'rgb(239,68,68)' }} />
                  <button
                    onClick={() => setShowFailBreakdown((s) => !s)}
                    style={{
                      background: 'transparent', border: 'none', padding: 0, cursor: 'pointer',
                      fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase',
                      color: 'rgb(239,68,68)', fontFamily: 'var(--font-josefin)',
                      textDecoration: 'underline', textDecorationStyle: 'dotted', textUnderlineOffset: 3,
                    }}
                    title="Show failure breakdown"
                  >
                    {failedCount} failed
                  </button>
                  <button
                    onClick={retryAllFailed}
                    disabled={retryingAll}
                    aria-label="Retry all failed receipts"
                    title="Re-queue every failed receipt for categorization"
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 6,
                      padding: '4px 10px', borderRadius: 999,
                      background: 'rgba(239,68,68,0.14)',
                      border: '1px solid rgba(239,68,68,0.35)',
                      color: 'rgb(252,150,150)',
                      fontFamily: 'var(--font-josefin)', fontSize: 10,
                      letterSpacing: '0.16em', textTransform: 'uppercase',
                      cursor: retryingAll ? 'wait' : 'pointer',
                      opacity: retryingAll ? 0.7 : 1,
                      marginLeft: 4,
                    }}
                  >
                    {retryingAll ? <Loader2 size={10} className="animate-spin" /> : <RotateCw size={10} />}
                    Retry all
                  </button>
                </div>
                {showFailBreakdown && (
                  <div
                    style={{
                      padding: '10px 14px',
                      borderRadius: 10,
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                      fontFamily: 'var(--font-urbanist)',
                      fontSize: 12,
                      color: 'var(--text-secondary)',
                      maxWidth: 360,
                      lineHeight: 1.7,
                    }}
                  >
                    <div style={{ fontSize: 10, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', marginBottom: 6 }}>
                      Failure breakdown
                    </div>
                    {failureBreakdown.rate > 0 && (
                      <div>{failureBreakdown.rate} — rate-limited (Retry all will auto-space)</div>
                    )}
                    {failureBreakdown.ai > 0 && (
                      <div>{failureBreakdown.ai} — AI hiccups (Claude returned invalid data; retry usually fixes)</div>
                    )}
                    {failureBreakdown.network > 0 && (
                      <div>{failureBreakdown.network} — network drops (retry when signal is strong)</div>
                    )}
                    {failureBreakdown.invalid > 0 && (
                      <div>{failureBreakdown.invalid} — unsupported files (PDFs / non-images can&apos;t be AI-read)</div>
                    )}
                    {failureBreakdown.other > 0 && (
                      <div>{failureBreakdown.other} — other (tap the receipt to see the exact message)</div>
                    )}
                    <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-dim)' }}>
                      Tap any failed receipt in the list to see its exact error.
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Totals strip */}
        {filtered.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, marginBottom: 16 }}>
            <div style={{ padding: '12px 14px', background: 'rgba(196,154,42,0.08)', border: '1px solid rgba(196,154,42,0.25)', borderRadius: 8 }}>
              <div style={{ fontSize: 9, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgb(196,154,42)', fontFamily: 'var(--font-josefin)', marginBottom: 4 }}>Total</div>
              <div className="tnum" style={{ fontSize: 18, fontWeight: 300, fontFamily: 'var(--font-josefin)', color: 'var(--text-primary)' }}>{formatMoney(grandTotal)}</div>
            </div>
            {EXPENSE_TYPES.filter(t => totals[t] > 0).map(t => {
              const c = TYPE_COLORS[t];
              return (
                <div key={t} style={{ padding: '12px 14px', background: c.bg, border: `1px solid ${c.border}`, borderRadius: 8 }}>
                  <div style={{ fontSize: 9, letterSpacing: '0.22em', textTransform: 'uppercase', color: c.color, fontFamily: 'var(--font-josefin)', marginBottom: 4 }}>{t}</div>
                  <div className="tnum" style={{ fontSize: 16, fontWeight: 300, fontFamily: 'var(--font-josefin)', color: 'var(--text-primary)' }}>{formatMoney(totals[t])}</div>
                </div>
              );
            })}
          </div>
        )}

        {/* Filters */}
        <div className="flex items-center gap-3 mb-6 flex-wrap">
          <div className="flex items-center gap-2" style={{ color: 'var(--text-dim)' }}>
            <Filter size={12} />
            <span style={{ fontSize: 9, letterSpacing: '0.22em', textTransform: 'uppercase', fontFamily: 'var(--font-josefin)' }}>Filter</span>
          </div>
          <select
            value={filterUploader}
            onChange={e => setFilterUploader(e.target.value)}
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-primary)', padding: '6px 10px', borderRadius: 6, fontFamily: 'var(--font-urbanist)', fontSize: 12, colorScheme: 'dark' }}
          >
            <option value="all">All uploaders</option>
            {uniqueUploaders.map(u => <option key={u} value={u}>{u}</option>)}
          </select>
          <select
            value={filterType}
            onChange={e => setFilterType(e.target.value)}
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-primary)', padding: '6px 10px', borderRadius: 6, fontFamily: 'var(--font-urbanist)', fontSize: 12, colorScheme: 'dark' }}
          >
            <option value="all">All types</option>
            {EXPENSE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          {(filterUploader !== 'all' || filterType !== 'all') && (
            <button onClick={() => { setFilterUploader('all'); setFilterType('all'); }} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', cursor: 'pointer' }}>
              Clear
            </button>
          )}
        </div>

        {/* List */}
        {loading ? (
          <div className="space-y-1" aria-label="Loading receipts">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 py-3 px-4" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <Skeleton className="h-12 w-12 rounded-md flex-shrink-0" />
                <div className="flex-1 min-w-0 space-y-2">
                  <Skeleton className="h-3.5 w-40" />
                  <Skeleton className="h-3 w-56" />
                </div>
                <Skeleton className="h-4 w-14" />
              </div>
            ))}
          </div>
        ) : sorted.length === 0 ? (
          <div style={{ border: '1px dashed var(--border-subtle)', borderRadius: 12 }}>
            <EmptyState
              illustration={<EmptyIllustration variant={receipts.length === 0 ? 'receipts' : 'filter'} />}
              title={receipts.length === 0 ? 'No receipts yet' : 'Nothing matches'}
              description={receipts.length === 0
                ? 'Upload a photo of a receipt and we’ll read the vendor, amount, and date automatically.'
                : 'Adjust the filters above or clear them to see everything.'}
              action={receipts.length === 0 && (
                <Button intent="primary" size="md" onClick={() => setUploadOpen(true)}>
                  <Upload size={13} strokeWidth={1.6} />
                  Upload receipt
                </Button>
              )}
            />
          </div>
        ) : (
          <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 12, overflow: 'hidden' }}>
            {/* Table header */}
            <div className="hidden md:grid" style={{ gridTemplateColumns: '110px 1fr 130px 110px 100px 60px', gap: 12, padding: '12px 16px', background: 'rgba(255,255,255,0.02)', borderBottom: '1px solid var(--border-subtle)' }}>
              <HeaderCell label="Date" sortKey="receipt_date" current={sortKey} dir={sortDir} onClick={toggleSort} />
              <div style={{ fontSize: 9, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}>Vendor</div>
              <HeaderCell label="Type" sortKey="expense_type" current={sortKey} dir={sortDir} onClick={toggleSort} />
              <HeaderCell label="Uploader" sortKey="uploader_name" current={sortKey} dir={sortDir} onClick={toggleSort} />
              <HeaderCell label="Amount" sortKey="total_amount" current={sortKey} dir={sortDir} onClick={toggleSort} align="right" />
              <div />
            </div>

            {sorted.map(r => {
              const tc = r.expense_type ? TYPE_COLORS[r.expense_type] : TYPE_COLORS.Other;
              const isProcessing = r.processing_status === 'processing';
              const isFailed = r.processing_status === 'failed';
              return (
                <ReceiptRow
                  key={r.id}
                  r={r}
                  tc={tc}
                  isProcessing={isProcessing}
                  isFailed={isFailed}
                  onOpen={() => setSelected(r)}
                  onRetry={() => handleRetry(r)}
                  onDelete={() => handleDeleteRow(r)}
                  onCopyLink={() => handleCopyImageLink(r)}
                  onShare={() => handleShareReceipt(r)}
                >
                  {/* Desktop row */}
                  <div className="hidden md:grid" style={{ gridTemplateColumns: '110px 1fr 130px 110px 100px 60px', gap: 12, alignItems: 'center' }}>
                    <div style={{ fontSize: 12, color: 'var(--text-primary)', fontFamily: 'var(--font-urbanist)' }} className="tnum">
                      {formatDate(r.receipt_date)}
                    </div>
                    <div>
                      <div style={{ fontSize: 13, color: 'var(--text-primary)', fontFamily: 'var(--font-urbanist)', fontWeight: 400, display: 'flex', alignItems: 'center', gap: 6 }}>
                        {isProcessing && <Loader2 size={12} className="animate-spin" style={{ color: 'rgb(196,154,42)' }} />}
                        {isProcessing ? 'Reading receipt…' : r.vendor ?? (isFailed ? 'Unable to read' : 'Unknown')}
                      </div>
                      {r.location && (
                        <div style={{ fontSize: 11, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
                          {r.location}
                        </div>
                      )}
                    </div>
                    <div>
                      {isProcessing ? (
                        <span style={{ display: 'inline-block', padding: '3px 9px', borderRadius: 999, background: 'rgba(196,154,42,0.1)', border: '1px solid rgba(196,154,42,0.3)', fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'rgb(196,154,42)', fontFamily: 'var(--font-josefin)' }}>
                          Processing
                        </span>
                      ) : isFailed ? (
                        <span style={{ display: 'inline-block', padding: '3px 9px', borderRadius: 999, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'rgb(239,68,68)', fontFamily: 'var(--font-josefin)' }}>
                          Failed
                        </span>
                      ) : (
                        <span style={{ display: 'inline-block', padding: '3px 9px', borderRadius: 999, background: tc.bg, border: `1px solid ${tc.border}`, fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase', color: tc.color, fontFamily: 'var(--font-josefin)' }}>
                          {r.expense_type ?? 'Other'}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)' }}>
                      {r.uploader_name}
                    </div>
                    <div className="tnum" style={{ fontSize: 13, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', textAlign: 'right' }}>
                      {formatMoney(r.total_amount)}
                    </div>
                    <div style={{ justifySelf: 'end' }}>
                      <ReceiptThumb url={r.image_url} alt="" size={48} failed={isFailed} />
                    </div>
                  </div>
                  {/* Failure reason — inline under the desktop row so users can see
                      *why* a receipt failed without clicking through. */}
                  {isFailed && r.error_msg && (
                    <div
                      className="hidden md:block"
                      style={{
                        marginTop: 6,
                        paddingLeft: 122,
                        fontSize: 11,
                        color: 'rgb(252,150,150)',
                        fontFamily: 'var(--font-urbanist)',
                        lineHeight: 1.4,
                      }}
                    >
                      {r.error_msg}
                    </div>
                  )}

                  {/* Mobile row */}
                  <div className="md:hidden flex items-center gap-3">
                    <ReceiptThumb url={r.image_url} alt="" size={56} failed={isFailed} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span style={{ fontSize: 13, color: 'var(--text-primary)', fontFamily: 'var(--font-urbanist)', fontWeight: 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 6 }}>
                          {isProcessing && <Loader2 size={12} className="animate-spin" style={{ color: 'rgb(196,154,42)', flexShrink: 0 }} />}
                          {isProcessing ? 'Reading…' : r.vendor ?? (isFailed ? 'Unable to read' : 'Unknown')}
                        </span>
                        <span className="tnum" style={{ fontSize: 13, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', flexShrink: 0 }}>
                          {formatMoney(r.total_amount)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        {isProcessing ? (
                          <span style={{ display: 'inline-block', padding: '2px 7px', borderRadius: 999, background: 'rgba(196,154,42,0.1)', border: '1px solid rgba(196,154,42,0.3)', fontSize: 9, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'rgb(196,154,42)', fontFamily: 'var(--font-josefin)' }}>
                            Processing
                          </span>
                        ) : isFailed ? (
                          <span style={{ display: 'inline-block', padding: '2px 7px', borderRadius: 999, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', fontSize: 9, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'rgb(239,68,68)', fontFamily: 'var(--font-josefin)' }}>
                            Failed
                          </span>
                        ) : (
                          <span style={{ display: 'inline-block', padding: '2px 7px', borderRadius: 999, background: tc.bg, border: `1px solid ${tc.border}`, fontSize: 9, letterSpacing: '0.14em', textTransform: 'uppercase', color: tc.color, fontFamily: 'var(--font-josefin)' }}>
                            {r.expense_type ?? 'Other'}
                          </span>
                        )}
                        <span style={{ fontSize: 11, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
                          {formatDate(r.receipt_date)} · {r.uploader_name}
                        </span>
                      </div>
                      {isFailed && r.error_msg && (
                        <div
                          style={{
                            marginTop: 6,
                            fontSize: 11,
                            color: 'rgb(252,150,150)',
                            fontFamily: 'var(--font-urbanist)',
                            lineHeight: 1.4,
                            overflow: 'hidden',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                          }}
                        >
                          {r.error_msg}
                        </div>
                      )}
                    </div>
                  </div>
                </ReceiptRow>
              );
            })}
          </div>
        )}

        <div style={{ marginTop: 16, fontSize: 11, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', textAlign: 'center' }}>
          {sorted.length} of {receipts.length} receipt{receipts.length === 1 ? '' : 's'} shown
        </div>
      </motion.main>

      <UploadProgressBanner />
      {uploadOpen && (
        <UploadModal onClose={() => setUploadOpen(false)} />
      )}
      {selected && (
        <DetailSheet
          receipt={selected}
          onClose={() => setSelected(null)}
          onDeleted={id => setReceipts(prev => prev.filter(r => r.id !== id))}
          onRetry={handleRetry}
        />
      )}
      </PullToRefresh>
    </div>
  );
}

function HeaderCell({ label, sortKey, current, dir, onClick, align }: { label: string; sortKey: SortKey; current: SortKey; dir: 'asc' | 'desc'; onClick: (k: SortKey) => void; align?: 'left' | 'right' }) {
  const isActive = current === sortKey;
  return (
    <button
      onClick={() => onClick(sortKey)}
      style={{
        fontSize: 9, letterSpacing: '0.22em', textTransform: 'uppercase',
        color: isActive ? 'var(--accent)' : 'var(--text-dim)',
        fontFamily: 'var(--font-josefin)',
        background: 'transparent', border: 'none', cursor: 'pointer',
        textAlign: align ?? 'left',
        display: 'flex', alignItems: 'center', gap: 4,
        justifyContent: align === 'right' ? 'flex-end' : 'flex-start',
      }}
    >
      {label}
      {isActive && <span style={{ fontSize: 10 }}>{dir === 'asc' ? '↑' : '↓'}</span>}
    </button>
  );
}

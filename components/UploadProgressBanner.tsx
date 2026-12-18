'use client';

import { useEffect, useState } from 'react';
import { Loader2, CheckCircle2, X, AlertCircle } from 'lucide-react';
import { useUploadProgress, dismissUploadRun } from '@/lib/uploadProgress';

// Fixed bottom-right progress banner. Shows a live count + progress bar while
// a receipts upload run is in flight; on completion, shows a final summary
// for a few seconds and then auto-dismisses. User can close it manually.

export function UploadProgressBanner() {
  const p = useUploadProgress();
  const [autoDismiss, setAutoDismiss] = useState(false);

  useEffect(() => {
    if (!p.active && p.total > 0) {
      const t = setTimeout(() => setAutoDismiss(true), 6000);
      return () => clearTimeout(t);
    }
    setAutoDismiss(false);
  }, [p.active, p.total, p.runId]);

  if (p.total === 0) return null;
  if (autoDismiss) return null;

  const pct = p.total > 0 ? Math.min(100, Math.round((p.completed / p.total) * 100)) : 0;
  const inserted = p.completed - p.duplicates - p.failed;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        bottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)',
        right: 16,
        zIndex: 9970,
        width: 320,
        maxWidth: 'calc(100vw - 32px)',
        padding: 14,
        borderRadius: 14,
        background: 'var(--modal-bg)',
        border: '1px solid var(--accent-border)',
        boxShadow: 'var(--shadow-lg), var(--accent-glow-sm)',
        backdropFilter: 'blur(24px) saturate(180%)',
        WebkitBackdropFilter: 'blur(24px) saturate(180%)',
        color: 'var(--text-primary)',
        fontFamily: 'var(--font-urbanist)',
      }}
    >
      <div className="flex items-center gap-2.5 mb-2">
        {p.active ? (
          <Loader2 size={13} className="animate-spin" style={{ color: 'var(--accent)' }} />
        ) : p.failed > 0 ? (
          <AlertCircle size={13} style={{ color: 'rgb(248,113,113)' }} />
        ) : (
          <CheckCircle2 size={13} style={{ color: 'rgba(120,200,140,0.95)' }} />
        )}
        <span
          className="flex-1"
          style={{ fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}
        >
          {p.active ? 'Uploading receipts' : 'Upload complete'}
        </span>
        <button
          onClick={dismissUploadRun}
          aria-label="Dismiss upload progress"
          style={{
            width: 24, height: 24,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            border: 'none', background: 'transparent', color: 'var(--text-dim)', cursor: 'pointer',
          }}
        >
          <X size={13} />
        </button>
      </div>

      {/* Progress bar */}
      <div
        style={{
          height: 4,
          background: 'var(--surface-tint-3)',
          borderRadius: 999,
          overflow: 'hidden',
          marginBottom: 10,
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: '100%',
            background: p.failed > 0 && !p.active ? 'rgba(248,113,113,0.6)' : 'var(--accent)',
            transition: 'width 320ms var(--ease-out-expo)',
          }}
        />
      </div>

      <div
        className="tnum flex items-center justify-between"
        style={{ fontSize: 12, color: 'var(--text-secondary)' }}
      >
        <span>{p.completed} / {p.total} processed</span>
        <span style={{ color: 'var(--text-dim)' }}>{pct}%</span>
      </div>

      {(inserted > 0 || p.duplicates > 0 || p.failed > 0) && (
        <div
          className="flex flex-wrap gap-1.5 mt-2"
          style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', fontFamily: 'var(--font-josefin)' }}
        >
          {inserted > 0 && (
            <span style={{ padding: '2px 8px', borderRadius: 999, background: 'var(--accent-bg-subtle)', color: 'var(--accent)', border: '1px solid var(--accent-border)' }}>
              {inserted} added
            </span>
          )}
          {p.duplicates > 0 && (
            <span style={{ padding: '2px 8px', borderRadius: 999, background: 'var(--surface-tint-3)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
              {p.duplicates} dup
            </span>
          )}
          {p.failed > 0 && (
            <span style={{ padding: '2px 8px', borderRadius: 999, background: 'rgba(248,113,113,0.08)', color: 'rgb(248,113,113)', border: '1px solid rgba(248,113,113,0.35)' }}>
              {p.failed} failed
            </span>
          )}
        </div>
      )}

      {p.active && p.currentName && (
        <div
          style={{
            marginTop: 8,
            fontSize: 11,
            color: 'var(--text-dim)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
          title={p.currentName}
        >
          {p.currentName}
        </div>
      )}
    </div>
  );
}

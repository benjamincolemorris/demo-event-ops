'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { FlaskConical, RotateCcw, X } from 'lucide-react';
import Github from './GithubIcon';
import { resetDemoData } from '@/lib/demo/db';

export const REPO_URL = 'https://github.com/benjamincolemorris/demo-event-ops';
const DISMISS_KEY = 'eo-demo-badge-dismissed';

/**
 * Small floating pill that tells visitors they're in a demo, with a one-tap
 * reset and a link to the source. Dismissible for the session.
 */
export default function DemoBadge() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(true);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    try { setHidden(sessionStorage.getItem(DISMISS_KEY) === '1'); } catch { setHidden(false); }
  }, []);

  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 2500);
    return () => clearTimeout(t);
  }, [confirming]);

  if (hidden || pathname?.startsWith('/war-room')) return null;

  async function reset() {
    if (!confirming) { setConfirming(true); return; }
    await resetDemoData();
    window.location.reload();
  }

  function dismiss() {
    try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch { /* ignore */ }
    setHidden(true);
  }

  return (
    <div
      className="glass-surface"
      style={{
        position: 'fixed',
        left: 14,
        bottom: 'calc(14px + env(safe-area-inset-bottom, 0px))',
        zIndex: 60,
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: open ? '6px 6px 6px 12px' : 0,
        width: open ? undefined : 34,
        height: open ? undefined : 34,
        justifyContent: 'center',
        borderRadius: 999,
        border: '1px solid rgba(196,154,42,0.35)',
        background: 'color-mix(in srgb, var(--surface-elevated) 88%, transparent)',
        boxShadow: '0 10px 30px rgba(0,0,0,0.25)',
        fontFamily: 'var(--font-urbanist)',
        fontSize: 12,
        color: 'var(--text-secondary)',
        maxWidth: 'calc(100vw - 28px)',
      }}
    >
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-label={open ? 'Collapse demo info' : 'Demo info'}
        title="Demo info"
        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7, background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, font: 'inherit', width: open ? undefined : '100%', height: open ? undefined : '100%' }}
      >
        <FlaskConical size={14} strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
        {open && <span style={{ letterSpacing: '0.02em' }}>Demo — fictional data, saved in your browser</span>}
      </button>
      {open && (
        <>
          <button
            type="button"
            onClick={reset}
            title="Restore the original demo data"
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 999,
              border: '1px solid var(--border)', background: confirming ? 'rgba(220,100,80,0.12)' : 'transparent',
              color: confirming ? 'rgb(220,110,90)' : 'var(--text-secondary)', cursor: 'pointer', font: 'inherit', whiteSpace: 'nowrap',
            }}
          >
            <RotateCcw size={12} strokeWidth={1.6} />
            {confirming ? 'Tap to confirm' : 'Reset'}
          </button>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="View source on GitHub"
            style={{ display: 'inline-flex', alignItems: 'center', padding: 6, borderRadius: 999, color: 'var(--text-secondary)' }}
          >
            <Github size={14} strokeWidth={1.6} />
          </a>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Hide demo badge"
            style={{ display: 'inline-flex', padding: 6, borderRadius: 999, background: 'none', border: 'none', color: 'var(--text-dim)', cursor: 'pointer' }}
          >
            <X size={13} />
          </button>
        </>
      )}
    </div>
  );
}

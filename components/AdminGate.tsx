'use client';

import { ReactNode, useState, useEffect } from 'react';
import Link from 'next/link';
import { ShieldCheck, Lock, Loader2 } from 'lucide-react';
import Logo from './Logo';
import GlobalNav from './GlobalNav';
import { demoFetch, DEMO_ADMIN_PASSWORD } from '@/lib/demo/api';
import { useAuth } from '@/lib/authContext';

// Session-storage key so a successful auth survives navigation within a tab
// but disappears when the browser is closed.
const AUTH_KEY = 'payroll_admin';

export default function AdminGate({ children, title = 'Payroll admin' }: {
  children: ReactNode;
  title?: string;
}) {
  const [authed, setAuthed]     = useState(false);
  const [ready, setReady]       = useState(false);
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const { isAdmin, ready: authReady } = useAuth();

  useEffect(() => {
    if (!authReady) return;
    try {
      // Demo: anyone signed in as an admin persona skips the password step.
      if (isAdmin || sessionStorage.getItem(AUTH_KEY) === '1') setAuthed(true);
    } catch { /* private mode / SSR */ }
    setReady(true);
  }, [authReady, isAdmin]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await demoFetch('/api/payroll/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (data.ok) {
        try { sessionStorage.setItem(AUTH_KEY, '1'); } catch { /* ignore */ }
        setAuthed(true);
      } else {
        setError(data.error ?? 'Invalid password');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setSubmitting(false);
    }
  }

  if (!ready) {
    return <div style={{ minHeight: '100vh', background: 'var(--bg)' }} aria-hidden />;
  }

  if (authed) return <>{children}</>;

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', color: 'var(--text-primary)', display: 'flex', flexDirection: 'column' }}>
      <GlobalNav />
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }}>
        <form onSubmit={submit} style={{
          width: '100%', maxWidth: 420,
          background: 'var(--surface-elevated)',
          border: '1px solid var(--border)',
          borderRadius: 16,
          boxShadow: '0 40px 80px rgba(0,0,0,0.15)',
          padding: '32px 28px',
          textAlign: 'center',
        }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
            <Logo size="md" asLink={false} />
          </div>
          <div aria-hidden style={{
            width: 56, height: 56, borderRadius: '50%',
            margin: '4px auto 18px',
            border: '1px solid var(--border)',
            background: 'var(--surface)',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Lock size={22} strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
          </div>
          <div style={{ fontSize: 10, letterSpacing: '0.32em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', marginBottom: 8 }}>
            {title}
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 300, fontFamily: 'var(--font-josefin)', margin: 0, marginBottom: 8, color: 'var(--text-primary)' }}>
            Password required
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', lineHeight: 1.6, marginBottom: 22 }}>
            Enter the shared payroll admin password to view submissions.
            <br />
            <span style={{ color: 'var(--accent)' }}>Demo password: <strong>{DEMO_ADMIN_PASSWORD}</strong></span>
          </p>

          <input
            type="password"
            autoFocus
            value={password}
            onChange={e => { setPassword(e.target.value); setError(null); }}
            placeholder="Password"
            aria-label="Payroll admin password"
            style={{
              width: '100%',
              padding: '12px 14px',
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-urbanist)',
              fontSize: 15,
              borderRadius: 10,
              outline: 'none',
              marginBottom: 14,
              textAlign: 'center',
              letterSpacing: '0.14em',
            }}
          />

          {error && (
            <div style={{
              padding: '8px 12px', marginBottom: 14,
              background: 'rgba(220,100,80,0.08)',
              border: '1px solid rgba(220,100,80,0.35)',
              borderRadius: 8,
              color: 'rgba(220,100,80,0.9)',
              fontFamily: 'var(--font-urbanist)',
              fontSize: 12,
            }}>{error}</div>
          )}

          <button
            type="submit"
            disabled={submitting || !password}
            style={{
              width: '100%',
              padding: '12px 20px',
              borderRadius: 10,
              background: 'rgb(196,154,42)',
              color: '#0a0a0a',
              border: 'none',
              fontFamily: 'var(--font-josefin)',
              fontSize: 12,
              letterSpacing: '0.22em',
              textTransform: 'uppercase',
              fontWeight: 500,
              cursor: submitting || !password ? 'default' : 'pointer',
              opacity: submitting || !password ? 0.55 : 1,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}
          >
            {submitting ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} strokeWidth={1.5} />}
            Sign in
          </button>

          <div style={{ marginTop: 18 }}>
            <Link href="/" style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.14em', textTransform: 'uppercase' }}>
              ← Back home
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}

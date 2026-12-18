'use client';

import { useState } from 'react';
import { UserCircle2, ArrowRight, Sparkles } from 'lucide-react';
import Logo from './Logo';
import { useAuth } from '@/lib/authContext';
import { TEAM, DEMO_USER, isAdminName } from '@/lib/team';

export default function LoginScreen() {
  const { signInAs, signInAsGuest } = useAuth();
  const [picking, setPicking] = useState<string | null>(null);

  function handlePick(name: string) {
    setPicking(name);
    // Tiny delay so the tap state flashes before nav unmounts.
    setTimeout(() => signInAs(name), 60);
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg)',
        color: 'var(--text-primary)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'flex-start',
        padding: '32px 20px 60px',
        position: 'relative',
        overflow: 'auto',
      }}
    >
      <div
        aria-hidden
        style={{
          position: 'fixed',
          inset: 0,
          background:
            'radial-gradient(circle at 20% 10%, rgba(196,154,42,0.10), transparent 55%), radial-gradient(circle at 85% 90%, rgba(120,90,200,0.08), transparent 55%)',
          pointerEvents: 'none',
        }}
      />

      <div style={{ position: 'relative', width: '100%', maxWidth: 460 }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 28, marginTop: 16 }}>
          <Logo size="md" asLink={false} />
        </div>

        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          <div
            style={{
              fontSize: 10,
              letterSpacing: '0.32em',
              textTransform: 'uppercase',
              color: 'var(--accent)',
              fontFamily: 'var(--font-josefin)',
              marginBottom: 10,
            }}
          >
            Interactive demo
          </div>
          <h1
            style={{
              fontSize: 26,
              fontWeight: 200,
              fontFamily: 'var(--font-josefin)',
              letterSpacing: '0.01em',
              margin: 0,
            }}
          >
            Production operations for event crews
          </h1>
          <p
            style={{
              margin: '12px auto 0',
              maxWidth: 380,
              fontSize: 13.5,
              lineHeight: 1.6,
              color: 'var(--text-muted)',
              fontFamily: 'var(--font-urbanist)',
            }}
          >
            Prep boards, inventory, bookings, receipts and payroll for a two-shop lighting company.
            Everything is clickable — your changes stay in your browser.
          </p>
        </div>

        <button
          type="button"
          onClick={() => handlePick(DEMO_USER)}
          disabled={picking !== null}
          className="btn-press"
          style={{
            width: '100%',
            padding: '16px 20px',
            minHeight: 56,
            marginBottom: 18,
            borderRadius: 12,
            background: 'rgb(196,154,42)',
            color: '#0a0a0a',
            border: 'none',
            cursor: picking ? 'progress' : 'pointer',
            fontFamily: 'var(--font-josefin)',
            fontSize: 13,
            letterSpacing: '0.22em',
            textTransform: 'uppercase',
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            boxShadow: '0 10px 30px rgba(196,154,42,0.28), inset 0 1px 0 rgba(255,255,255,0.25)',
          }}
        >
          <Sparkles size={15} strokeWidth={1.6} />
          Explore the demo
          <ArrowRight size={15} strokeWidth={1.6} />
        </button>

        <div
          style={{
            textAlign: 'center',
            fontSize: 10,
            letterSpacing: '0.28em',
            textTransform: 'uppercase',
            color: 'var(--text-dim)',
            fontFamily: 'var(--font-josefin)',
            marginBottom: 10,
          }}
        >
          Or sign in as a team member
        </div>

        <div
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 14,
            padding: 16,
            boxShadow: '0 30px 60px rgba(0,0,0,0.35)',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            {TEAM.map(({ first: name, titles }) => (
              <button
                key={name}
                type="button"
                onClick={() => handlePick(name)}
                disabled={picking !== null}
                style={{
                  appearance: 'none',
                  padding: '16px 14px',
                  minHeight: 56,
                  borderRadius: 10,
                  background: picking === name ? 'rgb(196,154,42)' : 'var(--surface-elevated)',
                  color: picking === name ? '#0a0a0a' : 'var(--text-primary)',
                  border: '1px solid var(--border)',
                  cursor: picking ? 'progress' : 'pointer',
                  fontFamily: 'var(--font-josefin)',
                  fontSize: 14,
                  letterSpacing: '0.06em',
                  fontWeight: 400,
                  textAlign: 'left',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  transition: 'background 160ms ease, transform 100ms ease',
                  transform: picking === name ? 'scale(0.98)' : 'none',
                  boxShadow: picking === name ? '0 2px 12px rgba(196,154,42,0.35)' : 'inset 0 1px 0 rgba(255,255,255,0.04)',
                }}
              >
                <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                  <span>{name}{isAdminName(name) && <span style={{ marginLeft: 6, fontSize: 9, letterSpacing: '0.18em', color: picking === name ? '#0a0a0a' : 'var(--accent)' }}>ADMIN</span>}</span>
                  <span style={{ fontFamily: 'var(--font-urbanist)', fontSize: 11, letterSpacing: 0, opacity: 0.6, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{titles[0]}</span>
                </span>
                <ArrowRight size={14} style={{ opacity: 0.5, flexShrink: 0 }} />
              </button>
            ))}
          </div>

          <div style={{ height: 1, background: 'var(--border-subtle)', margin: '18px 0 12px' }} />

          <button
            type="button"
            onClick={() => signInAsGuest()}
            disabled={picking !== null}
            style={{
              width: '100%',
              padding: '14px 16px',
              minHeight: 52,
              borderRadius: 10,
              background: 'transparent',
              border: '1px dashed var(--border)',
              color: 'var(--text-muted)',
              cursor: picking ? 'progress' : 'pointer',
              fontFamily: 'var(--font-josefin)',
              fontSize: 11,
              letterSpacing: '0.22em',
              textTransform: 'uppercase',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            <UserCircle2 size={14} />
            Continue as Guest
          </button>
        </div>

        <p
          style={{
            marginTop: 18,
            fontSize: 11,
            color: 'var(--text-dim)',
            fontFamily: 'var(--font-urbanist)',
            textAlign: 'center',
            lineHeight: 1.6,
          }}
        >
          Admins see bookings, payroll admin and reports. Sign out any time from the menu.
          <br />
          Demo Event Ops · All people, clients and events are fictional
        </p>
      </div>
    </div>
  );
}

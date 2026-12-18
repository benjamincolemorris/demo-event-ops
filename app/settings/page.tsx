'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Moon, Sun, Vibrate, LogOut, Info, CheckCircle2, Smartphone, RotateCcw } from 'lucide-react';
import Github from '@/components/GithubIcon';
import { resetDemoData } from '@/lib/demo/db';
import { REPO_URL } from '@/components/DemoBadge';
import Link from 'next/link';
import GlobalNav from '@/components/GlobalNav';
import { useTheme, type Theme } from '@/lib/themeContext';
import { useAuth } from '@/lib/authContext';
import { useStandalone } from '@/lib/useStandalone';
import { getHapticsEnabled, setHapticsEnabled, haptic } from '@/lib/interactions';
import { notifySuccess } from '@/lib/toastContext';

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { user, signOut } = useAuth();
  const standalone = useStandalone();
  const [haptics, setHaptics] = useState(true);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!confirmReset) return;
    const t = setTimeout(() => setConfirmReset(false), 2500);
    return () => clearTimeout(t);
  }, [confirmReset]);

  async function handleReset() {
    if (!confirmReset) { setConfirmReset(true); return; }
    await resetDemoData();
    window.location.reload();
  }

  useEffect(() => {
    setHaptics(getHapticsEnabled());
  }, []);

  function handleTheme(next: Theme) {
    setTheme(next);
    haptic('light');
  }

  function handleHaptics(on: boolean) {
    setHaptics(on);
    setHapticsEnabled(on);
    if (on) haptic('medium');
    notifySuccess(`Haptics ${on ? 'enabled' : 'muted'}`);
  }

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)' }}>
      <GlobalNav />
      <motion.main
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-2xl mx-auto px-6 pt-28 pb-24"
      >
        <div className="mb-10">
          <div className="section-overline mb-3">Preferences</div>
          <h1 className="section-title">Settings</h1>
          {user?.name && (
            <p className="mt-2 text-sm" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)' }}>
              Signed in as {user.name}
            </p>
          )}
        </div>

        <div className="space-y-8">
          {/* Appearance */}
          <Section title="Appearance">
            <RowLabel>Theme</RowLabel>
            <div className="flex gap-2 flex-wrap">
              <ThemeButton icon={<Sun size={14} />}  label="Light" active={theme === 'light'} onClick={() => handleTheme('light')} />
              <ThemeButton icon={<Moon size={14} />} label="Dark"  active={theme === 'dark'}  onClick={() => handleTheme('dark')} />
            </div>
          </Section>

          {/* Feedback */}
          <Section title="Feedback">
            <ToggleRow
              icon={<Vibrate size={14} />}
              label="Haptic feedback"
              hint="Tiny vibration on taps, swipes, and long-press. Ignored on desktop and iOS Safari."
              on={haptics}
              onChange={handleHaptics}
            />
          </Section>

          {/* Install */}
          <Section title="App">
            <Row icon={<Smartphone size={14} />} label="Install status">
              {standalone ? (
                <Badge tone="success" icon={<CheckCircle2 size={11} />}>Installed</Badge>
              ) : (
                <Badge tone="muted">Running in browser</Badge>
              )}
            </Row>
            <p className="mt-3 text-xs" style={{ color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
              Add to Home Screen in your browser to install as a standalone app.
            </p>
          </Section>

          {/* Demo */}
          <Section title="Demo data">
            <p className="mb-4 text-sm" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', lineHeight: 1.6 }}>
              This is a public demo. Every person, client, event and expense is fictional. Changes you make are saved
              only in this browser — reset any time to restore the original workspace.
            </p>
            <div className="flex gap-2 flex-wrap">
              <button
                onClick={handleReset}
                className="btn-premium w-full sm:w-auto"
                style={{ padding: '12px 22px', ...(confirmReset ? { color: 'rgba(248,113,113,0.9)', borderColor: 'rgba(248,113,113,0.4)' } : {}) }}
              >
                <RotateCcw size={13} strokeWidth={1.5} />
                {confirmReset ? 'Tap again to reset' : 'Reset demo data'}
              </button>
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="btn-premium w-full sm:w-auto" style={{ padding: '12px 22px' }}>
                <Github size={13} strokeWidth={1.5} />
                View source
              </a>
            </div>
          </Section>

          {/* Account */}
          <Section title="Account">
            <button
              onClick={signOut}
              className="btn-premium w-full sm:w-auto"
              style={{ padding: '12px 22px', color: 'rgba(248,113,113,0.85)', borderColor: 'rgba(248,113,113,0.35)' }}
            >
              <LogOut size={13} strokeWidth={1.5} />
              Sign out
            </button>
          </Section>

          <p className="pt-6 border-t text-xs flex items-center gap-2" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)' }}>
            <Info size={12} />
            <span>
              Demo Event Ops &middot; Demo workspace &middot;{' '}
              <Link href="/incidents" style={{ color: 'var(--text-muted)', textDecoration: 'underline' }}>
                History &amp; Incidents
              </Link>
            </span>
          </p>
        </div>
      </motion.main>
    </div>
  );
}

// ─── Building blocks ────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="pb-6" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
      <h2 className="text-[11px] tracking-[0.28em] uppercase mb-4"
        style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)', fontWeight: 400 }}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function RowLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[13px] mb-3" style={{ color: 'var(--text-secondary)', fontFamily: 'var(--font-urbanist)' }}>
      {children}
    </div>
  );
}

function Row({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2" style={{ color: 'var(--text-secondary)', fontFamily: 'var(--font-urbanist)', fontSize: 13 }}>
        <span style={{ color: 'var(--text-dim)' }}>{icon}</span>
        {label}
      </div>
      {children}
    </div>
  );
}

function ThemeButton({ icon, label, active, onClick }: { icon: React.ReactNode; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="btn-press flex items-center gap-2 transition-all"
      style={{
        padding: '10px 16px',
        borderRadius: 10,
        border: `1px solid ${active ? 'var(--accent-border-strong)' : 'var(--border)'}`,
        background: active ? 'var(--accent-bg)' : 'var(--surface)',
        color: active ? 'var(--accent)' : 'var(--text-secondary)',
        fontFamily: 'var(--font-josefin)',
        fontSize: 12,
        letterSpacing: '0.14em',
        textTransform: 'uppercase',
        minHeight: 44,
      }}
    >
      {icon}
      {label}
    </button>
  );
}

function ToggleRow({ icon, label, hint, on, onChange }: { icon: React.ReactNode; label: string; hint?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex-1">
        <div className="flex items-center gap-2" style={{ color: 'var(--text-secondary)', fontFamily: 'var(--font-urbanist)', fontSize: 13 }}>
          <span style={{ color: 'var(--text-dim)' }}>{icon}</span>
          {label}
        </div>
        {hint && (
          <p className="mt-1 text-xs" style={{ color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', maxWidth: 380 }}>
            {hint}
          </p>
        )}
      </div>
      <button
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={() => onChange(!on)}
        style={{
          flexShrink: 0,
          width: 48,
          height: 28,
          borderRadius: 999,
          background: on ? 'var(--accent-bg-strong)' : 'var(--surface-elevated)',
          border: `1px solid ${on ? 'var(--accent-border-strong)' : 'var(--border)'}`,
          position: 'relative',
          transition: 'all 220ms cubic-bezier(0.25,0.46,0.45,0.94)',
          cursor: 'pointer',
          minWidth: 48,
          minHeight: 28,
        }}
      >
        <span
          aria-hidden
          style={{
            position: 'absolute',
            top: 2,
            left: on ? 22 : 2,
            width: 22,
            height: 22,
            borderRadius: '50%',
            background: on ? 'var(--accent)' : 'var(--text-dim)',
            transition: 'left 220ms cubic-bezier(0.25,0.46,0.45,0.94), background 220ms ease',
          }}
        />
      </button>
    </div>
  );
}

function Badge({ tone, icon, children }: { tone: 'success' | 'muted'; icon?: React.ReactNode; children: React.ReactNode }) {
  const palette = tone === 'success'
    ? { bg: 'rgba(120,200,140,0.10)', border: 'rgba(120,200,140,0.35)', color: 'rgba(140,220,160,0.95)' }
    : { bg: 'var(--surface)', border: 'var(--border)', color: 'var(--text-muted)' };
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.16em]"
      style={{
        padding: '4px 10px',
        borderRadius: 999,
        border: `1px solid ${palette.border}`,
        background: palette.bg,
        color: palette.color,
        fontFamily: 'var(--font-josefin)',
      }}
    >
      {icon}
      {children}
    </span>
  );
}

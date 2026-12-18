import Link from 'next/link';
import { ArrowLeft, LayoutGrid } from 'lucide-react';

// Custom 404: a stage spotlight aimed at an empty spot on stage. Wired to
// the gold accent — reads as branded, not generic. Beam breathes via
// CSS animation. Fully accessible (SVG has role="img", labelled).

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center px-6 py-16" style={{ background: 'var(--bg)' }}>
      <div className="max-w-md text-center">
        <UnpluggedSpotlight />

        <div className="text-[10px] tracking-[0.42em] uppercase text-[var(--accent)] font-[var(--font-josefin)] font-medium mb-4 opacity-90 mt-6">
          404 · Signal lost
        </div>

        <h1 className="font-[var(--font-josefin)] text-4xl sm:text-5xl font-extralight tracking-[0.02em] text-[var(--text-primary)] leading-tight mb-4">
          Nothing here.
        </h1>

        <p className="text-[14px] leading-relaxed text-[var(--text-muted)] font-[var(--font-urbanist)] font-light mb-8">
          This page is dark. It may have been moved, archived, or never existed.
          Let&apos;s get you back on track.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 min-h-[44px] px-6 rounded-lg border border-[var(--accent-border-strong)] bg-[var(--accent-bg-strong)] text-[var(--accent-light)] font-[var(--font-josefin)] text-[12px] tracking-[0.12em] uppercase font-medium hover:bg-[rgba(var(--accent-rgb),0.24)] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.8} />
            Home
          </Link>
          <Link
            href="/events"
            className="inline-flex items-center gap-2 min-h-[44px] px-6 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] font-[var(--font-josefin)] text-[12px] tracking-[0.12em] uppercase font-medium hover:bg-[var(--surface-elevated)] transition-colors"
          >
            <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.6} />
            Events
          </Link>
        </div>
      </div>
    </div>
  );
}

function UnpluggedSpotlight() {
  return (
    <svg
      role="img"
      aria-label="Unplugged spotlight with a broken beam"
      viewBox="0 0 260 200"
      className="mx-auto"
      style={{ width: '100%', maxWidth: 260, height: 'auto' }}
    >
      <defs>
        {/* Warm 2700K beam — same palette as team-page beams */}
        <radialGradient id="beam" cx="50%" cy="0%" r="80%">
          <stop offset="0%"   stopColor="rgba(255,205,140,0.55)" />
          <stop offset="45%"  stopColor="rgba(255,180,100,0.18)" />
          <stop offset="100%" stopColor="rgba(255,180,100,0)" />
        </radialGradient>
        <radialGradient id="cutBeam" cx="50%" cy="0%" r="80%">
          <stop offset="0%"   stopColor="rgba(255,205,140,0.22)" />
          <stop offset="60%"  stopColor="rgba(255,180,100,0.06)" />
          <stop offset="100%" stopColor="rgba(255,180,100,0)" />
        </radialGradient>
        <linearGradient id="body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(255,255,255,0.14)" />
          <stop offset="60%" stopColor="rgba(255,255,255,0.06)" />
          <stop offset="100%" stopColor="rgba(0,0,0,0.10)" />
        </linearGradient>
        <linearGradient id="cable" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%"  stopColor="rgba(196,154,42,0.55)" />
          <stop offset="100%" stopColor="rgba(196,154,42,0.15)" />
        </linearGradient>
      </defs>

      {/* Truss beam the spotlight hangs from */}
      <rect x="20"  y="12" width="220" height="6" rx="2" fill="rgba(255,255,255,0.12)" />
      <rect x="30"  y="18" width="6"   height="6"       fill="rgba(255,255,255,0.06)" />
      <rect x="224" y="18" width="6"   height="6"       fill="rgba(255,255,255,0.06)" />

      {/* Clamp + yoke */}
      <rect x="118" y="18" width="24" height="10" rx="2" fill="rgba(255,255,255,0.20)" />
      <rect x="126" y="28" width="8"  height="8"  fill="rgba(255,255,255,0.14)" />

      {/* Fixture body */}
      <g transform="translate(96 36) rotate(-4 34 30)">
        <rect x="0"   y="0"  width="68" height="46" rx="6" fill="url(#body)" stroke="rgba(255,255,255,0.18)" strokeWidth="0.8" />
        <rect x="4"   y="4"  width="60" height="8"  rx="2" fill="rgba(255,255,255,0.05)" />
        <circle cx="34" cy="30" r="7"  fill="rgba(255,220,150,0.7)" />
        <circle cx="34" cy="30" r="11" fill="none" stroke="rgba(255,220,150,0.15)" strokeWidth="1" />
      </g>

      {/* Broken beam: soft top light, then a gap, then a faint bottom pool */}
      <path d="M104 80 L60 200 L200 200 L156 80 Z" fill="url(#beam)" opacity="0.6">
        <animate attributeName="opacity" values="0.6;0.35;0.6" dur="3.4s" repeatCount="indefinite" />
      </path>
      {/* Cut / dark break */}
      <rect x="60" y="126" width="140" height="14" fill="var(--bg)" opacity="0.92" />
      {/* Faint stub of beam below the break */}
      <path d="M78 140 L60 200 L200 200 L182 140 Z" fill="url(#cutBeam)" />

      {/* Unplugged cable dangling */}
      <path d="M132 44 C 128 60, 118 64, 108 62" stroke="url(#cable)" strokeWidth="2" fill="none" strokeLinecap="round" />
      <circle cx="106" cy="62" r="3" fill="rgba(196,154,42,0.85)" />
    </svg>
  );
}

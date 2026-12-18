'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ArrowRight, Calendar, Package, CreditCard, Clipboard, LayoutGrid, Receipt, Users, ExternalLink, ChevronDown } from 'lucide-react';
import GlobalNav from '@/components/GlobalNav';

// Globe — SSR disabled (uses Three.js)
const GlobeSection = dynamic(() => import('@/components/GlobeSection'), { ssr: false, loading: () => (
  <div style={{ height: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    <div className="skeleton" style={{ width: 48, height: 48, borderRadius: '50%' }} />
  </div>
) });

// ─── Background video ─────────────────────────────────────────────────────────
// React 19 + iOS Safari: the `muted` JSX prop sometimes doesn't make it onto the
// underlying element on first paint, which makes Safari refuse to autoplay and
// show the native play-button overlay. Setting muted/playsInline imperatively on
// a ref BEFORE the first play() call works around it. Also retry on user touch.

function BgVideo({ src, poster }: { src: string; poster?: string }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.setAttribute('x5-playsinline', '');

    const tryPlay = () => {
      // Reassert muted right before play() — Safari sometimes loses it after
      // pause events or visibility changes.
      v.muted = true;
      const p = v.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    };

    tryPlay();

    const onLoaded = () => tryPlay();
    // If Safari pauses the video (Low Power Mode, scroll out, tab switch),
    // immediately ask for play again.
    const onPause = () => { if (!v.ended) tryPlay(); };
    const onVis = () => { if (document.visibilityState === 'visible') tryPlay(); };

    v.addEventListener('loadedmetadata', onLoaded);
    v.addEventListener('canplay', onLoaded);
    v.addEventListener('pause', onPause);
    v.addEventListener('suspend', onPause);
    v.addEventListener('stalled', onPause);
    document.addEventListener('visibilitychange', onVis);

    // Resume when scrolled back into view (covers iOS dropping offscreen videos).
    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        entries => { for (const e of entries) if (e.isIntersecting) tryPlay(); },
        { threshold: 0.05 }
      );
      io.observe(v);
    }

    // Periodic safety net — if video is paused but should be playing, kick it.
    const poll = window.setInterval(() => {
      if (v.paused && !v.ended && document.visibilityState === 'visible') tryPlay();
    }, 2500);

    // First user interaction — covers iOS Low Power Mode which silently blocks
    // autoplay until the user has touched the page once.
    const kick = () => { tryPlay(); };
    window.addEventListener('touchstart', kick, { passive: true });
    window.addEventListener('click',      kick);
    window.addEventListener('scroll',     kick, { passive: true });

    return () => {
      v.removeEventListener('loadedmetadata', onLoaded);
      v.removeEventListener('canplay', onLoaded);
      v.removeEventListener('pause', onPause);
      v.removeEventListener('suspend', onPause);
      v.removeEventListener('stalled', onPause);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('touchstart', kick);
      window.removeEventListener('click',      kick);
      window.removeEventListener('scroll',     kick);
      window.clearInterval(poll);
      io?.disconnect();
    };
  }, [src]);

  return (
    <video
      ref={ref}
      autoPlay
      loop
      muted
      playsInline
      preload="auto"
      poster={poster}
      disablePictureInPicture
      controls={false}
      tabIndex={-1}
      aria-hidden
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        display: 'block',
        pointerEvents: 'none',
        backgroundColor: '#0a0a0a',
      }}
    >
      <source src={src} type="video/mp4" />
    </video>
  );
}

// ─── Feature Grid ─────────────────────────────────────────────────────────────

// To restore Rundown to the Quick Access grid, uncomment the last entry below.
// (Booking was previously here too — replaced by Receipts. To bring it back,
// re-add: { href: '/booking', label: 'Booking', sub: 'Build quotes & create events', icon: BookOpen, external: false }
// and re-import BookOpen from lucide-react.)
const FEATURES = [
  { href: '/events',    label: 'Events Board',  sub: 'Manage cases & track readiness', icon: LayoutGrid, external: false },
  { href: '/receipts',  label: 'Receipts',      sub: 'Upload & auto-categorize expenses', icon: Receipt,    external: false },
  { href: '/inventory', label: 'Inventory',     sub: 'Track all cases across shops',   icon: Package,    external: false },
  { href: '/payroll',   label: 'Payroll',       sub: 'Submit hours & manage pay',      icon: CreditCard, external: false },
  { href: '/schedule',  label: 'Team Schedule', sub: 'See who\'s working when',        icon: Calendar,   external: false },
  { href: '/team',      label: 'Meet the Team', sub: 'Roster, roles & bios',            icon: Users,      external: false },
  // { href: '/rundown',   label: 'The Rundown',   sub: 'Tasks, priorities & to-dos',     icon: Clipboard,  external: false },
];

// Company call countdown
function getCallCountdown(): { label: string; sublabel: string; isLive: boolean } {
  const now = new Date();
  const etNow = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const day = etNow.getDay();
  const hour = etNow.getHours();
  const min = etNow.getMinutes();

  if (day === 1 && hour === 11) {
    return { label: 'Call is Live', sublabel: 'Join now →', isLive: true };
  }

  const next = new Date(etNow);
  const daysUntilMonday = (1 - day + 7) % 7 || (hour >= 12 ? 7 : 0);
  next.setDate(next.getDate() + daysUntilMonday);
  next.setHours(11, 0, 0, 0);

  const diffMs = next.getTime() - etNow.getTime();
  const diffH = Math.floor(diffMs / (1000 * 60 * 60));
  const diffD = Math.floor(diffH / 24);
  const remH = diffH % 24;
  const diffM = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

  if (diffD > 0) return { label: `${diffD} days ${remH} hours`, sublabel: 'until next call', isLive: false };
  if (diffH > 0) return { label: `${diffH} hours ${diffM} minutes`, sublabel: 'until next call', isLive: false };
  return { label: `${diffM} minutes`, sublabel: 'until next call', isLive: false };
}

function FeatureCard({ feature, index }: { feature: typeof FEATURES[0]; index: number }) {
  const Icon = feature.icon;

  return (
    <Link href={feature.href} style={{ display: 'block', height: '100%' }}>
      <motion.div
        initial={{ opacity: 0, y: 28 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-60px' }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1], delay: index * 0.08 }}
        className="group feature-card"
        style={{
          position: 'relative',
          padding: '26px 24px 24px',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px',
          borderRadius: '16px',
          background: 'rgba(255,255,255,0.05)',
          backdropFilter: 'blur(40px) saturate(180%)',
          WebkitBackdropFilter: 'blur(40px) saturate(180%)',
          border: '1px solid rgba(255,255,255,0.10)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08), 0 6px 24px rgba(0,0,0,0.22)',
          transition: 'transform 360ms cubic-bezier(0.25,0.46,0.45,0.94), box-shadow 360ms ease, border-color 360ms ease, background 360ms ease',
          willChange: 'transform',
          cursor: 'pointer',
          overflow: 'hidden',
          isolation: 'isolate',
        }}
        whileHover={{
          y: -4,
          transition: { duration: 0.4, ease: [0.25, 0.46, 0.45, 0.94] },
        }}
      >
        {/* corner glow */}
        <div aria-hidden style={{
          position: 'absolute', top: -40, right: -40, width: 140, height: 140,
          background: 'radial-gradient(circle, rgba(196,154,42,0.18), transparent 70%)',
          opacity: 0, transition: 'opacity 480ms ease', pointerEvents: 'none', zIndex: 0,
        }} className="feature-card-glow" />
        <div style={{
          position: 'relative', zIndex: 1,
          width: '40px',
          height: '40px',
          borderRadius: '12px',
          background: 'linear-gradient(140deg, rgba(196,154,42,0.18), rgba(196,154,42,0.06))',
          border: '1px solid rgba(196,154,42,0.18)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.10)',
          transition: 'transform 360ms cubic-bezier(0.25,0.46,0.45,0.94), background 360ms ease, border-color 360ms ease',
        }} className="feature-card-icon">
          <Icon size={18} strokeWidth={1.5} style={{ color: 'var(--accent-light)' }} />
        </div>
        <div style={{ position: 'relative', zIndex: 1, marginTop: 'auto' }}>
          <div style={{ fontSize: '15px', fontWeight: 400, letterSpacing: '0.02em', color: '#ffffff', fontFamily: 'var(--font-josefin)', marginBottom: '6px' }}>
            {feature.label}
          </div>
          <div style={{ fontSize: '12.5px', fontWeight: 300, color: 'rgba(255,255,255,0.62)', fontFamily: 'var(--font-urbanist)', lineHeight: 1.55 }}>
            {feature.sub}
          </div>
        </div>
      </motion.div>
    </Link>
  );
}

// ─── Landing Page ─────────────────────────────────────────────────────────────

const GLOW_DELAY = 1.4;

export default function LandingPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [callInfo, setCallInfo] = useState<ReturnType<typeof getCallCountdown> | null>(null);

  useEffect(() => {
    setCallInfo(getCallCountdown());
    const interval = setInterval(() => setCallInfo(getCallCountdown()), 60000);
    return () => clearInterval(interval);
  }, []);

  // Landing is always rendered dark, regardless of the user's theme preference —
  // the identity depends on the hero video + spotlight beams reading over near-
  // black. Force data-theme="dark" on <html> while mounted; restore whatever
  // was there on unmount so the rest of the app still respects the user's pref.
  useEffect(() => {
    const html = document.documentElement;
    const prev = html.getAttribute('data-theme');
    const prevColorScheme = html.style.colorScheme;
    html.setAttribute('data-theme', 'dark');
    html.style.colorScheme = 'dark';
    return () => {
      if (prev) html.setAttribute('data-theme', prev);
      html.style.colorScheme = prevColorScheme;
    };
  }, []);

  // Background dot grid + slow radial sweep (always dark on landing hero)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf: number;
    let t = 0;

    function resize() {
      canvas!.width  = window.innerWidth;
      canvas!.height = window.innerHeight;
    }

    function draw() {
      if (!ctx || !canvas) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Landing is dark-only, so the dot color is always the dark palette.
      ctx.fillStyle = 'rgba(255,255,255,0.022)';
      const spacing = 40;
      for (let x = 0; x < canvas.width; x += spacing) {
        for (let y = 0; y < canvas.height; y += spacing) {
          ctx.beginPath();
          ctx.arc(x, y, 0.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const cx = canvas.width  / 2 + Math.sin(t * 0.00028) * canvas.width  * 0.14;
      const cy = canvas.height / 2 + Math.cos(t * 0.00020) * canvas.height * 0.10;
      const r  = Math.max(canvas.width, canvas.height) * 0.6;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, 'rgba(60,110,150,0.055)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      t++;
      raf = requestAnimationFrame(draw);
    }

    resize();
    draw();
    window.addEventListener('resize', resize);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, []);

  return (
    <div data-force-dark className="min-h-screen flex flex-col" style={{ background: 'var(--landing-bg)', position: 'relative', overflow: 'hidden' }}>
      {/* Page-wide background canvas (hero only — dark always) */}
      <canvas
        ref={canvasRef}
        style={{ position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none' }}
      />

      {/* Nav — auto-detects landing route inside GlobalNav and renders as
          fixed transparent glass so the hero video bleeds under it. */}
      <GlobalNav />

      {/* Hero — video background with content overlay */}
      <main
        id="main-content"
        className="relative z-10"
        style={{ position: 'relative', overflow: 'hidden' }}
      >
        {/* Background video — fills entire hero */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.4, delay: 0.2, ease: 'easeOut' }}
          style={{ position: 'absolute', inset: 0, zIndex: 0 }}
        >
          <BgVideo src="/hero-video.mp4" />

          {/* Inward gold-to-background masking gradient — all four edges (subtle) */}
          {/* Top edge */}
          <div style={{
            position: 'absolute', top: 0, left: 0, right: 0, height: '25%', pointerEvents: 'none',
            background: 'linear-gradient(to bottom, var(--landing-bg) 0%, rgba(10,10,10,0.6) 35%, rgba(196,154,42,0.04) 70%, transparent 100%)',
          }} />
          {/* Bottom edge */}
          <div style={{
            position: 'absolute', bottom: 0, left: 0, right: 0, height: '30%', pointerEvents: 'none',
            background: 'linear-gradient(to top, var(--landing-bg) 0%, rgba(10,10,10,0.6) 35%, rgba(196,154,42,0.04) 70%, transparent 100%)',
          }} />
          {/* Left edge */}
          <div style={{
            position: 'absolute', top: 0, bottom: 0, left: 0, width: '20%', pointerEvents: 'none',
            background: 'linear-gradient(to right, var(--landing-bg) 0%, rgba(10,10,10,0.45) 40%, rgba(196,154,42,0.03) 70%, transparent 100%)',
          }} />
          {/* Right edge */}
          <div style={{
            position: 'absolute', top: 0, bottom: 0, right: 0, width: '20%', pointerEvents: 'none',
            background: 'linear-gradient(to left, var(--landing-bg) 0%, rgba(10,10,10,0.45) 40%, rgba(196,154,42,0.03) 70%, transparent 100%)',
          }} />
          {/* Corner blend */}
          <div style={{
            position: 'absolute', inset: 0, pointerEvents: 'none',
            background: 'radial-gradient(ellipse at center, transparent 40%, rgba(10,10,10,0.15) 65%, rgba(196,154,42,0.03) 80%, var(--landing-bg) 100%)',
          }} />
          {/* Darken for text legibility — flat overlay + centered radial
              vignette. Bumped from 0.55 → 0.68 flat + tightened vignette so
              headline text stays readable against every video frame (some
              hero shots go bright and washed the white text before). */}
          <div style={{
            position: 'absolute', inset: 0, pointerEvents: 'none',
            background: 'rgba(0,0,0,0.68)',
          }} />
          <div style={{
            position: 'absolute', inset: 0, pointerEvents: 'none',
            background: 'radial-gradient(ellipse 65% 50% at 50% 45%, rgba(0,0,0,0.65) 0%, rgba(0,0,0,0.35) 55%, transparent 92%)',
          }} />
        </motion.div>

        {/* Content overlay */}
        <div
          className="relative flex flex-col items-center justify-center px-6 text-center"
          style={{ minHeight: '90vh', zIndex: 1, paddingTop: '120px', paddingBottom: '80px' }}
        >
          {/* Overline */}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            style={{ fontSize: '11px', letterSpacing: '0.42em', textTransform: 'uppercase', color: '#ffdc8c', fontFamily: 'var(--font-josefin)', marginBottom: '32px', fontWeight: 500, textShadow: '0 1px 4px rgba(0,0,0,0.95), 0 3px 14px rgba(0,0,0,0.7)' }}
          >
            Demo Event Ops
          </motion.div>

          {/* Title — pure white with a strong static drop shadow so the text
              stays readable regardless of what frame the hero video is on.
              (Previously the text-shadow was framer-motion-animated in over
              ~3s, and mid-animation the words vanished against light video
              frames.) */}
          <motion.h1
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
            style={{
              fontFamily: 'var(--font-josefin)',
              fontWeight: 200,
              letterSpacing: '0.04em',
              color: '#ffffff',
              lineHeight: 1.02,
              marginBottom: 0,
              textShadow: '0 2px 6px rgba(0,0,0,0.95), 0 6px 22px rgba(0,0,0,0.75), 0 0 60px rgba(0,0,0,0.55)',
            }}
            className="text-6xl sm:text-7xl md:text-8xl lg:text-[104px]"
          >
            Production
          </motion.h1>

          <motion.h1
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.38, ease: [0.16, 1, 0.3, 1] }}
            style={{
              fontFamily: 'var(--font-josefin)',
              fontWeight: 200,
              letterSpacing: '0.04em',
              color: '#ffffff',
              lineHeight: 1.02,
              marginBottom: '32px',
              textShadow: '0 2px 6px rgba(0,0,0,0.95), 0 6px 22px rgba(0,0,0,0.75), 0 0 60px rgba(0,0,0,0.55)',
            }}
            className="text-6xl sm:text-7xl md:text-8xl lg:text-[104px]"
          >
            Operations
          </motion.h1>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, delay: 0.75 }}
            style={{
              fontSize: '16px',
              fontWeight: 400,
              color: '#ffffff',
              fontFamily: 'var(--font-urbanist)',
              letterSpacing: '0.02em',
              maxWidth: '480px',
              lineHeight: 1.55,
              marginBottom: '40px',
              textShadow: '0 1px 4px rgba(0,0,0,0.95), 0 3px 14px rgba(0,0,0,0.7)',
            }}
          >
            Multi-location production management for Orlando &amp; Dallas
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.9, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col sm:flex-row items-center gap-3 mb-20 w-full sm:w-auto"
            style={{ maxWidth: '380px' }}
          >
            <Link
              href="/receipts"
              className="btn-accent w-full sm:w-auto justify-center"
              style={{
                padding: '16px 32px',
                color: '#ffe6a0',
                borderColor: 'rgba(255,210,120,0.55)',
                background: 'rgba(120,80,20,0.35)',
                fontSize: '13px',
                fontWeight: 500,
                backdropFilter: 'blur(14px) saturate(180%)',
                WebkitBackdropFilter: 'blur(14px) saturate(180%)',
                boxShadow: 'inset 0 1px 0 rgba(255,210,120,0.18), 0 8px 32px rgba(0,0,0,0.4)',
                textShadow: '0 1px 2px rgba(0,0,0,0.55)',
              }}
            >
              <Receipt size={15} strokeWidth={1.8} />
              Receipts
              <ArrowRight size={14} strokeWidth={1.8} />
            </Link>
            <Link
              href="/payroll"
              className="btn-premium w-full sm:w-auto justify-center"
              style={{
                padding: '16px 28px',
                color: 'rgba(255,255,255,0.98)',
                borderColor: 'rgba(255,255,255,0.32)',
                background: 'rgba(0,0,0,0.38)',
                fontSize: '13px',
                fontWeight: 500,
                backdropFilter: 'blur(14px) saturate(180%)',
                WebkitBackdropFilter: 'blur(14px) saturate(180%)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.10), 0 8px 32px rgba(0,0,0,0.4)',
                textShadow: '0 1px 2px rgba(0,0,0,0.55)',
              }}
            >
              <CreditCard size={15} strokeWidth={1.8} />
              Payroll
            </Link>
          </motion.div>

          {/* Stats */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, delay: 1.1 }}
            className="flex items-center gap-12 sm:gap-16"
          >
            <div className="text-center">
              <div className="sheen-text tnum" style={{ fontSize: '34px', fontWeight: 300, fontFamily: 'var(--font-josefin)', letterSpacing: '0.04em', lineHeight: 1, textShadow: '0 2px 4px rgba(0,0,0,0.7), 0 6px 20px rgba(0,0,0,0.5)' }}>
                2
              </div>
              <div style={{ fontSize: '10px', letterSpacing: '0.32em', textTransform: 'uppercase', color: '#ffffff', fontFamily: 'var(--font-josefin)', marginTop: '10px', fontWeight: 500, textShadow: '0 1px 4px rgba(0,0,0,0.95), 0 3px 12px rgba(0,0,0,0.6)' }}>
                Shops
              </div>
            </div>

            <div style={{ width: '1px', height: '36px', background: 'linear-gradient(to bottom, transparent, rgba(255,255,255,0.28), transparent)', flexShrink: 0 }} />

            <div className="text-center">
              <div className="sheen-text tnum" style={{ fontSize: '34px', fontWeight: 300, fontFamily: 'var(--font-josefin)', letterSpacing: '0.04em', lineHeight: 1, textShadow: '0 2px 4px rgba(0,0,0,0.7), 0 6px 20px rgba(0,0,0,0.5)' }}>
                ∞
              </div>
              <div style={{ fontSize: '10px', letterSpacing: '0.32em', textTransform: 'uppercase', color: '#ffffff', fontFamily: 'var(--font-josefin)', marginTop: '10px', fontWeight: 500, textShadow: '0 1px 4px rgba(0,0,0,0.95), 0 3px 12px rgba(0,0,0,0.6)' }}>
                Possibilities
              </div>
            </div>
          </motion.div>

          {/* Scroll affordance */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 1.8 }}
            style={{ position: 'absolute', bottom: '32px', left: '50%', transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', color: '#ffffff', textShadow: '0 1px 4px rgba(0,0,0,0.95), 0 3px 12px rgba(0,0,0,0.6)' }}
          >
            <div style={{ fontSize: '10px', letterSpacing: '0.32em', textTransform: 'uppercase', fontFamily: 'var(--font-josefin)', fontWeight: 500 }}>Scroll</div>
            <ChevronDown size={14} strokeWidth={1.8} className="scroll-bob" />
          </motion.div>
        </div>
      </main>

      {/* Feature Grid — video background with scroll reveal */}
      <section className="relative z-10" style={{ overflow: 'hidden' }}>
        {/* Background video */}
        <div style={{ position: 'absolute', inset: 0, zIndex: 0 }}>
          <BgVideo src="/features-video.mp4" />
          {/* Darken overlay for card readability */}
          <div style={{
            position: 'absolute', inset: 0, pointerEvents: 'none',
            background: 'rgba(0,0,0,0.55)',
          }} />
          {/* Top edge blend into page bg */}
          <div style={{
            position: 'absolute', top: 0, left: 0, right: 0, height: '30%', pointerEvents: 'none',
            background: 'linear-gradient(to bottom, var(--landing-bg) 0%, rgba(10,10,10,0.5) 50%, transparent 100%)',
          }} />
          {/* Bottom edge blend */}
          <div style={{
            position: 'absolute', bottom: 0, left: 0, right: 0, height: '30%', pointerEvents: 'none',
            background: 'linear-gradient(to top, var(--landing-bg) 0%, rgba(10,10,10,0.5) 50%, transparent 100%)',
          }} />
        </div>

        {/* Content */}
        <div className="relative px-6 py-24" style={{ zIndex: 1 }}>
          <div className="max-w-5xl mx-auto">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-80px' }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '32px' }}
            >
              <div style={{ width: '32px', height: '1px', background: 'linear-gradient(90deg, transparent, rgba(196,154,42,0.7))' }} />
              <div className="section-overline" style={{ color: 'rgba(255,255,255,0.78)', textShadow: '0 2px 8px rgba(0,0,0,0.5)' }}>
                Quick Access
              </div>
              <div style={{ flex: 1, height: '1px', background: 'linear-gradient(90deg, rgba(196,154,42,0.4), transparent)' }} />
            </motion.div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {FEATURES.map((feature, i) => (
                <FeatureCard key={feature.href} feature={feature} index={i} />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Company Call & Receipts */}
      {callInfo && (
        <section className="relative z-10 px-6 py-12" style={{ background: 'var(--landing-bg)' }}>
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          >
          <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <a
              href="https://meet.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-4 px-6 py-4 transition-all hover:opacity-80"
              style={{
                border: callInfo.isLive ? '1px solid rgba(34,197,94,0.4)' : '1px solid var(--border)',
                borderRadius: '12px',
                background: callInfo.isLive ? 'rgba(34,197,94,0.06)' : 'transparent',
              }}
            >
              {callInfo.isLive && (
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgb(34,197,94)', flexShrink: 0, animation: 'pulse-urgent 1.5s ease-in-out infinite' }} />
              )}
              <div>
                <div style={{ fontSize: '14px', fontWeight: 300, color: callInfo.isLive ? 'rgb(34,197,94)' : 'var(--text-primary)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.04em' }}>
                  {callInfo.isLive ? 'Call is Live' : 'Company Call'}
                </div>
                <div style={{ fontSize: '13px', fontWeight: 300, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', marginTop: '2px' }}>
                  {callInfo.isLive ? 'Click to join now' : `${callInfo.label} ${callInfo.sublabel}`}
                </div>
              </div>
              <ExternalLink size={14} style={{ color: 'var(--text-dim)', flexShrink: 0 }} />
            </a>

            <a
              href="/receipts"
              className="flex items-center gap-4 px-6 py-4 transition-all hover:opacity-80"
              style={{ border: '1px solid var(--border)', borderRadius: '12px' }}
            >
              <div>
                <div style={{ fontSize: '14px', fontWeight: 300, color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)', letterSpacing: '0.04em' }}>
                  Receipts
                </div>
                <div style={{ fontSize: '13px', fontWeight: 300, color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', marginTop: '2px' }}>
                  Company expense log
                </div>
              </div>
              <ExternalLink size={14} style={{ color: 'var(--text-dim)', flexShrink: 0 }} />
            </a>
          </div>
          </motion.div>
        </section>
      )}

      {/* Globe Section */}
      <section className="relative z-10" style={{ background: '#000008' }}>
        {/* Top gradient — smooth transition from landing-bg into globe space */}
        <div aria-hidden style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: '180px', pointerEvents: 'none', zIndex: 2,
          background: 'linear-gradient(to bottom, var(--landing-bg) 0%, rgba(10,10,10,0.7) 30%, rgba(0,0,8,0.3) 70%, transparent 100%)',
        }} />
        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.8 }}
          style={{ position: 'relative', zIndex: 1 }}
        >
          <div className="text-center pt-16 pb-8 px-6" style={{ position: 'relative', zIndex: 3 }}>
            <h2 style={{ fontSize: 'clamp(24px, 3vw, 34px)', fontWeight: 100, letterSpacing: '0.2em', textTransform: 'uppercase', color: '#ffffff', fontFamily: 'var(--font-josefin)', marginBottom: '10px', textShadow: '0 2px 20px rgba(0,0,0,0.8)' }}>
              Our Events
            </h2>
            <p style={{ fontSize: '14px', fontWeight: 300, color: 'rgba(255,255,255,0.7)', fontFamily: 'var(--font-urbanist)', letterSpacing: '0.04em', textShadow: '0 2px 12px rgba(0,0,0,0.8)' }}>
              Every place we&apos;ve brought the light
            </p>
          </div>
          <GlobeSection />
        </motion.div>
        {/* Bottom gradient — smooth transition back into landing-bg for footer */}
        <div aria-hidden style={{
          position: 'absolute', bottom: 0, left: 0, right: 0, height: '160px', pointerEvents: 'none', zIndex: 2,
          background: 'linear-gradient(to top, var(--landing-bg) 0%, rgba(10,10,10,0.7) 35%, rgba(0,0,8,0.3) 75%, transparent 100%)',
        }} />
      </section>

      {/* Footer */}
      <section className="relative z-10 px-6 py-12" style={{ background: 'var(--landing-bg)' }}>
        <div className="max-w-4xl mx-auto flex items-center gap-8">
          <Link href="/incidents" className="section-overline hover:opacity-60 transition-opacity" style={{ fontSize: '11px' }}>
            Incident Reports
          </Link>
          <Link href="/payroll" className="section-overline hover:opacity-60 transition-opacity" style={{ fontSize: '11px' }}>
            Payroll
          </Link>
          <Link href="/admin/payroll" className="section-overline hover:opacity-60 transition-opacity" style={{ fontSize: '11px' }}>
            Admin
          </Link>
        </div>
      </section>
    </div>
  );
}

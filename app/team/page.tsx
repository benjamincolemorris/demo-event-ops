'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import GlobalNav from '@/components/GlobalNav';
import { TEAM as APP_TEAM } from '@/lib/team';

const pageAnim = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.3, ease: [0.25, 0.1, 0.25, 1] as const } };

// ─── Team roster ──────────────────────────────────────────────────────────────

const TEAM = APP_TEAM.map(t => ({ name: t.name, titles: t.titles }));

// ─── Canvas constants ─────────────────────────────────────────────────────────

const CW = 600;   // canvas coordinate width
const CH = 240;   // canvas coordinate height
const FX_X = 300; // vanishing point X (canvas coords)

// Beam — originates from a visible pinspot fixture hanging at the top
const FIXTURE_Y  = 13;   // center of the fixture housing
const BEAM_START = 22;   // beam emerges just below the fixture lens
const BEAM_END   = 190;  // terminates in the warm pool on the name
const BEAM_LEN   = BEAM_END - BEAM_START;

// Breathe
const BREATHE_PERIOD = 4500;
const BREATHE_AMP    = 0.10;
const FADE_MS        = 500;

// ─── Small pinspot fixture drawn above the beam ──────────────────────────────
// A tiny anodized-aluminum housing hanging from the top edge — gives the light
// a tangible source instead of coming from thin air. The lens glows warm when
// the beam is active so it reads as the actual bulb.

function drawFixture(ctx: CanvasRenderingContext2D, cx: number, intensity: number) {
  // Hanging bar from top of canvas to the fixture
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, 4);
  ctx.stroke();
  ctx.restore();

  // Housing shell (dark rounded cylinder silhouette)
  const bodyW = 22;
  const bodyH = 16;
  const bx = cx - bodyW / 2;
  const by = FIXTURE_Y - bodyH / 2;

  const bodyGrad = ctx.createLinearGradient(bx, by, bx, by + bodyH);
  bodyGrad.addColorStop(0, '#1c1c1e');
  bodyGrad.addColorStop(0.5, '#0e0f13');
  bodyGrad.addColorStop(1, '#050508');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  // rounded rect
  const r = 3;
  ctx.moveTo(bx + r, by);
  ctx.lineTo(bx + bodyW - r, by);
  ctx.quadraticCurveTo(bx + bodyW, by, bx + bodyW, by + r);
  ctx.lineTo(bx + bodyW, by + bodyH - r);
  ctx.quadraticCurveTo(bx + bodyW, by + bodyH, bx + bodyW - r, by + bodyH);
  ctx.lineTo(bx + r, by + bodyH);
  ctx.quadraticCurveTo(bx, by + bodyH, bx, by + bodyH - r);
  ctx.lineTo(bx, by + r);
  ctx.quadraticCurveTo(bx, by, bx + r, by);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // Top rim highlight
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(bx + 2, by + 1, bodyW - 4, 1);

  // Lens aperture at the bottom of the housing (emits beam)
  const lensY = by + bodyH - 2;
  ctx.fillStyle = '#0a0a0e';
  ctx.beginPath();
  ctx.ellipse(cx, lensY, 6.5, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Glowing filament inside the lens — colors match the beam (2700K)
  if (intensity > 0.01) {
    const filamentGrad = ctx.createRadialGradient(cx, lensY, 0, cx, lensY, 8);
    filamentGrad.addColorStop(0, `rgba(255,220,150,${0.98 * intensity})`);
    filamentGrad.addColorStop(0.35, `rgba(255,180,95,${0.75 * intensity})`);
    filamentGrad.addColorStop(0.75, `rgba(255,140,55,${0.28 * intensity})`);
    filamentGrad.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = filamentGrad;
    ctx.beginPath();
    ctx.arc(cx, lensY, 9, 0, Math.PI * 2);
    ctx.fill();

    // Tight bright core
    ctx.fillStyle = `rgba(255,240,190,${0.9 * intensity})`;
    ctx.beginPath();
    ctx.ellipse(cx, lensY, 2.8, 1.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ─── Atmospheric beam + haze pool ─────────────────────────────────────────────
// 7-layer additive gradient beam. All layers now sit firmly in the 2700K
// tungsten range — the previous innermost layer was drifting toward cool
// yellow-white (255,240,180) which killed the warm premium feel.

const BEAM_LAYERS = [
  { hwSrc:  2, hwTerm:  22, r: 255, g: 210, b: 130, peak: 0.52 },
  { hwSrc:  4, hwTerm:  44, r: 255, g: 190, b: 105, peak: 0.34 },
  { hwSrc:  7, hwTerm:  70, r: 255, g: 170, b:  80, peak: 0.22 },
  { hwSrc: 11, hwTerm: 100, r: 255, g: 150, b:  60, peak: 0.13 },
  { hwSrc: 16, hwTerm: 135, r: 255, g: 130, b:  45, peak: 0.075 },
  { hwSrc: 26, hwTerm: 175, r: 255, g: 115, b:  35, peak: 0.042 },
  { hwSrc:  0, hwTerm: 218, r: 255, g: 100, b:  28, peak: 0.020 },
];

const DUST_STREAKS = [
  { dx: -18, angleDeg:  1.5, opacity: 0.06, y1: 0.05, y2: 0.82 },
  { dx:  22, angleDeg: -1.0, opacity: 0.05, y1: 0.10, y2: 0.76 },
  { dx:  -5, angleDeg:  0.8, opacity: 0.04, y1: 0.18, y2: 0.90 },
  { dx:  35, angleDeg: -1.8, opacity: 0.07, y1: 0.07, y2: 0.68 },
];

function drawAtmosphericBeam(
  ctx: CanvasRenderingContext2D,
  cx: number,
  beamStart: number,
  beamEnd: number,
  beamLen: number,
  intensity: number,
) {
  if (intensity < 0.005 || beamLen <= 0) return;

  // 7-layer atmospheric beam
  for (const layer of BEAM_LAYERS) {
    const x1 = cx - layer.hwSrc;
    const x2 = cx + layer.hwSrc;
    const x3 = cx + layer.hwTerm;
    const x4 = cx - layer.hwTerm;

    ctx.beginPath();
    ctx.moveTo(x1, beamStart);
    ctx.lineTo(x2, beamStart);
    ctx.lineTo(x3, beamEnd);
    ctx.lineTo(x4, beamEnd);
    ctx.closePath();

    const a = layer.peak * intensity;
    const grad = ctx.createLinearGradient(cx, beamStart, cx, beamEnd);
    grad.addColorStop(0.00, `rgba(${layer.r},${layer.g},${layer.b},${a})`);
    grad.addColorStop(0.55, `rgba(${layer.r},${layer.g},${layer.b},${a * 0.35})`);
    grad.addColorStop(1.00, `rgba(${layer.r},${layer.g},${layer.b},0)`);
    ctx.fillStyle = grad;
    ctx.fill();
  }

  // Haze pool at terminus — elliptical warm glow where light "pools" on the name.
  // Bigger, hotter, more saturated than before so the name actually sits in
  // visible warm light (the old pool was too subtle to register).
  ctx.save();
  ctx.translate(cx, beamEnd);
  ctx.scale(1, 38 / 220);
  const poolGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, 220);
  poolGrad.addColorStop(0.00, `rgba(255,200,120,${0.30 * intensity})`);
  poolGrad.addColorStop(0.25, `rgba(255,180,90,${0.18 * intensity})`);
  poolGrad.addColorStop(0.55, `rgba(255,160,65,${0.08 * intensity})`);
  poolGrad.addColorStop(1.00, 'rgba(255,140,40,0)');
  ctx.fillStyle = poolGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 220, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Hot spot — the bright pinpoint where the beam core hits the name plane.
  // Gives a crisp focal anchor so the eye lands on the name, not the pool.
  ctx.save();
  const hotGrad = ctx.createRadialGradient(cx, beamEnd, 0, cx, beamEnd, 26);
  hotGrad.addColorStop(0, `rgba(255,230,170,${0.55 * intensity})`);
  hotGrad.addColorStop(0.4, `rgba(255,190,110,${0.25 * intensity})`);
  hotGrad.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = hotGrad;
  ctx.beginPath();
  ctx.arc(cx, beamEnd, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Dust streaks — thin particle lines inside the beam
  for (const s of DUST_STREAKS) {
    const angleRad = (s.angleDeg * Math.PI) / 180;
    const dy1 = beamLen * s.y1;
    const dy2 = beamLen * s.y2;
    const sx1 = cx + s.dx + Math.tan(angleRad) * dy1;
    const sy1 = beamStart + dy1;
    const sx2 = cx + s.dx + Math.tan(angleRad) * dy2;
    const sy2 = beamStart + dy2;

    ctx.save();
    ctx.globalAlpha = s.opacity * intensity;
    ctx.strokeStyle = 'rgba(255,240,180,1)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(sx1, sy1);
    ctx.lineTo(sx2, sy2);
    ctx.stroke();
    ctx.restore();
  }
}

// ─── Per-person canvas ────────────────────────────────────────────────────────

function TeamPinspotCanvas({ index, triggered }: { index: number; triggered: boolean }) {
  const canvasRef    = useRef<HTMLCanvasElement>(null);
  const rafRef       = useRef(0);
  const fadeStartRef = useRef(0);
  const startedRef   = useRef(false);

  useEffect(() => {
    if (!triggered || startedRef.current) return;
    startedRef.current = true;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    fadeStartRef.current = performance.now();

    function drawFrame(ts: number) {
      if (!canvas || !ctx) return;
      ctx.clearRect(0, 0, CW, CH);

      const fadeElapsed = ts - fadeStartRef.current;
      const fadeT = Math.min(1, fadeElapsed / FADE_MS);
      const fadeI = 1 - Math.pow(1 - fadeT, 2.2); // ease-out

      // During fade-in use JS breathe; after, we hand off to CSS animation
      const intensity = fadeI;

      drawAtmosphericBeam(ctx, FX_X, BEAM_START, BEAM_END, BEAM_LEN, intensity);
      drawFixture(ctx, FX_X, intensity);

      if (fadeT >= 1) {
        // Fade-in complete. Draw the fully-lit static frame, then stop RAF.
        // CSS @keyframes team-breathe handles the ongoing subtle breathe,
        // so we never run more than ~2 RAF loops simultaneously on the page.
        const phaseMs = Math.round(((index * 0.85) / (2 * Math.PI)) * BREATHE_PERIOD) % BREATHE_PERIOD;
        canvas.style.animation = `team-breathe ${BREATHE_PERIOD}ms ease-in-out infinite`;
        canvas.style.animationDelay = `-${phaseMs}ms`;
        return; // Do NOT schedule next frame
      }

      rafRef.current = requestAnimationFrame(drawFrame);
    }

    rafRef.current = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafRef.current);
  }, [triggered, index]);

  return (
    <canvas
      ref={canvasRef}
      width={CW}
      height={CH}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: `${CH}px`,
        display: 'block',
        pointerEvents: 'none',
      }}
    />
  );
}

// ─── Per-person section ───────────────────────────────────────────────────────

function TeamMember({ name, titles, index }: { name: string; titles: string[]; index: number }) {
  const sectionRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [triggered, setTriggered] = useState(false);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          setTriggered(true);
        }
      },
      { threshold: 0.15 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const nameGlow = visible
    ? '0 0 40px rgba(255,200,100,0.35), 0 0 80px rgba(255,170,60,0.20), 0 0 120px rgba(255,140,40,0.10)'
    : 'none';

  return (
    <div
      ref={sectionRef}
      className="min-h-[280px] sm:min-h-[320px]"
      style={{
        position: 'relative',
        borderBottom: '1px solid rgba(255,255,255,0.06)',
        textAlign: 'center',
        paddingBottom: '64px',
        overflow: 'hidden',
      }}
    >
      {/* Atmospheric canvas — absolute, covers the full section top */}
      <TeamPinspotCanvas index={index} triggered={triggered} />

      {/* Name + titles — sit on top of the canvas in the warm light pool */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          paddingTop: '152px',
          transform: visible ? 'translateY(0)' : 'translateY(16px)',
          opacity: visible ? 1 : 0,
          transition: 'transform 500ms cubic-bezier(0.16,1,0.3,1) 200ms, opacity 500ms ease 200ms',
        }}
      >
        <h2
          style={{
            fontSize: 'clamp(22px, 4vw, 30px)',
            fontWeight: 300,
            letterSpacing: '0.06em',
            color: 'var(--text-primary)',
            fontFamily: 'var(--font-josefin)',
            marginBottom: '12px',
            lineHeight: 1.2,
            textShadow: nameGlow,
            transition: 'text-shadow 800ms ease 300ms',
          }}
        >
          {name}
        </h2>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px' }}>
          {titles.map((title, ti) => (
            <span
              key={ti}
              style={{
                fontSize: '12px',
                fontWeight: 300,
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-josefin)',
              }}
            >
              {title}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function TeamPage() {
  return (
    <motion.div {...pageAnim} style={{ background: 'var(--bg)', minHeight: '100vh' }}>
      {/* Grain overlay */}
      <div
        style={{
          position: 'fixed',
          inset: 0,
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='0.03'/%3E%3C/svg%3E")`,
          backgroundRepeat: 'repeat',
          backgroundSize: '256px 256px',
          pointerEvents: 'none',
          zIndex: 0,
          opacity: 0.6,
        }}
      />

      <div style={{ position: 'relative', zIndex: 1 }}>
        <GlobalNav />

        {/* Page header */}
        <div
          className="page-enter-v5"
          style={{
            textAlign: 'center',
            paddingTop: '72px',
            paddingBottom: '20px',
            borderBottom: '1px solid rgba(255,255,255,0.05)',
          }}
        >
          <div className="section-overline" style={{ marginBottom: '16px' }}>
            Demo Event Ops
          </div>
          <h1
            style={{
              fontSize: 'clamp(36px, 6vw, 56px)',
              fontWeight: 100,
              letterSpacing: '0.1em',
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-josefin)',
              lineHeight: 1.1,
            }}
          >
            The Team
          </h1>
        </div>

        {/* Team list */}
        <div style={{ maxWidth: '580px', margin: '0 auto', padding: '0 24px' }}>
          {TEAM.map((member, i) => (
            <TeamMember
              key={member.name}
              name={member.name}
              titles={member.titles}
              index={i}
            />
          ))}
        </div>

        <div style={{ height: '80px' }} />
      </div>
    </motion.div>
  );
}

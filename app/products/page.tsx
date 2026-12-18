'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { motion, useScroll, useTransform } from 'framer-motion';
import { ArrowRight, Zap, Battery, Palette } from 'lucide-react';
import GlobalNav from '@/components/GlobalNav';
import ProductLight from '@/components/ProductLight';
import { getAllProducts, ACCENT_META } from '@/lib/products';

// ─── Landing dot grid canvas (same aesthetic as the main landing page) ──────
function GridCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let t = 0;

    function resize() {
      canvas!.width = window.innerWidth;
      canvas!.height = window.innerHeight;
    }

    function draw() {
      if (!ctx || !canvas) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const isLight = document.documentElement.getAttribute('data-theme') === 'light';
      ctx.fillStyle = isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.022)';
      const spacing = 44;
      for (let x = 0; x < canvas.width; x += spacing) {
        for (let y = 0; y < canvas.height; y += spacing) {
          ctx.beginPath();
          ctx.arc(x, y, 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const cx = canvas.width / 2 + Math.sin(t * 0.00028) * canvas.width * 0.14;
      const cy = canvas.height * 0.35 + Math.cos(t * 0.00020) * canvas.height * 0.08;
      const r = Math.max(canvas.width, canvas.height) * 0.65;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, isLight ? 'rgba(196,154,42,0.05)' : 'rgba(196,154,42,0.055)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      t++;
      raf = requestAnimationFrame(draw);
    }

    resize();
    draw();
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{ position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none' }}
    />
  );
}

// ─── Product card ────────────────────────────────────────────────────────────
function ProductCard({
  product,
  index,
}: {
  product: ReturnType<typeof getAllProducts>[number];
  index: number;
}) {
  const accent = ACCENT_META[product.accent];
  const [hovered, setHovered] = useState(false);

  return (
    <Link href={`/products/${product.slug}`} style={{ display: 'block' }}>
      <motion.article
        initial={{ opacity: 0, y: 40 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-80px' }}
        transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: index * 0.06 }}
        onHoverStart={() => setHovered(true)}
        onHoverEnd={() => setHovered(false)}
        className="product-card"
        style={{
          position: 'relative',
          borderRadius: 28,
          padding: '40px 32px 28px',
          minHeight: 520,
          overflow: 'hidden',
          isolation: 'isolate',
          background:
            'linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.01))',
          border: '1px solid rgba(255,255,255,0.08)',
          backdropFilter: 'blur(40px) saturate(180%)',
          WebkitBackdropFilter: 'blur(40px) saturate(180%)',
          boxShadow:
            'inset 0 1px 0 rgba(255,255,255,0.07), 0 12px 40px rgba(0,0,0,0.35)',
          transition: 'transform 560ms cubic-bezier(0.16,1,0.3,1), box-shadow 560ms ease, border-color 560ms ease',
          transform: hovered ? 'translateY(-8px)' : 'translateY(0)',
          cursor: 'pointer',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
        }}
      >
        {/* Corner ambient glow — accent colored */}
        <div
          aria-hidden
          style={{
            position: 'absolute',
            top: -160,
            left: '50%',
            transform: 'translateX(-50%)',
            width: 520,
            height: 360,
            background: accent.beam,
            opacity: hovered ? 1 : 0.7,
            transition: 'opacity 560ms ease',
            pointerEvents: 'none',
            zIndex: 0,
          }}
        />

        {/* Brand overline */}
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            fontSize: 10,
            letterSpacing: '0.32em',
            textTransform: 'uppercase',
            color: 'rgba(255,255,255,0.45)',
            fontFamily: 'var(--font-josefin)',
            marginBottom: 10,
            fontWeight: 300,
          }}
        >
          {product.brand}
        </div>

        {/* Product name */}
        <h3
          style={{
            position: 'relative',
            zIndex: 2,
            fontSize: 28,
            fontWeight: 200,
            letterSpacing: '0.02em',
            color: '#ffffff',
            fontFamily: 'var(--font-josefin)',
            marginBottom: 6,
            lineHeight: 1.15,
          }}
        >
          {product.productName}
        </h3>

        {/* Tagline */}
        <p
          style={{
            position: 'relative',
            zIndex: 2,
            fontSize: 13,
            fontWeight: 300,
            color: 'rgba(255,255,255,0.62)',
            fontFamily: 'var(--font-urbanist)',
            lineHeight: 1.55,
            maxWidth: 280,
            marginBottom: 4,
          }}
        >
          {product.tagline}
        </p>

        {/* Rendered fixture */}
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '100%',
            transform: hovered ? 'translateY(-6px) scale(1.04)' : 'translateY(0) scale(1)',
            transition: 'transform 720ms cubic-bezier(0.16,1,0.3,1)',
          }}
        >
          <ProductLight
            slug={product.slug}
            image={product.image}
            imageFit={product.imageFit}
            imagePosition={product.imagePosition}
            imageScale={product.imageScale}
            alt={`${product.brand} ${product.productName}`}
            accentRgb={accent.rgb}
            accentSoft={accent.rgbSoft}
            size={340}
            animate
          />
        </div>

        {/* Hero stats strip */}
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            display: 'flex',
            justifyContent: 'space-between',
            width: '100%',
            paddingTop: 20,
            borderTop: '1px solid rgba(255,255,255,0.08)',
            marginTop: 'auto',
          }}
        >
          {product.heroStats.slice(0, 3).map((s) => (
            <div key={s.label} style={{ flex: 1, textAlign: 'center' }}>
              <div
                style={{
                  fontSize: 22,
                  fontFamily: 'var(--font-josefin)',
                  fontWeight: 200,
                  color: '#ffffff',
                  lineHeight: 1,
                  letterSpacing: '0.01em',
                }}
              >
                {s.value}
                {s.unit && (
                  <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', marginLeft: 2 }}>
                    {s.unit}
                  </span>
                )}
              </div>
              <div
                style={{
                  marginTop: 6,
                  fontSize: 9,
                  letterSpacing: '0.22em',
                  textTransform: 'uppercase',
                  color: 'rgba(255,255,255,0.38)',
                  fontFamily: 'var(--font-josefin)',
                }}
              >
                {s.label}
              </div>
            </div>
          ))}
        </div>
      </motion.article>
    </Link>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────
export default function ProductsPage() {
  const products = getAllProducts();
  const heroRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const heroOpacity = useTransform(scrollYProgress, [0, 0.8], [1, 0]);
  const heroY = useTransform(scrollYProgress, [0, 1], [0, 120]);

  return (
    <div
      className="min-h-screen flex flex-col page-enter"
      style={{ background: 'var(--landing-bg)', position: 'relative', overflow: 'hidden' }}
    >
      <GridCanvas />

      <div className="relative z-20">
        <GlobalNav />
      </div>

      {/* ─── Hero ──────────────────────────────────────────────────────────── */}
      <section
        ref={heroRef}
        className="relative z-10"
        style={{
          minHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 24px',
        }}
      >
        {/* Parallax corner beams */}
        <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 0 }}>
          <div
            style={{
              position: 'absolute',
              top: '8%',
              left: '10%',
              width: 420,
              height: 420,
              background: 'radial-gradient(circle, rgba(196,154,42,0.12), transparent 65%)',
              filter: 'blur(50px)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: '14%',
              right: '8%',
              width: 500,
              height: 500,
              background: 'radial-gradient(circle, rgba(170,120,255,0.08), transparent 65%)',
              filter: 'blur(60px)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              bottom: '18%',
              left: '40%',
              transform: 'translateX(-50%)',
              width: 600,
              height: 240,
              background: 'radial-gradient(ellipse, rgba(80,200,255,0.08), transparent 70%)',
              filter: 'blur(70px)',
            }}
          />
        </div>

        <motion.div
          style={{ opacity: heroOpacity, y: heroY, position: 'relative', zIndex: 1, textAlign: 'center', maxWidth: 1100 }}
        >
          {/* Vertical accent */}
          <motion.div
            initial={{ scaleY: 0, opacity: 0 }}
            animate={{ scaleY: 1, opacity: 1 }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            style={{ margin: '120px auto 28px', width: 1, height: 72, transformOrigin: 'top', background: 'linear-gradient(to bottom, transparent, rgba(196,154,42,0.55), transparent)' }}
          />

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
            style={{
              fontSize: 11,
              letterSpacing: '0.42em',
              textTransform: 'uppercase',
              color: 'rgba(255,255,255,0.6)',
              fontFamily: 'var(--font-josefin)',
              marginBottom: 36,
              fontWeight: 300,
            }}
          >
            The Lineup
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 24 }}
            animate={{
              opacity: 1,
              y: 0,
              textShadow: [
                '0 0 0px rgba(255,210,120,0)',
                '0 0 80px rgba(255,210,120,0.18), 0 0 160px rgba(255,180,80,0.1)',
              ],
            }}
            transition={{
              opacity: { duration: 1.0, delay: 0.3, ease: [0.16, 1, 0.3, 1] },
              y: { duration: 1.0, delay: 0.3, ease: [0.16, 1, 0.3, 1] },
              textShadow: { duration: 1.8, delay: 1.4, ease: 'easeOut' },
            }}
            style={{
              fontFamily: 'var(--font-josefin)',
              fontWeight: 100,
              letterSpacing: '0.04em',
              color: '#ffffff',
              lineHeight: 1.02,
              margin: 0,
              textShadow: '0 2px 16px rgba(0,0,0,0.55), 0 4px 40px rgba(0,0,0,0.3)',
            }}
            className="text-6xl sm:text-7xl md:text-8xl lg:text-[120px]"
          >
            Every light.
          </motion.h1>

          <motion.h1
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1.0, delay: 0.44, ease: [0.16, 1, 0.3, 1] }}
            style={{
              fontFamily: 'var(--font-josefin)',
              fontWeight: 100,
              letterSpacing: '0.04em',
              color: 'rgba(255,255,255,0.52)',
              lineHeight: 1.02,
              margin: '0 0 44px',
              fontStyle: 'italic',
            }}
            className="text-6xl sm:text-7xl md:text-8xl lg:text-[120px]"
          >
            On one rack.
          </motion.h1>

          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.9, delay: 0.65, ease: [0.16, 1, 0.3, 1] }}
            className="divider-accent"
            style={{ margin: '0 auto 32px' }}
          />

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.9, delay: 0.85 }}
            style={{
              fontSize: 15,
              fontWeight: 300,
              color: 'rgba(255,255,255,0.72)',
              fontFamily: 'var(--font-urbanist)',
              letterSpacing: '0.02em',
              maxWidth: 580,
              lineHeight: 1.75,
              margin: '0 auto 56px',
            }}
          >
            The fixtures we trust on every show. Astera and FUEL Lighting, battery-powered and
            wireless, engineered for the road.
          </motion.p>

          {/* Feature strip */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 1.0, ease: [0.16, 1, 0.3, 1] }}
            style={{
              display: 'flex',
              gap: 48,
              justifyContent: 'center',
              flexWrap: 'wrap',
            }}
          >
            {[
              { icon: Battery, label: 'Up to 20 hours', sub: 'On a single charge' },
              { icon: Zap, label: 'CRMX Wireless', sub: '300 m range' },
              { icon: Palette, label: 'CRI ≥96', sub: 'Cinema grade' },
            ].map((f, i) => {
              const Icon = f.icon;
              return (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      background:
                        'linear-gradient(140deg, rgba(196,154,42,0.18), rgba(196,154,42,0.05))',
                      border: '1px solid rgba(196,154,42,0.22)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)',
                    }}
                  >
                    <Icon size={18} strokeWidth={1.5} style={{ color: 'var(--accent-light)' }} />
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 400,
                      color: '#ffffff',
                      fontFamily: 'var(--font-josefin)',
                      letterSpacing: '0.02em',
                    }}
                  >
                    {f.label}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: 'rgba(255,255,255,0.48)',
                      fontFamily: 'var(--font-urbanist)',
                      marginTop: -4,
                    }}
                  >
                    {f.sub}
                  </div>
                </div>
              );
            })}
          </motion.div>

          {/* Scroll cue */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 1, delay: 1.5 }}
            style={{
              marginTop: 80,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div
              style={{
                fontSize: 10,
                letterSpacing: '0.28em',
                textTransform: 'uppercase',
                color: 'rgba(255,255,255,0.42)',
                fontFamily: 'var(--font-josefin)',
              }}
            >
              Scroll to explore
            </div>
            <motion.div
              animate={{ y: [0, 8, 0] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
              style={{
                width: 1,
                height: 32,
                background: 'linear-gradient(to bottom, rgba(196,154,42,0.6), transparent)',
              }}
            />
          </motion.div>
        </motion.div>
      </section>

      {/* ─── Product grid ──────────────────────────────────────────────────── */}
      <section
        className="relative z-10"
        style={{
          padding: '20px 24px 120px',
          maxWidth: 1440,
          margin: '0 auto',
          width: '100%',
        }}
      >
        <div
          className="products-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
            gap: 28,
          }}
        >
          {products.map((product, i) => (
            <ProductCard key={product.slug} product={product} index={i} />
          ))}
        </div>
      </section>

      {/* Footer CTA removed while Booking is hidden from the app.
          To restore: uncomment the block below and it'll link to /booking again. */}
      {/*
      <section
        className="relative z-10"
        style={{
          padding: '100px 24px 140px',
          textAlign: 'center',
          borderTop: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          style={{ maxWidth: 640, margin: '0 auto' }}
        >
          <div
            style={{
              fontSize: 11,
              letterSpacing: '0.32em',
              textTransform: 'uppercase',
              color: 'rgba(255,255,255,0.5)',
              fontFamily: 'var(--font-josefin)',
              marginBottom: 18,
              fontWeight: 300,
            }}
          >
            Ready to light your event?
          </div>
          <h2
            style={{
              fontFamily: 'var(--font-josefin)',
              fontWeight: 100,
              fontSize: 46,
              letterSpacing: '0.02em',
              color: '#ffffff',
              lineHeight: 1.1,
              margin: '0 0 32px',
            }}
          >
            Let&apos;s build your rig.
          </h2>
          <Link
            href="/booking"
            className="btn-accent"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              padding: '16px 36px',
              color: '#ffe6a0',
              borderColor: 'rgba(255,210,120,0.45)',
              background: 'rgba(196,154,42,0.16)',
            }}
          >
            Start a booking
            <ArrowRight size={14} strokeWidth={1.5} />
          </Link>
        </motion.div>
      </section>
      */}
    </div>
  );
}

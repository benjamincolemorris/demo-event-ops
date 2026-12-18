'use client';

import { use, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { motion, useScroll, useTransform } from 'framer-motion';
import { ArrowLeft, ArrowRight, ExternalLink, Check } from 'lucide-react';
import GlobalNav from '@/components/GlobalNav';
import ProductLight from '@/components/ProductLight';
import { ACCENT_META, getAllProducts, getProduct } from '@/lib/products';

// ─── Ambient canvas — tinted to the product's accent ────────────────────────
function AccentCanvas({ accentRgb }: { accentRgb: string }) {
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
      const cx = canvas.width * 0.5 + Math.sin(t * 0.0003) * canvas.width * 0.12;
      const cy = canvas.height * 0.3 + Math.cos(t * 0.0002) * canvas.height * 0.08;
      const r = Math.max(canvas.width, canvas.height) * 0.6;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, `rgba(${accentRgb}, 0.06)`);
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
  }, [accentRgb]);

  return (
    <canvas
      ref={canvasRef}
      style={{ position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none' }}
    />
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────
export default function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);
  const product = getProduct(slug);

  if (!product) {
    notFound();
  }

  const accent = ACCENT_META[product.accent];
  const allProducts = getAllProducts();
  const currentIdx = allProducts.findIndex((p) => p.slug === slug);
  const nextProduct = allProducts[(currentIdx + 1) % allProducts.length];

  const heroRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] });
  const heroY = useTransform(scrollYProgress, [0, 1], [0, 160]);
  const heroFade = useTransform(scrollYProgress, [0, 0.7], [1, 0]);

  const [lensSpec, setLensSpec] = useState<string | null>(null);

  return (
    <div
      className="min-h-screen flex flex-col page-enter"
      style={{ background: 'var(--landing-bg)', position: 'relative', overflow: 'hidden' }}
    >
      <AccentCanvas accentRgb={accent.rgb} />

      <div className="relative z-20">
        <GlobalNav />
      </div>

      {/* ─── Breadcrumb ───────────────────────────────────────────────────── */}
      <div
        className="relative z-10"
        style={{ maxWidth: 1440, margin: '0 auto', width: '100%', padding: '24px 24px 0' }}
      >
        <Link
          href="/products"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 11,
            letterSpacing: '0.2em',
            textTransform: 'uppercase',
            color: 'rgba(255,255,255,0.55)',
            fontFamily: 'var(--font-josefin)',
            transition: 'color 280ms ease',
          }}
          className="hover:text-white"
        >
          <ArrowLeft size={13} strokeWidth={1.5} />
          All Products
        </Link>
      </div>

      {/* ─── Hero — fixture front and center ──────────────────────────────── */}
      <section
        ref={heroRef}
        className="relative z-10"
        style={{
          minHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '40px 24px 80px',
        }}
      >
        {/* Accent wash background */}
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: 0,
            background: accent.beam,
            opacity: 0.8,
            pointerEvents: 'none',
            zIndex: 0,
          }}
        />

        <motion.div style={{ opacity: heroFade, y: heroY, position: 'relative', zIndex: 1, textAlign: 'center', maxWidth: 1000 }}>
          {/* Brand overline */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            style={{
              fontSize: 11,
              letterSpacing: '0.4em',
              textTransform: 'uppercase',
              color: `rgba(${accent.rgb}, 0.85)`,
              fontFamily: 'var(--font-josefin)',
              marginBottom: 24,
              fontWeight: 300,
            }}
          >
            {product.brand}
          </motion.div>

          {/* Product name */}
          <motion.h1
            initial={{ opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1.0, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
            style={{
              fontFamily: 'var(--font-josefin)',
              fontWeight: 100,
              letterSpacing: '0.02em',
              color: '#ffffff',
              lineHeight: 1.02,
              margin: 0,
              textShadow: `0 0 80px rgba(${accent.rgb}, 0.18)`,
            }}
            className="text-5xl sm:text-6xl md:text-7xl lg:text-[96px]"
          >
            {product.productName}
          </motion.h1>

          {/* Tagline */}
          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.4, ease: [0.16, 1, 0.3, 1] }}
            style={{
              marginTop: 28,
              fontSize: 20,
              fontFamily: 'var(--font-josefin)',
              fontWeight: 200,
              fontStyle: 'italic',
              color: 'rgba(255,255,255,0.72)',
              letterSpacing: '0.01em',
              maxWidth: 680,
              margin: '28px auto 0',
              lineHeight: 1.5,
            }}
          >
            {product.tagline}
          </motion.p>

          {/* Fixture render */}
          <motion.div
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 1.4, delay: 0.5, ease: [0.16, 1, 0.3, 1] }}
            style={{
              marginTop: 44,
              display: 'flex',
              justifyContent: 'center',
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
              size={520}
              animate
            />
          </motion.div>

          {/* Hero stats grid */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.75, ease: [0.16, 1, 0.3, 1] }}
            style={{
              marginTop: 32,
              display: 'grid',
              gridTemplateColumns: `repeat(${product.heroStats.length}, minmax(0, 1fr))`,
              gap: 24,
              maxWidth: 820,
              margin: '32px auto 0',
              padding: '28px 32px',
              borderRadius: 20,
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.08)',
              backdropFilter: 'blur(20px) saturate(180%)',
              WebkitBackdropFilter: 'blur(20px) saturate(180%)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
            }}
          >
            {product.heroStats.map((stat, i) => (
              <div key={stat.label} style={{ textAlign: 'center', position: 'relative' }}>
                {i > 0 && (
                  <div
                    aria-hidden
                    style={{
                      position: 'absolute',
                      left: -12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 1,
                      height: '75%',
                      background: 'rgba(255,255,255,0.1)',
                    }}
                  />
                )}
                <div
                  style={{
                    fontSize: 38,
                    fontFamily: 'var(--font-josefin)',
                    fontWeight: 100,
                    color: '#ffffff',
                    lineHeight: 1,
                    letterSpacing: '0.01em',
                  }}
                >
                  {stat.value}
                  {stat.unit && (
                    <span style={{ fontSize: 16, color: 'rgba(255,255,255,0.45)', marginLeft: 4 }}>
                      {stat.unit}
                    </span>
                  )}
                </div>
                <div
                  style={{
                    marginTop: 8,
                    fontSize: 10,
                    letterSpacing: '0.24em',
                    textTransform: 'uppercase',
                    color: 'rgba(255,255,255,0.46)',
                    fontFamily: 'var(--font-josefin)',
                  }}
                >
                  {stat.label}
                </div>
              </div>
            ))}
          </motion.div>
        </motion.div>
      </section>

      {/* ─── Story ─────────────────────────────────────────────────────────── */}
      <section
        className="relative z-10"
        style={{ maxWidth: 780, margin: '0 auto', padding: '80px 24px', textAlign: 'center' }}
      >
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-100px' }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        >
          <div
            className="divider-accent"
            style={{ margin: '0 auto 36px' }}
          />
          <p
            style={{
              fontSize: 26,
              lineHeight: 1.5,
              fontFamily: 'var(--font-josefin)',
              fontWeight: 200,
              color: 'rgba(255,255,255,0.88)',
              letterSpacing: '0.01em',
              margin: 0,
            }}
          >
            {product.description}
          </p>
        </motion.div>
      </section>

      {/* ─── Features + story block ───────────────────────────────────────── */}
      <section
        className="relative z-10"
        style={{ maxWidth: 1200, margin: '0 auto', padding: '40px 24px 80px', width: '100%' }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))',
            gap: 40,
            alignItems: 'center',
          }}
        >
          {/* Story copy */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          >
            <div
              style={{
                fontSize: 10,
                letterSpacing: '0.32em',
                textTransform: 'uppercase',
                color: `rgba(${accent.rgb}, 0.8)`,
                fontFamily: 'var(--font-josefin)',
                marginBottom: 16,
                fontWeight: 300,
              }}
            >
              Why we load it
            </div>
            <p
              style={{
                fontSize: 17,
                lineHeight: 1.75,
                color: 'rgba(255,255,255,0.75)',
                fontFamily: 'var(--font-urbanist)',
                fontWeight: 300,
                letterSpacing: '0.01em',
                margin: 0,
              }}
            >
              {product.story}
            </p>
          </motion.div>

          {/* Feature list */}
          <motion.ul
            initial={{ opacity: 0, x: 20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.9, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            {product.features.map((f, i) => (
              <motion.li
                key={i}
                initial={{ opacity: 0, x: 12 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6, delay: 0.15 + i * 0.06, ease: [0.16, 1, 0.3, 1] }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  padding: '14px 18px',
                  borderRadius: 12,
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.06)',
                }}
              >
                <div
                  style={{
                    flexShrink: 0,
                    width: 22,
                    height: 22,
                    borderRadius: 8,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: `rgba(${accent.rgb}, 0.15)`,
                    border: `1px solid rgba(${accent.rgb}, 0.3)`,
                  }}
                >
                  <Check size={12} strokeWidth={2} style={{ color: `rgb(${accent.rgb})` }} />
                </div>
                <span
                  style={{
                    fontSize: 14,
                    color: 'rgba(255,255,255,0.82)',
                    fontFamily: 'var(--font-urbanist)',
                    fontWeight: 300,
                    letterSpacing: '0.01em',
                  }}
                >
                  {f}
                </span>
              </motion.li>
            ))}
          </motion.ul>
        </div>
      </section>

      {/* ─── Runtime chart (if published) ─────────────────────────────────── */}
      {product.runtime && product.runtime.length > 0 && (
        <section
          className="relative z-10"
          style={{ maxWidth: 1000, margin: '0 auto', padding: '40px 24px 80px', width: '100%' }}
        >
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            style={{
              padding: '48px 40px',
              borderRadius: 24,
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.08)',
              backdropFilter: 'blur(20px) saturate(180%)',
              WebkitBackdropFilter: 'blur(20px) saturate(180%)',
            }}
          >
            <div
              style={{
                fontSize: 10,
                letterSpacing: '0.32em',
                textTransform: 'uppercase',
                color: `rgba(${accent.rgb}, 0.8)`,
                fontFamily: 'var(--font-josefin)',
                marginBottom: 6,
                fontWeight: 300,
                textAlign: 'center',
              }}
            >
              Runtime Curve
            </div>
            <h3
              style={{
                fontSize: 32,
                fontFamily: 'var(--font-josefin)',
                fontWeight: 200,
                color: '#ffffff',
                textAlign: 'center',
                margin: '0 0 40px',
                letterSpacing: '0.01em',
              }}
            >
              Battery life at brightness.
            </h3>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${product.runtime.length}, minmax(0, 1fr))`,
                gap: 24,
              }}
            >
              {product.runtime.map((r, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.6, delay: 0.1 + i * 0.1, ease: [0.16, 1, 0.3, 1] }}
                  style={{ textAlign: 'center' }}
                >
                  <div
                    style={{
                      fontSize: 42,
                      fontFamily: 'var(--font-josefin)',
                      fontWeight: 100,
                      color: '#ffffff',
                      lineHeight: 1,
                      letterSpacing: '0.01em',
                    }}
                  >
                    {r.hours}
                  </div>
                  <div
                    style={{
                      marginTop: 10,
                      fontSize: 11,
                      letterSpacing: '0.22em',
                      textTransform: 'uppercase',
                      color: 'rgba(255,255,255,0.46)',
                      fontFamily: 'var(--font-josefin)',
                    }}
                  >
                    At {r.brightness}
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </section>
      )}

      {/* ─── Full spec sheet ──────────────────────────────────────────────── */}
      <section
        className="relative z-10"
        style={{ maxWidth: 1000, margin: '0 auto', padding: '40px 24px 80px', width: '100%' }}
      >
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        >
          <div style={{ textAlign: 'center', marginBottom: 48 }}>
            <div
              style={{
                fontSize: 10,
                letterSpacing: '0.32em',
                textTransform: 'uppercase',
                color: 'rgba(255,255,255,0.5)',
                fontFamily: 'var(--font-josefin)',
                marginBottom: 8,
                fontWeight: 300,
              }}
            >
              Full Specifications
            </div>
            <h2
              style={{
                fontSize: 42,
                fontFamily: 'var(--font-josefin)',
                fontWeight: 100,
                color: '#ffffff',
                letterSpacing: '0.01em',
                margin: 0,
                lineHeight: 1.1,
              }}
            >
              Every number that matters.
            </h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
            {product.specs.map((group, gi) => (
              <motion.div
                key={group.group}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.7, delay: gi * 0.05, ease: [0.16, 1, 0.3, 1] }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 16,
                    marginBottom: 16,
                  }}
                >
                  <div
                    style={{
                      width: 28,
                      height: 1,
                      background: `linear-gradient(to right, rgba(${accent.rgb}, 0.6), transparent)`,
                    }}
                  />
                  <div
                    style={{
                      fontSize: 11,
                      letterSpacing: '0.3em',
                      textTransform: 'uppercase',
                      color: `rgba(${accent.rgb}, 0.85)`,
                      fontFamily: 'var(--font-josefin)',
                      fontWeight: 400,
                    }}
                  >
                    {group.group}
                  </div>
                </div>
                <div
                  style={{
                    borderRadius: 16,
                    overflow: 'hidden',
                    background: 'rgba(255,255,255,0.025)',
                    border: '1px solid rgba(255,255,255,0.07)',
                  }}
                >
                  {group.items.map((item, i) => {
                    const isHovered = lensSpec === `${group.group}-${i}`;
                    return (
                      <div
                        key={item.label}
                        onMouseEnter={() => setLensSpec(`${group.group}-${i}`)}
                        onMouseLeave={() => setLensSpec(null)}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr auto',
                          gap: 24,
                          padding: '18px 24px',
                          alignItems: 'center',
                          borderBottom:
                            i < group.items.length - 1 ? '1px solid rgba(255,255,255,0.05)' : 'none',
                          background: isHovered ? `rgba(${accent.rgb}, 0.04)` : 'transparent',
                          transition: 'background 300ms ease',
                        }}
                      >
                        <div
                          style={{
                            fontSize: 13,
                            color: 'rgba(255,255,255,0.56)',
                            fontFamily: 'var(--font-urbanist)',
                            fontWeight: 300,
                            letterSpacing: '0.01em',
                          }}
                        >
                          {item.label}
                        </div>
                        <div
                          style={{
                            fontSize: 14,
                            color: '#ffffff',
                            fontFamily: 'var(--font-josefin)',
                            fontWeight: 300,
                            letterSpacing: '0.01em',
                            textAlign: 'right',
                          }}
                        >
                          {item.value}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            ))}
          </div>

          {/* Source link */}
          <div
            style={{
              marginTop: 40,
              textAlign: 'center',
              paddingTop: 32,
              borderTop: '1px solid rgba(255,255,255,0.06)',
            }}
          >
            <a
              href={product.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 11,
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                color: 'rgba(255,255,255,0.55)',
                fontFamily: 'var(--font-josefin)',
                transition: 'color 280ms ease',
              }}
              className="hover:text-white"
            >
              Full spec sheet from {product.brand}
              <ExternalLink size={12} strokeWidth={1.5} />
            </a>
          </div>
        </motion.div>
      </section>

      {/* ─── Next product ─────────────────────────────────────────────────── */}
      <section
        className="relative z-10"
        style={{
          padding: '80px 24px 140px',
          maxWidth: 1200,
          margin: '0 auto',
          width: '100%',
          borderTop: '1px solid rgba(255,255,255,0.05)',
        }}
      >
        <Link
          href={`/products/${nextProduct.slug}`}
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr auto',
            alignItems: 'center',
            gap: 32,
            padding: '40px',
            borderRadius: 24,
            background: 'rgba(255,255,255,0.03)',
            border: '1px solid rgba(255,255,255,0.08)',
            transition: 'border-color 420ms ease, background 420ms ease, transform 560ms cubic-bezier(0.16,1,0.3,1)',
          }}
          className="next-product"
        >
          <div>
            <div
              style={{
                fontSize: 10,
                letterSpacing: '0.32em',
                textTransform: 'uppercase',
                color: 'rgba(255,255,255,0.42)',
                fontFamily: 'var(--font-josefin)',
                marginBottom: 10,
              }}
            >
              Next in the lineup
            </div>
            <div
              style={{
                fontSize: 32,
                fontFamily: 'var(--font-josefin)',
                fontWeight: 200,
                color: '#ffffff',
                letterSpacing: '0.01em',
              }}
            >
              {nextProduct.productName}
            </div>
            <div
              style={{
                marginTop: 6,
                fontSize: 14,
                color: 'rgba(255,255,255,0.58)',
                fontFamily: 'var(--font-urbanist)',
                fontWeight: 300,
              }}
            >
              {nextProduct.tagline}
            </div>
          </div>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: `1px solid rgba(${ACCENT_META[nextProduct.accent].rgb}, 0.35)`,
              background: `rgba(${ACCENT_META[nextProduct.accent].rgb}, 0.1)`,
            }}
          >
            <ArrowRight size={16} strokeWidth={1.5} style={{ color: `rgb(${ACCENT_META[nextProduct.accent].rgb})` }} />
          </div>
        </Link>
      </section>
    </div>
  );
}

'use client';

/**
 * ProductLight — renders a real manufacturer product photograph with
 * an accent-tinted ambient glow behind it, a floating drop-shadow
 * beneath, and a subtle breathe animation. Photos live under
 * `public/products/` and were downloaded directly from the brand
 * websites so what you see matches the real fixture exactly.
 *
 * Previous versions used hand-drawn SVG silhouettes — those kept
 * missing the actual shape and placement of the lens, so we moved to
 * photos for hyperrealism.
 */

interface Props {
  slug: string;
  image: string;
  imageFit?: 'contain' | 'cover';
  imagePosition?: string;
  imageScale?: number;
  alt: string;
  accentRgb: string;   // "255, 176, 78"
  accentSoft: string;  // "255, 196, 120"
  /** Outer frame size in pixels. */
  size?: number;
  /** Breathe the ambient glow */
  animate?: boolean;
}

export default function ProductLight({
  slug,
  image,
  imageFit = 'contain',
  imagePosition = 'center center',
  imageScale = 1,
  alt,
  accentRgb,
  accentSoft,
  size = 420,
  animate = true,
}: Props) {
  return (
    <div
      className="product-photo-frame"
      style={{
        position: 'relative',
        width: size,
        height: size,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        isolation: 'isolate',
      }}
      data-slug={slug}
    >
      {/* Ambient accent glow — radial wash behind the photo */}
      <div
        aria-hidden
        className={animate ? 'product-ambient-glow' : undefined}
        style={{
          position: 'absolute',
          inset: '-8%',
          background: `
            radial-gradient(ellipse 70% 55% at 50% 42%, rgba(${accentRgb}, 0.28), transparent 68%),
            radial-gradient(ellipse 50% 40% at 50% 48%, rgba(${accentSoft.split(',').slice(0, 3).join(',')}, 0.18), transparent 70%)
          `,
          filter: 'blur(24px)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />

      {/* Bottom floor reflection — fades the ground shadow */}
      <div
        aria-hidden
        style={{
          position: 'absolute',
          bottom: '6%',
          left: '20%',
          right: '20%',
          height: '8%',
          background: `radial-gradient(ellipse, rgba(${accentRgb}, 0.14), transparent 70%)`,
          filter: 'blur(16px)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />

      {/* Hidden <img> so screen readers & SEO still pick up the product photo */}
      <img src={image} alt={alt} aria-hidden={false} style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }} />

      {/*
        Product photo rendered as background-image on a div — NOT <img>.
        Reason: several source photos are landscape marketing images with
        text overlays. `object-fit: cover` only crops on the axis where the
        image is larger than the container, so landscape images in a square
        container never get cropped vertically. background-size + background-
        position give full 2D crop control regardless of aspect ratio.
      */}
      <div
        role="img"
        aria-label={alt}
        style={{
          position: 'relative',
          zIndex: 1,
          width: '100%',
          height: '100%',
          backgroundImage: `url("${image}")`,
          backgroundRepeat: 'no-repeat',
          backgroundPosition: imagePosition,
          backgroundSize:
            imageFit === 'contain'
              ? `${Math.round(imageScale * 100)}% auto`
              : `auto ${Math.round(imageScale * 100)}%`,
          // Warm-tinted drop-shadow simulates ambient bounce onto the floor
          filter: `
            drop-shadow(0 24px 44px rgba(0,0,0,0.55))
            drop-shadow(0 4px 12px rgba(${accentRgb}, 0.18))
          `,
          maskImage:
            imageFit === 'cover'
              ? 'radial-gradient(ellipse 75% 85% at center, rgba(0,0,0,1) 58%, rgba(0,0,0,0) 100%)'
              : undefined,
          WebkitMaskImage:
            imageFit === 'cover'
              ? 'radial-gradient(ellipse 75% 85% at center, rgba(0,0,0,1) 58%, rgba(0,0,0,0) 100%)'
              : undefined,
        }}
      />

      <style jsx global>{`
        @keyframes product-ambient-pulse {
          0%, 100% {
            opacity: 0.92;
            transform: scale(1);
          }
          50% {
            opacity: 1;
            transform: scale(1.025);
          }
        }
        .product-ambient-glow {
          animation: product-ambient-pulse 5.5s ease-in-out infinite;
          will-change: opacity, transform;
        }
        .product-photo-frame img {
          -webkit-user-drag: none;
          user-select: none;
        }
      `}</style>
    </div>
  );
}

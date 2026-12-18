'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '@/lib/supabase';
import { X } from 'lucide-react';

interface GlobeLocation {
  id: string;
  city: string;
  state: string | null;
  country: string;
  lat: number;
  lng: number;
  flag: string | null;
  state_name: string | null;
  note: string | null;
}

// Dynamic import of react-globe.gl — must be SSR disabled (Three.js)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Globe = dynamic(() => import('react-globe.gl'), {
  ssr: false,
  loading: () => (
    <div style={{
      width: '100%',
      height: '60vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      color: 'rgba(255,255,255,0.2)',
    }}>
      <div style={{ width: 36, height: 36, borderRadius: '50%', border: '1px solid rgba(255,255,255,0.1)', animation: 'pulse-urgent 2s ease-in-out infinite' }} />
    </div>
  ),
// eslint-disable-next-line @typescript-eslint/no-explicit-any
}) as React.ComponentType<any>;

// Get a Twemoji image URL for a flag, given either an emoji string or a 2-letter country code.
// Windows doesn't render flag emojis natively, so we always use Twemoji images for consistency.
function flagImageUrl(flag: string | null | undefined): string | null {
  if (!flag) return null;
  let codes: string[] = [];
  // Two-letter country code path (e.g. "us", "US")
  if (flag.length <= 3 && /^[a-zA-Z]{2}$/.test(flag.trim())) {
    const u = flag.trim().toUpperCase();
    codes = [...u].map(c => (0x1F1E6 + c.charCodeAt(0) - 65).toString(16));
  } else {
    // Emoji path — extract codepoints, skip variation selector FE0F
    codes = [...flag]
      .map(c => c.codePointAt(0)!.toString(16))
      .filter(c => c !== 'fe0f');
  }
  if (codes.length === 0) return null;
  return `https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/${codes.join('-')}.png`;
}

const FALLBACK_LOCATIONS: GlobeLocation[] = [
  // ── Europe ──────────────────────────────────────────────────────────────────
  { id: 'eu-1',  city: 'Palma',          state: 'Mallorca',       country: 'Spain',       lat: 39.5696, lng:   2.6502, flag: '🇪🇸', state_name: 'Mallorca',       note: null },
  { id: 'eu-2',  city: 'Costa Brava',    state: 'Catalonia',      country: 'Spain',       lat: 41.9794, lng:   3.2287, flag: '🇪🇸', state_name: 'Catalonia',      note: null },
  { id: 'eu-3',  city: 'Barcelona',      state: 'Catalonia',      country: 'Spain',       lat: 41.3851, lng:   2.1734, flag: '🇪🇸', state_name: 'Catalonia',      note: null },
  { id: 'eu-4',  city: 'Paris',          state: 'Île-de-France',  country: 'France',      lat: 48.8566, lng:   2.3522, flag: '🇫🇷', state_name: 'Île-de-France',  note: null },
  { id: 'eu-5',  city: 'Montenegro',     state: null,             country: 'Montenegro',  lat: 42.4304, lng:  19.2594, flag: '🇲🇪', state_name: null,             note: null },

  // ── Asia ────────────────────────────────────────────────────────────────────
  { id: 'as-1',  city: 'Bengaluru',      state: 'Karnataka',      country: 'India',       lat: 12.9716, lng:  77.5946, flag: '🇮🇳', state_name: 'Karnataka',      note: null },

  // ── United States · West ────────────────────────────────────────────────────
  { id: 'us-w-1',  city: 'Los Angeles',     state: 'CA', country: 'USA', lat: 34.0522, lng: -118.2437, flag: '🇺🇸', state_name: 'California',  note: null },
  { id: 'us-w-2',  city: 'Palm Springs',    state: 'CA', country: 'USA', lat: 33.8303, lng: -116.5453, flag: '🇺🇸', state_name: 'California',  note: null },
  { id: 'us-w-3',  city: 'San Jose',        state: 'CA', country: 'USA', lat: 37.3382, lng: -121.8863, flag: '🇺🇸', state_name: 'California',  note: null },
  { id: 'us-w-4',  city: 'Half Moon Bay',   state: 'CA', country: 'USA', lat: 37.4636, lng: -122.4286, flag: '🇺🇸', state_name: 'California',  note: null },
  { id: 'us-w-5',  city: 'Stockton',        state: 'CA', country: 'USA', lat: 37.9577, lng: -121.2908, flag: '🇺🇸', state_name: 'California',  note: null },
  { id: 'us-w-6',  city: 'San Francisco',   state: 'CA', country: 'USA', lat: 37.7749, lng: -122.4194, flag: '🇺🇸', state_name: 'California',  note: null },
  { id: 'us-w-7',  city: 'Portland',        state: 'OR', country: 'USA', lat: 45.5152, lng: -122.6784, flag: '🇺🇸', state_name: 'Oregon',      note: null },
  { id: 'us-w-8',  city: 'Las Vegas',       state: 'NV', country: 'USA', lat: 36.1699, lng: -115.1398, flag: '🇺🇸', state_name: 'Nevada',      note: null },
  { id: 'us-w-9',  city: 'Napa',            state: 'CA', country: 'USA', lat: 38.2975, lng: -122.2869, flag: '🇺🇸', state_name: 'California',  note: null },

  // ── United States · Southwest ───────────────────────────────────────────────
  { id: 'us-sw-1', city: 'Scottsdale',      state: 'AZ', country: 'USA', lat: 33.4942, lng: -111.9261, flag: '🇺🇸', state_name: 'Arizona',     note: null },
  { id: 'us-sw-2', city: 'Henderson',       state: 'NV', country: 'USA', lat: 36.0395, lng: -114.9817, flag: '🇺🇸', state_name: 'Nevada',      note: null },

  // ── United States · Mountain ────────────────────────────────────────────────
  { id: 'us-mt-1', city: 'Vail',            state: 'CO', country: 'USA', lat: 39.6403, lng: -106.3742, flag: '🇺🇸', state_name: 'Colorado',    note: null },
  { id: 'us-mt-2', city: 'Telluride',       state: 'CO', country: 'USA', lat: 37.9375, lng: -107.8123, flag: '🇺🇸', state_name: 'Colorado',    note: null },
  { id: 'us-mt-3', city: 'Aspen',           state: 'CO', country: 'USA', lat: 39.1911, lng: -106.8175, flag: '🇺🇸', state_name: 'Colorado',    note: null },

  // ── United States · South / Central ─────────────────────────────────────────
  { id: 'us-sc-1', city: 'Dallas',          state: 'TX', country: 'USA', lat: 32.7767, lng:  -96.7970, flag: '🇺🇸', state_name: 'Texas',       note: null },
  { id: 'us-sc-2', city: 'Houston',         state: 'TX', country: 'USA', lat: 29.7604, lng:  -95.3698, flag: '🇺🇸', state_name: 'Texas',       note: null },
  { id: 'us-sc-3', city: 'Austin',          state: 'TX', country: 'USA', lat: 30.2672, lng:  -97.7431, flag: '🇺🇸', state_name: 'Texas',       note: null },
  { id: 'us-sc-4', city: 'Tyler',           state: 'TX', country: 'USA', lat: 32.3513, lng:  -95.3011, flag: '🇺🇸', state_name: 'Texas',       note: null },
  { id: 'us-sc-5', city: 'Waco',            state: 'TX', country: 'USA', lat: 31.5494, lng:  -97.1467, flag: '🇺🇸', state_name: 'Texas',       note: null },
  { id: 'us-sc-6', city: 'Oklahoma City',   state: 'OK', country: 'USA', lat: 35.4676, lng:  -97.5164, flag: '🇺🇸', state_name: 'Oklahoma',    note: null },

  // ── United States · Southeast ───────────────────────────────────────────────
  { id: 'us-se-1',  city: 'Nashville',           state: 'TN', country: 'USA', lat: 36.1627, lng: -86.7816, flag: '🇺🇸', state_name: 'Tennessee',      note: null },
  { id: 'us-se-2',  city: 'Atlanta',             state: 'GA', country: 'USA', lat: 33.7490, lng: -84.3880, flag: '🇺🇸', state_name: 'Georgia',        note: null },
  { id: 'us-se-3',  city: 'Kiawah Island',       state: 'SC', country: 'USA', lat: 32.6101, lng: -80.0837, flag: '🇺🇸', state_name: 'South Carolina', note: null },
  { id: 'us-se-4',  city: 'Miami',               state: 'FL', country: 'USA', lat: 25.7617, lng: -80.1918, flag: '🇺🇸', state_name: 'Florida',        note: null },
  { id: 'us-se-5',  city: 'Tampa',               state: 'FL', country: 'USA', lat: 27.9506, lng: -82.4572, flag: '🇺🇸', state_name: 'Florida',        note: null },
  { id: 'us-se-6',  city: 'Longboat Key',        state: 'FL', country: 'USA', lat: 27.3922, lng: -82.6539, flag: '🇺🇸', state_name: 'Florida',        note: null },
  { id: 'us-se-7',  city: 'Naples',              state: 'FL', country: 'USA', lat: 26.1420, lng: -81.7948, flag: '🇺🇸', state_name: 'Florida',        note: null },
  { id: 'us-se-8',  city: 'Boca Raton',          state: 'FL', country: 'USA', lat: 26.3683, lng: -80.1289, flag: '🇺🇸', state_name: 'Florida',        note: null },
  { id: 'us-se-9',  city: 'Palm Beach Gardens',  state: 'FL', country: 'USA', lat: 26.8234, lng: -80.1387, flag: '🇺🇸', state_name: 'Florida',        note: null },
  { id: 'us-se-10', city: 'Seaside',             state: 'FL', country: 'USA', lat: 30.3266, lng: -86.1414, flag: '🇺🇸', state_name: 'Florida',        note: null },

  // ── United States · Northeast ───────────────────────────────────────────────
  { id: 'us-ne-1', city: 'Cape Neddick',     state: 'ME', country: 'USA', lat: 43.1768, lng: -70.6020, flag: '🇺🇸', state_name: 'Maine',         note: null },
  { id: 'us-ne-2', city: 'Boston',           state: 'MA', country: 'USA', lat: 42.3601, lng: -71.0589, flag: '🇺🇸', state_name: 'Massachusetts', note: null },
  { id: 'us-ne-3', city: "Martha's Vineyard", state: 'MA', country: 'USA', lat: 41.3888, lng: -70.5117, flag: '🇺🇸', state_name: 'Massachusetts', note: null },
  { id: 'us-ne-4', city: 'Jersey Shore',     state: 'NJ', country: 'USA', lat: 40.2204, lng: -74.0121, flag: '🇺🇸', state_name: 'New Jersey',    note: null },
  { id: 'us-ne-5', city: 'Philadelphia',     state: 'PA', country: 'USA', lat: 39.9526, lng: -75.1652, flag: '🇺🇸', state_name: 'Pennsylvania',  note: null },
  { id: 'us-ne-6', city: 'New York City',    state: 'NY', country: 'USA', lat: 40.7128, lng: -74.0060, flag: '🇺🇸', state_name: 'New York',      note: null },

  // ── United States · Midwest ─────────────────────────────────────────────────
  { id: 'us-mw-1', city: 'Detroit',          state: 'MI', country: 'USA', lat: 42.3314, lng: -83.0458, flag: '🇺🇸', state_name: 'Michigan',     note: null },

  // ── Caribbean ──────────────────────────────────────────────────────────────
  { id: 'cb-1',    city: 'Anguilla',         state: null,                 country: 'Anguilla',    lat: 18.2206, lng: -63.0686, flag: '🇦🇮', state_name: null,             note: null },
];

export default function GlobeSection() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ w: 0, h: 0 });
  const [locations, setLocations] = useState<GlobeLocation[]>([]);
  const [selected, setSelected] = useState<GlobeLocation | null>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const globeRef = useRef<any>(null);
  const isMobile = useRef(typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0));

  // Use fixed original 4 locations (FALLBACK_LOCATIONS)
  useEffect(() => {
    setLocations(FALLBACK_LOCATIONS);
  }, []);

  // ResizeObserver for container dimensions
  useEffect(() => {
    if (!containerRef.current) return;
    const obs = new ResizeObserver(entries => {
      const { width, height } = entries[0].contentRect;
      setDimensions({ w: width, h: height });
    });
    obs.observe(containerRef.current);
    return () => obs.disconnect();
  }, []);

  // On mobile, force the Three.js canvas to allow vertical page scrolling.
  // OrbitControls sets touch-action:none on the canvas — we must continuously override it
  // and watch for attribute changes (not just childList) since OrbitControls mutates style directly.
  useEffect(() => {
    if (!isMobile.current || !containerRef.current) return;
    function patchCanvas() {
      const c = containerRef.current?.querySelector('canvas');
      if (c && c.style.touchAction !== 'pan-y') {
        c.style.touchAction = 'pan-y';
      }
    }
    patchCanvas();
    // Watch for canvas insertion AND style attribute changes by OrbitControls
    const mo = new MutationObserver(patchCanvas);
    mo.observe(containerRef.current, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    return () => mo.disconnect();
  }, [dimensions.w]);

  function handlePointClick(point: object) {
    setSelected(point as GlobeLocation);
  }

  // Manual rotation loop — runs continuously, calling controls.update() each frame
  // so that OrbitControls.autoRotate actually advances the camera.
  const isPausedRef = useRef(false);
  useEffect(() => {
    let raf = 0;
    function tick() {
      const g = globeRef.current;
      if (g?.controls) {
        const c = g.controls();
        if (!isPausedRef.current) {
          c.autoRotate = true;
          c.autoRotateSpeed = 0.6;
        }
        if (typeof c.update === 'function') c.update();
      }
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  function pauseRotation() {
    if (!globeRef.current) return;
    isPausedRef.current = true;
    globeRef.current.controls().autoRotate = false;
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = setTimeout(() => {
      isPausedRef.current = false;
      if (globeRef.current) globeRef.current.controls().autoRotate = true;
    }, 3000);
  }

  const containerH = Math.min(typeof window !== 'undefined' ? window.innerHeight * 0.65 : 500, 500);

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <div
        ref={containerRef}
        style={{
          width: '100%',
          height: `${containerH}px`,
          minHeight: '400px',
          position: 'relative',
          background: '#000008',
          cursor: 'grab',
          touchAction: 'pan-y',
        }}
        onPointerDown={pauseRotation}
        onTouchStart={pauseRotation}
        onClick={() => selected && setSelected(null)}
      >
        {dimensions.w > 0 && (
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          <Globe
            ref={globeRef}
            width={dimensions.w}
            height={containerH}
            globeImageUrl="https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg"
            bumpImageUrl="https://unpkg.com/three-globe/example/img/earth-topology.png"
            backgroundImageUrl="https://unpkg.com/three-globe/example/img/night-sky.png"
            atmosphereColor="rgba(100,150,255,0.15)"
            atmosphereAltitude={0.15}
            showAtmosphere={true}
            showGraticules={false}
            animateIn={true}
            customLayerData={locations}
            customThreeObject={() => {
              // eslint-disable-next-line @typescript-eslint/no-var-requires
              const THREE = require('three');
              // Position + orientation applied by customThreeObjectUpdate below.
              // Meshes built with +Y as the beam-up axis.
              const group = new THREE.Group();

              // ── True 2700K tungsten color palette ─────────────────────────
              // The previous palette drifted toward white at the hot tip
              // (0.95, 0.82) which made the beams read as cool LED instead of
              // warm tungsten. All four stops are now firmly in 2700K range,
              // so even the filament tip stays amber-warm on screen.
              //   warm:    (1.00, 0.55, 0.24)  — deep amber edge / atmospheric scatter
              //   body:    (1.00, 0.67, 0.36)  — main beam body (2700K)
              //   core:    (1.00, 0.76, 0.48)  — inner shaft
              //   hot:     (1.00, 0.82, 0.56)  — filament tip, still firmly warm
              const COLOR_WARM = new THREE.Color(1.00, 0.55, 0.24);
              const COLOR_BODY = new THREE.Color(1.00, 0.67, 0.36);
              const COLOR_CORE = new THREE.Color(1.00, 0.76, 0.48);
              const COLOR_HOT  = new THREE.Color(1.00, 0.82, 0.56);

              // Beam dimensions — slim, tall, premium searchlight
              const BEAM_HEIGHT  = 13;
              const BASE_RADIUS  = 0.55;
              const TIP_RADIUS   = 0.04;

              // Helper to build a tapered cylinder (cone-ish) along +Y
              const cone = (rTop: number, rBot: number, h: number, segs: number) =>
                new THREE.CylinderGeometry(rTop, rBot, h, segs, 1, true);

              // ── Outermost atmospheric haze (very faint, very wide) ────────
              const hazeMat = new THREE.MeshBasicMaterial({
                color: COLOR_WARM,
                transparent: true, opacity: 0.07,
                side: THREE.DoubleSide, depthWrite: false,
                blending: THREE.AdditiveBlending,
              });
              const hazeMesh = new THREE.Mesh(cone(TIP_RADIUS * 8, BASE_RADIUS * 2.4, BEAM_HEIGHT, 40), hazeMat);
              hazeMesh.position.y = BEAM_HEIGHT / 2;
              group.add(hazeMesh);

              // ── Outer warm cone ───────────────────────────────────────────
              const outerMat = new THREE.MeshBasicMaterial({
                color: COLOR_WARM,
                transparent: true, opacity: 0.16,
                side: THREE.DoubleSide, depthWrite: false,
                blending: THREE.AdditiveBlending,
              });
              const outerMesh = new THREE.Mesh(cone(TIP_RADIUS * 5, BASE_RADIUS * 1.5, BEAM_HEIGHT, 36), outerMat);
              outerMesh.position.y = BEAM_HEIGHT / 2;
              group.add(outerMesh);

              // ── Mid beam body ─────────────────────────────────────────────
              const midMat = new THREE.MeshBasicMaterial({
                color: COLOR_BODY,
                transparent: true, opacity: 0.30,
                side: THREE.DoubleSide, depthWrite: false,
                blending: THREE.AdditiveBlending,
              });
              const midMesh = new THREE.Mesh(cone(TIP_RADIUS * 2.5, BASE_RADIUS, BEAM_HEIGHT, 32), midMat);
              midMesh.position.y = BEAM_HEIGHT / 2;
              group.add(midMesh);

              // ── Bright inner core shaft ───────────────────────────────────
              const coreMat = new THREE.MeshBasicMaterial({
                color: COLOR_CORE,
                transparent: true, opacity: 0.62,
                side: THREE.DoubleSide, depthWrite: false,
                blending: THREE.AdditiveBlending,
              });
              const coreMesh = new THREE.Mesh(cone(TIP_RADIUS, BASE_RADIUS * 0.40, BEAM_HEIGHT, 28), coreMat);
              coreMesh.position.y = BEAM_HEIGHT / 2;
              group.add(coreMesh);

              // ── Filament tip (tiny incandescent dot) ──────────────────────
              const tipMat = new THREE.MeshBasicMaterial({
                color: COLOR_HOT,
                transparent: true, opacity: 1.0,
                blending: THREE.AdditiveBlending,
              });
              const tipMesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 18), tipMat);
              tipMesh.position.y = BEAM_HEIGHT;
              group.add(tipMesh);

              // ── Tip warm halo ─────────────────────────────────────────────
              const tipHaloMat = new THREE.MeshBasicMaterial({
                color: COLOR_BODY,
                transparent: true, opacity: 0.22,
                blending: THREE.AdditiveBlending,
              });
              const tipHaloMesh = new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 20), tipHaloMat);
              tipHaloMesh.position.y = BEAM_HEIGHT;
              group.add(tipHaloMesh);

              // Outer tip glow (very soft, extends further)
              const tipGlowMat = new THREE.MeshBasicMaterial({
                color: COLOR_WARM,
                transparent: true, opacity: 0.10,
                blending: THREE.AdditiveBlending,
              });
              const tipGlowMesh = new THREE.Mesh(new THREE.SphereGeometry(0.95, 20, 20), tipGlowMat);
              tipGlowMesh.position.y = BEAM_HEIGHT;
              group.add(tipGlowMesh);

              // ── Ground: outer soft glow disc ──────────────────────────────
              const groundHaloMat = new THREE.MeshBasicMaterial({
                color: COLOR_WARM,
                transparent: true, opacity: 0.20,
                side: THREE.DoubleSide, depthWrite: false,
                blending: THREE.AdditiveBlending,
              });
              const groundHaloMesh = new THREE.Mesh(new THREE.CircleGeometry(1.7, 48), groundHaloMat);
              groundHaloMesh.rotation.x = -Math.PI / 2;
              groundHaloMesh.position.y = 0.02;
              group.add(groundHaloMesh);

              // ── Ground: bright inner ring ─────────────────────────────────
              const ringMat = new THREE.MeshBasicMaterial({
                color: COLOR_BODY,
                transparent: true, opacity: 0.55,
                side: THREE.DoubleSide, depthWrite: false,
                blending: THREE.AdditiveBlending,
              });
              const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.72, 48), ringMat);
              ringMesh.rotation.x = -Math.PI / 2;
              ringMesh.position.y = 0.04;
              group.add(ringMesh);

              // ── Ground: incandescent anchor dot ───────────────────────────
              const dotMat = new THREE.MeshBasicMaterial({
                color: COLOR_HOT,
                transparent: true, opacity: 1.0,
                side: THREE.DoubleSide, depthWrite: false,
                blending: THREE.AdditiveBlending,
              });
              const dotMesh = new THREE.Mesh(new THREE.CircleGeometry(0.28, 28), dotMat);
              dotMesh.rotation.x = -Math.PI / 2;
              dotMesh.position.y = 0.06;
              group.add(dotMesh);

              // ── Invisible click target — wraps the whole beam for easy tapping.
              // This is a fat cylinder that catches raycasts across the full beam volume
              // without visually affecting the look (opacity 0, but still raycastable).
              const hitMat = new THREE.MeshBasicMaterial({
                color: 0xffffff,
                transparent: true,
                opacity: 0,
                depthWrite: false,
                depthTest: false,
              });
              const hitMesh = new THREE.Mesh(
                new THREE.CylinderGeometry(3.0, 3.0, BEAM_HEIGHT + 1, 12, 1, false),
                hitMat,
              );
              hitMesh.position.y = BEAM_HEIGHT / 2;
              hitMesh.renderOrder = -1;
              group.add(hitMesh);

              // Also a wide invisible dome at the base — catches clicks near ground.
              const groundHitMesh = new THREE.Mesh(
                new THREE.SphereGeometry(3.2, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
                hitMat,
              );
              groundHitMesh.position.y = 0;
              groundHitMesh.renderOrder = -1;
              group.add(groundHitMesh);

              return group;
            }}
            customThreeObjectUpdate={(obj: object, d: object) => {
              // Compute position directly (don't rely on globeRef which may not be set yet).
              // Matches three-globe's polar2Cartesian exactly (radius 100).
              const loc = d as GlobeLocation;
              const R = 100;
              const phi = (90 - loc.lat) * Math.PI / 180;
              const theta = (90 - loc.lng) * Math.PI / 180;
              const x = R * Math.sin(phi) * Math.cos(theta);
              const y = R * Math.cos(phi);
              const z = R * Math.sin(phi) * Math.sin(theta);
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const o = obj as any;
              o.position.set(x, y, z);
              // Orient so local +Y (beam up) points outward from globe center.
              // lookAt(0,0,0) makes -Z point toward center (+Z outward);
              // rotating X by -π/2 maps local +Y to +Z.
              o.lookAt(0, 0, 0);
              o.rotateX(-Math.PI / 2);
            }}
            onCustomLayerClick={(obj: object) => handlePointClick(obj)}
            onGlobeReady={(globe: unknown) => {
              globeRef.current = globe;
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const g = globe as any;
              if (g?.controls) {
                const ctrls = g.controls();
                ctrls.autoRotate = true;
                ctrls.autoRotateSpeed = 0.6;
                ctrls.enableDamping = true;
                ctrls.enablePan = false; // no panning on a globe
                if (isMobile.current) {
                  // Google Maps pattern: single finger = page scroll,
                  // two fingers = full globe control (zoom + rotate).
                  // ONE=PAN(1) with enablePan=false → single-finger is a no-op
                  // on the globe, so the browser handles it as page scroll.
                  // TWO=DOLLY_ROTATE(3) → two fingers zoom + rotate freely.
                  ctrls.touches = { ONE: 1 /* PAN (disabled=noop) */, TWO: 3 /* DOLLY_ROTATE */ };
                  ctrls.minDistance = 120;
                  ctrls.maxDistance = 600;
                }
                g.pointOfView({ lat: 30, lng: -80, altitude: 2.2 }, 0);
                setTimeout(() => {
                  const c = g.controls();
                  c.autoRotate = true;
                  c.autoRotateSpeed = 0.6;
                  c.enablePan = false;
                  if (isMobile.current) {
                    c.touches = { ONE: 1, TWO: 3 };
                    c.minDistance = 120;
                    c.maxDistance = 600;
                  }
                }, 100);
              }
            }}
          />
        )}
      </div>

      {/* Popup */}
      {selected && (
        <div
          style={{
            position: 'absolute',
            bottom: '64px',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(10,10,10,0.95)',
            border: '1px solid rgba(255,255,255,0.12)',
            padding: '12px 16px',
            minWidth: '160px',
            backdropFilter: 'blur(12px)',
            zIndex: 50,
          }}
          onClick={e => e.stopPropagation()}
        >
          <button
            onClick={() => setSelected(null)}
            style={{ position: 'absolute', top: 8, right: 8, color: 'rgba(255,255,255,0.3)', background: 'none', border: 'none', cursor: 'pointer' }}
          >
            <X size={10} />
          </button>
          <div style={{ fontSize: '13px', fontWeight: 300, color: '#ffffff', fontFamily: 'var(--font-josefin)', letterSpacing: '0.05em', marginBottom: '4px', paddingRight: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            {flagImageUrl(selected.flag) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={flagImageUrl(selected.flag)!} alt="" style={{ width: 20, height: 20, display: 'block', flexShrink: 0 }} />
            )}
            <span>{selected.city}</span>
          </div>
          <div style={{ fontSize: '10px', fontWeight: 200, color: 'rgba(255,255,255,0.4)', fontFamily: 'var(--font-urbanist)' }}>
            {selected.state_name || selected.state}
            {selected.country && selected.country !== 'USA' ? `, ${selected.country}` : ''}
          </div>
          {selected.note && (
            <div style={{ fontSize: '10px', fontWeight: 200, color: 'rgba(255,255,255,0.3)', fontFamily: 'var(--font-urbanist)', marginTop: '6px', fontStyle: 'italic' }}>
              {selected.note}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

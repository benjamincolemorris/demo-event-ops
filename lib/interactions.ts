// App-wide interaction helpers: haptics + motion presets.
// Import from here so tuning any of these adjusts every surface at once.

// ─── Haptics ────────────────────────────────────────────────────────────────

type HapticStrength = 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error';

const HAPTIC_PATTERNS: Record<HapticStrength, number | number[]> = {
  light:   10,
  medium:  15,
  heavy:   25,
  success: [10, 30, 15],
  warning: [20, 40, 20],
  error:   [30, 60, 30, 60, 30],
};

// User preference — read from localStorage key 'eo-haptics' ('on' | 'off').
// Cached in-module so we don't hit localStorage on every button tap.
let hapticsPref: 'on' | 'off' | null = null;
function hapticsEnabled(): boolean {
  if (hapticsPref !== null) return hapticsPref !== 'off';
  if (typeof window === 'undefined') return true;
  const stored = window.localStorage.getItem('eo-haptics');
  hapticsPref = stored === 'off' ? 'off' : 'on';
  return hapticsPref !== 'off';
}
/** Change the haptics preference at runtime and cache-invalidate. */
export function setHapticsEnabled(enabled: boolean) {
  hapticsPref = enabled ? 'on' : 'off';
  if (typeof window !== 'undefined') window.localStorage.setItem('eo-haptics', hapticsPref);
}
export function getHapticsEnabled(): boolean { return hapticsEnabled(); }

/**
 * Fires a tiny vibration on Android/iOS. Silent no-op on desktop.
 * Chrome for iOS supports the Vibration API; Safari iOS does NOT — this is
 * still worth calling because we get free feedback everywhere else and it's
 * ignored where unsupported. Skips when the user has disabled haptics.
 */
export function haptic(strength: HapticStrength = 'light'): void {
  if (typeof window === 'undefined') return;
  if (!('vibrate' in navigator)) return;
  if (!hapticsEnabled()) return;
  try {
    navigator.vibrate(HAPTIC_PATTERNS[strength]);
  } catch {
    /* Safari sometimes throws when the tab hasn't been interacted with; ignore. */
  }
}

// ─── Framer-motion easings ──────────────────────────────────────────────────
// Standardize on Apple's spring feel — used everywhere so motion reads as one system.

export const EASE_OUT_APPLE: [number, number, number, number] = [0.16, 1, 0.3, 1];
export const EASE_IN_OUT:    [number, number, number, number] = [0.4, 0, 0.2, 1];
export const EASE_SPRING:    [number, number, number, number] = [0.34, 1.56, 0.64, 1];

export const MOTION = {
  /** Card / list-item entrance */
  itemIn: {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    exit:    { opacity: 0, y: -6 },
    transition: { duration: 0.28, ease: EASE_OUT_APPLE },
  },
  /** Full-page enter (used above the fold) */
  pageIn: {
    initial: { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.4, ease: EASE_OUT_APPLE },
  },
  /** Modal / sheet slide-up */
  sheetIn: {
    initial: { opacity: 0, y: 24, scale: 0.98 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit:    { opacity: 0, y: 12, scale: 0.98 },
    transition: { duration: 0.32, ease: EASE_OUT_APPLE },
  },
  /** Backdrop fade */
  fade: {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit:    { opacity: 0 },
    transition: { duration: 0.2 },
  },
  /** Springy tap-scale on interactive elements */
  tap: { scale: 0.97 },
};

// ─── Stagger helper ─────────────────────────────────────────────────────────
export const STAGGER_CONTAINER = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.045, delayChildren: 0.02 } },
};

export const STAGGER_CHILD = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.32, ease: EASE_OUT_APPLE } },
};

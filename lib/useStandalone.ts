'use client';

import { useEffect, useState } from 'react';

/**
 * `true` when the app is running installed from the home screen as a PWA
 * (iOS Add to Home Screen, Android install banner, Chrome desktop install).
 * Use this to hide "Install app" hints, drop the bottom-of-screen browser UI
 * padding, or unlock full-screen behaviors.
 *
 * SSR-safe: returns false during server render, resolves on mount.
 */
export function useStandalone(): boolean {
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // iOS uses navigator.standalone, everyone else uses display-mode.
    const iosStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    const displayMode = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
    setStandalone(iosStandalone || displayMode);

    if (!window.matchMedia) return;
    const mq = window.matchMedia('(display-mode: standalone)');
    const handler = (e: MediaQueryListEvent) => setStandalone(e.matches || iosStandalone);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return standalone;
}

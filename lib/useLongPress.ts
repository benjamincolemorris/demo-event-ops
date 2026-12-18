'use client';

import { useCallback, useRef } from 'react';
import { haptic } from '@/lib/interactions';

interface LongPressOptions {
  /** ms to hold before firing (default 500). Below 350 misfires on scroll. */
  threshold?: number;
  /** Move tolerance in px before cancelling (default 10). */
  moveTolerance?: number;
  /** Fire a haptic bump when the long-press succeeds. */
  hapticStrength?: 'light' | 'medium' | 'heavy' | 'off';
}

/**
 * Fires a synthetic `contextmenu` event at the touch/pointer location on long
 * press. Combined with `@radix-ui/react-context-menu` (which listens for
 * `contextmenu`), this gives you iOS-style long-press menus AND desktop
 * right-click menus with a single component tree.
 *
 * Attach the returned handlers to your trigger element:
 *   const bind = useLongPress();
 *   <div {...bind}>...</div>
 */
export function useLongPress(opts: LongPressOptions = {}) {
  const { threshold = 500, moveTolerance = 10, hapticStrength = 'medium' } = opts;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number; target: EventTarget | null } | null>(null);
  const firedRef = useRef(false);

  const cancel = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    start.current = null;
  }, []);

  const fire = useCallback((x: number, y: number, target: EventTarget | null) => {
    if (!target || !(target instanceof Element)) return;
    firedRef.current = true;
    if (hapticStrength !== 'off') haptic(hapticStrength);
    // Radix ContextMenu.Trigger listens for the native contextmenu event
    // and reads clientX/clientY off it to place the menu.
    const evt = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      button: 2,
    });
    target.dispatchEvent(evt);
  }, [hapticStrength]);

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    firedRef.current = false;
    const t = e.touches[0];
    start.current = { x: t.clientX, y: t.clientY, target: e.currentTarget };
    timer.current = setTimeout(() => {
      if (start.current) fire(start.current.x, start.current.y, start.current.target);
    }, threshold);
  }, [threshold, fire]);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (!start.current || !timer.current) return;
    const t = e.touches[0];
    const dx = Math.abs(t.clientX - start.current.x);
    const dy = Math.abs(t.clientY - start.current.y);
    if (dx > moveTolerance || dy > moveTolerance) cancel();
  }, [moveTolerance, cancel]);

  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    // Swallow the click that follows a successful long-press so the underlying
    // element doesn't also register a tap-through.
    if (firedRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
    cancel();
  }, [cancel]);

  const onTouchCancel = useCallback(() => cancel(), [cancel]);

  return {
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    onTouchCancel,
    /** True if the most recent gesture fired a long-press (use to suppress click). */
    didLongPress: () => firedRef.current,
    /** Clear the fired flag — call after handling the click gate. */
    resetLongPress: () => { firedRef.current = false; },
  };
}

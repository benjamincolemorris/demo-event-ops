'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Loader2, ArrowDown } from 'lucide-react';
import { haptic } from '@/lib/interactions';

interface PullToRefreshProps {
  onRefresh: () => Promise<void> | void;
  /** Distance in px the user must pull past for a refresh to fire (default 72). */
  threshold?: number;
  /** Damping — pulls resist proportionally after threshold (default 0.55). */
  resistance?: number;
  /** Only fires when the scroll container is at the top (default document.scrollingElement). */
  scrollRoot?: () => Element | null;
  children: ReactNode;
}

// iOS-native rubber-band pull-to-refresh. Wraps the page content, listens to
// touchmove at the top of scroll, and reveals a spinner as the user pulls.
// Fires haptic('light') when the threshold is crossed so the user feels the
// commit point. Only listens when the scroll root is at scrollTop=0 so it
// never fights with mid-page scrolling.

export function PullToRefresh({
  onRefresh,
  threshold = 72,
  resistance = 0.55,
  scrollRoot,
  children,
}: PullToRefreshProps) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [armed, setArmed] = useState(false);
  const startY = useRef<number | null>(null);
  const activeRef = useRef(false);

  const rootScrollTop = useCallback(() => {
    const root = scrollRoot ? scrollRoot() : document.scrollingElement;
    return root?.scrollTop ?? 0;
  }, [scrollRoot]);

  const onTouchStart = useCallback((e: TouchEvent) => {
    if (refreshing) return;
    if (rootScrollTop() > 0) return;
    startY.current = e.touches[0].clientY;
    activeRef.current = true;
  }, [refreshing, rootScrollTop]);

  const onTouchMove = useCallback((e: TouchEvent) => {
    if (!activeRef.current || startY.current == null) return;
    if (rootScrollTop() > 0) {
      // User scrolled past top mid-gesture — bail.
      activeRef.current = false;
      startY.current = null;
      setPull(0);
      setArmed(false);
      return;
    }
    const dy = e.touches[0].clientY - startY.current;
    if (dy <= 0) { setPull(0); setArmed(false); return; }
    // Rubber band past threshold
    const eased = dy < threshold ? dy : threshold + (dy - threshold) * resistance;
    setPull(eased);
    const nextArmed = dy >= threshold;
    if (nextArmed !== armed) {
      if (nextArmed) haptic('light');
      setArmed(nextArmed);
    }
  }, [armed, rootScrollTop, threshold, resistance]);

  const onTouchEnd = useCallback(async () => {
    if (!activeRef.current) return;
    activeRef.current = false;
    startY.current = null;
    if (armed && !refreshing) {
      setRefreshing(true);
      setPull(threshold);
      try {
        await onRefresh();
      } finally {
        setPull(0);
        setArmed(false);
        setRefreshing(false);
      }
    } else {
      setPull(0);
      setArmed(false);
    }
  }, [armed, refreshing, onRefresh, threshold]);

  useEffect(() => {
    // Attach on window so any content scrolling the document body is included.
    // passive: true because we never call preventDefault (we let iOS overscroll).
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [onTouchStart, onTouchMove, onTouchEnd]);

  const indicatorSize = Math.min(48, Math.max(0, pull));
  const iconRotation = Math.min(180, (pull / threshold) * 180);
  const iconOpacity = Math.min(1, pull / 40);

  return (
    <>
      {/* Indicator: fixed above the content, revealed as the user pulls. */}
      <div
        aria-hidden={!refreshing && pull === 0}
        role={refreshing ? 'status' : undefined}
        style={{
          position: 'fixed',
          top: 'calc(env(safe-area-inset-top, 0px) + 8px)',
          left: '50%',
          transform: `translate(-50%, ${refreshing ? 0 : Math.max(-40, pull - 40)}px) scale(${refreshing ? 1 : Math.min(1, pull / 40)})`,
          zIndex: 9950,
          width: 40,
          height: 40,
          borderRadius: '50%',
          background: 'var(--surface)',
          border: '1px solid var(--accent-border)',
          boxShadow: 'var(--shadow-md), var(--accent-glow-sm)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--accent)',
          opacity: refreshing ? 1 : iconOpacity,
          transition: refreshing || activeRef.current ? 'none' : 'transform 260ms var(--ease-out-expo), opacity 200ms ease',
          pointerEvents: 'none',
        }}
      >
        {refreshing ? (
          <Loader2 size={16} className="animate-spin" strokeWidth={2} />
        ) : (
          <ArrowDown
            size={16}
            strokeWidth={2}
            style={{
              transform: `rotate(${iconRotation}deg)`,
              transition: activeRef.current ? 'none' : 'transform 200ms ease',
            }}
          />
        )}
      </div>

      {/* Content wrapper — translated down by the pull amount for the rubber band feel.
          CRITICAL: only apply the transform while actively pulling or refreshing.
          Any transform (even translateY(0)) creates a new containing block, which
          breaks `position: fixed` for descendant modals — they end up sized to the
          wrapper's height rather than the viewport. When we're at rest, leave the
          wrapper untransformed so modals fill the screen correctly. */}
      <div
        style={
          refreshing || pull > 0
            ? {
                transform: `translateY(${refreshing ? indicatorSize : pull * 0.4}px)`,
                transition: refreshing || activeRef.current ? 'none' : 'transform 320ms var(--ease-out-expo)',
              }
            : undefined
        }
      >
        {children}
      </div>
    </>
  );
}

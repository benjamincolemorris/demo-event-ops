'use client';

import { ReactNode, useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import { ThemeProvider } from '@/lib/themeContext';
import { ToastProvider } from '@/lib/toastContext';
import { AuthProvider } from '@/lib/authContext';
import { useStandalone } from '@/lib/useStandalone';
import AuthGate from './AuthGate';
import DemoBadge from './DemoBadge';

// Global framer-motion defaults so every un-configured motion component gets
// the same App-Store-tier spring — interruption-safe, no stiff linear feel.
// reducedMotion="user" honors the OS-level motion preference automatically.
const DEFAULT_MOTION_TRANSITION = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 30,
  mass: 0.9,
};

export default function ClientShell({ children }: { children: ReactNode }) {
  const standalone = useStandalone();

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js');
    }
  }, []);

  // Reflect PWA install state on <html> so CSS can hide install banners and
  // adjust chrome (e.g. drop bottom safe-area on installed apps that don't
  // have Safari's URL bar reserving space).
  useEffect(() => {
    if (standalone) document.documentElement.setAttribute('data-standalone', 'true');
    else document.documentElement.removeAttribute('data-standalone');
  }, [standalone]);

  return (
    <MotionConfig transition={DEFAULT_MOTION_TRANSITION} reducedMotion="user">
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <AuthGate>{children}</AuthGate>
            <DemoBadge />
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}

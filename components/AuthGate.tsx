'use client';

import { ReactNode } from 'react';
import { useAuth } from '@/lib/authContext';
import LoginScreen from './LoginScreen';

export default function AuthGate({ children }: { children: ReactNode }) {
  const { ready, authed } = useAuth();

  // Tiny placeholder while we read localStorage — kept to one paint frame.
  if (!ready) {
    return <div style={{ minHeight: '100vh', background: 'var(--bg)' }} aria-hidden />;
  }

  if (!authed) {
    return <LoginScreen />;
  }

  return <>{children}</>;
}

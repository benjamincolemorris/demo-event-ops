'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Auth is now rendered inline by AuthGate, so /login just sends the user home.
// (When unauthed, AuthGate intercepts and shows the login UI regardless of path.)
export default function LoginPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/');
  }, [router]);
  return <div style={{ minHeight: '100vh', background: 'var(--bg)' }} aria-hidden />;
}

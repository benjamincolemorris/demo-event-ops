'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { isAdminName } from './team';

const USER_KEY = 'eo-user';
// Legacy keys from prior auth iterations — clear on load so old sessions
// don't bring stale state forward.
const LEGACY_KEYS = ['eo-auth', 'payroll_admin'];

export type UserProfile = {
  name: string;
  isGuest: boolean;
};

type AuthState = {
  ready: boolean;
  user: UserProfile | null;
  authed: boolean;
  isAdmin: boolean;
  signInAs: (name: string) => void;
  signInAsGuest: () => void;
  signOut: () => void;
};

const AuthContext = createContext<AuthState | null>(null);

function readUser(): UserProfile | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    if (!parsed || typeof parsed.name !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeUser(u: UserProfile | null) {
  try {
    if (u) localStorage.setItem(USER_KEY, JSON.stringify(u));
    else localStorage.removeItem(USER_KEY);
  } catch {
    /* ignore */
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);

  useEffect(() => {
    try {
      for (const k of LEGACY_KEYS) localStorage.removeItem(k);
      sessionStorage.removeItem('payroll_admin');
    } catch { /* ignore */ }
    setUser(readUser());
    setReady(true);
  }, []);

  const signInAs = useCallback((name: string) => {
    const profile: UserProfile = { name: name.trim(), isGuest: false };
    writeUser(profile);
    setUser(profile);
  }, []);

  const signInAsGuest = useCallback(() => {
    const profile: UserProfile = { name: 'Guest', isGuest: true };
    writeUser(profile);
    setUser(profile);
  }, []);

  const signOut = useCallback(() => {
    writeUser(null);
    setUser(null);
  }, []);

  const value = useMemo<AuthState>(() => ({
    ready,
    user,
    authed: !!user,
    isAdmin: !!user && !user.isGuest && isAdminName(user.name),
    signInAs,
    signInAsGuest,
    signOut,
  }), [ready, user, signInAs, signInAsGuest, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

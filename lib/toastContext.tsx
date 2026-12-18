'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

type ToastKind = 'success' | 'error' | 'info';

interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
  hint?: string;
}

interface ToastContextValue {
  toast: (kind: ToastKind, message: string, hint?: string) => void;
  success: (message: string, hint?: string) => void;
  error: (message: string, hint?: string) => void;
  info: (message: string, hint?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    // Safe no-op fallback if called outside provider (e.g. during SSR or in tests).
    const noop = () => {};
    return { toast: noop, success: noop, error: noop, info: noop };
  }
  return ctx;
}

let idSeq = 0;

// Module-level helpers that dispatch into the provider via a DOM event.
// Use these from non-hook contexts (utilities, caught errors outside React).
export function notifyError(message: string, hint?: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('app:toast', { detail: { kind: 'error', message, hint } }));
  }
}
export function notifySuccess(message: string, hint?: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('app:toast', { detail: { kind: 'success', message, hint } }));
  }
}
export function notifyInfo(message: string, hint?: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('app:toast', { detail: { kind: 'info', message, hint } }));
  }
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const remove = useCallback((id: number) => {
    setToasts(prev => prev.filter(t => t.id !== id));
    const t = timers.current.get(id);
    if (t) { clearTimeout(t); timers.current.delete(id); }
  }, []);

  const toast = useCallback((kind: ToastKind, message: string, hint?: string) => {
    const id = ++idSeq;
    setToasts(prev => [...prev, { id, kind, message, hint }]);
    const timer = setTimeout(() => remove(id), kind === 'error' ? 6000 : 3600);
    timers.current.set(id, timer);
  }, [remove]);

  const success = useCallback((m: string, h?: string) => toast('success', m, h), [toast]);
  const error   = useCallback((m: string, h?: string) => toast('error',   m, h), [toast]);
  const info    = useCallback((m: string, h?: string) => toast('info',    m, h), [toast]);

  useEffect(() => {
    const current = timers.current;
    // Listen for global toast events so non-hook code paths can surface errors.
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { kind: ToastKind; message: string; hint?: string } | undefined;
      if (detail && detail.message) toast(detail.kind ?? 'info', detail.message, detail.hint);
    };
    window.addEventListener('app:toast', handler as EventListener);
    return () => {
      current.forEach(t => clearTimeout(t));
      current.clear();
      window.removeEventListener('app:toast', handler as EventListener);
    };
  }, [toast]);

  // Memoize the context value so consumers get a stable reference. Without
  // this, every re-render of the provider hands out a fresh object, which
  // invalidates any downstream useCallback/useEffect deps that include the
  // returned toast helpers — a subtle bug that was causing the master prep
  // board to reload on every state change.
  const value = useMemo(() => ({ toast, success, error, info }), [toast, success, error, info]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastViewport toasts={toasts} onRemove={remove} />
    </ToastContext.Provider>
  );
}

function ToastViewport({ toasts, onRemove }: { toasts: Toast[]; onRemove: (id: number) => void }) {
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      style={{
        position: 'fixed',
        top: 'max(20px, env(safe-area-inset-top))',
        right: 'max(20px, env(safe-area-inset-right))',
        zIndex: 9999,
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        pointerEvents: 'none',
        maxWidth: 'min(380px, calc(100vw - 40px))',
      }}
    >
      {toasts.map(t => (
        <ToastItem key={t.id} toast={t} onRemove={() => onRemove(t.id)} />
      ))}
    </div>
  );
}

function ToastItem({ toast, onRemove }: { toast: Toast; onRemove: () => void }) {
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const palette =
    toast.kind === 'success' ? { accent: 'rgb(74,222,128)', bg: 'rgba(34,64,44,0.92)',  border: 'rgba(74,222,128,0.45)', icon: '✓' }
  : toast.kind === 'error'   ? { accent: 'rgb(248,113,113)', bg: 'rgba(58,22,22,0.94)', border: 'rgba(248,113,113,0.50)', icon: '!' }
  :                            { accent: 'rgb(196,154,42)',  bg: 'rgba(34,28,12,0.92)', border: 'rgba(196,154,42,0.45)', icon: 'i' };

  return (
    <div
      role={toast.kind === 'error' ? 'alert' : 'status'}
      onClick={onRemove}
      style={{
        pointerEvents: 'auto',
        display: 'flex',
        alignItems: 'flex-start',
        gap: '12px',
        padding: '14px 16px 14px 14px',
        background: palette.bg,
        border: `1px solid ${palette.border}`,
        borderRadius: '12px',
        boxShadow: '0 16px 40px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.04)',
        backdropFilter: 'blur(24px) saturate(180%)',
        WebkitBackdropFilter: 'blur(24px) saturate(180%)',
        color: '#fff',
        cursor: 'pointer',
        transform: entered ? 'translateX(0) scale(1)' : 'translateX(32px) scale(0.96)',
        opacity: entered ? 1 : 0,
        transition: 'transform 360ms cubic-bezier(0.25,0.46,0.45,0.94), opacity 360ms ease',
        minWidth: 0,
      }}
    >
      <div style={{
        flexShrink: 0,
        width: '22px', height: '22px', borderRadius: '50%',
        background: `${palette.accent}22`,
        border: `1px solid ${palette.accent}`,
        color: palette.accent,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: '12px', fontWeight: 600, fontFamily: 'var(--font-josefin)',
        boxShadow: `0 0 12px ${palette.accent}55`,
      }}>
        {palette.icon}
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{
          fontSize: '13px', fontWeight: 500, fontFamily: 'var(--font-josefin)',
          letterSpacing: '0.02em', lineHeight: 1.35, color: '#fff',
          wordBreak: 'break-word',
        }}>
          {toast.message}
        </div>
        {toast.hint && (
          <div style={{
            marginTop: '3px', fontSize: '11.5px', fontWeight: 300, color: 'rgba(255,255,255,0.68)',
            fontFamily: 'var(--font-urbanist)', lineHeight: 1.4, wordBreak: 'break-word',
          }}>
            {toast.hint}
          </div>
        )}
      </div>
    </div>
  );
}

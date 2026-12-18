'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X, Sun, Moon, ChevronUp, LogOut } from 'lucide-react';
import Logo from './Logo';
import { useTheme } from '@/lib/themeContext';
import { useAuth } from '@/lib/authContext';

type NavLink = { href: string; label: string; admin?: boolean };

// Nav is a lean list of routes in active use. Retired routes (/booking,
// /rundown, /war-room, /lookup) still exist as pages accessible by
// direct URL, they just don't appear in the menu. Mobile drawer and desktop
// header render this same list — no divergence between the two.
const NAV_LINKS: NavLink[] = [
  { href: '/events',         label: 'Events'        },
  { href: '/receipts',       label: 'Receipts'      },
  { href: '/payroll',        label: 'Payroll'       },
  { href: '/schedule',       label: 'Schedule'      },
  { href: '/inventory',      label: 'Inventory'     },
  { href: '/products',       label: 'Products'      },
  { href: '/incidents',      label: 'History'       },
  { href: '/team',           label: 'Team'          },
  { href: '/settings',       label: 'Settings'      },
  { href: '/admin/payroll',  label: 'Payroll Admin' },
];

export default function GlobalNav() {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const { signOut, isAdmin, user } = useAuth();
  const visibleLinks = NAV_LINKS.filter((l) => !l.admin || isAdmin);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  function isActive(href: string) {
    return pathname === href || pathname.startsWith(href + '/');
  }

  const isLight = theme === 'light';

  // Close mobile nav on Escape key
  useEffect(() => {
    if (!mobileOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [mobileOpen]);

  // Focus trap for mobile drawer
  useEffect(() => {
    if (!mobileOpen || !drawerRef.current) return;
    const drawer = drawerRef.current;
    const focusable = drawer.querySelectorAll<HTMLElement>('a, button');
    if (focusable.length > 0) focusable[0].focus();

    const trapFocus = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', trapFocus);
    return () => window.removeEventListener('keydown', trapFocus);
  }, [mobileOpen]);

  // Close mobile nav on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  // Back-to-top scroll listener
  useEffect(() => {
    const handleScroll = () => setShowBackToTop(window.scrollY > 400);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <>
      <header
        className={`z-30 nav-header ${pathname === '/' ? 'fixed top-0 left-0 right-0' : 'sticky top-0'}`}
        data-transparent={pathname === '/' || undefined}
        style={{
          // Landing page uses an ultra-glass fixed nav — hero video bleeds
          // under it and it never leaves the top. Every other page keeps the
          // solid sticky --nav-bg for legibility over app surfaces.
          background: pathname === '/' ? 'linear-gradient(to bottom, rgba(0,0,0,0.42) 0%, rgba(0,0,0,0.25) 55%, rgba(0,0,0,0.10) 85%, transparent 100%)' : 'var(--nav-bg)',
          borderBottom: pathname === '/' ? 'none' : '1px solid var(--nav-border)',
          backdropFilter: 'blur(24px) saturate(180%)',
          WebkitBackdropFilter: 'blur(24px) saturate(180%)',
          // Fixed landing nav bypasses body's env(safe-area-inset-top) padding,
          // which put the logo directly under the iOS status bar (time/wifi/
          // battery). Push it down by the notch/status-bar height ourselves.
          paddingTop: pathname === '/' ? 'env(safe-area-inset-top)' : undefined,
        }}
      >
        {/* Top hairline accent — hidden on landing so the nav truly blends */}
        {pathname !== '/' && (
          <div aria-hidden style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '1px', background: 'linear-gradient(90deg, transparent, var(--accent-border-mid) 50%, transparent)', pointerEvents: 'none' }} />
        )}
        <div className="flex items-center justify-between px-5 py-3.5">
          {/* Logo */}
          <Link href="/" className="flex-shrink-0" aria-label="Demo Event Ops home">
            <Logo size="sm" asLink={false} />
          </Link>

          {/* Desktop nav */}
          <nav className="hidden lg:flex items-center justify-center gap-1 overflow-x-auto flex-1 mx-6" aria-label="Main navigation" style={{ scrollbarWidth: 'none' }}>
            {visibleLinks.map(link => {
              const active = isActive(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className="nav-link"
                  data-active={active || undefined}
                  aria-current={active ? 'page' : undefined}
                  style={{
                    position: 'relative',
                    padding: '8px 12px',
                    fontFamily: 'var(--font-josefin)',
                    fontSize: '11px',
                    letterSpacing: '0.14em',
                    textTransform: 'uppercase',
                    fontWeight: 400,
                    whiteSpace: 'nowrap',
                    color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                    borderRadius: '8px',
                    transition: 'color 320ms cubic-bezier(0.25,0.46,0.45,0.94)',
                  }}
                >
                  {active && (
                    <span aria-hidden style={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: '8px',
                      background: 'linear-gradient(180deg, var(--accent-bg-strong), var(--accent-bg-subtle))',
                      border: '1px solid rgba(var(--accent-rgb),0.22)',
                      boxShadow: 'inset 0 1px 0 var(--surface-highlight-top), 0 0 18px rgba(var(--accent-rgb),0.10)',
                      zIndex: -1,
                    }} />
                  )}
                  {active && (
                    <span aria-hidden style={{
                      position: 'absolute',
                      bottom: '-12px',
                      left: '50%',
                      transform: 'translateX(-50%)',
                      width: '24px',
                      height: '2px',
                      borderRadius: '2px',
                      background: 'linear-gradient(90deg, transparent, var(--accent), transparent)',
                      filter: 'blur(0.4px)',
                    }} />
                  )}
                  {link.label}
                </Link>
              );
            })}
          </nav>

          {/* Right actions */}
          <div className="flex items-center gap-2.5 flex-shrink-0">
            {/* Theme toggle */}
            <button
              onClick={toggleTheme}
              className="flex items-center justify-center nav-action theme-toggle"
              style={{ width: '44px', height: '44px', color: 'var(--text-muted)', border: '1px solid var(--border)', borderRadius: '10px', background: 'var(--surface)', transition: 'all 320ms cubic-bezier(0.25,0.46,0.45,0.94)' }}
              aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
            >
              <span style={{ display: 'inline-flex', transition: 'transform 480ms cubic-bezier(0.25,0.46,0.45,0.94)' }}>
                {isLight ? <Moon size={16} strokeWidth={1.5} /> : <Sun size={16} strokeWidth={1.5} />}
              </span>
            </button>

            {/* Sign out (desktop only) */}
            <button
              onClick={signOut}
              className="hidden lg:flex items-center justify-center nav-action"
              style={{ width: '44px', height: '44px', color: 'var(--text-muted)', border: '1px solid var(--border)', borderRadius: '10px', background: 'var(--surface)', transition: 'all 280ms cubic-bezier(0.25,0.46,0.45,0.94)' }}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut size={16} strokeWidth={1.5} />
            </button>

            <button
              ref={menuButtonRef}
              onClick={() => setMobileOpen(v => !v)}
              className="lg:hidden flex items-center justify-center nav-action"
              style={{ width: '44px', height: '44px', color: 'var(--text-muted)', border: '1px solid var(--border)', borderRadius: '10px', background: 'var(--surface)', transition: 'all 280ms cubic-bezier(0.25,0.46,0.45,0.94)' }}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-drawer"
            >
              {mobileOpen ? <X size={18} strokeWidth={1.5} /> : <Menu size={18} strokeWidth={1.5} />}
            </button>
          </div>
        </div>

        {/* Mobile nav drawer */}
        {mobileOpen && (
          <nav
            id="mobile-nav-drawer"
            ref={drawerRef}
            className="lg:hidden px-5 pb-6 pt-2 slide-down"
            style={{ borderTop: '1px solid var(--border-subtle)' }}
            aria-label="Mobile navigation"
            role="navigation"
          >
            {visibleLinks.map((link) => {
              const active = isActive(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  className="block text-[12px] tracking-[0.18em] uppercase font-normal flex items-center justify-between"
                  style={{
                    fontFamily: 'var(--font-josefin)',
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    borderBottom: '1px solid var(--border-subtle)',
                    transition: 'color 280ms ease, padding-left 320ms cubic-bezier(0.25,0.46,0.45,0.94)',
                    padding: '16px 0',
                    minHeight: '48px',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {active && <span style={{ width: '4px', height: '14px', borderRadius: '2px', background: 'var(--accent)' }} />}
                    {link.label}
                  </span>
                </Link>
              );
            })}
            <button
              onClick={() => { setMobileOpen(false); signOut(); }}
              className="text-[12px] tracking-[0.18em] uppercase font-normal flex items-center gap-3 w-full text-left"
              style={{
                fontFamily: 'var(--font-josefin)',
                color: 'var(--text-secondary)',
                padding: '16px 0',
                minHeight: '48px',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              <LogOut size={14} strokeWidth={1.5} />
              Sign out
            </button>
          </nav>
        )}
      </header>

      {/* Back-to-top button */}
      <button
        className={`back-to-top ${showBackToTop ? 'visible' : ''}`}
        onClick={scrollToTop}
        aria-label="Scroll to top"
        tabIndex={showBackToTop ? 0 : -1}
      >
        <ChevronUp size={18} strokeWidth={1.5} />
      </button>
    </>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { Grid3x3, Columns3 } from 'lucide-react';
import GlobalNav from '@/components/GlobalNav';
import MasterPrepBoard from '@/components/MasterPrepBoard';
import EventGridBoard from '@/components/EventGridBoard';

const VIEW_KEY = 'master-board-view';

export default function MasterPrepPage() {
  // Default to the new whiteboard-style grid; persist preference per device.
  const [view, setView] = useState<'grid' | 'columns'>('grid');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      if (saved === 'columns' || saved === 'grid') setView(saved);
    } catch { /* ignore */ }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(VIEW_KEY, view); } catch { /* ignore */ }
  }, [view, ready]);

  return (
    <div className="min-h-screen page-enter" style={{ background: 'var(--bg)' }}>
      <GlobalNav />

      {/* Page heading */}
      <div style={{ padding: '32px 24px 12px' }}>
        <div
          style={{
            fontSize: 11,
            letterSpacing: '0.28em',
            textTransform: 'uppercase',
            color: 'var(--text-muted)',
            fontFamily: 'var(--font-josefin)',
            marginBottom: 10,
          }}
        >
          Production Board
        </div>
        <div style={{ display: 'flex', alignItems: 'end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <h1
              style={{
                fontFamily: 'var(--font-josefin)',
                fontWeight: 100,
                fontSize: 42,
                letterSpacing: '0.01em',
                color: 'var(--text-primary)',
                lineHeight: 1.1,
                margin: 0,
              }}
            >
              Master Prep Board
            </h1>
            <p
              style={{
                marginTop: 10,
                fontSize: 13,
                fontWeight: 300,
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-urbanist)',
                letterSpacing: '0.01em',
                maxWidth: 620,
              }}
            >
              {view === 'grid'
                ? 'Every event side by side. Tap a magnet to move it between stages or events.'
                : 'Prep every event for a single weekend from one screen. Click any case to move it.'}
            </p>
          </div>

          {/* View toggle */}
          <div style={{ display: 'inline-flex', gap: 4, padding: 4, background: 'var(--surface-elevated)', borderRadius: 10, border: '1px solid var(--border)' }}>
            <button
              onClick={() => setView('grid')}
              aria-pressed={view === 'grid'}
              style={toggleBtn(view === 'grid')}
              title="Whiteboard grid"
            >
              <Grid3x3 size={13} />
              <span>Grid</span>
            </button>
            <button
              onClick={() => setView('columns')}
              aria-pressed={view === 'columns'}
              style={toggleBtn(view === 'columns')}
              title="Classic columns"
            >
              <Columns3 size={13} />
              <span>Classic</span>
            </button>
          </div>
        </div>
      </div>

      {view === 'grid' ? <EventGridBoard /> : <MasterPrepBoard />}
    </div>
  );
}

function toggleBtn(active: boolean): React.CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '8px 12px',
    borderRadius: 7,
    background: active ? 'var(--surface)' : 'transparent',
    border: active ? '1px solid var(--border)' : '1px solid transparent',
    color: active ? 'var(--text-primary)' : 'var(--text-muted)',
    fontFamily: 'var(--font-josefin)',
    fontSize: 10,
    letterSpacing: '0.18em',
    textTransform: 'uppercase',
    cursor: 'pointer',
    minHeight: 34,
  };
}

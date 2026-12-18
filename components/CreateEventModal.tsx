'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Event, Shop, SHOPS } from '@/lib/types';
import TeamSelect from './TeamSelect';
import { notifySuccess, notifyError } from '@/lib/toastContext';
import { DRIVERS } from '@/lib/team';

interface CreateEventModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (event: Event) => void;
}

export default function CreateEventModal({ isOpen, onClose, onCreated }: CreateEventModalProps) {
  // Esc key closes the modal
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const [name, setName] = useState('');
  const [shop, setShop] = useState<Shop>('Orlando');
  const [location, setLocation] = useState('');
  const [loadByDate, setLoadByDate] = useState('');
  const [eventStartDate, setEventStartDate] = useState('');
  const [eventEndDate, setEventEndDate] = useState('');
  const [notes, setNotes] = useState('');
  const [teamMembers, setTeamMembers] = useState<string[]>([]);
  const [dropoffTime, setDropoffTime] = useState('');
  const [dropoffDriver, setDropoffDriver] = useState('');
  const [pickupTime, setPickupTime] = useState('');
  const [pickupDriver, setPickupDriver] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  function reset() {
    setName(''); setShop('Orlando'); setLocation(''); setLoadByDate('');
    setEventStartDate(''); setEventEndDate(''); setNotes(''); setTeamMembers([]);
    setDropoffTime(''); setDropoffDriver(''); setPickupTime(''); setPickupDriver('');
    setError('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { setError('Event name is required.'); return; }
    setIsSubmitting(true); setError('');
    try {
      const { data, error: dbError } = await supabase.from('events').insert({
        name: name.trim(),
        primary_shop: shop,
        location: location.trim() || null,
        load_by_date: loadByDate || null,
        event_start_date: eventStartDate || null,
        event_end_date: eventEndDate || null,
        notes: notes.trim() || null,
        team_members: teamMembers,
        dropoff_time: dropoffTime || null,
        dropoff_driver: dropoffDriver.trim() || null,
        pickup_time: pickupTime || null,
        pickup_driver: pickupDriver.trim() || null,
        last_updated_by: 'Guest User',
        last_updated_at: new Date().toISOString(),
      }).select().single();
      if (dbError) throw dbError;
      onCreated(data as Event);
      notifySuccess('Event created', name.trim());
      reset(); onClose();
    } catch (err) {
      console.error(err);
      setError('Failed to create event.');
      notifyError('Could not create event', err instanceof Error ? err.message : 'Please try again');
    } finally { setIsSubmitting(false); }
  }

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '11px',
    letterSpacing: '0.28em',
    textTransform: 'uppercase',
    fontWeight: 500,
    color: 'var(--text-muted)',
    fontFamily: 'var(--font-josefin)',
    marginBottom: '12px',
  };
  const subLabelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '9px',
    letterSpacing: '0.22em',
    textTransform: 'uppercase',
    fontWeight: 500,
    color: 'var(--text-dim)',
    fontFamily: 'var(--font-josefin)',
    marginBottom: '10px',
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            className="fixed inset-0 z-40"
            style={{ background: 'rgba(4,6,8,0.78)', backdropFilter: 'blur(24px) saturate(180%)', WebkitBackdropFilter: 'blur(24px) saturate(180%)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.24 }}
            onClick={onClose}
          />
          <motion.div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" style={{ pointerEvents: 'none' }}>
            <motion.div
              className="w-full sm:max-w-md overflow-y-auto"
              style={{
                pointerEvents: 'auto',
                background: 'linear-gradient(180deg, var(--surface-elevated) 0%, var(--surface) 100%)',
                border: '1px solid var(--border)',
                borderBottomLeftRadius: 0,
                borderBottomRightRadius: 0,
                borderTopLeftRadius: '22px',
                borderTopRightRadius: '22px',
                maxHeight: '94vh',
                boxShadow: '0 -24px 80px rgba(0,0,0,0.65), 0 0 0 1px var(--accent-bg-subtle), inset 0 1px 0 var(--surface-highlight-top)',
                paddingBottom: 'max(20px, env(safe-area-inset-bottom))',
              }}
              initial={{ y: '100%', opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: '100%', opacity: 0 }}
              transition={{ type: 'spring', damping: 34, stiffness: 280 }}
            >
              {/* Top accent hairline */}
              <div aria-hidden style={{
                position: 'sticky', top: 0, height: '1px',
                background: 'linear-gradient(90deg, transparent, rgba(var(--accent-rgb),0.35) 50%, transparent)',
                pointerEvents: 'none', zIndex: 2,
              }} />
              {/* Drag handle */}
              <div className="flex justify-center pt-3 pb-1">
                <div style={{ width: '40px', height: '4px', borderRadius: '999px', background: 'var(--border-strong)' }} />
              </div>

              {/* Header */}
              <div className="flex items-start justify-between gap-4 px-7 pt-5 pb-6">
                <div style={{ minWidth: 0 }}>
                  <div className="section-overline" style={{ marginBottom: '8px' }}>
                    Event Ops
                  </div>
                  <h2 style={{
                    fontSize: '26px',
                    fontWeight: 200,
                    letterSpacing: '0.02em',
                    color: 'var(--text-primary)',
                    fontFamily: 'var(--font-josefin)',
                    lineHeight: 1.1,
                  }}>
                    New Event
                  </h2>
                </div>
                <button
                  onClick={onClose}
                  aria-label="Close"
                  className="nav-action flex-shrink-0"
                  style={{
                    width: '36px', height: '36px',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    border: '1px solid var(--border)', borderRadius: '10px',
                    color: 'var(--text-secondary)', background: 'var(--surface)',
                    transition: 'all 280ms cubic-bezier(0.25,0.46,0.45,0.94)',
                  }}
                >
                  <X size={15} strokeWidth={1.5} />
                </button>
              </div>

              {/* Gradient divider */}
              <div aria-hidden className="mx-7" style={{ height: '1px', background: 'linear-gradient(90deg, transparent, var(--border) 20%, var(--border) 80%, transparent)' }} />

              <form onSubmit={handleSubmit} className="px-7 pt-7 pb-8 space-y-7">
                {/* Event Name */}
                <div>
                  <label style={labelStyle}>Event Name *</label>
                  <input
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="The Martinez Wedding"
                    className="field-line"
                    autoFocus
                  />
                </div>

                {/* Location */}
                <div>
                  <label style={labelStyle}>Location</label>
                  <input
                    value={location}
                    onChange={e => setLocation(e.target.value)}
                    placeholder="Venue or address"
                    className="field-line"
                  />
                </div>

                {/* Shop */}
                <div>
                  <label style={labelStyle}>Shop</label>
                  <div className="flex gap-2">
                    {SHOPS.map(s => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setShop(s)}
                        className="field-pill"
                        data-active={shop === s}
                        style={{ flex: 1, justifyContent: 'center' }}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Event dates */}
                <div>
                  <label style={labelStyle}>Event Dates</label>
                  <div className="grid grid-cols-2 gap-5">
                    <div>
                      <div style={subLabelStyle}>Start</div>
                      <input
                        type="date"
                        value={eventStartDate}
                        onChange={e => setEventStartDate(e.target.value)}
                        className="field-line"
                        style={{ colorScheme: 'light dark' }}
                      />
                    </div>
                    <div>
                      <div style={subLabelStyle}>End</div>
                      <input
                        type="date"
                        value={eventEndDate}
                        onChange={e => setEventEndDate(e.target.value)}
                        className="field-line"
                        style={{ colorScheme: 'light dark' }}
                      />
                    </div>
                  </div>
                </div>

                {/* Load by date */}
                <div>
                  <label style={labelStyle}>Load by Date</label>
                  <input
                    type="date"
                    value={loadByDate}
                    onChange={e => setLoadByDate(e.target.value)}
                    className="field-line"
                    style={{ colorScheme: 'light dark' }}
                  />
                </div>

                {/* Transport — Drop-off */}
                <div>
                  <label style={labelStyle}>Drop-off</label>
                  <div className="grid grid-cols-2 gap-5">
                    <div>
                      <div style={subLabelStyle}>Time</div>
                      <input
                        type="datetime-local"
                        value={dropoffTime}
                        onChange={e => setDropoffTime(e.target.value)}
                        className="field-line"
                        style={{ colorScheme: 'light dark' }}
                      />
                    </div>
                    <div>
                      <div style={subLabelStyle}>Driver</div>
                      <select
                        value={dropoffDriver}
                        onChange={e => setDropoffDriver(e.target.value)}
                        className="field-line"
                        style={{ cursor: 'pointer', appearance: 'none', WebkitAppearance: 'none', backgroundImage: 'linear-gradient(45deg, transparent 50%, var(--text-dim) 50%), linear-gradient(135deg, var(--text-dim) 50%, transparent 50%)', backgroundPosition: 'calc(100% - 14px) 14px, calc(100% - 9px) 14px', backgroundSize: '5px 5px, 5px 5px', backgroundRepeat: 'no-repeat', paddingRight: '22px' }}
                      >
                        <option value="">Select…</option>
                        {DRIVERS.map(d => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Transport — Pick-up */}
                <div>
                  <label style={labelStyle}>Pick-up</label>
                  <div className="grid grid-cols-2 gap-5">
                    <div>
                      <div style={subLabelStyle}>Time</div>
                      <input
                        type="datetime-local"
                        value={pickupTime}
                        onChange={e => setPickupTime(e.target.value)}
                        className="field-line"
                        style={{ colorScheme: 'light dark' }}
                      />
                    </div>
                    <div>
                      <div style={subLabelStyle}>Driver</div>
                      <select
                        value={pickupDriver}
                        onChange={e => setPickupDriver(e.target.value)}
                        className="field-line"
                        style={{ cursor: 'pointer', appearance: 'none', WebkitAppearance: 'none', backgroundImage: 'linear-gradient(45deg, transparent 50%, var(--text-dim) 50%), linear-gradient(135deg, var(--text-dim) 50%, transparent 50%)', backgroundPosition: 'calc(100% - 14px) 14px, calc(100% - 9px) 14px', backgroundSize: '5px 5px, 5px 5px', backgroundRepeat: 'no-repeat', paddingRight: '22px' }}
                      >
                        <option value="">Select…</option>
                        {DRIVERS.map(d => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <label style={labelStyle}>Notes</label>
                  <textarea
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                    rows={2}
                    placeholder="Any notes…"
                    className="field-line w-full resize-none"
                  />
                </div>

                {/* Team */}
                <div>
                  <label style={labelStyle}>Team</label>
                  <TeamSelect selected={teamMembers} onChange={setTeamMembers} openUp />
                </div>

                {error && (
                  <div style={{
                    padding: '10px 14px',
                    fontSize: '12px',
                    fontFamily: 'var(--font-urbanist)',
                    color: 'rgb(248,113,113)',
                    background: 'rgba(248,113,113,0.06)',
                    border: '1px solid rgba(248,113,113,0.28)',
                    borderRadius: '10px',
                  }}>
                    {error}
                  </div>
                )}

                {/* Submit */}
                <div className="pt-3">
                  <button
                    type="submit"
                    disabled={isSubmitting || !name.trim()}
                    className="btn-accent"
                    style={{
                      width: '100%',
                      padding: '16px 28px',
                      justifyContent: 'center',
                      opacity: (isSubmitting || !name.trim()) ? 0.5 : 1,
                      cursor: (isSubmitting || !name.trim()) ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {isSubmitting && <Loader2 size={12} className="animate-spin" />}
                    {isSubmitting ? 'Creating…' : 'Create Event'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

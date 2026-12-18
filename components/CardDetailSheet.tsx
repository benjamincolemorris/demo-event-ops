'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
// framer-motion removed — iOS Safari crashes from JS-animated springs on mount
import { X, Plus, Trash2, ChevronRight, Loader2, ZoomIn, CheckSquare, Square, AlertTriangle } from 'lucide-react';
import { DisplayCard, Stage, STAGES, STAGE_META } from '@/lib/types';
import { getCaseColor, STAGE_COLORS, displayType } from '@/lib/caseColors';
import { supabase } from '@/lib/supabase';
import { TOOLS_CHECKLIST, ALL_CHECKLIST_ITEMS, TOTAL_ITEMS } from '@/lib/toolsChecklist';
import { useToast } from '@/lib/toastContext';
import { APPROVERS } from '@/lib/team';

interface CardDetailSheetProps {
  card: DisplayCard | null;
  eventId: string;
  isOpen: boolean;
  onClose: () => void;
  onCardUpdated: (updates: Partial<DisplayCard> & { eventCardId: string }) => void;
  onCardMoved: (card: DisplayCard, newStage: Stage | null) => void;
}

export default function CardDetailSheet({
  card, eventId, isOpen, onClose, onCardUpdated, onCardMoved,
}: CardDetailSheetProps) {
  const notify = useToast();
  const [notes, setNotes] = useState('');
  const [approvedBy, setApprovedBy] = useState('');
  // Refs mirror state so async save callbacks always read the latest value
  // (avoids stale-closure overwrites from debounced auto-save timers).
  const notesRef = useRef('');
  const approvedByRef = useRef('');
  const dualBeamCoverColorRef = useRef('');
  const checklistStateRef = useRef<Record<string, boolean>>({});
  const serialNumbersRef = useRef<{ label: string; serial: string }[]>([]);
  const [images, setImages] = useState<{ id: string; url: string; storage_path: string }[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  const [saveTimeout, setSaveTimeout] = useState<NodeJS.Timeout | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  // Tools checklist
  const [checklistState, setChecklistState] = useState<Record<string, boolean>>({});
  const [checklistPacked, setChecklistPacked] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [isSavingChecklist, _setIsSavingChecklist] = useState(false);
  const [isPackingAll, setIsPackingAll] = useState(false);
  // Warning when moving tools card with incomplete checklist
  const [pendingMove, setPendingMove] = useState<Stage | null | undefined>(undefined);
  // Serial numbers (Pixel Brick and AX5 only)
  const [serialNumbers, setSerialNumbers] = useState<{ label: string; serial: string }[]>([]);
  // Dual beam cover color
  const [dualBeamCoverColor, setDualBeamCoverColor] = useState('');
  const checklistSaveRef = useRef<NodeJS.Timeout | null>(null);
  const dualBeamSaveRef = useRef<NodeJS.Timeout | null>(null);
  const serialsSaveRef = useRef<NodeJS.Timeout | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Photo delete state — MUST be declared before any early return in this
  // component (see CLAUDE.md "Rules of Hooks (CardDetailSheet)" note).
  const [deletingImageId, setDeletingImageId] = useState<string | null>(null);
  const [confirmingImageId, setConfirmingImageId] = useState<string | null>(null);
  const confirmTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (card) {
      const n = card.notes ?? '';
      const a = card.approved_by ?? '';
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const d = (card as any).dual_beam_cover_color ?? '';
      setNotes(n);
      setApprovedBy(a);
      setDualBeamCoverColor(d);
      notesRef.current = n;
      approvedByRef.current = a;
      dualBeamCoverColorRef.current = d;
      setImages(card.images ?? []);
      const cl = card.checklist_state ?? {};
      setChecklistState(cl);
      checklistStateRef.current = cl;
      setChecklistPacked(card.checklist_packed ?? false);
      setPendingMove(undefined);
    }
  }, [card]);

  // Load serial numbers for Pixel Brick and AX5 cases
  useEffect(() => {
    if (!card || card.isCustom || !card.inventoryCaseId || (card.type !== 'Pixel Brick' && card.type !== 'AX5')) {
      setSerialNumbers([]);
      return;
    }
    const caseId = card.inventoryCaseId;
    async function loadSerials() {
      try {
        const { data } = await supabase.from('inventory_cases').select('serial_numbers').eq('id', caseId).single();
        const sn = (data?.serial_numbers as { label: string; serial: string }[] | null) ?? [];
        const initial = sn.length > 0 ? sn : [{ label: '', serial: '' }];
        setSerialNumbers(initial);
        serialNumbersRef.current = initial;
      } catch {
        setSerialNumbers([{ label: '', serial: '' }]);
        serialNumbersRef.current = [{ label: '', serial: '' }];
      }
    }
    loadSerials();
  }, [card]);

  // ALL hooks must be called before any early return (Rules of Hooks).
  // Reads from refs so scheduled writes after the sheet closes still flush
  // the latest checklist value (fixes stale-closure overwrites).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const saveChecklistState = useCallback(async () => {
    if (!card) return;
    const state = checklistStateRef.current;
    try {
      const ecId = await ensureEventCard();
      const { error } = await supabase.from('event_cards').update({ checklist_state: state }).eq('id', ecId);
      if (error) throw error;
      onCardUpdated({ eventCardId: ecId, displayId: card!.displayId, checklist_state: state });
    } catch (err) {
      console.error(err);
      notify.error('Could not save checklist', err instanceof Error ? err.message : 'Please try again');
    }
  }, [card]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!card) return null;
  const color = getCaseColor(card.type, card.customColor);

  async function ensureEventCard(): Promise<string> {
    if (card!.eventCardId) return card!.eventCardId;
    const insertData: Record<string, unknown> = { event_id: eventId, is_custom: card!.isCustom };
    if (!card!.isCustom) insertData.inventory_case_id = card!.inventoryCaseId;
    else { insertData.custom_name = card!.displayName; insertData.custom_color = card!.customColor; }
    const { data, error } = await supabase.from('event_cards').insert(insertData).select('id').single();
    if (error) throw error;
    return data.id;
  }

  async function saveSerialNumbers() {
    if (!card?.inventoryCaseId) return;
    const sn = serialNumbersRef.current;
    try {
      const { error } = await supabase.from('inventory_cases').update({ serial_numbers: sn }).eq('id', card.inventoryCaseId);
      if (error) throw error;
    } catch (err) {
      console.error(err);
      notify.error('Could not save serials', err instanceof Error ? err.message : 'Please try again');
    }
  }
  function updateSerials(next: { label: string; serial: string }[]) {
    setSerialNumbers(next);
    serialNumbersRef.current = next;
    if (serialsSaveRef.current) clearTimeout(serialsSaveRef.current);
    serialsSaveRef.current = setTimeout(() => saveSerialNumbers(), 600);
  }

  async function saveDetails() {
    if (!card) return;
    const n = notesRef.current;
    const a = approvedByRef.current;
    // prepped_by was removed from the UI — only notes + approved_by now
    const prevN = card.notes ?? '';
    const prevA = card.approved_by ?? '';
    if (n === prevN && a === prevA) return;
    setIsSaving(true);
    try {
      const ecId = await ensureEventCard();
      await supabase.from('event_cards').update({ notes: n, approved_by: a }).eq('id', ecId);
      onCardUpdated({ eventCardId: ecId, displayId: card!.displayId, notes: n, approved_by: a });
    } catch (err) {
      console.error(err);
      notify.error('Could not save', err instanceof Error ? err.message : 'Please try again');
    }
    finally { setIsSaving(false); }
  }

  async function saveDualBeamColor() {
    if (!card || card.type !== 'Dual Beam') return;
    const c = dualBeamCoverColorRef.current;
    try {
      const ecId = await ensureEventCard();
      await supabase.from('event_cards').update({ dual_beam_cover_color: c || null }).eq('id', ecId);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onCardUpdated({ eventCardId: ecId, dual_beam_cover_color: c } as any);
    } catch (err) { console.error(err); }
  }

  function handleDualBeamChange(val: string) {
    setDualBeamCoverColor(val);
    dualBeamCoverColorRef.current = val;
    if (dualBeamSaveRef.current) clearTimeout(dualBeamSaveRef.current);
    dualBeamSaveRef.current = setTimeout(() => { saveDualBeamColor(); }, 500);
  }

  function scheduleAutoSave() {
    if (saveTimeout) clearTimeout(saveTimeout);
    setSaveTimeout(setTimeout(() => saveDetails(), 1200));
  }

  // Flush any pending saves and close. Used by the X button + backdrop click.
  function flushAndClose() {
    if (saveTimeout) { clearTimeout(saveTimeout); setSaveTimeout(null); }
    if (dualBeamSaveRef.current) { clearTimeout(dualBeamSaveRef.current); dualBeamSaveRef.current = null; }
    if (checklistSaveRef.current) { clearTimeout(checklistSaveRef.current); checklistSaveRef.current = null; }
    if (serialsSaveRef.current) { clearTimeout(serialsSaveRef.current); serialsSaveRef.current = null; }
    // Fire-and-forget — these read the latest values from refs so they always
    // persist whatever the user had typed/toggled immediately before closing.
    saveDetails();
    if (card?.type === 'Dual Beam') saveDualBeamColor();
    // Flush any pending checklist changes for Tools cards.
    if (card?.type === 'Tools') saveChecklistState();
    // Flush pending serial numbers for Pixel Brick / AX5 cases.
    if (card?.type === 'Pixel Brick' || card?.type === 'AX5') saveSerialNumbers();
    onClose();
  }

  async function handleMove(newStage: Stage | null) {
    if (!card || isMoving) return;
    // Tools card: warn if moving to prepped/loaded without completing checklist
    if (
      card.type === 'Tools' &&
      (newStage === 'prepped' || newStage === 'loaded') &&
      !checklistPacked
    ) {
      setPendingMove(newStage);
      return;
    }
    await executeMove(newStage, false);
  }

  async function executeMove(newStage: Stage | null, withWarning: boolean) {
    if (!card || isMoving) return;
    // Optimistic: close sheet + update parent immediately, then persist.
    // The previous stage is captured so we can revert on failure.
    const prevStage: Stage | null = card.stage ?? null;
    setIsMoving(true);
    setPendingMove(undefined);
    onCardMoved(
      { ...card, has_tools_warning: withWarning || card.has_tools_warning },
      newStage
    );
    onClose();
    try {
      const ecId = await ensureEventCard();
      const updates: Record<string, unknown> = {
        stage: newStage ?? null,
        notes: notesRef.current,
        approved_by: approvedByRef.current,
      };
      if (withWarning) updates.has_tools_warning = true;
      await supabase.from('event_cards').update(updates).eq('id', ecId);
      // Re-sync eventCardId in case this was the first persistence.
      onCardMoved({ ...card, eventCardId: ecId, has_tools_warning: withWarning || card.has_tools_warning }, newStage);
      const toLabel = newStage ? STAGE_META[newStage].label : 'Inventory Pool';
      const name = card.isCustom ? card.displayName : `${card.type} ${card.letter}`;
      notify.success(`Moved to ${toLabel}`, name);
    } catch (err) {
      console.error(err);
      // Revert the optimistic move
      onCardMoved({ ...card }, prevStage);
      notify.error('Failed to move card', err instanceof Error ? err.message : 'Please try again');
    }
    finally { setIsMoving(false); }
  }

  function toggleChecklistItem(itemId: string) {
    // Read from the ref so rapid successive clicks don't race a stale closure.
    const next = { ...checklistStateRef.current, [itemId]: !checklistStateRef.current[itemId] };
    setChecklistState(next);
    checklistStateRef.current = next;
    // Debounce — saveChecklistState reads from the ref, not a passed arg.
    if (checklistSaveRef.current) clearTimeout(checklistSaveRef.current);
    checklistSaveRef.current = setTimeout(() => { saveChecklistState(); }, 600);
  }

  async function handlePackAll() {
    const allChecked = ALL_CHECKLIST_ITEMS.every(item => checklistStateRef.current[item.id]);
    if (!allChecked) return;
    setIsPackingAll(true);
    try {
      const ecId = await ensureEventCard();
      const { error } = await supabase.from('event_cards').update({ checklist_packed: true, has_tools_warning: false }).eq('id', ecId);
      if (error) throw error;
      setChecklistPacked(true);
      onCardUpdated({ eventCardId: ecId, displayId: card!.displayId, checklist_packed: true, has_tools_warning: false });
      notify.success('All tools packed', 'Ready to move');
    } catch (err) {
      console.error(err);
      notify.error('Could not pack checklist', err instanceof Error ? err.message : 'Please try again');
    }
    finally { setIsPackingAll(false); }
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setIsUploading(true);
    try {
      const ecId = await ensureEventCard();
      const uploaded: typeof images = [];
      for (const file of Array.from(files)) {
        const ext = file.name.split('.').pop();
        const path = `events/${eventId}/${ecId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const { error: upErr } = await supabase.storage.from('card-images').upload(path, file);
        if (upErr) { console.error(upErr); continue; }
        const { data: urlData } = supabase.storage.from('card-images').getPublicUrl(path);
        const { data: imgData, error: insErr } = await supabase.from('event_card_images').insert({ event_card_id: ecId, url: urlData.publicUrl, storage_path: path }).select().single();
        if (insErr) { console.error(insErr); continue; }
        uploaded.push({ id: imgData.id, url: imgData.url, storage_path: imgData.storage_path });
      }
      const newImages = [...images, ...uploaded];
      setImages(newImages);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onCardUpdated({ eventCardId: ecId, displayId: card!.displayId, images: newImages as any });
    } catch (err) { console.error(err); }
    finally { setIsUploading(false); if (fileInputRef.current) fileInputRef.current.value = ''; }
  }

  async function handleRemoveImage(imageId: string, storagePath: string) {
    if (deletingImageId) return;
    setDeletingImageId(imageId);
    // Optimistic: drop from UI immediately
    const prev = images;
    const newImages = images.filter(img => img.id !== imageId);
    setImages(newImages);
    try {
      // Delete DB row first — storage can fail silently but the record matters
      const { error: dbErr } = await supabase.from('event_card_images').delete().eq('id', imageId);
      if (dbErr) throw dbErr;
      // Then delete the storage object (best-effort — orphaned files are harmless)
      await supabase.storage.from('card-images').remove([storagePath]).catch(() => {});
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (card!.eventCardId) onCardUpdated({ eventCardId: card!.eventCardId, displayId: card!.displayId, images: newImages as any });
      notify.success('Photo deleted');
    } catch (err) {
      console.error(err);
      setImages(prev); // revert
      notify.error('Could not delete photo', err instanceof Error ? err.message : 'Please try again');
    } finally {
      setDeletingImageId(null);
      setConfirmingImageId(null);
    }
  }

  // Two-tap confirm so you can't accidentally delete a photo with a stray
  // tap on mobile. First tap arms the button, second tap actually deletes.
  // Auto-disarms after 2.5 seconds.
  function requestImageDelete(imageId: string, storagePath: string) {
    if (confirmingImageId === imageId) {
      if (confirmTimeoutRef.current) {
        clearTimeout(confirmTimeoutRef.current);
        confirmTimeoutRef.current = null;
      }
      handleRemoveImage(imageId, storagePath);
      return;
    }
    setConfirmingImageId(imageId);
    if (confirmTimeoutRef.current) clearTimeout(confirmTimeoutRef.current);
    confirmTimeoutRef.current = setTimeout(() => {
      setConfirmingImageId(null);
    }, 2500);
  }

  const moveTargets: { label: string; stage: Stage | null; accent: string }[] = [
    ...STAGES.filter(s => s !== card.stage).map(s => ({
      label: STAGE_META[s].label,
      stage: s as Stage,
      accent: STAGE_COLORS[s].accent,
    })),
    ...(card.stage ? [{ label: 'Inventory Pool', stage: null as null, accent: 'var(--text-muted)' }] : []),
  ];

  const inputStyle = {
    background: 'transparent',
    border: 'none',
    borderBottom: '1px solid var(--border)',
    color: 'var(--text-primary)',
    borderRadius: 0,
    fontFamily: 'var(--font-urbanist)',
    fontWeight: 200,
  };

  return (
    <>
      {/* Backdrop — CSS transition, no framer-motion */}
      <div
        onClick={flushAndClose}
        style={{
          position: 'fixed', inset: 0, zIndex: 40,
          background: 'rgba(7,12,14,0.85)', backdropFilter: 'blur(6px)',
          opacity: isOpen ? 1 : 0,
          transition: 'opacity 0.2s ease',
          pointerEvents: isOpen ? 'auto' : 'none',
        }}
      />
      {/* Sheet — CSS transform transition */}
      <div
        style={{
          position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 50,
          overflow: 'hidden',
          background: 'var(--surface)',
          borderTop: '1px solid var(--border)',
          maxHeight: '92vh',
          boxShadow: '0 -40px 80px rgba(0,0,0,0.7)',
          transform: isOpen ? 'translateY(0)' : 'translateY(100%)',
          transition: 'transform 0.28s cubic-bezier(0.16, 1, 0.3, 1)',
          pointerEvents: isOpen ? 'auto' : 'none',
        }}
      >
            {/* Drag indicator */}
            <div className="flex justify-center pt-4 pb-2">
              <div className="w-8 h-px" style={{ background: 'var(--border-strong)' }} />
            </div>

            <div className="overflow-y-auto" style={{ maxHeight: 'calc(92vh - 24px)' }}>
              {/* Header */}
              <div className="flex items-start justify-between px-6 pt-4 pb-6">
                <div>
                  <div
                    className="text-[9px] font-light tracking-[0.3em] uppercase mb-2"
                    style={{ color: color.text, fontFamily: 'var(--font-josefin)' }}
                  >
                    {card.isCustom ? 'Custom' : displayType(card.type)}
                  </div>
                  <div
                    className="text-4xl font-light tracking-wide"
                    style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-josefin)' }}
                  >
                    {card.isCustom ? card.displayName : card.letter}
                  </div>
                  {!card.isCustom && (
                    <div
                      className="text-sm font-light mt-1"
                      style={{ color: 'var(--text-dim)', fontFamily: 'var(--font-urbanist)', fontWeight: 200 }}
                    >
                      {card.displayName}
                    </div>
                  )}
                  <div className="flex items-center gap-2 mt-3">
                    <div className="w-3 h-px" style={{ background: card.stage ? STAGE_COLORS[card.stage].accent : 'var(--text-dim)' }} />
                    <span
                      className="text-[10px] tracking-[0.2em] uppercase font-light"
                      style={{
                        color: card.stage ? STAGE_COLORS[card.stage].accent : 'var(--text-muted)',
                        fontFamily: 'var(--font-josefin)',
                      }}
                    >
                      {card.stage ? STAGE_COLORS[card.stage].label : 'Inventory Pool'}
                    </span>
                  </div>
                </div>
                <button onClick={flushAndClose} className="w-8 h-8 flex items-center justify-center" style={{ border: '1px solid var(--border)' }}>
                  <X size={13} style={{ color: 'var(--text-secondary)' }} />
                </button>
              </div>

              {/* ── MOVE TO — top of content, full-width prominent ── */}
              <div className="px-6 pt-4 pb-4" style={{ borderBottom: '1px solid var(--border)' }}>
                <label className="block text-[9px] tracking-[0.28em] uppercase font-light mb-3" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}>
                  Move to
                </label>

                {/* Tools warning inline */}
                {pendingMove !== undefined && (
                  <div style={{ background: 'rgba(220,140,30,0.08)', border: '1px solid rgba(220,140,30,0.2)', padding: '14px', marginBottom: '10px' }}>
                    <div className="flex items-center gap-2 mb-2">
                      <AlertTriangle size={12} style={{ color: 'rgba(220,160,60,0.9)', flexShrink: 0 }} />
                      <span style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'rgba(220,160,60,0.9)', fontFamily: 'var(--font-josefin)' }}>
                        Checklist Incomplete
                      </span>
                    </div>
                    <p style={{ fontSize: '12px', fontWeight: 200, color: 'var(--text-muted)', fontFamily: 'var(--font-urbanist)', marginBottom: '12px' }}>
                      Tools checklist is not fully packed. Move anyway?
                    </p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setPendingMove(undefined)}
                        className="flex-1 py-2 text-[9px] tracking-[0.2em] uppercase font-light transition-opacity hover:opacity-60"
                        style={{ border: '1px solid var(--border-strong)', color: 'var(--text-secondary)', fontFamily: 'var(--font-josefin)' }}
                      >
                        Go Back
                      </button>
                      <button
                        onClick={() => executeMove(pendingMove, true)}
                        disabled={isMoving}
                        className="flex-1 py-2 text-[9px] tracking-[0.2em] uppercase font-light flex items-center justify-center gap-1.5 transition-opacity hover:opacity-70"
                        style={{ border: '1px solid rgba(220,140,30,0.4)', color: 'rgba(220,160,60,0.9)', fontFamily: 'var(--font-josefin)' }}
                      >
                        {isMoving && <Loader2 size={9} className="animate-spin" />}
                        Continue Anyway
                      </button>
                    </div>
                  </div>
                )}

                {/* Stage buttons — full-width, easy to tap */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {moveTargets.map(target => (
                    <button
                      key={target.label}
                      onClick={() => handleMove(target.stage)}
                      disabled={isMoving || pendingMove !== undefined}
                      className="flex items-center justify-center gap-1.5 py-3 text-[9px] tracking-[0.15em] uppercase font-light transition-all"
                      style={{
                        border: `1px solid ${target.accent}`,
                        color: target.accent,
                        fontFamily: 'var(--font-josefin)',
                        background: `${target.accent}08`,
                        opacity: pendingMove !== undefined ? 0.3 : 1,
                      }}
                    >
                      {isMoving
                        ? <Loader2 size={9} className="animate-spin" />
                        : target.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="px-6 pt-5 space-y-6 pb-10">
                {/* Notes */}
                <div>
                  <label className="block text-[9px] tracking-[0.28em] uppercase font-light mb-3" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}>
                    Notes
                  </label>
                  <textarea
                    value={notes}
                    onChange={e => { const v = e.target.value; setNotes(v); notesRef.current = v; scheduleAutoSave(); }}
                    rows={3}
                    placeholder="Event-specific notes"
                    className="w-full text-sm resize-none outline-none placeholder:opacity-20"
                    style={{ ...inputStyle, padding: '0 0 8px 0', fontSize: '13px', letterSpacing: '0.01em' }}
                    onBlur={() => { if (saveTimeout) { clearTimeout(saveTimeout); setSaveTimeout(null); } saveDetails(); }}
                  />
                </div>

                {/* Approved by — single dropdown, approvers from lib/team */}
                <div>
                  <label className="block text-[9px] tracking-[0.28em] uppercase font-light mb-3" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}>
                    Approved by
                  </label>
                  <select
                    value={approvedBy}
                    onChange={e => {
                      const v = e.target.value;
                      setApprovedBy(v);
                      approvedByRef.current = v;
                      scheduleAutoSave();
                    }}
                    onBlur={() => { if (saveTimeout) { clearTimeout(saveTimeout); setSaveTimeout(null); } saveDetails(); }}
                    style={{
                      ...inputStyle,
                      padding: '8px 10px',
                      fontSize: '13px',
                      fontFamily: 'var(--font-josefin)',
                      letterSpacing: '0.04em',
                      width: '100%',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      color: approvedBy ? 'var(--text-primary)' : 'var(--text-muted)',
                      outline: 'none',
                      colorScheme: 'light dark',
                      cursor: 'pointer',
                    }}
                  >
                    <option value="">Not approved</option>
                    {APPROVERS.map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>

                {isSaving && (
                  <div className="flex items-center gap-2">
                    <Loader2 size={9} className="animate-spin" style={{ color: 'var(--text-dim)' }} />
                    <span className="text-[9px] tracking-widest uppercase font-light" style={{ color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}>Saving</span>
                  </div>
                )}

                {/* Dual Beam Cover Color (only for Dual Beam cases) */}
                {!card.isCustom && card.type === 'Dual Beam' && (
                  <div>
                    <label className="block text-[9px] tracking-[0.28em] uppercase font-light mb-3" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}>
                      Dual Beam Cover Color
                    </label>
                    <input
                      value={dualBeamCoverColor}
                      onChange={e => handleDualBeamChange(e.target.value)}
                      onBlur={() => { if (dualBeamSaveRef.current) { clearTimeout(dualBeamSaveRef.current); dualBeamSaveRef.current = null; } saveDualBeamColor(); }}
                      placeholder="e.g. Navy blue to match venue drapes"
                      className="w-full text-sm outline-none placeholder:opacity-20"
                      style={{ ...inputStyle, padding: '0 0 8px 0', fontSize: '13px' }}
                    />
                  </div>
                )}

                {/* Images */}
                <div>
                  <label className="block text-[9px] tracking-[0.28em] uppercase font-light mb-3" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}>
                    Photos
                  </label>

                  {images.length > 0 && (
                    <div className="grid grid-cols-3 gap-1.5 mb-3">
                      {images.map(img => {
                        const isConfirming = confirmingImageId === img.id;
                        const isDeleting = deletingImageId === img.id;
                        return (
                          <div
                            key={img.id}
                            onClick={() => { if (!isDeleting) setLightboxUrl(img.url); }}
                            role="button"
                            tabIndex={0}
                            aria-label="View photo"
                            className="relative aspect-square overflow-hidden cursor-pointer"
                            style={{ background: '#080d10', borderRadius: 6 }}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={img.url}
                              alt=""
                              className="w-full h-full object-cover transition-opacity"
                              style={{ opacity: isDeleting ? 0.3 : 0.92, pointerEvents: 'none' }}
                            />

                            {/* Delete button — ALWAYS visible so touch devices can tap
                                it. Two-tap confirm: first tap arms (red fill), second
                                tap deletes. Auto-disarms after 2.5s. stopPropagation
                                so tapping it doesn't also open the lightbox. */}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                requestImageDelete(img.id, img.storage_path);
                              }}
                              disabled={isDeleting}
                              aria-label={isConfirming ? 'Tap again to delete' : 'Delete photo'}
                              title={isConfirming ? 'Tap again to confirm' : 'Delete photo'}
                              className="absolute top-1 right-1 flex items-center justify-center transition-all"
                              style={{
                                minWidth: 24,
                                height: 24,
                                padding: isConfirming ? '0 9px' : 0,
                                background: isConfirming ? 'rgba(220,60,60,0.95)' : 'rgba(0,0,0,0.78)',
                                border: isConfirming ? '1px solid rgba(255,130,130,0.85)' : '1px solid rgba(255,255,255,0.22)',
                                borderRadius: 6,
                                backdropFilter: 'blur(6px)',
                                WebkitBackdropFilter: 'blur(6px)',
                                gap: 5,
                                boxShadow: isConfirming
                                  ? '0 2px 8px rgba(220,60,60,0.4)'
                                  : '0 2px 6px rgba(0,0,0,0.4)',
                              }}
                            >
                              {isDeleting ? (
                                <Loader2 size={11} className="animate-spin" style={{ color: '#ffbcbc' }} />
                              ) : (
                                <Trash2 size={11} strokeWidth={1.8} style={{ color: isConfirming ? '#ffffff' : '#ff8a8a' }} />
                              )}
                              {isConfirming && !isDeleting && (
                                <span style={{ fontSize: 9, color: '#ffffff', fontFamily: 'var(--font-josefin)', letterSpacing: '0.12em', textTransform: 'uppercase' }}>
                                  Confirm
                                </span>
                              )}
                            </button>

                            {/* Subtle zoom hint on hover (desktop only — touch users
                                just tap the tile) */}
                            <div
                              className="absolute inset-0 flex items-center justify-center pointer-events-none transition-opacity"
                              style={{
                                opacity: 0,
                                background: 'rgba(0,0,0,0.35)',
                              }}
                              onMouseEnter={(e) => { e.currentTarget.style.opacity = '1'; }}
                            >
                              <ZoomIn size={16} strokeWidth={1.5} style={{ color: '#ffffff' }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    className="flex items-center gap-2 py-2.5 text-xs font-light transition-opacity hover:opacity-60"
                    style={{ color: 'var(--text-dim)', border: '1px solid var(--border)', padding: '8px 16px', fontFamily: 'var(--font-josefin)', letterSpacing: '0.15em', fontSize: '10px', textTransform: 'uppercase' }}
                  >
                    {isUploading ? <Loader2 size={11} className="animate-spin" /> : <Plus size={11} />}
                    {isUploading ? 'Uploading' : 'Add Photos'}
                  </button>
                  <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleImageUpload} />
                </div>

                {/* Serial Numbers (Pixel Brick and AX5 only) */}
                {!card.isCustom && (card.type === 'Pixel Brick' || card.type === 'AX5') && (
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <label className="block text-[9px] tracking-[0.28em] uppercase font-light" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}>
                        Serial Numbers
                      </label>
                      {serialNumbers.filter(sn => sn.serial.trim()).length > 0 && (
                        <span style={{ fontSize: '9px', color: 'var(--text-dim)', fontFamily: 'var(--font-josefin)' }}>
                          {serialNumbers.filter(sn => sn.serial.trim()).length} logged
                        </span>
                      )}
                    </div>
                    <div className="space-y-2">
                      {serialNumbers.map((sn, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            value={sn.label}
                            onChange={e => {
                              const next = serialNumbers.map((s, i) => i === idx ? { ...s, label: e.target.value } : s);
                              updateSerials(next);
                            }}
                            onBlur={() => { if (serialsSaveRef.current) { clearTimeout(serialsSaveRef.current); serialsSaveRef.current = null; } saveSerialNumbers(); }}
                            placeholder={`${card.type} ${idx + 1}`}
                            style={{ ...inputStyle, fontSize: '12px', padding: '0 0 6px 0', flex: '1' }}
                            className="outline-none placeholder:opacity-20"
                          />
                          <input
                            value={sn.serial}
                            onChange={e => {
                              const next = serialNumbers.map((s, i) => i === idx ? { ...s, serial: e.target.value } : s);
                              updateSerials(next);
                            }}
                            onBlur={() => { if (serialsSaveRef.current) { clearTimeout(serialsSaveRef.current); serialsSaveRef.current = null; } saveSerialNumbers(); }}
                            placeholder="Serial #"
                            style={{ ...inputStyle, fontSize: '12px', padding: '0 0 6px 0', flex: '1' }}
                            className="outline-none placeholder:opacity-20"
                          />
                          {serialNumbers.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = serialNumbers.filter((_, i) => i !== idx);
                                updateSerials(next);
                              }}
                              className="flex-shrink-0 w-5 h-5 flex items-center justify-center transition-opacity hover:opacity-60"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <X size={11} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = [...serialNumbers, { label: '', serial: '' }];
                        updateSerials(next);
                      }}
                      className="flex items-center gap-1.5 mt-3 text-[10px] tracking-[0.18em] uppercase font-light transition-opacity hover:opacity-60"
                      style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}
                    >
                      <Plus size={10} />
                      Add Serial Number
                    </button>
                  </div>
                )}

                {/* Tools Checklist */}
                {card.type === 'Tools' && (
                  <ToolsChecklist
                    checklistState={checklistState}
                    checklistPacked={checklistPacked}
                    onToggle={toggleChecklistItem}
                    onPackAll={handlePackAll}
                    isPackingAll={isPackingAll}
                  />
                )}
              </div>
            </div>
          </div>

      {/* Lightbox — plain conditional render, no framer-motion */}
      {lightboxUrl && (
        <>
          <div
            onClick={() => setLightboxUrl(null)}
            style={{
              position: 'fixed', inset: 0, zIndex: 70,
              background: 'rgba(0,0,0,0.92)', backdropFilter: 'blur(12px)',
            }}
          />
          <div
            style={{
              position: 'fixed', inset: 0, zIndex: 71,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              padding: '24px',
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxUrl}
              alt=""
              className="max-w-full max-h-full object-contain"
              style={{ maxHeight: '88vh', boxShadow: '0 0 80px rgba(0,0,0,0.8)' }}
              onClick={e => e.stopPropagation()}
            />
            <button
              onClick={() => setLightboxUrl(null)}
              className="absolute top-5 right-5 w-9 h-9 flex items-center justify-center transition-opacity hover:opacity-60"
              style={{ border: '1px solid rgba(255,255,255,0.3)', background: 'rgba(0,0,0,0.6)' }}
            >
              <X size={14} style={{ color: 'rgba(255,255,255,0.8)' }} />
            </button>
          </div>
        </>
      )}
    </>
  );
}

// ─── Tools Checklist sub-component ───────────────────────────────────────────

interface ToolsChecklistProps {
  checklistState: Record<string, boolean>;
  checklistPacked: boolean;
  onToggle: (id: string) => void;
  onPackAll: () => void;
  isPackingAll: boolean;
}

function ToolsChecklist({ checklistState, checklistPacked, onToggle, onPackAll, isPackingAll }: ToolsChecklistProps) {
  const checkedCount = ALL_CHECKLIST_ITEMS.filter(item => checklistState[item.id]).length;
  const allChecked = checkedCount === TOTAL_ITEMS;

  const drawerStyle: React.CSSProperties = {
    fontSize: '8px',
    letterSpacing: '0.32em',
    textTransform: 'uppercase',
    color: 'var(--text-dim)',
    fontFamily: 'var(--font-josefin)',
    marginBottom: '8px',
    marginTop: '16px',
  };

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <label style={{ fontSize: '9px', letterSpacing: '0.28em', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'var(--font-josefin)' }}>
          Tools Checklist
        </label>
        <span style={{ fontSize: '9px', letterSpacing: '0.1em', color: allChecked ? 'rgba(120,200,140,0.8)' : 'var(--text-muted)', fontFamily: 'var(--font-urbanist)' }}>
          {checkedCount} / {TOTAL_ITEMS} packed
        </span>
      </div>

      {/* Progress bar */}
      <div style={{ height: '2px', background: 'var(--border)', borderRadius: '1px', marginBottom: '16px' }}>
        <div style={{ height: '100%', width: `${(checkedCount / TOTAL_ITEMS) * 100}%`, background: allChecked ? 'rgba(120,200,140,0.8)' : 'rgba(255,185,100,0.7)', borderRadius: '1px', transition: 'width 0.2s' }} />
      </div>

      {/* Packed banner */}
      {checklistPacked && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(120,200,140,0.08)', border: '1px solid rgba(120,200,140,0.2)', padding: '10px 12px', marginBottom: '12px' }}>
          <CheckSquare size={12} style={{ color: 'rgba(120,200,140,0.8)' }} />
          <span style={{ fontSize: '10px', letterSpacing: '0.18em', textTransform: 'uppercase', color: 'rgba(120,200,140,0.8)', fontFamily: 'var(--font-josefin)' }}>
            All Packed ✓
          </span>
        </div>
      )}

      {/* Drawers */}
      {[
        { label: 'Top Drawer', items: TOOLS_CHECKLIST.top },
        { label: 'Middle Drawer', items: TOOLS_CHECKLIST.middle },
        { label: 'Bottom Drawer', items: TOOLS_CHECKLIST.bottom },
      ].map(({ label, items }) => (
        <div key={label}>
          <div style={drawerStyle}>{label}</div>
          <div style={{ borderTop: '1px solid var(--border-subtle)' }}>
            {items.map(item => {
              const checked = !!checklistState[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onToggle(item.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    width: '100%',
                    padding: '10px 0',
                    borderBottom: '1px solid var(--border-subtle)',
                    background: 'transparent',
                    textAlign: 'left',
                    transition: 'opacity 0.1s',
                  }}
                >
                  {checked
                    ? <CheckSquare size={13} style={{ color: 'rgba(120,200,140,0.7)', flexShrink: 0 }} />
                    : <Square size={13} style={{ color: 'var(--text-dim)', flexShrink: 0 }} />
                  }
                  <span style={{
                    fontSize: '12px',
                    fontWeight: 200,
                    color: checked ? 'var(--text-muted)' : 'var(--text-secondary)',
                    fontFamily: 'var(--font-urbanist)',
                    textDecoration: checked ? 'line-through' : 'none',
                    transition: 'color 0.15s, text-decoration 0.15s',
                  }}>
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {/* All Packed button */}
      <button
        onClick={onPackAll}
        disabled={!allChecked || checklistPacked || isPackingAll}
        style={{
          width: '100%',
          marginTop: '16px',
          padding: '12px',
          border: allChecked && !checklistPacked
            ? '1px solid rgba(120,200,140,0.5)'
            : '1px solid var(--border)',
          color: allChecked && !checklistPacked
            ? 'rgba(120,200,140,0.9)'
            : 'var(--text-dim)',
          fontFamily: 'var(--font-josefin)',
          fontSize: '10px',
          letterSpacing: '0.25em',
          textTransform: 'uppercase',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          transition: 'all 0.2s',
          cursor: allChecked && !checklistPacked ? 'pointer' : 'not-allowed',
          background: allChecked && !checklistPacked ? 'rgba(120,200,140,0.06)' : 'transparent',
        }}
      >
        {isPackingAll
          ? <Loader2 size={11} className="animate-spin" />
          : <CheckSquare size={11} />
        }
        {checklistPacked ? 'Packed' : 'All Packed ✓'}
      </button>

      <div style={{ height: '1px', background: 'var(--border-subtle)', margin: '20px 0' }} />
    </div>
  );
}

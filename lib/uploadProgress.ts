'use client';

// Global upload progress store — receipts upload modal fires-and-forgets a
// background queue, which continues after the modal closes. Anywhere in the
// app that mounts <UploadProgressBanner /> can subscribe here and display the
// running totals live. Simple pubsub, no external deps.

import { useEffect, useState } from 'react';

export interface UploadProgress {
  active: boolean;
  total: number;
  completed: number;
  duplicates: number;
  failed: number;
  currentName: string | null;
  /** Monotonic id so the banner can dismiss stale runs cleanly. */
  runId: number;
}

const initialState: UploadProgress = {
  active: false,
  total: 0,
  completed: 0,
  duplicates: 0,
  failed: 0,
  currentName: null,
  runId: 0,
};

let state: UploadProgress = initialState;
const listeners = new Set<(s: UploadProgress) => void>();

function emit() {
  for (const cb of listeners) cb(state);
}
function patch(update: Partial<UploadProgress>) {
  state = { ...state, ...update };
  emit();
}

let nextRunId = 1;

/** Called by the queue runner. Returns handlers to update as work progresses. */
export function beginUploadRun(total: number) {
  const runId = nextRunId++;
  state = { ...initialState, active: true, total, runId };
  emit();
  return {
    runId,
    setCurrent(name: string | null) {
      if (state.runId !== runId) return;
      patch({ currentName: name });
    },
    tickInserted() {
      if (state.runId !== runId) return;
      patch({ completed: state.completed + 1 });
    },
    tickDuplicate() {
      if (state.runId !== runId) return;
      patch({ completed: state.completed + 1, duplicates: state.duplicates + 1 });
    },
    tickFailed() {
      if (state.runId !== runId) return;
      patch({ completed: state.completed + 1, failed: state.failed + 1 });
    },
    /** Mark the run complete; banner shows a final summary then auto-dismisses. */
    finish() {
      if (state.runId !== runId) return;
      patch({ active: false, currentName: null });
    },
  };
}

/** Force-dismiss any active run (e.g. from the banner's X button). */
export function dismissUploadRun() {
  patch({ active: false, currentName: null });
}

/** React hook — re-renders on any progress change. */
export function useUploadProgress(): UploadProgress {
  const [snapshot, setSnapshot] = useState<UploadProgress>(state);
  useEffect(() => {
    listeners.add(setSnapshot);
    return () => { listeners.delete(setSnapshot); };
  }, []);
  return snapshot;
}

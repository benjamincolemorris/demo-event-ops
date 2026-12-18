'use client';

// Client-side throttle for /api/receipts/categorize.
// Server enforces 30/min per uploader — if we blindly fire 100 concurrent
// categorize calls, ~70 will 429 and get marked failed. This throttle spaces
// requests so we stay under the server limit BEFORE hitting it.
//
// Design: token bucket sized to server rate minus a safety margin.
// Each call awaits a token slot. Slots refill on a rolling 60s window.

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 26; // server allows 30; keep 4 spare for other tabs/retries

const timestamps: number[] = [];
const waiters: Array<() => void> = [];

function pruneAndDrain() {
  const cutoff = Date.now() - WINDOW_MS;
  while (timestamps.length > 0 && timestamps[0] < cutoff) timestamps.shift();
  while (waiters.length > 0 && timestamps.length < MAX_PER_WINDOW) {
    timestamps.push(Date.now());
    const w = waiters.shift();
    w?.();
  }
  // If any waiters remain, schedule the next drain when the oldest slot frees.
  if (waiters.length > 0 && timestamps.length > 0) {
    const nextFreeAt = timestamps[0] + WINDOW_MS - Date.now();
    setTimeout(pruneAndDrain, Math.max(20, nextFreeAt + 10));
  }
}

/**
 * Await this before firing a categorize request. Resolves as soon as a token
 * slot is available (immediate if under the rate; otherwise queued).
 */
export function acquireCategorizeSlot(): Promise<void> {
  return new Promise((resolve) => {
    waiters.push(resolve);
    pruneAndDrain();
  });
}

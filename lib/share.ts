'use client';

import { notifySuccess, notifyError } from '@/lib/toastContext';

interface SharePayload {
  title?: string;
  text?: string;
  url?: string;
}

interface ShareOptions {
  /** Message on the copy-link fallback toast (default "Link copied"). */
  fallbackMessage?: string;
  /** If share fails for a real reason (not user cancel), toast the error. */
  toastOnError?: boolean;
}

/**
 * Native iOS/Android share sheet when available, clipboard fallback otherwise.
 * Returns true if the payload was shared or copied; false if the user
 * cancelled or nothing could be done.
 */
export async function share(payload: SharePayload, opts: ShareOptions = {}): Promise<boolean> {
  const { fallbackMessage = 'Link copied', toastOnError = true } = opts;

  // Web Share API — Safari on iOS 12+, Chrome Android, some desktop browsers.
  // Only offer share sheet if the browser can actually share what we have.
  if (typeof navigator !== 'undefined' && 'share' in navigator) {
    const canShare = typeof navigator.canShare !== 'function' || navigator.canShare(payload);
    if (canShare) {
      try {
        await navigator.share(payload);
        return true;
      } catch (err) {
        // AbortError means user cancelled the sheet — that's not a failure.
        if ((err as DOMException)?.name === 'AbortError') return false;
        // Fall through to clipboard on any other error.
      }
    }
  }

  // Clipboard fallback.
  const text = payload.url ?? payload.text ?? '';
  if (!text) {
    if (toastOnError) notifyError('Nothing to share');
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    notifySuccess(fallbackMessage, payload.title);
    return true;
  } catch {
    if (toastOnError) notifyError('Could not share');
    return false;
  }
}

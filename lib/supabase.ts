import type { SupabaseClient } from '@supabase/supabase-js';
import { createDemoClient } from './demo/db';

/**
 * Data client for the app.
 *
 * Production builds of this project talk to Supabase. This public demo swaps
 * in an in-browser implementation of the same client API (see lib/demo/db.ts),
 * seeded with a fictional workspace, so every page and interaction works with
 * no backend and no shared state between visitors. The rest of the codebase
 * is unaware of the swap — it keeps using the standard Supabase query API.
 */
let _client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!_client) _client = createDemoClient() as unknown as SupabaseClient;
  return _client;
}

// Lazily created so server-side rendering never touches browser storage.
export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    return (getSupabase() as unknown as Record<string | symbol, unknown>)[prop];
  },
});

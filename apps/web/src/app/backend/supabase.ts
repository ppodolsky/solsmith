import type { SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** False when the build has no backend: accounts are then hidden and everything stays on the device. */
export const hasBackend = !!url && !!key;

let client: Promise<SupabaseClient> | null = null;

/**
 * The backend client, loaded on first use (it is a large library most visits don't need at once).
 * The anon key is public by design; data is protected by row-level security in the database (see
 * supabase/migrations).
 */
export function supabase(): Promise<SupabaseClient> {
  if (!url || !key) return Promise.reject(new Error('No backend configured'));
  client ??= import('@supabase/supabase-js').then(
    ({ createClient }) => createClient(url, key, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' } }),
    (e: unknown) => {
      client = null; // offline before it was ever cached: try again next time
      throw e;
    },
  );
  return client;
}

/** Where email links (confirmation, magic link) send people back to. */
export const appUrl = (): string => `${window.location.origin}${import.meta.env.BASE_URL}`;

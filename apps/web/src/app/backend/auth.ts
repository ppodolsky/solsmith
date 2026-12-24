import { create } from 'zustand';
import { appUrl, hasBackend, supabase } from './supabase';

export type OAuthProvider = 'google' | 'github';

export interface Account {
  readonly id: string;
  readonly email: string;
}

interface AuthState {
  /** False until the saved session has been checked. */
  ready: boolean;
  account: Account | null;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (email: string, password: string) => Promise<{ error: string | null; confirm: boolean }>;
  sendMagicLink: (email: string) => Promise<string | null>;
  /** Redirects to the provider and back (the session is picked up on return). */
  signInWith: (provider: OAuthProvider) => Promise<string | null>;
  signOut: () => Promise<void>;
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Runs a backend call and returns its error message, network failures included. */
async function errorOf(call: () => Promise<{ error: { message: string } | null }>): Promise<string | null> {
  try {
    return (await call()).error?.message ?? null;
  } catch (e) {
    return messageOf(e);
  }
}

/** The signed-in account (null when signed out or when there is no backend). */
export const useAuth = create<AuthState>()((set) => ({
  ready: !hasBackend,
  account: null,
  signIn: (email, password) => errorOf(async () => (await supabase()).auth.signInWithPassword({ email, password })),
  async signUp(email, password) {
    try {
      const { data, error } = await (await supabase()).auth.signUp({ email, password, options: { emailRedirectTo: appUrl() } });
      return { error: error?.message ?? null, confirm: !error && !data.session };
    } catch (e) {
      return { error: messageOf(e), confirm: false };
    }
  },
  sendMagicLink: (email) => errorOf(async () => (await supabase()).auth.signInWithOtp({ email, options: { emailRedirectTo: appUrl() } })),
  signInWith: (provider) => errorOf(async () => (await supabase()).auth.signInWithOAuth({ provider, options: { redirectTo: appUrl() } })),
  async signOut() {
    await errorOf(async () => (await supabase()).auth.signOut());
    set({ account: null });
  },
}));

// keep the store in step with the backend session (initial load, sign-in, sign-out, token refresh)
if (hasBackend)
  supabase().then(
    (db) =>
      db.auth.onAuthStateChange((_event, session) => {
        const u = session?.user;
        const account = u ? { id: u.id, email: u.email ?? '' } : null;
        const prev = useAuth.getState().account;
        useAuth.setState({ ready: true, account: account && prev?.id === account.id && prev.email === account.email ? prev : account });
      }),
    () => useAuth.setState({ ready: true }),
  );

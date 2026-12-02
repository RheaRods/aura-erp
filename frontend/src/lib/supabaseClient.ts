// Supabase client for AUTH ONLY (used by lib/auth/CurrentUserContext).
// Modules must not query data through it: all data goes through lib/api.js
// to Laravel. This client goes away once the shared app login (Laravel
// Sanctum) replaces Supabase Auth.
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** null without the env vars: the app works, nobody can sign in (only the dev role switcher does today). */
export const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

if (!supabase && import.meta.env.DEV) {
  console.warn('No sign-in: add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env, then restart `npm run dev`.');
}

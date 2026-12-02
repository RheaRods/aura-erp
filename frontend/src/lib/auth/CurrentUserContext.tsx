/**
 * App-level current user. The single source of "who is using the app",
 * shared by the header and every module. Modules must not keep their own
 * auth state; they call useCurrentUser().
 *
 * There is no real app login yet. Until there is, a dev-only "Acting as"
 * switcher (header user menu) signs in as an existing account per role, so
 * the backend still sees a real user: RLS, auth.uid(), approved_by,
 * created_by and approval_thresholds all keep working. The switcher only
 * exists in `vite` dev mode with VITE_DEV_ROLE_SWITCHER=true; production
 * builds never include it.
 */
import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabaseClient';
import { setAuthTokenProvider } from '@/lib/api';

export type UserRole = 'buyer' | 'manager' | 'admin';

/** A row of the live `user_profiles` table. */
export interface UserProfile {
  id: string;
  role: UserRole;
  full_name: string | null;
  created_at: string;
}
export type DevActingRole = 'manager' | 'staff';

export const DEV_ROLE_SWITCHER =
  import.meta.env.DEV && import.meta.env.VITE_DEV_ROLE_SWITCHER === 'true';

// Each acting role maps to an existing auth user whose user_profiles row has
// that role (Staff = 'buyer'). Credentials come from .env.development.local.
function devCredentials(role: DevActingRole): { email: string; password: string } | null {
  if (!DEV_ROLE_SWITCHER) return null;
  const env = import.meta.env;
  const email = role === 'manager' ? env.VITE_DEV_MANAGER_EMAIL : env.VITE_DEV_STAFF_EMAIL;
  const password = role === 'manager' ? env.VITE_DEV_MANAGER_PASSWORD : env.VITE_DEV_STAFF_PASSWORD;
  return email && password ? { email, password } : null;
}

interface CurrentUserValue {
  user: User | null;
  session: Session | null;
  /** The user's user_profiles row (role: buyer | manager | admin). */
  profile: UserProfile | null;
  role: UserRole | null;
  loading: boolean;
  isAuthenticated: boolean;
  hasRole: (...roles: UserRole[]) => boolean;
  refreshProfile: () => Promise<void>;
  /** Dev only: sign in as the configured account for this role. */
  actAs: (role: DevActingRole) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const CurrentUserContext = createContext<CurrentUserValue | undefined>(undefined);

async function fetchProfile(userId: string): Promise<UserProfile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (error) {
    console.error('[CurrentUser] failed to load profile for user', userId, error);
    return null;
  }
  return (data as UserProfile | null) ?? null;
}

export function CurrentUserProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  async function hydrate(next: Session | null) {
    setSession(next);
    setProfile(next?.user ? await fetchProfile(next.user.id) : null);
  }

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return undefined;
    }
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      hydrate(data.session).finally(() => {
        if (mounted) setLoading(false);
      });
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      hydrate(next);
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // api.js attaches this as the Bearer token on every backend call. Today it
  // is the Supabase session token; it becomes the Sanctum token once the
  // shared app login lands.
  useEffect(() => {
    setAuthTokenProvider(() => session?.access_token ?? null);
  }, [session]);

  const user = session?.user ?? null;
  const role: UserRole | null = profile?.role ?? null;

  async function actAs(actingRole: DevActingRole) {
    const creds = devCredentials(actingRole);
    if (!supabase || !creds) return { error: `No dev account configured for ${actingRole}.` };
    const { error } = await supabase.auth.signInWithPassword(creds);
    return { error: error?.message ?? null };
  }

  const value: CurrentUserValue = {
    user,
    session,
    profile,
    role,
    loading,
    isAuthenticated: !!user,
    hasRole: (...roles) => role !== null && roles.includes(role),
    refreshProfile: async () => {
      if (user) setProfile(await fetchProfile(user.id));
    },
    actAs,
    signOut: async () => {
      await supabase?.auth.signOut();
    },
  };

  return <CurrentUserContext.Provider value={value}>{children}</CurrentUserContext.Provider>;
}

export function useCurrentUser(): CurrentUserValue {
  const ctx = useContext(CurrentUserContext);
  if (!ctx) throw new Error('useCurrentUser must be used within CurrentUserProvider');
  return ctx;
}

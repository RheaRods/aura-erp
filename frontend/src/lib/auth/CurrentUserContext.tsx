/**
 * App-level current user. The single source of "who is using the app",
 * shared by the header and every module. Modules must not keep their own
 * auth state; they call useCurrentUser().
 *
 * Signing in goes through Laravel Sanctum in token mode:
 * POST /api/auth/login returns a token, api.js attaches it as a Bearer
 * header on every backend call, and GET /api/auth/me confirms it is still
 * valid when the page is reloaded. The token lives in localStorage because
 * the live site runs on Vercel, which remembers nothing between requests.
 *
 * Supabase Auth is no longer used for signing in. The people who can sign in
 * are rows of the `users` table (admin | manager | staff), not `user_profiles`.
 */
import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { setAuthTokenProvider } from '../api';
import { signIn as apiSignIn, fetchMe, signOut as apiSignOut } from './authApi';
import { readToken, readUser, clearSession } from './tokenStore';

/**
 * 'staff' is what the database enum actually contains; 'buyer' is kept so
 * older hasRole('buyer') checks still compile while they are being cleaned up.
 */
export type UserRole = 'buyer' | 'manager' | 'admin' | 'staff';

/** The signed-in person, as /api/auth/me returns them. */
export interface AppUser {
  id: number;
  name: string | null;
  email: string | null;
  role: UserRole;
}

/** Kept for the pages that still read `profile`. Built from the signed-in user. */
export interface UserProfile {
  id: string;
  role: UserRole;
  full_name: string | null;
  created_at: string;
}

export type DevActingRole = 'manager' | 'staff';

export const DEV_ROLE_SWITCHER =
  import.meta.env.DEV && import.meta.env.VITE_DEV_ROLE_SWITCHER === 'true';

// Each acting role maps to a real row of `users` with that role.
// Credentials come from .env.development.local and never from the code.
function devCredentials(role: DevActingRole): { email: string; password: string } | null {
  if (!DEV_ROLE_SWITCHER) return null;
  const env = import.meta.env;
  const email = role === 'manager' ? env.VITE_DEV_MANAGER_EMAIL : env.VITE_DEV_STAFF_EMAIL;
  const password = role === 'manager' ? env.VITE_DEV_MANAGER_PASSWORD : env.VITE_DEV_STAFF_PASSWORD;
  return email && password ? { email, password } : null;
}

interface CurrentUserValue {
  user: AppUser | null;
  /** Kept so existing code that reads session?.access_token still works. */
  session: { access_token: string; user: AppUser } | null;
  profile: UserProfile | null;
  role: UserRole | null;
  loading: boolean;
  isAuthenticated: boolean;
  hasRole: (...roles: UserRole[]) => boolean;
  refreshProfile: () => Promise<void>;
  /** Signs in with an email and password. Returns an error message, or null. */
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  /** Dev only: sign in as the configured account for this role. */
  actAs: (role: DevActingRole) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const CurrentUserContext = createContext<CurrentUserValue | undefined>(undefined);

// Registered at import time, before anything can make a request, so the very
// first call after a page reload already carries the stored token.
setAuthTokenProvider(() => readToken());

function toProfile(user: AppUser | null): UserProfile | null {
  if (!user) return null;
  return {
    id: String(user.id),
    role: user.role,
    full_name: user.name,
    created_at: '',
  };
}

export function CurrentUserProvider({ children }: { children: ReactNode }) {
  // Start from the last known user so a refresh shows the right name
  // immediately, then confirm it against the backend.
  const [user, setUser] = useState<AppUser | null>(() => readUser() as AppUser | null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    if (!readToken()) {
      setUser(null);
      setLoading(false);
      return undefined;
    }

    fetchMe()
      .then((me) => {
        if (mounted) setUser(me as AppUser);
      })
      .catch(() => {
        // Expired, revoked, or the backend is unreachable. Either way the
        // stored token cannot be trusted, so the person signs in again.
        clearSession();
        if (mounted) setUser(null);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const token = readToken();
  const role: UserRole | null = user?.role ?? null;

  async function signIn(email: string, password: string) {
    try {
      const me = await apiSignIn(email, password);
      setUser(me as AppUser);
      return { error: null };
    } catch (err) {
      return { error: (err as Error).message || 'Could not sign in.' };
    }
  }

  async function actAs(actingRole: DevActingRole) {
    const creds = devCredentials(actingRole);
    if (!creds) return { error: `No dev account configured for ${actingRole}.` };
    return signIn(creds.email, creds.password);
  }

  const value: CurrentUserValue = {
    user,
    session: user && token ? { access_token: token, user } : null,
    profile: toProfile(user),
    role,
    loading,
    isAuthenticated: !!user,
    hasRole: (...roles) => role !== null && roles.includes(role),
    refreshProfile: async () => {
      try {
        setUser((await fetchMe()) as AppUser);
      } catch {
        clearSession();
        setUser(null);
      }
    },
    signIn,
    actAs,
    signOut: async () => {
      await apiSignOut();
      setUser(null);
    },
  };

  return <CurrentUserContext.Provider value={value}>{children}</CurrentUserContext.Provider>;
}

export function useCurrentUser(): CurrentUserValue {
  const ctx = useContext(CurrentUserContext);
  if (!ctx) throw new Error('useCurrentUser must be used within CurrentUserProvider');
  return ctx;
}
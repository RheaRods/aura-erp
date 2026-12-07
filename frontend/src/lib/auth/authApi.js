// Talks to backend/app/Modules/Auth. Routes live under /api/auth because
// vercel.json sends /api/* to Laravel and everything else to React.

import { api, setAuthTokenProvider } from '../api';
import { readToken, saveSession, clearSession } from './tokenStore';

/** Makes every request from every module carry the token. Call once at startup. */
export function installAuthToken() {
  setAuthTokenProvider(() => readToken());
}

/** Returns the signed-in user. Throws ApiError with a readable message if not. */
export async function signIn(email, password) {
  const res = await api.post('/api/auth/login', { email, password });
  saveSession(res.token, res.user);
  return res.user;
}

/** Confirms the stored token is still good, and refreshes the user's details. */
export async function fetchMe() {
  const res = await api.get('/api/auth/me');
  return res.user;
}

/**
 * Signs out. Clears local storage even if the backend call fails, because the
 * person asked to be signed out and the token is useless to them either way.
 */
export async function signOut() {
  try {
    await api.post('/api/auth/logout');
  } catch {
    /* already expired, or offline */
  } finally {
    clearSession();
  }
}
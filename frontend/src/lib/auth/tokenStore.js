// The signed-in person's token, kept for this browser session only.
//
// sessionStorage, not localStorage: it is wiped when the tab is closed, so
// closing the browser signs you out. localStorage would survive that, which on
// a shared shop computer means the next person walks into the manager's
// workspace. Opening a second tab also means signing in again, which is the
// trade for it.
//
// The backend is token-mode Sanctum, so the token travels in a header and
// nothing is kept in a cookie.

const TOKEN_KEY = 'aura.auth.token';
const USER_KEY = 'aura.auth.user';

export function readToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || null;
  } catch {
    return null; // private browsing, storage disabled, etc.
  }
}

/** Last known user, so a refresh shows the right name before /me answers. */
export function readUser() {
  try {
    const raw = sessionStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSession(token, user) {
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
    sessionStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // Storage unavailable: the session still works until the page is left.
  }
}

export function clearSession() {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    // Anything left by the earlier localStorage version, so an old token
    // cannot outlive this change.
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    /* nothing to do */
  }
}
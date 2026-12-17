// TEMPLATE (copy to src/auth/laravelClient.js). Laravel Sanctum personal-access-token login.
// frontend/.env:  VITE_LARAVEL_API_URL=https://<your-laravel-api>   (no trailing slash)
// Laravel must allow this site in config/cors.php (allowed_origins) for /api/*. Not tested against the real Laravel API yet.
const API = (import.meta.env.VITE_LARAVEL_API_URL || '').replace(/\/$/, '');
if (!API) throw new Error('Set VITE_LARAVEL_API_URL (frontend .env and Vercel settings), then restart/redeploy.');

const KEY = 'aura_token';
export const getStoredToken = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const storeToken = (t) => { try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch { /* storage unavailable */ } };

const unwrap = (b) => (b && typeof b === 'object' && 'data' in b && Object.keys(b).every((k) => ['data', 'links', 'meta'].includes(k)) ? b.data : b);

async function request(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty body */ }
  if (!res.ok) { const e = new Error(json?.message || `Request failed (${res.status})`); e.status = res.status; throw e; }
  return unwrap(json);
}

// POST /api/login {email, password} -> { token, user: { id, name, email, role } }
export const login = (email, password) => request('/api/login', { method: 'POST', body: { email, password } });
// GET /api/me -> { id, name, email, role }   (401 if the token is invalid/expired)
export const fetchMe = (token) => request('/api/me', { token });
// POST /api/logout (revokes the token). Errors are ignored: we clear the local token anyway.
export const logout = (token) => request('/api/logout', { method: 'POST', token }).catch(() => {});

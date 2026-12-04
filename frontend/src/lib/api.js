// The ONLY way frontend modules talk to the backend (Laravel).
// No module may import a database client or call another host directly.
//
// Base URL: VITE_API_URL (e.g. http://127.0.0.1:8000). Paths are relative to
// it, e.g. api.get('/api/procurement/requests'). "same-origin" = the backend is
// on the same address as the website (Vercel).

const API_URL = import.meta.env.VITE_API_URL || '';
const BASE_URL = (API_URL === 'same-origin' ? window.location.origin : API_URL).replace(/\/+$/, '');

let getAuthToken = () => null;

/** Registered by the app-level user context; returns the current token or null. */
export function setAuthTokenProvider(fn) {
  getAuthToken = typeof fn === 'function' ? fn : () => null;
}

export class ApiError extends Error {
  /**
   * code: 'NO_BACKEND' (no VITE_API_URL in this build), 'NETWORK' (backend
   * unreachable) or 'HTTP' (backend answered with an error status).
   */
  constructor(message, { status, data, code = 'HTTP' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    this.code = code;
  }

  /** True when there is no backend to talk to (not configured or unreachable). */
  get isOffline() {
    return this.code === 'NO_BACKEND' || this.code === 'NETWORK';
  }
}

async function request(method, path, { body, query, signal, headers: extraHeaders } = {}) {
  if (!BASE_URL) {
    throw new ApiError('VITE_API_URL is not set. Add it to frontend/.env and restart the dev server.', {
      status: 0,
      code: 'NO_BACKEND',
    });
  }

  const url = new URL(BASE_URL + path);
  if (query) {
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
    });
  }

  const headers = { Accept: 'application/json', ...extraHeaders };
  const token = getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Cannot reach the backend. Is `php artisan serve` running?', { status: 0, code: 'NETWORK' });
  }

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const message = (data && data.message) || `Request failed (${res.status})`;
    throw new ApiError(message, { status: res.status, data });
  }
  return data;
}

export const api = {
  get: (path, opts) => request('GET', path, opts),
  post: (path, body, opts) => request('POST', path, { ...opts, body }),
  put: (path, body, opts) => request('PUT', path, { ...opts, body }),
  patch: (path, body, opts) => request('PATCH', path, { ...opts, body }),
  delete: (path, opts) => request('DELETE', path, opts),
};

export default api;

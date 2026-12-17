// TEMPLATE (copy to src/auth/AuthGate.jsx) for a LARAVEL login. Same idea as the Supabase template:
// shows a login form until signed in, then calls children({ user, role, getToken, signOut }).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { fetchMe, getStoredToken, login, logout, storeToken } from './laravelClient';

const Centered = ({ children }) => (
  <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-slate-600 text-sm">{children}</div>
);

function LoginForm({ onLoggedIn }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try { onLoggedIn(await login(email, password)); }                    // { token, user }
    catch (err) { setError(err.message); }                                // e.g. "The provided credentials are incorrect."
    setBusy(false);
  }

  return (
    <Centered>
      <form onSubmit={submit} className="bg-white rounded-xl border border-slate-200 shadow-xs p-8 w-full max-w-sm space-y-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">AURA Owner Console</h1>
          <p className="text-sm text-slate-500 mt-1">Sign in with your store account.</p>
        </div>
        <div>
          <label htmlFor="email" className="block text-xs font-semibold text-slate-600 uppercase mb-1">Email</label>
          <input id="email" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
        </div>
        <div>
          <label htmlFor="password" className="block text-xs font-semibold text-slate-600 uppercase mb-1">Password</label>
          <input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
        </div>
        {error && <p role="alert" className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>}
        <button type="submit" disabled={busy}
          className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white px-4 py-2 rounded-lg text-sm font-medium">
          {busy ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </Centered>
  );
}

export default function AuthGate({ children }) {
  const [auth, setAuth] = useState(undefined);        // undefined = checking, null = signed out, { token, user } = signed in
  const tokenRef = useRef(null);

  const setSession = useCallback((s) => { tokenRef.current = s?.token ?? null; storeToken(tokenRef.current); setAuth(s); }, []);

  useEffect(() => {                                    // restore a saved login (and check it is still valid)
    const saved = getStoredToken();
    if (!saved) { setAuth(null); return; }
    fetchMe(saved).then((user) => setSession({ token: saved, user })).catch(() => setSession(null));
  }, [setSession]);

  const getToken = useCallback(async () => tokenRef.current, []);
  const signOut = useCallback(async () => { const t = tokenRef.current; setSession(null); if (t) await logout(t); }, [setSession]);

  if (auth === undefined) return <Centered>Loading...</Centered>;
  if (!auth) return <LoginForm onLoggedIn={setSession} />;
  const { user } = auth;                               // the ROLE comes from Laravel (/api/login or /api/me), never from the browser
  return children({ user: { name: user.name || user.email, email: user.email, role: user.role }, role: user.role, getToken, signOut });
}

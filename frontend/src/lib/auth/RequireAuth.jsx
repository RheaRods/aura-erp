import Login from '../../pages/Login';
import { useCurrentUser } from './CurrentUserContext';

/**
 * Wraps the whole app. Shows the login screen until someone is signed in.
 *
 * Must sit INSIDE <CurrentUserProvider>, because it reads the context.
 */
export default function RequireAuth({ children }) {
  const { isAuthenticated, loading } = useCurrentUser();

  // While the stored token is being checked against /api/auth/me.
  // Without this, the login screen flashes for a moment on every refresh.
  if (loading) {
    return (
      <div className="min-h-screen bg-[#f1f0fb] flex items-center justify-center font-['Urbanist',sans-serif]">
        <p className="text-[15px] text-[#68668a]">Checking your sign-in…</p>
      </div>
    );
  }

  if (!isAuthenticated) return <Login />;

  return children;
}
import { useState } from 'react';
import { BarChart3, Eye, EyeOff } from 'lucide-react';
import { LoginArt } from '../components/ui/LoginArt';
import { useCurrentUser } from '../lib/auth/CurrentUserContext';

/**
 * The only door into AURA.
 *
 * Signs in through the shared user context, so the app switches to the real
 * pages in place. No page reload, so nothing is lost on the way.
 */
export default function Login() {
  const { signIn } = useCurrentUser();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (busy) return;

    setError('');
    setBusy(true);
    const { error: message } = await signIn(email.trim(), password);
    if (message) {
      setError(message);
      setBusy(false);
    }
    // On success the provider re-renders and AURA appears. Nothing else to do.
  }

  const field =
    'w-full h-[56px] px-5 rounded-2xl bg-[#f6f5fd] text-[15px] font-medium text-ink-900 ' +
    'placeholder:text-ink-400 placeholder:font-normal outline-none ' +
    'ring-1 ring-transparent focus:ring-2 focus:ring-iris-500 focus:bg-white transition';

  return (
    <div className="min-h-screen flex flex-col bg-[linear-gradient(150deg,#6a5fdb_0%,#5546e0_45%,#2b2555_100%)]
                    px-5 py-6 sm:px-10 lg:px-14 xl:px-20 lg:py-8">

      <header className="flex items-center gap-3 shrink-0">
        <span className="grid place-items-center w-11 h-11 rounded-2xl bg-white/15 text-white">
          <BarChart3 className="w-5 h-5" />
        </span>
        <span className="text-white">
          <span className="block font-bold tracking-tight leading-tight">AURA ERP</span>
          <span className="block text-[13px] text-white/60 leading-tight">Retail Operations</span>
        </span>
      </header>

      {/* flex-1 + items-center keeps everything in the middle of the window,
          however tall the screen is, instead of stacking at the top. */}
      <main className="flex-1 flex items-center">
        <div className="mx-auto w-full max-w-[1500px] grid items-center gap-12
                        lg:grid-cols-[minmax(0,1fr)_430px] lg:gap-16 xl:grid-cols-[minmax(0,1fr)_470px] xl:gap-24">

          <div className="min-w-0">
            <h1 className="text-[2rem] sm:text-[2.75rem] xl:text-[3.4rem] leading-[1.06] font-extrabold tracking-tight text-white">
              Having trouble keeping<br className="hidden sm:block" /> up with your store?
            </h1>
            <p className="mt-5 max-w-2xl text-[15px] xl:text-[17px] text-white/75">
              AURA holds stock, purchase orders, deliveries and bills in one place.
            </p>

            <LoginArt className="mt-8 block w-full h-auto" />
          </div>

          {/* min-h plus justify-center makes the card a taller panel with the
              form sitting in the middle of it, rather than a short box. */}
          <div className="w-full flex flex-col justify-center lg:min-h-[620px] xl:min-h-[680px]
                          rounded-[32px] bg-white px-8 py-10 sm:px-11 sm:py-14
                          shadow-[0_45px_100px_-35px_rgba(17,13,58,0.85)]">
            <h2 className="text-[2.3rem] leading-none font-extrabold tracking-tight text-ink-900">Log in</h2>
            <p className="mt-3 text-ink-500">Open your workspace.</p>

            <form onSubmit={submit} className="mt-10">
              <label htmlFor="email" className="block text-[13.5px] font-bold text-ink-700">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="username"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={`mt-2.5 ${field}`}
                placeholder="you@aura.com"
              />

              <label htmlFor="password" className="mt-7 block text-[13.5px] font-bold text-ink-700">
                Password
              </label>
              <div className="relative mt-2.5">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${field} pr-16`}
                  placeholder="Your password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 grid place-items-center w-16 text-ink-400 hover:text-ink-700
                             rounded-r-2xl outline-none focus-visible:ring-2 focus-visible:ring-iris-400"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>

              {error ? (
                <p role="alert" className="mt-7 rounded-2xl bg-rose-50 px-4 py-3.5 text-[15px] font-medium text-rose-700">
                  {error}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={busy || !email || !password}
                className="mt-10 w-full h-[56px] rounded-2xl bg-iris-600 text-[15px] font-bold text-white transition
                           shadow-[0_16px_34px_-14px_rgba(85,70,224,1)]
                           hover:brightness-110 active:scale-[0.99]
                           disabled:opacity-40 disabled:shadow-none
                           outline-none focus-visible:ring-2 focus-visible:ring-iris-400 focus-visible:ring-offset-2"
              >
                {busy ? 'Signing in…' : 'Log in'}
              </button>
            </form>

            <p className="mt-8 text-center text-[13.5px] text-ink-500">
              Forgotten your password? Ask an administrator to set a new one.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
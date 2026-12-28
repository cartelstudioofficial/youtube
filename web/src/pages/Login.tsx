import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, hasRole } from '../context/AuthContext';
import { Icon } from '../components/Icons';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { GamerMascot } from '../components/BrandArt';
import { googleAuthErrorMessage } from '../lib/firebase';
import type { AuthUser } from '../lib/types';

interface LocationState {
  from?: string;
}

export function Login() {
  const { user, login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as LocationState | null)?.from;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  useEffect(() => {
    if (user) navigate(from && from.startsWith('/') ? from : hasRole(user, 'ADMIN', 'SUPER_ADMIN') ? '/admin' : '/', { replace: true });
  }, [user, from, navigate]);

  const destination = (next: AuthUser) =>
    from && from.startsWith('/') ? from : hasRole(next, 'ADMIN', 'SUPER_ADMIN') ? '/admin' : '/';

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const next = await login(email.trim(), password);
      navigate(destination(next), { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const signInWithGoogle = async () => {
    setGoogleBusy(true);
    setError('');
    try {
      const next = await loginWithGoogle();
      navigate(destination(next), { replace: true });
    } catch (err) {
      setError(googleAuthErrorMessage(err));
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="container">
        <div className="auth-page">
          <div className="auth-aside">
            <div className="auth-aside-art" aria-hidden="true">
              <GamerMascot />
            </div>
            <div className="auth-aside-copy">
              <p className="eyebrow">Cartel Play</p>
              <h1>Play. Host. Take control.</h1>
              <p>
                Sign in to Cartel Play to jump into browser games, host big-screen rooms, and keep your developer or
                admin tools in one place.
              </p>
              <div className="auth-points">
                <div className="auth-point">
                  <Icon name="shield" size={17} />
                  <span>Games run in an isolated sandbox, separate from your account page.</span>
                </div>
                <div className="auth-point">
                  <Icon name="monitor" size={17} />
                  <span>Host a room on the big screen and let phones join as controllers.</span>
                </div>
                <div className="auth-point">
                  <Icon name="upload" size={17} />
                  <span>Developers can submit builds and track review status from the same account.</span>
                </div>
              </div>
            </div>
          </div>

          <div className="auth-panel">
            <div className="auth-card">
              <nav className="auth-mode-tabs" aria-label="Account access">
                <Link className="active" aria-current="page" to="/login">Login</Link>
                <Link to="/register">Sign up</Link>
              </nav>
              <p className="eyebrow">Welcome back</p>
              <h2>Sign in</h2>
              <p>Use Google or your Cartel Play password.</p>
              {error ? <div className="form-error auth-error" role="alert">{error}</div> : null}
              <GoogleSignInButton onClick={signInWithGoogle} busy={googleBusy} disabled={busy} />
              <div className="auth-divider" role="separator">
                <span>or use email</span>
              </div>
              <form className="form" onSubmit={submit}>
                <div className="field">
                  <label htmlFor="login-email">Email</label>
                  <input
                    id="login-email"
                    className="input"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                  />
                </div>
                <div className="field">
                  <label htmlFor="login-password">Password</label>
                  <input
                    id="login-password"
                    className="input"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Your password"
                  />
                </div>
                <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
                  {busy ? 'Signing in…' : 'Sign in'}
                </button>
              </form>
              <p className="auth-switch">
                New to Cartel Play? <Link to="/register">Create an account</Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

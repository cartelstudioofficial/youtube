import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, hasRole } from '../context/AuthContext';
import { Icon } from '../components/Icons';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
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
            <p className="eyebrow">Cartel Studio</p>
            <h1>Sign in to publish, moderate and play.</h1>
            <p>
              One account covers playing games, submitting builds for review and running the platform. Sessions are
              cookie-based and every write action is protected by a CSRF token.
            </p>
            <div className="auth-points">
              <div className="auth-point">
                <Icon name="shield" size={17} />
                <span>Games run on a separate origin in a sandboxed frame — never on this page.</span>
              </div>
              <div className="auth-point">
                <Icon name="upload" size={17} />
                <span>Developer builds are validated before they enter the review queue.</span>
              </div>
              <div className="auth-point">
                <Icon name="monitor" size={17} />
                <span>Big-screen rooms pair this display with phones as controllers.</span>
              </div>
            </div>
          </div>

          <div className="auth-card">
            <h2>Welcome back</h2>
            <p>Continue with Google, or use the email and password you registered.</p>
            {error ? <div className="form-error auth-error">{error}</div> : null}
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
  );
}

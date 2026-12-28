import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { GamerMascot } from '../components/BrandArt';
import { Icon } from '../components/Icons';
import { googleAuthErrorMessage } from '../lib/firebase';

interface LocationState {
  from?: string;
}

export function Register() {
  const { user, register, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const from = (location.state as LocationState | null)?.from;
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isDeveloper, setIsDeveloper] = useState(params.get('developer') === '1');
  const [studioName, setStudioName] = useState('');
  const [website, setWebsite] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  useEffect(() => {
    if (user) navigate(from && from.startsWith('/') ? from : user.developerId ? '/developer' : '/', { replace: true });
  }, [user, from, navigate]);

  const signUpWithGoogle = async () => {
    setGoogleBusy(true);
    setError('');
    try {
      const next = await loginWithGoogle();
      navigate(from && from.startsWith('/') ? from : next.developerId ? '/developer' : '/', { replace: true });
    } catch (err) {
      setError(googleAuthErrorMessage(err));
    } finally {
      setGoogleBusy(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (password.length < 10) {
      setError('Use at least 10 characters for your password.');
      return;
    }
    if (isDeveloper && studioName.trim().length < 2) {
      setError('Your studio name must be at least 2 characters.');
      return;
    }
    setBusy(true);
    try {
      const next = await register({
        email: email.trim(),
        password,
        displayName: displayName.trim(),
        studioName: isDeveloper ? studioName.trim() : undefined,
        website: isDeveloper && website.trim() ? website.trim() : undefined,
      });
      navigate(from && from.startsWith('/') ? from : next.developerId ? '/developer' : '/', { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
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
              <p className="eyebrow">Create an account</p>
              <h1>Play for free. Publish when you are ready.</h1>
              <p>
                Make a player account in a moment. If you build games, open a studio and submit browser builds for
                review from the same account.
              </p>
              <div className="auth-points">
                <div className="auth-point">
                  <Icon name="play" size={17} />
                  <span>Instant browser play, no downloads or launchers.</span>
                </div>
                <div className="auth-point">
                  <Icon name="upload" size={17} />
                  <span>Developer builds are validated before they enter review.</span>
                </div>
                <div className="auth-point">
                  <Icon name="shield" size={17} />
                  <span>Publishing and moderation controls stay on the server.</span>
                </div>
              </div>
            </div>
          </div>

          <div className="auth-panel">
            <div className="auth-card">
              <nav className="auth-mode-tabs" aria-label="Account access">
                <Link to="/login">Login</Link>
                <Link className="active" aria-current="page" to="/register">Sign up</Link>
              </nav>
              <p className="eyebrow">Get started</p>
              <h2>Create your account</h2>
              <p>Start with Google, or use email and a password.</p>
              {error ? <div className="form-error auth-error" role="alert">{error}</div> : null}
              <GoogleSignInButton
                onClick={signUpWithGoogle}
                busy={googleBusy}
                disabled={busy}
                label="Sign up with Google"
              />
              <div className="auth-divider" role="separator">
                <span>or use email</span>
              </div>
              <form className="form" onSubmit={submit}>
                <div className="field">
                  <label htmlFor="register-name">Display name</label>
                  <input
                    id="register-name"
                    className="input"
                    autoComplete="name"
                    required
                    minLength={2}
                    maxLength={60}
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="register-email">Email</label>
                  <input
                    id="register-email"
                    className="input"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="register-password">Password</label>
                  <input
                    id="register-password"
                    className="input"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={10}
                    maxLength={200}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <span className="field-hint">At least 10 characters. Stored as a salted scrypt hash.</span>
                </div>
                <label className="check" style={{ width: 'fit-content' }}>
                  <input type="checkbox" checked={isDeveloper} onChange={(event) => setIsDeveloper(event.target.checked)} />
                  I want to submit games as a developer
                </label>
                {isDeveloper ? (
                  <>
                    <div className="field">
                      <label htmlFor="register-studio">Studio name</label>
                      <input
                        id="register-studio"
                        className="input"
                        required
                        minLength={2}
                        maxLength={80}
                        value={studioName}
                        onChange={(event) => setStudioName(event.target.value)}
                        placeholder="e.g. Cartel Play"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="register-website">Website (optional)</label>
                      <input
                        id="register-website"
                        className="input"
                        maxLength={200}
                        value={website}
                        onChange={(event) => setWebsite(event.target.value)}
                        placeholder="https://..."
                      />
                    </div>
                  </>
                ) : null}
                <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
                  {busy ? 'Creating account…' : 'Create account'}
                </button>
              </form>
              <p className="auth-switch">
                Already have an account? <Link to="/login">Sign in</Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

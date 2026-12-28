import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth, hasRole } from '../context/AuthContext';
import { Icon } from '../components/Icons';

export function DeveloperApply() {
  const { user, ready, becomeDeveloper } = useAuth();
  const navigate = useNavigate();
  const [studioName, setStudioName] = useState(user?.studioName ?? '');
  const [website, setWebsite] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (ready && user && hasRole(user, 'DEVELOPER', 'ADMIN', 'SUPER_ADMIN')) {
    return (
      <div className="page developer-apply-page">
        <div className="container" style={{ maxWidth: 700, paddingTop: 48 }}>
          <div className="panel" style={{ textAlign: 'center', padding: 40 }}>
            <h1 style={{ fontSize: 28 }}>Your studio is already open</h1>
            <p className="muted" style={{ margin: '10px auto 20px' }}>
              {user.studioName ?? 'This account'} can submit games from the developer console.
            </p>
            <Link to="/developer" className="btn btn-primary">
              Open the console
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) {
      navigate('/login', { state: { from: '/developer/apply' } });
      return;
    }
    if (studioName.trim().length < 2) {
      setError('Give your studio a name of at least 2 characters.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await becomeDeveloper({ studioName: studioName.trim(), website: website.trim() || undefined });
      navigate('/developer');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page developer-apply-page">
      <div className="container" style={{ maxWidth: 860, paddingTop: 40 }}>
        <div className="auth-page" style={{ minHeight: 'auto', padding: 0, gridTemplateColumns: '1fr' }}>
          <div className="panel" style={{ padding: 32 }}>
            <p className="eyebrow">Developer access</p>
            <h1 style={{ fontSize: 32, letterSpacing: '-0.03em', marginTop: 8 }}>Open your studio</h1>
            <p className="muted" style={{ marginTop: 10, maxWidth: 600 }}>
              Submitting games is free. Your studio name is shown on every listing you publish, and every build is
              reviewed by a human before it appears in the catalogue.
            </p>

            {!user ? (
              <div className="inline-actions" style={{ marginTop: 22 }}>
                <Link to="/register?developer=1" className="btn btn-primary">
                  Create a developer account
                </Link>
                <Link to="/login" state={{ from: '/developer/apply' }} className="btn btn-secondary">
                  Sign in first
                </Link>
              </div>
            ) : (
              <form className="form" style={{ marginTop: 22, maxWidth: 480 }} onSubmit={submit}>
                {error ? <div className="form-error">{error}</div> : null}
                <div className="field">
                  <label htmlFor="apply-studio">Studio name</label>
                  <input
                    id="apply-studio"
                    className="input"
                    required
                    minLength={2}
                    maxLength={80}
                    value={studioName}
                    onChange={(event) => setStudioName(event.target.value)}
                    placeholder="e.g. Northlight Games"
                  />
                  <span className="field-hint">Shown on your game pages. You can be a solo developer.</span>
                </div>
                <div className="field">
                  <label htmlFor="apply-website">Website (optional)</label>
                  <input
                    id="apply-website"
                    className="input"
                    maxLength={200}
                    value={website}
                    onChange={(event) => setWebsite(event.target.value)}
                    placeholder="https://…"
                  />
                </div>
                <div className="callout">
                  <Icon name="shield" size={16} />
                  <span>
                    Opening a studio grants the DEVELOPER role. Admin roles are separate and are never granted by this
                    form.
                  </span>
                </div>
                <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
                  {busy ? 'Opening studio…' : 'Open my studio'}
                </button>
              </form>
            )}

            <div className="divider" />
            <div className="check-list">
              <div className="check-item ok">
                <Icon name="check" size={15} />
                <span>Upload ZIP builds, artwork and an optional private source bundle.</span>
              </div>
              <div className="check-item ok">
                <Icon name="check" size={15} />
                <span>Track pending, approved and rejected submissions with in-app notifications.</span>
              </div>
              <div className="check-item ok">
                <Icon name="check" size={15} />
                <span>Resubmit rejected builds without losing the review history.</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

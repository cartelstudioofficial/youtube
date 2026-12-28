import { Link, useNavigate } from 'react-router-dom';
import { hasRole, useAuth } from '../context/AuthContext';
import { Icon } from '../components/Icons';
import { PageLoading } from '../components/Skeleton';

export function Account() {
  const { user, ready, logout } = useAuth();
  const navigate = useNavigate();

  if (!ready) {
    return (
      <div className="page account-page">
        <PageLoading label="Loading your account" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="page account-page">
        <div className="container">
          <div className="empty account-signout-card">
            <span className="account-signout-mark" aria-hidden="true">
              <Icon name="gamepad" size={21} />
            </span>
            <p className="eyebrow account-signout-kicker">Your Cartel Play account</p>
            <strong>You are signed out</strong>
            <p>Sign in to manage your account, submissions and notifications.</p>
            <Link to="/login" className="btn btn-primary btn-sm">
              Sign in
            </Link>
            <Link to="/" className="account-signout-back">Back to the launcher <Icon name="arrow-right" size={14} /></Link>
          </div>
        </div>
      </div>
    );
  }

  const isDeveloper = hasRole(user, 'DEVELOPER', 'ADMIN', 'SUPER_ADMIN');
  const isAdmin = hasRole(user, 'ADMIN', 'SUPER_ADMIN');

  return (
    <div className="page account-page">
      <div className="container" style={{ maxWidth: 900 }}>
        <header className="console-head">
          <div>
            <p className="eyebrow">Your account</p>
            <h1>{user.displayName}</h1>
            <p>{user.email}</p>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={async () => {
              await logout();
              navigate('/');
            }}
          >
            <Icon name="logout" size={15} />
            Sign out
          </button>
        </header>

        <div className="stat-grid" style={{ marginBottom: 20 }}>
          <div className="stat-card">
            <small>Account</small>
            <strong>{user.roles.includes('SUPER_ADMIN') ? 'Owner' : isAdmin ? 'Admin' : isDeveloper ? 'Developer' : 'Player'}</strong>
            <span className="delta">{user.roles.join(' · ')}</span>
          </div>
          <div className="stat-card">
            <small>Studio</small>
            <strong>{user.studioName ?? '—'}</strong>
            <span className="delta">{user.developerStatus ? user.developerStatus.toLowerCase() : 'No developer studio'}</span>
          </div>
          <div className="stat-card">
            <small>Developer console</small>
            <strong>{isDeveloper ? 'Open' : 'Locked'}</strong>
            <span className="delta">Role-checked on every request</span>
          </div>
        </div>

        <div className="panel" style={{ marginBottom: 16 }}>
          <div className="panel-head">
            <h3>Workspaces</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {isDeveloper ? (
              <Link to="/developer" className="play-mode-card">
                <span className="play-mode-icon">
                  <Icon name="upload" size={18} />
                </span>
                <span style={{ flex: 1 }}>
                  <strong>Developer console</strong>
                  <span>Submit builds, follow review status and preview packages.</span>
                </span>
                <Icon name="chevron-right" size={16} />
              </Link>
            ) : (
              <Link to="/developer/apply" className="play-mode-card">
                <span className="play-mode-icon">
                  <Icon name="spark" size={18} />
                </span>
                <span style={{ flex: 1 }}>
                  <strong>Become a developer</strong>
                  <span>Create a studio and submit your first browser game.</span>
                </span>
                <Icon name="chevron-right" size={16} />
              </Link>
            )}
            {isAdmin ? (
              <Link to="/admin" className="play-mode-card">
                <span className="play-mode-icon">
                  <Icon name="shield" size={18} />
                </span>
                <span style={{ flex: 1 }}>
                  <strong>Admin console</strong>
                  <span>Review submissions, publish or reject builds and manage the catalogue.</span>
                </span>
                <Icon name="chevron-right" size={16} />
              </Link>
            ) : null}
            <Link to="/games" className="play-mode-card">
              <span className="play-mode-icon">
                <Icon name="grid" size={18} />
              </span>
              <span style={{ flex: 1 }}>
                <strong>Browse games</strong>
                <span>Everything currently published on Cartel Play.</span>
              </span>
              <Icon name="chevron-right" size={16} />
            </Link>
          </div>
        </div>

        <div className="callout">
          <Icon name="shield" size={16} />
          <span>
            Sessions are HTTP-only cookies. Privileged writes use a matching CSRF token and server-side role checks:
            nothing shown in this page can grant permissions the API would not accept.
          </span>
        </div>
      </div>
    </div>
  );
}

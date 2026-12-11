import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { hasRole, useAuth } from '../context/AuthContext';
import { PageLoading } from '../components/Skeleton';
import { Icon } from '../components/Icons';

const LINKS = [
  { to: '/developer', label: 'Overview', icon: 'grid' as const, end: true },
  { to: '/developer/submissions', label: 'Submissions', icon: 'upload' as const },
  { to: '/developer/new', label: 'New submission', icon: 'plus' as const },
  { to: '/developer/games', label: 'Your games', icon: 'gamepad' as const },
  { to: '/developer/docs', label: 'Build guide', icon: 'shield' as const },
];

export function DeveloperLayout() {
  const { user, ready } = useAuth();
  const location = useLocation();

  if (!ready) {
    return (
      <div className="page">
        <PageLoading label="Checking your studio access" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }

  if (!hasRole(user, 'DEVELOPER', 'ADMIN', 'SUPER_ADMIN')) {
    return (
      <div className="page">
        <div className="container" style={{ maxWidth: 760, paddingTop: 48 }}>
          <div className="panel" style={{ textAlign: 'center', padding: 40 }}>
            <span className="play-mode-icon" style={{ margin: '0 auto 16px', width: 52, height: 52 }}>
              <Icon name="spark" size={24} />
            </span>
            <h1 style={{ fontSize: 30, letterSpacing: '-0.03em' }}>Open a developer studio</h1>
            <p className="muted" style={{ maxWidth: 460, margin: '12px auto 20px' }}>
              Your account is a player account. Add a studio name to unlock the submission console — your builds will
              be validated and queued for review like any external developer.
            </p>
            <div className="inline-actions" style={{ justifyContent: 'center' }}>
              <Link to="/developer/apply" className="btn btn-primary">
                Create a developer studio
              </Link>
              <Link to="/" className="btn btn-ghost">
                Back to games
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="container console">
        <header className="console-head">
          <div>
            <p className="eyebrow">Developer console</p>
            <h1>{user.studioName ?? 'Cartel Studio'}</h1>
            <p>
              {user.email}
              {user.developerStatus && user.developerStatus !== 'ACTIVE' ? ` · ${user.developerStatus}` : ' · Active studio'}
            </p>
          </div>
          <div className="inline-actions">
            <Link to="/games" className="btn btn-secondary btn-sm">
              View catalogue
            </Link>
            <Link to="/developer/new" className="btn btn-primary btn-sm">
              <Icon name="upload" size={15} />
              Submit a game
            </Link>
          </div>
        </header>

        {user.developerStatus === 'SUSPENDED' ? (
          <div className="form-error" style={{ marginBottom: 18 }}>
            This studio is suspended. Uploads and resubmissions are blocked until Cartel Studio lifts the suspension.
          </div>
        ) : null}

        <div className="console-grid">
          <nav className="side-nav" aria-label="Developer console">
            {LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) => (isActive ? 'active' : '')}
              >
                <Icon name={link.icon} size={16} />
                {link.label}
              </NavLink>
            ))}
          </nav>
          <div style={{ minWidth: 0 }}>
            <Outlet />
          </div>
        </div>
      </div>
    </div>
  );
}

import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { hasRole, useAuth } from '../context/AuthContext';
import { PageLoading } from '../components/Skeleton';
import { Icon } from '../components/Icons';

const LINKS = [
  { to: '/admin', label: 'Overview', icon: 'grid' as const, end: true },
  { to: '/admin/submissions', label: 'Review queue', icon: 'clock' as const },
  { to: '/admin/games', label: 'Games', icon: 'gamepad' as const },
  { to: '/admin/new-game', label: 'Add game', icon: 'plus' as const },
  { to: '/admin/developers', label: 'Developers', icon: 'users' as const },
  { to: '/admin/categories', label: 'Categories', icon: 'grid' as const },
  { to: '/admin/reports', label: 'Reports', icon: 'flag' as const },
  { to: '/admin/settings', label: 'Settings', icon: 'settings' as const },
];

export function AdminLayout() {
  const { user, ready } = useAuth();
  const location = useLocation();

  if (!ready) {
    return (
      <div className="page">
        <PageLoading label="Checking admin access" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }

  if (!hasRole(user, 'ADMIN', 'SUPER_ADMIN')) {
    return (
      <div className="page">
        <div className="container" style={{ maxWidth: 620, paddingTop: 60 }}>
          <div className="panel" style={{ textAlign: 'center', padding: 40 }}>
            <Icon name="shield" size={34} />
            <h1 style={{ fontSize: 26, marginTop: 12 }}>Admin access required</h1>
            <p className="muted" style={{ marginTop: 8 }}>
              Your account does not have a moderation role. Role checks run on the server; this page cannot grant
              access.
            </p>
            <Link to="/" className="btn btn-secondary btn-sm" style={{ marginTop: 18 }}>
              Back to games
            </Link>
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
            <p className="eyebrow">Cartel Studio admin</p>
            <h1>Platform control</h1>
            <p>
              {user.displayName} · {user.roles.join(' · ')}
            </p>
          </div>
          <div className="inline-actions">
            <Link to="/" className="btn btn-secondary btn-sm">
              View storefront
            </Link>
            <Link to="/admin/new-game" className="btn btn-primary btn-sm">
              <Icon name="plus" size={14} />
              Add internal game
            </Link>
          </div>
        </header>

        <div className="console-grid">
          <nav className="side-nav" aria-label="Admin console">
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

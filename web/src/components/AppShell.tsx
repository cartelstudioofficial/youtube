import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, hasRole } from '../context/AuthContext';
import { AmbientBackground } from './AmbientBackground';
import { Logo } from './Logo';
import { Icon } from './Icons';
import { NotificationBell } from './NotificationBell';
import { OnlineBadge } from './OnlineBadge';

function AccountMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const handler = (event: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  if (!user) {
    return (
      <Link to="/login" className="btn btn-secondary btn-sm desktop-only" style={{ height: 38 }}>
        Sign in
      </Link>
    );
  }

  return (
    <div className="account-menu" ref={wrap}>
      <button
        type="button"
        className="avatar"
        aria-label="Account menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {(user.displayName || user.email).slice(0, 2)}
      </button>
      {open ? (
        <div className="menu-pop">
          <div className="menu-pop-head">
            <strong>{user.displayName}</strong>
            <span>{user.email}</span>
          </div>
          <Link to="/account" className="menu-item" onClick={() => setOpen(false)}>
            <Icon name="users" size={16} />
            Your account
          </Link>
          {hasRole(user, 'DEVELOPER', 'ADMIN', 'SUPER_ADMIN') ? (
            <Link to="/developer" className="menu-item" onClick={() => setOpen(false)}>
              <Icon name="upload" size={16} />
              Developer console
            </Link>
          ) : (
            <Link to="/developer/apply" className="menu-item" onClick={() => setOpen(false)}>
              <Icon name="upload" size={16} />
              Become a developer
            </Link>
          )}
          {hasRole(user, 'ADMIN', 'SUPER_ADMIN') ? (
            <Link to="/admin" className="menu-item" onClick={() => setOpen(false)}>
              <Icon name="shield" size={16} />
              Admin console
            </Link>
          ) : null}
          <div className="menu-sep" />
          <button
            type="button"
            className="menu-item danger"
            onClick={async () => {
              setOpen(false);
              await logout();
              navigate('/');
            }}
          >
            <Icon name="logout" size={16} />
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (location.pathname === '/games') {
      const params = new URLSearchParams(location.search);
      setQuery(params.get('q') ?? '');
    }
  }, [location.pathname, location.search]);

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = query.trim();
    navigate(trimmed ? `/games?q=${encodeURIComponent(trimmed)}` : '/games');
  };

  const params = new URLSearchParams(location.search);
  const onGames = location.pathname === '/games';
  const bigScreenActive = onGames && params.get('mode') === 'bigscreen';
  const mobileActive = onGames && !bigScreenActive && (params.get('device') ?? '').toUpperCase() === 'MOBILE';
  const browseActive = onGames && !bigScreenActive && !mobileActive;

  return (
    <>
      <AmbientBackground />
      <header className="site-header">
        <div className="container">
          <Logo />
          <nav className="main-nav" aria-label="Main navigation">
            <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : '')}>
              Discover
            </NavLink>
            <Link to="/games" className={browseActive ? 'active' : ''}>
              Browse
            </Link>
            <Link to="/games?mode=bigscreen" className={bigScreenActive ? 'active' : ''}>
              Big screen
            </Link>
            <Link to="/games?device=MOBILE" className={mobileActive ? 'active' : ''}>
              Mobile
            </Link>
            <NavLink to="/console" className={({ isActive }) => (isActive ? 'active' : '')}>
              Console
            </NavLink>
          </nav>
          <form className="header-search" role="search" onSubmit={submitSearch}>
            <Icon name="search" size={16} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search games"
              aria-label="Search games"
            />
          </form>
          <div className="header-actions">
            <OnlineBadge />
            <Link to="/developer" className="btn btn-secondary btn-sm desktop-only">
              Submit a game
            </Link>
            {user ? <NotificationBell userId={user.id} /> : null}
            <AccountMenu />
          </div>
        </div>
      </header>

      <main className="app-main" key={location.pathname}>{children}</main>

      <footer className="site-footer">
        <div className="container">
          <div className="footer-grid">
            <div className="footer-brand">
              <Logo />
              <p>
                Instant browser games, hand-picked by Cartel Studio. Play alone, share a keyboard or turn your phones
                into controllers.
              </p>
            </div>
            <div className="footer-cols">
              <div className="footer-col">
                <h4>Play</h4>
                <Link to="/games">All games</Link>
                <Link to="/games?mode=bigscreen">Big screen</Link>
                <Link to="/games?device=MOBILE">Mobile ready</Link>
                <Link to="/games?sort=newest">New releases</Link>
                <Link to="/console">Phone console</Link>
              </div>
              <div className="footer-col">
                <h4>Developers</h4>
                <Link to="/developer">Console</Link>
                <Link to="/developer/docs">SDK docs</Link>
                <Link to="/developer/apply">Apply</Link>
              </div>
              <div className="footer-col">
                <h4>Platform</h4>
                <Link to="/account">Account</Link>
                <Link to="/admin">Admin</Link>
                <a href="/api/health">Status</a>
              </div>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} Cartel Studio. All games are original works.</span>
            <span>Built for browsers. No downloads, ever.</span>
          </div>
        </div>
      </footer>

      <nav className="mobile-tabbar" aria-label="Mobile navigation">
        <NavLink to="/" end>
          <Icon name="grid" size={19} />
          <span>Discover</span>
        </NavLink>
        <Link to="/games" className={browseActive ? 'active' : ''}>
          <Icon name="search" size={19} />
          <span>Browse</span>
        </Link>
        <Link to="/games?mode=bigscreen" className={bigScreenActive ? 'active' : ''}>
          <Icon name="monitor" size={19} />
          <span>Big screen</span>
        </Link>
        <NavLink to={user ? '/account' : '/login'}>
          <Icon name="users" size={19} />
          <span>{user ? 'Account' : 'Sign in'}</span>
        </NavLink>
      </nav>
    </>
  );
}

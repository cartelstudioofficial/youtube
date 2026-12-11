import { Link } from 'react-router-dom';
import { useEffect } from 'react';
import { Icon } from '../components/Icons';

export function NotFound() {
  useEffect(() => {
    document.title = 'Page not found · Cartel Play';
  }, []);

  return (
    <div className="page">
      <div className="container" style={{ maxWidth: 620, paddingTop: 80 }}>
        <div className="empty" style={{ padding: '60px 24px' }}>
          <Icon name="gamepad" size={34} />
          <h1 style={{ fontSize: 30, letterSpacing: '-0.03em', marginTop: 12 }}>This screen is empty</h1>
          <p>That page does not exist, or the game was unpublished.</p>
          <div className="inline-actions" style={{ justifyContent: 'center' }}>
            <Link to="/" className="btn btn-primary">
              Back to the store
            </Link>
            <Link to="/games" className="btn btn-ghost">
              Browse games
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

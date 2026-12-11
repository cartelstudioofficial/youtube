import { Link } from 'react-router-dom';

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="brand" aria-label="CARTEL PLAY home">
      <span className="brand-mark" aria-hidden="true" />
      <span className="brand-word">
        <strong>CARTEL PLAY</strong>
        <span>Cartel Studio</span>
      </span>
    </Link>
  );
}

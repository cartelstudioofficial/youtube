import { Link } from 'react-router-dom';

export function CartelEmblem({ size = 32, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="ce-g1" x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFD27D" />
          <stop offset="0.55" stopColor="#F36A4F" />
          <stop offset="1" stopColor="#9B2E39" />
        </linearGradient>
        <linearGradient id="ce-g2" x1="18" y1="18" x2="46" y2="46" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFF0CF" stopOpacity="0.95" />
          <stop offset="1" stopColor="#FFA287" stopOpacity="0.75" />
        </linearGradient>
      </defs>
      <path
        d="M32 4L54 14V32C54 45 45.5 54.5 32 60C18.5 54.5 10 45 10 32V14L32 4Z"
        fill="#1A1820"
        stroke="url(#ce-g1)"
        strokeWidth="2.2"
      />
      <path
        d="M32 11.5L47.5 18.5V32C47.5 41.5 41.2 48.8 32 53C22.8 48.8 16.5 41.5 16.5 32V18.5L32 11.5Z"
        stroke="url(#ce-g1)"
        strokeOpacity="0.35"
        strokeWidth="1.2"
      />
      <path
        d="M39.5 24.5C37.7 22.3 35.1 21 32.1 21C26.6 21 22.5 25.6 22.5 32C22.5 38.4 26.6 43 32.1 43C35.2 43 37.9 41.6 39.7 39.2"
        stroke="url(#ce-g2)"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path d="M32 27L36.5 32L32 37L27.5 32L32 27Z" fill="#FFD27D" />
      <path d="M32 4V11.5M32 53V60M10 32H16.5M47.5 32H54" stroke="#A792D8" strokeOpacity="0.28" strokeWidth="1" />
    </svg>
  );
}

export function Logo({ to = '/', showWordmark = true }: { to?: string; showWordmark?: boolean }) {
  return (
    <Link to={to} className="brand" aria-label="CARTEL PLAY home">
      <span className="brand-mark-wrap" aria-hidden="true">
        <CartelEmblem size={38} />
      </span>
      {showWordmark ? (
        <span className="brand-word">
          <strong>CARTEL PLAY</strong>
          <span>Cartel Studio</span>
        </span>
      ) : null}
    </Link>
  );
}

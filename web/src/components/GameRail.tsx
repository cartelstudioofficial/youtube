import { useRef, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import type { Game } from '../lib/types';
import { GameCard } from './GameCard';
import { Icon } from './Icons';

export function SectionHead({
  title,
  subtitle,
  href,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  href?: string;
  action?: string;
  children?: ReactNode;
}) {
  return (
    <div className="section-head">
      <div className="section-head-text">
        <h2>{title}</h2>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {children}
      {href ? (
        <Link to={href} className="section-link">
          {action ?? 'View all'}
          <Icon name="arrow-right" size={14} />
        </Link>
      ) : null}
    </div>
  );
}

export function GameRail({ games, trackRef }: { games: Game[]; trackRef?: RefObject<HTMLDivElement> }) {
  if (!games.length) return null;
  return (
    <div className="rail">
      <div className="rail-track" ref={trackRef}>
        {games.map((game) => (
          <GameCard key={game.id} game={game} />
        ))}
      </div>
    </div>
  );
}

export function GameSection({
  title,
  subtitle,
  games,
  href,
  action,
}: {
  title: string;
  subtitle?: string;
  games: Game[];
  href?: string;
  action?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  if (!games.length) return null;

  const scroll = (direction: number) => {
    const node = track.current;
    if (!node) return;
    node.scrollBy({ left: direction * Math.max(260, node.clientWidth * 0.72), behavior: 'smooth' });
  };

  return (
    <section className="section">
      <SectionHead title={title} subtitle={subtitle} href={href} action={action}>
        <span className="badge neutral">{games.length}</span>
        <div className="rail-nav">
          <button type="button" onClick={() => scroll(-1)} aria-label="Scroll left">
            <Icon name="arrow-left" size={15} />
          </button>
          <button type="button" onClick={() => scroll(1)} aria-label="Scroll right">
            <Icon name="arrow-right" size={15} />
          </button>
        </div>
      </SectionHead>
      <GameRail games={games} trackRef={track} />
    </section>
  );
}

import { Link } from 'react-router-dom';
import type { Game } from '../lib/types';
import { formatCount, timeAgo } from '../lib/format';
import { Icon } from './Icons';
import { GameArtworkPreview } from './GameArtworkPreview';

function isNew(publishedAt: string | null): boolean {
  if (!publishedAt) return false;
  return Date.now() - new Date(publishedAt).getTime() < 1000 * 60 * 60 * 24 * 21;
}

export function GameCard({ game }: { game: Game }) {
  return (
    <Link to={`/game/${game.slug}`} className="game-card" aria-label={`${game.name} — ${game.shortDescription}`}>
      <div className="game-card-media">
        <GameArtworkPreview game={game} />
        <div className="game-card-badges">
          {game.supportsBigScreen ? <span className="badge">Big screen</span> : null}
          {isNew(game.publishedAt) && !game.supportsBigScreen ? <span className="badge neutral">New</span> : null}
        </div>
        <span className="game-card-play" aria-hidden="true">
          <Icon name="play" size={15} />
        </span>
      </div>
      <div className="game-card-body">
        <div className="game-card-title">
          <h3>{game.name}</h3>
          <span>
            <Icon name="users" size={12} />
            {game.playerMax > 1 ? `${game.playerMin}–${game.playerMax}` : '1'}
          </span>
        </div>
        <div className="game-card-meta">
          <span>{game.category.name}</span>
          <span className="dot" />
          <span>{game.playsCount > 0 ? `${formatCount(game.playsCount)} plays` : timeAgo(game.publishedAt)}</span>
        </div>
      </div>
    </Link>
  );
}

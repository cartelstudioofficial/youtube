import { Link } from 'react-router-dom';
import type { Game } from '../lib/types';
import { Icon } from './Icons';
import { GameArtworkPreview } from './GameArtworkPreview';

export function HomeTile({ game }: { game: Game }) {
  return (
    <Link to={`/game/${game.slug}`} className="home-tile" aria-label={`${game.name} — ${game.shortDescription}`}>
      <div className="home-tile-art">
        <GameArtworkPreview game={game} />
        <div className="home-tile-shade" />
        <span className="home-tile-badge">{game.supportsBigScreen ? <><Icon name="monitor" size={12} /> BIG SCREEN READY</> : <><Icon name="gamepad" size={12} /> {game.category.name}</>}</span>
        <span className="home-tile-open"><Icon name="arrow-right" size={16} /></span>
        <div className="home-tile-body">
          <span className="home-tile-category">{game.supportsMultiplayer ? 'SQUAD UP' : 'SOLO RUN'} <b>·</b> {game.category.name}</span>
          <h3>{game.name}</h3>
          <span className="home-tile-enter">VIEW GAME <i>↗</i></span>
        </div>
      </div>
    </Link>
  );
}


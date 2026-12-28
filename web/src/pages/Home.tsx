import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import type { Game, HomeData } from '../lib/types';
import { useCatalogueEvents } from '../lib/realtime';
import { ErrorState } from '../components/Skeleton';
import { Icon } from '../components/Icons';
import { GameArtworkPreview } from '../components/GameArtworkPreview';
import { BrandLoading } from '../components/BrandLoading';

type Genre = 'all' | 'action' | 'racing' | 'strategy' | 'horror';

function gameMatchesGenre(game: Game, genre: Genre) {
  return genre === 'all' || `${game.category.slug} ${game.category.name}`.toLowerCase().includes(genre);
}

export function Home() {
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState('');
  const [featureIndex, setFeatureIndex] = useState(0);
  const [genre, setGenre] = useState<Genre>('all');
  const navigate = useNavigate();

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await api.get<HomeData>('/home', signal);
      setData(result);
      setError('');
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useCatalogueEvents(() => { void load(); });

  const featured = data?.featured.length ? data.featured : data?.popular ?? data?.trending ?? [];
  const current = featured.length ? featured[featureIndex % featured.length] : null;
  const trending = useMemo(() => {
    const seen = new Set<string>(current ? [current.id] : []);
    return [...(data?.trending ?? []), ...(data?.popular ?? [])].filter((game) => {
      if (seen.has(game.id)) return false;
      seen.add(game.id);
      return true;
    }).slice(0, 3);
  }, [data?.trending, data?.popular, current]);
  const popular = useMemo(() => {
    const source = data?.popular.length ? data.popular : data?.trending ?? [];
    return source.filter((game) => gameMatchesGenre(game, genre)).slice(0, 5);
  }, [data?.popular, data?.trending, genre]);

  useEffect(() => {
    if (featured.length < 2) return;
    const timer = window.setInterval(() => setFeatureIndex((index) => (index + 1) % featured.length), 8500);
    return () => window.clearInterval(timer);
  }, [featured.length]);

  if (error) return <div className="container" style={{ paddingTop: 40 }}><ErrorState title="The arcade is taking a breather" message={error} onRetry={() => void load()} /></div>;
  if (!data) return <BrandLoading className="home-hero-loading" label="Loading Cartel Play" />;

  return (
    <div className="page stitch-home">
      <div className="stitch-home-shell">
        <div className="stitch-home-main">
          <section className="stitch-feature-row" aria-label="Featured and trending games">
            {current ? (
              <article className="stitch-hero">
                <div className="stitch-hero-art"><GameArtworkPreview game={current} className="stitch-hero-preview" autoPlay /></div>
                <div className="stitch-hero-scrim" />
                <div className="stitch-hero-content">
                  <div className="stitch-hero-tags"><span><Icon name="phone" size={14} /> {current.supportsMultiplayer ? 'Phone Controller Ready' : 'Instant browser play'}</span><b>{Math.max(1, current.playerMax)}+ playing</b></div>
                  <div className="stitch-hero-copy"><h1>{current.name.toUpperCase()}</h1><h2>{current.supportsMultiplayer ? 'PLAY TOGETHER. WIN BIG.' : 'PLAY. DISCOVER. REPEAT.'}</h2><p>{current.shortDescription}</p></div>
                  <div className="stitch-hero-actions"><div><button type="button" className="stitch-primary-button" onClick={() => navigate(`/play/${current.slug}`)}><Icon name="play" size={17} /> Play now</button><Link to={`/game/${current.slug}`} className="stitch-secondary-button"><Icon name="eye" size={16} /> Game details</Link></div><div className="stitch-hero-arrows"><button type="button" aria-label="Previous featured game" onClick={() => setFeatureIndex((featureIndex - 1 + featured.length) % featured.length)}><Icon name="arrow-left" size={18} /></button><button type="button" aria-label="Next featured game" onClick={() => setFeatureIndex((featureIndex + 1) % featured.length)}><Icon name="chevron-right" size={18} /></button></div></div>
                </div>
                <div className="stitch-hero-dots">{featured.slice(0, 6).map((game, index) => <button key={game.id} type="button" className={index === featureIndex % Math.min(featured.length, 6) ? 'active' : ''} onClick={() => setFeatureIndex(index)} aria-label={`Show ${game.name}`} />)}</div>
              </article>
            ) : <article className="stitch-hero stitch-empty"><h1>Find your next game.</h1><Link to="/games" className="stitch-primary-button">Browse games <Icon name="arrow-right" size={16} /></Link></article>}

            <aside className="stitch-trending"><div className="stitch-section-title"><h2><Icon name="spark" size={18} /> Trending now</h2><Link to="/games" aria-label="View all games"><Icon name="arrow-right" size={16} /></Link></div><div className="stitch-trending-list">{trending.map((game) => <Link key={game.id} to={`/game/${game.slug}`} className="stitch-trending-card"><span className="stitch-round-art"><GameArtworkPreview game={game} className="stitch-trending-preview" /></span><span><strong>{game.name}</strong><small>{game.category.name} · {game.supportsMultiplayer ? 'Squad up' : 'Play now'}</small></span><Icon name="chevron-right" size={15} /></Link>)}{!trending.length ? <p className="home-empty-inline">New games are on the way.</p> : null}</div></aside>
          </section>

          <section className="stitch-popular" aria-label="Popular games"><div className="stitch-popular-head"><div className="stitch-section-title"><h2><Icon name="gamepad" size={20} /> Popular games</h2></div><div className="stitch-genre-pills" role="tablist" aria-label="Filter games by genre">{(['all', 'action', 'racing', 'strategy', 'horror'] as Genre[]).map((item) => <button key={item} type="button" className={genre === item ? 'active' : ''} onClick={() => setGenre(item)}>{item[0].toUpperCase() + item.slice(1)}</button>)}</div><Link className="stitch-view-all" to="/games">View all <Icon name="arrow-right" size={15} /></Link></div><div className="stitch-game-grid">{popular.map((game) => <Link key={game.id} to={`/game/${game.slug}`} className="stitch-game-card"><span className="stitch-game-art"><GameArtworkPreview game={game} /><span className="stitch-game-open"><Icon name="arrow-right" size={15} /></span></span><span className="stitch-game-info"><strong>{game.name}</strong><small>{game.supportsMultiplayer ? `${game.playerMax} players · ` : ''}{game.category.name}</small></span></Link>)}{!popular.length ? <p className="home-empty-inline">No games in this genre yet.</p> : null}</div></section>
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import type { HomeData } from '../lib/types';
import { useCatalogueEvents } from '../lib/realtime';
import { RailSkeleton, ErrorState } from '../components/Skeleton';
import { GameSection, SectionHead } from '../components/GameRail';
import { GameCard } from '../components/GameCard';
import { Icon } from '../components/Icons';

export function Home() {
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState('');
  const [featureIndex, setFeatureIndex] = useState(0);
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

  useCatalogueEvents(() => {
    void load();
  });

  const featured = data?.featured ?? [];
  const current = featured.length ? featured[featureIndex % featured.length] : null;

  useEffect(() => {
    if (featured.length < 2) return;
    const timer = window.setInterval(() => {
      setFeatureIndex((index) => (index + 1) % featured.length);
    }, 8500);
    return () => window.clearInterval(timer);
  }, [featured.length]);

  if (error) {
    return (
      <div className="container" style={{ paddingTop: 40 }}>
        <ErrorState title="The catalogue did not load" message={error} onRetry={() => void load()} />
      </div>
    );
  }

  return (
    <div className="page">
      <div className="container">
        <section className="hero">
          {current ? (
            <div className="hero-shell">
              {current.bannerUrl || current.coverUrl ? (
                <div
                  key={`media-${current.id}`}
                  className="hero-media"
                  style={{ backgroundImage: `url(${current.bannerUrl ?? current.coverUrl})` }}
                  role="img"
                  aria-label={`${current.name} artwork`}
                />
              ) : null}
              {featured.length > 1 ? <div className="hero-timer" key={featureIndex} aria-hidden="true" /> : null}
              <div className="hero-side">
                <span className="badge">Featured</span>
                {current.supportsBigScreen ? <span className="badge neutral">Big screen</span> : null}
              </div>
              <div className="hero-content" key={`content-${current.id}`}>
                <div className="hero-kicker">
                  <span className="live-dot" aria-hidden="true" />
                  <span>Featured now</span>
                </div>
                <h1>{current.name}</h1>
                <p>{current.shortDescription}</p>
                <div className="hero-meta">
                  <span>
                    {current.playerMax > 1 ? `${current.playerMin}–${current.playerMax} players` : 'Single player'}
                  </span>
                  <span className="sep" aria-hidden="true" />
                  <span>{current.category.name}</span>
                  <span className="sep" aria-hidden="true" />
                  <span>{current.studioLabel}</span>
                </div>
                <div className="hero-actions">
                  <button type="button" className="btn btn-primary btn-lg" onClick={() => navigate(`/play/${current.slug}`)}>
                    <Icon name="play" size={16} />
                    Play now
                  </button>
                  <Link to={`/game/${current.slug}`} className="btn btn-ghost btn-lg">
                    Game details
                  </Link>
                  {current.supportsBigScreen ? (
                    <Link to={`/bigscreen/${current.slug}`} className="btn btn-secondary btn-lg vendor-hide">
                      <Icon name="monitor" size={16} />
                      Host a room
                    </Link>
                  ) : null}
                </div>
              </div>
              {featured.length > 1 ? (
                <div className="hero-dots" aria-label="Featured games">
                  {featured.map((game, index) => (
                    <button
                      key={game.id}
                      type="button"
                      className={index === featureIndex % featured.length ? 'active' : ''}
                      aria-label={`Show ${game.name}`}
                      aria-current={index === featureIndex % featured.length}
                      onClick={() => setFeatureIndex(index)}
                    >
                      {index === featureIndex % featured.length ? <span className="dot-fill" /> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="skeleton" style={{ height: 430, borderRadius: 28 }} />
          )}

          {data?.categories?.length ? (
            <div className="chip-row" style={{ marginTop: 18 }}>
              {data.categories
                .filter((category) => category.count > 0)
                .map((category) => (
                  <Link key={category.slug} to={`/games?category=${category.slug}`} className="chip">
                    {category.name}
                    <span style={{ color: 'var(--muted-2)', marginLeft: 6 }}>{category.count}</span>
                  </Link>
                ))}
            </div>
          ) : null}
        </section>

        {!data ? (
          <>
            <section className="section">
              <div className="section-head">
                <div className="skeleton" style={{ height: 26, width: 200 }} />
              </div>
              <RailSkeleton />
            </section>
            <section className="section">
              <div className="section-head">
                <div className="skeleton" style={{ height: 26, width: 160 }} />
              </div>
              <RailSkeleton />
            </section>
          </>
        ) : null}

        {data ? (
          <>
            <GameSection title="Trending this week" subtitle="What people are playing right now" games={data.trending} href="/games?sort=popular" />
            <GameSection title="New releases" subtitle="Fresh builds, published through review" games={data.newReleases} href="/games?sort=newest" />
            <GameSection title="Popular all-time" games={data.popular} href="/games?sort=popular" />
            <GameSection
              title="Big screen, phone controllers"
              subtitle="Host a room, scan the code, play together"
              games={data.bigScreen}
              href="/games?mode=bigscreen"
            />

            {data.action.length ? (
              <section className="section">
                <SectionHead title="Action" subtitle="Reflexes, movement, momentum" href="/games?category=action" />
                <div className="game-grid">
                  {data.action.slice(0, 8).map((game) => (
                    <GameCard key={game.id} game={game} />
                  ))}
                </div>
              </section>
            ) : null}

            {data.puzzle.length ? (
              <section className="section">
                <SectionHead title="Puzzle" subtitle="Slow down and think it through" href="/games?category=puzzle" />
                <div className="game-grid">
                  {data.puzzle.slice(0, 8).map((game) => (
                    <GameCard key={game.id} game={game} />
                  ))}
                </div>
              </section>
            ) : null}

            {data.arcade.length ? (
              <section className="section">
                <SectionHead title="Arcade" subtitle="Short rounds, high scores" href="/games?category=arcade" />
                <div className="game-grid">
                  {data.arcade.slice(0, 8).map((game) => (
                    <GameCard key={game.id} game={game} />
                  ))}
                </div>
              </section>
            ) : null}

            <GameSection title="Multiplayer" subtitle="Share the screen or the room" games={data.multiplayer} href="/games?mode=multiplayer" />
            <GameSection title="Mobile supported" subtitle="Built for touch, plays in portrait or landscape" games={data.mobile} href="/games?device=MOBILE" />
            <GameSection title="Recently added" games={data.recentlyAdded} href="/games?sort=newest" />
          </>
        ) : null}

        {data && !data.trending.length && !data.newReleases.length ? (
          <div className="empty" style={{ marginTop: 48 }}>
            <strong>No games published yet</strong>
            <p>The catalogue is empty. Once the first build is approved it will appear here instantly.</p>
            <Link to="/developer" className="btn btn-secondary btn-sm">
              Open the developer console
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { formatDate, formatCount } from '../lib/format';
import { ErrorState, PageLoading } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { Icon } from '../components/Icons';

interface DeveloperGame {
  id: string;
  slug: string;
  name: string;
  status: string;
  playsCount: number;
  publishedAt: string | null;
  coverUrl: string | null;
  bannerUrl: string | null;
  category: string;
}

export function DeveloperGames() {
  const [games, setGames] = useState<DeveloperGame[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await api.get<{ games: DeveloperGame[] }>('/developer/games', signal);
      setGames(result.games);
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

  if (error) return <ErrorState title="Games did not load" message={error} onRetry={() => void load()} />;
  if (!games) return <PageLoading label="Loading your games" />;

  return (
    <div>
      <div className="panel-head" style={{ marginBottom: 16 }}>
        <div>
          <h2 style={{ fontSize: 22, letterSpacing: '-0.02em' }}>Published games</h2>
          <p className="small muted">Public titles owned by your studio.</p>
        </div>
        <Link to="/developer/new" className="btn btn-secondary btn-sm">
          <Icon name="plus" size={14} />
          Submit another
        </Link>
      </div>

      {games.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Game</th>
                <th>Status</th>
                <th>Plays</th>
                <th>Published</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {games.map((game) => (
                <tr key={game.id}>
                  <td>
                    <div className="cell-game">
                      {game.coverUrl ? <img src={game.coverUrl} alt="" /> : <span style={{ width: 42 }} />}
                      <div>
                        <strong>{game.name}</strong>
                        <span>{game.category}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <StatusBadge status={game.status} />
                  </td>
                  <td>{formatCount(game.playsCount)}</td>
                  <td className="small muted">{formatDate(game.publishedAt)}</td>
                  <td>
                    <div className="row-actions">
                      {game.status === 'PUBLISHED' ? (
                        <Link to={`/game/${game.slug}`} className="btn btn-ghost btn-sm">
                          <Icon name="external" size={13} />
                          View
                        </Link>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">
          <Icon name="gamepad" size={26} />
          <strong>No published games yet</strong>
          <p>Once a submission is approved and published, it appears here with live play counts.</p>
          <Link to="/developer/new" className="btn btn-primary btn-sm">
            Submit a game
          </Link>
        </div>
      )}
    </div>
  );
}

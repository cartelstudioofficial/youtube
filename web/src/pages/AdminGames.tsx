import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, queryString } from '../lib/api';
import type { AdminGame } from '../lib/types';
import { formatCount, timeAgo } from '../lib/format';
import { ErrorState, PageLoading } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { Icon } from '../components/Icons';
import { useToast } from '../context/ToastContext';

interface ListResponse {
  games: AdminGame[];
  total: number;
  page: number;
  pages: number;
}

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'PUBLISHED', label: 'Published' },
  { value: 'UNPUBLISHED', label: 'Unpublished' },
];

export function AdminGames() {
  const [params, setParams] = useSearchParams();
  const { toast } = useToast();
  const status = params.get('status') ?? '';
  const q = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);
  const [search, setSearch] = useState(q);
  const [data, setData] = useState<ListResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      try {
        const result = await api.get<ListResponse>(
          `/admin/games${queryString({ status: status || undefined, q: q || undefined, page, limit: 20 })}`,
          signal,
        );
        setData(result);
        setError('');
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [status, q, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const applyParam = (key: string, value: string, drop: string[] = []) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    for (const entry of drop) next.delete(entry);
    setParams(next);
  };

  const togglePublished = async (game: AdminGame) => {
    setBusyId(game.id);
    try {
      const nextStatus = game.status === 'PUBLISHED' ? 'UNPUBLISHED' : 'PUBLISHED';
      await api.patch(`/admin/games/${encodeURIComponent(game.id)}`, { status: nextStatus });
      toast(
        nextStatus === 'PUBLISHED'
          ? `${game.name} is live in the catalogue.`
          : `${game.name} was unpublished and removed from the storefront.`,
        'success',
      );
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusyId('');
    }
  };

  const toggleFeatured = async (game: AdminGame) => {
    setBusyId(game.id);
    try {
      await api.patch(`/admin/games/${encodeURIComponent(game.id)}`, { featured: !game.featured });
      toast(game.featured ? `${game.name} removed from featured.` : `${game.name} is now featured.`, 'success');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusyId('');
    }
  };

  const preview = async (game: AdminGame) => {
    const popup = window.open('about:blank', '_blank');
    setBusyId(game.id);
    try {
      const access = await api.post<{ url: string }>(`/admin/games/${encodeURIComponent(game.id)}/preview-access`);
      if (popup) {
        popup.opener = null;
        popup.location.replace(access.url);
      } else {
        window.open(access.url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      popup?.close();
      toast((err as Error).message, 'error');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div>
      <div className="panel-head" style={{ marginBottom: 16 }}>
        <div>
          <h2 style={{ fontSize: 22, letterSpacing: '-0.02em' }}>Games catalogue</h2>
          <p className="small muted">Publish, unpublish, feature and preview any build on the platform.</p>
        </div>
        <Link to="/admin/new-game" className="btn btn-primary btn-sm">
          <Icon name="plus" size={14} />
          Add game
        </Link>
      </div>

      <div className="toolbar" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <form
          className="search-inline"
          onSubmit={(event) => {
            event.preventDefault();
            applyParam('q', search.trim(), ['page']);
          }}
        >
          <input
            className="input"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name"
            aria-label="Search games"
          />
          <button type="submit" className="btn btn-secondary btn-sm">
            <Icon name="search" size={14} />
            Search
          </button>
        </form>
        <div className="sub-tabs" style={{ margin: 0 }}>
          {FILTERS.map((filter) => (
            <button
              key={filter.value}
              type="button"
              className={status === filter.value ? 'active' : ''}
              onClick={() => applyParam('status', filter.value, ['page'])}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <ErrorState title="Games did not load" message={error} onRetry={() => void load()} />
      ) : loading && !data ? (
        <PageLoading label="Loading games" />
      ) : data && data.games.length ? (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Game</th>
                  <th>Status</th>
                  <th>Plays</th>
                  <th>Created</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.games.map((game) => (
                  <tr key={game.id}>
                    <td>
                      <div className="cell-game">
                        {game.coverUrl ? <img src={game.coverUrl} alt="" /> : <span style={{ width: 42 }} />}
                        <div>
                          <strong>{game.name}</strong>
                          <span>
                            {game.slug} · {game.category.name} · {game.developer}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <StatusBadge status={game.status} />
                        {game.featured ? <span className="badge">Featured</span> : null}
                      </div>
                    </td>
                    <td>{formatCount(game.playsCount)}</td>
                    <td className="small muted">{timeAgo(game.createdAt)}</td>
                    <td>
                      <div className="row-actions" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        {game.status === 'PUBLISHED' ? (
                          <Link to={`/game/${game.slug}`} className="btn btn-ghost btn-sm" target="_blank" rel="noreferrer">
                            <Icon name="external" size={13} />
                            View
                          </Link>
                        ) : null}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => void preview(game)}
                          disabled={busyId === game.id}
                        >
                          <Icon name="eye" size={13} />
                          Preview
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => void toggleFeatured(game)}
                          disabled={busyId === game.id}
                        >
                          <Icon name="star" size={13} />
                          {game.featured ? 'Unfeature' : 'Feature'}
                        </button>
                        <button
                          type="button"
                          className={`btn ${game.status === 'PUBLISHED' ? 'btn-ghost' : 'btn-primary'} btn-sm`}
                          onClick={() => void togglePublished(game)}
                          disabled={busyId === game.id}
                        >
                          <Icon name={game.status === 'PUBLISHED' ? 'x' : 'check'} size={13} />
                          {game.status === 'PUBLISHED' ? 'Unpublish' : 'Publish'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.pages > 1 ? (
            <div className="pagination">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => applyParam('page', String(page - 1))}
              >
                <Icon name="arrow-left" size={14} />
              </button>
              <span className="small muted">
                Page {data.page} of {data.pages}
              </span>
              <button
                type="button"
                disabled={page >= data.pages}
                onClick={() => applyParam('page', String(page + 1))}
              >
                <Icon name="arrow-right" size={14} />
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <div className="empty">
          <Icon name="gamepad" size={26} />
          <strong>No games match this view</strong>
          <p>Change the search or filter, or add an internal game.</p>
          <Link to="/admin/new-game" className="btn btn-secondary btn-sm">
            Add a game
          </Link>
        </div>
      )}
    </div>
  );
}

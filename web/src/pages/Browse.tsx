import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, queryString } from '../lib/api';
import type { CategoryWithCount, GameList } from '../lib/types';
import { useCatalogueEvents } from '../lib/realtime';
import { GameCard } from '../components/GameCard';
import { GridSkeleton, ErrorState } from '../components/Skeleton';
import { Icon } from '../components/Icons';

const MODES = [
  { value: '', label: 'All modes' },
  { value: 'solo', label: 'Solo' },
  { value: 'multiplayer', label: 'Multiplayer' },
  { value: 'bigscreen', label: 'Big screen' },
  { value: 'mobile', label: 'Mobile ready' },
];

const SORTS = [
  { value: '', label: 'Featured' },
  { value: 'popular', label: 'Most played' },
  { value: 'newest', label: 'Newest' },
  { value: 'az', label: 'A–Z' },
];

export function Browse() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<GameList | null>(null);
  const [categories, setCategories] = useState<CategoryWithCount[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(params.get('q') ?? '');
  const searchTimer = useRef<number | null>(null);

  const category = params.get('category') ?? '';
  const mode = params.get('mode') ?? '';
  const device = params.get('device') ?? '';
  const sort = params.get('sort') ?? '';
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);

  const queryKey = params.toString();

  const load = async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const result = await api.get<GameList>(
        `/games${queryString({ q: params.get('q') ?? '', category, mode, device, sort, page, limit: 24 })}`,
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
  };

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey]);

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ categories: CategoryWithCount[] }>('/home')
      .then((home) => {
        if (!cancelled) setCategories(home.categories ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useCatalogueEvents(() => {
    void load();
  });

  const update = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: false });
  };

  useEffect(() => {
    const current = params.get('q') ?? '';
    if (current !== search) setSearch(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey]);

  const onSearchChange = (value: string) => {
    setSearch(value);
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => {
      update({ q: value.trim() || undefined });
    }, 320);
  };

  const activeFilters = useMemo(() => {
    return [category, mode, device, sort].filter(Boolean).length + (params.get('q') ? 1 : 0);
  }, [category, mode, device, sort, params]);

  return (
    <div className="page">
      <div className="container">
        <header className="browse-head">
          <p className="eyebrow">Catalogue</p>
          <h1>{mode === 'bigscreen' ? 'Big screen games' : device === 'MOBILE' ? 'Mobile ready games' : 'Find your next game'}</h1>
          <p>
            Every title is an original browser build, reviewed before it goes live. No installs, no launchers — press
            play and it runs.
          </p>
        </header>

        <div className="filter-bar">
          <div className="search-field">
            <Icon name="search" size={16} />
            <input
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search titles, descriptions…"
              aria-label="Search games"
            />
            {search ? (
              <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => onSearchChange('')} aria-label="Clear search">
                <Icon name="close" size={13} />
              </button>
            ) : null}
          </div>
          <select
            className="select"
            value={category}
            onChange={(event) => update({ category: event.target.value || undefined })}
            aria-label="Filter by category"
          >
            <option value="">All categories</option>
            {categories.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name} ({item.count})
              </option>
            ))}
          </select>
          <select className="select" value={mode} onChange={(event) => update({ mode: event.target.value || undefined })} aria-label="Filter by play mode">
            {MODES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          <select className="select" value={device} onChange={(event) => update({ device: event.target.value || undefined })} aria-label="Filter by device">
            <option value="">Any device</option>
            <option value="DESKTOP">Desktop</option>
            <option value="TABLET">Tablet</option>
            <option value="MOBILE">Mobile</option>
          </select>
          <select className="select" value={sort} onChange={(event) => update({ sort: event.target.value || undefined })} aria-label="Sort games">
            {SORTS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          {activeFilters ? (
            <button type="button" className="text-btn" onClick={() => setParams(new URLSearchParams())}>
              Reset
            </button>
          ) : null}
        </div>

        <div className="chip-row" style={{ marginBottom: 22 }}>
          <button type="button" className={`chip ${!category ? 'active' : ''}`} onClick={() => update({ category: undefined })}>
            All
          </button>
          {categories.map((item) => (
            <button
              key={item.slug}
              type="button"
              className={`chip ${category === item.slug ? 'active' : ''}`}
              onClick={() => update({ category: item.slug })}
            >
              {item.name}
            </button>
          ))}
        </div>

        {error ? (
          <ErrorState title="Could not load games" message={error} onRetry={() => void load()} />
        ) : loading && !data ? (
          <GridSkeleton count={12} />
        ) : data && data.items.length ? (
          <>
            <div className="meta-row" style={{ marginBottom: 14 }}>
              <span>
                {data.total} {data.total === 1 ? 'game' : 'games'}
              </span>
              {params.get('q') ? <span>for “{params.get('q')}”</span> : null}
            </div>
            <div className="game-grid">
              {data.items.map((game) => (
                <GameCard key={game.id} game={game} />
              ))}
            </div>
            {data.pages > 1 ? (
              <div className="pagination">
                <button type="button" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })} aria-label="Previous page">
                  <Icon name="arrow-left" size={14} />
                </button>
                {pageWindow(page, data.pages).map((value, index) =>
                  value === '…' ? (
                    <span key={`gap-${index}`} style={{ color: 'var(--muted-2)', padding: '0 4px' }}>
                      …
                    </span>
                  ) : (
                    <button
                      key={value}
                      type="button"
                      className={value === page ? 'active' : ''}
                      onClick={() => update({ page: String(value) })}
                    >
                      {value}
                    </button>
                  ),
                )}
                <button type="button" disabled={page >= data.pages} onClick={() => update({ page: String(page + 1) })} aria-label="Next page">
                  <Icon name="arrow-right" size={14} />
                </button>
              </div>
            ) : null}
          </>
        ) : (
          <div className="empty">
            <Icon name="search" size={26} />
            <strong>No games matched those filters</strong>
            <p>Try a different search term, category or play mode. The catalogue updates live when new builds are approved.</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setParams(new URLSearchParams())}>
              Clear filters
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function pageWindow(page: number, pages: number): (number | '…')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, index) => index + 1);
  const result: (number | '…')[] = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(pages - 1, page + 1);
  if (start > 2) result.push('…');
  for (let value = start; value <= end; value += 1) result.push(value);
  if (end < pages - 1) result.push('…');
  result.push(pages);
  return result;
}

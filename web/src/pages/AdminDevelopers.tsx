import { useCallback, useEffect, useState } from 'react';
import { api, queryString } from '../lib/api';
import type { DeveloperSummary } from '../lib/types';
import { formatDate } from '../lib/format';
import { ErrorState, PageLoading } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { Icon } from '../components/Icons';
import { useToast } from '../context/ToastContext';

interface ListResponse {
  developers: DeveloperSummary[];
  total: number;
  page: number;
  pages: number;
}

export function AdminDevelopers() {
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ListResponse | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const result = await api.get<ListResponse>(`/admin/developers${queryString({ page })}`, signal);
        setData(result);
        setError('');
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError((err as Error).message);
      }
    },
    [page],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const setStatus = async (developer: DeveloperSummary, status: 'ACTIVE' | 'SUSPENDED') => {
    setBusyId(developer.id);
    try {
      await api.patch(`/admin/developers/${encodeURIComponent(developer.id)}`, { status });
      toast(
        status === 'SUSPENDED'
          ? `${developer.studioName} suspended. Uploads and resubmissions are blocked.`
          : `${developer.studioName} reactivated.`,
        'success',
      );
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusyId('');
    }
  };

  if (error) return <ErrorState title="Developers did not load" message={error} onRetry={() => void load()} />;
  if (!data) return <PageLoading label="Loading developers" />;

  return (
    <div>
      <div className="panel-head" style={{ marginBottom: 16 }}>
        <div>
          <h2 style={{ fontSize: 22, letterSpacing: '-0.02em' }}>Developers</h2>
          <p className="small muted">Studios with accounts. Suspension blocks uploads and resubmissions.</p>
        </div>
      </div>

      {data.developers.length ? (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Studio</th>
                  <th>Status</th>
                  <th>Submissions</th>
                  <th>Published</th>
                  <th>Joined</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.developers.map((developer) => (
                  <tr key={developer.id}>
                    <td>
                      <strong>{developer.studioName}</strong>
                      <div className="small muted">
                        {developer.displayName} · {developer.email}
                      </div>
                      {developer.website ? (
                        <a href={developer.website} className="small" target="_blank" rel="noreferrer">
                          {developer.website}
                        </a>
                      ) : null}
                    </td>
                    <td>
                      <StatusBadge status={developer.status} />
                    </td>
                    <td>{developer.submissions}</td>
                    <td>{developer.publishedGames}</td>
                    <td className="small muted">{formatDate(developer.createdAt)}</td>
                    <td>
                      <div className="row-actions">
                        {developer.status === 'ACTIVE' ? (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={busyId === developer.id}
                            onClick={() => void setStatus(developer, 'SUSPENDED')}
                          >
                            Suspend
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busyId === developer.id}
                            onClick={() => void setStatus(developer, 'ACTIVE')}
                          >
                            Reactivate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.pages > 1 ? (
            <div className="pagination">
              <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
                <Icon name="arrow-left" size={14} />
              </button>
              <span className="small muted">
                Page {data.page} of {data.pages}
              </span>
              <button type="button" disabled={page >= data.pages} onClick={() => setPage((value) => value + 1)}>
                <Icon name="arrow-right" size={14} />
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <div className="empty">
          <Icon name="users" size={26} />
          <strong>No developer studios</strong>
          <p>Studios appear here when an account registers as a developer.</p>
        </div>
      )}
    </div>
  );
}

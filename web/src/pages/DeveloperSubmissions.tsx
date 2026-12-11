import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, queryString } from '../lib/api';
import type { Submission } from '../lib/types';
import { timeAgo } from '../lib/format';
import { ErrorState, PageLoading } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { Icon } from '../components/Icons';

const TABS = [
  { value: '', label: 'All' },
  { value: 'PENDING_REVIEW', label: 'Pending' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'DRAFT', label: 'Drafts' },
];

interface ListResponse {
  submissions: Submission[];
  total: number;
  page: number;
  pages: number;
}

export function DeveloperSubmissions() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? '';
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);
  const [data, setData] = useState<ListResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      try {
        const result = await api.get<ListResponse>(
          `/developer/submissions${queryString({ status: status || undefined, page, limit: 20 })}`,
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
    [status, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const setStatus = (value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set('status', value);
    else next.delete('status');
    next.delete('page');
    setParams(next);
  };

  return (
    <div>
      <div className="panel-head" style={{ marginBottom: 16 }}>
        <div>
          <h2 style={{ fontSize: 22, letterSpacing: '-0.02em' }}>Submissions</h2>
          <p className="small muted">Every build and its current review state.</p>
        </div>
        <Link to="/developer/new" className="btn btn-primary btn-sm">
          <Icon name="plus" size={14} />
          New submission
        </Link>
      </div>

      <div className="sub-tabs">
        {TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            className={status === tab.value ? 'active' : ''}
            onClick={() => setStatus(tab.value)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error ? (
        <ErrorState title="Submissions did not load" message={error} onRetry={() => void load()} />
      ) : loading && !data ? (
        <PageLoading label="Loading submissions" />
      ) : data && data.submissions.length ? (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Game</th>
                  <th>Status</th>
                  <th>Build</th>
                  <th>Submitted</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.submissions.map((submission) => (
                  <tr key={submission.id}>
                    <td>
                      <div className="cell-game">
                        {submission.coverUrl ? <img src={submission.coverUrl} alt="" /> : <span style={{ width: 42 }} />}
                        <div>
                          <strong>{submission.name}</strong>
                          <span>
                            {submission.publicId} · {submission.category?.name ?? '—'}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={submission.status} />
                    </td>
                    <td>
                      <span className="small muted">{(submission.package.bytes / 1024 / 1024).toFixed(2)} MB</span>
                    </td>
                    <td>
                      <span className="small muted">
                        {timeAgo(submission.submittedAt ?? submission.createdAt)}
                      </span>
                    </td>
                    <td>
                      <div className="row-actions">
                        <Link to={`/developer/submissions/${submission.id}`} className="btn btn-ghost btn-sm">
                          Open
                        </Link>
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
                onClick={() => {
                  const next = new URLSearchParams(params);
                  next.set('page', String(page - 1));
                  setParams(next);
                }}
              >
                <Icon name="arrow-left" size={14} />
              </button>
              <span className="small muted">
                Page {data.page} of {data.pages}
              </span>
              <button
                type="button"
                disabled={page >= data.pages}
                onClick={() => {
                  const next = new URLSearchParams(params);
                  next.set('page', String(page + 1));
                  setParams(next);
                }}
              >
                <Icon name="arrow-right" size={14} />
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <div className="empty">
          <Icon name="upload" size={26} />
          <strong>No submissions in this view</strong>
          <p>Upload a build to start the review pipeline, or switch to another status.</p>
          <Link to="/developer/new" className="btn btn-secondary btn-sm">
            Submit a game
          </Link>
        </div>
      )}
    </div>
  );
}

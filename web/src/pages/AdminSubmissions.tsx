import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, queryString } from '../lib/api';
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

interface AdminSubmissionRow {
  id: string;
  publicId: string;
  name: string;
  status: string;
  coverUrl: string | null;
  category: string;
  players: number[];
  playModes: string[];
  studioName: string;
  developerEmail: string;
  submittedAt: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

interface ListResponse {
  submissions: AdminSubmissionRow[];
  total: number;
  page: number;
  pages: number;
}

export function AdminSubmissions() {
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
          `/admin/submissions${queryString({ status: status || undefined, page, limit: 20 })}`,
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
          <h2 style={{ fontSize: 22, letterSpacing: '-0.02em' }}>Review queue</h2>
          <p className="small muted">Every decision is stored as a review event.</p>
        </div>
        <Link to="/admin/new-game" className="btn btn-secondary btn-sm">
          <Icon name="plus" size={14} />
          Add internal game
        </Link>
      </div>

      <div className="sub-tabs">
        {TABS.map((tab) => (
          <button key={tab.value} type="button" className={status === tab.value ? 'active' : ''} onClick={() => setStatus(tab.value)}>
            {tab.label}
          </button>
        ))}
      </div>

      {error ? (
        <ErrorState title="Submissions did not load" message={error} onRetry={() => void load()} />
      ) : loading && !data ? (
        <PageLoading label="Loading review queue" />
      ) : data && data.submissions.length ? (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Submission</th>
                  <th>Developer</th>
                  <th>Status</th>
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
                          <strong>
                            <Link to={`/admin/submissions/${submission.id}`}>{submission.name}</Link>
                          </strong>
                          <span>
                            {submission.publicId} · {submission.category}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <strong style={{ fontSize: 12.5 }}>{submission.studioName}</strong>
                      <div className="small muted">{submission.developerEmail}</div>
                    </td>
                    <td>
                      <StatusBadge status={submission.status} />
                    </td>
                    <td className="small muted">{timeAgo(submission.submittedAt ?? submission.createdAt)}</td>
                    <td>
                      <div className="row-actions">
                        <Link to={`/admin/submissions/${submission.id}`} className="btn btn-ghost btn-sm">
                          Review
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
          <Icon name="check" size={26} />
          <strong>The queue is clear</strong>
          <p>No submissions match this status. New builds appear here immediately after validation.</p>
        </div>
      )}
    </div>
  );
}

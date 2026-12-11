import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { timeAgo } from '../lib/format';
import { ErrorState, PageLoading } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { Icon } from '../components/Icons';
import { useToast } from '../context/ToastContext';

interface Report {
  id: string;
  reason: string;
  details: string | null;
  status: string;
  reporterEmail: string | null;
  createdAt: string;
  game: { name: string; slug: string; coverUrl: string | null };
}

const TABS = [
  { value: 'OPEN', label: 'Open' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'DISMISSED', label: 'Dismissed' },
  { value: 'ALL', label: 'All' },
];

export function AdminReports() {
  const { toast } = useToast();
  const [status, setStatus] = useState('OPEN');
  const [reports, setReports] = useState<Report[] | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const result = await api.get<{ reports: Report[] }>(`/admin/reports?status=${encodeURIComponent(status)}`, signal);
        setReports(result.reports);
        setError('');
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError((err as Error).message);
      }
    },
    [status],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const resolve = async (report: Report, next: 'RESOLVED' | 'DISMISSED' | 'OPEN') => {
    setBusyId(report.id);
    try {
      await api.patch(`/admin/reports/${encodeURIComponent(report.id)}`, { status: next });
      toast(`Report ${next.toLowerCase()}.`, 'success');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div>
      <div className="panel-head" style={{ marginBottom: 16 }}>
        <div>
          <h2 style={{ fontSize: 22, letterSpacing: '-0.02em' }}>Reports</h2>
          <p className="small muted">Player reports submitted from game pages. Resolve after reviewing the build.</p>
        </div>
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
        <ErrorState title="Reports did not load" message={error} onRetry={() => void load()} />
      ) : !reports ? (
        <PageLoading label="Loading reports" />
      ) : reports.length ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {reports.map((report) => (
            <div key={report.id} className="panel" style={{ padding: 16 }}>
              <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                {report.game.coverUrl ? (
                  <img
                    src={report.game.coverUrl}
                    alt=""
                    style={{ width: 58, height: 40, objectFit: 'cover', borderRadius: 6, flexShrink: 0 }}
                  />
                ) : (
                  <span className="play-mode-icon">
                    <Icon name="flag" size={16} />
                  </span>
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong>{report.game.name}</strong>
                    <StatusBadge status={report.status} />
                    <span className="badge neutral">{report.reason.toLowerCase().replace('_', ' ')}</span>
                    <span className="small muted" style={{ marginLeft: 'auto' }}>
                      {timeAgo(report.createdAt)}
                    </span>
                  </div>
                  {report.details ? (
                    <p className="small" style={{ marginTop: 6 }}>
                      {report.details}
                    </p>
                  ) : (
                    <p className="small muted" style={{ marginTop: 6 }}>
                      No extra details supplied.
                    </p>
                  )}
                  <div className="small muted" style={{ marginTop: 4 }}>
                    {report.reporterEmail ? `Reporter: ${report.reporterEmail}` : 'Anonymous report'}
                  </div>
                  <div className="inline-actions" style={{ marginTop: 10 }}>
                    <Link to={`/game/${report.game.slug}`} className="btn btn-ghost btn-sm" target="_blank" rel="noreferrer">
                      <Icon name="external" size={13} />
                      Open game
                    </Link>
                    {report.status !== 'RESOLVED' ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busyId === report.id}
                        onClick={() => void resolve(report, 'RESOLVED')}
                      >
                        <Icon name="check" size={13} />
                        Resolve
                      </button>
                    ) : null}
                    {report.status !== 'DISMISSED' ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={busyId === report.id}
                        onClick={() => void resolve(report, 'DISMISSED')}
                      >
                        Dismiss
                      </button>
                    ) : null}
                    {report.status !== 'OPEN' ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={busyId === report.id}
                        onClick={() => void resolve(report, 'OPEN')}
                      >
                        Reopen
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty">
          <Icon name="check" size={26} />
          <strong>No reports in this view</strong>
          <p>Player reports from game pages arrive here.</p>
        </div>
      )}
    </div>
  );
}

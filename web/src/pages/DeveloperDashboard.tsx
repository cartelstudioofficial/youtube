import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import type { Submission } from '../lib/types';
import { timeAgo } from '../lib/format';
import { PageLoading, ErrorState } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { Icon } from '../components/Icons';

interface DashboardData {
  stats: {
    pending: number;
    approved: number;
    rejected: number;
    drafts: number;
    publishedGames: number;
    totalPlays: number;
    unreadNotifications: number;
  };
  recent: Submission[];
  developer: { studioName: string | null; email: string };
}

export function DeveloperDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await api.get<DashboardData>('/developer/dashboard', signal);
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

  if (error) {
    return <ErrorState title="The dashboard did not load" message={error} onRetry={() => void load()} />;
  }

  if (!data) return <PageLoading label="Loading your studio" />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="stat-grid">
        <div className="stat-card">
          <small>Pending review</small>
          <strong>{data.stats.pending}</strong>
          <span className="delta">Validated, waiting on an admin</span>
        </div>
        <div className="stat-card">
          <small>Approved</small>
          <strong>{data.stats.approved}</strong>
          <span className="delta">{data.stats.publishedGames} live game(s)</span>
        </div>
        <div className="stat-card">
          <small>Rejected</small>
          <strong>{data.stats.rejected}</strong>
          <span className="delta">Can be resubmitted</span>
        </div>
        <div className="stat-card">
          <small>Total plays</small>
          <strong>{data.stats.totalPlays.toLocaleString()}</strong>
          <span className="delta">Across published games</span>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>Recent submissions</h3>
            <p className="small muted">Every build here already passed package validation.</p>
          </div>
          <Link to="/developer/submissions" className="section-link">
            All submissions
            <Icon name="arrow-right" size={14} />
          </Link>
        </div>

        {data.recent.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {data.recent.map((submission) => (
              <Link key={submission.id} to={`/developer/submissions/${submission.id}`} className="play-mode-card">
                <span className="play-mode-icon">
                  <Icon name="gamepad" size={17} />
                </span>
                <span style={{ flex: 1 }}>
                  <strong>{submission.name}</strong>
                  <span>
                    {submission.publicId} · {submission.category?.name ?? 'Uncategorised'} ·{' '}
                    {submission.submittedAt ? `submitted ${timeAgo(submission.submittedAt)}` : `created ${timeAgo(submission.createdAt)}`}
                  </span>
                </span>
                <StatusBadge status={submission.status} />
              </Link>
            ))}
          </div>
        ) : (
          <div className="empty" style={{ padding: '34px 18px' }}>
            <strong>No submissions yet</strong>
            <p>Package an HTML5 build and submit it. Validation runs before the review queue.</p>
            <Link to="/developer/new" className="btn btn-primary btn-sm">
              Submit your first game
            </Link>
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>How review works</h3>
        </div>
        <div className="check-list">
          <div className="check-item ok">
            <Icon name="check" size={15} />
            <span>1. Your ZIP is validated on upload: entry point, file types, size limits and traversal checks.</span>
          </div>
          <div className="check-item ok">
            <Icon name="check" size={15} />
            <span>2. A moderator previews the build inside the platform using a signed, path-scoped link.</span>
          </div>
          <div className="check-item ok">
            <Icon name="check" size={15} />
            <span>3. Approve publishes atomically and appears in the catalogue immediately. Reject requires a reason.</span>
          </div>
          <div className="check-item">
            <Icon name="refresh" size={15} />
            <span>4. Rejected submissions can be resubmitted with a new build, keeping the review history.</span>
          </div>
        </div>
      </div>
    </div>
  );
}

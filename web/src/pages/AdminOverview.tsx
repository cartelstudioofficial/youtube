import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { formatCount, timeAgo } from '../lib/format';
import { ErrorState, PageLoading } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { Icon } from '../components/Icons';

interface OverviewData {
  stats: {
    pendingSubmissions: number;
    publishedGames: number;
    developers: number;
    openReports: number;
    totalPlays: number;
    submissionsThisWeek: number;
    activeRooms: number;
    connectedControllers: number;
  };
  recentSubmissions: Array<{
    id: string;
    publicId: string;
    name: string;
    status: string;
    studioName: string;
    coverUrl: string | null;
    submittedAt: string | null;
  }>;
  topGames: Array<{ id: string; slug: string; name: string; playsCount: number; coverUrl: string | null }>;
  recentReports: Array<{ id: string; reason: string; created_at: string; game_name: string; slug: string }>;
}

export function AdminOverview() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await api.get<OverviewData>('/admin/overview', signal);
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

  if (error) return <ErrorState title="The overview did not load" message={error} onRetry={() => void load()} />;
  if (!data) return <PageLoading label="Loading platform state" />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="stat-grid">
        <div className="stat-card">
          <small>Pending review</small>
          <strong>{data.stats.pendingSubmissions}</strong>
          <span className="delta">{data.stats.submissionsThisWeek} submitted this week</span>
        </div>
        <div className="stat-card">
          <small>Published games</small>
          <strong>{data.stats.publishedGames}</strong>
          <span className="delta">{formatCount(data.stats.totalPlays)} total plays</span>
        </div>
        <div className="stat-card">
          <small>Developers</small>
          <strong>{data.stats.developers}</strong>
          <span className="delta">Studios with accounts</span>
        </div>
        <div className="stat-card">
          <small>Open reports</small>
          <strong>{data.stats.openReports}</strong>
          <span className="delta">{data.stats.activeRooms} rooms · {data.stats.connectedControllers} controllers</span>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>Review queue</h3>
            <p className="small muted">Submissions waiting for a decision, newest first.</p>
          </div>
          <Link to="/admin/submissions?status=PENDING_REVIEW" className="section-link">
            Open queue
            <Icon name="arrow-right" size={14} />
          </Link>
        </div>
        {data.recentSubmissions.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {data.recentSubmissions.map((submission) => (
              <Link key={submission.id} to={`/admin/submissions/${submission.id}`} className="play-mode-card">
                {submission.coverUrl ? (
                  <img src={submission.coverUrl} alt="" style={{ width: 54, height: 36, objectFit: 'cover', borderRadius: 6 }} />
                ) : (
                  <span className="play-mode-icon">
                    <Icon name="gamepad" size={17} />
                  </span>
                )}
                <span style={{ flex: 1 }}>
                  <strong>{submission.name}</strong>
                  <span>
                    {submission.publicId} · {submission.studioName} ·{' '}
                    {submission.submittedAt ? timeAgo(submission.submittedAt) : 'not submitted'}
                  </span>
                </span>
                <StatusBadge status={submission.status} />
              </Link>
            ))}
          </div>
        ) : (
          <p className="small muted">No submissions in the queue.</p>
        )}
      </div>

      <div className="console-layout">
        <div className="detail-section">
          <h3>Top published games</h3>
          {data.topGames.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {data.topGames.map((game) => (
                <Link key={game.id} to={`/game/${game.slug}`} className="player-row">
                  <span style={{ flex: 1 }}>{game.name}</span>
                  <small style={{ color: 'var(--muted)' }}>{formatCount(game.playsCount)} plays</small>
                </Link>
              ))}
            </div>
          ) : (
            <p className="small muted">No published games yet.</p>
          )}
        </div>
        <div className="detail-section">
          <h3>Latest reports</h3>
          {data.recentReports.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {data.recentReports.map((report) => (
                <div key={report.id} className="callout">
                  <Icon name="flag" size={15} />
                  <span>
                    <strong>{report.game_name}</strong>
                    <span style={{ display: 'block', fontSize: 12 }}>
                      {report.reason.toLowerCase().replace('_', ' ')} · {timeAgo(report.created_at)}
                    </span>
                  </span>
                </div>
              ))}
              <Link to="/admin/reports" className="text-btn">
                Open reports
              </Link>
            </div>
          ) : (
            <p className="small muted">No open reports.</p>
          )}
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import type { Game } from '../lib/types';
import { formatCount, modeLabel, timeAgo } from '../lib/format';
import { Icon } from '../components/Icons';
import { PageLoading, ErrorState } from '../components/Skeleton';
import { Modal } from '../components/Modal';
import { useToast } from '../context/ToastContext';
import { cartelGameUrl, fetchCartelWarToken } from '../lib/cw';

const REPORT_REASONS = [
  { value: 'BROKEN', label: 'The game does not work' },
  { value: 'INAPPROPRIATE', label: 'Inappropriate content' },
  { value: 'COPYRIGHT', label: 'Copyright concern' },
  { value: 'MISLEADING', label: 'Misleading listing' },
  { value: 'OTHER', label: 'Something else' },
];

function playModeDescription(mode: string, game: Game): string {
  if (mode === 'SOLO') return 'Play on your own in this browser tab.';
  if (mode === 'LOCAL_MULTIPLAYER') return 'Share one keyboard or touch screen with friends.';
  return `Host the game on this screen and use up to ${game.playerMax} phones as controllers.`;
}

export function GameDetail() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [game, setGame] = useState<Game | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('BROKEN');
  const [reportDetails, setReportDetails] = useState('');
  const [reportEmail, setReportEmail] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const data = await api.get<{ game: Game }>(`/games/${encodeURIComponent(slug)}`, signal);
      setGame(data.game);
      setError('');
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const submitReport = async (event: React.FormEvent) => {
    event.preventDefault();
    setReporting(true);
    setReportError('');
    try {
      await api.post(`/games/${encodeURIComponent(slug)}/report`, {
        reason: reportReason,
        details: reportDetails.trim() || undefined,
        email: reportEmail.trim() || undefined,
      });
      setReportOpen(false);
      setReportDetails('');
      toast('Report sent to the Cartel Studio moderation team.', 'success');
    } catch (err) {
      setReportError((err as Error).message);
    } finally {
      setReporting(false);
    }
  };

  if (loading && !game) {
    return (
      <div className="page">
        <div className="container">
          <PageLoading label="Loading game" />
        </div>
      </div>
    );
  }

  if (error || !game) {
    return (
      <div className="page">
        <div className="container" style={{ paddingTop: 48 }}>
          <ErrorState
            title="Game not found"
            message={error || 'This game is not published or may have been removed.'}
            onRetry={() => void load()}
          />
          <div style={{ textAlign: 'center', marginTop: 18 }}>
            <Link to="/games" className="btn btn-secondary btn-sm">
              Browse the catalogue
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const canSolo = game.playModes.includes('SOLO');
  const canLocal = game.playModes.includes('LOCAL_MULTIPLAYER');
  const canBigScreen = game.playModes.includes('BIG_SCREEN');

  return (
    <div className="page" style={{ paddingBottom: 80 }}>
      <section className="detail-hero">
        {game.bannerUrl || game.coverUrl ? (
          <div
            className="detail-hero-bg"
            style={{ backgroundImage: `url(${game.bannerUrl ?? game.coverUrl})` }}
            aria-hidden="true"
          />
        ) : null}
        <div className="container">
          <div className="detail-hero-inner">
            <div className="detail-info">
              <div className="meta-row">
                <Link to={`/games?category=${game.category.slug}`} className="badge neutral">
                  {game.category.name}
                </Link>
                {game.supportsBigScreen ? <span className="badge">Big screen ready</span> : null}
                {game.supportsMobile ? <span className="badge neutral">Mobile</span> : null}
              </div>
              <h1 className="detail-title">{game.name}</h1>
              <p className="detail-desc">{game.shortDescription}</p>
              <div className="meta-row">
                <span className="meta-item">
                  <Icon name="users" size={14} />
                  {game.playerMax > 1 ? `${game.playerMin}–${game.playerMax} players` : 'Single player'}
                </span>
                <span className="meta-item">
                  <Icon name="play" size={13} />
                  {formatCount(game.playsCount)} plays
                </span>
                <span className="meta-item">
                  <Icon name="clock" size={14} />
                  Added {timeAgo(game.publishedAt ?? game.createdAt)}
                </span>
                <span className="meta-item">
                  <Icon name="shield" size={14} />
                  Reviewed build
                </span>
              </div>
              <div className="detail-actions">
                {canSolo ? (
                  <button type="button" className="btn btn-primary btn-lg" onClick={() => navigate(`/play/${game.slug}`)}>
                    <Icon name="play" size={16} />
                    Play now
                  </button>
                ) : null}
                {canBigScreen ? (
                  <Link to={`/bigscreen/${game.slug}`} className="btn btn-secondary btn-lg">
                    <Icon name="monitor" size={16} />
                    Big screen + phones
                  </Link>
                ) : null}
                {game.slug === 'cartel-war' && game.playerUrl ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-lg"
                    onClick={() => {
                      // Open synchronously so pop-up blockers allow the tab, then hand it the session.
                      const opened = window.open('about:blank', '_blank');
                      const target = game.playerUrl as string;
                      void fetchCartelWarToken().then((token) => {
                        const url = cartelGameUrl(target, token);
                        if (opened) {
                          try {
                            opened.opener = null;
                          } catch {
                            /* ignore */
                          }
                          opened.location.href = url;
                        } else {
                          window.open(url, '_blank', 'noopener');
                        }
                      });
                    }}
                    title="Opens the game in its own tab so you can play online with friends"
                  >
                    <Icon name="external" size={16} />
                    Online with friends
                  </button>
                ) : null}
                <button type="button" className="btn btn-ghost btn-lg" onClick={() => setReportOpen(true)}>
                  <Icon name="flag" size={15} />
                  Report
                </button>
              </div>
            </div>
            <div className="detail-cover">
              {game.coverUrl ? <img src={game.coverUrl} alt={`${game.name} cover art`} /> : null}
            </div>
          </div>
        </div>
      </section>

      <div className="container">
        <div className="detail-body">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
            <section>
              <div className="eyebrow" style={{ marginBottom: 10 }}>
                About this game
              </div>
              <div className="prose">{game.description}</div>
            </section>

            {game.screenshots.length ? (
              <section>
                <div className="eyebrow" style={{ marginBottom: 12 }}>
                  Screenshots
                </div>
                <div className="shot-row">
                  {game.screenshots.map((src) => (
                    <img key={src} src={src} alt={`${game.name} screenshot`} loading="lazy" />
                  ))}
                </div>
              </section>
            ) : null}

            <section>
              <div className="eyebrow" style={{ marginBottom: 12 }}>
                How to play
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {canSolo ? (
                  <button type="button" className="play-mode-card" onClick={() => navigate(`/play/${game.slug}`)}>
                    <span className="play-mode-icon">
                      <Icon name="gamepad" size={18} />
                    </span>
                    <span style={{ flex: 1 }}>
                      <strong>Solo</strong>
                      <span>{playModeDescription('SOLO', game)}</span>
                    </span>
                    <Icon name="chevron-right" size={16} />
                  </button>
                ) : null}
                {canLocal ? (
                  <button
                    type="button"
                    className="play-mode-card"
                    onClick={() => navigate(`/play/${game.slug}?mode=local`)}
                  >
                    <span className="play-mode-icon">
                      <Icon name="keyboard" size={18} />
                    </span>
                    <span style={{ flex: 1 }}>
                      <strong>Local multiplayer</strong>
                      <span>{playModeDescription('LOCAL_MULTIPLAYER', game)}</span>
                    </span>
                    <Icon name="chevron-right" size={16} />
                  </button>
                ) : null}
                {canBigScreen ? (
                  <Link to={`/bigscreen/${game.slug}`} className="play-mode-card">
                    <span className="play-mode-icon">
                      <Icon name="phone" size={18} />
                    </span>
                    <span style={{ flex: 1 }}>
                      <strong>Big screen + phone controllers</strong>
                      <span>{playModeDescription('BIG_SCREEN', game)}</span>
                    </span>
                    <Icon name="chevron-right" size={16} />
                  </Link>
                ) : null}
              </div>
            </section>
          </div>

          <aside style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="panel">
              <div className="panel-head">
                <h3>Details</h3>
              </div>
              <dl className="fact-list">
                <div className="fact">
                  <dt>Studio</dt>
                  <dd>{game.developer?.name ?? game.studioLabel}</dd>
                </div>
                <div className="fact">
                  <dt>Category</dt>
                  <dd>{game.category.name}</dd>
                </div>
                <div className="fact">
                  <dt>Players</dt>
                  <dd>{game.playerMax > 1 ? `${game.playerMin}–${game.playerMax}` : '1'}</dd>
                </div>
                <div className="fact">
                  <dt>Play modes</dt>
                  <dd>{game.playModes.map(modeLabel).join(', ')}</dd>
                </div>
                <div className="fact">
                  <dt>Devices</dt>
                  <dd>{game.devices.map((device) => device.charAt(0) + device.slice(1).toLowerCase()).join(', ')}</dd>
                </div>
                <div className="fact">
                  <dt>Input</dt>
                  <dd>{game.inputs.map((input) => input.replace('_', ' ').toLowerCase()).join(', ')}</dd>
                </div>
                <div className="fact">
                  <dt>Aspect ratio</dt>
                  <dd>{game.aspectRatio}</dd>
                </div>
                <div className="fact">
                  <dt>Published</dt>
                  <dd>{timeAgo(game.publishedAt)}</dd>
                </div>
              </dl>
            </div>
            <div className="callout">
              <Icon name="shield" size={16} />
              <span>
                This build was reviewed by Cartel Studio. Games run in a sandboxed frame on a separate origin and never
                load until you press play.
              </span>
            </div>
          </aside>
        </div>
      </div>

      <Modal
        open={reportOpen}
        title={`Report ${game.name}`}
        description="Reports go to the Cartel Studio moderation queue. Abuse of this form is rate limited."
        onClose={() => setReportOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setReportOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="report-form" className="btn btn-primary" disabled={reporting}>
              {reporting ? 'Sending…' : 'Send report'}
            </button>
          </>
        }
      >
        <form id="report-form" className="form" onSubmit={submitReport}>
          {reportError ? <div className="form-error">{reportError}</div> : null}
          <div className="field">
            <label htmlFor="report-reason">What is wrong?</label>
            <select
              id="report-reason"
              className="select-full"
              value={reportReason}
              onChange={(event) => setReportReason(event.target.value)}
            >
              {REPORT_REASONS.map((reason) => (
                <option key={reason.value} value={reason.value}>
                  {reason.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="report-details">Details (optional)</label>
            <textarea
              id="report-details"
              className="textarea"
              maxLength={1000}
              value={reportDetails}
              onChange={(event) => setReportDetails(event.target.value)}
              placeholder="Tell us what happened…"
            />
          </div>
          <div className="field">
            <label htmlFor="report-email">Email (optional)</label>
            <input
              id="report-email"
              className="input"
              type="email"
              maxLength={200}
              value={reportEmail}
              onChange={(event) => setReportEmail(event.target.value)}
              placeholder="you@example.com"
            />
            <span className="field-hint">Only used if we need to follow up.</span>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

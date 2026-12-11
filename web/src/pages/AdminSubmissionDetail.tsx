import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import type { SubmissionReview } from '../lib/types';
import { formatBytes, formatDate, timeAgo } from '../lib/format';
import { ErrorState, PageLoading } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { useToast } from '../context/ToastContext';

interface AdminSubmissionDetailData {
  submission: {
    id: string;
    publicId: string;
    name: string;
    slug: string;
    shortDescription: string;
    description: string;
    category: { slug: string; name: string };
    playerMin: number;
    playerMax: number;
    devices: string[];
    inputs: string[];
    playModes: string[];
    aspectRatio: string;
    coverUrl: string | null;
    bannerUrl: string | null;
    screenshots: string[];
    status: string;
    rejectionReason: string | null;
    validation: {
      ok: boolean;
      errors: string[];
      warnings: string[];
      checks: Array<{ name: string; ok: boolean; message: string }>;
      entryFile: string;
      files: Array<{ path: string; bytes: number; type: string }>;
      totalBytes: number;
      entryCount: number;
      checksum: string;
    };
    controllerConfig: unknown;
    customController: boolean;
    package: { entryFile: string; bytes: number; checksum: string; hasSource: boolean };
    developer: {
      studioName: string;
      email: string;
      name: string;
      website: string | null;
      status: string;
    };
    gameId: string | null;
    submittedAt: string | null;
    reviewedAt: string | null;
    createdAt: string;
  };
  reviews: SubmissionReview[];
}

export function AdminSubmissionDetail() {
  const { id = '' } = useParams();
  const { toast } = useToast();
  const [data, setData] = useState<AdminSubmissionDetailData | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const result = await api.get<AdminSubmissionDetailData>(`/admin/submissions/${encodeURIComponent(id)}`, signal);
        setData(result);
        setError('');
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError((err as Error).message);
      }
    },
    [id],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const openPreview = async () => {
    const popup = window.open('about:blank', '_blank');
    setBusy('preview');
    try {
      const access = await api.post<{ url: string }>(`/admin/submissions/${encodeURIComponent(id)}/preview-access`);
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
      setBusy('');
    }
  };

  const approve = async () => {
    setBusy('approve');
    try {
      const result = await api.post<{ slug: string }>(`/admin/submissions/${encodeURIComponent(id)}/approve`);
      toast('Approved and published. The catalogue updated live.', 'success');
      setNotice(`Published as /game/${result.slug}. It is live in the catalogue now.`);
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy('');
    }
  };

  const reject = async () => {
    if (reason.trim().length < 10) return;
    setBusy('reject');
    try {
      await api.post(`/admin/submissions/${encodeURIComponent(id)}/reject`, { reason: reason.trim() });
      toast('Submission rejected. Any published version was removed.', 'success');
      setRejectOpen(false);
      setReason('');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy('');
    }
  };

  if (error) return <ErrorState title="Submission did not load" message={error} onRetry={() => void load()} />;
  if (!data) return <PageLoading label="Loading submission" />;

  const { submission, reviews } = data;
  const pending = submission.status === 'PENDING_REVIEW';
  const decided = submission.status === 'APPROVED' || submission.status === 'REJECTED';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="panel-head" style={{ marginBottom: 0 }}>
        <div>
          <Link to="/admin/submissions" className="section-link" style={{ marginBottom: 6 }}>
            <Icon name="arrow-left" size={13} />
            Review queue
          </Link>
          <h2 style={{ fontSize: 25, letterSpacing: '-0.03em' }}>{submission.name}</h2>
          <p className="small muted">
            {submission.publicId} · {submission.developer.studioName} · {submission.developer.email} · submitted{' '}
            {formatDate(submission.submittedAt)}
          </p>
        </div>
        <div className="inline-actions">
          <StatusBadge status={submission.status} />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void openPreview()} disabled={busy === 'preview'}>
            <Icon name="eye" size={14} />
            {busy === 'preview' ? 'Preparing…' : 'Preview build'}
          </button>
        </div>
      </div>

      {notice ? <div className="form-success">{notice}</div> : null}
      {submission.rejectionReason ? <div className="form-error">{submission.rejectionReason}</div> : null}

      <div className="console-layout">
        <div className="detail-list">
          <div className="detail-section">
            <h3>Listing</h3>
            <p className="prose" style={{ fontSize: 13.5 }}>
              {submission.description}
            </p>
            <div className="kv" style={{ marginTop: 14 }}>
              <div>
                <span>Short description</span>
                <span>{submission.shortDescription}</span>
              </div>
              <div>
                <span>Category</span>
                <span>{submission.category.name}</span>
              </div>
              <div>
                <span>Players</span>
                <span>{submission.playerMin}–{submission.playerMax}</span>
              </div>
              <div>
                <span>Modes</span>
                <span>{submission.playModes.join(', ')}</span>
              </div>
              <div>
                <span>Devices</span>
                <span>{submission.devices.join(', ')}</span>
              </div>
              <div>
                <span>Input</span>
                <span>{submission.inputs.join(', ')}</span>
              </div>
              <div>
                <span>Aspect ratio</span>
                <span>{submission.aspectRatio}</span>
              </div>
              <div>
                <span>Custom controller</span>
                <span>{submission.customController ? 'Yes' : 'Generated'}</span>
              </div>
            </div>
          </div>

          <div className="detail-section">
            <h3>Package validation</h3>
            <div className="check-list">
              {submission.validation?.checks?.length ? (
                submission.validation.checks.map((check) => (
                  <div key={check.name} className={`check-item ${check.ok ? 'ok' : 'bad'}`}>
                    <Icon name={check.ok ? 'check' : 'x'} size={15} />
                    <span>
                      <strong>{check.name}</strong> — {check.message}
                    </span>
                  </div>
                ))
              ) : (
                <span className="small muted">No checks stored.</span>
              )}
            </div>
            <div className="kv" style={{ marginTop: 14 }}>
              <div>
                <span>Entry</span>
                <span>{submission.package.entryFile}</span>
              </div>
              <div>
                <span>Archive size</span>
                <span>{formatBytes(submission.package.bytes)}</span>
              </div>
              <div>
                <span>Extracted size</span>
                <span>{formatBytes(submission.validation?.totalBytes ?? 0)}</span>
              </div>
              <div>
                <span>Entries</span>
                <span>{submission.validation?.entryCount ?? '—'}</span>
              </div>
              <div>
                <span>Checksum</span>
                <span style={{ fontFamily: 'ui-monospace, monospace', fontSize: 11 }}>{submission.package.checksum}</span>
              </div>
              <div>
                <span>Private source</span>
                <span>{submission.package.hasSource ? 'Attached' : 'Not supplied'}</span>
              </div>
            </div>
            {submission.validation?.files?.length ? (
              <div className="file-list" style={{ marginTop: 12 }}>
                {submission.validation.files.slice(0, 60).map((file) => (
                  <div key={file.path}>
                    <span>{file.path}</span>
                    <span>{formatBytes(file.bytes)}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="detail-section">
            <h3>Review history</h3>
            {reviews.length ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {reviews.map((review, index) => (
                  <div key={`${review.createdAt}-${index}`} className="callout">
                    <Icon name={review.action.includes('reject') ? 'x' : 'check'} size={15} />
                    <span>
                      <strong>{review.action.replace(/_/g, ' ')}</strong> · {timeAgo(review.createdAt)}
                      {review.reason ? <span style={{ display: 'block', marginTop: 2 }}>{review.reason}</span> : null}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="small muted">No decisions have been recorded for this submission.</p>
            )}
          </div>

          {submission.screenshots.length ? (
            <div className="detail-section">
              <h3>Screenshots</h3>
              <div className="asset-previews">
                {submission.screenshots.map((src) => (
                  <a key={src} href={src} target="_blank" rel="noreferrer" className="asset-preview">
                    <img src={src} alt="Screenshot" />
                  </a>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <aside style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="detail-section">
            <h3>Developer</h3>
            <div className="kv">
              <div>
                <span>Studio</span>
                <span>{submission.developer.studioName}</span>
              </div>
              <div>
                <span>Account</span>
                <span>{submission.developer.name}</span>
              </div>
              <div>
                <span>Email</span>
                <span>{submission.developer.email}</span>
              </div>
              <div>
                <span>Status</span>
                <span>{submission.developer.status}</span>
              </div>
              {submission.developer.website ? (
                <div>
                  <span>Website</span>
                  <span>{submission.developer.website}</span>
                </div>
              ) : null}
            </div>
          </div>

          <div className="detail-section">
            <h3>Artwork</h3>
            {submission.coverUrl ? <img src={submission.coverUrl} alt="" style={{ borderRadius: 10, marginBottom: 8 }} /> : null}
            {submission.bannerUrl ? <img src={submission.bannerUrl} alt="" style={{ borderRadius: 10 }} /> : null}
          </div>

          <div className="detail-section">
            <h3>Decision</h3>
            {pending ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button type="button" className="btn btn-primary" onClick={() => void approve()} disabled={Boolean(busy)}>
                  <Icon name="check" size={15} />
                  {busy === 'approve' ? 'Publishing…' : 'Approve and publish'}
                </button>
                <button type="button" className="btn btn-danger" onClick={() => setRejectOpen(true)} disabled={Boolean(busy)}>
                  <Icon name="x" size={15} />
                  Reject with reason
                </button>
                <span className="field-hint">
                  Approval publishes atomically. Rejection requires a reason and removes any live version of the slug.
                </span>
              </div>
            ) : (
              <div className="kv">
                <div>
                  <span>State</span>
                  <span>{submission.status}</span>
                </div>
                <div>
                  <span>Reviewed</span>
                  <span>{formatDate(submission.reviewedAt)}</span>
                </div>
                {submission.gameId ? (
                  <div>
                    <span>Game</span>
                    <span>
                      <Link to={`/game/${submission.slug}`} className="text-btn">
                        Open public page
                      </Link>
                    </span>
                  </div>
                ) : null}
              </div>
            )}
            {decided && submission.status === 'REJECTED' ? (
              <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 8 }} onClick={() => setRejectOpen(true)}>
                Update rejection reason
              </button>
            ) : null}
          </div>
        </aside>
      </div>

      <Modal
        open={rejectOpen}
        title={`Reject ${submission.name}`}
        description="The developer sees this reason and can resubmit. A published version with the same slug is removed immediately."
        onClose={() => setRejectOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setRejectOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={reason.trim().length < 10 || busy === 'reject'}
              onClick={() => void reject()}
            >
              {busy === 'reject' ? 'Rejecting…' : 'Reject submission'}
            </button>
          </>
        }
      >
        <div className="field">
          <label htmlFor="reject-reason">Reason (10–1000 characters)</label>
          <textarea
            id="reject-reason"
            className="textarea"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={1000}
            placeholder="Explain what needs to change. Be specific so the developer can fix it."
            autoFocus
          />
          <span className="field-hint">{reason.trim().length}/1000</span>
        </div>
      </Modal>
    </div>
  );
}

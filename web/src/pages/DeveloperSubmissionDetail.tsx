import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import type { Submission, SubmissionReview } from '../lib/types';
import { formatBytes, formatDate, timeAgo } from '../lib/format';
import { ErrorState, PageLoading } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { Icon } from '../components/Icons';
import { GameUploadForm } from '../components/GameUploadForm';
import { useToast } from '../context/ToastContext';

interface DetailResponse {
  submission: Submission;
  reviews: SubmissionReview[];
}

export function DeveloperSubmissionDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [data, setData] = useState<DetailResponse | null>(null);
  const [error, setError] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const [resubmitting, setResubmitting] = useState(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const result = await api.get<DetailResponse>(`/developer/submissions/${encodeURIComponent(id)}`, signal);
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
    setPreviewing(true);
    try {
      const access = await api.post<{ url: string; expiresAt: string }>(
        `/developer/submissions/${encodeURIComponent(id)}/preview-access`,
      );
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
      setPreviewing(false);
    }
  };

  if (error) {
    return <ErrorState title="Submission did not load" message={error} onRetry={() => void load()} />;
  }

  if (!data) return <PageLoading label="Loading submission" />;

  const { submission, reviews } = data;
  const checks = submission.validation?.checks ?? [];
  const canResubmit = submission.status === 'REJECTED';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="panel-head" style={{ marginBottom: 0 }}>
        <div>
          <Link to="/developer/submissions" className="section-link" style={{ marginBottom: 6 }}>
            <Icon name="arrow-left" size={13} />
            All submissions
          </Link>
          <h2 style={{ fontSize: 25, letterSpacing: '-0.03em' }}>{submission.name}</h2>
          <p className="small muted">
            {submission.publicId} · {submission.category?.name ?? 'Uncategorised'} · created {formatDate(submission.createdAt)}
          </p>
        </div>
        <div className="inline-actions">
          <StatusBadge status={submission.status} />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void openPreview()} disabled={previewing}>
            <Icon name="eye" size={14} />
            {previewing ? 'Preparing…' : 'Preview build'}
          </button>
        </div>
      </div>

      {submission.status === 'REJECTED' && submission.rejectionReason ? (
        <div className="form-error" style={{ padding: 14 }}>
          <strong>Rejected by Cartel Studio</strong>
          <p style={{ marginTop: 4 }}>{submission.rejectionReason}</p>
        </div>
      ) : null}

      {submission.status === 'APPROVED' ? (
        <div className="form-success" style={{ padding: 14 }}>
          <strong>Approved and published</strong>
          <p style={{ marginTop: 4 }}>
            This build is live in the catalogue.{' '}
            <Link to={`/game/${submission.slug}`} style={{ textDecoration: 'underline' }}>
              Open the public game page
            </Link>
            .
          </p>
        </div>
      ) : null}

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
            </div>
          </div>

          <div className="detail-section">
            <h3>Package validation</h3>
            <div className="check-list">
              {checks.length ? (
                checks.map((check) => (
                  <div key={check.name} className={`check-item ${check.ok ? 'ok' : 'bad'}`}>
                    <Icon name={check.ok ? 'check' : 'x'} size={15} />
                    <span>
                      <strong>{check.name}</strong> — {check.message}
                    </span>
                  </div>
                ))
              ) : (
                <span className="small muted">No validation report was stored.</span>
              )}
            </div>
            {submission.validation?.warnings?.length ? (
              <div className="callout" style={{ marginTop: 12 }}>
                <Icon name="flag" size={15} />
                <span>
                  <strong>Warnings:</strong> {submission.validation.warnings.join(' ')}
                </span>
              </div>
            ) : null}
            <div className="kv" style={{ marginTop: 14 }}>
              <div>
                <span>Entry file</span>
                <span>{submission.package.entryFile}</span>
              </div>
              <div>
                <span>Archive size</span>
                <span>{formatBytes(submission.package.bytes)}</span>
              </div>
              <div>
                <span>Files</span>
                <span>{submission.validation?.entryCount ?? '—'}</span>
              </div>
              <div>
                <span>Checksum</span>
                <span style={{ fontFamily: 'ui-monospace, monospace', fontSize: 11 }}>{submission.package.checksum.slice(0, 24)}…</span>
              </div>
              <div>
                <span>Source bundle</span>
                <span>{submission.package.hasSource ? 'Attached privately' : 'Not supplied'}</span>
              </div>
            </div>
            {submission.validation?.files?.length ? (
              <div className="file-list" style={{ marginTop: 12 }}>
                {submission.validation.files.slice(0, 40).map((file) => (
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
              <p className="small muted">No review events yet. Admin decisions are timestamped and stored here.</p>
            )}
          </div>
        </div>

        <aside style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="detail-section">
            <h3>Timeline</h3>
            <div className="kv">
              <div>
                <span>Created</span>
                <span>{formatDate(submission.createdAt)}</span>
              </div>
              <div>
                <span>Submitted</span>
                <span>{submission.submittedAt ? formatDate(submission.submittedAt) : '—'}</span>
              </div>
              <div>
                <span>Reviewed</span>
                <span>{submission.reviewedAt ? formatDate(submission.reviewedAt) : '—'}</span>
              </div>
              <div>
                <span>Public slug</span>
                <span>{submission.slug}</span>
              </div>
            </div>
          </div>

          <div className="detail-section">
            <h3>Artwork</h3>
            {submission.coverUrl ? <img src={submission.coverUrl} alt="" style={{ borderRadius: 10, marginBottom: 8 }} /> : null}
            {submission.bannerUrl ? <img src={submission.bannerUrl} alt="" style={{ borderRadius: 10 }} /> : null}
            {!submission.coverUrl && !submission.bannerUrl ? <p className="small muted">No artwork stored.</p> : null}
          </div>

          {canResubmit ? (
            <button type="button" className="btn btn-primary" onClick={() => setResubmitting((value) => !value)}>
              <Icon name="refresh" size={15} />
              {resubmitting ? 'Hide resubmission form' : 'Resubmit a new build'}
            </button>
          ) : null}
        </aside>
      </div>

      {canResubmit && resubmitting ? (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Resubmit {submission.name}</h3>
              <p className="small muted">
                The new package is validated again and queues a fresh review linked to this record. Listing fields can
                be updated while resubmitting.
              </p>
            </div>
          </div>
          <GameUploadForm
            endpoint={`/developer/submissions/${encodeURIComponent(id)}/resubmit`}
            submitLabel="Submit new build"
            initial={{
              name: submission.name,
              shortDescription: submission.shortDescription,
              description: submission.description,
              categorySlug: submission.category?.slug,
              playerMin: submission.playerMin,
              playerMax: submission.playerMax,
              devices: submission.devices,
              inputs: submission.inputs,
              playModes: submission.playModes,
              aspectRatio: submission.aspectRatio,
            }}
            onSuccess={(result) => {
              const created = result.submission as Submission | undefined;
              toast('Resubmission queued for review.', 'success');
              if (created?.id) navigate(`/developer/submissions/${created.id}`);
              else void load();
            }}
            compact
          />
        </div>
      ) : null}
    </div>
  );
}

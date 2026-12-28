import { BrandLoading } from './BrandLoading';

export function CardSkeleton() {
  return (
    <div className="skel-card" aria-hidden="true">
      <div className="skeleton" style={{ aspectRatio: '16 / 10' }} />
      <div className="skel-lines">
        <div className="skeleton" style={{ height: 13, width: '72%' }} />
        <div className="skeleton" style={{ height: 10, width: '44%' }} />
      </div>
    </div>
  );
}

export function GridSkeleton({ count = 8 }: { count?: number }) {
  void count;
  return <BrandLoading className="catalogue-brand-loading" label="Loading games" />;
}

export function RailSkeleton() {
  return <BrandLoading className="catalogue-brand-loading" label="Loading games" />;
}

export function PageLoading({ label = 'Loading' }: { label?: string }) {
  return <BrandLoading className="page-loading" label={label} />;
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      <p>{message ?? 'We could not load this page. Please try again.'}</p>
      {onRetry ? (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

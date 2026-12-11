import { titleCase } from '../lib/format';

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toUpperCase();
  let tone = 'neutral';
  if (['PUBLISHED', 'APPROVED', 'RESOLVED', 'ACTIVE', 'SUCCESS'].includes(normalized)) tone = 'success';
  if (['PENDING_REVIEW', 'PENDING', 'OPEN', 'UNPUBLISHED', 'SUSPENDED'].includes(normalized)) tone = 'warn';
  if (['REJECTED', 'EXPIRED', 'ENDED', 'FAILED', 'DISMISSED'].includes(normalized)) tone = normalized === 'DISMISSED' ? 'neutral' : 'danger';
  return <span className={`badge ${tone}`}>{titleCase(normalized.replace('_REVIEW', ''))}</span>;
}

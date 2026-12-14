import { useEffect, useState } from 'react';
import { api } from '../lib/api';

interface Presence {
  players: number;
}

/**
 * Live "N online" pill. Polls the public presence endpoint so it keeps working
 * without a signed-in account and without holding a socket open on every page.
 */
export function OnlineBadge({ compact = false }: { compact?: boolean }) {
  const [online, setOnline] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const data = await api.get<Presence>('/presence');
        if (alive) setOnline(Math.max(0, Number(data.players) || 0));
      } catch {
        if (alive) setOnline((value) => value ?? 0);
      }
    };
    void load();
    const timer = window.setInterval(load, 20_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  return (
    <span className="online-badge" title="Players connected right now">
      <span className="online-badge-dot" aria-hidden="true" />
      {online === null ? '…' : online}
      {compact ? null : <span className="online-badge-label">online</span>}
    </span>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { timeAgo } from '../lib/format';
import { useUserEvents } from '../lib/realtime';
import type { NotificationItem } from '../lib/types';
import { Icon } from './Icons';

export function NotificationBell({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<{ notifications: NotificationItem[]; unread: number }>('/auth/notifications');
      setItems(data.notifications);
      setUnread(data.unread);
    } catch {
      /* notifications are non-critical */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, userId]);

  useUserEvents(userId, (payload) => {
    if (payload.type === 'notification' || payload.type === 'user:notification') {
      void load();
    }
  });

  useEffect(() => {
    if (!open) return;
    const handler = (event: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const markAll = async () => {
    await api.post('/auth/notifications/read-all');
    setItems((current) => current.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })));
    setUnread(0);
  };

  const markOne = async (item: NotificationItem) => {
    if (!item.readAt) {
      await api.post(`/auth/notifications/${item.id}/read`).catch(() => undefined);
      setItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, readAt: new Date().toISOString() } : entry)));
      setUnread((value) => Math.max(0, value - 1));
    }
  };

  return (
    <div ref={wrap} style={{ position: 'relative' }}>
      <button
        type="button"
        className="icon-btn"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        onClick={() => {
          setOpen((value) => !value);
          if (!open) void load();
        }}
      >
        <Icon name="bell" size={18} />
        {unread > 0 ? <span className="icon-dot" /> : null}
      </button>
      {open ? (
        <div className="notice-panel">
          <div className="notice-head">
            <strong>Notifications</strong>
            {unread > 0 ? (
              <button type="button" className="text-btn" onClick={() => void markAll()}>
                Mark all read
              </button>
            ) : null}
          </div>
          <div className="notice-list">
            {loading && !items.length ? (
              <div className="notice-empty">Loading…</div>
            ) : items.length ? (
              items.map((item) => (
                <div
                  key={item.id}
                  className={`notice-item ${item.readAt ? '' : 'unread'}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => void markOne(item)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void markOne(item);
                  }}
                >
                  {item.readAt ? <span style={{ width: 7, flexShrink: 0 }} /> : <span className="notice-dot" />}
                  <div>
                    <strong>{item.title}</strong>
                    <p>{item.body}</p>
                    <time>{timeAgo(item.createdAt)}</time>
                  </div>
                </div>
              ))
            ) : (
              <div className="notice-empty">No notifications yet.</div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

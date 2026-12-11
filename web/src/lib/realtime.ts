import { useEffect, useRef } from 'react';

type Handler = (payload: Record<string, unknown>) => void;

const listeners = new Set<Handler>();
let socket: WebSocket | null = null;
let retry = 0;
let timer: number | null = null;

function connect(): void {
  if (socket || typeof window === 'undefined') return;
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(`${protocol}//${window.location.host}/ws?role=catalogue`);

  socket.onmessage = (event) => {
    try {
      const data = JSON.parse(String(event.data)) as Record<string, unknown>;
      for (const listener of listeners) listener(data);
    } catch {
      /* ignore malformed payloads */
    }
  };
  socket.onclose = () => {
    socket = null;
    if (!listeners.size) return;
    retry = Math.min(30_000, 1000 * 2 ** Math.min(retry, 5));
    timer = window.setTimeout(connect, retry);
  };
  socket.onerror = () => {
    socket?.close();
  };
}

function disconnectIfIdle(): void {
  if (listeners.size) return;
  if (timer) window.clearTimeout(timer);
  timer = null;
  socket?.close();
  socket = null;
}

export function useCatalogueEvents(handler: Handler): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const listener: Handler = (payload) => ref.current(payload);
    listeners.add(listener);
    if (listeners.size === 1) {
      retry = 0;
      connect();
    }
    return () => {
      listeners.delete(listener);
      if (!listeners.size) disconnectIfIdle();
    };
  }, []);
}

export function useUserEvents(userId: string | null | undefined, handler: Handler): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!userId) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;
    let closed = false;
    let attempt = 0;

    const open = () => {
      if (closed) return;
      ws = new WebSocket(`${protocol}//${window.location.host}/ws?role=user`);
      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data)) as Record<string, unknown>;
          ref.current(data);
        } catch {
          /* ignore */
        }
      };
      ws.onclose = () => {
        if (closed) return;
        attempt = Math.min(attempt + 1, 5);
        retryTimer = window.setTimeout(open, Math.min(30_000, 1000 * 2 ** attempt));
      };
    };
    open();
    return () => {
      closed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      ws?.close();
    };
  }, [userId]);
}

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import type {
  ConsoleContextState,
  ConsoleGameContext,
  ConsoleSessionInfo,
  CreatedConsoleSession,
} from '../lib/types';

const STORAGE_KEY = 'cp_console_session';

type StoredSession = Pick<CreatedConsoleSession, 'code' | 'consoleId' | 'hostToken' | 'expiresAt' | 'maxPhones' | 'joinUrl' | 'qrSvg'>;

type Connection = 'idle' | 'connecting' | 'live' | 'closed' | 'error';

interface ConsoleContextValue {
  session: StoredSession | null;
  info: ConsoleSessionInfo | null;
  connection: Connection;
  phones: ConsoleSessionInfo['phones'];
  phonesConnected: number;
  /** Full-bleed "cinema" mode used when the browser refuses fullscreen without a host gesture. */
  cinema: boolean;
  setCinema: (on: boolean) => void;
  startConsole: () => Promise<StoredSession>;
  endConsole: () => Promise<void>;
  clearConsole: () => void;
  setGameContext: (game: ConsoleGameContext | null) => void;
  sendContext: (context: ConsoleContextState) => void;
}

const ConsoleContext = createContext<ConsoleContextValue | null>(null);

function readStored(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed?.code || !parsed?.hostToken) return null;
    if (parsed.expiresAt && new Date(parsed.expiresAt).getTime() < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeStored(session: StoredSession | null): void {
  try {
    if (session) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage can be unavailable in private mode */
  }
}

const INITIAL_CONTEXT: ConsoleContextState = { screen: 'storefront', path: '/', game: null };

export function ConsoleManagerProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [session, setSession] = useState<StoredSession | null>(() => readStored());
  const [info, setInfo] = useState<ConsoleSessionInfo | null>(null);
  const [connection, setConnection] = useState<Connection>(() => (readStored() ? 'connecting' : 'idle'));
  const [cinema, setCinema] = useState(false);
  const [cursor, setCursor] = useState({ x: 0.5, y: 0.5, visible: false });
  const [ripple, setRipple] = useState<{ x: number; y: number; key: number } | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const closedByUs = useRef(false);
  const retryRef = useRef(0);
  const retryTimer = useRef<number | null>(null);
  const contextRef = useRef<ConsoleContextState>(INITIAL_CONTEXT);
  const cursorRef = useRef({ x: 0.5, y: 0.5 });
  const cursorFrame = useRef<number | null>(null);
  const cursorTimer = useRef<number | null>(null);
  const rippleTimer = useRef<number | null>(null);
  const storageSession = useMemo(() => session, [session]);

  const sendRaw = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
  }, []);

  const sendContext = useCallback(
    (context: ConsoleContextState) => {
      contextRef.current = context;
      sendRaw({ type: 'console:context', context });
    },
    [sendRaw],
  );

  const setGameContext = useCallback(
    (game: ConsoleGameContext | null) => {
      if (!session) return;
      const path = `${window.location.pathname}${window.location.search}`;
      sendContext({
        screen: game ? 'game' : 'storefront',
        path,
        game,
      });
    },
    [sendContext, session],
  );

  const flashCursor = useCallback((x: number, y: number) => {
    cursorRef.current = { x, y };
    // Phone trackpads can emit well over 60 moves a second. Queue one React
    // render per display frame and always draw the newest position, so the
    // socket backlog never plays back as a lagging cursor.
    if (cursorFrame.current === null) {
      cursorFrame.current = window.requestAnimationFrame(() => {
        cursorFrame.current = null;
        const point = cursorRef.current;
        setCursor({ x: point.x, y: point.y, visible: true });
      });
    }
    if (cursorTimer.current) window.clearTimeout(cursorTimer.current);
    cursorTimer.current = window.setTimeout(() => setCursor((current) => ({ ...current, visible: false })), 5000);
  }, []);

  const showRipple = useCallback((x: number, y: number) => {
    setRipple({ x, y, key: Date.now() });
    if (rippleTimer.current) window.clearTimeout(rippleTimer.current);
    rippleTimer.current = window.setTimeout(() => setRipple(null), 620);
  }, []);

  const clickAt = useCallback(
    (x: number, y: number) => {
      flashCursor(x, y);
      showRipple(x, y);
      const px = Math.max(0, Math.min(window.innerWidth - 1, x * window.innerWidth));
      const py = Math.max(0, Math.min(window.innerHeight - 1, y * window.innerHeight));
      const target = document.elementFromPoint(px, py) as HTMLElement | null;
      if (!target) return;
      if (target.tagName === 'IFRAME') {
        const rect = target.getBoundingClientRect();
        window.dispatchEvent(
          new CustomEvent('cp-console-iframe-tap', {
            detail: {
              x: rect.width ? (px - rect.left) / rect.width : 0.5,
              y: rect.height ? (py - rect.top) / rect.height : 0.5,
              slot: Number(target.dataset.slot || 0) || undefined,
            },
          }),
        );
        return;
      }
      try {
        target.click();
      } catch {
        /* ignore elements that refuse synthetic clicks */
      }
    },
    [flashCursor, showRipple],
  );

  const scrollHost = useCallback((dy: number) => {
    if (!dy) return;
    const px = cursorRef.current.x * window.innerWidth;
    const py = cursorRef.current.y * window.innerHeight;
    // Scroll the nearest scrollable panel under the pointer, then the page.
    let node = document.elementFromPoint(px, py) as HTMLElement | null;
    while (node && node !== document.body && node !== document.documentElement) {
      const style = window.getComputedStyle(node);
      if (/(auto|scroll|overlay)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 2) {
        node.scrollTop += dy;
        return;
      }
      node = node.parentElement;
    }
    const root = (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
    if (root.scrollHeight > root.clientHeight + 2) {
      root.scrollTop += dy;
      return;
    }
    window.scrollBy(0, dy);
  }, []);

  const handleRemote = useCallback(
    (event: Record<string, unknown>, slot = 1) => {
      const action = String(event.action ?? '');
      const point = cursorRef.current;
      if (action === 'pointer') {
        flashCursor(Number(event.x), Number(event.y));
        return;
      }
      if (action === 'pointer-move') {
        const dx = Number(event.dx);
        const dy = Number(event.dy);
        flashCursor(
          Math.max(0, Math.min(1, point.x + (Number.isFinite(dx) ? dx : 0))),
          Math.max(0, Math.min(1, point.y + (Number.isFinite(dy) ? dy : 0))),
        );
        return;
      }
      if (action === 'click') {
        clickAt(
          Number.isFinite(Number(event.x)) ? Number(event.x) : point.x,
          Number.isFinite(Number(event.y)) ? Number(event.y) : point.y,
        );
        return;
      }
      if (action === 'scroll') {
        scrollHost(Number(event.dy) || 0);
        return;
      }
      if (action === 'back') {
        if (window.history.length > 1) window.history.back();
        else navigate('/');
        return;
      }
      if (action === 'home') {
        navigate('/');
        return;
      }
      if (action === 'fullscreen') {
        if (cinema) {
          setCinema(false);
          if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
          return;
        }
        if (document.fullscreenElement) {
          void document.exitFullscreen?.().catch(() => undefined);
          return;
        }
        // A phone cannot grant the host browser the user gesture fullscreen requires, so
        // switch to the CSS full-bleed view immediately and let the API call try as well.
        setCinema(true);
        document.documentElement.requestFullscreen?.().catch(() => undefined);
        return;
      }
      if (action === 'enter' || action === 'escape') {
        const target = (document.activeElement as HTMLElement | null) ?? document.body;
        if (target) {
          target.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: action === 'enter' ? 'Enter' : 'Escape',
              code: action === 'enter' ? 'Enter' : 'Escape',
              bubbles: true,
              cancelable: true,
            }),
          );
        }
        return;
      }
      if (action === 'game-input' && event.input && typeof event.input === 'object') {
        window.dispatchEvent(
          new CustomEvent('cp-console-game-input', {
            detail: { ...(event.input as Record<string, unknown>), slot },
          }),
        );
      }
    },
    [cinema, clickAt, flashCursor, navigate, scrollHost],
  );

  const clearConsole = useCallback(() => {
    closedByUs.current = true;
    wsRef.current?.close();
    wsRef.current = null;
    setSession(null);
    setInfo(null);
    setConnection('idle');
    writeStored(null);
    contextRef.current = INITIAL_CONTEXT;
  }, []);

  useEffect(() => {
    if (!session) {
      setConnection('idle');
      return;
    }
    closedByUs.current = false;
    retryRef.current = 0;
    setConnection('connecting');

    const open = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${protocol}//${window.location.host}/ws?role=console-host&code=${encodeURIComponent(session.code)}`,
      );
      wsRef.current = ws;

      ws.onopen = () => {
        retryRef.current = 0;
        ws.send(JSON.stringify({ type: 'console:host-auth', token: session.hostToken }));
        ws.send(JSON.stringify({ type: 'console:context', context: contextRef.current }));
      };

      ws.onmessage = (event) => {
        let data: any;
        try {
          data = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (!data || typeof data.type !== 'string') return;
        if (data.type === 'console:host-ready' || data.type === 'console:state') {
          if (data.session) {
            setInfo(data.session as ConsoleSessionInfo);
            setConnection('live');
          }
          return;
        }
        if (data.type === 'console:remote' && data.event) {
          const phone = data.phone as { slot?: number } | undefined;
          handleRemote(data.event as Record<string, unknown>, Number(phone?.slot ?? 1));
          return;
        }
        if (data.type === 'console:closed') {
          closedByUs.current = true;
          setConnection('closed');
          setInfo(null);
          setSession(null);
          writeStored(null);
          ws.close();
        }
      };

      ws.onclose = () => {
        if (closedByUs.current) return;
        setConnection('connecting');
        retryRef.current = Math.min(retryRef.current + 1, 5);
        const delay = Math.min(8000, 600 * 2 ** retryRef.current);
        retryTimer.current = window.setTimeout(open, delay);
      };

      ws.onerror = () => ws.close();
    };

    open();

    const heartbeat = window.setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify({ type: 'ping' }));
    }, 20_000);

    return () => {
      closedByUs.current = true;
      window.clearInterval(heartbeat);
      if (retryTimer.current) window.clearTimeout(retryTimer.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [handleRemote, session?.code, session?.hostToken]);

  useEffect(() => {
    if (!session) return;
    if (location.pathname.startsWith('/play/')) return;
    const next: ConsoleContextState = {
      screen: 'storefront',
      path: `${location.pathname}${location.search}`,
      game: null,
    };
    sendContext(next);
  }, [location.pathname, location.search, sendContext, session]);

  const startConsole = useCallback(async () => {
    if (session) return session;
    const created = await api.post<CreatedConsoleSession>('/console-sessions', {});
    const stored: StoredSession = {
      code: created.code,
      consoleId: created.consoleId,
      hostToken: created.hostToken,
      expiresAt: created.expiresAt,
      maxPhones: created.maxPhones,
      joinUrl: created.joinUrl,
      qrSvg: created.qrSvg,
    };
    writeStored(stored);
    setSession(stored);
    setConnection('connecting');
    return stored;
  }, [session]);

  const endConsole = useCallback(async () => {
    if (!session) return;
    try {
      await api.post(`/console-sessions/${encodeURIComponent(session.code)}/end`, { hostToken: session.hostToken });
    } catch {
      /* closing the socket still clears this device */
    }
    clearConsole();
  }, [clearConsole, session]);

  useEffect(
    () => () => {
      if (cursorTimer.current) window.clearTimeout(cursorTimer.current);
      if (cursorFrame.current !== null) window.cancelAnimationFrame(cursorFrame.current);
      if (rippleTimer.current) window.clearTimeout(rippleTimer.current);
    },
    [],
  );

  useEffect(() => {
    document.body.classList.toggle('cp-cinema', cinema);
    return () => document.body.classList.remove('cp-cinema');
  }, [cinema]);

  const phonesConnected = useMemo(
    () => (info?.phones ?? []).filter((phone) => phone.connected).length,
    [info],
  );

  const value = useMemo<ConsoleContextValue>(
    () => ({
      session: storageSession,
      info,
      connection,
      phones: info?.phones ?? [],
      phonesConnected,
      cinema,
      setCinema,
      startConsole,
      endConsole,
      clearConsole,
      setGameContext,
      sendContext,
    }),
    [cinema, clearConsole, connection, endConsole, info, phonesConnected, sendContext, session, setGameContext, startConsole, storageSession],
  );

  return (
    <ConsoleContext.Provider value={value}>
      {children}
      {session ? (
        <>
          <div className={`console-hud ${connection === 'live' ? 'live' : ''}`}>
            <span className="console-hud-dot" />
            <span className="console-hud-label">Console {session.code}</span>
            <span className="console-hud-phones">
              {phonesConnected} phone{phonesConnected === 1 ? '' : 's'} connected
            </span>
            <button type="button" className="console-hud-end" onClick={() => void endConsole()}>
              End
            </button>
          </div>
          {cursor.visible ? (
            <div
              className="console-cursor"
              style={{ left: `${cursor.x * 100}%`, top: `${cursor.y * 100}%` }}
              aria-hidden="true"
            >
              <span />
            </div>
          ) : null}
          {ripple ? (
            <span
              key={ripple.key}
              className="console-ripple"
              style={{ left: `${ripple.x * 100}%`, top: `${ripple.y * 100}%` }}
              aria-hidden="true"
            />
          ) : null}
        </>
      ) : null}
    </ConsoleContext.Provider>
  );
}

export function useConsole(): ConsoleContextValue {
  const value = useContext(ConsoleContext);
  if (!value) throw new Error('useConsole must be used inside ConsoleManagerProvider');
  return value;
}

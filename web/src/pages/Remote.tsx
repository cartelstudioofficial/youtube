import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import type { ConsoleContextState, ConsoleSessionInfo, ConsoleJoinResult } from '../lib/types';
import { TouchGamepad, type GamepadInput } from '../components/TouchGamepad';
import { ControllerTune } from '../components/ControllerTune';
import { controlsForSlug } from '../lib/controls';
import {
  controllerPrefStyle,
  loadControllerPrefs,
  saveControllerPrefs,
  type ControllerPrefs,
} from '../lib/controllerPrefs';
import { Icon } from '../components/Icons';
import { Logo } from '../components/Logo';
import { BrandLoading } from '../components/BrandLoading';

interface Identity {
  token: string;
  phoneId: string;
  slot: number;
  color: string;
  nickname: string;
}

interface SavedIdentity extends Identity {
  code: string;
}

function savedKey(code: string): string {
  return `cp_remote_${code.toUpperCase()}`;
}

function readSaved(code: string): Identity | null {
  try {
    const raw = sessionStorage.getItem(savedKey(code));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedIdentity;
    if (!parsed?.token || !parsed?.phoneId) return null;
    const { code: _code, ...rest } = parsed;
    return rest;
  } catch {
    return null;
  }
}

function writeSaved(code: string, identity: Identity): void {
  try {
    sessionStorage.setItem(savedKey(code), JSON.stringify({ ...identity, code: code.toUpperCase() }));
  } catch {
    /* ignore */
  }
}

export function Remote() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const [codeInput, setCodeInput] = useState(code.toUpperCase());
  const [info, setInfo] = useState<ConsoleSessionInfo | null>(null);
  const [loading, setLoading] = useState(Boolean(code));
  const [error, setError] = useState('');
  const [nickname, setNickname] = useState('');
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [session, setSession] = useState<ConsoleSessionInfo | null>(null);
  const [context, setContext] = useState<ConsoleContextState | null>(null);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'closed' | 'error'>('idle');
  const [closedReason, setClosedReason] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [forcePad, setForcePad] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [fsActive, setFsActive] = useState(false);
  const [prefs, setPrefs] = useState<ControllerPrefs>(() => loadControllerPrefs());
  const [tuning, setTuning] = useState(false);
  const [hudEditing, setHudEditing] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const closedByUs = useRef(false);
  const retryRef = useRef(0);
  const retryTimer = useRef<number | null>(null);

  const normalizedCode = code.toUpperCase();
  const gameActive = Boolean(context?.screen === 'game' && context.game && !forcePad);
  const gamePadCaptions = controlsForSlug(context?.game?.slug)?.padCaptions;

  const updatePrefs = (next: ControllerPrefs) => {
    setPrefs(next);
    saveControllerPrefs(next);
  };

  const loadRoom = useCallback(async (roomCode: string, signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const data = await api.get<{ session: ConsoleSessionInfo }>(`/console-sessions/${encodeURIComponent(roomCode)}`, signal);
      setInfo(data.session);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setError((err as Error).message);
      setInfo(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    document.body.classList.add('remote-body');
    return () => document.body.classList.remove('remote-body');
  }, []);

  useEffect(() => {
    if (!normalizedCode) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    void loadRoom(normalizedCode, controller.signal);
    const saved = readSaved(normalizedCode);
    if (saved) {
      setIdentity(saved);
      setNickname(saved.nickname);
    }
    return () => controller.abort();
  }, [normalizedCode, loadRoom]);

  const join = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = nickname.trim();
    if (!name) {
      setJoinError('Enter a name for this controller.');
      return;
    }
    setJoining(true);
    setJoinError('');
    try {
      const result = await api.post<ConsoleJoinResult>(`/console-sessions/${encodeURIComponent(normalizedCode)}/join`, {
        nickname: name,
      });
      const next: Identity = {
        token: result.phoneToken,
        phoneId: result.phoneId,
        slot: result.slot,
        color: result.color,
        nickname: result.nickname,
      };
      writeSaved(normalizedCode, next);
      setIdentity(next);
      setSession(result.session);
      setContext(result.session.context);
      await enableImmersive();
    } catch (err) {
      setJoinError((err as Error).message);
    } finally {
      setJoining(false);
    }
  };

  const sendRemote = useCallback((event: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'console:remote', event }));
  }, []);

  useEffect(() => {
    if (!identity) return;
    closedByUs.current = false;
    retryRef.current = 0;
    setStatus('connecting');

    const open = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws?role=console-phone`);
      wsRef.current = ws;

      ws.onopen = () => {
        retryRef.current = 0;
        ws.send(JSON.stringify({ type: 'console:phone-auth', token: identity.token }));
      };

      ws.onmessage = (event) => {
        let data: any;
        try {
          data = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (!data || typeof data.type !== 'string') return;
        if (data.type === 'console:phone-ready') {
          setStatus('live');
          if (data.session) setSession(data.session as ConsoleSessionInfo);
          if (data.context) setContext(data.context as ConsoleContextState);
          if (data.you) {
            setIdentity((current) =>
              current
                ? { ...current, slot: Number(data.you.slot), color: String(data.you.color), nickname: String(data.you.nickname) }
                : current,
            );
          }
        }
        if (data.type === 'console:state' && data.session) {
          setSession(data.session as ConsoleSessionInfo);
        }
        if (data.type === 'console:context') {
          setContext(data.context as ConsoleContextState);
        }
        if (data.type === 'console:closed') {
          closedByUs.current = true;
          setStatus('closed');
          setClosedReason(String(data.reason ?? 'console_closed'));
          ws.close();
        }
      };

      ws.onclose = (event) => {
        if (closedByUs.current) return;
        if (event.code === 4003 || event.code === 4004) {
          setStatus('error');
          setJoinError(
            event.code === 4004 ? 'This console has closed.' : 'Your controller session expired. Join again from the console screen.',
          );
          try {
            sessionStorage.removeItem(savedKey(normalizedCode));
          } catch {
            /* ignore */
          }
          setIdentity(null);
          return;
        }
        setStatus('connecting');
        retryRef.current = Math.min(retryRef.current + 1, 5);
        retryTimer.current = window.setTimeout(open, Math.min(6000, 500 * 2 ** retryRef.current));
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
  }, [identity?.token, normalizedCode]);

  async function enableImmersive() {
    // Full-bleed first: phones in a browser chrome still get the whole pad even
    // when the Fullscreen API is refused (iOS Safari).
    setImmersive(true);
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      }
      const orientation = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
      await orientation?.lock?.('landscape')?.catch(() => undefined);
    } catch {
      /* orientation/fullscreen are optional */
    }
  }

  function exitImmersive() {
    setImmersive(false);
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
  }

  useEffect(() => {
    const onChange = () => setFsActive(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const leave = () => {
    try {
      wsRef.current?.send(JSON.stringify({ type: 'leave' }));
    } catch {
      /* ignore */
    }
    closedByUs.current = true;
    try {
      sessionStorage.removeItem(savedKey(normalizedCode));
    } catch {
      /* ignore */
    }
    wsRef.current?.close();
    navigate('/controller');
  };

  const players = useMemo(() => (session?.phones ?? []).filter((phone) => phone.connected), [session]);
  const codeLetters = normalizedCode.split('');
  const gameName = context?.game?.name ?? 'Cartel Play';
  const immersiveView = immersive || fsActive;

  if (!normalizedCode) {
    return (
      <div className="remote-page">
        <div className="remote-join-shell">
          <Logo to="/" />
          <div className="remote-join-card">
            <div className="eyebrow">Cartel console remote</div>
            <h1>Connect your phone</h1>
            <p>Enter the console code shown on the big screen. Your phone becomes the remote for the whole storefront.</p>
            <form
              className="form"
              onSubmit={(event) => {
                event.preventDefault();
                const next = codeInput.trim().toUpperCase();
                if (!/^[A-Z0-9]{4,8}$/.test(next)) {
                  setError('Console codes are 4–8 letters and numbers.');
                  return;
                }
                navigate(`/remote/${next}`);
              }}
            >
              {error ? <div className="form-error">{error}</div> : null}
              <div className="field">
                <label htmlFor="console-code">Console code</label>
                <input
                  id="console-code"
                  className="input remote-code-input"
                  value={codeInput}
                  onChange={(event) => setCodeInput(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
                  maxLength={8}
                  autoFocus
                  autoCapitalize="characters"
                  autoComplete="off"
                  placeholder="ABC123"
                />
              </div>
              <button type="submit" className="btn btn-primary btn-lg btn-block">
                Find console
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  if (loading && !info) {
    return (
      <div className="remote-page">
        <div className="remote-wait">
          <BrandLoading label={`Looking for console ${normalizedCode}`} />
          <p>Looking for console {normalizedCode}…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="remote-page">
        <div className="remote-wait">
          <h1>Console not available</h1>
          <p>{error}</p>
          <Link to="/remote" className="btn btn-secondary">
            Try another code
          </Link>
        </div>
      </div>
    );
  }

  if (!identity) {
    return (
      <div className="remote-page">
        <div className="remote-join-shell">
          <Logo to="/" />
          <div className="remote-join-card">
            <div className="eyebrow">Console {normalizedCode}</div>
            <h1>Pick a controller name</h1>
            <p>This name appears on the big screen while your phone is connected.</p>
            <form className="form" onSubmit={join}>
              {joinError ? <div className="form-error">{joinError}</div> : null}
              <div className="field">
                <label htmlFor="remote-name">Your name</label>
                <input
                  id="remote-name"
                  className="input"
                  value={nickname}
                  onChange={(event) => setNickname(event.target.value)}
                  maxLength={18}
                  autoFocus
                  autoComplete="nickname"
                  placeholder="e.g. Harsh"
                />
              </div>
              <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={joining}>
                {joining ? 'Connecting…' : 'Connect controller'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  if (status === 'closed' || status === 'error') {
    return (
      <div className="remote-page">
        <div className="remote-wait">
          <Icon name="gamepad" size={38} />
          <h1>Console ended</h1>
          <p>{closedReason === 'host_ended' ? 'The console screen ended the session.' : 'This console session is no longer active.'}</p>
          <Link to="/remote" className="btn btn-primary">
            Connect another console
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`remote-page ${gameActive ? 'is-game' : 'is-pad'} ${immersiveView ? 'is-immersive' : ''}`}
      style={controllerPrefStyle(prefs) as React.CSSProperties}
    >
      {immersiveView ? (
        <div className="remote-immersive-controls">
          <button type="button" className="remote-exit-immersive" aria-label="Customize controller" onClick={() => setTuning(true)}>
            <Icon name="settings" size={17} />
          </button>
          <button type="button" className="remote-exit-immersive" aria-label="Exit fullscreen controller" onClick={exitImmersive}>
            <Icon name="close" size={18} />
          </button>
        </div>
      ) : null}
      <header className="remote-head">
        <div className="remote-head-title">
          <span className="remote-live-dot" />
          <strong>{gameActive ? gameName : 'Cartel Play'}</strong>
          <span>{status === 'connecting' ? 'Reconnecting…' : `Console ${normalizedCode}`}</span>
        </div>
        <div className="remote-head-actions">
          <span className="remote-player-tag" style={{ borderColor: identity.color, color: identity.color }}>
            P{identity.slot}
          </span>
          <span className="remote-badge">{players.length} connected</span>
          <button type="button" className="remote-icon-btn" aria-label="Customize controller" onClick={() => setTuning(true)}>
            <Icon name="settings" size={16} />
          </button>
          <button type="button" className="remote-icon-btn" aria-label="Fullscreen" onClick={() => void enableImmersive()}>
            <Icon name="fullscreen" size={16} />
          </button>
          <button type="button" className="remote-icon-btn" aria-label="Disconnect" onClick={leave}>
            <Icon name="logout" size={16} />
          </button>
        </div>
      </header>

      {gameActive && context?.game ? (
        <main className="remote-game">
          <div className="remote-game-top">
            <div>
              <div className="eyebrow">{context.game.name}</div>
              <p className="remote-hint">{context.game.controls.hints}</p>
            </div>
            <button type="button" className="remote-pill-btn" onClick={() => setForcePad(true)}>
              Trackpad
            </button>
          </div>
          <TouchGamepad
            controls={{ ...context.game.controls, keys: '', padCaptions: gamePadCaptions }}
            accent={identity.color}
            haptics={prefs.haptics}
            hud={prefs.hud}
            onHudChange={(hud) => updatePrefs({ ...prefs, hud })}
            editingHud={hudEditing}
            onEditingHudChange={setHudEditing}
            onInput={(input: GamepadInput) =>
              sendRemote({
                action: 'game-input',
                input:
                  input.kind === 'move' || input.kind === 'look'
                    ? { kind: input.kind, x: input.x, y: input.y }
                    : { kind: 'button', id: input.id, down: input.down },
              })
            }
          />
          <div className="remote-rotate-gate">
            <span className="rotate-phone" aria-hidden="true">📱</span>
            <strong>Rotate your phone</strong>
            <p>Landscape gives you the full Xbox layout — both sticks, the D-pad and all four face buttons.</p>
            <button type="button" className="remote-pill-btn" onClick={() => void enableImmersive()}>
              Go fullscreen
            </button>
          </div>
          <div className="remote-game-foot">
            <span>Live controls · {identity.nickname}</span>
            <span className="remote-hint">Exit the game from the big screen, or use the trackpad to reach the site.</span>
          </div>
        </main>
      ) : (
        <RemoteTrackpad
          sendRemote={sendRemote}
          gameName={context?.game?.name ?? null}
          forcePad={forcePad}
          onExitPad={() => setForcePad(false)}
        />
      )}

      <footer className="remote-toolbar">
        <button type="button" className="remote-tool" onClick={() => sendRemote({ action: 'back' })}>
          <Icon name="arrow-left" size={18} />
          <span>Back</span>
        </button>
        <button type="button" className="remote-tool" onClick={() => sendRemote({ action: 'home' })}>
          <Icon name="grid" size={18} />
          <span>Home</span>
        </button>
        <button type="button" className="remote-tool remote-tool-main" onClick={() => sendRemote({ action: 'enter' })}>
          <Icon name="check" size={22} />
          <span>Select</span>
        </button>
        <button
          type="button"
          className="remote-tool"
          disabled={!context?.game}
          onClick={() => (gameActive ? setForcePad(true) : setForcePad(false))}
        >
          <Icon name="gamepad" size={18} />
          <span>{gameActive ? 'Pointer' : context?.game ? 'Game' : 'Pointer'}</span>
        </button>
        <button type="button" className="remote-tool" onClick={() => sendRemote({ action: 'fullscreen' })}>
          <Icon name="fullscreen" size={18} />
          <span>Screen</span>
        </button>
      </footer>

      {!immersiveView && !document.fullscreenElement ? (
        <button type="button" className="remote-immersive" onClick={() => void enableImmersive()}>
          Rotate to landscape for the best controls
        </button>
      ) : null}

      <div className="remote-code-strip" aria-label={`Console code ${normalizedCode}`}>
        {codeLetters.map((letter, index) => (
          <span key={`${letter}-${index}`}>{letter}</span>
        ))}
      </div>

      <ControllerTune
        open={tuning}
        prefs={prefs}
        onChange={updatePrefs}
        onClose={() => setTuning(false)}
        onEditHud={
          gameActive && context?.game?.controls.layout === 'gamepad'
            ? () => {
                setTuning(false);
                setHudEditing(true);
              }
            : undefined
        }
      />
    </div>
  );
}

function RemoteTrackpad({
  sendRemote,
  gameName,
  forcePad,
  onExitPad,
}: {
  sendRemote: (event: Record<string, unknown>) => void;
  gameName: string | null;
  forcePad: boolean;
  onExitPad: () => void;
}) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const pointers = useRef<Map<number, { px: number; py: number }>>(new Map());
  const cursor = useRef({ x: 0.5, y: 0.5 });
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    at: number;
    moved: boolean;
    scroll: boolean;
  } | null>(null);
  const twoFingerY = useRef<number | null>(null);
  const lastSend = useRef(0);
  const pendingMove = useRef({ x: 0, y: 0 });
  const dotRef = useRef<HTMLSpanElement>(null);
  const [dotVisible, setDotVisible] = useState(false);
  const [pressed, setPressed] = useState(false);

  // Paint the mirror dot straight into the DOM. Going through React state on
  // every pointermove made low-end phones drop frames, which then delayed the
  // WebSocket packets to the big screen by seconds.
  const paintDot = () => {
    const el = dotRef.current;
    if (!el) return;
    el.style.left = `${cursor.current.x * 100}%`;
    el.style.top = `${cursor.current.y * 100}%`;
  };

  // Sends the movement collected since the last frame, so dropped frames never
  // leave the big-screen pointer behind the phone's mirror dot.
  const flushMove = () => {
    const { x, y } = pendingMove.current;
    if (!x && !y) return;
    pendingMove.current = { x: 0, y: 0 };
    sendRemote({ action: 'pointer-move', dx: x, dy: y });
  };

  const pointFromEvent = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = surfaceRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0.5, y: 0.5, px: 0, py: 0 };
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    return {
      x: Math.max(0, Math.min(1, px / rect.width)),
      y: Math.max(0, Math.min(1, py / rect.height)),
      px,
      py,
    };
  };

  const scrollPixels = (delta: number) => {
    const dy = Math.max(-520, Math.min(520, Math.round(delta * 2.4)));
    if (dy) sendRemote({ action: 'scroll', dy });
  };

  const pointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic pointers cannot be captured */
    }
    const rect = surfaceRef.current?.getBoundingClientRect();
    const spot = pointFromEvent(event);
    pointers.current.set(event.pointerId, { px: spot.px, py: spot.py });
    if (pointers.current.size === 1) {
      drag.current = {
        id: event.pointerId,
        x: spot.px,
        y: spot.py,
        at: Date.now(),
        moved: false,
        // The right-hand rail scrolls; everywhere else drags the pointer.
        scroll: Boolean(rect && spot.px > rect.width * 0.84),
      };
      twoFingerY.current = null;
      pendingMove.current = { x: 0, y: 0 };
      setDotVisible(true);
      paintDot();
      setPressed(true);
    } else if (pointers.current.size === 2) {
      if (drag.current) drag.current.moved = true;
      const values = [...pointers.current.values()];
      twoFingerY.current = (values[0]!.py + values[1]!.py) / 2;
    }
  };

  const pointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    event.preventDefault();
    const rect = surfaceRef.current?.getBoundingClientRect();
    const spot = pointFromEvent(event);
    pointers.current.set(event.pointerId, { px: spot.px, py: spot.py });

    // Two fingers anywhere on the pad scroll the page.
    if (pointers.current.size >= 2) {
      if (drag.current) drag.current.moved = true;
      const values = [...pointers.current.values()];
      const avg = (values[0]!.py + values[1]!.py) / 2;
      if (twoFingerY.current !== null) {
        const dy = twoFingerY.current - avg;
        if (Math.abs(dy) > 1) {
          scrollPixels(dy);
          twoFingerY.current = avg;
        }
      }
      return;
    }

    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;

    if (current.scroll) {
      const delta = current.y - spot.py;
      current.y = spot.py;
      current.moved = true;
      if (Math.abs(delta) > 0.5) scrollPixels(delta);
      return;
    }

    const dx = spot.px - current.x;
    const dy = spot.py - current.y;
    current.x = spot.px;
    current.y = spot.py;
    if (Math.hypot(dx, dy) > 2) current.moved = true;
    if (!rect || (!dx && !dy)) return;

    // Relative pointer movement: the big-screen cursor moves on from where it
    // is now, like a laptop trackpad, instead of jumping to the touch point.
    const ndx = (dx / rect.width) * 1.7;
    const ndy = (dy / rect.height) * 1.7;
    cursor.current = {
      x: Math.max(0, Math.min(1, cursor.current.x + ndx)),
      y: Math.max(0, Math.min(1, cursor.current.y + ndy)),
    };
    paintDot();
    pendingMove.current = { x: pendingMove.current.x + ndx, y: pendingMove.current.y + ndy };
    const now = performance.now();
    if (now - lastSend.current > 24) {
      lastSend.current = now;
      flushMove();
    }
  };

  const pointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    event.preventDefault();
    const current = drag.current;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) twoFingerY.current = null;
    if (current && current.id === event.pointerId && !current.moved && Date.now() - current.at < 450) {
      // Tap clicks where the big-screen pointer already is.
      sendRemote({ action: 'click' });
    } else if (current && current.id === event.pointerId) {
      flushMove();
    }
    if (pointers.current.size === 0) {
      drag.current = null;
      setPressed(false);
    }
  };

  return (
    <main className="remote-pad">
      <div
        ref={surfaceRef}
        className={`remote-surface ${pressed ? 'pressed' : ''}`}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={pointerUp}
        onContextMenu={(event) => event.preventDefault()}
      >
        <div className="remote-surface-grid" aria-hidden="true" />
        <div className="remote-surface-copy">
          <span className="eyebrow">{gameName ? `Playing ${gameName}` : 'Remote trackpad'}</span>
          <h2>{gameName ? 'Drag to aim · tap to act' : 'Drag to move · tap to click'}</h2>
          <p>Drag anywhere to move the pointer on from where it is. Two fingers, or drag the right edge, to scroll.</p>
        </div>
        <span
          ref={dotRef}
          className={`remote-dot ${dotVisible ? 'visible' : ''}`}
          style={{ left: `${cursor.current.x * 100}%`, top: `${cursor.current.y * 100}%` }}
          aria-hidden="true"
        />
        <div className="remote-scroll-rail" aria-hidden="true">
          <span>SCROLL</span>
        </div>
      </div>
      <div className="remote-pad-actions">
        <HoldScrollButton direction={-1} sendRemote={sendRemote} label="↑ Page" />
        <button type="button" className="remote-pad-btn remote-pad-btn-main" onClick={() => sendRemote({ action: 'click' })}>
          Click
        </button>
        <HoldScrollButton direction={1} sendRemote={sendRemote} label="↓ Page" />
        {forcePad && gameName ? (
          <button type="button" className="remote-pad-btn accent" onClick={onExitPad}>
            Back to game
          </button>
        ) : null}
      </div>
    </main>
  );
}

/** Page button that repeats while held, so long pages scroll without tapping. */
function HoldScrollButton({
  direction,
  sendRemote,
  label,
}: {
  direction: -1 | 1;
  sendRemote: (event: Record<string, unknown>) => void;
  label: string;
}) {
  const timer = useRef<number | null>(null);
  const stop = () => {
    if (timer.current) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
  };
  const start = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic pointers cannot be captured */
    }
    sendRemote({ action: 'scroll', dy: direction * 320 });
    stop();
    timer.current = window.setInterval(() => sendRemote({ action: 'scroll', dy: direction * 180 }), 120);
  };
  useEffect(() => stop, []);
  return (
    <button
      type="button"
      className="remote-pad-btn"
      onPointerDown={start}
      onPointerUp={stop}
      onPointerCancel={stop}
      onPointerLeave={stop}
      onContextMenu={(event) => event.preventDefault()}
    >
      {label}
    </button>
  );
}

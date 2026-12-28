import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import type { ControllerConfig, JoinResult, PublicRoom } from '../lib/types';
import { controlsForSlug } from '../lib/controls';
import { Icon } from '../components/Icons';
import { Logo } from '../components/Logo';
import { FullGamepad, type GamepadButtonId } from '../components/FullGamepad';
import { ControllerTune } from '../components/ControllerTune';
import { controllerPrefStyle, loadControllerPrefs, saveControllerPrefs, type ControllerPrefs } from '../lib/controllerPrefs';
import { useToast } from '../context/ToastContext';
import { ErrorState } from '../components/Skeleton';
import { BrandLoading } from '../components/BrandLoading';

interface Identity {
  token: string;
  playerId: string;
  slot: number;
  color: string;
  nickname: string;
}

interface SavedIdentity extends Identity {
  code: string;
}

function savedKey(code: string): string {
  return `cp_controller_${code.toUpperCase()}`;
}

function readSaved(code: string): SavedIdentity | null {
  try {
    const raw = sessionStorage.getItem(savedKey(code));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedIdentity;
    if (!parsed?.token || !parsed?.playerId) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeSaved(code: string, identity: Identity): void {
  try {
    sessionStorage.setItem(savedKey(code), JSON.stringify({ ...identity, code: code.toUpperCase() }));
  } catch {
    /* storage may be unavailable in private mode */
  }
}

const DEFAULT_CONFIG: ControllerConfig = {
  version: 1,
  layout: 'gamepad',
  buttons: [
    { id: 'lt', label: 'LT' },
    { id: 'lb', label: 'LB' },
    { id: 'rt', label: 'RT' },
    { id: 'rb', label: 'RB' },
    { id: 'y', label: 'Y' },
    { id: 'x', label: 'X' },
    { id: 'b', label: 'B' },
    { id: 'a', label: 'A' },
    { id: 'guide', label: 'Guide' },
    { id: 'back', label: 'Back' },
    { id: 'start', label: 'Start' },
  ],
  hints: 'Left stick moves, right stick looks, and the face buttons act.',
};

export function Controller() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [codeInput, setCodeInput] = useState(code.toUpperCase());
  const [nickname, setNickname] = useState('');
  const [roomInfo, setRoomInfo] = useState<PublicRoom | null>(null);
  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [config, setConfig] = useState<ControllerConfig>(DEFAULT_CONFIG);
  const [customControllerUrl, setCustomControllerUrl] = useState<string | null>(null);
  const [gameName, setGameName] = useState('');
  const [loadingRoom, setLoadingRoom] = useState(Boolean(code));
  const [roomError, setRoomError] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [status, setStatus] = useState<'idle' | 'connecting' | 'waiting' | 'live' | 'closed' | 'error'>('idle');
  const [closedReason, setClosedReason] = useState('');
  const [prefs, setPrefs] = useState<ControllerPrefs>(() => loadControllerPrefs());
  const [tuning, setTuning] = useState(false);
  const [hudEditing, setHudEditing] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const closedByUs = useRef(false);
  const retryRef = useRef(0);
  const retryTimer = useRef<number | null>(null);
  const identityRef = useRef<Identity | null>(null);
  identityRef.current = identity;
  const frameRef = useRef<HTMLIFrameElement>(null);
  const customOrigin = useMemo(() => {
    if (!customControllerUrl) return '';
    try {
      return new URL(customControllerUrl).origin;
    } catch {
      return '';
    }
  }, [customControllerUrl]);

  const normalizedCode = code.toUpperCase();
  const started = room?.status === 'STARTED';
  const playerMin = room?.game.playerMin ?? 2;

  const loadRoomInfo = useCallback(async (roomCode: string, signal?: AbortSignal) => {
    setLoadingRoom(true);
    setRoomError('');
    try {
      const data = await api.get<{ room: PublicRoom }>(`/rooms/${encodeURIComponent(roomCode)}`, signal);
      setRoomInfo(data.room);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setRoomError((err as Error).message);
      setRoomInfo(null);
    } finally {
      setLoadingRoom(false);
    }
  }, []);

  useEffect(() => {
    if (!normalizedCode) {
      setRoomInfo(null);
      setRoomError('');
      setLoadingRoom(false);
      return;
    }
    const controller = new AbortController();
    void loadRoomInfo(normalizedCode, controller.signal);
    setCodeInput(normalizedCode);
    const saved = readSaved(normalizedCode);
    if (saved) {
      const { code: _code, ...rest } = saved;
      setIdentity(rest);
      setNickname(saved.nickname);
    }
    return () => controller.abort();
  }, [normalizedCode, loadRoomInfo]);

  const join = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = nickname.trim();
    if (name.length < 1) {
      setJoinError('Enter the name other players will see.');
      return;
    }
    setJoining(true);
    setJoinError('');
    try {
      const result = await api.post<JoinResult>(`/rooms/${encodeURIComponent(normalizedCode)}/join`, { nickname: name });
      const next: Identity = {
        token: result.playerToken,
        playerId: result.playerId,
        slot: result.slot,
        color: result.color,
        nickname: result.nickname,
      };
      writeSaved(normalizedCode, next);
      setIdentity(next);
      setRoom(result.room);
      setGameName(result.game?.name ?? result.room.game.name);
      setConfig(result.controllerConfig ?? DEFAULT_CONFIG);
      setCustomControllerUrl(result.customControllerUrl);
    } catch (err) {
      setJoinError((err as Error).message);
    } finally {
      setJoining(false);
    }
  };

  const sendInput = useCallback((input: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'input', input }));
    }
  }, []);

  useEffect(() => {
    if (!identity) return;
    closedByUs.current = false;
    retryRef.current = 0;
    setStatus('connecting');

    const open = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws?role=player`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'player:auth', token: identity.token }));
      };

      ws.onmessage = (event) => {
        let data: any;
        try {
          data = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (!data || typeof data.type !== 'string') return;
        if (data.type === 'player:ready') {
          retryRef.current = 0;
          setStatus(data.room?.status === 'STARTED' ? 'live' : 'waiting');
          if (data.room) setRoom(data.room as PublicRoom);
          if (data.controllerConfig) setConfig(data.controllerConfig as ControllerConfig);
          if (data.customControllerUrl) setCustomControllerUrl(String(data.customControllerUrl));
          if (data.you) {
            setIdentity((current) =>
              current
                ? { ...current, slot: Number(data.you.slot), color: String(data.you.color), nickname: String(data.you.nickname) }
                : current,
            );
          }
          if (data.game?.name) setGameName(String(data.game.name));
        }
        if (data.type === 'room:state') {
          if (data.room) {
            setRoom(data.room as PublicRoom);
            const nextStatus = (data.room as PublicRoom).status;
            if (nextStatus === 'STARTED') setStatus('live');
            if (nextStatus === 'LOBBY') setStatus((current) => (current === 'live' ? 'waiting' : current));
            if (nextStatus === 'ENDED' || nextStatus === 'EXPIRED') {
              setStatus('closed');
              setClosedReason(nextStatus.toLowerCase());
            }
          }
        }
        if (data.type === 'room:closed') {
          closedByUs.current = true;
          setStatus('closed');
          setClosedReason(String(data.reason ?? 'room_closed'));
          ws.close();
        }
        if (data.type === 'error') {
          toast(String(data.message ?? 'The room reported an error.'), 'error');
        }
      };

      ws.onclose = (event) => {
        if (closedByUs.current) return;
        if (event.code === 4003 || event.code === 4004) {
          setStatus('error');
          setJoinError(
            event.code === 4004
              ? 'This room has closed.'
              : 'Your controller session expired. Join the room again from the lobby.',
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
        const delay = Math.min(6000, 500 * 2 ** retryRef.current);
        retryTimer.current = window.setTimeout(open, delay);
      };
      ws.onerror = () => ws.close();
    };

    open();

    const heartbeat = window.setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'ping' }));
      }
    }, 20_000);

    return () => {
      closedByUs.current = true;
      window.clearInterval(heartbeat);
      if (retryTimer.current) window.clearTimeout(retryTimer.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [identity?.token, normalizedCode, toast]);

  useEffect(() => {
    if (!started) return;
    try {
      const orientation = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
      void orientation?.lock?.('landscape')?.catch(() => undefined);
    } catch {
      /* orientation locking is optional */
    }
  }, [started]);

  useEffect(() => {
    if (!customControllerUrl || !identity) return;
    const handler = (event: MessageEvent) => {
      if (!customOrigin || event.origin !== customOrigin) return;
      if (event.source !== frameRef.current?.contentWindow) return;
      const data = event.data as Record<string, unknown> | null;
      if (!data || data.source !== 'cartel-controller') return;
      if (data.type === 'cp:input' && data.input && typeof data.input === 'object') {
        sendInput(data.input as Record<string, unknown>);
      }
      if (data.type === 'cp:controller-ready') {
        frameRef.current?.contentWindow?.postMessage(
          {
            type: 'cp:controller-context',
            player: identity,
            room: room ? { code: room.code, status: room.status } : null,
            controllerConfig: config,
            game: { name: gameName },
          },
          customOrigin,
        );
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [customControllerUrl, customOrigin, identity, room, config, gameName, sendInput]);

  const sendContextToCustom = useCallback(() => {
    if (!customControllerUrl || !identity || !customOrigin) return;
    frameRef.current?.contentWindow?.postMessage(
      {
        type: 'cp:controller-context',
        player: identity,
        room: room ? { code: room.code, status: room.status } : null,
        controllerConfig: config,
        game: { name: gameName },
      },
      customOrigin,
    );
  }, [customControllerUrl, customOrigin, identity, room, config, gameName]);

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

  const enterFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.();
      const orientation = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
      await orientation?.lock?.('landscape')?.catch(() => undefined);
    } catch {
      /* fullscreen and orientation lock are optional */
    }
  };

  const gameControls = controlsForSlug(room?.game.slug ?? roomInfo?.game.slug);

  const updatePrefs = (next: ControllerPrefs) => {
    setPrefs(next);
    saveControllerPrefs(next);
  };

  if (!normalizedCode) {
    return <JoinScreen codeInput={codeInput} setCodeInput={setCodeInput} />;
  }

  if (loadingRoom && !roomInfo) {
    return (
      <div className="controller-page">
        <ControllerHeader />
        <div className="controller-wait">
          <BrandLoading label={`Looking for room ${normalizedCode}`} />
          <p>Looking for room {normalizedCode}…</p>
        </div>
      </div>
    );
  }

  if (roomError) {
    return (
      <div className="controller-page">
        <ControllerHeader />
        <div className="controller-wait">
          <ErrorState title="Room not available" message={roomError} />
          <Link to="/controller" className="btn btn-secondary btn-sm">
            Try another code
          </Link>
        </div>
      </div>
    );
  }

  if (!identity) {
    const status = roomInfo?.status;
    return (
      <div className="controller-page">
        <ControllerHeader status={`Room ${normalizedCode}`} />
        <div className="controller-wait">
          <div className="eyebrow">Joining {roomInfo?.game.name ?? 'the game'}</div>
          <h1>Pick a player name</h1>
          <p>
            {status === 'STARTED'
              ? 'This match has already started. Ask the host for a new room.'
              : `Room ${normalizedCode} is in the lobby. Enter the name that will appear on the big screen.`}
          </p>
          {status === 'LOBBY' ? (
            <form className="form" style={{ width: 'min(340px, 100%)' }} onSubmit={join}>
              {joinError ? <div className="form-error">{joinError}</div> : null}
              <div className="field">
                <label htmlFor="join-name">Your name</label>
                <input
                  id="join-name"
                  className="input"
                  value={nickname}
                  onChange={(event) => setNickname(event.target.value)}
                  maxLength={18}
                  autoFocus
                  autoComplete="nickname"
                  placeholder="e.g. Harsh"
                />
                <span className="field-hint">Up to 18 characters. The host sees this name.</span>
              </div>
              <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={joining}>
                {joining ? 'Joining…' : 'Join room'}
              </button>
            </form>
          ) : (
            <Link to="/controller" className="btn btn-secondary btn-sm">
              Enter a different code
            </Link>
          )}
        </div>
      </div>
    );
  }

  if (status === 'closed') {
    return (
      <div className="controller-page">
        <ControllerHeader status="Room ended" />
        <div className="controller-wait">
          <Icon name="gamepad" size={34} />
          <h1>The room has ended</h1>
          <p>{closedReason === 'host_ended' ? 'The host closed the room.' : 'This room expired. Scan a fresh code to join again.'}</p>
          <Link to="/controller" className="btn btn-primary">
            Join another room
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="controller-page" style={controllerPrefStyle(prefs) as React.CSSProperties}>
      <div className="controller-head">
        <div className="controller-game">
          <strong>{gameName || room?.game.name || 'Cartel Play'}</strong>
          <span>
            Room {normalizedCode} · Player {identity.slot} · {identity.nickname}
            {status === 'connecting' ? ' · Reconnecting…' : started ? ' · Live' : ' · Waiting'}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className={`controller-status ${started && status === 'live' ? 'live' : ''}`}>
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: started && status === 'live' ? 'var(--success)' : 'var(--gold)',
              }}
            />
            {status === 'connecting' ? 'Connecting' : started ? 'Live' : 'Lobby'}
          </span>
          <button type="button" className="icon-btn" aria-label="Customize controller" onClick={() => setTuning(true)} style={{ width: 32, height: 32 }}>
            <Icon name="settings" size={16} />
          </button>
          <button type="button" className="icon-btn" aria-label="Fullscreen" onClick={() => void enterFullscreen()} style={{ width: 32, height: 32 }}>
            <Icon name="fullscreen" size={16} />
          </button>
          <button type="button" className="icon-btn" aria-label="Leave room" onClick={leave} style={{ width: 32, height: 32 }}>
            <Icon name="logout" size={16} />
          </button>
        </div>
      </div>

      {!started ? (
        <div className="controller-wait">
          <div className="eyebrow">You are in</div>
          <h1>Waiting for the host</h1>
          <p>
            {room ? `${room.players.filter((player) => player.connected).length} of ${room.maxPlayers} players connected.` : 'Connecting to the room.'}{' '}
            The game needs at least {playerMin} players to start.
          </p>
          <div className="controller-code" aria-label={`Room code ${normalizedCode}`}>
            {normalizedCode.split('').map((letter, index) => (
              <span key={`${letter}-${index}`}>{letter}</span>
            ))}
          </div>
          {room ? (
            <div className="player-list" style={{ width: 'min(320px, 100%)' }}>
              {room.players.map((player) => (
                <div className="player-row" key={player.id} style={player.id === identity.playerId ? { borderColor: identity.color } : undefined}>
                  <span
                    className="player-dot"
                    style={{ background: player.color, boxShadow: `0 0 10px ${player.color}66` }}
                  />
                  <span>{player.nickname}</span>
                  {player.id === identity.playerId ? <small style={{ color: 'var(--lavender)' }}>You</small> : null}
                  <small style={{ color: player.connected ? 'var(--success)' : 'var(--muted-2)' }}>
                    {player.connected ? 'Ready' : 'Away'}
                  </small>
                </div>
              ))}
            </div>
          ) : null}
          <p className="small" style={{ color: 'var(--muted-2)' }}>
            Keep this screen open. You can rotate your phone when the match starts.
          </p>
        </div>
      ) : customControllerUrl ? (
        <div className="controller-body" style={{ padding: 0 }}>
          <iframe
            ref={frameRef}
            title="Custom controller"
            src={`${customControllerUrl}${customControllerUrl.includes('?') ? '&' : '?'}cpOrigin=${encodeURIComponent(window.location.origin)}`}
            onLoad={sendContextToCustom}
            sandbox="allow-scripts allow-same-origin"
            style={{ width: '100%', height: '100%', border: 0, borderRadius: 16, background: '#0d0b12' }}
          />
        </div>
      ) : config.layout === 'gamepad' ? (
        <div className="controller-body">
          <div className="controller-hint">
            {config.hints ?? 'Left stick moves · right stick looks · face buttons act.'}
          </div>
          <FullGamepad
            onInput={sendInput}
            accent={config.accent}
            captions={gameControls?.padCaptions}
            haptics={prefs.haptics}
            hud={prefs.hud}
            onHudChange={(hud) => updatePrefs({ ...prefs, hud })}
            editingHud={hudEditing}
            onEditingHudChange={setHudEditing}
            labels={
              Object.fromEntries(config.buttons.map((button) => [button.id, button.label])) as Partial<
                Record<GamepadButtonId, string>
              >
            }
          />
          <div className="controller-bottom">
            <div className="turn-device">
              <Icon name="phone" size={13} />
              Landscape gives you more room. Your controller reconnects automatically.
            </div>
          </div>
        </div>
      ) : (
        <div className="controller-body">
          <div className="controller-hint">
            {config.hints ?? (config.layout === 'dpad' ? 'Use the pad to move, tap A or B to act.' : 'Drag the stick to move, tap A or B to act.')}
          </div>
          <div className="joystick-wrap">
            {config.layout === 'dpad' ? (
              <Dpad sendInput={sendInput} />
            ) : (
              <Joystick sendInput={sendInput} />
            )}
            <div className="action-pad">
              {config.buttons.map((button) => (
                <ActionButton
                  key={button.id}
                  id={button.id}
                  label={button.label}
                  color={button.color}
                  sendInput={sendInput}
                />
              ))}
              {!config.buttons.length
                ? [['a', 'A'], ['b', 'B']].map(([id, label]) => (
                    <ActionButton key={id} id={id!} label={label!} sendInput={sendInput} />
                  ))
                : null}
            </div>
          </div>
          <div className="controller-bottom">
            <div className="turn-device">
              <Icon name="phone" size={13} />
              Landscape gives you more room. Your controller reconnects automatically.
            </div>
          </div>
        </div>
      )}

      <ControllerTune
        open={tuning}
        prefs={prefs}
        onChange={updatePrefs}
        onClose={() => setTuning(false)}
        onEditHud={
          started && config.layout === 'gamepad' && !customControllerUrl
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

function ControllerHeader({ status }: { status?: string }) {
  return (
    <div className="controller-head">
      <Logo to="/" />
      {status ? <span className="controller-status">{status}</span> : <span className="eyebrow">Phone controller</span>}
    </div>
  );
}

function JoinScreen({ codeInput, setCodeInput }: { codeInput: string; setCodeInput: (value: string) => void }) {
  const navigate = useNavigate();
  const [error, setError] = useState('');

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const code = codeInput.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,8}$/.test(code)) {
      setError('Room codes are 4–8 letters and numbers.');
      return;
    }
    setError('');
    navigate(`/controller/${code}`);
  };

  return (
    <div className="controller-page">
      <ControllerHeader />
      <div className="controller-wait">
        <div className="eyebrow">Cartel Play controller</div>
        <h1>Join a room</h1>
        <p>Enter the code shown on the big screen. No app to install.</p>
        <form className="form" style={{ width: 'min(340px, 100%)' }} onSubmit={submit}>
          {error ? <div className="form-error">{error}</div> : null}
          <div className="field">
            <label htmlFor="room-code">Room code</label>
            <input
              id="room-code"
              className="input"
              value={codeInput}
              onChange={(event) => setCodeInput(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
              maxLength={8}
              autoFocus
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="ABC123"
              style={{ letterSpacing: '0.24em', textTransform: 'uppercase', fontSize: 20, textAlign: 'center', fontWeight: 700 }}
            />
          </div>
          <button type="submit" className="btn btn-primary btn-lg btn-block">
            Find room
          </button>
        </form>
        <p className="small" style={{ color: 'var(--muted-2)', maxWidth: 300 }}>
          The controller works over a secure WebSocket. Game video is never streamed to your phone.
        </p>
      </div>
    </div>
  );
}

function Joystick({ sendInput }: { sendInput: (input: Record<string, unknown>) => void }) {
  const areaRef = useRef<HTMLDivElement>(null);
  const active = useRef<number | null>(null);
  const latest = useRef({ x: 0, y: 0 });
  const timer = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const updateFromEvent = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = areaRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const max = rect.width * 0.3;
    let dx = event.clientX - cx;
    let dy = event.clientY - cy;
    const distance = Math.hypot(dx, dy);
    if (distance > max) {
      dx = (dx / distance) * max;
      dy = (dy / distance) * max;
    }
    latest.current = { x: dx / max, y: dy / max };
    setKnob({ x: dx, y: dy });
  };

  const start = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!areaRef.current) return;
    active.current = event.pointerId;
    areaRef.current.setPointerCapture(event.pointerId);
    updateFromEvent(event);
    if (timer.current) window.clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      sendInput({ kind: 'move', x: latest.current.x, y: latest.current.y });
    }, 45);
    sendInput({ kind: 'move', x: latest.current.x, y: latest.current.y });
  };

  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    if (active.current !== event.pointerId) return;
    event.preventDefault();
    updateFromEvent(event);
  };

  const end = (event: React.PointerEvent<HTMLDivElement>) => {
    if (active.current !== event.pointerId) return;
    active.current = null;
    latest.current = { x: 0, y: 0 };
    setKnob({ x: 0, y: 0 });
    if (timer.current) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
    sendInput({ kind: 'move', x: 0, y: 0 });
    navigator.vibrate?.(8);
  };

  useEffect(
    () => () => {
      if (timer.current) window.clearInterval(timer.current);
    },
    [],
  );

  return (
    <div
      ref={areaRef}
      className="joystick"
      role="application"
      aria-label="Movement joystick"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onPointerLeave={(event) => {
        if (active.current === event.pointerId) end(event);
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span className="joystick-knob" style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }} />
    </div>
  );
}

const DPAD_VECTORS: Record<string, { x: number; y: number; arrow: string; area: string }> = {
  up: { x: 0, y: -1, arrow: '↑', area: 'up' },
  left: { x: -1, y: 0, arrow: '←', area: 'left' },
  right: { x: 1, y: 0, arrow: '→', area: 'right' },
  down: { x: 0, y: 1, arrow: '↓', area: 'down' },
};

function Dpad({ sendInput }: { sendInput: (input: Record<string, unknown>) => void }) {
  const pressed = useRef<Set<string>>(new Set());
  const timer = useRef<number | null>(null);

  const emit = () => {
    let x = 0;
    let y = 0;
    for (const direction of pressed.current) {
      x += DPAD_VECTORS[direction]?.x ?? 0;
      y += DPAD_VECTORS[direction]?.y ?? 0;
    }
    sendInput({ kind: 'move', x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) });
  };

  const start = (direction: string) => {
    pressed.current.add(direction);
    emit();
    if (timer.current) window.clearInterval(timer.current);
    timer.current = window.setInterval(emit, 45);
    navigator.vibrate?.(6);
  };

  const end = (direction: string) => {
    pressed.current.delete(direction);
    if (!pressed.current.size && timer.current) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
    emit();
  };

  useEffect(
    () => () => {
      if (timer.current) window.clearInterval(timer.current);
    },
    [],
  );

  return (
    <div className="dpad" aria-label="Direction pad">
      {Object.entries(DPAD_VECTORS).map(([direction, vector]) => (
        <button
          key={direction}
          type="button"
          className={vector.area}
          aria-label={direction}
          onPointerDown={(event) => {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            start(direction);
          }}
          onPointerUp={() => end(direction)}
          onPointerCancel={() => end(direction)}
          onPointerLeave={() => end(direction)}
          onContextMenu={(event) => event.preventDefault()}
        >
          {vector.arrow}
        </button>
      ))}
      <span className="center" aria-hidden="true" />
    </div>
  );
}

function ActionButton({
  id,
  label,
  color,
  sendInput,
}: {
  id: string;
  label: string;
  color?: string;
  sendInput: (input: Record<string, unknown>) => void;
}) {
  const [pressed, setPressed] = useState(false);
  const release = () => {
    setPressed(false);
    sendInput({ kind: 'button', id, down: false });
  };
  return (
    <button
      type="button"
      className={`action-btn ${pressed ? 'pressed' : ''}`}
      aria-label={`Button ${label}`}
      style={color ? { color, borderColor: `${color}55` } : undefined}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        setPressed(true);
        navigator.vibrate?.(12);
        sendInput({ kind: 'button', id, down: true });
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={() => {
        if (pressed) release();
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {label}
    </button>
  );
}

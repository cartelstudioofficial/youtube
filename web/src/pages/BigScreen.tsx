import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import type { CreatedRoom, Game, PublicRoom, RoomPlayer } from '../lib/types';
import { ratioValue } from '../lib/format';
import { controlsForGame, buttonKeyMap } from '../lib/controls';
import { Icon } from '../components/Icons';
import { PageLoading, ErrorState } from '../components/Skeleton';
import { useToast } from '../context/ToastContext';

const COLORS = ['#B9A4ED', '#F2C879', '#7ED9C3', '#F58F9A', '#8FB8FF', '#D6A6F5', '#9BE37A', '#FFB07A'];

function playerColor(player: RoomPlayer): string {
  return player.color || COLORS[(player.slot - 1) % COLORS.length];
}

function withOrigin(playUrl: string): string {
  const url = new URL(playUrl);
  url.searchParams.set('cpOrigin', window.location.origin);
  return url.toString();
}

export function BigScreen() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [game, setGame] = useState<Game | null>(null);
  const [loadingGame, setLoadingGame] = useState(true);
  const [gameError, setGameError] = useState('');
  const [room, setRoom] = useState<CreatedRoom | null>(null);
  const [roomState, setRoomState] = useState<PublicRoom | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [connected, setConnected] = useState(false);
  const [ended, setEnded] = useState<string | null>(null);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [copied, setCopied] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const closedByUs = useRef(false);
  const retryRef = useRef(0);
  const retryTimer = useRef<number | null>(null);
  const createdSlug = useRef('');
  const startedRef = useRef(false);

  const loadGame = useCallback(
    async (signal?: AbortSignal) => {
      setLoadingGame(true);
      try {
        const data = await api.get<{ game: Game }>(`/games/${encodeURIComponent(slug)}`, signal);
        setGame(data.game);
        setGameError('');
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setGameError((err as Error).message);
      } finally {
        setLoadingGame(false);
      }
    },
    [slug],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadGame(controller.signal);
    return () => controller.abort();
  }, [loadGame]);

  const createRoom = useCallback(async () => {
    if (!game) return;
    setCreating(true);
    setCreateError('');
    setEnded(null);
    setRoomState(null);
    try {
      const result = await api.post<CreatedRoom>('/rooms', { slug: game.slug });
      setRoom(result);
      setRoomState({
        code: result.code,
        roomId: result.roomId,
        game: {
          id: result.game.slug,
          slug: result.game.slug,
          name: result.game.name,
          aspectRatio: result.game.aspectRatio,
          playerMin: result.game.playerMin,
          playerMax: result.game.playerMax,
        },
        status: 'LOBBY',
        maxPlayers: result.maxPlayers,
        startedAt: null,
        expiresAt: new Date(result.expiresAt).getTime(),
        players: [],
      });
      startedRef.current = false;
    } catch (err) {
      setCreateError((err as Error).message);
    } finally {
      setCreating(false);
    }
  }, [game]);

  useEffect(() => {
    if (!game || game.supportsBigScreen === false) return;
    if (createdSlug.current === game.slug) return;
    createdSlug.current = game.slug;
    void createRoom();
  }, [game, createRoom]);

  const sendToGame = useCallback(
    (payload: Record<string, unknown>) => {
      if (!room?.game.playUrl) return;
      try {
        const target = new URL(room.game.playUrl).origin;
        frameRef.current?.contentWindow?.postMessage(payload, target);
      } catch {
        /* frame not ready */
      }
    },
    [room],
  );

  // Phone input arrives as button ids; the injected game bridge needs the key map
  // to turn those into keyboard events for builds that do not ship the SDK.
  const controls = useMemo(() => controlsForGame(game), [game]);
  const controlsRef = useRef(controls);
  controlsRef.current = controls;

  useEffect(() => {
    if (!room) return;
    closedByUs.current = false;
    retryRef.current = 0;

    const open = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${protocol}//${window.location.host}/ws?role=host&code=${encodeURIComponent(room.code)}`,
      );
      wsRef.current = ws;

      ws.onopen = () => {
        retryRef.current = 0;
        setConnected(true);
        ws.send(JSON.stringify({ type: 'host:auth', token: room.hostToken }));
      };

      ws.onmessage = (event) => {
        let data: any;
        try {
          data = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (!data || typeof data.type !== 'string') return;
        if (data.type === 'host:ready' || data.type === 'room:state') {
          if (data.room) setRoomState(data.room as PublicRoom);
        }
        if (data.type === 'controller:input') {
          const incoming = data.input as Record<string, unknown> | null;
          const controls = controlsRef.current;
          sendToGame({
            type: 'cp:input',
            playerId: data.playerId,
            slot: data.slot,
            nickname: data.nickname,
            input: incoming
              ? { ...incoming, map: controls.movement, keys: buttonKeyMap(controls) }
              : incoming,
          });
        }
        if (data.type === 'error') {
          toast(String(data.message ?? 'The room reported an error.'), 'error');
        }
        if (data.type === 'room:closed') {
          closedByUs.current = true;
          setEnded(String(data.reason ?? 'room_closed'));
          setConnected(false);
          ws.close();
        }
        if (data.type === 'pong') return;
      };

      ws.onclose = () => {
        setConnected(false);
        if (closedByUs.current) return;
        retryRef.current = Math.min(retryRef.current + 1, 5);
        const delay = Math.min(8000, 600 * 2 ** retryRef.current);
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
  }, [room?.code, room?.hostToken, sendToGame, toast]);

  useEffect(() => {
    if (!roomState) return;
    if (roomState.status === 'STARTED' && !startedRef.current) {
      startedRef.current = true;
      sendToGame({ type: 'cp:start', players: roomState.players });
    }
    if (roomState.status === 'STARTED') {
      sendToGame({ type: 'cp:players', players: roomState.players });
    }
    if (roomState.status === 'ENDED' || roomState.status === 'EXPIRED') {
      setEnded(roomState.status.toLowerCase());
      sendToGame({ type: 'cp:end', reason: roomState.status.toLowerCase() });
    }
  }, [roomState, sendToGame]);

  useEffect(() => {
    if (!iframeLoaded || !roomState) return;
    sendToGame({
      type: 'cp:session',
      room: { code: roomState.code, startedAt: roomState.startedAt },
      players: roomState.players,
      started: roomState.status === 'STARTED',
    });
  }, [iframeLoaded, roomState, sendToGame]);

  const connectedPlayers = useMemo(
    () => (roomState?.players ?? []).filter((player) => player.connected),
    [roomState],
  );

  const start = () => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) {
      toast('The room is reconnecting. Try again in a moment.', 'error');
      return;
    }
    wsRef.current.send(JSON.stringify({ type: 'start' }));
  };

  const endRoom = async () => {
    if (!room) return;
    try {
      await api.post(`/rooms/${encodeURIComponent(room.code)}/end`, { hostToken: room.hostToken });
    } catch {
      /* the socket close will still end a room the server has already removed */
    }
    closedByUs.current = true;
    setEnded('host_ended');
  };

  const copyJoin = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.joinUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast('Could not copy the link. Select it manually.', 'error');
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await stageRef.current?.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      toast('Fullscreen is not available in this browser.', 'error');
    }
  };

  if (loadingGame && !game) {
    return (
      <div className="page">
        <div className="container">
          <PageLoading label="Loading the big screen room" />
        </div>
      </div>
    );
  }

  if (gameError || !game) {
    return (
      <div className="page">
        <div className="container" style={{ paddingTop: 40 }}>
          <ErrorState title="Game unavailable" message={gameError} onRetry={() => void loadGame()} />
        </div>
      </div>
    );
  }

  if (!game.supportsBigScreen) {
    return (
      <div className="page">
        <div className="container" style={{ paddingTop: 40 }}>
          <ErrorState
            title="Big screen is not supported"
            message={`${game.name} does not include a Big Screen mode. You can still play it solo.`}
          />
          <div style={{ textAlign: 'center', marginTop: 16 }}>
            <Link to={`/game/${game.slug}`} className="btn btn-secondary btn-sm">
              Back to the game
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const ratio = room?.game.aspectRatio ?? game.aspectRatio;
  const frameSrc = room?.game.playUrl ? withOrigin(room.game.playUrl) : '';
  const playerCount = connectedPlayers.length;

  return (
    <div className="page" style={{ paddingBottom: 60 }}>
      <div className="container">
        <div className="meta-row" style={{ paddingTop: 22 }}>
          <Link to={`/game/${game.slug}`} className="section-link">
            <Icon name="arrow-left" size={14} />
            Back to {game.name}
          </Link>
          <span style={{ marginLeft: 'auto' }}>
            <span className={`badge ${connected ? 'success' : 'warn'}`}>{connected ? 'Room live' : 'Connecting…'}</span>
          </span>
        </div>

        <div className="host-shell">
          <div>
            <div
              className="host-stage"
              ref={stageRef}
              style={{ '--ratio': ratioValue(ratio) } as React.CSSProperties}
            >
              <div className="host-badge">
                <span className="badge">Big screen</span>
                {roomState?.status === 'STARTED' ? <span className="badge success">In play</span> : null}
              </div>
              {room?.game.playUrl ? (
                <iframe
                  ref={frameRef}
                  src={frameSrc}
                  title={`${game.name} big screen`}
                  allow="fullscreen; gamepad; autoplay; focus-without-user-activation"
                  allowFullScreen
                  sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-downloads"
                  onLoad={() => setIframeLoaded(true)}
                />
              ) : (
                <div className="host-stage-placeholder">
                  <h2>Build unavailable</h2>
                  <p>The published build for this game is missing from storage. Try again after the publisher re-uploads it.</p>
                </div>
              )}
              {!room && (
                <div className="host-stage-placeholder">
                  {creating ? (
                    <>
                      <div className="spinner" />
                      <h2>Creating your room</h2>
                      <p>We are opening a secure room on this screen.</p>
                    </>
                  ) : (
                    <>
                      <h2>{createError ? 'Could not create a room' : 'Room not created yet'}</h2>
                      <p>{createError || 'Create a room to get a code and QR for your players.'}</p>
                      <button type="button" className="btn btn-primary" onClick={() => void createRoom()}>
                        <Icon name="refresh" size={15} />
                        Try again
                      </button>
                    </>
                  )}
                </div>
              )}
              {ended ? (
                <div className="host-stage-placeholder">
                  <h2>Room closed</h2>
                  <p>
                    {ended === 'host_ended'
                      ? 'You ended the room. Players have been disconnected.'
                      : 'This room expired or was closed. Create a new room to keep playing.'}
                  </p>
                  <div className="inline-actions">
                    <button type="button" className="btn btn-primary" onClick={() => void createRoom()}>
                      <Icon name="refresh" size={15} />
                      New room
                    </button>
                    <Link to={`/game/${game.slug}`} className="btn btn-ghost">
                      Back to game
                    </Link>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="inline-actions" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void toggleFullscreen()}>
                <Icon name="fullscreen" size={14} />
                Fullscreen game
              </button>
              <span className="small" style={{ alignSelf: 'center', color: 'var(--muted-2)' }}>
                No video is streamed: the game runs here and phones send tiny input events over WebSockets.
              </span>
            </div>
          </div>

          <aside className="room-panel">
            <div>
              <div className="eyebrow">Join this room</div>
              <p className="small muted" style={{ marginTop: 4 }}>
                Scan the code or open the link, enter a name, and your phone becomes a controller.
              </p>
            </div>

            {room ? (
              <>
                <div className="room-code">
                  <span>Room code</span>
                  <strong>{room.code}</strong>
                  <button type="button" className="text-btn" onClick={() => void copyJoin()}>
                    {copied ? 'Link copied' : 'Copy join link'}
                  </button>
                </div>
                <div className="room-qr">
                  <img
                    alt={`QR code to join room ${room.code}`}
                    src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(room.qrSvg)}`}
                  />
                </div>
                <div className="room-join-url">
                  <Icon name="external" size={13} />
                  <span>{room.joinUrl}</span>
                </div>
              </>
            ) : (
              <div className="empty" style={{ padding: '28px 16px' }}>
                <strong>Getting a room code…</strong>
                <p>{createError || 'This will only take a moment.'}</p>
              </div>
            )}

            <div>
              <div className="panel-head" style={{ marginBottom: 10 }}>
                <h3>Players</h3>
                <span className={`badge ${playerCount ? 'success' : 'neutral'}`}>
                  {playerCount}/{roomState?.maxPlayers ?? room?.maxPlayers ?? game.playerMax}
                </span>
              </div>
              <div className="player-list">
                {roomState?.players.length ? (
                  [...roomState.players]
                    .sort((a, b) => a.slot - b.slot)
                    .map((player) => (
                      <div className="player-row" key={player.id}>
                        <span
                          className="player-dot"
                          style={{ background: playerColor(player), boxShadow: `0 0 10px ${playerColor(player)}66` }}
                        />
                        <span>{player.nickname}</span>
                        <small style={{ color: player.connected ? 'var(--success)' : 'var(--muted-2)' }}>
                          {player.connected ? 'Connected' : 'Away'}
                        </small>
                      </div>
                    ))
                ) : (
                  <p className="small" style={{ color: 'var(--muted-2)' }}>
                    No players yet. The game needs at least {roomState?.game.playerMin ?? game.playerMin} connected
                    players to start.
                  </p>
                )}
              </div>
            </div>

            {roomState ? (
              <div className="kv" style={{ gap: 6 }}>
                <div>
                  <span>Room owner</span>
                  <span>This screen</span>
                </div>
                <div>
                  <span>Minimum players</span>
                  <span>{roomState.game.playerMin}</span>
                </div>
                <div>
                  <span>Maximum players</span>
                  <span>{roomState.game.playerMax}</span>
                </div>
                <div>
                  <span>Game</span>
                  <span>{game.name}</span>
                </div>
              </div>
            ) : null}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary btn-lg"
                disabled={
                  !roomState ||
                  roomState.status !== 'LOBBY' ||
                  playerCount < (roomState?.game.playerMin ?? game.playerMin) ||
                  !connected ||
                  Boolean(ended)
                }
                onClick={start}
              >
                <Icon name="play" size={16} />
                {roomState?.status === 'STARTED'
                  ? 'Match in progress'
                  : `Start game${roomState && playerCount < roomState.game.playerMin ? ` (${playerCount}/${roomState.game.playerMin} players)` : ''}`}
              </button>
              <button type="button" className="btn btn-ghost" disabled={!room || Boolean(ended)} onClick={() => void endRoom()}>
                End room
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => navigate(`/controller/${room?.code ?? ''}`)}>
                <Icon name="phone" size={15} />
                Open controller on this device
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

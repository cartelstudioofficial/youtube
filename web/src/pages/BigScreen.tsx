import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import type { CreatedRoom, Game, PublicRoom, RoomPlayer } from '../lib/types';
import { ratioValue } from '../lib/format';
import { controlsForGame, buttonKeyMap } from '../lib/controls';
import { Icon } from '../components/Icons';
import { PageLoading, ErrorState } from '../components/Skeleton';
import { BrandLoading } from '../components/BrandLoading';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { cartelGameUrl, fetchCartelWarToken } from '../lib/cw';

const COLORS = ['#B9A4ED', '#F2C879', '#7ED9C3', '#F58F9A', '#8FB8FF', '#D6A6F5', '#9BE37A', '#FFB07A'];

function playerColor(player: RoomPlayer): string {
  return player.color || COLORS[(player.slot - 1) % COLORS.length];
}

function withOrigin(playUrl: string, token?: string | null): string {
  return cartelGameUrl(playUrl, token ?? null);
}

function withSlot(playUrl: string, slot: number, token?: string | null): string {
  return cartelGameUrl(playUrl, token ?? null, { cpSlot: String(slot) });
}

export function BigScreen() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user } = useAuth();
  const [cpToken, setCpToken] = useState<string | null>(null);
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
  const [winner, setWinner] = useState<{ slot: number; label: string } | null>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const splitFrames = useRef<Map<number, HTMLIFrameElement>>(new Map());
  const splitRef = useRef(false);
  const [splitLoaded, setSplitLoaded] = useState<Record<number, boolean>>({});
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
    let cancelled = false;
    if (!user) {
      setCpToken(null);
      return;
    }
    void fetchCartelWarToken().then((token) => {
      if (!cancelled) setCpToken(token);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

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
    setWinner(null);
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
    (payload: Record<string, unknown>, slot?: number) => {
      if (!room?.game.playUrl) return;
      try {
        const target = new URL(room.game.playUrl).origin;
        if (splitRef.current) {
          const frames = slot ? [splitFrames.current.get(slot)] : Array.from(splitFrames.current.values());
          for (const frame of frames) frame?.contentWindow?.postMessage(payload, target);
          return;
        }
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

  const connectedPlayers = useMemo(
    () => (roomState?.players ?? []).filter((player) => player.connected),
    [roomState],
  );
  // Only games that cannot draw both players in one view get the two-pane
  // layout; party games keep a single shared screen.
  const splitMode = Boolean(controls.splitPlayers) && connectedPlayers.length >= 2 && Boolean(room?.game.playUrl);
  splitRef.current = splitMode;
  const splitReady = Boolean(splitLoaded[1] && splitLoaded[2]);

  // Race finishes and match results come back from the game build (SDK or the
  // injected bridge). The host turns them into the on-screen winner plate.
  useEffect(() => {
    const playUrl = room?.game.playUrl;
    if (!playUrl) return;
    let origin = '';
    try {
      origin = new URL(playUrl).origin;
    } catch {
      return;
    }
    const playerName = (slot: number) => {
      const player = roomState?.players.find((entry) => entry.slot === slot);
      return player?.nickname?.trim() || '';
    };
    const announce = (slot: number) => {
      if (!Number.isFinite(slot) || slot < 1) return;
      setWinner({ slot, label: playerName(slot) });
      window.setTimeout(() => setWinner(null), 9000);
    };
    const handler = (event: MessageEvent) => {
      if (event.origin !== origin) return;
      const known =
        event.source === frameRef.current?.contentWindow ||
        Array.from(splitFrames.current.values()).some((frame) => frame?.contentWindow === event.source);
      if (!known) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'cp:game-over') {
        const result = data.result as Record<string, unknown> | undefined;
        const raw = result?.winner ?? result?.slot ?? result?.player;
        const slot = typeof raw === 'string' && /^p?[12]$/i.test(raw) ? Number(raw.replace(/\D/g, '')) : Number(raw);
        if (slot) announce(slot);
        return;
      }
      if (data.type === 'cp:event') {
        const type = String(data.eventType ?? '');
        if (type === 'lap-complete' || type === 'race-finish' || type === 'race-result') {
          const payload = data.payload as Record<string, unknown> | undefined;
          const slot = Number(payload?.winner ?? payload?.slot ?? 0);
          if (slot) announce(slot);
        }
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [room?.game.playUrl, roomState?.players]);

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
          const slot = Number(data.slot ?? 1);
          // Shared-screen two-player games give each phone its own keyboard map
          // (Paddle Duel: W/S vs arrow keys) so both players act independently.
          const profile =
            slot >= 2 && controls.playerTwo
              ? { movement: controls.playerTwo.movement, buttons: controls.playerTwo.buttons }
              : { movement: controls.movement, buttons: controls.buttons };
          sendToGame({
            type: 'cp:input',
            playerId: data.playerId,
            slot,
            nickname: data.nickname,
            input: incoming
              ? { ...incoming, map: profile.movement, keys: buttonKeyMap(profile) }
              : incoming,
          }, slot);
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
    const contentReady = splitMode ? splitReady : iframeLoaded;
    if (roomState.status === 'STARTED' && !startedRef.current && contentReady) {
      startedRef.current = true;
      sendToGame({ type: 'cp:start', players: roomState.players });
    }
    if (roomState.status === 'STARTED' && contentReady) {
      sendToGame({ type: 'cp:players', players: roomState.players });
    }
    if (roomState.status === 'ENDED' || roomState.status === 'EXPIRED') {
      setEnded(roomState.status.toLowerCase());
      sendToGame({ type: 'cp:end', reason: roomState.status.toLowerCase() });
    }
  }, [roomState, sendToGame, splitMode, splitReady, iframeLoaded]);

  useEffect(() => {
    const contentReady = splitMode ? splitReady : iframeLoaded;
    if (!contentReady || !roomState) return;
    sendToGame({
      type: 'cp:session',
      room: { code: roomState.code, startedAt: roomState.startedAt },
      players: roomState.players,
      started: roomState.status === 'STARTED',
    });
  }, [iframeLoaded, splitMode, splitReady, roomState, sendToGame]);

  // Only games that cannot draw both players in one view get the two-pane
  // layout; party games keep a single shared screen.
  const playerName = (slot: number) =>
    roomState?.players.find((player) => player.slot === slot)?.nickname ?? `Player ${slot}`;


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
  const frameSrc = room?.game.playUrl ? withOrigin(room.game.playUrl, cpToken) : '';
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
                splitMode ? (
                  <div className="player-split">
                    {[1, 2].map((slot) => (
                      <section className="player-split-pane" key={slot}>
                        <header className="player-split-head">
                          <span
                            className="player-split-tag"
                            style={{ color: COLORS[(slot - 1) % COLORS.length], borderColor: COLORS[(slot - 1) % COLORS.length] }}
                          >
                            P{slot}
                          </span>
                          <span>{playerName(slot)}</span>
                        </header>
                        <div className="player-split-view">
                          {!splitLoaded[slot] ? (
                            <div className="player-split-wait">
                              <div className="spinner" />
                              <span>Loading {game.name}…</span>
                            </div>
                          ) : null}
                          <iframe
                            ref={(element) => {
                              if (element) splitFrames.current.set(slot, element);
                              else splitFrames.current.delete(slot);
                            }}
                            src={withSlot(room.game.playUrl ?? '', slot, cpToken)}
                            data-slot={slot}
                            title={`${game.name} player ${slot}`}
                            allow="fullscreen; gamepad; autoplay; focus-without-user-activation"
                            allowFullScreen
                            sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-downloads"
                            onLoad={() => setSplitLoaded((current) => ({ ...current, [slot]: true }))}
                          />
                        </div>
                      </section>
                    ))}
                  </div>
                ) : (
                  <>
                    <iframe
                      ref={frameRef}
                      src={frameSrc}
                      title={`${game.name} big screen`}
                      allow="fullscreen; gamepad; autoplay; focus-without-user-activation"
                      allowFullScreen
                      sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-downloads"
                      onLoad={() => setIframeLoaded(true)}
                    />
                    {!iframeLoaded ? <BrandLoading className="bigscreen-frame-loading" label={`Loading ${game.name}`} /> : null}
                  </>
                )
              ) : (
                <div className="host-stage-placeholder">
                  <h2>Build unavailable</h2>
                  <p>The published build for this game is missing from storage. Try again after the publisher re-uploads it.</p>
                </div>
              )}
              {winner ? (
                <div className="duel-winner" role="status" aria-live="assertive">
                  <span className="duel-winner-kicker">{game.name} · result</span>
                  <strong style={{ color: COLORS[(winner.slot - 1) % COLORS.length] }}>
                    Player {winner.slot} wins
                  </strong>
                  {winner.label ? <span className="duel-winner-name">{winner.label}</span> : null}
                </div>
              ) : null}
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
              {ended ? (                <div className="host-stage-placeholder">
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
                <div className="room-qr scan-frame">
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

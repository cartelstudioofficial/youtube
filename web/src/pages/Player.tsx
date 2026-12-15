import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import type { Game } from '../lib/types';
import { ratioValue } from '../lib/format';
import { controlsForGame, buttonKeyMap, type GameControls } from '../lib/controls';
import { Icon } from '../components/Icons';
import { PageLoading, ErrorState } from '../components/Skeleton';
import { TouchGamepad, type GamepadInput } from '../components/TouchGamepad';
import { useConsole } from '../context/ConsoleContext';
import { useAuth } from '../context/AuthContext';
import { cartelGameUrl, fetchCartelWarToken } from '../lib/cw';

interface PlaySession {
  playSessionId: string;
  playUrl: string;
  aspectRatio: string;
}

type PlayMode = 'desktop' | 'mobile' | 'console';

function withOrigin(playUrl: string, token?: string | null): string {
  return cartelGameUrl(playUrl, token ?? null);
}

function withSlot(playUrl: string, slot: number, token?: string | null): string {
  return cartelGameUrl(playUrl, token ?? null, { cpSlot: String(slot) });
}

export function Player() {
  const { slug = '' } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const consoleSession = useConsole();
  const [cpToken, setCpToken] = useState<string | null>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [gameError, setGameError] = useState('');
  const [session, setSession] = useState<PlaySession | null>(null);
  const [playMode, setPlayMode] = useState<PlayMode | null>(null);
  const [starting, setStarting] = useState(false);
  const [playError, setPlayError] = useState('');
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [frameFailed, setFrameFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [score, setScore] = useState<number | null>(null);
  const [gameOver, setGameOver] = useState(false);
  const [consoleStarting, setConsoleStarting] = useState(false);
  const [consoleError, setConsoleError] = useState('');
  const [consoleAutoStarted, setConsoleAutoStarted] = useState(false);
  const [winner, setWinner] = useState<{ slot: number; lap: number | null } | null>(null);
  const [splitLoaded, setSplitLoaded] = useState<Record<number, boolean>>({});
  const [splitLatch, setSplitLatch] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const splitFrames = useRef<Map<number, HTMLIFrameElement>>(new Map());
  const splitRef = useRef(false);
  const splitStarted = useRef(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const loadedAt = useRef(0);
  const modeRef = useRef<PlayMode | null>(null);

  const mode = useMemo(() => {
    if (!game) return 'SOLO';
    if (searchParams.get('mode') === 'local' && game.playModes.includes('LOCAL_MULTIPLAYER')) return 'LOCAL_MULTIPLAYER';
    if (game.playModes.includes('SOLO')) return 'SOLO';
    return game.playModes[0] ?? 'SOLO';
  }, [game, searchParams]);

  const controls: GameControls = useMemo(() => controlsForGame(game), [game]);
  const connectedPhones = useMemo(
    () => consoleSession.phones.filter((phone) => phone.connected),
    [consoleSession.phones],
  );
  // A two-phone race needs two independent copies of the game, one per side.
  // Games that already draw both players in one view (paddle duel, arena clash)
  // do not set splitPlayers and keep the single display.
  const wantsSplit =
    Boolean(session) &&
    playMode === 'console' &&
    Boolean(controls.splitPlayers) &&
    connectedPhones.length >= 2;
  // Stay in split layout for the rest of the match even if a phone sleeps, so
  // neither player's running game is thrown away mid-race.
  const splitMode = wantsSplit || (splitLatch && Boolean(session) && playMode === 'console' && Boolean(controls.splitPlayers));
  splitRef.current = splitMode;
  useEffect(() => {
    if (wantsSplit) setSplitLatch(true);
  }, [wantsSplit]);
  useEffect(() => {
    setSplitLatch(false);
    setSplitLoaded({});
    splitStarted.current = false;
    setWinner(null);
  }, [session?.playSessionId]);
  const phoneName = (slot: number) =>
    connectedPhones.find((phone) => phone.slot === slot)?.nickname ?? `Player ${slot}`;

  const loadGame = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await api.get<{ game: Game }>(`/games/${encodeURIComponent(slug)}`, signal);
      setGame(data.game);
      setGameError('');
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setGameError((err as Error).message);
    }
  }, [slug]);

  useEffect(() => {
    const controller = new AbortController();
    void loadGame(controller.signal);
    return () => controller.abort();
  }, [loadGame]);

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
    modeRef.current = playMode;
  }, [playMode]);

  const start = useCallback(async (nextMode: PlayMode) => {
    if (!game) return;
    setStarting(true);
    setPlayMode(nextMode);
    modeRef.current = nextMode;
    setPlayError('');
    setFrameLoaded(false);
    setGameOver(false);
    setScore(null);
    try {
      // Hand the signed-in Cartel Play account to the game before it boots.
      const token = user ? await fetchCartelWarToken() : null;
      setCpToken(token);
      const result = await api.post<PlaySession>(`/games/${encodeURIComponent(game.slug)}/play-sessions`, { mode });
      setSession(result);
      loadedAt.current = Date.now();
      if (nextMode === 'console') {
        consoleSession.setGameContext({
          slug: game.slug,
          name: game.name,
          controls: {
            layout: controls.layout,
            movement: controls.movement,
            buttons: controls.buttons,
            hints: controls.hints,
          },
        });
      }
    } catch (err) {
      setPlayError((err as Error).message);
    } finally {
      setStarting(false);
    }
  }, [consoleSession, controls, game, mode, user]);

  const startConsoleMode = useCallback(async () => {
    setConsoleStarting(true);
    setConsoleError('');
    try {
      await consoleSession.startConsole();
      setPlayMode('console');
    } catch (err) {
      setConsoleError((err as Error).message);
    } finally {
      setConsoleStarting(false);
    }
  }, [consoleSession]);

  const sendToGame = useCallback(
    (payload: Record<string, unknown>, slot?: number) => {
      if (!session) return;
      let target = '';
      try {
        target = new URL(session.playUrl).origin;
      } catch {
        return;
      }
      if (splitRef.current) {
        const frames = slot
          ? [splitFrames.current.get(slot)]
          : Array.from(splitFrames.current.values());
        for (const frame of frames) frame?.contentWindow?.postMessage(payload, target);
        return;
      }
      frameRef.current?.contentWindow?.postMessage(payload, target);
    },
    [session],
  );

  const virtualInput = useCallback(
    (input: GamepadInput) => {
      if (playMode === 'console') {
        // Console mode: the phone already sends canonical input; the host forwards it.
        return;
      }
      sendToGame({
        type: 'cp:virtual-input',
        input: { ...input, map: controls.movement, keys: buttonKeyMap(controls) },
      });
    },
    [controls, playMode, sendToGame],
  );

  useEffect(() => {
    if (!session) return;
    let target = '';
    try {
      target = new URL(session.playUrl).origin;
    } catch {
      return;
    }
    const handler = (event: MessageEvent) => {
      if (event.origin !== target) return;
      const known =
        event.source === frameRef.current?.contentWindow ||
        Array.from(splitFrames.current.values()).some((frame) => frame?.contentWindow === event.source);
      if (!known) return;
      const data = event.data as Record<string, unknown> | null;
      if (!data || data.source !== 'cartel-game' || typeof data.type !== 'string') return;
      if (data.type === 'cp:game-ready' || data.type === 'cp:bridge-ready') setFrameLoaded(true);
      if (data.type === 'cp:score' && typeof data.score === 'number') setScore(data.score);
      if (data.type === 'cp:game-over') setGameOver(true);
      if (data.type === 'cp:event') {
        const payload = (data.payload ?? {}) as Record<string, unknown>;
        if (data.eventType === 'race-finish') {
          const slot = Number(payload.slot) || 1;
          const lap = payload.laps === null || payload.laps === undefined ? null : Number(payload.laps);
          setWinner({ slot, lap: Number.isFinite(lap) ? lap : null });
        }
        if (data.eventType === 'panic') setPlayError('The game reported an error.');
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [session]);

  // Console mode: physical phone input arrives on the host page and is forwarded into
  // the isolated game origin through the injected bridge.
  useEffect(() => {
    if (!session || playMode !== 'console') return;
    const onGameInput = (event: Event) => {
      const input = (event as CustomEvent).detail as (GamepadInput & { slot?: number }) | null;
      if (!input || typeof input !== 'object') return;
      const slot = Number(input.slot) || 1;
      sendToGame(
        {
          type: 'cp:virtual-input',
          input: { ...input, map: controls.movement, keys: buttonKeyMap(controls) },
        },
        slot,
      );
    };
    const onTap = (event: Event) => {
      const detail = (event as CustomEvent).detail as { x?: number; y?: number; slot?: number } | null;
      if (!detail || typeof detail.x !== 'number' || typeof detail.y !== 'number') return;
      const slot = Number(detail.slot) || undefined;
      sendToGame({ type: 'cp:virtual-input', input: { kind: 'pointer', phase: 'down', x: detail.x, y: detail.y } }, slot);
      sendToGame({ type: 'cp:virtual-input', input: { kind: 'pointer', phase: 'up', x: detail.x, y: detail.y } }, slot);
      sendToGame({ type: 'cp:virtual-input', input: { kind: 'tap', x: detail.x, y: detail.y } }, slot);
    };
    window.addEventListener('cp-console-game-input', onGameInput);
    window.addEventListener('cp-console-iframe-tap', onTap);
    return () => {
      window.removeEventListener('cp-console-game-input', onGameInput);
      window.removeEventListener('cp-console-iframe-tap', onTap);
    };
  }, [controls, playMode, sendToGame, session]);

  useEffect(() => {
    if (!session || !frameLoaded || splitMode) return;
    sendToGame({
      type: 'cp:session',
      mode,
      room: null,
      players: [],
      started: true,
    });
  }, [session, frameLoaded, mode, sendToGame, splitMode]);

  // Once both racers' frames are up, start both matches together so neither
  // side gets a head start.
  useEffect(() => {
    if (!splitMode) {
      splitStarted.current = false;
      return;
    }
    if (!splitLoaded[1] || !splitLoaded[2] || splitStarted.current) return;
    splitStarted.current = true;
    const players = [1, 2].map((slot) => ({ slot, nickname: phoneName(slot) }));
    for (const slot of [1, 2]) {
      sendToGame({ type: 'cp:session', mode, room: null, players, started: true }, slot);
      sendToGame({ type: 'cp:start', players }, slot);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [splitMode, splitLoaded, mode, sendToGame]);

  useEffect(() => {
    const handler = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => {
      if (!frameLoaded && Date.now() - loadedAt.current > 15_000) setFrameFailed(true);
    }, 16_000);
    return () => window.clearTimeout(timer);
  }, [session, frameLoaded]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (event.key.toLowerCase() === 'f' && session) void toggleFullscreen();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });

  // Clear the console's game context when leaving the player surface.
  useEffect(
    () => () => {
      consoleSession.setGameContext(null);
      consoleSession.setCinema(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // In console mode the first joined phone is the cue to launch on the big screen.
  useEffect(() => {
    if (playMode !== 'console' || session || consoleAutoStarted) return;
    if (consoleSession.phonesConnected < 1) return;
    setConsoleAutoStarted(true);
    void start('console');
  }, [consoleAutoStarted, consoleSession.phonesConnected, playMode, session, start]);

  const toggleFullscreen = async () => {
    if (consoleSession.cinema) {
      consoleSession.setCinema(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      return;
    }
    try {
      if (!document.fullscreenElement) await stageRef.current?.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      setPlayError('Fullscreen is not available in this browser.');
    }
  };

  const exitFullscreenView = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    consoleSession.setCinema(false);
  };

  const exit = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    navigate(`/game/${slug}`);
  };

  const frameSrc = session ? withOrigin(session.playUrl, cpToken) : '';
  const ratio = session?.aspectRatio ?? game?.aspectRatio ?? '16 / 9';
  const isMobile = playMode === 'mobile';
  const isConsole = playMode === 'console';
  const isFullscreen = fullscreen || consoleSession.cinema;

  if (gameError) {
    return (
      <div className="player-page">
        <div className="player-bar">
          <button type="button" className="player-minimal" onClick={() => navigate('/games')}>
            <Icon name="arrow-left" size={16} />
            Back to catalogue
          </button>
        </div>
        <div className="player-stage">
          <ErrorState title="Game unavailable" message={gameError} onRetry={() => void loadGame()} />
        </div>
      </div>
    );
  }

  if (!game) {
    return (
      <div className="player-page">
        <div className="player-bar">
          <div className="player-bar-title">
            <strong>Loading game…</strong>
          </div>
        </div>
        <div className="player-stage">
          <PageLoading label="Preparing the player" />
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="player-page">
        <div className="player-bar">
          <div className="player-bar-title">
            <strong>{game.name}</strong>
            <span>{game.studioLabel}</span>
          </div>
          <div className="player-tools">
            <button type="button" className="player-minimal" onClick={exit}>
              <Icon name="close" size={15} />
              Exit
            </button>
          </div>
        </div>
        <div className="mode-stage" ref={stageRef}>
          <div className="mode-shell">
            <div className="mode-intro">
              <div
                className="mode-cover"
                style={game.coverUrl ? { backgroundImage: `url(${game.coverUrl})` } : undefined}
                aria-hidden="true"
              />
              <div className="mode-intro-copy">
                <div className="eyebrow">Choose how you play</div>
                <h1>{game.name}</h1>
                <p>{game.shortDescription}</p>
                <div className="mode-meta">
                  <span>{game.category.name}</span>
                  {game.playModes.includes('LOCAL_MULTIPLAYER') && game.playModes.length > 1 ? (
                    <span>Local multiplayer supported</span>
                  ) : null}
                </div>
              </div>
            </div>

            {playError ? <div className="form-error">{playError}</div> : null}
            {consoleError ? <div className="form-error">{consoleError}</div> : null}

            <div className="mode-grid">
              <button
                type="button"
               
                className="mode-card"
                onClick={() => void start('desktop')}
                disabled={starting}
              >
                <span className="mode-icon"><Icon name="monitor" size={22} /></span>
                <span className="mode-name">Desktop</span>
                <span className="mode-copy">Keyboard and mouse on this screen.</span>
                <span className="mode-keys">{controls.keys}</span>
                <span className="mode-cta">{starting && playMode === 'desktop' ? 'Loading…' : 'Play on desktop'}</span>
              </button>

              <button
                type="button"
               
                className="mode-card"
                onClick={() => void start('mobile')}
                disabled={starting}
              >
                <span className="mode-icon"><Icon name="touch" size={22} /></span>
                <span className="mode-name">Mobile</span>
                <span className="mode-copy">
                  {controls.nativeTouch
                    ? 'Built-in touch controls, tuned for this game.'
                    : controls.layout === 'gamepad'
                      ? 'Full on-screen gamepad, built for landscape.'
                      : `On-screen ${controls.layout === 'dpad' ? 'pad' : 'stick'} and buttons, built for landscape.`}
                </span>
                <span className="mode-keys">{controls.hints}</span>
                <span className="mode-cta">{starting && playMode === 'mobile' ? 'Loading…' : 'Play with touch'}</span>
              </button>

              <button
                type="button"
               
                className={`mode-card ${consoleSession.session ? 'is-live' : ''}`}
                onClick={() => void startConsoleMode()}
                disabled={starting || consoleStarting}
              >
                <span className="mode-icon"><Icon name="gamepad" size={22} /></span>
                <span className="mode-name">Console</span>
                <span className="mode-copy">Turn this screen into a console and drive the whole site from your phone.</span>
                <span className="mode-keys">
                  {consoleSession.session
                    ? `Console ${consoleSession.session.code} · ${consoleSession.phonesConnected} phone${consoleSession.phonesConnected === 1 ? '' : 's'}`
                    : 'Phone remote · site navigation · live game controls'}
                </span>
                <span className="mode-cta">
                  {consoleStarting ? 'Creating session…' : consoleSession.session ? 'Open console' : 'Start console session'}
                </span>
              </button>
            </div>

            {playMode === 'console' && consoleSession.session ? (
              <ConsolePairPanel
                code={consoleSession.session.code}
                qrSvg={consoleSession.session.qrSvg}
                joinUrl={consoleSession.session.joinUrl}
                phones={consoleSession.info?.phones ?? []}
                connection={consoleSession.connection}
                onStart={() => void start('console')}
                onEnd={() => void consoleSession.endConsole()}
                starting={starting}
              />
            ) : null}

            <p className="mode-footnote">
              The build downloads only after you pick a mode. Games run in an isolated origin and never see your account.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`player-page ${isMobile ? 'player-mobile' : ''} ${isConsole ? 'player-console' : ''} ${isFullscreen ? 'is-fullscreen' : ''}`}>
      <div className="player-bar">
        <div className="player-bar-title">
          <strong>{game.name}</strong>
          <span>
            {game.category.name}
            {mode === 'LOCAL_MULTIPLAYER' ? ' · Local multiplayer' : ''}
            {isMobile ? ' · Touch' : isConsole ? ' · Console' : ''}
          </span>
        </div>
        <div className="player-tools">
          {isConsole && consoleSession.session ? (
            <span className="console-pill">
              <span className="console-pill-dot" />
              {consoleSession.session.code} · {consoleSession.phonesConnected} phone
              {consoleSession.phonesConnected === 1 ? '' : 's'}
            </span>
          ) : null}
          {score !== null ? <span className="badge neutral">Score {Math.floor(score)}</span> : null}
          {gameOver ? <span className="badge">Game over</span> : null}
          <div className="tool-group zoom-tools" aria-label="Zoom controls">
            <button type="button" onClick={() => setZoom((value) => Math.max(0.5, Math.round((value - 0.1) * 10) / 10))} aria-label="Zoom out">
              <Icon name="minus" size={14} />
            </button>
            <span className="zoom-label">{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => setZoom((value) => Math.min(1.6, Math.round((value + 0.1) * 10) / 10))} aria-label="Zoom in">
              <Icon name="plus" size={14} />
            </button>
            <button type="button" onClick={() => setZoom(1)} aria-label="Reset zoom">
              <Icon name="reset" size={14} />
            </button>
          </div>
          <div className="tool-group">
            <button type="button" onClick={() => void toggleFullscreen()} aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}>
              <Icon name="fullscreen" size={14} />
            </button>
          </div>
          <button type="button" className="player-minimal" onClick={exit}>
            <Icon name="close" size={15} />
            Exit
          </button>
        </div>
      </div>

      {playError ? <div className="player-warning">{playError}</div> : null}

      <div className={`player-stage ${isMobile ? 'player-stage-mobile' : ''}`} ref={stageRef}>
        <div
          className={`player-frame ${splitMode ? 'player-frame-split' : ''}`}
          style={
            {
              '--ratio': ratioValue(ratio),
              transform: `scale(${zoom})`,
            } as React.CSSProperties
          }
        >
          {splitMode ? (
            <div className="player-split">
              {[1, 2].map((slot) => (
                <section className="player-split-pane" key={slot}>
                  <header className="player-split-head">
                    <span
                      className="player-split-tag"
                      style={{ color: slot === 1 ? '#B9A4ED' : '#F2C879', borderColor: slot === 1 ? '#B9A4ED' : '#F2C879' }}
                    >
                      P{slot}
                    </span>
                    <span>{phoneName(slot)}</span>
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
                      src={withSlot(session.playUrl, slot, cpToken)}
                      data-slot={slot}
                      title={`${game.name} player ${slot}`}
                      allow="fullscreen; gamepad; autoplay; clipboard-read; clipboard-write; focus-without-user-activation"
                      allowFullScreen
                      sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-downloads"
                      onLoad={() => setSplitLoaded((current) => ({ ...current, [slot]: true }))}
                    />
                  </div>
                </section>
              ))}
              {winner ? (
                <div className="player-split-winner" role="status" aria-live="assertive">
                  <span>Race result</span>
                  <strong style={{ color: winner.slot === 1 ? '#B9A4ED' : '#F2C879' }}>Player {winner.slot} wins</strong>
                  {winner.lap ? <span>{winner.lap} laps</span> : null}
                  <button type="button" onClick={() => setWinner(null)}>
                    Dismiss
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <>
              {!frameLoaded ? (
                <div className="player-loading">
                  <div>
                    <div className="spinner" />
                    <p style={{ marginTop: 12 }}>Loading {game.name}…</p>
                  </div>
                </div>
              ) : null}
              {frameFailed && !frameLoaded ? (
                <div className="player-error">
                  <h2>This game did not load</h2>
                  <p>
                    Your browser may not support this title, or the build could not be downloaded. Try reloading the
                    player, or open it in a current version of Chrome, Edge, Firefox or Safari.
                  </p>
                  <div className="inline-actions">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void start(playMode ?? 'desktop')}>
                      Retry load
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={exit}>
                      Exit player
                    </button>
                  </div>
                </div>
              ) : null}
              <iframe
                ref={frameRef}
                src={frameSrc}
                title={`${game.name} game`}
                allow="fullscreen; gamepad; autoplay; clipboard-read; clipboard-write; focus-without-user-activation"
                allowFullScreen
                sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-downloads"
                onLoad={() => setFrameLoaded(true)}
              />
            </>
          )}
        </div>

        {isMobile && !controls.nativeTouch ? (
          <div className="mobile-controls" aria-label="Touch controls">
            <TouchGamepad controls={controls} onInput={virtualInput} accent="#35E6FF" />
            <div className="mobile-controls-hint">
              <Icon name="touch" size={13} />
              {controls.hints}
            </div>
          </div>
        ) : null}

        {isFullscreen ? (
          <button type="button" className="fullscreen-exit" onClick={exitFullscreenView}>
            <Icon name="close" size={14} />
            Exit fullscreen
          </button>
        ) : null}
      </div>

      {isConsole && consoleSession.session && consoleSession.phonesConnected === 0 ? (
        <div className="console-wait-banner">
          <Icon name="phone" size={16} />
          <span>
            Waiting for a phone — join at <strong>{consoleSession.session.joinUrl.replace(/^https?:\/\//, '')}</strong> with code{' '}
            <strong>{consoleSession.session.code}</strong>.
          </span>
          <button type="button" className="console-banner-link" onClick={() => navigate('/console')}>
            Open console screen
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ConsolePairPanel({
  code,
  qrSvg,
  joinUrl,
  phones,
  connection,
  onStart,
  onEnd,
  starting,
}: {
  code: string;
  qrSvg: string;
  joinUrl: string;
  phones: Array<{ id: string; nickname: string; slot: number; connected: boolean; color: string }>;
  connection: string;
  onStart: () => void;
  onEnd: () => void;
  starting: boolean;
}) {
  const connected = phones.filter((phone) => phone.connected);
  return (
    <div className="pair-panel">
      <div className="pair-qr" dangerouslySetInnerHTML={{ __html: qrSvg }} aria-label={`QR code to join console ${code}`} />
      <div className="pair-body">
        <div className="pair-head">
          <div>
            <div className="eyebrow">Console session {connection === 'live' ? 'live' : 'starting'}</div>
            <div className="pair-code">{code}</div>
          </div>
          <span className="badge neutral">{connected.length} phone{connected.length === 1 ? '' : 's'}</span>
        </div>
        <p className="pair-copy">
          Scan with your phone or open <strong>{joinUrl}</strong>. The phone controls this site — scroll, click and play.
        </p>
        <div className="pair-phones">
          {connected.length ? (
            connected.map((phone) => (
              <span key={phone.id} className="pair-phone" style={{ borderColor: phone.color }}>
                <span style={{ background: phone.color }} />
                {phone.nickname}
              </span>
            ))
          ) : (
            <span className="pair-empty">Waiting for the first controller to connect…</span>
          )}
        </div>
        <div className="pair-actions">
          <button type="button" className="btn btn-primary" onClick={onStart} disabled={starting}>
            <Icon name="play" size={16} />
            {starting ? 'Starting…' : 'Start game on this screen'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onEnd}>
            End session
          </button>
        </div>
      </div>
    </div>
  );
}


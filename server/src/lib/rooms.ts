import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import { config } from '../config.js';
import { getDb, hmac, safeEqual, sha256 } from '../db/index.js';
import { controllerConfigSchema, DEFAULT_CONTROLLER_CONFIG, type ControllerConfig } from './controller-config.js';
import { ApiError } from './http.js';

export const PLAYER_COLORS = ['#B9A4ED', '#F2C879', '#7ED9C3', '#F58F9A', '#8FB8FF', '#D6A6F5', '#9BE37A', '#FFB07A'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface RoomPlayer {
  id: string;
  nickname: string;
  slot: number;
  connected: boolean;
  socket: WebSocket | null;
  inputWindow: { count: number; resetAt: number };
}

interface RoomState {
  id: string;
  code: string;
  gameId: string;
  gameSlug: string;
  gameName: string;
  gameAspect: string;
  playerMin: number;
  playerMax: number;
  maxPlayers: number;
  status: 'LOBBY' | 'STARTED' | 'ENDED' | 'EXPIRED';
  expiresAt: number;
  startedAt: number | null;
  hostSocket: WebSocket | null;
  hostLastSeen: number;
  hostTokenHash: string;
  playSessionId: string | null;
  controllerConfig: ControllerConfig;
  customControllerUrl: string | null;
  players: Map<string, RoomPlayer>;
  cleanupTimer?: NodeJS.Timeout;
}

function customControllerUrl(gameId: string, key: string | null, entry: string | null): string | null {
  if (!key || !entry) return null;
  return `${config.gameOrigin}/ctrl/${encodeURIComponent(gameId)}/${entry.split('/').map(encodeURIComponent).join('/')}`;
}

function roomControllerConfig(value: unknown): ControllerConfig {
  if (value && typeof value === 'object') {
    const candidate = { ...(value as Record<string, unknown>) };
    delete candidate.customController;
    const parsed = controllerConfigSchema.safeParse(candidate);
    if (parsed.success) return parsed.data;
  }
  return DEFAULT_CONTROLLER_CONFIG;
}

const rooms = new Map<string, RoomState>();

function playerTokenPayload(roomId: string, playerId: string, slot: number, nickname: string): string {
  const body = Buffer.from(
    JSON.stringify({ r: roomId, p: playerId, s: slot, n: nickname, exp: Date.now() + 1000 * 60 * 60 * 3 }),
  ).toString('base64url');
  return `${body}.${hmac(body, config.sessionSecret)}`;
}

function verifyPlayerToken(token: string): { roomId: string; playerId: string; slot: number; nickname: string } | null {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  if (!safeEqual(sig, hmac(body, config.sessionSecret))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!data || typeof data.exp !== 'number' || data.exp < Date.now()) return null;
    if (typeof data.r !== 'string' || typeof data.p !== 'string' || typeof data.s !== 'number' || typeof data.n !== 'string') {
      return null;
    }
    return { roomId: data.r, playerId: data.p, slot: data.s, nickname: data.n };
  } catch {
    return null;
  }
}

export function publicRoom(room: RoomState) {
  return {
    code: room.code,
    roomId: room.id,
    game: {
      id: room.gameId,
      slug: room.gameSlug,
      name: room.gameName,
      aspectRatio: room.gameAspect,
      playerMin: room.playerMin,
      playerMax: room.playerMax,
    },
    status: room.status,
    maxPlayers: room.maxPlayers,
    startedAt: room.startedAt,
    expiresAt: room.expiresAt,
    players: [...room.players.values()]
      .sort((a, b) => a.slot - b.slot)
      .map((p) => ({
        id: p.id,
        nickname: p.nickname,
        slot: p.slot,
        connected: p.connected,
        color: PLAYER_COLORS[(p.slot - 1) % PLAYER_COLORS.length],
      })),
  };
}

function broadcast(room: RoomState): void {
  const state = JSON.stringify({ type: 'room:state', room: publicRoom(room) });
  if (room.hostSocket?.readyState === 1) room.hostSocket.send(state);
  for (const player of room.players.values()) {
    if (player.socket?.readyState === 1) {
      player.socket.send(
        JSON.stringify({
          type: 'room:state',
          room: publicRoom(room),
          you: { id: player.id, slot: player.slot, nickname: player.nickname, color: PLAYER_COLORS[(player.slot - 1) % PLAYER_COLORS.length] },
        }),
      );
    }
  }
}

function send(socket: WebSocket | null | undefined, payload: unknown): void {
  if (socket && socket.readyState === 1) socket.send(JSON.stringify(payload));
}

export interface RoomGameInfo {
  id: string;
  slug: string;
  name: string;
  aspect_ratio: string;
  player_min: number;
  player_max: number;
  cover_key: string;
  studio_label: string;
  controller_config: unknown;
  custom_controller_key: string | null;
  custom_controller_entry: string | null;
  category_name: string;
  play_modes: string[] | null;
  storage_key: string | null;
  entry_file: string | null;
}

export async function getRoomGameBySlug(slug: string): Promise<RoomGameInfo | null> {
  const db = await getDb();
  const rows = await db.query<RoomGameInfo>(
    `SELECT g.id, g.slug, g.name, g.aspect_ratio, g.player_min, g.player_max, g.cover_key, g.studio_label,
            c.name AS category_name, cc.config AS controller_config,
            cc.custom_controller_key, cc.custom_controller_entry,
            v.storage_key, v.entry_file,
            (SELECT array_agg(mode::text) FROM game_play_modes m WHERE m.game_id = g.id) AS play_modes
       FROM games g
       JOIN categories c ON c.id = g.category_id
       LEFT JOIN controller_configs cc ON cc.game_id = g.id
       LEFT JOIN LATERAL (SELECT storage_key, entry_file FROM game_versions gv
                           WHERE gv.game_id = g.id ORDER BY version_no DESC LIMIT 1) v ON true
      WHERE g.slug = $1 AND g.status = 'PUBLISHED'`,
    [slug],
  );
  return rows.rows[0] ?? null;
}

async function findRoomCode(): Promise<string> {
  const db = await getDb();
  for (let attempt = 0; attempt < 12; attempt += 1) {
    let code = '';
    for (let i = 0; i < 6; i += 1) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    const existing = await db.query('SELECT 1 FROM rooms WHERE code = $1', [code]);
    if (!existing.rows.length) return code;
  }
  throw new ApiError(503, 'Could not allocate a room code. Try again.', 'room_code_unavailable');
}

export async function createRoom(slug: string, ttlMinutes = 120, gameOrigin?: string) {
  const game = await getRoomGameBySlug(slug);
  if (!game) throw new ApiError(404, 'Game not found.', 'game_not_found');
  if (!(game.play_modes ?? []).includes('BIG_SCREEN')) {
    throw new ApiError(400, 'This game does not support Big Screen play.', 'big_screen_unsupported');
  }
  const db = await getDb();
  const code = await findRoomCode();
  const hostToken = crypto.randomBytes(32).toString('base64url');
  const ttlMs = Math.max(5, Math.min(ttlMinutes, 480)) * 60 * 1000;
  const maxPlayers = Math.max(2, Math.min(game.player_max, 8));
  const expiresAt = new Date(Date.now() + ttlMs);

  const roomRows = await db.query<{ id: string }>(
    `INSERT INTO rooms (code, game_id, host_token_hash, status, max_players, expires_at)
     VALUES ($1, $2, $3, 'LOBBY', $4, $5) RETURNING id`,
    [code, game.id, sha256(hostToken), maxPlayers, expiresAt],
  );
  const roomId = roomRows.rows[0]!.id;
  const sessionRows = await db.query<{ id: string }>(
    `INSERT INTO play_sessions (game_id, mode, room_id) VALUES ($1, 'BIG_SCREEN', $2) RETURNING id`,
    [game.id, roomId],
  );
  const playSessionId = sessionRows.rows[0]!.id;
  await db.query('UPDATE rooms SET play_session_id = $1 WHERE id = $2', [playSessionId, roomId]);
  await db.query('UPDATE games SET plays_count = plays_count + 1 WHERE id = $1', [game.id]);
  const controllerConfig = roomControllerConfig(game.controller_config);
  const playUrl =
    game.storage_key && game.entry_file
      ? `${gameOrigin ?? (await import('../config.js')).config.gameOrigin}/g/${game.storage_key.split('/').map(encodeURIComponent).join('/')}/${game.entry_file.split('/').map(encodeURIComponent).join('/')}`
      : null;

  const room: RoomState = {
    id: roomId,
    code,
    gameId: game.id,
    gameSlug: game.slug,
    gameName: game.name,
    gameAspect: game.aspect_ratio,
    playerMin: Math.max(1, game.player_min),
    playerMax: game.player_max,
    maxPlayers,
    status: 'LOBBY',
    expiresAt: expiresAt.getTime(),
    startedAt: null,
    hostSocket: null,
    hostLastSeen: Date.now(),
    hostTokenHash: sha256(hostToken),
    playSessionId,
    controllerConfig,
    customControllerUrl: customControllerUrl(game.id, game.custom_controller_key, game.custom_controller_entry),
    players: new Map(),
  };
  rooms.set(code, room);
  return {
    code,
    roomId,
    hostToken,
    expiresAt: expiresAt.toISOString(),
    maxPlayers,
    game: {
      slug: game.slug,
      name: game.name,
      playerMin: game.player_min,
      playerMax: game.player_max,
      coverKey: game.cover_key,
      aspectRatio: game.aspect_ratio,
      playUrl,
    },
    controllerConfig,
  };
}

async function loadRoom(code: string): Promise<RoomState | null> {
  const cached = rooms.get(code);
  if (cached) return cached;
  const db = await getDb();
  const rows = await db.query<any>(
    `SELECT r.*, g.slug, g.name, g.aspect_ratio, g.player_min, g.player_max,
            cc.config AS controller_config, cc.custom_controller_key, cc.custom_controller_entry
       FROM rooms r JOIN games g ON g.id = r.game_id
       LEFT JOIN controller_configs cc ON cc.game_id = g.id
      WHERE r.code = $1`,
    [code],
  );
  const row = rows.rows[0];
  if (!row) return null;
  if (row.status === 'ENDED' || row.status === 'EXPIRED' || new Date(row.expires_at).getTime() < Date.now()) {
    if (row.status === 'LOBBY' || row.status === 'STARTED') {
      await db.query(`UPDATE rooms SET status = 'EXPIRED', ended_at = now() WHERE id = $1`, [row.id]);
      await db.query('UPDATE play_sessions SET ended_at = now() WHERE id = $1', [row.play_session_id]);
    }
    return null;
  }
  const room: RoomState = {
    id: row.id,
    code: row.code,
    gameId: row.game_id,
    gameSlug: row.slug,
    gameName: row.name,
    gameAspect: row.aspect_ratio,
    playerMin: Math.max(1, row.player_min),
    playerMax: row.player_max,
    maxPlayers: row.max_players,
    status: row.status,
    expiresAt: new Date(row.expires_at).getTime(),
    startedAt: row.started_at ? new Date(row.started_at).getTime() : null,
    hostSocket: null,
    hostLastSeen: 0,
    hostTokenHash: row.host_token_hash,
    playSessionId: row.play_session_id,
    controllerConfig: roomControllerConfig(row.controller_config),
    customControllerUrl: customControllerUrl(row.game_id, row.custom_controller_key, row.custom_controller_entry),
    players: new Map(),
  };
  // Restore known players so slots and identities survive a server restart.
  if (row.play_session_id) {
    const players = await db.query<any>(
      `SELECT id, player_name, player_slot FROM session_players WHERE play_session_id = $1`,
      [row.play_session_id],
    );
    for (const p of players.rows) {
      room.players.set(p.id, {
        id: p.id,
        nickname: p.player_name,
        slot: p.player_slot,
        connected: false,
        socket: null,
        inputWindow: { count: 0, resetAt: 0 },
      });
    }
  }
  rooms.set(code, room);
  return room;
}

export async function getRoomInfo(code: string) {
  const room = await loadRoom(code.toUpperCase());
  if (!room) return null;
  return publicRoom(room);
}

export async function joinRoom(codeInput: string, nicknameInput: string) {
  const code = codeInput.trim().toUpperCase();
  const nickname = nicknameInput.trim().replace(/\s+/g, ' ').slice(0, 18);
  if (!/^[A-Z0-9]{4,8}$/.test(code)) throw new ApiError(400, 'Enter a valid room code.', 'bad_room_code');
  if (nickname.length < 1) throw new ApiError(400, 'Enter a player name.', 'nickname_required');
  const room = await loadRoom(code);
  if (!room) throw new ApiError(404, 'That room code is invalid or has expired.', 'room_not_found');
  if (room.status !== 'LOBBY') {
    const err = new ApiError(409, room.status === 'STARTED' ? 'This game has already started.' : 'This room is closed.', 'room_closed');
    throw err;
  }
  if (Date.now() > room.expiresAt) {
    await expireRoom(room);
    throw new ApiError(410, 'That room code has expired.', 'room_expired');
  }
  const active = [...room.players.values()];
  if (active.length >= room.maxPlayers) throw new ApiError(409, 'This room is full.', 'room_full');

  const usedSlots = new Set(active.map((p) => p.slot));
  let slot = 1;
  while (usedSlots.has(slot) && slot <= room.maxPlayers) slot += 1;
  if (slot > room.maxPlayers) throw new ApiError(409, 'This room is full.', 'room_full');

  const db = await getDb();
  const playerId = crypto.randomUUID();
  if (room.playSessionId) {
    await db.query(
      `INSERT INTO session_players (id, play_session_id, player_name, player_slot, controller_type)
       VALUES ($1, $2, $3, $4, 'standard')`,
      [playerId, room.playSessionId, nickname, slot],
    );
  }
  room.players.set(playerId, {
    id: playerId,
    nickname,
    slot,
    connected: false,
    socket: null,
    inputWindow: { count: 0, resetAt: 0 },
  });
  const token = playerTokenPayload(room.id, playerId, slot, nickname);
  const game = await getRoomGameBySlug(room.gameSlug);
  const configResult = controllerConfigSchema.safeParse(game?.controller_config ?? DEFAULT_CONTROLLER_CONFIG);
  broadcast(room);
  return {
    playerToken: token,
    playerId,
    slot,
    color: PLAYER_COLORS[(slot - 1) % PLAYER_COLORS.length],
    nickname,
    room: publicRoom(room),
    game: game
      ? {
          slug: game.slug,
          name: game.name,
          category: game.category_name,
          coverKey: game.cover_key,
          aspectRatio: game.aspect_ratio,
          studioLabel: game.studio_label,
        }
      : null,
    controllerConfig: configResult.success ? configResult.data : DEFAULT_CONTROLLER_CONFIG,
    customControllerUrl: customControllerUrl(game?.id ?? room.gameId, game?.custom_controller_key ?? null, game?.custom_controller_entry ?? null),
  };
}

async function expireRoom(room: RoomState): Promise<void> {
  if (room.status === 'ENDED' || room.status === 'EXPIRED') return;
  room.status = 'EXPIRED';
  const db = await getDb();
  await db.query(`UPDATE rooms SET status = 'EXPIRED', ended_at = now() WHERE id = $1`, [room.id]);
  if (room.playSessionId) await db.query('UPDATE play_sessions SET ended_at = now() WHERE id = $1', [room.playSessionId]);
  send(room.hostSocket, { type: 'room:closed', reason: 'expired' });
  for (const p of room.players.values()) send(p.socket, { type: 'room:closed', reason: 'expired' });
  closeRoomSockets(room);
  rooms.delete(room.code);
}

function closeRoomSockets(room: RoomState): void {
  const close = (ws: WebSocket | null) => {
    if (!ws) return;
    try {
      ws.close(1000, 'room closed');
    } catch {
      /* ignore */
    }
  };
  close(room.hostSocket);
  for (const p of room.players.values()) close(p.socket);
  clearTimeout(room.cleanupTimer);
}

export async function endRoom(room: RoomState, reason = 'host_ended'): Promise<void> {
  if (room.status === 'ENDED' || room.status === 'EXPIRED') return;
  room.status = 'ENDED';
  const db = await getDb();
  await db.query(`UPDATE rooms SET status = 'ENDED', ended_at = now() WHERE id = $1`, [room.id]);
  if (room.playSessionId) {
    await db.query('UPDATE play_sessions SET ended_at = now() WHERE id = $1', [room.playSessionId]);
    await db.query('UPDATE session_players SET left_at = now() WHERE play_session_id = $1 AND left_at IS NULL', [
      room.playSessionId,
    ]);
  }
  send(room.hostSocket, { type: 'room:closed', reason });
  for (const p of room.players.values()) send(p.socket, { type: 'room:closed', reason });
  closeRoomSockets(room);
  rooms.delete(room.code);
}

export async function endRoomByCode(code: string, hostToken?: string): Promise<void> {
  const room = await loadRoom(code.toUpperCase());
  if (!room) return;
  if (hostToken && !safeEqual(sha256(hostToken), room.hostTokenHash)) {
    throw new ApiError(403, 'Host token is invalid.', 'bad_host_token');
  }
  await endRoom(room, 'host_ended');
}

function validInput(input: unknown, config: ControllerConfig): { kind: 'move'; x: number; y: number } | { kind: 'look'; x: number; y: number } | { kind: 'button'; id: string; down: boolean; direction?: string } | null {
  if (!input || typeof input !== 'object') return null;
  const obj = input as Record<string, unknown>;
  if (obj.kind === 'move') {
    const x = Number(obj.x);
    const y = Number(obj.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { kind: 'move', x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) };
  }
  if (obj.kind === 'look') {
    const x = Number(obj.x);
    const y = Number(obj.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { kind: 'look', x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) };
  }
  if (obj.kind === 'button') {
    const id = String(obj.id ?? '');
    const allowed = new Set(config.buttons.map((b) => b.id));
    if (!allowed.has(id)) return null;
    return { kind: 'button', id, down: Boolean(obj.down) };
  }
  if (obj.kind === 'dpad') {
    const direction = String(obj.direction ?? '');
    if (!['up', 'down', 'left', 'right'].includes(direction)) return null;
    return { kind: 'button', id: `dpad_${direction}`, down: Boolean(obj.down), direction };
  }
  return null;
}

function rateLimited(player: RoomPlayer): boolean {
  const now = Date.now();
  if (now > player.inputWindow.resetAt) {
    player.inputWindow = { count: 0, resetAt: now + 1000 };
  }
  player.inputWindow.count += 1;
  return player.inputWindow.count > 100;
}

export function handleHostSocket(ws: WebSocket, codeInput: string, token: string, sendJson: (ws: WebSocket, data: unknown) => void): void {
  const code = codeInput.toUpperCase();
  let room: RoomState | null = null;
  let authenticated = false;
  let authedTimer: NodeJS.Timeout | null = null;

  const authenticate = async (): Promise<void> => {
    room = await loadRoom(code);
    if (!room) {
      ws.close(4004, 'room not found');
      return;
    }
    if (!safeEqual(sha256(token), room.hostTokenHash)) {
      ws.close(4003, 'invalid host token');
      return;
    }
    authenticated = true;
    if (authedTimer) clearTimeout(authedTimer);
    room.hostSocket = ws;
    room.hostLastSeen = Date.now();
    sendJson(ws, { type: 'host:ready', room: publicRoom(room) });
    broadcast(room);
  };

  if (token) {
    void authenticate();
  } else {
    authedTimer = setTimeout(() => {
      if (!authenticated) ws.close(4003, 'host authentication timeout');
    }, 8000);
  }

  ws.on('message', (raw: Buffer) => {
    let message: any;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!message || typeof message.type !== 'string') return;
    if (message.type === 'host:auth' && !authenticated) {
      token = String(message.token ?? '');
      void authenticate();
      return;
    }
    if (!authenticated || !room) return;

    if (message.type === 'ping') {
      room.hostLastSeen = Date.now();
      sendJson(ws, { type: 'pong' });
      return;
    }
    if (message.type === 'start') {
      void (async () => {
        if (!room || room.status !== 'LOBBY') return;
        const connected = [...room.players.values()].filter((p) => p.connected);
        if (connected.length < room.playerMin) {
          sendJson(ws, { type: 'error', message: `At least ${room.playerMin} players must be connected.` });
          return;
        }
        room.status = 'STARTED';
        room.startedAt = Date.now();
        const db = await getDb();
        await db.query(`UPDATE rooms SET status = 'STARTED', started_at = now() WHERE id = $1`, [room.id]);
        if (room.playSessionId) {
          await db.query('UPDATE session_players SET joined_at = now() WHERE play_session_id = $1', [room.playSessionId]);
        }
        broadcast(room);
      })();
      return;
    }
    if (message.type === 'end') {
      void endRoom(room, 'host_ended');
      return;
    }
    if (message.type === 'input' && room.status === 'STARTED') {
      // Host-originated input is reserved for future host-side controls. Ignore for security.
      return;
    }
  });

  ws.on('close', () => {
    if (authedTimer) clearTimeout(authedTimer);
    if (!room) return;
    if (room.hostSocket === ws) room.hostSocket = null;
    broadcast(room);
  });
}

export function handlePlayerSocket(ws: WebSocket, initialToken: string, sendJson: (ws: WebSocket, data: unknown) => void): void {
  let room: RoomState | null = null;
  let player: RoomPlayer | null = null;
  let authenticated = false;
  let authTimer: NodeJS.Timeout | null = null;

  const authenticate = async (token: string): Promise<void> => {
    if (authenticated) return;
    const payload = verifyPlayerToken(token);
    if (!payload) {
      ws.close(4003, 'invalid player token');
      return;
    }
    room = await loadRoomByCodeOrId(payload.roomId);
    if (!room) {
      ws.close(4004, 'room not found');
      return;
    }
    if (room.status === 'ENDED' || room.status === 'EXPIRED') {
      sendJson(ws, { type: 'room:closed', reason: room.status.toLowerCase() });
      ws.close(4004, 'room closed');
      return;
    }
    player = room.players.get(payload.playerId) ?? null;
    if (!player) {
      player = {
        id: payload.playerId,
        nickname: payload.nickname,
        slot: payload.slot,
        connected: false,
        socket: null,
        inputWindow: { count: 0, resetAt: 0 },
      };
      room.players.set(player.id, player);
    }
    player.socket = ws;
    player.connected = true;
    authenticated = true;
    if (authTimer) clearTimeout(authTimer);
    sendJson(ws, {
      type: 'player:ready',
      you: { id: player.id, slot: player.slot, nickname: player.nickname, color: PLAYER_COLORS[(player.slot - 1) % PLAYER_COLORS.length] },
      room: publicRoom(room),
      controllerConfig: room.controllerConfig,
      customControllerUrl: room.customControllerUrl,
      game: { slug: room.gameSlug, name: room.gameName, aspectRatio: room.gameAspect },
    });
    broadcast(room);
  };

  if (initialToken) {
    void authenticate(initialToken);
  } else {
    authTimer = setTimeout(() => {
      if (!authenticated) ws.close(4003, 'player authentication timeout');
    }, 8000);
  }

  ws.on('message', (raw: Buffer) => {
    let message: any;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!message || typeof message.type !== 'string') return;
    if (message.type === 'player:auth' && !authenticated) {
      void authenticate(String(message.token ?? ''));
      return;
    }
    if (message.type === 'ping') {
      sendJson(ws, { type: 'pong' });
      return;
    }
    if (!authenticated || !room || !player) return;
    if (message.type === 'input') {
      if (room.status !== 'STARTED') return;
      if (rateLimited(player)) return;
      const input = validInput(message.input, room.controllerConfig);
      if (!input) return;
      send(room.hostSocket, {
        type: 'controller:input',
        playerId: player.id,
        slot: player.slot,
        nickname: player.nickname,
        input,
        at: Date.now(),
      });
      return;
    }
    if (message.type === 'leave') {
      player.connected = false;
      player.socket = null;
      ws.close(1000, 'left');
      broadcast(room);
    }
  });

  ws.on('close', () => {
    if (!room || !player) return;
    if (player.socket === ws) {
      player.socket = null;
      player.connected = false;
      broadcast(room);
      if (room.playSessionId) {
        getDb()
          .then((db) =>
            db.query('UPDATE session_players SET left_at = now() WHERE id = $1', [player!.id]),
          )
          .catch(() => undefined);
      }
      // Remove players that never rejoin so their slot frees up for the lobby.
      setTimeout(() => {
        if (!room || !player) return;
        if (!player.connected && room.status === 'LOBBY') {
          room.players.delete(player.id);
          broadcast(room);
        }
      }, 25_000).unref();
    }
  });
}

async function loadRoomByCodeOrId(id: string): Promise<RoomState | null> {
  for (const room of rooms.values()) if (room.id === id) return room;
  const db = await getDb();
  const rows = await db.query<{ code: string }>('SELECT code FROM rooms WHERE id = $1', [id]);
  if (!rows.rows[0]) return null;
  return loadRoom(rows.rows[0].code);
}

export function getRoomByCode(code: string): RoomState | undefined {
  return rooms.get(code.toUpperCase());
}

export function roomManagerStats(): { activeRooms: number; players: number } {
  let players = 0;
  for (const room of rooms.values()) {
    players += [...room.players.values()].filter((p) => p.connected).length;
  }
  return { activeRooms: rooms.size, players };
}

export function startRoomCleanup(): void {
  setInterval(() => {
    const now = Date.now();
    for (const room of [...rooms.values()]) {
      if (now > room.expiresAt && room.status !== 'ENDED' && room.status !== 'EXPIRED') {
        void expireRoom(room);
        continue;
      }
      if (room.status === 'LOBBY' && !room.hostSocket && room.hostLastSeen > 0 && now - room.hostLastSeen > 3 * 60_000) {
        void endRoom(room, 'host_disconnected');
      }
      if (room.status === 'STARTED') {
        const anyConnected = room.hostSocket || [...room.players.values()].some((p) => p.connected);
        if (!anyConnected && room.startedAt && now - room.startedAt > 20 * 60_000) {
          void endRoom(room, 'inactive');
        }
      }
    }
  }, 20_000).unref();
}

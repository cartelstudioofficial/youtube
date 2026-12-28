import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import { z } from 'zod';
import { config } from '../config.js';
import { getDb, hmac, safeEqual, sha256 } from '../db/index.js';
import { ApiError } from './http.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CONSOLE_COLORS = ['#B9A4ED', '#F2C879', '#7ED9C3', '#F58F9A', '#8FB8FF', '#D6A6F5', '#9BE37A', '#FFB07A'];

interface ConsolePhone {
  id: string;
  nickname: string;
  slot: number;
  connected: boolean;
  socket: WebSocket | null;
  inputWindow: { count: number; resetAt: number };
}

interface ConsoleSession {
  id: string;
  code: string;
  hostTokenHash: string;
  status: 'LOBBY' | 'ACTIVE' | 'ENDED' | 'EXPIRED';
  context: ConsoleContext;
  maxPhones: number;
  expiresAt: number;
  hostSocket: WebSocket | null;
  hostLastSeen: number;
  phones: Map<string, ConsolePhone>;
}

export interface ConsoleContext {
  screen: 'storefront' | 'game';
  path: string;
  game: {
    slug: string;
    name: string;
    controls: {
      layout: 'joystick' | 'dpad' | 'steer' | 'gamepad';
      movement: { up: string; down: string; left: string; right: string };
      buttons: Array<{ id: string; label: string; code: string }>;
      hints: string;
    };
  } | null;
}

const buttonSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{1,20}$/i),
  label: z.string().min(1).max(8),
  code: z
    .string()
    // Keyboard codes plus the two mouse buttons the input bridge can drive
    // (Mouse0 fires, Mouse2 aims), which gamepad-style presets like CARTEL WAR use.
    .regex(
      /^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Space|Enter|Escape|Tab|ShiftLeft|ShiftRight|ControlLeft|ControlRight|Numpad([0-9]|Divide|Multiply|Add|Subtract|Decimal)|Mouse[02])$/,
    ),
});

const contextSchema = z.object({
  screen: z.enum(['storefront', 'game']).default('storefront'),
  path: z.string().max(240).default('/'),
  game: z
    .object({
      slug: z.string().min(1).max(100),
      name: z.string().min(1).max(120),
      controls: z.object({
        layout: z.enum(['joystick', 'dpad', 'steer', 'gamepad']).default('joystick'),
        movement: z.object({
          up: z.string().max(24),
          down: z.string().max(24),
          left: z.string().max(24),
          right: z.string().max(24),
        }),
        buttons: z.array(buttonSchema).max(16),
        hints: z.string().max(240).default(''),
      }),
    })
    .nullable()
    .default(null),
});

const EMPTY_CONTEXT: ConsoleContext = { screen: 'storefront', path: '/', game: null };

const sessions = new Map<string, ConsoleSession>();

function parseContext(value: unknown): ConsoleContext {
  const parsed = contextSchema.safeParse(value);
  return parsed.success ? parsed.data : EMPTY_CONTEXT;
}

function phoneTokenPayload(consoleId: string, phoneId: string, slot: number, nickname: string): string {
  const body = Buffer.from(
    JSON.stringify({ c: consoleId, p: phoneId, s: slot, n: nickname, exp: Date.now() + 1000 * 60 * 60 * 2 }),
  ).toString('base64url');
  return `${body}.${hmac(body, config.sessionSecret)}`;
}

function verifyPhoneToken(token: string): { consoleId: string; phoneId: string; slot: number; nickname: string } | null {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  if (!safeEqual(sig, hmac(body, config.sessionSecret))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!data || typeof data.exp !== 'number' || data.exp < Date.now()) return null;
    if (typeof data.c !== 'string' || typeof data.p !== 'string' || typeof data.s !== 'number' || typeof data.n !== 'string') {
      return null;
    }
    return { consoleId: data.c, phoneId: data.p, slot: data.s, nickname: data.n };
  } catch {
    return null;
  }
}

export function publicConsole(session: ConsoleSession) {
  return {
    code: session.code,
    consoleId: session.id,
    status: session.status,
    context: session.context,
    maxPhones: session.maxPhones,
    startedAt: null,
    expiresAt: session.expiresAt,
    phones: [...session.phones.values()]
      .sort((a, b) => a.slot - b.slot)
      .map((phone) => ({
        id: phone.id,
        nickname: phone.nickname,
        slot: phone.slot,
        connected: phone.connected,
        color: CONSOLE_COLORS[(phone.slot - 1) % CONSOLE_COLORS.length],
      })),
  };
}

function broadcast(session: ConsoleSession): void {
  const state = JSON.stringify({ type: 'console:state', session: publicConsole(session) });
  if (session.hostSocket?.readyState === 1) session.hostSocket.send(state);
  for (const phone of session.phones.values()) {
    if (phone.socket?.readyState === 1) {
      phone.socket.send(
        JSON.stringify({
          type: 'console:state',
          session: publicConsole(session),
          you: {
            id: phone.id,
            slot: phone.slot,
            nickname: phone.nickname,
            color: CONSOLE_COLORS[(phone.slot - 1) % CONSOLE_COLORS.length],
          },
        }),
      );
    }
  }
}

function send(socket: WebSocket | null | undefined, payload: unknown): void {
  if (socket && socket.readyState === 1) socket.send(JSON.stringify(payload));
}

async function findCode(): Promise<string> {
  const db = await getDb();
  for (let attempt = 0; attempt < 12; attempt += 1) {
    let code = '';
    for (let i = 0; i < 6; i += 1) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    const existing = await db.query('SELECT 1 FROM console_sessions WHERE code = $1', [code]);
    if (!existing.rows.length) return code;
  }
  throw new ApiError(503, 'Could not allocate a console code. Try again.', 'console_code_unavailable');
}

export async function createConsoleSession(ttlMinutes = 180) {
  const db = await getDb();
  const code = await findCode();
  const hostToken = crypto.randomBytes(32).toString('base64url');
  const ttlMs = Math.max(5, Math.min(ttlMinutes, 480)) * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);
  const rows = await db.query<{ id: string }>(
    `INSERT INTO console_sessions (code, host_token_hash, status, max_phones, expires_at)
     VALUES ($1, $2, 'LOBBY', 4, $3) RETURNING id`,
    [code, sha256(hostToken), expiresAt],
  );
  const id = rows.rows[0]!.id;
  const session: ConsoleSession = {
    id,
    code,
    hostTokenHash: sha256(hostToken),
    status: 'LOBBY',
    context: EMPTY_CONTEXT,
    maxPhones: 4,
    expiresAt: expiresAt.getTime(),
    hostSocket: null,
    hostLastSeen: Date.now(),
    phones: new Map(),
  };
  sessions.set(code, session);
  return {
    code,
    consoleId: id,
    hostToken,
    expiresAt: expiresAt.toISOString(),
    maxPhones: session.maxPhones,
    joinUrl: `${config.publicOrigin}/remote/${code}`,
  };
}

async function loadConsole(codeInput: string): Promise<ConsoleSession | null> {
  const code = codeInput.toUpperCase();
  const cached = sessions.get(code);
  if (cached) return cached;
  const db = await getDb();
  const rows = await db.query<any>('SELECT * FROM console_sessions WHERE code = $1', [code]);
  const row = rows.rows[0];
  if (!row) return null;
  if (row.status === 'ENDED' || row.status === 'EXPIRED' || new Date(row.expires_at).getTime() < Date.now()) {
    if (row.status === 'LOBBY' || row.status === 'ACTIVE') {
      await db.query(`UPDATE console_sessions SET status = 'EXPIRED', ended_at = now() WHERE id = $1`, [row.id]);
    }
    return null;
  }
  const session: ConsoleSession = {
    id: row.id,
    code: row.code,
    hostTokenHash: row.host_token_hash,
    status: row.status,
    context: parseContext(row.context),
    maxPhones: row.max_phones,
    expiresAt: new Date(row.expires_at).getTime(),
    hostSocket: null,
    hostLastSeen: 0,
    phones: new Map(),
  };
  const phones = await db.query<any>(
    'SELECT id, nickname, slot FROM console_phones WHERE console_id = $1 AND left_at IS NULL',
    [row.id],
  );
  for (const phone of phones.rows) {
    session.phones.set(phone.id, {
      id: phone.id,
      nickname: phone.nickname,
      slot: phone.slot,
      connected: false,
      socket: null,
      inputWindow: { count: 0, resetAt: 0 },
    });
  }
  sessions.set(code, session);
  return session;
}

export async function getConsoleInfo(code: string) {
  const session = await loadConsole(code);
  return session ? publicConsole(session) : null;
}

export async function joinConsole(codeInput: string, nicknameInput: string) {
  const code = codeInput.trim().toUpperCase();
  const nickname = nicknameInput.trim().replace(/\s+/g, ' ').slice(0, 18);
  if (!/^[A-Z0-9]{4,8}$/.test(code)) throw new ApiError(400, 'Enter a valid console code.', 'bad_console_code');
  if (!nickname) throw new ApiError(400, 'Enter a name for this controller.', 'nickname_required');
  const session = await loadConsole(code);
  if (!session) throw new ApiError(404, 'That console code is invalid or has expired.', 'console_not_found');
  if (session.status === 'ENDED' || session.status === 'EXPIRED') {
    throw new ApiError(409, 'This console session has ended.', 'console_closed');
  }
  if (Date.now() > session.expiresAt) {
    await expireConsole(session);
    throw new ApiError(410, 'That console code has expired.', 'console_expired');
  }
  const active = [...session.phones.values()].filter((phone) => phone.connected);
  if (active.length >= session.maxPhones) throw new ApiError(409, 'This console already has the maximum number of phones.', 'console_full');

  const usedSlots = new Set([...session.phones.values()].map((phone) => phone.slot));
  let slot = 1;
  while (usedSlots.has(slot) && slot <= session.maxPhones) slot += 1;
  if (slot > session.maxPhones) throw new ApiError(409, 'This console is full.', 'console_full');

  const db = await getDb();
  const phoneId = crypto.randomUUID();
  await db.query(
    `INSERT INTO console_phones (id, console_id, nickname, slot) VALUES ($1, $2, $3, $4)`,
    [phoneId, session.id, nickname, slot],
  );
  session.phones.set(phoneId, {
    id: phoneId,
    nickname,
    slot,
    connected: false,
    socket: null,
    inputWindow: { count: 0, resetAt: 0 },
  });
  if (session.status === 'LOBBY') {
    session.status = 'ACTIVE';
    await db.query(`UPDATE console_sessions SET status = 'ACTIVE' WHERE id = $1`, [session.id]);
  }
  broadcast(session);
  return {
    phoneToken: phoneTokenPayload(session.id, phoneId, slot, nickname),
    phoneId,
    slot,
    color: CONSOLE_COLORS[(slot - 1) % CONSOLE_COLORS.length],
    nickname,
    session: publicConsole(session),
  };
}

async function expireConsole(session: ConsoleSession): Promise<void> {
  if (session.status === 'ENDED' || session.status === 'EXPIRED') return;
  session.status = 'EXPIRED';
  const db = await getDb();
  await db.query(`UPDATE console_sessions SET status = 'EXPIRED', ended_at = now() WHERE id = $1`, [session.id]);
  send(session.hostSocket, { type: 'console:closed', reason: 'expired' });
  for (const phone of session.phones.values()) send(phone.socket, { type: 'console:closed', reason: 'expired' });
  closeSockets(session);
  sessions.delete(session.code);
}

function closeSockets(session: ConsoleSession): void {
  const close = (ws: WebSocket | null) => {
    if (!ws) return;
    try {
      ws.close(1000, 'console closed');
    } catch {
      /* ignore */
    }
  };
  close(session.hostSocket);
  for (const phone of session.phones.values()) close(phone.socket);
}

export async function endConsole(session: ConsoleSession, reason = 'host_ended'): Promise<void> {
  if (session.status === 'ENDED' || session.status === 'EXPIRED') return;
  session.status = 'ENDED';
  const db = await getDb();
  await db.query(`UPDATE console_sessions SET status = 'ENDED', ended_at = now() WHERE id = $1`, [session.id]);
  send(session.hostSocket, { type: 'console:closed', reason });
  for (const phone of session.phones.values()) send(phone.socket, { type: 'console:closed', reason });
  closeSockets(session);
  sessions.delete(session.code);
}

export async function endConsoleByCode(code: string, hostToken?: string): Promise<void> {
  const session = await loadConsole(code);
  if (!session) return;
  if (hostToken && !safeEqual(sha256(hostToken), session.hostTokenHash)) {
    throw new ApiError(403, 'Console host token is invalid.', 'bad_host_token');
  }
  await endConsole(session, 'host_ended');
}

function validKeyCode(code: string): boolean {
  return /^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Space|Enter|Escape|Tab|ShiftLeft|ShiftRight|ControlLeft|ControlRight|Numpad[0-9])$/.test(
    code,
  );
}

function normaliseRemoteEvent(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const action = String(raw.action ?? '');
  if (action === 'pointer') {
    const x = Number(raw.x);
    const y = Number(raw.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { action, x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
  }
  if (action === 'pointer-move') {
    const dx = Number(raw.dx);
    const dy = Number(raw.dy);
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
    return { action, dx: Math.max(-1, Math.min(1, dx)), dy: Math.max(-1, Math.min(1, dy)) };
  }
  if (action === 'click') {
    const event: Record<string, unknown> = { action };
    if (Number.isFinite(Number(raw.x)) && Number.isFinite(Number(raw.y))) {
      event.x = Math.max(0, Math.min(1, Number(raw.x)));
      event.y = Math.max(0, Math.min(1, Number(raw.y)));
    }
    return event;
  }
  if (action === 'scroll') {
    const dy = Number(raw.dy);
    if (!Number.isFinite(dy)) return null;
    return { action, dy: Math.max(-1200, Math.min(1200, dy)) };
  }
  if (['back', 'home', 'fullscreen', 'enter', 'escape', 'focus-address'].includes(action)) {
    return { action };
  }
  if (action === 'game-input') {
    const input = raw.input as Record<string, unknown> | null;
    if (!input || typeof input !== 'object') return null;
    if (input.kind === 'move') {
      const x = Number(input.x);
      const y = Number(input.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      return { action, input: { kind: 'move', x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) } };
    }
    if (input.kind === 'look') {
      const x = Number(input.x);
      const y = Number(input.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      return { action, input: { kind: 'look', x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) } };
    }
    if (input.kind === 'button') {
      const id = String(input.id ?? '');
      if (!/^[a-z0-9_-]{1,20}$/i.test(id)) return null;
      return { action, input: { kind: 'button', id, down: Boolean(input.down) } };
    }
    if (input.kind === 'key') {
      const code = String(input.code ?? '');
      if (!validKeyCode(code)) return null;
      return { action, input: { kind: 'key', code, down: Boolean(input.down) } };
    }
    return null;
  }
  return null;
}

function rateLimited(phone: ConsolePhone): boolean {
  const now = Date.now();
  if (now > phone.inputWindow.resetAt) phone.inputWindow = { count: 0, resetAt: now + 1000 };
  phone.inputWindow.count += 1;
  return phone.inputWindow.count > 150;
}

export function handleConsoleHostSocket(
  ws: WebSocket,
  codeInput: string,
  token: string,
  sendJson: (ws: WebSocket, data: unknown) => void,
): void {
  const code = codeInput.toUpperCase();
  let session: ConsoleSession | null = null;
  let authenticated = false;
  let authTimer: NodeJS.Timeout | null = null;

  const authenticate = async (): Promise<void> => {
    session = await loadConsole(code);
    if (!session) {
      ws.close(4004, 'console not found');
      return;
    }
    if (!safeEqual(sha256(token), session.hostTokenHash)) {
      ws.close(4003, 'invalid host token');
      return;
    }
    authenticated = true;
    if (authTimer) clearTimeout(authTimer);
    session.hostSocket = ws;
    session.hostLastSeen = Date.now();
    sendJson(ws, { type: 'console:host-ready', session: publicConsole(session) });
    broadcast(session);
  };

  if (token) void authenticate();
  else {
    authTimer = setTimeout(() => {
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
    if (message.type === 'console:host-auth' && !authenticated) {
      token = String(message.token ?? '');
      void authenticate();
      return;
    }
    if (!authenticated || !session) return;

    if (message.type === 'ping') {
      session.hostLastSeen = Date.now();
      sendJson(ws, { type: 'pong' });
      return;
    }
    if (message.type === 'console:context') {
      const parsed = contextSchema.safeParse(message.context);
      if (!parsed.success) return;
      session.context = parsed.data;
      void getDb()
        .then((db) =>
          db.query('UPDATE console_sessions SET context = $1::jsonb WHERE id = $2', [
            JSON.stringify(parsed.data),
            session!.id,
          ]),
        )
        .catch(() => undefined);
      for (const phone of session.phones.values()) {
        send(phone.socket, { type: 'console:context', context: parsed.data });
      }
      return;
    }
    if (message.type === 'console:end') {
      void endConsole(session, 'host_ended');
    }
  });

  ws.on('close', () => {
    if (authTimer) clearTimeout(authTimer);
    if (!session) return;
    if (session.hostSocket === ws) session.hostSocket = null;
    broadcast(session);
  });
}

export function handleConsolePhoneSocket(
  ws: WebSocket,
  initialToken: string,
  sendJson: (ws: WebSocket, data: unknown) => void,
): void {
  let session: ConsoleSession | null = null;
  let phone: ConsolePhone | null = null;
  let authenticated = false;
  let authTimer: NodeJS.Timeout | null = null;

  const authenticate = async (token: string): Promise<void> => {
    if (authenticated) return;
    const payload = verifyPhoneToken(token);
    if (!payload) {
      ws.close(4003, 'invalid phone token');
      return;
    }
    session = await loadConsoleById(payload.consoleId);
    if (!session) {
      ws.close(4004, 'console not found');
      return;
    }
    if (session.status === 'ENDED' || session.status === 'EXPIRED') {
      sendJson(ws, { type: 'console:closed', reason: session.status.toLowerCase() });
      ws.close(4004, 'console closed');
      return;
    }
    phone = session.phones.get(payload.phoneId) ?? null;
    if (!phone) {
      phone = {
        id: payload.phoneId,
        nickname: payload.nickname,
        slot: payload.slot,
        connected: false,
        socket: null,
        inputWindow: { count: 0, resetAt: 0 },
      };
      session.phones.set(phone.id, phone);
    }
    phone.socket = ws;
    phone.connected = true;
    authenticated = true;
    if (authTimer) clearTimeout(authTimer);
    sendJson(ws, {
      type: 'console:phone-ready',
      you: {
        id: phone.id,
        slot: phone.slot,
        nickname: phone.nickname,
        color: CONSOLE_COLORS[(phone.slot - 1) % CONSOLE_COLORS.length],
      },
      session: publicConsole(session),
      context: session.context,
    });
    broadcast(session);
  };

  if (initialToken) void authenticate(initialToken);
  else {
    authTimer = setTimeout(() => {
      if (!authenticated) ws.close(4003, 'phone authentication timeout');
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
    if (message.type === 'console:phone-auth' && !authenticated) {
      void authenticate(String(message.token ?? ''));
      return;
    }
    if (message.type === 'ping') {
      sendJson(ws, { type: 'pong' });
      return;
    }
    if (!authenticated || !session || !phone) return;
    if (message.type === 'console:remote') {
      if (rateLimited(phone)) return;
      const event = normaliseRemoteEvent(message.event);
      if (!event) return;
      send(session.hostSocket, {
        type: 'console:remote',
        phone: {
          id: phone.id,
          slot: phone.slot,
          nickname: phone.nickname,
          color: CONSOLE_COLORS[(phone.slot - 1) % CONSOLE_COLORS.length],
        },
        event,
      });
      return;
    }
    if (message.type === 'leave') {
      phone.connected = false;
      phone.socket = null;
      ws.close(1000, 'left');
      broadcast(session);
    }
  });

  ws.on('close', () => {
    if (!session || !phone) return;
    if (phone.socket === ws) {
      phone.socket = null;
      phone.connected = false;
      void getDb()
        .then((db) => db.query('UPDATE console_phones SET left_at = now() WHERE id = $1', [phone!.id]))
        .catch(() => undefined);
      broadcast(session);
      setTimeout(() => {
        if (!session || !phone) return;
        if (!phone.connected) {
          session.phones.delete(phone.id);
          broadcast(session);
        }
      }, 25_000).unref();
    }
  });
}

async function loadConsoleById(id: string): Promise<ConsoleSession | null> {
  for (const session of sessions.values()) if (session.id === id) return session;
  const db = await getDb();
  const rows = await db.query<{ code: string }>('SELECT code FROM console_sessions WHERE id = $1', [id]);
  if (!rows.rows[0]) return null;
  return loadConsole(rows.rows[0].code);
}

export function consoleStats(): { activeConsoles: number; phones: number } {
  let phones = 0;
  for (const session of sessions.values()) {
    phones += [...session.phones.values()].filter((phone) => phone.connected).length;
  }
  return { activeConsoles: sessions.size, phones };
}

// ---- Online 1v1 rooms ----------------------------------------------------
// Lockstep input relay for fixed-timestep versus games: two signed-in
// players join a 6-character room code, both clients run the same local
// versus match, and per-tick held/tap key sets are relayed both ways. The
// server never touches game state; it only pairs sockets and forwards.

interface OnlinePeer {
  socket: WebSocket;
  slot: number;
  ready: boolean;
  inputWindow: { count: number; resetAt: number };
}

interface OnlineRoom {
  code: string;
  createdAt: number;
  peers: Map<number, OnlinePeer>;
}

const onlineRooms = new Map<string, OnlineRoom>();
const ONLINE_CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
const KEY_CODE_RE =
  /^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Space|Enter|Escape|Tab|ShiftLeft|ShiftRight|ControlLeft|ControlRight|Numpad([0-9]|Divide|Multiply|Add|Subtract|Decimal)|Mouse[02]|Comma|Period|Slash|Semicolon|Quote|BracketLeft|BracketRight|Minus|Equal|Backslash)$/;

function onlineCode(): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return code;
}

function cleanKeyList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value.slice(0, 24)) {
    const code = String(item);
    if (KEY_CODE_RE.test(code) && !out.includes(code)) out.push(code);
  }
  return out;
}

function onlineRateLimited(peer: OnlinePeer): boolean {
  const now = Date.now();
  if (now > peer.inputWindow.resetAt) {
    peer.inputWindow = { count: 0, resetAt: now + 1000 };
  }
  peer.inputWindow.count += 1;
  return peer.inputWindow.count > 300;
}

export function handleOnlineSocket(
  ws: WebSocket,
  mode: string,
  codeInput: string,
  sendJson: (socket: WebSocket, payload: unknown) => void,
): void {
  let room: OnlineRoom | null = null;
  let peer: OnlinePeer | null = null;

  const leave = () => {
    if (!room || !peer) return;
    room.peers.delete(peer.slot);
    const other = room.peers.get(peer.slot === 1 ? 2 : 1);
    if (other) sendJson(other.socket, { type: 'online:peer-left' });
    if (!room.peers.size) onlineRooms.delete(room.code);
    room = null;
    peer = null;
  };

  if (mode === 'create') {
    let code = onlineCode();
    for (let attempt = 0; attempt < 12 && onlineRooms.has(code); attempt += 1) code = onlineCode();
    room = { code, createdAt: Date.now(), peers: new Map() };
    onlineRooms.set(code, room);
    peer = { socket: ws, slot: 1, ready: false, inputWindow: { count: 0, resetAt: 0 } };
    room.peers.set(1, peer);
    sendJson(ws, { type: 'online:joined', code, slot: 1 });
  } else if (mode === 'join') {
    const code = codeInput.trim().toUpperCase();
    const target = ONLINE_CODE_RE.test(code) ? onlineRooms.get(code) : undefined;
    if (!target || target.peers.has(2)) {
      sendJson(ws, { type: 'online:error', message: 'Room not found or already full. Check the code and try again.' });
      ws.close(4000, 'room unavailable');
      return;
    }
    room = target;
    peer = { socket: ws, slot: 2, ready: false, inputWindow: { count: 0, resetAt: 0 } };
    room.peers.set(2, peer);
    sendJson(ws, { type: 'online:joined', code: room.code, slot: 2 });
    const host = room.peers.get(1);
    if (host) sendJson(host.socket, { type: 'online:peer', present: true });
    // Fallback: auto-start once both peers are present. The bridge polls for the
    // title/char-select screens and only arms netplay when it clicks FIGHT, so an
    // early start message is safe (and we still also start on mutual ready).
    setTimeout(() => {
      if (!room) return;
      const h = room.peers.get(1);
      const g = room.peers.get(2);
      if (h && g) {
        sendJson(h.socket, { type: 'online:start' });
        sendJson(g.socket, { type: 'online:start' });
      }
    }, 4000);
  } else {
    sendJson(ws, { type: 'online:error', message: 'Online room mode is required.' });
    ws.close(4000, 'bad online mode');
    return;
  }

  ws.on('message', (raw: Buffer) => {
    let message: any;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!message || typeof message.type !== 'string' || !room || !peer) return;
    if (message.type === 'ping') {
      sendJson(ws, { type: 'pong' });
      return;
    }
    const other = room.peers.get(peer.slot === 1 ? 2 : 1);
    if (message.type === 'online:input') {
      if (onlineRateLimited(peer)) return;
      const tick = Number(message.tick);
      if (!Number.isInteger(tick) || tick < 0) return;
      if (!other) return;
      sendJson(other.socket, {
        type: 'online:input',
        from: peer.slot,
        tick,
        held: cleanKeyList(message.held),
        taps: cleanKeyList(message.taps),
      });
      return;
    }
    if (message.type === 'online:ready') {
      peer.ready = true;
      if (other) sendJson(other.socket, { type: 'online:peer-ready' });
      const host = room.peers.get(1);
      const guest = room.peers.get(2);
      if (host?.ready && guest?.ready) {
        sendJson(host.socket, { type: 'online:start' });
        sendJson(guest.socket, { type: 'online:start' });
      }
    }
  });
  ws.on('close', leave);
  ws.on('error', leave);
}

export function startConsoleCleanup(): void {
  setInterval(() => {
    const now = Date.now();
    for (const session of [...sessions.values()]) {
      if (now > session.expiresAt && session.status !== 'ENDED' && session.status !== 'EXPIRED') {
        void expireConsole(session);
        continue;
      }
      if (session.status === 'LOBBY' && !session.hostSocket && session.hostLastSeen > 0 && now - session.hostLastSeen > 5 * 60_000) {
        void endConsole(session, 'host_disconnected');
      }
    }
  }, 20_000).unref();
}

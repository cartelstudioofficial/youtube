import type { IncomingMessage, Server } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { config } from '../config.js';
import { catalogueEvents, userEvents } from './events.js';
import { loadUserFromSessionToken } from './auth.js';
import { isAllowedOrigin } from './origins.js';
import { handleHostSocket, handlePlayerSocket } from './rooms.js';
import { handleConsoleHostSocket, handleConsolePhoneSocket, handleOnlineSocket } from './console.js';
import { verifyCartelWarToken } from './cartel-war-token.js';

interface ClientMeta {
  role: string;
  userId?: string;
  alive: boolean;
}

const clients = new Map<WebSocket, ClientMeta>();
const catalogueClients = new Set<WebSocket>();
const userClients = new Map<string, Set<WebSocket>>();
const cwRooms = new Map<string, Set<WebSocket>>();

/** Relays CARTEL WAR room packets between the players' game tabs (cross-device online). */
function attachCwRelay(ws: WebSocket): void {
  const subscriptions = new Set<string>();
  const roomCodeOf = (value: unknown): string | null => {
    if (typeof value !== 'string') return null;
    const code = value.trim().toUpperCase();
    return /^[A-Z0-9]{4,12}$/.test(code) ? code : null;
  };
  const leaveAll = () => {
    for (const code of subscriptions) {
      const set = cwRooms.get(code);
      if (!set) continue;
      set.delete(ws);
      if (!set.size) cwRooms.delete(code);
    }
    subscriptions.clear();
  };
  const onMessage = (raw: unknown) => {
    let msg: { type?: unknown; roomCode?: unknown; pkt?: unknown };
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    const code = roomCodeOf(msg.roomCode);
    if (msg.type === 'sub' && code) {
      let set = cwRooms.get(code);
      if (!set) {
        set = new Set();
        cwRooms.set(code, set);
      }
      set.add(ws);
      subscriptions.add(code);
      return;
    }
    if (msg.type === 'unsub' && code) {
      const set = cwRooms.get(code);
      if (set) {
        set.delete(ws);
        if (!set.size) cwRooms.delete(code);
      }
      subscriptions.delete(code);
      return;
    }
    if (msg.type === 'pkt' && code && subscriptions.has(code) && msg.pkt && typeof msg.pkt === 'object') {
      const set = cwRooms.get(code);
      if (!set) return;
      const payload = JSON.stringify({ type: 'pkt', roomCode: code, pkt: msg.pkt });
      for (const peer of set) {
        if (peer === ws || peer.readyState !== WebSocket.OPEN) continue;
        try {
          peer.send(payload);
        } catch {
          /* ignore broken peer */
        }
      }
    }
  };
  ws.on('message', onMessage);
  ws.on('close', leaveAll);
  ws.on('error', leaveAll);
}

function sendJson(ws: WebSocket, data: unknown): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}

function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) result[key] = decodeURIComponent(value);
  }
  return result;
}

function originAllowed(origin: string | undefined): boolean {
  return isAllowedOrigin(origin);
}

export function broadcastCatalogue(event: { action: 'published' | 'unpublished' | 'updated' | 'rejected'; slug?: string; gameId?: string }): void {
  const payload = { type: 'catalogue:updated', ...event, at: new Date().toISOString() };
  for (const ws of catalogueClients) sendJson(ws, payload);
}

export function notifyUser(userId: string, payload: unknown): void {
  const sockets = userClients.get(userId);
  if (!sockets) return;
  for (const ws of sockets) sendJson(ws, payload);
}

/** Counts the people connected right now: signed-in users plus guest phones. */
export function onlineStats(): { players: number; signedIn: number; guests: number } {
  const users = new Set<string>();
  let guests = 0;
  for (const meta of clients.values()) {
    if (meta.userId) users.add(meta.userId);
    else if (meta.role === 'console-phone' || meta.role === 'player') guests += 1;
  }
  return { players: users.size + guests, signedIn: users.size, guests };
}

function registerUserSocket(userId: string, ws: WebSocket): void {
  let set = userClients.get(userId);
  if (!set) {
    set = new Set();
    userClients.set(userId, set);
  }
  set.add(ws);
  const meta = clients.get(ws);
  if (meta) meta.userId = userId;
}

function unregister(ws: WebSocket): void {
  catalogueClients.delete(ws);
  const meta = clients.get(ws);
  if (meta?.userId) {
    const set = userClients.get(meta.userId);
    if (set) {
      set.delete(ws);
      if (!set.size) userClients.delete(meta.userId);
    }
  }
  clients.delete(ws);
}

export function attachRealtime(server: Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024, perMessageDeflate: false });

  catalogueEvents.subscribe((event) => broadcastCatalogue(event));
  userEvents.subscribe(({ userId, payload }) => notifyUser(userId, payload));

  server.on('upgrade', (req: IncomingMessage, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    if (!originAllowed(req.headers.origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, url);
    });
  });

  wss.on('connection', async (ws: WebSocket, req: IncomingMessage, url: URL) => {
    const role = url.searchParams.get('role') ?? '';
    clients.set(ws, { role, alive: true });
    ws.on('pong', () => {
      const meta = clients.get(ws);
      if (meta) meta.alive = true;
    });
    ws.on('close', () => unregister(ws));
    ws.on('error', () => unregister(ws));

    if (role === 'catalogue') {
      catalogueClients.add(ws);
      sendJson(ws, { type: 'catalogue:ready' });
      return;
    }

    if (role === 'user') {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[config.sessionCookie];
      const user = token ? await loadUserFromSessionToken(token) : null;
      if (!user) {
        ws.close(4003, 'unauthenticated');
        return;
      }
      registerUserSocket(user.id, ws);
      sendJson(ws, { type: 'user:ready', userId: user.id });
      return;
    }

    if (role === 'online') {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[config.sessionCookie];
      const user = token ? await loadUserFromSessionToken(token) : null;
      if (!user) {
        ws.close(4003, 'unauthenticated');
        return;
      }
      handleOnlineSocket(ws, url.searchParams.get('mode') ?? '', url.searchParams.get('code') ?? '', sendJson);
      return;
    }

    if (role === 'host') {
      handleHostSocket(ws, url.searchParams.get('code') ?? '', '', sendJson);
      return;
    }

    if (role === 'player') {
      handlePlayerSocket(ws, '', sendJson);
      return;
    }

    if (role === 'console-host') {
      handleConsoleHostSocket(ws, url.searchParams.get('code') ?? '', '', sendJson);
      return;
    }

    if (role === 'console-phone') {
      handleConsolePhoneSocket(ws, '', sendJson);
      return;
    }

    if (role === 'cw') {
      const identity = await verifyCartelWarToken(url.searchParams.get('token') ?? '');
      if (!identity) {
        ws.close(4003, 'unauthenticated');
        return;
      }
      attachCwRelay(ws);
      sendJson(ws, { type: 'cw:ready' });
      return;
    }

    ws.close(4000, 'unknown role');
  });

  const heartbeat = setInterval(() => {
    for (const [ws, meta] of clients) {
      if (!meta.alive) {
        ws.terminate();
        unregister(ws);
        continue;
      }
      meta.alive = false;
      try {
        ws.ping();
      } catch {
        /* terminate next tick */
      }
    }
  }, 30_000);
  heartbeat.unref();

  wss.on('close', () => clearInterval(heartbeat));
  return wss;
}

import type { Request } from 'express';
import { config } from '../config.js';

/**
 * Central origin policy for the HTTP API and the WebSocket upgrade.
 *
 * Allowed origins come from, in order:
 *  1. `PUBLIC_ORIGIN` (frontend) and `GAME_ORIGIN` (game content) — always allowed.
 *  2. `ALLOWED_ORIGINS` — comma-separated extra origins (LAN phones, tunnels).
 *  3. Development only: the loopback frontend and game ports, so localhost keeps
 *     working when a LAN origin is configured.
 *
 * Production only trusts the explicit list; there is no wildcard and no
 * hostname matching outside development.
 */

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function normaliseOrigin(value: string | undefined | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

function portOf(origin: string, fallback: number): number {
  try {
    const url = new URL(origin);
    if (url.port) return Number(url.port);
    return url.protocol === 'https:' ? 443 : 80;
  } catch {
    return fallback;
  }
}

const extraOrigins = [process.env.ALLOWED_ORIGINS, process.env.LAN_ORIGIN]
  .flatMap((value) => (value ?? '').split(','))
  .map((entry) => normaliseOrigin(entry))
  .filter((entry): entry is string => Boolean(entry));

export const allowedOrigins: string[] = Array.from(
  new Set<string>([config.publicOrigin, config.gameOrigin, ...extraOrigins]),
);

if (!config.isProduction) {
  const frontendPort = portOf(config.publicOrigin, 5173);
  for (const port of new Set([frontendPort, config.gamePort, config.port])) {
    if (port >= 1 && port <= 65535) {
      allowedOrigins.push(`http://localhost:${port}`, `http://127.0.0.1:${port}`);
    }
  }
}

const allowedSet = new Set(allowedOrigins);

export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname);
}

/**
 * Returns true when a browser origin may call the API or open a WebSocket.
 * `undefined` means the client sent no Origin header: allowed only in development,
 * matching the previous behaviour for same-origin proxies and native clients.
 */
export function isAllowedOrigin(raw: string | undefined): boolean {
  if (!raw) return !config.isProduction;
  const origin = normaliseOrigin(raw);
  if (!origin) return false;
  if (allowedSet.has(origin)) return true;
  if (config.isProduction) return false;

  // Development convenience: a browser on the laptop's own addresses may use the
  // frontend, game content or API port. Production never reaches this branch.
  try {
    const url = new URL(origin);
    const page = new URL(config.publicOrigin);
    const port = portOf(origin, 0);
    const devPorts = new Set([portOf(config.publicOrigin, 5173), config.gamePort, config.port]);
    if (!devPorts.has(port)) return false;
    if (url.hostname === page.hostname) return true;
    return isLoopbackHost(url.hostname) && isLoopbackHost(page.hostname);
  } catch {
    return false;
  }
}

/**
 * Origin of the frontend the current request came from: the LAN address when a
 * phone is browsing over Wi-Fi, otherwise PUBLIC_ORIGIN. Used for shareable
 * links (controller join URLs) that another device must be able to open.
 */
export function publicOriginFor(req: Request): string {
  if (config.isProduction) return config.publicOrigin;
  const candidate =
    normaliseOrigin(req.get('origin')) ?? normaliseOrigin(`${req.protocol}://${req.get('host') ?? ''}`);
  if (candidate && portOf(candidate, 0) === portOf(config.publicOrigin, 5173) && isAllowedOrigin(candidate)) {
    return candidate;
  }
  return config.publicOrigin;
}

/**
 * Absolute URL for game content, resolved against the page that asked for it.
 *
 * In development a phone opens `http://192.168.43.79:5173`, so a hard-coded
 * `http://localhost:5175` play URL would point the iframe back at the phone.
 * When the request comes from another allowed frontend origin we keep its host
 * and only swap in the game-content port. Production always uses GAME_ORIGIN.
 */
export function gameOriginFor(req: Request): string {
  if (config.isProduction) return config.gameOrigin;
  const candidate =
    normaliseOrigin(req.get('origin')) ?? normaliseOrigin(`${req.protocol}://${req.get('host') ?? ''}`);
  if (!candidate) return config.gameOrigin;
  const frontendPort = portOf(config.publicOrigin, 5173);
  if (portOf(candidate, 0) !== frontendPort) return config.gameOrigin;
  if (!isAllowedOrigin(candidate)) return config.gameOrigin;
  try {
    const url = new URL(candidate);
    return `${url.protocol}//${url.hostname}:${config.gamePort}`;
  } catch {
    return config.gameOrigin;
  }
}

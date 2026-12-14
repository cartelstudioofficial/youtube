import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import { getDb, sha256, safeEqual } from '../db/index.js';
import { ApiError } from './http.js';
import { isAllowedOrigin, normaliseOrigin } from './origins.js';

export const ROLE_KEYS = ['USER', 'DEVELOPER', 'ADMIN', 'SUPER_ADMIN'] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  status: 'ACTIVE' | 'SUSPENDED';
  roles: RoleKey[];
  developerId: string | null;
  developerStatus: 'ACTIVE' | 'SUSPENDED' | null;
  studioName: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: { user: AuthUser; sessionId: string; csrfToken: string };
    }
  }
}

const KEY_LEN = 64;
const SCRYPT = { N: 16384, r: 8, p: 1 };

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, KEY_LEN, SCRYPT, (err, key) => (err ? reject(err) : resolve(key)));
  });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64url')}$${derived.toString('base64url')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltB64, hashB64] = parts;
  const salt = Buffer.from(saltB64!, 'base64url');
  const expected = Buffer.from(hashB64!, 'base64url');
  const actual = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, expected.length, { N: Number(n), r: Number(r), p: Number(p) }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function passwordProblem(password: string): string | null {
  if (password.length < 10) return 'Password must be at least 10 characters.';
  if (password.length > 200) return 'Password is too long.';
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

function setCookie(res: Response, name: string, value: string, httpOnly: boolean, maxAgeMs: number, path = '/'): void {
  res.cookie(name, value, {
    httpOnly,
    secure: config.isProduction,
    sameSite: 'lax',
    maxAge: maxAgeMs,
    path,
  });
}

export async function createSession(
  userId: string,
  req: Request,
  res: Response,
): Promise<{ sessionId: string; csrfToken: string }> {
  const db = await getDb();
  const token = crypto.randomBytes(32).toString('base64url');
  const csrfToken = crypto.randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + config.sessionTtlMs);
  const result = await db.query<{ id: string }>(
    `INSERT INTO auth_sessions (token_hash, user_id, csrf_token, ip, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [sha256(token), userId, csrfToken, req.ip ?? null, (req.get('user-agent') ?? '').slice(0, 300), expiresAt],
  );
  setCookie(res, config.sessionCookie, token, true, config.sessionTtlMs);
  setCookie(res, config.csrfCookie, csrfToken, false, config.sessionTtlMs);
  return { sessionId: result.rows[0]!.id, csrfToken };
}

export async function destroySession(req: Request, res: Response): Promise<void> {
  const token = req.cookies?.[config.sessionCookie];
  if (token) {
    const db = await getDb();
    await db.query('DELETE FROM auth_sessions WHERE token_hash = $1', [sha256(token)]);
  }
  res.clearCookie(config.sessionCookie, { path: '/' });
  res.clearCookie(config.csrfCookie, { path: '/' });
}

export async function loadAuthUser(req: Request): Promise<AuthUser | null> {
  const token = req.cookies?.[config.sessionCookie];
  if (!token) return null;
  const session = await getSessionAuth(token);
  if (!session) return null;
  req.auth = session;
  return session.user;
}

export async function loadUserFromSessionToken(token: string): Promise<AuthUser | null> {
  const session = await getSessionAuth(token);
  return session?.user ?? null;
}

async function getSessionAuth(
  token: string,
): Promise<{ user: AuthUser; sessionId: string; csrfToken: string } | null> {
  if (!token) return null;
  const db = await getDb();
  const rows = await db.query<{
    session_id: string;
    csrf_token: string;
    user_id: string;
    email: string;
    display_name: string;
    status: string;
    developer_id: string | null;
    developer_status: string | null;
    studio_name: string | null;
  }>(
    `SELECT s.id AS session_id, s.csrf_token, u.id AS user_id, u.email, u.display_name, u.status,
            d.id AS developer_id, d.status AS developer_status, d.studio_name
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN developers d ON d.user_id = u.id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [sha256(token)],
  );
  const row = rows.rows[0];
  if (!row) return null;
  const roleRows = await db.query<{ role_id: string }>('SELECT role_id FROM user_roles WHERE user_id = $1', [row.user_id]);
  const roles = roleRows.rows.map((r) => r.role_id as RoleKey);
  const authUser: AuthUser = {
    id: row.user_id,
    email: row.email,
    displayName: row.display_name,
    status: row.status as 'ACTIVE' | 'SUSPENDED',
    roles,
    developerId: row.developer_id,
    developerStatus: (row.developer_status as 'ACTIVE' | 'SUSPENDED' | null) ?? null,
    studioName: row.studio_name,
  };
  if (Math.random() < 0.02) {
    db.query('UPDATE auth_sessions SET last_seen_at = now() WHERE id = $1', [row.session_id]).catch(() => undefined);
  }
  return { user: authUser, sessionId: row.session_id, csrfToken: row.csrf_token };
}

export async function authMiddleware(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    await loadAuthUser(req);
    next();
  } catch (error) {
    next(error);
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) return next(new ApiError(401, 'Sign in to continue.', 'unauthenticated'));
  if (req.auth.user.status !== 'ACTIVE') {
    return next(new ApiError(403, 'This account is suspended.', 'account_suspended'));
  }
  next();
}

export function requireRole(...roles: RoleKey[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) return next(new ApiError(401, 'Sign in to continue.', 'unauthenticated'));
    if (req.auth.user.status !== 'ACTIVE') {
      return next(new ApiError(403, 'This account is suspended.', 'account_suspended'));
    }
    if (!req.auth.user.roles.some((r) => roles.includes(r))) {
      return next(new ApiError(403, 'You do not have permission to do that.', 'forbidden'));
    }
    next();
  };
}

export function requireDeveloper(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) return next(new ApiError(401, 'Sign in to continue.', 'unauthenticated'));
  if (req.auth.user.status !== 'ACTIVE') {
    return next(new ApiError(403, 'This account is suspended.', 'account_suspended'));
  }
  if (!req.auth.user.developerId) {
    return next(new ApiError(403, 'Register as a developer to access this area.', 'not_a_developer'));
  }
  if (req.auth.user.developerStatus !== 'ACTIVE') {
    return next(new ApiError(403, 'Your developer account is suspended. Contact Cartel Studio.', 'developer_suspended'));
  }
  next();
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function originCheck(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.get('origin');
  const referer = req.get('referer');
  if (origin) {
    if (!isAllowedOrigin(origin)) return next(new ApiError(403, 'Request origin is not allowed.', 'bad_origin'));
    return next();
  }
  if (referer) {
    const refererOrigin = normaliseOrigin(referer);
    if (!refererOrigin || !isAllowedOrigin(refererOrigin)) {
      return next(new ApiError(403, 'Request origin is not allowed.', 'bad_origin'));
    }
    return next();
  }
  if (config.isProduction) return next(new ApiError(403, 'Missing request origin.', 'bad_origin'));
  next();
}

export function csrfCheck(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) return next();
  if (!req.auth) return next();
  const header = req.get('x-csrf-token');
  if (!header || !safeEqual(header, req.auth.csrfToken)) {
    return next(new ApiError(403, 'Your session security token is invalid. Refresh the page.', 'csrf_failed'));
  }
  next();
}

export function hasRole(user: AuthUser, ...roles: RoleKey[]): boolean {
  return user.roles.some((r) => roles.includes(r));
}

import { config } from '../config.js';
import { hmac, safeEqual } from '../db/index.js';

export function createPreviewToken(submissionId: string, ttlMs = 30 * 60 * 1000): { token: string; url: string; expiresAt: string } {
  const exp = Date.now() + ttlMs;
  const body = Buffer.from(JSON.stringify({ s: submissionId, exp })).toString('base64url');
  const token = `${body}.${hmac(body, config.previewSecret)}`;
  return {
    token,
    url: `${config.gameOrigin}/preview/enter?token=${encodeURIComponent(token)}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

export interface GamePreviewPayload {
  gameId: string;
  versionKey: string;
  entryFile: string;
}

export function createGamePreviewToken(
  payload: GamePreviewPayload,
  ttlMs = 60 * 60 * 1000,
): { token: string; url: string; expiresAt: string } {
  const exp = Date.now() + ttlMs;
  const body = Buffer.from(
    JSON.stringify({ g: payload.gameId, v: payload.versionKey, e: payload.entryFile, exp }),
  ).toString('base64url');
  const token = `${body}.${hmac(body, config.previewSecret)}`;
  return {
    token,
    url: `${config.gameOrigin}/preview-game/enter?token=${encodeURIComponent(token)}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

export function verifyGamePreviewToken(
  token: string,
): { gameId: string; versionKey: string; entryFile: string; exp: number } | null {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  if (!safeEqual(sig, hmac(body, config.previewSecret))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (typeof data.g !== 'string' || typeof data.v !== 'string' || typeof data.e !== 'string') return null;
    if (typeof data.exp !== 'number' || data.exp < Date.now()) return null;
    return { gameId: data.g, versionKey: data.v, entryFile: data.e, exp: data.exp };
  } catch {
    return null;
  }
}

export function verifyPreviewToken(token: string): { submissionId: string; exp: number } | null {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  if (!safeEqual(sig, hmac(body, config.previewSecret))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (typeof data.s !== 'string' || typeof data.exp !== 'number' || data.exp < Date.now()) return null;
    return { submissionId: data.s, exp: data.exp };
  } catch {
    return null;
  }
}

import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodTypeAny, z } from 'zod';
import { getDb } from '../db/index.js';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, message: string, code = 'error', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function sendError(res: Response, status: number, message: string, details?: unknown): void {
  res.status(status).json({ error: message, details });
}

export function parseBody<T extends ZodTypeAny>(schema: T, value: unknown): z.infer<T> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new ApiError(422, 'Validation failed', 'validation_failed', parsed.error.flatten());
  }
  return parsed.data;
}

export function cleanText(value: unknown, max = 5000): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(options: {
  windowMs: number;
  max: number;
  name: string;
  key?: (req: Request) => string;
}): RequestHandler {
  return (req, res, next) => {
    if (process.env.NODE_ENV === 'test') return next();
    const keyBase = options.key ? options.key(req) : req.ip ?? 'unknown';
    const key = `${options.name}:${keyBase}`;
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt < now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    res.setHeader('RateLimit-Limit', String(options.max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, options.max - bucket.count)));
    if (bucket.count > options.max) {
      res.status(429).json({ error: 'Too many requests. Please slow down and try again.' });
      return;
    }
    next();
  };
}

// Periodically drop expired rate limit buckets so memory does not grow forever.
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt < now) buckets.delete(key);
  }
}, 60_000).unref();

export interface PlatformSettings {
  submissions_enabled: boolean;
  allow_resubmission: boolean;
  max_upload_mb: number;
  room_ttl_minutes: number;
}

const settingDefaults: PlatformSettings = {
  submissions_enabled: true,
  allow_resubmission: true,
  max_upload_mb: 80,
  room_ttl_minutes: 120,
};

let settingsCache: { value: PlatformSettings; at: number } | null = null;

export async function getSettings(force = false): Promise<PlatformSettings> {
  if (!force && settingsCache && Date.now() - settingsCache.at < 5000) return settingsCache.value;
  const db = await getDb();
  const rows = await db.query<{ key: string; value: unknown }>('SELECT key, value FROM platform_settings');
  const merged: PlatformSettings = { ...settingDefaults };
  for (const row of rows.rows) {
    if (row.key in merged) {
      const current = (merged as unknown as Record<string, unknown>)[row.key];
      if (typeof current === 'boolean') (merged as unknown as Record<string, unknown>)[row.key] = Boolean(row.value);
      else if (typeof current === 'number') (merged as unknown as Record<string, unknown>)[row.key] = Number(row.value);
    }
  }
  settingsCache = { value: merged, at: Date.now() };
  return merged;
}

export function invalidateSettingsCache(): void {
  settingsCache = null;
}

export const notificationBus = new (class {
  private listeners = new Set<(userId: string, payload: unknown) => void>();
  subscribe(fn: (userId: string, payload: unknown) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  publish(userId: string, payload: unknown): void {
    for (const fn of this.listeners) fn(userId, payload);
  }
})();

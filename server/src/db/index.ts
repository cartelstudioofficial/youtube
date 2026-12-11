import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { config } from '../config.js';

export type QueryParams = unknown[];
export interface Queryable {
  query<T = any>(text: string, params?: QueryParams): Promise<{ rows: T[] }>;
  /** Runs a multi-statement SQL script (migrations only). */
  exec(text: string): Promise<void>;
}

let impl: Queryable;
let pglite: PGlite | null = null;
let pgPool: pg.Pool | null = null;
let initialized: Promise<void> | null = null;

function convertParams(params: unknown[] = []): unknown[] {
  return params.map((p) => (p === undefined ? null : p));
}

async function createImpl(): Promise<Queryable> {
  if (config.databaseUrl) {
    pgPool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });
    return {
      async query<T>(text: string, params: QueryParams = []) {
        const res = await pgPool!.query(text, convertParams(params));
        return { rows: res.rows as T[] };
      },
      async exec(text: string) {
        await pgPool!.query(text);
      },
    };
  }
  await fs.mkdir(config.databaseDir, { recursive: true });
  pglite = new PGlite(config.databaseDir);
  await pglite.waitReady;
  return {
    async query<T>(text: string, params: QueryParams = []) {
      const res = await pglite!.query<T>(text, convertParams(params));
      return { rows: res.rows as T[] };
    },
    async exec(text: string) {
      await pglite!.exec(text);
    },
  };
}

export async function getDb(): Promise<Queryable> {
  if (!impl) impl = await createImpl();
  if (!initialized) initialized = migrate();
  await initialized;
  return impl;
}

async function migrate(): Promise<void> {
  const db = impl!;
  await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);
  const dirs = [path.resolve(process.cwd(), 'src/db/migrations')];
  // When running compiled output, migrations are copied next to dist by the build script.
  const distDir = path.resolve(process.cwd(), 'dist/db/migrations');
  if (await exists(distDir)) dirs.push(distDir);
  let files: string[] = [];
  for (const dir of dirs) {
    try {
      const entries = await fs.readdir(dir);
      files = entries.filter((f) => f.endsWith('.sql')).sort();
      if (files.length) break;
    } catch {
      /* try next location */
    }
  }
  if (!files.length) throw new Error('No database migrations found');
  const dir = (await exists(dirs[0]!)) ? dirs[0]! : dirs[1]!;
  const applied = new Set(
    (await db.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name),
  );
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await fs.readFile(path.join(dir, file), 'utf8');
    await db.exec('BEGIN');
    try {
      await db.exec(sql);
      await db.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      await db.exec('COMMIT');
    } catch (error) {
      await db.exec('ROLLBACK');
      throw error;
    }
  }
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

// Transactions are serialized. The embedded database has a single connection, and
// serializing writes also keeps publishing atomic for the external pg driver.
let txQueue: Promise<unknown> = Promise.resolve();

export function withTransaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
  const run = async (): Promise<T> => {
    if (pgPool) {
      const client = await pgPool.connect();
      try {
        await client.query('BEGIN');
        const tx: Queryable = {
          async query<R = any>(text: string, params: QueryParams = []) {
            const res = await client.query(text, convertParams(params));
            return { rows: res.rows as R[] };
          },
          async exec(text: string) {
            await client.query(text);
          },
        };
        const result = await fn(tx);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch {
          /* connection may already be broken */
        }
        throw error;
      } finally {
        client.release();
      }
    }
    const db = impl!;
    await db.query('BEGIN');
    try {
      const result = await fn(db);
      await db.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await db.query('ROLLBACK');
      } catch {
        /* connection may already be broken */
      }
      throw error;
    }
  };
  const next = txQueue.then(run, run);
  txQueue = next.catch(() => undefined);
  return next;
}

export async function closeDb(): Promise<void> {
  if (pglite) await pglite.close();
  if (pgPool) await pgPool.end();
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function hmac(value: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(value).digest('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { allowedOrigins } from './lib/origins.js';
import { getDb } from './db/index.js';
import { dirs } from './lib/storage.js';
import { verifyGamePreviewToken, verifyPreviewToken } from './lib/preview.js';
import { catalogueEvents } from './lib/events.js';

const app = express();
app.disable('x-powered-by');
app.use(cookieParser());

const publishedCache = new Map<string, { valid: boolean; at: number }>();
catalogueEvents.subscribe(() => publishedCache.clear());

const EXT_MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.unityweb': 'application/octet-stream',
  '.data': 'application/octet-stream',
  '.mem': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
};

function defaultFrameAncestors(): string {
  // Development also embeds games on LAN addresses (phones), so every explicitly
  // allowed frontend origin may frame the content. Production stays on PUBLIC_ORIGIN.
  return config.isProduction ? config.publicOrigin : allowedOrigins.join(' ');
}

function gameCsp(frameAncestors = defaultFrameAncestors()): string {
  // The Cartel War build talks to the Cartel Play API + WebSocket relay on the
  // public origin (cookies are not shared, it uses a short-lived bearer token).
  const platformOrigins = config.isProduction ? [config.publicOrigin] : allowedOrigins;
  const connect = new Set<string>([
    "'self'",
    'blob:',
    'https://*.googleapis.com',
    'https://*.firebaseio.com',
    'wss://*.firebaseio.com',
    'https://*.firebaseapp.com',
  ]);
  for (const origin of platformOrigins) {
    try {
      const url = new URL(origin);
      connect.add(url.origin);
      connect.add(`${url.protocol === 'https:' ? 'wss:' : 'ws:'}//${url.host}`);
    } catch {
      /* ignore malformed origin */
    }
  }
  return [
    `default-src 'self' data: blob:`,
    `script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data:`,
    `style-src 'self' 'unsafe-inline' data:`,
    `img-src 'self' data: blob:`,
    `media-src 'self' data: blob:`,
    `font-src 'self' data:`,
    `connect-src ${Array.from(connect).join(' ')}`,
    `worker-src 'self' blob:`,
    `frame-src 'self'`,
    `frame-ancestors ${frameAncestors}`,
    `object-src 'none'`,
    `base-uri 'none'`,
    `form-action 'none'`,
  ].join('; ');
}

function contentHeaders(res: express.Response, opts: { preview?: boolean; frameAncestors?: string } = {}): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Content-Security-Policy', gameCsp(opts.frameAncestors));
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (opts.preview) {
    res.setHeader('Cache-Control', 'no-store');
  }
}

async function isPublishedVersion(gameId: string, version: string): Promise<boolean> {
  const key = `${gameId}/${version}`;
  const cached = publishedCache.get(key);
  if (cached && Date.now() - cached.at < 30_000) return cached.valid;
  const db = await getDb();
  const rows = await db.query(
    `SELECT 1 FROM game_versions v JOIN games g ON g.id = v.game_id
      WHERE v.game_id = $1 AND v.storage_key = $2 AND g.status = 'PUBLISHED'`,
    [gameId, key],
  );
  const valid = rows.rows.length > 0;
  publishedCache.set(key, { valid, at: Date.now() });
  return valid;
}

function safeRelative(relative: string): string | null {
  const decoded = relative.replace(/\\/g, '/');
  if (!decoded || decoded.includes('\u0000')) return null;
  if (decoded.split('/').some((segment) => segment === '..' || segment === '' || segment.startsWith('.'))) return null;
  return decoded;
}

const gzipAsync = promisify(zlib.gzip);
const brotliAsync = promisify(zlib.brotliCompress);
const COMPRESSIBLE_EXT = new Set(['.html', '.htm', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.glb', '.gltf', '.wav']);
const compressedCache = new Map<string, { mtimeMs: number; size: number; gz?: Buffer; br?: Buffer }>();

/** Serves a compressible body with br/gzip when the client accepts it. Cuts game JS by 4-7x on slow links. */
async function sendCompressed(
  req: express.Request,
  res: express.Response,
  body: Buffer,
  opts: { cacheKey?: string; mtimeMs?: number; size?: number } = {},
): Promise<void> {
  const accept = String(req.headers['accept-encoding'] ?? '').toLowerCase();
  const wantsBr = /\bbr\b/.test(accept);
  const wantsGz = !wantsBr && /\bgzip\b/.test(accept);
  res.setHeader('Vary', 'Accept-Encoding');
  if (!wantsBr && !wantsGz) {
    res.send(body);
    return;
  }
  let entry: { mtimeMs: number; size: number; gz?: Buffer; br?: Buffer } | null = null;
  if (opts.cacheKey) {
    const cached = compressedCache.get(opts.cacheKey);
    if (cached && cached.mtimeMs === opts.mtimeMs && cached.size === opts.size) entry = cached;
    if (!entry) {
      entry = { mtimeMs: opts.mtimeMs ?? 0, size: opts.size ?? body.length };
      compressedCache.set(opts.cacheKey, entry);
      if (compressedCache.size > 300) {
        const firstKey = compressedCache.keys().next().value;
        if (firstKey) compressedCache.delete(firstKey);
      }
    }
  }
  if (wantsBr) {
    if (entry) {
      entry.br ??= await brotliAsync(body, {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: 6,
          [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length,
        },
      });
      res.setHeader('Content-Encoding', 'br');
      res.send(entry.br);
    } else {
      res.setHeader('Content-Encoding', 'br');
      res.send(await brotliAsync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 } }));
    }
    return;
  }
  if (entry) {
    entry.gz ??= await gzipAsync(body, { level: 7 });
    res.setHeader('Content-Encoding', 'gzip');
    res.send(entry.gz);
  } else {
    res.setHeader('Content-Encoding', 'gzip');
    res.send(await gzipAsync(body, { level: 7 }));
  }
}

/**
 * Serves a pre-compressed `.br` / `.gz` sidecar when one was written at build
 * time (see scripts/precompress-game-assets.mjs), so the first player after a
 * deploy does not wait for on-the-fly compression on a small CPU.
 */
async function sendPrecompressed(
  req: express.Request,
  res: express.Response,
  abs: string,
  sourceMtimeMs: number,
): Promise<boolean> {
  const accept = String(req.headers['accept-encoding'] ?? '').toLowerCase();
  const wantsBr = /\bbr\b/.test(accept);
  const wantsGz = /\bgzip\b/.test(accept);
  if (!wantsBr && !wantsGz) return false;
  const candidates: Array<{ encoding: string; file: string }> = [];
  if (wantsBr) candidates.push({ encoding: 'br', file: `${abs}.br` });
  if (wantsGz || wantsBr) candidates.push({ encoding: 'gzip', file: `${abs}.gz` });
  for (const candidate of candidates) {
    try {
      const stat = await fs.stat(candidate.file);
      if (!stat.isFile() || stat.size === 0) continue;
      // Ignore stale sidecars from an older build of the same game file.
      if (sourceMtimeMs > stat.mtimeMs + 1000) continue;
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Encoding', candidate.encoding);
      res.sendFile(candidate.file);
      return true;
    } catch {
      /* try the next candidate / fall back to on-the-fly compression */
    }
  }
  return false;
}

const BRIDGE_TAG = '<script src="/__cartel/bridge.js?v=20261225a"></script>';
const SDK_TAG = '<script src="/sdk/cartel-play-sdk.js"></script>';
const BOOT_TAG = '<script src="/__cartel/boot.js?v=20261220b"></script>';

function injectPlatformScripts(html: string): string {
  const tags: string[] = [];
  if (!/cartel-play-sdk\.js/i.test(html)) tags.push(SDK_TAG);
  if (!/cartel-play-bridge\.js|__cartel\/bridge\.js/i.test(html)) tags.push(BRIDGE_TAG);
  if (!/__cartel\/boot\.js/i.test(html)) tags.push(BOOT_TAG);
  if (!tags.length) return html;
  const block = tags.join('\n');
  if (/<\/body>/i.test(html)) return html.replace(/<\/body>/i, `${block}\n</body>`);
  return `${html}\n${block}`;
}

async function serveFromRoot(
  req: express.Request,
  res: express.Response,
  root: string,
  relative: string,
  opts: { preview?: boolean; htmlHeaders?: boolean } = {},
): Promise<void> {
  const rel = safeRelative(relative);
  if (!rel) {
    res.status(404).type('text/plain').send('Not found');
    return;
  }
  const abs = path.resolve(root, rel);
  if (abs !== path.resolve(root) && !abs.startsWith(path.resolve(root) + path.sep)) {
    res.status(404).type('text/plain').send('Not found');
    return;
  }
  let stat;
  try {
    stat = await fs.stat(abs);
  } catch {
    res.status(404).type('text/plain').send('Not found');
    return;
  }
  if (!stat.isFile()) {
    res.status(404).type('text/plain').send('Not found');
    return;
  }
  contentHeaders(res, { preview: opts.preview });
  const ext = path.extname(abs).toLowerCase();
  res.setHeader('Content-Type', EXT_MIME[ext] ?? 'application/octet-stream');
  res.setHeader('Content-Disposition', 'inline');
  if (opts.preview || ext === '.html' || ext === '.htm') {
    res.setHeader('Cache-Control', 'no-store');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
  if (ext === '.html' || ext === '.htm') {
    const html = await fs.readFile(abs, 'utf8');
    const body = Buffer.from(injectPlatformScripts(html), 'utf8');
    if (COMPRESSIBLE_EXT.has(ext)) {
      await sendCompressed(req, res, body);
    } else {
      res.send(body);
    }
    return;
  }
  if (COMPRESSIBLE_EXT.has(ext)) {
    if (await sendPrecompressed(req, res, abs, stat.mtimeMs)) return;
    const body = await fs.readFile(abs);
    await sendCompressed(req, res, body, { cacheKey: abs, mtimeMs: stat.mtimeMs, size: stat.size });
    return;
  }
  res.sendFile(abs);
}

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'cartel-play-game-content', origin: config.gameOrigin });
});

app.get(['/assets/:key', '/media/:key'], async (req, res, next) => {
  try {
    const key = req.params.key;
    if (!/^[a-zA-Z0-9._-]+\.(png|jpg|jpeg|gif|webp|svg)$/.test(key)) {
      res.status(404).type('text/plain').send('Not found');
      return;
    }
    const abs = path.join(dirs.assets, key);
    try {
      const stat = await fs.stat(abs);
      if (!stat.isFile()) throw new Error('missing');
    } catch {
      res.status(404).type('text/plain').send('Not found');
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    res.setHeader('Content-Disposition', 'inline');
    res.sendFile(abs);
  } catch (error) {
    next(error);
  }
});

// Published game build. Access is granted only while the game is published.
app.get('/g/:gameId/:version/*', async (req, res, next) => {
  try {
    const { gameId, version } = req.params;
    if (!(await isPublishedVersion(gameId!, version!))) {
      res.status(404).type('text/plain').send('Game not found');
      return;
    }
    const relative = (req.params as any)[0] as string;
    const root = path.join(dirs.games, gameId!, version!);
    await serveFromRoot(req, res, root, relative);
  } catch (error) {
    next(error);
  }
});

// Entry-point convenience redirect.
app.get('/g/:gameId/:version', async (req, res, next) => {
  try {
    const { gameId, version } = req.params;
    if (!(await isPublishedVersion(gameId!, version!))) {
      res.status(404).type('text/plain').send('Game not found');
      return;
    }
    const db = await getDb();
    const rows = await db.query<{ entry_file: string }>(
      'SELECT entry_file FROM game_versions WHERE game_id = $1 AND storage_key = $2',
      [gameId, `${gameId}/${version}`],
    );
    const entry = rows.rows[0]?.entry_file;
    if (!entry) {
      res.status(404).type('text/plain').send('Game not found');
      return;
    }
    res.redirect(302, `/g/${encodeURIComponent(gameId!)}/${encodeURIComponent(version!)}/${entry.split('/').map(encodeURIComponent).join('/')}`);
  } catch (error) {
    next(error);
  }
});

// Preview handshake: a signed, short-lived token becomes a path-scoped cookie on the
// isolated game origin, so relative subresource requests can be authorized too.
app.get('/preview/enter', async (req, res) => {
  const token = typeof req.query.token === 'string' ? req.query.token : '';
  const verified = verifyPreviewToken(token);
  if (!verified) {
    res.status(403).type('text/plain').send('Preview link is invalid or has expired.');
    return;
  }
  res.cookie('cp_preview', token, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax',
    path: `/preview/${verified.submissionId}`,
    maxAge: Math.max(60_000, verified.exp - Date.now()),
  });
  const db = await getDb();
  const rows = await db.query<{ package_entry: string }>('SELECT package_entry FROM game_submissions WHERE id = $1', [
    verified.submissionId,
  ]);
  const entry = rows.rows[0]?.package_entry;
  if (!entry) {
    res.status(404).type('text/plain').send('Submission not found.');
    return;
  }
  res.redirect(
    302,
    `/preview/${encodeURIComponent(verified.submissionId)}/${entry.split('/').map(encodeURIComponent).join('/')}`,
  );
});

app.get('/preview/:submissionId/*', async (req, res, next) => {
  try {
    const { submissionId } = req.params;
    const token = req.cookies?.cp_preview as string | undefined;
    const verified = token ? verifyPreviewToken(token) : null;
    if (!verified || verified.submissionId !== submissionId) {
      res.status(403).type('text/plain').send('Preview access is invalid or has expired.');
      return;
    }
    const relative = (req.params as any)[0] as string;
    await serveFromRoot(req, res, path.join(dirs.submissions, submissionId!), relative, { preview: true });
  } catch (error) {
    next(error);
  }
});

// Admin preview for an unpublished official build. Same signed handshake, separate scope.
app.get('/preview-game/enter', async (req, res) => {
  const token = typeof req.query.token === 'string' ? req.query.token : '';
  const verified = verifyGamePreviewToken(token);
  if (!verified) {
    res.status(403).type('text/plain').send('Preview link is invalid or has expired.');
    return;
  }
  res.cookie('cp_game_preview', token, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax',
    path: `/preview-game/${verified.gameId}`,
    maxAge: Math.max(60_000, verified.exp - Date.now()),
  });
  res.redirect(
    302,
    `/preview-game/${encodeURIComponent(verified.gameId)}/${verified.entryFile.split('/').map(encodeURIComponent).join('/')}`,
  );
});

app.get('/preview-game/:gameId/*', async (req, res, next) => {
  try {
    const { gameId } = req.params;
    const token = req.cookies?.cp_game_preview as string | undefined;
    const verified = token ? verifyGamePreviewToken(token) : null;
    if (!verified || verified.gameId !== gameId) {
      res.status(403).type('text/plain').send('Preview access is invalid or has expired.');
      return;
    }
    const relative = (req.params as any)[0] as string;
    const version = verified.versionKey.split('/').pop() || '1';
    const root = path.join(dirs.games, gameId!, version);
    await serveFromRoot(req, res, root, relative, { preview: true });
  } catch (error) {
    next(error);
  }
});

// Optional custom controller build supplied by the developer and published with the game.
app.get('/ctrl/:gameId/*', async (req, res, next) => {
  try {
    const { gameId } = req.params;
    const db = await getDb();
    const rows = await db.query(
      `SELECT 1 FROM controller_configs cc JOIN games g ON g.id = cc.game_id
        WHERE cc.game_id = $1 AND cc.custom_controller_key IS NOT NULL AND g.status = 'PUBLISHED'`,
      [gameId],
    );
    if (!rows.rows[0]) {
      res.status(404).type('text/plain').send('Controller not found');
      return;
    }
    const relative = (req.params as any)[0] as string;
    await serveFromRoot(req, res, path.join(dirs.controllers, gameId!), relative);
  } catch (error) {
    next(error);
  }
});

app.get('/sdk/cartel-play-sdk.js', async (_req, res, next) => {
  try {
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.sendFile(path.join(process.cwd(), 'sdk', 'cartel-play-sdk.js'));
  } catch (error) {
    next(error);
  }
});

app.get('/sdk/cartel-controller-sdk.js', async (_req, res, next) => {
  try {
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.sendFile(path.join(process.cwd(), 'sdk', 'cartel-controller-sdk.js'));
  } catch (error) {
    next(error);
  }
});

// Injected into every served HTML build. Converts platform touch/phone input into
// keyboard and pointer events on the isolated game origin.
app.get('/__cartel/bridge.js', async (_req, res, next) => {
  try {
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.sendFile(path.join(process.cwd(), 'sdk', 'cartel-play-bridge.js'));
  } catch (error) {
    next(error);
  }
});

// Branded loading plate + game sign-in skip, injected with the bridge.
app.get('/__cartel/boot.js', async (_req, res, next) => {
  try {
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(process.cwd(), 'sdk', 'cartel-play-boot.js'));
  } catch (error) {
    next(error);
  }
});

app.use((_req, res) => {
  res.status(404).type('text/plain').send('Not found');
});

app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[game-content]', error?.message ?? error);
  if (!res.headersSent) res.status(500).type('text/plain').send('Game content error');
});

export const gameContentApp = app;

export async function startGameContentServer(): Promise<import('node:http').Server> {
  return new Promise((resolve) => {
    const server = app.listen(config.gamePort, () => {
      console.log(`[cartel-play] game content origin on ${config.gameOrigin}`);
      resolve(server);
    });
    server.on('error', (error) => {
      console.error('[game-content] failed to start', error);
      process.exit(1);
    });
  });
}


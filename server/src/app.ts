import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { ZodError } from 'zod';
import { config } from './config.js';
import { ApiError } from './lib/http.js';
import { authMiddleware, csrfCheck, originCheck } from './lib/auth.js';
import { isAllowedOrigin, normaliseOrigin } from './lib/origins.js';
import authRoutes from './routes/auth.js';
import publicRoutes from './routes/public.js';
import developerRoutes from './routes/developer.js';
import adminRoutes from './routes/admin.js';
import cartelWarRoutes from './routes/cartel-war.js';

export function createApiApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    next();
  });

  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));
  app.use(cookieParser());

  // Cross-origin access for explicitly allowed origins only (LAN phones, tunnels).
  // No wildcard: the reflected value always comes from the ALLOWED_ORIGINS allowlist.
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (origin && isAllowedOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', normaliseOrigin(origin) ?? origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-CSRF-Token, Accept');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      if (origin && !isAllowedOrigin(origin)) {
        res.status(403).json({ error: 'Request origin is not allowed.', code: 'bad_origin' });
        return;
      }
      res.status(204).end();
      return;
    }
    next();
  });

  const startedAt = Date.now();
  app.use((req, res, next) => {
    if (req.path.startsWith('/api') && req.method !== 'OPTIONS') {
      const start = process.hrtime.bigint();
      res.on('finish', () => {
        if (res.statusCode >= 500) {
          const ms = Number(process.hrtime.bigint() - start) / 1e6;
          console.warn(`[api] ${req.method} ${req.originalUrl} -> ${res.statusCode} ${ms.toFixed(1)}ms`);
        }
      });
    }
    next();
  });

  app.use(authMiddleware);
  app.use(originCheck);
  app.use(csrfCheck);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'cartel-play-api', uptime: Math.round((Date.now() - startedAt) / 1000) });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/developer', developerRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/cw', cartelWarRoutes);
  app.use('/api', publicRoutes);

  // Single-origin deployments (hosts that expose one public port, e.g. Render):
  // serve the game content paths through the API origin by proxying to the
  // internal game content server. When GAME_ORIGIN is the API origin the game
  // iframe loads from the same public URL, so no second port is needed.
  const gameContentPrefixes = ['/g/', '/sdk/', '/__cartel/', '/assets/', '/ctrl/', '/preview/', '/preview-game/'];
  app.use((req, res, next) => {
    if (config.gamePort === config.port) return next();
    if (!gameContentPrefixes.some((prefix) => req.path.startsWith(prefix))) return next();
    const proxyReq = http.request(
      {
        host: '127.0.0.1',
        port: config.gamePort,
        path: req.originalUrl,
        method: req.method,
        headers: { ...req.headers, host: `127.0.0.1:${config.gamePort}` },
      },
      (proxyRes) => {
        // The game is embedded in an iframe; the API's frame-deny header must
        // not leak onto game content responses.
        res.removeHeader('X-Frame-Options');
        res.statusCode = proxyRes.statusCode ?? 502;
        for (const [key, value] of Object.entries(proxyRes.headers)) {
          if (value !== undefined) res.setHeader(key, value as string | string[]);
        }
        proxyRes.pipe(res);
      },
    );
    proxyReq.on('error', () => next());
    req.pipe(proxyReq);
  });

  // Serve the built SPA when it exists (production and local preview).
  const webDist = path.resolve(process.cwd(), '../web/dist');
  if (fs.existsSync(path.join(webDist, 'index.html'))) {
    const gameOrigin = config.gameOrigin;
    const csp = [
      `default-src 'self'`,
      `script-src 'self' https://www.googletagmanager.com https://apis.google.com`,
      `style-src 'self' 'unsafe-inline'`,
      `img-src 'self' data: blob: ${gameOrigin} https://www.google-analytics.com https://www.googletagmanager.com`,
      `media-src 'self' ${gameOrigin} blob: data:`,
      `font-src 'self' data:`,
      `connect-src 'self' https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://firebaseinstallations.googleapis.com https://firebase.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://apis.google.com`,
      `frame-src ${gameOrigin} https://*.firebaseapp.com https://apis.google.com`,
      `worker-src 'self' blob:`,
      `object-src 'none'`,
      `base-uri 'self'`,
      `frame-ancestors 'self'`,
    ].join('; ');
    app.use(
      express.static(webDist, {
        index: false,
        setHeaders: (res, filePath) => {
          const immutable = /\/assets\/.+\.(js|css|woff2?|png|jpg|svg|webp)$/.test(filePath);
          res.setHeader('Cache-Control', immutable ? 'public, max-age=31536000, immutable' : 'no-cache');
          if (filePath.endsWith('.html')) res.setHeader('Content-Security-Policy', csp);
        },
      }),
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path === '/ws') return next();
      res.setHeader('Content-Security-Policy', csp);
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  app.use((error: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (res.headersSent) return;
    if (error instanceof ApiError) {
      res.status(error.status).json({ error: error.message, code: error.code, details: error.details });
      return;
    }
    if (error instanceof ZodError) {
      res.status(422).json({ error: 'Validation failed.', details: error.flatten() });
      return;
    }
    if (error instanceof multer.MulterError) {
      const message =
        error.code === 'LIMIT_FILE_SIZE'
          ? 'One of the uploaded files is larger than the allowed size.'
          : error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE'
            ? 'Too many files, or an unexpected file field, in the upload.'
            : 'The upload could not be processed.';
      res.status(413).json({ error: message, code: error.code });
      return;
    }
    if (error instanceof SyntaxError && 'body' in error) {
      res.status(400).json({ error: 'Request body is not valid JSON.' });
      return;
    }
    console.error('[api] unhandled error', error);
    res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
  });

  return app;
}

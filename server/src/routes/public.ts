import { Router } from 'express';
import { z } from 'zod';
import QRCode from 'qrcode';
import { config } from '../config.js';
import { getDb } from '../db/index.js';
import { ApiError, asyncHandler, cleanText, getSettings, parseBody, rateLimit } from '../lib/http.js';
import { getCategoriesWithCounts, getGameBySlug, getHomeSections, listGames, recordPlaySession } from '../services/catalogue.js';
import { createRoom, endRoomByCode, getRoomInfo, joinRoom } from '../lib/rooms.js';
import { gameOriginFor, publicOriginFor } from '../lib/origins.js';
import { createConsoleSession, endConsoleByCode, getConsoleInfo, joinConsole, consoleStats } from '../lib/console.js';
import { onlineStats } from '../lib/realtime.js';
import { notifyAdmins, pushNotification } from '../services/notifications.js';

const router = Router();

router.get('/health', asyncHandler(async (_req, res) => {
  const db = await getDb();
  await db.query('SELECT 1');
  res.json({ ok: true, service: 'cartel-play', time: new Date().toISOString() });
}));

// Live player count for the header badge and the console hub.
router.get('/presence', asyncHandler(async (_req, res) => {
  res.json({ ...onlineStats(), consoles: consoleStats(), at: new Date().toISOString() });
}));

router.get('/config', asyncHandler(async (_req, res) => {
  const settings = await getSettings();
  res.json({
    publicOrigin: config.publicOrigin,
    gameOrigin: config.gameOrigin,
    wsPath: '/ws',
    maxUploadMb: Math.min(80, settings.max_upload_mb),
    submissionsEnabled: settings.submissions_enabled,
    sdkUrl: `${config.gameOrigin}/sdk/cartel-play-sdk.js`,
    roomTtlMinutes: settings.room_ttl_minutes,
  });
}));

router.get('/home', asyncHandler(async (_req, res) => {
  const [sections, categories] = await Promise.all([getHomeSections(), getCategoriesWithCounts()]);
  res.json({ ...sections, categories });
}));

router.get('/games', asyncHandler(async (req, res) => {
  const q = typeof req.query.q === 'string' ? cleanText(req.query.q, 100) : '';
  const category = typeof req.query.category === 'string' ? cleanText(req.query.category, 50) : '';
  const mode = typeof req.query.mode === 'string' ? cleanText(req.query.mode, 30) : '';
  const device = typeof req.query.device === 'string' ? cleanText(req.query.device, 20) : '';
  const sort = typeof req.query.sort === 'string' ? cleanText(req.query.sort, 20) : '';
  const result = await listGames({
    q,
    category,
    mode,
    device,
    sort,
    page: Number(req.query.page ?? 1) || 1,
    limit: Number(req.query.limit ?? 24) || 24,
  });
  res.json(result);
}));

router.get('/games/:slug', asyncHandler(async (req, res) => {
  const game = await getGameBySlug(req.params.slug);
  if (!game) throw new ApiError(404, 'Game not found.', 'not_found');
  res.json({ game });
}));

router.post('/games/:slug/play-sessions', rateLimit({ windowMs: 60_000, max: 60, name: 'play' }), asyncHandler(async (req, res) => {
  const body = parseBody(z.object({ mode: z.enum(['SOLO', 'LOCAL_MULTIPLAYER', 'BIG_SCREEN']).optional() }), req.body);
  const game = await getGameBySlug(req.params.slug);
  if (!game) throw new ApiError(404, 'Game not found.', 'not_found');
  const mode = body.mode ?? 'SOLO';
  if (!game.playModes.includes(mode)) throw new ApiError(400, 'This play mode is not supported by the game.', 'mode_unsupported');
  const result = await recordPlaySession(game.slug, req.auth?.user.id ?? null, mode, gameOriginFor(req));
  if (!result) throw new ApiError(503, 'This game build is not available right now.', 'build_unavailable');
  res.status(201).json({ playSessionId: result.id, playUrl: result.playUrl, aspectRatio: result.aspectRatio });
}));

router.post('/games/:slug/report', rateLimit({ windowMs: 60 * 60_000, max: 5, name: 'report' }), asyncHandler(async (req, res) => {
  const body = parseBody(
    z.object({
      reason: z.enum(['BROKEN', 'INAPPROPRIATE', 'COPYRIGHT', 'MISLEADING', 'OTHER']),
      details: z.string().trim().max(1000).optional(),
      email: z.string().trim().email().max(200).optional().or(z.literal('')),
    }),
    req.body,
  );
  const game = await getGameBySlug(req.params.slug);
  if (!game) throw new ApiError(404, 'Game not found.', 'not_found');
  const db = await getDb();
  const inserted = await db.query<{ id: string }>(
    `INSERT INTO game_reports (game_id, reporter_user_id, reporter_email, reason, details)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [game.id, req.auth?.user.id ?? null, body.email || null, body.reason, body.details ?? ''],
  );
  const notifications = await notifyAdmins(
    db,
    'GAME_REPORT',
    'New game report',
    `${game.name}: ${body.reason.toLowerCase().replace('_', ' ')}`,
    { reportId: inserted.rows[0]!.id, gameId: game.id, slug: game.slug },
  );
  for (const n of notifications) pushNotification(n);
  res.status(201).json({ ok: true, reportId: inserted.rows[0]!.id });
}));

// ---------------------------------------------------------------------------
// Big Screen rooms
// ---------------------------------------------------------------------------

router.post('/rooms', rateLimit({ windowMs: 60_000, max: 20, name: 'room-create' }), asyncHandler(async (req, res) => {
  const body = parseBody(z.object({ slug: z.string().trim().min(1).max(100) }), req.body);
  const settings = await getSettings();
  const room = await createRoom(body.slug, settings.room_ttl_minutes, gameOriginFor(req));
  const joinUrl = `${publicOriginFor(req)}/controller/${room.code}`;
  const qrSvg = await QRCode.toString(joinUrl, {
    type: 'svg',
    margin: 1,
    width: 320,
    errorCorrectionLevel: 'M',
    color: { dark: '#17151D', light: '#F6F3FA' },
  });
  res.status(201).json({ ...room, joinUrl, qrSvg });
}));

router.get('/rooms/:code', asyncHandler(async (req, res) => {
  const room = await getRoomInfo(req.params.code.toUpperCase());
  if (!room) throw new ApiError(404, 'That room code is invalid or has expired.', 'room_not_found');
  res.json({ room });
}));

router.post('/rooms/:code/join', rateLimit({ windowMs: 60_000, max: 40, name: 'room-join' }), asyncHandler(async (req, res) => {
  const body = parseBody(
    z.object({ nickname: z.string().trim().min(1, 'Enter your name.').max(18) }),
    req.body,
  );
  const joined = await joinRoom(req.params.code, body.nickname);
  res.status(201).json(joined);
}));

router.post('/rooms/:code/end', asyncHandler(async (req, res) => {
  const body = parseBody(z.object({ hostToken: z.string().min(10).max(200) }), req.body);
  await endRoomByCode(req.params.code, body.hostToken);
  res.json({ ok: true });
}));

// ---------------------------------------------------------------------------
// Console sessions: the storefront becomes the console, phones become remotes.
// ---------------------------------------------------------------------------

router.post('/console-sessions', rateLimit({ windowMs: 60_000, max: 20, name: 'console-create' }), asyncHandler(async (req, res) => {
  const settings = await getSettings();
  const session = await createConsoleSession(Math.min(settings.room_ttl_minutes, 240));
  const joinUrl = `${publicOriginFor(req)}/remote/${session.code}`;
  const qrSvg = await QRCode.toString(joinUrl, {
    type: 'svg',
    margin: 1,
    width: 320,
    errorCorrectionLevel: 'M',
    color: { dark: '#17151D', light: '#F6F3FA' },
  });
  res.status(201).json({ ...session, joinUrl, qrSvg });
}));

router.get('/console-sessions/:code', asyncHandler(async (req, res) => {
  const session = await getConsoleInfo(req.params.code.toUpperCase());
  if (!session) throw new ApiError(404, 'That console code is invalid or has expired.', 'console_not_found');
  res.json({ session });
}));

router.post('/console-sessions/:code/join', rateLimit({ windowMs: 60_000, max: 40, name: 'console-join' }), asyncHandler(async (req, res) => {
  const body = parseBody(
    z.object({ nickname: z.string().trim().min(1, 'Enter your name.').max(18) }),
    req.body,
  );
  const joined = await joinConsole(req.params.code, body.nickname);
  res.status(201).json(joined);
}));

router.post('/console-sessions/:code/end', asyncHandler(async (req, res) => {
  const body = parseBody(z.object({ hostToken: z.string().min(10).max(200) }), req.body);
  await endConsoleByCode(req.params.code, body.hostToken);
  res.json({ ok: true });
}));

export default router;

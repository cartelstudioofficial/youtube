import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { verifyCartelWarToken, signCartelWarToken } from '../lib/cartel-war-token.js';
import { ApiError, asyncHandler, cleanText, parseBody } from '../lib/http.js';

const router = Router();

const PROFILE_KEYS = [
  'uid',
  'playerId',
  'callsign',
  'avatar',
  'characterId',
  'favoriteMap',
  'level',
  'xp',
  'coins',
  'careerKills',
  'careerDeaths',
  'careerAssists',
  'careerWins',
  'careerLosses',
  'matchesPlayed',
  'primaryWeapon',
  'ownedItems',
  'equippedWeaponSkin',
  'equippedWeaponSkins',
  'equippedCharacterSkin',
  'equippedAccessory',
  'equippedMapTheme',
  'spinHistory',
  'recentRewards',
  'dailyMissionDate',
  'dailyMapsPlayed',
  'dailyMissions',
] as const;

const PLAYER_ID_RE = /^CW-\d{5,6}$/;
const ROOM_CODE_RE = /^[A-Z0-9]{4,12}$/;

interface CwAuth {
  uid: string;
  displayName: string;
}

function cwUser(req: Request): CwAuth {
  const auth = (req as Request & { cwAuth?: CwAuth }).cwAuth;
  if (!auth) throw new ApiError(401, 'Sign in to Cartel Play to play online.', 'unauthenticated');
  return auth;
}

const tokenAuth = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const header = req.get('authorization') ?? '';
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  const identity = token ? await verifyCartelWarToken(token) : null;
  if (!identity) throw new ApiError(401, 'Your Cartel Play game session has expired. Reopen the game from Cartel Play.', 'invalid_game_token');
  const db = await getDb();
  const userRows = await db.query<{ id: string; display_name: string; status: string }>(
    'SELECT id, display_name, status FROM users WHERE id = $1',
    [identity.uid],
  );
  const user = userRows.rows[0];
  if (!user || user.status !== 'ACTIVE') throw new ApiError(401, 'Sign in to Cartel Play to play online.', 'unauthenticated');
  (req as Request & { cwAuth?: CwAuth }).cwAuth = {
    uid: user.id,
    displayName: user.display_name || identity.displayName || 'OPERATOR',
  };
  next();
});

function jsonData(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      /* ignore */
    }
  }
  return {};
}

function cleanCallsign(name: string): string {
  const cleaned = cleanText(name, 40).replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 16).toUpperCase();
  return cleaned.length >= 2 ? cleaned : 'OPERATOR';
}

function randomPlayerId(): string {
  return `CW-${crypto.randomInt(10000, 100000)}`;
}

async function ensureProfile(userId: string, displayName: string): Promise<{ playerId: string; data: Record<string, unknown> }> {
  const db = await getDb();
  const existing = await db.query<{ player_id: string; data: unknown }>(
    'SELECT player_id, data FROM cw_profiles WHERE user_id = $1',
    [userId],
  );
  if (existing.rows[0]) {
    const data = jsonData(existing.rows[0].data);
    // The Cartel Play display name is the initial callsign; keep any later in-game name.
    if (!data.callsign) data.callsign = cleanCallsign(displayName);
    return { playerId: existing.rows[0].player_id, data };
  }

  let playerId = randomPlayerId();
  for (let attempt = 0; attempt < 25; attempt++) {
    const taken = await db.query('SELECT 1 FROM cw_profiles WHERE player_id = $1', [playerId]);
    if (!taken.rows.length) break;
    playerId = randomPlayerId();
  }
  const callsign = cleanCallsign(displayName);
  const fresh = {
    uid: userId,
    playerId,
    callsign,
    avatar: 'OP',
    characterId: 'char_vanguard',
    favoriteMap: 'modern_city',
    level: 1,
    xp: 0,
    coins: 0,
    careerKills: 0,
    careerDeaths: 0,
    careerAssists: 0,
    careerWins: 0,
    careerLosses: 0,
    matchesPlayed: 0,
    primaryWeapon: 'ar',
    ownedItems: [],
    equippedWeaponSkin: 'default',
    equippedWeaponSkins: {},
    equippedCharacterSkin: 'default',
    equippedAccessory: 'none',
    equippedMapTheme: 'default',
    spinHistory: [],
    recentRewards: [],
    dailyMissionDate: '',
    dailyMapsPlayed: [],
    dailyMissions: [],
  };
  const inserted = await db.query<{ player_id: string; data: unknown }>(
    `INSERT INTO cw_profiles (user_id, player_id, data)
     VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (user_id) DO NOTHING
     RETURNING player_id, data`,
    [userId, playerId, JSON.stringify(fresh)],
  );
  if (inserted.rows[0]) {
    return { playerId: inserted.rows[0].player_id, data: jsonData(inserted.rows[0].data) };
  }
  // Another request created it just now.
  const raced = await db.query<{ player_id: string; data: unknown }>(
    'SELECT player_id, data FROM cw_profiles WHERE user_id = $1',
    [userId],
  );
  if (!raced.rows[0]) throw new ApiError(500, 'Could not open your CARTEL WAR profile.', 'profile_failed');
  return { playerId: raced.rows[0].player_id, data: jsonData(raced.rows[0].data) };
}

function pickProfileFields(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of PROFILE_KEYS) {
    if (key in input && input[key] !== undefined) out[key] = input[key];
  }
  if (out.callsign !== undefined) out.callsign = cleanCallsign(String(out.callsign));
  if (out.avatar !== undefined) out.avatar = cleanText(String(out.avatar), 24) || 'OP';
  if (out.uid !== undefined) delete out.uid;
  if (out.playerId !== undefined) delete out.playerId;
  return out;
}

function presenceActive(lastSeen: number): boolean {
  return lastSeen > Date.now() - 35_000;
}

function friendEntryFromRow(row: {
  friend_uid: string;
  player_id: string;
  data: unknown;
  presence_data: unknown;
  presence_last_seen: number | null;
}): Record<string, unknown> {
  const data = jsonData(row.data);
  const pData = row.presence_data ? jsonData(row.presence_data) : {};
  const live = Boolean(row.presence_last_seen && presenceActive(Number(row.presence_last_seen)));
  return {
    uid: row.friend_uid,
    playerId: row.player_id,
    username: String(data.callsign ?? 'OPERATOR'),
    avatar: String(data.avatar ?? 'OP'),
    level: Number(data.level ?? 1) || 1,
    characterId: data.characterId ?? 'char_vanguard',
    favoriteMap: data.favoriteMap ?? 'modern_city',
    online: live,
    activity: live ? String(pData.activity ?? 'In Lobby') : 'Offline',
    wins: Number(data.careerWins ?? 0) || 0,
    losses: Number(data.careerLosses ?? 0) || 0,
    matchesPlayed: Number(data.matchesPlayed ?? 0) || 0,
    kills: Number(data.careerKills ?? 0) || 0,
  };
}

async function listFriends(userId: string): Promise<Record<string, unknown>[]> {
  const db = await getDb();
  const rows = await db.query<{
    friend_uid: string;
    player_id: string;
    data: unknown;
    presence_data: unknown;
    presence_last_seen: number | null;
  }>(
    `SELECT f.friend_uid, p.player_id, p.data, pr.data AS presence_data, pr.last_seen AS presence_last_seen
       FROM cw_friends f
       JOIN cw_profiles p ON p.user_id = f.friend_uid
       LEFT JOIN cw_presence pr ON pr.user_id = f.friend_uid
      WHERE f.user_id = $1
      ORDER BY f.created_at ASC`,
    [userId],
  );
  return rows.rows.map(friendEntryFromRow);
}

// ---- game token for the logged-in Cartel Play browser session -----------------

router.get(
  '/session',
  asyncHandler(async (req, res) => {
    if (!req.auth || req.auth.user.status !== 'ACTIVE') {
      throw new ApiError(401, 'Sign in to Cartel Play to play online.', 'unauthenticated');
    }
    const { token, expiresAt } = await signCartelWarToken({
      uid: req.auth.user.id,
      displayName: req.auth.user.displayName,
    });
    res.json({ token, expiresAt, uid: req.auth.user.id, displayName: req.auth.user.displayName });
  }),
);

// Everything below uses the short-lived game bearer token (the game runs on its own origin).
router.use(tokenAuth);

router.get(
  '/profile',
  asyncHandler(async (req, res) => {
    const me = cwUser(req);
    const profile = await ensureProfile(me.uid, me.displayName);
    // Refresh the cached display name from the Cartel Play account on every load.
    const db = await getDb();
    await db.query('UPDATE cw_profiles SET updated_at = now() WHERE user_id = $1', [me.uid]);
    res.json({ profile: { ...profile.data, uid: me.uid, playerId: profile.playerId, authMode: 'cartel' } });
  }),
);

router.put(
  '/profile',
  asyncHandler(async (req, res) => {
    const me = cwUser(req);
    const body = parseBody(z.object({ profile: z.record(z.unknown()) }), req.body);
    const profile = await ensureProfile(me.uid, me.displayName);
    const fields = pickProfileFields(body.profile);
    const merged = { ...profile.data, ...fields, uid: me.uid, playerId: profile.playerId };
    const db = await getDb();
    await db.query(
      `UPDATE cw_profiles SET data = $1::jsonb, updated_at = now() WHERE user_id = $2`,
      [JSON.stringify(merged), me.uid],
    );
    res.json({ ok: true, profile: { ...merged, authMode: 'cartel' } });
  }),
);

router.get(
  '/players',
  asyncHandler(async (req, res) => {
    const me = cwUser(req);
    const raw = String(req.query.q ?? '').trim();
    if (raw.length < 2) {
      res.json({ players: [] });
      return;
    }
    const db = await getDb();
    const escaped = raw.replace(/[%_\\]/g, '\\$&');
    const rows = await db.query<{
      user_id: string;
      player_id: string;
      data: unknown;
      presence_data: unknown;
      presence_last_seen: number | null;
    }>(
      `SELECT p.user_id, p.player_id, p.data, pr.data AS presence_data, pr.last_seen AS presence_last_seen
         FROM cw_profiles p
         LEFT JOIN cw_presence pr ON pr.user_id = p.user_id
        WHERE p.user_id <> $3
          AND (p.player_id = $1 OR COALESCE(p.data->>'callsign', '') ILIKE $2 ESCAPE '\\')
        ORDER BY p.updated_at DESC
        LIMIT 12`,
      [raw.toUpperCase(), `%${escaped}%`, me.uid],
    );
    res.json({
      players: rows.rows.map((row) => ({
        ...friendEntryFromRow({
          friend_uid: row.user_id,
          player_id: row.player_id,
          data: row.data,
          presence_data: row.presence_data,
          presence_last_seen: row.presence_last_seen,
        }),
      })),
    });
  }),
);

router.get(
  '/players/:playerId',
  asyncHandler(async (req, res) => {
    cwUser(req);
    const playerId = String(req.params.playerId ?? '').trim().toUpperCase();
    if (!PLAYER_ID_RE.test(playerId)) throw new ApiError(404, 'No player found with that Player ID.', 'not_found');
    const db = await getDb();
    const rows = await db.query<{ user_id: string; player_id: string; data: unknown }>(
      'SELECT user_id, player_id, data FROM cw_profiles WHERE player_id = $1',
      [playerId],
    );
    const row = rows.rows[0];
    if (!row) throw new ApiError(404, 'No player found with that Player ID.', 'not_found');
    const data = jsonData(row.data);
    const presenceRows = await db.query<{ data: unknown; last_seen: number }>(
      'SELECT data, last_seen FROM cw_presence WHERE user_id = $1',
      [row.user_id],
    );
    const presence = presenceRows.rows[0];
    const live = Boolean(presence && presenceActive(Number(presence.last_seen)));
    const pData = presence ? jsonData(presence.data) : {};
    res.json({
      uid: row.user_id,
      playerId: row.player_id,
      username: String(data.callsign ?? 'OPERATOR'),
      avatar: String(data.avatar ?? 'OP'),
      level: Number(data.level ?? 1) || 1,
      characterId: data.characterId ?? 'char_vanguard',
      favoriteMap: data.favoriteMap ?? 'modern_city',
      online: live,
      activity: live ? String(pData.activity ?? 'In Lobby') : 'Offline',
      wins: Number(data.careerWins ?? 0) || 0,
      losses: Number(data.careerLosses ?? 0) || 0,
      matchesPlayed: Number(data.matchesPlayed ?? 0) || 0,
      kills: Number(data.careerKills ?? 0) || 0,
    });
  }),
);

router.post(
  '/friend-requests',
  asyncHandler(async (req, res) => {
    const me = cwUser(req);
    const body = parseBody(z.object({ toUid: z.string().uuid() }), req.body);
    if (body.toUid === me.uid) throw new ApiError(400, 'You cannot add yourself.', 'self_friend');
    const db = await getDb();
    const target = await db.query('SELECT 1 FROM cw_profiles WHERE user_id = $1', [body.toUid]);
    if (!target.rows.length) throw new ApiError(404, 'That player has not opened CARTEL WAR yet.', 'not_found');
    const already = await db.query('SELECT 1 FROM cw_friends WHERE user_id = $1 AND friend_uid = $2', [
      me.uid,
      body.toUid,
    ]);
    if (already.rows.length) {
      res.json({ ok: true, alreadyFriends: true });
      return;
    }
    // If the other player already sent us a request, accept it right away.
    const reverseId = `${body.toUid}_${me.uid}`;
    const reverse = await db.query<{ id: string }>(
      "SELECT id FROM cw_friend_requests WHERE id = $1 AND status = 'pending'",
      [reverseId],
    );
    if (reverse.rows.length) {
      await db.query(
        `INSERT INTO cw_friends (user_id, friend_uid) VALUES ($1, $2), ($2, $1)
         ON CONFLICT DO NOTHING`,
        [me.uid, body.toUid],
      );
      await db.query('DELETE FROM cw_friend_requests WHERE id IN ($1, $2)', [reverseId, `${me.uid}_${body.toUid}`]);
      res.json({ ok: true, autoAccepted: true });
      return;
    }
    const profile = await ensureProfile(me.uid, me.displayName);
    const now = Date.now();
    const id = `${me.uid}_${body.toUid}`;
    const data = {
      id,
      fromUid: me.uid,
      toUid: body.toUid,
      fromPlayerId: profile.playerId,
      fromUsername: String(profile.data.callsign ?? cleanCallsign(me.displayName)),
      fromAvatar: String(profile.data.avatar ?? 'OP'),
      fromLevel: Number(profile.data.level ?? 1) || 1,
      status: 'pending',
      createdAt: now,
    };
    await db.query(
      `INSERT INTO cw_friend_requests (id, from_uid, to_uid, data, created_at, status)
       VALUES ($1, $2, $3, $4::jsonb, $5, 'pending')
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, created_at = EXCLUDED.created_at, status = 'pending'`,
      [id, me.uid, body.toUid, JSON.stringify(data), now],
    );
    res.status(201).json({ ok: true });
  }),
);

router.post(
  '/friend-requests/:id/accept',
  asyncHandler(async (req, res) => {
    const me = cwUser(req);
    const id = cleanText(req.params.id ?? '', 160);
    const db = await getDb();
    const rows = await db.query<{ id: string; from_uid: string; to_uid: string }>(
      "SELECT id, from_uid, to_uid FROM cw_friend_requests WHERE id = $1 AND to_uid = $2 AND status = 'pending'",
      [id, me.uid],
    );
    const request = rows.rows[0];
    if (!request) throw new ApiError(404, 'That friend request is no longer available.', 'not_found');
    const fromProfile = await ensureProfile(request.from_uid, 'OPERATOR');
    await ensureProfile(me.uid, me.displayName);
    await db.query(
      `INSERT INTO cw_friends (user_id, friend_uid) VALUES ($1, $2), ($2, $1)
       ON CONFLICT DO NOTHING`,
      [me.uid, request.from_uid],
    );
    await db.query('DELETE FROM cw_friend_requests WHERE id IN ($1, $2)', [
      id,
      `${request.from_uid}_${me.uid}`,
    ]);
    res.json({
      ok: true,
      friend: {
        uid: request.from_uid,
        playerId: fromProfile.playerId,
        username: String(fromProfile.data.callsign ?? 'OPERATOR'),
      },
    });
  }),
);

router.delete(
  '/friend-requests/:id',
  asyncHandler(async (req, res) => {
    const me = cwUser(req);
    const id = cleanText(req.params.id ?? '', 160);
    const db = await getDb();
    await db.query('DELETE FROM cw_friend_requests WHERE id = $1 AND to_uid = $2', [id, me.uid]);
    res.json({ ok: true });
  }),
);

router.delete(
  '/friends/:playerId',
  asyncHandler(async (req, res) => {
    const me = cwUser(req);
    const playerId = String(req.params.playerId ?? '').trim().toUpperCase();
    if (!PLAYER_ID_RE.test(playerId)) throw new ApiError(404, 'Player not found.', 'not_found');
    const db = await getDb();
    const rows = await db.query<{ user_id: string }>('SELECT user_id FROM cw_profiles WHERE player_id = $1', [
      playerId,
    ]);
    const friendUid = rows.rows[0]?.user_id;
    if (friendUid) {
      await db.query(
        `DELETE FROM cw_friends
          WHERE (user_id = $1 AND friend_uid = $2) OR (user_id = $2 AND friend_uid = $1)`,
        [me.uid, friendUid],
      );
    }
    res.json({ ok: true });
  }),
);

router.post(
  '/invites',
  asyncHandler(async (req, res) => {
    const me = cwUser(req);
    const body = parseBody(
      z.object({
        toUid: z.string().uuid(),
        invite: z
          .object({
            id: z.string().max(80).optional(),
            roomCode: z.string().max(20),
            roomName: z.string().max(80).optional(),
            config: z.string().max(20).optional(),
            mapId: z.string().max(40).optional(),
            hasPassword: z.boolean().optional(),
            expiresAt: z.number().optional(),
          })
          .passthrough(),
      }),
      req.body,
    );
    const db = await getDb();
    const profile = await ensureProfile(me.uid, me.displayName);
    const inv = body.invite;
    const id = cleanText(inv.id ?? `INV-${crypto.randomBytes(4).toString('hex')}`, 80);
    const expiresAt = Number(inv.expiresAt ?? Date.now() + 90_000);
    const now = Date.now();
    const data = {
      id,
      fromUid: me.uid,
      toUid: body.toUid,
      fromPlayerId: profile.playerId,
      fromUsername: String(profile.data.callsign ?? cleanCallsign(me.displayName)),
      roomCode: String(inv.roomCode ?? '').toUpperCase().slice(0, 20),
      roomName: cleanText(inv.roomName ?? 'TDM ROOM', 60),
      config: String(inv.config ?? '4v4'),
      mapId: String(inv.mapId ?? 'modern_city'),
      hasPassword: Boolean(inv.hasPassword),
      bypassPassword: true,
      expiresAt,
      status: 'pending',
      createdAt: now,
    };
    await db.query(
      `INSERT INTO cw_invites (id, from_uid, to_uid, data, expires_at, status)
       VALUES ($1, $2, $3, $4::jsonb, $5, 'pending')
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, expires_at = EXCLUDED.expires_at, status = 'pending'`,
      [id, me.uid, body.toUid, JSON.stringify(data), expiresAt],
    );
    res.status(201).json({ ok: true });
  }),
);

router.get(
  '/state',
  asyncHandler(async (req, res) => {
    const me = cwUser(req);
    const db = await getDb();
    const now = Date.now();

    const presenceRows = await db.query<{ data: unknown; last_seen: number }>(
      'SELECT data, last_seen FROM cw_presence WHERE last_seen > $1 AND user_id <> $2 ORDER BY last_seen DESC LIMIT 200',
      [now - 35_000, me.uid],
    );
    const presence = presenceRows.rows.map((row) => {
      const data = jsonData(row.data);
      return { ...data, online: true, lastSeen: Number(row.last_seen) };
    });

    const roomRows = await db.query<{ data: unknown; last_seen: number }>(
      'SELECT data, last_seen FROM cw_rooms WHERE last_seen > $1 ORDER BY last_seen DESC LIMIT 50',
      [now - 30_000],
    );
    const rooms = roomRows.rows
      .map((row): Record<string, unknown> => ({ ...jsonData(row.data), lastSeen: Number(row.last_seen) }))
      .filter((room) => room.isPublic !== false);

    const inviteRows = await db.query<{ data: unknown }>(
      `SELECT data FROM cw_invites
        WHERE to_uid = $1 AND status = 'pending' AND expires_at > $2
        ORDER BY expires_at DESC LIMIT 10`,
      [me.uid, now],
    );
    const invites = inviteRows.rows.map((row) => jsonData(row.data));

    const requestRows = await db.query<{ data: unknown }>(
      `SELECT data FROM cw_friend_requests
        WHERE to_uid = $1 AND status = 'pending' AND created_at > $2
        ORDER BY created_at DESC LIMIT 15`,
      [me.uid, now - 7 * 24 * 60 * 60 * 1000],
    );
    const friendRequests = requestRows.rows.map((row) => {
      const data = jsonData(row.data);
      return { ...data, id: String(data.id ?? '') };
    });

    const friends = await listFriends(me.uid);

    res.json({ presence, rooms, invites, friendRequests, friends, at: now });
  }),
);

router.put(
  '/presence',
  asyncHandler(async (req, res) => {
    const me = cwUser(req);
    const body = parseBody(z.record(z.unknown()), req.body);
    const profile = await ensureProfile(me.uid, me.displayName);
    const now = Date.now();
    const data = {
      uid: me.uid,
      playerId: profile.playerId,
      username: cleanText(body.username ?? profile.data.callsign ?? cleanCallsign(me.displayName), 24),
      avatar: cleanText(body.avatar ?? profile.data.avatar ?? 'OP', 24) || 'OP',
      level: Number(body.level ?? profile.data.level ?? 1) || 1,
      characterId: String(body.characterId ?? profile.data.characterId ?? 'char_vanguard'),
      online: true,
      activity: String(body.activity ?? 'In Lobby'),
      lastSeen: now,
      roomCode: cleanText(body.roomCode ?? '', 20),
    };
    const db = await getDb();
    await db.query(
      `INSERT INTO cw_presence (user_id, data, last_seen) VALUES ($1, $2::jsonb, $3)
       ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, last_seen = EXCLUDED.last_seen`,
      [me.uid, JSON.stringify(data), now],
    );
    res.json({ ok: true });
  }),
);

router.delete(
  '/presence',
  asyncHandler(async (req, res) => {
    const me = cwUser(req);
    const db = await getDb();
    await db.query('DELETE FROM cw_presence WHERE user_id = $1', [me.uid]);
    res.json({ ok: true });
  }),
);

router.put(
  '/rooms',
  asyncHandler(async (req, res) => {
    const me = cwUser(req);
    const body = parseBody(z.record(z.unknown()), req.body);
    const roomCode = cleanText(body.roomCode ?? '', 12).toUpperCase();
    if (!ROOM_CODE_RE.test(roomCode)) throw new ApiError(422, 'Invalid room code.', 'validation_failed');
    const now = Date.now();
    const data = {
      roomCode,
      roomName: cleanText(body.roomName ?? 'TDM ROOM', 60),
      hostName: cleanText(body.hostName ?? 'HOST', 24),
      hostUid: me.uid,
      isPublic: Boolean(body.isPublic ?? true),
      currentPlayers: Number(body.currentPlayers ?? 1) || 1,
      maxPlayers: Number(body.maxPlayers ?? 8) || 8,
      config: String(body.config ?? '4v4'),
      mapId: String(body.mapId ?? 'modern_city'),
      status: String(body.status ?? 'OPEN'),
      hasPassword: Boolean(body.hasPassword),
      lastSeen: now,
    };
    const db = await getDb();
    await db.query(
      `INSERT INTO cw_rooms (room_code, host_uid, data, last_seen) VALUES ($1, $2, $3::jsonb, $4)
       ON CONFLICT (room_code) DO UPDATE SET host_uid = EXCLUDED.host_uid, data = EXCLUDED.data, last_seen = EXCLUDED.last_seen`,
      [roomCode, me.uid, JSON.stringify(data), now],
    );
    res.json({ ok: true });
  }),
);

router.delete(
  '/rooms/:code',
  asyncHandler(async (req, res) => {
    const me = cwUser(req);
    const code = String(req.params.code ?? '').trim().toUpperCase();
    if (!ROOM_CODE_RE.test(code)) throw new ApiError(422, 'Invalid room code.', 'validation_failed');
    const db = await getDb();
    await db.query('DELETE FROM cw_rooms WHERE room_code = $1 AND host_uid = $2', [code, me.uid]);
    res.json({ ok: true });
  }),
);

router.get(
  '/leaderboard',
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const rows = await db.query<{ user_id: string; player_id: string; data: unknown }>(
      'SELECT user_id, player_id, data FROM cw_profiles LIMIT 500',
    );
    const out = rows.rows
      .map((row) => {
        const d = jsonData(row.data);
        return {
          uid: row.user_id,
          playerId: row.player_id,
          username: String(d.callsign ?? 'OPERATOR'),
          level: Number(d.level ?? 1) || 1,
          wins: Number(d.careerWins ?? 0) || 0,
          kills: Number(d.careerKills ?? 0) || 0,
          deaths: Number(d.careerDeaths ?? 0) || 0,
        };
      })
      .sort((a, b) => b.wins - a.wins || b.kills - a.kills)
      .slice(0, 25);
    res.json(out);
  }),
);

export default router;

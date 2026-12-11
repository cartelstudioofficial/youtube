import { Router } from 'express';
import { z } from 'zod';
import { getDb, sha256 } from '../db/index.js';
import {
  ApiError,
  asyncHandler,
  cleanText,
  parseBody,
  rateLimit,
} from '../lib/http.js';
import {
  createSession,
  destroySession,
  hashPassword,
  passwordProblem,
  requireAuth,
  verifyPassword,
} from '../lib/auth.js';
import { verifyGoogleIdToken } from '../lib/firebase-token.js';

const router = Router();

const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address.').max(254);
const passwordSchema = z.string().min(10).max(200);
const displayNameSchema = z.string().trim().min(2, 'Name must be at least 2 characters.').max(60);

export function publicUser(auth: NonNullable<Express.Request['auth']>) {
  return {
    id: auth.user.id,
    email: auth.user.email,
    displayName: auth.user.displayName,
    roles: auth.user.roles,
    developerId: auth.user.developerId,
    studioName: auth.user.studioName,
    developerStatus: auth.user.developerStatus,
  };
}

router.post(
  '/register',
  rateLimit({ windowMs: 60_000, max: 8, name: 'register' }),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        email: emailSchema,
        password: passwordSchema,
        displayName: displayNameSchema,
        studioName: z.string().trim().max(80).optional(),
        website: z.string().trim().max(200).optional(),
      }),
      req.body,
    );
    const problem = passwordProblem(body.password);
    if (problem) throw new ApiError(422, problem, 'weak_password');
    const db = await getDb();
    const existing = await db.query('SELECT 1 FROM users WHERE lower(email) = $1', [body.email]);
    if (existing.rows.length) throw new ApiError(409, 'An account with that email already exists.', 'email_taken');
    const isDeveloper = Boolean(body.studioName && body.studioName.length >= 2);
    if (body.studioName !== undefined && body.studioName.length > 0 && body.studioName.length < 2) {
      throw new ApiError(422, 'Studio name must be at least 2 characters.', 'validation_failed');
    }
    const passwordHash = await hashPassword(body.password);
    const userRows = await db.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, display_name) VALUES ($1, $2, $3) RETURNING id`,
      [body.email, passwordHash, body.displayName],
    );
    const userId = userRows.rows[0]!.id;
    await db.query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'USER')`, [userId]);
    let developerId: string | null = null;
    if (isDeveloper) {
      const dev = await db.query<{ id: string }>(
        `INSERT INTO developers (user_id, studio_name, website) VALUES ($1, $2, $3) RETURNING id`,
        [userId, body.studioName, body.website || null],
      );
      developerId = dev.rows[0]!.id;
      await db.query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'DEVELOPER')`, [userId]);
    }
    await createSession(userId, req, res);
    const auth = { user: {
      id: userId,
      email: body.email,
      displayName: body.displayName,
      status: 'ACTIVE' as const,
      roles: isDeveloper ? (['USER', 'DEVELOPER'] as const) : (['USER'] as const),
      developerId,
      developerStatus: developerId ? ('ACTIVE' as const) : null,
      studioName: isDeveloper ? body.studioName! : null,
    }, sessionId: '', csrfToken: '' };
    // Reload the freshly created session so the CSRF token returned to the client is the stored one.
    const sessionRows = await db.query<{ csrf_token: string }>(
      `SELECT csrf_token FROM auth_sessions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [userId],
    );
    res.status(201).json({
      user: {
        id: userId,
        email: body.email,
        displayName: body.displayName,
        roles: isDeveloper ? ['USER', 'DEVELOPER'] : ['USER'],
        developerId,
        studioName: isDeveloper ? body.studioName : null,
        developerStatus: developerId ? 'ACTIVE' : null,
      },
      csrfToken: sessionRows.rows[0]?.csrf_token ?? '',
    });
    void auth;
  }),
);

router.post(
  '/login',
  rateLimit({ windowMs: 60_000, max: 10, name: 'login' }),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({ email: emailSchema, password: z.string().min(1).max(200) }),
      req.body,
    );
    const db = await getDb();
    const rows = await db.query<{
      id: string;
      email: string;
      password_hash: string | null;
      display_name: string;
      status: string;
    }>('SELECT id, email, password_hash, display_name, status FROM users WHERE lower(email) = $1', [body.email]);
    const user = rows.rows[0];
    const valid = user?.password_hash ? await verifyPassword(body.password, user.password_hash) : false;
    if (!user || !valid) throw new ApiError(401, 'Email or password is incorrect.', 'invalid_credentials');
    if (user.status !== 'ACTIVE') throw new ApiError(403, 'This account is suspended.', 'account_suspended');
    const session = await createSession(user.id, req, res);
    const roleRows = await db.query<{ role_id: string }>('SELECT role_id FROM user_roles WHERE user_id = $1', [user.id]);
    const dev = await db.query<{ id: string; studio_name: string; status: string }>(
      'SELECT id, studio_name, status FROM developers WHERE user_id = $1',
      [user.id],
    );
    res.json({
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        roles: roleRows.rows.map((r) => r.role_id),
        developerId: dev.rows[0]?.id ?? null,
        studioName: dev.rows[0]?.studio_name ?? null,
        developerStatus: dev.rows[0]?.status ?? null,
      },
      csrfToken: session.csrfToken,
    });
  }),
);

router.post(
  '/google',
  rateLimit({ windowMs: 60_000, max: 10, name: 'google-login' }),
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ idToken: z.string().min(20).max(8192) }), req.body);
    const identity = await verifyGoogleIdToken(body.idToken);
    const db = await getDb();

    type GoogleUserRow = {
      id: string;
      email: string;
      display_name: string;
      status: string;
      google_sub: string | null;
    };

    const bySub = await db.query<GoogleUserRow>(
      'SELECT id, email, display_name, status, google_sub FROM users WHERE google_sub = $1',
      [identity.uid],
    );
    let user = bySub.rows[0];

    if (!user) {
      const byEmail = await db.query<GoogleUserRow>(
        'SELECT id, email, display_name, status, google_sub FROM users WHERE lower(email) = $1',
        [identity.email],
      );
      const emailUser = byEmail.rows[0];

      if (emailUser) {
        if (emailUser.google_sub && emailUser.google_sub !== identity.uid) {
          throw new ApiError(
            409,
            'That email is already linked to a different Google account.',
            'google_email_conflict',
          );
        }
        await db.query('UPDATE users SET google_sub = $1, updated_at = now() WHERE id = $2', [
          identity.uid,
          emailUser.id,
        ]);
        user = { ...emailUser, google_sub: identity.uid };
      } else {
        try {
          const inserted = await db.query<GoogleUserRow>(
            `INSERT INTO users (email, password_hash, display_name, google_sub)
             VALUES ($1, NULL, $2, $3)
             RETURNING id, email, display_name, status, google_sub`,
            [identity.email, identity.displayName, identity.uid],
          );
          user = inserted.rows[0]!;
          await db.query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'USER') ON CONFLICT DO NOTHING`, [
            user.id,
          ]);
        } catch (error) {
          if (error instanceof ApiError) throw error;
          // A concurrent request may have created the same account a moment earlier.
          const retry = await db.query<GoogleUserRow>(
            'SELECT id, email, display_name, status, google_sub FROM users WHERE lower(email) = $1',
            [identity.email],
          );
          const raced = retry.rows[0];
          if (!raced) throw error;
          if (raced.google_sub && raced.google_sub !== identity.uid) {
            throw new ApiError(
              409,
              'That email is already linked to a different Google account.',
              'google_email_conflict',
            );
          }
          if (!raced.google_sub) {
            await db.query('UPDATE users SET google_sub = $1, updated_at = now() WHERE id = $2', [
              identity.uid,
              raced.id,
            ]);
          }
          user = { ...raced, google_sub: identity.uid };
        }
      }
    }

    if (user.status !== 'ACTIVE') throw new ApiError(403, 'This account is suspended.', 'account_suspended');

    const session = await createSession(user.id, req, res);
    const roleRows = await db.query<{ role_id: string }>('SELECT role_id FROM user_roles WHERE user_id = $1', [user.id]);
    const dev = await db.query<{ id: string; studio_name: string; status: string }>(
      'SELECT id, studio_name, status FROM developers WHERE user_id = $1',
      [user.id],
    );
    res.json({
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        roles: roleRows.rows.map((r) => r.role_id),
        developerId: dev.rows[0]?.id ?? null,
        studioName: dev.rows[0]?.studio_name ?? null,
        developerStatus: dev.rows[0]?.status ?? null,
      },
      csrfToken: session.csrfToken,
    });
  }),
);

router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    await destroySession(req, res);
    res.json({ ok: true });
  }),
);

router.get(
  '/me',
  asyncHandler(async (req, res) => {
    if (!req.auth) {
      res.json({ user: null });
      return;
    }
    res.json({ user: publicUser(req.auth), csrfToken: req.auth.csrfToken });
  }),
);

// A lightweight endpoint that lets the client verify the session token before a privileged action.
router.post(
  '/reauthenticate',
  requireAuth,
  rateLimit({ windowMs: 60_000, max: 10, name: 'reauth' }),
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ password: z.string().min(1).max(200) }), req.body);
    const db = await getDb();
    const rows = await db.query<{ password_hash: string | null }>('SELECT password_hash FROM users WHERE id = $1', [req.auth!.user.id]);
    const ok = rows.rows[0]?.password_hash
      ? await verifyPassword(body.password, rows.rows[0].password_hash)
      : false;
    if (!ok) throw new ApiError(401, 'Password is incorrect.', 'invalid_credentials');
    res.json({ ok: true });
  }),
);

// Upgrade an existing player account into a developer studio. Registration with a studio
// creates one immediately; this endpoint covers players who decide to publish later.
router.post(
  '/become-developer',
  requireAuth,
  rateLimit({ windowMs: 60_000, max: 5, name: 'become-developer' }),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        studioName: z.string().trim().min(2, 'Studio name must be at least 2 characters.').max(80),
        website: z.string().trim().max(200).optional(),
      }),
      req.body,
    );
    const db = await getDb();
    const existing = await db.query<{ id: string }>('SELECT id FROM developers WHERE user_id = $1', [req.auth!.user.id]);
    if (existing.rows[0]) {
      throw new ApiError(409, 'This account already owns a developer studio.', 'developer_exists');
    }
    const inserted = await db.query<{ id: string }>(
      `INSERT INTO developers (user_id, studio_name, website) VALUES ($1, $2, $3) RETURNING id`,
      [req.auth!.user.id, body.studioName, body.website || null],
    );
    await db.query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'DEVELOPER') ON CONFLICT DO NOTHING`, [
      req.auth!.user.id,
    ]);
    res.status(201).json({ developerId: inserted.rows[0]!.id, studioName: body.studioName });
  }),
);

router.get(
  '/notifications',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const rows = await db.query(
      `SELECT id, type, title, body, data, read_at, created_at FROM notifications
        WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [req.auth!.user.id],
    );
    const unread = await db.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL',
      [req.auth!.user.id],
    );
    res.json({
      notifications: rows.rows.map((n: any) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        data: n.data,
        readAt: n.read_at,
        createdAt: n.created_at,
      })),
      unread: Number(unread.rows[0]?.count ?? 0),
    });
  }),
);

router.post(
  '/notifications/read-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    await db.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [req.auth!.user.id]);
    res.json({ ok: true });
  }),
);

router.post(
  '/notifications/:id/read',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    await db.query('UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.auth!.user.id,
    ]);
    res.json({ ok: true });
  }),
);

export default router;

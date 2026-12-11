import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { ApiError, asyncHandler, cleanText, getSettings, invalidateSettingsCache, parseBody, slugify } from '../lib/http.js';
import { requireRole } from '../lib/auth.js';
import { assetUrl } from '../lib/storage.js';
import { submissionUpload, submissionUploadFields } from '../lib/upload-middleware.js';
import { createGamePreviewToken, createPreviewToken } from '../lib/preview.js';
import { catalogueEvents } from '../lib/events.js';
import { roomManagerStats } from '../lib/rooms.js';
import { removeKey, saveImage } from '../lib/storage.js';
import { createOfficialGame, publishSubmission, rejectSubmission } from '../services/publishing.js';
import { prepareUpload, uploadMiddlewareFields } from '../services/uploads.js';

const router = Router();
router.use(requireRole('ADMIN', 'SUPER_ADMIN'));

function serializeGameRow(g: any) {
  return {
    id: g.id,
    slug: g.slug,
    name: g.name,
    shortDescription: g.short_description,
    description: g.description,
    status: g.status,
    featured: g.featured,
    playsCount: g.plays_count,
    category: { slug: g.category_slug, name: g.category_name },
    developer: g.studio_name ?? g.studio_label,
    coverUrl: g.cover_key ? assetUrl(g.cover_key) : null,
    bannerUrl: g.banner_key ? assetUrl(g.banner_key) : null,
    devices: g.devices ?? [],
    inputs: g.inputs ?? [],
    playModes: g.play_modes ?? [],
    playerMin: g.player_min,
    playerMax: g.player_max,
    publishedAt: g.published_at,
    createdAt: g.created_at,
    updatedAt: g.updated_at,
  };
}

router.get(
  '/overview',
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const [pending, published, developers, reports, plays, unreadSubmissions, recentSubmissions, topGames, recentReports] =
      await Promise.all([
        db.query<{ count: string }>(`SELECT count(*)::text AS count FROM game_submissions WHERE status = 'PENDING_REVIEW'`),
        db.query<{ count: string }>(`SELECT count(*)::text AS count FROM games WHERE status = 'PUBLISHED'`),
        db.query<{ count: string }>(`SELECT count(*)::text AS count FROM developers`),
        db.query<{ count: string }>(`SELECT count(*)::text AS count FROM game_reports WHERE status = 'OPEN'`),
        db.query<{ total: string }>(`SELECT COALESCE(sum(plays_count),0)::text AS total FROM games`),
        db.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM game_submissions WHERE submitted_at > now() - interval '7 days'`,
        ),
        db.query(
          `SELECT s.id, s.public_id, s.name, s.status::text, s.cover_key, s.submitted_at, d.studio_name
             FROM game_submissions s JOIN developers d ON d.id = s.developer_id
            ORDER BY CASE WHEN s.status = 'PENDING_REVIEW' THEN 0 ELSE 1 END, s.submitted_at DESC NULLS LAST LIMIT 6`,
        ),
        db.query(
          `SELECT id, slug, name, plays_count, cover_key FROM games WHERE status = 'PUBLISHED' ORDER BY plays_count DESC LIMIT 5`,
        ),
        db.query(
          `SELECT r.id, r.reason, r.created_at, g.name AS game_name, g.slug FROM game_reports r
             JOIN games g ON g.id = r.game_id WHERE r.status = 'OPEN' ORDER BY r.created_at DESC LIMIT 5`,
        ),
      ]);
    const rooms = roomManagerStats();
    res.json({
      stats: {
        pendingSubmissions: Number(pending.rows[0]?.count ?? 0),
        publishedGames: Number(published.rows[0]?.count ?? 0),
        developers: Number(developers.rows[0]?.count ?? 0),
        openReports: Number(reports.rows[0]?.count ?? 0),
        totalPlays: Number(plays.rows[0]?.total ?? 0),
        submissionsThisWeek: Number(unreadSubmissions.rows[0]?.count ?? 0),
        activeRooms: rooms.activeRooms,
        connectedControllers: rooms.players,
      },
      recentSubmissions: recentSubmissions.rows.map((s: any) => ({
        id: s.id,
        publicId: s.public_id,
        name: s.name,
        status: s.status,
        studioName: s.studio_name,
        coverUrl: s.cover_key ? assetUrl(s.cover_key) : null,
        submittedAt: s.submitted_at,
      })),
      topGames: topGames.rows.map((g: any) => ({
        id: g.id,
        slug: g.slug,
        name: g.name,
        playsCount: g.plays_count,
        coverUrl: g.cover_key ? assetUrl(g.cover_key) : null,
      })),
      recentReports: recentReports.rows,
    });
  }),
);

const submissionListQuery = z.object({
  status: z.enum(['DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED']).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

router.get(
  '/submissions',
  asyncHandler(async (req, res) => {
    const query = submissionListQuery.parse(req.query);
    const db = await getDb();
    const params: unknown[] = [];
    let where = '1=1';
    if (query.status) {
      params.push(query.status);
      where += ` AND s.status = $${params.length}::submission_status`;
    }
    const count = await db.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM game_submissions s WHERE ${where}`,
      params,
    );
    params.push(query.limit, (query.page - 1) * query.limit);
    const rows = await db.query(
      `SELECT s.id, s.public_id, s.name, s.status::text, s.cover_key, s.banner_key, s.category_id,
              s.player_min, s.player_max, s.play_modes, s.submitted_at, s.created_at, s.reviewed_at,
              d.studio_name, u.email AS developer_email, c.name AS category_name
         FROM game_submissions s
         JOIN developers d ON d.id = s.developer_id
         JOIN users u ON u.id = d.user_id
         JOIN categories c ON c.id = s.category_id
        WHERE ${where} ORDER BY s.submitted_at DESC NULLS LAST, s.created_at DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    const total = Number(count.rows[0]?.count ?? 0);
    res.json({
      submissions: rows.rows.map((s: any) => ({
        id: s.id,
        publicId: s.public_id,
        name: s.name,
        status: s.status,
        coverUrl: s.cover_key ? assetUrl(s.cover_key) : null,
        bannerUrl: s.banner_key ? assetUrl(s.banner_key) : null,
        category: s.category_name,
        players: [s.player_min, s.player_max],
        playModes: s.play_modes,
        studioName: s.studio_name,
        developerEmail: s.developer_email,
        submittedAt: s.submitted_at,
        createdAt: s.created_at,
        reviewedAt: s.reviewed_at,
      })),
      total,
      page: query.page,
      pages: Math.max(1, Math.ceil(total / query.limit)),
    });
  }),
);

router.get(
  '/submissions/:id',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const rows = await db.query(
      `SELECT s.*, c.slug AS category_slug, c.name AS category_name,
              d.studio_name, d.website AS developer_website, d.status AS developer_status,
              u.email AS developer_email, u.display_name AS developer_name
         FROM game_submissions s
         JOIN categories c ON c.id = s.category_id
         JOIN developers d ON d.id = s.developer_id
         JOIN users u ON u.id = d.user_id
        WHERE s.id = $1`,
      [req.params.id],
    );
    const s = rows.rows[0];
    if (!s) throw new ApiError(404, 'Submission not found.', 'not_found');
    const reviews = await db.query(
      `SELECT action, reason, created_at, admin_id FROM game_reviews WHERE submission_id = $1 ORDER BY created_at DESC`,
      [req.params.id],
    );
    res.json({
      submission: {
        id: s.id,
        publicId: s.public_id,
        name: s.name,
        slug: s.slug,
        shortDescription: s.short_description,
        description: s.description,
        category: { slug: s.category_slug, name: s.category_name },
        playerMin: s.player_min,
        playerMax: s.player_max,
        devices: s.devices,
        inputs: s.inputs,
        playModes: s.play_modes,
        aspectRatio: s.aspect_ratio,
        coverUrl: s.cover_key ? assetUrl(s.cover_key) : null,
        bannerUrl: s.banner_key ? assetUrl(s.banner_key) : null,
        screenshots: Array.isArray(s.screenshots) ? s.screenshots.map((k: string) => assetUrl(k)) : [],
        status: s.status,
        rejectionReason: s.rejection_reason,
        validation: s.validation,
        controllerConfig: s.controller_config,
        customController: s.controller_custom,
        package: {
          entryFile: s.package_entry,
          bytes: Number(s.package_bytes),
          checksum: s.package_checksum,
          hasSource: Boolean(s.source_key),
        },
        developer: {
          studioName: s.studio_name,
          email: s.developer_email,
          name: s.developer_name,
          website: s.developer_website,
          status: s.developer_status,
        },
        gameId: s.game_id,
        submittedAt: s.submitted_at,
        reviewedAt: s.reviewed_at,
        createdAt: s.created_at,
      },
      reviews: reviews.rows.map((r: any) => ({ action: r.action, reason: r.reason, createdAt: r.created_at })),
    });
  }),
);

router.post(
  '/submissions/:id/preview-access',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const rows = await db.query('SELECT id FROM game_submissions WHERE id = $1', [req.params.id]);
    if (!rows.rows[0]) throw new ApiError(404, 'Submission not found.', 'not_found');
    res.json(createPreviewToken(req.params.id));
  }),
);

router.post(
  '/submissions/:id/approve',
  asyncHandler(async (req, res) => {
    const result = await publishSubmission(req.params.id, req.auth!.user.id);
    res.json({ ok: true, gameId: result.gameId, slug: result.slug, message: 'Game approved and published.' });
  }),
);

router.post(
  '/submissions/:id/reject',
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ reason: z.string().trim().min(10).max(1000) }), req.body);
    const result = await rejectSubmission(req.params.id, req.auth!.user.id, body.reason);
    res.json({ ok: true, message: 'Submission rejected.', unpublishedSlug: result.unpublishedSlug });
  }),
);

router.get(
  '/games',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.max(1, Math.min(50, Number(req.query.limit ?? 20) || 20));
    const q = typeof req.query.q === 'string' ? cleanText(req.query.q, 100) : '';
    const status = typeof req.query.status === 'string' ? cleanText(req.query.status, 20) : '';
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (q) {
      params.push(`%${q}%`);
      conditions.push(`g.name ILIKE $${params.length}`);
    }
    if (status === 'PUBLISHED' || status === 'UNPUBLISHED') {
      params.push(status);
      conditions.push(`g.status = $${params.length}::game_status`);
    }
    const where = conditions.length ? conditions.join(' AND ') : '1=1';
    const count = await db.query<{ count: string }>(`SELECT count(*)::text AS count FROM games g WHERE ${where}`, params);
    params.push(limit, (page - 1) * limit);
    const rows = await db.query(
      `SELECT g.*, c.slug AS category_slug, c.name AS category_name, d.studio_name,
              (SELECT array_agg(device::text) FROM game_devices gd WHERE gd.game_id = g.id) AS devices,
              (SELECT array_agg(input::text) FROM game_inputs gi WHERE gi.game_id = g.id) AS inputs,
              (SELECT array_agg(mode::text) FROM game_play_modes gm WHERE gm.game_id = g.id) AS play_modes
         FROM games g JOIN categories c ON c.id = g.category_id
         LEFT JOIN developers d ON d.id = g.developer_id
        WHERE ${where} ORDER BY g.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    const total = Number(count.rows[0]?.count ?? 0);
    res.json({
      games: rows.rows.map(serializeGameRow),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  }),
);

router.patch(
  '/games/:id',
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        featured: z.boolean().optional(),
        status: z.enum(['PUBLISHED', 'UNPUBLISHED']).optional(),
        categorySlug: z.string().trim().max(50).optional(),
      }),
      req.body,
    );
    const db = await getDb();
    const existing = await db.query<{ slug: string; status: string; featured: boolean }>(
      'SELECT slug, status::text, featured FROM games WHERE id = $1',
      [req.params.id],
    );
    if (!existing.rows[0]) throw new ApiError(404, 'Game not found.', 'not_found');
    if (body.categorySlug) {
      const category = await db.query<{ id: number }>('SELECT id FROM categories WHERE slug = $1', [body.categorySlug]);
      if (!category.rows[0]) throw new ApiError(422, 'Category not found.', 'bad_category');
      await db.query('UPDATE games SET category_id = $1 WHERE id = $2', [category.rows[0].id, req.params.id]);
    }
    if (body.featured !== undefined) {
      await db.query('UPDATE games SET featured = $1 WHERE id = $2', [body.featured, req.params.id]);
    }
    if (body.status !== undefined) {
      await db.query(
        `UPDATE games SET status = $1::game_status, published_at = CASE WHEN $1 = 'PUBLISHED' THEN COALESCE(published_at, now()) ELSE published_at END,
         updated_at = now() WHERE id = $2`,
        [body.status, req.params.id],
      );
    }
    const action = body.status && body.status !== existing.rows[0].status
      ? body.status === 'PUBLISHED' ? 'published' : 'unpublished'
      : 'updated';
    catalogueEvents.publish({ action, slug: existing.rows[0].slug, gameId: req.params.id });
    res.json({ ok: true });
  }),
);

router.post(
  '/games/:id/artwork',
  submissionUpload.fields([
    { name: 'cover', maxCount: 1 },
    { name: 'banner', maxCount: 1 },
  ]),
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const existing = await db.query<{ slug: string; cover_key: string | null; banner_key: string | null }>(
      'SELECT slug, cover_key, banner_key FROM games WHERE id = $1',
      [req.params.id],
    );
    const game = existing.rows[0];
    if (!game) throw new ApiError(404, 'Game not found.', 'not_found');

    const files = (req.files ?? {}) as Record<string, Express.Multer.File[] | undefined>;
    const cover = files.cover?.[0];
    const banner = files.banner?.[0];
    if (!cover && !banner) throw new ApiError(422, 'Upload a cover, a banner, or both.', 'validation_failed');

    let coverKey = game.cover_key;
    let bannerKey = game.banner_key;
    try {
      if (cover) coverKey = await saveImage(cover.buffer, `cover-${game.slug}`);
      if (banner) bannerKey = await saveImage(banner.buffer, `banner-${game.slug}`);
    } catch (error) {
      throw new ApiError(422, (error as Error).message || 'Artwork could not be saved.', 'invalid_image');
    }

    await db.query('UPDATE games SET cover_key = $1, banner_key = $2, updated_at = now() WHERE id = $3', [
      coverKey,
      bannerKey,
      req.params.id,
    ]);

    if (cover && game.cover_key && game.cover_key !== coverKey) await removeKey(game.cover_key);
    if (banner && game.banner_key && game.banner_key !== bannerKey) await removeKey(game.banner_key);

    catalogueEvents.publish({ action: 'updated', slug: game.slug, gameId: req.params.id });
    res.json({
      ok: true,
      coverUrl: coverKey ? assetUrl(coverKey) : null,
      bannerUrl: bannerKey ? assetUrl(bannerKey) : null,
    });
  }),
);

router.post(
  '/games',
  submissionUploadFields,
  asyncHandler(async (req, res) => {
    const prepared = await prepareUpload(req.body, uploadMiddlewareFields(req), {}, { skipSubmissionsCheck: true });
    const studioLabel = cleanText(req.body.studioLabel, 80) || 'Cartel Studio';
    const featured = req.body.featured === 'true' || req.body.featured === true;
    const publish = !(req.body.publish === 'false' || req.body.publish === false);
    const result = await createOfficialGame(prepared, req.auth!.user.id, { studioLabel, featured, published: publish });
    const preview = createGamePreviewToken({
      gameId: result.gameId,
      versionKey: result.versionKey,
      entryFile: result.entryFile,
    });
    res.status(201).json({
      ok: true,
      gameId: result.gameId,
      slug: result.slug,
      published: result.published,
      previewUrl: preview.url,
      message: result.published ? 'Official game published.' : 'Build uploaded. Preview it, then publish when ready.',
    });
  }),
);

router.post(
  '/games/:id/preview-access',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const rows = await db.query<{ version_key: string; entry_file: string }>(
      `SELECT v.storage_key AS version_key, v.entry_file
         FROM game_versions v JOIN games g ON g.id = v.game_id
        WHERE g.id = $1 ORDER BY v.version_no DESC LIMIT 1`,
      [req.params.id],
    );
    if (!rows.rows[0]) throw new ApiError(404, 'Game build not found.', 'not_found');
    res.json(
      createGamePreviewToken({
        gameId: req.params.id,
        versionKey: rows.rows[0].version_key,
        entryFile: rows.rows[0].entry_file,
      }),
    );
  }),
);

router.get(
  '/developers',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = 20;
    const count = await db.query<{ count: string }>('SELECT count(*)::text AS count FROM developers');
    const rows = await db.query(
      `SELECT d.id, d.studio_name, d.website, d.status::text, d.created_at,
              u.id AS user_id, u.email, u.display_name, u.status::text AS user_status,
              (SELECT count(*)::text FROM game_submissions s WHERE s.developer_id = d.id) AS submissions,
              (SELECT count(*)::text FROM games g WHERE g.developer_id = d.id AND g.status = 'PUBLISHED') AS games
         FROM developers d JOIN users u ON u.id = d.user_id
        ORDER BY d.created_at DESC LIMIT $1 OFFSET $2`,
      [limit, (page - 1) * limit],
    );
    const total = Number(count.rows[0]?.count ?? 0);
    res.json({
      developers: rows.rows.map((d: any) => ({
        id: d.id,
        studioName: d.studio_name,
        website: d.website,
        status: d.status,
        userStatus: d.user_status,
        email: d.email,
        displayName: d.display_name,
        submissions: Number(d.submissions),
        publishedGames: Number(d.games),
        createdAt: d.created_at,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  }),
);

router.patch(
  '/developers/:id',
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) }), req.body);
    const db = await getDb();
    const result = await db.query('UPDATE developers SET status = $1::developer_status WHERE id = $2 RETURNING user_id', [
      body.status,
      req.params.id,
    ]);
    if (!result.rows[0]) throw new ApiError(404, 'Developer not found.', 'not_found');
    res.json({ ok: true });
  }),
);

router.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const rows = await db.query(
      `SELECT c.*, (SELECT count(*)::text FROM games g WHERE g.category_id = c.id) AS games
         FROM categories c ORDER BY c.sort_order, c.name`,
    );
    res.json({
      categories: rows.rows.map((c: any) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        description: c.description,
        sortOrder: c.sort_order,
        games: Number(c.games),
      })),
    });
  }),
);

router.post(
  '/categories',
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        name: z.string().trim().min(2).max(40),
        slug: z.string().trim().max(40).optional(),
        description: z.string().trim().max(300).optional(),
        sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
      }),
      req.body,
    );
    const slug = slugify(body.slug || body.name);
    if (!slug) throw new ApiError(422, 'Category slug is invalid.', 'validation_failed');
    const db = await getDb();
    try {
      const rows = await db.query(
        `INSERT INTO categories (slug, name, description, sort_order) VALUES ($1,$2,$3,$4) RETURNING *`,
        [slug, body.name, body.description ?? '', body.sortOrder ?? 100],
      );
      catalogueEvents.publish({ action: 'updated' });
      res.status(201).json({ category: rows.rows[0] });
    } catch (error: any) {
      if (String(error?.message).includes('duplicate')) throw new ApiError(409, 'That category slug already exists.', 'duplicate');
      throw error;
    }
  }),
);

router.patch(
  '/categories/:id',
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        name: z.string().trim().min(2).max(40).optional(),
        description: z.string().trim().max(300).optional(),
        sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
      }),
      req.body,
    );
    const db = await getDb();
    const sets: string[] = [];
    const params: unknown[] = [];
    if (body.name !== undefined) {
      params.push(body.name);
      sets.push(`name = $${params.length}`);
    }
    if (body.description !== undefined) {
      params.push(body.description);
      sets.push(`description = $${params.length}`);
    }
    if (body.sortOrder !== undefined) {
      params.push(body.sortOrder);
      sets.push(`sort_order = $${params.length}`);
    }
    if (!sets.length) throw new ApiError(422, 'Nothing to update.', 'validation_failed');
    params.push(req.params.id);
    const rows = await db.query(`UPDATE categories SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING *`, params);
    if (!rows.rows[0]) throw new ApiError(404, 'Category not found.', 'not_found');
    catalogueEvents.publish({ action: 'updated' });
    res.json({ category: rows.rows[0] });
  }),
);

router.delete(
  '/categories/:id',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const used = await db.query<{ count: string }>('SELECT count(*)::text AS count FROM games WHERE category_id = $1', [req.params.id]);
    if (Number(used.rows[0]?.count ?? 0) > 0) {
      throw new ApiError(409, 'This category still has games. Move them first.', 'category_in_use');
    }
    const subUsed = await db.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM game_submissions WHERE category_id = $1',
      [req.params.id],
    );
    if (Number(subUsed.rows[0]?.count ?? 0) > 0) {
      throw new ApiError(409, 'This category is referenced by submissions and cannot be deleted.', 'category_in_use');
    }
    const rows = await db.query('DELETE FROM categories WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows.rows[0]) throw new ApiError(404, 'Category not found.', 'not_found');
    catalogueEvents.publish({ action: 'updated' });
    res.json({ ok: true });
  }),
);

router.get(
  '/reports',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const status = typeof req.query.status === 'string' ? cleanText(req.query.status, 20) : 'OPEN';
    const rows = await db.query(
      `SELECT r.*, g.name AS game_name, g.slug, g.cover_key
         FROM game_reports r JOIN games g ON g.id = r.game_id
        WHERE ($1 = '' OR r.status::text = $1)
        ORDER BY r.created_at DESC LIMIT 100`,
      [status === 'ALL' ? '' : status],
    );
    res.json({
      reports: rows.rows.map((r: any) => ({
        id: r.id,
        reason: r.reason,
        details: r.details,
        status: r.status,
        reporterEmail: r.reporter_email,
        createdAt: r.created_at,
        game: { name: r.game_name, slug: r.slug, coverUrl: r.cover_key ? assetUrl(r.cover_key) : null },
      })),
    });
  }),
);

router.patch(
  '/reports/:id',
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ status: z.enum(['OPEN', 'RESOLVED', 'DISMISSED']) }), req.body);
    const db = await getDb();
    const rows = await db.query(
      `UPDATE game_reports SET status = $1::report_status, resolved_at = CASE WHEN $1 = 'OPEN' THEN NULL ELSE now() END,
       resolved_by = $2 WHERE id = $3 RETURNING id`,
      [body.status, req.auth!.user.id, req.params.id],
    );
    if (!rows.rows[0]) throw new ApiError(404, 'Report not found.', 'not_found');
    res.json({ ok: true });
  }),
);

router.get(
  '/settings',
  asyncHandler(async (_req, res) => {
    const settings = await getSettings(true);
    res.json({ settings });
  }),
);

router.patch(
  '/settings',
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        submissions_enabled: z.boolean().optional(),
        allow_resubmission: z.boolean().optional(),
        max_upload_mb: z.number().int().min(5).max(80).optional(),
        room_ttl_minutes: z.number().int().min(10).max(480).optional(),
      }),
      req.body,
    );
    const db = await getDb();
    for (const [key, value] of Object.entries(body)) {
      if (value === undefined) continue;
      await db.query(
        `INSERT INTO platform_settings (key, value, updated_by, updated_at) VALUES ($1, $2::jsonb, $3, now())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [key, JSON.stringify(value), req.auth!.user.id],
      );
    }
    invalidateSettingsCache();
    res.json({ settings: await getSettings(true) });
  }),
);

export default router;

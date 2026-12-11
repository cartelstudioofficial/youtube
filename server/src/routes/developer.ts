import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { ApiError, asyncHandler, getSettings, parseBody } from '../lib/http.js';
import { requireDeveloper } from '../lib/auth.js';
import { assetUrl } from '../lib/storage.js';
import { submissionUploadFields } from '../lib/upload-middleware.js';
import { insertSubmission, publishSubmission, submissionForPreview } from '../services/publishing.js';
import { prepareUpload, uploadMiddlewareFields } from '../services/uploads.js';
import { createPreviewToken } from '../lib/preview.js';
import { catalogueEvents } from '../lib/events.js';

const router = Router();

function serializeSubmission(row: any) {
  return {
    id: row.id,
    publicId: row.public_id,
    name: row.name,
    slug: row.slug,
    shortDescription: row.short_description,
    description: row.description,
    category: row.category_slug ? { slug: row.category_slug, name: row.category_name } : null,
    playerMin: row.player_min,
    playerMax: row.player_max,
    devices: row.devices ?? [],
    inputs: row.inputs ?? [],
    playModes: row.play_modes ?? [],
    aspectRatio: row.aspect_ratio,
    coverUrl: row.cover_key ? assetUrl(row.cover_key) : null,
    bannerUrl: row.banner_key ? assetUrl(row.banner_key) : null,
    screenshots: Array.isArray(row.screenshots) ? row.screenshots.map((k: string) => assetUrl(k)) : [],
    status: row.status,
    rejectionReason: row.rejection_reason,
    validation: row.validation,
    package: {
      entryFile: row.package_entry,
      bytes: Number(row.package_bytes),
      checksum: row.package_checksum,
      hasSource: Boolean(row.source_key),
    },
    gameId: row.game_id,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

router.use(requireDeveloper);

router.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const developerId = req.auth!.user.developerId!;
    const counts = await db.query<{ status: string; count: string }>(
      'SELECT status::text, count(*)::text AS count FROM game_submissions WHERE developer_id = $1 GROUP BY status',
      [developerId],
    );
    const recent = await db.query(
      `SELECT s.*, c.slug AS category_slug, c.name AS category_name FROM game_submissions s
        JOIN categories c ON c.id = s.category_id
       WHERE s.developer_id = $1 ORDER BY s.created_at DESC LIMIT 5`,
      [developerId],
    );
    const games = await db.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM games g WHERE g.developer_id = $1 AND g.status = 'PUBLISHED'`,
      [developerId],
    );
    const plays = await db.query<{ total: string }>(
      `SELECT COALESCE(sum(g.plays_count),0)::text AS total FROM games g WHERE g.developer_id = $1`,
      [developerId],
    );
    const unread = await db.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL',
      [req.auth!.user.id],
    );
    const byStatus = Object.fromEntries(counts.rows.map((r) => [r.status, Number(r.count)]));
    res.json({
      stats: {
        pending: byStatus.PENDING_REVIEW ?? 0,
        approved: byStatus.APPROVED ?? 0,
        rejected: byStatus.REJECTED ?? 0,
        drafts: byStatus.DRAFT ?? 0,
        publishedGames: Number(games.rows[0]?.count ?? 0),
        totalPlays: Number(plays.rows[0]?.total ?? 0),
        unreadNotifications: Number(unread.rows[0]?.count ?? 0),
      },
      recent: recent.rows.map(serializeSubmission),
      developer: {
        studioName: req.auth!.user.studioName,
        email: req.auth!.user.email,
      },
    });
  }),
);

const listQuery = z.object({
  status: z.enum(['DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED']).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

router.get(
  '/submissions',
  asyncHandler(async (req, res) => {
    const query = listQuery.parse(req.query);
    const db = await getDb();
    const developerId = req.auth!.user.developerId!;
    const params: unknown[] = [developerId];
    let where = 's.developer_id = $1';
    if (query.status) {
      params.push(query.status);
      where += ` AND s.status = $${params.length}::submission_status`;
    }
    const count = await db.query<{ count: string }>(`SELECT count(*)::text AS count FROM game_submissions s WHERE ${where}`, params);
    params.push(query.limit, (query.page - 1) * query.limit);
    const rows = await db.query(
      `SELECT s.*, c.slug AS category_slug, c.name AS category_name
         FROM game_submissions s JOIN categories c ON c.id = s.category_id
        WHERE ${where} ORDER BY s.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    const total = Number(count.rows[0]?.count ?? 0);
    res.json({
      submissions: rows.rows.map(serializeSubmission),
      total,
      page: query.page,
      pages: Math.max(1, Math.ceil(total / query.limit)),
    });
  }),
);

async function ownedSubmission(req: any, id: string) {
  const db = await getDb();
  const rows = await db.query(
    `SELECT s.*, c.slug AS category_slug, c.name AS category_name
       FROM game_submissions s JOIN categories c ON c.id = s.category_id
      WHERE s.id = $1 AND s.developer_id = $2`,
    [id, req.auth!.user.developerId],
  );
  if (!rows.rows[0]) throw new ApiError(404, 'Submission not found.', 'not_found');
  return rows.rows[0];
}

router.get(
  '/submissions/:id',
  asyncHandler(async (req, res) => {
    const row = await ownedSubmission(req, req.params.id);
    const db = await getDb();
    const reviews = await db.query(
      `SELECT action, reason, created_at FROM game_reviews WHERE submission_id = $1 ORDER BY created_at DESC`,
      [req.params.id],
    );
    res.json({
      submission: serializeSubmission(row),
      reviews: reviews.rows.map((r: any) => ({ action: r.action, reason: r.reason, createdAt: r.created_at })),
    });
  }),
);

router.post(
  '/submissions/:id/preview-access',
  asyncHandler(async (req, res) => {
    const row = await ownedSubmission(req, req.params.id);
    const access = createPreviewToken(row.id);
    res.json(access);
  }),
);

router.post(
  '/submissions',
  submissionUploadFields,
  asyncHandler(async (req, res) => {
    const settings = await getSettings();
    if (!settings.submissions_enabled) throw new ApiError(503, 'Submissions are currently closed.', 'submissions_closed');
    const prepared = await prepareUpload(req.body, uploadMiddlewareFields(req));
    const submission = await insertSubmission(prepared, req.auth!.user.developerId!);
    res.status(201).json({
      submission: serializeSubmission({
        ...submission,
        category_slug: prepared.meta.categorySlug,
      }),
      message: 'Submission received and queued for review.',
    });
  }),
);

router.post(
  '/submissions/:id/resubmit',
  submissionUploadFields,
  asyncHandler(async (req, res) => {
    const settings = await getSettings();
    if (!settings.submissions_enabled) throw new ApiError(503, 'Submissions are currently closed.', 'submissions_closed');
    if (!settings.allow_resubmission) throw new ApiError(403, 'Resubmissions are disabled by the platform.', 'resubmission_disabled');
    const parent = await ownedSubmission(req, req.params.id);
    if (parent.status !== 'REJECTED') {
      throw new ApiError(409, 'Only rejected submissions can be resubmitted.', 'invalid_status');
    }
    const prepared = await prepareUpload(req.body, uploadMiddlewareFields(req), {
      name: parent.name,
      slug: parent.slug,
      entryFile: parent.package_entry,
    });
    const submission = await insertSubmission(prepared, req.auth!.user.developerId!, parent.id);
    res.status(201).json({
      submission: serializeSubmission({ ...submission, category_slug: prepared.meta.categorySlug }),
      message: 'Resubmission received and queued for review.',
    });
  }),
);

router.get(
  '/games',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const rows = await db.query(
      `SELECT g.id, g.slug, g.name, g.status::text, g.plays_count, g.published_at, g.cover_key, g.banner_key,
              c.name AS category_name
         FROM games g JOIN categories c ON c.id = g.category_id
        WHERE g.developer_id = $1 ORDER BY g.created_at DESC`,
      [req.auth!.user.developerId],
    );
    res.json({
      games: rows.rows.map((g: any) => ({
        id: g.id,
        slug: g.slug,
        name: g.name,
        status: g.status,
        playsCount: g.plays_count,
        publishedAt: g.published_at,
        coverUrl: g.cover_key ? assetUrl(g.cover_key) : null,
        bannerUrl: g.banner_key ? assetUrl(g.banner_key) : null,
        category: g.category_name,
      })),
    });
  }),
);

export default router;

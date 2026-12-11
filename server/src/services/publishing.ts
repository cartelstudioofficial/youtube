import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { getDb, withTransaction, type Queryable } from '../db/index.js';
import { ApiError } from '../lib/http.js';
import { catalogueEvents } from '../lib/events.js';
import {
  copyDirectory,
  dirs,
  extractPackage,
  removeDirectory,
  savePackage,
  savePrivateSource,
  type PackageValidation,
} from '../lib/storage.js';
import type { PreparedUpload } from './uploads.js';
import { submissionPublicId, uniqueSlug } from './uploads.js';
import { createNotification, notifyAdmins, pushNotification, type NotificationRow } from './notifications.js';

export interface SubmissionRow {
  id: string;
  public_id: string;
  developer_id: string;
  parent_submission_id: string | null;
  game_id: string | null;
  name: string;
  slug: string;
  short_description: string;
  description: string;
  category_id: number;
  category_slug?: string;
  category_name?: string;
  player_min: number;
  player_max: number;
  devices: string[];
  inputs: string[];
  play_modes: string[];
  cover_key: string;
  banner_key: string;
  screenshots: string[];
  aspect_ratio: string;
  controller_config: unknown;
  controller_custom: boolean;
  custom_controller_key: string | null;
  custom_controller_entry: string | null;
  package_key: string;
  package_entry: string;
  package_bytes: string;
  package_checksum: string;
  source_key: string | null;
  status: 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  rejection_reason: string | null;
  validation: PackageValidation & { validatedAt?: string };
  submitted_at: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
  studio_name?: string;
  developer_email?: string;
  developer_name?: string;
}

async function categoryId(slug: string): Promise<number> {
  const db = await getDb();
  const rows = await db.query<{ id: number }>('SELECT id FROM categories WHERE slug = $1', [slug]);
  if (!rows.rows[0]) throw new ApiError(422, 'Category does not exist.', 'bad_category');
  return rows.rows[0].id;
}

async function writeJson(value: unknown): Promise<string> {
  return JSON.stringify(value ?? {});
}

export async function insertSubmission(
  prepared: PreparedUpload,
  developerId: string,
  parentSubmissionId: string | null = null,
): Promise<SubmissionRow> {
  const db = await getDb();
  const id = crypto.randomUUID();
  const publicId = submissionPublicId();
  let category: number;
  try {
    category = await categoryId(prepared.meta.categorySlug);
  } catch (error) {
    await prepared.cleanup();
    throw error;
  }

  const submissionDir = path.join(dirs.submissions, id);
  const controllerDir = prepared.controllerStagingDir ? path.join(dirs.controllers, id) : null;
  let packageKey = '';
  let sourceKey: string | null = null;

  try {
    await fs.mkdir(dirs.submissions, { recursive: true });
    await fs.rename(prepared.stagingDir, submissionDir);
    if (prepared.controllerStagingDir && controllerDir) {
      await fs.mkdir(dirs.controllers, { recursive: true });
      await fs.rename(prepared.controllerStagingDir, controllerDir);
    }
    packageKey = await savePackage(prepared.packageBuffer, id);
    if (prepared.sourceBuffer) sourceKey = await savePrivateSource(prepared.sourceBuffer, id);

    const rows = await db.query<SubmissionRow>(
      `INSERT INTO game_submissions (
         id, public_id, developer_id, parent_submission_id, name, slug, short_description, description,
         category_id, player_min, player_max, devices, inputs, play_modes, cover_key, banner_key, screenshots,
         aspect_ratio, controller_config, controller_custom, custom_controller_key, custom_controller_entry,
         package_key, package_entry, package_bytes, package_checksum, source_key,
         status, validation, submitted_at
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::text[],$13::text[],$14::text[],$15,$16,$17::jsonb,$18,
         $19::jsonb,$20,$21,$22,$23,$24,$25,$26,$27,'PENDING_REVIEW',$28::jsonb, now()
       ) RETURNING *`,
      [
        id,
        publicId,
        developerId,
        parentSubmissionId,
        prepared.meta.name,
        prepared.meta.slug,
        prepared.meta.shortDescription,
        prepared.meta.description,
        category,
        prepared.meta.playerMin,
        prepared.meta.playerMax,
        prepared.meta.devices,
        prepared.meta.inputs,
        prepared.meta.playModes,
        prepared.coverKey,
        prepared.bannerKey,
        JSON.stringify(prepared.screenshotKeys),
        prepared.meta.aspectRatio,
        prepared.meta.controllerConfig ? JSON.stringify(prepared.meta.controllerConfig) : null,
        prepared.customController,
        prepared.customController ? `controllers/${id}` : null,
        prepared.controllerEntry,
        packageKey,
        prepared.entryFile,
        prepared.packageBytes,
        prepared.checksum,
        sourceKey,
        await writeJson({ ...prepared.validation, validatedAt: new Date().toISOString() }),
      ],
    );
    const submission = rows.rows[0]!;
    const developer = await db.query<{ user_id: string; studio_name: string }>(
      'SELECT user_id, studio_name FROM developers WHERE id = $1',
      [developerId],
    );
    const developerRow = developer.rows[0];
    if (developerRow) {
      const notification = await createNotification(
        db,
        developerRow.user_id,
        'SUBMISSION_RECEIVED',
        'Submission received',
        `${prepared.meta.name} (${publicId}) is in the review queue.`,
        { submissionId: id, publicId, slug: prepared.meta.slug },
      );
      pushNotification(notification);
    }
    const adminNotifications = await notifyAdmins(
      db,
      'SUBMISSION_RECEIVED',
      'New game submission',
      `${prepared.meta.name} was submitted for review.`,
      { submissionId: id, publicId },
    );
    for (const n of adminNotifications) pushNotification(n);
    return submission;
  } catch (error) {
    await removeDirectory(submissionDir);
    if (controllerDir) await removeDirectory(controllerDir);
    if (packageKey) await fs.rm(path.join(dirs.packages, packageKey), { force: true });
    if (sourceKey) await fs.rm(path.join(dirs.private, 'source', sourceKey), { force: true });
    await prepared.cleanup();
    throw error;
  }
}

async function copyPreparedDirs(prepared: PreparedUpload, gameId: string): Promise<{ versionKey: string; controllerKey: string | null }> {
  const versionKey = `${gameId}/1`;
  const target = path.join(dirs.games, gameId, '1');
  await fs.mkdir(path.dirname(target), { recursive: true });
  await copyDirectory(prepared.stagingDir, target);
  let controllerKey: string | null = null;
  if (prepared.controllerStagingDir) {
    controllerKey = `controllers/${gameId}`;
    await copyDirectory(prepared.controllerStagingDir, path.join(dirs.controllers, gameId));
  }
  // Validate that the entry file actually landed in the published copy.
  const entryPath = path.join(target, prepared.entryFile);
  try {
    const stat = await fs.stat(entryPath);
    if (!stat.isFile()) throw new Error('not a file');
  } catch {
    await removeDirectory(path.join(dirs.games, gameId));
    if (controllerKey) await removeDirectory(path.join(dirs.controllers, gameId));
    throw new ApiError(500, 'The game entry file could not be prepared for publishing.', 'publish_failed');
  }
  return { versionKey, controllerKey };
}

async function insertGameRecord(
  tx: Queryable,
  input: {
    gameId: string;
    versionKey: string;
    controllerKey: string | null;
    prepared: PreparedUpload;
    meta: PreparedUpload['meta'];
    category: number;
    developerId: string | null;
    studioLabel: string;
    slug: string;
    published: boolean;
    featured?: boolean;
  },
): Promise<void> {
  await tx.query(
    `INSERT INTO games (
       id, slug, name, short_description, description, category_id, developer_id, studio_label,
       cover_key, banner_key, player_min, player_max, aspect_ratio, status, featured, published_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::game_status,$15,$16)`,
    [
      input.gameId,
      input.slug,
      input.meta.name,
      input.meta.shortDescription,
      input.meta.description,
      input.category,
      input.developerId,
      input.studioLabel,
      input.prepared.coverKey,
      input.prepared.bannerKey,
      input.meta.playerMin,
      input.meta.playerMax,
      input.meta.aspectRatio,
      input.published ? 'PUBLISHED' : 'UNPUBLISHED',
      input.featured ?? false,
      input.published ? new Date() : null,
    ],
  );
  for (const device of input.meta.devices) {
    await tx.query('INSERT INTO game_devices (game_id, device) VALUES ($1, $2::device_type)', [input.gameId, device]);
  }
  for (const method of input.meta.inputs) {
    await tx.query('INSERT INTO game_inputs (game_id, input) VALUES ($1, $2::input_method)', [input.gameId, method]);
  }
  for (const mode of input.meta.playModes) {
    await tx.query('INSERT INTO game_play_modes (game_id, mode) VALUES ($1, $2::play_mode)', [input.gameId, mode]);
  }
  const version = await tx.query<{ id: string }>(
    `INSERT INTO game_versions (game_id, version_no, storage_key, entry_file, package_bytes, checksum)
     VALUES ($1, 1, $2, $3, $4, $5) RETURNING id`,
    [input.gameId, input.versionKey, input.prepared.entryFile, input.prepared.packageBytes, input.prepared.checksum],
  );
  const versionId = version.rows[0]!.id;
  await tx.query(
    `INSERT INTO game_assets (game_id, version_id, kind, storage_key, sort_order) VALUES ($1,$2,'cover',$3,0)`,
    [input.gameId, versionId, input.prepared.coverKey],
  );
  await tx.query(
    `INSERT INTO game_assets (game_id, version_id, kind, storage_key, sort_order) VALUES ($1,$2,'banner',$3,0)`,
    [input.gameId, versionId, input.prepared.bannerKey],
  );
  for (let i = 0; i < input.prepared.screenshotKeys.length; i += 1) {
    await tx.query(
      `INSERT INTO game_assets (game_id, version_id, kind, storage_key, sort_order) VALUES ($1,$2,'screenshot',$3,$4)`,
      [input.gameId, versionId, input.prepared.screenshotKeys[i], i],
    );
  }
  if (input.meta.controllerConfig) {
    await tx.query(
      `INSERT INTO controller_configs (game_id, config, custom_controller_key, custom_controller_entry)
       VALUES ($1, $2::jsonb, $3, $4)`,
      [input.gameId, JSON.stringify(input.meta.controllerConfig), input.controllerKey, input.prepared.controllerEntry],
    );
  }
}

export async function publishSubmission(
  submissionId: string,
  adminId: string,
): Promise<{ gameId: string; slug: string; submission: SubmissionRow; notifications: NotificationRow[] }> {
  const db = await getDb();
  const initial = await db.query<SubmissionRow & { category_slug: string; developer_user_id: string; studio_name: string }>(
    `SELECT s.*, c.slug AS category_slug, d.user_id AS developer_user_id, d.studio_name
       FROM game_submissions s
       JOIN categories c ON c.id = s.category_id
       JOIN developers d ON d.id = s.developer_id
      WHERE s.id = $1`,
    [submissionId],
  );
  const submission = initial.rows[0];
  if (!submission) throw new ApiError(404, 'Submission not found.', 'not_found');
  if (submission.status !== 'PENDING_REVIEW') {
    throw new ApiError(409, 'Only submissions pending review can be published.', 'invalid_status');
  }

  const staged = await getDb().then((d) =>
    d.query<{ exists: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM game_submissions WHERE id = $1) AS exists`,
      [submissionId],
    ),
  );
  const submissionFiles = path.join(dirs.submissions, submissionId);
  const filesExist = await fs
    .stat(submissionFiles)
    .then((s) => s.isDirectory())
    .catch(() => false);
  if (!filesExist || !staged.rows[0]?.exists) {
    throw new ApiError(422, 'The stored build for this submission is missing. Ask the developer to resubmit.', 'build_missing');
  }

  const gameId = crypto.randomUUID();
  const versionKey = `${gameId}/1`;
  const target = path.join(dirs.games, gameId, '1');
  await fs.mkdir(path.dirname(target), { recursive: true });
  await copyDirectory(submissionFiles, target);
  let controllerKey: string | null = null;
  if (submission.controller_custom && submission.custom_controller_key) {
    controllerKey = `controllers/${gameId}`;
    await copyDirectory(path.join(dirs.controllers, submissionId), path.join(dirs.controllers, gameId));
  }

  try {
    const entryStat = await fs.stat(path.join(target, submission.package_entry));
    if (!entryStat.isFile()) throw new Error('entry missing');
  } catch {
    await removeDirectory(path.join(dirs.games, gameId));
    if (controllerKey) await removeDirectory(path.join(dirs.controllers, gameId));
    throw new ApiError(422, 'The stored build entry file is missing. Ask the developer to resubmit.', 'build_missing');
  }

  let slug = '';
  const notifications: NotificationRow[] = [];
  try {
    await withTransaction(async (tx) => {
      const locked = await tx.query<SubmissionRow>(
        `SELECT * FROM game_submissions WHERE id = $1 FOR UPDATE`,
        [submissionId],
      );
      const current = locked.rows[0];
      if (!current || current.status !== 'PENDING_REVIEW') {
        throw new ApiError(409, 'This submission has already been reviewed.', 'invalid_status');
      }
      slug = await uniqueSlug((current.slug || current.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')).slice(0, 64));
      const prepared: PreparedUpload = {
        meta: {
          name: current.name,
          shortDescription: current.short_description,
          description: current.description,
          categorySlug: submission.category_slug,
          playerMin: current.player_min,
          playerMax: current.player_max,
          devices: current.devices,
          inputs: current.inputs,
          playModes: current.play_modes,
          aspectRatio: current.aspect_ratio,
          entryFile: current.package_entry,
          controllerConfig: current.controller_config as any,
          slug,
        },
        validation: current.validation,
        coverKey: current.cover_key,
        bannerKey: current.banner_key,
        screenshotKeys: Array.isArray(current.screenshots) ? current.screenshots : [],
        packageBuffer: Buffer.alloc(0),
        packageBytes: Number(current.package_bytes),
        checksum: current.package_checksum,
        entryFile: current.package_entry,
        stagingDir: target,
        controllerStagingDir: null,
        controllerEntry: current.custom_controller_entry,
        customController: current.controller_custom,
        sourceBuffer: null,
        cleanup: async () => undefined,
      };
      await insertGameRecord(tx, {
        gameId,
        versionKey,
        controllerKey,
        prepared,
        meta: prepared.meta,
        category: current.category_id,
        developerId: current.developer_id,
        studioLabel: submission.studio_name,
        slug,
        published: true,
      });
      await tx.query(
        `UPDATE game_submissions SET status = 'APPROVED', game_id = $1, reviewed_at = now(), reviewed_by = $2, updated_at = now()
         WHERE id = $3 AND status = 'PENDING_REVIEW'`,
        [gameId, adminId, submissionId],
      );
      await tx.query(
        `INSERT INTO game_reviews (submission_id, admin_id, action, reason) VALUES ($1, $2, 'APPROVED', $3)`,
        [submissionId, adminId, 'Approved and published'],
      );
      const notification = await createNotification(
        tx,
        submission.developer_user_id,
        'SUBMISSION_APPROVED',
        'Your game is live',
        `${current.name} was approved and is now playable on Cartel Play.`,
        { submissionId, publicId: current.public_id, slug, gameId },
      );
      notifications.push(notification);
    });
  } catch (error) {
    await removeDirectory(path.join(dirs.games, gameId));
    if (controllerKey) await removeDirectory(path.join(dirs.controllers, gameId));
    throw error;
  }

  for (const n of notifications) pushNotification(n);
  catalogueEvents.publish({ action: 'published', slug, gameId });
  return { gameId, slug, submission: { ...submission, status: 'APPROVED', game_id: gameId }, notifications };
}

export async function rejectSubmission(
  submissionId: string,
  adminId: string,
  reasonInput: string,
): Promise<{ submission: SubmissionRow; notifications: NotificationRow[]; unpublishedSlug: string | null }> {
  const reason = reasonInput.trim();
  if (reason.length < 10) throw new ApiError(422, 'Include a rejection reason of at least 10 characters.', 'reason_required');
  if (reason.length > 1000) throw new ApiError(422, 'Rejection reason is too long.', 'reason_too_long');
  const db = await getDb();
  const initial = await db.query<SubmissionRow & { developer_user_id: string; game_slug: string | null }>(
    `SELECT s.*, d.user_id AS developer_user_id, g.slug AS game_slug
       FROM game_submissions s
       JOIN developers d ON d.id = s.developer_id
       LEFT JOIN games g ON g.id = s.game_id
      WHERE s.id = $1`,
    [submissionId],
  );
  const submission = initial.rows[0];
  if (!submission) throw new ApiError(404, 'Submission not found.', 'not_found');
  if (submission.status !== 'PENDING_REVIEW') {
    throw new ApiError(409, 'Only submissions pending review can be rejected.', 'invalid_status');
  }
  const notifications: NotificationRow[] = [];
  let unpublishedSlug: string | null = null;
  await withTransaction(async (tx) => {
    const locked = await tx.query<SubmissionRow>('SELECT * FROM game_submissions WHERE id = $1 FOR UPDATE', [submissionId]);
    const current = locked.rows[0];
    if (!current || current.status !== 'PENDING_REVIEW') throw new ApiError(409, 'This submission has already been reviewed.', 'invalid_status');
    await tx.query(
      `UPDATE game_submissions SET status = 'REJECTED', rejection_reason = $1, reviewed_at = now(), reviewed_by = $2, updated_at = now()
       WHERE id = $3 AND status = 'PENDING_REVIEW'`,
      [reason, adminId, submissionId],
    );
    await tx.query(
      `INSERT INTO game_reviews (submission_id, admin_id, action, reason) VALUES ($1, $2, 'REJECTED', $3)`,
      [submissionId, adminId, reason],
    );
    if (current.game_id) {
      const game = await tx.query<{ slug: string; status: string }>('SELECT slug, status FROM games WHERE id = $1', [current.game_id]);
      if (game.rows[0] && game.rows[0].status === 'PUBLISHED') {
        await tx.query(`UPDATE games SET status = 'UNPUBLISHED', updated_at = now() WHERE id = $1`, [current.game_id]);
        unpublishedSlug = game.rows[0].slug;
      }
    }
    const notification = await createNotification(
      tx,
      submission.developer_user_id,
      'SUBMISSION_REJECTED',
      'Submission needs changes',
      `${current.name} was not approved. Reason: ${reason}`,
      { submissionId, publicId: current.public_id, reason },
    );
    notifications.push(notification);
  });
  for (const n of notifications) pushNotification(n);
  if (unpublishedSlug) catalogueEvents.publish({ action: 'unpublished', slug: unpublishedSlug, gameId: submission.game_id ?? undefined });
  return { submission: { ...submission, status: 'REJECTED', rejection_reason: reason }, notifications, unpublishedSlug };
}

export async function createOfficialGame(
  prepared: PreparedUpload,
  adminUserId: string | null,
  options: { studioLabel?: string; featured?: boolean; published?: boolean } = {},
): Promise<{ gameId: string; slug: string; versionKey: string; entryFile: string; published: boolean }> {
  const gameId = crypto.randomUUID();
  const versionKey = `${gameId}/1`;
  const published = options.published !== false;
  const copy = await copyPreparedDirs(prepared, gameId);
  let category: number;
  try {
    category = await categoryId(prepared.meta.categorySlug);
  } catch (error) {
    await removeDirectory(path.join(dirs.games, gameId));
    if (copy.controllerKey) await removeDirectory(path.join(dirs.controllers, gameId));
    await prepared.cleanup();
    throw error;
  }
  let slug = '';
  try {
    await withTransaction(async (tx) => {
      slug = await uniqueSlug(prepared.meta.slug);
      await insertGameRecord(tx, {
        gameId,
        versionKey: copy.versionKey,
        controllerKey: copy.controllerKey,
        prepared,
        meta: { ...prepared.meta, slug },
        category,
        developerId: null,
        studioLabel: options.studioLabel ?? 'Cartel Studio',
        slug,
        published,
        featured: options.featured ?? false,
      });
    });
    await savePackage(prepared.packageBuffer, gameId);
    if (prepared.sourceBuffer) await savePrivateSource(prepared.sourceBuffer, gameId);
  } catch (error) {
    await removeDirectory(path.join(dirs.games, gameId));
    if (copy.controllerKey) await removeDirectory(path.join(dirs.controllers, gameId));
    await prepared.cleanup();
    throw error;
  }
  await prepared.cleanup({ keepAssets: true });
  if (published) catalogueEvents.publish({ action: 'published', slug, gameId });
  return { gameId, slug, versionKey, entryFile: prepared.entryFile, published };
}

export async function submissionForPreview(submissionId: string): Promise<{ id: string; status: string; developer_id: string } | null> {
  const db = await getDb();
  const rows = await db.query<{ id: string; status: string; developer_id: string }>(
    'SELECT id, status, developer_id FROM game_submissions WHERE id = $1',
    [submissionId],
  );
  return rows.rows[0] ?? null;
}

// Used by the seed script to install starter games through the same validated storage pipeline.
export async function importFixtureGame(input: {
  fields: Record<string, unknown>;
  files: Record<string, Express.Multer.File[]>;
  featured?: boolean;
}): Promise<{ gameId: string; slug: string; versionKey: string; entryFile: string; published: boolean }> {
  const { prepareUpload } = await import('./uploads.js');
  const prepared = await prepareUpload(input.fields, input.files, {});
  return createOfficialGame(prepared, null, { featured: input.featured });
}

export { extractPackage };

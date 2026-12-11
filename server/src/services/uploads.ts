import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { z } from 'zod';
import type { Request } from 'express';
import { getDb } from '../db/index.js';
import { ApiError, cleanText, getSettings, slugify } from '../lib/http.js';
import { parseControllerConfig, type ControllerConfig } from '../lib/controller-config.js';
import {
  dirs,
  extractPackage,
  normalizeEntryPath,
  saveImage,
  removeKey,
  validateGamePackage,
  type PackageValidation,
} from '../lib/storage.js';

export const PLAY_MODES = ['SOLO', 'LOCAL_MULTIPLAYER', 'BIG_SCREEN'] as const;
export const DEVICES = ['DESKTOP', 'TABLET', 'MOBILE'] as const;
export const INPUTS = ['KEYBOARD', 'MOUSE', 'TOUCH', 'GAME_CONTROLLER'] as const;

function parseList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value !== 'string' || !value.trim()) return [];
  const text = value.trim();
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      throw new ApiError(422, 'A list field was not valid JSON.');
    }
  }
  return text.split(',').map((s) => s.trim()).filter(Boolean);
}

const uploadMetaSchema = z
  .object({
    name: z.string().trim().min(2, 'Game name must be at least 2 characters.').max(60, 'Game name is too long.'),
    shortDescription: z
      .string()
      .trim()
      .min(10, 'Short description must be at least 10 characters.')
      .max(160, 'Short description must be 160 characters or fewer.'),
    description: z.string().trim().min(30, 'Description must be at least 30 characters.').max(6000),
    categorySlug: z.string().trim().min(1, 'Choose a category.'),
    playerMin: z.coerce.number().int().min(1).max(8),
    playerMax: z.coerce.number().int().min(1).max(8),
    devices: z.array(z.enum(DEVICES)).min(1, 'Choose at least one supported device.'),
    inputs: z.array(z.enum(INPUTS)).min(1, 'Choose at least one supported input method.'),
    playModes: z.array(z.enum(PLAY_MODES)).min(1, 'Choose at least one play mode.'),
    aspectRatio: z
      .string()
      .trim()
      .regex(/^\d{1,4}\s*\/\s*\d{1,4}$/, 'Aspect ratio must look like 16 / 9.'),
    entryFile: z.string().trim().max(200).optional(),
    controllerConfig: z.string().max(4000).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.playerMax < value.playerMin) {
      ctx.addIssue({ code: 'custom', path: ['playerMax'], message: 'Maximum players cannot be lower than minimum players.' });
    }
    if (value.playerMax > 1 && !value.playModes.some((m) => m !== 'SOLO')) {
      ctx.addIssue({
        code: 'custom',
        path: ['playModes'],
        message: 'Games with more than one player need Big Screen or local multiplayer selected.',
      });
    }
    if (value.playModes.includes('BIG_SCREEN') && value.playerMax < 2) {
      ctx.addIssue({ code: 'custom', path: ['playerMax'], message: 'Big Screen games need room for at least 2 players.' });
    }
    if (value.devices.includes('MOBILE') && !value.inputs.includes('TOUCH')) {
      ctx.addIssue({ code: 'custom', path: ['inputs'], message: 'Mobile games must support touch input.' });
    }
    const [w, h] = value.aspectRatio.split('/').map((n) => Number(n.trim()));
    if (!w || !h || w / h < 0.4 || w / h > 3.5) {
      ctx.addIssue({ code: 'custom', path: ['aspectRatio'], message: 'Aspect ratio is outside the supported range.' });
    }
    if (value.playModes.includes('BIG_SCREEN')) {
      const config = value.controllerConfig?.trim();
      if (config) {
        try {
          const parsed = JSON.parse(config);
          parseControllerConfig(parsed);
        } catch (error) {
          ctx.addIssue({
            code: 'custom',
            path: ['controllerConfig'],
            message: error instanceof Error ? error.message : 'Controller configuration is invalid.',
          });
        }
      }
    }
  });

export interface UploadMeta {
  name: string;
  shortDescription: string;
  description: string;
  categorySlug: string;
  playerMin: number;
  playerMax: number;
  devices: string[];
  inputs: string[];
  playModes: string[];
  aspectRatio: string;
  entryFile: string;
  controllerConfig: ControllerConfig | null;
  slug: string;
}

export interface PreparedUpload {
  meta: UploadMeta;
  validation: PackageValidation;
  coverKey: string;
  bannerKey: string;
  screenshotKeys: string[];
  packageBuffer: Buffer;
  packageBytes: number;
  checksum: string;
  entryFile: string;
  stagingDir: string;
  controllerStagingDir: string | null;
  controllerEntry: string | null;
  customController: boolean;
  sourceBuffer: Buffer | null;
  // `keepAssets` removes only the private staging directories, leaving the
  // already-published artwork in storage/assets intact.
  cleanup: (options?: { keepAssets?: boolean }) => Promise<void>;
}

function fileOf(files: Record<string, Express.Multer.File[]>, field: string): Express.Multer.File | null {
  return files[field]?.[0] ?? null;
}

export async function resolveUploadMeta(fields: Record<string, unknown>): Promise<Omit<UploadMeta, 'slug' | 'entryFile'>> {
  const raw = {
    name: cleanText(fields.name, 60),
    shortDescription: cleanText(fields.shortDescription, 160),
    description: cleanText(fields.description, 6000),
    categorySlug: cleanText(fields.categorySlug, 50),
    playerMin: fields.playerMin,
    playerMax: fields.playerMax,
    devices: parseList(fields.devices),
    inputs: parseList(fields.inputs),
    playModes: parseList(fields.playModes),
    aspectRatio: cleanText(fields.aspectRatio, 20) || '16 / 9',
    entryFile: cleanText(fields.entryFile, 200),
    controllerConfig: cleanText(fields.controllerConfig, 4000),
  };
  const result = uploadMetaSchema.safeParse(raw);
  if (!result.success) {
    const errors = result.error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    throw new ApiError(422, 'Some game details are invalid.', 'validation_failed', { fieldErrors: errors });
  }
  const data = result.data;
  const db = await getDb();
  const category = await db.query<{ id: number; slug: string }>('SELECT id FROM categories WHERE slug = $1', [data.categorySlug]);
  if (!category.rows[0]) throw new ApiError(422, 'Choose a valid category.', 'validation_failed');
  let controllerConfig: ControllerConfig | null = null;
  if (data.playModes.includes('BIG_SCREEN')) {
    controllerConfig = parseControllerConfig(data.controllerConfig ? JSON.parse(data.controllerConfig) : undefined);
  } else if (data.controllerConfig) {
    controllerConfig = parseControllerConfig(JSON.parse(data.controllerConfig));
  }
  return {
    name: data.name,
    shortDescription: data.shortDescription,
    description: data.description,
    categorySlug: data.categorySlug,
    playerMin: data.playerMin,
    playerMax: data.playerMax,
    devices: [...new Set(data.devices)],
    inputs: [...new Set(data.inputs)],
    playModes: [...new Set(data.playModes)],
    aspectRatio: data.aspectRatio.replace(/\s+/g, ' '),
    controllerConfig,
  };
}

export async function prepareUpload(
  fields: Record<string, unknown>,
  files: Record<string, Express.Multer.File[]>,
  existing: { name?: string; slug?: string; entryFile?: string } = {},
  options: { skipSubmissionsCheck?: boolean } = {},
): Promise<PreparedUpload> {
  const settings = await getSettings();
  if (!settings.submissions_enabled && !options.skipSubmissionsCheck) {
    throw new ApiError(503, 'Game submissions are temporarily closed.', 'submissions_closed');
  }
  const metaBase = await resolveUploadMeta(fields);
  const meta: UploadMeta = {
    ...metaBase,
    slug: existing.slug ?? slugify(metaBase.name),
    entryFile: '',
  };
  if (!meta.slug) throw new ApiError(422, 'Game name must include letters or numbers.', 'validation_failed');

  const packageFile = fileOf(files, 'package');
  if (!packageFile) throw new ApiError(422, 'Upload your game build as a ZIP file.', 'validation_failed');
  const maxBytes = Math.min(80, settings.max_upload_mb) * 1024 * 1024;
  if (packageFile.size > maxBytes) {
    throw new ApiError(413, `The game ZIP must be ${Math.min(80, settings.max_upload_mb)} MB or smaller.`, 'upload_too_large');
  }
  if (!packageFile.buffer.slice(0, 4).equals(Buffer.from('PK\u0003\u0004'))) {
    throw new ApiError(422, 'The game build must be a valid ZIP archive.', 'validation_failed');
  }
  const requestedEntry = normalizeEntryPath(cleanText(fields.entryFile, 200) || existing.entryFile || 'index.html');
  const validation = validateGamePackage(packageFile.buffer, requestedEntry);
  if (!validation.ok) {
    throw new ApiError(422, 'The game package did not pass validation.', 'package_invalid', { validation });
  }
  meta.entryFile = validation.entryFile;

  const coverFile = fileOf(files, 'cover');
  const bannerFile = fileOf(files, 'banner');
  if (!coverFile) throw new ApiError(422, 'Upload a cover image for the game card.', 'validation_failed');
  if (!bannerFile) throw new ApiError(422, 'Upload a wide banner image for the game page.', 'validation_failed');

  const sourceFile = fileOf(files, 'source');
  if (sourceFile && !sourceFile.buffer.slice(0, 4).equals(Buffer.from('PK\u0003\u0004'))) {
    throw new ApiError(422, 'The optional source bundle must be a ZIP file.', 'validation_failed');
  }

  const savedAssets: string[] = [];
  const stagingId = crypto.randomUUID();
  const stagingDir = path.join(dirs.private, 'staging', stagingId);
  let controllerStagingDir: string | null = null;
  let controllerEntry: string | null = null;
  let customController = false;
  const cleanup = async (options: { keepAssets?: boolean } = {}): Promise<void> => {
    if (!options.keepAssets) await Promise.all(savedAssets.map((key) => removeKey(key)));
    await fs.rm(stagingDir, { recursive: true, force: true });
    if (controllerStagingDir) await fs.rm(controllerStagingDir, { recursive: true, force: true });
  };

  try {
    const coverKey = await saveImage(coverFile.buffer, `cover-${meta.slug}`);
    savedAssets.push(coverKey);
    const bannerKey = await saveImage(bannerFile.buffer, `banner-${meta.slug}`);
    savedAssets.push(bannerKey);
    const screenshotKeys: string[] = [];
    for (const shot of (files.screenshots ?? []).slice(0, 5)) {
      const key = await saveImage(shot.buffer, `shot-${meta.slug}`);
      savedAssets.push(key);
      screenshotKeys.push(key);
    }

    const controllerFile = fileOf(files, 'controller');
    if (controllerFile) {
      customController = true;
      const controllerValidation = validateGamePackage(controllerFile.buffer, 'index.html');
      if (!controllerValidation.ok) {
        throw new ApiError(422, 'The custom controller package did not pass validation.', 'controller_invalid', {
          validation: controllerValidation,
        });
      }
      controllerEntry = controllerValidation.entryFile;
      controllerStagingDir = path.join(dirs.private, 'staging', `${stagingId}-controller`);
      await extractPackage(controllerFile.buffer, controllerStagingDir);
    } else if (meta.playModes.includes('BIG_SCREEN') && !meta.controllerConfig) {
      meta.controllerConfig = { version: 1, layout: 'joystick', buttons: [{ id: 'a', label: 'A' }] };
    }

    await fs.mkdir(stagingDir, { recursive: true });
    await extractPackage(packageFile.buffer, stagingDir);

    return {
      meta,
      validation,
      coverKey,
      bannerKey,
      screenshotKeys,
      packageBuffer: packageFile.buffer,
      packageBytes: packageFile.size,
      checksum: validation.checksum,
      entryFile: validation.entryFile,
      stagingDir,
      controllerStagingDir,
      controllerEntry,
      customController,
      sourceBuffer: sourceFile?.buffer ?? null,
      cleanup,
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

export async function uniqueSlug(base: string): Promise<string> {
  const db = await getDb();
  let candidate = base;
  for (let i = 0; i < 50; i += 1) {
    const existingGame = await db.query('SELECT 1 FROM games WHERE slug = $1', [candidate]);
    if (!existingGame.rows.length) {
      return candidate;
    }
    candidate = `${base}-${i + 2}`;
  }
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

export function submissionPublicId(): string {
  const year = new Date().getFullYear();
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) suffix += alphabet[crypto.randomInt(alphabet.length)];
  return `CP-${year}-${suffix}`;
}

export function uploadMiddlewareFields(req: Request): Record<string, Express.Multer.File[]> {
  return (req.files as Record<string, Express.Multer.File[]> | undefined) ?? {};
}

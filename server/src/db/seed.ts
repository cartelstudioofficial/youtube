import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { getDb } from './index.js';
import { dirs, ensureStorage, saveImage } from '../lib/storage.js';
import { hashPassword } from '../lib/auth.js';
import { importFixtureGame, insertSubmission } from '../services/publishing.js';
import { prepareUpload } from '../services/uploads.js';

const fixturesDir = path.resolve(process.cwd(), '..', 'fixtures');

interface FixtureMeta {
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
  featured?: boolean;
  submissionOnly?: boolean;
  controllerConfig?: unknown;
}

function file(buffer: Buffer, fieldname: string): any {
  return { buffer, size: buffer.length, fieldname, originalname: fieldname };
}

async function assetExists(key: string | null): Promise<boolean> {
  if (!key) return false;
  try {
    await fs.access(path.join(dirs.assets, key));
    return true;
  } catch {
    return false;
  }
}

async function ensureUser(email: string, password: string, displayName: string, roles: string[]) {
  const db = await getDb();
  const existing = await db.query<{ id: string }>('SELECT id FROM users WHERE lower(email) = $1', [email]);
  let id: string;
  if (existing.rows[0]) {
    id = existing.rows[0].id;
    await db.query('UPDATE users SET password_hash = $1, display_name = $2, status = $3 WHERE id = $4', [
      await hashPassword(password),
      displayName,
      'ACTIVE',
      id,
    ]);
  } else {
    const inserted = await db.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, display_name) VALUES ($1,$2,$3) RETURNING id`,
      [email, await hashPassword(password), displayName],
    );
    id = inserted.rows[0]!.id;
  }
  for (const role of roles) {
    await db.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, role]);
  }
  return id;
}

async function main(): Promise<void> {
  await ensureStorage();
  const db = await getDb();
  console.log('[seed] database ready');

  if (!config.seedAdminEmail || !config.seedAdminPassword) {
    console.warn('[seed] SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set; skipping admin account');
  } else {
    await ensureUser(config.seedAdminEmail, config.seedAdminPassword, 'Cartel Admin', ['USER', 'ADMIN', 'SUPER_ADMIN']);
    console.log(`[seed] super admin ready: ${config.seedAdminEmail}`);
  }

  let developerId: string | null = null;
  if (config.seedDeveloperEmail && config.seedDeveloperPassword) {
    const userId = await ensureUser(config.seedDeveloperEmail, config.seedDeveloperPassword, 'Demo Studio', ['USER', 'DEVELOPER']);
    const existing = await db.query<{ id: string }>('SELECT id FROM developers WHERE user_id = $1', [userId]);
    if (existing.rows[0]) {
      developerId = existing.rows[0].id;
      await db.query(`UPDATE developers SET studio_name = 'Demo Studio', status = 'ACTIVE' WHERE id = $1`, [developerId]);
    } else {
      const inserted = await db.query<{ id: string }>(
        `INSERT INTO developers (user_id, studio_name, bio) VALUES ($1, 'Demo Studio', 'A demo developer account for testing the Cartel Play submission pipeline.') RETURNING id`,
        [userId],
      );
      developerId = inserted.rows[0]!.id;
    }
    console.log(`[seed] developer ready: ${config.seedDeveloperEmail}`);
  }

  const metaFiles = (await fs.readdir(path.join(fixturesDir, 'meta'))).filter((f) => f.endsWith('.json')).sort();
  let published = 0;
  let pending = 0;
  for (const metaFile of metaFiles) {
    const slug = metaFile.replace(/\.json$/, '');
    const meta = JSON.parse(await fs.readFile(path.join(fixturesDir, 'meta', metaFile), 'utf8')) as FixtureMeta;
    const zip = await fs.readFile(path.join(fixturesDir, 'build', `${slug}.zip`));
    const cover = await fs.readFile(path.join(fixturesDir, 'covers', `${slug}-cover.svg`));
    const banner = await fs.readFile(path.join(fixturesDir, 'covers', `${slug}-banner.svg`));
    const fields: Record<string, unknown> = {
      name: meta.name,
      shortDescription: meta.shortDescription,
      description: meta.description,
      categorySlug: meta.categorySlug,
      playerMin: String(meta.playerMin),
      playerMax: String(meta.playerMax),
      devices: JSON.stringify(meta.devices),
      inputs: JSON.stringify(meta.inputs),
      playModes: JSON.stringify(meta.playModes),
      aspectRatio: meta.aspectRatio,
      entryFile: meta.entryFile,
    };
    if (meta.controllerConfig) fields.controllerConfig = JSON.stringify(meta.controllerConfig);
    const files = {
      package: [file(zip, 'package')],
      cover: [file(cover, 'cover')],
      banner: [file(banner, 'banner')],
    };

    if (meta.submissionOnly) {
      if (!developerId) {
        console.warn(`[seed] no developer account, skipping pending sample ${slug}`);
        continue;
      }
      const existing = await db.query(
        `SELECT 1 FROM game_submissions s JOIN developers d ON d.id = s.developer_id WHERE s.name = $1 AND d.id = $2`,
        [meta.name, developerId],
      );
      if (existing.rows.length) {
        console.log(`[seed] sample submission already exists: ${meta.name}`);
        continue;
      }
      const prepared = await prepareUpload(fields, files);
      await insertSubmission(prepared, developerId);
      pending += 1;
      console.log(`[seed] queued sample submission: ${meta.name}`);
      continue;
    }

    const existing = await db.query<{ id: string; cover_key: string | null; banner_key: string | null }>(
      'SELECT id, cover_key, banner_key FROM games WHERE slug = $1',
      [slug],
    );
    if (existing.rows.length) {
      const row = existing.rows[0]!;
      const missingCover = !(await assetExists(row.cover_key));
      const missingBanner = !(await assetExists(row.banner_key));
      if (missingCover || missingBanner) {
        const coverKey = missingCover ? await saveImage(cover, `cover-${slug}`) : row.cover_key;
        const bannerKey = missingBanner ? await saveImage(banner, `banner-${slug}`) : row.banner_key;
        await db.query('UPDATE games SET cover_key = $1, banner_key = $2 WHERE id = $3', [coverKey, bannerKey, row.id]);
        console.log(`[seed] repaired artwork for: ${meta.name}`);
      } else {
        console.log(`[seed] game already exists: ${meta.name}`);
      }
      continue;
    }
    await importFixtureGame({ fields, files, featured: meta.featured });
    published += 1;
    console.log(`[seed] published: ${meta.name}`);
  }

  const counts = await db.query<{ games: string; subs: string; users: string }>(
    `SELECT (SELECT count(*) FROM games)::text AS games,
            (SELECT count(*) FROM game_submissions WHERE status = 'PENDING_REVIEW')::text AS subs,
            (SELECT count(*) FROM users)::text AS users`,
  );
  console.log(
    `[seed] done. ${published} new published games, ${pending} new pending submissions. ` +
      `Totals: ${counts.rows[0]!.games} games, ${counts.rows[0]!.subs} pending, ${counts.rows[0]!.users} users.`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('[seed] failed', error);
    process.exit(1);
  });

/**
 * One-off maintenance import for the studio's own games.
 *
 * These titles were published on this machine before the catalogue database was
 * rebuilt. Their validated builds still live in `storage/games/<gameId>/1`, so
 * this script re-registers the existing builds (plus the freshly built Wizard
 * Chess 3D bundle) instead of re-uploading the source archives.
 *
 * Run with the API stopped so the embedded database is not locked:
 *   npm run import:user-games -w server
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { getDb, withTransaction, closeDb } from './index.js';
import { config } from '../config.js';

interface GameSpec {
  slug: string;
  name: string;
  titleMatch: RegExp;
  /** Explicit storage directory id when the title is ambiguous or newly built. */
  dirId?: string;
  shortDescription: string;
  description: string;
  category: string;
  playerMin: number;
  playerMax: number;
  devices: string[];
  inputs: string[];
  playModes: string[];
  aspectRatio: string;
  featured: boolean;
  /** Hint shown above the phone controller in Big Screen mode. */
  controllerHints?: string;
  /** Artwork sources used when no published asset exists yet. */
  artwork?: { cover?: string; banner?: string };
}

const specs: GameSpec[] = [
  {
    slug: 'sparrow-sim',
    name: 'Sparrow Sim',
    titleMatch: /sparrow/i,
    shortDescription: 'Take flight as a house sparrow exploring a sunlit storybook neighborhood.',
    description:
      "Take flight as a curious house sparrow who escapes an artist's sunlit attic studio to explore a vibrant, four-block storybook European neighborhood. Swoop across rooftops, canal quays and bustling bistro terraces to complete twelve playful mischief and heartwarming deeds.",
    category: 'arcade',
    playerMin: 1,
    playerMax: 1,
    devices: ['DESKTOP', 'TABLET', 'MOBILE'],
    inputs: ['KEYBOARD', 'MOUSE', 'TOUCH'],
    playModes: ['SOLO', 'BIG_SCREEN'],
    aspectRatio: '16 / 9',
    featured: true,
    controllerHints: 'Stick flies · A hop / take off · B peck · X chirp · Y dive · right stick looks.',
  },
  {
    slug: 'desk-racer',
    name: 'Desk Racer',
    titleMatch: /desk racer/i,
    shortDescription: 'Miniature desk-coaster time trials in a fully 3D office world.',
    description:
      'Miniature desk-coaster time-trial racing game in Three.js. Weave a tiny car through staplers, coffee cups and keyboard canyons, chase clean lines and shave milliseconds off every lap across multiple camera views.',
    category: 'arcade',
    playerMin: 1,
    playerMax: 1,
    devices: ['DESKTOP', 'TABLET', 'MOBILE'],
    inputs: ['KEYBOARD', 'TOUCH'],
    playModes: ['SOLO', 'BIG_SCREEN'],
    aspectRatio: '16 / 9',
    featured: true,
    controllerHints: 'Stick steers · A accelerate · B brake · X reset · Y camera · shoulders shift.',
  },
  {
    slug: 'sky-delivery-rush',
    name: 'Sky Delivery Rush',
    titleMatch: /sky delivery/i,
    shortDescription: 'Pilot a delivery drone through a stylised 3D skyline at full throttle.',
    description:
      'Futuristic 3D aerial drone delivery arcade game featuring 100 missions, endless mode, dynamic weather, an upgradeable drone fleet, daily rewards and AI tactical dispatch. Thread the towers, beat the clock and keep every parcel intact.',
    category: 'action',
    playerMin: 1,
    playerMax: 1,
    devices: ['DESKTOP', 'TABLET', 'MOBILE'],
    inputs: ['KEYBOARD', 'MOUSE', 'TOUCH', 'GAME_CONTROLLER'],
    playModes: ['SOLO', 'BIG_SCREEN'],
    aspectRatio: '16 / 9',
    featured: true,
    controllerHints: 'Pad flies · A boost · B ascend · X restart · Y camera · right stick looks.',
  },
  {
    slug: 'pelican-campus-quest',
    name: 'Pelican Campus Quest',
    titleMatch: /pelican campus/i,
    shortDescription: 'Open-world 3D campus adventure on a bicycle, with a pelican hero.',
    description:
      'Mountain View open-world 3D bicycle game. Hunt sixteen TPUs, break out of the gym, free-roam the campus or follow the story auto-pilot, all wrapped in a WebAudio soundtrack and a cast of larger-than-life campus characters.',
    category: 'arcade',
    playerMin: 1,
    playerMax: 1,
    devices: ['DESKTOP', 'TABLET', 'MOBILE'],
    inputs: ['KEYBOARD', 'MOUSE', 'TOUCH', 'GAME_CONTROLLER'],
    playModes: ['SOLO', 'BIG_SCREEN'],
    aspectRatio: '16 / 9',
    featured: true,
    controllerHints: 'Stick rides · A hop · B bell · X camera · Y map · right stick looks around.',
  },
  {
    slug: 'cartel-war',
    name: 'CARTEL WAR',
    titleMatch: /cartel war/i,
    dirId: 'a3f8d1c4-6b2e-4f7a-9c10-2d84e5b6f901',
    shortDescription: '3D tactical team deathmatch with bots, four maps and full loadouts.',
    description:
      'CARTEL WAR is a fast 3D tactical team-deathmatch shooter built for the big screen. Pick an operator and a loadout, drop into four hand-built maps and fight alongside bot squadmates across team deathmatch, offline skirmishes and private lobbies. The big screen renders the match while your phone supplies the stick, triggers and camera.',
    category: 'action',
    playerMin: 1,
    playerMax: 1,
    devices: ['DESKTOP', 'TABLET', 'MOBILE'],
    inputs: ['KEYBOARD', 'MOUSE', 'TOUCH', 'GAME_CONTROLLER'],
    playModes: ['SOLO', 'BIG_SCREEN'],
    aspectRatio: '16 / 9',
    featured: true,
    controllerHints: 'Left stick moves · right stick looks · A fires · B jumps · X reloads · Y crouches.',
    artwork: {
      cover: '.data/custom-fixtures/cartel-war-cover.svg',
      banner: '.data/custom-fixtures/cartel-war-banner.svg',
    },
  },
  {
    slug: 'wizard-chess-3d',
    name: 'Wizard Chess 3D',
    titleMatch: /wizard chess/i,
    dirId: 'a7f05a03-0251-4dab-955a-9bc2db2e00e7',
    shortDescription: 'Gothic cathedral chess with sculpted stone armies and shatter physics.',
    description:
      'Interactive 3D gothic cathedral wizard chess: sculpted stone pieces, cinematic melee captures, stone shatter physics and single-player AI. Play head-to-head on one screen or take the whole board to the big screen.',
    category: 'puzzle',
    playerMin: 1,
    playerMax: 2,
    devices: ['DESKTOP', 'TABLET', 'MOBILE'],
    inputs: ['MOUSE', 'TOUCH', 'KEYBOARD'],
    playModes: ['SOLO', 'LOCAL_MULTIPLAYER', 'BIG_SCREEN'],
    aspectRatio: '16 / 9',
    featured: true,
    controllerHints: 'Right stick orbits the camera · Trackpad taps the board · A confirms.',
    artwork: {
      cover: '.data/custom-fixtures/wizard-chess-3d-cover.svg',
      banner: '.data/custom-fixtures/wizard-chess-3d-banner.svg',
    },
  },
];

async function listFiles(dir: string, base = dir): Promise<{ rel: string; size: number }[]> {
  const out: { rel: string; size: number }[] = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await listFiles(full, base)));
    } else if (entry.isFile()) {
      const stat = await fs.stat(full);
      out.push({ rel: path.relative(base, full).split(path.sep).join('/'), size: stat.size });
    }
  }
  return out;
}

async function findGameDir(spec: GameSpec): Promise<string | null> {
  if (spec.dirId) {
    const dir = path.join(config.storageDir, 'games', spec.dirId, '1');
    return (await fs.stat(path.join(dir, 'index.html')).then(() => true).catch(() => false)) ? spec.dirId : null;
  }
  const root = path.join(config.storageDir, 'games');
  for (const entry of await fs.readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const indexPath = path.join(root, entry.name, '1', 'index.html');
    const html = await fs.readFile(indexPath, 'utf8').catch(() => null);
    if (!html) continue;
    const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1] ?? '';
    if (spec.titleMatch.test(title)) return entry.name;
  }
  return null;
}

async function assetWithPrefix(prefix: string): Promise<string | null> {
  const dir = path.join(config.storageDir, 'assets');
  for (const name of await fs.readdir(dir)) {
    if (name.startsWith(prefix)) return name;
  }
  return null;
}

async function ensureArtwork(spec: GameSpec, kind: 'cover' | 'banner'): Promise<string> {
  const prefix = `${kind}-${spec.slug}-`;
  const existing = await assetWithPrefix(prefix);
  if (existing) return existing;
  const source = spec.artwork?.[kind];
  if (!source) throw new Error(`${spec.name}: no ${kind} artwork available`);
  // Spec paths are relative to the repository root, not the server workspace.
  const root = path.resolve(config.storageDir, '..');
  const buffer = await fs.readFile(path.resolve(root, source));
  const ext = path.extname(source).toLowerCase();
  const key = `${prefix}${crypto.randomUUID()}${ext}`;
  await fs.mkdir(path.join(config.storageDir, 'assets'), { recursive: true });
  await fs.writeFile(path.join(config.storageDir, 'assets', key), buffer);
  return key;
}

const GAMEPAD_CONFIG_BUTTONS: [string, string][] = [
  ['lt', 'LT'],
  ['lb', 'LB'],
  ['rt', 'RT'],
  ['rb', 'RB'],
  ['y', 'Y'],
  ['x', 'X'],
  ['b', 'B'],
  ['a', 'A'],
  ['guide', 'Guide'],
  ['back', 'Back'],
  ['start', 'Start'],
];

function gamepadControllerConfig(hints: string) {
  return {
    version: 1,
    layout: 'gamepad',
    accent: '#35e6ff',
    buttons: GAMEPAD_CONFIG_BUTTONS.map(([id, label]) => ({ id, label })),
    hints: hints.slice(0, 140),
  };
}

async function upsertControllerConfig(gameId: string, spec: GameSpec): Promise<void> {
  if (!spec.playModes.includes('BIG_SCREEN')) return;
  const config = gamepadControllerConfig(
    spec.controllerHints ?? 'Left stick moves · right stick looks · face buttons act.',
  );
  await withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO controller_configs (game_id, config) VALUES ($1, $2::jsonb)
       ON CONFLICT (game_id) DO UPDATE SET config = EXCLUDED.config, updated_at = now()`,
      [gameId, JSON.stringify(config)],
    );
  });
}

async function main(): Promise<void> {
  const db = await getDb();
  let added = 0;
  let skipped = 0;

  for (const spec of specs) {
    const existing = await db.query<{ id: string }>('SELECT id FROM games WHERE slug = $1', [spec.slug]);
    const dirId = await findGameDir(spec);
    if (existing.rows.length) {
      const existingId = existing.rows[0]!.id;
      await upsertControllerConfig(existingId, spec);
      console.log(`[games] ${spec.name}: already registered, controller refreshed`);
      skipped += 1;
      continue;
    }
    if (!dirId) {
      console.warn(`[games] ${spec.name}: build directory not found, skipping`);
      skipped += 1;
      continue;
    }

    const buildDir = path.join(config.storageDir, 'games', dirId, '1');
    const files = await listFiles(buildDir);
    const packageBytes = files.reduce((sum, file) => sum + file.size, 0);
    const checksum = crypto
      .createHash('sha256')
      .update(files.map((f) => `${f.rel}:${f.size}`).sort().join('\n'))
      .digest('hex');

    const coverKey = await ensureArtwork(spec, 'cover');
    const bannerKey = await ensureArtwork(spec, 'banner');
    const versionId = crypto.randomUUID();

    await withTransaction(async (tx) => {
      const category = await tx.query<{ id: number }>(
        'SELECT id FROM categories WHERE slug = $1',
        [spec.category],
      );
      const categoryId = category.rows[0]?.id;
      if (!categoryId) throw new Error(`Unknown category ${spec.category}`);

      await tx.query(
        `INSERT INTO games (
           id, slug, name, short_description, description, category_id, developer_id, studio_label,
           cover_key, banner_key, player_min, player_max, aspect_ratio, status, featured, published_at
         ) VALUES ($1,$2,$3,$4,$5,$6,NULL,'CARTEL STUDIO',$7,$8,$9,$10,$11,'PUBLISHED',$12, now())`,
        [
          dirId,
          spec.slug,
          spec.name,
          spec.shortDescription,
          spec.description,
          categoryId,
          coverKey,
          bannerKey,
          spec.playerMin,
          spec.playerMax,
          spec.aspectRatio,
          spec.featured,
        ],
      );

      for (const device of spec.devices) {
        await tx.query('INSERT INTO game_devices (game_id, device) VALUES ($1, $2::device_type)', [dirId, device]);
      }
      for (const input of spec.inputs) {
        await tx.query('INSERT INTO game_inputs (game_id, input) VALUES ($1, $2::input_method)', [dirId, input]);
      }
      for (const mode of spec.playModes) {
        await tx.query('INSERT INTO game_play_modes (game_id, mode) VALUES ($1, $2::play_mode)', [dirId, mode]);
      }

      await tx.query(
        `INSERT INTO game_versions (id, game_id, version_no, storage_key, entry_file, package_bytes, checksum)
         VALUES ($1, $2, 1, $3, 'index.html', $4, $5)`,
        [versionId, dirId, `${dirId}/1`, packageBytes, checksum],
      );

      await tx.query(
        `INSERT INTO game_assets (game_id, version_id, kind, storage_key, sort_order)
         VALUES ($1, $2, 'cover', $3, 0), ($1, $2, 'banner', $4, 0)`,
        [dirId, versionId, coverKey, bannerKey],
      );

      if (spec.playModes.includes('BIG_SCREEN')) {
        await tx.query(
          `INSERT INTO controller_configs (game_id, config) VALUES ($1, $2::jsonb)`,
          [dirId, JSON.stringify(gamepadControllerConfig(spec.controllerHints ?? 'Left stick moves · right stick looks · face buttons act.'))],
        );
      }
    });

    console.log(
      `[games] ${spec.name}: registered (${dirId}, ${files.length} files, ${(packageBytes / 1024 / 1024).toFixed(1)} MB)`,
    );
    added += 1;
  }

  console.log(`[games] done. ${added} added, ${skipped} skipped.`);
  await closeDb();
}

main().catch(async (error) => {
  console.error('[games] failed', error);
  await closeDb().catch(() => undefined);
  process.exitCode = 1;
});

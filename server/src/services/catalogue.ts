import { getDb } from '../db/index.js';
import { config } from '../config.js';
import { GAME_SELECT, toGameDto, type GameDto, type GameRow } from '../lib/dto.js';

export interface ListOptions {
  q?: string;
  category?: string;
  mode?: string;
  device?: string;
  sort?: string;
  page?: number;
  limit?: number;
}

const PUBLISHED = `g.status = 'PUBLISHED' AND v.id IS NOT NULL`;

function modeClause(mode: string | undefined): { sql: string; params: unknown[] } {
  if (!mode) return { sql: '', params: [] };
  if (mode === 'bigscreen') return { sql: `AND EXISTS (SELECT 1 FROM game_play_modes gm WHERE gm.game_id = g.id AND gm.mode = 'BIG_SCREEN')`, params: [] };
  if (mode === 'multiplayer') {
    return {
      sql: `AND (g.player_max > 1 OR EXISTS (SELECT 1 FROM game_play_modes gm WHERE gm.game_id = g.id AND gm.mode IN ('BIG_SCREEN','LOCAL_MULTIPLAYER')))`,
      params: [],
    };
  }
  if (mode === 'solo') return { sql: `AND g.player_max = 1`, params: [] };
  if (mode === 'mobile') return { sql: `AND EXISTS (SELECT 1 FROM game_devices gd WHERE gd.game_id = g.id AND gd.device = 'MOBILE')`, params: [] };
  return { sql: '', params: [] };
}

export async function listGames(options: ListOptions): Promise<{ items: GameDto[]; total: number; page: number; pages: number }> {
  const db = await getDb();
  const page = Math.max(1, Math.min(500, options.page ?? 1));
  const limit = Math.max(1, Math.min(48, options.limit ?? 24));
  const params: unknown[] = [];
  const conditions = [PUBLISHED];
  if (options.q) {
    params.push(`%${options.q.slice(0, 100)}%`);
    conditions.push(`(g.name ILIKE $${params.length} OR g.short_description ILIKE $${params.length} OR g.description ILIKE $${params.length})`);
  }
  if (options.category) {
    params.push(options.category);
    conditions.push(`c.slug = $${params.length}`);
  }
  if (options.device) {
    params.push(options.device.toUpperCase());
    conditions.push(`EXISTS (SELECT 1 FROM game_devices gd WHERE gd.game_id = g.id AND gd.device = $${params.length}::device_type)`);
  }
  const mode = modeClause(options.mode);
  const where = [...conditions, ...(mode.sql ? [mode.sql.replace(/^AND /, '')] : [])].join(' AND ');

  let order = 'g.featured DESC, g.published_at DESC NULLS LAST, g.plays_count DESC';
  if (options.sort === 'popular') order = 'g.plays_count DESC, g.published_at DESC';
  else if (options.sort === 'newest') order = 'g.published_at DESC NULLS LAST, g.created_at DESC';
  else if (options.sort === 'az') order = 'g.name ASC';

  const count = await db.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM games g
       JOIN categories c ON c.id = g.category_id
       LEFT JOIN LATERAL (SELECT id FROM game_versions gv WHERE gv.game_id = g.id ORDER BY version_no DESC LIMIT 1) v ON true
      WHERE ${where}`,
    params,
  );
  params.push(limit, (page - 1) * limit);
  const rows = await db.query<GameRow>(
    `${GAME_SELECT} WHERE ${where} ORDER BY ${order} LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  const total = Number(count.rows[0]?.count ?? 0);
  return {
    items: rows.rows.map(toGameDto),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
  };
}

async function section(sql: string, params: unknown[] = [], limit = 8): Promise<GameDto[]> {
  const db = await getDb();
  const rows = await db.query<GameRow>(`${GAME_SELECT} WHERE ${PUBLISHED} ${sql} LIMIT ${limit}`, params);
  return rows.rows.map(toGameDto);
}

export async function getHomeSections(): Promise<{
  featured: GameDto[];
  trending: GameDto[];
  popular: GameDto[];
  newReleases: GameDto[];
  recentlyAdded: GameDto[];
  action: GameDto[];
  puzzle: GameDto[];
  arcade: GameDto[];
  multiplayer: GameDto[];
  mobile: GameDto[];
  bigScreen: GameDto[];
}> {
  const db = await getDb();
  const featuredRows = await db.query<GameRow>(
    `${GAME_SELECT} WHERE ${PUBLISHED} AND g.featured = true ORDER BY g.published_at DESC LIMIT 6`,
  );
  let featured = featuredRows.rows.map(toGameDto);
  if (!featured.length) {
    const fallback = await db.query<GameRow>(`${GAME_SELECT} WHERE ${PUBLISHED} ORDER BY g.published_at DESC LIMIT 1`);
    featured = fallback.rows.map(toGameDto);
  }

  const [trending, popular, newReleases, recentlyAdded, action, puzzle, arcade, multiplayer, mobile, bigScreen] =
    await Promise.all([
      section(
        `AND EXISTS (SELECT 1 FROM play_sessions ps WHERE ps.game_id = g.id AND ps.started_at > now() - interval '7 days')
         ORDER BY (SELECT count(*) FROM play_sessions ps WHERE ps.game_id = g.id AND ps.started_at > now() - interval '7 days') DESC,
                  g.plays_count DESC, g.published_at DESC`,
      ),
      section('ORDER BY g.plays_count DESC, g.published_at DESC'),
      section('ORDER BY g.published_at DESC NULLS LAST, g.created_at DESC'),
      section('ORDER BY g.created_at DESC, g.published_at DESC'),
      section(`AND c.slug = 'action' ORDER BY g.published_at DESC`),
      section(`AND c.slug = 'puzzle' ORDER BY g.published_at DESC`),
      section(`AND c.slug = 'arcade' ORDER BY g.published_at DESC`),
      section(
        `AND (g.player_max > 1 OR EXISTS (SELECT 1 FROM game_play_modes gm WHERE gm.game_id = g.id AND gm.mode IN ('BIG_SCREEN','LOCAL_MULTIPLAYER')))
         ORDER BY g.featured DESC, g.plays_count DESC`,
      ),
      section(
        `AND (EXISTS (SELECT 1 FROM game_devices gd WHERE gd.game_id = g.id AND gd.device = 'MOBILE')
             OR EXISTS (SELECT 1 FROM game_inputs gi WHERE gi.game_id = g.id AND gi.input = 'TOUCH'))
         ORDER BY g.published_at DESC`,
      ),
      section(
        `AND EXISTS (SELECT 1 FROM game_play_modes gm WHERE gm.game_id = g.id AND gm.mode = 'BIG_SCREEN')
         ORDER BY g.featured DESC, g.plays_count DESC`,
      ),
    ]);

  return { featured, trending, popular, newReleases, recentlyAdded, action, puzzle, arcade, multiplayer, mobile, bigScreen };
}

export async function getGameBySlug(slug: string): Promise<GameDto | null> {
  const db = await getDb();
  const rows = await db.query<GameRow>(`${GAME_SELECT} WHERE g.slug = $1 AND ${PUBLISHED}`, [slug]);
  return rows.rows[0] ? toGameDto(rows.rows[0]) : null;
}

export async function getCategoriesWithCounts(): Promise<{ slug: string; name: string; description: string; count: number }[]> {
  const db = await getDb();
  const rows = await db.query<{ slug: string; name: string; description: string; count: string }>(
    `SELECT c.slug, c.name, c.description,
            (SELECT count(*) FROM games g WHERE g.category_id = c.id AND g.status = 'PUBLISHED')::text AS count
       FROM categories c ORDER BY c.sort_order, c.name`,
  );
  return rows.rows.map((r) => ({ ...r, count: Number(r.count) }));
}

export async function recordPlaySession(
  gameSlug: string,
  userId: string | null,
  mode: string,
  gameOrigin = config.gameOrigin,
): Promise<{ id: string; playUrl: string; aspectRatio: string } | null> {
  const db = await getDb();
  const rows = await db.query<GameRow>(`${GAME_SELECT} WHERE g.slug = $1 AND ${PUBLISHED}`, [gameSlug]);
  const game = rows.rows[0];
  if (!game || !game.storage_key || !game.entry_file) return null;
  const validMode = ['SOLO', 'LOCAL_MULTIPLAYER', 'BIG_SCREEN'].includes(mode) ? mode : 'SOLO';
  const session = await db.query<{ id: string }>(
    `INSERT INTO play_sessions (game_id, user_id, mode) VALUES ($1, $2, $3::play_mode) RETURNING id`,
    [game.id, userId, validMode],
  );
  await db.query('UPDATE games SET plays_count = plays_count + 1 WHERE id = $1', [game.id]);
  const encodedKey = game.storage_key.split('/').map(encodeURIComponent).join('/');
  const encodedEntry = game.entry_file.split('/').map(encodeURIComponent).join('/');
  return {
    id: session.rows[0]!.id,
    playUrl: `${gameOrigin}/g/${encodedKey}/${encodedEntry}`,
    aspectRatio: game.aspect_ratio,
  };
}

import { config } from '../config.js';
import { assetUrl } from './storage.js';

export interface GameRow {
  id: string;
  slug: string;
  name: string;
  short_description: string;
  description: string;
  category_id: number;
  category_slug: string;
  category_name: string;
  developer_id: string | null;
  studio_name: string | null;
  studio_label: string;
  cover_key: string;
  banner_key: string;
  icon_key: string | null;
  player_min: number;
  player_max: number;
  aspect_ratio: string;
  status: 'PUBLISHED' | 'UNPUBLISHED';
  featured: boolean;
  plays_count: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  version_id: string | null;
  storage_key: string | null;
  entry_file: string | null;
  version_no: number | null;
  devices: string[] | null;
  inputs: string[] | null;
  play_modes: string[] | null;
  controller_config: unknown | null;
  custom_controller_key: string | null;
  custom_controller_entry: string | null;
  screenshots?: unknown;
}

export interface GameDto {
  id: string;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  category: { slug: string; name: string };
  developer: { id: string | null; name: string };
  studioLabel: string;
  coverUrl: string | null;
  bannerUrl: string | null;
  iconUrl: string | null;
  screenshots: string[];
  playerMin: number;
  playerMax: number;
  aspectRatio: string;
  devices: string[];
  inputs: string[];
  playModes: string[];
  featured: boolean;
  playsCount: number;
  publishedAt: string | null;
  createdAt: string;
  supportsMobile: boolean;
  supportsBigScreen: boolean;
  supportsMultiplayer: boolean;
  playerUrl: string | null;
  controllerConfig: unknown | null;
  customController: boolean;
}

export function toGameDto(row: GameRow): GameDto {
  const playModes = (row.play_modes ?? []) as string[];
  const devices = (row.devices ?? []) as string[];
  const screenshotsRaw = Array.isArray(row.screenshots) ? (row.screenshots as string[]) : [];
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    shortDescription: row.short_description,
    description: row.description,
    category: { slug: row.category_slug, name: row.category_name },
    developer: { id: row.developer_id, name: row.studio_name ?? row.studio_label },
    studioLabel: row.studio_label,
    coverUrl: row.cover_key ? assetUrl(row.cover_key) : null,
    bannerUrl: row.banner_key ? assetUrl(row.banner_key) : null,
    iconUrl: row.icon_key ? assetUrl(row.icon_key) : null,
    screenshots: screenshotsRaw.map((key) => assetUrl(key)),
    playerMin: row.player_min,
    playerMax: row.player_max,
    aspectRatio: row.aspect_ratio,
    devices,
    inputs: (row.inputs ?? []) as string[],
    playModes,
    featured: row.featured,
    playsCount: row.plays_count,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    supportsMobile: devices.includes('MOBILE') || (row.inputs ?? []).includes('TOUCH'),
    supportsBigScreen: playModes.includes('BIG_SCREEN'),
    supportsMultiplayer: playModes.includes('BIG_SCREEN') || playModes.includes('LOCAL_MULTIPLAYER') || row.player_max > 1,
    playerUrl:
      row.version_id && row.storage_key && row.entry_file
        ? `${config.gameOrigin}/g/${row.storage_key.split('/').map(encodeURIComponent).join('/')}/${row.entry_file.split('/').map(encodeURIComponent).join('/')}`
        : null,
    controllerConfig: row.controller_config ?? null,
    customController: Boolean(row.custom_controller_key),
  };
}

export const GAME_SELECT = `
  SELECT g.*, c.slug AS category_slug, c.name AS category_name, d.studio_name,
         v.id AS version_id, v.storage_key, v.entry_file, v.version_no,
         (SELECT array_agg(device::text) FROM game_devices gd WHERE gd.game_id = g.id) AS devices,
         (SELECT array_agg(input::text) FROM game_inputs gi WHERE gi.game_id = g.id) AS inputs,
         (SELECT array_agg(mode::text) FROM game_play_modes gm WHERE gm.game_id = g.id) AS play_modes,
         cc.config AS controller_config, cc.custom_controller_key, cc.custom_controller_entry,
         (SELECT json_agg(a.storage_key ORDER BY a.sort_order) FROM game_assets a WHERE a.game_id = g.id AND a.kind = 'screenshot') AS screenshots
    FROM games g
    JOIN categories c ON c.id = g.category_id
    LEFT JOIN developers d ON d.id = g.developer_id
    LEFT JOIN LATERAL (
      SELECT * FROM game_versions gv WHERE gv.game_id = g.id ORDER BY version_no DESC LIMIT 1
    ) v ON true
    LEFT JOIN controller_configs cc ON cc.game_id = g.id
`;

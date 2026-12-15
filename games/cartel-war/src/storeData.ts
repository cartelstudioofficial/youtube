import type {
  CharacterId,
  CharacterSpec,
  DailyMission,
  MapId,
  MapSpec,
  MapThemeId,
  SkinRarity,
  StoreItem,
  WeaponId,
} from './types';
import { WEAPON_SKINS } from './weaponSkins';

export const SPIN_PRICE = 600;
export const SPIN_DUPLICATE_REFUND = 250;

export const RARITY_COLORS: Record<SkinRarity, string> = {
  Common: '#94a3b8',
  Rare: '#38bdf8',
  Epic: '#a855f7',
  Legendary: '#f59e0b',
};

export const RARITY_WEIGHTS: Record<SkinRarity, number> = {
  Common: 50,
  Rare: 30,
  Epic: 15,
  Legendary: 5,
};

export const MAP_SPECS: Record<MapId, MapSpec> = {
  modern_city: {
    id: 'modern_city',
    name: 'Metro District',
    location: 'METRO DISTRICT • URBAN',
    description:
      'Modern city avenues with walk-through commercial blocks, elevated pedestrian overpass, buses, sedans, and urban cover.',
    accentColor: '#38bdf8',
  },
  jungle: {
    id: 'jungle',
    name: 'Emerald Jungle',
    location: 'EMERALD BASIN • TROPICAL',
    description:
      'Dense rolling tropical forest surrounding a central military base camp with HQ, hangar, watchtowers, humvees, and caves.',
    accentColor: '#22c55e',
  },
  desert_outpost: {
    id: 'desert_outpost',
    name: 'Arid Frontier',
    location: 'ARID FRONTIER • DESERT',
    description:
      'Undulating sand dunes and canyon cliffs featuring a fortified military outpost, abandoned settlements, caves, and vehicles.',
    accentColor: '#f59e0b',
  },
  industrial_factory: {
    id: 'industrial_factory',
    name: 'Steelworks',
    location: 'STEELWORKS PLANT • INDUSTRIAL',
    description:
      'Sprawling industrial factory complex with 4 walk-through warehouses, elevated catwalk bridges, turbines, and loading yards.',
    accentColor: '#94a3b8',
  },
};

export const MAP_ORDER: MapId[] = [
  'modern_city',
  'jungle',
  'desert_outpost',
  'industrial_factory',
];

export function sanitizeMapId(raw: unknown): MapId {
  return typeof raw === 'string' && MAP_ORDER.includes(raw as MapId) ? (raw as MapId) : 'modern_city';
}

export const WEAPON_ASSIGNED_CHARACTER: Record<WeaponId, CharacterId> = {
  shotgun: 'char_vanguard',
  ar: 'char_diego',
  smg: 'char_kaori',
  sniper: 'char_tariq',
};

export const CHARACTER_ROSTER: CharacterSpec[] = [
  {
    id: 'char_vanguard',
    name: 'Marcus Cole',
    callsign: 'BREACHER',
    styleTag: 'HEAVY SHOTGUN BREACHER',
    outfit: 'Heavy Ballistic Plate Carrier, Reinforced Shoulder Guards, Ripstop Shirt & Combat Boots',
    accessories: ['FAST Ballistic Helmet', 'Comms Headset', 'NVG Mount', 'Heavy Breacher Gloves'],
    description:
      'Dedicated Shotgun operator equipped with heavy CQB armor, FAST ballistic helmet, and reinforced plate carrier.',
    modelPath: 'assets/models/char_vanguard.glb',
    accentColor: '#f59e0b',
    avatarGlyph: 'MC',
    assignedWeapon: 'shotgun',
  },
  {
    id: 'char_diego',
    name: 'Diego Reyes',
    callsign: 'STRIKER',
    styleTag: 'ASSAULT RIFLE SPECIALIST',
    outfit: 'Tactical Field Fatigues, Modular MOLLE Chest Rig, Utility Belt & Combat Boots',
    accessories: ['Tactical Cap', 'Ballistic Eyewear', 'Rolled Combat Sleeves', 'Sidearm Holster & Pack'],
    description:
      'Dedicated Assault Rifle operator outfitted in field fatigues, ballistic eyewear, and modular assault rig.',
    modelPath: 'assets/models/char_diego.glb',
    accentColor: '#38bdf8',
    avatarGlyph: 'DR',
    assignedWeapon: 'ar',
  },
  {
    id: 'char_kaori',
    name: 'Kaori Sato',
    callsign: 'KITSUNE',
    styleTag: 'SMG RECON SPECIALIST',
    outfit: 'Graphite Urban Field Jacket, Tactical Chest Rig & Utility Boots',
    accessories: ['High Ponytail', 'Comms Earpiece', 'Tactical Gloves', 'MOLLE Mag Pouches'],
    description: 'Fast urban recon specialist equipped for high-mobility SMG engagements.',
    modelPath: 'assets/models/char_kaori.glb',
    accentColor: '#60a5fa',
    avatarGlyph: 'KS',
    assignedWeapon: 'smg',
  },
  {
    id: 'char_elena',
    name: 'Elena Voss',
    callsign: 'APEX',
    styleTag: 'TACTICAL STRIKER',
    outfit: 'Slate-Blue Hex Composite Suit & Matte White Ballistic Vest',
    accessories: ['Brow HUD Circlet', 'Styled Bob Cut', 'Reinforced Knee Guards', 'Tactical Pack'],
    description: 'Precision tactical striker equipped with a slate-blue hex composite combat suit.',
    modelPath: 'assets/models/char_elena.glb',
    accentColor: '#3b82f6',
    avatarGlyph: 'EV',
  },
  {
    id: 'char_tariq',
    name: 'Tariq Hassan',
    callsign: 'GHOSTLINE',
    styleTag: 'SNIPER OVERWATCH SPECIALIST',
    outfit: 'Charcoal Hooded Tactical Parka, Cargo Trousers & Combat Boots',
    accessories: ['Tactical Hood', 'Lower-Face Gaiter', 'MOLLE Rig', 'Reinforced Knee Pads'],
    description: 'Long-range marksman wearing a hooded dark tactical parka and lower face gaiter.',
    modelPath: 'assets/models/char_tariq.glb',
    accentColor: '#8b5cf6',
    avatarGlyph: 'TH',
    assignedWeapon: 'sniper',
  },
];

export const CHARACTER_IDS: CharacterId[] = CHARACTER_ROSTER.map((c) => c.id);

export function getCharacterSpec(id: CharacterId): CharacterSpec {
  return CHARACTER_ROSTER.find((c) => c.id === id) ?? CHARACTER_ROSTER[0];
}

export function getCharacterForWeapon(weaponId: WeaponId): CharacterId {
  return WEAPON_ASSIGNED_CHARACTER[weaponId] ?? 'char_diego';
}

export function pickRandomCharacterId(): CharacterId {
  return CHARACTER_IDS[Math.floor(Math.random() * CHARACTER_IDS.length)];
}

export function getTodayDateKey(): string {
  const d = new Date();
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function createDefaultDailyMissions(): DailyMission[] {
  return [
    {
      id: 'dm_play_3',
      title: 'Frontline Deployment',
      description: 'Play 3 Team Deathmatch matches in any mode.',
      metric: 'matches',
      target: 3,
      progress: 0,
      rewardCoins: 200,
      rewardXp: 250,
      claimed: false,
    },
    {
      id: 'dm_win_1',
      title: 'Squad Victory',
      description: 'Win 1 Team Deathmatch match.',
      metric: 'wins',
      target: 1,
      progress: 0,
      rewardCoins: 250,
      rewardXp: 300,
      claimed: false,
    },
    {
      id: 'dm_kills_10',
      title: 'Combat Efficiency',
      description: 'Score 10 eliminations across matches.',
      metric: 'kills',
      target: 10,
      progress: 0,
      rewardCoins: 250,
      rewardXp: 300,
      claimed: false,
    },
    {
      id: 'dm_shotgun_1',
      title: 'Close Quarters Breacher',
      description: 'Complete 1 match using the BREACHER-12 Shotgun.',
      metric: 'matches_shotgun',
      target: 1,
      progress: 0,
      rewardCoins: 200,
      rewardXp: 220,
      claimed: false,
    },
    {
      id: 'dm_ar_1',
      title: 'Assault Specialist',
      description: 'Complete 1 match using the VEX-47 Assault Rifle.',
      metric: 'matches_ar',
      target: 1,
      progress: 0,
      rewardCoins: 200,
      rewardXp: 220,
      claimed: false,
    },
    {
      id: 'dm_maps_2',
      title: 'Theater Tour',
      description: 'Play matches on 2 different maps today.',
      metric: 'unique_maps',
      target: 2,
      progress: 0,
      rewardCoins: 250,
      rewardXp: 280,
      claimed: false,
    },
  ];
}

const WEAPON_SKIN_STORE_ITEMS: StoreItem[] = WEAPON_SKINS.map((s) => ({
  id: s.id,
  category: 'weapon_skin',
  name: s.name,
  description: `${s.appearance}. Cosmetic only — identical combat performance.`,
  rarity: s.rarity,
  appearance: s.appearance,
  compatibility: s.compatibility,
  weaponId: s.weaponId,
  price: s.starter ? 0 : s.rarity === 'Common' ? 350 : s.rarity === 'Rare' ? 500 : s.rarity === 'Epic' ? 750 : 1200,
  previewColor: s.baseColor,
  previewCss: s.previewCss,
  accentHex: s.accentHex,
  spinEligible: !s.starter,
}));

const OTHER_COSMETIC_ITEMS: StoreItem[] = [
  // Character Outfits / Gear Finishes
  {
    id: 'cskin_shadow',
    category: 'character_skin',
    name: 'Standard Tactical Vest',
    description: 'Default issued operator ballistic vest and gear.',
    rarity: 'Common',
    appearance: 'Matte charcoal tactical plate carrier',
    compatibility: 'All Operators',
    price: 0,
    previewColor: '#27272a',
    previewCss: 'linear-gradient(135deg, #334155, #18181b)',
    accentHex: 0x262b38,
    spinEligible: false,
  },
  {
    id: 'cskin_striker',
    category: 'character_skin',
    name: 'Steel Vanguard Armor',
    description: 'Brushed gunmetal tactical vest plating for urban ops.',
    rarity: 'Common',
    appearance: 'Brushed steel-grey ballistic plates',
    compatibility: 'All Operators',
    price: 450,
    previewColor: '#64748b',
    previewCss: 'linear-gradient(135deg, #94a3b8, #475569)',
    accentHex: 0x475569,
    spinEligible: true,
  },
  {
    id: 'cskin_cobalt',
    category: 'character_skin',
    name: 'Cobalt Recon Rig',
    description: 'Deep navy-slate tactical armor with cobalt trim.',
    rarity: 'Rare',
    appearance: 'Navy-cobalt composite chest rig',
    compatibility: 'All Operators',
    price: 600,
    previewColor: '#2563eb',
    previewCss: 'linear-gradient(135deg, #38bdf8, #1e3a8a)',
    accentHex: 0x1e3a5f,
    spinEligible: true,
  },
  {
    id: 'cskin_crimson_ops',
    category: 'character_skin',
    name: 'Crimson Spec-Ops Vest',
    description: 'Dark crimson armored vest with matte black straps.',
    rarity: 'Epic',
    appearance: 'Anodized crimson & charcoal ballistic rig',
    compatibility: 'All Operators',
    price: 800,
    previewColor: '#991b1b',
    previewCss: 'linear-gradient(135deg, #dc2626, #450a0a)',
    accentHex: 0x7f1d1d,
    spinEligible: true,
  },
  {
    id: 'cskin_obsidian_gold',
    category: 'character_skin',
    name: 'Cartel Sovereign Rig',
    description: 'Stealth obsidian plate carrier with royal gold accents.',
    rarity: 'Legendary',
    appearance: 'Obsidian weave with brushed gold buckles',
    compatibility: 'All Operators',
    price: 1200,
    previewColor: '#d97706',
    previewCss: 'linear-gradient(135deg, #fbbf24, #1c1917)',
    accentHex: 0x8a6214,
    spinEligible: true,
  },

  // Avatars & Accessories
  {
    id: 'av_visor',
    category: 'avatar',
    name: 'Operator Crest',
    description: 'Classic CARTEL tactical operator badge.',
    rarity: 'Common',
    appearance: 'Matte slate tactical insignia',
    compatibility: 'Player Profile',
    price: 0,
    previewColor: '#3b82f6',
    avatarGlyph: 'OP',
    spinEligible: false,
  },
  {
    id: 'av_skull',
    category: 'avatar',
    name: 'Reaper Crest',
    description: 'Tactical division insignia for seasoned competitors.',
    rarity: 'Common',
    appearance: 'Graphite division emblem',
    compatibility: 'Player Profile',
    price: 200,
    previewColor: '#64748b',
    avatarGlyph: 'RP',
    spinEligible: true,
  },
  {
    id: 'av_viper',
    category: 'avatar',
    name: 'Viper Strike',
    description: 'Precision strike division emblem.',
    rarity: 'Rare',
    appearance: 'Cobalt strike badge',
    compatibility: 'Player Profile',
    price: 300,
    previewColor: '#38bdf8',
    avatarGlyph: 'VP',
    spinEligible: true,
  },
  {
    id: 'av_crown',
    category: 'avatar',
    name: 'Cartel Crown',
    description: 'Reserved for elite TDM squad leaders.',
    rarity: 'Legendary',
    appearance: 'Brushed gold squad crown',
    compatibility: 'Player Profile',
    price: 500,
    previewColor: '#f59e0b',
    avatarGlyph: 'CW',
    spinEligible: true,
  },
  {
    id: 'acc_none',
    category: 'accessory',
    name: 'Standard Tag',
    description: 'Clean tactical dog tag.',
    rarity: 'Common',
    appearance: 'Brushed steel dog tag',
    compatibility: 'All Operators',
    price: 0,
    previewColor: '#475569',
    spinEligible: false,
  },
  {
    id: 'acc_compass',
    category: 'accessory',
    name: 'Recon Compass',
    description: 'Machined steel tactical charm for your combat rig.',
    rarity: 'Rare',
    appearance: 'Machined titanium compass charm',
    compatibility: 'All Operators',
    price: 250,
    previewColor: '#38bdf8',
    spinEligible: true,
  },
  {
    id: 'acc_patch_elite',
    category: 'accessory',
    name: 'CARTEL Elite Patch',
    description: 'Embroidered CARTEL STUDIO tactical shoulder patch.',
    rarity: 'Epic',
    appearance: 'Embroidered charcoal & violet tactical patch',
    compatibility: 'All Operators',
    price: 400,
    previewColor: '#8b5cf6',
    spinEligible: true,
  },

  // Cosmetic Map Themes (Never lock gameplay maps — purely visual lighting/atmosphere themes!)
  {
    id: 'maptheme_standard',
    category: 'map_theme',
    name: 'Clear Daylight Ops',
    description: 'Crisp natural daylight atmosphere across all 4 maps.',
    rarity: 'Common',
    appearance: 'Clear daytime sky & balanced sunlight',
    compatibility: 'All 4 Maps (Cosmetic)',
    mapThemeId: 'maptheme_standard',
    price: 0,
    previewColor: '#38bdf8',
    previewCss: 'linear-gradient(135deg, #9ac7eb, #38bdf8)',
    spinEligible: false,
  },
  {
    id: 'maptheme_golden_hour',
    category: 'map_theme',
    name: 'Golden Hour Theme',
    description: 'Warm sunset lighting and amber horizon glow on any map.',
    rarity: 'Rare',
    appearance: 'Warm amber sunset sky & long shadows',
    compatibility: 'All 4 Maps (Cosmetic)',
    mapThemeId: 'maptheme_golden_hour',
    price: 500,
    previewColor: '#f59e0b',
    previewCss: 'linear-gradient(135deg, #f59e0b, #7c2d12)',
    spinEligible: true,
  },
  {
    id: 'maptheme_overcast',
    category: 'map_theme',
    name: 'Stormfront Overcast',
    description: 'Cool steel-grey overcast clouds with moody tactical contrast.',
    rarity: 'Epic',
    appearance: 'Steel-grey cloud cover & cool directional haze',
    compatibility: 'All 4 Maps (Cosmetic)',
    mapThemeId: 'maptheme_overcast',
    price: 700,
    previewColor: '#64748b',
    previewCss: 'linear-gradient(135deg, #94a3b8, #334155)',
    spinEligible: true,
  },
  {
    id: 'maptheme_tactical_dusk',
    category: 'map_theme',
    name: 'Tactical Dusk Ops',
    description: 'Deep twilight indigo sky with crisp rim-lit visibility.',
    rarity: 'Legendary',
    appearance: 'Twilight violet-indigo sky & crisp moonlight fill',
    compatibility: 'All 4 Maps (Cosmetic)',
    mapThemeId: 'maptheme_tactical_dusk',
    price: 1000,
    previewColor: '#6366f1',
    previewCss: 'linear-gradient(135deg, #4338ca, #0f172a)',
    spinEligible: true,
  },
];

export const STORE_CATALOG: StoreItem[] = [...WEAPON_SKIN_STORE_ITEMS, ...OTHER_COSMETIC_ITEMS];

export const SPIN_REWARD_POOL: StoreItem[] = STORE_CATALOG.filter((item) => item.spinEligible);

export function rollSpinReward(ownedIds: string[]): { item: StoreItem; isDuplicate: boolean } {
  const totalWeight =
    RARITY_WEIGHTS.Common + RARITY_WEIGHTS.Rare + RARITY_WEIGHTS.Epic + RARITY_WEIGHTS.Legendary;
  let roll = Math.random() * totalWeight;
  let pickedRarity: SkinRarity = 'Common';
  for (const r of ['Common', 'Rare', 'Epic', 'Legendary'] as SkinRarity[]) {
    roll -= RARITY_WEIGHTS[r];
    if (roll <= 0) {
      pickedRarity = r;
      break;
    }
  }

  const tierItems = SPIN_REWARD_POOL.filter((i) => i.rarity === pickedRarity);
  const unownedTier = tierItems.filter((i) => !ownedIds.includes(i.id));
  // Favor unowned items in the rolled rarity tier so players build their collection steadily
  const pool = unownedTier.length > 0 ? unownedTier : tierItems.length > 0 ? tierItems : SPIN_REWARD_POOL;
  const item = pool[Math.floor(Math.random() * pool.length)];
  return { item, isDuplicate: ownedIds.includes(item.id) };
}

export function sanitizeMapThemeId(raw: unknown): MapThemeId {
  if (
    raw === 'maptheme_golden_hour' ||
    raw === 'maptheme_tactical_dusk' ||
    raw === 'maptheme_overcast'
  ) {
    return raw;
  }
  return 'maptheme_standard';
}

export interface LeaderboardRow {
  uid?: string;
  playerId: string;
  username: string;
  level: number;
  wins: number;
  kills: number;
  deaths: number;
  isLocal?: boolean;
}

import type { KeyBindings, MapId, PlayerProfile, SpinHistoryEntry, WeaponId } from './types';
import {
  createDefaultDailyMissions,
  getCharacterForWeapon,
  getTodayDateKey,
  MAP_ORDER,
  sanitizeMapThemeId,
} from './storeData';
import { DEFAULT_SKIN_BY_WEAPON, WEAPON_SKINS } from './weaponSkins';

const SAVE_KEY = 'cartel_war_profile_v3';
const memStore = new Map<string, unknown>();

function cloneDeep<T>(value: T): T {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

function randomDigits(len: number): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String(Math.floor(Math.random() * 10));
  }
  return out;
}

export function generatePlayerId(): string {
  return `CW-${randomDigits(5)}`;
}

function randomCallsign(): string {
  return `OP-${randomDigits(4)}`;
}

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  forward: 'KeyW',
  backward: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  jump: 'Space',
  sprint: 'ShiftLeft',
  crouch: 'KeyC',
  reload: 'KeyR',
  scoreboard: 'Tab',
};

export function createDefaultMapCounts(): Record<MapId, number> {
  return {
    modern_city: 0,
    jungle: 0,
    desert_outpost: 0,
    industrial_factory: 0,
  };
}

const STARTER_OWNED_ITEMS = [
  'ar_classic_tactical',
  'sg_classic_steel',
  'smg_graphite_ops',
  'sr_obsidian_recon',
  'cskin_shadow',
  'av_visor',
  'acc_none',
  'maptheme_standard',
];

export const DEFAULT_PROFILE: PlayerProfile = {
  schemaVersion: 5,
  uid: '',
  authMode: 'none',
  playerId: generatePlayerId(),
  callsign: randomCallsign(),
  avatar: 'OP',
  characterId: getCharacterForWeapon('ar'),
  favoriteMap: 'modern_city',
  mapPlayCounts: createDefaultMapCounts(),
  level: 1,
  xp: 0,
  coins: 700,
  careerKills: 0,
  careerDeaths: 0,
  careerAssists: 0,
  careerWins: 0,
  careerLosses: 0,
  matchesPlayed: 0,
  primaryWeapon: 'ar',
  ownedItems: [...STARTER_OWNED_ITEMS],
  equippedWeaponSkin: DEFAULT_SKIN_BY_WEAPON.ar,
  equippedWeaponSkins: { ...DEFAULT_SKIN_BY_WEAPON },
  equippedCharacterSkin: 'cskin_shadow',
  equippedAccessory: 'acc_none',
  equippedMapTheme: 'maptheme_standard',
  spinHistory: [],
  recentRewards: [],
  friends: [],
  incomingRequests: [],
  blockedIds: [],
  dailyMissionDate: getTodayDateKey(),
  dailyMapsPlayed: [],
  dailyMissions: createDefaultDailyMissions(),
  matchHistory: [],
  settings: {
    sensitivity: 1.0,
    touchSensitivity: 1.0,
    controllerSensitivity: 1.0,
    controllerDeadzone: 0.16,
    fov: 80,
    volume: 0.75,
    musicVolume: 0.35,
    graphics: 'medium',
    shadowsEnabled: true,
    bloomEnabled: false,
    mobileControlsMode: 'auto',
    mobileLayout: 'standard',
    invitationPref: 'everyone',
    showOnlineStatus: true,
    allowFriendRequests: true,
    keyBindings: { ...DEFAULT_KEY_BINDINGS },
  },
};

function clampNum(v: unknown, fallback: number, min: number, max: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

export function ensureDailyMissionsFresh(profile: PlayerProfile): boolean {
  const today = getTodayDateKey();
  const hasAllMetrics =
    Array.isArray(profile.dailyMissions) &&
    profile.dailyMissions.length >= 6 &&
    profile.dailyMissions.some((m) => m.metric === 'matches_shotgun');
  if (profile.dailyMissionDate !== today || !hasAllMetrics) {
    profile.dailyMissionDate = today;
    profile.dailyMapsPlayed = [];
    profile.dailyMissions = createDefaultDailyMissions();
    return true;
  }
  return false;
}

export function hydrateProfile(raw: unknown): PlayerProfile {
  if (!raw || typeof raw !== 'object') {
    const fresh = cloneDeep(DEFAULT_PROFILE);
    fresh.playerId = generatePlayerId();
    fresh.callsign = randomCallsign();
    fresh.characterId = getCharacterForWeapon(fresh.primaryWeapon);
    fresh.dailyMissionDate = getTodayDateKey();
    fresh.dailyMissions = createDefaultDailyMissions();
    return fresh;
  }
  const r = raw as Record<string, unknown>;
  const s = (r.settings && typeof r.settings === 'object' ? r.settings : {}) as Record<string, unknown>;
  const kb = (s.keyBindings && typeof s.keyBindings === 'object' ? s.keyBindings : {}) as Record<string, unknown>;

  const callsign =
    typeof r.callsign === 'string' && r.callsign.trim().length >= 2
      ? r.callsign.trim().slice(0, 16).toUpperCase()
      : randomCallsign();

  const playerId =
    typeof r.playerId === 'string' && /^CW-\d{5,6}$/.test(r.playerId)
      ? r.playerId
      : generatePlayerId();

  const primaryWeapon: WeaponId =
    r.primaryWeapon === 'shotgun' || r.primaryWeapon === 'smg' || r.primaryWeapon === 'sniper'
      ? r.primaryWeapon
      : 'ar';
  // Weapon-based character assignment keeps lobby & in-game operator matched to the selected weapon
  const characterId = getCharacterForWeapon(primaryWeapon);

  const favoriteMap: MapId =
    typeof r.favoriteMap === 'string' && MAP_ORDER.includes(r.favoriteMap as MapId)
      ? (r.favoriteMap as MapId)
      : 'modern_city';

  const rawCounts = (r.mapPlayCounts && typeof r.mapPlayCounts === 'object' ? r.mapPlayCounts : {}) as Record<string, unknown>;
  const mapPlayCounts = createDefaultMapCounts();
  for (const m of MAP_ORDER) {
    mapPlayCounts[m] = Math.floor(clampNum(rawCounts[m], 0, 0, 999999));
  }

  const ownedItems = Array.isArray(r.ownedItems)
    ? Array.from(
        new Set([...STARTER_OWNED_ITEMS, ...r.ownedItems.filter((x): x is string => typeof x === 'string')])
      )
    : [...STARTER_OWNED_ITEMS];

  const rawEqSkins =
    r.equippedWeaponSkins && typeof r.equippedWeaponSkins === 'object'
      ? (r.equippedWeaponSkins as Record<string, unknown>)
      : {};

  const validSkinFor = (weaponId: WeaponId, candidate: unknown): string => {
    if (
      typeof candidate === 'string' &&
      ownedItems.includes(candidate) &&
      WEAPON_SKINS.some((sk) => sk.id === candidate && sk.weaponId === weaponId)
    ) {
      return candidate;
    }
    return DEFAULT_SKIN_BY_WEAPON[weaponId];
  };

  const equippedWeaponSkins: Record<WeaponId, string> = {
    ar: validSkinFor('ar', rawEqSkins.ar),
    shotgun: validSkinFor('shotgun', rawEqSkins.shotgun),
    smg: validSkinFor('smg', rawEqSkins.smg),
    sniper: validSkinFor('sniper', rawEqSkins.sniper),
  };

  const equippedWeaponSkin = equippedWeaponSkins[primaryWeapon];
  const equippedMapTheme = sanitizeMapThemeId(
    typeof r.equippedMapTheme === 'string' && ownedItems.includes(r.equippedMapTheme)
      ? r.equippedMapTheme
      : 'maptheme_standard'
  );

  const graphics = s.graphics === 'low' || s.graphics === 'medium' || s.graphics === 'high' ? s.graphics : 'medium';
  const mobileControlsMode =
    s.mobileControlsMode === 'on' || s.mobileControlsMode === 'off' ? s.mobileControlsMode : 'auto';
  const mobileLayout = s.mobileLayout === 'compact' ? 'compact' : 'standard';
  const invitationPref =
    s.invitationPref === 'friends' || s.invitationPref === 'disabled' ? s.invitationPref : 'everyone';
  const authMode = r.authMode === 'google' || r.authMode === 'guest' || r.authMode === 'cartel' ? r.authMode : 'none';

  const validKey = (v: unknown, fallback: string) =>
    typeof v === 'string' && v.trim().length > 0 ? v : fallback;

  const spinHistory: SpinHistoryEntry[] = Array.isArray(r.spinHistory)
    ? r.spinHistory
        .filter((x): x is SpinHistoryEntry => Boolean(x && typeof x === 'object' && typeof (x as SpinHistoryEntry).itemId === 'string'))
        .slice(0, 30)
    : [];

  const recentRewards: string[] = Array.isArray(r.recentRewards)
    ? r.recentRewards.filter((x): x is string => typeof x === 'string').slice(0, 12)
    : [];

  const dailyMapsPlayed: MapId[] = Array.isArray(r.dailyMapsPlayed)
    ? r.dailyMapsPlayed.filter((m): m is MapId => MAP_ORDER.includes(m as MapId))
    : [];

  const hydrated: PlayerProfile = {
    schemaVersion: 5,
    uid: typeof r.uid === 'string' ? r.uid : '',
    authMode,
    playerId,
    callsign,
    avatar: typeof r.avatar === 'string' && r.avatar.length <= 4 ? r.avatar : 'OP',
    characterId,
    favoriteMap,
    mapPlayCounts,
    level: Math.floor(clampNum(r.level, 1, 1, 100)),
    xp: Math.floor(clampNum(r.xp, 0, 0, 9999999)),
    coins: Math.floor(clampNum(r.coins, 700, 0, 9999999)),
    careerKills: Math.floor(clampNum(r.careerKills, 0, 0, 9999999)),
    careerDeaths: Math.floor(clampNum(r.careerDeaths, 0, 0, 9999999)),
    careerAssists: Math.floor(clampNum(r.careerAssists, 0, 0, 9999999)),
    careerWins: Math.floor(clampNum(r.careerWins, 0, 0, 9999999)),
    careerLosses: Math.floor(clampNum(r.careerLosses, 0, 0, 9999999)),
    matchesPlayed: Math.floor(clampNum(r.matchesPlayed, 0, 0, 9999999)),
    primaryWeapon,
    ownedItems,
    equippedWeaponSkin,
    equippedWeaponSkins,
    equippedCharacterSkin:
      typeof r.equippedCharacterSkin === 'string' && ownedItems.includes(r.equippedCharacterSkin)
        ? r.equippedCharacterSkin
        : 'cskin_shadow',
    equippedAccessory:
      typeof r.equippedAccessory === 'string' && ownedItems.includes(r.equippedAccessory)
        ? r.equippedAccessory
        : 'acc_none',
    equippedMapTheme,
    spinHistory,
    recentRewards,
    friends: Array.isArray(r.friends)
      ? r.friends.map((f) => ({
          ...f,
          activity: f.activity ?? (f.online ? 'In Lobby' : 'Offline'),
        }))
      : [],
    incomingRequests: Array.isArray(r.incomingRequests) ? r.incomingRequests : [],
    blockedIds: Array.isArray(r.blockedIds) ? r.blockedIds.filter((x): x is string => typeof x === 'string') : [],
    dailyMissionDate: typeof r.dailyMissionDate === 'string' ? r.dailyMissionDate : getTodayDateKey(),
    dailyMapsPlayed,
    dailyMissions:
      Array.isArray(r.dailyMissions) && r.dailyMissions.length > 0
        ? r.dailyMissions
        : createDefaultDailyMissions(),
    matchHistory: Array.isArray(r.matchHistory) ? r.matchHistory.slice(0, 20) : [],
    settings: {
      sensitivity: clampNum(s.sensitivity, 1.0, 0.2, 2.5),
      touchSensitivity: clampNum(s.touchSensitivity, 1.0, 0.3, 2.5),
      controllerSensitivity: clampNum(s.controllerSensitivity, 1.0, 0.3, 2.5),
      controllerDeadzone: clampNum(s.controllerDeadzone, 0.16, 0.05, 0.4),
      fov: Math.round(clampNum(s.fov, 80, 65, 105)),
      volume: clampNum(s.volume, 0.75, 0, 1),
      musicVolume: clampNum(s.musicVolume, 0.35, 0, 1),
      graphics,
      shadowsEnabled: typeof s.shadowsEnabled === 'boolean' ? s.shadowsEnabled : graphics !== 'low',
      bloomEnabled: typeof s.bloomEnabled === 'boolean' ? s.bloomEnabled : false,
      mobileControlsMode,
      mobileLayout,
      invitationPref,
      showOnlineStatus: typeof s.showOnlineStatus === 'boolean' ? s.showOnlineStatus : true,
      allowFriendRequests: typeof s.allowFriendRequests === 'boolean' ? s.allowFriendRequests : true,
      keyBindings: {
        forward: validKey(kb.forward, DEFAULT_KEY_BINDINGS.forward),
        backward: validKey(kb.backward, DEFAULT_KEY_BINDINGS.backward),
        left: validKey(kb.left, DEFAULT_KEY_BINDINGS.left),
        right: validKey(kb.right, DEFAULT_KEY_BINDINGS.right),
        jump: validKey(kb.jump, DEFAULT_KEY_BINDINGS.jump),
        sprint: validKey(kb.sprint, DEFAULT_KEY_BINDINGS.sprint),
        crouch: validKey(kb.crouch, DEFAULT_KEY_BINDINGS.crouch),
        reload: validKey(kb.reload, DEFAULT_KEY_BINDINGS.reload),
        scoreboard: validKey(kb.scoreboard, DEFAULT_KEY_BINDINGS.scoreboard),
      },
    },
  };

  ensureDailyMissionsFresh(hydrated);
  return hydrated;
}

export async function loadProfile(): Promise<PlayerProfile> {
  const storage = window.pillowfort?.storage;
  if (storage) {
    try {
      const raw = await Promise.race([
        storage.get(SAVE_KEY, null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 900)),
      ]);
      return hydrateProfile(raw);
    } catch {
      return hydrateProfile(null);
    }
  }
  try {
    const str = window.localStorage.getItem(SAVE_KEY);
    if (str) return hydrateProfile(JSON.parse(str));
  } catch {
    if (memStore.has(SAVE_KEY)) return hydrateProfile(memStore.get(SAVE_KEY));
  }
  return hydrateProfile(null);
}

export async function saveProfile(profile: PlayerProfile): Promise<void> {
  const storage = window.pillowfort?.storage;
  if (storage) {
    try {
      await storage.set(SAVE_KEY, profile);
      return;
    } catch {
      // fall through
    }
  }
  memStore.set(SAVE_KEY, cloneDeep(profile));
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(profile));
  } catch {
    // sandboxed iframe without localStorage
  }
}

export function registerAutoSave(getProfile: () => PlayerProfile): () => void {
  const storage = window.pillowfort?.storage;
  if (storage?.onAutoSave) {
    return storage.onAutoSave(() => ({ [SAVE_KEY]: getProfile() }), { intervalMs: 12000 });
  }
  return () => {};
}

export function addXpAndCoins(profile: PlayerProfile, xpGain: number, coinGain: number): void {
  profile.xp += Math.max(0, Math.floor(xpGain));
  profile.coins += Math.max(0, Math.floor(coinGain));
  while (profile.level < 100) {
    const needed = 300 + (profile.level - 1) * 120;
    if (profile.xp >= needed) {
      profile.xp -= needed;
      profile.level += 1;
    } else {
      break;
    }
  }
}

export function updateFavoriteMap(profile: PlayerProfile, mapId: MapId): void {
  profile.mapPlayCounts[mapId] = (profile.mapPlayCounts[mapId] ?? 0) + 1;
  let bestMap: MapId = profile.favoriteMap;
  let bestCount = -1;
  for (const m of MAP_ORDER) {
    const c = profile.mapPlayCounts[m] ?? 0;
    if (c > bestCount) {
      bestCount = c;
      bestMap = m;
    }
  }
  profile.favoriteMap = bestMap;
}

export function updateDailyMissions(
  profile: PlayerProfile,
  kills: number,
  headshots: number,
  won: boolean,
  weaponUsed: WeaponId,
  mapId: MapId
): void {
  ensureDailyMissionsFresh(profile);
  if (!profile.dailyMapsPlayed.includes(mapId)) {
    profile.dailyMapsPlayed.push(mapId);
  }
  for (const m of profile.dailyMissions) {
    if (m.claimed) continue;
    if (m.metric === 'matches') m.progress = Math.min(m.target, m.progress + 1);
    else if (m.metric === 'kills') m.progress = Math.min(m.target, m.progress + kills);
    else if (m.metric === 'wins' && won) m.progress = Math.min(m.target, m.progress + 1);
    else if (m.metric === 'headshots') m.progress = Math.min(m.target, m.progress + headshots);
    else if (m.metric === 'matches_shotgun' && weaponUsed === 'shotgun') {
      m.progress = Math.min(m.target, m.progress + 1);
    } else if (m.metric === 'matches_ar' && weaponUsed === 'ar') {
      m.progress = Math.min(m.target, m.progress + 1);
    } else if (m.metric === 'unique_maps') {
      m.progress = Math.min(m.target, profile.dailyMapsPlayed.length);
    }
  }
}

export function xpNeededForLevel(level: number): number {
  return 300 + (Math.max(1, level) - 1) * 120;
}

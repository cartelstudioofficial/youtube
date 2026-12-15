export type ScreenState =
  | 'login'
  | 'title'
  | 'play'
  | 'online'
  | 'offline'
  | 'bots'
  | 'weapon_select'
  | 'lobby'
  | 'friends'
  | 'missions'
  | 'store'
  | 'leaderboard'
  | 'profile'
  | 'settings'
  | 'playing'
  | 'paused'
  | 'gameover';

export type GameMode = 'tdm';
export type MatchSource = 'online_public' | 'online_private' | 'offline' | 'bots';
export type TdmConfigId = '4v4' | '3v3' | '2v2' | '1v1' | '1v2' | '2v1';
export type BotTdmConfigId = '4v4' | '3v3' | '2v2' | '1v1';
export type BotDifficulty = 'easy' | 'normal' | 'hard';
export type MapId = 'modern_city' | 'jungle' | 'desert_outpost' | 'industrial_factory';
export type CharacterId = 'char_vanguard' | 'char_kaori' | 'char_diego' | 'char_elena' | 'char_tariq';
export type WeaponId = 'ar' | 'shotgun' | 'smg' | 'sniper';
export type SkinRarity = 'Common' | 'Rare' | 'Epic' | 'Legendary';
export type MapThemeId =
  | 'maptheme_standard'
  | 'maptheme_golden_hour'
  | 'maptheme_tactical_dusk'
  | 'maptheme_overcast';
export type TeamId = 'alpha' | 'bravo';
export type StanceType = 'STAND' | 'CROUCH' | 'SLIDE' | 'SPRINT';
export type TransportType = 'host' | 'local' | 'webrtc' | 'bot';
export type MatchOutcome = 'victory' | 'defeat' | 'tie';
export type GraphicsQuality = 'low' | 'medium' | 'high';
export type AuthMode = 'none' | 'guest' | 'google' | 'cartel';
export type PlayerActivity = 'In Lobby' | 'Searching for Match' | 'In Match' | 'Offline';
export type InvitationPref = 'everyone' | 'friends' | 'disabled';
export type MobileLayoutMode = 'standard' | 'compact';

export interface TdmConfigSpec {
  id: TdmConfigId;
  label: string;
  maxTeamA: number;
  maxTeamB: number;
  targetScore: number;
  durationSec: number;
  summary: string;
}

export const TDM_CONFIGS: Record<TdmConfigId, TdmConfigSpec> = {
  '4v4': {
    id: '4v4',
    label: '4v4',
    maxTeamA: 4,
    maxTeamB: 4,
    targetScore: 30,
    durationSec: 240,
    summary: '4 TEAM A vs 4 TEAM B',
  },
  '3v3': {
    id: '3v3',
    label: '3v3',
    maxTeamA: 3,
    maxTeamB: 3,
    targetScore: 25,
    durationSec: 210,
    summary: '3 TEAM A vs 3 TEAM B',
  },
  '2v2': {
    id: '2v2',
    label: '2v2',
    maxTeamA: 2,
    maxTeamB: 2,
    targetScore: 20,
    durationSec: 180,
    summary: '2 TEAM A vs 2 TEAM B',
  },
  '1v1': {
    id: '1v1',
    label: '1v1',
    maxTeamA: 1,
    maxTeamB: 1,
    targetScore: 10,
    durationSec: 150,
    summary: '1 TEAM A vs 1 TEAM B',
  },
  '1v2': {
    id: '1v2',
    label: '1v2',
    maxTeamA: 1,
    maxTeamB: 2,
    targetScore: 15,
    durationSec: 180,
    summary: '1 TEAM A vs 2 TEAM B',
  },
  '2v1': {
    id: '2v1',
    label: '2v1',
    maxTeamA: 2,
    maxTeamB: 1,
    targetScore: 15,
    durationSec: 180,
    summary: '2 TEAM A vs 1 TEAM B',
  },
};

export const TDM_CONFIG_ORDER: TdmConfigId[] = ['4v4', '3v3', '2v2', '1v1', '1v2', '2v1'];
export const BOT_CONFIG_ORDER: BotTdmConfigId[] = ['4v4', '3v3', '2v2', '1v1'];

export interface MapSpec {
  id: MapId;
  name: string;
  location: string;
  description: string;
  accentColor: string;
}

export interface CharacterSpec {
  id: CharacterId;
  name: string;
  callsign: string;
  styleTag: string;
  outfit: string;
  accessories: string[];
  description: string;
  modelPath: string;
  accentColor: string;
  avatarGlyph: string;
  assignedWeapon?: WeaponId;
}

export interface WeaponConfig {
  id: WeaponId;
  slot: number;
  name: string;
  shortName: string;
  category: string;
  description: string;
  assignedCharacterId: CharacterId;
  modelPath: string;
  sfxName: 'ar' | 'shotgun' | 'smg' | 'sniper';
  magSize: number;
  rpm: number;
  pellets: number;
  damageBody: number;
  damageHead: number;
  falloffStart: number;
  falloffEnd: number;
  reloadTime: number;
  automatic: boolean;
  spreadHip: number;
  spreadAds: number;
  recoilPitch: number;
  recoilYaw: number;
  adsFov: number;
  heatPerShot: number;
  hipPos: [number, number, number];
  adsPos: [number, number, number];
  scale: number;
  statBars: {
    damage: number;
    fireRate: number;
    accuracy: number;
    range: number;
    mobility: number;
  };
}

export interface ColliderBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  tag?: string;
}

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
  team: TeamId | 'flank' | 'range';
  zone?: string;
}

export interface KeyBindings {
  forward: string;
  backward: string;
  left: string;
  right: string;
  jump: string;
  sprint: string;
  crouch: string;
  reload: string;
  scoreboard: string;
}

export interface PlayerSettings {
  sensitivity: number;
  touchSensitivity: number;
  controllerSensitivity: number;
  controllerDeadzone: number;
  fov: number;
  volume: number;
  musicVolume: number;
  graphics: GraphicsQuality;
  shadowsEnabled: boolean;
  bloomEnabled: boolean;
  mobileControlsMode: 'auto' | 'on' | 'off';
  mobileLayout: MobileLayoutMode;
  invitationPref: InvitationPref;
  showOnlineStatus: boolean;
  allowFriendRequests: boolean;
  keyBindings: KeyBindings;
}

export interface OnlinePlayerPresence {
  uid: string;
  playerId: string;
  username: string;
  avatar: string;
  level: number;
  characterId: CharacterId;
  online: boolean;
  activity: PlayerActivity;
  lastSeen: number;
  roomCode?: string;
}

export interface FriendEntry {
  uid?: string;
  playerId: string;
  username: string;
  avatar: string;
  level: number;
  characterId?: CharacterId;
  favoriteMap?: MapId;
  online: boolean;
  activity: PlayerActivity;
  wins: number;
  losses?: number;
  matchesPlayed?: number;
  kills: number;
}

export interface FriendRequest {
  id: string;
  fromUid?: string;
  fromPlayerId: string;
  fromUsername: string;
  fromAvatar: string;
  fromLevel: number;
  createdAt: number;
}

export interface RoomInvite {
  id: string;
  fromUid?: string;
  toUid?: string;
  fromPlayerId: string;
  fromUsername: string;
  roomCode: string;
  roomName: string;
  config: TdmConfigId;
  mapId: MapId;
  hasPassword: boolean;
  bypassPassword?: boolean;
  expiresAt: number;
}

export interface MatchHistoryEntry {
  id: string;
  date: string;
  source: MatchSource;
  mapId: MapId;
  config: TdmConfigId;
  outcome: MatchOutcome;
  scoreA: number;
  scoreB: number;
  kills: number;
  deaths: number;
  assists?: number;
  weaponUsed?: WeaponId;
}

export interface DailyMission {
  id: string;
  title: string;
  description: string;
  metric:
    | 'matches'
    | 'kills'
    | 'wins'
    | 'headshots'
    | 'matches_shotgun'
    | 'matches_ar'
    | 'unique_maps';
  target: number;
  progress: number;
  rewardCoins: number;
  rewardXp: number;
  claimed: boolean;
}

export interface StoreItem {
  id: string;
  category: 'weapon_skin' | 'character_skin' | 'avatar' | 'accessory' | 'map_theme';
  name: string;
  description: string;
  rarity: SkinRarity;
  appearance: string;
  compatibility: string;
  weaponId?: WeaponId;
  mapThemeId?: MapThemeId;
  price: number;
  previewColor: string;
  previewCss?: string;
  accentHex?: number;
  avatarGlyph?: string;
  spinEligible?: boolean;
}

export interface SpinHistoryEntry {
  id: string;
  timestamp: number;
  itemId: string;
  itemName: string;
  rarity: SkinRarity;
  category: StoreItem['category'];
  duplicateRefund: number;
}

export interface PlayerProfile {
  schemaVersion: number;
  uid: string;
  authMode: AuthMode;
  playerId: string;
  callsign: string;
  avatar: string;
  characterId: CharacterId;
  favoriteMap: MapId;
  mapPlayCounts: Record<MapId, number>;
  level: number;
  xp: number;
  coins: number;
  careerKills: number;
  careerDeaths: number;
  careerAssists: number;
  careerWins: number;
  careerLosses: number;
  matchesPlayed: number;
  primaryWeapon: WeaponId;
  ownedItems: string[];
  equippedWeaponSkin: string;
  equippedWeaponSkins: Record<WeaponId, string>;
  equippedCharacterSkin: string;
  equippedAccessory: string;
  equippedMapTheme: MapThemeId;
  spinHistory: SpinHistoryEntry[];
  recentRewards: string[];
  friends: FriendEntry[];
  incomingRequests: FriendRequest[];
  blockedIds: string[];
  dailyMissionDate: string;
  dailyMapsPlayed: MapId[];
  dailyMissions: DailyMission[];
  matchHistory: MatchHistoryEntry[];
  settings: PlayerSettings;
}

export interface KillFeedEntry {
  killer: string;
  killerTeam: TeamId;
  victim: string;
  victimTeam: TeamId;
  weapon: string;
  headshot: boolean;
  ttl: number;
}

export interface NetworkPlayer {
  id: string;
  uid?: string;
  playerId: string;
  name: string;
  avatar: string;
  characterId: CharacterId;
  level: number;
  team: TeamId;
  isHost: boolean;
  isBot?: boolean;
  ready: boolean;
  transport: TransportType;
  connected: boolean;
  kills: number;
  deaths: number;
  assists: number;
  headshots: number;
  hp: number;
  alive: boolean;
  respawnTimer: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  stance: StanceType;
  weapon: WeaponId;
  ping: number;
}

export interface PublicRoomSummary {
  roomCode: string;
  roomName: string;
  hostName: string;
  currentPlayers: number;
  maxPlayers: number;
  config: TdmConfigId;
  mapId: MapId;
  status: 'OPEN' | 'IN MATCH' | 'FULL';
  hasPassword: boolean;
  lastSeen: number;
}

export interface RoomState {
  roomCode: string;
  roomName: string;
  source: MatchSource;
  isPublic: boolean;
  hasPassword: boolean;
  passwordHash?: string;
  botsEnabled?: boolean;
  botDifficulty: BotDifficulty;
  config: TdmConfigId;
  mapId: MapId;
  hostId: string;
  phase: 'lobby' | 'playing' | 'gameover';
  players: NetworkPlayer[];
  scoreA: number;
  scoreB: number;
  targetScore: number;
  timeRemaining: number;
  overtime: boolean;
  winner: TeamId | 'tie' | null;
}

export interface MatchStats {
  kills: number;
  deaths: number;
  assists: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  noHitStreak: number;
  bestNoHitStreak: number;
  alphaScore: number;
  bravoScore: number;
}

export interface BotMatchOptions {
  config: BotTdmConfigId;
  difficulty: BotDifficulty;
  playerTeam: TeamId;
  botsTeamA: number;
  botsTeamB: number;
  mapId: MapId;
}

export interface OfflineMatchOptions {
  config: TdmConfigId;
  playerTeam: TeamId;
  mapId: MapId;
}

export interface GameHandle {
  state: {
    screen: ScreenState;
    authMode: AuthMode;
    mode: GameMode;
    source: MatchSource;
    config: TdmConfigId;
    mapId: MapId;
    characterId: CharacterId;
    roomCode: string;
    playerId: string;
    isHost: boolean;
    botsEnabled: boolean;
    botCount: number;
    connectedPlayers: number;
    onlinePlayersTotal: number;
    teamACount: number;
    teamBCount: number;
    myTeam: TeamId;
    score: number;
    lives: number;
    hp: number;
    ammo: number;
    weapon: WeaponId;
    weaponSkin: string;
    coins: number;
    timeRemaining: number;
    overtime: boolean;
    lightingMode: 'DAYTIME' | 'NIGHTTIME';
    controllerConnected: boolean;
    player: { x: number; y: number; z: number; yaw: number; pitch: number; stance: string };
    stats: MatchStats;
  };
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  navigate(screen: ScreenState): void;
  enterAsGuest(): void;
  selectWeapon(weaponId: WeaponId): void;
  startPublicMatchmaking(config?: TdmConfigId, mapId?: MapId): void;
  createPrivateRoom(config?: TdmConfigId, mapId?: MapId, roomName?: string, password?: string): Promise<string>;
  startBotMatch(opts?: Partial<BotMatchOptions>): void;
  startOfflineMatch(opts?: Partial<OfflineMatchOptions>): void;
  joinRoom(roomCode: string, password?: string): Promise<void>;
  assignTeam(playerId: string, team: TeamId): boolean;
  startMatch(): boolean;
}

declare global {
  interface Window {
    game?: GameHandle;
    pillowfort?: {
      storage?: {
        get<T = unknown>(key: string, defaultValue?: T): Promise<T>;
        set(key: string, value: unknown): Promise<void>;
        delete(key: string): Promise<void>;
        onAutoSave?(cb: () => Record<string, unknown>, opts?: { intervalMs?: number }): () => void;
      };
      gamepad?: {
        setControls?: (opts: unknown) => void;
      };
      multiplayer?: unknown;
    };
  }
}

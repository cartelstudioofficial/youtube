export interface CategoryRef {
  slug: string;
  name: string;
}

export interface Game {
  id: string;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  category: CategoryRef;
  developer: { id: string | null; name: string } | null;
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
  controllerConfig: ControllerConfig | null;
  customController: boolean;
}

export interface HomeData {
  featured: Game[];
  trending: Game[];
  popular: Game[];
  newReleases: Game[];
  recentlyAdded: Game[];
  action: Game[];
  puzzle: Game[];
  arcade: Game[];
  multiplayer: Game[];
  mobile: Game[];
  bigScreen: Game[];
  categories: CategoryWithCount[];
}

export interface CategoryWithCount extends CategoryRef {
  description: string;
  count: number;
}

export interface GameList {
  items: Game[];
  total: number;
  page: number;
  pages: number;
}

export interface ControllerButton {
  id: string;
  label: string;
  color?: string;
}

export interface ControllerConfig {
  version: number;
  layout: 'joystick' | 'dpad' | 'steer' | 'gamepad';
  accent?: string;
  buttons: ControllerButton[];
  hints?: string;
}

export interface RoomPlayer {
  id: string;
  nickname: string;
  slot: number;
  connected: boolean;
  color: string;
}

export interface PublicRoom {
  code: string;
  roomId: string;
  game: {
    id: string;
    slug: string;
    name: string;
    aspectRatio: string;
    playerMin: number;
    playerMax: number;
  };
  status: 'LOBBY' | 'STARTED' | 'ENDED' | 'EXPIRED';
  maxPlayers: number;
  startedAt: number | null;
  expiresAt: number;
  players: RoomPlayer[];
}

export interface CreatedRoom {
  code: string;
  roomId: string;
  hostToken: string;
  expiresAt: string;
  maxPlayers: number;
  game: {
    slug: string;
    name: string;
    playerMin: number;
    playerMax: number;
    coverKey: string;
    aspectRatio: string;
    playUrl: string | null;
  };
  controllerConfig: ControllerConfig;
  joinUrl: string;
  qrSvg: string;
}

export interface JoinResult {
  playerToken: string;
  playerId: string;
  slot: number;
  color: string;
  nickname: string;
  room: PublicRoom;
  game: {
    slug: string;
    name: string;
    category: string;
    coverKey: string;
    aspectRatio: string;
    studioLabel: string;
  } | null;
  controllerConfig: ControllerConfig;
  customControllerUrl: string | null;
}

export interface ConsoleControlButton {
  id: string;
  label: string;
  code: string;
}

export interface ConsoleGameContext {
  slug: string;
  name: string;
  controls: {
    layout: 'joystick' | 'dpad' | 'steer' | 'gamepad';
    movement: { up: string; down: string; left: string; right: string };
    buttons: ConsoleControlButton[];
    hints: string;
  };
}

export interface ConsoleContextState {
  screen: 'storefront' | 'game';
  path: string;
  game: ConsoleGameContext | null;
}

export interface ConsolePhone {
  id: string;
  nickname: string;
  slot: number;
  connected: boolean;
  color: string;
}

export interface ConsoleSessionInfo {
  code: string;
  consoleId: string;
  status: 'LOBBY' | 'ACTIVE' | 'ENDED' | 'EXPIRED';
  context: ConsoleContextState;
  maxPhones: number;
  startedAt: number | null;
  expiresAt: number;
  phones: ConsolePhone[];
}

export interface CreatedConsoleSession {
  code: string;
  consoleId: string;
  hostToken: string;
  expiresAt: string;
  maxPhones: number;
  joinUrl: string;
  qrSvg: string;
}

export interface ConsoleJoinResult {
  phoneToken: string;
  phoneId: string;
  slot: number;
  color: string;
  nickname: string;
  session: ConsoleSessionInfo;
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  roles: string[];
  developerId: string | null;
  studioName: string | null;
  developerStatus: string | null;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
}

export interface PackageCheck {
  name: string;
  ok: boolean;
  message: string;
}

export interface PackageFile {
  path: string;
  bytes: number;
  type: string;
}

export interface PackageValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
  checks: PackageCheck[];
  entryFile: string;
  files: PackageFile[];
  totalBytes: number;
  entryCount: number;
  checksum: string;
  validatedAt?: string;
}

export interface Submission {
  id: string;
  publicId: string;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  category: CategoryRef | null;
  playerMin: number;
  playerMax: number;
  devices: string[];
  inputs: string[];
  playModes: string[];
  aspectRatio: string;
  coverUrl: string | null;
  bannerUrl: string | null;
  screenshots: string[];
  status: 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  rejectionReason: string | null;
  validation: PackageValidation;
  package: { entryFile: string; bytes: number; checksum: string; hasSource: boolean };
  gameId: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface SubmissionReview {
  action: string;
  reason: string | null;
  createdAt: string;
}

export interface AdminSubmission extends Submission {
  developer: {
    studioName: string;
    email: string;
    name: string;
    website: string | null;
    status: string;
  };
  controllerConfig: unknown;
  customController: boolean;
}

export interface AdminGame {
  id: string;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  status: string;
  featured: boolean;
  playsCount: number;
  category: CategoryRef;
  developer: string;
  coverUrl: string | null;
  bannerUrl: string | null;
  devices: string[];
  inputs: string[];
  playModes: string[];
  playerMin: number;
  playerMax: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DeveloperSummary {
  id: string;
  studioName: string;
  website: string | null;
  status: string;
  userStatus: string;
  email: string;
  displayName: string;
  submissions: number;
  publishedGames: number;
  createdAt: string;
}

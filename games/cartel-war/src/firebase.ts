import type {
  CharacterId,
  FriendEntry,
  FriendRequest,
  MapId,
  OnlinePlayerPresence,
  PlayerActivity,
  PlayerProfile,
  PublicRoomSummary,
  RoomInvite,
  TdmConfigId,
} from './types';
import type { LeaderboardRow } from './storeData';
import { hydrateProfile } from './platform';

function cloneDeep<T>(value: T): T {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * CARTEL WAR cloud service, backed by the signed-in Cartel Play account.
 *
 * The original build talked to its own Firebase project (and its anonymous
 * auth is disabled there). This build instead receives a short-lived Cartel
 * Play bearer token via `?cpToken=...` / `?cpOrigin=...` from the platform and
 * stores profiles, friends, invitations, presence and public rooms on Cartel
 * Play. Real-time room packets are relayed by Cartel Play's WebSocket gateway
 * (see network.ts), so friends on different laptops can play together.
 */

const CP_TOKEN_KEY = 'cw_cp_token_v1';
const LEGACY_SESSION_KEY = 'cw_fb_session_v1';
const REQUEST_TIMEOUT_MS = 15000;

interface CpTokenPayload {
  sub: string;
  name?: string;
  exp?: number;
}

interface CartelSession {
  uid: string;
  token: string;
  authMode: 'cartel';
  displayName?: string;
}

export interface AuthEnvironmentInfo {
  isEmbeddedIframe: boolean;
  isOpaqueOrigin: boolean;
  isOffline: boolean;
  isHeadless: boolean;
  origin: string;
  hostname: string;
  canRunGoogleOAuth: boolean;
  canOpenNewTab: boolean;
}

export interface GoogleAuthResult {
  ok: boolean;
  profile: PlayerProfile;
  message: string;
  usedCloud: boolean;
  redirecting?: boolean;
  reason?: 'iframe_blocked' | 'offline' | 'unauthorized_domain' | 'provider_disabled' | 'cancelled' | 'error';
  canOpenNewTab?: boolean;
}

export interface FirebaseCallbacks {
  onPresenceList: (players: OnlinePlayerPresence[]) => void;
  onCloudInvites: (invites: RoomInvite[]) => void;
  onCloudFriendRequests: (reqs: FriendRequest[]) => void;
  onCloudFriends: (friends: FriendEntry[]) => void;
  onCloudRooms: (rooms: PublicRoomSummary[]) => void;
  onCloudStatus: (connected: boolean, label: string) => void;
}

export function getAuthEnvironment(): AuthEnvironmentInfo {
  if (typeof window === 'undefined') {
    return {
      isEmbeddedIframe: false,
      isOpaqueOrigin: true,
      isOffline: true,
      isHeadless: true,
      origin: 'null',
      hostname: '',
      canRunGoogleOAuth: false,
      canOpenNewTab: false,
    };
  }
  let isEmbeddedIframe = false;
  try {
    isEmbeddedIframe = window.self !== window.top;
  } catch {
    isEmbeddedIframe = true;
  }
  const origin = window.location.origin ?? 'null';
  const protocol = window.location.protocol ?? '';
  const hostname = window.location.hostname ?? '';
  const isOpaqueOrigin = origin === 'null' || protocol === 'file:' || protocol === 'about:' || protocol === 'blob:';
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const isHeadless = typeof navigator !== 'undefined' && navigator.webdriver === true;
  return {
    isEmbeddedIframe,
    isOpaqueOrigin,
    isOffline,
    isHeadless,
    origin,
    hostname,
    canRunGoogleOAuth: !isEmbeddedIframe && !isOpaqueOrigin && !isOffline && !isHeadless,
    canOpenNewTab: !isOpaqueOrigin && (protocol === 'https:' || protocol === 'http:'),
  };
}

function decodeTokenPayload(token: string): CpTokenPayload | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const padded = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const raw = atob(padded);
    const bytes = Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as CpTokenPayload;
    if (!parsed || typeof parsed.sub !== 'string' || !parsed.sub) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Origin that serves the Cartel Play API (passed by the platform iframe/url). */
export function cartelPlayOrigin(): string {
  try {
    const fromQuery = new URLSearchParams(window.location.search).get('cpOrigin');
    if (fromQuery) return fromQuery.replace(/\/+$/, '');
  } catch {
    /* ignore */
  }
  try {
    if (document.referrer) return new URL(document.referrer).origin;
  } catch {
    /* ignore */
  }
  return window.location.origin;
}

/** The platform gives the game a fresh token on every open. */
export function readCartelToken(): string | null {
  try {
    const url = new URL(window.location.href);
    const fromUrl = url.searchParams.get('cpToken');
    if (fromUrl) {
      try {
        window.sessionStorage.setItem(CP_TOKEN_KEY, fromUrl);
      } catch {
        /* storage may be blocked */
      }
      url.searchParams.delete('cpToken');
      try {
        window.history.replaceState({}, document.title, url.toString());
      } catch {
        /* ignore */
      }
      return fromUrl;
    }
    // Old builds stored the token shared across all tabs; keep tokens per tab instead.
    try {
      window.localStorage.removeItem(CP_TOKEN_KEY);
    } catch {
      /* ignore */
    }
    let stored: string | null = null;
    try {
      stored = window.sessionStorage.getItem(CP_TOKEN_KEY);
    } catch {
      stored = null;
    }
    if (!stored) return null;
    const payload = decodeTokenPayload(stored);
    if (!payload || (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now())) {
      try {
        window.sessionStorage.removeItem(CP_TOKEN_KEY);
      } catch {
        /* ignore */
      }
      return null;
    }
    return stored;
  } catch {
    return null;
  }
}

export class FirebaseService {
  private session: CartelSession | null = null;
  private cloudReachable = false;
  private currentActivity: PlayerActivity = 'In Lobby';
  private pollTimer: number | null = null;
  private presenceTimer: number | null = null;
  private activeProfile: PlayerProfile | null = null;
  private restorePromise: Promise<GoogleAuthResult | null> | null = null;
  private readonly callbacks: FirebaseCallbacks;

  constructor(callbacks: FirebaseCallbacks) {
    this.callbacks = callbacks;
    try {
      window.localStorage.removeItem(LEGACY_SESSION_KEY);
      window.localStorage.removeItem(CP_TOKEN_KEY);
    } catch {
      /* ignore */
    }
    const token = readCartelToken();
    if (token) {
      const payload = decodeTokenPayload(token);
      if (payload) {
        this.session = {
          uid: payload.sub,
          token,
          authMode: 'cartel',
          displayName: typeof payload.name === 'string' ? payload.name : undefined,
        };
      }
    }
    window.addEventListener('beforeunload', () => {
      this.markOfflineBeacon();
    });
    window.addEventListener('pagehide', () => {
      this.markOfflineBeacon();
    });
  }

  public getEnvironment(): AuthEnvironmentInfo {
    return getAuthEnvironment();
  }

  public isCloudConnected(): boolean {
    return this.cloudReachable && this.session !== null;
  }

  public getSession(): CartelSession | null {
    return this.session;
  }

  private authHeaders(withBody = false): Record<string, string> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (withBody) headers['Content-Type'] = 'application/json';
    if (this.session?.token) headers.Authorization = `Bearer ${this.session.token}`;
    return headers;
  }

  private async apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
    if (!this.session) throw new Error('Not signed in to Cartel Play.');
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await fetch(`${cartelPlayOrigin()}/api/cw${path}`, {
        ...init,
        headers: { ...this.authHeaders(Boolean(init.body)), ...(init.headers ?? {}) },
        signal: controller.signal,
      });
    } finally {
      window.clearTimeout(timer);
    }
  }

  public async handleRedirectResult(_currentLocalProfile: PlayerProfile): Promise<GoogleAuthResult | null> {
    return null;
  }

  public async restoreAuthSession(currentLocalProfile: PlayerProfile): Promise<GoogleAuthResult | null> {
    if (!this.session || this.session.authMode !== 'cartel') return null;
    // Boot, sign-in and a manual guest click can ask for the same session at
    // once; share one request so a late failure can never replace a profile
    // that already signed in.
    if (!this.restorePromise) {
      this.restorePromise = this.doRestoreAuthSession(currentLocalProfile).finally(() => {
        this.restorePromise = null;
      });
    }
    return this.restorePromise;
  }

  private async doRestoreAuthSession(currentLocalProfile: PlayerProfile): Promise<GoogleAuthResult | null> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const loaded = await this.loadCloudProfile(currentLocalProfile);
        this.cloudReachable = true;
        this.activeProfile = loaded;
        this.startCloudLoops();
        this.callbacks.onCloudStatus(true, 'CARTEL PLAY ONLINE');
        return {
          ok: true,
          profile: loaded,
          message: `Signed in with Cartel Play as ${loaded.callsign} (${loaded.playerId})`,
          usedCloud: true,
        };
      } catch {
        if (attempt === 0) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, 700));
        }
      }
    }
    this.cloudReachable = false;
    this.callbacks.onCloudStatus(false, 'CARTEL PLAY OFFLINE');
    return null;
  }

  private async loadCloudProfile(fallbackLocal: PlayerProfile): Promise<PlayerProfile> {
    if (!this.session) return fallbackLocal;
    const resp = await this.apiFetch('/profile');
    if (!resp.ok) throw new Error(`Profile request failed (${resp.status}).`);
    const body = (await resp.json()) as { profile?: Record<string, unknown> };
    const raw = body.profile && typeof body.profile === 'object' ? body.profile : {};
    return hydrateProfile({
      ...fallbackLocal,
      ...raw,
      uid: this.session.uid,
      authMode: 'cartel',
    });
  }

  /**
   * Cartel Play is the single sign-in. If a game token is present, "guest"
   * still signs into the player's Cartel Play cloud profile; without a token
   * the game falls back to a local offline profile.
   */
  public async signInAsGuest(currentLocalProfile: PlayerProfile): Promise<{
    ok: boolean;
    profile: PlayerProfile;
    usedCloud: boolean;
    message: string;
  }> {
    if (this.session) {
      const restored = await this.restoreAuthSession(currentLocalProfile);
      if (restored?.ok) return { ok: true, profile: restored.profile, usedCloud: true, message: restored.message };
    }
    const next = cloneDeep(currentLocalProfile);
    next.authMode = 'guest';
    if (!next.uid) next.uid = `guest_${next.playerId.replace(/[^A-Z0-9]/g, '')}`;
    this.activeProfile = next;
    this.callbacks.onCloudStatus(false, 'GUEST MODE (LOCAL)');
    return { ok: true, profile: next, usedCloud: false, message: 'Playing offline as guest.' };
  }

  public async signInWithGoogle(currentLocalProfile: PlayerProfile): Promise<GoogleAuthResult> {
    if (this.session) {
      const restored = await this.restoreAuthSession(currentLocalProfile);
      if (restored?.ok) return restored;
    }
    return {
      ok: false,
      profile: currentLocalProfile,
      message: 'Sign in to Cartel Play in your browser, then open CARTEL WAR from your library (or the "Online with friends" button) to play online.',
      usedCloud: false,
      reason: 'error',
    };
  }

  public async logout(): Promise<void> {
    await this.markOffline();
    this.stopCloudLoops();
    this.session = null;
    this.cloudReachable = false;
    this.activeProfile = null;
    try {
      window.sessionStorage.removeItem(CP_TOKEN_KEY);
      window.localStorage.removeItem(CP_TOKEN_KEY);
    } catch {
      /* ignore */
    }
    this.callbacks.onCloudStatus(false, 'SIGNED OUT');
  }

  public async saveCloudProfile(profile: PlayerProfile): Promise<void> {
    this.activeProfile = profile;
    if (!this.cloudReachable || !this.session || profile.authMode !== 'cartel') return;
    const safeFields = {
      uid: profile.uid,
      playerId: profile.playerId,
      callsign: profile.callsign,
      avatar: profile.avatar,
      characterId: profile.characterId,
      favoriteMap: profile.favoriteMap,
      level: profile.level,
      xp: profile.xp,
      coins: profile.coins,
      careerKills: profile.careerKills,
      careerDeaths: profile.careerDeaths,
      careerAssists: profile.careerAssists,
      careerWins: profile.careerWins,
      careerLosses: profile.careerLosses,
      matchesPlayed: profile.matchesPlayed,
      primaryWeapon: profile.primaryWeapon,
      ownedItems: profile.ownedItems,
      equippedWeaponSkin: profile.equippedWeaponSkin,
      equippedWeaponSkins: profile.equippedWeaponSkins,
      equippedCharacterSkin: profile.equippedCharacterSkin,
      equippedAccessory: profile.equippedAccessory,
      equippedMapTheme: profile.equippedMapTheme,
      spinHistory: profile.spinHistory.slice(0, 20),
      recentRewards: profile.recentRewards.slice(0, 12),
      dailyMissionDate: profile.dailyMissionDate,
      dailyMapsPlayed: profile.dailyMapsPlayed,
      dailyMissions: profile.dailyMissions,
      updatedAt: Date.now(),
    };
    try {
      await this.apiFetch('/profile', {
        method: 'PUT',
        body: JSON.stringify({ profile: safeFields }),
      });
    } catch {
      /* offline write failures are ignored, local save still has it */
    }
  }

  /** Exact Player ID lookup (CW-XXXXX) for friend search. */
  public async searchPlayerById(playerId: string): Promise<FriendEntry | null> {
    if (!this.cloudReachable || !this.session) return null;
    try {
      const resp = await this.apiFetch(`/players/${encodeURIComponent(playerId.trim().toUpperCase())}`);
      if (!resp.ok) return null;
      return (await resp.json()) as FriendEntry;
    } catch {
      return null;
    }
  }

  /** Search registered players by exact Player ID or callsign (case-insensitive). */
  public async searchPlayers(query: string): Promise<FriendEntry[]> {
    if (!this.cloudReachable || !this.session) return [];
    const clean = query.trim();
    if (!clean) return [];
    try {
      const resp = await this.apiFetch(`/players?q=${encodeURIComponent(clean)}`);
      if (!resp.ok) return [];
      const body = (await resp.json()) as { players?: FriendEntry[] } | FriendEntry[];
      return Array.isArray(body) ? body : Array.isArray(body.players) ? body.players : [];
    } catch {
      return [];
    }
  }

  public async sendCloudFriendRequest(
    targetUid: string,
    _fromProfile: PlayerProfile,
  ): Promise<'sent' | 'autoAccepted' | 'alreadyFriends' | 'failed'> {
    if (!this.cloudReachable || !this.session || !targetUid || targetUid === this.session.uid) return 'failed';
    try {
      const resp = await this.apiFetch('/friend-requests', {
        method: 'POST',
        body: JSON.stringify({ toUid: targetUid }),
      });
      if (!resp.ok) return 'failed';
      const body = (await resp.json().catch(() => ({}))) as { autoAccepted?: boolean; alreadyFriends?: boolean };
      if (body.alreadyFriends) return 'alreadyFriends';
      if (body.autoAccepted) return 'autoAccepted';
      return 'sent';
    } catch {
      return 'failed';
    }
  }

  /** Accepts an incoming request on the server; creates a mutual friendship. */
  public async acceptCloudFriendRequest(requestId: string): Promise<boolean> {
    if (!this.cloudReachable || !this.session || !requestId) return false;
    try {
      const resp = await this.apiFetch(`/friend-requests/${encodeURIComponent(requestId)}/accept`, {
        method: 'POST',
      });
      return resp.ok;
    } catch {
      return false;
    }
  }

  /** Removes a friendship from both sides on the server. */
  public async removeCloudFriend(playerId: string): Promise<void> {
    if (!this.cloudReachable || !this.session || !playerId) return;
    try {
      await this.apiFetch(`/friends/${encodeURIComponent(playerId)}`, { method: 'DELETE' });
    } catch {
      /* ignore */
    }
  }

  public async resolveFriendRequest(requestId: string): Promise<void> {
    if (!this.cloudReachable || !this.session || !requestId) return;
    try {
      await this.apiFetch(`/friend-requests/${encodeURIComponent(requestId)}`, { method: 'DELETE' });
    } catch {
      /* ignore */
    }
  }

  /** Force an immediate /state poll (e.g. right after accepting a request). */
  public async refreshNow(): Promise<void> {
    await this.pollCloudState();
  }

  public async sendCloudRoomInvite(targetUid: string, invite: RoomInvite): Promise<boolean> {
    if (!this.cloudReachable || !this.session || !targetUid) return false;
    try {
      const resp = await this.apiFetch('/invites', {
        method: 'POST',
        body: JSON.stringify({ toUid: targetUid, invite }),
      });
      return resp.ok;
    } catch {
      return false;
    }
  }

  public async fetchLeaderboard(): Promise<LeaderboardRow[]> {
    if (!this.cloudReachable || !this.session) return [];
    try {
      const resp = await this.apiFetch('/leaderboard');
      if (!resp.ok) return [];
      return (await resp.json()) as LeaderboardRow[];
    } catch {
      return [];
    }
  }

  public setActivity(activity: PlayerActivity, roomCode?: string): void {
    this.currentActivity = activity;
    void this.pushPresence(roomCode);
  }

  private async pushPresence(roomCode?: string): Promise<void> {
    if (!this.cloudReachable || !this.session || !this.activeProfile) return;
    if (!this.activeProfile.settings.showOnlineStatus) {
      await this.markOffline();
      return;
    }
    const payload: OnlinePlayerPresence = {
      uid: this.session.uid,
      playerId: this.activeProfile.playerId,
      username: this.activeProfile.callsign,
      avatar: this.activeProfile.avatar,
      level: this.activeProfile.level,
      characterId: this.activeProfile.characterId,
      online: true,
      activity: this.currentActivity,
      lastSeen: Date.now(),
      roomCode: roomCode ?? '',
    };
    try {
      await this.apiFetch('/presence', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    } catch {
      /* ignore transient network failure */
    }
  }

  public async markOffline(): Promise<void> {
    if (!this.cloudReachable || !this.session) return;
    try {
      await this.apiFetch('/presence', { method: 'DELETE' });
    } catch {
      /* ignore */
    }
  }

  private markOfflineBeacon(): void {
    if (!this.cloudReachable || !this.session) return;
    try {
      void fetch(`${cartelPlayOrigin()}/api/cw/presence`, {
        method: 'DELETE',
        headers: this.authHeaders(),
        keepalive: true,
      });
    } catch {
      /* ignore */
    }
  }

  public async publishLiveRoom(summary: PublicRoomSummary & { isPublic: boolean; hostUid: string }): Promise<void> {
    if (!this.cloudReachable || !this.session) return;
    try {
      await this.apiFetch('/rooms', {
        method: 'PUT',
        body: JSON.stringify({ ...summary, hostUid: this.session.uid, isPublic: Boolean(summary.isPublic) }),
      });
    } catch {
      /* ignore */
    }
  }

  public async removeLiveRoom(roomCode: string): Promise<void> {
    if (!this.cloudReachable || !this.session) return;
    try {
      await this.apiFetch(`/rooms/${encodeURIComponent(roomCode)}`, { method: 'DELETE' });
    } catch {
      /* ignore */
    }
  }

  // Legacy WebRTC signaling hooks are unused; network.ts uses the Cartel Play relay.
  public async postSignal(_roomCode: string, _peerKey: string, _payload: unknown): Promise<void> {}

  public async readSignals(_roomCode: string): Promise<Record<string, { ts: number; data: unknown }>> {
    return {};
  }

  private startCloudLoops(): void {
    this.stopCloudLoops();
    void this.pushPresence();
    void this.pollCloudState();
    this.presenceTimer = window.setInterval(() => void this.pushPresence(), 15_000);
    this.pollTimer = window.setInterval(() => void this.pollCloudState(), 4_000);
  }

  private stopCloudLoops(): void {
    if (this.presenceTimer !== null) {
      clearInterval(this.presenceTimer);
      this.presenceTimer = null;
    }
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private async pollCloudState(): Promise<void> {
    if (!this.cloudReachable || !this.session) return;
    try {
      const resp = await this.apiFetch('/state');
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        presence?: OnlinePlayerPresence[];
        rooms?: PublicRoomSummary[];
        invites?: RoomInvite[];
        friendRequests?: FriendRequest[];
        friends?: FriendEntry[];
      };
      this.callbacks.onPresenceList(Array.isArray(data.presence) ? data.presence : []);
      this.callbacks.onCloudRooms(Array.isArray(data.rooms) ? data.rooms : []);
      if (Array.isArray(data.invites) && data.invites.length > 0) {
        this.callbacks.onCloudInvites(data.invites);
      }
      this.callbacks.onCloudFriendRequests(Array.isArray(data.friendRequests) ? data.friendRequests : []);
      this.callbacks.onCloudFriends(Array.isArray(data.friends) ? data.friends : []);
    } catch {
      /* ignore transient network failure */
    }
  }
}

// Keep type-only imports referenced for older bundlers / IDE tooling.
export type { CharacterId, MapId, TdmConfigId };

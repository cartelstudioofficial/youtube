import {
  TDM_CONFIGS,
  type BotMatchOptions,
  type CharacterId,
  type FriendEntry,
  type FriendRequest,
  type MapId,
  type MatchSource,
  type NetworkPlayer,
  type OfflineMatchOptions,
  type PlayerActivity,
  type PlayerProfile,
  type PublicRoomSummary,
  type RoomInvite,
  type RoomState,
  type SpawnPoint,
  type StanceType,
  type TdmConfigId,
  type TeamId,
  type TransportType,
  type WeaponId,
} from './types';
import { CHARACTER_IDS } from './storeData';
import { FairSpawnSelector, type WorldRaycastFn } from './spawns';
import { cartelPlayOrigin, readCartelToken } from './firebase';

const BC_CHANNEL_NAME = 'cartel_war_tdm_net_v3';

function cloneDeep<T>(value: T): T {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

type NetPacket =
  | { type: 'PUB_SEARCH'; fromId: string; config: TdmConfigId; mapId: MapId }
  | { type: 'PUB_OFFER'; toId: string; roomCode: string; hostId: string; config: TdmConfigId; mapId: MapId; playerCount: number; maxPlayers: number }
  | { type: 'ROOM_LIST_REQ'; fromId: string }
  | { type: 'ROOM_LIST_RES'; toId: string; summary: PublicRoomSummary }
  | { type: 'JOIN_REQ'; roomCode: string; playerId: string; playerProfileId: string; playerName: string; avatar: string; characterId: CharacterId; level: number; passwordHash?: string; inviteBypass?: boolean; transport: TransportType }
  | { type: 'JOIN_REJECT'; toId: string; reason: string }
  | { type: 'READY_TOGGLE'; roomCode: string; playerId: string; ready: boolean }
  | { type: 'ROOM_UPDATE'; room: RoomState }
  | { type: 'MATCH_START'; room: RoomState; spawns: Record<string, { x: number; y: number; z: number; yaw: number }> }
  | { type: 'PLAYER_STATE'; roomCode: string; id: string; x: number; y: number; z: number; yaw: number; pitch: number; stance: StanceType; weapon: WeaponId; alive: boolean }
  | { type: 'PLAYER_FIRE'; roomCode: string; id: string; team: TeamId; weapon: WeaponId; from: [number, number, number]; to: [number, number, number] }
  | { type: 'HIT_CLAIM'; roomCode: string; shooterId: string; targetId: string; damage: number; headshot: boolean; weapon: WeaponId }
  | { type: 'DAMAGE_EVENT'; roomCode: string; targetId: string; attackerId: string; attackerName: string; hp: number; damage: number; headshot: boolean }
  | { type: 'KILL_EVENT'; roomCode: string; killerId: string; killerName: string; killerTeam: TeamId; victimId: string; victimName: string; victimTeam: TeamId; weapon: WeaponId; headshot: boolean; scoreA: number; scoreB: number; assistIds?: string[] }
  | { type: 'RESPAWN_EVENT'; roomCode: string; id: string; x: number; y: number; z: number; yaw: number }
  | { type: 'MATCH_SYNC'; roomCode: string; timeRemaining: number; scoreA: number; scoreB: number; overtime: boolean }
  | { type: 'MATCH_END'; room: RoomState }
  | { type: 'LEAVE'; roomCode: string; playerId: string }
  | { type: 'PING'; roomCode: string; hostId: string; ts: number }
  | { type: 'PONG'; roomCode: string; playerId: string; ts: number }
  | { type: 'PRESENCE_PING'; playerId: string; username: string; avatar: string; characterId: CharacterId; activity: PlayerActivity; level: number; wins: number; kills: number }
  | { type: 'PRESENCE_PONG'; toPlayerId: string; playerId: string; username: string; avatar: string; characterId: CharacterId; activity: PlayerActivity; level: number; wins: number; kills: number }
  | { type: 'FRIEND_REQ'; toPlayerId: string; request: FriendRequest }
  | { type: 'ROOM_INVITE'; toPlayerId: string; invite: RoomInvite };

export interface NetworkCallbacks {
  onRoomUpdate: (room: RoomState) => void;
  onPublicRoomsUpdate: (rooms: PublicRoomSummary[]) => void;
  onMatchmakingState: (searching: boolean, statusText: string, config?: TdmConfigId, mapId?: MapId) => void;
  onMatchStart: (room: RoomState, mySpawn: { x: number; y: number; z: number; yaw: number }) => void;
  onRemoteState: (id: string, x: number, y: number, z: number, yaw: number, pitch: number, stance: StanceType, weapon: WeaponId, alive: boolean) => void;
  onRemoteFire: (id: string, team: TeamId, weapon: WeaponId, from: [number, number, number], to: [number, number, number]) => void;
  onDamageEvent: (targetId: string, attackerId: string, attackerName: string, hp: number, damage: number, headshot: boolean) => void;
  onKillEvent: (killerId: string, killerName: string, killerTeam: TeamId, victimId: string, victimName: string, victimTeam: TeamId, weapon: WeaponId, headshot: boolean, scoreA: number, scoreB: number) => void;
  onRespawnEvent: (id: string, x: number, y: number, z: number, yaw: number) => void;
  onMatchSync: (timeRemaining: number, scoreA: number, scoreB: number, overtime: boolean) => void;
  onMatchEnd: (room: RoomState) => void;
  onNotice: (message: string, isError?: boolean) => void;
  onConnectionStatus: (status: 'connected' | 'reconnecting' | 'disconnected', detail?: string) => void;
  onFriendPresence: (peer: FriendEntry) => void;
  onIncomingFriendRequest: (req: FriendRequest) => void;
  onIncomingRoomInvite: (invite: RoomInvite) => void;
}

function randomCode(len: number): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export async function hashRoomPassword(plain: string): Promise<string> {
  const trimmed = plain.trim();
  if (!trimmed) return '';
  const salted = `CW_SALT_V2:${trimmed}`;
  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    try {
      const buf = new TextEncoder().encode(salted);
      const hashBuf = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // fallback below
    }
  }
  // Deterministic non-reversible fallback hash if subtle crypto is unavailable in insecure context
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < salted.length; i++) {
    const ch = salted.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export class NetworkManager {
  public readonly localId: string;
  private localProfile: PlayerProfile | null = null;
  private room: RoomState | null = null;
  private isHost = false;
  private readonly callbacks: NetworkCallbacks;
  private spawns: SpawnPoint[];
  private readonly spawnSelector = new FairSpawnSelector();
  private worldRaycastFn?: WorldRaycastFn;

  private bc: BroadcastChannel | null = null;
  private readonly discoveredRooms = new Map<string, PublicRoomSummary>();
  private readonly onlinePeers = new Map<string, FriendEntry>();
  private readonly invitedPlayerIds = new Set<string>();
  private readonly recentDamagers = new Map<string, Map<string, number>>();
  private readonly rtcChannels = new Map<string, RTCDataChannel>();

  private publicSearchTimer: number | null = null;
  private searchingPublic = false;
  private joinTimeoutTimer: number | null = null;
  private joinRetryTimer: number | null = null;
  private heartbeatInterval: number | null = null;
  private readonly peerLastSeen = new Map<string, number>();
  private hostLastSeen = 0;
  private reconnectAttempts = 0;
  private reconnecting = false;
  private stateSendAccum = 0;
  private syncSendAccum = 0;

  // Cross-device transport: Cartel Play WebSocket relay (a room-scoped channel).
  private relay: WebSocket | null = null;
  private relayReady = false;
  private relayRoom: string | null = null;
  private relayRetryTimer: number | null = null;
  private relayQueue: Array<{ roomCode: string; pkt: NetPacket }> = [];
  private readonly recentPacketKeys = new Map<string, number>();
  private disposed = false;

  constructor(spawns: SpawnPoint[], callbacks: NetworkCallbacks) {
    this.localId = `S-${randomCode(6)}`;
    this.spawns = spawns;
    this.spawnSelector.setSpawns(spawns);
    this.callbacks = callbacks;

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.bc = new BroadcastChannel(BC_CHANNEL_NAME);
        this.bc.onmessage = (ev) => {
          if (ev.data && typeof ev.data === 'object') {
            this.receivePacket(ev.data as NetPacket);
          }
        };
      } catch {
        this.bc = null;
      }
    }

    window.addEventListener('beforeunload', () => {
      if (this.room) {
        this.sendToAll({ type: 'LEAVE', roomCode: this.room.roomCode, playerId: this.localId });
      }
    });

    this.ensureRelay();
    this.heartbeatInterval = window.setInterval(() => this.runHeartbeat(), 1600);
  }

  // ===== CARTEL PLAY WEBSOCKET RELAY =====
  private ensureRelay(): void {
    if (this.disposed || typeof WebSocket === 'undefined') return;
    if (this.relay && (this.relay.readyState === WebSocket.OPEN || this.relay.readyState === WebSocket.CONNECTING)) return;
    const token = readCartelToken();
    if (!token) return;
    let url = '';
    try {
      const origin = new URL(cartelPlayOrigin());
      const proto = origin.protocol === 'https:' ? 'wss:' : 'ws:';
      url = `${proto}//${origin.host}/ws?role=cw&token=${encodeURIComponent(token)}`;
    } catch {
      return;
    }
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      return;
    }
    this.relay = ws;
    ws.onopen = () => {
      if (this.relay !== ws) return;
      this.relayReady = true;
      const code = this.relayRoom;
      if (code) {
        try {
          ws.send(JSON.stringify({ type: 'sub', roomCode: code }));
        } catch {
          /* ignore */
        }
      }
      const queued = this.relayQueue.splice(0);
      for (const item of queued) {
        if (this.relayRoom === item.roomCode) this.relaySend(item.roomCode, item.pkt);
      }
    };
    ws.onmessage = (ev) => {
      if (this.relay !== ws) return;
      let msg: { type?: unknown; pkt?: unknown } | null = null;
      try {
        msg = JSON.parse(String(ev.data)) as { type?: unknown; pkt?: unknown };
      } catch {
        return;
      }
      if (msg && msg.type === 'pkt' && msg.pkt && typeof msg.pkt === 'object') {
        this.receivePacket(msg.pkt as NetPacket);
      }
    };
    const cleanup = () => {
      if (this.relay !== ws) return;
      this.relay = null;
      this.relayReady = false;
      if (!this.disposed && this.relayRoom && readCartelToken()) {
        this.scheduleRelayReconnect();
      }
    };
    ws.onclose = cleanup;
    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        cleanup();
      }
    };
  }

  private scheduleRelayReconnect(): void {
    if (this.relayRetryTimer !== null || this.disposed) return;
    this.relayRetryTimer = window.setTimeout(() => {
      this.relayRetryTimer = null;
      if (this.disposed || !this.relayRoom) return;
      this.ensureRelay();
    }, 1200);
  }

  private relaySend(roomCode: string, pkt: NetPacket): void {
    if (!this.relay || this.relay.readyState === WebSocket.CLOSED || this.relay.readyState === WebSocket.CLOSING) {
      this.ensureRelay();
    }
    if (this.relay && this.relay.readyState === WebSocket.OPEN && this.relayReady) {
      try {
        this.relay.send(JSON.stringify({ type: 'pkt', roomCode, pkt }));
      } catch {
        /* ignore */
      }
    } else if (this.relay && this.relay.readyState === WebSocket.CONNECTING) {
      if (this.relayQueue.length >= 250) this.relayQueue.shift();
      this.relayQueue.push({ roomCode, pkt });
    }
  }

  private setRelayRoom(rawCode: string): void {
    const code = rawCode.trim().toUpperCase();
    if (!code) return;
    if (this.relayRoom && this.relayRoom !== code && this.relay && this.relay.readyState === WebSocket.OPEN) {
      try {
        this.relay.send(JSON.stringify({ type: 'unsub', roomCode: this.relayRoom }));
      } catch {
        /* ignore */
      }
    }
    this.relayRoom = code;
    this.relayQueue = this.relayQueue.filter((item) => item.roomCode === code);
    this.ensureRelay();
    if (this.relay && this.relay.readyState === WebSocket.OPEN && this.relayReady) {
      try {
        this.relay.send(JSON.stringify({ type: 'sub', roomCode: code }));
      } catch {
        /* ignore */
      }
    }
  }

  private clearRelayRoom(code?: string): void {
    const target = code ? code.trim().toUpperCase() : '';
    if (target && this.relayRoom && this.relayRoom !== target) return;
    const current = this.relayRoom;
    this.relayRoom = null;
    this.relayQueue = [];
    if (this.relayRetryTimer !== null) {
      clearTimeout(this.relayRetryTimer);
      this.relayRetryTimer = null;
    }
    if (current && this.relay && this.relay.readyState === WebSocket.OPEN) {
      try {
        this.relay.send(JSON.stringify({ type: 'unsub', roomCode: current }));
      } catch {
        /* ignore */
      }
    }
  }

  private isRelayedPacket(pkt: NetPacket): boolean {
    switch (pkt.type) {
      case 'JOIN_REQ':
      case 'JOIN_REJECT':
      case 'READY_TOGGLE':
      case 'ROOM_UPDATE':
      case 'MATCH_START':
      case 'PLAYER_STATE':
      case 'PLAYER_FIRE':
      case 'HIT_CLAIM':
      case 'DAMAGE_EVENT':
      case 'KILL_EVENT':
      case 'RESPAWN_EVENT':
      case 'MATCH_SYNC':
      case 'MATCH_END':
      case 'LEAVE':
      case 'PING':
      case 'PONG':
        return true;
      default:
        return false;
    }
  }

  /**
   * Sends a packet to other game tabs in this browser (BroadcastChannel) and,
   * for room-scoped packets, to friends on other devices through the Cartel
   * Play relay. Same-browser tabs receive both copies; receivePacket drops the
   * duplicate.
   */
  private postPacket(pkt: NetPacket): void {
    try {
      this.bc?.postMessage(pkt);
    } catch {
      /* ignore */
    }
    if (!this.isRelayedPacket(pkt)) return;
    const probe = pkt as unknown as { roomCode?: unknown; room?: { roomCode?: unknown } };
    let code =
      typeof probe.roomCode === 'string'
        ? probe.roomCode
        : typeof probe.room?.roomCode === 'string'
        ? probe.room.roomCode
        : '';
    if (!code && pkt.type === 'JOIN_REJECT') code = this.relayRoom ?? this.room?.roomCode ?? '';
    if (!code) return;
    code = code.trim().toUpperCase();
    if (pkt.type === 'JOIN_REQ' && this.relayRoom !== code) this.setRelayRoom(code);
    if (this.relayRoom !== code) return;
    this.relaySend(code, pkt);
  }

  private receivePacket(pkt: NetPacket): void {
    const now = Date.now();
    let key = '';
    try {
      key = JSON.stringify(pkt);
    } catch {
      key = '';
    }
    if (key) {
      const last = this.recentPacketKeys.get(key);
      if (last !== undefined && now - last < 350) return;
      this.recentPacketKeys.set(key, now);
      if (this.recentPacketKeys.size > 700) {
        for (const [k, t] of this.recentPacketKeys) {
          if (now - t > 2000) this.recentPacketKeys.delete(k);
        }
      }
    }
    this.handlePacket(pkt, 'local');
  }

  public getCurrentActivity(): PlayerActivity {
    if (this.searchingPublic) return 'Searching for Match';
    if (this.room?.phase === 'playing') return 'In Match';
    return 'In Lobby';
  }

  public setLocalProfile(profile: PlayerProfile): void {
    this.localProfile = profile;
    this.broadcastPresence();
  }

  public setSpawns(spawns: SpawnPoint[]): void {
    this.spawns = spawns;
    this.spawnSelector.setSpawns(spawns);
  }

  public setWorldRaycast(fn: WorldRaycastFn): void {
    this.worldRaycastFn = fn;
  }

  public getRoom(): RoomState | null {
    return this.room;
  }

  public getIsHost(): boolean {
    return this.isHost;
  }

  public getLocalPlayer(): NetworkPlayer | null {
    if (!this.room) return null;
    return this.room.players.find((p) => p.id === this.localId) ?? null;
  }

  public getOnlinePeers(): FriendEntry[] {
    return Array.from(this.onlinePeers.values());
  }

  public broadcastPresence(): void {
    if (!this.localProfile || !this.localProfile.settings.showOnlineStatus) return;
    this.postPacket({
      type: 'PRESENCE_PING',
      playerId: this.localProfile.playerId,
      username: this.localProfile.callsign,
      avatar: this.localProfile.avatar,
      characterId: this.localProfile.characterId,
      activity: this.getCurrentActivity(),
      level: this.localProfile.level,
      wins: this.localProfile.careerWins,
      kills: this.localProfile.careerKills,
    } satisfies NetPacket);
  }

  public sendFriendRequest(toPlayerId: string): void {
    if (!this.localProfile) return;
    const req: FriendRequest = {
      id: `FR-${randomCode(6)}`,
      fromPlayerId: this.localProfile.playerId,
      fromUsername: this.localProfile.callsign,
      fromAvatar: this.localProfile.avatar,
      fromLevel: this.localProfile.level,
      createdAt: Date.now(),
    };
    this.postPacket({ type: 'FRIEND_REQ', toPlayerId, request: req } satisfies NetPacket);
  }

  public sendRoomInvite(toPlayerId: string): RoomInvite | null {
    if (!this.room || !this.localProfile) return null;
    this.invitedPlayerIds.add(toPlayerId);
    const invite: RoomInvite = {
      id: `INV-${randomCode(6)}`,
      fromUid: this.localProfile.uid,
      fromPlayerId: this.localProfile.playerId,
      fromUsername: this.localProfile.callsign,
      roomCode: this.room.roomCode,
      roomName: this.room.roomName,
      config: this.room.config,
      mapId: this.room.mapId,
      hasPassword: this.room.hasPassword,
      bypassPassword: true,
      expiresAt: Date.now() + 90_000,
    };
    this.postPacket({ type: 'ROOM_INVITE', toPlayerId, invite } satisfies NetPacket);
    return invite;
  }

  public requestPublicRooms(): void {
    const now = Date.now();
    for (const [code, summary] of this.discoveredRooms.entries()) {
      if (now - summary.lastSeen > 8000) this.discoveredRooms.delete(code);
    }
    this.postPacket({ type: 'ROOM_LIST_REQ', fromId: this.localId } satisfies NetPacket);
    this.callbacks.onPublicRoomsUpdate(Array.from(this.discoveredRooms.values()));
  }

  public canStartMatch(): { ok: boolean; reason: string } {
    if (!this.room) return { ok: false, reason: 'Not in a room.' };
    if (!this.isHost) return { ok: false, reason: 'Only the host can start the match.' };
    const connected = this.room.players.filter((p) => p.connected);
    const teamA = connected.filter((p) => p.team === 'alpha').length;
    const teamB = connected.filter((p) => p.team === 'bravo').length;
    if (teamA < 1 || teamB < 1) {
      return { ok: false, reason: 'Need at least 1 player on both Team A and Team B.' };
    }
    return { ok: true, reason: 'Ready to launch.' };
  }

  // ===== A. PUBLIC MATCHMAKING (REAL PLAYERS ONLY — NO BOTS) =====
  public startPublicMatchmaking(config: TdmConfigId, mapId: MapId): void {
    this.leaveRoom(false);
    this.searchingPublic = true;
    this.callbacks.onMatchmakingState(true, `Searching Public TDM (${config}) for real players...`, config, mapId);

    this.postPacket({ type: 'PUB_SEARCH', fromId: this.localId, config, mapId } satisfies NetPacket);

    // If no existing public host responds, open a public lobby waiting for real players (never fills with bots)
    this.publicSearchTimer = window.setTimeout(() => {
      this.publicSearchTimer = null;
      if (!this.searchingPublic || this.room) return;
      this.searchingPublic = false;
      this.callbacks.onMatchmakingState(false, '');
      const name = `${this.localProfile?.callsign ?? 'OPERATOR'}'S PUBLIC TDM`;
      this.hostNewRoom({
        source: 'online_public',
        isPublic: true,
        roomName: name,
        config,
        mapId,
        botsEnabled: false,
      });
      this.callbacks.onNotice(`Public TDM ${config} lobby (${this.room!.roomCode}) open — waiting for real players.`);
    }, 850);
  }

  public cancelPublicMatchmaking(): void {
    this.searchingPublic = false;
    if (this.publicSearchTimer !== null) {
      clearTimeout(this.publicSearchTimer);
      this.publicSearchTimer = null;
    }
    this.callbacks.onMatchmakingState(false, '');
  }

  // ===== C. CREATE PRIVATE ROOM =====
  public async createPrivateRoom(opts: {
    roomName: string;
    config: TdmConfigId;
    mapId: MapId;
    password?: string;
  }): Promise<string> {
    this.leaveRoom(false);
    const cleanName = opts.roomName.trim().slice(0, 28) || `${this.localProfile?.callsign ?? 'OPERATOR'}'S ROOM`;
    const pwdHash = opts.password ? await hashRoomPassword(opts.password) : '';
    this.hostNewRoom({
      source: 'online_private',
      isPublic: false,
      roomName: cleanName,
      config: opts.config,
      mapId: opts.mapId,
      hasPassword: Boolean(pwdHash),
      passwordHash: pwdHash || undefined,
      botsEnabled: false,
    });
    this.callbacks.onNotice(`Private room ${this.room!.roomCode} created.`);
    return this.room!.roomCode;
  }

  // ===== D. JOIN ROOM BY CODE + OPTIONAL PASSWORD (OR DIRECT INVITATION) =====
  public async joinByRoomCode(rawCode: string, password = '', inviteBypass = false): Promise<void> {
    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) {
      this.callbacks.onNotice('Invalid Room Code. Enter a 6-character code (e.g. CW7K9P).', true);
      return;
    }
    this.leaveRoom(false);
    this.isHost = false;
    const pwdHash = password ? await hashRoomPassword(password) : undefined;
    this.callbacks.onNotice(`Joining room ${code}...`);

    if (this.relayRoom) this.clearRelayRoom(this.relayRoom);
    this.setRelayRoom(code);
    const joinPacket: NetPacket = {
      type: 'JOIN_REQ',
      roomCode: code,
      playerId: this.localId,
      playerProfileId: this.localProfile?.playerId ?? 'CW-00000',
      playerName: this.localProfile?.callsign ?? `OP-${randomCode(4)}`,
      avatar: this.localProfile?.avatar ?? 'OP',
      characterId: this.localProfile?.characterId ?? 'char_vanguard',
      level: this.localProfile?.level ?? 1,
      passwordHash: pwdHash,
      inviteBypass,
      transport: 'local',
    };
    const sendJoin = (): void => {
      try {
        this.postPacket(joinPacket);
      } catch {
        /* ignore */
      }
    };
    sendJoin();
    if (this.joinTimeoutTimer !== null) {
      clearTimeout(this.joinTimeoutTimer);
      this.joinTimeoutTimer = null;
    }
    this.clearJoinRetry();
    // A remote host's WebSocket may still be subscribing, or one packet may be
    // dropped on a flaky link, so repeat the request until the room answers.
    this.joinRetryTimer = window.setInterval(() => {
      if (this.room || this.relayRoom !== code) {
        this.clearJoinRetry();
        return;
      }
      sendJoin();
    }, 1400);

    this.joinTimeoutTimer = window.setTimeout(() => {
      this.joinTimeoutTimer = null;
      this.clearJoinRetry();
      if (!this.room) {
        this.callbacks.onNotice(
          `Room ${code} was not found or has already ended. Check the room code and try again.`,
          true
        );
      }
    }, 8000);
  }

  private clearJoinRetry(): void {
    if (this.joinRetryTimer !== null) {
      clearInterval(this.joinRetryTimer);
      this.joinRetryTimer = null;
    }
  }

  // ===== PLAY VS BOTS (COMPLETELY SEPARATE OFFLINE MODE) =====
  public startBotMatch(opts: BotMatchOptions): boolean {
    this.leaveRoom(false);
    this.hostNewRoom({
      source: 'bots',
      isPublic: false,
      roomName: `BOT MATCH (${opts.difficulty.toUpperCase()})`,
      config: opts.config,
      mapId: opts.mapId,
      botsEnabled: true,
      botDifficulty: opts.difficulty,
      playerTeam: opts.playerTeam,
    });
    this.populateCustomBots(opts.botsTeamA, opts.botsTeamB);
    return this.startMatch();
  }

  // ===== OFFLINE MULTIPLAYER (LOCAL TDM WITHOUT INTERNET / AUTH) =====
  public startOfflineMatch(opts: OfflineMatchOptions): boolean {
    this.leaveRoom(false);
    const spec = TDM_CONFIGS[opts.config];
    this.hostNewRoom({
      source: 'offline',
      isPublic: false,
      roomName: `OFFLINE LOCAL TDM (${opts.config})`,
      config: opts.config,
      mapId: opts.mapId,
      botsEnabled: true,
      botDifficulty: 'normal',
      playerTeam: opts.playerTeam,
    });
    const botsA = opts.playerTeam === 'alpha' ? Math.max(0, spec.maxTeamA - 1) : spec.maxTeamA;
    const botsB = opts.playerTeam === 'bravo' ? Math.max(0, spec.maxTeamB - 1) : spec.maxTeamB;
    this.populateCustomBots(botsA, botsB, 'LOCAL');
    return this.startMatch();
  }

  private populateCustomBots(botsA: number, botsB: number, labelPrefix = 'BOT'): void {
    if (!this.room) return;
    const spec = TDM_CONFIGS[this.room.config];
    const botNames = ['VIPER', 'REAPER', 'GHOST', 'KRAKEN', 'SHADE', 'TALON', 'TITAN', 'FALCON', 'COBRA', 'SPECTRE'];
    const botWeapons: WeaponId[] = ['ar', 'shotgun', 'smg', 'sniper'];

    const usedNames = new Set(this.room.players.map((p) => p.name));
    let cursor = 0;
    const nextName = (): string => {
      for (let i = 0; i < botNames.length; i++) {
        const candidate = `[${labelPrefix}] ${botNames[(cursor + i) % botNames.length]}`;
        if (!usedNames.has(candidate)) {
          cursor = (cursor + i + 1) % botNames.length;
          usedNames.add(candidate);
          return candidate;
        }
      }
      return `[${labelPrefix}] OP-${randomCode(2)}`;
    };

    const addForTeam = (team: TeamId, count: number, maxSlots: number) => {
      const existing = this.room!.players.filter((p) => p.team === team).length;
      const toAdd = Math.max(0, Math.min(count, maxSlots - existing));
      for (let i = 0; i < toAdd; i++) {
        const sp = this.pickTeamSpawn(team);
        const idx = this.room!.players.length;
        this.room!.players.push({
          id: `BOT-${randomCode(5)}`,
          playerId: 'BOT',
          name: nextName(),
          avatar: 'BT',
          characterId: CHARACTER_IDS[idx % CHARACTER_IDS.length],
          level: 1,
          team,
          isHost: false,
          isBot: true,
          ready: true,
          transport: 'bot',
          connected: true,
          kills: 0,
          deaths: 0,
          assists: 0,
          headshots: 0,
          hp: 100,
          alive: true,
          respawnTimer: 0,
          x: sp.x,
          y: sp.y,
          z: sp.z,
          yaw: sp.yaw,
          pitch: 0,
          stance: 'STAND',
          weapon: botWeapons[idx % botWeapons.length],
          ping: 0,
        });
      }
    };

    addForTeam('alpha', botsA, spec.maxTeamA);
    addForTeam('bravo', botsB, spec.maxTeamB);
  }

  private hostNewRoom(opts: {
    source: MatchSource;
    isPublic: boolean;
    roomName: string;
    config: TdmConfigId;
    mapId: MapId;
    hasPassword?: boolean;
    passwordHash?: string;
    botsEnabled?: boolean;
    botDifficulty?: 'easy' | 'normal' | 'hard';
    playerTeam?: TeamId;
  }): void {
    const spec = TDM_CONFIGS[opts.config];
    const code = `CW${randomCode(4)}`;
    this.isHost = true;
    this.reconnecting = false;
    this.peerLastSeen.clear();
    this.invitedPlayerIds.clear();
    this.recentDamagers.clear();

    const team = opts.playerTeam ?? 'alpha';
    const hostPlayer: NetworkPlayer = {
      id: this.localId,
      uid: this.localProfile?.uid,
      playerId: this.localProfile?.playerId ?? 'CW-00000',
      name: this.localProfile?.callsign ?? 'OPERATOR',
      avatar: this.localProfile?.avatar ?? 'OP',
      characterId: this.localProfile?.characterId ?? 'char_vanguard',
      level: this.localProfile?.level ?? 1,
      team,
      isHost: true,
      isBot: false,
      ready: true,
      transport: 'host',
      connected: true,
      kills: 0,
      deaths: 0,
      assists: 0,
      headshots: 0,
      hp: 100,
      alive: true,
      respawnTimer: 0,
      x: 0,
      y: 0,
      z: team === 'alpha' ? 34 : -34,
      yaw: team === 'alpha' ? 0 : Math.PI,
      pitch: 0,
      stance: 'STAND',
      weapon: this.localProfile?.primaryWeapon ?? 'ar',
      ping: 0,
    };

    this.room = {
      roomCode: code,
      roomName: opts.roomName,
      source: opts.source,
      isPublic: opts.isPublic,
      hasPassword: Boolean(opts.hasPassword),
      passwordHash: opts.passwordHash,
      botsEnabled: Boolean(opts.botsEnabled),
      botDifficulty: opts.botDifficulty ?? 'normal',
      config: opts.config,
      mapId: opts.mapId,
      hostId: this.localId,
      phase: 'lobby',
      players: [hostPlayer],
      scoreA: 0,
      scoreB: 0,
      targetScore: spec.targetScore,
      timeRemaining: spec.durationSec,
      overtime: false,
      winner: null,
    };

    this.callbacks.onConnectionStatus(
      'connected',
      opts.source === 'bots'
        ? 'BOT MATCH'
        : opts.source === 'offline'
        ? 'OFFLINE LOCAL'
        : opts.isPublic
        ? 'PUBLIC HOST'
        : 'PRIVATE HOST'
    );
    if (this.room.source === 'online_public' || this.room.source === 'online_private') {
      this.setRelayRoom(code);
      this.callbacks.onRoomUpdate(this.cloneRoom());
    } else {
      this.clearRelayRoom();
    }
  }

  // ===== LOBBY CONTROLS =====
  public toggleReady(): void {
    if (!this.room || this.room.phase !== 'lobby') return;
    const me = this.getLocalPlayer();
    if (!me) return;
    const nextReady = !me.ready;
    if (this.isHost) {
      me.ready = nextReady;
      this.broadcastRoomUpdate();
    } else {
      this.sendToHost({
        type: 'READY_TOGGLE',
        roomCode: this.room.roomCode,
        playerId: this.localId,
        ready: nextReady,
      });
    }
  }

  public assignPlayerTeam(playerId: string, targetTeam: TeamId): { ok: boolean; reason?: string } {
    if (!this.room || !this.isHost) return { ok: false, reason: 'Only host can assign teams.' };
    const player = this.room.players.find((p) => p.id === playerId && p.connected);
    if (!player) return { ok: false, reason: 'Player not found.' };
    if (player.team === targetTeam) return { ok: true };

    const spec = TDM_CONFIGS[this.room.config];
    const limit = targetTeam === 'alpha' ? spec.maxTeamA : spec.maxTeamB;
    const currentCount = this.room.players.filter((p) => p.connected && p.team === targetTeam).length;
    if (currentCount >= limit) {
      const teamName = targetTeam === 'alpha' ? 'Team A' : 'Team B';
      const msg = `${teamName} is full (${currentCount}/${limit}) for ${this.room.config}.`;
      this.callbacks.onNotice(msg, true);
      return { ok: false, reason: msg };
    }

    player.team = targetTeam;
    this.broadcastRoomUpdate();
    return { ok: true };
  }

  public updateLobbySettings(config: TdmConfigId, mapId: MapId): void {
    if (!this.room || !this.isHost || this.room.phase !== 'lobby') return;
    const spec = TDM_CONFIGS[config];
    this.room.config = config;
    this.room.mapId = mapId;
    this.room.targetScore = spec.targetScore;
    this.room.timeRemaining = spec.durationSec;

    let countA = 0;
    let countB = 0;
    for (const p of this.room.players) {
      if (!p.connected) continue;
      if (p.team === 'alpha') {
        if (countA < spec.maxTeamA) countA++;
        else if (countB < spec.maxTeamB) {
          p.team = 'bravo';
          countB++;
        }
      } else {
        if (countB < spec.maxTeamB) countB++;
        else if (countA < spec.maxTeamA) {
          p.team = 'alpha';
          countA++;
        }
      }
    }
    this.broadcastRoomUpdate();
  }

  public startMatch(): boolean {
    const check = this.canStartMatch();
    if (!check.ok || !this.room) {
      this.callbacks.onNotice(check.reason, true);
      return false;
    }

    const spec = TDM_CONFIGS[this.room.config];
    this.room.phase = 'playing';
    this.room.scoreA = 0;
    this.room.scoreB = 0;
    this.room.targetScore = spec.targetScore;
    this.room.timeRemaining = spec.durationSec;
    this.room.overtime = false;
    this.room.winner = null;

    const botWeapons: WeaponId[] = ['ar', 'shotgun', 'smg', 'sniper'];
    let botWIdx = 0;
    const spawnMap = this.spawnSelector.assignMatchStartSpawns(this.room.players);

    for (const p of this.room.players) {
      p.kills = 0;
      p.deaths = 0;
      p.headshots = 0;
      p.hp = 100;
      p.alive = true;
      p.respawnTimer = 0;
      p.stance = 'STAND';
      p.weapon = p.isBot ? botWeapons[botWIdx++ % botWeapons.length] : this.localProfile?.primaryWeapon ?? 'ar';
      const sp = spawnMap[p.id] ?? { x: 0, y: 0, z: p.team === 'alpha' ? 42 : -42, yaw: p.team === 'alpha' ? 0 : Math.PI };
      p.x = sp.x;
      p.y = sp.y;
      p.z = sp.z;
      p.yaw = sp.yaw;
      p.pitch = 0;
      spawnMap[p.id] = { x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw };
    }

    const cloned = this.cloneRoom();
    if (this.room.source === 'online_public' || this.room.source === 'online_private') {
      this.sendToAll({ type: 'MATCH_START', room: cloned, spawns: spawnMap });
    }
    this.callbacks.onRoomUpdate(cloned);
    this.callbacks.onMatchStart(cloned, spawnMap[this.localId]);
    return true;
  }

  public returnToLobby(): void {
    if (!this.room || !this.isHost) return;
    const spec = TDM_CONFIGS[this.room.config];
    this.room.phase = 'lobby';
    this.room.scoreA = 0;
    this.room.scoreB = 0;
    this.room.timeRemaining = spec.durationSec;
    this.room.overtime = false;
    this.room.winner = null;
    for (const p of this.room.players) {
      p.hp = 100;
      p.alive = true;
      p.respawnTimer = 0;
    }
    this.broadcastRoomUpdate();
  }

  public leaveRoom(notify = true): void {
    this.searchingPublic = false;
    const previousCode = this.room?.roomCode ?? this.relayRoom ?? undefined;
    if (this.publicSearchTimer !== null) {
      clearTimeout(this.publicSearchTimer);
      this.publicSearchTimer = null;
    }
    if (this.joinTimeoutTimer !== null) {
      clearTimeout(this.joinTimeoutTimer);
      this.joinTimeoutTimer = null;
    }
    this.clearJoinRetry();
    if (this.room && (this.room.source === 'online_public' || this.room.source === 'online_private')) {
      this.sendToAll({ type: 'LEAVE', roomCode: this.room.roomCode, playerId: this.localId });
    }
    this.room = null;
    this.isHost = false;
    this.reconnecting = false;
    this.clearRelayRoom(previousCode);
    if (notify) {
      this.callbacks.onConnectionStatus('disconnected', 'LEFT ROOM');
    }
  }

  // ===== REAL-TIME GAMEPLAY TICK =====
  public tick(
    dt: number,
    localX: number,
    localY: number,
    localZ: number,
    localYaw: number,
    localPitch: number,
    localStance: StanceType,
    localWeapon: WeaponId,
    localAlive: boolean
  ): void {
    if (!this.room || this.room.phase !== 'playing') return;
    const isOnline = this.room.source === 'online_public' || this.room.source === 'online_private';

    this.stateSendAccum += dt;
    if (this.stateSendAccum >= 0.05) {
      this.stateSendAccum = 0;
      const pkt: NetPacket = {
        type: 'PLAYER_STATE',
        roomCode: this.room.roomCode,
        id: this.localId,
        x: Number(localX.toFixed(3)),
        y: Number(localY.toFixed(3)),
        z: Number(localZ.toFixed(3)),
        yaw: Number(localYaw.toFixed(3)),
        pitch: Number(localPitch.toFixed(3)),
        stance: localStance,
        weapon: localWeapon,
        alive: localAlive,
      };
      if (this.isHost) {
        this.applyPlayerState(pkt);
        if (isOnline) this.sendToAll(pkt);
      } else {
        this.sendToHost(pkt);
      }
    }

    if (this.isHost) {
      this.room.timeRemaining -= dt;

      for (const p of this.room.players) {
        if (!p.alive && p.connected) {
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0) {
            const sp = this.pickTeamSpawn(p.team);
            p.alive = true;
            p.hp = 100;
            p.respawnTimer = 0;
            p.x = sp.x;
            p.y = sp.y;
            p.z = sp.z;
            p.yaw = sp.yaw;
            if (isOnline) {
              this.sendToAll({
                type: 'RESPAWN_EVENT',
                roomCode: this.room.roomCode,
                id: p.id,
                x: sp.x,
                y: sp.y,
                z: sp.z,
                yaw: sp.yaw,
              });
            }
            this.callbacks.onRespawnEvent(p.id, sp.x, sp.y, sp.z, sp.yaw);
          }
        }
      }

      if (this.room.timeRemaining <= 0) {
        if (!this.room.overtime && this.room.scoreA === this.room.scoreB) {
          this.room.overtime = true;
          this.room.timeRemaining = 30;
          this.callbacks.onNotice('OVERTIME — NEXT ELIMINATION WINS!');
        } else {
          this.room.timeRemaining = 0;
          const winner: TeamId | 'tie' =
            this.room.scoreA > this.room.scoreB
              ? 'alpha'
              : this.room.scoreB > this.room.scoreA
              ? 'bravo'
              : 'tie';
          this.finishMatchAsHost(winner);
          return;
        }
      }

      this.syncSendAccum += dt;
      if (this.syncSendAccum >= 0.4) {
        this.syncSendAccum = 0;
        if (isOnline) {
          this.sendToAll({
            type: 'MATCH_SYNC',
            roomCode: this.room.roomCode,
            timeRemaining: this.room.timeRemaining,
            scoreA: this.room.scoreA,
            scoreB: this.room.scoreB,
            overtime: this.room.overtime,
          });
        }
        this.callbacks.onMatchSync(
          this.room.timeRemaining,
          this.room.scoreA,
          this.room.scoreB,
          this.room.overtime
        );
      }
    }
  }

  public sendFire(weapon: WeaponId, from: [number, number, number], to: [number, number, number]): void {
    if (!this.room || this.room.phase !== 'playing') return;
    if (this.room.source === 'bots' || this.room.source === 'offline') return;
    const me = this.getLocalPlayer();
    if (!me) return;
    const pkt: NetPacket = {
      type: 'PLAYER_FIRE',
      roomCode: this.room.roomCode,
      id: this.localId,
      team: me.team,
      weapon,
      from,
      to,
    };
    if (this.isHost) this.sendToAll(pkt);
    else this.sendToHost(pkt);
  }

  public sendHitClaim(targetId: string, damage: number, headshot: boolean, weapon: WeaponId): void {
    if (!this.room || this.room.phase !== 'playing') return;
    const pkt: NetPacket = {
      type: 'HIT_CLAIM',
      roomCode: this.room.roomCode,
      shooterId: this.localId,
      targetId,
      damage,
      headshot,
      weapon,
    };
    if (this.isHost) this.processHitClaimAsHost(pkt);
    else this.sendToHost(pkt);
  }

  public updateBotState(
    botId: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    stance: StanceType,
    weapon: WeaponId,
    alive: boolean
  ): void {
    if (!this.isHost || !this.room || this.room.phase !== 'playing') return;
    const pkt: NetPacket = {
      type: 'PLAYER_STATE',
      roomCode: this.room.roomCode,
      id: botId,
      x: Number(x.toFixed(3)),
      y: Number(y.toFixed(3)),
      z: Number(z.toFixed(3)),
      yaw: Number(yaw.toFixed(3)),
      pitch: Number(pitch.toFixed(3)),
      stance,
      weapon,
      alive,
    };
    this.applyPlayerState(pkt);
    this.callbacks.onRemoteState(botId, x, y, z, yaw, pitch, stance, weapon, alive);
  }

  public emitBotFire(
    botId: string,
    team: TeamId,
    weapon: WeaponId,
    from: [number, number, number],
    to: [number, number, number]
  ): void {
    if (!this.isHost || !this.room || this.room.phase !== 'playing') return;
    this.callbacks.onRemoteFire(botId, team, weapon, from, to);
  }

  public submitBotHit(
    shooterId: string,
    targetId: string,
    damage: number,
    headshot: boolean,
    weapon: WeaponId
  ): void {
    if (!this.isHost || !this.room || this.room.phase !== 'playing') return;
    this.processHitClaimAsHost({
      type: 'HIT_CLAIM',
      roomCode: this.room.roomCode,
      shooterId,
      targetId,
      damage,
      headshot,
      weapon,
    });
  }

  // ===== PACKET HANDLER =====
  private handlePacket(pkt: NetPacket, via: TransportType): void {
    switch (pkt.type) {
      case 'PRESENCE_PING': {
        if (!this.localProfile || pkt.playerId === this.localProfile.playerId) return;
        const peer: FriendEntry = {
          playerId: pkt.playerId,
          username: pkt.username,
          avatar: pkt.avatar,
          characterId: pkt.characterId,
          level: pkt.level,
          online: true,
          activity: pkt.activity,
          wins: pkt.wins,
          kills: pkt.kills,
        };
        this.onlinePeers.set(pkt.playerId, peer);
        this.callbacks.onFriendPresence(peer);
        if (this.localProfile.settings.showOnlineStatus) {
          this.postPacket({
            type: 'PRESENCE_PONG',
            toPlayerId: pkt.playerId,
            playerId: this.localProfile.playerId,
            username: this.localProfile.callsign,
            avatar: this.localProfile.avatar,
            characterId: this.localProfile.characterId,
            activity: this.getCurrentActivity(),
            level: this.localProfile.level,
            wins: this.localProfile.careerWins,
            kills: this.localProfile.careerKills,
          } satisfies NetPacket);
        }
        break;
      }

      case 'PRESENCE_PONG': {
        if (!this.localProfile || pkt.toPlayerId !== this.localProfile.playerId) return;
        const peer: FriendEntry = {
          playerId: pkt.playerId,
          username: pkt.username,
          avatar: pkt.avatar,
          characterId: pkt.characterId,
          level: pkt.level,
          online: true,
          activity: pkt.activity,
          wins: pkt.wins,
          kills: pkt.kills,
        };
        this.onlinePeers.set(pkt.playerId, peer);
        this.callbacks.onFriendPresence(peer);
        break;
      }

      case 'FRIEND_REQ': {
        if (!this.localProfile || pkt.toPlayerId !== this.localProfile.playerId) return;
        if (!this.localProfile.settings.allowFriendRequests) return;
        if (this.localProfile.blockedIds.includes(pkt.request.fromPlayerId)) return;
        this.callbacks.onIncomingFriendRequest(pkt.request);
        break;
      }

      case 'ROOM_INVITE': {
        if (!this.localProfile || pkt.toPlayerId !== this.localProfile.playerId) return;
        if (Date.now() > pkt.invite.expiresAt) return;
        if (this.localProfile.settings.invitationPref === 'disabled') return;
        if (this.localProfile.blockedIds.includes(pkt.invite.fromPlayerId)) return;
        if (
          this.localProfile.settings.invitationPref === 'friends' &&
          !this.localProfile.friends.some((f) => f.playerId === pkt.invite.fromPlayerId)
        ) {
          return;
        }
        this.callbacks.onIncomingRoomInvite(pkt.invite);
        break;
      }

      case 'ROOM_LIST_REQ': {
        if (!this.isHost || !this.room || !this.room.isPublic || pkt.fromId === this.localId) return;
        const spec = TDM_CONFIGS[this.room.config];
        const maxPlayers = spec.maxTeamA + spec.maxTeamB;
        const curPlayers = this.room.players.filter((p) => p.connected && !p.isBot).length;
        const summary: PublicRoomSummary = {
          roomCode: this.room.roomCode,
          roomName: this.room.roomName,
          hostName: this.room.players.find((p) => p.isHost)?.name ?? 'HOST',
          currentPlayers: curPlayers,
          maxPlayers,
          config: this.room.config,
          mapId: this.room.mapId,
          status: this.room.phase === 'playing' ? 'IN MATCH' : curPlayers >= maxPlayers ? 'FULL' : 'OPEN',
          hasPassword: this.room.hasPassword,
          lastSeen: Date.now(),
        };
        this.postPacket({ type: 'ROOM_LIST_RES', toId: pkt.fromId, summary } satisfies NetPacket);
        break;
      }

      case 'ROOM_LIST_RES': {
        if (pkt.toId !== this.localId) return;
        this.discoveredRooms.set(pkt.summary.roomCode, { ...pkt.summary, lastSeen: Date.now() });
        this.callbacks.onPublicRoomsUpdate(Array.from(this.discoveredRooms.values()));
        break;
      }

      case 'PUB_SEARCH': {
        if (!this.isHost || !this.room || !this.room.isPublic || this.room.phase !== 'lobby') return;
        if (pkt.fromId === this.localId || pkt.config !== this.room.config) return;
        const spec = TDM_CONFIGS[this.room.config];
        const maxPlayers = spec.maxTeamA + spec.maxTeamB;
        const activeCount = this.room.players.filter((p) => p.connected && !p.isBot).length;
        if (activeCount < maxPlayers) {
          this.postPacket({
            type: 'PUB_OFFER',
            toId: pkt.fromId,
            roomCode: this.room.roomCode,
            hostId: this.localId,
            config: this.room.config,
            mapId: this.room.mapId,
            playerCount: activeCount,
            maxPlayers,
          } satisfies NetPacket);
        }
        break;
      }

      case 'PUB_OFFER': {
        if (pkt.toId !== this.localId || !this.searchingPublic || this.room) return;
        this.cancelPublicMatchmaking();
        void this.joinByRoomCode(pkt.roomCode);
        break;
      }

      case 'JOIN_REQ': {
        if (!this.isHost || !this.room || pkt.roomCode !== this.room.roomCode) return;
        if (pkt.playerId === this.localId) return;
        if (this.room.source === 'bots' || this.room.source === 'offline') return;

        // Validate password UNLESS player holds a direct invitation from host
        const authorizedByInvite = Boolean(pkt.inviteBypass && this.invitedPlayerIds.has(pkt.playerProfileId));
        if (this.room.hasPassword && this.room.passwordHash && !authorizedByInvite) {
          if (!pkt.passwordHash || pkt.passwordHash !== this.room.passwordHash) {
            this.postPacket({
              type: 'JOIN_REJECT',
              toId: pkt.playerId,
              reason: `Incorrect password for room ${this.room.roomCode}.`,
            } satisfies NetPacket);
            return;
          }
        }

        if (this.room.phase === 'gameover') {
          this.postPacket({
            type: 'JOIN_REJECT',
            toId: pkt.playerId,
            reason: `Match in room ${this.room.roomCode} has already ended.`,
          } satisfies NetPacket);
          return;
        }

        const existing = this.room.players.find((p) => p.id === pkt.playerId);
        if (existing) {
          existing.connected = true;
          existing.name = pkt.playerName;
          existing.characterId = pkt.characterId;
          this.peerLastSeen.set(pkt.playerId, Date.now());
          this.broadcastRoomUpdate();
          return;
        }

        const spec = TDM_CONFIGS[this.room.config];
        const countA = this.room.players.filter((p) => p.connected && p.team === 'alpha').length;
        const countB = this.room.players.filter((p) => p.connected && p.team === 'bravo').length;

        let assignedTeam: TeamId | null = null;
        if (countB < spec.maxTeamB && (countB <= countA || countA >= spec.maxTeamA)) {
          assignedTeam = 'bravo';
        } else if (countA < spec.maxTeamA) {
          assignedTeam = 'alpha';
        } else if (countB < spec.maxTeamB) {
          assignedTeam = 'bravo';
        }

        if (!assignedTeam) {
          this.postPacket({
            type: 'JOIN_REJECT',
            toId: pkt.playerId,
            reason: `Room ${this.room.roomCode} is full (${this.room.config}).`,
          } satisfies NetPacket);
          return;
        }

        const sp = this.pickTeamSpawn(assignedTeam);
        const newPlayer: NetworkPlayer = {
          id: pkt.playerId,
          playerId: pkt.playerProfileId,
          name: pkt.playerName.slice(0, 16),
          avatar: pkt.avatar,
          characterId: pkt.characterId,
          level: pkt.level,
          team: assignedTeam,
          isHost: false,
          isBot: false,
          ready: false,
          transport: via,
          connected: true,
          kills: 0,
          deaths: 0,
          assists: 0,
          headshots: 0,
          hp: 100,
          alive: true,
          respawnTimer: 0,
          x: sp.x,
          y: sp.y,
          z: sp.z,
          yaw: sp.yaw,
          pitch: 0,
          stance: 'STAND',
          weapon: 'ar',
          ping: 0,
        };
        this.room.players.push(newPlayer);
        this.peerLastSeen.set(pkt.playerId, Date.now());
        this.callbacks.onNotice(`${newPlayer.name} joined ${assignedTeam === 'alpha' ? 'Team A' : 'Team B'}.`);
        this.broadcastRoomUpdate();

        if (this.room.phase === 'playing') {
          this.postPacket({
            type: 'MATCH_START',
            room: this.cloneRoom(),
            spawns: { [newPlayer.id]: { x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw } },
          } satisfies NetPacket);
        }
        break;
      }

      case 'JOIN_REJECT': {
        if (pkt.toId !== this.localId) return;
        if (this.joinTimeoutTimer !== null) {
          clearTimeout(this.joinTimeoutTimer);
          this.joinTimeoutTimer = null;
        }
        this.clearJoinRetry();
        this.callbacks.onNotice(pkt.reason, true);
        break;
      }

      case 'READY_TOGGLE': {
        if (!this.isHost || !this.room || pkt.roomCode !== this.room.roomCode) return;
        const p = this.room.players.find((pl) => pl.id === pkt.playerId);
        if (p) {
          p.ready = pkt.ready;
          this.broadcastRoomUpdate();
        }
        break;
      }

      case 'ROOM_UPDATE': {
        if (this.isHost) return;
        if (!pkt.room.players.some((p) => p.id === this.localId)) return;
        if (this.joinTimeoutTimer !== null) {
          clearTimeout(this.joinTimeoutTimer);
          this.joinTimeoutTimer = null;
        }
        this.clearJoinRetry();
        this.hostLastSeen = Date.now();
        this.reconnecting = false;
        this.reconnectAttempts = 0;
        this.room = pkt.room;
        this.callbacks.onConnectionStatus('connected', 'ONLINE');
        this.callbacks.onRoomUpdate(this.cloneRoom());
        break;
      }

      case 'MATCH_START': {
        if (this.isHost) return;
        if (!pkt.room.players.some((p) => p.id === this.localId)) return;
        this.hostLastSeen = Date.now();
        this.room = pkt.room;
        const mySpawn = pkt.spawns[this.localId] ?? this.pickTeamSpawn(this.getLocalPlayer()?.team ?? 'bravo');
        this.callbacks.onRoomUpdate(this.cloneRoom());
        this.callbacks.onMatchStart(this.cloneRoom(), mySpawn);
        break;
      }

      case 'PLAYER_STATE': {
        if (!this.room || pkt.roomCode !== this.room.roomCode || pkt.id === this.localId) return;
        if (this.isHost) {
          this.peerLastSeen.set(pkt.id, Date.now());
          this.applyPlayerState(pkt);
          this.sendToAll(pkt);
        } else {
          this.hostLastSeen = Date.now();
          this.applyPlayerState(pkt);
        }
        this.callbacks.onRemoteState(pkt.id, pkt.x, pkt.y, pkt.z, pkt.yaw, pkt.pitch, pkt.stance, pkt.weapon, pkt.alive);
        break;
      }

      case 'PLAYER_FIRE': {
        if (!this.room || pkt.roomCode !== this.room.roomCode || pkt.id === this.localId) return;
        if (this.isHost) this.sendToAll(pkt);
        this.callbacks.onRemoteFire(pkt.id, pkt.team, pkt.weapon, pkt.from, pkt.to);
        break;
      }

      case 'HIT_CLAIM': {
        if (!this.isHost || !this.room || pkt.roomCode !== this.room.roomCode) return;
        this.processHitClaimAsHost(pkt);
        break;
      }

      case 'DAMAGE_EVENT': {
        if (!this.room || pkt.roomCode !== this.room.roomCode || this.isHost) return;
        const target = this.room.players.find((p) => p.id === pkt.targetId);
        if (target) target.hp = pkt.hp;
        this.callbacks.onDamageEvent(pkt.targetId, pkt.attackerId, pkt.attackerName, pkt.hp, pkt.damage, pkt.headshot);
        break;
      }

      case 'KILL_EVENT': {
        if (!this.room || pkt.roomCode !== this.room.roomCode || this.isHost) return;
        this.room.scoreA = pkt.scoreA;
        this.room.scoreB = pkt.scoreB;
        const killer = this.room.players.find((p) => p.id === pkt.killerId);
        const victim = this.room.players.find((p) => p.id === pkt.victimId);
        if (killer) {
          killer.kills += 1;
          if (pkt.headshot) killer.headshots += 1;
        }
        if (victim) {
          victim.deaths += 1;
          victim.alive = false;
          victim.hp = 0;
        }
        this.callbacks.onKillEvent(
          pkt.killerId,
          pkt.killerName,
          pkt.killerTeam,
          pkt.victimId,
          pkt.victimName,
          pkt.victimTeam,
          pkt.weapon,
          pkt.headshot,
          pkt.scoreA,
          pkt.scoreB
        );
        break;
      }

      case 'RESPAWN_EVENT': {
        if (!this.room || pkt.roomCode !== this.room.roomCode || this.isHost) return;
        const p = this.room.players.find((pl) => pl.id === pkt.id);
        if (p) {
          p.alive = true;
          p.hp = 100;
          p.x = pkt.x;
          p.y = pkt.y;
          p.z = pkt.z;
          p.yaw = pkt.yaw;
        }
        this.callbacks.onRespawnEvent(pkt.id, pkt.x, pkt.y, pkt.z, pkt.yaw);
        break;
      }

      case 'MATCH_SYNC': {
        if (!this.room || pkt.roomCode !== this.room.roomCode || this.isHost) return;
        this.hostLastSeen = Date.now();
        this.room.timeRemaining = pkt.timeRemaining;
        this.room.scoreA = pkt.scoreA;
        this.room.scoreB = pkt.scoreB;
        this.room.overtime = pkt.overtime;
        this.callbacks.onMatchSync(pkt.timeRemaining, pkt.scoreA, pkt.scoreB, pkt.overtime);
        break;
      }

      case 'MATCH_END': {
        if (!this.room || pkt.room.roomCode !== this.room.roomCode || this.isHost) return;
        this.room = pkt.room;
        this.callbacks.onRoomUpdate(this.cloneRoom());
        this.callbacks.onMatchEnd(this.cloneRoom());
        break;
      }

      case 'LEAVE': {
        if (!this.room || pkt.roomCode !== this.room.roomCode) return;
        if (this.isHost) {
          this.removePeerById(pkt.playerId, 'left the room');
        } else if (pkt.playerId === this.room.hostId) {
          this.callbacks.onConnectionStatus('disconnected', 'HOST LEFT');
          this.callbacks.onNotice('Host ended the session.', true);
        }
        break;
      }

      case 'PING': {
        if (!this.room || this.isHost || pkt.roomCode !== this.room.roomCode) return;
        this.hostLastSeen = Date.now();
        this.sendToHost({ type: 'PONG', roomCode: this.room.roomCode, playerId: this.localId, ts: pkt.ts });
        break;
      }

      case 'PONG': {
        if (!this.room || !this.isHost || pkt.roomCode !== this.room.roomCode) return;
        const now = Date.now();
        this.peerLastSeen.set(pkt.playerId, now);
        const p = this.room.players.find((pl) => pl.id === pkt.playerId);
        if (p) p.ping = Math.max(1, Math.min(999, now - pkt.ts));
        break;
      }
    }
  }

  private applyPlayerState(pkt: Extract<NetPacket, { type: 'PLAYER_STATE' }>): void {
    if (!this.room) return;
    const p = this.room.players.find((pl) => pl.id === pkt.id);
    if (!p) return;
    p.x = pkt.x;
    p.y = pkt.y;
    p.z = pkt.z;
    p.yaw = pkt.yaw;
    p.pitch = pkt.pitch;
    p.stance = pkt.stance;
    p.weapon = pkt.weapon;
    p.alive = pkt.alive;
  }

  private processHitClaimAsHost(pkt: Extract<NetPacket, { type: 'HIT_CLAIM' }>): void {
    if (!this.room || this.room.phase !== 'playing') return;
    const shooter = this.room.players.find((p) => p.id === pkt.shooterId && p.connected);
    const target = this.room.players.find((p) => p.id === pkt.targetId && p.connected);
    if (!shooter || !target || !shooter.alive || !target.alive) return;
    if (shooter.team === target.team) return;

    const isOnline = this.room.source === 'online_public' || this.room.source === 'online_private';
    const dmg = Math.max(1, Math.min(160, Math.round(pkt.damage)));
    target.hp = Math.max(0, target.hp - dmg);

    // Record damager for assist tracking (within 8 seconds)
    let damagers = this.recentDamagers.get(target.id);
    if (!damagers) {
      damagers = new Map();
      this.recentDamagers.set(target.id, damagers);
    }
    damagers.set(shooter.id, Date.now());

    if (isOnline) {
      this.sendToAll({
        type: 'DAMAGE_EVENT',
        roomCode: this.room.roomCode,
        targetId: target.id,
        attackerId: shooter.id,
        attackerName: shooter.name,
        hp: target.hp,
        damage: dmg,
        headshot: pkt.headshot,
      });
    }
    this.callbacks.onDamageEvent(target.id, shooter.id, shooter.name, target.hp, dmg, pkt.headshot);

    if (target.hp <= 0) {
      target.alive = false;
      target.deaths += 1;
      target.respawnTimer = 3.0;
      shooter.kills += 1;
      if (pkt.headshot) shooter.headshots += 1;
      if (shooter.team === 'alpha') this.room.scoreA += 1;
      else this.room.scoreB += 1;

      const now = Date.now();
      const assistIds: string[] = [];
      for (const [aid, ts] of damagers.entries()) {
        if (aid !== shooter.id && now - ts <= 8000) {
          const assister = this.room.players.find((p) => p.id === aid);
          if (assister && assister.team === shooter.team) {
            assister.assists += 1;
            assistIds.push(aid);
          }
        }
      }
      damagers.clear();

      if (isOnline) {
        this.sendToAll({
          type: 'KILL_EVENT',
          roomCode: this.room.roomCode,
          killerId: shooter.id,
          killerName: shooter.name,
          killerTeam: shooter.team,
          victimId: target.id,
          victimName: target.name,
          victimTeam: target.team,
          weapon: pkt.weapon,
          headshot: pkt.headshot,
          scoreA: this.room.scoreA,
          scoreB: this.room.scoreB,
          assistIds,
        });
      }
      this.callbacks.onKillEvent(
        shooter.id,
        shooter.name,
        shooter.team,
        target.id,
        target.name,
        target.team,
        pkt.weapon,
        pkt.headshot,
        this.room.scoreA,
        this.room.scoreB
      );

      if (this.room.overtime) {
        this.finishMatchAsHost(shooter.team);
      } else if (this.room.scoreA >= this.room.targetScore) {
        this.finishMatchAsHost('alpha');
      } else if (this.room.scoreB >= this.room.targetScore) {
        this.finishMatchAsHost('bravo');
      }
    }
  }

  private finishMatchAsHost(winner: TeamId | 'tie'): void {
    if (!this.room) return;
    this.room.phase = 'gameover';
    this.room.winner = winner;
    const cloned = this.cloneRoom();
    if (this.room.source === 'online_public' || this.room.source === 'online_private') {
      this.sendToAll({ type: 'MATCH_END', room: cloned });
    }
    this.callbacks.onRoomUpdate(cloned);
    this.callbacks.onMatchEnd(cloned);
  }

  private removePeerById(playerId: string, reason: string): void {
    if (!this.room) return;
    const idx = this.room.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return;
    const name = this.room.players[idx].name;
    this.room.players.splice(idx, 1);
    this.peerLastSeen.delete(playerId);
    this.callbacks.onNotice(`${name} ${reason}.`);
    this.broadcastRoomUpdate();
  }

  private runHeartbeat(): void {
    this.broadcastPresence();
    if (!this.room) return;
    if (this.room.source === 'bots' || this.room.source === 'offline') return;
    const now = Date.now();

    if (this.isHost) {
      this.sendToAll({ type: 'PING', roomCode: this.room.roomCode, hostId: this.localId, ts: now });
      for (const p of [...this.room.players]) {
        if (p.id === this.localId || p.isBot) continue;
        const last = this.peerLastSeen.get(p.id) ?? now;
        if (now - last > 7500) {
          this.removePeerById(p.id, 'timed out');
        }
      }
    } else if (this.hostLastSeen > 0 && now - this.hostLastSeen > 7500) {
      if (!this.reconnecting) {
        this.reconnecting = true;
        this.reconnectAttempts = 0;
        this.callbacks.onConnectionStatus('reconnecting', 'RECONNECTING TO HOST...');
      }
      this.reconnectAttempts += 1;
      if (this.reconnectAttempts > 5) {
        this.callbacks.onConnectionStatus('disconnected', 'CONNECTION LOST');
      }
    }
  }

  private pickTeamSpawn(team: TeamId): SpawnPoint {
    return this.spawnSelector.pickRespawn(team, this.room?.players ?? [], this.worldRaycastFn);
  }

  private broadcastRoomUpdate(): void {
    if (!this.room) return;
    const cloned = this.cloneRoom();
    if (this.room.source === 'online_public' || this.room.source === 'online_private') {
      this.sendToAll({ type: 'ROOM_UPDATE', room: cloned });
    }
    this.callbacks.onRoomUpdate(cloned);
  }

  private sendToAll(pkt: NetPacket): void {
    try {
      this.postPacket(pkt);
    } catch {
      // ignore
    }
    const serialized = this.rtcChannels.size > 0 ? JSON.stringify(pkt) : '';
    for (const dc of this.rtcChannels.values()) {
      if (dc.readyState === 'open') {
        try {
          dc.send(serialized);
        } catch {
          // ignore
        }
      }
    }
  }

  private sendToHost(pkt: NetPacket): void {
    try {
      this.postPacket(pkt);
    } catch {
      // ignore
    }
    const serialized = this.rtcChannels.size > 0 ? JSON.stringify(pkt) : '';
    for (const dc of this.rtcChannels.values()) {
      if (dc.readyState === 'open') {
        try {
          dc.send(serialized);
        } catch {
          // ignore
        }
      }
    }
  }

  private cloneRoom(): RoomState {
    // Strip passwordHash before sending room snapshots to clients
    const copy = cloneDeep(this.room!);
    delete copy.passwordHash;
    return copy;
  }

  public dispose(): void {
    this.disposed = true;
    if (this.heartbeatInterval !== null) clearInterval(this.heartbeatInterval);
    if (this.relayRetryTimer !== null) {
      clearTimeout(this.relayRetryTimer);
      this.relayRetryTimer = null;
    }
    this.leaveRoom(false);
    if (this.relay) {
      try {
        this.relay.close();
      } catch {
        /* ignore */
      }
      this.relay = null;
      this.relayReady = false;
    }
    if (this.bc) {
      this.bc.close();
      this.bc = null;
    }
  }
}

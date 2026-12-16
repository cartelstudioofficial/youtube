import {
  BOT_CONFIG_ORDER,
  TDM_CONFIGS,
  TDM_CONFIG_ORDER,
  type BotDifficulty,
  type BotMatchOptions,
  type BotTdmConfigId,
  type CharacterId,
  type FriendEntry,
  type GraphicsQuality,
  type InvitationPref,
  type KeyBindings,
  type KillFeedEntry,
  type MapId,
  type MatchOutcome,
  type MatchSource,
  type MatchStats,
  type MobileLayoutMode,
  type OfflineMatchOptions,
  type OnlinePlayerPresence,
  type PlayerProfile,
  type PublicRoomSummary,
  type RoomInvite,
  type RoomState,
  type ScreenState,
  type StoreItem,
  type TdmConfigId,
  type TeamId,
  type WeaponConfig,
  type WeaponId,
} from './types';
import {
  getCharacterForWeapon,
  getCharacterSpec,
  MAP_ORDER,
  MAP_SPECS,
  RARITY_COLORS,
  SPIN_PRICE,
  STORE_CATALOG,
  type LeaderboardRow,
} from './storeData';
import { getWeaponConfig, WEAPON_LIST } from './weapons';
import { getSkinsForWeapon, getWeaponSkinSpec } from './weaponSkins';
import { xpNeededForLevel } from './platform';

const RING_CIRCUMFERENCE = 2 * Math.PI * 22;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export interface SpinExecutionResult {
  ok: boolean;
  error?: string;
  item?: StoreItem;
  isDuplicate?: boolean;
  refund?: number;
}

export interface HudHandlers {
  onLoginGoogle: () => Promise<void>;
  onLoginGuest: () => Promise<void>;
  onLinkGoogle: () => Promise<void>;
  onLogout: () => Promise<void>;
  onNavigate: (screen: ScreenState) => void;
  onQuickPlayStart: (config: TdmConfigId, mapId: MapId) => void;
  onQuickPlayCancel: () => void;
  onRefreshPublicRooms: () => void;
  onRefreshOnlinePlayers: () => void;
  onCreatePrivateRoom: (opts: { roomName: string; config: TdmConfigId; mapId: MapId; password: string }) => void;
  onJoinRoom: (code: string, password: string) => void;
  onStartOffline: (opts: OfflineMatchOptions) => void;
  onStartBots: (opts: BotMatchOptions) => void;
  onLobbyConfigChange: (config: TdmConfigId, mapId: MapId) => void;
  onLobbyToggleReady: () => void;
  onAssignTeam: (playerId: string, team: TeamId) => void;
  onStartMatch: () => void;
  onLeaveLobby: () => void;
  onInviteFriend: (friend: FriendEntry) => void;
  onAcceptRoomInvite: (invite: RoomInvite) => void;
  onSearchPlayers: (query: string) => Promise<FriendEntry[]>;
  onSendFriendRequest: (target: FriendEntry) => Promise<string>;
  onAcceptFriendRequest: (reqId: string) => void;
  onRejectFriendRequest: (reqId: string) => void;
  onRemoveFriend: (playerId: string) => void;
  onBlockPlayer: (playerId: string) => void;
  onSelectPrimaryWeapon: (weaponId: WeaponId) => void;
  onConfirmWeaponDeploy: (weaponId: WeaponId) => void;
  onCancelWeaponSelect: () => void;
  onEquipWeaponSkin: (weaponId: WeaponId, skinId: string) => void;
  onExecuteSpin: () => SpinExecutionResult;
  onSpinTick: () => void;
  onSpinComplete: (res: SpinExecutionResult) => void;
  onEquipItem: (item: StoreItem) => void;
  onClaimMission: (missionId: string) => void;
  onUpdateUsername: (name: string) => void;
  onSettingsChange: (patch: Partial<PlayerProfile['settings']>) => void;
  onRebindKey: (action: keyof KeyBindings, code: string) => void;
  onResume: () => void;
  onPlayAgain: () => void;
  onMainMenu: () => void;
  onLockClick: () => void;
}

type StoreTabKey =
  | 'all'
  | 'shotgun_skins'
  | 'ar_skins'
  | 'smg_skins'
  | 'sniper_skins'
  | 'character_cosmetics'
  | 'map_theme'
  | 'spin_history';

const WHEEL_SEGMENTS: { label: string; rarity: 'Common' | 'Rare' | 'Epic' | 'Legendary'; color: string }[] = [
  { label: 'COMMON', rarity: 'Common', color: '#334155' },
  { label: 'RARE', rarity: 'Rare', color: '#0369a1' },
  { label: 'COMMON', rarity: 'Common', color: '#1e293b' },
  { label: 'EPIC', rarity: 'Epic', color: '#6b21a8' },
  { label: 'COMMON', rarity: 'Common', color: '#334155' },
  { label: 'RARE', rarity: 'Rare', color: '#0284c7' },
  { label: 'LEGENDARY', rarity: 'Legendary', color: '#b45309' },
  { label: 'COMMON', rarity: 'Common', color: '#1e293b' },
  { label: 'RARE', rarity: 'Rare', color: '#0369a1' },
  { label: 'EPIC', rarity: 'Epic', color: '#7e22ce' },
  { label: 'COMMON', rarity: 'Common', color: '#334155' },
  { label: 'RARE', rarity: 'Rare', color: '#0284c7' },
];

export class HudController {
  private readonly screens: Record<ScreenState, HTMLElement>;
  private readonly dialogModal = document.getElementById('dialog-modal')!;
  private readonly toastStack = document.getElementById('toast-stack')!;

  // In-game HUD refs
  private readonly hudHp = document.getElementById('hud-hp')!;
  private readonly hudHpBar = document.getElementById('hud-hp-bar')!;
  private readonly hudStance = document.getElementById('hud-stance')!;
  private readonly hudSlideRow = document.getElementById('hud-slide-row');
  private readonly hudSlideText = document.getElementById('hud-slide-text');
  private readonly hudSlideFill = document.getElementById('hud-slide-fill');
  private readonly mbtnSprint = document.getElementById('mbtn-sprint');
  private readonly hudWeaponName = document.getElementById('hud-weapon-name')!;
  private readonly hudAmmo = document.getElementById('hud-ammo')!;
  private readonly hudAmmoMax = document.getElementById('hud-ammo-max')!;
  private readonly hudAlphaScore = document.getElementById('hud-alpha-score')!;
  private readonly hudBravoScore = document.getElementById('hud-bravo-score')!;
  private readonly hudTimer = document.getElementById('hud-timer')!;
  private readonly hudMapLabel = document.getElementById('hud-map-label')!;
  private readonly hudStreak = document.getElementById('hud-streak')!;
  private readonly hudTeamBadge = document.getElementById('hud-team-badge')!;
  private readonly hudRoomPill = document.getElementById('hud-room-pill')!;
  private readonly hudKillfeed = document.getElementById('hud-killfeed')!;
  private readonly netStatusBanner = document.getElementById('net-status-banner')!;
  private readonly mobileControls = document.getElementById('mobile-controls')!;

  private readonly crosshairRing = document.getElementById('crosshair-ring')!;
  private readonly crosshairWrap = document.getElementById('crosshair-wrap')!;
  private readonly chT = document.getElementById('ch-t')!;
  private readonly chB = document.getElementById('ch-b')!;
  private readonly chL = document.getElementById('ch-l')!;
  private readonly chR = document.getElementById('ch-r')!;
  private readonly hitmarker = document.getElementById('hitmarker')!;
  private readonly elimBanner = document.getElementById('elim-banner')!;
  private readonly lockPrompt = document.getElementById('lock-prompt')!;
  private readonly scopeOverlay = document.getElementById('scope-overlay')!;
  private readonly damageVignette = document.getElementById('damage-vignette')!;
  private readonly slowmoVignette = document.getElementById('slowmo-vignette')!;
  private readonly respawnBanner = document.getElementById('respawn-banner')!;
  private readonly respawnSec = document.getElementById('respawn-sec')!;
  private readonly scoreboardOverlay = document.getElementById('scoreboard-overlay')!;
  private readonly sbScoreA = document.getElementById('sb-score-a')!;
  private readonly sbScoreB = document.getElementById('sb-score-b')!;
  private readonly sbRowsA = document.getElementById('sb-rows-a')!;
  private readonly sbRowsB = document.getElementById('sb-rows-b')!;
  private readonly slotChips = Array.from(document.querySelectorAll<HTMLElement>('.slot-chip'));

  // Local UI setup selections
  private qpConfig: TdmConfigId = '4v4';
  private qpMap: MapId = 'modern_city';
  private privConfig: TdmConfigId = '4v4';
  private privMap: MapId = 'modern_city';
  private offConfig: TdmConfigId = '4v4';
  private offTeam: TeamId = 'alpha';
  private offMap: MapId = 'modern_city';
  private botConfig: BotTdmConfigId = '4v4';
  private botDiff: BotDifficulty = 'normal';
  private botTeam: TeamId = 'alpha';
  private botsA = 3;
  private botsB = 4;
  private botMap: MapId = 'modern_city';

  private friendsFilter: 'all' | 'online' | 'offline' = 'all';
  private activeStoreTab: StoreTabKey = 'all';
  private activeLbTab: 'global' | 'friends' = 'global';
  private rebindingAction: keyof KeyBindings | null = null;
  private currentProfile: PlayerProfile | null = null;
  private currentRoom: RoomState | null = null;
  private onlinePlayers: OnlinePlayerPresence[] = [];
  private readonly sentRequestIds = new Set<string>();
  private cloudLeaderboard: LeaderboardRow[] = [];
  private handlers: HudHandlers | null = null;

  // Spin Wheel state + official CARTEL Coin image for wheel hub
  private wheelAngle = 0;
  private spinning = false;
  private readonly coinImg = new Image();

  private hitTimer = 0;
  private elimTimer = 0;
  private damageFlash = 0;
  private killFeed: KillFeedEntry[] = [];

  constructor() {
    this.screens = {
      login: document.getElementById('login-screen')!,
      title: document.getElementById('title-screen')!,
      play: document.getElementById('play-screen')!,
      online: document.getElementById('online-screen')!,
      offline: document.getElementById('offline-screen')!,
      bots: document.getElementById('bots-screen')!,
      weapon_select: document.getElementById('weapon-select-screen')!,
      lobby: document.getElementById('lobby-screen')!,
      friends: document.getElementById('friends-screen')!,
      missions: document.getElementById('missions-screen')!,
      store: document.getElementById('store-screen')!,
      leaderboard: document.getElementById('leaderboard-screen')!,
      profile: document.getElementById('profile-screen')!,
      settings: document.getElementById('settings-screen')!,
      playing: document.getElementById('hud-screen')!,
      paused: document.getElementById('pause-screen')!,
      gameover: document.getElementById('results-screen')!,
    };

    this.coinImg.onload = () => this.drawSpinWheel(this.wheelAngle);
    this.coinImg.src = 'assets/branding/CARTEL_COIN.png';
    this.drawSpinWheel(0);

    // Official CARTEL STUDIO intro overlay: smooth auto-transition + instant skip on tap/click/key
    const introEl = document.getElementById('intro-overlay');
    if (introEl) {
      let dismissed = false;
      const dismissIntro = () => {
        if (dismissed) return;
        dismissed = true;
        introEl.classList.add('hidden');
      };
      introEl.addEventListener('click', dismissIntro);
      window.addEventListener('keydown', dismissIntro, { once: true });
      window.setTimeout(dismissIntro, 1900);
    }
  }

  public bindControls(handlers: HudHandlers): void {
    this.handlers = handlers;

    // Login screen
    document.getElementById('btn-login-google')!.addEventListener('click', () => void handlers.onLoginGoogle());
    document.getElementById('btn-login-guest')!.addEventListener('click', () => void handlers.onLoginGuest());
    document.getElementById('btn-login-newtab')?.addEventListener('click', () => {
      window.open(window.location.href, '_blank', 'noopener,noreferrer');
    });
    document.getElementById('btn-link-google')!.addEventListener('click', () => void handlers.onLinkGoogle());
    document.getElementById('btn-settings-logout')!.addEventListener('click', () => void handlers.onLogout());

    // Pre-match Weapon Selection Back & Start Match
    document.getElementById('btn-wselect-back')!.addEventListener('click', () => handlers.onCancelWeaponSelect());
    document.getElementById('btn-wselect-start')?.addEventListener('click', () => {
      if (this.currentProfile) {
        handlers.onConfirmWeaponDeploy(this.currentProfile.primaryWeapon);
      }
    });

    // Store Spin Button (strictly guarded against double-clicks & insufficient coins)
    document.getElementById('btn-spin-wheel')!.addEventListener('click', () => this.handleSpinClick());

    const openPrivacy = () =>
      this.openDialog(
        'PRIVACY POLICY — CARTEL STUDIO',
        `<p>CARTEL WAR stores only your gameplay profile (chosen username, permanent Player ID, level, XP, CARTEL Coins, match stats, friends list, and loadout preferences) in Firebase Firestore and local storage.</p>
         <p style="margin-top:8px;">Your email address and private Google credentials are never written to public profiles or exposed to other players. Online presence is cleared automatically when you disconnect or disable online visibility in Settings.</p>`,
        [{ label: 'CLOSE', primary: false, onClick: () => this.closeDialog() }]
      );
    const openTerms = () =>
      this.openDialog(
        'TERMS OF SERVICE — CARTEL WAR',
        `<p>By playing CARTEL WAR, you agree to compete fairly in Team Deathmatch without exploits, harassment, or automated tampering.</p>
         <p style="margin-top:8px;">CARTEL Coins are an in-game currency earned through gameplay and daily missions for cosmetic items only. Guest accounts can be linked to Google Sign-In at any time without losing progress.</p>`,
        [{ label: 'CLOSE', primary: false, onClick: () => this.closeDialog() }]
      );
    const openAbout = () =>
      this.openDialog(
        'ABOUT CARTEL WAR',
        `<p><strong>CARTEL WAR</strong> by CARTEL STUDIO is a cross-platform 3D Tactical Team Deathmatch FPS featuring 4 large daytime maps (Metro District, Emerald Jungle, Arid Frontier, Steelworks), 5 original human operators, smooth sliding movement, real-time Firebase presence, and direct friend invitations.</p>`,
        [{ label: 'CLOSE', primary: false, onClick: () => this.closeDialog() }]
      );

    document.getElementById('btn-legal-privacy')!.addEventListener('click', openPrivacy);
    document.getElementById('btn-legal-terms')!.addEventListener('click', openTerms);
    document.getElementById('btn-legal-about')!.addEventListener('click', openAbout);
    document.getElementById('btn-set-privacy-doc')!.addEventListener('click', openPrivacy);
    document.getElementById('btn-set-terms-doc')!.addEventListener('click', openTerms);
    document.getElementById('btn-set-about-doc')!.addEventListener('click', openAbout);

    // Home navigation
    document.getElementById('btn-start')!.addEventListener('click', () => handlers.onNavigate('play'));
    document.getElementById('home-profile-pill')!.addEventListener('click', () => handlers.onNavigate('profile'));
    document.getElementById('btn-shortcut-friends')?.addEventListener('click', () => handlers.onNavigate('friends'));
    document.getElementById('btn-shortcut-settings')?.addEventListener('click', () => handlers.onNavigate('settings'));
    document.getElementById('btn-home-online-pill')?.addEventListener('click', () => {
      handlers.onNavigate('friends');
      document.querySelector<HTMLButtonElement>('#friends-tabs [data-ftab="online_players"]')?.click();
      handlers.onRefreshOnlinePlayers();
    });
    document.querySelectorAll<HTMLButtonElement>('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.nav as ScreenState;
        handlers.onNavigate(target);
        if (target === 'friends') handlers.onRefreshOnlinePlayers();
      });
    });
    document.querySelectorAll<HTMLButtonElement>('[data-back]').forEach((btn) => {
      btn.addEventListener('click', () => handlers.onNavigate(btn.dataset.back as ScreenState));
    });

    // Play 3-card screen
    document.getElementById('btn-open-online')!.addEventListener('click', () => {
      handlers.onNavigate('online');
      handlers.onRefreshPublicRooms();
    });
    document.getElementById('btn-open-offline')!.addEventListener('click', () => handlers.onNavigate('offline'));
    document.getElementById('btn-open-bots')!.addEventListener('click', () => handlers.onNavigate('bots'));

    // Tabs
    this.wireTabs('#online-tabs .tab-btn', 'otab', '[data-opane]', (tab) => {
      if (tab === 'browse') handlers.onRefreshPublicRooms();
      if (tab === 'friends' && this.currentProfile) this.renderOnlineFriends(this.currentProfile);
    });
    this.wireTabs('#friends-tabs .tab-btn', 'ftab', '[data-fpane]', (tab) => {
      if (tab === 'online_players') {
        this.renderOnlinePlayersList();
        handlers.onRefreshOnlinePlayers();
      }
    });
    this.wireTabs('#settings-tabs .tab-btn', 'settab', '[data-setpane]');

    // Friends All / Online / Offline filter
    document.querySelectorAll<HTMLButtonElement>('#friends-filter-row .mode-btn').forEach((b) => {
      b.addEventListener('click', () => {
        this.friendsFilter = b.dataset.ffilter as 'all' | 'online' | 'offline';
        document.querySelectorAll('#friends-filter-row .mode-btn').forEach((x) => x.classList.toggle('selected', x === b));
        if (this.currentProfile) this.renderFriends(this.currentProfile);
      });
    });

    // Populate TDM config & Map grids
    this.renderConfigPills('qp-config-row', TDM_CONFIG_ORDER, this.qpConfig, (c) => (this.qpConfig = c));
    this.renderMapGrid('qp-map-grid', this.qpMap, (m) => (this.qpMap = m));

    this.renderConfigPills('priv-config-row', TDM_CONFIG_ORDER, this.privConfig, (c) => (this.privConfig = c));
    this.renderMapGrid('priv-map-grid', this.privMap, (m) => (this.privMap = m));

    this.renderConfigPills('off-config-row', TDM_CONFIG_ORDER, this.offConfig, (c) => (this.offConfig = c));
    this.renderMapGrid('off-map-grid', this.offMap, (m) => (this.offMap = m));

    this.renderConfigPills('bot-config-row', BOT_CONFIG_ORDER, this.botConfig, (c) => {
      this.botConfig = c as BotTdmConfigId;
      this.autoFillBotCounts();
    });
    this.renderMapGrid('bot-map-grid', this.botMap, (m) => (this.botMap = m));

    // Quick Play
    document.getElementById('btn-qp-start')!.addEventListener('click', () => {
      handlers.onQuickPlayStart(this.qpConfig, this.qpMap);
    });
    document.getElementById('btn-qp-cancel')!.addEventListener('click', () => handlers.onQuickPlayCancel());
    document.getElementById('btn-refresh-rooms')!.addEventListener('click', () => handlers.onRefreshPublicRooms());

    // Create Private Room
    const privPass = document.getElementById('priv-room-pass') as HTMLInputElement;
    const btnTogglePass = document.getElementById('btn-toggle-priv-pass') as HTMLButtonElement;
    btnTogglePass.addEventListener('click', () => {
      const masked = privPass.classList.toggle('masked');
      btnTogglePass.textContent = masked ? 'SHOW' : 'HIDE';
    });
    document.getElementById('btn-create-private')!.addEventListener('click', () => {
      const name = (document.getElementById('priv-room-name') as HTMLInputElement).value;
      handlers.onCreatePrivateRoom({
        roomName: name,
        config: this.privConfig,
        mapId: this.privMap,
        password: privPass.value,
      });
    });

    // Join Room
    const joinCodeIn = document.getElementById('join-room-code') as HTMLInputElement;
    const joinPassIn = document.getElementById('join-room-pass') as HTMLInputElement;
    const doJoin = () => handlers.onJoinRoom(joinCodeIn.value, joinPassIn.value);
    document.getElementById('btn-join-room')!.addEventListener('click', doJoin);
    joinCodeIn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doJoin();
    });
    document.getElementById('btn-online-manage-friends')!.addEventListener('click', () => handlers.onNavigate('friends'));

    // Offline Multiplayer
    document.querySelectorAll<HTMLButtonElement>('#off-team-row .mode-btn').forEach((b) => {
      b.addEventListener('click', () => {
        this.offTeam = b.dataset.team as TeamId;
        document.querySelectorAll('#off-team-row .mode-btn').forEach((x) => x.classList.toggle('selected', x === b));
      });
    });
    document.getElementById('btn-start-offline')!.addEventListener('click', () => {
      handlers.onStartOffline({ config: this.offConfig, playerTeam: this.offTeam, mapId: this.offMap });
    });

    // Play vs Bots
    document.querySelectorAll<HTMLButtonElement>('#bot-diff-row .mode-btn').forEach((b) => {
      b.addEventListener('click', () => {
        this.botDiff = b.dataset.diff as BotDifficulty;
        document.querySelectorAll('#bot-diff-row .mode-btn').forEach((x) => x.classList.toggle('selected', x === b));
      });
    });
    document.querySelectorAll<HTMLButtonElement>('#bot-team-row .mode-btn').forEach((b) => {
      b.addEventListener('click', () => {
        this.botTeam = b.dataset.team as TeamId;
        document.querySelectorAll('#bot-team-row .mode-btn').forEach((x) => x.classList.toggle('selected', x === b));
        this.autoFillBotCounts();
      });
    });
    document.getElementById('btn-bots-a-dec')!.addEventListener('click', () => this.adjustBotCount('alpha', -1));
    document.getElementById('btn-bots-a-inc')!.addEventListener('click', () => this.adjustBotCount('alpha', 1));
    document.getElementById('btn-bots-b-dec')!.addEventListener('click', () => this.adjustBotCount('bravo', -1));
    document.getElementById('btn-bots-b-inc')!.addEventListener('click', () => this.adjustBotCount('bravo', 1));
    document.getElementById('btn-bots-autofill')!.addEventListener('click', () => this.autoFillBotCounts());
    document.getElementById('btn-start-bots')!.addEventListener('click', () => {
      handlers.onStartBots({
        config: this.botConfig,
        difficulty: this.botDiff,
        playerTeam: this.botTeam,
        botsTeamA: this.botsA,
        botsTeamB: this.botsB,
        mapId: this.botMap,
      });
    });
    this.autoFillBotCounts();

    // Lobby controls
    const btnCopyCode = document.getElementById('btn-copy-code') as HTMLButtonElement;
    btnCopyCode.addEventListener('click', async () => {
      const ok = await copyText(document.getElementById('lobby-room-code')!.textContent ?? '');
      btnCopyCode.textContent = ok ? 'COPIED!' : 'COPY';
      setTimeout(() => (btnCopyCode.textContent = 'COPY'), 1200);
    });
    document.getElementById('btn-lobby-start')!.addEventListener('click', () => handlers.onStartMatch());
    document.getElementById('btn-lobby-ready')!.addEventListener('click', () => handlers.onLobbyToggleReady());
    document.getElementById('btn-lobby-leave')!.addEventListener('click', () => handlers.onLeaveLobby());
    document.getElementById('btn-lobby-invite')!.addEventListener('click', () => this.openInviteFriendsDialog());

    // Friends Search by exact Player ID (no fake profiles!)
    document.getElementById('btn-copy-pid')!.addEventListener('click', async () => {
      if (!this.currentProfile) return;
      await copyText(this.currentProfile.playerId);
      this.showNotice(`Copied Player ID ${this.currentProfile.playerId}`);
    });
    document.getElementById('btn-search-pid')!.addEventListener('click', async () => {
      const rawQuery = (document.getElementById('input-search-pid') as HTMLInputElement).value.trim();
      const query = rawQuery.toUpperCase();
      const resEl = document.getElementById('friend-search-result')!;
      if (rawQuery.length < 2) {
        resEl.innerHTML = `<div class="notice-bar error">Enter a Player ID (e.g. CW-48291) or a username to search.</div>`;
        return;
      }
      if (this.currentProfile && query === this.currentProfile.playerId) {
        resEl.innerHTML = `<div class="notice-bar error">You cannot add yourself.</div>`;
        return;
      }
      resEl.innerHTML = `<div class="notice-bar">Searching players for ${escapeHtml(rawQuery)}...</div>`;
      const results = await handlers.onSearchPlayers(rawQuery);
      if (!results.length) {
        resEl.innerHTML = `<div class="empty-state">No registered player found for "${escapeHtml(rawQuery)}". Ask your friend to open CARTEL WAR with their Cartel Play account, then search their username or exact Player ID (e.g. CW-48291).</div>`;
        return;
      }
      const byPid = new Map(results.map((r) => [r.playerId, r]));
      resEl.innerHTML = results
        .map((match) => {
          const alreadyFriend = this.currentProfile?.friends.some((f) => f.playerId === match.playerId);
          const alreadyRequested = this.currentProfile?.incomingRequests.some((r) => r.fromPlayerId === match.playerId);
          return `<div class="list-row">
            <div style="display:flex; align-items:center; gap:10px;">
              <div class="avatar-chip">${escapeHtml(match.avatar)}</div>
              <div>
                <div><strong>${escapeHtml(match.username)}</strong> <span class="badge">LVL ${match.level}</span> <span class="badge ${match.online ? 'online' : 'offline'}">${escapeHtml(match.online ? match.activity : 'Offline')}</span></div>
                <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(match.playerId)} • ${match.wins} Wins • ${match.kills} Kills</div>
              </div>
            </div>
            <button class="btn-primary btn-send-fr" data-send-fr="${escapeHtml(match.playerId)}" type="button" ${alreadyFriend ? 'disabled' : ''}>${alreadyFriend ? 'ALREADY FRIENDS' : alreadyRequested ? 'ADD BACK' : 'ADD FRIEND'}</button>
          </div>`;
        })
        .join('');
      resEl.querySelectorAll<HTMLButtonElement>('[data-send-fr]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const match = byPid.get(btn.dataset.sendFr!);
          if (!match) return;
          btn.disabled = true;
          btn.textContent = 'SENDING...';
          const msg = await handlers.onSendFriendRequest(match);
          this.sentRequestIds.add(match.playerId);
          btn.textContent = 'REQUEST SENT';
          this.showNotice(msg);
        });
      });
    });

    // Store main tabs (SPIN / COLLECTION) + Collection category filter pills
    document.querySelectorAll<HTMLButtonElement>('#store-main-tabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const section = btn.dataset.smain!;
        document.querySelectorAll('#store-main-tabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll<HTMLElement>('.store-section[data-spane]').forEach((pane) => {
          pane.classList.toggle('active', pane.dataset.spane === section);
        });
        if (section === 'spin') this.drawSpinWheel(this.wheelAngle);
        if (this.currentProfile) this.renderStore(this.currentProfile);
      });
    });

    document.querySelectorAll<HTMLButtonElement>('#store-tabs [data-stab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeStoreTab = btn.dataset.stab as StoreTabKey;
        document.querySelectorAll('#store-tabs [data-stab]').forEach((b) => b.classList.toggle('active', b === btn));
        if (this.currentProfile) this.renderStore(this.currentProfile);
      });
    });

    // Leaderboard tabs
    document.querySelectorAll<HTMLButtonElement>('#lb-tabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeLbTab = btn.dataset.lbtab as 'global' | 'friends';
        document.querySelectorAll('#lb-tabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        if (this.currentProfile) this.renderLeaderboard(this.currentProfile);
      });
    });

    // Profile name save & copy ID
    document.getElementById('btn-save-name')!.addEventListener('click', () => {
      const val = (document.getElementById('profile-input-name') as HTMLInputElement).value;
      handlers.onUpdateUsername(val);
    });
    document.getElementById('btn-profile-copy-id')!.addEventListener('click', async () => {
      if (!this.currentProfile) return;
      await copyText(this.currentProfile.playerId);
      this.showToast('PLAYER ID COPIED', this.currentProfile.playerId);
    });

    // Settings controls
    document.getElementById('btn-fullscreen')!.addEventListener('click', () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen?.().catch(() => {});
    });

    const wireRange = (id: string, valId: string, fmt: (n: number) => string, apply: (n: number) => void) => {
      const el = document.getElementById(id) as HTMLInputElement;
      el.addEventListener('input', () => {
        const v = parseFloat(el.value);
        document.getElementById(valId)!.textContent = fmt(v);
        apply(v);
      });
    };
    wireRange('set-sens', 'set-sens-val', (v) => v.toFixed(2), (v) => handlers.onSettingsChange({ sensitivity: v }));
    wireRange('set-fov', 'set-fov-val', (v) => `${Math.round(v)}°`, (v) => handlers.onSettingsChange({ fov: Math.round(v) }));
    wireRange('set-vol', 'set-vol-val', (v) => `${Math.round(v * 100)}%`, (v) => handlers.onSettingsChange({ volume: v }));
    wireRange('set-music-vol', 'set-music-vol-val', (v) => `${Math.round(v * 100)}%`, (v) => handlers.onSettingsChange({ musicVolume: v }));
    wireRange('set-touch-sens', 'set-touch-sens-val', (v) => v.toFixed(2), (v) => handlers.onSettingsChange({ touchSensitivity: v }));
    wireRange('set-gp-sens', 'set-gp-sens-val', (v) => v.toFixed(2), (v) => handlers.onSettingsChange({ controllerSensitivity: v }));
    wireRange('set-gp-dz', 'set-gp-dz-val', (v) => v.toFixed(2), (v) => handlers.onSettingsChange({ controllerDeadzone: v }));

    const wirePillGroup = (selector: string, attr: string, apply: (val: string) => void) => {
      document.querySelectorAll<HTMLButtonElement>(selector).forEach((b) => {
        b.addEventListener('click', () => {
          document.querySelectorAll(selector).forEach((x) => x.classList.toggle('selected', x === b));
          apply(b.dataset[attr]!);
        });
      });
    };
    wirePillGroup('#set-gfx-row .mode-btn', 'gfx', (v) => handlers.onSettingsChange({ graphics: v as GraphicsQuality }));
    wirePillGroup('#set-shadows-row .mode-btn', 'shadows', (v) => handlers.onSettingsChange({ shadowsEnabled: v === 'on' }));
    wirePillGroup('#set-bloom-row .mode-btn', 'bloom', (v) => handlers.onSettingsChange({ bloomEnabled: v === 'on' }));
    wirePillGroup('#set-mobile-row .mode-btn', 'mmode', (v) =>
      handlers.onSettingsChange({ mobileControlsMode: v as 'auto' | 'on' | 'off' })
    );
    wirePillGroup('#set-mlayout-row .mode-btn', 'mlayout', (v) =>
      handlers.onSettingsChange({ mobileLayout: v as MobileLayoutMode })
    );
    wirePillGroup('#set-invite-row .mode-btn', 'invpref', (v) =>
      handlers.onSettingsChange({ invitationPref: v as InvitationPref })
    );
    wirePillGroup('#set-online-vis-row .mode-btn', 'onvis', (v) =>
      handlers.onSettingsChange({ showOnlineStatus: v === 'on' })
    );
    wirePillGroup('#set-fr-allow-row .mode-btn', 'frallow', (v) =>
      handlers.onSettingsChange({ allowFriendRequests: v === 'on' })
    );

    // Pause & Results controls
    document.getElementById('btn-resume')!.addEventListener('click', () => handlers.onResume());
    document.getElementById('btn-menu')!.addEventListener('click', () => handlers.onMainMenu());
    document.getElementById('btn-return-lobby')!.addEventListener('click', () => handlers.onPlayAgain());
    document.getElementById('btn-res-menu')!.addEventListener('click', () => handlers.onMainMenu());
    this.lockPrompt.addEventListener('click', () => handlers.onLockClick());

    wireRange('opt-sens', 'opt-sens-val', (v) => v.toFixed(2), (v) => handlers.onSettingsChange({ sensitivity: v }));
    wireRange('opt-fov', 'opt-fov-val', (v) => `${Math.round(v)}°`, (v) => handlers.onSettingsChange({ fov: Math.round(v) }));
    wireRange('opt-vol', 'opt-vol-val', (v) => `${Math.round(v * 100)}%`, (v) => handlers.onSettingsChange({ volume: v }));

    // Key rebinding capture listener
    window.addEventListener('keydown', (e) => {
      if (!this.rebindingAction) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== 'Escape') {
        handlers.onRebindKey(this.rebindingAction, e.code);
      }
      this.rebindingAction = null;
      if (this.currentProfile) this.renderKeyBindings(this.currentProfile);
    });
  }

  private wireTabs(btnSelector: string, dataAttr: string, paneSelector: string, onSelect?: (tab: string) => void): void {
    const btns = Array.from(document.querySelectorAll<HTMLButtonElement>(btnSelector));
    const panes = Array.from(document.querySelectorAll<HTMLElement>(paneSelector));
    const paneKey = paneSelector.replace(/[\[\]]/g, '').replace('data-', '');
    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset[dataAttr]!;
        btns.forEach((b) => b.classList.toggle('active', b === btn));
        panes.forEach((p) => p.classList.toggle('active', p.dataset[paneKey] === val));
        onSelect?.(val);
      });
    });
  }

  private renderConfigPills<T extends TdmConfigId>(
    containerId: string,
    list: T[],
    selected: T,
    onPick: (cfg: T) => void
  ): void {
    const el = document.getElementById(containerId)!;
    el.innerHTML = list
      .map((c) => `<button class="mode-btn${c === selected ? ' selected' : ''}" data-cfg="${c}" type="button">${c}</button>`)
      .join('');
    el.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cfg = btn.dataset.cfg as T;
        el.querySelectorAll('.mode-btn').forEach((x) => x.classList.toggle('selected', x === btn));
        onPick(cfg);
      });
    });
  }

  private renderMapGrid(containerId: string, selected: MapId, onPick: (m: MapId) => void): void {
    const el = document.getElementById(containerId)!;
    el.innerHTML = MAP_ORDER.map((id) => {
      const m = MAP_SPECS[id];
      return `<button class="map-card${id === selected ? ' selected' : ''}" data-map="${id}" type="button">
        <span class="m-loc">${escapeHtml(m.location)}</span>
        <span class="m-name">${escapeHtml(m.name)}</span>
        <span class="m-desc">${escapeHtml(m.description)}</span>
      </button>`;
    }).join('');
    el.querySelectorAll<HTMLButtonElement>('.map-card').forEach((card) => {
      card.addEventListener('click', () => {
        const mapId = card.dataset.map as MapId;
        el.querySelectorAll('.map-card').forEach((x) => x.classList.toggle('selected', x === card));
        onPick(mapId);
      });
    });
  }

  private autoFillBotCounts(): void {
    const spec = TDM_CONFIGS[this.botConfig];
    this.botsA = this.botTeam === 'alpha' ? Math.max(0, spec.maxTeamA - 1) : spec.maxTeamA;
    this.botsB = this.botTeam === 'bravo' ? Math.max(0, spec.maxTeamB - 1) : spec.maxTeamB;
    document.getElementById('bots-a-val')!.textContent = String(this.botsA);
    document.getElementById('bots-b-val')!.textContent = String(this.botsB);
  }

  private adjustBotCount(team: TeamId, delta: number): void {
    const spec = TDM_CONFIGS[this.botConfig];
    const maxA = this.botTeam === 'alpha' ? spec.maxTeamA - 1 : spec.maxTeamA;
    const maxB = this.botTeam === 'bravo' ? spec.maxTeamB - 1 : spec.maxTeamB;
    const minA = this.botTeam === 'alpha' ? 0 : 1;
    const minB = this.botTeam === 'bravo' ? 0 : 1;
    if (team === 'alpha') {
      this.botsA = Math.max(minA, Math.min(maxA, this.botsA + delta));
    } else {
      this.botsB = Math.max(minB, Math.min(maxB, this.botsB + delta));
    }
    document.getElementById('bots-a-val')!.textContent = String(this.botsA);
    document.getElementById('bots-b-val')!.textContent = String(this.botsB);
  }

  public setLoginNotice(msg: string, isError = false, showNewTabBtn = false): void {
    const el = document.getElementById('login-notice');
    if (el) {
      el.textContent = msg;
      el.classList.toggle('error', isError);
    }
    const wrap = document.getElementById('login-newtab-wrap');
    if (wrap) {
      wrap.style.display = showNewTabBtn ? 'block' : 'none';
    }
  }

  public setCloudStatus(connected: boolean, label: string): void {
    const badge = document.getElementById('login-cloud-badge');
    if (badge) {
      badge.textContent = label;
      badge.className = `badge ${connected ? 'online' : 'offline'}`;
    }
    const footer = document.getElementById('home-cloud-status');
    if (footer) {
      footer.textContent = `${label} • FIXED DAYTIME LIGHTING • 4 MAPS`;
    }
  }

  public setOnlinePlayers(list: OnlinePlayerPresence[]): void {
    this.onlinePlayers = list;
    const total = list.length;
    document.getElementById('home-online-count')!.textContent = String(total);
    document.getElementById('tab-online-count')!.textContent = String(total);
    this.renderOnlinePlayersList();
  }

  public setCloudLeaderboard(rows: LeaderboardRow[]): void {
    this.cloudLeaderboard = rows;
    if (this.currentProfile) this.renderLeaderboard(this.currentProfile);
  }

  private renderOnlinePlayersList(): void {
    const list = this.onlinePlayers;
    const inLobby = list.filter((p) => p.activity === 'In Lobby').length;
    const searching = list.filter((p) => p.activity === 'Searching for Match').length;
    const inMatch = list.filter((p) => p.activity === 'In Match').length;
    const friendIds = new Set((this.currentProfile?.friends ?? []).map((f) => f.playerId));
    const friendsOnline = list.filter((p) => friendIds.has(p.playerId)).length;

    document.getElementById('op-stat-total')!.textContent = String(list.length);
    document.getElementById('op-stat-lobby')!.textContent = String(inLobby);
    document.getElementById('op-stat-search')!.textContent = String(searching);
    document.getElementById('op-stat-match')!.textContent = String(inMatch);
    document.getElementById('op-stat-friends')!.textContent = String(friendsOnline);

    const el = document.getElementById('online-players-list')!;
    if (list.length === 0) {
      el.innerHTML = `<div class="empty-state">No other real players detected online right now. Bots are never counted as online players.</div>`;
      return;
    }
    el.innerHTML = list
      .map((p) => {
        const isMe = p.playerId === this.currentProfile?.playerId;
        const isFriend = friendIds.has(p.playerId);
        const charSpec = getCharacterSpec(p.characterId);
        const actions = isMe
          ? '<span class="badge online">ONLINE</span>'
          : `<div class="pill-row">
              <button class="btn-primary btn-mini" data-op-inv="${escapeHtml(p.playerId)}" type="button">INVITE</button>
              ${
                isFriend
                  ? '<span class="badge online">FRIEND</span>'
                  : this.sentRequestIds.has(p.playerId)
                    ? '<span class="badge">REQUEST SENT</span>'
                    : `<button class="btn-secondary btn-mini" data-op-add="${escapeHtml(p.playerId)}" type="button">ADD FRIEND</button>`
              }
            </div>`;
        return `<div class="list-row${isMe ? ' me' : ''}">
          <div style="display:flex; align-items:center; gap:10px;">
            <div class="avatar-chip">${escapeHtml(p.avatar)}</div>
            <div>
              <div><strong>${escapeHtml(p.username)}</strong> ${isMe ? '<span class="badge host">YOU</span>' : ''} <span class="badge online">${escapeHtml(p.activity)}</span></div>
              <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(p.playerId)} • LVL ${p.level} • ${escapeHtml(charSpec.callsign)}</div>
            </div>
          </div>
          ${actions}
        </div>`;
      })
      .join('');
    const asFriend = (p: OnlinePlayerPresence): FriendEntry => ({
      uid: p.uid,
      playerId: p.playerId,
      username: p.username,
      avatar: p.avatar,
      level: p.level,
      characterId: p.characterId,
      online: p.online,
      activity: p.activity,
      wins: 0,
      kills: 0,
    });
    el.querySelectorAll<HTMLButtonElement>('[data-op-add]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const p = this.onlinePlayers.find((x) => x.playerId === btn.dataset.opAdd);
        if (!p) return;
        btn.disabled = true;
        btn.textContent = 'SENDING...';
        const msg = await this.handlers?.onSendFriendRequest(asFriend(p));
        this.sentRequestIds.add(p.playerId);
        btn.textContent = 'REQUEST SENT';
        if (msg) this.showNotice(msg);
      });
    });
    el.querySelectorAll<HTMLButtonElement>('[data-op-inv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = this.onlinePlayers.find((x) => x.playerId === btn.dataset.opInv);
        if (!p) return;
        void this.handlers?.onInviteFriend(asFriend(p));
      });
    });
  }

  public setScreen(screen: ScreenState): void {
    this.rebindingAction = null;
    (Object.keys(this.screens) as ScreenState[]).forEach((k) => {
      this.screens[k].classList.toggle('active', k === screen);
    });
    this.dialogModal.classList.remove('active');
    if (screen !== 'playing') {
      this.scopeOverlay.classList.remove('active');
      this.scoreboardOverlay.classList.remove('show');
      this.lockPrompt.classList.remove('show');
    }
    if (this.currentProfile) {
      if (screen === 'friends') {
        this.renderFriends(this.currentProfile);
        this.renderOnlinePlayersList();
      }
      if (screen === 'online') this.renderOnlineFriends(this.currentProfile);
      if (screen === 'weapon_select') this.renderWeaponSelect(this.currentProfile);
      if (screen === 'missions') this.renderMissionsPage(this.currentProfile);
      if (screen === 'store') this.renderStore(this.currentProfile);
      if (screen === 'leaderboard') this.renderLeaderboard(this.currentProfile);
      if (screen === 'profile') this.renderProfile(this.currentProfile);
      if (screen === 'settings') this.renderKeyBindings(this.currentProfile);
    }
  }

  public setMobileControlsVisible(visible: boolean): void {
    this.mobileControls.classList.toggle('visible', visible);
    this.screens.playing.classList.toggle('mobile-active', visible);
  }

  public setMobileLayout(layout: MobileLayoutMode): void {
    this.mobileControls.classList.toggle('compact', layout === 'compact');
  }

  public setControllerStatus(connected: boolean, name: string): void {
    const label = connected ? `CONTROLLER CONNECTED: ${name}` : 'INPUT: KEYBOARD & MOUSE / TOUCH / CONTROLLER';
    document.getElementById('home-controller-badge')!.textContent = label;
    document.getElementById('set-controller-status')!.textContent = connected
      ? `CONTROLLER STATUS: CONNECTED (${name})`
      : 'CONTROLLER STATUS: NONE DETECTED (CONNECT VIA USB OR BLUETOOTH AND PRESS ANY BUTTON)';
  }

  public showToast(title: string, body: string, durationMs = 3600): void {
    const el = document.createElement('div');
    el.className = 'toast-card';
    el.innerHTML = `<div class="t-title">${escapeHtml(title)}</div><div>${escapeHtml(body)}</div>`;
    this.toastStack.appendChild(el);
    setTimeout(() => el.remove(), durationMs);
  }

  public showRoomInviteToast(invite: RoomInvite): void {
    const el = document.createElement('div');
    el.className = 'toast-card';
    el.innerHTML = `
      <div class="t-title">MATCH INVITATION</div>
      <div><strong>${escapeHtml(invite.fromUsername)}</strong> invited you to a match (${invite.config} • ${escapeHtml(MAP_SPECS[invite.mapId].name)}).</div>
      <div class="pill-row">
        <button class="btn-primary btn-mini" data-act="accept" type="button">ACCEPT</button>
        <button class="btn-secondary btn-mini" data-act="decline" type="button">DECLINE</button>
      </div>`;
    this.toastStack.appendChild(el);
    const timer = setTimeout(() => el.remove(), 25000);
    el.querySelector('[data-act="accept"]')!.addEventListener('click', () => {
      clearTimeout(timer);
      el.remove();
      if (Date.now() > invite.expiresAt) {
        this.showToast('INVITATION EXPIRED', 'This match invitation has expired.');
        return;
      }
      this.handlers?.onAcceptRoomInvite(invite);
    });
    el.querySelector('[data-act="decline"]')!.addEventListener('click', () => {
      clearTimeout(timer);
      el.remove();
    });
  }

  public showNotice(msg: string, isError = false): void {
    for (const id of ['online-notice', 'lobby-notice', 'friends-notice', 'store-notice']) {
      const el = document.getElementById(id);
      if (el) {
        el.textContent = msg;
        el.classList.toggle('error', isError);
      }
    }
  }

  public setMatchmakingState(searching: boolean, statusText: string, config?: TdmConfigId, mapId?: MapId): void {
    const box = document.getElementById('qp-searching-box')!;
    const btn = document.getElementById('btn-qp-start') as HTMLButtonElement;
    box.style.display = searching ? 'flex' : 'none';
    btn.disabled = searching;
    if (searching) {
      document.getElementById('qp-search-status')!.textContent = statusText;
      if (config && mapId) {
        document.getElementById('qp-search-meta')!.textContent = `TDM ${config} • ${MAP_SPECS[mapId].name} • Waiting for real players (no bots)`;
      }
    }
  }

  public renderPublicRooms(rooms: PublicRoomSummary[]): void {
    const el = document.getElementById('public-rooms-list')!;
    if (rooms.length === 0) {
      el.innerHTML = `<div class="empty-state">No public TDM rooms available right now. Use Quick Play to host a public room for real players.</div>`;
      return;
    }
    el.innerHTML = rooms
      .map(
        (r) => `<div class="list-row">
          <div>
            <div><strong>${escapeHtml(r.roomName)}</strong> <span class="badge">${r.config}</span> <span class="badge ${r.status === 'OPEN' ? 'online' : 'offline'}">${r.status}</span></div>
            <div style="font-size:11px; color:var(--text-muted);">Host: ${escapeHtml(r.hostName)} • Map: ${escapeHtml(MAP_SPECS[r.mapId].name)} • Players: ${r.currentPlayers}/${r.maxPlayers}</div>
          </div>
          <button class="btn-primary btn-mini" data-join-code="${escapeHtml(r.roomCode)}" ${r.status !== 'OPEN' ? 'disabled' : ''} type="button">JOIN</button>
        </div>`
      )
      .join('');
    el.querySelectorAll<HTMLButtonElement>('[data-join-code]').forEach((b) => {
      b.addEventListener('click', () => this.handlers?.onJoinRoom(b.dataset.joinCode!, ''));
    });
  }

  public syncProfile(profile: PlayerProfile): void {
    this.currentProfile = profile;
    document.getElementById('home-avatar')!.textContent = profile.avatar;
    document.getElementById('home-username')!.textContent = profile.callsign;
    const pidEl = document.getElementById('home-player-id');
    if (pidEl) pidEl.textContent = profile.playerId;
    document.getElementById('profile-lvl')!.textContent = String(profile.level);
    document.getElementById('profile-coins')!.textContent = String(profile.coins);
    document.getElementById('store-coins-val')!.textContent = String(profile.coins);
    const mCoinsEl = document.getElementById('missions-coins-val');
    if (mCoinsEl) mCoinsEl.textContent = String(profile.coins);
    document.getElementById('friends-my-id')!.textContent = profile.playerId;

    const xpNeed = xpNeededForLevel(profile.level);
    const xpPct = Math.min(100, Math.round((profile.xp / Math.max(1, xpNeed)) * 100));
    const xpFill = document.getElementById('home-xp-fill');
    if (xpFill) xpFill.style.width = `${xpPct}%`;
    const xpPctEl = document.getElementById('home-xp-pct');
    if (xpPctEl) xpPctEl.textContent = `${xpPct}% XP`;

    const authBadge = document.getElementById('home-auth-badge');
    if (authBadge) {
      const cloud = profile.authMode === 'cartel' || profile.authMode === 'google';
      authBadge.textContent = profile.authMode === 'cartel' ? 'CARTEL PLAY' : profile.authMode === 'google' ? 'GOOGLE' : 'GUEST';
      authBadge.className = `badge ${cloud ? 'online' : ''}`;
    }

    const linkBtn = document.getElementById('btn-link-google') as HTMLButtonElement | null;
    if (linkBtn) linkBtn.style.display = profile.authMode === 'guest' ? 'inline-block' : 'none';

    const activeWeaponCfg = getWeaponConfig(profile.primaryWeapon);
    const wLbl = document.getElementById('home-weapon-label');
    if (wLbl) {
      const sk = getWeaponSkinSpec(profile.equippedWeaponSkins[profile.primaryWeapon], profile.primaryWeapon);
      wLbl.textContent = `${activeWeaponCfg.name} • ${sk.name.toUpperCase()}`;
    }

    const charSpec = getCharacterSpec(getCharacterForWeapon(profile.primaryWeapon));
    document.getElementById('home-operator-skin')!.textContent = `${charSpec.name.toUpperCase()} // ${charSpec.callsign}`;

    const onlineFriends = profile.friends.filter((f) => f.online).length;
    document.getElementById('nav-friends-badge')!.textContent =
      profile.incomingRequests.length > 0
        ? `${profile.incomingRequests.length} REQ`
        : `${onlineFriends} ONLINE`;

    this.setMobileLayout(profile.settings.mobileLayout);

    // Compact Daily Missions cards on Home (icon + short title + progress bar + CARTEL Coin reward + Claim)
    const mEl = document.getElementById('home-missions-list')!;
    mEl.innerHTML = profile.dailyMissions
      .slice(0, 3)
      .map((m) => {
        const done = m.progress >= m.target;
        const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
        const right = m.claimed
          ? `<span class="badge ready">DONE</span>`
          : done
          ? `<button class="btn-primary btn-mini" data-claim-m="${escapeHtml(m.id)}" type="button">CLAIM</button>`
          : `<span class="coin-inline" style="font-size:11px;"><img class="coin-icon coin-icon-sm" src="assets/branding/CARTEL_COIN.png" alt="">${m.rewardCoins}</span>`;
        return `<div class="m-mini-card">
          <div class="m-mini-top">
            <span style="font-weight:700; color:#f8fafc;">${escapeHtml(m.title)}</span>
            ${right}
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <div class="m-mini-bar" style="flex:1;"><div style="width:${pct}%"></div></div>
            <span style="font-size:10px; color:var(--text-muted);">${m.progress}/${m.target}</span>
          </div>
        </div>`;
      })
      .join('');
    mEl.querySelectorAll<HTMLButtonElement>('[data-claim-m]').forEach((b) => {
      b.addEventListener('click', () => this.handlers?.onClaimMission(b.dataset.claimM!));
    });

    // Sync sliders & pill groups
    const syncSlider = (id: string, valId: string, val: number, fmt: string) => {
      const inp = document.getElementById(id) as HTMLInputElement | null;
      if (inp) inp.value = String(val);
      const lbl = document.getElementById(valId);
      if (lbl) lbl.textContent = fmt;
    };
    syncSlider('set-sens', 'set-sens-val', profile.settings.sensitivity, profile.settings.sensitivity.toFixed(2));
    syncSlider('opt-sens', 'opt-sens-val', profile.settings.sensitivity, profile.settings.sensitivity.toFixed(2));
    syncSlider('set-fov', 'set-fov-val', profile.settings.fov, `${profile.settings.fov}°`);
    syncSlider('opt-fov', 'opt-fov-val', profile.settings.fov, `${profile.settings.fov}°`);
    syncSlider('set-vol', 'set-vol-val', profile.settings.volume, `${Math.round(profile.settings.volume * 100)}%`);
    syncSlider('opt-vol', 'opt-vol-val', profile.settings.volume, `${Math.round(profile.settings.volume * 100)}%`);
    syncSlider('set-music-vol', 'set-music-vol-val', profile.settings.musicVolume, `${Math.round(profile.settings.musicVolume * 100)}%`);
    syncSlider('set-touch-sens', 'set-touch-sens-val', profile.settings.touchSensitivity, profile.settings.touchSensitivity.toFixed(2));
    syncSlider('set-gp-sens', 'set-gp-sens-val', profile.settings.controllerSensitivity, profile.settings.controllerSensitivity.toFixed(2));
    syncSlider('set-gp-dz', 'set-gp-dz-val', profile.settings.controllerDeadzone, profile.settings.controllerDeadzone.toFixed(2));

    const syncPills = (sel: string, attr: string, expected: string) => {
      document.querySelectorAll<HTMLButtonElement>(sel).forEach((b) => {
        b.classList.toggle('selected', b.dataset[attr] === expected);
      });
    };
    syncPills('#set-gfx-row .mode-btn', 'gfx', profile.settings.graphics);
    syncPills('#set-shadows-row .mode-btn', 'shadows', profile.settings.shadowsEnabled ? 'on' : 'off');
    syncPills('#set-bloom-row .mode-btn', 'bloom', profile.settings.bloomEnabled ? 'on' : 'off');
    syncPills('#set-mobile-row .mode-btn', 'mmode', profile.settings.mobileControlsMode);
    syncPills('#set-mlayout-row .mode-btn', 'mlayout', profile.settings.mobileLayout);
    syncPills('#set-invite-row .mode-btn', 'invpref', profile.settings.invitationPref);
    syncPills('#set-online-vis-row .mode-btn', 'onvis', profile.settings.showOnlineStatus ? 'on' : 'off');
    syncPills('#set-fr-allow-row .mode-btn', 'frallow', profile.settings.allowFriendRequests ? 'on' : 'off');

    this.renderFriends(profile);
    this.renderOnlineFriends(profile);
    this.renderWeaponSelect(profile);
    this.renderMissionsPage(profile);
    this.renderStore(profile);
    this.renderLeaderboard(profile);
    this.renderProfile(profile);
    this.renderKeyBindings(profile);
  }

  private renderFriends(profile: PlayerProfile): void {
    const reqBadge = document.getElementById('req-count-badge')!;
    reqBadge.textContent = profile.incomingRequests.length > 0 ? `(${profile.incomingRequests.length})` : '';

    const filtered = profile.friends.filter((f) => {
      if (this.friendsFilter === 'online') return f.online;
      if (this.friendsFilter === 'offline') return !f.online;
      return true;
    });

    const listEl = document.getElementById('my-friends-list')!;
    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="empty-state">${
        profile.friends.length === 0
          ? 'No friends added yet. Open FIND PLAYERS and search by exact Player ID (e.g. CW-48291).'
          : `No ${this.friendsFilter} friends right now.`
      }</div>`;
    } else {
      listEl.innerHTML = filtered
        .map(
          (f) => `<div class="list-row">
            <div style="display:flex; align-items:center; gap:10px;">
              <div class="avatar-chip">${escapeHtml(f.avatar)}</div>
              <div>
                <div><strong>${escapeHtml(f.username)}</strong> <span class="badge ${f.online ? 'online' : 'offline'}">${escapeHtml(f.online ? f.activity : 'Offline')}</span></div>
                <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(f.playerId)} • LVL ${f.level}</div>
              </div>
            </div>
            <div class="pill-row">
              <button class="btn-primary btn-mini" data-finvite="${escapeHtml(f.playerId)}" type="button">INVITE</button>
              <button class="btn-secondary btn-mini" data-fprofile="${escapeHtml(f.playerId)}" type="button">VIEW PROFILE</button>
              <button class="btn-secondary danger btn-mini" data-fremove="${escapeHtml(f.playerId)}" type="button">REMOVE</button>
              <button class="btn-secondary danger btn-mini" data-fblock="${escapeHtml(f.playerId)}" type="button">BLOCK</button>
            </div>
          </div>`
        )
        .join('');
      listEl.querySelectorAll<HTMLButtonElement>('[data-finvite]').forEach((b) => {
        b.addEventListener('click', () => {
          const fr = profile.friends.find((x) => x.playerId === b.dataset.finvite);
          if (fr) this.handlers?.onInviteFriend(fr);
        });
      });
      listEl.querySelectorAll<HTMLButtonElement>('[data-fprofile]').forEach((b) => {
        b.addEventListener('click', () => {
          const fr = profile.friends.find((x) => x.playerId === b.dataset.fprofile);
          if (fr) {
            const favMap = fr.favoriteMap ? MAP_SPECS[fr.favoriteMap]?.name ?? 'Modern City' : 'Modern City';
            const charSpec = getCharacterSpec(fr.characterId ?? 'char_vanguard');
            this.openDialog(
              `${fr.username} // PLAYER PROFILE`,
              `<div style="display:flex; flex-direction:column; gap:6px;">
                 <div><strong>Username:</strong> ${escapeHtml(fr.username)} (${escapeHtml(fr.avatar)})</div>
                 <div><strong>Player ID:</strong> ${escapeHtml(fr.playerId)}</div>
                 <div><strong>Status:</strong> ${escapeHtml(fr.online ? fr.activity : 'Offline')}</div>
                 <div><strong>Level:</strong> ${fr.level} • <strong>Operator:</strong> ${escapeHtml(charSpec.name)}</div>
                 <div><strong>Matches:</strong> ${fr.matchesPlayed ?? fr.wins} • <strong>Wins:</strong> ${fr.wins} • <strong>Losses:</strong> ${fr.losses ?? 0}</div>
                 <div><strong>Eliminations:</strong> ${fr.kills} • <strong>Favourite Map:</strong> ${escapeHtml(favMap)}</div>
               </div>`,
              [{ label: 'CLOSE', primary: false, onClick: () => this.closeDialog() }]
            );
          }
        });
      });
      listEl.querySelectorAll<HTMLButtonElement>('[data-fremove]').forEach((b) => {
        b.addEventListener('click', () => this.handlers?.onRemoveFriend(b.dataset.fremove!));
      });
      listEl.querySelectorAll<HTMLButtonElement>('[data-fblock]').forEach((b) => {
        b.addEventListener('click', () => this.handlers?.onBlockPlayer(b.dataset.fblock!));
      });
    }

    const reqEl = document.getElementById('friend-requests-list')!;
    if (profile.incomingRequests.length === 0) {
      reqEl.innerHTML = `<div class="empty-state">No pending friend requests.</div>`;
    } else {
      reqEl.innerHTML = profile.incomingRequests
        .map(
          (r) => `<div class="list-row">
            <div style="display:flex; align-items:center; gap:10px;">
              <div class="avatar-chip">${escapeHtml(r.fromAvatar)}</div>
              <div>
                <div><strong>${escapeHtml(r.fromUsername)}</strong> <span class="badge">LVL ${r.fromLevel}</span></div>
                <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(r.fromPlayerId)}</div>
              </div>
            </div>
            <div class="pill-row">
              <button class="btn-primary btn-mini" data-req-acc="${escapeHtml(r.id)}" type="button">ACCEPT</button>
              <button class="btn-secondary danger btn-mini" data-req-rej="${escapeHtml(r.id)}" type="button">REJECT</button>
            </div>
          </div>`
        )
        .join('');
      reqEl.querySelectorAll<HTMLButtonElement>('[data-req-acc]').forEach((b) => {
        b.addEventListener('click', () => this.handlers?.onAcceptFriendRequest(b.dataset.reqAcc!));
      });
      reqEl.querySelectorAll<HTMLButtonElement>('[data-req-rej]').forEach((b) => {
        b.addEventListener('click', () => this.handlers?.onRejectFriendRequest(b.dataset.reqRej!));
      });
    }
  }

  private renderOnlineFriends(profile: PlayerProfile): void {
    const el = document.getElementById('online-friends-list')!;
    if (profile.friends.length === 0) {
      el.innerHTML = `<div class="empty-state">Add friends by Player ID first to invite them directly into private or public TDM rooms.</div>`;
      return;
    }
    el.innerHTML = profile.friends
      .map(
        (f) => `<div class="list-row">
          <div style="display:flex; align-items:center; gap:10px;">
            <div class="avatar-chip">${escapeHtml(f.avatar)}</div>
            <div>
              <div><strong>${escapeHtml(f.username)}</strong> <span class="badge ${f.online ? 'online' : 'offline'}">${escapeHtml(f.online ? f.activity : 'Offline')}</span></div>
              <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(f.playerId)}</div>
            </div>
          </div>
          <button class="btn-primary btn-mini" data-oinv="${escapeHtml(f.playerId)}" type="button">INVITE TO MATCH</button>
        </div>`
      )
      .join('');
    el.querySelectorAll<HTMLButtonElement>('[data-oinv]').forEach((b) => {
      b.addEventListener('click', () => {
        const fr = profile.friends.find((x) => x.playerId === b.dataset.oinv);
        if (fr) this.handlers?.onInviteFriend(fr);
      });
    });
  }

  private openInviteFriendsDialog(): void {
    if (!this.currentProfile) return;
    if (this.currentProfile.friends.length === 0) {
      this.openDialog(
        'INVITE FRIENDS',
        'You have no friends added yet. Add friends by Player ID from the Friends menu first.',
        [{ label: 'CLOSE', primary: false, onClick: () => this.closeDialog() }]
      );
      return;
    }
    const html = this.currentProfile.friends
      .map(
        (f) => `<div class="list-row" style="margin-bottom:6px;">
          <span><strong>${escapeHtml(f.username)}</strong> (${escapeHtml(f.playerId)}) <span class="badge ${f.online ? 'online' : 'offline'}">${f.online ? 'ONLINE' : 'OFFLINE'}</span></span>
          <button class="btn-primary btn-mini" data-dlg-inv="${escapeHtml(f.playerId)}" type="button">INVITE</button>
        </div>`
      )
      .join('');
    this.openDialog('INVITE FRIENDS TO MATCH', html, [{ label: 'DONE', primary: false, onClick: () => this.closeDialog() }]);
    document.querySelectorAll<HTMLButtonElement>('[data-dlg-inv]').forEach((b) => {
      b.addEventListener('click', () => {
        const fr = this.currentProfile?.friends.find((x) => x.playerId === b.dataset.dlgInv);
        if (fr) {
          this.handlers?.onInviteFriend(fr);
          b.textContent = 'INVITED';
          b.disabled = true;
        }
      });
    });
  }

  public setWeaponSelectBadge(label: string): void {
    const el = document.getElementById('wselect-match-badge');
    if (el) el.textContent = label;
  }

  public getWeaponHeroPreviewCanvas(): HTMLCanvasElement | null {
    return document.getElementById('wpreview-hero') as HTMLCanvasElement | null;
  }

  private renderWeaponSelect(profile: PlayerProfile): void {
    const grid = document.getElementById('weapon-select-grid');
    if (!grid) return;

    const selectedId = profile.primaryWeapon;
    const selWeapon = getWeaponConfig(selectedId);
    const selOp = getCharacterSpec(getCharacterForWeapon(selectedId));
    const selSkin = getWeaponSkinSpec(profile.equippedWeaponSkins[selectedId], selectedId);
    const allSkinsForSel = getSkinsForWeapon(selectedId);
    const ownedSkinsForSel = allSkinsForSel.filter((s) => profile.ownedItems.includes(s.id));

    // Update Large 3D Preview Showcase for currently selected weapon
    const opEl = document.getElementById('wselect-hero-operator');
    if (opEl) opEl.textContent = `OPERATOR: ${selOp.name.toUpperCase()} // ${selOp.callsign}`;
    const catEl = document.getElementById('wselect-hero-cat');
    if (catEl) catEl.textContent = selWeapon.category;
    const nameEl = document.getElementById('wselect-hero-name');
    if (nameEl) nameEl.textContent = selWeapon.name;
    const rarEl = document.getElementById('wselect-hero-rarity');
    if (rarEl) {
      rarEl.textContent = selSkin.rarity.toUpperCase();
      rarEl.className = `rarity-badge rarity-${selSkin.rarity}`;
    }
    const statsEl = document.getElementById('wselect-hero-stats');
    if (statsEl) {
      statsEl.innerHTML = `
        <div class="stat-bar-row"><span>DAMAGE</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${selWeapon.statBars.damage}%"></div></div></div>
        <div class="stat-bar-row"><span>RANGE</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${selWeapon.statBars.range}%"></div></div></div>
        <div class="stat-bar-row"><span>FIRE RATE</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${selWeapon.statBars.fireRate}%"></div></div></div>
        <div class="stat-bar-row"><span>ACCURACY</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${selWeapon.statBars.accuracy}%"></div></div></div>
      `;
    }
    const skNameEl = document.getElementById('wselect-hero-skin-name');
    if (skNameEl) skNameEl.textContent = selSkin.name;
    const skCntEl = document.getElementById('wselect-hero-skin-count');
    if (skCntEl) skCntEl.textContent = `${ownedSkinsForSel.length} / ${allSkinsForSel.length}`;
    const skListEl = document.getElementById('wselect-hero-skins');
    if (skListEl) {
      skListEl.innerHTML = ownedSkinsForSel
        .map(
          (s) => `<button class="skin-chip${s.id === selSkin.id ? ' selected' : ''}" data-ws-wid="${selectedId}" data-ws-skin="${s.id}" type="button">
            <span class="skin-dot" style="background:${s.previewCss};"></span>
            <span>${escapeHtml(s.name)}</span>
          </button>`
        )
        .join('');
      skListEl.querySelectorAll<HTMLButtonElement>('[data-ws-skin]').forEach((b) => {
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          this.handlers?.onEquipWeaponSkin(b.dataset.wsWid as WeaponId, b.dataset.wsSkin!);
        });
      });
    }
    const sumEl = document.getElementById('wselect-selected-summary');
    if (sumEl) sumEl.textContent = `SELECTED: ${selWeapon.name} • ${selOp.name.toUpperCase()}`;

    // Render ALL 4 weapons as clean, compact visual cards
    const order: WeaponId[] = ['ar', 'shotgun', 'smg', 'sniper'];
    grid.innerHTML = order
      .map((wid) => {
        const w = getWeaponConfig(wid);
        const selected = profile.primaryWeapon === wid;
        const op = getCharacterSpec(getCharacterForWeapon(wid));
        return `<button class="wcard-compact${selected ? ' selected' : ''}" data-wcard="${wid}" type="button">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
            <div>
              <div style="font-size:10px; color:var(--accent-purple-hi); letter-spacing:0.14em; text-transform:uppercase;">${escapeHtml(w.category)}</div>
              <div style="font-size:16px; font-weight:700; letter-spacing:0.05em; margin-top:2px;">${escapeHtml(w.shortName)}</div>
            </div>
            ${selected ? `<span class="badge online">SELECTED</span>` : `<span class="badge">${escapeHtml(op.callsign)}</span>`}
          </div>

          <div style="display:flex; flex-direction:column; gap:4px;">
            <div class="stat-bar-row"><span>DMG</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${w.statBars.damage}%"></div></div></div>
            <div class="stat-bar-row"><span>RNG</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${w.statBars.range}%"></div></div></div>
            <div class="stat-bar-row"><span>ROF</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${w.statBars.fireRate}%"></div></div></div>
            <div class="stat-bar-row"><span>ACC</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${w.statBars.accuracy}%"></div></div></div>
          </div>

          <div style="display:flex; justify-content:space-between; font-size:10px; color:var(--text-muted); border-top:1px solid rgba(255,255,255,0.06); padding-top:6px;">
            <span>MAG <strong style="color:#fff;">${w.magSize}</strong></span>
            <span>RPM <strong style="color:#fff;">${w.rpm}</strong></span>
          </div>
        </button>`;
      })
      .join('');

    grid.querySelectorAll<HTMLButtonElement>('[data-wcard]').forEach((card) => {
      card.addEventListener('click', () => {
        const wid = card.dataset.wcard as WeaponId;
        this.handlers?.onSelectPrimaryWeapon(wid);
      });
    });
  }

  private renderMissionsPage(profile: PlayerProfile): void {
    const el = document.getElementById('missions-full-list');
    if (!el) return;
    const resetBadge = document.getElementById('missions-reset-badge');
    if (resetBadge) {
      resetBadge.textContent = `DAY: ${profile.dailyMissionDate}`;
    }

    el.innerHTML = profile.dailyMissions
      .map((m) => {
        const done = m.progress >= m.target;
        const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
        const actionHtml = m.claimed
          ? `<span class="badge ready">CLAIMED</span>`
          : done
          ? `<button class="btn-primary btn-mini coin-inline" data-full-claim="${escapeHtml(m.id)}" type="button">CLAIM <img class="coin-icon coin-icon-sm" src="assets/branding/CARTEL_COIN.png" alt="">${m.rewardCoins}</button>`
          : `<span class="badge">${m.progress} / ${m.target}</span>`;
        return `<div class="mission-card${done ? ' done' : ''}">
          <div style="flex:1; min-width:220px;">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
              <strong style="font-size:14px;">${escapeHtml(m.title)}</strong>
              <span class="badge host coin-inline"><img class="coin-icon coin-icon-sm" src="assets/branding/CARTEL_COIN.png" alt="">+${m.rewardCoins}</span>
              <span class="badge">+${m.rewardXp} XP</span>
            </div>
            <div class="stat-bar-track" style="height:6px;"><div class="stat-bar-fill" style="width:${pct}%"></div></div>
          </div>
          <div>${actionHtml}</div>
        </div>`;
      })
      .join('');

    el.querySelectorAll<HTMLButtonElement>('[data-full-claim]').forEach((b) => {
      b.addEventListener('click', () => this.handlers?.onClaimMission(b.dataset.fullClaim!));
    });
  }

  private drawSpinWheel(angleRad: number): void {
    const canvas = document.getElementById('spin-wheel-canvas') as HTMLCanvasElement | null;
    if (!canvas || canvas.width <= 0 || canvas.height <= 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const r = Math.min(cx, cy) - 8;
    const count = WHEEL_SEGMENTS.length;
    const arc = (Math.PI * 2) / count;

    ctx.clearRect(0, 0, w, h);

    // Outer metallic ring
    ctx.beginPath();
    ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.72)';
    ctx.stroke();

    for (let i = 0; i < count; i++) {
      const seg = WHEEL_SEGMENTS[i];
      const start = angleRad + i * arc - Math.PI / 2;
      const end = start + arc;

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, start, end);
      ctx.closePath();
      ctx.fillStyle = seg.color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(start + arc * 0.5);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 11px ChakraPetch, sans-serif';
      ctx.fillText(seg.label, r - 12, 0);
      ctx.restore();
    }

    // Center hub featuring the official circular CARTEL Coin asset
    ctx.beginPath();
    ctx.arc(cx, cy, 30, 0, Math.PI * 2);
    ctx.fillStyle = '#111827';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#60a5fa';
    ctx.stroke();

    if (this.coinImg.complete && this.coinImg.naturalWidth > 0 && this.coinImg.naturalHeight > 0) {
      try {
        ctx.drawImage(this.coinImg, cx - 24, cy - 24, 48, 48);
      } catch {
        // fallback text below
      }
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px ChakraPetch, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('600', cx, cy);
    }
  }

  private handleSpinClick(): void {
    if (this.spinning || !this.handlers) return;
    const btn = document.getElementById('btn-spin-wheel') as HTMLButtonElement | null;
    const statusEl = document.getElementById('spin-status-msg');

    const res = this.handlers.onExecuteSpin();
    if (!res.ok || !res.item) {
      if (statusEl) {
        statusEl.textContent = res.error ?? `Need ${SPIN_PRICE} CARTEL Coins`;
        statusEl.style.color = '#f87171';
      }
      this.showToast('INSUFFICIENT COINS', res.error ?? `You need ${SPIN_PRICE} CARTEL Coins to spin.`);
      return;
    }

    this.spinning = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'SPINNING...';
    }
    if (statusEl) {
      statusEl.textContent = 'Spinning...';
      statusEl.style.color = '#cbd5e1';
    }

    // Find a matching rarity segment on the wheel so the pointer lands accurately on the won rarity
    const matchingIndices = WHEEL_SEGMENTS.map((s, idx) => (s.rarity === res.item!.rarity ? idx : -1)).filter(
      (i) => i >= 0
    );
    const targetIdx = matchingIndices[Math.floor(Math.random() * matchingIndices.length)] ?? 0;
    const segArc = (Math.PI * 2) / WHEEL_SEGMENTS.length;
    const desiredMod = (Math.PI * 2 - ((targetIdx + 0.5) * segArc)) % (Math.PI * 2);
    const startAngle = this.wheelAngle;
    const currentMod = ((startAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    let deltaMod = desiredMod - currentMod;
    if (deltaMod < 0) deltaMod += Math.PI * 2;
    const totalDelta = Math.PI * 2 * 5 + deltaMod;

    const durationMs = 2800;
    const startTime = performance.now();
    let lastSegIndex = -1;

    const animateWheel = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3.2);
      this.wheelAngle = startAngle + totalDelta * eased;
      this.drawSpinWheel(this.wheelAngle);

      const curSeg = Math.floor(((((-this.wheelAngle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / segArc);
      if (curSeg !== lastSegIndex) {
        lastSegIndex = curSeg;
        this.handlers?.onSpinTick();
      }

      if (t < 1) {
        requestAnimationFrame(animateWheel);
      } else {
        this.spinning = false;
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = `<span>SPIN</span><img class="coin-icon" src="assets/branding/CARTEL_COIN.png" alt=""><span>${SPIN_PRICE}</span>`;
        }
        this.showSpinRewardReveal(res);
        this.handlers?.onSpinComplete(res);
      }
    };
    requestAnimationFrame(animateWheel);
  }

  private weaponShortBadge(w?: WeaponId): string {
    if (w === 'shotgun') return 'SG';
    if (w === 'ar') return 'AR';
    if (w === 'smg') return 'SMG';
    if (w === 'sniper') return 'SR';
    return '★';
  }

  private showSpinRewardReveal(res: SpinExecutionResult): void {
    const item = res.item;
    if (!item) return;

    const swatchEl = document.getElementById('spin-preview-swatch');
    const nameEl = document.getElementById('spin-preview-name');
    const rarEl = document.getElementById('spin-preview-rarity');
    const descEl = document.getElementById('spin-preview-desc');
    const statusEl = document.getElementById('spin-status-msg');

    const glyph = item.avatarGlyph ?? this.weaponShortBadge(item.weaponId);
    if (swatchEl) {
      swatchEl.style.background = item.previewCss ?? item.previewColor;
      swatchEl.textContent = glyph;
    }
    if (nameEl) nameEl.textContent = item.name.toUpperCase();
    if (rarEl) {
      rarEl.textContent = item.rarity.toUpperCase();
      rarEl.className = `rarity-badge rarity-${item.rarity}`;
    }
    if (descEl) {
      descEl.textContent = `${item.compatibility}${res.isDuplicate ? ` • Duplicate +${res.refund ?? 250}` : ' • Unlocked'}`;
    }
    if (statusEl) {
      statusEl.textContent = res.isDuplicate
        ? `Duplicate — refunded +${res.refund ?? 250}`
        : `Unlocked ${item.name}!`;
      statusEl.style.color = RARITY_COLORS[item.rarity];
    }

    const canEquip = item.category === 'weapon_skin' || item.category === 'character_skin' || item.category === 'avatar' || item.category === 'accessory' || item.category === 'map_theme';
    const actions: { label: string; primary: boolean; onClick: () => void }[] = [];
    if (canEquip) {
      actions.push({
        label: 'EQUIP NOW',
        primary: true,
        onClick: () => {
          this.handlers?.onEquipItem(item);
          this.closeDialog();
        },
      });
    }
    actions.push({ label: 'CONTINUE', primary: !canEquip, onClick: () => this.closeDialog() });

    this.openDialog(
      res.isDuplicate ? 'DUPLICATE REFUND' : `${item.rarity.toUpperCase()} UNLOCK`,
      `<div style="display:flex; align-items:center; gap:14px;">
         <div class="spin-preview-swatch" style="background:${item.previewCss ?? item.previewColor};">${escapeHtml(glyph)}</div>
         <div>
           <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px;">
             <strong style="font-size:17px; color:#fff;">${escapeHtml(item.name)}</strong>
             <span class="rarity-badge rarity-${item.rarity}">${escapeHtml(item.rarity)}</span>
           </div>
           <div style="font-size:12px;">${escapeHtml(item.compatibility)}</div>
           ${
             res.isDuplicate
               ? `<div class="coin-inline" style="color:#fbbf24; margin-top:6px;"><img class="coin-icon coin-icon-sm" src="assets/branding/CARTEL_COIN.png" alt="">+${res.refund ?? 250} refunded</div>`
               : `<div style="color:#4ade80; margin-top:6px;">Added to Collection</div>`
           }
         </div>
       </div>`,
      actions
    );
  }

  private renderStore(profile: PlayerProfile): void {
    const grid = document.getElementById('store-items-grid')!;
    const recentEl = document.getElementById('store-recent-rewards');
    if (recentEl) {
      if (profile.recentRewards.length === 0) {
        recentEl.innerHTML = `<span style="font-size:11px; color:var(--text-muted);">No rewards yet</span>`;
      } else {
        recentEl.innerHTML = profile.recentRewards
          .slice(0, 6)
          .map((id) => {
            const it = STORE_CATALOG.find((x) => x.id === id);
            if (!it) return '';
            return `<span class="recent-pill"><span class="skin-dot" style="background:${it.previewCss ?? it.previewColor};"></span><span>${escapeHtml(it.name)}</span><span class="rarity-badge rarity-${it.rarity}" style="padding:1px 5px; font-size:9px;">${it.rarity}</span></span>`;
          })
          .join('');
      }
    }

    if (this.activeStoreTab === 'spin_history') {
      grid.style.display = 'flex';
      grid.style.flexDirection = 'column';
      if (profile.spinHistory.length === 0) {
        grid.innerHTML = `<div class="empty-state">No spins yet.</div>`;
      } else {
        grid.innerHTML = profile.spinHistory
          .map((h) => {
            const dtStr = new Date(h.timestamp).toLocaleString();
            return `<div class="list-row">
              <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <span class="rarity-badge rarity-${h.rarity}">${escapeHtml(h.rarity)}</span>
                <strong>${escapeHtml(h.itemName)}</strong>
                ${h.duplicateRefund > 0 ? `<span class="badge host coin-inline"><img class="coin-icon coin-icon-sm" src="assets/branding/CARTEL_COIN.png" alt="">+${h.duplicateRefund}</span>` : `<span class="badge online">UNLOCKED</span>`}
              </div>
              <span style="font-size:11px; color:var(--text-muted);">${escapeHtml(dtStr)}</span>
            </div>`;
          })
          .join('');
      }
      return;
    }

    grid.style.display = '';
    grid.style.flexDirection = '';

    let items: StoreItem[] = [];
    if (this.activeStoreTab === 'all') {
      items = STORE_CATALOG;
    } else if (this.activeStoreTab === 'shotgun_skins') {
      items = STORE_CATALOG.filter((i) => i.category === 'weapon_skin' && i.weaponId === 'shotgun');
    } else if (this.activeStoreTab === 'ar_skins') {
      items = STORE_CATALOG.filter((i) => i.category === 'weapon_skin' && i.weaponId === 'ar');
    } else if (this.activeStoreTab === 'smg_skins') {
      items = STORE_CATALOG.filter((i) => i.category === 'weapon_skin' && i.weaponId === 'smg');
    } else if (this.activeStoreTab === 'sniper_skins') {
      items = STORE_CATALOG.filter((i) => i.category === 'weapon_skin' && i.weaponId === 'sniper');
    } else if (this.activeStoreTab === 'character_cosmetics') {
      items = STORE_CATALOG.filter(
        (i) => i.category === 'character_skin' || i.category === 'avatar' || i.category === 'accessory'
      );
    } else {
      items = STORE_CATALOG.filter((i) => i.category === 'map_theme');
    }

    // Sort owned items first so players immediately see their collection
    const sorted = [...items].sort((a, b) => {
      const ao = profile.ownedItems.includes(a.id) ? 0 : 1;
      const bo = profile.ownedItems.includes(b.id) ? 0 : 1;
      return ao - bo;
    });

    grid.innerHTML = sorted
      .map((item) => {
        const owned = profile.ownedItems.includes(item.id);
        const equipped =
          (item.category === 'weapon_skin' &&
            item.weaponId &&
            profile.equippedWeaponSkins[item.weaponId] === item.id) ||
          profile.equippedCharacterSkin === item.id ||
          profile.equippedAccessory === item.id ||
          profile.equippedMapTheme === item.id ||
          (item.category === 'avatar' && profile.avatar === item.avatarGlyph);

        const statusBadge = equipped
          ? `<span class="badge online">EQUIPPED</span>`
          : owned
          ? `<span class="badge ready">OWNED</span>`
          : `<span class="badge">SPIN</span>`;

        const btnLabel = equipped ? 'EQUIPPED' : owned ? 'EQUIP' : 'LOCKED';
        const glyph = item.avatarGlyph ?? (item.weaponId ? this.weaponShortBadge(item.weaponId) : '');
        return `<div class="item-card" style="${equipped ? 'border-color:var(--accent-purple-hi);' : ''}">
          <div>
            <div class="item-swatch" style="background:${item.previewCss ?? item.previewColor};">${escapeHtml(glyph)}</div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-top:8px;">
              <span class="rarity-badge rarity-${item.rarity}">${escapeHtml(item.rarity)}</span>
              ${statusBadge}
            </div>
            <div style="font-size:14px; font-weight:700; margin-top:6px;">${escapeHtml(item.name)}</div>
            <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">${escapeHtml(item.compatibility)}</div>
          </div>
          <button class="${equipped ? 'btn-secondary' : owned ? 'btn-primary' : 'btn-secondary'} btn-mini" data-store-id="${item.id}" ${equipped || !owned ? 'disabled' : ''} type="button">${btnLabel}</button>
        </div>`;
      })
      .join('');

    grid.querySelectorAll<HTMLButtonElement>('[data-store-id]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = STORE_CATALOG.find((x) => x.id === b.dataset.storeId);
        if (!item || !profile.ownedItems.includes(item.id)) return;
        this.handlers?.onEquipItem(item);
      });
    });
  }

  private renderLeaderboard(profile: PlayerProfile): void {
    const el = document.getElementById('leaderboard-list')!;
    const localRow: LeaderboardRow = {
      uid: profile.uid,
      playerId: profile.playerId,
      username: profile.callsign,
      level: profile.level,
      wins: profile.careerWins,
      kills: profile.careerKills,
      deaths: Math.max(1, profile.careerDeaths),
      isLocal: true,
    };

    const byId = new Map<string, LeaderboardRow>();
    if (this.activeLbTab === 'friends') {
      byId.set(localRow.playerId, localRow);
      for (const f of profile.friends) {
        byId.set(f.playerId, {
          playerId: f.playerId,
          username: f.username,
          level: f.level,
          wins: f.wins,
          kills: f.kills,
          deaths: Math.max(1, f.losses ?? 1),
          isLocal: false,
        });
      }
    } else {
      for (const r of this.cloudLeaderboard) {
        byId.set(r.playerId, { ...r, isLocal: r.playerId === profile.playerId });
      }
      byId.set(localRow.playerId, localRow);
    }

    const rows = Array.from(byId.values()).sort((a, b) => b.wins - a.wins || b.kills - a.kills);
    el.innerHTML = rows
      .map((r, i) => {
        const kd = (r.kills / Math.max(1, r.deaths)).toFixed(2);
        return `<div class="list-row${r.isLocal ? ' me' : ''}">
          <div><strong>#${i + 1} ${escapeHtml(r.username)}</strong> ${r.isLocal ? '<span class="badge host">YOU</span>' : ''} <span style="font-size:11px; color:var(--text-muted);">${escapeHtml(r.playerId)}</span></div>
          <div style="display:flex; gap:16px; font-size:12px;">
            <span>LVL <strong>${r.level}</strong></span>
            <span>WINS <strong>${r.wins}</strong></span>
            <span>KILLS <strong>${r.kills}</strong></span>
            <span>K/D <strong>${kd}</strong></span>
          </div>
        </div>`;
      })
      .join('');
  }

  private renderProfile(profile: PlayerProfile): void {
    (document.getElementById('profile-input-name') as HTMLInputElement).value = profile.callsign;
    (document.getElementById('profile-id-readonly') as HTMLInputElement).value = profile.playerId;
    const needed = xpNeededForLevel(profile.level);
    document.getElementById('profile-xp-label')!.textContent = `LEVEL ${profile.level} — ${profile.xp} / ${needed} XP`;
    document.getElementById('profile-xp-bar')!.style.width = `${Math.min(100, Math.round((profile.xp / needed) * 100))}%`;
    document.getElementById('pstat-wins')!.textContent = String(profile.careerWins);
    document.getElementById('pstat-losses')!.textContent = String(profile.careerLosses);
    document.getElementById('pstat-matches')!.textContent = String(profile.matchesPlayed);
    document.getElementById('pstat-kills')!.textContent = String(profile.careerKills);
    document.getElementById('pstat-kd')!.textContent = (profile.careerKills / Math.max(1, profile.careerDeaths)).toFixed(2);
    document.getElementById('pstat-coins')!.textContent = String(profile.coins);
    document.getElementById('pstat-favmap')!.textContent = (MAP_SPECS[profile.favoriteMap]?.name ?? 'Modern City').toUpperCase();
    document.getElementById('pstat-char')!.textContent = getCharacterSpec(profile.characterId).name.toUpperCase();

    const histEl = document.getElementById('match-history-list')!;
    if (profile.matchHistory.length === 0) {
      histEl.innerHTML = `<div class="empty-state">No completed matches yet. Play a TDM match to record your match history.</div>`;
    } else {
      histEl.innerHTML = profile.matchHistory
        .map(
          (m) => `<div class="list-row">
            <div>
              <span class="badge ${m.outcome === 'victory' ? 'online' : 'offline'}">${m.outcome.toUpperCase()}</span>
              <strong style="margin-left:8px;">${escapeHtml(MAP_SPECS[m.mapId]?.name ?? m.mapId)}</strong> (${m.config})
            </div>
            <div style="font-size:12px; color:var(--text-muted);">
              Score ${m.scoreA}–${m.scoreB} • ${m.kills}K / ${m.deaths}D${m.assists ? ` / ${m.assists}A` : ''} • ${escapeHtml(m.date)}
            </div>
          </div>`
        )
        .join('');
    }
  }

  private renderKeyBindings(profile: PlayerProfile): void {
    const grid = document.getElementById('keybinds-grid')!;
    const labels: [keyof KeyBindings, string][] = [
      ['forward', 'MOVE FORWARD'],
      ['backward', 'MOVE BACK'],
      ['left', 'STRAFE LEFT'],
      ['right', 'STRAFE RIGHT'],
      ['jump', 'JUMP'],
      ['sprint', 'SPRINT'],
      ['crouch', 'CROUCH / SLIDE'],
      ['reload', 'RELOAD'],
      ['scoreboard', 'SCOREBOARD'],
    ];
    grid.innerHTML = labels
      .map(([action, label]) => {
        const waiting = this.rebindingAction === action;
        return `<div class="list-row" style="padding:7px 10px;">
          <span style="font-size:11px; color:var(--text-muted);">${label}</span>
          <button class="btn-mini" data-rebind="${action}" type="button">${waiting ? 'PRESS KEY...' : escapeHtml(profile.settings.keyBindings[action])}</button>
        </div>`;
      })
      .join('');
    grid.querySelectorAll<HTMLButtonElement>('[data-rebind]').forEach((b) => {
      b.addEventListener('click', () => {
        this.rebindingAction = b.dataset.rebind as keyof KeyBindings;
        this.renderKeyBindings(profile);
      });
    });
  }

  public renderLobby(room: RoomState, localId: string, isHost: boolean): void {
    this.currentRoom = room;
    const spec = TDM_CONFIGS[room.config];
    const connected = room.players.filter((p) => p.connected);
    const teamA = connected.filter((p) => p.team === 'alpha');
    const teamB = connected.filter((p) => p.team === 'bravo');
    const maxTotal = spec.maxTeamA + spec.maxTeamB;

    document.getElementById('lobby-room-type')!.textContent = room.isPublic ? 'PUBLIC TDM MATCHMAKING' : 'PRIVATE TDM ROOM';
    document.getElementById('lobby-room-name')!.textContent = room.roomName;
    document.getElementById('lobby-config-badge')!.textContent = `${MAP_SPECS[room.mapId].name.toUpperCase()} • TDM ${room.config} • FIRST TO ${spec.targetScore}`;
    document.getElementById('lobby-room-code')!.textContent = room.roomCode;
    document.getElementById('lobby-pass-badge')!.style.display = room.hasPassword ? 'inline-block' : 'none';
    document.getElementById('lobby-player-count')!.textContent = `${connected.length} / ${maxTotal} REAL PLAYERS`;
    document.getElementById('lobby-count-a')!.textContent = `${teamA.length} / ${spec.maxTeamA}`;
    document.getElementById('lobby-count-b')!.textContent = `${teamB.length} / ${spec.maxTeamB}`;

    const ready = teamA.length >= 1 && teamB.length >= 1;
    const statusBar = document.getElementById('lobby-status-bar')!;
    statusBar.classList.toggle('ready', ready);
    document.getElementById('lobby-status-text')!.textContent = ready
      ? isHost
        ? 'TEAMS READY — CLICK START MATCH TO DEPLOY'
        : 'TEAMS READY — WAITING FOR HOST TO START'
      : 'WAITING FOR REAL PLAYERS ON BOTH TEAM A & TEAM B';

    const hostControls = document.getElementById('lobby-host-controls')!;
    hostControls.style.display = isHost ? 'grid' : 'none';
    if (isHost) {
      this.renderConfigPills('lobby-config-selector', TDM_CONFIG_ORDER, room.config, (c) => {
        this.handlers?.onLobbyConfigChange(c, room.mapId);
      });
      const mapEl = document.getElementById('lobby-map-selector')!;
      mapEl.innerHTML = MAP_ORDER.map(
        (m) => `<button class="mode-btn${m === room.mapId ? ' selected' : ''}" data-lmap="${m}" type="button">${escapeHtml(MAP_SPECS[m].name)}</button>`
      ).join('');
      mapEl.querySelectorAll<HTMLButtonElement>('[data-lmap]').forEach((b) => {
        b.addEventListener('click', () => this.handlers?.onLobbyConfigChange(room.config, b.dataset.lmap as MapId));
      });
    }

    const me = room.players.find((p) => p.id === localId);
    const btnReady = document.getElementById('btn-lobby-ready') as HTMLButtonElement;
    btnReady.textContent = me?.ready ? 'UNREADY' : 'READY UP';

    const btnStart = document.getElementById('btn-lobby-start') as HTMLButtonElement;
    btnStart.disabled = !(isHost && ready);
    btnStart.textContent = isHost ? (ready ? 'START MATCH' : 'WAITING FOR PLAYERS...') : 'HOST STARTS MATCH';

    const renderTeam = (elId: string, list: typeof teamA, maxSlots: number, swapTo: TeamId, targetFull: boolean) => {
      const container = document.getElementById(elId)!;
      const rows: string[] = [];
      for (const p of list) {
        const isMe = p.id === localId;
        const charSpec = getCharacterSpec(p.characterId);
        const swapBtn = isHost
          ? `<button class="btn-mini" data-swap-id="${escapeHtml(p.id)}" data-swap-team="${swapTo}" ${targetFull ? 'disabled' : ''} type="button">→ ${swapTo === 'bravo' ? 'TEAM B' : 'TEAM A'}</button>`
          : '';
        rows.push(`<div class="player-slot${isMe ? ' me' : ''}">
          <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
            <strong>${escapeHtml(p.name)}</strong>
            <span class="badge">${escapeHtml(charSpec.callsign)}</span>
            ${p.isHost ? '<span class="badge host">HOST</span>' : ''}
            ${p.ready ? '<span class="badge ready">READY</span>' : ''}
          </div>
          ${swapBtn}
        </div>`);
      }
      for (let i = list.length; i < maxSlots; i++) {
        rows.push(`<div class="player-slot empty">OPEN SLOT — WAITING FOR REAL PLAYER</div>`);
      }
      container.innerHTML = rows.join('');
      container.querySelectorAll<HTMLButtonElement>('[data-swap-id]').forEach((b) => {
        b.addEventListener('click', () => this.handlers?.onAssignTeam(b.dataset.swapId!, b.dataset.swapTeam as TeamId));
      });
    };

    renderTeam('lobby-team-a-list', teamA, spec.maxTeamA, 'bravo', teamB.length >= spec.maxTeamB);
    renderTeam('lobby-team-b-list', teamB, spec.maxTeamB, 'alpha', teamA.length >= spec.maxTeamA);
  }

  public setConnectionStatus(status: 'connected' | 'reconnecting' | 'disconnected', detail?: string): void {
    if (status === 'connected') {
      this.netStatusBanner.classList.remove('show', 'error');
    } else if (status === 'reconnecting') {
      this.netStatusBanner.textContent = detail || 'RECONNECTING TO HOST...';
      this.netStatusBanner.classList.add('show');
      this.netStatusBanner.classList.remove('error');
    } else {
      this.netStatusBanner.textContent = detail || 'CONNECTION LOST';
      this.netStatusBanner.classList.add('show', 'error');
    }
  }

  public setHudMatchMeta(team: TeamId, source: MatchSource, roomCode: string): void {
    this.hudTeamBadge.textContent = team === 'alpha' ? 'TEAM A' : 'TEAM B';
    this.hudTeamBadge.className = team === 'alpha' ? 'team-a' : 'team-b';
    this.hudRoomPill.textContent =
      source === 'bots' ? 'VS BOTS' : source === 'offline' ? 'OFFLINE TDM' : `ROOM: ${roomCode}`;
  }

  public flashHitmarker(headshot: boolean, killed: boolean): void {
    this.hitTimer = killed ? 0.24 : 0.14;
    this.hitmarker.style.color = killed || headshot ? '#38bdf8' : '#ffffff';
    this.hitmarker.classList.add('show');
  }

  public showElimination(victim: string, headshot: boolean, streak: number): void {
    this.elimTimer = 1.6;
    const bonus = streak >= 3 ? ` // ${streak}x STREAK` : '';
    this.elimBanner.textContent = `${headshot ? 'HEADSHOT ' : ''}ELIMINATED ${victim}${bonus}`;
    this.elimBanner.classList.add('show');
  }

  public flashDamage(): void {
    this.damageFlash = 0.42;
  }

  public addKillFeed(entry: Omit<KillFeedEntry, 'ttl'>): void {
    this.killFeed.unshift({ ...entry, ttl: 5.0 });
    if (this.killFeed.length > 5) this.killFeed.pop();
    this.renderKillFeed();
  }

  public clearKillFeed(): void {
    this.killFeed = [];
    this.hudKillfeed.innerHTML = '';
  }

  private renderKillFeed(): void {
    this.hudKillfeed.innerHTML = this.killFeed
      .map((k) => {
        const kCls = k.killerTeam === 'alpha' ? 'killer-a' : 'killer-b';
        const vCls = k.victimTeam === 'alpha' ? 'killer-a' : 'killer-b';
        return `<div class="killfeed-item"><span class="${kCls}">${escapeHtml(k.killer)}</span><span class="weap">[${escapeHtml(k.weapon)}]</span><span class="${vCls}">${escapeHtml(k.victim)}</span>${k.headshot ? '<span class="hs">HS</span>' : ''}</div>`;
      })
      .join('');
  }

  public updateHud(
    dt: number,
    opts: {
      hp: number;
      stance: string;
      slideCooldown: number;
      slideCooldownMax: number;
      weapon: WeaponConfig;
      ammo: number;
      reloading: boolean;
      reloadProgress: number;
      heat: number;
      spreadPx: number;
      scoped: boolean;
      slowmoActive: boolean;
      pointerLocked: boolean;
      mobileActive: boolean;
      respawnTimer: number;
      timeRemaining: number;
      overtime: boolean;
      targetScore: number;
      mapName: string;
      stats: MatchStats;
    }
  ): void {
    this.hudHp.textContent = String(Math.max(0, Math.ceil(opts.hp)));
    this.hudHpBar.style.width = `${Math.max(0, Math.min(100, opts.hp))}%`;
    this.hudStance.textContent = opts.stance;

    if (this.hudSlideRow && this.hudSlideText && this.hudSlideFill) {
      const cd = Math.max(0, opts.slideCooldown);
      const ready = cd <= 0.01;
      const pct = ready ? 100 : Math.max(0, Math.min(100, (1 - cd / Math.max(0.1, opts.slideCooldownMax)) * 100));
      this.hudSlideRow.classList.toggle('ready', ready);
      this.hudSlideText.textContent = ready
        ? opts.mobileActive
          ? 'SLIDE READY'
          : 'SHIFT SLIDE READY'
        : `SLIDE ${cd.toFixed(1)}s`;
      this.hudSlideFill.style.width = `${pct.toFixed(1)}%`;
    }
    if (this.mbtnSprint) {
      const cd = Math.max(0, opts.slideCooldown);
      this.mbtnSprint.textContent = cd <= 0.01 ? 'SLIDE' : `RUN ${Math.ceil(cd)}`;
    }

    this.hudWeaponName.textContent = opts.weapon.name;
    this.hudAmmo.textContent = opts.reloading ? 'RLD' : String(opts.ammo);
    this.hudAmmo.classList.toggle('low', !opts.reloading && opts.ammo <= Math.ceil(opts.weapon.magSize * 0.25));
    this.hudAmmoMax.textContent = `/ ${opts.weapon.magSize}`;

    this.slotChips.forEach((chip, i) => chip.classList.toggle('active', i === opts.weapon.slot));

    this.hudAlphaScore.textContent = String(opts.stats.alphaScore);
    this.hudBravoScore.textContent = String(opts.stats.bravoScore);
    this.hudStreak.textContent = String(opts.stats.noHitStreak);

    const mins = Math.floor(Math.max(0, opts.timeRemaining) / 60);
    const secs = Math.floor(Math.max(0, opts.timeRemaining) % 60);
    this.hudTimer.textContent = `${opts.overtime ? 'OT ' : ''}${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    this.hudMapLabel.textContent = opts.overtime
      ? 'OVERTIME • NEXT KILL'
      : `${opts.mapName.toUpperCase()} • TO ${opts.targetScore}`;

    const ringFill = opts.reloading ? opts.reloadProgress : opts.heat;
    const offset = RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, ringFill)));
    this.crosshairRing.setAttribute('stroke-dashoffset', offset.toFixed(2));
    this.crosshairRing.setAttribute('stroke', opts.reloading ? '#38bdf8' : opts.heat > 0.72 ? '#ef4444' : '#60a5fa');

    const g = Math.max(4, Math.min(15, opts.spreadPx));
    this.chT.setAttribute('y1', String(32 - g - 7));
    this.chT.setAttribute('y2', String(32 - g));
    this.chB.setAttribute('y1', String(32 + g));
    this.chB.setAttribute('y2', String(32 + g + 7));
    this.chL.setAttribute('x1', String(32 - g - 7));
    this.chL.setAttribute('x2', String(32 - g));
    this.chR.setAttribute('x1', String(32 + g));
    this.chR.setAttribute('x2', String(32 + g + 7));

    this.crosshairWrap.style.opacity = opts.scoped ? '0' : '1';
    this.scopeOverlay.classList.toggle('active', opts.scoped);
    this.lockPrompt.classList.toggle('show', !opts.pointerLocked && !opts.mobileActive && opts.respawnTimer <= 0);

    if (opts.respawnTimer > 0) {
      this.respawnBanner.classList.add('show');
      this.respawnSec.textContent = String(Math.ceil(opts.respawnTimer));
    } else {
      this.respawnBanner.classList.remove('show');
    }

    if (this.hitTimer > 0) {
      this.hitTimer -= dt;
      if (this.hitTimer <= 0) this.hitmarker.classList.remove('show');
    }
    if (this.elimTimer > 0) {
      this.elimTimer -= dt;
      if (this.elimTimer <= 0) this.elimBanner.classList.remove('show');
    }
    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 1.4);
      this.damageVignette.style.boxShadow = `inset 0 0 95px rgba(239, 68, 68, ${(this.damageFlash * 1.1).toFixed(2)})`;
    }
    this.slowmoVignette.style.boxShadow = opts.slowmoActive
      ? 'inset 0 0 110px rgba(59, 130, 246, 0.45)'
      : 'inset 0 0 110px rgba(59, 130, 246, 0)';

    if (this.killFeed.length > 0) {
      let dirty = false;
      for (let i = this.killFeed.length - 1; i >= 0; i--) {
        this.killFeed[i].ttl -= dt;
        if (this.killFeed[i].ttl <= 0) {
          this.killFeed.splice(i, 1);
          dirty = true;
        }
      }
      if (dirty) this.renderKillFeed();
    }
  }

  public updateScoreboard(visible: boolean, room: RoomState | null, localId: string): void {
    this.scoreboardOverlay.classList.toggle('show', visible && Boolean(room));
    if (!visible || !room) return;
    this.sbScoreA.textContent = String(room.scoreA);
    this.sbScoreB.textContent = String(room.scoreB);

    const renderSide = (team: TeamId, el: HTMLElement) => {
      const list = room.players.filter((p) => p.connected && p.team === team).sort((a, b) => b.kills - a.kills);
      el.innerHTML = list
        .map(
          (p) =>
            `<div class="sb-row${p.id === localId ? ' me' : ''}"><span>${escapeHtml(p.name)}${p.id === localId ? ' (YOU)' : ''}</span><span>${p.kills}</span><span>${p.deaths}</span><span>${p.isBot ? 'BOT' : p.isHost ? 'HOST' : `${p.ping}ms`}</span></div>`
        )
        .join('');
    };
    renderSide('alpha', this.sbRowsA);
    renderSide('bravo', this.sbRowsB);
  }

  public showResults(
    outcome: MatchOutcome,
    scoreA: number,
    scoreB: number,
    stats: MatchStats,
    xpEarned: number,
    coinsEarned: number,
    source: MatchSource,
    isHost: boolean
  ): void {
    const heading = document.getElementById('res-heading')!;
    if (outcome === 'victory') heading.innerHTML = 'MATCH <span>VICTORY</span>';
    else if (outcome === 'defeat') heading.innerHTML = 'MATCH <span>DEFEAT</span>';
    else heading.innerHTML = 'MATCH <span>TIE</span>';

    document.getElementById('res-score-a')!.textContent = String(scoreA);
    document.getElementById('res-score-b')!.textContent = String(scoreB);
    document.getElementById('res-kills')!.textContent = String(stats.kills);
    document.getElementById('res-deaths')!.textContent = String(stats.deaths);
    document.getElementById('res-hs')!.textContent = String(stats.headshots);
    const acc = stats.shotsFired > 0 ? Math.round((stats.shotsHit / stats.shotsFired) * 100) : 0;
    document.getElementById('res-acc')!.textContent = `${acc}%`;
    document.getElementById('res-xp')!.textContent = `+${xpEarned}`;
    document.getElementById('res-coins')!.textContent = `+${coinsEarned}`;

    const btnAgain = document.getElementById('btn-return-lobby') as HTMLButtonElement;
    if (source === 'bots' || source === 'offline') {
      btnAgain.disabled = false;
      btnAgain.textContent = 'REMATCH';
    } else {
      btnAgain.disabled = !isHost;
      btnAgain.textContent = isHost ? 'RETURN TO LOBBY' : 'WAITING FOR HOST...';
    }
  }

  private openDialog(
    title: string,
    bodyHtml: string,
    actions: { label: string; primary: boolean; onClick: () => void }[]
  ): void {
    document.getElementById('dialog-title')!.textContent = title;
    document.getElementById('dialog-body')!.innerHTML = bodyHtml;
    const actEl = document.getElementById('dialog-actions')!;
    actEl.innerHTML = '';
    for (const a of actions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = a.primary ? 'btn-primary' : 'btn-secondary';
      b.textContent = a.label;
      b.addEventListener('click', a.onClick);
      actEl.appendChild(b);
    }
    this.dialogModal.classList.add('active');
  }

  private closeDialog(): void {
    this.dialogModal.classList.remove('active');
  }
}

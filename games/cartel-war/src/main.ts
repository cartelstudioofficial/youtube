import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import {
  TDM_CONFIGS,
  type BotMatchOptions,
  type CharacterId,
  type MapId,
  type MatchOutcome,
  type MatchSource,
  type MatchStats,
  type OfflineMatchOptions,
  type OnlinePlayerPresence,
  type PlayerProfile,
  type RoomState,
  type ScreenState,
  type StanceType,
  type TdmConfigId,
  type TeamId,
  type WeaponId,
} from './types';
import {
  addXpAndCoins,
  DEFAULT_PROFILE,
  ensureDailyMissionsFresh,
  loadProfile,
  registerAutoSave,
  saveProfile,
  updateDailyMissions,
  updateFavoriteMap,
} from './platform';
import {
  getCharacterForWeapon,
  getCharacterSpec,
  MAP_SPECS,
  rollSpinReward,
  SPIN_DUPLICATE_REFUND,
  SPIN_PRICE,
  STORE_CATALOG,
} from './storeData';
import { SoundManager } from './audio';
import { getWeaponConfig, WEAPON_LIST, ViewmodelSystem, type WeaponRuntimeState } from './weapons';
import { WeaponCardPreviewer } from './weaponSkins';
import { MapManager, type MapRuntimeData } from './map';
import { RemotePlayerManager, type ThirdPersonPoseMode, type ThirdPersonWeaponRig } from './remotePlayers';
import { NetworkManager } from './network';
import { BotManager } from './bots';
import { CrossPlatformInputManager } from './gamepad';
import { HudController, type SpinExecutionResult } from './hud';
import { FirebaseService } from './firebase';
import { PhysicsWorld } from './physics';

interface TracerBeam {
  mesh: THREE.Mesh;
  ttl: number;
  maxTtl: number;
}

interface ImpactSpark {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  ttl: number;
}

interface DustPuff {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  ttl: number;
  maxTtl: number;
}

const EYE_STAND = 1.68;
const EYE_CROUCH = 0.94;
const PLAYER_RADIUS = 0.42;
const GRAVITY = 23.0;
const JUMP_SPEED = 7.6;
const SLIDE_DURATION = 0.62;
const SLIDE_COOLDOWN_SEC = 5.0;
const FIXED_DT = 1 / 60;

function cloneDeep<T>(value: T): T {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Smart TVs and low-memory set-top browsers get the lighter render path. */
function detectLowPowerDevice(): boolean {
  try {
    const ua = navigator.userAgent || '';
    if (/SmartTV|SMART-TV|Tizen|Web0S|webOS|NetCast|Android TV|GoogleTV|Google TV|BRAVIA|Coolita|Coocaa|AFT[A-Z0-9]|HbbTV|TV Browser|Large Screen|Smart-TV|Hisense|MiTV/i.test(ua)) {
      return true;
    }
    const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
    if (typeof mem === 'number' && mem > 0 && mem <= 2) return true;
    const cores = navigator.hardwareConcurrency || 0;
    if (cores > 0 && cores <= 2 && window.innerWidth >= 1200) return true;
  } catch {
    /* ignore */
  }
  return false;
}

function reportStartupFailure(message: string): void {
  try {
    (window as unknown as { __cwBootFatal?: (msg: string) => void }).__cwBootFatal?.(message);
  } catch {
    /* ignore */
  }
  try {
    if (window.parent !== window) {
      window.parent.postMessage(
        { type: 'cp:event', source: 'cartel-game', eventType: 'panic', payload: { message } },
        '*',
      );
    }
  } catch {
    /* ignore */
  }
}

async function bootstrap(): Promise<void> {
  const lowPower = detectLowPowerDevice();
  (window as unknown as { __cwLowPower?: boolean }).__cwLowPower = lowPower;
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', {
      antialias: !lowPower,
      alpha: false,
      depth: true,
      stencil: true,
      powerPreference: lowPower ? 'default' : 'high-performance',
    }) as WebGL2RenderingContext | null;
  } catch {
    gl = null;
  }
  if (!gl) {
    reportStartupFailure(
      'This TV or browser does not support WebGL 2 3D graphics, so CARTEL WAR cannot run here. Enable hardware acceleration or open the site in Chrome, Edge or Firefox on a device with WebGL 2.',
    );
    return;
  }
  const renderer = new THREE.WebGLRenderer({
    canvas,
    context: gl,
    antialias: !lowPower,
    powerPreference: lowPower ? 'default' : 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1 : 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = !lowPower;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(80, window.innerWidth / window.innerHeight, 0.08, 210);
  scene.add(camera);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.floor(window.innerWidth * 0.5), Math.floor(window.innerHeight * 0.5)),
    0.06,
    0.22,
    0.96
  );
  bloomPass.enabled = false;
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());

  const onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    if (screen === 'playing') {
      hud.setMobileControlsVisible(crossInput.shouldShowMobileControls(profile.settings.mobileControlsMode));
    }
  };
  window.addEventListener('resize', onResize);

  // Core Systems
  const gltfLoader = new GLTFLoader();
  const sound = new SoundManager();
  const hud = new HudController();
  const viewmodel = new ViewmodelSystem(camera);
  const mapManager = new MapManager(scene);
  const physics = new PhysicsWorld();

  let profile: PlayerProfile = cloneDeep(DEFAULT_PROFILE);
  hud.syncProfile(profile);

  // Rapier (physics WASM) loads in the background; menus and online play do not wait for it.
  void physics.init();
  // Preload map assets, weapons and characters. TVs/low-memory devices load
  // them one group at a time to keep peak memory low and avoid crashes.
  const remotePlayers = new RemotePlayerManager(scene, []);
  if (lowPower) {
    await mapManager.preload(gltfLoader);
    await viewmodel.loadModels(gltfLoader);
    await remotePlayers.loadTemplates(gltfLoader);
  } else {
    await Promise.all([
      mapManager.preload(gltfLoader),
      viewmodel.loadModels(gltfLoader),
      remotePlayers.loadTemplates(gltfLoader),
    ]);
  }

  let mapData: MapRuntimeData = mapManager.loadMap('modern_city');
  remotePlayers.setColliders(mapData.colliders);
  remotePlayers.setSurfaceHeightFn(mapData.getTerrainHeight);
  physics.rebuildWorld(mapData.colliders, mapData.ramps, mapData.getTerrainHeight, mapData.arenaLimit);

  const weaponPreviewer = new WeaponCardPreviewer();
  weaponPreviewer.setTemplates(remotePlayers.getWeaponTemplates());

  // 3D Human Operator Hero Staging for Login & Main Lobby (bigger, commanding proportions)
  const operatorPreviewRoot = new THREE.Group();
  operatorPreviewRoot.position.set(1.05, 0, 29.8);
  operatorPreviewRoot.scale.setScalar(1.22);
  operatorPreviewRoot.rotation.y = -0.28;
  scene.add(operatorPreviewRoot);

  // Subtle tactical staging pedestal ring on the ground under the operator
  const padGeo = new THREE.CylinderGeometry(1.1, 1.22, 0.06, 32);
  const padMat = new THREE.MeshStandardMaterial({ color: 0x1c222d, roughness: 0.5, metalness: 0.55 });
  const stagingPad = new THREE.Mesh(padGeo, padMat);
  stagingPad.position.set(1.05, 0.03, 29.8);
  stagingPad.receiveShadow = true;
  scene.add(stagingPad);

  // Subtle floating environmental dust motes in the animated lobby background (1 draw call)
  const moteCount = 64;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = 1.05 + (Math.random() - 0.5) * 9.0;
    motePos[i * 3 + 1] = 0.3 + Math.random() * 3.4;
    motePos[i * 3 + 2] = 29.8 + (Math.random() - 0.5) * 8.0;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: 0xdbeafe,
    size: 0.045,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const lobbyMotes = new THREE.Points(moteGeo, moteMat);
  scene.add(lobbyMotes);

  // 3-point hero lighting (warm key + cool rim + soft fill) for crisp facial, vest & weapon detail
  const previewKeyLight = new THREE.PointLight(0xfff4e6, 5.8, 11);
  previewKeyLight.position.set(0.15, 2.45, 31.85);
  scene.add(previewKeyLight);

  const previewRimLight = new THREE.PointLight(0x60a5fa, 4.2, 10);
  previewRimLight.position.set(2.35, 2.35, 28.2);
  scene.add(previewRimLight);

  const previewFillLight = new THREE.PointLight(0xdbeafe, 2.6, 9);
  previewFillLight.position.set(-0.7, 1.45, 31.4);
  scene.add(previewFillLight);

  let previewModel: THREE.Group | null = null;
  let previewMixer: THREE.AnimationMixer | null = null;
  let previewActions = new Map<string, THREE.AnimationAction>();
  let previewWeaponRig: ThirdPersonWeaponRig | null = null;
  let previewCurrentAnim = 'Idle';

  const setPreviewAnim = (clipName: string) => {
    const next = previewActions.get(clipName) ?? previewActions.get('Idle');
    if (!next) return;
    if (previewCurrentAnim === clipName && next.isRunning()) return;
    const prev = previewActions.get(previewCurrentAnim);
    next.reset().setEffectiveWeight(1).play();
    if (prev && prev !== next) {
      prev.crossFadeTo(next, 0.2, true);
    }
    previewCurrentAnim = clipName;
  };

  const mapClipToPoseMode = (clipName: string): ThirdPersonPoseMode => {
    switch (clipName) {
      case 'Walk':
        return 'walk';
      case 'Run':
        return 'run';
      case 'Sprint':
        return 'sprint';
      case 'Aim':
        return 'aim';
      case 'Crouch':
        return 'crouch';
      case 'Slide':
        return 'slide';
      case 'Jump':
        return 'jump';
      case 'Reload':
        return 'reload';
      case 'Victory':
        return 'victory';
      default:
        return 'idle';
    }
  };

  const rebuildOperatorPreview = (charId: CharacterId) => {
    if (previewMixer) {
      previewMixer.stopAllAction();
      previewMixer = null;
    }
    while (operatorPreviewRoot.children.length > 0) {
      operatorPreviewRoot.remove(operatorPreviewRoot.children[0]);
    }
    const rig = remotePlayers.cloneCharacterRig(charId, profile.primaryWeapon);
    previewModel = rig.model;
    previewMixer = rig.mixer;
    previewActions = rig.actions;
    previewWeaponRig = rig.weaponRig;
    previewCurrentAnim = '';

    previewWeaponRig.applyAllWeaponSkins(profile.equippedWeaponSkins);

    const cSkin = STORE_CATALOG.find((i) => i.id === profile.equippedCharacterSkin);
    if (cSkin && cSkin.id !== 'cskin_shadow' && cSkin.accentHex) {
      previewModel.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const nextMats = mats.map((m) => {
            const sm = m as THREE.MeshStandardMaterial;
            if (sm && sm.name.includes('Armor_Vest')) {
              const cloned = sm.clone();
              cloned.color.setHex(cSkin.accentHex!);
              return cloned;
            }
            return m;
          });
          mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
        }
      });
    }
    operatorPreviewRoot.add(previewModel);
    setPreviewAnim('Idle');
    previewMixer.update(0.016);
    previewWeaponRig.applyPosture(0.016, 'idle', 0, 0);
  };
  rebuildOperatorPreview(getCharacterForWeapon(profile.primaryWeapon));

  const applyEquippedCosmetics = () => {
    profile.characterId = getCharacterForWeapon(profile.primaryWeapon);
    profile.equippedWeaponSkin = profile.equippedWeaponSkins[profile.primaryWeapon];
    viewmodel.applyAllWeaponSkins(profile.equippedWeaponSkins);
    mapManager.setMapTheme(profile.equippedMapTheme);
    rebuildOperatorPreview(profile.characterId);
  };

  const applyGraphicsSettings = () => {
    const lp = Boolean((window as unknown as { __cwLowPower?: boolean }).__cwLowPower);
    const q = lp ? 'low' : profile.settings.graphics;
    const dprCap = q === 'low' ? 1 : q === 'medium' ? 1.25 : 1.5;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.shadowMap.enabled = !lp;
    camera.far = q === 'low' ? 145 : q === 'medium' ? 185 : 230;
    camera.updateProjectionMatrix();
    mapManager.setShadowQuality(q, !lp && profile.settings.shadowsEnabled);
    bloomPass.enabled = !lp && profile.settings.bloomEnabled && q === 'high';
  };
  applyGraphicsSettings();

  // Live Online Players aggregation (Cloud RTDB + Local BroadcastChannel peers — never bots)
  let cloudPresenceList: OnlinePlayerPresence[] = [];
  const refreshCombinedOnlinePlayers = () => {
    const byId = new Map<string, OnlinePlayerPresence>();
    for (const p of cloudPresenceList) {
      if (p.playerId === profile.playerId) continue;
      byId.set(p.playerId, p);
    }
    for (const peer of net.getOnlinePeers()) {
      if (peer.playerId === profile.playerId) continue;
      if (!byId.has(peer.playerId)) {
        byId.set(peer.playerId, {
          uid: peer.uid ?? peer.playerId,
          playerId: peer.playerId,
          username: peer.username,
          avatar: peer.avatar,
          level: peer.level,
          characterId: peer.characterId ?? 'char_vanguard',
          online: true,
          activity: peer.activity ?? 'In Lobby',
          lastSeen: Date.now(),
        });
      }
    }
    if (profile.authMode !== 'none' && profile.settings.showOnlineStatus) {
      byId.set(profile.playerId, {
        uid: profile.uid || profile.playerId,
        playerId: profile.playerId,
        username: profile.callsign,
        avatar: profile.avatar,
        level: profile.level,
        characterId: profile.characterId,
        online: true,
        activity: net.getCurrentActivity(),
        lastSeen: Date.now(),
      });
    }
    const combined = Array.from(byId.values());
    // Update friend online statuses from live presence
    let friendsChanged = false;
    for (const f of profile.friends) {
      const live = byId.get(f.playerId);
      const nextOnline = Boolean(live);
      const nextAct = live?.activity ?? 'Offline';
      if (f.online !== nextOnline || f.activity !== nextAct) {
        f.online = nextOnline;
        f.activity = nextAct;
        friendsChanged = true;
      }
    }
    if (friendsChanged) hud.syncProfile(profile);
    hud.setOnlinePlayers(combined);
  };

  // Firebase Service (Spark Free Plan: Auth + Firestore + RTDB)
  const seenCloudInviteIds = new Set<string>();
  const firebase = new FirebaseService({
    onPresenceList: (list) => {
      cloudPresenceList = list;
      refreshCombinedOnlinePlayers();
    },
    onCloudInvites: (invites) => {
      for (const inv of invites) {
        if (seenCloudInviteIds.has(inv.id)) continue;
        seenCloudInviteIds.add(inv.id);
        if (profile.settings.invitationPref === 'disabled') continue;
        if (profile.blockedIds.includes(inv.fromPlayerId)) continue;
        if (
          profile.settings.invitationPref === 'friends' &&
          !profile.friends.some((f) => f.playerId === inv.fromPlayerId)
        ) {
          continue;
        }
        hud.showRoomInviteToast(inv);
      }
    },
    onCloudFriendRequests: (reqs) => {
      if (profile.authMode !== 'cartel') return;
      const next = reqs.filter(
        (req) =>
          !profile.blockedIds.includes(req.fromPlayerId) &&
          !profile.friends.some((f) => f.playerId === req.fromPlayerId)
      );
      for (const req of next) {
        if (profile.incomingRequests.some((r) => r.fromPlayerId === req.fromPlayerId)) continue;
        hud.showToast('NEW FRIEND REQUEST', `${req.fromUsername} (${req.fromPlayerId}) sent you a friend request.`);
      }
      const prevKey = JSON.stringify(profile.incomingRequests.map((r) => [r.id, r.fromPlayerId]).sort());
      const nextKey = JSON.stringify(next.map((r) => [r.id, r.fromPlayerId]).sort());
      if (prevKey !== nextKey) {
        profile.incomingRequests = next;
        void saveProfile(profile);
        hud.syncProfile(profile);
      }
    },
    onCloudFriends: (friends) => {
      if (profile.authMode !== 'cartel') return;
      const next = friends.map((f) => ({ ...f }));
      const sig = (list: typeof next) =>
        JSON.stringify(
          list.map((f) => [f.playerId, f.username, f.avatar, f.level, f.online, f.activity, f.wins, f.kills])
        );
      if (sig(profile.friends) !== sig(next)) {
        profile.friends = next;
        void saveProfile(profile);
        hud.syncProfile(profile);
      }
    },
    onCloudRooms: (rooms) => {
      if (rooms.length > 0) hud.renderPublicRooms(rooms);
    },
    onCloudStatus: (connected, label) => {
      hud.setCloudStatus(connected, label);
    },
  });

  // Game & Match State
  let screen: ScreenState = 'login';
  let currentMapId: MapId = 'modern_city';
  let currentSource: MatchSource = 'bots';
  let selectedConfig: TdmConfigId = '4v4';
  let timeRemaining = TDM_CONFIGS['4v4'].durationSec;
  let targetScore = TDM_CONFIGS['4v4'].targetScore;
  let overtime = false;
  let myTeam: TeamId = 'alpha';
  let lastBotOpts: BotMatchOptions | null = null;
  let lastOfflineOpts: OfflineMatchOptions | null = null;
  let menuIdleTime = 0;

  // Player physics & stance
  const playerPos = new THREE.Vector3(0, 0, 34);
  const prevPlayerPos = new THREE.Vector3(0, 0, 34);
  const renderPlayerPos = new THREE.Vector3(0, 0, 34);
  const playerVel = new THREE.Vector3();
  let yaw = 0;
  let pitch = 0;
  let currentEyeY = EYE_STAND;
  let grounded = true;
  let wasGrounded = true;
  let wasCrouched = false;
  let coyoteTimer = 0;
  let jumpBufferTimer = 0;
  let jumpLockoutTimer = 0;
  let slideBufferTimer = 0;
  let physicsAccum = 0;
  let hp = 100;
  let playerAlive = true;
  let respawnTimer = 0;
  let stepAccum = 0;
  let headBobPhase = 0;
  let headBobAmount = 0;
  let landDip = 0;
  let currentStance: StanceType = 'STAND';

  let slideTimer = 0;
  let slideCooldown = 0;
  const slideDir = new THREE.Vector3();
  let cameraRoll = 0;
  let slowmoTimer = 0;

  let activeWeaponIdx = 0;
  const weaponStates: Record<WeaponId, WeaponRuntimeState> = {
    ar: { ammo: WEAPON_LIST[0].magSize, heat: 0, reloading: false, reloadTimer: 0, fireCooldown: 0 },
    shotgun: { ammo: WEAPON_LIST[1].magSize, heat: 0, reloading: false, reloadTimer: 0, fireCooldown: 0 },
    smg: { ammo: WEAPON_LIST[2].magSize, heat: 0, reloading: false, reloadTimer: 0, fireCooldown: 0 },
    sniper: { ammo: WEAPON_LIST[3].magSize, heat: 0, reloading: false, reloadTimer: 0, fireCooldown: 0 },
  };

  let pendingMatchLaunch: { returnScreen: ScreenState; badge: string; launch: () => void } | null = null;

  const stats: MatchStats = {
    kills: 0,
    deaths: 0,
    assists: 0,
    headshots: 0,
    shotsFired: 0,
    shotsHit: 0,
    noHitStreak: 0,
    bestNoHitStreak: 0,
    alphaScore: 0,
    bravoScore: 0,
  };

  // Input state
  const keys = new Set<string>();
  let kbJumpJustPressed = false;
  let kbSprintJustPressed = false;
  let mouseFireDown = false;
  let mouseFireJustPressed = false;
  let mouseAdsDown = false;
  let pointerLocked = false;
  let tabDown = false;

  // Reusable scratch vectors (avoid per-frame GC allocations)
  const _forward = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _moveDir = new THREE.Vector3();

  // VFX pools with shared geometries
  const tracers: TracerBeam[] = [];
  const sparks: ImpactSpark[] = [];
  const dustPuffs: DustPuff[] = [];
  const sparkGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const sparkMatBlue = new THREE.MeshBasicMaterial({ color: 0x60a5fa });
  const sparkMatAmber = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  const dustGeo = new THREE.DodecahedronGeometry(0.11, 0);
  const unitTracerGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 5);
  unitTracerGeo.rotateX(Math.PI / 2);

  const spawnTracer = (from: THREE.Vector3, to: THREE.Vector3, team: TeamId) => {
    const dist = from.distanceTo(to);
    if (dist < 0.2) return;
    const mat = new THREE.MeshBasicMaterial({
      color: team === 'alpha' ? 0x38bdf8 : 0xf97316,
      transparent: true,
      opacity: 0.78,
    });
    const mesh = new THREE.Mesh(unitTracerGeo, mat);
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    mesh.lookAt(to);
    mesh.scale.set(1, 1, dist);
    scene.add(mesh);
    tracers.push({ mesh, ttl: 0.07, maxTtl: 0.07 });
  };

  const spawnImpactSparks = (pos: THREE.Vector3, hitPlayer: boolean) => {
    const count = hitPlayer ? 5 : 4;
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(sparkGeo, hitPlayer ? sparkMatBlue : sparkMatAmber);
      m.position.copy(pos);
      scene.add(m);
      sparks.push({
        mesh: m,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 6.5,
          1.4 + Math.random() * 4.0,
          (Math.random() - 0.5) * 6.5
        ),
        ttl: 0.22 + Math.random() * 0.12,
      });
    }
    if (!hitPlayer && dustPuffs.length < 24) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xcbd5e1,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const puff = new THREE.Mesh(dustGeo, mat);
      puff.position.copy(pos);
      scene.add(puff);
      dustPuffs.push({
        mesh: puff,
        vel: new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.8 + Math.random() * 0.8, (Math.random() - 0.5) * 1.2),
        ttl: 0.36,
        maxTtl: 0.36,
      });
    }
  };

  const getActiveWeapon = () => WEAPON_LIST[activeWeaponIdx];
  const getActiveWeaponState = () => weaponStates[getActiveWeapon().id];
  const weaponShortName = (id: WeaponId) => WEAPON_LIST.find((w) => w.id === id)?.shortName ?? 'VEX-47';

  const switchWeapon = (idx: number) => {
    if (idx < 0 || idx >= WEAPON_LIST.length || idx === activeWeaponIdx) return;
    const curState = getActiveWeaponState();
    curState.reloading = false;
    curState.reloadTimer = 0;
    activeWeaponIdx = idx;
    viewmodel.selectWeapon(WEAPON_LIST[idx].id);
    sound.play('ui', 0.5, 0.08);
  };

  const startReload = () => {
    const cfg = getActiveWeapon();
    const st = getActiveWeaponState();
    if (st.reloading || st.ammo >= cfg.magSize) return;
    st.reloading = true;
    st.reloadTimer = cfg.reloadTime;
    sound.play('reload', 0.8, 0.03);
  };

  const switchActiveMap = (mapId: MapId) => {
    if (currentMapId === mapId) return;
    currentMapId = mapId;
    mapData = mapManager.loadMap(mapId);
    remotePlayers.setColliders(mapData.colliders);
    remotePlayers.setSurfaceHeightFn(mapData.getTerrainHeight);
    physics.rebuildWorld(mapData.colliders, mapData.ramps, mapData.getTerrainHeight, mapData.arenaLimit);
    botManager.setMapData(mapData.colliders, mapData.patrolPoints, mapData.arenaLimit, mapData.getTerrainHeight);
    net.setSpawns(mapData.spawns);
  };

  const resetLocalLoadoutAndSpawn = (x: number, y: number, z: number, spawnYaw: number) => {
    const safeY = Math.max(y, mapData.getTerrainHeight(x, z));
    playerPos.set(x, safeY, z);
    prevPlayerPos.set(x, safeY, z);
    renderPlayerPos.set(x, safeY, z);
    physics.setPlayerPosition(x, safeY, z);
    playerVel.set(0, 0, 0);
    yaw = spawnYaw;
    pitch = 0;
    currentEyeY = EYE_STAND;
    grounded = true;
    wasGrounded = true;
    wasCrouched = false;
    coyoteTimer = 0.1;
    jumpBufferTimer = 0;
    jumpLockoutTimer = 0;
    slideBufferTimer = 0;
    physicsAccum = 0;
    hp = 100;
    playerAlive = true;
    respawnTimer = 0;
    stepAccum = 0;
    slideTimer = 0;
    slideCooldown = 0;
    cameraRoll = 0;
    headBobPhase = 0;
    headBobAmount = 0;
    landDip = 0;
    currentStance = 'STAND';
    for (const w of WEAPON_LIST) {
      weaponStates[w.id].ammo = w.magSize;
      weaponStates[w.id].heat = 0;
      weaponStates[w.id].reloading = false;
      weaponStates[w.id].reloadTimer = 0;
      weaponStates[w.id].fireCooldown = 0;
    }
  };

  const focusGameplay = () => {
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && typeof active.blur === 'function') {
      active.blur();
    }
    try {
      window.focus();
    } catch {
      // ignore iframe focus restriction
    }
  };

  const requestLock = () => {
    focusGameplay();
    if (crossInput.shouldShowMobileControls(profile.settings.mobileControlsMode)) return;
    try {
      canvas.requestPointerLock?.();
    } catch {
      // ignore headless browser rejection
    }
  };

  const exitLock = () => {
    if (document.pointerLockElement === canvas) {
      document.exitPointerLock?.();
    }
  };

  const navigateTo = (target: ScreenState) => {
    sound.unlock();
    sound.play('ui', 0.55);
    if (screen === 'online' && target !== 'lobby') {
      net.cancelPublicMatchmaking();
    }
    screen = target;
    hud.setScreen(target);
    if (target !== 'playing') {
      clearInputState();
      exitLock();
      hud.setMobileControlsVisible(false);
    }
    if (target === 'leaderboard') {
      void firebase.fetchLeaderboard().then((rows) => hud.setCloudLeaderboard(rows));
    }
    firebase.setActivity(net.getCurrentActivity(), net.getRoom()?.roomCode);
    refreshCombinedOnlinePlayers();
    syncGameHandle();
  };

  // Cross-platform Input Manager (Gamepad + Mobile Touch)
  const crossInput = new CrossPlatformInputManager({
    onControllerChange: (connected, name) => {
      hud.setControllerStatus(connected, name);
      hud.showToast(
        connected ? 'CONTROLLER CONNECTED' : 'CONTROLLER DISCONNECTED',
        connected ? `${name} active for menus & gameplay.` : 'Switched back to keyboard/mouse or touch.'
      );
      syncGameHandle();
    },
    onMenuBack: () => {
      if (screen === 'paused') resumeGame();
      else if (screen === 'online' || screen === 'offline' || screen === 'bots') navigateTo('play');
      else if (screen === 'lobby') leaveToMainMenu();
      else if (screen !== 'title' && screen !== 'login' && screen !== 'playing') navigateTo('title');
    },
    onSelectWeaponSlot: (slot) => {
      if (screen === 'playing' && playerAlive) switchWeapon(slot);
    },
    onAudioUnlock: () => sound.unlock(),
  });
  hud.setControllerStatus(crossInput.controllerConnected, crossInput.controllerName);

  // Multiplayer & Match Network Manager
  const net = new NetworkManager(mapData.spawns, {
    onRoomUpdate: (room: RoomState) => {
      selectedConfig = room.config;
      currentSource = room.source;
      targetScore = room.targetScore;
      switchActiveMap(room.mapId);
      const me = room.players.find((p) => p.id === net.localId);
      if (me) myTeam = me.team;

      remotePlayers.syncRoster(room.players, net.localId);

      if (room.phase === 'lobby' && (room.source === 'online_public' || room.source === 'online_private')) {
        if (screen !== 'lobby') {
          exitLock();
          screen = 'lobby';
          hud.setScreen('lobby');
        }
        hud.renderLobby(room, net.localId, net.getIsHost());
        if (net.getIsHost() && room.isPublic) {
          const spec = TDM_CONFIGS[room.config];
          void firebase.publishLiveRoom({
            roomCode: room.roomCode,
            roomName: room.roomName,
            hostName: profile.callsign,
            hostUid: profile.uid,
            isPublic: true,
            currentPlayers: room.players.filter((p) => p.connected && !p.isBot).length,
            maxPlayers: spec.maxTeamA + spec.maxTeamB,
            config: room.config,
            mapId: room.mapId,
            status: 'OPEN',
            hasPassword: room.hasPassword,
            lastSeen: Date.now(),
          });
        }
      } else if (room.phase === 'playing') {
        hud.setHudMatchMeta(myTeam, room.source, room.roomCode);
      }
      firebase.setActivity(net.getCurrentActivity(), room.roomCode);
      refreshCombinedOnlinePlayers();
      syncGameHandle();
    },

    onPublicRoomsUpdate: (rooms) => hud.renderPublicRooms(rooms),

    onMatchmakingState: (searching, statusText, cfg, mapId) => {
      hud.setMatchmakingState(searching, statusText, cfg, mapId);
      firebase.setActivity(searching ? 'Searching for Match' : 'In Lobby');
      refreshCombinedOnlinePlayers();
    },

    onMatchStart: (room: RoomState, mySpawn) => {
      sound.unlock();
      sound.play('ui', 0.8);
      selectedConfig = room.config;
      currentSource = room.source;
      switchActiveMap(room.mapId);
      targetScore = room.targetScore;
      timeRemaining = room.timeRemaining;
      overtime = room.overtime;
      const me = room.players.find((p) => p.id === net.localId);
      if (me) myTeam = me.team;

      stats.kills = 0;
      stats.deaths = 0;
      stats.assists = 0;
      stats.headshots = 0;
      stats.shotsFired = 0;
      stats.shotsHit = 0;
      stats.noHitStreak = 0;
      stats.bestNoHitStreak = 0;
      stats.alphaScore = 0;
      stats.bravoScore = 0;
      slowmoTimer = 0;

      const primaryIdx = Math.max(0, WEAPON_LIST.findIndex((w) => w.id === profile.primaryWeapon));
      activeWeaponIdx = primaryIdx;
      viewmodel.selectWeapon(WEAPON_LIST[primaryIdx].id);
      hud.clearKillFeed();
      hud.setHudMatchMeta(myTeam, room.source, room.roomCode);

      resetLocalLoadoutAndSpawn(mySpawn.x, mySpawn.y, mySpawn.z, mySpawn.yaw);
      remotePlayers.syncRoster(room.players, net.localId);
      botManager.resetForMatch(room.players, room.botDifficulty);
      clearInputState();
      crossInput.resetTransientTouch();

      screen = 'playing';
      hud.setScreen('playing');
      hud.setMobileControlsVisible(crossInput.shouldShowMobileControls(profile.settings.mobileControlsMode));
      requestLock();
      firebase.setActivity('In Match', room.roomCode);
      refreshCombinedOnlinePlayers();
      syncGameHandle();
    },

    onRemoteState: (id, x, y, z, rYaw, rPitch, stance, weapon, alive) => {
      remotePlayers.applyStatePacket(id, x, y, z, rYaw, rPitch, stance, weapon, alive);
    },

    onRemoteFire: (id, team, weapon, from, to) => {
      remotePlayers.triggerFire(id, weapon);
      const fromVec = new THREE.Vector3(from[0], from[1], from[2]);
      const toVec = new THREE.Vector3(to[0], to[1], to[2]);
      spawnTracer(fromVec, toVec, team);
      const dist = camera.position.distanceTo(fromVec);
      const atten = Math.max(0.12, Math.min(0.75, 1 - dist / 55));
      sound.play(weapon, atten, 0.08);
    },

    onDamageEvent: (targetId, _attackerId, _attackerName, newHp) => {
      if (targetId === net.localId) {
        if (!playerAlive) return;
        hp = newHp;
        stats.noHitStreak = 0;
        hud.flashDamage();
      } else {
        remotePlayers.triggerHitFlash(targetId, newHp);
      }
    },

    onKillEvent: (killerId, killerName, killerTeam, victimId, victimName, victimTeam, weapon, headshot, scoreA, scoreB) => {
      stats.alphaScore = scoreA;
      stats.bravoScore = scoreB;

      const me = net.getLocalPlayer();
      if (me) stats.assists = me.assists;

      hud.addKillFeed({
        killer: killerId === net.localId ? 'YOU' : killerName,
        killerTeam,
        victim: victimId === net.localId ? 'YOU' : victimName,
        victimTeam,
        weapon: weaponShortName(weapon),
        headshot,
      });

      if (killerId === net.localId) {
        stats.kills += 1;
        if (headshot) stats.headshots += 1;
        stats.noHitStreak += 1;
        stats.bestNoHitStreak = Math.max(stats.bestNoHitStreak, stats.noHitStreak);
        slowmoTimer = 0.14;
        sound.play('kill', 0.9, 0.02);
        hud.flashHitmarker(headshot, true);
        hud.showElimination(victimName, headshot, stats.noHitStreak);
      }

      if (victimId === net.localId) {
        hp = 0;
        playerAlive = false;
        respawnTimer = 3.0;
        stats.deaths += 1;
      } else {
        remotePlayers.markEliminated(victimId);
      }
    },

    onRespawnEvent: (id, x, y, z, rYaw) => {
      if (id === net.localId) resetLocalLoadoutAndSpawn(x, y, z, rYaw);
      else {
        remotePlayers.snapPlayerPosition(id, x, y, z, rYaw);
        botManager.onBotRespawn(id, x, y, z);
      }
    },

    onMatchSync: (rem, scoreA, scoreB, ot) => {
      timeRemaining = rem;
      stats.alphaScore = scoreA;
      stats.bravoScore = scoreB;
      overtime = ot;
    },

    onMatchEnd: (room: RoomState) => {
      screen = 'gameover';
      exitLock();
      hud.setMobileControlsVisible(false);
      stats.alphaScore = room.scoreA;
      stats.bravoScore = room.scoreB;

      let outcome: MatchOutcome = 'tie';
      if (room.winner === 'alpha' || room.winner === 'bravo') {
        outcome = room.winner === myTeam ? 'victory' : 'defeat';
      }

      const streakCoins = stats.bestNoHitStreak * 15;
      const winBonusXp = outcome === 'victory' ? 180 : outcome === 'tie' ? 100 : 60;
      const winBonusCoins = outcome === 'victory' ? 75 : outcome === 'tie' ? 40 : 20;
      const xpEarned = stats.kills * 65 + stats.assists * 25 + stats.headshots * 35 + winBonusXp;
      const coinsEarned = stats.kills * 12 + streakCoins + winBonusCoins;

      profile.careerKills += stats.kills;
      profile.careerDeaths += stats.deaths;
      profile.careerAssists += stats.assists;
      profile.matchesPlayed += 1;
      if (outcome === 'victory') profile.careerWins += 1;
      else if (outcome === 'defeat') profile.careerLosses += 1;
      updateFavoriteMap(profile, room.mapId);
      const activeWeaponUsed = getActiveWeapon().id;
      updateDailyMissions(profile, stats.kills, stats.headshots, outcome === 'victory', activeWeaponUsed, room.mapId);

      profile.matchHistory.unshift({
        id: `M-${Date.now()}`,
        date: new Date().toLocaleDateString(),
        source: room.source,
        mapId: room.mapId,
        config: room.config,
        outcome,
        scoreA: room.scoreA,
        scoreB: room.scoreB,
        kills: stats.kills,
        deaths: stats.deaths,
        assists: stats.assists,
        weaponUsed: activeWeaponUsed,
      });
      profile.matchHistory = profile.matchHistory.slice(0, 20);
      addXpAndCoins(profile, xpEarned, coinsEarned);
      void saveProfile(profile);
      void firebase.saveCloudProfile(profile);
      hud.syncProfile(profile);
      hud.showResults(outcome, room.scoreA, room.scoreB, stats, xpEarned, coinsEarned, room.source, net.getIsHost());
      hud.setScreen('gameover');
      firebase.setActivity('In Lobby');
      refreshCombinedOnlinePlayers();
      syncGameHandle();
    },

    onNotice: (msg, isError) => hud.showNotice(msg, isError),

    onConnectionStatus: (status, detail) => hud.setConnectionStatus(status, detail),

    onFriendPresence: (peer) => {
      const existing = profile.friends.find((f) => f.playerId === peer.playerId);
      if (existing) {
        existing.online = true;
        existing.activity = peer.activity;
        existing.username = peer.username;
        existing.characterId = peer.characterId;
        existing.level = peer.level;
        existing.wins = peer.wins;
        existing.kills = peer.kills;
        hud.syncProfile(profile);
      }
      refreshCombinedOnlinePlayers();
    },

    onIncomingFriendRequest: (req) => {
      if (profile.friends.some((f) => f.playerId === req.fromPlayerId)) return;
      if (profile.incomingRequests.some((r) => r.fromPlayerId === req.fromPlayerId)) return;
      profile.incomingRequests.unshift(req);
      void saveProfile(profile);
      hud.syncProfile(profile);
      hud.showToast('NEW FRIEND REQUEST', `${req.fromUsername} (${req.fromPlayerId}) sent you a friend request.`);
    },

    onIncomingRoomInvite: (invite) => {
      hud.showRoomInviteToast(invite);
    },
  });

  // Load saved profile asynchronously, then check for Google OAuth redirect return or saved session
  void loadProfile().then(async (loaded) => {
    profile = loaded;
    if ((window as unknown as { __cwLowPower?: boolean }).__cwLowPower) {
      profile.settings.graphics = 'low';
      profile.settings.shadowsEnabled = false;
      profile.settings.bloomEnabled = false;
    }
    sound.setVolume(profile.settings.volume);
    sound.setMusicVolume(profile.settings.musicVolume);
    applyGraphicsSettings();
    applyEquippedCosmetics();
    net.setLocalProfile(profile);
    hud.syncProfile(profile);
    refreshCombinedOnlinePlayers();

    // 1. Check if returning from a Google OAuth redirect flow
    const redirectRes = await firebase.handleRedirectResult(profile);
    if (redirectRes) {
      if (redirectRes.ok) {
        profile = redirectRes.profile;
        net.setLocalProfile(profile);
        applyEquippedCosmetics();
        void saveProfile(profile);
        hud.syncProfile(profile);
        hud.setLoginNotice('');
        hud.showToast('SIGNED IN WITH GOOGLE', redirectRes.message);
        navigateTo('title');
      } else {
        hud.setLoginNotice(redirectRes.message, true, redirectRes.canOpenNewTab);
      }
      return;
    }

    // 2. Restore existing Cartel Play session for returning players. With a
    // platform token the player is already signed in, so show the title right
    // away and swap in the cloud profile once it arrives instead of leaving the
    // game's own login screen up during a slow request.
    if (firebase.getSession() && screen === 'login') {
      navigateTo('title');
    }
    const restored = await firebase.restoreAuthSession(profile);
    if (restored?.ok) {
      profile = restored.profile;
      net.setLocalProfile(profile);
      applyEquippedCosmetics();
      void saveProfile(profile);
      hud.syncProfile(profile);
      hud.setLoginNotice('');
      refreshCombinedOnlinePlayers();
      if (screen === 'login') {
        navigateTo('title');
      }
    } else if (firebase.getSession()) {
      hud.setLoginNotice('Could not reach Cartel Play. Check your connection and try again.', true, true);
      hud.showToast('CARTEL PLAY OFFLINE', 'Could not reach Cartel Play. Check your connection and reload.');
    }
  });
  registerAutoSave(() => profile);

  net.setWorldRaycast((origin, dir, maxDist) => remotePlayers.raycastWorldDistance(origin, dir, maxDist));

  const botManager = new BotManager(
    mapData.colliders,
    mapData.patrolPoints,
    {
      raycastWorldDistance: (origin, dir, maxDist) => remotePlayers.raycastWorldDistance(origin, dir, maxDist),
      onBotState: (id, x, y, z, rYaw, rPitch, stance, weapon, alive) => {
        net.updateBotState(id, x, y, z, rYaw, rPitch, stance, weapon, alive);
      },
      onBotFire: (id, team, weapon, from, to) => {
        net.emitBotFire(id, team, weapon, from, to);
      },
      onBotHit: (shooterId, targetId, damage, headshot, weapon) => {
        net.submitBotHit(shooterId, targetId, damage, headshot, weapon);
      },
    },
    mapData.arenaLimit,
    mapData.getTerrainHeight
  );

  const pauseGame = () => {
    if (screen !== 'playing') return;
    screen = 'paused';
    clearInputState();
    hud.setScreen('paused');
    hud.setMobileControlsVisible(false);
    exitLock();
    syncGameHandle();
  };

  const resumeGame = () => {
    if (screen !== 'paused') return;
    sound.play('ui', 0.6);
    screen = 'playing';
    hud.setScreen('playing');
    hud.setMobileControlsVisible(crossInput.shouldShowMobileControls(profile.settings.mobileControlsMode));
    requestLock();
    syncGameHandle();
  };

  const leaveToMainMenu = () => {
    sound.play('ui', 0.6);
    clearInputState();
    const oldRoom = net.getRoom();
    if (oldRoom && net.getIsHost() && oldRoom.isPublic) {
      void firebase.removeLiveRoom(oldRoom.roomCode);
    }
    net.leaveRoom(true);
    botManager.clear();
    remotePlayers.clear();
    hud.setConnectionStatus('connected');
    hud.setMobileControlsVisible(false);
    switchActiveMap('modern_city');
    screen = 'title';
    hud.setScreen('title');
    exitLock();
    firebase.setActivity('In Lobby');
    refreshCombinedOnlinePlayers();
    syncGameHandle();
  };

  const enterAsGuest = async () => {
    sound.unlock();
    sound.play('ui', 0.7);
    const res = await firebase.signInAsGuest(profile);
    profile = res.profile;
    net.setLocalProfile(profile);
    applyEquippedCosmetics();
    void saveProfile(profile);
    hud.syncProfile(profile);
    hud.setLoginNotice('');
    navigateTo('title');
  };

  // Bind all UI controls
  hud.bindControls({
    onLoginGoogle: async () => {
      sound.unlock();
      sound.play('ui', 0.7);
      hud.setLoginNotice('Connecting to Google Sign-In...', false, false);
      const res = await firebase.signInWithGoogle(profile);
      if (res.ok) {
        profile = res.profile;
        net.setLocalProfile(profile);
        applyEquippedCosmetics();
        void saveProfile(profile);
        hud.syncProfile(profile);
        hud.setLoginNotice('');
        hud.showToast('SIGNED IN WITH GOOGLE', res.message);
        navigateTo('title');
      } else if (res.redirecting) {
        hud.setLoginNotice(res.message, false, false);
      } else {
        hud.setLoginNotice(res.message, true, Boolean(res.canOpenNewTab));
      }
    },

    onLoginGuest: enterAsGuest,

    onLinkGoogle: async () => {
      sound.unlock();
      const res = await firebase.signInWithGoogle(profile);
      if (res.ok) {
        profile = res.profile;
        net.setLocalProfile(profile);
        void saveProfile(profile);
        hud.syncProfile(profile);
        hud.showToast('ACCOUNT LINKED', `Google account linked safely to ${profile.playerId}.`);
      } else {
        hud.showToast('GOOGLE SIGN-IN', res.message);
      }
    },

    onLogout: async () => {
      sound.play('ui', 0.6);
      await firebase.logout();
      net.leaveRoom(false);
      profile.authMode = 'none';
      void saveProfile(profile);
      hud.syncProfile(profile);
      hud.setLoginNotice('Signed out. Sign in with Google or continue as Guest.');
      navigateTo('login');
    },

    onNavigate: navigateTo,

    onQuickPlayStart: (cfg, mapId) => {
      sound.unlock();
      sound.play('ui', 0.75);
      pendingMatchLaunch = {
        returnScreen: 'online',
        badge: `QUICK PLAY • ${MAP_SPECS[mapId].name.toUpperCase()} • TDM ${cfg}`,
        launch: () => {
          selectedConfig = cfg;
          switchActiveMap(mapId);
          navigateTo('online');
          net.startPublicMatchmaking(cfg, mapId);
        },
      };
      hud.setWeaponSelectBadge(pendingMatchLaunch.badge);
      navigateTo('weapon_select');
    },

    onQuickPlayCancel: () => {
      sound.play('ui', 0.5);
      net.cancelPublicMatchmaking();
    },

    onRefreshPublicRooms: () => net.requestPublicRooms(),

    onRefreshOnlinePlayers: () => {
      if (firebase.isCloudConnected()) void firebase.refreshNow();
      refreshCombinedOnlinePlayers();
    },

    onCreatePrivateRoom: (opts) => {
      sound.unlock();
      sound.play('ui', 0.75);
      pendingMatchLaunch = {
        returnScreen: 'online',
        badge: `PRIVATE ROOM • ${MAP_SPECS[opts.mapId].name.toUpperCase()} • TDM ${opts.config}`,
        launch: () => {
          selectedConfig = opts.config;
          switchActiveMap(opts.mapId);
          void net.createPrivateRoom(opts);
        },
      };
      hud.setWeaponSelectBadge(pendingMatchLaunch.badge);
      navigateTo('weapon_select');
    },

    onJoinRoom: (code, password) => {
      sound.unlock();
      sound.play('ui', 0.75);
      pendingMatchLaunch = {
        returnScreen: 'online',
        badge: `JOIN ROOM • ${code.toUpperCase()}`,
        launch: () => {
          void net.joinByRoomCode(code, password);
        },
      };
      hud.setWeaponSelectBadge(pendingMatchLaunch.badge);
      navigateTo('weapon_select');
    },

    onStartOffline: (opts) => {
      sound.unlock();
      sound.play('ui', 0.75);
      pendingMatchLaunch = {
        returnScreen: 'offline',
        badge: `OFFLINE TDM • ${MAP_SPECS[opts.mapId].name.toUpperCase()} • ${opts.config}`,
        launch: () => {
          lastOfflineOpts = opts;
          selectedConfig = opts.config;
          switchActiveMap(opts.mapId);
          net.startOfflineMatch(opts);
        },
      };
      hud.setWeaponSelectBadge(pendingMatchLaunch.badge);
      navigateTo('weapon_select');
    },

    onStartBots: (opts) => {
      sound.unlock();
      sound.play('ui', 0.75);
      pendingMatchLaunch = {
        returnScreen: 'bots',
        badge: `VS BOTS (${opts.difficulty.toUpperCase()}) • ${MAP_SPECS[opts.mapId].name.toUpperCase()} • ${opts.config}`,
        launch: () => {
          lastBotOpts = opts;
          selectedConfig = opts.config;
          switchActiveMap(opts.mapId);
          net.startBotMatch(opts);
        },
      };
      hud.setWeaponSelectBadge(pendingMatchLaunch.badge);
      navigateTo('weapon_select');
    },

    onLobbyConfigChange: (cfg, mapId) => {
      sound.play('ui', 0.5);
      selectedConfig = cfg;
      switchActiveMap(mapId);
      net.updateLobbySettings(cfg, mapId);
    },

    onLobbyToggleReady: () => {
      sound.play('ui', 0.5);
      net.toggleReady();
    },

    onAssignTeam: (playerId, team) => {
      sound.play('ui', 0.5);
      net.assignPlayerTeam(playerId, team);
    },

    onStartMatch: () => {
      sound.unlock();
      net.startMatch();
    },

    onLeaveLobby: () => leaveToMainMenu(),

    onInviteFriend: async (friend) => {
      sound.play('ui', 0.6);
      if (!net.getRoom()) {
        await net.createPrivateRoom({
          roomName: `${profile.callsign}'S SQUAD`,
          config: '4v4',
          mapId: currentMapId,
        });
      }
      const inv = net.sendRoomInvite(friend.playerId);
      if (inv && friend.uid) {
        const ok = await firebase.sendCloudRoomInvite(friend.uid, inv);
        if (!ok && firebase.isCloudConnected()) {
          hud.showToast('INVITE NOT DELIVERED', `Could not reach ${friend.username}. Share room code ${net.getRoom()?.roomCode ?? ''} instead.`);
          return;
        }
      }
      hud.showToast('INVITATION SENT', `Invited ${friend.username} (${friend.playerId}) directly to room ${net.getRoom()?.roomCode ?? ''}.`);
    },

    onAcceptRoomInvite: (invite) => {
      sound.unlock();
      void net.joinByRoomCode(invite.roomCode, '', true);
    },

    onSearchPlayers: async (query) => {
      const q = query.trim().toUpperCase();
      const out: FriendEntry[] = [];
      const seen = new Set<string>();
      const add = (p: FriendEntry) => {
        if (!p.playerId || seen.has(p.playerId)) return;
        seen.add(p.playerId);
        out.push(p);
      };
      for (const peer of net.getOnlinePeers()) {
        if (peer.playerId === q || peer.username.toUpperCase().includes(q)) add(peer);
      }
      const cloud = await firebase.searchPlayers(query);
      for (const p of cloud) {
        if (p.playerId === profile.playerId) continue;
        add(p);
      }
      return out;
    },

    onSendFriendRequest: async (target) => {
      sound.play('ui', 0.6);
      if (target.playerId === profile.playerId) return 'You cannot add yourself.';
      if (profile.friends.some((f) => f.playerId === target.playerId)) {
        return `${target.username} (${target.playerId}) is already in your friends list.`;
      }
      net.sendFriendRequest(target.playerId);
      if (firebase.isCloudConnected() && target.uid) {
        const result = await firebase.sendCloudFriendRequest(target.uid, profile);
        if (result === 'failed') {
          hud.showToast('REQUEST FAILED', 'Could not send friend request. Check your connection and try again.');
          return 'Could not send friend request. Please try again.';
        }
        if (result === 'sent') {
          hud.showToast('FRIEND REQUEST SENT', `${target.username} (${target.playerId}) will get your request.`);
          return `Friend request sent to ${target.username} (${target.playerId}).`;
        }
        if (!profile.friends.some((f) => f.playerId === target.playerId)) {
          profile.friends.push({ ...target, online: true, activity: target.activity ?? 'In Lobby', wins: target.wins ?? 0, kills: target.kills ?? 0 });
        }
        void saveProfile(profile);
        hud.syncProfile(profile);
        hud.showToast('FRIEND ADDED', `You and ${target.username} (${target.playerId}) are now friends.`);
        await firebase.refreshNow();
        return `You and ${target.username} (${target.playerId}) are now friends.`;
      }
      // Local/offline fallback: same-browser peers only.
      profile.friends.push({ ...target });
      void saveProfile(profile);
      hud.syncProfile(profile);
      return `Friend request sent to ${target.username} (${target.playerId}).`;
    },

    onAcceptFriendRequest: async (reqId) => {
      const idx = profile.incomingRequests.findIndex((r) => r.id === reqId);
      if (idx === -1) return;
      const req = profile.incomingRequests[idx];
      if (firebase.isCloudConnected()) {
        const ok = await firebase.acceptCloudFriendRequest(reqId);
        if (ok && !profile.friends.some((f) => f.playerId === req.fromPlayerId)) {
          profile.friends.push({
            uid: req.fromUid,
            playerId: req.fromPlayerId,
            username: req.fromUsername,
            avatar: req.fromAvatar,
            level: req.fromLevel,
            online: true,
            activity: 'In Lobby',
            wins: 0,
            kills: 0,
          });
        }
        profile.incomingRequests = profile.incomingRequests.filter((r) => r.id !== reqId);
        void saveProfile(profile);
        hud.syncProfile(profile);
        if (ok) {
          hud.showToast('FRIEND ADDED', `${req.fromUsername} (${req.fromPlayerId}) is now your friend.`);
        } else {
          hud.showToast('REQUEST UPDATED', `${req.fromUsername} is no longer pending. Friends list refreshed.`);
        }
        await firebase.refreshNow();
        return;
      }
      profile.incomingRequests.splice(idx, 1);
      if (!profile.friends.some((f) => f.playerId === req.fromPlayerId)) {
        profile.friends.push({
          uid: req.fromUid,
          playerId: req.fromPlayerId,
          username: req.fromUsername,
          avatar: req.fromAvatar,
          level: req.fromLevel,
          online: true,
          activity: 'In Lobby',
          wins: 0,
          kills: 0,
        });
      }
      void saveProfile(profile);
      hud.syncProfile(profile);
    },

    onRejectFriendRequest: (reqId) => {
      void firebase.resolveFriendRequest(reqId);
      profile.incomingRequests = profile.incomingRequests.filter((r) => r.id !== reqId);
      void saveProfile(profile);
      hud.syncProfile(profile);
    },

    onRemoveFriend: (pid) => {
      void firebase.removeCloudFriend(pid);
      profile.friends = profile.friends.filter((f) => f.playerId !== pid);
      void saveProfile(profile);
      hud.syncProfile(profile);
    },

    onBlockPlayer: (pid) => {
      if (!profile.blockedIds.includes(pid)) profile.blockedIds.push(pid);
      void firebase.removeCloudFriend(pid);
      profile.friends = profile.friends.filter((f) => f.playerId !== pid);
      profile.incomingRequests = profile.incomingRequests.filter((r) => r.fromPlayerId !== pid);
      void saveProfile(profile);
      hud.syncProfile(profile);
      hud.showToast('PLAYER BLOCKED', `${pid} has been blocked.`);
    },

    onSelectPrimaryWeapon: (weaponId) => {
      sound.play('ui', 0.55);
      profile.primaryWeapon = weaponId;
      profile.characterId = getCharacterForWeapon(weaponId);
      profile.equippedWeaponSkin = profile.equippedWeaponSkins[weaponId];
      applyEquippedCosmetics();
      net.setLocalProfile(profile);
      void saveProfile(profile);
      void firebase.saveCloudProfile(profile);
      hud.syncProfile(profile);
    },

    onConfirmWeaponDeploy: (weaponId) => {
      sound.unlock();
      sound.play('ui', 0.8);
      profile.primaryWeapon = weaponId;
      profile.characterId = getCharacterForWeapon(weaponId);
      profile.equippedWeaponSkin = profile.equippedWeaponSkins[weaponId];
      applyEquippedCosmetics();
      net.setLocalProfile(profile);
      void saveProfile(profile);
      void firebase.saveCloudProfile(profile);
      hud.syncProfile(profile);

      const pending = pendingMatchLaunch;
      pendingMatchLaunch = null;
      if (pending) {
        pending.launch();
      } else {
        navigateTo('play');
      }
    },

    onCancelWeaponSelect: () => {
      const backTo = pendingMatchLaunch?.returnScreen ?? 'play';
      pendingMatchLaunch = null;
      navigateTo(backTo);
    },

    onEquipWeaponSkin: (weaponId, skinId) => {
      if (!profile.ownedItems.includes(skinId)) return;
      sound.play('ui', 0.55);
      profile.equippedWeaponSkins[weaponId] = skinId;
      if (profile.primaryWeapon === weaponId) {
        profile.equippedWeaponSkin = skinId;
      }
      applyEquippedCosmetics();
      void saveProfile(profile);
      void firebase.saveCloudProfile(profile);
      hud.syncProfile(profile);
    },

    onExecuteSpin: (): SpinExecutionResult => {
      if (profile.coins < SPIN_PRICE) {
        return {
          ok: false,
          error: `Insufficient CARTEL Coins — need ${SPIN_PRICE} CC (you have ${profile.coins} CC). Complete Daily Missions or matches to earn more.`,
        };
      }
      // Atomic deduction + reward grant before animating
      const rolled = rollSpinReward(profile.ownedItems);
      profile.coins -= SPIN_PRICE;
      const refund = rolled.isDuplicate ? SPIN_DUPLICATE_REFUND : 0;
      if (rolled.isDuplicate) {
        profile.coins += refund;
      } else {
        profile.ownedItems.push(rolled.item.id);
      }
      profile.recentRewards = [rolled.item.id, ...profile.recentRewards.filter((x) => x !== rolled.item.id)].slice(
        0,
        12
      );
      profile.spinHistory.unshift({
        id: `SP-${Date.now()}`,
        timestamp: Date.now(),
        itemId: rolled.item.id,
        itemName: rolled.item.name,
        rarity: rolled.item.rarity,
        category: rolled.item.category,
        duplicateRefund: refund,
      });
      profile.spinHistory = profile.spinHistory.slice(0, 30);

      void saveProfile(profile);
      void firebase.saveCloudProfile(profile);
      hud.syncProfile(profile);
      return {
        ok: true,
        item: rolled.item,
        isDuplicate: rolled.isDuplicate,
        refund,
      };
    },

    onSpinTick: () => {
      sound.play('spin_tick', 0.55, 0.04);
    },

    onSpinComplete: (res) => {
      if (res.ok) {
        sound.play('reward', 0.85, 0.02);
        hud.syncProfile(profile);
      }
    },

    onEquipItem: (item) => {
      if (!profile.ownedItems.includes(item.id)) return;
      sound.play('ui', 0.55);
      if (item.category === 'weapon_skin' && item.weaponId) {
        profile.equippedWeaponSkins[item.weaponId] = item.id;
        profile.primaryWeapon = item.weaponId;
        profile.characterId = getCharacterForWeapon(item.weaponId);
        profile.equippedWeaponSkin = item.id;
      } else if (item.category === 'character_skin') {
        profile.equippedCharacterSkin = item.id;
      } else if (item.category === 'avatar' && item.avatarGlyph) {
        profile.avatar = item.avatarGlyph;
      } else if (item.category === 'accessory') {
        profile.equippedAccessory = item.id;
      } else if (item.category === 'map_theme' && item.mapThemeId) {
        profile.equippedMapTheme = item.mapThemeId;
      }
      applyEquippedCosmetics();
      net.setLocalProfile(profile);
      void saveProfile(profile);
      void firebase.saveCloudProfile(profile);
      hud.syncProfile(profile);
      hud.showToast('COSMETIC EQUIPPED', `${item.name} is now active.`);
    },

    onClaimMission: (missionId) => {
      ensureDailyMissionsFresh(profile);
      const m = profile.dailyMissions.find((x) => x.id === missionId);
      if (!m || m.claimed || m.progress < m.target) return;
      sound.play('reward', 0.85, 0.02);
      m.claimed = true;
      addXpAndCoins(profile, m.rewardXp, m.rewardCoins);
      void saveProfile(profile);
      void firebase.saveCloudProfile(profile);
      hud.syncProfile(profile);
      hud.showToast('MISSION REWARD', `+${m.rewardCoins} CARTEL Coins & +${m.rewardXp} XP claimed!`);
    },

    onUpdateUsername: (name) => {
      const clean = name.trim().slice(0, 16).toUpperCase();
      if (clean.length < 2) {
        hud.showToast('INVALID USERNAME', 'Username must be at least 2 characters.');
        return;
      }
      profile.callsign = clean;
      net.setLocalProfile(profile);
      void saveProfile(profile);
      void firebase.saveCloudProfile(profile);
      hud.syncProfile(profile);
      hud.showToast('PROFILE UPDATED', `Username set to ${clean}`);
    },

    onSettingsChange: (patch) => {
      profile.settings = { ...profile.settings, ...patch };
      if (patch.volume !== undefined) sound.setVolume(patch.volume);
      if (patch.musicVolume !== undefined) sound.setMusicVolume(patch.musicVolume);
      if (patch.graphics !== undefined || patch.shadowsEnabled !== undefined || patch.bloomEnabled !== undefined) {
        applyGraphicsSettings();
      }
      if (patch.mobileControlsMode !== undefined && screen === 'playing') {
        hud.setMobileControlsVisible(crossInput.shouldShowMobileControls(profile.settings.mobileControlsMode));
      }
      if (patch.showOnlineStatus !== undefined) {
        if (!patch.showOnlineStatus) void firebase.markOffline();
        else firebase.setActivity(net.getCurrentActivity());
        refreshCombinedOnlinePlayers();
      }
      void saveProfile(profile);
      hud.syncProfile(profile);
    },

    onRebindKey: (action, code) => {
      profile.settings.keyBindings[action] = code;
      void saveProfile(profile);
      hud.syncProfile(profile);
    },

    onResume: () => resumeGame(),

    onPlayAgain: () => {
      sound.play('ui', 0.65);
      if (currentSource === 'bots' && lastBotOpts) {
        net.startBotMatch(lastBotOpts);
      } else if (currentSource === 'offline' && lastOfflineOpts) {
        net.startOfflineMatch(lastOfflineOpts);
      } else {
        net.returnToLobby();
      }
    },

    onMainMenu: () => leaveToMainMenu(),

    onLockClick: () => {
      sound.unlock();
      requestLock();
    },
  });

  // Keyboard & Mouse Listeners (with Custom Key Bindings + key fallback)
  const normalizeKeyCode = (e: KeyboardEvent): string => {
    if (e.code && e.code.length > 0 && e.code !== 'Unidentified') return e.code;
    const k = e.key?.toLowerCase();
    if (k === 'w') return 'KeyW';
    if (k === 'a') return 'KeyA';
    if (k === 's') return 'KeyS';
    if (k === 'd') return 'KeyD';
    if (k === 'c') return 'KeyC';
    if (k === 'r') return 'KeyR';
    if (k === 'q') return 'KeyQ';
    if (k === 'p') return 'KeyP';
    if (k === ' ') return 'Space';
    if (k === 'shift') return 'ShiftLeft';
    if (k === 'control') return 'ControlLeft';
    if (k === 'tab') return 'Tab';
    if (k === 'escape') return 'Escape';
    if (k === 'arrowup') return 'ArrowUp';
    if (k === 'arrowdown') return 'ArrowDown';
    if (k === 'arrowleft') return 'ArrowLeft';
    if (k === 'arrowright') return 'ArrowRight';
    if (k === '1') return 'Digit1';
    if (k === '2') return 'Digit2';
    if (k === '3') return 'Digit3';
    return e.code || '';
  };

  const clearInputState = () => {
    keys.clear();
    tabDown = false;
    mouseFireDown = false;
    mouseFireJustPressed = false;
    mouseAdsDown = false;
    kbJumpJustPressed = false;
    kbSprintJustPressed = false;
  };

  window.addEventListener('blur', clearInputState);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearInputState();
  });

  document.addEventListener('pointerlockchange', () => {
    pointerLocked = document.pointerLockElement === canvas;
    if (pointerLocked) focusGameplay();
  });

  window.addEventListener('keydown', (e) => {
    // Only ignore typing inside text fields when NOT actively playing a match
    if (screen !== 'playing') {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
    }

    const code = normalizeKeyCode(e);
    if (!code) return;

    const kb = profile.settings.keyBindings;
    if (code === kb.scoreboard && screen === 'playing') {
      e.preventDefault();
      tabDown = true;
      return;
    }
    if (code === 'Escape' || code === 'KeyP') {
      if (screen === 'playing') pauseGame();
      else if (screen === 'paused') resumeGame();
      return;
    }

    if (
      screen === 'playing' &&
      (code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight')
    ) {
      e.preventDefault();
    }

    const alreadyDown = keys.has(code);
    keys.add(code);

    if (screen !== 'playing' || !playerAlive) return;
    if (!e.repeat && !alreadyDown) {
      if (code === kb.jump || code === 'Space') kbJumpJustPressed = true;
      if (code === kb.sprint || (kb.sprint === 'ShiftLeft' && code === 'ShiftRight')) {
        kbSprintJustPressed = true;
      }
    }
    if (code === 'Digit1') switchWeapon(0);
    if (code === 'Digit2') switchWeapon(1);
    if (code === 'Digit3') switchWeapon(2);
    if (code === 'Digit4') switchWeapon(3);
    if (code === 'KeyQ') switchWeapon((activeWeaponIdx + 1) % WEAPON_LIST.length);
    if (code === kb.reload) startReload();
  });

  window.addEventListener('keyup', (e) => {
    const code = normalizeKeyCode(e);
    if (code === profile.settings.keyBindings.scoreboard) tabDown = false;
    keys.delete(code);
    if (e.code) keys.delete(e.code);
  });

  canvas.addEventListener('mousedown', (e) => {
    if (screen !== 'playing') return;
    sound.unlock();
    focusGameplay();
    if (!pointerLocked) requestLock();
    if (e.button === 0) {
      mouseFireDown = true;
      mouseFireJustPressed = true;
    } else if (e.button === 2) {
      mouseAdsDown = true;
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) mouseFireDown = false;
    if (e.button === 2) mouseAdsDown = false;
  });

  window.addEventListener('contextmenu', (e) => {
    if (screen === 'playing') e.preventDefault();
  });

  window.addEventListener('mousemove', (e) => {
    if (screen !== 'playing' || !pointerLocked || !playerAlive) return;
    const adsScale = mouseAdsDown ? 0.65 : 1.0;
    const sens = 0.0022 * profile.settings.sensitivity * adsScale;
    yaw -= e.movementX * sens;
    pitch = THREE.MathUtils.clamp(pitch - e.movementY * sens, -1.42, 1.42);
    viewmodel.addLookSway(e.movementX, e.movementY);
  });

  window.addEventListener('wheel', (e) => {
    if (screen !== 'playing' || !playerAlive) return;
    const dir = e.deltaY > 0 ? 1 : -1;
    switchWeapon((activeWeaponIdx + dir + WEAPON_LIST.length) % WEAPON_LIST.length);
  });

  const collidesAt = (x: number, feetY: number, z: number, height: number): boolean => {
    const r = PLAYER_RADIUS;
    const topY = feetY + height;
    for (const c of mapData.colliders) {
      if (topY <= c.minY + 0.02 || feetY >= c.maxY - 0.02) continue;
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return true;
    }
    return false;
  };

  const canStandUp = (): boolean => {
    const r = PLAYER_RADIUS - 0.05;
    const rSq = r * r;
    const lowY = playerPos.y + 1.05;
    const highY = playerPos.y + 1.82;
    const px = playerPos.x;
    const pz = playerPos.z;
    for (const c of mapData.colliders) {
      if (c.maxY <= lowY || c.minY >= highY) continue;
      const qx = Math.max(c.minX, Math.min(px, c.maxX));
      const qz = Math.max(c.minZ, Math.min(pz, c.maxZ));
      const dx = px - qx;
      const dz = pz - qz;
      if (dx * dx + dz * dz < rSq) return false;
    }
    return true;
  };

  const fireActiveWeapon = (adsActive: boolean) => {
    const cfg = getActiveWeapon();
    const st = getActiveWeaponState();
    if (st.reloading || st.fireCooldown > 0) return;
    if (st.ammo <= 0) {
      startReload();
      return;
    }

    st.ammo -= 1;
    st.fireCooldown = 60 / cfg.rpm;
    st.heat = Math.min(1, st.heat + cfg.heatPerShot);
    stats.shotsFired += 1;

    sound.play(cfg.sfxName, 0.9, 0.05);
    viewmodel.triggerFire(cfg);

    pitch = THREE.MathUtils.clamp(pitch + cfg.recoilPitch * (adsActive ? 0.62 : 1.0), -1.42, 1.42);
    yaw += (Math.random() - 0.5) * cfg.recoilYaw;

    const spread = adsActive ? cfg.spreadAds : cfg.spreadHip * (1 + st.heat * 0.55);
    const origin = camera.position.clone();
    const muzzlePos = viewmodel.getMuzzleWorldPosition(new THREE.Vector3());

    // Aggregate hits across pellets (1 for Assault Rifle, 8 for Shotgun)
    const dmgByTarget = new Map<string, { damage: number; headshot: boolean; point: THREE.Vector3 }>();
    let anyHit = false;
    let firstEndPt: THREE.Vector3 | null = null;

    for (let p = 0; p < cfg.pellets; p++) {
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      dir.x += (Math.random() - 0.5) * spread;
      dir.y += (Math.random() - 0.5) * spread;
      dir.z += (Math.random() - 0.5) * spread;
      dir.normalize();

      const wallDist = remotePlayers.raycastWorldDistance(origin, dir, 150);
      const hit = remotePlayers.raycastEnemyPlayers(origin, dir, wallDist, myTeam, cfg.damageBody, cfg.damageHead);

      if (hit) {
        anyHit = true;
        const dist = origin.distanceTo(hit.point);
        const falloff =
          dist <= cfg.falloffStart
            ? 1.0
            : dist >= cfg.falloffEnd
            ? 0.35
            : 1.0 - 0.65 * ((dist - cfg.falloffStart) / Math.max(1, cfg.falloffEnd - cfg.falloffStart));
        const scaledDmg = Math.max(4, Math.round(hit.damage * falloff));

        const prev = dmgByTarget.get(hit.playerId);
        if (prev) {
          prev.damage += scaledDmg;
          prev.headshot = prev.headshot || hit.headshot;
        } else {
          dmgByTarget.set(hit.playerId, { damage: scaledDmg, headshot: hit.headshot, point: hit.point });
        }
        if (p < 4) spawnTracer(muzzlePos, hit.point, myTeam);
        if (p === 0) spawnImpactSparks(hit.point, true);
        if (!firstEndPt) firstEndPt = hit.point;
      } else {
        const endPt = origin.clone().addScaledVector(dir, wallDist);
        if (p < 4) spawnTracer(muzzlePos, endPt, myTeam);
        if (p < 2 && wallDist < 149) spawnImpactSparks(endPt, false);
        if (!firstEndPt) firstEndPt = endPt;
      }
    }

    if (anyHit) {
      stats.shotsHit += 1;
      let anyHs = false;
      for (const [targetId, info] of dmgByTarget.entries()) {
        anyHs = anyHs || info.headshot;
        net.sendHitClaim(targetId, info.damage, info.headshot, cfg.id);
      }
      hud.flashHitmarker(anyHs, false);
      sound.play(anyHs ? 'headshot' : 'hit', 0.85, 0.04);
    }

    if (firstEndPt) {
      net.sendFire(cfg.id, [muzzlePos.x, muzzlePos.y, muzzlePos.z], [firstEndPt.x, firstEndPt.y, firstEndPt.z]);
    }

    if (st.ammo === 0) startReload();
  };

  // Fixed-step Simulation Loop
  const stepSimulation = (rawDt: number) => {
    let timeScale = 1.0;
    if (slowmoTimer > 0) {
      slowmoTimer = Math.max(0, slowmoTimer - rawDt);
      timeScale = 0.2;
    }
    const dt = rawDt * timeScale;

    const cp = crossInput.poll(rawDt, screen === 'playing', {
      controllerSens: profile.settings.controllerSensitivity,
      controllerDeadzone: profile.settings.controllerDeadzone,
      touchSens: profile.settings.touchSensitivity,
    });

    if (screen !== 'playing' && screen !== 'paused' && screen !== 'gameover') {
      menuIdleTime += rawDt;
      const showHero = screen === 'login' || screen === 'title';
      operatorPreviewRoot.visible = showHero;
      stagingPad.visible = showHero;
      lobbyMotes.visible = showHero;
      previewKeyLight.visible = showHero;
      previewRimLight.visible = showHero;
      previewFillLight.visible = showHero;

      if (showHero) {
        // Larger, commanding 3D tactical operator framing with smooth cinematic FOV & slow background motion
        if (Math.abs(camera.fov - 54) > 0.2) {
          camera.fov = THREE.MathUtils.lerp(camera.fov, 54, 1 - Math.exp(-8 * rawDt));
          camera.updateProjectionMatrix();
        }
        if (previewCurrentAnim !== 'Idle') setPreviewAnim('Idle');
        operatorPreviewRoot.rotation.y = -0.24 + Math.sin(menuIdleTime * 0.42) * 0.14;
        lobbyMotes.rotation.y = menuIdleTime * 0.04;
        lobbyMotes.position.y = Math.sin(menuIdleTime * 0.6) * 0.08;
        camera.position.set(
          0.32 + Math.sin(menuIdleTime * 0.28) * 0.18,
          1.42 + Math.cos(menuIdleTime * 0.36) * 0.04,
          32.35 + Math.sin(menuIdleTime * 0.22) * 0.10
        );
        camera.lookAt(0.72, 1.18, 29.8);
        if (previewMixer) {
          previewMixer.update(rawDt);
        }
        if (previewWeaponRig) {
          const poseMode = mapClipToPoseMode(previewCurrentAnim);
          previewWeaponRig.applyPosture(rawDt, poseMode, 0, 0);
        }
      } else {
        if (Math.abs(camera.fov - 74) > 0.2) {
          camera.fov = THREE.MathUtils.lerp(camera.fov, 74, 1 - Math.exp(-8 * rawDt));
          camera.updateProjectionMatrix();
        }
        camera.position.set(
          Math.sin(menuIdleTime * 0.11) * 30,
          12.5,
          Math.cos(menuIdleTime * 0.11) * 30
        );
        camera.lookAt(0, 2.4, 0);
      }

      if (screen === 'weapon_select') {
        const heroCanvas = hud.getWeaponHeroPreviewCanvas();
        if (heroCanvas) {
          weaponPreviewer.renderToCanvas(
            heroCanvas,
            profile.primaryWeapon,
            profile.equippedWeaponSkins[profile.primaryWeapon],
            rawDt
          );
        }
      }

      viewmodel.root.visible = false;
      return;
    }

    operatorPreviewRoot.visible = false;
    stagingPad.visible = false;
    lobbyMotes.visible = false;
    previewKeyLight.visible = false;
    previewRimLight.visible = false;
    previewFillLight.visible = false;
    viewmodel.root.visible = playerAlive && screen === 'playing';
    if (screen !== 'playing') return;

    if (cp.pauseJustPressed) {
      pauseGame();
      return;
    }

    // Update tracers, sparks & dust puffs
    for (let i = tracers.length - 1; i >= 0; i--) {
      const tr = tracers[i];
      tr.ttl -= dt;
      (tr.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, tr.ttl / tr.maxTtl);
      if (tr.ttl <= 0) {
        scene.remove(tr.mesh);
        (tr.mesh.material as THREE.Material).dispose();
        tracers.splice(i, 1);
      }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.ttl -= dt;
      sp.vel.y -= 16 * dt;
      sp.mesh.position.addScaledVector(sp.vel, dt);
      if (sp.ttl <= 0) {
        scene.remove(sp.mesh);
        sparks.splice(i, 1);
      }
    }
    for (let i = dustPuffs.length - 1; i >= 0; i--) {
      const dp = dustPuffs[i];
      dp.ttl -= dt;
      dp.mesh.position.addScaledVector(dp.vel, dt);
      const life = Math.max(0, dp.ttl / dp.maxTtl);
      dp.mesh.scale.setScalar(1 + (1 - life) * 2.2);
      (dp.mesh.material as THREE.MeshBasicMaterial).opacity = life * 0.4;
      if (dp.ttl <= 0) {
        scene.remove(dp.mesh);
        (dp.mesh.material as THREE.Material).dispose();
        dustPuffs.splice(i, 1);
      }
    }

    if (!playerAlive && respawnTimer > 0) {
      respawnTimer = Math.max(0, respawnTimer - rawDt);
    }

    const cfg = getActiveWeapon();
    const st = getActiveWeaponState();
    const kb = profile.settings.keyBindings;
    const mobileActive = crossInput.shouldShowMobileControls(profile.settings.mobileControlsMode);

    if (st.fireCooldown > 0) st.fireCooldown = Math.max(0, st.fireCooldown - dt);
    st.heat = Math.max(0, st.heat - dt * 0.35);
    if (st.reloading) {
      st.reloadTimer -= dt;
      if (st.reloadTimer <= 0) {
        st.reloading = false;
        st.ammo = cfg.magSize;
      }
    }

    if (playerAlive) {
      if (slideCooldown > 0) slideCooldown = Math.max(0, slideCooldown - rawDt);

      const adsActive = mouseAdsDown || cp.ads;
      const adsScale = adsActive ? 0.65 : 1.0;
      if (cp.lookDeltaX !== 0 || cp.lookDeltaY !== 0) {
        yaw -= cp.lookDeltaX * adsScale;
        pitch = THREE.MathUtils.clamp(pitch - cp.lookDeltaY * adsScale, -1.42, 1.42);
      }

      if (cp.reloadJustPressed) startReload();
      if (cp.weaponNextJustPressed) switchWeapon((activeWeaponIdx + 1) % WEAPON_LIST.length);
      if (cp.weaponPrevJustPressed) switchWeapon((activeWeaponIdx - 1 + WEAPON_LIST.length) % WEAPON_LIST.length);

      // Consume one-shot jump & sprint/slide presses
      const jumpJustPressed = kbJumpJustPressed || cp.jumpJustPressed;
      const sprintJustPressed = kbSprintJustPressed || cp.sprintJustPressed;
      kbJumpJustPressed = false;
      kbSprintJustPressed = false;

      if (jumpJustPressed) {
        jumpBufferTimer = 0.11;
      }
      if (sprintJustPressed) {
        slideBufferTimer = 0.09;
      }

      _forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      _right.set(Math.cos(yaw), 0, -Math.sin(yaw));

      let inX = cp.moveX;
      let inZ = -cp.moveZ;
      if (keys.has(kb.forward) || keys.has('ArrowUp')) inZ += 1;
      if (keys.has(kb.backward) || keys.has('ArrowDown')) inZ -= 1;
      if (keys.has(kb.right) || keys.has('ArrowRight')) inX += 1;
      if (keys.has(kb.left) || keys.has('ArrowLeft')) inX -= 1;

      _moveDir.set(0, 0, 0).addScaledVector(_forward, inZ).addScaledVector(_right, inX);
      const moveLenSq = _moveDir.lengthSq();
      if (moveLenSq > 1) _moveDir.normalize();
      const isMovingInput = moveLenSq > 0.04;

      const crouchHeld = keys.has(kb.crouch) || keys.has('ControlLeft') || keys.has('ControlRight') || cp.crouch;
      const sprintHeld =
        keys.has(kb.sprint) ||
        (kb.sprint === 'ShiftLeft' && keys.has('ShiftRight')) ||
        cp.sprint;

      // Fixed-timestep physics accumulator with 60Hz snap (zero 30Hz judder or frame-drop tunneling)
      const snappedDt = Math.abs(dt - FIXED_DT) < 0.0015 && physicsAccum < 0.002 ? FIXED_DT : dt;
      physicsAccum = Math.min(physicsAccum + snappedDt, FIXED_DT * 4);
      let substeps = 0;
      while (physicsAccum >= FIXED_DT && substeps < 4) {
        physicsAccum = Math.max(0, physicsAccum - FIXED_DT);
        substeps++;
        const stepDt = FIXED_DT;
        prevPlayerPos.copy(playerPos);

        if (jumpBufferTimer > 0) jumpBufferTimer = Math.max(0, jumpBufferTimer - stepDt);
        if (jumpLockoutTimer > 0) jumpLockoutTimer = Math.max(0, jumpLockoutTimer - stepDt);
        if (slideBufferTimer > 0) slideBufferTimer = Math.max(0, slideBufferTimer - stepDt);

        // COMBINED SHIFT CONTROL (Sprint + Slide with 5s cooldown):
        // When slide is ready (cooldown <= 0) and player is moving + grounded: SHIFT triggers ONE smooth slide.
        // During the 5s cooldown (or when holding SHIFT): SHIFT performs normal sprinting while moving.
        if (
          slideBufferTimer > 0 &&
          isMovingInput &&
          grounded &&
          slideTimer <= 0 &&
          slideCooldown <= 0 &&
          !crouchHeld &&
          !adsActive
        ) {
          slideTimer = SLIDE_DURATION;
          slideCooldown = SLIDE_COOLDOWN_SEC;
          slideBufferTimer = 0;
          slideDir.copy(_moveDir).normalize();
          sound.play('slide', 0.85, 0.05);
        }

        const slidingNow = slideTimer > 0;
        const crouchedNow = slidingNow || crouchHeld || (wasCrouched && !canStandUp());
        const sprintingNow = sprintHeld && isMovingInput && !crouchedNow && !adsActive && !slidingNow;

        if (slidingNow) {
          slideTimer = Math.max(0, slideTimer - stepDt);
          const progress = 1 - slideTimer / SLIDE_DURATION;
          const easeOut = 1 - progress * progress * progress;
          const slideSpeed = 4.4 + 8.4 * easeOut;
          const slideBlend = 1 - Math.exp(-18 * stepDt);
          playerVel.x = THREE.MathUtils.lerp(playerVel.x, slideDir.x * slideSpeed, slideBlend);
          playerVel.z = THREE.MathUtils.lerp(playerVel.z, slideDir.z * slideSpeed, slideBlend);
        } else {
          const targetSpeed = crouchedNow ? 3.9 : sprintingNow ? 9.6 : adsActive ? 4.4 : 6.7;
          const targetVx = _moveDir.x * targetSpeed;
          const targetVz = _moveDir.z * targetSpeed;
          // Separate crisp ground accel / counter-strafe / stopping friction & smooth air control
          let rate: number;
          if (grounded) {
            if (!isMovingInput) {
              rate = 14.5; // crisp stop without skating
            } else {
              const dot = playerVel.x * _moveDir.x + playerVel.z * _moveDir.z;
              rate = dot < 0 ? 21.0 : 17.5; // snappy counter-strafe & smooth ramp-up
            }
          } else {
            rate = isMovingInput ? 5.5 : 1.2; // responsive air steering while preserving jump momentum
          }
          const velDamp = 1 - Math.exp(-rate * stepDt);
          playerVel.x = THREE.MathUtils.lerp(playerVel.x, targetVx, velDamp);
          playerVel.z = THREE.MathUtils.lerp(playerVel.z, targetVz, velDamp);
          if (!isMovingInput && grounded && Math.hypot(playerVel.x, playerVel.z) < 0.05) {
            playerVel.x = 0;
            playerVel.z = 0;
          }
        }

        if (grounded && jumpLockoutTimer <= 0) coyoteTimer = 0.10;
        else coyoteTimer = Math.max(0, coyoteTimer - stepDt);

        // Edge-triggered jump with coyote time & jump buffer (zero double-jump / zero sky-flying!)
        if (jumpBufferTimer > 0 && coyoteTimer > 0 && jumpLockoutTimer <= 0) {
          playerVel.y = JUMP_SPEED;
          grounded = false;
          wasGrounded = false;
          coyoteTimer = 0;
          jumpBufferTimer = 0;
          jumpLockoutTimer = 0.14;
          slideTimer = 0;
        }

        // Apply gravity & clamp vertical velocity to sane physical bounds
        playerVel.y = Math.max(-32.0, Math.min(JUMP_SPEED, playerVel.y - GRAVITY * stepDt));

        const prevVelY = playerVel.y;
        const stepWasGrounded = grounded && jumpLockoutTimer <= 0;

        if (physics.isReady()) {
          const res = physics.movePlayer(
            playerPos.x,
            playerPos.y,
            playerPos.z,
            playerVel.x * stepDt,
            playerVel.y * stepDt,
            playerVel.z * stepDt,
            crouchedNow,
            stepWasGrounded
          );
          if (res.hitWall) {
            // Project out only the velocity pointing INTO the wall so sliding along walls stays silky-smooth
            const vn = playerVel.x * res.wallNormalX + playerVel.z * res.wallNormalZ;
            if (vn < 0) {
              playerVel.x -= vn * res.wallNormalX;
              playerVel.z -= vn * res.wallNormalZ;
            }
          }
          if (slidingNow && res.blockedSlide) {
            slideTimer = 0;
          }
          playerPos.set(res.x, res.y, res.z);
          if (res.hitCeiling && playerVel.y > 0) {
            playerVel.y = 0;
          }
          grounded = jumpLockoutTimer > 0 ? false : res.grounded;
          if (grounded && playerVel.y < 0) {
            playerVel.y = 0;
          }
        } else {
          const activeHeight = crouchedNow ? EYE_CROUCH + 0.08 : EYE_STAND + 0.08;
          const nx = playerPos.x + playerVel.x * stepDt;
          if (!collidesAt(nx, playerPos.y, playerPos.z, activeHeight)) playerPos.x = nx;
          else playerVel.x = 0;

          const nz = playerPos.z + playerVel.z * stepDt;
          if (!collidesAt(playerPos.x, playerPos.y, nz, activeHeight)) playerPos.z = nz;
          else playerVel.z = 0;

          const floorY = mapData.getTerrainHeight(playerPos.x, playerPos.z);
          const ny = playerPos.y + playerVel.y * stepDt;
          if (ny <= floorY && playerVel.y <= 0) {
            playerPos.y = floorY;
            playerVel.y = 0;
            grounded = true;
          } else if (!collidesAt(playerPos.x, ny, playerPos.z, activeHeight)) {
            playerPos.y = ny;
            grounded = false;
          } else {
            if (playerVel.y < 0) grounded = true;
            playerVel.y = 0;
          }
        }

        if (!wasGrounded && grounded && prevVelY < -3.5) {
          const impact = Math.min(1.5, Math.abs(prevVelY) / 8);
          viewmodel.triggerLandingImpact(impact);
          landDip = Math.min(0.11, 0.055 * impact);
          sound.play('step', 0.45, 0.1);
        }
        wasGrounded = grounded;
        wasCrouched = crouchedNow;
      }
      if (substeps === 4) {
        physicsAccum = Math.min(physicsAccum, FIXED_DT);
      }

      const sliding = slideTimer > 0;
      const crouched = sliding || crouchHeld || (wasCrouched && !canStandUp());
      const sprinting = sprintHeld && isMovingInput && !crouched && !adsActive && !sliding;
      const horizSpeed = Math.hypot(playerVel.x, playerVel.z);

      // Smooth render interpolation between fixed physics steps (eliminates 60/120/144Hz camera micro-stutter)
      const interpAlpha = substeps > 0 && physicsAccum < 1e-4 ? 1 : Math.max(0, Math.min(1, physicsAccum / FIXED_DT));
      renderPlayerPos.lerpVectors(prevPlayerPos, playerPos, interpAlpha);

      // Subtle first-person head-bob, strafe roll tilt, and landing dip
      const bobActive = grounded && !sliding && horizSpeed > 0.6;
      const targetBobAmp = bobActive
        ? (adsActive ? 0.008 : sprinting ? 0.042 : crouched ? 0.016 : 0.024) * Math.min(1, horizSpeed / 5.5)
        : 0;
      headBobAmount = THREE.MathUtils.lerp(headBobAmount, targetBobAmp, 1 - Math.exp(-12 * dt));
      if (bobActive) {
        headBobPhase += dt * (sprinting ? 12.2 : crouched ? 6.8 : 8.8);
      }
      const bobOffsetY = Math.sin(headBobPhase * 2) * headBobAmount;
      landDip = THREE.MathUtils.lerp(landDip, 0, 1 - Math.exp(-14 * dt));

      // Smooth exponential eye-height & camera roll (slide tilt + subtle strafe lean)
      const eyeDamp = 1 - Math.exp(-15 * dt);
      const targetEye = sliding ? EYE_CROUCH - 0.06 : crouched ? EYE_CROUCH : EYE_STAND;
      currentEyeY = THREE.MathUtils.lerp(currentEyeY, targetEye, eyeDamp);
      const strafeRoll = sliding ? 0.062 : adsActive ? 0 : THREE.MathUtils.clamp(-inX, -1, 1) * 0.016;
      cameraRoll = THREE.MathUtils.lerp(cameraRoll, strafeRoll, 1 - Math.exp(-12 * dt));

      camera.position.set(
        renderPlayerPos.x,
        renderPlayerPos.y + currentEyeY + bobOffsetY - landDip,
        renderPlayerPos.z
      );
      camera.rotation.order = 'YXZ';
      camera.rotation.set(pitch, yaw, cameraRoll);

      // Keep shadow frustum centered around player for crisp shadows & high performance
      mapManager.updateShadowTarget(renderPlayerPos.x, renderPlayerPos.y, renderPlayerPos.z);

      if (grounded && !sliding && horizSpeed > 1.8) {
        stepAccum += horizSpeed * dt;
        if (stepAccum > (sprinting ? 2.5 : 2.1)) {
          stepAccum = 0;
          sound.play('step', sprinting ? 0.42 : 0.28, 0.14);
        }
      }

      const wantsFire = cfg.automatic
        ? mouseFireDown || cp.fire
        : mouseFireJustPressed || cp.fireJustPressed;
      if (wantsFire) fireActiveWeapon(adsActive);
      mouseFireJustPressed = false;

      const adsBlend = viewmodel.update(dt, cfg, st, adsActive, horizSpeed, sprinting, sliding, grounded);
      const targetFov =
        THREE.MathUtils.lerp(profile.settings.fov, cfg.adsFov, adsBlend) + (sliding ? 5 : sprinting ? 3.5 : 0);
      if (Math.abs(camera.fov - targetFov) > 0.04) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-14 * dt));
        camera.updateProjectionMatrix();
      }

      currentStance = sliding ? 'SLIDE' : crouched ? 'CROUCH' : sprinting ? 'SPRINT' : 'STAND';
      const spreadPx = (adsActive ? 4 : 7) + horizSpeed * 0.55 + st.heat * 6;
      hud.updateHud(rawDt, {
        hp,
        stance: currentStance,
        slideCooldown,
        slideCooldownMax: SLIDE_COOLDOWN_SEC,
        weapon: cfg,
        ammo: st.ammo,
        reloading: st.reloading,
        reloadProgress: st.reloading ? 1 - st.reloadTimer / cfg.reloadTime : 0,
        heat: st.heat,
        spreadPx,
        scoped: cfg.id === 'sniper' && adsBlend > 0.72,
        slowmoActive: slowmoTimer > 0,
        pointerLocked,
        mobileActive,
        respawnTimer: 0,
        timeRemaining,
        overtime,
        targetScore,
        mapName: MAP_SPECS[currentMapId].name,
        stats,
      });
    } else {
      kbJumpJustPressed = false;
      kbSprintJustPressed = false;
      hud.updateHud(rawDt, {
        hp: 0,
        stance: 'DOWN',
        slideCooldown: 0,
        slideCooldownMax: SLIDE_COOLDOWN_SEC,
        weapon: cfg,
        ammo: st.ammo,
        reloading: false,
        reloadProgress: 0,
        heat: 0,
        spreadPx: 8,
        scoped: false,
        slowmoActive: false,
        pointerLocked,
        mobileActive,
        respawnTimer,
        timeRemaining,
        overtime,
        targetScore,
        mapName: MAP_SPECS[currentMapId].name,
        stats,
      });
    }

    net.tick(rawDt, playerPos.x, playerPos.y, playerPos.z, yaw, pitch, currentStance, cfg.id, playerAlive);
    if (net.getIsHost()) {
      botManager.update(dt, net.getRoom(), {
        id: net.localId,
        team: myTeam,
        x: playerPos.x,
        y: playerPos.y,
        z: playerPos.z,
        alive: playerAlive,
        crouched: currentStance === 'CROUCH' || currentStance === 'SLIDE',
      });
    }
    remotePlayers.update(dt);
    hud.updateScoreboard(tabDown || cp.scoreboardHeld, net.getRoom(), net.localId);
  };

  const syncGameHandle = () => {
    if (!window.game) return;
    const cfg = getActiveWeapon();
    const st = getActiveWeaponState();
    const room = net.getRoom();
    const connected = room ? room.players.filter((p) => p.connected) : [];
    const botCount = connected.filter((p) => p.isBot).length;
    window.game.state = {
      screen,
      authMode: profile.authMode,
      mode: 'tdm',
      source: room?.source ?? currentSource,
      config: room?.config ?? selectedConfig,
      mapId: currentMapId,
      characterId: profile.characterId,
      roomCode: room?.roomCode ?? '',
      playerId: profile.playerId,
      isHost: net.getIsHost(),
      botsEnabled: Boolean(room?.botsEnabled) || botCount > 0,
      botCount,
      connectedPlayers: connected.length,
      onlinePlayersTotal: Math.max(cloudPresenceList.length, net.getOnlinePeers().length + (profile.authMode !== 'none' ? 1 : 0)),
      teamACount: connected.filter((p) => p.team === 'alpha').length,
      teamBCount: connected.filter((p) => p.team === 'bravo').length,
      myTeam,
      score: stats.kills,
      lives: playerAlive ? 1 : 0,
      hp: Math.ceil(hp),
      ammo: st.ammo,
      weapon: cfg.id,
      weaponSkin: profile.equippedWeaponSkins[cfg.id],
      coins: profile.coins,
      timeRemaining: Math.ceil(timeRemaining),
      overtime,
      lightingMode: mapData.isNight ? 'NIGHTTIME' : 'DAYTIME',
      controllerConnected: crossInput.controllerConnected,
      player: {
        x: Number(playerPos.x.toFixed(2)),
        y: Number(playerPos.y.toFixed(2)),
        z: Number(playerPos.z.toFixed(2)),
        yaw: Number(yaw.toFixed(3)),
        pitch: Number(pitch.toFixed(3)),
        stance: currentStance,
      },
      stats: { ...stats },
    };
  };

  window.game = {
    state: {
      screen: 'login',
      authMode: 'none',
      mode: 'tdm',
      source: 'bots',
      config: '4v4',
      mapId: 'modern_city',
      characterId: profile.characterId,
      roomCode: '',
      playerId: profile.playerId,
      isHost: false,
      botsEnabled: false,
      botCount: 0,
      connectedPlayers: 0,
      onlinePlayersTotal: 0,
      teamACount: 0,
      teamBCount: 0,
      myTeam: 'alpha',
      score: 0,
      lives: 1,
      hp: 100,
      ammo: 30,
      weapon: 'ar',
      weaponSkin: profile.equippedWeaponSkins.ar,
      coins: profile.coins,
      timeRemaining: TDM_CONFIGS['4v4'].durationSec,
      overtime: false,
      lightingMode: 'DAYTIME',
      controllerConnected: false,
      player: { x: 0, y: 0, z: 34, yaw: 0, pitch: 0, stance: 'STAND' },
      stats: { ...stats },
    },
    sim(seconds: number) {
      const steps = Math.max(1, Math.round(seconds * 60));
      for (let i = 0; i < steps; i++) stepSimulation(1 / 60);
      syncGameHandle();
    },
    pause: pauseGame,
    resume: resumeGame,
    navigate: navigateTo,
    enterAsGuest: () => void enterAsGuest(),
    selectWeapon(weaponId: WeaponId) {
      profile.primaryWeapon = weaponId;
      profile.characterId = getCharacterForWeapon(weaponId);
      profile.equippedWeaponSkin = profile.equippedWeaponSkins[weaponId];
      const idx = Math.max(0, WEAPON_LIST.findIndex((w) => w.id === weaponId));
      activeWeaponIdx = idx;
      viewmodel.selectWeapon(weaponId);
      applyEquippedCosmetics();
      net.setLocalProfile(profile);
      void saveProfile(profile);
      hud.syncProfile(profile);
      syncGameHandle();
    },
    startPublicMatchmaking(cfg?: TdmConfigId, mapId?: MapId) {
      const c = cfg ?? selectedConfig;
      const m = mapId ?? currentMapId;
      switchActiveMap(m);
      net.startPublicMatchmaking(c, m);
      syncGameHandle();
    },
    async createPrivateRoom(cfg?: TdmConfigId, mapId?: MapId, roomName?: string, password?: string) {
      const c = cfg ?? selectedConfig;
      const m = mapId ?? currentMapId;
      switchActiveMap(m);
      const code = await net.createPrivateRoom({
        roomName: roomName ?? `${profile.callsign}'S ROOM`,
        config: c,
        mapId: m,
        password,
      });
      syncGameHandle();
      return code;
    },
    startBotMatch(opts?: Partial<BotMatchOptions>) {
      const cfg = opts?.config ?? '4v4';
      const spec = TDM_CONFIGS[cfg];
      const team = opts?.playerTeam ?? 'alpha';
      const full: BotMatchOptions = {
        config: cfg,
        difficulty: opts?.difficulty ?? 'normal',
        playerTeam: team,
        botsTeamA: opts?.botsTeamA ?? (team === 'alpha' ? spec.maxTeamA - 1 : spec.maxTeamA),
        botsTeamB: opts?.botsTeamB ?? (team === 'bravo' ? spec.maxTeamB - 1 : spec.maxTeamB),
        mapId: opts?.mapId ?? currentMapId,
      };
      lastBotOpts = full;
      switchActiveMap(full.mapId);
      net.startBotMatch(full);
      syncGameHandle();
    },
    startOfflineMatch(opts?: Partial<OfflineMatchOptions>) {
      const full: OfflineMatchOptions = {
        config: opts?.config ?? '4v4',
        playerTeam: opts?.playerTeam ?? 'alpha',
        mapId: opts?.mapId ?? currentMapId,
      };
      lastOfflineOpts = full;
      switchActiveMap(full.mapId);
      net.startOfflineMatch(full);
      syncGameHandle();
    },
    async joinRoom(roomCode: string, password?: string) {
      await net.joinByRoomCode(roomCode, password ?? '');
      syncGameHandle();
    },
    assignTeam(playerId: string, team: TeamId) {
      const res = net.assignPlayerTeam(playerId, team);
      syncGameHandle();
      return res.ok;
    },
    startMatch() {
      const ok = net.startMatch();
      syncGameHandle();
      return ok;
    },
  };

  const timer = new THREE.Timer();
  const animate = (time?: number) => {
    requestAnimationFrame(animate);
    timer.update(time);
    const dt = Math.min(timer.getDelta(), 0.05);
    stepSimulation(dt);
    syncGameHandle();
    if (bloomPass.enabled) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
    (window.game as unknown as Record<string, unknown>).perf = {
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      grounded,
      velY: Number(playerVel.y.toFixed(2)),
      slideCooldown: Number(slideCooldown.toFixed(2)),
    };
  };
  requestAnimationFrame(animate);
}

bootstrap().catch((error: unknown) => {
  const raw = error instanceof Error ? error.message : String(error);
  const message = /webgl|context/i.test(raw)
    ? 'This browser could not create a 3D graphics context. Enable hardware acceleration or try Chrome, Edge or Firefox.'
    : /fetch|load|network|module|import/i.test(raw)
      ? 'Some game files could not be downloaded. Check the connection and press Reload game.'
      : `The game could not start on this browser (${raw.slice(0, 140)}).`;
  reportStartupFailure(message);
});

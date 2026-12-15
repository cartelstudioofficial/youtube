import * as THREE from 'three';
import type { BotDifficulty, ColliderBox, NetworkPlayer, RoomState, StanceType, TeamId, WeaponId } from './types';

interface BotAiState {
  waypoint: THREE.Vector3;
  waypointTimer: number;
  strafeDir: number;
  strafeTimer: number;
  crouchTimer: number;
  fireCooldown: number;
  burstLeft: number;
  burstPause: number;
  reactionTimer: number;
  targetId: string | null;
  lastTargetPos: THREE.Vector3 | null;
  memoryTimer: number;
  lastPos: THREE.Vector3;
  stuckTimer: number;
  syncAccum: number;
  velX: number;
  velZ: number;
}

export interface BotCallbacks {
  raycastWorldDistance: (origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number) => number;
  onBotState: (
    id: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    stance: StanceType,
    weapon: WeaponId,
    alive: boolean
  ) => void;
  onBotFire: (
    id: string,
    team: TeamId,
    weapon: WeaponId,
    from: [number, number, number],
    to: [number, number, number]
  ) => void;
  onBotHit: (shooterId: string, targetId: string, damage: number, headshot: boolean, weapon: WeaponId) => void;
}

interface TargetCandidate {
  id: string;
  team: TeamId;
  x: number;
  y: number;
  z: number;
  crouched: boolean;
}

const BOT_RADIUS = 0.42;
const BOT_HEIGHT = 1.72;
const ARENA_LIMIT = 34.5;

const DIFFICULTY_TUNING: Record<
  BotDifficulty,
  { reactionMin: number; reactionMax: number; spreadMult: number; damageMult: number; speedMult: number; pauseMult: number }
> = {
  easy: {
    reactionMin: 0.55,
    reactionMax: 0.85,
    spreadMult: 1.55,
    damageMult: 0.78,
    speedMult: 0.88,
    pauseMult: 1.35,
  },
  normal: {
    reactionMin: 0.28,
    reactionMax: 0.52,
    spreadMult: 1.0,
    damageMult: 1.0,
    speedMult: 1.0,
    pauseMult: 1.0,
  },
  hard: {
    reactionMin: 0.14,
    reactionMax: 0.26,
    spreadMult: 0.62,
    damageMult: 1.18,
    speedMult: 1.12,
    pauseMult: 0.72,
  },
};

const WEAPON_PROFILES: Record<
  WeaponId,
  {
    fireInterval: number;
    burstMin: number;
    burstMax: number;
    pauseMin: number;
    pauseMax: number;
    spread: number;
    damageBody: number;
    damageHead: number;
    preferredDist: number;
    maxRange: number;
  }
> = {
  ar: {
    fireInterval: 0.135,
    burstMin: 3,
    burstMax: 6,
    pauseMin: 0.35,
    pauseMax: 0.72,
    spread: 0.052,
    damageBody: 18,
    damageHead: 36,
    preferredDist: 16,
    maxRange: 44,
  },
  shotgun: {
    fireInterval: 0.78,
    burstMin: 1,
    burstMax: 2,
    pauseMin: 0.42,
    pauseMax: 0.85,
    spread: 0.078,
    damageBody: 34,
    damageHead: 56,
    preferredDist: 9,
    maxRange: 24,
  },
  smg: {
    fireInterval: 0.092,
    burstMin: 4,
    burstMax: 8,
    pauseMin: 0.30,
    pauseMax: 0.62,
    spread: 0.062,
    damageBody: 14,
    damageHead: 26,
    preferredDist: 12,
    maxRange: 34,
  },
  sniper: {
    fireInterval: 1.35,
    burstMin: 1,
    burstMax: 1,
    pauseMin: 0.65,
    pauseMax: 1.15,
    spread: 0.024,
    damageBody: 54,
    damageHead: 95,
    preferredDist: 28,
    maxRange: 68,
  },
};

export class BotManager {
  private colliders: ColliderBox[];
  private waypoints: THREE.Vector3[] = [];
  private arenaLimit = 61.5;
  private getTerrainHeight: (x: number, z: number) => number = () => 0;
  private readonly callbacks: BotCallbacks;
  private readonly aiStates = new Map<string, BotAiState>();
  private difficulty: BotDifficulty = 'normal';

  private readonly tmpEye = new THREE.Vector3();
  private readonly tmpTargetEye = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();

  constructor(
    colliders: ColliderBox[],
    patrolPoints: THREE.Vector3[],
    callbacks: BotCallbacks,
    arenaLimit = 64,
    getTerrainHeight: (x: number, z: number) => number = () => 0
  ) {
    this.colliders = colliders;
    this.callbacks = callbacks;
    this.setMapData(colliders, patrolPoints, arenaLimit, getTerrainHeight);
  }

  public setMapData(
    colliders: ColliderBox[],
    patrolPoints: THREE.Vector3[],
    arenaLimit = 64,
    getTerrainHeight: (x: number, z: number) => number = () => 0
  ): void {
    this.colliders = colliders;
    this.arenaLimit = Math.max(30, arenaLimit - 2.5);
    this.getTerrainHeight = getTerrainHeight;
    this.waypoints = [
      ...patrolPoints.map((p) => p.clone()),
      new THREE.Vector3(0, 0, 24),
      new THREE.Vector3(0, 0, -24),
      new THREE.Vector3(-20, 0, 22),
      new THREE.Vector3(20, 0, 22),
      new THREE.Vector3(-20, 0, -22),
      new THREE.Vector3(20, 0, -22),
      new THREE.Vector3(-34, 0, 0),
      new THREE.Vector3(34, 0, 0),
      new THREE.Vector3(0, 0, 0),
    ];
  }

  public setDifficulty(diff: BotDifficulty): void {
    this.difficulty = diff;
  }

  public clear(): void {
    this.aiStates.clear();
  }

  public resetForMatch(players: NetworkPlayer[], difficulty: BotDifficulty = 'normal'): void {
    this.difficulty = difficulty;
    this.aiStates.clear();
    for (const p of players) {
      if (p.isBot) {
        this.aiStates.set(p.id, this.createState(p));
      }
    }
  }

  public onBotRespawn(botId: string, x: number, y: number, z: number): void {
    const st = this.aiStates.get(botId);
    if (!st) return;
    const tune = DIFFICULTY_TUNING[this.difficulty];
    st.lastPos.set(x, y, z);
    st.targetId = null;
    st.lastTargetPos = null;
    st.memoryTimer = 0;
    st.stuckTimer = 0;
    st.reactionTimer = tune.reactionMin;
    st.burstLeft = 0;
    st.burstPause = 0.2;
    st.waypoint = this.pickWaypoint(x, z, null);
    st.waypointTimer = 4 + Math.random() * 4;
    st.velX = 0;
    st.velZ = 0;
  }

  private createState(p: NetworkPlayer): BotAiState {
    const tune = DIFFICULTY_TUNING[this.difficulty];
    const wp = this.pickWaypoint(p.x, p.z, p.team);
    return {
      waypoint: wp,
      waypointTimer: 4 + Math.random() * 4,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeTimer: 0.9 + Math.random() * 1.1,
      crouchTimer: 0,
      fireCooldown: 0.2 + Math.random() * 0.3,
      burstLeft: 0,
      burstPause: 0,
      reactionTimer: tune.reactionMin + Math.random() * (tune.reactionMax - tune.reactionMin),
      targetId: null,
      lastTargetPos: null,
      memoryTimer: 0,
      lastPos: new THREE.Vector3(p.x, p.y, p.z),
      stuckTimer: 0,
      syncAccum: Math.random() * 0.05,
      velX: 0,
      velZ: 0,
    };
  }

  private pickWaypoint(curX: number, curZ: number, team: TeamId | null): THREE.Vector3 {
    let best = this.waypoints[Math.floor(Math.random() * this.waypoints.length)];
    for (let tries = 0; tries < 6; tries++) {
      const candidate = this.waypoints[Math.floor(Math.random() * this.waypoints.length)];
      const dist = Math.hypot(candidate.x - curX, candidate.z - curZ);
      if (dist < 6) continue;
      if (team === 'alpha' && candidate.z > 18 && Math.random() < 0.7) continue;
      if (team === 'bravo' && candidate.z < -18 && Math.random() < 0.7) continue;
      best = candidate;
      break;
    }
    return best.clone();
  }

  private collidesAt(x: number, z: number): boolean {
    if (Math.abs(x) > this.arenaLimit || Math.abs(z) > this.arenaLimit) return true;
    const r = BOT_RADIUS;
    const groundY = this.getTerrainHeight(x, z);
    const topY = groundY + BOT_HEIGHT;
    for (const c of this.colliders) {
      if (topY <= c.minY + 0.04 || groundY >= c.maxY - 0.04) continue;
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        return true;
      }
    }
    return false;
  }

  private hasLineOfSight(
    fromX: number,
    fromY: number,
    fromZ: number,
    toX: number,
    toY: number,
    toZ: number,
    maxDist: number
  ): { visible: boolean; dist: number } {
    this.tmpEye.set(fromX, fromY, fromZ);
    this.tmpTargetEye.set(toX, toY, toZ);
    this.tmpDir.subVectors(this.tmpTargetEye, this.tmpEye);
    const dist = this.tmpDir.length();
    if (dist < 0.1 || dist > maxDist) return { visible: false, dist };
    this.tmpDir.divideScalar(dist);
    const wallDist = this.callbacks.raycastWorldDistance(this.tmpEye, this.tmpDir, dist);
    return { visible: wallDist >= dist - 0.25, dist };
  }

  public update(
    dt: number,
    room: RoomState | null,
    localPlayer: { id: string; team: TeamId; x: number; y: number; z: number; alive: boolean; crouched: boolean }
  ): void {
    if (!room || room.phase !== 'playing') return;
    const tune = DIFFICULTY_TUNING[room.botDifficulty ?? this.difficulty];

    const candidates: TargetCandidate[] = [];
    for (const p of room.players) {
      if (!p.connected || !p.alive) continue;
      if (p.id === localPlayer.id) {
        if (localPlayer.alive) {
          candidates.push({
            id: localPlayer.id,
            team: localPlayer.team,
            x: localPlayer.x,
            y: localPlayer.y,
            z: localPlayer.z,
            crouched: localPlayer.crouched,
          });
        }
      } else {
        candidates.push({
          id: p.id,
          team: p.team,
          x: p.x,
          y: p.y,
          z: p.z,
          crouched: p.stance === 'CROUCH' || p.stance === 'SLIDE',
        });
      }
    }

    for (const bot of room.players) {
      if (!bot.isBot || !bot.connected) continue;
      let st = this.aiStates.get(bot.id);
      if (!st) {
        st = this.createState(bot);
        this.aiStates.set(bot.id, st);
      }
      if (!bot.alive) continue;

      const profile = WEAPON_PROFILES[bot.weapon] ?? WEAPON_PROFILES.ar;
      const botEyeY = bot.y + (bot.stance === 'CROUCH' ? 1.0 : 1.56);

      let visibleTarget: TargetCandidate | null = null;
      let visibleDist = Infinity;

      for (const c of candidates) {
        if (c.team === bot.team || c.id === bot.id) continue;
        const tY = c.y + (c.crouched ? 0.92 : 1.42);
        const los = this.hasLineOfSight(bot.x, botEyeY, bot.z, c.x, tY, c.z, profile.maxRange);
        if (los.visible) {
          const scoreDist = c.id === st.targetId ? los.dist * 0.82 : los.dist;
          if (scoreDist < visibleDist) {
            visibleDist = scoreDist;
            visibleTarget = c;
          }
        }
      }

      if (visibleTarget) {
        if (st.targetId !== visibleTarget.id) {
          st.targetId = visibleTarget.id;
          st.reactionTimer = tune.reactionMin + Math.random() * (tune.reactionMax - tune.reactionMin);
        }
        st.lastTargetPos = new THREE.Vector3(visibleTarget.x, visibleTarget.y, visibleTarget.z);
        st.memoryTimer = 2.0;
      } else if (st.memoryTimer > 0) {
        st.memoryTimer = Math.max(0, st.memoryTimer - dt);
        if (st.memoryTimer <= 0) {
          st.targetId = null;
          st.lastTargetPos = null;
        }
      }

      let moveX = 0;
      let moveZ = 0;
      let desiredYaw = bot.yaw;
      let stance: StanceType = 'STAND';

      if (visibleTarget) {
        const dx = visibleTarget.x - bot.x;
        const dz = visibleTarget.z - bot.z;
        const dist = Math.hypot(dx, dz) || 1;
        desiredYaw = Math.atan2(-dx, -dz);

        st.strafeTimer -= dt;
        if (st.strafeTimer <= 0) {
          st.strafeDir = Math.random() < 0.5 ? -1 : 1;
          st.strafeTimer = 0.75 + Math.random() * 1.1;
          if (Math.random() < 0.22) {
            st.crouchTimer = 0.65 + Math.random() * 0.7;
          }
        }
        if (st.crouchTimer > 0) {
          st.crouchTimer = Math.max(0, st.crouchTimer - dt);
          stance = 'CROUCH';
        }

        const fwdX = dx / dist;
        const fwdZ = dz / dist;
        const rightX = -fwdZ;
        const rightZ = fwdX;

        let radial = 0;
        if (dist > profile.preferredDist + 5) radial = 0.65;
        else if (dist < profile.preferredDist - 4) radial = -0.55;

        moveX = rightX * st.strafeDir * 0.85 + fwdX * radial;
        moveZ = rightZ * st.strafeDir * 0.85 + fwdZ * radial;
      } else {
        st.crouchTimer = 0;
        const goal = st.lastTargetPos ?? st.waypoint;
        const dx = goal.x - bot.x;
        const dz = goal.z - bot.z;
        const dist = Math.hypot(dx, dz);

        st.waypointTimer -= dt;
        if (dist < 2.2 || st.waypointTimer <= 0) {
          if (st.lastTargetPos) {
            st.lastTargetPos = null;
            st.memoryTimer = 0;
          }
          st.waypoint = this.pickWaypoint(bot.x, bot.z, bot.team);
          st.waypointTimer = 5 + Math.random() * 4;
        }

        if (dist > 0.2) {
          moveX = dx / dist;
          moveZ = dz / dist;
          desiredYaw = Math.atan2(-moveX, -moveZ);
          stance = dist > 10 ? 'SPRINT' : 'STAND';
        }
      }

      const moveLen = Math.hypot(moveX, moveZ);
      let desiredVelX = 0;
      let desiredVelZ = 0;
      if (moveLen > 0.01) {
        moveX /= moveLen;
        moveZ /= moveLen;

        const probeDist = 1.15;
        if (this.collidesAt(bot.x + moveX * probeDist, bot.z + moveZ * probeDist)) {
          const leftX = -moveZ;
          const leftZ = moveX;
          const rightX = moveZ;
          const rightZ = -moveX;
          const leftBlocked = this.collidesAt(bot.x + leftX * probeDist, bot.z + leftZ * probeDist);
          const rightBlocked = this.collidesAt(bot.x + rightX * probeDist, bot.z + rightZ * probeDist);
          if (!leftBlocked && (rightBlocked || st.strafeDir < 0)) {
            moveX = leftX;
            moveZ = leftZ;
          } else if (!rightBlocked) {
            moveX = rightX;
            moveZ = rightZ;
          } else {
            moveX = -moveX;
            moveZ = -moveZ;
            st.waypoint = this.pickWaypoint(bot.x, bot.z, bot.team);
          }
        }

        const speed = (stance === 'CROUCH' ? 3.2 : stance === 'SPRINT' ? 6.6 : 5.1) * tune.speedMult;
        desiredVelX = moveX * speed;
        desiredVelZ = moveZ * speed;
      }

      const botAccel = 1 - Math.exp(-10 * dt);
      st.velX = THREE.MathUtils.lerp(st.velX, desiredVelX, botAccel);
      st.velZ = THREE.MathUtils.lerp(st.velZ, desiredVelZ, botAccel);

      const stepX = st.velX * dt;
      const stepZ = st.velZ * dt;
      if (Math.abs(stepX) > 1e-4) {
        if (!this.collidesAt(bot.x + stepX, bot.z)) bot.x += stepX;
        else st.velX = 0;
      }
      if (Math.abs(stepZ) > 1e-4) {
        if (!this.collidesAt(bot.x, bot.z + stepZ)) bot.z += stepZ;
        else st.velZ = 0;
      }
      bot.y = this.getTerrainHeight(bot.x, bot.z);

      for (const other of room.players) {
        if (other.id === bot.id || !other.alive || !other.connected) continue;
        const sdx = bot.x - other.x;
        const sdz = bot.z - other.z;
        const sdist = Math.hypot(sdx, sdz);
        if (sdist > 0.001 && sdist < 1.15) {
          const push = (1.15 - sdist) * 2.5 * dt;
          const px = bot.x + (sdx / sdist) * push;
          const pz = bot.z + (sdz / sdist) * push;
          if (!this.collidesAt(px, bot.z)) bot.x = px;
          if (!this.collidesAt(bot.x, pz)) bot.z = pz;
        }
      }

      if (!visibleTarget) {
        st.stuckTimer += dt;
        if (st.stuckTimer >= 0.75) {
          const movedDist = Math.hypot(bot.x - st.lastPos.x, bot.z - st.lastPos.z);
          st.lastPos.set(bot.x, bot.y, bot.z);
          st.stuckTimer = 0;
          if (movedDist < 0.45) {
            st.lastTargetPos = null;
            st.waypoint = this.pickWaypoint(bot.x, bot.z, bot.team);
            st.waypointTimer = 4 + Math.random() * 3;
            st.strafeDir *= -1;
          }
        }
      }

      let dyaw = desiredYaw - bot.yaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      const turnRate = visibleTarget ? 10.5 : 6.5;
      bot.yaw += dyaw * Math.min(1, dt * turnRate);
      bot.stance = stance;

      if (st.fireCooldown > 0) st.fireCooldown = Math.max(0, st.fireCooldown - dt);
      if (st.burstPause > 0) st.burstPause = Math.max(0, st.burstPause - dt);
      if (st.reactionTimer > 0) st.reactionTimer = Math.max(0, st.reactionTimer - dt);

      if (visibleTarget && st.reactionTimer <= 0 && st.fireCooldown <= 0 && st.burstPause <= 0 && Math.abs(dyaw) < 0.35) {
        if (st.burstLeft <= 0) {
          st.burstLeft =
            profile.burstMin + Math.floor(Math.random() * (profile.burstMax - profile.burstMin + 1));
        }

        this.fireBotShot(bot, visibleTarget, profile, tune.spreadMult, tune.damageMult);
        st.fireCooldown = profile.fireInterval;
        st.burstLeft -= 1;
        if (st.burstLeft <= 0) {
          st.burstPause = (profile.pauseMin + Math.random() * (profile.pauseMax - profile.pauseMin)) * tune.pauseMult;
        }
      }

      st.syncAccum += dt;
      if (st.syncAccum >= 0.033) {
        st.syncAccum = 0;
        this.callbacks.onBotState(
          bot.id,
          bot.x,
          bot.y,
          bot.z,
          bot.yaw,
          bot.pitch,
          bot.stance,
          bot.weapon,
          bot.alive
        );
      }
    }
  }

  private fireBotShot(
    bot: NetworkPlayer,
    target: TargetCandidate,
    profile: (typeof WEAPON_PROFILES)['ar'],
    spreadMult: number,
    damageMult: number
  ): void {
    const muzzleY = bot.y + (bot.stance === 'CROUCH' ? 0.96 : 1.48);
    const fwdX = -Math.sin(bot.yaw);
    const fwdZ = -Math.cos(bot.yaw);
    const from = new THREE.Vector3(bot.x + fwdX * 0.55, muzzleY, bot.z + fwdZ * 0.55);

    const aimY = target.y + (target.crouched ? 0.78 : 1.24);
    const aimPoint = new THREE.Vector3(target.x, aimY, target.z);
    const dir = aimPoint.clone().sub(from);
    const dist = dir.length();
    if (dist < 0.2) return;
    dir.divideScalar(dist);

    const spread = profile.spread * spreadMult * (1 + Math.min(0.6, dist / 45));
    dir.x += (Math.random() - 0.5) * spread * 2;
    dir.y += (Math.random() - 0.5) * spread * 1.6;
    dir.z += (Math.random() - 0.5) * spread * 2;
    dir.normalize();

    const wallDist = this.callbacks.raycastWorldDistance(from, dir, profile.maxRange + 10);

    const toTarget = new THREE.Vector3(target.x - from.x, aimY - from.y, target.z - from.z);
    const proj = toTarget.dot(dir);
    let hitTarget = false;
    let headshot = false;
    let endPt: THREE.Vector3;

    if (proj > 0.2 && proj < wallDist) {
      const closest = from.clone().addScaledVector(dir, proj);
      const horizErr = Math.hypot(closest.x - target.x, closest.z - target.z);
      const headY = target.y + (target.crouched ? 0.98 : 1.62);
      const bodyMaxY = target.y + (target.crouched ? 0.9 : 1.5);

      if (horizErr <= 0.27 && Math.abs(closest.y - headY) <= 0.28) {
        hitTarget = true;
        headshot = true;
        endPt = closest;
      } else if (horizErr <= 0.44 && closest.y >= target.y + 0.05 && closest.y <= bodyMaxY) {
        hitTarget = true;
        headshot = false;
        endPt = closest;
      } else {
        endPt = from.clone().addScaledVector(dir, Math.min(wallDist, dist + 6));
      }
    } else {
      endPt = from.clone().addScaledVector(dir, wallDist);
    }

    this.callbacks.onBotFire(
      bot.id,
      bot.team,
      bot.weapon,
      [from.x, from.y, from.z],
      [endPt.x, endPt.y, endPt.z]
    );

    if (hitTarget) {
      const dmg = Math.round((headshot ? profile.damageHead : profile.damageBody) * damageMult);
      this.callbacks.onBotHit(bot.id, target.id, dmg, headshot, bot.weapon);
    }
  }
}

import * as THREE from 'three';
import type { ColliderBox, NetworkPlayer, SpawnPoint, TeamId } from './types';

export type WorldRaycastFn = (origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number) => number;

const SPAWN_CLEAR_RADIUS = 0.85;
const SPAWN_STAND_HEIGHT = 1.95;

/**
 * Validates that a spawn point is inside playable bounds and does not overlap any solid collider.
 */
export function isSpawnPointValid(
  sp: SpawnPoint,
  colliders: ColliderBox[],
  arenaLimit: number
): boolean {
  const margin = 2.0;
  if (Math.abs(sp.x) > arenaLimit - margin || Math.abs(sp.z) > arenaLimit - margin) {
    return false;
  }
  const feetY = sp.y;
  const topY = sp.y + SPAWN_STAND_HEIGHT;
  for (const c of colliders) {
    if (topY <= c.minY + 0.05 || feetY >= c.maxY - 0.05) continue;
    if (
      sp.x + SPAWN_CLEAR_RADIUS > c.minX &&
      sp.x - SPAWN_CLEAR_RADIUS < c.maxX &&
      sp.z + SPAWN_CLEAR_RADIUS > c.minZ &&
      sp.z - SPAWN_CLEAR_RADIUS < c.maxZ
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Filters a list of spawn points to only valid unobstructed ones, grounding each on terrain.
 */
export function validateSpawnPoints(
  rawSpawns: SpawnPoint[],
  colliders: ColliderBox[],
  arenaLimit: number,
  getTerrainHeight: (x: number, z: number) => number
): SpawnPoint[] {
  const valid: SpawnPoint[] = [];
  for (const s of rawSpawns) {
    const groundedY = Math.max(s.y, getTerrainHeight(s.x, s.z));
    const candidate: SpawnPoint = { ...s, y: Number(groundedY.toFixed(2)) };
    if (isSpawnPointValid(candidate, colliders, arenaLimit)) {
      valid.push(candidate);
      continue;
    }
    // Try small radial nudge if slightly touching a prop
    let rescued = false;
    for (const [ox, oz] of [
      [1.8, 0], [-1.8, 0], [0, 1.8], [0, -1.8],
      [2.6, 2.6], [-2.6, 2.6], [2.6, -2.6], [-2.6, -2.6],
    ]) {
      const nx = s.x + ox;
      const nz = s.z + oz;
      const ny = Number(getTerrainHeight(nx, nz).toFixed(2));
      const nudged: SpawnPoint = { ...s, x: nx, y: ny, z: nz };
      if (isSpawnPointValid(nudged, colliders, arenaLimit)) {
        valid.push(nudged);
        rescued = true;
        break;
      }
    }
    if (!rescued) {
      // Skip blocked spawn
    }
  }
  return valid;
}

export class FairSpawnSelector {
  private spawns: SpawnPoint[] = [];
  private readonly lastUsedTime = new Map<number, number>();
  private readonly tmpFrom = new THREE.Vector3();
  private readonly tmpTo = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();

  public setSpawns(spawns: SpawnPoint[]): void {
    this.spawns = spawns;
    this.lastUsedTime.clear();
  }

  /**
   * Picks randomized, non-overlapping, well-separated initial spawns for all players at match start.
   * Works across 4v4, 3v3, 2v2, 1v1, 1v2, and 2v1.
   */
  public assignMatchStartSpawns(
    players: NetworkPlayer[]
  ): Record<string, { x: number; y: number; z: number; yaw: number }> {
    this.lastUsedTime.clear();
    const now = Date.now();
    const result: Record<string, { x: number; y: number; z: number; yaw: number }> = {};

    const alphaPool = this.spawns
      .map((sp, idx) => ({ sp, idx }))
      .filter((e) => e.sp.team === 'alpha');
    const bravoPool = this.spawns
      .map((sp, idx) => ({ sp, idx }))
      .filter((e) => e.sp.team === 'bravo');
    const flankPool = this.spawns
      .map((sp, idx) => ({ sp, idx }))
      .filter((e) => e.sp.team === 'flank');

    const shuffle = <T>(arr: T[]): T[] => {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    };

    const aOrder = shuffle(alphaPool.length > 0 ? alphaPool : flankPool);
    const bOrder = shuffle(bravoPool.length > 0 ? bravoPool : flankPool);
    const usedPositions: { x: number; z: number; team: TeamId }[] = [];

    // Assign Team A first (picking spread-out zones)
    let aCursor = 0;
    let bCursor = 0;
    for (const p of players) {
      const pool = p.team === 'alpha' ? aOrder : bOrder;
      let chosen = pool[(p.team === 'alpha' ? aCursor++ : bCursor++) % Math.max(1, pool.length)];

      // If multiple candidates exist, prefer one at least 4m from teammates and 28m+ from enemies
      let bestScore = -Infinity;
      for (const cand of pool) {
        let minMate = 999;
        let minEnemy = 999;
        for (const u of usedPositions) {
          const d = Math.hypot(cand.sp.x - u.x, cand.sp.z - u.z);
          if (u.team === p.team) minMate = Math.min(minMate, d);
          else minEnemy = Math.min(minEnemy, d);
        }
        const alreadyUsed = this.lastUsedTime.has(cand.idx) ? -500 : 0;
        const mateBonus = Math.min(minMate, 18) * 3.0;
        const enemyBonus = Math.min(minEnemy, 60) * 2.5;
        const sc = alreadyUsed + mateBonus + enemyBonus + Math.random() * 14;
        if (sc > bestScore) {
          bestScore = sc;
          chosen = cand;
        }
      }

      if (chosen) {
        this.lastUsedTime.set(chosen.idx, now);
        usedPositions.push({ x: chosen.sp.x, z: chosen.sp.z, team: p.team });
        result[p.id] = { x: chosen.sp.x, y: chosen.sp.y, z: chosen.sp.z, yaw: chosen.sp.yaw };
      } else {
        const fallbackZ = p.team === 'alpha' ? 42 : -42;
        result[p.id] = { x: 0, y: 0, z: fallbackZ, yaw: p.team === 'alpha' ? 0 : Math.PI };
      }
    }

    return result;
  }

  /**
   * Picks a random, fair, team-aware spawn point for a respawning player.
   * Avoids recent spawns, enemy proximity, enemy line-of-sight, and facing directly into an enemy.
   */
  public pickRespawn(
    team: TeamId,
    allPlayers: NetworkPlayer[],
    raycastDistFn?: WorldRaycastFn
  ): SpawnPoint {
    if (this.spawns.length === 0) {
      return { x: 0, y: 0, z: team === 'alpha' ? 40 : -40, yaw: team === 'alpha' ? 0 : Math.PI, team };
    }

    const now = Date.now();
    const aliveEnemies = allPlayers.filter((p) => p.connected && p.alive && p.team !== team);
    const aliveAllies = allPlayers.filter((p) => p.connected && p.alive && p.team === team);

    // Primary candidates: team's own spawns + flank spawns (weighted slightly below home spawns)
    const candidates = this.spawns
      .map((sp, idx) => ({ sp, idx }))
      .filter((e) => e.sp.team === team || e.sp.team === 'flank');

    const pool = candidates.length > 0 ? candidates : this.spawns.map((sp, idx) => ({ sp, idx }));

    const scored = pool.map(({ sp, idx }) => {
      let score = sp.team === team ? 22 : 8;

      // 1. Recent usage cooldown penalty (avoid repeating same spawn)
      const lastUsed = this.lastUsedTime.get(idx);
      if (lastUsed !== undefined) {
        const ageSec = (now - lastUsed) / 1000;
        if (ageSec < 8) score -= 95;
        else if (ageSec < 20) score -= 45 * (1 - (ageSec - 8) / 12);
      }

      // 2. Avoid stacking on top of teammates
      for (const ally of aliveAllies) {
        const d = Math.hypot(sp.x - ally.x, sp.z - ally.z);
        if (d < 2.8) score -= 180;
        else if (d < 6.0) score -= 25;
      }

      // 3. Enemy distance, Line-of-Sight, and facing-cone safety checks
      let minEnemyDist = 999;
      let visibleToEnemy = false;
      let facingEnemy = false;
      const fwdX = -Math.sin(sp.yaw);
      const fwdZ = -Math.cos(sp.yaw);

      for (const enemy of aliveEnemies) {
        const dx = enemy.x - sp.x;
        const dz = enemy.z - sp.z;
        const dist = Math.hypot(dx, dz);
        if (dist < minEnemyDist) minEnemyDist = dist;

        if (dist < 10) score -= 320;
        else if (dist < 18) score -= 140;
        else if (dist < 26) score -= 40;

        // Check direct facing cone within 32m
        if (dist > 0.1 && dist < 32) {
          const dot = (dx * fwdX + dz * fwdZ) / dist;
          if (dot > 0.65) {
            facingEnemy = true;
          }
        }

        // Raycast LOS from enemy eye to spawn eye
        if (raycastDistFn && dist < 58) {
          this.tmpFrom.set(enemy.x, enemy.y + 1.55, enemy.z);
          this.tmpTo.set(sp.x, sp.y + 1.55, sp.z);
          this.tmpDir.subVectors(this.tmpTo, this.tmpFrom);
          const len = this.tmpDir.length();
          if (len > 0.2) {
            this.tmpDir.divideScalar(len);
            const hitDist = raycastDistFn(this.tmpFrom, this.tmpDir, len);
            if (hitDist >= len - 0.35) {
              visibleToEnemy = true;
            }
          }
        }
      }

      if (visibleToEnemy) score -= 650;
      if (facingEnemy && visibleToEnemy) score -= 250;
      else if (facingEnemy) score -= 45;

      // Reward healthy distance from nearest enemy (diminishing returns beyond 55m)
      score += Math.min(minEnemyDist, 55) * 1.8;

      // Controlled randomness so spawns vary naturally across the map
      score += Math.random() * 18;

      return { sp, idx, score };
    });

    scored.sort((a, b) => b.score - a.score);

    // Pick randomly among the top 3 candidates that are within 28 points of the best
    const bestScore = scored[0].score;
    const topBand = scored.filter((s, i) => i < 3 && s.score >= bestScore - 28);
    const chosen = topBand[Math.floor(Math.random() * topBand.length)] ?? scored[0];

    this.lastUsedTime.set(chosen.idx, now);
    return chosen.sp;
  }
}

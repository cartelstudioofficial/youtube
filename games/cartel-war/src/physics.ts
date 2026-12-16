import type { ColliderBox } from './types';

type RapierApi = typeof import('@dimforge/rapier3d-compat').default;
type RapierWorld = import('@dimforge/rapier3d-compat').World;
type RapierController = import('@dimforge/rapier3d-compat').KinematicCharacterController;
type RapierRigidBody = import('@dimforge/rapier3d-compat').RigidBody;
type RapierCollider = import('@dimforge/rapier3d-compat').Collider;
let RAPIER: RapierApi | null = null;

export interface RampCollider {
  /** Center X, Z of ramp footprint */
  x: number;
  z: number;
  /** Width (along local X) and Length (along local Z) */
  width: number;
  length: number;
  /** Bottom elevation and top elevation */
  yLow: number;
  yHigh: number;
  /** Direction the ramp climbs toward: '+z' | '-z' | '+x' | '-x' */
  climbDir: '+z' | '-z' | '+x' | '-x';
}

export interface MovePlayerResult {
  x: number;
  y: number;
  z: number;
  grounded: boolean;
  hitCeiling: boolean;
  hitWall: boolean;
  wallNormalX: number;
  wallNormalZ: number;
  blockedSlide: boolean;
}

const PLAYER_RADIUS = 0.42;
const STAND_HALF_HEIGHT = 0.48; // total height = 2*0.48 + 2*0.42 = 1.80m
const CROUCH_HALF_HEIGHT = 0.14; // total height = 2*0.14 + 2*0.42 = 1.12m
const SKIN_OFFSET = 0.02; // Matches Rapier character controller offset so capsule never embeds in ground trimesh

export class PhysicsWorld {
  private initialized = false;
  private world: RapierWorld | null = null;
  private controller: RapierController | null = null;
  private playerBody: RapierRigidBody | null = null;
  private playerCollider: RapierCollider | null = null;
  private currentHalfHeight = STAND_HALF_HEIGHT;
  private arenaLimit = 62;
  private terrainFn: (x: number, z: number) => number = () => 0;
  private ramps: RampCollider[] = [];
  private colliders: ColliderBox[] = [];
  private initPromise: Promise<void> | null = null;
  private pendingRebuild: {
    colliders: ColliderBox[];
    ramps: RampCollider[];
    terrainFn: (x: number, z: number) => number;
    arenaLimit: number;
  } | null = null;

  public async init(): Promise<void> {
    if (this.initialized) return;
    if (!this.initPromise) {
      this.initPromise = (async () => {
        // Rapier is a ~4 MB module; load it in the background so menus and
        // online friends appear without waiting for it. Resolve the vendored ESM
        // path directly so browsers without import-map support can still run.
        const rapierUrl = new URL('vendor/rapier/rapier.mjs', document.baseURI).href;
        const mod = (await import(/* @vite-ignore */ rapierUrl)) as { default: RapierApi };
        RAPIER = mod.default;
        await RAPIER.init();
        this.initialized = true;
        const pending = this.pendingRebuild;
        this.pendingRebuild = null;
        if (pending) this.rebuildWorld(pending.colliders, pending.ramps, pending.terrainFn, pending.arenaLimit);
      })();
    }
    return this.initPromise;
  }

  public isReady(): boolean {
    return this.initialized && this.world !== null;
  }

  public rebuildWorld(
    colliders: ColliderBox[],
    ramps: RampCollider[],
    terrainFn: (x: number, z: number) => number,
    arenaLimit: number
  ): void {
    const api = RAPIER;
    if (!this.initialized || !api) {
      this.pendingRebuild = { colliders, ramps, terrainFn, arenaLimit };
      return;
    }

    if (this.world) {
      if (this.controller) {
        this.world.removeCharacterController(this.controller);
        this.controller = null;
      }
      this.world.free();
      this.world = null;
    }

    this.arenaLimit = arenaLimit;
    this.terrainFn = terrainFn;
    this.ramps = ramps;
    this.colliders = colliders;

    const world = new api.World({ x: 0, y: -24.0, z: 0 });
    this.world = world;

    // 1. Ground terrain trimesh collider matching visual resolution so dunes/hills stay flush
    const gridN = 72;
    const span = (arenaLimit + 10) * 2;
    const halfSpan = span * 0.5;
    const verts = new Float32Array((gridN + 1) * (gridN + 1) * 3);
    let vi = 0;
    for (let iz = 0; iz <= gridN; iz++) {
      const z = -halfSpan + (iz / gridN) * span;
      for (let ix = 0; ix <= gridN; ix++) {
        const x = -halfSpan + (ix / gridN) * span;
        verts[vi++] = x;
        verts[vi++] = terrainFn(x, z);
        verts[vi++] = z;
      }
    }
    const indices = new Uint32Array(gridN * gridN * 6);
    let ii = 0;
    for (let iz = 0; iz < gridN; iz++) {
      for (let ix = 0; ix < gridN; ix++) {
        const a = iz * (gridN + 1) + ix;
        const b = a + 1;
        const c = a + (gridN + 1);
        const d = c + 1;
        indices[ii++] = a;
        indices[ii++] = c;
        indices[ii++] = b;
        indices[ii++] = b;
        indices[ii++] = c;
        indices[ii++] = d;
      }
    }
    const groundBody = world.createRigidBody(api.RigidBodyDesc.fixed());
    world.createCollider(api.ColliderDesc.trimesh(verts, indices), groundBody);

    // 2. Invisible perimeter boundary walls at +-arenaLimit (prevent leaving map or falling off)
    const wallThick = 3.0;
    const wallHeight = 40.0;
    const wallSpan = arenaLimit + wallThick;
    const perimDefs: [number, number, number, number, number, number][] = [
      [0, wallHeight * 0.5 - 2, -arenaLimit - wallThick * 0.5, wallSpan, wallHeight * 0.5, wallThick * 0.5],
      [0, wallHeight * 0.5 - 2, arenaLimit + wallThick * 0.5, wallSpan, wallHeight * 0.5, wallThick * 0.5],
      [-arenaLimit - wallThick * 0.5, wallHeight * 0.5 - 2, 0, wallThick * 0.5, wallHeight * 0.5, wallSpan],
      [arenaLimit + wallThick * 0.5, wallHeight * 0.5 - 2, 0, wallThick * 0.5, wallHeight * 0.5, wallSpan],
    ];
    for (const [cx, cy, cz, hx, hy, hz] of perimDefs) {
      const rb = world.createRigidBody(api.RigidBodyDesc.fixed().setTranslation(cx, cy, cz));
      world.createCollider(api.ColliderDesc.cuboid(hx, hy, hz), rb);
    }

    // 3. All solid map colliders (buildings, walls, rocks, vehicles, fences, crates, bridges, caves)
    const staticBody = world.createRigidBody(api.RigidBodyDesc.fixed());
    for (const c of colliders) {
      const hx = Math.max(0.05, (c.maxX - c.minX) * 0.5);
      const hy = Math.max(0.05, (c.maxY - c.minY) * 0.5);
      const hz = Math.max(0.05, (c.maxZ - c.minZ) * 0.5);
      const cx = (c.minX + c.maxX) * 0.5;
      const cy = (c.minY + c.maxY) * 0.5;
      const cz = (c.minZ + c.maxZ) * 0.5;
      world.createCollider(
        api.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz),
        staticBody
      );
    }

    // 4. Walkable ramps/stairs as solid wedge trimeshes
    for (const r of ramps) {
      const hw = r.width * 0.5;
      const hl = r.length * 0.5;
      const x0 = r.x - hw;
      const x1 = r.x + hw;
      const z0 = r.z - hl;
      const z1 = r.z + hl;
      let y00 = r.yLow;
      let y10 = r.yLow;
      let y01 = r.yLow;
      let y11 = r.yLow;
      if (r.climbDir === '+z') {
        y01 = r.yHigh;
        y11 = r.yHigh;
      } else if (r.climbDir === '-z') {
        y00 = r.yHigh;
        y10 = r.yHigh;
      } else if (r.climbDir === '+x') {
        y10 = r.yHigh;
        y11 = r.yHigh;
      } else {
        y00 = r.yHigh;
        y01 = r.yHigh;
      }
      const thick = 0.28;
      const rv = new Float32Array([
        x0, y00, z0,
        x1, y10, z0,
        x1, y11, z1,
        x0, y01, z1,
        x0, y00 - thick, z0,
        x1, y10 - thick, z0,
        x1, y11 - thick, z1,
        x0, y01 - thick, z1,
      ]);
      const ri = new Uint32Array([
        0, 3, 2, 0, 2, 1,
        4, 5, 6, 4, 6, 7,
        0, 1, 5, 0, 5, 4,
        1, 2, 6, 1, 6, 5,
        2, 3, 7, 2, 7, 6,
        3, 0, 4, 3, 4, 7,
      ]);
      world.createCollider(api.ColliderDesc.trimesh(rv, ri), staticBody);
    }

    // 5. Kinematic Character Controller for player
    // Autostep and snapToGround are toggled dynamically per step so jumping/airborne movement NEVER climbs walls.
    const ctrl = world.createCharacterController(SKIN_OFFSET);
    ctrl.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    ctrl.setMinSlopeSlideAngle((55 * Math.PI) / 180);
    ctrl.setSlideEnabled(true);
    this.controller = ctrl;

    // Player kinematic capsule
    this.currentHalfHeight = STAND_HALF_HEIGHT;
    const pBody = world.createRigidBody(
      api.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 1.0, 0)
    );
    const pCol = world.createCollider(
      api.ColliderDesc.capsule(this.currentHalfHeight, PLAYER_RADIUS),
      pBody
    );
    this.playerBody = pBody;
    this.playerCollider = pCol;
    world.step();
  }

  public setPlayerPosition(x: number, feetY: number, z: number): void {
    if (!this.world || !this.playerBody || !this.playerCollider) return;
    if (Math.abs(this.currentHalfHeight - STAND_HALF_HEIGHT) > 0.005) {
      this.currentHalfHeight = STAND_HALF_HEIGHT;
      this.playerCollider.setHalfHeight(STAND_HALF_HEIGHT);
    }
    const centerY = feetY + this.currentHalfHeight + PLAYER_RADIUS + SKIN_OFFSET;
    this.playerBody.setTranslation({ x, y: centerY, z }, true);
    this.world.propagateModifiedBodyPositionsToColliders();
  }

  /** Checks if there is a walkable surface directly beneath the player's footprint (center + 4 rim probes). */
  private probeGroundBelow(x: number, feetY: number, z: number): boolean {
    const api = RAPIER;
    if (!this.world || !this.playerCollider || !api) return false;
    const offsets: [number, number][] = [
      [0, 0],
      [0.24, 0],
      [-0.24, 0],
      [0, 0.24],
      [0, -0.24],
    ];
    for (const [ox, oz] of offsets) {
      const ray = new api.Ray({ x: x + ox, y: feetY + 0.28, z: z + oz }, { x: 0, y: -1, z: 0 });
      const hit = this.world.castRayAndGetNormal(
        ray,
        0.40,
        true,
        undefined,
        undefined,
        this.playerCollider
      );
      if (hit && hit.normal.y >= 0.58) {
        return true;
      }
    }
    return false;
  }

  public movePlayer(
    curX: number,
    curFeetY: number,
    curZ: number,
    dx: number,
    dy: number,
    dz: number,
    crouched: boolean,
    wasGrounded: boolean
  ): MovePlayerResult {
    if (!this.world || !this.controller || !this.playerBody || !this.playerCollider) {
      const nx = curX + dx;
      const nz = curZ + dz;
      const floorY = this.getSurfaceHeight(nx, nz, curFeetY);
      const ny = curFeetY + dy;
      const hitFloor = ny <= floorY && dy <= 0;
      return {
        x: nx,
        y: hitFloor ? floorY : ny,
        z: nz,
        grounded: hitFloor,
        hitCeiling: false,
        hitWall: false,
        wallNormalX: 0,
        wallNormalZ: 0,
        blockedSlide: false,
      };
    }

    // Resize capsule in-place (avoids destroying/recreating collider & keeps broadphase clean)
    const desiredHalfHeight = crouched ? CROUCH_HALF_HEIGHT : STAND_HALF_HEIGHT;
    if (Math.abs(desiredHalfHeight - this.currentHalfHeight) > 0.005) {
      this.currentHalfHeight = desiredHalfHeight;
      this.playerCollider.setHalfHeight(this.currentHalfHeight);
    }

    const rising = dy > 0.0005;

    // Only allow autostep and snapToGround when grounded AND not moving upward.
    if (wasGrounded && !rising) {
      this.controller.enableAutostep(0.42, 0.22, false);
      this.controller.enableSnapToGround(0.38);
    } else {
      this.controller.disableAutostep();
      this.controller.disableSnapToGround();
    }

    const capsuleBottomOffset = this.currentHalfHeight + PLAYER_RADIUS + SKIN_OFFSET;
    this.playerBody.setTranslation({ x: curX, y: curFeetY + capsuleBottomOffset, z: curZ }, true);
    this.world.propagateModifiedBodyPositionsToColliders();

    this.controller.computeColliderMovement(this.playerCollider, { x: dx, y: dy, z: dz });
    let mv = this.controller.computedMovement();

    // If grounded on a trimesh seam and Rapier snagged completely with zero horizontal movement,
    // retry once from a tiny 2.5cm lift so subtle terrain triangle seams never stall the player.
    const desiredHoriz = Math.hypot(dx, dz);
    let actualHoriz = Math.hypot(mv.x, mv.z);
    let usedLiftY = 0;
    if (wasGrounded && !rising && desiredHoriz > 0.004 && actualHoriz < desiredHoriz * 0.05) {
      let hasVerticalWallHit = false;
      const nCols = this.controller.numComputedCollisions();
      for (let i = 0; i < nCols; i++) {
        const col = this.controller.computedCollision(i);
        if (col?.normal1 && Math.abs(col.normal1.y) < 0.55) {
          hasVerticalWallHit = true;
          break;
        }
      }
      if (!hasVerticalWallHit) {
        usedLiftY = 0.025;
        this.playerBody.setTranslation({ x: curX, y: curFeetY + usedLiftY + capsuleBottomOffset, z: curZ }, true);
        this.world.propagateModifiedBodyPositionsToColliders();
        this.controller.computeColliderMovement(this.playerCollider, { x: dx, y: dy - usedLiftY, z: dz });
        mv = this.controller.computedMovement();
        actualHoriz = Math.hypot(mv.x, mv.z);
      }
    }

    let nx = curX + mv.x;
    let ny = curFeetY + usedLiftY + mv.y;
    let nz = curZ + mv.z;

    // Inspect contact normals to distinguish true floor landings, ceiling hits, and wall slides
    let floorNormalHit = false;
    let ceilingNormalHit = false;
    let wallNormalX = 0;
    let wallNormalZ = 0;
    let wallHitCount = 0;
    const numCols = this.controller.numComputedCollisions();
    for (let i = 0; i < numCols; i++) {
      const col = this.controller.computedCollision(i);
      if (!col || !col.normal1) continue;
      if (col.normal1.y >= 0.62) {
        floorNormalHit = true;
      } else if (col.normal1.y <= -0.55) {
        ceilingNormalHit = true;
      } else {
        wallNormalX += col.normal1.x;
        wallNormalZ += col.normal1.z;
        wallHitCount++;
      }
    }

    let hitWall = false;
    if (wallHitCount > 0) {
      const wLen = Math.hypot(wallNormalX, wallNormalZ);
      if (wLen > 0.01) {
        wallNormalX /= wLen;
        wallNormalZ /= wLen;
        hitWall = true;
      }
    }

    // Only report ceiling hit on true downward normal or hard vertical stop (never wall graze)
    const hitCeiling = rising && (ceilingNormalHit || (dy > 0.02 && mv.y < dy * 0.25));

    // Safety perimeter clamp so player can never escape the map
    const maxCoord = this.arenaLimit - 0.65;
    if (nx < -maxCoord) {
      nx = -maxCoord;
      hitWall = true;
      wallNormalX = 1;
      wallNormalZ = 0;
    } else if (nx > maxCoord) {
      nx = maxCoord;
      hitWall = true;
      wallNormalX = -1;
      wallNormalZ = 0;
    }
    if (nz < -maxCoord) {
      nz = -maxCoord;
      hitWall = true;
      wallNormalX = 0;
      wallNormalZ = 1;
    } else if (nz > maxCoord) {
      nz = maxCoord;
      hitWall = true;
      wallNormalX = 0;
      wallNormalZ = -1;
    }

    // Safety terrain/ramp floor clamp (never force ny below Rapier's trimesh surface!)
    const floorY = this.getSurfaceHeight(nx, nz, Math.max(curFeetY, ny));
    let grounded = false;

    if (!rising) {
      if (ny < floorY) {
        ny = floorY;
        grounded = true;
      } else if (ny <= floorY + 0.03) {
        grounded = true;
      } else if (floorNormalHit || this.controller.computedGrounded()) {
        // Multi-point downward raycast so standing on deck/crate/ramp edges stays reliably grounded
        if (this.probeGroundBelow(nx, ny, nz)) {
          grounded = true;
        }
      }
    }

    const blockedSlide = desiredHoriz > 0.01 && actualHoriz < desiredHoriz * 0.15;

    this.playerBody.setTranslation({ x: nx, y: ny + capsuleBottomOffset, z: nz }, true);
    this.world.propagateModifiedBodyPositionsToColliders();
    return {
      x: nx,
      y: ny,
      z: nz,
      grounded,
      hitCeiling,
      hitWall,
      wallNormalX,
      wallNormalZ,
      blockedSlide,
    };
  }

  /** Returns terrain height (and ramp height if currently standing on a ramp). */
  public getSurfaceHeight(x: number, z: number, refY = 0): number {
    let h = this.terrainFn(x, z);
    for (const r of this.ramps) {
      const hw = r.width * 0.5;
      const hl = r.length * 0.5;
      if (x >= r.x - hw && x <= r.x + hw && z >= r.z - hl && z <= r.z + hl) {
        let t = 0;
        if (r.climbDir === '+z') t = (z - (r.z - hl)) / Math.max(0.01, r.length);
        else if (r.climbDir === '-z') t = ((r.z + hl) - z) / Math.max(0.01, r.length);
        else if (r.climbDir === '+x') t = (x - (r.x - hw)) / Math.max(0.01, r.width);
        else t = ((r.x + hw) - x) / Math.max(0.01, r.width);
        const rh = r.yLow + Math.max(0, Math.min(1, t)) * (r.yHigh - r.yLow);
        if (refY >= rh - 0.85) {
          h = Math.max(h, rh);
        }
      }
    }
    return h;
  }
}

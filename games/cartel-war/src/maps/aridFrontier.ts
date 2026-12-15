import * as THREE from 'three';
import type { SpawnPoint } from '../types';
import { createTerrainMesh, type MapBuildContext } from '../mapHelpers';

/**
 * Natural undulating desert terrain: flat along the central convoy highway & outpost pads,
 * smooth sweeping sand dunes across outer flanks and canyon approaches.
 */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function boxDist(x: number, z: number, cx: number, cz: number, hx: number, hz: number): number {
  const dx = Math.max(0, Math.abs(x - cx) - hx);
  const dz = Math.max(0, Math.abs(z - cz) - hz);
  return Math.hypot(dx, dz);
}

export function aridTerrainHeight(x: number, z: number): number {
  const nearRoad = Math.min(Math.abs(x), Math.abs(z));
  const roadFlat = smoothstep(6.5, 16.0, nearRoad);
  const centerFlat = smoothstep(13.0, 24.0, Math.hypot(x, z));

  // Flatten pads under the 4 outer buildings & both canyon caves so nothing floats on dunes
  const b1 = smoothstep(0, 6.0, boxDist(x, z, -24, 18, 9.0, 7.0));
  const b2 = smoothstep(0, 6.0, boxDist(x, z, 24, -18, 9.0, 7.0));
  const b3 = smoothstep(0, 6.0, boxDist(x, z, -24, -20, 7.5, 6.5));
  const b4 = smoothstep(0, 6.0, boxDist(x, z, 24, 20, 7.5, 6.5));
  const c1 = smoothstep(0, 6.0, boxDist(x, z, -46, 0, 6.5, 14.5));
  const c2 = smoothstep(0, 6.0, boxDist(x, z, 46, 0, 6.5, 14.5));
  const bridgePad = smoothstep(0, 5.0, boxDist(x, z, 0, 24, 17.5, 4.5));

  const blend = roadFlat * centerFlat * b1 * b2 * b3 * b4 * c1 * c2 * bridgePad;

  const dune =
    Math.sin(x * 0.065 + z * 0.04) * 1.9 +
    Math.cos(z * 0.08 - x * 0.03) * 1.15 +
    0.8;
  return Math.max(0, dune * blend);
}

export function buildAridFrontier(ctx: MapBuildContext): {
  spawns: SpawnPoint[];
  patrolPoints: THREE.Vector3[];
} {
  const { assets, arenaLimit } = ctx;

  // Undulating desert sand terrain
  const sandMat = new THREE.MeshStandardMaterial({
    map: assets.sandColor,
    roughness: 0.93,
    metalness: 0.02,
  });
  ctx.root.add(createTerrainMesh(arenaLimit, aridTerrainHeight, sandMat, 56));

  const sandstoneMat = new THREE.MeshStandardMaterial({
    map: assets.sandColor,
    color: 0xd8bc8b,
    roughness: 0.88,
    metalness: 0.04,
  });
  const adobeMat = new THREE.MeshStandardMaterial({
    map: assets.concreteColor,
    color: 0xc29e6d,
    roughness: 0.86,
    metalness: 0.05,
  });
  const milConcrete = new THREE.MeshStandardMaterial({
    map: assets.concreteColor,
    color: 0x9b9282,
    roughness: 0.84,
    metalness: 0.1,
  });
  const cliffRockMat = new THREE.MeshStandardMaterial({
    map: assets.rockColor,
    color: 0x9e7a56,
    roughness: 0.94,
    metalness: 0.04,
  });
  const trimSteel = new THREE.MeshStandardMaterial({ color: 0x73695a, roughness: 0.62, metalness: 0.3 });
  const roadMat = new THREE.MeshStandardMaterial({
    map: assets.asphaltColor,
    color: 0xa69882,
    roughness: 0.9,
    metalness: 0.04,
  });

  // Desert convoy highway cutting N-S and E-W
  ctx.addGroundStrip(0, 0, 10.5, 118, roadMat, 0.03);
  ctx.addGroundStrip(0, 0, 118, 8.5, roadMat, 0.03);

  // =========================================================================
  // MILITARY OUTPOST COMPOUNDS & ABANDONED SETTLEMENTS (Walk-Through!)
  // =========================================================================
  // 1. Central Fortified Command Bunker (walk-through 4-way hub + rooftop deck!)
  ctx.addDetailedBuilding({
    x: 0, z: 0, w: 11, h: 4.4, d: 11,
    wallMat: milConcrete, trimMat: trimSteel,
    walkThrough: true, doors: { n: true, s: true, e: true, w: true },
    interiorLightHex: 0xffd9a0, rooftopDetail: true,
  });

  // 2. West Military Warehouse (walk-through)
  ctx.addDetailedBuilding({
    x: -24, z: 18, w: 14, h: 6.4, d: 10,
    wallMat: sandstoneMat, trimMat: milConcrete,
    walkThrough: true, doors: { n: true, s: true, e: true, w: true },
    interiorLightHex: 0xffe4b5, rooftopDetail: true,
  });

  // 3. East Military Warehouse (walk-through)
  ctx.addDetailedBuilding({
    x: 24, z: -18, w: 14, h: 6.4, d: 10,
    wallMat: sandstoneMat, trimMat: milConcrete,
    walkThrough: true, doors: { n: true, s: true, e: true, w: true },
    interiorLightHex: 0xffe4b5, rooftopDetail: true,
  });

  // 4. Abandoned Desert Settlement Houses (NW and SE flanks — walk-through!)
  ctx.addDetailedBuilding({
    x: -24, z: -20, w: 11, h: 4.8, d: 9,
    wallMat: adobeMat, trimMat: milConcrete,
    walkThrough: true, doors: { n: true, s: true, e: true, w: false },
    interiorLightHex: 0xffd28a, rooftopDetail: true,
  });
  ctx.addDetailedBuilding({
    x: 24, z: 20, w: 11, h: 4.8, d: 9,
    wallMat: adobeMat, trimMat: milConcrete,
    walkThrough: true, doors: { n: true, s: true, e: false, w: true },
    interiorLightHex: 0xffd28a, rooftopDetail: true,
  });

  // Elevated Desert Overlook Bridge connecting East/West cliffs on South approach
  ctx.addElevatedDeck(0, 3.4, 24, 14, 4.6, milConcrete, trimSteel, { e: true, w: true });
  ctx.addWalkableRamp(
    { x: -11.5, z: 24, width: 9.0, length: 4.4, yLow: 0, yHigh: 3.4, climbDir: '+x' },
    milConcrete,
    trimSteel
  );
  ctx.addWalkableRamp(
    { x: 11.5, z: 24, width: 9.0, length: 4.4, yLow: 0, yHigh: 3.4, climbDir: '-x' },
    milConcrete,
    trimSteel
  );

  // =========================================================================
  // DESERT CAVES & COVERED ROCK PASSAGES (Circular Canyon Routes!)
  // =========================================================================
  ctx.addCaveTunnel(-46, 0, 22, 5.4, 4.2, false, cliffRockMat, 0xffb866);
  ctx.addCaveTunnel(46, 0, 22, 5.4, 4.2, false, cliffRockMat, 0xffb866);

  // =========================================================================
  // WATCHTOWERS, MILITARY TENTS, VEHICLES, SANDBAGS, ROCKS & CACTI
  // =========================================================================
  ctx.placeProp(assets.watchtower, -34, 40, 0.4, 3.6, 9.5, 3.6);
  ctx.placeProp(assets.watchtower, 34, -40, Math.PI + 0.4, 3.6, 9.5, 3.6);
  ctx.placeProp(assets.watchtower, 34, 40, -0.4, 3.6, 9.5, 3.6);
  ctx.placeProp(assets.watchtower, -34, -40, Math.PI - 0.4, 3.6, 9.5, 3.6);

  ctx.placeProp(assets.tentMil, -16, 38, 0.1, 4.6, 3.2, 6.6);
  ctx.placeProp(assets.tentMil, 16, -38, Math.PI + 0.1, 4.6, 3.2, 6.6);

  // Armored Humvees & Forklifts
  ctx.placeProp(assets.humveeMil, -6, 13, 0.2, 2.3, 2.1, 4.8);
  ctx.placeProp(assets.humveeMil, 6, -13, Math.PI + 0.2, 2.3, 2.1, 4.8);
  ctx.placeProp(assets.humveeMil, -36, -6, 1.3, 2.3, 2.1, 4.8);
  ctx.placeProp(assets.humveeMil, 36, 6, -1.8, 2.3, 2.1, 4.8);
  ctx.placeProp(assets.forklift, -15, 22, 0.8, 1.9, 2.1, 2.5);
  ctx.placeProp(assets.forklift, 15, -22, -2.2, 1.9, 2.1, 2.5);

  // Sandbag tactical cover walls
  for (const [sx, sz, rot] of [
    [-8, -14, 0.1], [8, 14, Math.PI - 0.1],
    [-14, 0, Math.PI / 2], [14, 0, Math.PI / 2],
    [-6, -30, 0], [6, 36, 0],
  ] as [number, number, number][]) {
    ctx.placeProp(assets.sandbagWall, sx, sz, rot, 3.6, 1.25, 0.95);
  }

  // Sculpted Natural Desert Rock Formations
  for (const [rx, rz, rot, sc] of [
    [-38, 24, 0.4, 1.15], [38, -24, 1.9, 1.15],
    [-38, -24, 2.5, 1.1], [38, 24, 0.8, 1.1],
    [-16, -46, 1.3, 1.0], [16, 46, 2.8, 1.0],
    [-54, 34, 0.7, 1.3], [54, -34, 2.1, 1.3],
    [-54, -34, 1.5, 1.3], [54, 34, 0.2, 1.3],
  ] as [number, number, number, number][]) {
    ctx.placeProp(assets.rockFormation, rx, rz, rot, 3.6 * sc, 2.8 * sc, 3.2 * sc, sc, aridTerrainHeight(rx, rz) - 0.25);
  }

  // Desert Saguaro Cacti scattered naturally across dunes
  for (const [cx, cz, rot, sc] of [
    [-30, 32, 0.2, 1.0], [30, -32, 1.4, 1.05],
    [-42, 16, 2.1, 0.95], [42, -16, 0.7, 1.0],
    [-28, -36, 1.9, 1.1], [28, 36, 2.8, 0.9],
    [-52, -18, 0.5, 1.15], [52, 18, 1.7, 1.1],
    [-12, 48, 2.4, 0.9], [12, -48, 0.9, 1.0],
  ] as [number, number, number, number][]) {
    ctx.placeProp(assets.cactusDesert, cx, cz, rot, 0.9, 3.6, 0.9, sc, aridTerrainHeight(cx, cz) - 0.14);
  }

  // Slide gates, Crates & Barrels
  ctx.addSlideGate(0, -18, true);
  ctx.addSlideGate(-22, 0, false);
  ctx.addSlideGate(22, 0, false);

  for (const [cx, cz, ry] of [
    [-10, 28, 0.2], [10, -28, -0.2], [-30, 8, 0.4], [30, -8, -0.4],
  ] as [number, number, number][]) {
    ctx.placeProp(assets.crate, cx, cz, ry, 1.25, 1.15, 1.25, 1, aridTerrainHeight(cx, cz) - 0.04);
  }
  for (const [bx, bz] of [[-12, 10], [12, -10], [-28, -10], [28, 10]]) {
    ctx.placeProp(assets.barrel, bx, bz, 0.5, 0.72, 0.98, 0.72, 1, aridTerrainHeight(bx, bz) - 0.04);
  }

  // Dramatic Desert Canyon Cliffs framing the outer perimeter
  const perimH = 12;
  ctx.addSolidBox(0, perimH / 2 - 0.5, -arenaLimit, arenaLimit * 2 + 2, perimH + 1, 3.2, cliffRockMat, 'wall', false);
  ctx.addSolidBox(0, perimH / 2 - 0.5, arenaLimit, arenaLimit * 2 + 2, perimH + 1, 3.2, cliffRockMat, 'wall', false);
  ctx.addSolidBox(-arenaLimit, perimH / 2 - 0.5, 0, 3.2, perimH + 1, arenaLimit * 2 + 2, cliffRockMat, 'wall', false);
  ctx.addSolidBox(arenaLimit, perimH / 2 - 0.5, 0, 3.2, perimH + 1, arenaLimit * 2 + 2, cliffRockMat, 'wall', false);

  // Distant rocky mesas outside perimeter
  for (const [mx, mz, mh] of [
    [-48, -82, 26], [10, -86, 32], [52, -80, 24],
    [-48, 82, 22], [20, 86, 28], [-82, 0, 30], [82, 0, 28],
  ] as [number, number, number][]) {
    ctx.addDecorBox(mx, mh / 2, mz, 26, mh, 18, cliffRockMat);
  }

  // Official BY CARTEL STUDIO 3D desert outpost billboard overlooking the central convoy highway
  ctx.addCartelBillboard({
    x: -14,
    z: -28,
    rotY: 0.24,
    width: 11.0,
    height: 5.2,
    elevation: 5.2,
    wallMounted: false,
    accentHex: 0xf59e0b,
  });

  const spawns: SpawnPoint[] = [
    // Team A (South Desert Outpost & Dunes)
    { x: 0, y: 0, z: 54, yaw: 0, team: 'alpha', zone: 'south_highway' },
    { x: -20, y: 0, z: 52, yaw: -0.25, team: 'alpha', zone: 'sw_dunes' },
    { x: 20, y: 0, z: 52, yaw: 0.25, team: 'alpha', zone: 'se_dunes' },
    { x: -42, y: 0, z: 44, yaw: -0.5, team: 'alpha', zone: 'sw_canyon' },
    { x: 42, y: 0, z: 44, yaw: 0.5, team: 'alpha', zone: 'se_canyon' },
    { x: 0, y: 0, z: 38, yaw: 0, team: 'alpha', zone: 'south_checkpoint' },
    // Team B (North Desert Outpost & Dunes)
    { x: 0, y: 0, z: -54, yaw: Math.PI, team: 'bravo', zone: 'north_highway' },
    { x: -20, y: 0, z: -52, yaw: Math.PI + 0.25, team: 'bravo', zone: 'nw_dunes' },
    { x: 20, y: 0, z: -52, yaw: Math.PI - 0.25, team: 'bravo', zone: 'ne_dunes' },
    { x: -42, y: 0, z: -44, yaw: Math.PI + 0.5, team: 'bravo', zone: 'nw_canyon' },
    { x: 42, y: 0, z: -44, yaw: Math.PI - 0.5, team: 'bravo', zone: 'ne_canyon' },
    { x: 0, y: 0, z: -38, yaw: Math.PI, team: 'bravo', zone: 'north_checkpoint' },
    // Neutral Flanks (Cave entrances)
    { x: -55, y: 0, z: 0, yaw: -Math.PI / 2, team: 'flank', zone: 'west_cave' },
    { x: 55, y: 0, z: 0, yaw: Math.PI / 2, team: 'flank', zone: 'east_cave' },
    { x: -34, y: 0, z: 0, yaw: -Math.PI / 2, team: 'flank', zone: 'west_ridge' },
    { x: 34, y: 0, z: 0, yaw: Math.PI / 2, team: 'flank', zone: 'east_ridge' },
  ];

  const patrolPoints = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-24, 0, 18),
    new THREE.Vector3(24, 0, -18),
    new THREE.Vector3(-24, 0, -20),
    new THREE.Vector3(24, 0, 20),
    new THREE.Vector3(-46, 0, 0),
    new THREE.Vector3(46, 0, 0),
    new THREE.Vector3(0, 0, -18),
    new THREE.Vector3(0, 0, 14),
    new THREE.Vector3(-34, 0, 10),
    new THREE.Vector3(34, 0, -10),
  ];

  return { spawns, patrolPoints };
}

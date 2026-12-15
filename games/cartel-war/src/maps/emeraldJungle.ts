import * as THREE from 'three';
import type { SpawnPoint } from '../types';
import { createTerrainMesh, type MapBuildContext } from '../mapHelpers';

/** Smoothstep helper for clean transitions between flat structural pads and rolling jungle hills. */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Returns distance outside an axis-aligned rectangle (0 inside). */
function boxDist(x: number, z: number, cx: number, cz: number, hx: number, hz: number): number {
  const dx = Math.max(0, Math.abs(x - cx) - hx);
  const dz = Math.max(0, Math.abs(z - cz) - hz);
  return Math.hypot(dx, dz);
}

/**
 * Natural 3D jungle elevation:
 * - Flat foundation pads ONLY directly under the central military compound and the two cave tunnels
 *   so zero buildings or cave entrances ever float or clip.
 * - Recessed mossy stream channel along the East flank (x ~ 46).
 * - Multi-octave rolling hills, forest ridges, and micro-undulations everywhere else.
 */
export function jungleTerrainHeight(x: number, z: number): number {
  // Smooth flat pad for central military base compound (-23..23)
  const baseDist = boxDist(x, z, 0, 0, 22.5, 22.5);
  const baseBlend = smoothstep(0, 8.0, baseDist);

  // Smooth flat pads for the two walkable cave tunnels so entrances align flush with ground
  const westCaveDist = boxDist(x, z, -44, 0, 6.5, 14.5);
  const westCaveBlend = smoothstep(0, 6.0, westCaveDist);

  const neCaveDist = boxDist(x, z, 32, -40, 12.5, 6.0);
  const neCaveBlend = smoothstep(0, 6.0, neCaveDist);

  const padMask = baseBlend * westCaveBlend * neCaveBlend;

  // Natural multi-octave jungle topography
  const macro =
    Math.sin(x * 0.072 + 0.4) * Math.cos(z * 0.068 - 0.3) * 1.45 +
    Math.sin((x - z) * 0.048) * 0.85 +
    0.55;
  const micro =
    Math.sin(x * 0.21 + z * 0.17) * 0.22 +
    Math.cos(x * 0.16 - z * 0.24) * 0.18;

  // Gentle recessed creek bed running along the East jungle flank
  const streamCenterX = 46 + Math.sin(z * 0.065) * 3.2;
  const streamDist = Math.abs(x - streamCenterX);
  const streamCarve = (1 - smoothstep(1.8, 5.2, streamDist)) * 0.55;

  const h = (macro + micro) * padMask - streamCarve * baseBlend * neCaveBlend;
  return Math.max(-0.42, h);
}

/** Deterministic pseudo-random helper for organic foliage placement without runtime flicker. */
function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 100000) / 100000;
  };
}

export function buildEmeraldJungle(ctx: MapBuildContext): {
  spawns: SpawnPoint[];
  patrolPoints: THREE.Vector3[];
} {
  const { assets, arenaLimit } = ctx;

  // =========================================================================
  // 1. TRUE 3D MULTI-BIOME JUNGLE FLOOR (Vertex-colored soil, moss, grass, trails)
  // =========================================================================
  const cMoss = new THREE.Color(0x5d7a46);
  const cSoil = new THREE.Color(0x6e5a42);
  const cGrass = new THREE.Color(0x4b6e3a);
  const cMud = new THREE.Color(0x524838);
  const cTrail = new THREE.Color(0x88765c);

  const groundMat = new THREE.MeshStandardMaterial({
    map: assets.jungleColor,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });

  const terrainMesh = createTerrainMesh(arenaLimit, jungleTerrainHeight, groundMat, 72, (vx, vy, vz, out) => {
    // Multi-frequency organic noise breaks up any texture repetition
    const n1 = Math.sin(vx * 0.11 + vz * 0.09) * 0.5 + 0.5;
    const n2 = Math.cos(vx * 0.23 - vz * 0.19) * 0.5 + 0.5;
    const streamCenterX = 46 + Math.sin(vz * 0.065) * 3.2;
    const streamDist = Math.abs(vx - streamCenterX);

    // Compacted dirt trails leading N/S/E/W from the military base gates
    const onNSPath = Math.abs(vx) < 4.5 && Math.abs(vz) > 20 && Math.abs(vz) < 56;
    const onEWPath = Math.abs(vz) < 4.5 && Math.abs(vx) > 20 && Math.abs(vx) < 46;

    out.copy(cGrass).lerp(cMoss, n1 * 0.75);
    out.lerp(cSoil, n2 * 0.42);
    if (vy > 1.25) out.lerp(cMoss, 0.35);
    if (streamDist < 5.2) out.lerp(cMud, 1 - smoothstep(1.5, 5.2, streamDist));
    if (onNSPath || onEWPath) out.lerp(cTrail, 0.55);
  });
  ctx.root.add(terrainMesh);

  // Sunlit, readable military base materials (fixes dark/unlit buildings!)
  const concretePadMat = new THREE.MeshStandardMaterial({
    map: assets.concreteColor,
    color: 0xb2b8ac,
    roughness: 0.86,
    metalness: 0.06,
  });
  const baseWallMat = new THREE.MeshStandardMaterial({
    map: assets.concreteColor,
    color: 0xa2ab96,
    roughness: 0.82,
    metalness: 0.08,
  });
  const hangarMat = new THREE.MeshStandardMaterial({
    map: assets.wareColor,
    color: 0x8f9c88,
    roughness: 0.74,
    metalness: 0.22,
  });
  const trimSteel = new THREE.MeshStandardMaterial({
    color: 0x525c50,
    roughness: 0.56,
    metalness: 0.38,
  });
  const fenceMat = new THREE.MeshStandardMaterial({
    map: assets.concreteColor,
    color: 0x7c8675,
    roughness: 0.78,
    metalness: 0.2,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    map: assets.rockColor,
    color: 0x7a8275,
    roughness: 0.92,
    metalness: 0.04,
  });
  const streamMat = new THREE.MeshStandardMaterial({
    color: 0x247d8a,
    roughness: 0.16,
    metalness: 0.28,
    transparent: true,
    opacity: 0.84,
  });
  const logMat = new THREE.MeshStandardMaterial({ color: 0x614630, roughness: 0.92, metalness: 0.02 });

  // Central Military Base Camp concrete pad (flush on flat base zone)
  ctx.addGroundStrip(0, 0, 44, 44, concretePadMat, 0.035);

  // Winding jungle stream water plane sitting inside the carved creek channel
  const streamGeo = new THREE.PlaneGeometry(7.0, 122, 6, 48);
  streamGeo.rotateX(-Math.PI / 2);
  const sPos = streamGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    const lz = sPos.getZ(i);
    const offset = Math.sin(lz * 0.065) * 3.2;
    sPos.setX(i, sPos.getX(i) + 46 + offset);
  }
  streamGeo.computeVertexNormals();
  const streamMesh = new THREE.Mesh(streamGeo, streamMat);
  streamMesh.position.y = -0.16;
  streamMesh.receiveShadow = true;
  ctx.root.add(streamMesh);

  // =========================================================================
  // 2. GPU-INSTANCED 3D JUNGLE FLOOR DETAILS (Grass tufts, ferns, mossy pebbles, roots)
  // =========================================================================
  const rand = seededRand(42077);
  const isClearForGroundDetail = (x: number, z: number): boolean => {
    if (Math.abs(x) < 23.2 && Math.abs(z) < 23.2) return false; // Base concrete pad
    if (Math.abs(x - -44) < 5.5 && Math.abs(z) < 13.5) return false; // West cave walkway
    if (Math.abs(x - 32) < 11.5 && Math.abs(z - -40) < 5.2) return false; // NE cave walkway
    const streamCenterX = 46 + Math.sin(z * 0.065) * 3.2;
    if (Math.abs(x - streamCenterX) < 2.8) return false; // Underwater
    return true;
  };

  // A) 3D Multi-Blade Organic Grass Tufts (6 thin angled blades per tuft, 1 InstancedMesh draw call!)
  const buildGrassTuftGeo = (): THREE.BufferGeometry => {
    const positions: number[] = [];
    const normals: number[] = [];
    const blades = 6;
    for (let b = 0; b < blades; b++) {
      const ang = (b / blades) * Math.PI * 2 + (b % 2) * 0.25;
      const dx = Math.cos(ang);
      const dz = Math.sin(ang);
      const px = -dz * 0.055;
      const pz = dx * 0.055;
      const h = 0.42 + (b % 3) * 0.14;
      const lean = 0.16 + (b % 2) * 0.1;
      const ox = dx * 0.08;
      const oz = dz * 0.08;
      // Two triangles forming a tapered curved grass blade
      const x0 = ox - px, z0 = oz - pz;
      const x1 = ox + px, z1 = oz + pz;
      const xm = ox + dx * lean * 0.45, zm = oz + dz * lean * 0.45, ym = h * 0.55;
      const xt = ox + dx * lean, zt = oz + dz * lean, yt = h;
      // Lower quad (2 tris)
      positions.push(
        x0, 0, z0, x1, 0, z1, xm + px * 0.45, ym, zm + pz * 0.45,
        x0, 0, z0, xm + px * 0.45, ym, zm + pz * 0.45, xm - px * 0.45, ym, zm - pz * 0.45,
        // Upper tip tri
        xm - px * 0.45, ym, zm - pz * 0.45, xm + px * 0.45, ym, zm + pz * 0.45, xt, yt, zt
      );
      for (let k = 0; k < 9; k++) normals.push(dx * 0.3, 0.92, dz * 0.3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return geo;
  };

  const grassBladeGeo = buildGrassTuftGeo();
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0x4f8034,
    roughness: 0.85,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const grassCount = 460;
  const grassInst = new THREE.InstancedMesh(grassBladeGeo, grassMat, grassCount);
  grassInst.receiveShadow = true;
  grassInst.userData.isDetailFoliage = true;
  const dummy = new THREE.Object3D();
  const gColor = new THREE.Color();
  let placed = 0;
  let attempts = 0;
  while (placed < grassCount && attempts < 1800) {
    attempts++;
    const gx = (rand() - 0.5) * 118;
    const gz = (rand() - 0.5) * 118;
    if (!isClearForGroundDetail(gx, gz)) continue;
    const gy = jungleTerrainHeight(gx, gz);
    dummy.position.set(gx, gy - 0.03, gz);
    dummy.rotation.set((rand() - 0.5) * 0.16, rand() * Math.PI * 2, (rand() - 0.5) * 0.16);
    const sc = 0.85 + rand() * 1.15;
    dummy.scale.set(sc * 1.15, sc, sc * 1.15);
    dummy.updateMatrix();
    grassInst.setMatrixAt(placed, dummy.matrix);
    gColor.setHSL(0.26 + (rand() - 0.5) * 0.06, 0.46, 0.32 + rand() * 0.14);
    grassInst.setColorAt(placed, gColor);
    placed++;
  }
  grassInst.count = placed;
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  ctx.root.add(grassInst);

  // B) 3D Radiating Tropical Fern Frond Clusters (7 arched fronds per cluster, 1 InstancedMesh draw call!)
  const buildFernClusterGeo = (): THREE.BufferGeometry => {
    const positions: number[] = [];
    const normals: number[] = [];
    const fronds = 7;
    for (let f = 0; f < fronds; f++) {
      const ang = (f / fronds) * Math.PI * 2 + (f % 2) * 0.18;
      const dx = Math.cos(ang);
      const dz = Math.sin(ang);
      const px = -dz * 0.22;
      const pz = dx * 0.22;
      const len = 0.95 + (f % 3) * 0.18;
      const peakY = 0.42 + (f % 2) * 0.12;
      const tipY = 0.18;
      // Mid-frond widest points
      const mx = dx * len * 0.52, mz = dz * len * 0.52;
      const tx = dx * len, tz = dz * len;
      positions.push(
        0, 0.05, 0, mx + px, peakY, mz + pz, mx - px, peakY, mz - pz,
        mx - px, peakY, mz - pz, mx + px, peakY, mz + pz, tx, tipY, tz
      );
      for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return geo;
  };

  const fernGeo = buildFernClusterGeo();
  const fernMat = new THREE.MeshStandardMaterial({
    color: 0x366e2c,
    roughness: 0.80,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const fernCount = 180;
  const fernInst = new THREE.InstancedMesh(fernGeo, fernMat, fernCount);
  fernInst.receiveShadow = true;
  fernInst.userData.isDetailFoliage = true;
  placed = 0;
  attempts = 0;
  while (placed < fernCount && attempts < 900) {
    attempts++;
    const fx = (rand() - 0.5) * 116;
    const fz = (rand() - 0.5) * 116;
    if (!isClearForGroundDetail(fx, fz)) continue;
    const fy = jungleTerrainHeight(fx, fz);
    dummy.position.set(fx, fy - 0.02, fz);
    dummy.rotation.set((rand() - 0.5) * 0.15, rand() * Math.PI * 2, (rand() - 0.5) * 0.15);
    const sc = 0.75 + rand() * 1.05;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    fernInst.setMatrixAt(placed, dummy.matrix);
    gColor.setHSL(0.29 + (rand() - 0.5) * 0.05, 0.50, 0.28 + rand() * 0.12);
    fernInst.setColorAt(placed, gColor);
    placed++;
  }
  fernInst.count = placed;
  fernInst.instanceMatrix.needsUpdate = true;
  if (fernInst.instanceColor) fernInst.instanceColor.needsUpdate = true;
  ctx.root.add(fernInst);

  // C) 3D Mossy Ground Rocks & River Pebbles (InstancedMesh — 1 draw call for 120 rocks!)
  const pebbleGeo = new THREE.DodecahedronGeometry(0.45, 0);
  const pebbleMat = new THREE.MeshStandardMaterial({ color: 0x6f776c, roughness: 0.94, metalness: 0.04 });
  const pebbleCount = 120;
  const pebbleInst = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebbleCount);
  pebbleInst.receiveShadow = true;
  placed = 0;
  attempts = 0;
  while (placed < pebbleCount && attempts < 700) {
    attempts++;
    const rx = (rand() - 0.5) * 116;
    const rz = (rand() - 0.5) * 116;
    if (Math.abs(rx) < 23.5 && Math.abs(rz) < 23.5) continue;
    if (Math.abs(rx - -44) < 5.0 && Math.abs(rz) < 13.0) continue;
    if (Math.abs(rx - 32) < 11.0 && Math.abs(rz - -40) < 5.0) continue;
    const ry = jungleTerrainHeight(rx, rz);
    dummy.position.set(rx, ry - 0.06, rz);
    dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    const sx = 0.6 + rand() * 1.3;
    const sy = 0.35 + rand() * 0.55;
    const sz = 0.6 + rand() * 1.3;
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    pebbleInst.setMatrixAt(placed, dummy.matrix);
    placed++;
  }
  pebbleInst.count = placed;
  pebbleInst.instanceMatrix.needsUpdate = true;
  ctx.root.add(pebbleInst);

  // =========================================================================
  // 3. WELL-LIT MILITARY BASE CAMP (CENTER)
  // =========================================================================
  // 1. Main Command Headquarters (walk-through with 4 wide doorways + comms tower)
  ctx.addDetailedBuilding({
    x: 0, z: 0, w: 14, h: 6.2, d: 12,
    wallMat: baseWallMat, trimMat: trimSteel,
    walkThrough: true, doors: { n: true, s: true, e: true, w: true },
    interiorLightHex: 0xfff0cc, rooftopDetail: true,
  });
  ctx.addDecorBox(0, 10.5, 0, 0.35, 8.0, 0.35, trimSteel, false);
  ctx.addDecorBox(0, 12.8, 0, 2.8, 0.22, 0.22, trimSteel, false);

  // 2. Military Hangar Bay (North-West of base — open walk-through)
  ctx.addDetailedBuilding({
    x: -17, z: -15, w: 13, h: 6.8, d: 11,
    wallMat: hangarMat, trimMat: trimSteel,
    walkThrough: true, doors: { n: true, s: true, e: true, w: false },
    interiorLightHex: 0xfff3d1, rooftopDetail: false,
  });

  // 3. Barracks & Armory Building (South-East of base — open walk-through)
  ctx.addDetailedBuilding({
    x: 17, z: 15, w: 13, h: 5.4, d: 10,
    wallMat: baseWallMat, trimMat: trimSteel,
    walkThrough: true, doors: { n: true, s: true, e: false, w: true },
    interiorLightHex: 0xfff3d1, rooftopDetail: true,
  });

  // 4. Military Command Tents (SW and NE corners of base)
  ctx.placeProp(assets.tentMil, -16, 15, 0.15, 4.6, 3.2, 6.6);
  ctx.placeProp(assets.tentMil, 16, -15, Math.PI + 0.15, 4.6, 3.2, 6.6);

  // 5. Tall Military Watchtowers at base perimeter corners (grounded cleanly)
  for (const [wx, wz, rot] of [
    [-25, 25, Math.PI * 0.25],
    [25, -25, -Math.PI * 0.75],
    [25, 25, -Math.PI * 0.25],
    [-25, -25, Math.PI * 0.75],
  ] as [number, number, number][]) {
    ctx.placeProp(assets.watchtower, wx, wz, rot, 3.6, 9.5, 3.6, 1, jungleTerrainHeight(wx, wz) - 0.12);
  }

  // 6. Base Perimeter Compound Walls with wide vehicle gates & tactical breaches
  for (const [wx, wz, ww, wd] of [
    [-14, 24, 14, 0.8], [14, 24, 14, 0.8],
    [-14, -24, 14, 0.8], [14, -24, 14, 0.8],
    [-24, -14, 0.8, 12], [-24, 14, 0.8, 12],
    [24, -14, 0.8, 12], [24, 14, 0.8, 12],
  ] as [number, number, number, number][]) {
    const wy = jungleTerrainHeight(wx, wz);
    ctx.addSolidBox(wx, wy + 1.4, wz, ww, 3.0, wd, fenceMat, 'fence');
  }

  // 7. Military Vehicles (Humvees) & Sandbag Fortifications
  for (const [hx, hz, rot] of [
    [-6, 18, 0.25], [6, -18, Math.PI + 0.25],
    [-34, 6, 1.4], [34, -6, -1.7],
  ] as [number, number, number][]) {
    ctx.placeProp(assets.humveeMil, hx, hz, rot, 2.3, 2.1, 4.8, 1, jungleTerrainHeight(hx, hz) - 0.04);
  }

  for (const [sx, sz, rot] of [
    [-6, 10, 0], [6, -10, Math.PI], [-12, 0, Math.PI / 2], [12, 0, Math.PI / 2],
    [-4, 31, 0.1], [4, -31, Math.PI - 0.1],
  ] as [number, number, number][]) {
    ctx.placeProp(assets.sandbagWall, sx, sz, rot, 3.6, 1.25, 0.95, 1, jungleTerrainHeight(sx, sz) - 0.06);
  }

  // =========================================================================
  // 4. NATURAL ROCK CAVES & UNDERGROUND TUNNELS (Flush with terrain!)
  // =========================================================================
  ctx.addCaveTunnel(-44, 0, 22, 5.4, 4.2, false, rockMat, 0xffc978);
  ctx.addCaveTunnel(32, -40, 18, 5.2, 4.0, true, rockMat, 0xffc978);

  // =========================================================================
  // 5. DENSE TROPICAL JUNGLE FOREST, ROCK FORMATIONS & FALLEN LOGS
  // =========================================================================
  const jungleTrees: [number, number, number, number][] = [
    [-34, 20, 0.4, 1.15], [-38, 36, 1.2, 1.25], [-52, 28, 2.1, 1.3],
    [-54, -22, 0.8, 1.2], [-36, -24, 2.6, 1.15], [-38, -42, 1.7, 1.3],
    [34, 22, 0.9, 1.15], [38, 38, 2.3, 1.25], [54, 26, 0.2, 1.3],
    [55, -24, 1.5, 1.25], [36, -20, 2.8, 1.1], [54, 6, 0.6, 1.2],
    [-16, 42, 1.1, 1.1], [16, 42, 2.5, 1.15], [-16, -42, 0.3, 1.15], [16, -42, 1.9, 1.1],
    [-52, 46, 0.5, 1.3], [52, -46, 2.2, 1.3], [-28, 48, 1.4, 1.2], [28, 48, 2.9, 1.2],
  ];
  for (const [tx, tz, rot, sc] of jungleTrees) {
    // Sink trunk root base -0.22m so sloped hills NEVER show floating tree bases!
    ctx.placeProp(assets.treeJungle, tx, tz, rot, 1.05 * sc, 6.0, 1.05 * sc, sc, jungleTerrainHeight(tx, tz) - 0.22);
  }

  // Dense outer jungle canopy wall beyond playable perimeter (instanced, no shadow casting!)
  for (let i = -58; i <= 58; i += 14) {
    ctx.placeProp(assets.treeJungle, i, -arenaLimit - 4, i * 0.3, 0, 0, 0, 1.55, jungleTerrainHeight(i, -arenaLimit - 4) - 0.3, false);
    ctx.placeProp(assets.treeJungle, i, arenaLimit + 4, i * 0.5, 0, 0, 0, 1.55, jungleTerrainHeight(i, arenaLimit + 4) - 0.3, false);
    ctx.placeProp(assets.treeJungle, -arenaLimit - 4, i, i * 0.2, 0, 0, 0, 1.55, jungleTerrainHeight(-arenaLimit - 4, i) - 0.3, false);
    ctx.placeProp(assets.treeJungle, arenaLimit + 4, i, i * 0.7, 0, 0, 0, 1.55, jungleTerrainHeight(arenaLimit + 4, i) - 0.3, false);
  }

  // Natural Sculpted Rock Formations across jungle paths (embedded -0.25m into hills!)
  for (const [rx, rz, rot, sc] of [
    [-32, 12, 0.5, 1.0], [32, -12, 1.8, 1.0],
    [-30, -34, 2.4, 1.15], [30, 34, 0.9, 1.15],
    [-12, 36, 1.2, 0.85], [12, -36, 2.7, 0.85],
    [-53, 14, 0.3, 1.1], [54, -12, 2.1, 1.1],
  ] as [number, number, number, number][]) {
    ctx.placeProp(assets.rockFormation, rx, rz, rot, 3.5 * sc, 2.8 * sc, 3.1 * sc, sc, jungleTerrainHeight(rx, rz) - 0.25);
  }

  // Fallen Jungle Tree Logs (tactical low cover, grounded cleanly)
  const logGeo = new THREE.CylinderGeometry(0.42, 0.48, 6.2, 10);
  logGeo.rotateZ(Math.PI / 2);
  for (const [lx, lz, rot] of [[-29, -4, 0.2], [29, 4, -0.25], [-8, -48, 0.15], [8, 48, -0.15]]) {
    const by = jungleTerrainHeight(lx, lz);
    const log = new THREE.Mesh(logGeo, logMat);
    log.position.set(lx, by + 0.36, lz);
    log.rotation.y = rot;
    log.castShadow = true;
    log.receiveShadow = true;
    ctx.root.add(log);
    ctx.colliders.push({
      minX: lx - 2.9, maxX: lx + 2.9, minY: by, maxY: by + 0.86, minZ: lz - 0.65, maxZ: lz + 0.65, tag: 'log',
    });
  }

  // Military Supply Crates & Fuel Barrels
  for (const [cx, cz, ry] of [
    [-8, 12, 0.2], [8, -12, -0.2], [-18, -4, 0.5], [18, 4, -0.5],
    [-32, 30, 0.1], [32, -30, -0.1],
  ] as [number, number, number][]) {
    ctx.placeProp(assets.crate, cx, cz, ry, 1.25, 1.15, 1.25, 1, jungleTerrainHeight(cx, cz) - 0.04);
  }
  for (const [bx, bz] of [[-12, 18], [12, -18], [-22, -20], [22, 20]]) {
    ctx.placeProp(assets.barrel, bx, bz, 0.3, 0.72, 0.98, 0.72, 1, jungleTerrainHeight(bx, bz) - 0.04);
  }

  // Visual rocky cliff perimeter boundary (sunk below lowest terrain point)
  const perimH = 9.0;
  ctx.addSolidBox(0, perimH / 2 - 1.0, -arenaLimit, arenaLimit * 2 + 2, perimH, 2.8, rockMat, 'wall', false);
  ctx.addSolidBox(0, perimH / 2 - 1.0, arenaLimit, arenaLimit * 2 + 2, perimH, 2.8, rockMat, 'wall', false);
  ctx.addSolidBox(-arenaLimit, perimH / 2 - 1.0, 0, 2.8, perimH, arenaLimit * 2 + 2, rockMat, 'wall', false);
  ctx.addSolidBox(arenaLimit, perimH / 2 - 1.0, 0, 2.8, perimH, arenaLimit * 2 + 2, rockMat, 'wall', false);

  // Official BY CARTEL STUDIO 3D military base headquarters billboard overlooking the compound
  ctx.addCartelBillboard({
    x: 0,
    z: -25.5,
    rotY: 0,
    width: 11.0,
    height: 5.2,
    elevation: 5.4,
    wallMounted: false,
    accentHex: 0x22c55e,
  });

  const spawns: SpawnPoint[] = [
    // Team A (South Jungle & Base Approach)
    { x: 0, y: 0, z: 54, yaw: 0, team: 'alpha', zone: 'south_clearing' },
    { x: -18, y: 0, z: 52, yaw: -0.2, team: 'alpha', zone: 'sw_ridge' },
    { x: 18, y: 0, z: 52, yaw: 0.2, team: 'alpha', zone: 'se_river' },
    { x: -42, y: 0, z: 46, yaw: -0.5, team: 'alpha', zone: 'sw_jungle' },
    { x: 38, y: 0, z: 48, yaw: 0.4, team: 'alpha', zone: 'se_jungle' },
    { x: 0, y: 0, z: 34, yaw: 0, team: 'alpha', zone: 'south_gate' },
    // Team B (North Jungle & Base Approach)
    { x: 0, y: 0, z: -54, yaw: Math.PI, team: 'bravo', zone: 'north_clearing' },
    { x: -18, y: 0, z: -52, yaw: Math.PI + 0.2, team: 'bravo', zone: 'nw_ridge' },
    { x: 18, y: 0, z: -52, yaw: Math.PI - 0.2, team: 'bravo', zone: 'ne_river' },
    { x: -42, y: 0, z: -46, yaw: Math.PI + 0.5, team: 'bravo', zone: 'nw_jungle' },
    { x: 38, y: 0, z: -48, yaw: Math.PI - 0.4, team: 'bravo', zone: 'ne_jungle' },
    { x: 0, y: 0, z: -34, yaw: Math.PI, team: 'bravo', zone: 'north_gate' },
    // Neutral Flanks (Cave exits & riverbanks)
    { x: -54, y: 0, z: 0, yaw: -Math.PI / 2, team: 'flank', zone: 'west_cave_flank' },
    { x: 54, y: 0, z: 0, yaw: Math.PI / 2, team: 'flank', zone: 'east_stream_flank' },
    { x: -34, y: 0, z: -14, yaw: -Math.PI / 2, team: 'flank', zone: 'west_woods' },
    { x: 34, y: 0, z: 14, yaw: Math.PI / 2, team: 'flank', zone: 'east_woods' },
  ];

  const patrolPoints = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-17, 0, -15),
    new THREE.Vector3(17, 0, 15),
    new THREE.Vector3(0, 0, 26),
    new THREE.Vector3(0, 0, -26),
    new THREE.Vector3(-44, 0, 0),
    new THREE.Vector3(32, 0, -40),
    new THREE.Vector3(36, 0, 14),
    new THREE.Vector3(-34, 0, 22),
    new THREE.Vector3(34, 0, -22),
  ];

  return { spawns, patrolPoints };
}

import * as THREE from 'three';
import type { SpawnPoint } from '../types';
import { createTerrainMesh, makeSignTexture, type MapBuildContext } from '../mapHelpers';

export function metroTerrainHeight(_x: number, _z: number): number {
  return 0;
}

export function buildMetroDistrict(ctx: MapBuildContext): {
  spawns: SpawnPoint[];
  patrolPoints: THREE.Vector3[];
} {
  const { assets, arenaLimit } = ctx;

  // Ground asphalt road network
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: assets.asphaltColor,
    normalMap: assets.asphaltNorm,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: assets.asphaltRough,
    roughness: 0.84,
    metalness: 0.08,
  });
  ctx.root.add(createTerrainMesh(arenaLimit, metroTerrainHeight, asphaltMat, 24));

  const concreteMat = new THREE.MeshStandardMaterial({
    map: assets.concreteColor,
    color: 0xd6dce4,
    roughness: 0.82,
    metalness: 0.08,
  });
  const facadeCool = new THREE.MeshStandardMaterial({
    map: assets.facadeColor,
    color: 0xe2e8f0,
    roughness: 0.52,
    metalness: 0.24,
  });
  const facadeWarm = new THREE.MeshStandardMaterial({
    map: assets.facadeColor,
    color: 0xd9cfc0,
    roughness: 0.60,
    metalness: 0.16,
  });
  const facadeSlate = new THREE.MeshStandardMaterial({
    map: assets.facadeColor,
    color: 0x94a3b8,
    roughness: 0.55,
    metalness: 0.28,
  });
  const trimDark = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.35 });
  const awningBlue = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.7 });
  const awningRed = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.7 });
  const awningGreen = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.7 });
  const yellowPaint = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.78 });
  const whitePaint = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.82 });
  const hazardMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.5, metalness: 0.2 });

  // Road markings: Main N-S & E-W avenues + outer ring roads
  ctx.addGroundStrip(0, 0, 0.38, 118, yellowPaint);
  ctx.addGroundStrip(0, 0, 118, 0.38, yellowPaint);
  ctx.addGroundStrip(-44, 0, 0.3, 108, whitePaint);
  ctx.addGroundStrip(44, 0, 0.3, 108, whitePaint);
  ctx.addGroundStrip(0, -44, 108, 0.3, whitePaint);
  ctx.addGroundStrip(0, 44, 108, 0.3, whitePaint);

  // Crosswalks at central intersection
  for (const cz of [-12, 12]) {
    for (let sx = -5.5; sx <= 5.5; sx += 1.55) {
      ctx.addGroundStrip(sx, cz, 0.78, 3.0, whitePaint);
    }
  }
  for (const cx of [-12, 12]) {
    for (let sz = -5.5; sz <= 5.5; sz += 1.55) {
      ctx.addGroundStrip(cx, sz, 3.0, 0.78, whitePaint);
    }
  }

  // Raised city block sidewalks (4 quadrants around central avenue)
  for (const [sx, sz] of [[-24, 24], [24, 24], [-24, -24], [24, -24]]) {
    ctx.addGroundStrip(sx, sz, 28, 28, concreteMat, 0.04);
  }

  // 4 Primary Walk-Through City Block Buildings (apartments, offices, shops, cafes) with multiple doorways!
  ctx.addDetailedBuilding({
    x: -24, z: 22, w: 15, h: 17, d: 13,
    wallMat: facadeCool, trimMat: trimDark,
    walkThrough: true, doors: { n: true, s: true, e: true, w: true },
    interiorLightHex: 0xfff1d6, awningSide: 'e', awningMat: awningBlue,
  });
  ctx.addDetailedBuilding({
    x: 24, z: 22, w: 15, h: 19, d: 13,
    wallMat: facadeWarm, trimMat: trimDark,
    walkThrough: true, doors: { n: true, s: true, e: true, w: true },
    interiorLightHex: 0xfff1d6, awningSide: 'w', awningMat: awningGreen,
  });
  ctx.addDetailedBuilding({
    x: -24, z: -22, w: 15, h: 18, d: 13,
    wallMat: facadeWarm, trimMat: trimDark,
    walkThrough: true, doors: { n: true, s: true, e: true, w: true },
    interiorLightHex: 0xfff1d6, awningSide: 'e', awningMat: awningRed,
  });
  ctx.addDetailedBuilding({
    x: 24, z: -22, w: 15, h: 16, d: 13,
    wallMat: facadeCool, trimMat: trimDark,
    walkThrough: true, doors: { n: true, s: true, e: true, w: true },
    interiorLightHex: 0xfff1d6, awningSide: 'w', awningMat: awningBlue,
  });

  // Secondary Corner Commercial Buildings (forming outer connected streets & alleys)
  ctx.addDetailedBuilding({
    x: -48, z: 38, w: 12, h: 22, d: 14, wallMat: facadeSlate, trimMat: trimDark, rooftopDetail: true,
  });
  ctx.addDetailedBuilding({
    x: 48, z: 38, w: 12, h: 20, d: 14, wallMat: facadeCool, trimMat: trimDark, rooftopDetail: true,
  });
  ctx.addDetailedBuilding({
    x: -48, z: -38, w: 12, h: 21, d: 14, wallMat: facadeCool, trimMat: trimDark, rooftopDetail: true,
  });
  ctx.addDetailedBuilding({
    x: 48, z: -38, w: 12, h: 24, d: 14, wallMat: facadeSlate, trimMat: trimDark, rooftopDetail: true,
  });

  // Storefront signs on the 4 main city blocks
  const shopSigns = [
    { x: -16.3, z: 22, t: 'METRO CAFE', s: 'COFFEE & BAKERY', bg: '#1e293b', fg: '#f8fafc', ac: '#38bdf8' },
    { x: 16.3, z: 22, t: 'APEX FINANCE', s: 'TOWER PLAZA', bg: '#14532d', fg: '#f8fafc', ac: '#4ade80' },
    { x: -16.3, z: -22, t: 'GRAND HOTEL', s: 'DOWNTOWN SUITES', bg: '#7f1d1d', fg: '#fef2f2', ac: '#fbbf24' },
    { x: 16.3, z: -22, t: 'CENTRAL MART', s: 'OPEN 24 HOURS', bg: '#1e3a8a', fg: '#f8fafc', ac: '#60a5fa' },
  ];
  for (const s of shopSigns) {
    const tex = makeSignTexture(s.t, s.s, s.bg, s.fg, s.ac, false);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.12 });
    ctx.addDecorBox(s.x, 4.4, s.z, 0.22, 1.35, 6.2, mat);
  }

  // Central Elevated Pedestrian Overpass Bridge with Walkable Ramps (Verticality + Circular Flow!)
  ctx.addElevatedDeck(0, 3.6, 0, 14, 5.2, concreteMat, trimDark, { e: true, w: true });
  ctx.addWalkableRamp(
    { x: -11.5, z: 0, width: 9.0, length: 4.8, yLow: 0, yHigh: 3.6, climbDir: '+x' },
    concreteMat,
    trimDark
  );
  ctx.addWalkableRamp(
    { x: 11.5, z: 0, width: 9.0, length: 4.8, yLow: 0, yHigh: 3.6, climbDir: '-x' },
    concreteMat,
    trimDark
  );

  // Construction Zone in West Mid-Street (scaffold barriers, forklift, crates)
  ctx.addSolidBox(-42, 0.65, -4, 1.2, 1.3, 6.0, hazardMat, 'barrier');
  ctx.addSolidBox(-42, 0.65, 4, 1.2, 1.3, 6.0, concreteMat, 'barrier');
  ctx.placeProp(assets.forklift, -46, 0, 0.5, 1.9, 2.1, 2.5);
  ctx.addContainer(-51, 0, 0, true, 1);

  // East Courtyard Parking Area (jersey barriers + parked cars)
  ctx.addSolidBox(42, 0.65, -6, 1.2, 1.3, 5.0, concreteMat, 'barrier');
  ctx.addSolidBox(42, 0.65, 6, 1.2, 1.3, 5.0, concreteMat, 'barrier');

  // Tactical slide gates connecting alleys
  ctx.addSlideGate(-24, 0, false);
  ctx.addSlideGate(24, 0, false);
  ctx.addSlideGate(0, 22, true);
  ctx.addSlideGate(0, -22, true);

  // Jersey barriers & tactical cover along avenues
  for (const [bx, bz, bw, bd] of [
    [-7, 34, 6.5, 1.2], [7, 34, 6.5, 1.2],
    [-7, -34, 6.5, 1.2], [7, -34, 6.5, 1.2],
    [-34, 12, 1.2, 5.5], [34, -12, 1.2, 5.5],
  ] as [number, number, number, number][]) {
    ctx.addSolidBox(bx, 0.72, bz, bw, 1.44, bd, concreteMat, 'barrier');
  }

  // Real 3D Vehicles: City Transit Buses + Parked Sedans
  ctx.placeProp(assets.busCity, -5.2, 26, 0.04, 2.7, 3.2, 9.6);
  ctx.placeProp(assets.busCity, 5.2, -26, Math.PI - 0.04, 2.7, 3.2, 9.6);
  ctx.placeProp(assets.sedan, 6.5, 16, 0.08, 2.1, 1.6, 4.5);
  ctx.placeProp(assets.sedan, -6.5, -16, Math.PI + 0.08, 2.1, 1.6, 4.5);
  ctx.placeProp(assets.sedan, 46, 14, 0, 2.1, 1.6, 4.5);
  ctx.placeProp(assets.sedan, 46, -14, Math.PI, 2.1, 1.6, 4.5);
  ctx.placeProp(assets.sedan, -36, -12, 0.12, 2.1, 1.6, 4.5);
  ctx.placeProp(assets.sedan, 36, 12, Math.PI - 0.12, 2.1, 1.6, 4.5);
  ctx.placeProp(assets.sedan, -20, 42, Math.PI / 2, 2.1, 1.6, 4.5);
  ctx.placeProp(assets.sedan, 20, -42, -Math.PI / 2, 2.1, 1.6, 4.5);

  // Real 3D Urban Street Trees in Planters
  for (const [tx, tz] of [
    [-13.5, 14], [13.5, 14], [-13.5, -14], [13.5, -14],
    [-13.5, 34], [13.5, 34], [-13.5, -34], [13.5, -34],
    [-35, 26], [35, 26], [-35, -26], [35, -26],
  ]) {
    ctx.placeProp(assets.treeUrban, tx, tz, tx * 0.2, 1.65, 5.5, 1.65);
  }

  // Real 3D Streetlights & Traffic Lights
  for (const [lx, lz, rot] of [
    [-11.5, 19, -Math.PI / 2], [11.5, 19, Math.PI / 2],
    [-11.5, -19, -Math.PI / 2], [11.5, -19, Math.PI / 2],
    [-11.5, 42, -Math.PI / 2], [11.5, -42, Math.PI / 2],
    [-38, 0, 0], [38, 0, Math.PI],
  ] as [number, number, number][]) {
    ctx.placeProp(assets.streetlight, lx, lz, rot, 0.5, 6.5, 0.5);
  }
  ctx.placeProp(assets.trafficLight, -10.5, 10.5, 0, 0.5, 6.0, 0.5);
  ctx.placeProp(assets.trafficLight, 10.5, -10.5, Math.PI, 0.5, 6.0, 0.5);

  // Tactical Crates & Barrels
  for (const [cx, cz, ry] of [
    [-18, 8, 0.2], [18, -8, -0.2], [-36, 6, 0.4], [36, -6, -0.4],
    [-46, -12, 0.1], [46, 22, -0.1], [10, 39, 0.3], [-10, -39, -0.3],
  ] as [number, number, number][]) {
    ctx.placeProp(assets.crate, cx, cz, ry, 1.25, 1.15, 1.25);
  }
  for (const [bx, bz] of [[-44, 6], [44, -6], [-15, 30], [15, -30], [-30, -36], [30, 36]]) {
    ctx.placeProp(assets.barrel, bx, bz, 0.4, 0.72, 0.98, 0.72);
  }

  // Visual Perimeter Boundary Framing + Distant City Skyline outside playable arena
  const perimH = 12;
  ctx.addSolidBox(0, perimH / 2, -arenaLimit, arenaLimit * 2 + 2, perimH, 2.4, facadeSlate, 'wall', false);
  ctx.addSolidBox(0, perimH / 2, arenaLimit, arenaLimit * 2 + 2, perimH, 2.4, facadeSlate, 'wall', false);
  ctx.addSolidBox(-arenaLimit, perimH / 2, 0, 2.4, perimH, arenaLimit * 2 + 2, facadeSlate, 'wall', false);
  ctx.addSolidBox(arenaLimit, perimH / 2, 0, 2.4, perimH, arenaLimit * 2 + 2, facadeSlate, 'wall', false);

  for (const [sx, sz, sh] of [
    [-44, -80, 44], [-14, -84, 56], [18, -82, 48], [46, -78, 38],
    [-44, 80, 40], [14, 84, 52], [-80, -24, 46], [-80, 24, 38],
    [80, -24, 50], [80, 24, 42],
  ] as [number, number, number][]) {
    ctx.addDecorBox(sx, sh / 2, sz, 16, sh, 16, facadeCool);
  }

  // Official BY CARTEL STUDIO 3D city advertisement billboard mounted on NE block facade facing central avenue
  ctx.addCartelBillboard({
    x: 24,
    z: -15.1,
    rotY: 0,
    width: 11.4,
    height: 5.5,
    elevation: 7.5,
    wallMounted: true,
    accentHex: 0x3b82f6,
  });

  // 16 Distributed, Unobstructed Spawn Points across multiple city zones
  const spawns: SpawnPoint[] = [
    // Team A (South Metro Zones)
    { x: 0, y: 0, z: 52, yaw: 0, team: 'alpha', zone: 'south_ave' },
    { x: -16, y: 0, z: 52, yaw: 0, team: 'alpha', zone: 'sw_plaza' },
    { x: 16, y: 0, z: 52, yaw: 0, team: 'alpha', zone: 'se_plaza' },
    { x: -34, y: 0, z: 48, yaw: -0.35, team: 'alpha', zone: 'sw_street' },
    { x: 34, y: 0, z: 48, yaw: 0.35, team: 'alpha', zone: 'se_street' },
    { x: -54, y: 0, z: 22, yaw: -1.1, team: 'alpha', zone: 'west_alley_s' },
    // Team B (North Metro Zones)
    { x: 0, y: 0, z: -52, yaw: Math.PI, team: 'bravo', zone: 'north_ave' },
    { x: -16, y: 0, z: -52, yaw: Math.PI, team: 'bravo', zone: 'nw_plaza' },
    { x: 16, y: 0, z: -52, yaw: Math.PI, team: 'bravo', zone: 'ne_plaza' },
    { x: -34, y: 0, z: -48, yaw: Math.PI + 0.35, team: 'bravo', zone: 'nw_street' },
    { x: 34, y: 0, z: -48, yaw: Math.PI - 0.35, team: 'bravo', zone: 'ne_street' },
    { x: 54, y: 0, z: -22, yaw: Math.PI - 1.1, team: 'bravo', zone: 'east_alley_n' },
    // Neutral Flank Zones (dynamic respawn backups)
    { x: -54, y: 0, z: -18, yaw: -Math.PI / 2, team: 'flank', zone: 'west_flank' },
    { x: 54, y: 0, z: 18, yaw: Math.PI / 2, team: 'flank', zone: 'east_flank' },
    { x: -36, y: 0, z: 0, yaw: -Math.PI / 2, team: 'flank', zone: 'construction_yard' },
    { x: 36, y: 0, z: 0, yaw: Math.PI / 2, team: 'flank', zone: 'east_parking' },
  ];

  const patrolPoints = [
    new THREE.Vector3(0, 0, 14),
    new THREE.Vector3(0, 0, -14),
    new THREE.Vector3(-24, 0, 22),
    new THREE.Vector3(24, 0, 22),
    new THREE.Vector3(-24, 0, -22),
    new THREE.Vector3(24, 0, -22),
    new THREE.Vector3(-38, 0, 0),
    new THREE.Vector3(38, 0, 0),
    new THREE.Vector3(-12, 0, 38),
    new THREE.Vector3(12, 0, -38),
    new THREE.Vector3(-42, 0, 22),
    new THREE.Vector3(42, 0, -22),
  ];

  return { spawns, patrolPoints };
}

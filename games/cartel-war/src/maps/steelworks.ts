import * as THREE from 'three';
import type { SpawnPoint } from '../types';
import { createTerrainMesh, type MapBuildContext } from '../mapHelpers';

export function steelworksTerrainHeight(_x: number, _z: number): number {
  return 0;
}

export function buildSteelworks(ctx: MapBuildContext): {
  spawns: SpawnPoint[];
  patrolPoints: THREE.Vector3[];
} {
  const { assets, arenaLimit } = ctx;

  // Heavy weathered industrial concrete yard floor
  const concreteFloor = new THREE.MeshStandardMaterial({
    map: assets.concreteColor,
    color: 0xbec7d4,
    roughness: 0.84,
    metalness: 0.12,
  });
  ctx.root.add(createTerrainMesh(arenaLimit, steelworksTerrainHeight, concreteFloor, 24));

  const wareMat = new THREE.MeshStandardMaterial({
    map: assets.wareColor,
    color: 0xcbd5e1,
    roughness: 0.72,
    metalness: 0.28,
  });
  const wareRustMat = new THREE.MeshStandardMaterial({
    map: assets.wareColor,
    color: 0xa68e7c,
    roughness: 0.78,
    metalness: 0.24,
  });
  const grateMat = new THREE.MeshStandardMaterial({
    map: assets.metalGrateColor,
    color: 0x9aa4b2,
    roughness: 0.52,
    metalness: 0.62,
  });
  const steelDark = new THREE.MeshStandardMaterial({ color: 0x2d3542, roughness: 0.5, metalness: 0.58 });
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.38, metalness: 0.68 });
  const yellowPaint = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.78 });
  const hazardMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.52, metalness: 0.25 });

  // Industrial factory safety lanes
  ctx.addGroundStrip(0, 0, 114, 0.42, yellowPaint);
  ctx.addGroundStrip(-20, 0, 0.38, 110, yellowPaint);
  ctx.addGroundStrip(20, 0, 0.38, 110, yellowPaint);
  ctx.addGroundStrip(0, 26, 92, 0.38, yellowPaint);
  ctx.addGroundStrip(0, -26, 92, 0.38, yellowPaint);

  // =========================================================================
  // 4 LARGE WALK-THROUGH INDUSTRIAL WAREHOUSES & FACTORY HALLS
  // =========================================================================
  ctx.addDetailedBuilding({
    x: -32, z: 22, w: 16, h: 9.2, d: 14,
    wallMat: wareMat, trimMat: steelDark,
    walkThrough: true, doors: { n: true, s: true, e: true, w: true },
    interiorLightHex: 0xffe8c2, rooftopDetail: true,
  });
  ctx.addDetailedBuilding({
    x: 32, z: 22, w: 16, h: 9.2, d: 14,
    wallMat: wareRustMat, trimMat: steelDark,
    walkThrough: true, doors: { n: true, s: true, e: true, w: true },
    interiorLightHex: 0xffe8c2, rooftopDetail: true,
  });
  ctx.addDetailedBuilding({
    x: -32, z: -22, w: 16, h: 9.2, d: 14,
    wallMat: wareRustMat, trimMat: steelDark,
    walkThrough: true, doors: { n: true, s: true, e: true, w: true },
    interiorLightHex: 0xffe8c2, rooftopDetail: true,
  });
  ctx.addDetailedBuilding({
    x: 32, z: -22, w: 16, h: 9.2, d: 14,
    wallMat: wareMat, trimMat: steelDark,
    walkThrough: true, doors: { n: true, s: true, e: true, w: true },
    interiorLightHex: 0xffe8c2, rooftopDetail: true,
  });

  // =========================================================================
  // CENTRAL ELEVATED CONTROL ROOM & METAL CATWALK BRIDGES (Walkable!)
  // =========================================================================
  // Central elevated steel platform deck at Y = 3.6m
  ctx.addElevatedDeck(0, 3.6, 0, 12, 10, grateMat, steelDark, { n: true, s: true, e: true, w: true });
  // Walkable catwalk bridges extending East & West
  ctx.addElevatedDeck(-14, 3.6, 0, 16, 3.8, grateMat, steelDark, { e: true, w: true });
  ctx.addElevatedDeck(14, 3.6, 0, 16, 3.8, grateMat, steelDark, { e: true, w: true });
  // 4 Walkable Industrial Stair Ramps leading up onto the central & flank catwalks
  ctx.addWalkableRamp(
    { x: 0, z: 9.5, width: 4.2, length: 9.0, yLow: 0, yHigh: 3.6, climbDir: '-z' },
    grateMat,
    hazardMat
  );
  ctx.addWalkableRamp(
    { x: 0, z: -9.5, width: 4.2, length: 9.0, yLow: 0, yHigh: 3.6, climbDir: '+z' },
    grateMat,
    hazardMat
  );
  ctx.addWalkableRamp(
    { x: -26.5, z: 0, width: 9.0, length: 3.6, yLow: 0, yHigh: 3.6, climbDir: '+x' },
    grateMat,
    hazardMat
  );
  ctx.addWalkableRamp(
    { x: 26.5, z: 0, width: 9.0, length: 3.6, yLow: 0, yHigh: 3.6, climbDir: '-x' },
    grateMat,
    hazardMat
  );

  // =========================================================================
  // REAL 3D INDUSTRIAL MACHINERY, PRESSURIZED STORAGE TANKS & OVERHEAD PIPES
  // =========================================================================
  // Heavy Turbine Machinery inside & around factory bays
  ctx.placeProp(assets.industrialMachinery, -12, 16, 0, 3.1, 2.8, 4.5);
  ctx.placeProp(assets.industrialMachinery, 12, -16, Math.PI, 3.1, 2.8, 4.5);
  ctx.placeProp(assets.industrialMachinery, -48, 0, Math.PI / 2, 3.1, 2.8, 4.5);
  ctx.placeProp(assets.industrialMachinery, 48, 0, -Math.PI / 2, 3.1, 2.8, 4.5);

  // Pressurized Horizontal Storage Tanks in North & South yards
  ctx.placeProp(assets.storageTank, -16, -38, Math.PI / 2, 3.2, 3.6, 7.2);
  ctx.placeProp(assets.storageTank, 16, 38, -Math.PI / 2, 3.2, 3.6, 7.2);
  ctx.placeProp(assets.storageTank, -50, -24, 0, 3.2, 3.6, 7.2);
  ctx.placeProp(assets.storageTank, 50, 24, Math.PI, 3.2, 3.6, 7.2);

  // Overhead steel pipeline network connecting the 4 factory halls
  const pipeGeoX = new THREE.CylinderGeometry(0.45, 0.45, 64, 12);
  pipeGeoX.rotateZ(Math.PI / 2);
  for (const pz of [-14, -4, 4, 14]) {
    const p = new THREE.Mesh(pipeGeoX, pipeMat);
    p.position.set(0, 8.2, pz);
    p.castShadow = true;
    ctx.root.add(p);
  }

  // Stacked Shipping Containers in Loading Yards
  ctx.addContainer(-13, 0, -18, false, 0);
  ctx.addContainer(-13, 1, -18, false, 2);
  ctx.addContainer(13, 0, 18, false, 1);
  ctx.addContainer(13, 1, 18, false, 0);
  ctx.addContainer(16, 0, -28, true, 3);
  ctx.addContainer(-16, 0, 28, true, 4);
  ctx.addContainer(-48, 0, 22, true, 1);
  ctx.addContainer(48, 0, -22, true, 2);

  // Tactical slide gates
  ctx.addSlideGate(-20, 10, false);
  ctx.addSlideGate(20, -10, false);
  ctx.addSlideGate(0, 26, true);
  ctx.addSlideGate(0, -26, true);

  // Forklifts, Industrial Streetlights, Crates & Barrels
  ctx.placeProp(assets.forklift, 8, 28, -0.5, 1.9, 2.1, 2.5);
  ctx.placeProp(assets.forklift, -8, -28, 2.6, 1.9, 2.1, 2.5);
  ctx.placeProp(assets.forklift, -38, 0, 1.5, 1.9, 2.1, 2.5);
  ctx.placeProp(assets.forklift, 38, 0, -1.5, 1.9, 2.1, 2.5);

  for (const [lx, lz, rot] of [
    [-18, 36, 0], [18, -36, Math.PI], [-44, 12, -Math.PI / 2], [44, -12, Math.PI / 2],
  ] as [number, number, number][]) {
    ctx.placeProp(assets.streetlight, lx, lz, rot, 0.5, 6.5, 0.5);
  }

  for (const [cx, cz, ry] of [
    [-6, 18, 0.1], [6, -18, -0.1], [-24, 38, 0.25], [24, -38, -0.25],
    [-40, -10, 0.4], [40, 10, -0.4],
  ] as [number, number, number][]) {
    ctx.placeProp(assets.crate, cx, cz, ry, 1.25, 1.15, 1.25);
  }
  for (const [bx, bz] of [[-12, -8], [12, 8], [-22, 34], [22, -34], [-44, -34], [44, 34]]) {
    ctx.placeProp(assets.barrel, bx, bz, 0.3, 0.72, 0.98, 0.72);
  }

  // Industrial Plant Perimeter Walls & Distant Smokestacks
  const perimH = 11.5;
  ctx.addSolidBox(0, perimH / 2, -arenaLimit, arenaLimit * 2 + 2, perimH, 2.6, wareMat, 'wall', false);
  ctx.addSolidBox(0, perimH / 2, arenaLimit, arenaLimit * 2 + 2, perimH, 2.6, wareMat, 'wall', false);
  ctx.addSolidBox(-arenaLimit, perimH / 2, 0, 2.6, perimH, arenaLimit * 2 + 2, wareMat, 'wall', false);
  ctx.addSolidBox(arenaLimit, perimH / 2, 0, 2.6, perimH, arenaLimit * 2 + 2, wareMat, 'wall', false);

  const stackGeo = new THREE.CylinderGeometry(2.0, 2.8, 36, 14);
  for (const [sx, sz] of [[-36, -78], [36, -78], [-78, 20], [78, -20]]) {
    const st = new THREE.Mesh(stackGeo, steelDark);
    st.position.set(sx, 18, sz);
    ctx.root.add(st);
  }

  // Official BY CARTEL STUDIO 3D industrial building billboard mounted on NW warehouse facing central yard
  ctx.addCartelBillboard({
    x: -32,
    z: -14.6,
    rotY: 0,
    width: 11.6,
    height: 5.4,
    elevation: 4.8,
    wallMounted: true,
    accentHex: 0x38bdf8,
  });

  const spawns: SpawnPoint[] = [
    // Team A (South Loading Yard)
    { x: 0, y: 0, z: 54, yaw: 0, team: 'alpha', zone: 'south_gate' },
    { x: -18, y: 0, z: 52, yaw: 0, team: 'alpha', zone: 'sw_yard' },
    { x: 18, y: 0, z: 52, yaw: 0, team: 'alpha', zone: 'se_yard' },
    { x: -38, y: 0, z: 46, yaw: -0.35, team: 'alpha', zone: 'sw_dock' },
    { x: 38, y: 0, z: 46, yaw: 0.35, team: 'alpha', zone: 'se_dock' },
    { x: 0, y: 0, z: 38, yaw: 0, team: 'alpha', zone: 'south_lane' },
    // Team B (North Loading Yard)
    { x: 0, y: 0, z: -54, yaw: Math.PI, team: 'bravo', zone: 'north_gate' },
    { x: -18, y: 0, z: -52, yaw: Math.PI, team: 'bravo', zone: 'nw_yard' },
    { x: 18, y: 0, z: -52, yaw: Math.PI, team: 'bravo', zone: 'ne_yard' },
    { x: -38, y: 0, z: -46, yaw: Math.PI + 0.35, team: 'bravo', zone: 'nw_dock' },
    { x: 38, y: 0, z: -46, yaw: Math.PI - 0.35, team: 'bravo', zone: 'ne_dock' },
    { x: 0, y: 0, z: -38, yaw: Math.PI, team: 'bravo', zone: 'north_lane' },
    // Neutral Flanks
    { x: -55, y: 0, z: 0, yaw: -Math.PI / 2, team: 'flank', zone: 'west_turbines' },
    { x: 55, y: 0, z: 0, yaw: Math.PI / 2, team: 'flank', zone: 'east_turbines' },
    { x: -42, y: 0, z: -10, yaw: -Math.PI / 2, team: 'flank', zone: 'west_bay' },
    { x: 42, y: 0, z: 10, yaw: Math.PI / 2, team: 'flank', zone: 'east_bay' },
  ];

  const patrolPoints = [
    new THREE.Vector3(0, 0, 18),
    new THREE.Vector3(0, 0, -18),
    new THREE.Vector3(-32, 0, 22),
    new THREE.Vector3(32, 0, 22),
    new THREE.Vector3(-32, 0, -22),
    new THREE.Vector3(32, 0, -22),
    new THREE.Vector3(-42, 0, 0),
    new THREE.Vector3(42, 0, 0),
    new THREE.Vector3(-14, 0, 34),
    new THREE.Vector3(14, 0, -34),
  ];

  return { spawns, patrolPoints };
}

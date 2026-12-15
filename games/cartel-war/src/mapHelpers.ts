import * as THREE from 'three';
import type { ColliderBox } from './types';
import type { RampCollider } from './physics';

export interface SharedMapAssets {
  // Textures
  asphaltColor: THREE.Texture;
  asphaltNorm: THREE.Texture;
  asphaltRough: THREE.Texture;
  contColor: THREE.Texture;
  contNorm: THREE.Texture;
  contRough: THREE.Texture;
  wareColor: THREE.Texture;
  sandColor: THREE.Texture;
  jungleColor: THREE.Texture;
  concreteColor: THREE.Texture;
  facadeColor: THREE.Texture;
  rockColor: THREE.Texture;
  metalGrateColor: THREE.Texture;
  cartelBillboardTex: THREE.Texture;
  // GLB 3D Models
  forklift: THREE.Group;
  barrel: THREE.Group;
  crate: THREE.Group;
  treeJungle: THREE.Group;
  sedan: THREE.Group;
  busCity: THREE.Group;
  humveeMil: THREE.Group;
  watchtower: THREE.Group;
  tentMil: THREE.Group;
  rockFormation: THREE.Group;
  cactusDesert: THREE.Group;
  treeUrban: THREE.Group;
  streetlight: THREE.Group;
  trafficLight: THREE.Group;
  industrialMachinery: THREE.Group;
  storageTank: THREE.Group;
  sandbagWall: THREE.Group;
}

export interface CartelBillboardOpts {
  x: number;
  z: number;
  rotY: number;
  width?: number;
  height?: number;
  elevation?: number;
  wallMounted?: boolean;
  accentHex?: number;
}

export interface MapBuildContext {
  root: THREE.Group;
  assets: SharedMapAssets;
  colliders: ColliderBox[];
  ramps: RampCollider[];
  arenaLimit: number;
  getTerrainHeight: (x: number, z: number) => number;
  addSolidBox: (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    tag?: string,
    castShadow?: boolean
  ) => THREE.Mesh;
  addDecorBox: (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    castShadow?: boolean
  ) => THREE.Mesh;
  addGroundStrip: (x: number, z: number, w: number, d: number, mat: THREE.Material, yOffset?: number) => THREE.Mesh;
  placeProp: (
    template: THREE.Group,
    x: number,
    z: number,
    rotY: number,
    colW: number,
    colH: number,
    colD: number,
    scale?: number,
    yOverride?: number,
    castShadow?: boolean
  ) => void;
  addDetailedBuilding: (opts: DetailedBuildingOpts) => void;
  addWalkableRamp: (ramp: RampCollider, mat: THREE.Material, railMat?: THREE.Material) => void;
  addElevatedDeck: (
    x: number,
    yTop: number,
    z: number,
    w: number,
    d: number,
    deckMat: THREE.Material,
    railMat: THREE.Material,
    openSides?: { n?: boolean; s?: boolean; e?: boolean; w?: boolean }
  ) => void;
  addSlideGate: (x: number, z: number, alongX: boolean) => void;
  addContainer: (x: number, yLevel: number, z: number, rotated: boolean, colorIdx: number) => void;
  addCaveTunnel: (
    x: number,
    z: number,
    length: number,
    width: number,
    height: number,
    alongX: boolean,
    rockMat: THREE.Material,
    lightColor?: number
  ) => void;
  addMapPointLight: (
    color: number,
    intensity: number,
    distance: number,
    decay: number,
    x: number,
    y: number,
    z: number,
    priority?: number
  ) => THREE.PointLight;
  addCartelBillboard: (opts: CartelBillboardOpts) => void;
  finalize: () => void;
}

export interface DetailedBuildingOpts {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  wallMat: THREE.Material;
  trimMat: THREE.Material;
  accentMat?: THREE.Material;
  windowGlowMat?: THREE.Material;
  /** If true, creates an accessible ground-floor walk-through interior with wide doorways on 2-4 sides */
  walkThrough?: boolean;
  /** Which sides have open doorways when walkThrough is true */
  doors?: { n?: boolean; s?: boolean; e?: boolean; w?: boolean };
  /** Interior light color (optional) */
  interiorLightHex?: number;
  /** Adds rooftop HVAC & parapet details */
  rooftopDetail?: boolean;
  /** Awning on facing side */
  awningSide?: 'n' | 's' | 'e' | 'w';
  awningMat?: THREE.Material;
}

export function makeSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  fgHex: string,
  accentHex: string,
  vertical = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = vertical ? 128 : 512;
  canvas.height = vertical ? 512 : 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);

  ctx.fillStyle = fgHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (vertical) {
    ctx.font = 'bold 42px sans-serif';
    const chars = Array.from(title);
    const step = (canvas.height - 86) / Math.max(1, chars.length);
    chars.forEach((ch, idx) => {
      ctx.fillText(ch, canvas.width / 2, 50 + idx * step);
    });
  } else {
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText(title, canvas.width / 2, subtitle ? 48 : 64);
    if (subtitle) {
      ctx.font = 'bold 22px sans-serif';
      ctx.fillStyle = accentHex;
      ctx.fillText(subtitle, canvas.width / 2, 96);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.ownedByMap = true;
  return tex;
}

export function createTerrainMesh(
  arenaLimit: number,
  getTerrainHeight: (x: number, z: number) => number,
  mat: THREE.Material,
  segments = 56,
  vertexColorFn?: (x: number, y: number, z: number, outColor: THREE.Color) => void
): THREE.Mesh {
  const size = (arenaLimit + 28) * 2;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = vertexColorFn ? new Float32Array(pos.count * 3) : null;
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    const vy = getTerrainHeight(vx, vz);
    pos.setY(i, vy);
    if (vertexColorFn && colors) {
      vertexColorFn(vx, vy, vz, tmpColor);
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
  }
  if (colors) {
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.userData.ownedGeo = true;
  return mesh;
}

/** Disposes map-owned geometries, materials, and canvas textures when switching maps. */
export function disposeMapRoot(root: THREE.Group): void {
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh || (obj as THREE.Points).isPoints) {
      if (mesh.geometry && mesh.userData.ownedGeo !== false && !mesh.userData.sharedAssetGeo) {
        seenGeo.add(mesh.geometry);
      }
      if (mesh.material && !mesh.userData.sharedAssetMat) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) seenMat.add(m);
      }
    }
  });
  for (const g of seenGeo) g.dispose();
  for (const m of seenMat) {
    const sm = m as THREE.MeshStandardMaterial;
    if (sm.map?.userData?.ownedByMap) sm.map.dispose();
    if (sm.emissiveMap?.userData?.ownedByMap) sm.emissiveMap.dispose();
    m.dispose();
  }
  while (root.children.length > 0) {
    root.remove(root.children[0]);
  }
}

interface PropPlacement {
  matrix: THREE.Matrix4;
  castShadow: boolean;
}

interface ExtractedSubmesh {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  localMatrix: THREE.Matrix4;
}

const submeshCache = new WeakMap<THREE.Group, ExtractedSubmesh[]>();

function getTemplateSubmeshes(template: THREE.Group): ExtractedSubmesh[] {
  const cached = submeshCache.get(template);
  if (cached) return cached;
  template.updateMatrixWorld(true);
  const invRoot = template.matrixWorld.clone().invert();
  const list: ExtractedSubmesh[] = [];
  template.traverse((c) => {
    const mesh = c as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      const localMatrix = invRoot.clone().multiply(mesh.matrixWorld);
      list.push({
        geometry: mesh.geometry,
        material: mesh.material,
        localMatrix,
      });
    }
  });
  submeshCache.set(template, list);
  return list;
}

export function createBuildContext(
  root: THREE.Group,
  assets: SharedMapAssets,
  arenaLimit: number,
  getTerrainHeight: (x: number, z: number) => number
): MapBuildContext {
  const colliders: ColliderBox[] = [];
  const ramps: RampCollider[] = [];
  const boxGeoCache = new Map<string, THREE.BoxGeometry>();
  const planeGeoCache = new Map<string, THREE.PlaneGeometry>();
  const propBatches = new Map<THREE.Group, PropPlacement[]>();

  const getBoxGeo = (w: number, h: number, d: number): THREE.BoxGeometry => {
    const key = `${w.toFixed(2)}_${h.toFixed(2)}_${d.toFixed(2)}`;
    let g = boxGeoCache.get(key);
    if (!g) {
      g = new THREE.BoxGeometry(w, h, d);
      boxGeoCache.set(key, g);
    }
    return g;
  };

  const getPlaneGeo = (w: number, d: number): THREE.PlaneGeometry => {
    const key = `${w.toFixed(2)}_${d.toFixed(2)}`;
    let g = planeGeoCache.get(key);
    if (!g) {
      g = new THREE.PlaneGeometry(w, d);
      planeGeoCache.set(key, g);
    }
    return g;
  };

  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x333c4a, roughness: 0.5, metalness: 0.42 });
  const blueAccentMat = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    emissive: 0x2563eb,
    emissiveIntensity: 0.75,
    roughness: 0.35,
  });
  const ceilingLampMat = new THREE.MeshStandardMaterial({
    color: 0xfff7e6,
    emissive: 0xffe4b5,
    emissiveIntensity: 1.4,
    roughness: 0.3,
  });

  const containerPalette = [0x4c627a, 0xb8522d, 0x2f5e8c, 0x4f6f36, 0x475569];
  const containerMats = containerPalette.map(
    (hex) =>
      new THREE.MeshStandardMaterial({
        color: hex,
        map: assets.contColor,
        normalMap: assets.contNorm,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: assets.contRough,
        roughness: 0.72,
        metalness: 0.18,
      })
  );

  const addMapPointLight = (
    color: number,
    intensity: number,
    distance: number,
    decay: number,
    x: number,
    y: number,
    z: number,
    priority = 1
  ): THREE.PointLight => {
    const pt = new THREE.PointLight(color, intensity, distance, decay);
    pt.position.set(x, y, z);
    pt.userData.isMapPointLight = true;
    pt.userData.lightPriority = priority;
    root.add(pt);
    return pt;
  };

  const addSolidBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    tag?: string,
    castShadow = true
  ) => {
    const mesh = new THREE.Mesh(getBoxGeo(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    root.add(mesh);
    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: y - h / 2,
      maxY: y + h / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      tag,
    });
    return mesh;
  };

  const addDecorBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    castShadow = false
  ) => {
    const mesh = new THREE.Mesh(getBoxGeo(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };

  const addGroundStrip = (x: number, z: number, w: number, d: number, mat: THREE.Material, yOffset = 0.025) => {
    const m = new THREE.Mesh(getPlaneGeo(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, getTerrainHeight(x, z) + yOffset, z);
    m.receiveShadow = true;
    root.add(m);
    return m;
  };

  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _scale = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);

  const placeProp = (
    template: THREE.Group,
    x: number,
    z: number,
    rotY: number,
    colW: number,
    colH: number,
    colD: number,
    scale = 1,
    yOverride?: number,
    castShadow = true
  ) => {
    const baseY = yOverride !== undefined ? yOverride : getTerrainHeight(x, z);
    _pos.set(x, baseY, z);
    _quat.setFromAxisAngle(_up, rotY);
    _scale.setScalar(scale);
    const mat4 = new THREE.Matrix4().compose(_pos, _quat, _scale);

    let list = propBatches.get(template);
    if (!list) {
      list = [];
      propBatches.set(template, list);
    }
    list.push({ matrix: mat4, castShadow });

    if (colW > 0 && colD > 0) {
      const cCos = Math.abs(Math.cos(rotY));
      const cSin = Math.abs(Math.sin(rotY));
      const ew = colW * cCos + colD * cSin;
      const ed = colW * cSin + colD * cCos;
      colliders.push({
        minX: x - ew / 2,
        maxX: x + ew / 2,
        minY: baseY,
        maxY: baseY + colH,
        minZ: z - ed / 2,
        maxZ: z + ed / 2,
        tag: 'prop',
      });
    }
  };

  const addDetailedBuilding = (opts: DetailedBuildingOpts) => {
    const {
      x,
      z,
      w,
      h,
      d,
      wallMat,
      trimMat,
      accentMat,
      walkThrough = false,
      doors = { n: true, s: true, e: false, w: false },
      interiorLightHex,
      rooftopDetail = true,
      awningSide,
      awningMat,
    } = opts;
    const baseY = getTerrainHeight(x, z);
    const groundFloorH = Math.min(4.2, h);

    if (walkThrough && h >= 4.0) {
      const wallT = 0.55;
      const doorW = Math.min(4.0, Math.min(w, d) * 0.42);
      const doorH = 3.2;

      const buildWallWithDoor = (isNS: boolean, wallPos: number, hasDoor: boolean) => {
        const span = isNS ? w : d;
        if (!hasDoor) {
          if (isNS) {
            addSolidBox(x, baseY + groundFloorH / 2, wallPos, span, groundFloorH, wallT, wallMat, 'building');
          } else {
            addSolidBox(wallPos, baseY + groundFloorH / 2, z, wallT, groundFloorH, span, wallMat, 'building');
          }
          return;
        }
        const segLen = Math.max(0.8, (span - doorW) / 2);
        const offset = doorW / 2 + segLen / 2;
        const lintelH = Math.max(0.5, groundFloorH - doorH);
        if (isNS) {
          addSolidBox(x - offset, baseY + groundFloorH / 2, wallPos, segLen, groundFloorH, wallT, wallMat, 'building');
          addSolidBox(x + offset, baseY + groundFloorH / 2, wallPos, segLen, groundFloorH, wallT, wallMat, 'building');
          addSolidBox(x, baseY + doorH + lintelH / 2, wallPos, doorW + 0.1, lintelH, wallT, trimMat, 'building');
        } else {
          addSolidBox(wallPos, baseY + groundFloorH / 2, z - offset, wallT, groundFloorH, segLen, wallMat, 'building');
          addSolidBox(wallPos, baseY + groundFloorH / 2, z + offset, wallT, groundFloorH, segLen, wallMat, 'building');
          addSolidBox(wallPos, baseY + doorH + lintelH / 2, z, wallT, lintelH, doorW + 0.1, trimMat, 'building');
        }
      };

      buildWallWithDoor(true, z - d / 2 + wallT / 2, Boolean(doors.n));
      buildWallWithDoor(true, z + d / 2 - wallT / 2, Boolean(doors.s));
      buildWallWithDoor(false, x - w / 2 + wallT / 2, Boolean(doors.w));
      buildWallWithDoor(false, x + w / 2 - wallT / 2, Boolean(doors.e));

      // Interior concrete floor, ceiling slab & bright emissive ceiling fixture
      addDecorBox(x, baseY + 0.03, z, w - 0.3, 0.06, d - 0.3, trimMat, false);
      addSolidBox(x, baseY + groundFloorH + 0.18, z, w, 0.36, d, trimMat, 'ceiling', true);
      addDecorBox(x, baseY + groundFloorH - 0.04, z, Math.min(3.6, w * 0.35), 0.08, Math.min(2.2, d * 0.25), ceilingLampMat, false);

      // Upper stories above the accessible lobby
      const upperH = h - groundFloorH - 0.36;
      if (upperH > 0.6) {
        addSolidBox(x, baseY + groundFloorH + 0.36 + upperH / 2, z, w, upperH, d, wallMat, 'building', true);
      }

      if (interiorLightHex !== undefined) {
        addMapPointLight(interiorLightHex, 7.0, Math.max(w, d) * 1.45, 1.5, x, baseY + groundFloorH - 0.55, z, 2);
      }
    } else {
      // Solid multi-story building core (sink 0.4m below baseY so sloped edges never show a gap)
      addSolidBox(x, baseY + h / 2 - 0.2, z, w, h + 0.4, d, wallMat, 'building', true);
      // Base plinth only on solid buildings (never across walk-through doorways!)
      addDecorBox(x, baseY + 0.35, z, w + 0.32, 0.7, d + 0.32, trimMat, false);
    }

    // 3D Architectural Depth: floor spandrel ledges & corner pilasters (no redundant shadow casting)
    const floors = Math.floor(h / 4.2);
    for (let f = 1; f <= floors; f++) {
      const fy = baseY + f * 4.2;
      if (fy < baseY + h - 0.4) {
        addDecorBox(x, fy, z, w + 0.28, 0.28, d + 0.28, trimMat, false);
      }
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addDecorBox(x + sx * (w / 2 + 0.06), baseY + h / 2, z + sz * (d / 2 + 0.06), 0.42, h, 0.42, trimMat, false);
      }
    }

    // Rooftop parapet, mechanical penthouse, and HVAC boxes
    if (rooftopDetail) {
      const roofY = baseY + h;
      const pH = 0.75;
      addDecorBox(x, roofY + pH / 2, z - d / 2 + 0.22, w + 0.3, pH, 0.44, trimMat, false);
      addDecorBox(x, roofY + pH / 2, z + d / 2 - 0.22, w + 0.3, pH, 0.44, trimMat, false);
      addDecorBox(x - w / 2 + 0.22, roofY + pH / 2, z, 0.44, pH, d - 0.4, trimMat, false);
      addDecorBox(x + w / 2 - 0.22, roofY + pH / 2, z, 0.44, pH, d - 0.4, trimMat, false);
      if (w >= 8 && d >= 8) {
        addDecorBox(
          x - w * 0.18,
          roofY + 1.1,
          z - d * 0.14,
          Math.min(4.2, w * 0.35),
          2.2,
          Math.min(3.6, d * 0.3),
          trimMat,
          false
        );
        addDecorBox(x + w * 0.2, roofY + 0.65, z + d * 0.18, 1.9, 1.3, 1.5, accentMat ?? darkSteelMat, false);
      }
    }

    // Optional storefront awning
    if (awningSide && awningMat) {
      const awY = baseY + 3.45;
      if (awningSide === 'e') addDecorBox(x + w / 2 + 0.95, awY, z, 1.9, 0.22, d - 1.4, awningMat, false);
      else if (awningSide === 'w') addDecorBox(x - w / 2 - 0.95, awY, z, 1.9, 0.22, d - 1.4, awningMat, false);
      else if (awningSide === 's') addDecorBox(x, awY, z + d / 2 + 0.95, w - 1.4, 0.22, 1.9, awningMat, false);
      else if (awningSide === 'n') addDecorBox(x, awY, z - d / 2 - 0.95, w - 1.4, 0.22, 1.9, awningMat, false);
    }
  };

  const addWalkableRamp = (ramp: RampCollider, mat: THREE.Material, railMat?: THREE.Material) => {
    ramps.push(ramp);
    const dy = ramp.yHigh - ramp.yLow;
    const alongX = ramp.climbDir === '+x' || ramp.climbDir === '-x';
    const horiz = alongX ? ramp.width : ramp.length;
    const slopeLen = Math.hypot(horiz, dy);
    const angle = Math.atan2(dy, horiz);

    const slabGeo = alongX
      ? getBoxGeo(slopeLen, 0.26, ramp.length)
      : getBoxGeo(ramp.width, 0.26, slopeLen);
    const slab = new THREE.Mesh(slabGeo, mat);
    slab.position.set(ramp.x, (ramp.yLow + ramp.yHigh) * 0.5 - 0.12, ramp.z);
    if (ramp.climbDir === '+z') slab.rotation.x = -angle;
    else if (ramp.climbDir === '-z') slab.rotation.x = angle;
    else if (ramp.climbDir === '+x') slab.rotation.z = angle;
    else slab.rotation.z = -angle;
    slab.castShadow = true;
    slab.receiveShadow = true;
    root.add(slab);

    if (railMat) {
      const railGeo = alongX ? getBoxGeo(slopeLen, 0.1, 0.1) : getBoxGeo(0.1, 0.1, slopeLen);
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(railGeo, railMat);
        rail.position.set(
          ramp.x + (alongX ? 0 : side * (ramp.width * 0.5 - 0.1)),
          (ramp.yLow + ramp.yHigh) * 0.5 + 0.92,
          ramp.z + (alongX ? side * (ramp.length * 0.5 - 0.1) : 0)
        );
        rail.rotation.copy(slab.rotation);
        root.add(rail);
      }
    }
  };

  const addElevatedDeck = (
    x: number,
    yTop: number,
    z: number,
    w: number,
    d: number,
    deckMat: THREE.Material,
    railMat: THREE.Material,
    openSides: { n?: boolean; s?: boolean; e?: boolean; w?: boolean } = {}
  ) => {
    const thick = 0.32;
    addSolidBox(x, yTop - thick / 2, z, w, thick, d, deckMat, 'deck');
    const baseY = getTerrainHeight(x, z);
    const pilH = Math.max(0.5, yTop - thick - baseY);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addSolidBox(
          x + sx * (w / 2 - 0.3),
          baseY + pilH / 2,
          z + sz * (d / 2 - 0.3),
          0.42,
          pilH,
          0.42,
          railMat,
          'pillar',
          false
        );
      }
    }
    const rH = 1.05;
    if (!openSides.n) addSolidBox(x, yTop + rH / 2, z - d / 2 + 0.08, w, rH, 0.14, railMat, 'railing', false);
    if (!openSides.s) addSolidBox(x, yTop + rH / 2, z + d / 2 - 0.08, w, rH, 0.14, railMat, 'railing', false);
    if (!openSides.w) addSolidBox(x - w / 2 + 0.08, yTop + rH / 2, z, 0.14, rH, d, railMat, 'railing', false);
    if (!openSides.e) addSolidBox(x + w / 2 - 0.08, yTop + rH / 2, z, 0.14, rH, d, railMat, 'railing', false);
  };

  const addSlideGate = (x: number, z: number, alongX: boolean) => {
    const baseY = getTerrainHeight(x, z);
    const span = 5.6;
    const thick = 0.72;
    const w = alongX ? span : thick;
    const d = alongX ? thick : span;
    addSolidBox(x, baseY + 1.98, z, w, 1.44, d, darkSteelMat, 'slide-beam');
    addDecorBox(
      x,
      baseY + 1.29,
      z,
      alongX ? span - 0.4 : thick + 0.04,
      0.08,
      alongX ? thick + 0.04 : span - 0.4,
      blueAccentMat,
      false
    );
    const off = span / 2 + 0.28;
    if (alongX) {
      addSolidBox(x - off, baseY + 1.38, z, 0.54, 2.76, 0.72, darkSteelMat, 'pillar');
      addSolidBox(x + off, baseY + 1.38, z, 0.54, 2.76, 0.72, darkSteelMat, 'pillar');
    } else {
      addSolidBox(x, baseY + 1.38, z - off, 0.72, 2.76, 0.54, darkSteelMat, 'pillar');
      addSolidBox(x, baseY + 1.38, z + off, 0.72, 2.76, 0.54, darkSteelMat, 'pillar');
    }
  };

  const addContainer = (x: number, yLevel: number, z: number, rotated: boolean, colorIdx: number) => {
    const baseY = getTerrainHeight(x, z);
    const len = 8.4;
    const wid = 2.9;
    const h = 2.9;
    const w = rotated ? wid : len;
    const d = rotated ? len : wid;
    const cy = baseY + yLevel * h + h / 2;
    addSolidBox(x, cy, z, w, h, d, containerMats[colorIdx % containerMats.length], 'container');
    addDecorBox(x, cy + h / 2 - 0.04, z, w + 0.08, 0.14, d + 0.08, darkSteelMat, false);
  };

  const addCaveTunnel = (
    x: number,
    z: number,
    length: number,
    width: number,
    height: number,
    alongX: boolean,
    rockMat: THREE.Material,
    lightColor = 0xffc670
  ) => {
    const baseY = getTerrainHeight(x, z);
    const wallT = 2.6;
    const roofT = 2.4;
    const sinkDepth = 1.5; // Embed walls deep into terrain so sloped hillsides never leave gaps!
    const totalWallH = height + sinkDepth;
    const wallCenterY = baseY + height / 2 - sinkDepth / 2;

    if (alongX) {
      addSolidBox(x, wallCenterY, z - (width / 2 + wallT / 2), length, totalWallH, wallT, rockMat, 'cave-wall');
      addSolidBox(x, wallCenterY, z + (width / 2 + wallT / 2), length, totalWallH, wallT, rockMat, 'cave-wall');
      addSolidBox(x, baseY + height + roofT / 2, z, length + 1.4, roofT, width + wallT * 2 + 1.4, rockMat, 'cave-roof');
      // Natural framing rocks placed cleanly outside the walkway width
      const rockOff = width / 2 + 2.4;
      placeProp(assets.rockFormation, x - length / 2, z - rockOff, 0.4, 2.0, 3.6, 2.0, 1.15, baseY - 0.35);
      placeProp(assets.rockFormation, x - length / 2, z + rockOff, 1.9, 2.0, 3.6, 2.0, 1.15, baseY - 0.35);
      placeProp(assets.rockFormation, x + length / 2, z - rockOff, 2.6, 2.0, 3.6, 2.0, 1.15, baseY - 0.35);
      placeProp(assets.rockFormation, x + length / 2, z + rockOff, 0.9, 2.0, 3.6, 2.0, 1.15, baseY - 0.35);
    } else {
      addSolidBox(x - (width / 2 + wallT / 2), wallCenterY, z, wallT, totalWallH, length, rockMat, 'cave-wall');
      addSolidBox(x + (width / 2 + wallT / 2), wallCenterY, z, wallT, totalWallH, length, rockMat, 'cave-wall');
      addSolidBox(x, baseY + height + roofT / 2, z, width + wallT * 2 + 1.4, roofT, length + 1.4, rockMat, 'cave-roof');
      const rockOff = width / 2 + 2.4;
      placeProp(assets.rockFormation, x - rockOff, z - length / 2, 0.3, 2.0, 3.6, 2.0, 1.15, baseY - 0.35);
      placeProp(assets.rockFormation, x + rockOff, z - length / 2, 1.6, 2.0, 3.6, 2.0, 1.15, baseY - 0.35);
      placeProp(assets.rockFormation, x - rockOff, z + length / 2, 2.4, 2.0, 3.6, 2.0, 1.15, baseY - 0.35);
      placeProp(assets.rockFormation, x + rockOff, z + length / 2, 1.1, 2.0, 3.6, 2.0, 1.15, baseY - 0.35);
    }

    // Interior warm lantern fixtures + lights so tunnels are clearly readable
    const numLights = Math.max(1, Math.min(2, Math.floor(length / 10)));
    for (let i = 0; i < numLights; i++) {
      const frac = numLights === 1 ? 0 : (i / (numLights - 1) - 0.5) * (length * 0.55);
      const lx = alongX ? x + frac : x;
      const lz = alongX ? z : z + frac;
      addDecorBox(lx, baseY + height - 0.08, lz, 0.8, 0.14, 0.8, ceilingLampMat, false);
      addMapPointLight(lightColor, 9.0, 18, 1.5, lx, baseY + height - 0.45, lz, 2);
    }
  };

  /** Builds a large, architecturally grounded 3D "BY CARTEL STUDIO" billboard with steel frame, supports & spotlights. */
  const addCartelBillboard = (opts: CartelBillboardOpts) => {
    const w = opts.width ?? 11.2;
    const h = opts.height ?? 5.4;
    const elev = opts.elevation ?? 5.8;
    const baseY = getTerrainHeight(opts.x, opts.z);
    const centerY = baseY + elev + h * 0.5;

    const grp = new THREE.Group();
    grp.position.set(opts.x, 0, opts.z);
    grp.rotation.y = opts.rotY;

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x1e2430,
      roughness: 0.45,
      metalness: 0.65,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: opts.accentHex ?? 0x3b82f6,
      emissive: opts.accentHex ?? 0x2563eb,
      emissiveIntensity: 0.45,
      roughness: 0.35,
      metalness: 0.4,
    });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xe0f2fe,
      emissiveIntensity: 1.6,
      roughness: 0.25,
    });

    // Backing structure box
    const backMesh = new THREE.Mesh(getBoxGeo(w + 0.55, h + 0.55, 0.55), frameMat);
    backMesh.position.set(0, centerY, -0.32);
    backMesh.castShadow = true;
    backMesh.receiveShadow = true;
    grp.add(backMesh);

    // Top & bottom subtle accent trim bars
    const topBar = new THREE.Mesh(getBoxGeo(w + 0.65, 0.16, 0.65), trimMat);
    topBar.position.set(0, centerY + h * 0.5 + 0.28, -0.28);
    grp.add(topBar);
    const botBar = new THREE.Mesh(getBoxGeo(w + 0.65, 0.16, 0.65), trimMat);
    botBar.position.set(0, centerY - h * 0.5 - 0.28, -0.28);
    grp.add(botBar);

    // Front sign display panel using the official CARTEL STUDIO billboard texture
    const faceMat = new THREE.MeshStandardMaterial({
      map: assets.cartelBillboardTex,
      emissiveMap: assets.cartelBillboardTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.42,
      roughness: 0.34,
      metalness: 0.08,
    });
    const faceMesh = new THREE.Mesh(getPlaneGeo(w, h), faceMat);
    faceMesh.position.set(0, centerY, 0.02);
    grp.add(faceMesh);

    // Maintenance catwalk rail below the billboard
    const catwalk = new THREE.Mesh(getBoxGeo(w + 0.4, 0.14, 1.05), frameMat);
    catwalk.position.set(0, centerY - h * 0.5 - 0.48, 0.45);
    grp.add(catwalk);

    // 3 Top spotlight arms + glowing LED fixtures illuminating the billboard face
    for (const sx of [-w * 0.32, 0, w * 0.32]) {
      const arm = new THREE.Mesh(getBoxGeo(0.14, 0.12, 1.45), frameMat);
      arm.position.set(sx, centerY + h * 0.5 + 0.36, 0.55);
      grp.add(arm);
      const lamp = new THREE.Mesh(getBoxGeo(0.62, 0.12, 0.28), lampMat);
      lamp.position.set(sx, centerY + h * 0.5 + 0.28, 1.18);
      grp.add(lamp);
    }

    // Grounded steel support pylons when freestanding
    if (!opts.wallMounted) {
      const legH = Math.max(1.2, elev + 0.5);
      const legOffset = w * 0.32;
      for (const lx of [-legOffset, legOffset]) {
        const leg = new THREE.Mesh(getBoxGeo(0.58, legH + 0.6, 0.58), frameMat);
        leg.position.set(lx, baseY + legH * 0.5 - 0.3, -0.35);
        leg.castShadow = true;
        leg.receiveShadow = true;
        grp.add(leg);

        const footing = new THREE.Mesh(getBoxGeo(1.15, 0.55, 1.15), frameMat);
        footing.position.set(lx, baseY + 0.15, -0.35);
        grp.add(footing);
      }
      // Cross-brace between pylons
      const brace = new THREE.Mesh(getBoxGeo(legOffset * 2, 0.34, 0.34), frameMat);
      brace.position.set(0, baseY + legH * 0.52, -0.35);
      grp.add(brace);
    }

    root.add(grp);
  };

  /** Flushes all batched GLB prop placements into GPU InstancedMeshes to slash draw calls! */
  const finalize = () => {
    const tmpMat = new THREE.Matrix4();
    for (const [template, placements] of propBatches.entries()) {
      if (placements.length === 0) continue;
      const submeshes = getTemplateSubmeshes(template);
      const anyShadow = placements.some((p) => p.castShadow);
      for (const sm of submeshes) {
        const inst = new THREE.InstancedMesh(sm.geometry, sm.material, placements.length);
        inst.castShadow = anyShadow;
        inst.receiveShadow = true;
        inst.userData.sharedAssetGeo = true;
        inst.userData.sharedAssetMat = true;
        for (let i = 0; i < placements.length; i++) {
          tmpMat.multiplyMatrices(placements[i].matrix, sm.localMatrix);
          inst.setMatrixAt(i, tmpMat);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        root.add(inst);
      }
    }
    propBatches.clear();
  };

  return {
    root,
    assets,
    colliders,
    ramps,
    arenaLimit,
    getTerrainHeight,
    addSolidBox,
    addDecorBox,
    addGroundStrip,
    placeProp,
    addDetailedBuilding,
    addWalkableRamp,
    addElevatedDeck,
    addSlideGate,
    addContainer,
    addCaveTunnel,
    addMapPointLight,
    addCartelBillboard,
    finalize,
  };
}

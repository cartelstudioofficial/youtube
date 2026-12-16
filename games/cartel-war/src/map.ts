import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { ColliderBox, GraphicsQuality, MapId, MapThemeId, SpawnPoint } from './types';
import type { RampCollider } from './physics';
import { createBuildContext, disposeMapRoot, type SharedMapAssets } from './mapHelpers';
import { validateSpawnPoints } from './spawns';
import { buildMetroDistrict, metroTerrainHeight } from './maps/metroDistrict';
import { buildEmeraldJungle, jungleTerrainHeight } from './maps/emeraldJungle';
import { buildAridFrontier, aridTerrainHeight } from './maps/aridFrontier';
import { buildSteelworks, steelworksTerrainHeight } from './maps/steelworks';
import { sanitizeMapId, sanitizeMapThemeId } from './storeData';

export interface MapRuntimeData {
  mapId: MapId;
  colliders: ColliderBox[];
  ramps: RampCollider[];
  spawns: SpawnPoint[];
  patrolPoints: THREE.Vector3[];
  arenaLimit: number;
  isNight: boolean;
  getTerrainHeight: (x: number, z: number) => number;
}

function loadRepeatTex(
  loader: THREE.TextureLoader,
  url: string,
  rx: number,
  ry: number,
  isColor: boolean
): THREE.Texture {
  const tex = loader.load(url);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 4;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class MapManager {
  private readonly scene: THREE.Scene;
  private readonly mapRoot = new THREE.Group();
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly sunOffset = new THREE.Vector3(46, 68, -36);
  private readonly fog: THREE.FogExp2;
  private readonly bgColor = new THREE.Color(0x9ac7eb);
  private assets: SharedMapAssets | null = null;
  private currentQuality: GraphicsQuality = 'medium';
  private shadowsEnabled = true;
  private activeTheme: MapThemeId = 'maptheme_standard';
  private currentData: MapRuntimeData = {
    mapId: 'modern_city',
    colliders: [],
    ramps: [],
    spawns: [],
    patrolPoints: [],
    arenaLimit: 64,
    isNight: false,
    getTerrainHeight: () => 0,
  };

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.scene.add(this.mapRoot);

    this.hemiLight = new THREE.HemisphereLight(0xeef6ff, 0x5c6472, 2.05);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff8ec, 3.15);
    this.sunLight.position.copy(this.sunOffset);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 175;
    this.sunLight.shadow.camera.left = -46;
    this.sunLight.shadow.camera.right = 46;
    this.sunLight.shadow.camera.top = 46;
    this.sunLight.shadow.camera.bottom = -46;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fog = new THREE.FogExp2(0x9ac7eb, 0.0032);
    this.scene.fog = this.fog;
    this.scene.background = this.bgColor;
  }

  public setShadowQuality(quality: GraphicsQuality, shadowsEnabled = true): void {
    this.currentQuality = quality;
    this.shadowsEnabled = shadowsEnabled;
    const size = quality === 'low' ? 512 : 1024;
    const halfSpan = quality === 'high' ? 46 : 36;

    this.sunLight.castShadow = shadowsEnabled && quality !== 'low';
    this.sunLight.shadow.camera.left = -halfSpan;
    this.sunLight.shadow.camera.right = halfSpan;
    this.sunLight.shadow.camera.top = halfSpan;
    this.sunLight.shadow.camera.bottom = -halfSpan;
    this.sunLight.shadow.camera.updateProjectionMatrix();

    if (this.sunLight.shadow.mapSize.x !== size) {
      this.sunLight.shadow.mapSize.set(size, size);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }

    this.applyMapQualityToCurrentScene();
  }

  /** Smoothly centers the directional shadow frustum on the player with texel snapping to avoid shadow shimmer. */
  public updateShadowTarget(px: number, py: number, pz: number): void {
    if (!this.sunLight.castShadow) return;
    const snap = 2.0;
    const sx = Math.round(px / snap) * snap;
    const sz = Math.round(pz / snap) * snap;
    this.sunLight.target.position.set(sx, py, sz);
    this.sunLight.position.set(sx + this.sunOffset.x, py + this.sunOffset.y, sz + this.sunOffset.z);
  }

  private applyMapQualityToCurrentScene(): void {
    const maxLights = this.currentQuality === 'low' ? 2 : this.currentQuality === 'medium' ? 4 : 8;
    const showDetail = this.currentQuality !== 'low';
    const lights: THREE.PointLight[] = [];

    this.mapRoot.traverse((obj) => {
      if (obj.userData.isDetailFoliage) {
        obj.visible = showDetail;
      }
      if (obj.userData.isMapPointLight) {
        lights.push(obj as THREE.PointLight);
      }
    });

    lights.sort((a, b) => (b.userData.lightPriority ?? 1) - (a.userData.lightPriority ?? 1));
    for (let i = 0; i < lights.length; i++) {
      lights[i].visible = i < maxLights;
    }
  }

  public async preload(gltfLoader: GLTFLoader): Promise<void> {
    if (this.assets) return;
    const texLoader = new THREE.TextureLoader();

    const asphaltColor = loadRepeatTex(texLoader, 'assets/textures/asphalt_albedo.webp', 24, 24, true);
    const asphaltNorm = loadRepeatTex(texLoader, 'assets/textures/asphalt_normal.webp', 24, 24, false);
    const asphaltRough = loadRepeatTex(texLoader, 'assets/textures/asphalt_roughness.webp', 24, 24, false);

    const contColor = loadRepeatTex(texLoader, 'assets/textures/container_albedo.webp', 2, 1, true);
    const contNorm = loadRepeatTex(texLoader, 'assets/textures/container_normal.webp', 2, 1, false);
    const contRough = loadRepeatTex(texLoader, 'assets/textures/container_roughness.webp', 2, 1, false);

    const wareColor = loadRepeatTex(texLoader, 'assets/textures/warehouse_albedo.webp', 6, 2, true);
    const sandColor = loadRepeatTex(texLoader, 'assets/textures/sand_albedo.webp', 24, 24, true);
    const jungleColor = loadRepeatTex(texLoader, 'assets/textures/jungle_ground_albedo.webp', 30, 30, true);
    const concreteColor = loadRepeatTex(texLoader, 'assets/textures/concrete_albedo.webp', 22, 22, true);
    const facadeColor = loadRepeatTex(texLoader, 'assets/textures/building_facade_albedo.webp', 2, 3, true);
    const rockColor = loadRepeatTex(texLoader, 'assets/textures/rock_cliff_albedo.webp', 4, 2, true);
    const metalGrateColor = loadRepeatTex(texLoader, 'assets/textures/metal_grate_albedo.webp', 4, 4, true);

    // High-resolution BY CARTEL STUDIO billboard texture using the exact official logo image
    const bbCanvas = document.createElement('canvas');
    bbCanvas.width = 1024;
    bbCanvas.height = 512;
    const bbCtx = bbCanvas.getContext('2d')!;
    const cartelBillboardTex = new THREE.CanvasTexture(bbCanvas);
    cartelBillboardTex.colorSpace = THREE.SRGBColorSpace;
    cartelBillboardTex.anisotropy = 4;

    const drawBillboard = (logoImg?: HTMLImageElement) => {
      const grad = bbCtx.createLinearGradient(0, 0, 1024, 512);
      grad.addColorStop(0, '#0d1118');
      grad.addColorStop(0.55, '#151b26');
      grad.addColorStop(1, '#0b0e14');
      bbCtx.fillStyle = grad;
      bbCtx.fillRect(0, 0, 1024, 512);

      // Subtle architectural grid lines
      bbCtx.strokeStyle = 'rgba(255,255,255,0.04)';
      bbCtx.lineWidth = 2;
      for (let x = 64; x < 1024; x += 64) {
        bbCtx.beginPath();
        bbCtx.moveTo(x, 0);
        bbCtx.lineTo(x, 512);
        bbCtx.stroke();
      }

      // Clean blue-steel border & accent stripes
      bbCtx.strokeStyle = 'rgba(96, 165, 250, 0.55)';
      bbCtx.lineWidth = 6;
      bbCtx.strokeRect(18, 18, 988, 476);
      bbCtx.fillStyle = '#3b82f6';
      bbCtx.fillRect(18, 18, 988, 8);
      bbCtx.fillRect(18, 486, 988, 8);

      // Official CARTEL STUDIO emblem on the left (aspect-ratio preserved)
      if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
        const maxH = 310;
        const aspect = logoImg.naturalWidth / logoImg.naturalHeight;
        const drawH = maxH;
        const drawW = drawH * aspect;
        bbCtx.drawImage(logoImg, 84, (512 - drawH) * 0.5, drawW, drawH);
      }

      // Clean official typography on the right
      bbCtx.textAlign = 'left';
      bbCtx.textBaseline = 'middle';
      bbCtx.fillStyle = '#60a5fa';
      bbCtx.font = '700 32px ChakraPetch, sans-serif';
      bbCtx.fillText('BY', 435, 178);

      bbCtx.fillStyle = '#f8fafc';
      bbCtx.font = '700 84px ChakraPetch, sans-serif';
      bbCtx.fillText('CARTEL', 430, 254);
      bbCtx.fillText('STUDIO', 430, 338);

      cartelBillboardTex.needsUpdate = true;
    };
    drawBillboard();
    const logoImg = new Image();
    logoImg.onload = () => drawBillboard(logoImg);
    logoImg.src = 'assets/branding/CARTEL_STUDIO_no_background.png';

    const modelUrls = [
      'assets/models/forklift.glb',
      'assets/models/barrel.glb',
      'assets/models/crate.glb',
      'assets/models/tree_jungle.glb',
      'assets/models/sedan.glb',
      'assets/models/bus_city.glb',
      'assets/models/humvee_mil.glb',
      'assets/models/watchtower.glb',
      'assets/models/tent_mil.glb',
      'assets/models/rock_formation.glb',
      'assets/models/cactus_desert.glb',
      'assets/models/tree_urban.glb',
      'assets/models/streetlight.glb',
      'assets/models/traffic_light.glb',
      'assets/models/industrial_machinery.glb',
      'assets/models/storage_tank.glb',
      'assets/models/sandbag_wall.glb',
    ];
    type LoadedGltf = Awaited<ReturnType<GLTFLoader['loadAsync']>>;
    const lowPower = Boolean((window as unknown as { __cwLowPower?: boolean }).__cwLowPower);
    let loadedModels: LoadedGltf[];
    if (lowPower) {
      loadedModels = [];
      for (const url of modelUrls) loadedModels.push(await gltfLoader.loadAsync(url));
    } else {
      loadedModels = await Promise.all(modelUrls.map((url) => gltfLoader.loadAsync(url)));
    }
    const [
      forkGltf,
      barrelGltf,
      crateGltf,
      treeGltf,
      sedanGltf,
      busGltf,
      humveeGltf,
      towerGltf,
      tentGltf,
      rockGltf,
      cactusGltf,
      urbanTreeGltf,
      lampGltf,
      sigGltf,
      machGltf,
      tankGltf,
      sandbagGltf,
    ] = loadedModels;

    this.assets = {
      asphaltColor,
      asphaltNorm,
      asphaltRough,
      contColor,
      contNorm,
      contRough,
      wareColor,
      sandColor,
      jungleColor,
      concreteColor,
      facadeColor,
      rockColor,
      metalGrateColor,
      cartelBillboardTex,
      forklift: forkGltf.scene,
      barrel: barrelGltf.scene,
      crate: crateGltf.scene,
      treeJungle: treeGltf.scene,
      sedan: sedanGltf.scene,
      busCity: busGltf.scene,
      humveeMil: humveeGltf.scene,
      watchtower: towerGltf.scene,
      tentMil: tentGltf.scene,
      rockFormation: rockGltf.scene,
      cactusDesert: cactusGltf.scene,
      treeUrban: urbanTreeGltf.scene,
      streetlight: lampGltf.scene,
      trafficLight: sigGltf.scene,
      industrialMachinery: machGltf.scene,
      storageTank: tankGltf.scene,
      sandbagWall: sandbagGltf.scene,
    };
  }

  public getCurrentData(): MapRuntimeData {
    return this.currentData;
  }

  public setMapTheme(theme: MapThemeId): void {
    this.activeTheme = sanitizeMapThemeId(theme);
    this.applyLightingPreset(this.currentData.mapId);
  }

  private applyLightingPreset(mapId: MapId): void {
    const lightingPresets: Record<
      MapId,
      {
        sky: number;
        fogColor: number;
        fogDensity: number;
        sunColor: number;
        sunInt: number;
        hemiSky: number;
        hemiGround: number;
        hemiInt: number;
      }
    > = {
      modern_city: {
        sky: 0x9ac7eb,
        fogColor: 0xa4cee8,
        fogDensity: 0.0014,
        sunColor: 0xfffaf0,
        sunInt: 2.85,
        hemiSky: 0xeef6ff,
        hemiGround: 0x626b78,
        hemiInt: 1.95,
      },
      jungle: {
        sky: 0x8fc7e3,
        fogColor: 0x94c4d8,
        fogDensity: 0.0017,
        sunColor: 0xfff6e0,
        sunInt: 2.95,
        hemiSky: 0xeef7ff,
        hemiGround: 0x4f6845,
        hemiInt: 2.08,
      },
      desert_outpost: {
        sky: 0xc2ddf2,
        fogColor: 0xd8cdb8,
        fogDensity: 0.0016,
        sunColor: 0xffefd0,
        sunInt: 3.05,
        hemiSky: 0xfff7e8,
        hemiGround: 0x947c58,
        hemiInt: 1.98,
      },
      industrial_factory: {
        sky: 0x8db6d9,
        fogColor: 0x9ab4ca,
        fogDensity: 0.0016,
        sunColor: 0xf7f9ff,
        sunInt: 2.85,
        hemiSky: 0xe8f0fa,
        hemiGround: 0x565e6b,
        hemiInt: 1.90,
      },
    };

    const preset = { ...lightingPresets[mapId] };
    let sunPos: [number, number, number] = [46, 68, -36];

    if (this.activeTheme === 'maptheme_golden_hour') {
      preset.sky = 0xd98f5b;
      preset.fogColor = 0xc98b60;
      preset.fogDensity = 0.0020;
      preset.sunColor = 0xffc078;
      preset.sunInt = 3.1;
      preset.hemiSky = 0xffdfb8;
      preset.hemiGround = 0x5e4a3b;
      preset.hemiInt = 1.75;
      sunPos = [68, 34, -44];
    } else if (this.activeTheme === 'maptheme_overcast') {
      preset.sky = 0x7b899b;
      preset.fogColor = 0x8290a0;
      preset.fogDensity = 0.0022;
      preset.sunColor = 0xdce6f2;
      preset.sunInt = 2.05;
      preset.hemiSky = 0xcbd5e1;
      preset.hemiGround = 0x475569;
      preset.hemiInt = 2.15;
    } else if (this.activeTheme === 'maptheme_tactical_dusk') {
      preset.sky = 0x26324f;
      preset.fogColor = 0x2b3654;
      preset.fogDensity = 0.0022;
      preset.sunColor = 0xb6ccff;
      preset.sunInt = 2.0;
      preset.hemiSky = 0x8ca6db;
      preset.hemiGround = 0x333c4f;
      preset.hemiInt = 1.65;
      sunPos = [-48, 52, -32];
    }

    this.bgColor.setHex(preset.sky);
    this.scene.background = this.bgColor;
    this.fog.color.setHex(preset.fogColor);
    this.fog.density = preset.fogDensity;
    this.sunLight.color.setHex(preset.sunColor);
    this.sunLight.intensity = preset.sunInt;
    this.sunOffset.set(sunPos[0], sunPos[1], sunPos[2]);
    this.sunLight.position.copy(this.sunOffset);
    this.sunLight.target.position.set(0, 0, 0);
    this.hemiLight.color.setHex(preset.hemiSky);
    this.hemiLight.groundColor.setHex(preset.hemiGround);
    this.hemiLight.intensity = preset.hemiInt;
  }

  public loadMap(rawMapId: MapId): MapRuntimeData {
    if (!this.assets) {
      throw new Error('MapManager.preload() must be called before loadMap()');
    }

    const mapId = sanitizeMapId(rawMapId);
    disposeMapRoot(this.mapRoot);

    const isNight = this.activeTheme === 'maptheme_tactical_dusk';
    const arenaLimit = 64;

    this.applyLightingPreset(mapId);

    const terrainFn =
      mapId === 'jungle'
        ? jungleTerrainHeight
        : mapId === 'desert_outpost'
        ? aridTerrainHeight
        : mapId === 'industrial_factory'
        ? steelworksTerrainHeight
        : metroTerrainHeight;

    const ctx = createBuildContext(this.mapRoot, this.assets, arenaLimit, terrainFn);

    let built: { spawns: SpawnPoint[]; patrolPoints: THREE.Vector3[] };
    if (mapId === 'modern_city') {
      built = buildMetroDistrict(ctx);
    } else if (mapId === 'jungle') {
      built = buildEmeraldJungle(ctx);
    } else if (mapId === 'desert_outpost') {
      built = buildAridFrontier(ctx);
    } else {
      built = buildSteelworks(ctx);
    }

    // Flush batched GLB props into GPU InstancedMeshes
    ctx.finalize();
    this.applyMapQualityToCurrentScene();

    const validatedSpawns = validateSpawnPoints(built.spawns, ctx.colliders, arenaLimit, terrainFn);
    const groundedPatrols = built.patrolPoints.map(
      (p) => new THREE.Vector3(p.x, terrainFn(p.x, p.z), p.z)
    );

    this.currentData = {
      mapId,
      colliders: ctx.colliders,
      ramps: ctx.ramps,
      spawns: validatedSpawns,
      patrolPoints: groundedPatrols,
      arenaLimit,
      isNight,
      getTerrainHeight: terrainFn,
    };
    return this.currentData;
  }
}

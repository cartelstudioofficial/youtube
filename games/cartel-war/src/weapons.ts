import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { WeaponConfig, WeaponId } from './types';
import { applyWeaponSkinToObject, DEFAULT_SKIN_BY_WEAPON } from './weaponSkins';

export const WEAPON_LIST: WeaponConfig[] = [
  {
    id: 'ar',
    slot: 0,
    name: 'VEX-47 ASSAULT RIFLE',
    shortName: 'VEX-47 AR',
    category: 'Assault Rifle',
    description:
      'Versatile full-auto 5.56mm tactical rifle with balanced recoil, crisp holographic sight, and mid-to-long range precision.',
    assignedCharacterId: 'char_diego',
    modelPath: 'assets/models/weapon_ar.glb',
    sfxName: 'ar',
    magSize: 30,
    rpm: 620,
    pellets: 1,
    damageBody: 24,
    damageHead: 48,
    falloffStart: 30,
    falloffEnd: 75,
    reloadTime: 1.85,
    automatic: true,
    spreadHip: 0.017,
    spreadAds: 0.003,
    recoilPitch: 0.013,
    recoilYaw: 0.0045,
    adsFov: 56,
    heatPerShot: 0.068,
    hipPos: [0.24, -0.22, -0.44],
    adsPos: [0.0, -0.145, -0.32],
    scale: 0.90,
    statBars: {
      damage: 68,
      fireRate: 84,
      accuracy: 86,
      range: 82,
      mobility: 76,
    },
  },
  {
    id: 'shotgun',
    slot: 1,
    name: 'BREACHER-12 SHOTGUN',
    shortName: 'BREACHER-12',
    category: 'Combat Shotgun',
    description:
      'Heavy 12-gauge pump-action tactical shotgun firing 8 buckshot pellets per blast. Devastating in close-quarters room clearing.',
    assignedCharacterId: 'char_vanguard',
    modelPath: 'assets/models/weapon_shotgun.glb',
    sfxName: 'shotgun',
    magSize: 8,
    rpm: 78,
    pellets: 8,
    damageBody: 16,
    damageHead: 28,
    falloffStart: 12,
    falloffEnd: 32,
    reloadTime: 2.15,
    automatic: false,
    spreadHip: 0.064,
    spreadAds: 0.036,
    recoilPitch: 0.052,
    recoilYaw: 0.012,
    adsFov: 64,
    heatPerShot: 0.24,
    hipPos: [0.24, -0.21, -0.45],
    adsPos: [0.0, -0.118, -0.33],
    scale: 0.94,
    statBars: {
      damage: 96,
      fireRate: 34,
      accuracy: 60,
      range: 42,
      mobility: 82,
    },
  },
  {
    id: 'smg',
    slot: 2,
    name: 'KRAKEN-9 SMG',
    shortName: 'KRAKEN-9',
    category: 'Submachine Gun',
    description:
      'High-cadence 9mm compact tactical SMG built for aggressive flanks, rapid ADS transitions, and mobile CQB.',
    assignedCharacterId: 'char_kaori',
    modelPath: 'assets/models/weapon_smg.glb',
    sfxName: 'smg',
    magSize: 36,
    rpm: 860,
    pellets: 1,
    damageBody: 17,
    damageHead: 32,
    falloffStart: 18,
    falloffEnd: 48,
    reloadTime: 1.55,
    automatic: true,
    spreadHip: 0.022,
    spreadAds: 0.0055,
    recoilPitch: 0.010,
    recoilYaw: 0.0055,
    adsFov: 62,
    heatPerShot: 0.052,
    hipPos: [0.22, -0.21, -0.40],
    adsPos: [0.0, -0.138, -0.30],
    scale: 0.88,
    statBars: {
      damage: 54,
      fireRate: 96,
      accuracy: 74,
      range: 56,
      mobility: 95,
    },
  },
  {
    id: 'sniper',
    slot: 3,
    name: 'SPECTRE-50 SNIPER',
    shortName: 'SPECTRE-50',
    category: 'Sniper Rifle',
    description:
      'Precision bolt-action anti-materiel sniper rifle with variable optical scope and lethal long-range stopping power.',
    assignedCharacterId: 'char_tariq',
    modelPath: 'assets/models/weapon_sniper.glb',
    sfxName: 'sniper',
    magSize: 5,
    rpm: 46,
    pellets: 1,
    damageBody: 78,
    damageHead: 150,
    falloffStart: 65,
    falloffEnd: 150,
    reloadTime: 2.35,
    automatic: false,
    spreadHip: 0.055,
    spreadAds: 0.0006,
    recoilPitch: 0.072,
    recoilYaw: 0.010,
    adsFov: 26,
    heatPerShot: 0.34,
    hipPos: [0.26, -0.23, -0.48],
    adsPos: [0.0, -0.15, -0.34],
    scale: 0.94,
    statBars: {
      damage: 98,
      fireRate: 24,
      accuracy: 98,
      range: 99,
      mobility: 60,
    },
  },
];

export function getWeaponConfig(id: WeaponId): WeaponConfig {
  return WEAPON_LIST.find((w) => w.id === id) ?? WEAPON_LIST[0];
}

export interface WeaponRuntimeState {
  ammo: number;
  heat: number;
  reloading: boolean;
  reloadTimer: number;
  fireCooldown: number;
}

export class ViewmodelSystem {
  public readonly root = new THREE.Group();
  private readonly models = new Map<WeaponId, THREE.Group>();
  private readonly shotgunPumpParts: { obj: THREE.Object3D; restZ: number }[] = [];
  private readonly muzzleGroup = new THREE.Group();
  private readonly muzzleLight: THREE.PointLight;
  private activeId: WeaponId = 'ar';
  private recoilZ = 0;
  private recoilPitch = 0;
  private flashTimer = 0;
  private pumpAnimTimer = 0;
  private bobPhase = 0;
  private swayX = 0;
  private swayY = 0;
  private adsBlend = 0;
  private slideBlend = 0;
  private sprintBlend = 0;
  private landBounce = 0;
  private equipTimer = 0;

  constructor(camera: THREE.PerspectiveCamera) {
    camera.add(this.root);

    // Clean balanced fill & subtle steel-blue rim light (low glare for crisp ADS clarity)
    const vmKey = new THREE.PointLight(0xf8fafc, 1.25, 2.6);
    vmKey.position.set(0.35, 0.35, 0.2);
    camera.add(vmKey);

    const vmRim = new THREE.PointLight(0x60a5fa, 0.55, 2.2);
    vmRim.position.set(-0.35, 0.15, -0.25);
    camera.add(vmRim);

    // Compact tactical muzzle flash star
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), flashMat);
    const spikeH = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.018, 0.018), flashMat);
    const spikeV = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.13, 0.018), flashMat);
    this.muzzleGroup.add(core, spikeH, spikeV);
    this.muzzleGroup.visible = false;
    this.root.add(this.muzzleGroup);

    this.muzzleLight = new THREE.PointLight(0xfbbf24, 0, 4.5);
    this.root.add(this.muzzleLight);
  }

  public async loadModels(loader: GLTFLoader): Promise<void> {
    const lowPower = Boolean((window as unknown as { __cwLowPower?: boolean }).__cwLowPower);
    const loadOne = async (cfg: (typeof WEAPON_LIST)[number]) => {
      const gltf = await loader.loadAsync(cfg.modelPath);
      const group = gltf.scene;
      group.scale.setScalar(cfg.scale);
      group.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          m.castShadow = false;
          m.receiveShadow = false;
          m.frustumCulled = false;
          const mat = m.material as THREE.MeshStandardMaterial | undefined;
          if (mat && typeof mat.emissiveIntensity === 'number' && mat.emissiveIntensity > 0.6) {
            mat.emissiveIntensity = 0.55;
          }
        }
        if (cfg.id === 'shotgun' && child.name.startsWith('SG_Pump')) {
          this.shotgunPumpParts.push({ obj: child, restZ: child.position.z });
        }
      });
      applyWeaponSkinToObject(group, cfg.id, DEFAULT_SKIN_BY_WEAPON[cfg.id]);
      group.visible = cfg.id === this.activeId;
      this.root.add(group);
      this.models.set(cfg.id, group);
    };
    if (lowPower) {
      for (const cfg of WEAPON_LIST) await loadOne(cfg);
    } else {
      await Promise.all(WEAPON_LIST.map((cfg) => loadOne(cfg)));
    }
  }

  public selectWeapon(id: WeaponId): void {
    this.activeId = id;
    this.equipTimer = 0.26;
    this.pumpAnimTimer = 0;
    this.models.forEach((grp, key) => {
      grp.visible = key === id;
    });
  }

  public applyWeaponSkin(weaponId: WeaponId, skinId: string): void {
    const grp = this.models.get(weaponId);
    if (!grp) return;
    applyWeaponSkinToObject(grp, weaponId, skinId);
  }

  public applyAllWeaponSkins(skins: Record<WeaponId, string>): void {
    for (const w of WEAPON_LIST) {
      if (skins[w.id]) this.applyWeaponSkin(w.id, skins[w.id]);
    }
  }

  public triggerLandingImpact(strength = 1.0): void {
    this.landBounce = Math.min(0.05, this.landBounce + 0.028 * strength);
  }

  public addLookSway(dx: number, dy: number): void {
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00014, -0.024, 0.024);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00014, -0.02, 0.02);
  }

  public triggerFire(cfg: WeaponConfig): void {
    const isShotgun = cfg.id === 'shotgun';
    const isSniper = cfg.id === 'sniper';
    const isSmg = cfg.id === 'smg';
    this.recoilZ = Math.min(0.12, this.recoilZ + (isSniper ? 0.11 : isShotgun ? 0.095 : isSmg ? 0.022 : 0.032));
    this.recoilPitch = Math.min(0.26, this.recoilPitch + (isSniper ? 0.20 : isShotgun ? 0.16 : isSmg ? 0.032 : 0.044));
    this.flashTimer = isShotgun || isSniper ? 0.052 : 0.032;
    if (isShotgun) {
      this.pumpAnimTimer = 0.42;
    }
    this.muzzleGroup.rotation.z = Math.random() * Math.PI;
    this.muzzleGroup.scale.setScalar(isShotgun ? 1.55 : isSniper ? 1.4 : isSmg ? 0.78 : 0.95);
    const mz = isSniper ? -0.92 : isShotgun ? -0.74 : isSmg ? -0.54 : -0.68;
    this.muzzleGroup.position.set(0, isShotgun ? 0.03 : 0.02, mz);
    this.muzzleLight.position.set(0, 0.03, mz);
    this.muzzleGroup.visible = true;
    this.muzzleLight.intensity = isShotgun || isSniper ? 2.8 : 1.7;
  }

  public getMuzzleWorldPosition(target: THREE.Vector3): THREE.Vector3 {
    const mz =
      this.activeId === 'sniper'
        ? -0.92
        : this.activeId === 'shotgun'
        ? -0.74
        : this.activeId === 'smg'
        ? -0.54
        : -0.68;
    target.set(0, this.activeId === 'shotgun' ? 0.03 : 0.02, mz);
    return this.root.localToWorld(target);
  }

  public update(
    dt: number,
    cfg: WeaponConfig,
    state: WeaponRuntimeState,
    ads: boolean,
    speed: number,
    sprinting: boolean,
    sliding: boolean,
    grounded: boolean
  ): number {
    const dampFast = 1 - Math.exp(-15 * dt);
    const dampMed = 1 - Math.exp(-11 * dt);

    const targetAds = ads && !state.reloading && !sprinting ? 1 : 0;
    this.adsBlend = THREE.MathUtils.lerp(this.adsBlend, targetAds, dampFast);
    this.slideBlend = THREE.MathUtils.lerp(this.slideBlend, sliding ? 1 : 0, dampMed);
    this.sprintBlend = THREE.MathUtils.lerp(
      this.sprintBlend,
      sprinting && !ads && !state.reloading ? 1 : 0,
      dampMed
    );

    if (this.equipTimer > 0) this.equipTimer = Math.max(0, this.equipTimer - dt);
    this.recoilZ = THREE.MathUtils.lerp(this.recoilZ, 0, dampFast);
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, dampMed);
    this.swayX = THREE.MathUtils.lerp(this.swayX, 0, dampMed);
    this.swayY = THREE.MathUtils.lerp(this.swayY, 0, dampMed);
    this.landBounce = THREE.MathUtils.lerp(this.landBounce, 0, dampMed);

    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.muzzleGroup.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    // Shotgun pump-action forend animation cycle after firing
    if (this.pumpAnimTimer > 0) {
      this.pumpAnimTimer = Math.max(0, this.pumpAnimTimer - dt);
      const t = 1 - this.pumpAnimTimer / 0.42;
      // Wait 0.14s recoil settle, then pull forend back +Z and slam forward
      const pumpWave = t > 0.28 ? Math.sin(((t - 0.28) / 0.72) * Math.PI) : 0;
      const offsetZ = pumpWave * 0.095;
      for (const part of this.shotgunPumpParts) {
        part.obj.position.z = part.restZ + offsetZ;
      }
    } else if (this.shotgunPumpParts.length > 0) {
      for (const part of this.shotgunPumpParts) {
        part.obj.position.z = part.restZ;
      }
    }

    if (grounded && speed > 0.4 && !sliding) {
      this.bobPhase += dt * (sprinting ? 12.0 : 8.0);
    } else {
      this.bobPhase += dt * 1.4;
    }

    const bobAmp =
      (1 - this.adsBlend * 0.88) *
      (1 - this.slideBlend * 0.85) *
      (grounded && speed > 0.4 ? (sprinting ? 0.012 : 0.0065) : 0.0018);
    const bobX = Math.cos(this.bobPhase) * bobAmp;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * bobAmp;

    const baseX = THREE.MathUtils.lerp(cfg.hipPos[0], cfg.adsPos[0], this.adsBlend);
    const baseY = THREE.MathUtils.lerp(cfg.hipPos[1], cfg.adsPos[1], this.adsBlend);
    const baseZ = THREE.MathUtils.lerp(cfg.hipPos[2], cfg.adsPos[2], this.adsBlend);

    // Weapon-specific reload curve (Shotgun shell-feed pulses vs AR mag drop + bolt rack)
    let reloadDip = 0;
    let reloadRoll = 0;
    let reloadPitch = 0;
    if (state.reloading) {
      const p = 1 - state.reloadTimer / cfg.reloadTime;
      const arch = Math.sin(p * Math.PI);
      if (cfg.id === 'shotgun') {
        const shellPulse = Math.sin(p * Math.PI * 5) * 0.018 * arch;
        reloadDip = -0.10 * arch + shellPulse;
        reloadRoll = 0.62 * arch;
        reloadPitch = 0.16 * arch + shellPulse * 2.5;
      } else {
        const boltKick = p > 0.78 ? Math.sin(((p - 0.78) / 0.22) * Math.PI) * 0.035 : 0;
        reloadDip = -0.15 * arch + boltKick;
        reloadRoll = -0.58 * arch;
        reloadPitch = -0.24 * arch + boltKick * 2.2;
      }
    }

    const equipDip = -this.equipTimer * 0.85;
    this.root.position.set(
      baseX + bobX + this.swayX * (1 - this.adsBlend * 0.7) - this.slideBlend * 0.035,
      baseY - bobY + this.swayY * (1 - this.adsBlend * 0.7) + reloadDip + equipDip - this.landBounce,
      baseZ + this.recoilZ
    );

    const sprintCant = this.sprintBlend * 0.34;
    const slideRoll = this.slideBlend * 0.32;
    this.root.rotation.set(
      this.recoilPitch + reloadPitch,
      sprintCant * 0.85,
      reloadRoll + slideRoll - sprintCant * 0.45
    );

    return this.adsBlend;
  }
}

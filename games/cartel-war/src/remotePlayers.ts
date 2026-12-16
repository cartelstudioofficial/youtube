import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { CharacterId, ColliderBox, NetworkPlayer, StanceType, TeamId, WeaponId } from './types';
import { CHARACTER_ROSTER } from './storeData';
import { WEAPON_LIST } from './weapons';
import { applyWeaponSkinToObject } from './weaponSkins';

export interface CharacterRigTemplate {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

export type ThirdPersonPoseMode =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'aim'
  | 'crouch'
  | 'slide'
  | 'jump'
  | 'reload'
  | 'victory';

interface WeaponSocketSpec {
  scale: number;
  gripLocal: THREE.Vector3;
  foregripLocal: THREE.Vector3;
  magLocal: THREE.Vector3;
  muzzleLocal: THREE.Vector3;
}

const WEAPON_SOCKETS: Record<WeaponId, WeaponSocketSpec> = {
  ar: {
    scale: 0.78,
    gripLocal: new THREE.Vector3(0, -0.092, -0.076),
    foregripLocal: new THREE.Vector3(0, -0.04, 0.20),
    magLocal: new THREE.Vector3(0, -0.12, 0.076),
    muzzleLocal: new THREE.Vector3(0, 0.017, 0.56),
  },
  shotgun: {
    scale: 0.80,
    gripLocal: new THREE.Vector3(0, -0.082, -0.082),
    foregripLocal: new THREE.Vector3(0, -0.016, 0.25),
    magLocal: new THREE.Vector3(0, -0.045, 0.05),
    muzzleLocal: new THREE.Vector3(0, 0.028, 0.58),
  },
  smg: {
    scale: 0.74,
    gripLocal: new THREE.Vector3(0, -0.085, -0.065),
    foregripLocal: new THREE.Vector3(0, -0.032, 0.16),
    magLocal: new THREE.Vector3(0, -0.11, 0.06),
    muzzleLocal: new THREE.Vector3(0, 0.015, 0.42),
  },
  sniper: {
    scale: 0.82,
    gripLocal: new THREE.Vector3(0, -0.088, -0.085),
    foregripLocal: new THREE.Vector3(0, -0.028, 0.24),
    magLocal: new THREE.Vector3(0, -0.095, 0.06),
    muzzleLocal: new THREE.Vector3(0, 0.024, 0.74),
  },
};

interface PoseTransform {
  pos: THREE.Vector3;
  rot: THREE.Euler;
}

const POSE_TRANSFORMS: Record<ThirdPersonPoseMode, PoseTransform> = {
  // Character faces +Z; anatomical right shoulder is at -X, left shoulder at +X.
  // Weapon barrel points +Z, stock sits toward -Z against the right shoulder.
  idle: {
    pos: new THREE.Vector3(-0.095, 0.048, 0.255),
    rot: new THREE.Euler(0.08, 0.26, -0.05, 'YXZ'),
  },
  walk: {
    pos: new THREE.Vector3(-0.11, 0.072, 0.27),
    rot: new THREE.Euler(0.03, 0.13, -0.02, 'YXZ'),
  },
  run: {
    pos: new THREE.Vector3(-0.105, 0.068, 0.272),
    rot: new THREE.Euler(0.05, 0.16, -0.03, 'YXZ'),
  },
  sprint: {
    pos: new THREE.Vector3(-0.05, 0.005, 0.255),
    rot: new THREE.Euler(0.36, 0.56, -0.14, 'YXZ'),
  },
  aim: {
    pos: new THREE.Vector3(-0.12, 0.105, 0.265),
    rot: new THREE.Euler(0.11, 0.04, 0.0, 'YXZ'),
  },
  crouch: {
    pos: new THREE.Vector3(-0.118, 0.092, 0.265),
    rot: new THREE.Euler(0.02, 0.08, -0.02, 'YXZ'),
  },
  slide: {
    pos: new THREE.Vector3(-0.105, 0.078, 0.27),
    rot: new THREE.Euler(0.04, 0.14, -0.08, 'YXZ'),
  },
  jump: {
    pos: new THREE.Vector3(-0.105, 0.062, 0.265),
    rot: new THREE.Euler(0.08, 0.16, -0.04, 'YXZ'),
  },
  reload: {
    pos: new THREE.Vector3(-0.088, 0.082, 0.26),
    rot: new THREE.Euler(-0.16, 0.26, -0.32, 'YXZ'),
  },
  victory: {
    pos: new THREE.Vector3(-0.085, 0.086, 0.255),
    rot: new THREE.Euler(-0.1, 0.32, -0.07, 'YXZ'),
  },
};

// Reusable scratch math objects for zero-GC per-frame 2-bone IK
const _vShoulder = new THREE.Vector3();
const _vElbow = new THREE.Vector3();
const _vWrist = new THREE.Vector3();
const _vTarget = new THREE.Vector3();
const _vPole = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vPoleDir = new THREE.Vector3();
const _vBendDir = new THREE.Vector3();
const _vDesiredElbow = new THREE.Vector3();
const _vCurDir = new THREE.Vector3();
const _vDesDir = new THREE.Vector3();
const _vGripWorld = new THREE.Vector3();
const _vForegripWorld = new THREE.Vector3();
const _vMagWorld = new THREE.Vector3();
const _vWeaponFwdWorld = new THREE.Vector3();
const _vTmpA = new THREE.Vector3();
const _vTmpB = new THREE.Vector3();
const _qParentWorld = new THREE.Quaternion();
const _qBoneWorld = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _qDesiredWorld = new THREE.Quaternion();
const _qTarget = new THREE.Quaternion();
const _eTarget = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Analytical 2-bone IK solver for glTF arm chains (bone points along local +Y).
 * Places `handBone` accurately onto `targetWorld` while keeping the elbow oriented
 * toward `poleWorld`.
 */
function solveTwoBoneArmIK(
  upperBone: THREE.Bone,
  lowerBone: THREE.Bone,
  handBone: THREE.Bone,
  lenUpper: number,
  lenLower: number,
  targetWorld: THREE.Vector3,
  poleWorld: THREE.Vector3,
  handAimDirWorld: THREE.Vector3
): void {
  upperBone.getWorldPosition(_vShoulder);

  _vDir.subVectors(targetWorld, _vShoulder);
  const rawDist = _vDir.length();
  if (rawDist < 1e-4) return;
  _vDir.divideScalar(rawDist);

  const minReach = Math.abs(lenUpper - lenLower) + 0.015;
  const maxReach = lenUpper + lenLower - 0.008;
  const d = THREE.MathUtils.clamp(rawDist, minReach, maxReach);

  // Bend plane direction perpendicular to shoulder->target using elbow pole
  _vPoleDir.subVectors(poleWorld, _vShoulder);
  const proj = _vPoleDir.dot(_vDir);
  _vBendDir.copy(_vPoleDir).addScaledVector(_vDir, -proj);
  if (_vBendDir.lengthSq() < 1e-6) {
    _vBendDir.set(0, -1, 0);
  } else {
    _vBendDir.normalize();
  }

  // Law of cosines for upper-arm angle from shoulder->target line
  const cosAlpha = THREE.MathUtils.clamp(
    (lenUpper * lenUpper + d * d - lenLower * lenLower) / (2 * lenUpper * d),
    -1,
    1
  );
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  _vDesiredElbow
    .copy(_vShoulder)
    .addScaledVector(_vDir, lenUpper * cosAlpha)
    .addScaledVector(_vBendDir, lenUpper * sinAlpha);

  // 1. Aim upperBone local +Y toward desired elbow
  upperBone.getWorldQuaternion(_qBoneWorld);
  _vCurDir.set(0, 1, 0).applyQuaternion(_qBoneWorld).normalize();
  _vDesDir.subVectors(_vDesiredElbow, _vShoulder).normalize();
  _qDelta.setFromUnitVectors(_vCurDir, _vDesDir);
  _qDesiredWorld.copy(_qDelta).multiply(_qBoneWorld);
  if (upperBone.parent) {
    upperBone.parent.getWorldQuaternion(_qParentWorld);
    upperBone.quaternion.copy(_qParentWorld).invert().multiply(_qDesiredWorld);
  } else {
    upperBone.quaternion.copy(_qDesiredWorld);
  }
  upperBone.updateMatrixWorld(true);

  // 2. Aim lowerBone local +Y from actual elbow toward targetWorld
  lowerBone.getWorldPosition(_vElbow);
  lowerBone.getWorldQuaternion(_qBoneWorld);
  _vCurDir.set(0, 1, 0).applyQuaternion(_qBoneWorld).normalize();
  _vDesDir.subVectors(targetWorld, _vElbow).normalize();
  _qDelta.setFromUnitVectors(_vCurDir, _vDesDir);
  _qDesiredWorld.copy(_qDelta).multiply(_qBoneWorld);
  if (lowerBone.parent) {
    lowerBone.parent.getWorldQuaternion(_qParentWorld);
    lowerBone.quaternion.copy(_qParentWorld).invert().multiply(_qDesiredWorld);
  } else {
    lowerBone.quaternion.copy(_qDesiredWorld);
  }
  lowerBone.updateMatrixWorld(true);

  // 3. Align handBone cleanly along the grip/forearm direction so the hand wraps naturally
  handBone.getWorldQuaternion(_qBoneWorld);
  _vCurDir.set(0, 1, 0).applyQuaternion(_qBoneWorld).normalize();
  _vDesDir.copy(handAimDirWorld).normalize();
  if (_vDesDir.lengthSq() > 1e-4) {
    _qDelta.setFromUnitVectors(_vCurDir, _vDesDir);
    _qDesiredWorld.copy(_qDelta).multiply(_qBoneWorld);
    if (handBone.parent) {
      handBone.parent.getWorldQuaternion(_qParentWorld);
      handBone.quaternion.copy(_qParentWorld).invert().multiply(_qDesiredWorld);
    } else {
      handBone.quaternion.copy(_qDesiredWorld);
    }
    handBone.updateMatrixWorld(true);
  }
}

/**
 * Third-person weapon mount + two-handed tactical posture & 2-bone arm IK controller.
 * Shared identically by bots, remote/second players, and the lobby/loadout operator preview.
 */
export class ThirdPersonWeaponRig {
  private readonly modelRoot: THREE.Group;
  private readonly chestBone: THREE.Bone | null = null;
  // Note: In char_*.glb (facing +Z), *.L bones are on -X (anatomical RIGHT / trigger arm)
  // and *.R bones are on +X (anatomical LEFT / support arm).
  private readonly rightShoulder: THREE.Bone | null = null;
  private readonly rightUpperArm: THREE.Bone | null = null;
  private readonly rightLowerArm: THREE.Bone | null = null;
  private readonly rightHand: THREE.Bone | null = null;
  private readonly leftShoulder: THREE.Bone | null = null;
  private readonly leftUpperArm: THREE.Bone | null = null;
  private readonly leftLowerArm: THREE.Bone | null = null;
  private readonly leftHand: THREE.Bone | null = null;

  private readonly rightShoulderRestQuat = new THREE.Quaternion();
  private readonly leftShoulderRestQuat = new THREE.Quaternion();
  private readonly rightLenUpper: number = 0.278;
  private readonly rightLenLower: number = 0.255;
  private readonly leftLenUpper: number = 0.278;
  private readonly leftLenLower: number = 0.255;

  private readonly weaponMount = new THREE.Group();
  private readonly weaponModels = new Map<WeaponId, THREE.Group>();
  private readonly muzzleFlash: THREE.Group;
  private activeWeapon: WeaponId = 'ar';

  private readonly curPos = new THREE.Vector3().copy(POSE_TRANSFORMS.idle.pos);
  private readonly curQuat = new THREE.Quaternion().setFromEuler(POSE_TRANSFORMS.idle.rot);
  private bobPhase = 0;
  private reloadPhase = 0;
  private recoilKick = 0;
  private muzzleFlashTimer = 0;
  private fireHoldTimer = 0;

  constructor(modelRoot: THREE.Group, weaponTemplates: Map<WeaponId, THREE.Group>) {
    this.modelRoot = modelRoot;

    const bones = new Map<string, THREE.Bone>();
    modelRoot.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        bones.set(obj.name, obj as THREE.Bone);
      }
    });
    const findBone = (raw: string): THREE.Bone | null =>
      bones.get(raw) ??
      bones.get(raw.replace(/\./g, '')) ??
      bones.get(raw.replace(/\./g, '_')) ??
      null;

    this.chestBone = findBone('Chest');
    // Anatomical RIGHT (trigger) arm = *.L bones (x < 0 when facing +Z)
    this.rightShoulder = findBone('Shoulder.L');
    this.rightUpperArm = findBone('UpperArm.L');
    this.rightLowerArm = findBone('LowerArm.L');
    this.rightHand = findBone('Hand.L');
    // Anatomical LEFT (support) arm = *.R bones (x > 0 when facing +Z)
    this.leftShoulder = findBone('Shoulder.R');
    this.leftUpperArm = findBone('UpperArm.R');
    this.leftLowerArm = findBone('LowerArm.R');
    this.leftHand = findBone('Hand.R');

    if (this.rightShoulder) this.rightShoulderRestQuat.copy(this.rightShoulder.quaternion);
    if (this.leftShoulder) this.leftShoulderRestQuat.copy(this.leftShoulder.quaternion);

    // Measure exact bone lengths from rest pose for this character's proportions
    modelRoot.updateMatrixWorld(true);
    if (this.rightUpperArm && this.rightLowerArm && this.rightHand) {
      this.rightUpperArm.getWorldPosition(_vShoulder);
      this.rightLowerArm.getWorldPosition(_vElbow);
      this.rightHand.getWorldPosition(_vWrist);
      this.rightLenUpper = Math.max(0.15, _vShoulder.distanceTo(_vElbow));
      this.rightLenLower = Math.max(0.15, _vElbow.distanceTo(_vWrist));
    }
    if (this.leftUpperArm && this.leftLowerArm && this.leftHand) {
      this.leftUpperArm.getWorldPosition(_vShoulder);
      this.leftLowerArm.getWorldPosition(_vElbow);
      this.leftHand.getWorldPosition(_vWrist);
      this.leftLenUpper = Math.max(0.15, _vShoulder.distanceTo(_vElbow));
      this.leftLenLower = Math.max(0.15, _vElbow.distanceTo(_vWrist));
    }

    // Attach weapon mount to Chest so it follows breathing, crouch, slide, and locomotion
    this.weaponMount.name = 'ThirdPersonWeaponMount';
    this.weaponMount.position.copy(this.curPos);
    this.weaponMount.quaternion.copy(this.curQuat);
    if (this.chestBone) {
      this.chestBone.add(this.weaponMount);
    } else {
      modelRoot.add(this.weaponMount);
    }

    // Clone all 3 weapon GLBs into the mount, oriented forward (+Z in model space)
    for (const [id, tpl] of weaponTemplates.entries()) {
      const sock = WEAPON_SOCKETS[id];
      const cloned = tpl.clone(true);
      cloned.rotation.set(0, Math.PI, 0);
      cloned.scale.setScalar(sock.scale);
      cloned.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          const m = c as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          m.frustumCulled = false;
        }
      });
      cloned.visible = id === this.activeWeapon;
      this.weaponMount.add(cloned);
      this.weaponModels.set(id, cloned);
    }

    // Compact 3D muzzle flash star attached to the weapon mount
    this.muzzleFlash = new THREE.Group();
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.035, 0), flashMat);
    const spikeH = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.02), flashMat);
    const spikeV = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, 0.02), flashMat);
    this.muzzleFlash.add(core, spikeH, spikeV);
    this.muzzleFlash.visible = false;
    this.weaponMount.add(this.muzzleFlash);
  }

  public setWeapon(id: WeaponId): void {
    if (this.activeWeapon === id && this.weaponModels.get(id)?.visible) return;
    this.activeWeapon = id;
    for (const [key, grp] of this.weaponModels.entries()) {
      grp.visible = key === id;
    }
  }

  public applyWeaponSkin(weaponId: WeaponId, skinId: string): void {
    const grp = this.weaponModels.get(weaponId);
    if (!grp) return;
    applyWeaponSkinToObject(grp, weaponId, skinId);
  }

  public applyAllWeaponSkins(skins: Record<WeaponId, string>): void {
    for (const w of WEAPON_LIST) {
      if (skins[w.id]) this.applyWeaponSkin(w.id, skins[w.id]);
    }
  }

  public triggerFire(weapon?: WeaponId): void {
    if (weapon) this.setWeapon(weapon);
    this.recoilKick = Math.min(1.0, this.recoilKick + (this.activeWeapon === 'shotgun' ? 0.85 : 0.42));
    this.fireHoldTimer = 0.5;
    this.muzzleFlashTimer = this.activeWeapon === 'shotgun' ? 0.06 : 0.045;
    const sock = WEAPON_SOCKETS[this.activeWeapon];
    this.muzzleFlash.position.copy(sock.muzzleLocal);
    this.muzzleFlash.scale.setScalar(this.activeWeapon === 'shotgun' ? 1.45 : 1.0);
    this.muzzleFlash.rotation.z = Math.random() * Math.PI;
    this.muzzleFlash.visible = true;
  }

  public getMuzzleWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    const sock = WEAPON_SOCKETS[this.activeWeapon];
    out.copy(sock.muzzleLocal);
    this.weaponMount.updateMatrixWorld(true);
    return this.weaponMount.localToWorld(out);
  }

  /**
   * Call every frame immediately AFTER `mixer.update(dt)`.
   * Updates weapon pose, recoil, muzzle flash, and solves exact 2-bone IK for both arms
   * so right hand grips the pistol grip and left hand supports the handguard/foregrip.
   */
  public applyPosture(dt: number, poseMode: ThirdPersonPoseMode, aimPitch = 0, moveSpeed = 0): void {
    if (!this.chestBone) return;

    const damp = 1 - Math.exp(-14 * dt);
    this.recoilKick = THREE.MathUtils.lerp(this.recoilKick, 0, 1 - Math.exp(-18 * dt));
    if (this.fireHoldTimer > 0) this.fireHoldTimer = Math.max(0, this.fireHoldTimer - dt);
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) this.muzzleFlash.visible = false;
    }

    // If recently firing during idle/walk/run, raise smoothly into combat aim posture
    const effectiveMode: ThirdPersonPoseMode =
      this.fireHoldTimer > 0 && (poseMode === 'idle' || poseMode === 'walk' || poseMode === 'run')
        ? 'aim'
        : poseMode;

    const targetPose = POSE_TRANSFORMS[effectiveMode] ?? POSE_TRANSFORMS.idle;

    // Subtle locomotion / breathing cadence on the weapon
    const bobRate = effectiveMode === 'sprint' ? 11.5 : effectiveMode === 'run' ? 9.0 : effectiveMode === 'walk' ? 6.5 : 1.8;
    this.bobPhase += dt * bobRate;
    const bobScale =
      effectiveMode === 'sprint'
        ? 0.018
        : effectiveMode === 'run' || effectiveMode === 'walk'
        ? Math.min(0.012, moveSpeed * 0.0022)
        : effectiveMode === 'idle'
        ? 0.003
        : 0.0015;
    const bobX = Math.cos(this.bobPhase) * bobScale;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * bobScale * 0.85;

    // Target position & rotation in Chest-local space
    _vTmpA.copy(targetPose.pos);
    _vTmpA.x += bobX;
    _vTmpA.y += bobY;
    _vTmpA.z -= this.recoilKick * 0.045;

    const clampedPitch = THREE.MathUtils.clamp(aimPitch, -0.75, 0.75);
    const pitchInfluence =
      effectiveMode === 'aim' || effectiveMode === 'crouch'
        ? 0.75
        : effectiveMode === 'walk' || effectiveMode === 'run' || effectiveMode === 'slide'
        ? 0.45
        : 0.0;

    _eTarget.set(
      targetPose.rot.x - clampedPitch * pitchInfluence - this.recoilKick * 0.14,
      targetPose.rot.y + (effectiveMode === 'sprint' ? Math.sin(this.bobPhase) * 0.08 : 0),
      targetPose.rot.z,
      'YXZ'
    );
    _qTarget.setFromEuler(_eTarget);

    this.curPos.lerp(_vTmpA, damp);
    this.curQuat.slerp(_qTarget, damp);
    this.weaponMount.position.copy(this.curPos);
    this.weaponMount.quaternion.copy(this.curQuat);

    // Stabilize clavicles from rest pose so underlying clips don't pull shoulders awkwardly
    if (this.rightShoulder) {
      this.rightShoulder.quaternion.copy(this.rightShoulderRestQuat);
    }
    if (this.leftShoulder) {
      this.leftShoulder.quaternion.copy(this.leftShoulderRestQuat);
      // Slight forward roll on anatomical left clavicle so support arm reaches the handguard comfortably
      _qDelta.setFromAxisAngle(_vTmpB.set(0, 0, 1), -0.16);
      this.leftShoulder.quaternion.multiply(_qDelta);
    }

    this.modelRoot.updateMatrixWorld(true);

    const sock = WEAPON_SOCKETS[this.activeWeapon];

    // Compute world-space hand grip targets on the weapon
    _vGripWorld.copy(sock.gripLocal);
    this.weaponMount.localToWorld(_vGripWorld);

    if (effectiveMode === 'reload') {
      this.reloadPhase = (this.reloadPhase + dt * 0.75) % 1.0;
      const magPull = Math.sin(this.reloadPhase * Math.PI);
      _vMagWorld.copy(sock.magLocal);
      _vMagWorld.y -= magPull * 0.14;
      _vMagWorld.z -= magPull * 0.03;
      this.weaponMount.localToWorld(_vMagWorld);
      _vForegripWorld.copy(_vMagWorld);
    } else {
      this.reloadPhase = 0;
      _vForegripWorld.copy(sock.foregripLocal);
      this.weaponMount.localToWorld(_vForegripWorld);
    }

    // Weapon forward direction in world space (for clean hand orientation & wrist offset)
    _vWeaponFwdWorld.set(0, 0, 1);
    this.weaponMount.localToWorld(_vWeaponFwdWorld);
    this.weaponMount.getWorldPosition(_vTmpB);
    _vWeaponFwdWorld.sub(_vTmpB).normalize();

    // Offset wrist target slightly back from palm center so the palm & fingers wrap around the grip
    _vTarget.copy(_vGripWorld).addScaledVector(_vWeaponFwdWorld, -0.025);
    // Anatomical RIGHT elbow pole (in Chest-local: out to -X, down -Y, slightly back -Z)
    _vPole.set(-0.68, -0.34, -0.14);
    this.chestBone.localToWorld(_vPole);

    if (this.rightUpperArm && this.rightLowerArm && this.rightHand) {
      solveTwoBoneArmIK(
        this.rightUpperArm,
        this.rightLowerArm,
        this.rightHand,
        this.rightLenUpper,
        this.rightLenLower,
        _vTarget,
        _vPole,
        _vWeaponFwdWorld
      );
    }

    // Support hand target (anatomical LEFT arm = *.R bones)
    _vTarget.copy(_vForegripWorld).addScaledVector(_vWeaponFwdWorld, -0.02);
    // Anatomical LEFT elbow pole (in Chest-local: out to +X, down -Y, slightly forward +Z)
    _vPole.set(0.52, -0.48, 0.12);
    this.chestBone.localToWorld(_vPole);

    if (this.leftUpperArm && this.leftLowerArm && this.leftHand) {
      solveTwoBoneArmIK(
        this.leftUpperArm,
        this.leftLowerArm,
        this.leftHand,
        this.leftLenUpper,
        this.leftLenLower,
        _vTarget,
        _vPole,
        _vWeaponFwdWorld
      );
    }
  }
}

export interface ClonedCharacterRig {
  model: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  weaponRig: ThirdPersonWeaponRig;
}

interface RemoteAvatar {
  id: string;
  name: string;
  team: TeamId;
  characterId: CharacterId;
  root: THREE.Group;
  modelRoot: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  weaponRig: ThirdPersonWeaponRig;
  currentAnim: string;
  nameplateSprite: THREE.Sprite;
  nameplateCanvas: HTMLCanvasElement;
  nameplateCtx: CanvasRenderingContext2D;
  nameplateTex: THREE.CanvasTexture;
  targetPos: THREE.Vector3;
  targetYaw: number;
  targetPitch: number;
  smoothedPitch: number;
  stance: StanceType;
  weapon: WeaponId;
  hp: number;
  alive: boolean;
  hitFlash: number;
  smoothedSpeed: number;
  lastRenderedHp: number;
  lastRenderedName: string;
  lastRenderedTeam: TeamId;
}

export interface RemoteHitResult {
  playerId: string;
  playerName: string;
  team: TeamId;
  headshot: boolean;
  damage: number;
  point: THREE.Vector3;
}

export class RemotePlayerManager {
  private readonly templates = new Map<CharacterId, CharacterRigTemplate>();
  private readonly weaponTemplates = new Map<WeaponId, THREE.Group>();
  private readonly avatars = new Map<string, RemoteAvatar>();
  private readonly scene: THREE.Scene;
  private colliders: ColliderBox[];
  private surfaceHeightFn: (x: number, z: number) => number = () => 0;

  constructor(scene: THREE.Scene, colliders: ColliderBox[]) {
    this.scene = scene;
    this.colliders = colliders;
  }

  public setColliders(colliders: ColliderBox[]): void {
    this.colliders = colliders;
  }

  public setSurfaceHeightFn(fn: (x: number, z: number) => number): void {
    this.surfaceHeightFn = fn;
  }

  public async loadTemplates(loader: GLTFLoader): Promise<void> {
    const lowPower = Boolean((window as unknown as { __cwLowPower?: boolean }).__cwLowPower);
    const loadCharacter = async (spec: (typeof CHARACTER_ROSTER)[number]) => {
      const gltf = await loader.loadAsync(spec.modelPath);
      const root = gltf.scene;
      root.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          c.castShadow = true;
          c.receiveShadow = true;
          // Ensure skinned meshes are never frustum-culled prematurely during slides/jumps
          (c as THREE.Mesh).frustumCulled = false;
        }
      });
      this.templates.set(spec.id, {
        scene: root,
        animations: gltf.animations ?? [],
      });
    };
    const loadWeapon = async (cfg: (typeof WEAPON_LIST)[number]) => {
      const gltf = await loader.loadAsync(cfg.modelPath);
      const grp = gltf.scene;
      grp.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          c.castShadow = true;
          c.receiveShadow = true;
          (c as THREE.Mesh).frustumCulled = false;
        }
      });
      this.weaponTemplates.set(cfg.id, grp);
    };
    if (lowPower) {
      for (const spec of CHARACTER_ROSTER) await loadCharacter(spec);
      for (const cfg of WEAPON_LIST) await loadWeapon(cfg);
    } else {
      await Promise.all([
        ...CHARACTER_ROSTER.map((spec) => loadCharacter(spec)),
        ...WEAPON_LIST.map((cfg) => loadWeapon(cfg)),
      ]);
    }
  }

  /** Clone a properly skeleton-bound character rig with AnimationMixer, baked clips, and 2-handed weapon IK rig. */
  public cloneCharacterRig(id: CharacterId, initialWeapon: WeaponId = 'ar'): ClonedCharacterRig {
    const tpl = this.templates.get(id) ?? this.templates.values().next().value;
    if (!tpl) {
      const empty = new THREE.Group();
      return {
        model: empty,
        mixer: new THREE.AnimationMixer(empty),
        actions: new Map(),
        weaponRig: new ThirdPersonWeaponRig(empty, this.weaponTemplates),
      };
    }
    const model = SkeletonUtils.clone(tpl.scene) as THREE.Group;
    model.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
        (c as THREE.Mesh).frustumCulled = false;
      }
    });
    const mixer = new THREE.AnimationMixer(model);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const clip of tpl.animations) {
      const act = mixer.clipAction(clip);
      actions.set(clip.name, act);
    }
    const weaponRig = new ThirdPersonWeaponRig(model, this.weaponTemplates);
    weaponRig.setWeapon(initialWeapon);
    return { model, mixer, actions, weaponRig };
  }

  public getWeaponTemplates(): Map<WeaponId, THREE.Group> {
    return this.weaponTemplates;
  }

  public clear(): void {
    for (const avatar of this.avatars.values()) {
      this.disposeAvatar(avatar);
    }
    this.avatars.clear();
  }

  private disposeAvatar(avatar: RemoteAvatar): void {
    avatar.mixer.stopAllAction();
    this.scene.remove(avatar.root);
    avatar.nameplateTex.dispose();
    (avatar.nameplateSprite.material as THREE.SpriteMaterial).dispose();
  }

  public syncRoster(players: NetworkPlayer[], localPlayerId: string): void {
    if (this.templates.size === 0) return;

    const activeRemoteIds = new Set<string>();
    for (const p of players) {
      if (p.id === localPlayerId || !p.connected) continue;
      activeRemoteIds.add(p.id);
      let av = this.avatars.get(p.id);
      if (!av || av.characterId !== p.characterId) {
        if (av) this.disposeAvatar(av);
        av = this.createAvatar(p);
        this.avatars.set(p.id, av);
      } else {
        if (av.team !== p.team) {
          av.team = p.team;
          this.applyTeamAccent(av.modelRoot, p.team);
        }
        av.name = p.name;
        av.hp = p.hp;
        av.alive = p.alive;
        av.stance = p.stance;
        if (av.weapon !== p.weapon) {
          av.weapon = p.weapon;
          av.weaponRig.setWeapon(p.weapon);
        }
        av.targetPos.set(p.x, p.y, p.z);
        av.targetYaw = p.yaw;
        av.targetPitch = p.pitch ?? 0;
        if (
          av.lastRenderedHp !== p.hp ||
          av.lastRenderedName !== p.name ||
          av.lastRenderedTeam !== p.team
        ) {
          this.drawNameplate(av);
        }
      }
    }

    for (const [id, av] of this.avatars.entries()) {
      if (!activeRemoteIds.has(id)) {
        this.disposeAvatar(av);
        this.avatars.delete(id);
      }
    }
  }

  public applyStatePacket(
    playerId: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    stance: StanceType,
    weapon: WeaponId,
    alive: boolean
  ): void {
    const av = this.avatars.get(playerId);
    if (!av) return;
    av.targetPos.set(x, y, z);
    av.targetYaw = yaw;
    av.targetPitch = pitch;
    av.stance = stance;
    if (av.weapon !== weapon) {
      av.weapon = weapon;
      av.weaponRig.setWeapon(weapon);
    }
    av.alive = alive;
  }

  public triggerFire(playerId: string, weapon?: WeaponId): void {
    const av = this.avatars.get(playerId);
    if (!av || !av.alive) return;
    if (weapon && av.weapon !== weapon) {
      av.weapon = weapon;
    }
    av.weaponRig.triggerFire(weapon ?? av.weapon);
  }

  public snapPlayerPosition(playerId: string, x: number, y: number, z: number, yaw: number): void {
    const av = this.avatars.get(playerId);
    if (!av) return;
    av.targetPos.set(x, y, z);
    av.targetYaw = yaw;
    av.root.position.set(x, y, z);
    av.root.rotation.y = yaw;
    av.smoothedSpeed = 0;
    av.alive = true;
    av.hp = 100;
    this.drawNameplate(av);
  }

  public triggerHitFlash(playerId: string, newHp: number): void {
    const av = this.avatars.get(playerId);
    if (!av) return;
    av.hitFlash = 0.16;
    av.hp = newHp;
    this.drawNameplate(av);
  }

  public markEliminated(playerId: string): void {
    const av = this.avatars.get(playerId);
    if (!av) return;
    av.alive = false;
    av.hp = 0;
    av.smoothedSpeed = 0;
    this.drawNameplate(av);
  }

  private createAvatar(p: NetworkPlayer): RemoteAvatar {
    const root = new THREE.Group();
    const rig = this.cloneCharacterRig(p.characterId, p.weapon);
    const modelRoot = rig.model;
    // Larger, stronger professional FPS operator proportions in-game (1.12x)
    modelRoot.scale.setScalar(1.12);
    // Models face +Z in glTF (Blender -Y -> glTF +Z); rotate PI so they face forward (-Z) matching player yaw
    modelRoot.rotation.y = Math.PI;
    this.applyTeamAccent(modelRoot, p.team);
    root.add(modelRoot);

    const idleAct = rig.actions.get('Idle');
    if (idleAct) {
      idleAct.reset().play();
    }

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const spriteMat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.position.set(0, 2.38, 0);
    sprite.scale.set(1.7, 0.42, 1);
    root.add(sprite);

    root.position.set(p.x, p.y, p.z);
    root.rotation.y = p.yaw;
    this.scene.add(root);

    // Apply initial weapon posture immediately so even frame 0 has proper grip
    rig.mixer.update(0.016);
    rig.weaponRig.applyPosture(0.016, 'idle', p.pitch ?? 0, 0);

    const avatar: RemoteAvatar = {
      id: p.id,
      name: p.name,
      team: p.team,
      characterId: p.characterId,
      root,
      modelRoot,
      mixer: rig.mixer,
      actions: rig.actions,
      weaponRig: rig.weaponRig,
      currentAnim: 'Idle',
      nameplateSprite: sprite,
      nameplateCanvas: canvas,
      nameplateCtx: ctx,
      nameplateTex: tex,
      targetPos: new THREE.Vector3(p.x, p.y, p.z),
      targetYaw: p.yaw,
      targetPitch: p.pitch ?? 0,
      smoothedPitch: p.pitch ?? 0,
      stance: p.stance,
      weapon: p.weapon,
      hp: p.hp,
      alive: p.alive,
      hitFlash: 0,
      smoothedSpeed: 0,
      lastRenderedHp: -1,
      lastRenderedName: '',
      lastRenderedTeam: p.team,
    };
    this.drawNameplate(avatar);
    return avatar;
  }

  private playClip(av: RemoteAvatar, clipName: string, fadeSec = 0.18, timeScale = 1.0): void {
    const next = av.actions.get(clipName);
    if (!next) return;
    next.setEffectiveTimeScale(timeScale);
    if (av.currentAnim === clipName) return;
    const prev = av.actions.get(av.currentAnim);
    if (!next.isRunning()) {
      next.reset();
    }
    next.enabled = true;
    next.setEffectiveWeight(1).play();
    if (prev && prev !== next) {
      prev.crossFadeTo(next, fadeSec, false);
    }
    av.currentAnim = clipName;
  }

  private applyTeamAccent(modelRoot: THREE.Group, team: TeamId): void {
    // Keep natural human skin, eyes, hair, and clothing textures intact; tint only TeamAccent shoulder patches
    const accentHex = team === 'alpha' ? 0x38bdf8 : 0xf97316;
    modelRoot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const nextMats = mats.map((m) => {
          const sm = m as THREE.MeshStandardMaterial;
          if (sm && sm.name.includes('TeamAccent')) {
            const cloned = sm.clone();
            cloned.color.setHex(accentHex);
            cloned.emissive.setHex(accentHex);
            cloned.emissiveIntensity = 1.1;
            return cloned;
          }
          return m;
        });
        mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
      }
    });
  }

  private drawNameplate(av: RemoteAvatar): void {
    const ctx = av.nameplateCtx;
    const w = av.nameplateCanvas.width;
    const h = av.nameplateCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const teamColor = av.team === 'alpha' ? '#38bdf8' : '#f97316';
    const teamTag = av.team === 'alpha' ? 'TEAM A' : 'TEAM B';

    ctx.fillStyle = 'rgba(13, 15, 20, 0.84)';
    ctx.fillRect(8, 6, w - 16, 46);
    ctx.fillStyle = teamColor;
    ctx.fillRect(8, 6, 5, 46);

    ctx.font = 'bold 15px ChakraPetch, sans-serif';
    ctx.fillStyle = teamColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(teamTag, 18, 22);

    ctx.fillStyle = '#f8fafc';
    ctx.fillText(av.name.slice(0, 16), 84, 22);

    const barX = 20;
    const barY = 38;
    const barW = w - 38;
    const barH = 7;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(barX, barY, barW, barH);
    const pct = Math.max(0, Math.min(1, av.hp / 100));
    ctx.fillStyle = teamColor;
    ctx.fillRect(barX, barY, barW * pct, barH);

    av.nameplateTex.needsUpdate = true;
    av.lastRenderedHp = av.hp;
    av.lastRenderedName = av.name;
    av.lastRenderedTeam = av.team;
  }

  public update(dt: number): void {
    const posDamp = 1 - Math.exp(-16 * dt);
    const animDamp = 1 - Math.exp(-12 * dt);
    const speedDamp = 1 - Math.exp(-10 * dt);

    for (const av of this.avatars.values()) {
      const prevX = av.root.position.x;
      const prevZ = av.root.position.z;

      av.root.position.lerp(av.targetPos, posDamp);

      let dyaw = av.targetYaw - av.root.rotation.y;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      av.root.rotation.y += dyaw * posDamp;
      av.smoothedPitch = THREE.MathUtils.lerp(av.smoothedPitch, av.targetPitch, posDamp);

      const moved = Math.hypot(av.root.position.x - prevX, av.root.position.z - prevZ);
      const instantSpeed = dt > 0.0001 ? Math.min(14, moved / dt) : 0;
      av.smoothedSpeed = THREE.MathUtils.lerp(av.smoothedSpeed, instantSpeed, speedDamp);
      const speed = av.smoothedSpeed;
      av.nameplateSprite.visible = av.alive;

      if (!av.alive) {
        av.modelRoot.rotation.x = THREE.MathUtils.lerp(av.modelRoot.rotation.x, -Math.PI / 2, animDamp);
        av.modelRoot.position.y = THREE.MathUtils.lerp(av.modelRoot.position.y, 0.14, animDamp);
        continue;
      }

      if (av.hitFlash > 0) av.hitFlash = Math.max(0, av.hitFlash - dt);
      av.modelRoot.position.y = THREE.MathUtils.lerp(av.modelRoot.position.y, 0, animDamp);

      // Subtle dynamic forward lean & turn bank so locomotion feels responsive and grounded
      const forwardLean = av.stance === 'SLIDE' ? 0 : Math.min(0.08, speed * 0.01);
      av.modelRoot.rotation.x = THREE.MathUtils.lerp(
        av.modelRoot.rotation.x,
        forwardLean + av.hitFlash * 0.35,
        animDamp
      );
      const turnBank = THREE.MathUtils.clamp(-dyaw * 0.25, -0.14, 0.14) * Math.min(1, speed / 4);
      av.modelRoot.rotation.z = THREE.MathUtils.lerp(av.modelRoot.rotation.z, turnBank, animDamp);

      const isCrouched = av.stance === 'CROUCH' || av.stance === 'SLIDE';
      av.nameplateSprite.position.y = THREE.MathUtils.lerp(
        av.nameplateSprite.position.y,
        isCrouched ? 1.68 : 2.38,
        animDamp
      );

      // Terrain-aware airborne check so hills/ramps/bridges never falsely trigger Jump animation
      const surfaceY = this.surfaceHeightFn(av.root.position.x, av.root.position.z);
      const heightAboveGround = av.root.position.y - surfaceY;
      const isAirborne = heightAboveGround > 0.32 && heightAboveGround < 3.1;

      // Select appropriate skeletal animation clip & matching two-handed weapon posture
      let poseMode: ThirdPersonPoseMode = 'idle';
      if (av.stance === 'SLIDE') {
        this.playClip(av, 'Slide', 0.12, 1.0);
        poseMode = 'slide';
      } else if (isAirborne) {
        this.playClip(av, 'Jump', 0.14, 1.0);
        poseMode = 'jump';
      } else if (av.stance === 'CROUCH') {
        const crouchRate = speed > 0.45 ? THREE.MathUtils.clamp(speed / 3.0, 0.75, 1.35) : 0.7;
        this.playClip(av, 'Crouch', 0.18, crouchRate);
        poseMode = 'crouch';
      } else if (av.stance === 'SPRINT' && speed > 4.2) {
        const sprintRate = THREE.MathUtils.clamp(speed / 6.6, 0.9, 1.4);
        this.playClip(av, 'Sprint', 0.16, sprintRate);
        poseMode = 'sprint';
      } else if (speed > (av.currentAnim === 'Run' ? 2.6 : 3.3)) {
        const runRate = THREE.MathUtils.clamp(speed / 4.8, 0.85, 1.35);
        this.playClip(av, 'Run', 0.16, runRate);
        poseMode = 'run';
      } else if (speed > (av.currentAnim === 'Walk' ? 0.25 : 0.45)) {
        const walkRate = THREE.MathUtils.clamp(speed / 2.8, 0.65, 1.3);
        this.playClip(av, 'Walk', 0.18, walkRate);
        poseMode = 'walk';
      } else {
        this.playClip(av, 'Idle', 0.22, 1.0);
        poseMode = 'idle';
      }

      av.mixer.update(dt);
      av.weaponRig.applyPosture(dt, poseMode, av.smoothedPitch, speed);
    }
  }

  public raycastWorldDistance(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): number {
    let best = maxDist;
    for (const c of this.colliders) {
      const t = this.rayHitAABB(origin, dir, best, c);
      if (t !== null && t < best) best = t;
    }
    return best;
  }

  private rayHitAABB(o: THREE.Vector3, d: THREE.Vector3, maxDist: number, c: ColliderBox): number | null {
    let tmin = 0;
    let tmax = maxDist;
    const axes: [number, number, number, number][] = [
      [o.x, d.x, c.minX, c.maxX],
      [o.y, d.y, c.minY, c.maxY],
      [o.z, d.z, c.minZ, c.maxZ],
    ];
    for (const [orig, dir, minB, maxB] of axes) {
      if (Math.abs(dir) < 1e-6) {
        if (orig < minB || orig > maxB) return null;
      } else {
        let t1 = (minB - orig) / dir;
        let t2 = (maxB - orig) / dir;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return null;
      }
    }
    return tmin >= 0 && tmin <= maxDist ? tmin : null;
  }

  public raycastEnemyPlayers(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    myTeam: TeamId,
    damageBody: number,
    damageHead: number
  ): RemoteHitResult | null {
    let bestT = maxDist;
    let bestHit: { av: RemoteAvatar; headshot: boolean } | null = null;

    for (const av of this.avatars.values()) {
      if (!av.alive || av.team === myTeam) continue;
      const pos = av.root.position;
      const crouched = av.stance === 'CROUCH' || av.stance === 'SLIDE';
      const headY = crouched ? pos.y + 1.12 : pos.y + 1.78;
      const bodyMaxY = crouched ? pos.y + 0.98 : pos.y + 1.62;

      const headCenter = new THREE.Vector3(pos.x, headY, pos.z);
      const oc = new THREE.Vector3().subVectors(origin, headCenter);
      const bDot = oc.dot(dir);
      const cVal = oc.dot(oc) - 0.30 * 0.30;
      const disc = bDot * bDot - cVal;
      if (disc >= 0) {
        const t = -bDot - Math.sqrt(disc);
        if (t > 0.1 && t < bestT) {
          bestT = t;
          bestHit = { av, headshot: true };
        }
      }

      const bodyBox: ColliderBox = {
        minX: pos.x - 0.44,
        maxX: pos.x + 0.44,
        minY: pos.y + 0.05,
        maxY: bodyMaxY,
        minZ: pos.z - 0.44,
        maxZ: pos.z + 0.44,
      };
      const tBody = this.rayHitAABB(origin, dir, bestT, bodyBox);
      if (tBody !== null && tBody > 0.1 && tBody < bestT) {
        bestT = tBody;
        bestHit = { av, headshot: false };
      }
    }

    if (!bestHit) return null;
    const { av, headshot } = bestHit;
    const point = origin.clone().addScaledVector(dir, bestT);
    return {
      playerId: av.id,
      playerName: av.name,
      team: av.team,
      headshot,
      damage: headshot ? damageHead : damageBody,
      point,
    };
  }
}

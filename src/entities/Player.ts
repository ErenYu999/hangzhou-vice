import * as THREE from 'three';
import { getTerrainHeightAt, isWaterAt, WORLD_HALF_SIZE } from '../world/hangzhouData';
import type { Vehicle } from './Vehicle';
import type { ParticleSystem } from '../engine/ParticleSystem';

export interface PlayerInput {
  moveX: number;
  moveZ: number;
  sprint: boolean;
  jump: boolean;
  cameraYaw: number;
}

interface PlayerWorldCollider {
  resolveCircleCollision: (
    x: number,
    z: number,
    r: number
  ) => { x: number; z: number; hit: boolean };
}

const WALK_SPEED = 6.8;
const SPRINT_SPEED = 11.8;
const GRAVITY = 22.5;
const JUMP_VELOCITY = 8.4;
const PLAYER_RADIUS = 0.48;
const EMP_COOLDOWN_SECONDS = 7.0;
const EMP_RADIUS = 24.0;
const EMP_STUN_DURATION = 5.5;

// Reliable dry-land shore drop points when disembarking boats
const SHORE_LANDINGS: ReadonlyArray<{ x: number; z: number }> = [
  { x: -12, z: -32 }, // Hubin Pier wooden deck
  { x: -58, z: -135 }, // Broken Bridge
  { x: -175, z: -135 }, // Solitary Hill Island
  { x: -245, z: -32 }, // Su Causeway center
  { x: -120, z: -225 }, // Beishan St north shore
  { x: -120, z: 160 }, // Nanshan Rd south shore
  { x: 352, z: 0 }, // Riverfront Blvd (Qiantang west bank)
  { x: 452, z: 0 }, // Olympic Blvd (Qiantang east bank)
];

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Protagonist: 陈霄 (Chen Xiao)
 * Articulated stylized 3D character with emerald-and-gold bomber jacket,
 * charcoal cargo pants, high-top sneakers, and EMP wrist pulse device.
 */
export class Player {
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  vy: number = 0;
  yaw: number = 0;
  health: number = 100;
  maxHealth: number = 100;
  stamina: number = 100;
  empCooldown: number = 0;
  inVehicle: Vehicle | null = null;
  isGrounded: boolean = true;

  private vx: number = 0;
  private vz: number = 0;
  private sprintExhausted: boolean = false;
  private walkPhase: number = 0;
  private empAnimTimer: number = 0;

  // Articulated rig references
  private bodyRig: THREE.Group;
  private torsoGroup: THREE.Group;
  private headGroup: THREE.Group;
  private leftArmPivot: THREE.Group;
  private rightArmPivot: THREE.Group;
  private leftLegPivot: THREE.Group;
  private rightLegPivot: THREE.Group;
  private empBandMat: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene, x: number, z: number) {
    this.x = x;
    this.z = z;
    this.y = getTerrainHeightAt(x, z);

    this.mesh = new THREE.Group();
    this.bodyRig = new THREE.Group();
    this.mesh.add(this.bodyRig);

    // Materials matching Chen Xiao's Hangzhou Vice VI cover aesthetic
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xeec4a0,
      roughness: 0.65,
      metalness: 0.02,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: 0x161a24,
      roughness: 0.35,
      metalness: 0.15,
    });
    const shadesMat = new THREE.MeshStandardMaterial({
      color: 0x0b0f18,
      roughness: 0.12,
      metalness: 0.85,
    });
    const jacketMat = new THREE.MeshStandardMaterial({
      color: 0x0e8569, // Deep emerald satin bomber
      roughness: 0.42,
      metalness: 0.18,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf5b942, // Hangzhou gold trim & embroidery
      roughness: 0.28,
      metalness: 0.68,
    });
    const innerTeeMat = new THREE.MeshStandardMaterial({
      color: 0x1a1f2b,
      roughness: 0.8,
      metalness: 0.05,
    });
    const cargoMat = new THREE.MeshStandardMaterial({
      color: 0x222732, // Charcoal cargo pants
      roughness: 0.78,
      metalness: 0.05,
    });
    const pocketMat = new THREE.MeshStandardMaterial({
      color: 0x1a1f28,
      roughness: 0.82,
      metalness: 0.04,
    });
    const sneakerUpperMat = new THREE.MeshStandardMaterial({
      color: 0x171c26,
      roughness: 0.5,
      metalness: 0.1,
    });
    const sneakerSoleMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.45,
      metalness: 0.05,
    });
    const sneakerAccentMat = new THREE.MeshStandardMaterial({
      color: 0x1ee3cf,
      emissive: 0x0a5e56,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.25,
    });
    this.empBandMat = new THREE.MeshStandardMaterial({
      color: 0x1ee3cf,
      emissive: 0x1ee3cf,
      emissiveIntensity: 1.25,
      roughness: 0.2,
      metalness: 0.5,
    });

    const addPart = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      px: number,
      py: number,
      pz: number,
      rx = 0,
      ry = 0,
      rz = 0
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, py, pz);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    // --- TORSO (Emerald & Gold Bomber Jacket) ---
    this.torsoGroup = new THREE.Group();
    this.torsoGroup.position.set(0, 1.13, 0);
    this.bodyRig.add(this.torsoGroup);

    // Main bomber body
    addPart(this.torsoGroup, new THREE.BoxGeometry(0.46, 0.54, 0.25), jacketMat, 0, 0, 0);
    // Slightly tapered waist / gold ribbed hem
    addPart(this.torsoGroup, new THREE.BoxGeometry(0.44, 0.065, 0.24), goldMat, 0, -0.27, 0);
    // Gold bomber collar
    addPart(this.torsoGroup, new THREE.BoxGeometry(0.28, 0.07, 0.24), goldMat, 0, 0.28, -0.01);
    // Dark inner shirt center placket (+Z front)
    addPart(this.torsoGroup, new THREE.BoxGeometry(0.14, 0.52, 0.025), innerTeeMat, 0, 0, 0.125);
    // Twin gold front zipper rails
    addPart(this.torsoGroup, new THREE.BoxGeometry(0.024, 0.52, 0.03), goldMat, -0.08, 0, 0.126);
    addPart(this.torsoGroup, new THREE.BoxGeometry(0.024, 0.52, 0.03), goldMat, 0.08, 0, 0.126);
    // Gold shoulder epaulets / piping
    addPart(this.torsoGroup, new THREE.BoxGeometry(0.13, 0.035, 0.26), goldMat, -0.17, 0.26, 0);
    addPart(this.torsoGroup, new THREE.BoxGeometry(0.13, 0.035, 0.26), goldMat, 0.17, 0.26, 0);
    // Stylized golden back crest / West Lake emblem (-Z back visible to camera!)
    addPart(this.torsoGroup, new THREE.BoxGeometry(0.22, 0.22, 0.02), goldMat, 0, 0.04, -0.126, 0, 0, Math.PI / 4);
    addPart(this.torsoGroup, new THREE.BoxGeometry(0.13, 0.13, 0.024), jacketMat, 0, 0.04, -0.128, 0, 0, Math.PI / 4);
    addPart(this.torsoGroup, new THREE.BoxGeometry(0.06, 0.06, 0.028), goldMat, 0, 0.04, -0.13, 0, 0, Math.PI / 4);

    // Belt & waist connector
    addPart(this.torsoGroup, new THREE.BoxGeometry(0.41, 0.09, 0.22), cargoMat, 0, -0.33, 0);

    // --- HEAD (Cool face, shades, dark swept hair) ---
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 1.56, 0.01);
    this.bodyRig.add(this.headGroup);

    // Neck
    addPart(this.headGroup, new THREE.CylinderGeometry(0.065, 0.075, 0.11, 8), skinMat, 0, -0.13, 0);
    // Head / cool angular face
    addPart(this.headGroup, new THREE.BoxGeometry(0.25, 0.27, 0.24), skinMat, 0, 0.02, 0);
    // Subtle nose / brow ridge
    addPart(this.headGroup, new THREE.BoxGeometry(0.035, 0.055, 0.03), skinMat, 0, 0.01, 0.125);
    // Sleek dark sunglasses + gold bridge (+Z)
    addPart(this.headGroup, new THREE.BoxGeometry(0.22, 0.058, 0.035), shadesMat, 0, 0.045, 0.118);
    addPart(this.headGroup, new THREE.BoxGeometry(0.04, 0.016, 0.04), goldMat, 0, 0.055, 0.122);
    // Hair volume: top crown, back, temples, and swept front fringe
    addPart(this.headGroup, new THREE.BoxGeometry(0.275, 0.11, 0.275), hairMat, 0, 0.165, -0.01, -0.08, 0, 0);
    addPart(this.headGroup, new THREE.BoxGeometry(0.265, 0.17, 0.09), hairMat, 0, 0.06, -0.105);
    addPart(this.headGroup, new THREE.BoxGeometry(0.045, 0.13, 0.18), hairMat, -0.125, 0.09, -0.02);
    addPart(this.headGroup, new THREE.BoxGeometry(0.045, 0.13, 0.18), hairMat, 0.125, 0.09, -0.02);
    // Stylish swept bangs
    addPart(this.headGroup, new THREE.BoxGeometry(0.24, 0.055, 0.08), hairMat, 0.02, 0.13, 0.11, 0.18, -0.12, -0.12);

    // --- ARTICULATED ARMS (Shoulder pivots at y = 1.36) ---
    const buildArm = (isLeft: boolean): THREE.Group => {
      const side = isLeft ? 1 : -1; // +X is character's left when facing +Z
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.305, 1.36, 0);
      this.bodyRig.add(pivot);

      // Emerald bomber sleeve
      addPart(pivot, new THREE.BoxGeometry(0.145, 0.44, 0.155), jacketMat, 0, -0.19, 0);
      // Gold athletic racing stripe along outer sleeve
      addPart(pivot, new THREE.BoxGeometry(0.022, 0.42, 0.042), goldMat, side * 0.068, -0.19, 0);
      // Gold ribbed wrist cuff
      addPart(pivot, new THREE.BoxGeometry(0.135, 0.055, 0.145), goldMat, 0, -0.43, 0);
      // Hand
      addPart(pivot, new THREE.BoxGeometry(0.105, 0.12, 0.11), skinMat, 0, -0.51, 0.01);

      if (isLeft) {
        // Glowing cyan EMP gauntlet band on left wrist
        addPart(pivot, new THREE.BoxGeometry(0.148, 0.045, 0.158), this.empBandMat, 0, -0.40, 0);
      }

      return pivot;
    };

    this.leftArmPivot = buildArm(true);
    this.rightArmPivot = buildArm(false);

    // --- ARTICULATED LEGS (Hip pivots at y = 0.80) ---
    const buildLeg = (isLeft: boolean): THREE.Group => {
      const side = isLeft ? 1 : -1;
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.125, 0.80, 0);
      this.bodyRig.add(pivot);

      // Upper & lower charcoal cargo pants
      addPart(pivot, new THREE.BoxGeometry(0.185, 0.62, 0.205), cargoMat, 0, -0.31, 0);
      // Tactical side cargo pocket on outer thigh
      addPart(pivot, new THREE.BoxGeometry(0.04, 0.17, 0.13), pocketMat, side * 0.095, -0.25, 0.01);
      // High-top sneaker upper
      addPart(pivot, new THREE.BoxGeometry(0.165, 0.14, 0.275), sneakerUpperMat, 0, -0.68, 0.035);
      // Crisp white midsole
      addPart(pivot, new THREE.BoxGeometry(0.172, 0.05, 0.29), sneakerSoleMat, 0, -0.765, 0.038);
      // Emerald/cyan high-top collar & heel accent
      addPart(pivot, new THREE.BoxGeometry(0.17, 0.038, 0.19), sneakerAccentMat, 0, -0.62, 0.01);
      addPart(pivot, new THREE.BoxGeometry(0.175, 0.02, 0.295), sneakerAccentMat, 0, -0.79, 0.038);

      return pivot;
    };

    this.leftLegPivot = buildLeg(true);
    this.rightLegPivot = buildLeg(false);

    // Subtle soft ground shadow disc beneath Chen Xiao
    const shadowGeo = new THREE.CircleGeometry(0.46, 16);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x05080f,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisc.position.y = 0.03;
    this.mesh.add(shadowDisc);

    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.y = this.yaw;
    scene.add(this.mesh);
  }

  teleport(x: number, z: number): void {
    this.x = Math.max(-WORLD_HALF_SIZE + 8, Math.min(WORLD_HALF_SIZE - 8, x));
    this.z = Math.max(-WORLD_HALF_SIZE + 8, Math.min(WORLD_HALF_SIZE - 8, z));
    this.y = getTerrainHeightAt(this.x, this.z);
    this.vy = 0;
    this.vx = 0;
    this.vz = 0;
    this.isGrounded = true;
    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.y = this.yaw;
  }

  enterVehicle(v: Vehicle): void {
    if (this.inVehicle && this.inVehicle !== v) {
      this.inVehicle.isPlayerControlled = false;
    }
    this.inVehicle = v;
    v.isPlayerControlled = true;
    this.mesh.visible = false;
    this.x = v.x;
    this.y = v.y;
    this.z = v.z;
    this.yaw = v.yaw;
    this.vy = 0;
    this.vx = 0;
    this.vz = 0;
    this.isGrounded = true;
  }

  exitVehicle(world: PlayerWorldCollider): void {
    if (!this.inVehicle) return;

    const v = this.inVehicle;
    v.isPlayerControlled = false;
    this.inVehicle = null;
    this.mesh.visible = true;

    let exitX = v.x;
    let exitZ = v.z;

    if (v.spec.isBoat || isWaterAt(v.x, v.z)) {
      // Disembark onto Hubin Pier if nearby, or nearest dry land / shore anchor
      const hubinPier = SHORE_LANDINGS[0];
      const distToPier = Math.hypot(v.x - hubinPier.x, v.z - hubinPier.z);
      if (distToPier <= 55) {
        exitX = hubinPier.x;
        exitZ = hubinPier.z;
      } else {
        const drySpot = this.findNearestDryShore(v.x, v.z);
        exitX = drySpot.x;
        exitZ = drySpot.z;
      }
      const resolved = world.resolveCircleCollision(exitX, exitZ, PLAYER_RADIUS);
      exitX = resolved.x;
      exitZ = resolved.z;
    } else {
      // Try left door, right door, rear, then front of vehicle
      const sideOffset = v.spec.width * 0.5 + 1.15;
      const longitudinalOffset = v.spec.length * 0.5 + 1.25;
      const fwdX = Math.sin(v.yaw);
      const fwdZ = Math.cos(v.yaw);
      const leftX = Math.cos(v.yaw);
      const leftZ = -Math.sin(v.yaw);

      const candidates: Array<{ x: number; z: number }> = [
        { x: v.x + leftX * sideOffset, z: v.z + leftZ * sideOffset },
        { x: v.x - leftX * sideOffset, z: v.z - leftZ * sideOffset },
        { x: v.x - fwdX * longitudinalOffset, z: v.z - fwdZ * longitudinalOffset },
        { x: v.x + fwdX * longitudinalOffset, z: v.z + fwdZ * longitudinalOffset },
        { x: v.x + leftX * (sideOffset + 1.4), z: v.z + leftZ * (sideOffset + 1.4) },
      ];

      let placed = false;
      for (const c of candidates) {
        if (isWaterAt(c.x, c.z)) continue;
        const res = world.resolveCircleCollision(c.x, c.z, PLAYER_RADIUS);
        if (!res.hit && !isWaterAt(res.x, res.z)) {
          exitX = res.x;
          exitZ = res.z;
          placed = true;
          break;
        }
      }

      if (!placed) {
        const fallback = world.resolveCircleCollision(
          v.x + leftX * sideOffset,
          v.z + leftZ * sideOffset,
          PLAYER_RADIUS
        );
        if (!isWaterAt(fallback.x, fallback.z)) {
          exitX = fallback.x;
          exitZ = fallback.z;
        } else {
          const dry = this.findNearestDryShore(v.x, v.z);
          exitX = dry.x;
          exitZ = dry.z;
        }
      }
    }

    this.x = Math.max(-WORLD_HALF_SIZE + 8, Math.min(WORLD_HALF_SIZE - 8, exitX));
    this.z = Math.max(-WORLD_HALF_SIZE + 8, Math.min(WORLD_HALF_SIZE - 8, exitZ));
    this.y = getTerrainHeightAt(this.x, this.z);
    this.vy = 0;
    this.vx = 0;
    this.vz = 0;
    this.isGrounded = true;
    this.yaw = v.yaw;
    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.y = this.yaw;
  }

  triggerEmp(particles: ParticleSystem, vehicles: Vehicle[]): number {
    if (this.empCooldown > 0) return 0;

    const ox = this.inVehicle ? this.inVehicle.x : this.x;
    const oy = this.inVehicle ? this.inVehicle.y : this.y;
    const oz = this.inVehicle ? this.inVehicle.z : this.z;

    particles.emitEmpWave(ox, oy + 0.9, oz);
    this.empCooldown = EMP_COOLDOWN_SECONDS;
    this.empAnimTimer = 0.55;

    let stunned = 0;
    for (const v of vehicles) {
      if (v.isPlayerControlled || v === this.inVehicle) continue;
      const dist = Math.hypot(v.x - ox, v.z - oz);
      if (dist <= EMP_RADIUS) {
        v.empStunTimer = Math.max(v.empStunTimer, EMP_STUN_DURATION);
        stunned++;
      }
    }
    return stunned;
  }

  update(dt: number, input: PlayerInput, world: PlayerWorldCollider): void {
    const step = Math.min(dt, 0.05);
    if (step <= 0) return;

    // Cooldown & wrist indicator glow
    if (this.empCooldown > 0) {
      this.empCooldown = Math.max(0, this.empCooldown - step);
    }
    if (this.empAnimTimer > 0) {
      this.empAnimTimer = Math.max(0, this.empAnimTimer - step);
    }
    if (this.empCooldown <= 0) {
      this.empBandMat.color.setHex(0x1ee3cf);
      this.empBandMat.emissive.setHex(0x1ee3cf);
      this.empBandMat.emissiveIntensity = 1.35;
    } else {
      const charge = 1 - this.empCooldown / EMP_COOLDOWN_SECONDS;
      this.empBandMat.color.setHex(0x3a6f78);
      this.empBandMat.emissive.setHex(0x147b74);
      this.empBandMat.emissiveIntensity = 0.15 + charge * 0.5;
    }

    // While driving, mirror vehicle transform and recover stamina
    if (this.inVehicle) {
      this.x = this.inVehicle.x;
      this.y = this.inVehicle.y;
      this.z = this.inVehicle.z;
      this.yaw = this.inVehicle.yaw;
      this.vy = 0;
      this.vx = 0;
      this.vz = 0;
      this.isGrounded = true;
      this.stamina = Math.min(100, this.stamina + 22 * step);
      if (this.stamina > 25) this.sprintExhausted = false;
      this.mesh.position.set(this.x, this.y, this.z);
      this.mesh.rotation.y = this.yaw;
      return;
    }

    // Camera-relative planar movement vector
    // Forward = (+sin(cameraYaw), +cos(cameraYaw)), Right = (-cos(cameraYaw), +sin(cameraYaw))
    const fwdX = Math.sin(input.cameraYaw);
    const fwdZ = Math.cos(input.cameraYaw);
    const rightX = -Math.cos(input.cameraYaw);
    const rightZ = Math.sin(input.cameraYaw);

    let dirX = fwdX * input.moveZ + rightX * input.moveX;
    let dirZ = fwdZ * input.moveZ + rightZ * input.moveX;
    const inputMag = Math.hypot(dirX, dirZ);
    const hasMoveInput = inputMag > 0.05;
    if (hasMoveInput) {
      const scale = Math.min(1, inputMag) / inputMag;
      dirX *= scale;
      dirZ *= scale;
    } else {
      dirX = 0;
      dirZ = 0;
    }

    // Sprint & stamina management
    if (this.stamina <= 1) {
      this.sprintExhausted = true;
    } else if (this.stamina >= 22) {
      this.sprintExhausted = false;
    }

    const isSprinting = input.sprint && hasMoveInput && !this.sprintExhausted;
    if (isSprinting) {
      this.stamina = Math.max(0, this.stamina - 24 * step);
    } else {
      const regenRate = hasMoveInput ? 16 : 25;
      this.stamina = Math.min(100, this.stamina + regenRate * step);
    }

    const targetSpeed = isSprinting ? SPRINT_SPEED : WALK_SPEED;
    const targetVx = dirX * targetSpeed;
    const targetVz = dirZ * targetSpeed;

    const accelRate = hasMoveInput ? 34 : 26;
    const blend = Math.min(1, accelRate * step);
    this.vx += (targetVx - this.vx) * blend;
    this.vz += (targetVz - this.vz) * blend;

    if (!hasMoveInput && Math.hypot(this.vx, this.vz) < 0.08) {
      this.vx = 0;
      this.vz = 0;
    }

    // Integrate planar movement while blocking entry into deep water
    const limit = WORLD_HALF_SIZE - 8;
    const rawNextX = Math.max(-limit, Math.min(limit, this.x + this.vx * step));
    const rawNextZ = Math.max(-limit, Math.min(limit, this.z + this.vz * step));

    let candX = rawNextX;
    let candZ = rawNextZ;
    if (isWaterAt(candX, candZ)) {
      // Allow smooth sliding along the shoreline
      if (!isWaterAt(rawNextX, this.z)) {
        candX = rawNextX;
        candZ = this.z;
        this.vz = 0;
      } else if (!isWaterAt(this.x, rawNextZ)) {
        candX = this.x;
        candZ = rawNextZ;
        this.vx = 0;
      } else {
        candX = this.x;
        candZ = this.z;
        this.vx = 0;
        this.vz = 0;
      }
    }

    const col = world.resolveCircleCollision(candX, candZ, PLAYER_RADIUS);
    if (!isWaterAt(col.x, col.z)) {
      this.x = Math.max(-limit, Math.min(limit, col.x));
      this.z = Math.max(-limit, Math.min(limit, col.z));
    } else if (!isWaterAt(candX, candZ)) {
      this.x = candX;
      this.z = candZ;
    }

    // Vertical physics: jump & terrain height following
    const groundY = getTerrainHeightAt(this.x, this.z);
    if (input.jump && this.isGrounded) {
      this.vy = JUMP_VELOCITY;
      this.isGrounded = false;
    }

    if (!this.isGrounded) {
      this.vy -= GRAVITY * step;
      this.y += this.vy * step;
      if (this.y <= groundY) {
        this.y = groundY;
        this.vy = 0;
        this.isGrounded = true;
      }
    } else {
      // Smoothly hug slopes, bridges, and ramps without bouncing
      const heightDiff = groundY - this.y;
      if (heightDiff < -0.55) {
        // Stepped off a high ledge / ramp lip
        this.isGrounded = false;
        this.vy = 0;
      } else {
        this.y = groundY;
        this.vy = 0;
      }
    }

    // Smoothly turn character toward travel direction
    const horizSpeed = Math.hypot(this.vx, this.vz);
    if (horizSpeed > 0.35) {
      const desiredYaw = Math.atan2(this.vx, this.vz);
      const diff = wrapAngle(desiredYaw - this.yaw);
      this.yaw = wrapAngle(this.yaw + diff * Math.min(1, 13 * step));
    }

    // Procedural articulated character animation
    this.animateLimbs(step, horizSpeed, isSprinting);

    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.y = this.yaw;
  }

  private animateLimbs(dt: number, horizSpeed: number, isSprinting: boolean): void {
    const moveFactor = Math.min(1, horizSpeed / WALK_SPEED);
    const sprintBoost = isSprinting ? 1.38 : 1.0;

    if (horizSpeed > 0.25 && this.isGrounded) {
      this.walkPhase += dt * (7.2 + horizSpeed * 0.72);
    }

    const damp = Math.min(1, dt * 14);
    if (!this.isGrounded) {
      // Dynamic mid-air jump posture
      this.leftLegPivot.rotation.x += (0.45 - this.leftLegPivot.rotation.x) * damp;
      this.rightLegPivot.rotation.x += (-0.38 - this.rightLegPivot.rotation.x) * damp;
      this.leftArmPivot.rotation.x += (-0.65 - this.leftArmPivot.rotation.x) * damp;
      this.rightArmPivot.rotation.x += (0.35 - this.rightArmPivot.rotation.x) * damp;
      this.bodyRig.position.y += (0.04 - this.bodyRig.position.y) * damp;
      this.torsoGroup.rotation.x += (0.12 - this.torsoGroup.rotation.x) * damp;
    } else if (horizSpeed > 0.25) {
      const swing = Math.sin(this.walkPhase);
      const legAmp = (0.62 * moveFactor) * sprintBoost;
      const armAmp = (0.56 * moveFactor) * sprintBoost;
      const bob = Math.abs(Math.sin(this.walkPhase)) * (isSprinting ? 0.075 : 0.042);

      this.leftLegPivot.rotation.x = swing * legAmp;
      this.rightLegPivot.rotation.x = -swing * legAmp;
      this.leftArmPivot.rotation.x = -swing * armAmp;
      this.rightArmPivot.rotation.x = swing * armAmp;
      this.leftArmPivot.rotation.z = 0.06;
      this.rightArmPivot.rotation.z = -0.06;

      this.bodyRig.position.y += (bob - this.bodyRig.position.y) * Math.min(1, dt * 18);
      const lean = isSprinting ? 0.16 : 0.06 * moveFactor;
      this.torsoGroup.rotation.x += (lean - this.torsoGroup.rotation.x) * damp;
      this.headGroup.rotation.x += (-lean * 0.5 - this.headGroup.rotation.x) * damp;
    } else {
      // Subtle cool breathing idle pose
      this.walkPhase += dt * 2.1;
      const breath = Math.sin(this.walkPhase) * 0.014;
      this.leftLegPivot.rotation.x += (0 - this.leftLegPivot.rotation.x) * damp;
      this.rightLegPivot.rotation.x += (0 - this.rightLegPivot.rotation.x) * damp;
      this.leftArmPivot.rotation.x += (0 - this.leftArmPivot.rotation.x) * damp;
      this.rightArmPivot.rotation.x += (0 - this.rightArmPivot.rotation.x) * damp;
      this.leftArmPivot.rotation.z += (0.05 - this.leftArmPivot.rotation.z) * damp;
      this.rightArmPivot.rotation.z += (-0.05 - this.rightArmPivot.rotation.z) * damp;
      this.bodyRig.position.y += (breath - this.bodyRig.position.y) * damp;
      this.torsoGroup.rotation.x += (0 - this.torsoGroup.rotation.x) * damp;
      this.headGroup.rotation.x += (0 - this.headGroup.rotation.x) * damp;
    }

    // EMP pulse raise-wrist override
    if (this.empAnimTimer > 0) {
      this.leftArmPivot.rotation.x = -1.35;
      this.leftArmPivot.rotation.z = 0.35;
    }
  }

  private findNearestDryShore(fromX: number, fromZ: number): { x: number; z: number } {
    // 1. Radial search outward for closest valid dry land
    for (let radius = 4; radius <= 96; radius += 4) {
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2;
        const cx = fromX + Math.cos(angle) * radius;
        const cz = fromZ + Math.sin(angle) * radius;
        if (Math.abs(cx) > WORLD_HALF_SIZE - 12 || Math.abs(cz) > WORLD_HALF_SIZE - 12) {
          continue;
        }
        if (!isWaterAt(cx, cz)) {
          return { x: cx, z: cz };
        }
      }
    }

    // 2. Fallback to nearest known Hangzhou shore landmark
    let best = SHORE_LANDINGS[0];
    let bestDist = Infinity;
    for (const s of SHORE_LANDINGS) {
      const d = Math.hypot(s.x - fromX, s.z - fromZ);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }
}

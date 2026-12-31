import * as THREE from 'three';
import type { ParticleSystem } from '../engine/ParticleSystem';
import type { RampDef, VehicleSpec, VehicleType } from '../types';
import {
  getTerrainHeightAt,
  isWaterAt,
  STUNT_RAMPS,
  VEHICLE_SPECS,
  WATER_LEVEL,
  WORLD_HALF_SIZE,
} from '../world/hangzhouData';
import { buildVehicleMesh, type BuiltVehicleMesh } from './VehicleFactory';

export interface VehicleInput {
  /** Forward throttle in [0, 1] (negative values also accepted as reverse/brake). */
  throttle: number;
  /** Brake / reverse input in [0, 1]. */
  brake: number;
  /** Steering input in [-1, 1]: +1 turns left (+yaw), -1 turns right (-yaw). */
  steer: number;
  /** Handbrake / drift trigger (Space). */
  handbrake: boolean;
  /** Nitro boost trigger (Shift). */
  nitro: boolean;
}

export interface VehicleUpdateEvents {
  collisionSpeed: number;
  driftedMeters: number;
  landedStuntId: string | null;
  landedAirDistance: number;
}

export interface WorldCollisionQuery {
  resolveCircleCollision: (
    x: number,
    z: number,
    r: number,
  ) => { x: number; z: number; hit: boolean; normalX: number; normalZ: number };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function finiteOr(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

/**
 * Checks if world coordinate (x, z) is on top of one of Hangzhou's stunt ramps.
 */
function findRampAt(x: number, z: number): RampDef | null {
  for (let i = 0; i < STUNT_RAMPS.length; i++) {
    const r = STUNT_RAMPS[i];
    const dx = x - r.x;
    const dz = z - r.z;
    const cos = Math.cos(r.rotationY);
    const sin = Math.sin(r.rotationY);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    if (Math.abs(localX) <= r.width * 0.56 && Math.abs(localZ) <= r.length * 0.54) {
      return r;
    }
  }
  return null;
}

/**
 * Finds the nearest stunt ramp within maxDist meters of (x, z).
 */
function findNearestRampId(x: number, z: number, maxDist: number): string | null {
  let bestId: string | null = null;
  let bestDistSq = maxDist * maxDist;
  for (let i = 0; i < STUNT_RAMPS.length; i++) {
    const r = STUNT_RAMPS[i];
    const dx = x - r.x;
    const dz = z - r.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestId = r.id;
    }
  }
  return bestId;
}

/**
 * Computes a unit normal pointing toward `wantWater` (false = toward dry land, true = toward water)
 * by sampling 8 compass points around (x, z).
 */
function estimateShoreNormal(
  x: number,
  z: number,
  wantWater: boolean,
  radius: number,
): { nx: number; nz: number } {
  let sumX = 0;
  let sumZ = 0;
  const steps = 8;
  for (let i = 0; i < steps; i++) {
    const ang = (i / steps) * Math.PI * 2;
    const sx = Math.cos(ang);
    const sz = Math.sin(ang);
    if (isWaterAt(x + sx * radius, z + sz * radius) === wantWater) {
      sumX += sx;
      sumZ += sz;
    }
  }
  const len = Math.hypot(sumX, sumZ);
  if (len > 0.001) {
    return { nx: sumX / len, nz: sumZ / len };
  }
  return { nx: 0, nz: 0 };
}

/**
 * Finds a nearby valid point (dry land for cars, water for boats) if an entity gets displaced.
 */
function findNearestSafePoint(
  x: number,
  z: number,
  wantWater: boolean,
): { x: number; z: number } | null {
  const radii = [3.5, 7, 12, 18, 26, 36];
  for (let ri = 0; ri < radii.length; ri++) {
    const rad = radii[ri];
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const tx = x + Math.cos(ang) * rad;
      const tz = z + Math.sin(ang) * rad;
      if (isWaterAt(tx, tz) === wantWater) {
        return { x: tx, z: tz };
      }
    }
  }
  return null;
}

export class Vehicle {
  public id: string;
  public spec: VehicleSpec;
  public mesh: THREE.Group;
  public built: BuiltVehicleMesh;

  public x: number;
  public y: number;
  public z: number;
  public vx = 0;
  public vy = 0;
  public vz = 0;
  /** Radians, 0 = facing +Z, forward vector = (Math.sin(yaw), Math.cos(yaw)). */
  public yaw: number;
  /** Signed forward speed in m/s. */
  public speed = 0;

  public nitro = 100;
  public maxNitro = 100;
  public health = 100;
  public maxHealth = 100;

  public isDrifting = false;
  public isAirborne = false;
  public sirenActive = false;
  public empStunTimer = 0;
  public isPlayerControlled = false;
  public isPatrol: boolean;
  public isRacer = false;

  // Internal suspension, jump, and frame-rate-independent particle timers
  private readonly chassisNode: THREE.Object3D;
  private readonly propellerNode: THREE.Object3D | null;
  private readonly collisionRadius: number;
  private readonly wheelRadius: number;

  private visualPitch = 0;
  private visualRoll = 0;
  private visualSteer = 0;
  private prevForwardSpeed = 0;
  private prevGroundY = 0;
  private groundClimbVy = 0;

  private airTime = 0;
  private takeoffX = 0;
  private takeoffZ = 0;
  private takeoffRampId: string | null = null;
  private activeRampId: string | null = null;
  private rampGraceTimer = 0;

  private smokeTimer = 0;
  private nitroTimer = 0;
  private wakeTimer = 0;
  private empSparkTimer = 0;

  constructor(
    id: string,
    type: VehicleType,
    x: number,
    z: number,
    yaw: number,
    scene: THREE.Scene,
    colorOverride?: number,
  ) {
    this.id = id;
    this.spec = VEHICLE_SPECS[type];
    this.isPatrol = type === 'patrol';

    this.x = finiteOr(x, 0);
    this.z = finiteOr(z, 0);
    this.yaw = finiteOr(yaw, 0);
    this.y = this.spec.isBoat ? WATER_LEVEL + 0.15 : getTerrainHeightAt(this.x, this.z);
    this.prevGroundY = this.y;

    this.built = buildVehicleMesh(this.spec, colorOverride);
    this.mesh = this.built.group;
    this.chassisNode = this.mesh.getObjectByName('chassis') ?? this.mesh;
    this.propellerNode = this.mesh.getObjectByName('propeller') ?? null;

    this.collisionRadius = clamp(
      Math.max(this.spec.width, this.spec.length) * 0.34,
      0.65,
      1.95,
    );
    this.wheelRadius =
      type === 'escooter' ? 0.25 : type === 'suv' ? 0.43 : 0.35;

    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.set(0, this.yaw, 0);
    scene.add(this.mesh);
  }

  public setPaintColor(hex: number): void {
    for (let i = 0; i < this.built.bodyMaterials.length; i++) {
      this.built.bodyMaterials[i].color.setHex(hex);
    }
  }

  public repair(): void {
    this.health = this.maxHealth;
    this.empStunTimer = 0;
  }

  public getForwardDir(): { x: number; z: number } {
    return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) };
  }

  public getSpeedKmh(): number {
    const spd = Math.hypot(this.vx, this.vz);
    return Number.isFinite(spd) ? spd * 3.6 : 0;
  }

  public update(
    dt: number,
    elapsed: number,
    input: VehicleInput,
    world: WorldCollisionQuery,
    particles: ParticleSystem,
    nightFactor: number,
    nitroMult = 1.0,
  ): VehicleUpdateEvents {
    const events: VehicleUpdateEvents = {
      collisionSpeed: 0,
      driftedMeters: 0,
      landedStuntId: null,
      landedAirDistance: 0,
    };

    const safeDt = clamp(finiteOr(dt, 0.016), 0.0001, 0.05);
    const safeElapsed = finiteOr(elapsed, 0);
    const safeNight = clamp(finiteOr(nightFactor, 0), 0, 1);
    const safeNitroMult = clamp(finiteOr(nitroMult, 1.0), 0.5, 3.0);

    // Sanitize driver input
    const stunned = this.empStunTimer > 0;
    let throttle = stunned ? 0 : clamp(finiteOr(input.throttle, 0), -1, 1);
    let brake = stunned ? 0 : clamp(finiteOr(input.brake, 0), 0, 1);
    const steer = stunned ? 0 : clamp(finiteOr(input.steer, 0), -1, 1);
    const handbrake = !stunned && Boolean(input.handbrake);
    const wantsNitro = !stunned && Boolean(input.nitro);

    // Support negative throttle as brake/reverse seamlessly
    if (throttle < 0) {
      brake = Math.max(brake, -throttle);
      throttle = 0;
    }

    if (stunned) {
      this.empStunTimer = Math.max(0, this.empStunTimer - safeDt);
      this.empSparkTimer += safeDt;
      if (this.empSparkTimer >= 0.09) {
        this.empSparkTimer = 0;
        particles.emitSparks(this.x, this.y + 0.85, this.z, 3);
      }
    }

    if (this.spec.isBoat) {
      this.updateBoatPhysics(
        safeDt,
        safeElapsed,
        throttle,
        brake,
        steer,
        wantsNitro,
        safeNitroMult,
        stunned,
        world,
        particles,
        events,
      );
    } else {
      this.updateLandPhysics(
        safeDt,
        throttle,
        brake,
        steer,
        handbrake,
        wantsNitro,
        safeNitroMult,
        stunned,
        world,
        particles,
        events,
      );
    }

    // NaN firewall — guarantee vehicle state is always valid
    this.x = finiteOr(this.x, 0);
    this.y = finiteOr(this.y, this.spec.isBoat ? WATER_LEVEL + 0.15 : 0);
    this.z = finiteOr(this.z, 0);
    this.vx = finiteOr(this.vx, 0);
    this.vy = finiteOr(this.vy, 0);
    this.vz = finiteOr(this.vz, 0);
    this.yaw = finiteOr(this.yaw, 0);
    this.speed = finiteOr(this.speed, 0);

    // Update visuals (transform, suspension tilt, wheels, headlights, brake lights, siren)
    const isBrakingVisual =
      brake > 0.1 || handbrake || (this.speed < -0.5 && brake > 0.05);
    const nitroVisActive =
      wantsNitro && this.nitro > 0.5 && throttle > 0.05 && !stunned;

    this.updateVisuals(
      safeDt,
      safeElapsed,
      steer,
      isBrakingVisual,
      nitroVisActive,
      safeNight,
    );

    return events;
  }

  private updateLandPhysics(
    dt: number,
    throttle: number,
    brake: number,
    steer: number,
    handbrake: boolean,
    wantsNitro: boolean,
    nitroMult: number,
    stunned: boolean,
    world: WorldCollisionQuery,
    particles: ParticleSystem,
    events: VehicleUpdateEvents,
  ): void {
    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const leftX = Math.cos(this.yaw);
    const leftZ = -Math.sin(this.yaw);

    let forwardVel = this.vx * fwdX + this.vz * fwdZ;
    let lateralVel = this.vx * leftX + this.vz * leftZ;

    // Nitro boost (+35% top speed, exhaust flames)
    const nitroActive =
      !stunned && wantsNitro && this.nitro > 0.5 && throttle > 0.05;
    if (nitroActive) {
      const drainRate = 22.0 / Math.max(0.6, nitroMult);
      this.nitro = Math.max(0, this.nitro - drainRate * dt);
    } else {
      this.nitro = Math.min(this.maxNitro, this.nitro + 3.0 * dt);
    }

    const boostTopMult = nitroActive ? 1.35 * (1 + (nitroMult - 1) * 0.25) : 1.0;
    const maxFwdSpeed = this.spec.maxSpeed * boostTopMult;
    const maxRevSpeed = this.spec.maxSpeed * 0.36;

    if (stunned) {
      const stunDrag = Math.exp(-3.4 * dt);
      forwardVel *= stunDrag;
      lateralVel *= stunDrag;
      this.isDrifting = false;
    } else if (!this.isAirborne) {
      // Longitudinal acceleration, braking & reverse
      if (throttle > 0.01) {
        if (forwardVel < -0.35) {
          // Crisp braking out of reverse
          forwardVel = Math.min(0, forwardVel + this.spec.brake * 1.18 * throttle * dt);
        } else {
          // Punchy acceleration with smooth taper near top speed
          const ratio = clamp(forwardVel / Math.max(1, maxFwdSpeed), 0, 1);
          const curve = 1.0 - ratio * ratio * 0.38;
          const accelPower = this.spec.accel * (nitroActive ? 1.55 : 1.0) * curve;
          forwardVel += accelPower * throttle * dt;
        }
      }

      if (brake > 0.01) {
        if (forwardVel > 0.25) {
          forwardVel = Math.max(0, forwardVel - this.spec.brake * brake * dt);
        } else {
          forwardVel -= this.spec.accel * 0.65 * brake * dt;
        }
      }

      if (handbrake) {
        forwardVel *= Math.exp(-1.35 * dt);
      }

      // Natural coasting drag + smooth rolling resistance to a clean stop
      if (throttle <= 0.01 && brake <= 0.01) {
        forwardVel *= Math.exp(-1.15 * dt);
        const rollDecel = 1.35 * dt;
        if (Math.abs(forwardVel) <= rollDecel) {
          forwardVel = 0;
        } else {
          forwardVel -= Math.sign(forwardVel) * rollDecel;
        }
        if (Math.abs(forwardVel) < 0.08 && Math.abs(lateralVel) < 0.08) {
          forwardVel = 0;
          lateralVel = 0;
        }
      }

      // Soft top-speed cap (gradually bleeds excess speed after nitro ends)
      if (forwardVel > maxFwdSpeed) {
        forwardVel = maxFwdSpeed + (forwardVel - maxFwdSpeed) * Math.exp(-3.2 * dt);
      } else if (forwardVel < -maxRevSpeed) {
        forwardVel = -maxRevSpeed;
      }
    } else {
      // Gentle air drag while airborne
      forwardVel *= Math.exp(-0.18 * dt);
      lateralVel *= Math.exp(-0.18 * dt);
    }

    // Steering response with crisp low-speed turn authority (without spinning in place at 0 speed)
    const speedMag = Math.abs(forwardVel);
    const rollingNorm = clamp((speedMag - 0.12) / 2.2, 0, 1);
    const lowSpeedFactor = rollingNorm > 0 ? 0.28 + 0.72 * Math.sqrt(rollingNorm) : 0;
    const highSpeedDamp = 1 / (1 + speedMag * 0.011);
    const dirSign = forwardVel < -0.15 ? -1 : 1;
    const handbrakeTurnBoost = handbrake && speedMag > 6 ? 1.28 : 1.0;
    const airSteerFactor = this.isAirborne ? 0.14 : 1.0;

    const yawDelta =
      steer *
      this.spec.turnSpeed *
      lowSpeedFactor *
      highSpeedDamp *
      handbrakeTurnBoost *
      dirSign *
      airSteerFactor *
      dt;
    this.yaw += yawDelta;

    // Recompute basis after yaw update for crisp arcade-sim slip feel
    const nFwdX = Math.sin(this.yaw);
    const nFwdZ = Math.cos(this.yaw);
    const nLeftX = Math.cos(this.yaw);
    const nLeftZ = -Math.sin(this.yaw);

    // Lateral velocity decomposition & buttery drift physics
    if (!this.isAirborne) {
      // Re-project world velocity into new heading so yaw change naturally induces slip!
      const worldVx = fwdX * forwardVel + leftX * lateralVel;
      const worldVz = fwdZ * forwardVel + leftZ * lateralVel;
      forwardVel = worldVx * nFwdX + worldVz * nFwdZ;
      lateralVel = worldVx * nLeftX + worldVz * nLeftZ;

      const baseGrip = 8.2 + (1 - this.spec.driftFactor) * 28.0;
      let lateralGrip = baseGrip;
      if (handbrake) {
        // Low lateral friction = controllable sweeping GTA drift
        lateralGrip = 1.85 + (1 - this.spec.driftFactor) * 7.5;
      } else if (Math.abs(steer) > 0.65 && speedMag > this.spec.maxSpeed * 0.56) {
        // Subtle power-oversteer at high speed
        lateralGrip = baseGrip * 0.56;
      }

      lateralVel *= Math.exp(-lateralGrip * dt);

      // Drift detection, nitro refill, and tire smoke
      this.isDrifting =
        !stunned &&
        speedMag > 7.0 &&
        (Math.abs(lateralVel) > 3.0 ||
          (handbrake && Math.abs(steer) > 0.22 && speedMag > 8.5));

      if (this.isDrifting) {
        const slideStep = Math.hypot(worldVx, worldVz) * dt;
        events.driftedMeters += slideStep;
        this.nitro = Math.min(this.maxNitro, this.nitro + 12.0 * dt);

        this.smokeTimer += dt;
        if (this.smokeTimer >= 0.038) {
          this.smokeTimer = 0;
          const rearOffset = -this.spec.length * 0.34;
          const halfTrack = this.spec.width * 0.42;
          const rx = this.x + nFwdX * rearOffset;
          const rz = this.z + nFwdZ * rearOffset;
          particles.emitDriftSmoke(
            rx + nLeftX * halfTrack,
            this.y,
            rz + nLeftZ * halfTrack,
            this.vx,
            this.vz,
          );
          if (this.spec.type !== 'escooter') {
            particles.emitDriftSmoke(
              rx - nLeftX * halfTrack,
              this.y,
              rz - nLeftZ * halfTrack,
              this.vx,
              this.vz,
            );
          }
        }
      }
    } else {
      this.isDrifting = false;
    }

    // Reconstruct world velocity
    this.vx = nFwdX * forwardVel + nLeftX * lateralVel;
    this.vz = nFwdZ * forwardVel + nLeftZ * lateralVel;
    this.speed = forwardVel;

    // Emit nitro exhaust flames
    if (nitroActive) {
      this.nitroTimer += dt;
      if (this.nitroTimer >= 0.032) {
        this.nitroTimer = 0;
        const rearZ = -this.spec.length * 0.5;
        const exX = this.x + nFwdX * rearZ;
        const exZ = this.z + nFwdZ * rearZ;
        const exY = this.y + 0.32;
        if (this.spec.type === 'weichi_gt' || this.spec.type === 'suv') {
          const offset = 0.46;
          particles.emitNitroFlame(
            exX + nLeftX * offset,
            exY,
            exZ + nLeftZ * offset,
            -nFwdX,
            -nFwdZ,
          );
          particles.emitNitroFlame(
            exX - nLeftX * offset,
            exY,
            exZ - nLeftZ * offset,
            -nFwdX,
            -nFwdZ,
          );
        } else {
          particles.emitNitroFlame(exX, exY, exZ, -nFwdX, -nFwdZ);
        }
      }
    }

    // Candidate horizontal step
    const bound = WORLD_HALF_SIZE - 10;
    let nx = clamp(this.x + this.vx * dt, -bound, bound);
    let nz = clamp(this.z + this.vz * dt, -bound, bound);

    // Bounce cleanly off world edge
    if (nx === -bound || nx === bound) {
      this.vx *= -0.35;
    }
    if (nz === -bound || nz === bound) {
      this.vz *= -0.35;
    }

    // Building & obstacle collisions (smooth wall sliding)
    const col = world.resolveCircleCollision(nx, nz, this.collisionRadius);
    if (col.hit) {
      nx = col.x;
      nz = col.z;
      const intoWall = -(this.vx * col.normalX + this.vz * col.normalZ);
      if (intoWall > 0) {
        events.collisionSpeed = Math.max(events.collisionSpeed, intoWall);
        const restitution = intoWall > 10 ? 0.3 : 0.14;
        this.vx += (1 + restitution) * intoWall * col.normalX;
        this.vz += (1 + restitution) * intoWall * col.normalZ;
        this.vx *= 0.88;
        this.vz *= 0.88;

        if (intoWall > 5.5) {
          particles.emitSparks(
            nx - col.normalX * this.collisionRadius * 0.85,
            this.y + 0.65,
            nz - col.normalZ * this.collisionRadius * 0.85,
            Math.min(18, Math.floor(intoWall * 0.7)),
          );
        }
        if (intoWall > 10) {
          this.health = Math.max(5, this.health - (intoWall - 10) * 1.05);
        }
      }
    }

    // Prevent land vehicles from sinking into deep water (bounce safely back to bank/pier)
    const allowFlyOverWater = this.isAirborne && this.y > 1.25;
    if (!allowFlyOverWater && isWaterAt(nx, nz)) {
      const normal = estimateShoreNormal(nx, nz, false, 2.5);
      if (!isWaterAt(this.x, this.z)) {
        // Stay on dry land, push gently away from water edge
        nx = this.x + normal.nx * 0.35;
        nz = this.z + normal.nz * 0.35;
        const intoWater = -(this.vx * normal.nx + this.vz * normal.nz);
        if (intoWater > 0) {
          events.collisionSpeed = Math.max(events.collisionSpeed, intoWater * 0.7);
          this.vx += 1.45 * intoWater * normal.nx + normal.nx * 2.2;
          this.vz += 1.45 * intoWater * normal.nz + normal.nz * 2.2;
          this.vx *= 0.72;
          this.vz *= 0.72;
        } else {
          this.vx = normal.nx * 3.5;
          this.vz = normal.nz * 3.5;
        }
        particles.emitWaterWake(nx, WATER_LEVEL + 0.25, nz, this.vx, this.vz);
      } else {
        // Emergency rescue if vehicle landed directly inside deep water
        const safe = findNearestSafePoint(nx, nz, false);
        if (safe) {
          nx = safe.x;
          nz = safe.z;
          this.vx *= 0.3;
          this.vz *= 0.3;
          particles.emitWaterWake(nx, WATER_LEVEL + 0.35, nz, 0, 0);
        }
      }
    }

    this.x = nx;
    this.z = nz;
    this.speed = this.vx * nFwdX + this.vz * nFwdZ;

    // Terrain elevation, stunt ramp launches, gravity, and stunt jump landing detection
    const currentRamp = findRampAt(this.x, this.z);
    if (currentRamp) {
      this.activeRampId = currentRamp.id;
      this.rampGraceTimer = 0.38;
    } else if (this.rampGraceTimer > 0) {
      this.rampGraceTimer = Math.max(0, this.rampGraceTimer - dt);
      if (this.rampGraceTimer === 0) {
        this.activeRampId = null;
      }
    }

    const groundY = getTerrainHeightAt(this.x, this.z);

    if (!this.isAirborne) {
      const climbRate = (groundY - this.prevGroundY) / dt;
      if (groundY >= this.y - 0.38) {
        // Smoothly follow roads, hills, bridges, and ramps
        this.y = groundY;
        this.vy = 0;
        const clampedClimb = clamp(climbRate, 0, 18);
        this.groundClimbVy =
          clampedClimb > this.groundClimbVy
            ? clampedClimb
            : this.groundClimbVy * Math.exp(-6 * dt);
      } else {
        // Drove off a ramp lip or steep crest — LAUNCH!
        this.isAirborne = true;
        this.airTime = 0;
        this.takeoffX = this.x;
        this.takeoffZ = this.z;
        this.takeoffRampId =
          this.rampGraceTimer > 0 ? this.activeRampId : findNearestRampId(this.x, this.z, 22);

        const horizSpeed = Math.hypot(this.vx, this.vz);
        if (this.takeoffRampId && horizSpeed > 10) {
          const rampLaunchVy = Math.max(this.groundClimbVy * 1.15, horizSpeed * 0.34);
          this.vy = clamp(rampLaunchVy, 4.8, 18.0);
        } else {
          this.vy = clamp(this.groundClimbVy * 0.85, 0, 11.0);
        }
      }
    } else {
      this.airTime += dt;
      this.vy -= 24.0 * dt;
      this.y += this.vy * dt;

      if (this.y <= groundY) {
        const impactVy = Math.abs(this.vy);
        this.y = groundY;
        this.vy = 0;
        this.isAirborne = false;
        this.groundClimbVy = 0;

        // Suspension dip & sparks on big stunt landing
        this.visualPitch += Math.min(0.18, impactVy * 0.013);
        if (impactVy > 7.5) {
          particles.emitSparks(this.x, this.y + 0.2, this.z, 8);
        }

        // Report stunt jump completion when airborne > 0.65s and distance > 18m near a ramp
        if (this.airTime > 0.65) {
          const airDist = Math.hypot(this.x - this.takeoffX, this.z - this.takeoffZ);
          const stuntId =
            this.takeoffRampId ??
            findNearestRampId(this.takeoffX, this.takeoffZ, 28);
          if (airDist > 18 && stuntId) {
            events.landedStuntId = stuntId;
            events.landedAirDistance = airDist;
          }
        }

        this.airTime = 0;
        this.takeoffRampId = null;
      }
    }

    this.prevGroundY = groundY;
  }

  private updateBoatPhysics(
    dt: number,
    elapsed: number,
    throttle: number,
    brake: number,
    steer: number,
    wantsNitro: boolean,
    nitroMult: number,
    stunned: boolean,
    world: WorldCollisionQuery,
    particles: ParticleSystem,
    events: VehicleUpdateEvents,
  ): void {
    this.isDrifting = false;
    this.isAirborne = false;

    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const leftX = Math.cos(this.yaw);
    const leftZ = -Math.sin(this.yaw);

    let forwardVel = this.vx * fwdX + this.vz * fwdZ;
    let lateralVel = this.vx * leftX + this.vz * leftZ;

    const nitroActive =
      !stunned && wantsNitro && this.nitro > 0.5 && throttle > 0.05;
    if (nitroActive) {
      this.nitro = Math.max(0, this.nitro - (20.0 / Math.max(0.6, nitroMult)) * dt);
    } else {
      this.nitro = Math.min(this.maxNitro, this.nitro + 4.0 * dt);
    }

    const boostTopMult = nitroActive ? 1.35 * (1 + (nitroMult - 1) * 0.25) : 1.0;
    const maxFwdSpeed = this.spec.maxSpeed * boostTopMult;
    const maxRevSpeed = this.spec.maxSpeed * 0.32;

    if (stunned) {
      const drag = Math.exp(-2.8 * dt);
      forwardVel *= drag;
      lateralVel *= drag;
    } else {
      if (throttle > 0.01) {
        forwardVel += this.spec.accel * (nitroActive ? 1.55 : 1.0) * throttle * dt;
      }
      if (brake > 0.01) {
        if (forwardVel > 0.6) {
          forwardVel = Math.max(0, forwardVel - this.spec.brake * brake * dt);
        } else {
          forwardVel -= this.spec.accel * 0.55 * brake * dt;
        }
      }

      // Smooth hydrodynamic drag
      const waterDrag = throttle <= 0.01 && brake <= 0.01 ? 0.95 : 0.22;
      forwardVel *= Math.exp(-waterDrag * dt);

      if (forwardVel > maxFwdSpeed) {
        forwardVel = maxFwdSpeed + (forwardVel - maxFwdSpeed) * Math.exp(-2.8 * dt);
      } else if (forwardVel < -maxRevSpeed) {
        forwardVel = -maxRevSpeed;
      }
    }

    // Boats can maneuver smoothly even at low dock speeds
    const speedMag = Math.abs(forwardVel);
    const turnAuthority = clamp(0.32 + speedMag / 5.0, 0.32, 1.0);
    const dirSign = forwardVel < -0.5 ? -1 : 1;
    this.yaw += steer * this.spec.turnSpeed * turnAuthority * dirSign * dt;

    const nFwdX = Math.sin(this.yaw);
    const nFwdZ = Math.cos(this.yaw);
    const nLeftX = Math.cos(this.yaw);
    const nLeftZ = -Math.sin(this.yaw);

    // Fluid carving turn slip on West Lake water
    const worldVx = fwdX * forwardVel + leftX * lateralVel;
    const worldVz = fwdZ * forwardVel + leftZ * lateralVel;
    forwardVel = worldVx * nFwdX + worldVz * nFwdZ;
    lateralVel = worldVx * nLeftX + worldVz * nLeftZ;
    lateralVel *= Math.exp(-2.8 * dt);

    this.vx = nFwdX * forwardVel + nLeftX * lateralVel;
    this.vz = nFwdZ * forwardVel + nLeftZ * lateralVel;
    this.speed = forwardVel;

    // Candidate water position
    const bound = WORLD_HALF_SIZE - 12;
    let nx = clamp(this.x + this.vx * dt, -bound, bound);
    let nz = clamp(this.z + this.vz * dt, -bound, bound);

    // World object collisions (piers, bridge pilings)
    const col = world.resolveCircleCollision(nx, nz, this.collisionRadius);
    if (col.hit) {
      nx = col.x;
      nz = col.z;
      const intoObj = -(this.vx * col.normalX + this.vz * col.normalZ);
      if (intoObj > 0) {
        events.collisionSpeed = Math.max(events.collisionSpeed, intoObj);
        this.vx += 1.38 * intoObj * col.normalX;
        this.vz += 1.38 * intoObj * col.normalZ;
        this.vx *= 0.78;
        this.vz *= 0.78;
      }
    }

    // Keep boat gliding inside navigable West Lake / Qiantang River water
    if (!isWaterAt(nx, nz)) {
      const normal = estimateShoreNormal(nx, nz, true, 3.0);
      if (isWaterAt(this.x, this.z)) {
        nx = this.x + normal.nx * 0.35;
        nz = this.z + normal.nz * 0.35;
        const intoShore = -(this.vx * normal.nx + this.vz * normal.nz);
        if (intoShore > 0) {
          events.collisionSpeed = Math.max(events.collisionSpeed, intoShore * 0.75);
          this.vx += 1.42 * intoShore * normal.nx + normal.nx * 1.6;
          this.vz += 1.42 * intoShore * normal.nz + normal.nz * 1.6;
          this.vx *= 0.72;
          this.vz *= 0.72;
        } else {
          this.vx = normal.nx * 2.5;
          this.vz = normal.nz * 2.5;
        }
        particles.emitWaterWake(nx, WATER_LEVEL + 0.25, nz, this.vx, this.vz);
      } else {
        const safeWater = findNearestSafePoint(nx, nz, true);
        if (safeWater) {
          nx = safeWater.x;
          nz = safeWater.z;
        }
      }
    }

    this.x = nx;
    this.z = nz;
    this.speed = this.vx * nFwdX + this.vz * nFwdZ;

    // Gentle wave bobbing at WATER_LEVEL + 0.15
    const bob =
      Math.sin(elapsed * 2.5 + this.x * 0.06 + this.z * 0.05) * 0.065 +
      Math.cos(elapsed * 1.7 + this.z * 0.09) * 0.03;
    this.y = WATER_LEVEL + 0.15 + bob;
    this.vy = 0;

    // Emit frothy water wake particles behind stern
    const horizSpeed = Math.hypot(this.vx, this.vz);
    if (horizSpeed > 2.2) {
      this.wakeTimer += dt;
      if (this.wakeTimer >= 0.04) {
        this.wakeTimer = 0;
        const sternX = this.x - nFwdX * (this.spec.length * 0.48);
        const sternZ = this.z - nFwdZ * (this.spec.length * 0.48);
        particles.emitWaterWake(sternX, WATER_LEVEL + 0.18, sternZ, -this.vx * 0.4, -this.vz * 0.4);
      }
    }

    if (nitroActive) {
      this.nitroTimer += dt;
      if (this.nitroTimer >= 0.038) {
        this.nitroTimer = 0;
        const sternX = this.x - nFwdX * (this.spec.length * 0.52);
        const sternZ = this.z - nFwdZ * (this.spec.length * 0.52);
        particles.emitNitroFlame(sternX, this.y + 0.32, sternZ, -nFwdX, -nFwdZ);
      }
    }
  }

  private updateVisuals(
    dt: number,
    elapsed: number,
    steer: number,
    isBraking: boolean,
    nitroActive: boolean,
    nightFactor: number,
  ): void {
    const smooth = 1 - Math.exp(-10 * dt);
    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);

    // Position and yaw of vehicle root
    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.y = this.yaw;

    // Dynamic body pitch & roll suspension tilt
    const accelApprox = clamp((this.speed - this.prevForwardSpeed) / dt, -35, 35);
    this.prevForwardSpeed = this.speed;

    let targetPitch = 0;
    let targetRoll = 0;

    if (this.spec.isBoat) {
      // Bow lifts cleanly onto plane at speed + wave pitch + graceful inward banking into turns
      const planePitch = -clamp(Math.max(0, this.speed) * 0.0042, 0, 0.16);
      const wavePitch = Math.sin(elapsed * 2.2 + this.x * 0.05) * 0.025;
      targetPitch = planePitch + wavePitch;
      // Boat banks inward when turning
      const bankStrength = clamp(Math.abs(this.speed) / 18, 0, 1);
      targetRoll =
        -steer * 0.18 * bankStrength +
        Math.cos(elapsed * 1.9 + this.z * 0.07) * 0.028;
    } else {
      // Terrain slope pitch alignment (hills, Broken Bridge, Stunt Ramps)
      let terrainPitch = 0;
      if (!this.isAirborne) {
        const sampleDist = Math.max(1.0, this.spec.length * 0.32);
        const hFront = getTerrainHeightAt(
          this.x + fwdX * sampleDist,
          this.z + fwdZ * sampleDist,
        );
        const hBack = getTerrainHeightAt(
          this.x - fwdX * sampleDist,
          this.z - fwdZ * sampleDist,
        );
        terrainPitch = -Math.atan2(hFront - hBack, sampleDist * 2);
      } else {
        terrainPitch = clamp(-this.vy * 0.024, -0.34, 0.34);
      }

      // Juicy suspension squat on acceleration, nose dive on braking, roll on hard cornering
      const suspPitch = clamp(-accelApprox * 0.0028, -0.07, 0.08);
      targetPitch = terrainPitch + suspPitch;

      const cornerFactor = clamp(Math.abs(this.speed) / 22, 0, 1);
      const rollSign = this.spec.type === 'escooter' ? -1 : 1; // Moped leans into turns, cars roll outward
      const rollScale = this.spec.type === 'escooter' ? 0.28 : 0.085;
      targetRoll =
        steer * rollScale * cornerFactor * rollSign +
        (this.isDrifting ? steer * 0.04 * rollSign : 0);
    }

    this.visualPitch += (targetPitch - this.visualPitch) * smooth;
    this.visualRoll += (targetRoll - this.visualRoll) * smooth;
    this.visualSteer += (steer - this.visualSteer) * (1 - Math.exp(-14 * dt));

    this.chassisNode.rotation.x = this.visualPitch;
    this.chassisNode.rotation.z = this.visualRoll;

    // Spin wheels & steer front wheels (or boat outboard & propeller)
    const wheelSpinDelta = (this.speed * dt) / this.wheelRadius;
    for (let i = 0; i < this.built.wheels.length; i++) {
      this.built.wheels[i].rotation.x += wheelSpinDelta;
    }

    const pivotAngle = this.spec.isBoat
      ? -this.visualSteer * 0.38
      : this.visualSteer * 0.44;
    for (let i = 0; i < this.built.frontWheelPivots.length; i++) {
      this.built.frontWheelPivots[i].rotation.y = pivotAngle;
    }

    if (this.propellerNode) {
      this.propellerNode.rotation.z += (4.0 + Math.abs(this.speed) * 1.4) * dt;
    }

    // Brake lights glow bright crimson when braking/handbraking
    this.built.brakeLightMat.emissiveIntensity = isBraking
      ? 3.4
      : 0.45 + nightFactor * 0.85;

    // Headlights brighten smoothly: invisible at dawn (0.15), subtle (~0.14) at sunset (0.55), sleek (0.32) at full night (1.0)
    this.built.headlightMat.emissiveIntensity = 0.55 + nightFactor * 2.9;
    if (this.built.headlightBeam) {
      const showBeams = nightFactor > 0.2;
      this.built.headlightBeam.visible = showBeams;
      if (showBeams) {
        const nightT = clamp((nightFactor - 0.2) / 0.8, 0, 1);
        const beamOpacity = clamp(nightT * 0.32, 0.0, 0.32);
        this.built.headlightBeam.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            const mat = child.material;
            if (mat instanceof THREE.MeshBasicMaterial) {
              const scale =
                typeof child.userData.opacityScale === 'number'
                  ? child.userData.opacityScale
                  : 1.0;
              mat.opacity = beamOpacity * scale;
            }
          }
        });
      }
    }

    // Neon underglow intensifies at night and pulses during nitro boost
    if (this.built.underglowMat) {
      const nitroPulse = nitroActive ? 0.25 + Math.sin(elapsed * 26) * 0.12 : 0;
      this.built.underglowMat.opacity = clamp(
        0.16 + nightFactor * 0.46 + nitroPulse,
        0.14,
        0.85,
      );
    }

    // Flashing red/blue Hangzhou Patrol Interceptor lightbar when sirenActive
    if (this.built.sirenRedMat && this.built.sirenBlueMat) {
      if (this.sirenActive) {
        const phase = (elapsed * 6.5) % 2;
        const fastBlink = Math.sin(elapsed * 38) > -0.2 ? 1 : 0.25;
        if (phase < 1) {
          this.built.sirenRedMat.emissiveIntensity = 4.8 * fastBlink;
          this.built.sirenBlueMat.emissiveIntensity = 0.18;
        } else {
          this.built.sirenRedMat.emissiveIntensity = 0.18;
          this.built.sirenBlueMat.emissiveIntensity = 4.8 * fastBlink;
        }
      } else {
        this.built.sirenRedMat.emissiveIntensity = 0.25;
        this.built.sirenBlueMat.emissiveIntensity = 0.25;
      }
    }
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.mesh);
    this.mesh.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          for (let i = 0; i < obj.material.length; i++) {
            obj.material[i].dispose();
          }
        } else if (obj.material) {
          obj.material.dispose();
        }
      }
    });
  }
}

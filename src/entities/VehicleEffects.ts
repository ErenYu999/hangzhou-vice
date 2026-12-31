import * as THREE from 'three';
import type { ParticleSystem } from '../engine/ParticleSystem';
import type { SkidMarkManager } from '../engine/SkidMarkManager';
import { getTerrainHeightAt } from '../world/hangzhouData';
import type { Vehicle } from './Vehicle';

interface DarkSmokeSlot {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  startScale: number;
  endScale: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinSpeed: number;
  shade: number;
}

const DARK_SMOKE_POOL_SIZE = 32;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Next-gen GTA6 vehicle visual feedback controller for the player's active vehicle:
 * - Persistent twin rear tire skid marks when drifting or hard-braking on Hangzhou asphalt
 * - Progressive engine hood damage smoke (<50% HP) and dark soot + orange sparks (<25% HP)
 * - High-speed drift tire sparks (>20 m/s), dual exhaust backfire pops, and glowing nitro afterburners
 */
export class VehicleEffectsController {
  private readonly skids: SkidMarkManager;

  // Frame-to-frame vehicle state tracking (zero GC)
  private lastVehicleId: string | null = null;
  private prevSpeed = 0;
  private wasNitro = false;
  private elapsed = 0;

  // Independent frame-rate-safe emission timers
  private skidTimer = 0;
  private damageSmokeTimer = 0;
  private damageSparkTimer = 0;
  private driftSparkTimer = 0;
  private driftBackfireTimer = 0;
  private nitroFlameTimer = 0;
  private nitroSparkTimer = 0;
  private afterburnerFlash = 0;

  // Lazily-attached zero-GC dark engine smoke & twin exhaust afterburner glow visuals
  private attachedScene: THREE.Scene | null = null;
  private darkSmokeMesh: THREE.InstancedMesh | null = null;
  private darkSmokeSlots: DarkSmokeSlot[] = [];
  private darkSmokeCursor = 0;

  private afterburnerGroup: THREE.Group | null = null;
  private leftOuterCone: THREE.Mesh | null = null;
  private leftInnerCone: THREE.Mesh | null = null;
  private rightOuterCone: THREE.Mesh | null = null;
  private rightInnerCone: THREE.Mesh | null = null;
  private outerGlowMat: THREE.MeshBasicMaterial | null = null;
  private innerGlowMat: THREE.MeshBasicMaterial | null = null;

  // Scratch math objects to guarantee zero per-frame allocations
  private readonly scratchMatrix = new THREE.Matrix4();
  private readonly scratchPos = new THREE.Vector3();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchEuler = new THREE.Euler();
  private readonly scratchScale = new THREE.Vector3();
  private readonly scratchColor = new THREE.Color();

  constructor(skids: SkidMarkManager) {
    this.skids = skids;
  }

  /**
   * Updates all active vehicle visual effects for the current frame.
   */
  public update(
    dt: number,
    vehicle: Vehicle | null,
    isNitro: boolean,
    particles: ParticleSystem,
  ): void {
    const safeDt = Number.isFinite(dt) ? clamp(dt, 0.0001, 0.05) : 0.016;
    this.elapsed += safeDt;

    // Always advance any lingering dark engine smoke puffs even after exiting a car
    this.updateDarkSmokePool(safeDt);

    if (!vehicle) {
      this.lastVehicleId = null;
      this.prevSpeed = 0;
      this.wasNitro = false;
      this.afterburnerFlash = 0;
      this.hideAfterburners();
      return;
    }

    // Lazily attach pooled dark-smoke & afterburner visuals to the vehicle's scene
    if (vehicle.mesh.parent instanceof THREE.Scene && this.attachedScene !== vehicle.mesh.parent) {
      this.attachVisualsToScene(vehicle.mesh.parent);
    }

    // Reset per-vehicle delta state cleanly if player entered a different vehicle
    if (this.lastVehicleId !== vehicle.id) {
      this.lastVehicleId = vehicle.id;
      this.prevSpeed = vehicle.speed;
      this.wasNitro = false;
      this.skidTimer = 0;
      this.damageSmokeTimer = 0;
      this.damageSparkTimer = 0;
      this.driftSparkTimer = 0;
      this.driftBackfireTimer = 0;
      this.nitroFlameTimer = 0;
      this.nitroSparkTimer = 0;
      this.afterburnerFlash = 0;
    }

    const fwdX = Math.sin(vehicle.yaw);
    const fwdZ = Math.cos(vehicle.yaw);
    const leftX = Math.cos(vehicle.yaw);
    const leftZ = -Math.sin(vehicle.yaw);

    const speed = Number.isFinite(vehicle.speed) ? vehicle.speed : 0;
    const absSpeed = Math.abs(speed);
    const horizSpeed = Math.hypot(vehicle.vx, vehicle.vz);
    const lateralSpeed = Math.abs(vehicle.vx * leftX + vehicle.vz * leftZ);
    const decel = (this.prevSpeed - speed) / safeDt;
    this.prevSpeed = speed;

    const isLand = !vehicle.spec.isBoat;
    const isScooter = vehicle.spec.type === 'escooter';
    const isGroundedLand = isLand && !vehicle.isAirborne;

    // ------------------------------------------------------------------
    // 1. PERSISTENT 3D TIRE SKID MARKS (drifting or hard-braking on land)
    // ------------------------------------------------------------------
    if (isGroundedLand) {
      const brakeLightsHot = vehicle.built.brakeLightMat.emissiveIntensity > 2.2;
      const isHardBraking =
        absSpeed > 4.5 &&
        (decel > 13.5 || (brakeLightsHot && decel > 7.5));

      if (vehicle.isDrifting || isHardBraking) {
        this.skidTimer += safeDt;
        if (this.skidTimer >= 0.024) {
          this.skidTimer = 0;

          const driftIntensity = vehicle.isDrifting
            ? clamp(0.48 + lateralSpeed * 0.045 + absSpeed * 0.012, 0.48, 1.0)
            : 0;
          const brakeIntensity = isHardBraking
            ? clamp((decel - 6.5) / 22.0, 0.36, 0.92)
            : 0;
          const intensity = Math.max(driftIntensity, brakeIntensity);

          const trackHalfWidth = isScooter ? 0 : vehicle.spec.width * 0.42;
          const rearOffset = vehicle.spec.length * (isScooter ? 0.36 : 0.34);

          this.skids.addTirePair(
            vehicle.x,
            vehicle.y,
            vehicle.z,
            vehicle.yaw,
            trackHalfWidth,
            rearOffset,
            intensity,
          );
        }
      } else {
        this.skidTimer = 0.024; // Ready immediately on the next drift/brake frame
      }
    } else {
      this.skidTimer = 0;
    }

    // ------------------------------------------------------------------
    // 2. REAL-TIME ENGINE DAMAGE SMOKE & SPARKS (<50% smoke, <25% dark + sparks)
    // ------------------------------------------------------------------
    const healthRatio =
      vehicle.maxHealth > 0 ? clamp(vehicle.health / vehicle.maxHealth, 0, 1) : 1;

    if (healthRatio < 0.5) {
      const hoodForward = vehicle.spec.isBoat
        ? -vehicle.spec.length * 0.38
        : isScooter
          ? -0.22
          : vehicle.spec.length * 0.3;
      const hoodHeight = vehicle.spec.isBoat
        ? 0.72
        : isScooter
          ? 0.46
          : vehicle.spec.height * 0.62;

      const hoodX = vehicle.x + fwdX * hoodForward;
      const hoodY = vehicle.y + hoodHeight;
      const hoodZ = vehicle.z + fwdZ * hoodForward;

      const isCritical = healthRatio < 0.25;
      const severity = clamp((0.5 - healthRatio) / 0.5, 0, 1);
      const smokeInterval = isCritical
        ? 0.052 + (healthRatio / 0.25) * 0.032
        : 0.095 + ((healthRatio - 0.25) / 0.25) * 0.095;

      this.damageSmokeTimer += safeDt;
      if (this.damageSmokeTimer >= smokeInterval) {
        this.damageSmokeTimer = 0;

        if (isCritical) {
          // Thick dark soot plumes rising off the damaged hood
          this.emitDarkSmokePuff(
            hoodX,
            hoodY,
            hoodZ,
            vehicle.vx * 0.28,
            vehicle.vz * 0.28,
            0.12 + Math.random() * 0.1,
            1.15 + severity * 0.45,
          );
          this.emitDarkSmokePuff(
            hoodX + (Math.random() - 0.5) * 0.42,
            hoodY + 0.08,
            hoodZ + (Math.random() - 0.5) * 0.42,
            vehicle.vx * 0.22,
            vehicle.vz * 0.22,
            0.08 + Math.random() * 0.08,
            1.35 + severity * 0.45,
          );
          // Mix rising gray steam via shared ParticleSystem as well
          particles.emitDriftSmoke(
            hoodX,
            hoodY + 0.1,
            hoodZ,
            vehicle.vx * 0.35,
            vehicle.vz * 0.35,
          );
        } else {
          // Light-to-mid radiator steam & hood smoke puffs between 25% and 50% HP
          particles.emitDriftSmoke(
            hoodX,
            hoodY,
            hoodZ,
            vehicle.vx * 0.35,
            vehicle.vz * 0.35,
          );
          if (healthRatio < 0.38) {
            this.emitDarkSmokePuff(
              hoodX,
              hoodY + 0.05,
              hoodZ,
              vehicle.vx * 0.25,
              vehicle.vz * 0.25,
              0.38 + Math.random() * 0.14,
              0.9,
            );
          }
        }
      }

      if (isCritical) {
        const sparkInterval = 0.11 + (healthRatio / 0.25) * 0.11;
        this.damageSparkTimer += safeDt;
        if (this.damageSparkTimer >= sparkInterval) {
          this.damageSparkTimer = 0;
          const sparkCount = 3 + Math.floor((0.25 - healthRatio) * 20);
          particles.emitSparks(
            hoodX + (Math.random() - 0.5) * 0.45,
            hoodY + 0.14,
            hoodZ + (Math.random() - 0.5) * 0.45,
            sparkCount,
          );
        }
      } else {
        this.damageSparkTimer = 0;
      }
    } else {
      this.damageSmokeTimer = 0;
      this.damageSparkTimer = 0;
    }

    // ------------------------------------------------------------------
    // 3. DRIFT TIRE SPARKS, DUAL EXHAUST BACKFIRE & NITRO AFTERBURNER GLOW
    // ------------------------------------------------------------------
    const exhaustRear = -vehicle.spec.length * 0.505;
    const exCenterX = vehicle.x + fwdX * exhaustRear;
    const exCenterZ = vehicle.z + fwdZ * exhaustRear;
    const exY = vehicle.y + (isScooter ? 0.3 : 0.34);
    const exHalfWidth = isScooter ? 0 : vehicle.spec.width * 0.24;

    const exLX = exCenterX + leftX * exHalfWidth;
    const exLZ = exCenterZ + leftZ * exHalfWidth;
    const exRX = exCenterX - leftX * exHalfWidth;
    const exRZ = exCenterZ - leftZ * exHalfWidth;

    const nitroFiring = isNitro && vehicle.nitro > 0.5 && vehicle.empStunTimer <= 0;
    const tappedNitro = nitroFiring && !this.wasNitro;
    const releasedNitroFast = !nitroFiring && this.wasNitro && horizSpeed > 18;
    this.wasNitro = nitroFiring;

    // 3a. High-speed drift tire sparks & exhaust crackle backfires (speed > 20 m/s)
    const isHighSpeedDrift = isGroundedLand && vehicle.isDrifting && horizSpeed > 20;
    if (isHighSpeedDrift) {
      const tireRear = -vehicle.spec.length * (isScooter ? 0.36 : 0.34);
      const axleX = vehicle.x + fwdX * tireRear;
      const axleZ = vehicle.z + fwdZ * tireRear;
      const halfTrack = isScooter ? 0 : vehicle.spec.width * 0.42;

      this.driftSparkTimer += safeDt;
      const driftSparkInterval = clamp(0.082 - (horizSpeed - 20) * 0.0018, 0.036, 0.082);
      if (this.driftSparkTimer >= driftSparkInterval) {
        this.driftSparkTimer = 0;

        if (isScooter) {
          const groundY = getTerrainHeightAt(axleX, axleZ);
          particles.emitSparks(axleX, groundY + 0.14, axleZ, 3);
        } else {
          const ltx = axleX + leftX * halfTrack;
          const ltz = axleZ + leftZ * halfTrack;
          const rtx = axleX - leftX * halfTrack;
          const rtz = axleZ - leftZ * halfTrack;
          const ly = getTerrainHeightAt(ltx, ltz) + 0.14;
          const ry = getTerrainHeightAt(rtx, rtz) + 0.14;
          particles.emitSparks(ltx, ly, ltz, 2);
          particles.emitSparks(rtx, ry, rtz, 2);
        }
      }

      // Hot cyan/amber dual exhaust backfire pops while carving high-speed drifts
      this.driftBackfireTimer += safeDt;
      if (this.driftBackfireTimer >= 0.18) {
        this.driftBackfireTimer = 0;
        this.emitExhaustBurst(
          exLX,
          exLZ,
          exRX,
          exRZ,
          exY,
          -fwdX,
          -fwdZ,
          isScooter,
          2,
          particles,
        );
        this.afterburnerFlash = Math.max(this.afterburnerFlash, 0.68);
      }
    } else {
      this.driftSparkTimer = 0;
      this.driftBackfireTimer = 0;
    }

    // 3b. Nitro tap ignition burst, sustained afterburner sparks/flames, and lift-off pop
    if (tappedNitro) {
      this.emitExhaustBurst(
        exLX,
        exLZ,
        exRX,
        exRZ,
        exY,
        -fwdX,
        -fwdZ,
        isScooter,
        5,
        particles,
      );
      this.afterburnerFlash = 1.0;
      this.nitroFlameTimer = 0;
      this.nitroSparkTimer = 0;
    } else if (releasedNitroFast) {
      // Classic sports-car exhaust backfire pop on lifting off boost at speed
      this.emitExhaustBurst(
        exLX,
        exLZ,
        exRX,
        exRZ,
        exY,
        -fwdX,
        -fwdZ,
        isScooter,
        3,
        particles,
      );
      this.afterburnerFlash = Math.max(this.afterburnerFlash, 0.78);
    }

    if (nitroFiring) {
      this.nitroFlameTimer += safeDt;
      if (this.nitroFlameTimer >= 0.042) {
        this.nitroFlameTimer = 0;
        particles.emitNitroFlame(exLX, exY, exLZ, -fwdX, -fwdZ);
        if (!isScooter) {
          particles.emitNitroFlame(exRX, exY, exRZ, -fwdX, -fwdZ);
        }
      }

      this.nitroSparkTimer += safeDt;
      if (this.nitroSparkTimer >= 0.075) {
        this.nitroSparkTimer = 0;
        particles.emitSparks(exLX, exY, exLZ, 2);
        if (!isScooter) {
          particles.emitSparks(exRX, exY, exRZ, 2);
        }
      }
    } else {
      this.nitroFlameTimer = 0;
      this.nitroSparkTimer = 0;
    }

    // Decay transient backfire flash smoothly
    if (this.afterburnerFlash > 0) {
      this.afterburnerFlash = Math.max(0, this.afterburnerFlash - safeDt * 4.4);
    }

    // Update 3D glowing exhaust afterburner cones & underglow flash boost
    const glowStrength = nitroFiring
      ? Math.max(0.85, this.afterburnerFlash)
      : this.afterburnerFlash;

    if (glowStrength > 0.02) {
      this.updateAfterburners(
        exLX,
        exLZ,
        exRX,
        exRZ,
        exY,
        vehicle.yaw,
        isScooter,
        glowStrength,
        nitroFiring,
      );
      if (vehicle.built.underglowMat && this.afterburnerFlash > 0.05) {
        vehicle.built.underglowMat.opacity = Math.min(
          0.95,
          vehicle.built.underglowMat.opacity + this.afterburnerFlash * 0.25,
        );
      }
    } else {
      this.hideAfterburners();
    }
  }

  private emitExhaustBurst(
    exLX: number,
    exLZ: number,
    exRX: number,
    exRZ: number,
    exY: number,
    backX: number,
    backZ: number,
    singleExhaust: boolean,
    sparkCountPerPipe: number,
    particles: ParticleSystem,
  ): void {
    particles.emitNitroFlame(exLX, exY, exLZ, backX, backZ);
    particles.emitSparks(exLX, exY, exLZ, sparkCountPerPipe);
    if (!singleExhaust) {
      particles.emitNitroFlame(exRX, exY, exRZ, backX, backZ);
      particles.emitSparks(exRX, exY, exRZ, sparkCountPerPipe);
    }
  }

  private attachVisualsToScene(scene: THREE.Scene): void {
    if (this.attachedScene) {
      this.detachVisualsFromScene();
    }
    this.attachedScene = scene;

    // Pooled dark charcoal engine smoke mesh (for <25% critical engine damage)
    const smokeGeo = new THREE.IcosahedronGeometry(0.42, 0);
    const smokeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, DARK_SMOKE_POOL_SIZE);
    smokeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    smokeMesh.frustumCulled = false;

    this.scratchPos.set(0, -1000, 0);
    this.scratchQuat.identity();
    this.scratchScale.set(0, 0, 0);
    this.scratchMatrix.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
    this.scratchColor.setRGB(0.12, 0.13, 0.16);

    this.darkSmokeSlots = [];
    for (let i = 0; i < DARK_SMOKE_POOL_SIZE; i++) {
      smokeMesh.setMatrixAt(i, this.scratchMatrix);
      smokeMesh.setColorAt(i, this.scratchColor);
      this.darkSmokeSlots.push({
        active: false,
        age: 0,
        life: 1,
        x: 0,
        y: -1000,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        startScale: 0.4,
        endScale: 1.8,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        spinSpeed: 0,
        shade: 0.14,
      });
    }
    smokeMesh.instanceMatrix.needsUpdate = true;
    if (smokeMesh.instanceColor) {
      smokeMesh.instanceColor.needsUpdate = true;
    }
    scene.add(smokeMesh);
    this.darkSmokeMesh = smokeMesh;

    // Twin additive nitro afterburner exhaust cones (outer cyan plasma + inner hot amber-white core)
    const outerGeo = new THREE.ConeGeometry(0.18, 1.0, 10, 1, true);
    // Point cone tip toward local -Z (behind vehicle) with base at z = 0
    outerGeo.rotateX(-Math.PI / 2);
    outerGeo.translate(0, 0, -0.5);

    const innerGeo = new THREE.ConeGeometry(0.1, 0.68, 8, 1, true);
    innerGeo.rotateX(-Math.PI / 2);
    innerGeo.translate(0, 0, -0.34);

    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x26ecff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const group = new THREE.Group();
    group.visible = false;
    group.frustumCulled = false;

    const leftOuter = new THREE.Mesh(outerGeo, outerMat);
    const leftInner = new THREE.Mesh(innerGeo, innerMat);
    const rightOuter = new THREE.Mesh(outerGeo, outerMat);
    const rightInner = new THREE.Mesh(innerGeo, innerMat);

    leftOuter.frustumCulled = false;
    leftInner.frustumCulled = false;
    rightOuter.frustumCulled = false;
    rightInner.frustumCulled = false;

    group.add(leftOuter, leftInner, rightOuter, rightInner);
    scene.add(group);

    this.afterburnerGroup = group;
    this.leftOuterCone = leftOuter;
    this.leftInnerCone = leftInner;
    this.rightOuterCone = rightOuter;
    this.rightInnerCone = rightInner;
    this.outerGlowMat = outerMat;
    this.innerGlowMat = innerMat;
  }

  private emitDarkSmokePuff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vz: number,
    shade: number,
    scaleMult: number,
  ): void {
    if (!this.darkSmokeMesh || this.darkSmokeSlots.length === 0) return;

    const slot = this.darkSmokeSlots[this.darkSmokeCursor];
    this.darkSmokeCursor = (this.darkSmokeCursor + 1) % DARK_SMOKE_POOL_SIZE;

    slot.active = true;
    slot.age = 0;
    slot.life = 0.75 + Math.random() * 0.45;
    slot.x = x + (Math.random() - 0.5) * 0.28;
    slot.y = y + Math.random() * 0.12;
    slot.z = z + (Math.random() - 0.5) * 0.28;
    slot.vx = vx + (Math.random() - 0.5) * 1.4;
    slot.vy = 1.65 + Math.random() * 1.35;
    slot.vz = vz + (Math.random() - 0.5) * 1.4;
    slot.startScale = (0.38 + Math.random() * 0.16) * scaleMult;
    slot.endScale = (1.65 + Math.random() * 0.55) * scaleMult;
    slot.rotX = Math.random() * Math.PI;
    slot.rotY = Math.random() * Math.PI;
    slot.rotZ = Math.random() * Math.PI;
    slot.spinSpeed = (Math.random() - 0.5) * 2.6;
    slot.shade = clamp(shade, 0.06, 0.55);
  }

  private updateDarkSmokePool(dt: number): void {
    const mesh = this.darkSmokeMesh;
    if (!mesh) return;

    let dirty = false;
    for (let i = 0; i < this.darkSmokeSlots.length; i++) {
      const p = this.darkSmokeSlots[i];
      if (!p.active) continue;

      dirty = true;
      p.age += dt;
      const t = p.age / p.life;

      if (t >= 1) {
        p.active = false;
        this.scratchPos.set(0, -1000, 0);
        this.scratchQuat.identity();
        this.scratchScale.set(0, 0, 0);
        this.scratchMatrix.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
        mesh.setMatrixAt(i, this.scratchMatrix);
        continue;
      }

      const damp = Math.exp(-2.2 * dt);
      p.vx *= damp;
      p.vz *= damp;
      p.vy += 0.55 * dt; // Buoyant hot engine smoke rises cleanly

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      p.rotX += p.spinSpeed * dt;
      p.rotY += p.spinSpeed * 0.8 * dt;

      let s = p.startScale + (p.endScale - p.startScale) * t;
      if (t > 0.65) {
        const tail = 1 - (t - 0.65) / 0.35;
        s *= Math.max(0, tail);
      }

      this.scratchPos.set(p.x, p.y, p.z);
      this.scratchEuler.set(p.rotX, p.rotY, p.rotZ);
      this.scratchQuat.setFromEuler(this.scratchEuler);
      this.scratchScale.set(s, s, s);
      this.scratchMatrix.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
      mesh.setMatrixAt(i, this.scratchMatrix);

      const c = p.shade * (1 - t * 0.25);
      this.scratchColor.setRGB(c, c * 1.02, c * 1.08);
      mesh.setColorAt(i, this.scratchColor);
    }

    if (dirty) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private updateAfterburners(
    exLX: number,
    exLZ: number,
    exRX: number,
    exRZ: number,
    exY: number,
    yaw: number,
    singleExhaust: boolean,
    strength: number,
    nitroFiring: boolean,
  ): void {
    if (
      !this.afterburnerGroup ||
      !this.leftOuterCone ||
      !this.leftInnerCone ||
      !this.rightOuterCone ||
      !this.rightInnerCone ||
      !this.outerGlowMat ||
      !this.innerGlowMat
    ) {
      return;
    }

    const flicker =
      0.86 +
      0.14 * Math.sin(this.elapsed * 58.0) +
      0.08 * Math.cos(this.elapsed * 93.0);
    const lenScale = clamp((0.55 + strength * 0.95) * flicker, 0.35, 1.85);
    const radScale = clamp((0.75 + strength * 0.45) * (0.94 + 0.06 * flicker), 0.5, 1.35);

    this.afterburnerGroup.visible = true;
    this.outerGlowMat.color.setHex(nitroFiring ? 0x26ecff : 0xff7a29);
    this.outerGlowMat.opacity = clamp(strength * 0.72 * flicker, 0, 0.9);
    this.innerGlowMat.color.setHex(nitroFiring ? 0xffe49e : 0xffc857);
    this.innerGlowMat.opacity = clamp(strength * 0.9 * flicker, 0, 0.96);

    this.leftOuterCone.visible = true;
    this.leftInnerCone.visible = true;
    this.leftOuterCone.position.set(exLX, exY, exLZ);
    this.leftOuterCone.rotation.set(0, yaw, 0);
    this.leftOuterCone.scale.set(radScale, radScale, lenScale);
    this.leftInnerCone.position.set(exLX, exY, exLZ);
    this.leftInnerCone.rotation.set(0, yaw, 0);
    this.leftInnerCone.scale.set(radScale, radScale, lenScale * 0.95);

    if (singleExhaust) {
      this.rightOuterCone.visible = false;
      this.rightInnerCone.visible = false;
    } else {
      this.rightOuterCone.visible = true;
      this.rightInnerCone.visible = true;
      this.rightOuterCone.position.set(exRX, exY, exRZ);
      this.rightOuterCone.rotation.set(0, yaw, 0);
      this.rightOuterCone.scale.set(radScale, radScale, lenScale);
      this.rightInnerCone.position.set(exRX, exY, exRZ);
      this.rightInnerCone.rotation.set(0, yaw, 0);
      this.rightInnerCone.scale.set(radScale, radScale, lenScale * 0.95);
    }
  }

  private hideAfterburners(): void {
    if (this.afterburnerGroup) {
      this.afterburnerGroup.visible = false;
    }
  }

  public clear(): void {
    this.lastVehicleId = null;
    this.prevSpeed = 0;
    this.wasNitro = false;
    this.afterburnerFlash = 0;
    this.hideAfterburners();

    if (this.darkSmokeMesh) {
      this.scratchPos.set(0, -1000, 0);
      this.scratchQuat.identity();
      this.scratchScale.set(0, 0, 0);
      this.scratchMatrix.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
      for (let i = 0; i < this.darkSmokeSlots.length; i++) {
        this.darkSmokeSlots[i].active = false;
        this.darkSmokeMesh.setMatrixAt(i, this.scratchMatrix);
      }
      this.darkSmokeMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private detachVisualsFromScene(): void {
    if (!this.attachedScene) return;

    if (this.darkSmokeMesh) {
      this.attachedScene.remove(this.darkSmokeMesh);
      this.darkSmokeMesh.geometry.dispose();
      (this.darkSmokeMesh.material as THREE.Material).dispose();
      this.darkSmokeMesh = null;
      this.darkSmokeSlots = [];
    }

    if (this.afterburnerGroup) {
      this.attachedScene.remove(this.afterburnerGroup);
      this.leftOuterCone?.geometry.dispose();
      this.leftInnerCone?.geometry.dispose();
      this.outerGlowMat?.dispose();
      this.innerGlowMat?.dispose();
      this.afterburnerGroup = null;
      this.leftOuterCone = null;
      this.leftInnerCone = null;
      this.rightOuterCone = null;
      this.rightInnerCone = null;
      this.outerGlowMat = null;
      this.innerGlowMat = null;
    }

    this.attachedScene = null;
  }

  public dispose(): void {
    this.detachVisualsFromScene();
  }
}

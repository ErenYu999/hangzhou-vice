import * as THREE from 'three';
import { getTerrainHeightAt, WATER_LEVEL } from '../world/hangzhouData';

export type CameraMode = 'chase_close' | 'chase_far' | 'hood' | 'cinematic';

export const CAMERA_MODE_LABELS: Record<CameraMode, { zh: string; en: string }> = {
  chase_close: { zh: '近景追尾', en: 'CHASE CLOSE' },
  chase_far: { zh: '远景竞速', en: 'CHASE FAR' },
  hood: { zh: '引擎盖视角', en: 'HOOD CAM' },
  cinematic: { zh: '电影镜头', en: 'CINEMATIC' },
};

export interface CameraTargetState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  maxSpeed: number;
  isDriving: boolean;
  isBoat: boolean;
  isDrifting: boolean;
  driftSign: number;
  isNitro: boolean;
  isAirborne: boolean;
  vehicleHeight: number;
}

const MODE_ORDER: readonly CameraMode[] = [
  'chase_close',
  'chase_far',
  'hood',
  'cinematic',
];

type CinematicShot = 'wheel_low' | 'heli_chase' | 'front_hero' | 'side_sweep';

const CINEMATIC_SHOTS: readonly CinematicShot[] = [
  'wheel_low',
  'heli_chase',
  'front_hero',
  'side_sweep',
];

const CINEMATIC_SHOT_DURATION = 4.5;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function finiteOr(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function smoothstep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Rockstar-grade 4-mode dynamic camera rig with lateral drift framing,
 * nitro FOV kick, multi-angle cinematic auto-director, impact shake,
 * and GTA-style dramatic stunt/takedown slow-motion controller.
 */
export class CameraRig {
  public mode: CameraMode = 'chase_close';
  public yaw = 0;
  public pitch = 0.24;
  public slowMoFactor = 1.0;

  private readonly camera: THREE.PerspectiveCamera;

  // Smoothed camera transform state (reusable vectors to avoid per-frame allocations)
  private readonly currentPos = new THREE.Vector3(0, 10, -14);
  private readonly currentLook = new THREE.Vector3(0, 2, 0);
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly finalPos = new THREE.Vector3();
  private readonly finalLook = new THREE.Vector3();
  private readonly viewForward = new THREE.Vector3();
  private readonly viewRight = new THREE.Vector3();
  private readonly viewUp = new THREE.Vector3(0, 1, 0);
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private initialized = false;

  // Manual orbit & hood glance state
  private manualOrbitTimer = 0;
  private hoodGlanceYaw = 0;
  private hoodGlancePitch = 0;

  // Dynamic chase framing state
  private driftLateralOffset = 0;
  private driftYawLag = 0;
  private currentRoll = 0;
  private modeBlendTimer = 0;

  // Cinematic auto-director state
  private cinematicShotIndex = 0;
  private cinematicShotTimer = 0;
  private cinematicSideSign = 1;
  private cinematicOrbitPhase = 0;
  private wasAirborne = false;

  // Camera shake state
  private shakeIntensity = 0;
  private shakeDuration = 0;
  private shakeTimeLeft = 0;
  private shakeSeed = 0;

  // Stunt / takedown slow-motion state
  private slowMoActive = false;
  private slowMoElapsed = 0;
  private slowMoDuration = 0;
  private slowMoTargetScale = 0.28;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  /**
   * Cycles through the 4 camera modes:
   * chase_close -> chase_far -> hood -> cinematic -> chase_close
   */
  public cycleMode(): CameraMode {
    const idx = MODE_ORDER.indexOf(this.mode);
    const nextIdx = (idx + 1) % MODE_ORDER.length;
    this.mode = MODE_ORDER[nextIdx];
    this.modeBlendTimer = 0.42;
    this.hoodGlanceYaw = 0;
    this.hoodGlancePitch = 0;

    if (this.mode === 'cinematic') {
      this.cinematicShotIndex = 0;
      this.cinematicShotTimer = 0;
      this.cinematicSideSign = Math.random() < 0.5 ? -1 : 1;
    }

    return this.mode;
  }

  /**
   * Applies pointer-drag camera orbit deltas (pixels).
   */
  public onMouseOrbit(dx: number, dy: number): void {
    const sdx = finiteOr(dx, 0);
    const sdy = finiteOr(dy, 0);
    if (sdx === 0 && sdy === 0) return;

    if (this.mode === 'hood') {
      this.hoodGlanceYaw = clamp(
        this.hoodGlanceYaw - sdx * 0.0055,
        -Math.PI * 0.65,
        Math.PI * 0.65,
      );
      this.hoodGlancePitch = clamp(
        this.hoodGlancePitch + sdy * 0.0038,
        -0.25,
        0.38,
      );
    }

    this.yaw = normalizeAngle(this.yaw - sdx * 0.0065);
    this.pitch = clamp(this.pitch + sdy * 0.0045, 0.05, 0.85);
    this.manualOrbitTimer = 2.6;
  }

  /**
   * Applies gamepad right-stick camera look input.
   */
  public onGamepadLook(lookX: number, lookY: number, dt: number): void {
    const lx = finiteOr(lookX, 0);
    const ly = finiteOr(lookY, 0);
    if (Math.abs(lx) < 0.04 && Math.abs(ly) < 0.04) return;

    const safeDt = clamp(finiteOr(dt, 0.016), 0, 0.1);

    if (this.mode === 'hood') {
      this.hoodGlanceYaw = clamp(
        this.hoodGlanceYaw - lx * safeDt * 2.1,
        -Math.PI * 0.65,
        Math.PI * 0.65,
      );
      this.hoodGlancePitch = clamp(
        this.hoodGlancePitch + ly * safeDt * 1.2,
        -0.25,
        0.38,
      );
    }

    this.yaw = normalizeAngle(this.yaw - lx * safeDt * 2.2);
    this.pitch = clamp(this.pitch + ly * safeDt * 1.4, 0.06, 0.82);
    this.manualOrbitTimer = 2.4;
  }

  /**
   * Triggers juicy camera shake for collisions, EMP blasts, landings, or nitro bursts.
   */
  public triggerShake(intensity: number, duration = 0.36): void {
    const safeIntensity = clamp(finiteOr(intensity, 0), 0, 3.0);
    const safeDuration = clamp(finiteOr(duration, 0.36), 0.05, 3.0);
    if (safeIntensity <= 0.001) return;

    const currentEffective =
      this.shakeDuration > 0 && this.shakeTimeLeft > 0
        ? this.shakeIntensity * (this.shakeTimeLeft / this.shakeDuration)
        : 0;

    this.shakeIntensity = clamp(
      Math.max(currentEffective, safeIntensity) +
        Math.min(currentEffective, safeIntensity) * 0.25,
      0,
      3.0,
    );
    this.shakeDuration = Math.max(this.shakeTimeLeft, safeDuration);
    this.shakeTimeLeft = this.shakeDuration;
    this.shakeSeed = (this.shakeSeed + 1.6180339) % 100;
  }

  /**
   * Triggers GTA-style dramatic slow motion with smooth ramp-in and ramp-out.
   */
  public triggerSlowMo(durationSec = 1.3, targetScale = 0.28): void {
    const safeDuration = clamp(finiteOr(durationSec, 1.3), 0.18, 6.0);
    const safeScale = clamp(finiteOr(targetScale, 0.28), 0.15, 1.0);

    if (this.slowMoActive) {
      const remaining = Math.max(0, this.slowMoDuration - this.slowMoElapsed);
      this.slowMoTargetScale = Math.min(this.slowMoTargetScale, safeScale);
      if (safeDuration > remaining) {
        this.slowMoDuration = this.slowMoElapsed + safeDuration;
      }
    } else {
      this.slowMoActive = true;
      this.slowMoElapsed = 0;
      this.slowMoDuration = safeDuration;
      this.slowMoTargetScale = safeScale;
    }
  }

  /**
   * Advances the slow-motion controller using unscaled frame delta time
   * and returns the current simulation time scale (typically 0.28..1.0).
   */
  public getTimeScale(rawDt: number): number {
    const safeDt = clamp(finiteOr(rawDt, 0.016), 0, 0.1);
    let desiredScale = 1.0;

    if (this.slowMoActive) {
      this.slowMoElapsed += safeDt;
      if (this.slowMoElapsed >= this.slowMoDuration) {
        this.slowMoActive = false;
        desiredScale = 1.0;
      } else {
        const rampIn = Math.min(0.18, this.slowMoDuration * 0.22);
        const rampOut = Math.min(0.45, this.slowMoDuration * 0.36);
        const holdEnd = Math.max(rampIn, this.slowMoDuration - rampOut);

        if (this.slowMoElapsed < rampIn && rampIn > 0.001) {
          const t = smoothstep(this.slowMoElapsed / rampIn);
          desiredScale = 1.0 + (this.slowMoTargetScale - 1.0) * t;
        } else if (this.slowMoElapsed <= holdEnd) {
          desiredScale = this.slowMoTargetScale;
        } else {
          const outSpan = Math.max(0.001, this.slowMoDuration - holdEnd);
          const t = smoothstep((this.slowMoElapsed - holdEnd) / outSpan);
          desiredScale = this.slowMoTargetScale + (1.0 - this.slowMoTargetScale) * t;
        }
      }
    }

    const blend = 1 - Math.exp(-safeDt * 18.0);
    this.slowMoFactor += (desiredScale - this.slowMoFactor) * blend;

    if (!this.slowMoActive && Math.abs(1.0 - this.slowMoFactor) < 0.002) {
      this.slowMoFactor = 1.0;
    }

    const minScale = Math.min(0.28, this.slowMoTargetScale);
    this.slowMoFactor = clamp(this.slowMoFactor, minScale, 1.0);
    return this.slowMoFactor;
  }

  /**
   * Immediately snaps the camera rig behind a world coordinate & heading
   * with zero interpolation lag (for spawning, fast travel, or mission starts).
   */
  public snapTo(x: number, y: number, z: number, yaw: number): void {
    const sx = finiteOr(x, 0);
    const sy = finiteOr(y, 0);
    const sz = finiteOr(z, 0);
    const sYaw = normalizeAngle(finiteOr(yaw, 0));

    this.yaw = sYaw;
    this.pitch = this.mode === 'chase_far' ? 0.3 : 0.24;
    this.manualOrbitTimer = 0;
    this.hoodGlanceYaw = 0;
    this.hoodGlancePitch = 0;
    this.driftLateralOffset = 0;
    this.driftYawLag = 0;
    this.currentRoll = 0;
    this.modeBlendTimer = 0;

    const dist = this.mode === 'chase_far' ? 10.6 : 7.0;
    const height = this.mode === 'chase_far' ? 3.9 : 2.9;
    const fwdX = Math.sin(sYaw);
    const fwdZ = Math.cos(sYaw);

    this.currentPos.set(
      sx - fwdX * Math.cos(this.pitch) * dist,
      this.clampAboveSurface(sx - fwdX * dist, sy + height, sz - fwdZ * dist, 0.75),
      sz - fwdZ * Math.cos(this.pitch) * dist,
    );
    this.currentLook.set(sx + fwdX * 6.5, sy + 1.5, sz + fwdZ * 6.5);

    this.camera.up.set(0, 1, 0);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
    this.initialized = true;
  }

  /**
   * Updates camera transform, FOV surge, drift framing, cinematic director,
   * and procedural shake using unscaled frame time so motion stays fluid even in slow-mo.
   */
  public update(
    rawDt: number,
    elapsed: number,
    target: CameraTargetState,
    isDragging: boolean,
  ): void {
    const dt = clamp(finiteOr(rawDt, 0.016), 0.0001, 0.05);
    const time = finiteOr(elapsed, 0);

    const tx = finiteOr(target.x, 0);
    const ty = finiteOr(target.y, 0);
    const tz = finiteOr(target.z, 0);
    const tYaw = normalizeAngle(finiteOr(target.yaw, 0));
    const speed = finiteOr(target.speed, 0);
    const maxSpeed = Math.max(1, finiteOr(target.maxSpeed, 30));
    const speedRatio = clamp(Math.abs(speed) / maxSpeed, 0, 1.35);
    const normSpeed = clamp(speedRatio, 0, 1);
    const vehicleHeight = clamp(finiteOr(target.vehicleHeight, 1.45), 0.9, 3.6);
    const driftSign = target.isDrifting ? clamp(finiteOr(target.driftSign, 0), -1, 1) : 0;

    if (!this.initialized) {
      this.snapTo(tx, ty, tz, tYaw);
    }

    if (this.manualOrbitTimer > 0 && !isDragging) {
      this.manualOrbitTimer = Math.max(0, this.manualOrbitTimer - dt);
    }
    if (this.modeBlendTimer > 0) {
      this.modeBlendTimer = Math.max(0, this.modeBlendTimer - dt);
    }

    // Smooth lateral drift swing-out & yaw lag (gives sexy side-profile drift angle!)
    const wantsDriftSwing =
      target.isDriving && !target.isBoat && target.isDrifting && Math.abs(driftSign) > 0.05;
    const targetDriftLateral = wantsDriftSwing
      ? driftSign * (2.15 + normSpeed * 1.25)
      : 0;
    const targetDriftYawLag = wantsDriftSwing ? -driftSign * (0.21 + normSpeed * 0.08) : 0;
    const driftEase = 1 - Math.exp(-dt * (wantsDriftSwing ? 4.8 : 3.6));
    this.driftLateralOffset += (targetDriftLateral - this.driftLateralOffset) * driftEase;
    this.driftYawLag += (targetDriftYawLag - this.driftYawLag) * driftEase;

    // Slow-motion dramatic factor (0 = normal, 1 = deep bullet-time)
    const slowMoDepth = clamp((1.0 - this.slowMoFactor) / 0.72, 0, 1);

    // Compute desired camera position, lookAt, FOV, roll, and smoothing per mode
    let targetFov = 62;
    let targetRoll = 0;
    let posSmoothRate = 9.5;
    let lookSmoothRate = 12.0;
    let clampToGround = true;
    let minGroundClearance = 0.75;

    switch (this.mode) {
      case 'chase_close': {
        this.updateChaseAutoFollow(dt, target, tYaw, speed, isDragging, 0.23, 4.6);

        if (target.isDriving) {
          const camYaw = this.yaw + this.driftYawLag;
          const fwdX = Math.sin(camYaw);
          const fwdZ = Math.cos(camYaw);
          // Right vector perpendicular to camera heading
          const rightX = -fwdZ;
          const rightZ = fwdX;

          const airborneExtra = target.isAirborne ? 2.1 : 0;
          const nitroExtra = target.isNitro ? 0.65 : 0;
          const dist = target.isBoat
            ? 9.8 + normSpeed * 2.1 + nitroExtra
            : 6.7 + normSpeed * 1.95 + nitroExtra + airborneExtra;

          const height =
            (target.isBoat ? 2.5 : 1.45 + vehicleHeight * 0.85) +
            Math.sin(this.pitch) * 3.6 +
            (target.isAirborne ? 0.9 : 0);

          const cosPitch = Math.cos(this.pitch);
          this.desiredPos.set(
            tx - fwdX * cosPitch * dist + rightX * this.driftLateralOffset,
            ty + height,
            tz - fwdZ * cosPitch * dist + rightZ * this.driftLateralOffset,
          );

          const lookAhead = (target.isBoat ? 8.0 : 6.4) + normSpeed * 3.6;
          this.desiredLook.set(
            tx + fwdX * lookAhead + rightX * (this.driftLateralOffset * 0.22),
            ty + vehicleHeight * 0.78 + (target.isAirborne ? 0.35 : 0.28),
            tz + fwdZ * lookAhead + rightZ * (this.driftLateralOffset * 0.22),
          );

          targetFov =
            62 +
            normSpeed * 11.5 +
            (target.isNitro ? 10.5 : 0) +
            (target.isAirborne ? 4.0 : 0) -
            slowMoDepth * 5.0;
          targetRoll = clamp(
            -this.driftLateralOffset * 0.01 + (target.isNitro ? Math.sin(time * 9) * 0.005 : 0),
            -0.042,
            0.042,
          );
          posSmoothRate = target.isNitro ? 11.5 : 9.8;
          lookSmoothRate = 14.0;
        } else {
          // On-foot tight third-person follow
          const fwdX = Math.sin(this.yaw);
          const fwdZ = Math.cos(this.yaw);
          const rightX = -fwdZ;
          const rightZ = fwdX;
          const dist = 5.0;
          const height = 1.95 + Math.sin(this.pitch) * 2.8;
          const cosPitch = Math.cos(this.pitch);

          this.desiredPos.set(
            tx - fwdX * cosPitch * dist + rightX * 0.38,
            ty + height,
            tz - fwdZ * cosPitch * dist + rightZ * 0.38,
          );
          this.desiredLook.set(
            tx + fwdX * 3.4 + rightX * 0.22,
            ty + 1.48,
            tz + fwdZ * 3.4 + rightZ * 0.22,
          );
          targetFov = 60 - slowMoDepth * 4.0;
          posSmoothRate = 10.5;
          lookSmoothRate = 14.0;
        }
        break;
      }

      case 'chase_far': {
        this.updateChaseAutoFollow(dt, target, tYaw, speed, isDragging, 0.3, 5.4);

        if (target.isDriving) {
          const camYaw = this.yaw + this.driftYawLag * 0.55;
          const fwdX = Math.sin(camYaw);
          const fwdZ = Math.cos(camYaw);
          const rightX = -fwdZ;
          const rightZ = fwdX;

          const airborneExtra = target.isAirborne ? 2.8 : 0;
          const nitroExtra = target.isNitro ? 1.15 : 0;
          const dist = target.isBoat
            ? 14.2 + normSpeed * 3.0 + nitroExtra
            : 10.6 + normSpeed * 3.1 + nitroExtra + airborneExtra;

          const height =
            (target.isBoat ? 3.8 : 2.6 + vehicleHeight * 1.0) +
            Math.sin(this.pitch) * 4.8 +
            (target.isAirborne ? 1.4 : 0);

          const cosPitch = Math.cos(this.pitch);
          const lateral = this.driftLateralOffset * 0.55;
          this.desiredPos.set(
            tx - fwdX * cosPitch * dist + rightX * lateral,
            ty + height,
            tz - fwdZ * cosPitch * dist + rightZ * lateral,
          );

          const lookAhead = 10.5 + normSpeed * 5.2;
          this.desiredLook.set(
            tx + fwdX * lookAhead,
            ty + vehicleHeight * 0.8 + 0.35,
            tz + fwdZ * lookAhead,
          );

          targetFov =
            66 +
            normSpeed * 12.0 +
            (target.isNitro ? 9.5 : 0) +
            (target.isAirborne ? 4.5 : 0) -
            slowMoDepth * 4.5;
          targetRoll = clamp(-this.driftLateralOffset * 0.006, -0.028, 0.028);
          posSmoothRate = 8.8;
          lookSmoothRate = 12.5;
        } else {
          // On-foot wide exploration view
          const fwdX = Math.sin(this.yaw);
          const fwdZ = Math.cos(this.yaw);
          const dist = 7.4;
          const height = 2.8 + Math.sin(this.pitch) * 3.7;
          const cosPitch = Math.cos(this.pitch);

          this.desiredPos.set(
            tx - fwdX * cosPitch * dist,
            ty + height,
            tz - fwdZ * cosPitch * dist,
          );
          this.desiredLook.set(tx + fwdX * 4.2, ty + 1.5, tz + fwdZ * 4.2);
          targetFov = 63 - slowMoDepth * 4.0;
          posSmoothRate = 9.0;
          lookSmoothRate = 12.5;
        }
        break;
      }

      case 'hood': {
        if (target.isDriving) {
          // Keep public yaw aligned with vehicle heading (plus any temporary driver glance)
          if (!isDragging && this.manualOrbitTimer <= 0) {
            const glanceEase = 1 - Math.exp(-dt * 7.5);
            this.hoodGlanceYaw += (0 - this.hoodGlanceYaw) * glanceEase;
            this.hoodGlancePitch += (0 - this.hoodGlancePitch) * glanceEase;
          }
          this.yaw = normalizeAngle(tYaw + this.hoodGlanceYaw);
          this.pitch = clamp(0.08 + this.hoodGlancePitch, 0.02, 0.55);

          const carFwdX = Math.sin(tYaw);
          const carFwdZ = Math.cos(tYaw);
          const lookYaw = normalizeAngle(
            tYaw + this.hoodGlanceYaw + (target.isDrifting ? -driftSign * 0.08 : 0),
          );
          const lookFwdX = Math.sin(lookYaw);
          const lookFwdZ = Math.cos(lookYaw);

          // Mounted just above windshield / hood cowl looking down the road
          const mountForward = target.isBoat ? 0.55 : 0.48;
          const mountHeight = target.isBoat
            ? Math.max(1.35, vehicleHeight * 0.92 + 0.25)
            : Math.max(1.18, vehicleHeight * 0.9 + 0.18);

          this.desiredPos.set(
            tx + carFwdX * mountForward,
            ty + mountHeight,
            tz + carFwdZ * mountForward,
          );

          const lookDist = 26.0;
          const lookDrop = -Math.sin(this.hoodGlancePitch) * 8.0;
          this.desiredLook.set(
            this.desiredPos.x + lookFwdX * lookDist,
            this.desiredPos.y - 0.55 + lookDrop + (target.isAirborne ? -0.6 : 0),
            this.desiredPos.z + lookFwdZ * lookDist,
          );

          targetFov =
            72 +
            normSpeed * 11.0 +
            (target.isNitro ? 12.0 : 0) -
            slowMoDepth * 5.0;
          targetRoll = clamp(
            -driftSign * (target.isDrifting ? 0.026 : 0) +
              (target.isBoat ? Math.sin(time * 2.6) * 0.015 : 0),
            -0.036,
            0.036,
          );

          // Lock crisply onto the vehicle once mode transition finishes so chassis never clips camera
          const inTransition = this.modeBlendTimer > 0.01;
          posSmoothRate = inTransition ? 16.0 : 65.0;
          lookSmoothRate = inTransition ? 18.0 : 34.0;
          clampToGround = false;
        } else {
          // On-foot fallback: tight Rockstar over-the-right-shoulder perspective
          const fwdX = Math.sin(this.yaw);
          const fwdZ = Math.cos(this.yaw);
          const rightX = -fwdZ;
          const rightZ = fwdX;
          const dist = 2.65;
          const shoulderOffset = 0.62;
          const height = 1.56 + Math.sin(this.pitch) * 1.15;
          const cosPitch = Math.cos(this.pitch);

          this.desiredPos.set(
            tx - fwdX * cosPitch * dist + rightX * shoulderOffset,
            ty + height,
            tz - fwdZ * cosPitch * dist + rightZ * shoulderOffset,
          );
          this.desiredLook.set(
            tx + fwdX * 8.5 + rightX * 0.28,
            ty + 1.52 - Math.sin(this.pitch) * 1.6,
            tz + fwdZ * 8.5 + rightZ * 0.28,
          );
          targetFov = 61 - slowMoDepth * 3.5;
          posSmoothRate = 14.0;
          lookSmoothRate = 18.0;
          minGroundClearance = 0.55;
        }
        break;
      }

      case 'cinematic': {
        this.cinematicShotTimer += dt;
        this.cinematicOrbitPhase += dt;

        // Instant dramatic cut to hero low-angle when launching into a stunt jump
        if (target.isAirborne && !this.wasAirborne && target.isDriving) {
          this.cinematicShotIndex = 2; // front_hero / jump arc hero
          this.cinematicShotTimer = 0;
          this.cinematicSideSign = driftSign !== 0 ? Math.sign(driftSign) : -this.cinematicSideSign;
        } else if (this.cinematicShotTimer >= CINEMATIC_SHOT_DURATION) {
          this.cinematicShotTimer = 0;
          this.cinematicShotIndex = (this.cinematicShotIndex + 1) % CINEMATIC_SHOTS.length;
          this.cinematicSideSign =
            driftSign !== 0 ? Math.sign(driftSign) : -this.cinematicSideSign;
        }

        const shot = CINEMATIC_SHOTS[this.cinematicShotIndex];
        const side =
          target.isDrifting && Math.abs(driftSign) > 0.1
            ? Math.sign(driftSign)
            : this.cinematicSideSign;

        // Keep yaw tracking subject forward so controls & minimap stay intuitive
        const yawDiff = normalizeAngle(tYaw - this.yaw);
        if (!isDragging && this.manualOrbitTimer <= 0) {
          this.yaw = normalizeAngle(this.yaw + yawDiff * Math.min(1, dt * 3.5));
        }

        const fwdX = Math.sin(tYaw);
        const fwdZ = Math.cos(tYaw);
        const rightX = -fwdZ;
        const rightZ = fwdX;
        const scale = target.isDriving ? (target.isBoat ? 1.25 : 1.0) : 0.62;
        const sweep = Math.sin(this.cinematicOrbitPhase * 0.55);

        switch (shot) {
          case 'wheel_low': {
            // Dramatic low wheel-level asphalt tracker looking up across the car's flanks
            const forwardOff = (-2.4 + sweep * 1.4) * scale;
            const lateralOff = side * (3.25 + normSpeed * 0.9) * scale;
            const heightOff = target.isDriving ? 0.78 + vehicleHeight * 0.12 : 0.95;

            this.desiredPos.set(
              tx + fwdX * forwardOff + rightX * lateralOff,
              ty + heightOff,
              tz + fwdZ * forwardOff + rightZ * lateralOff,
            );
            this.desiredLook.set(
              tx + fwdX * (3.4 * scale),
              ty + (target.isDriving ? vehicleHeight * 0.62 : 1.25),
              tz + fwdZ * (3.4 * scale),
            );
            targetFov = 48 + (target.isNitro ? 7.0 : 0) - slowMoDepth * 4.0;
            targetRoll = side * 0.045;
            minGroundClearance = 0.45;
            break;
          }

          case 'heli_chase': {
            // Elevated Rockstar police-helicopter aerial chase angle
            const orbitAngle = tYaw + Math.PI + side * (0.48 + sweep * 0.32);
            const dist = (17.5 + normSpeed * 4.5) * scale;
            const heightOff = (11.5 + Math.cos(this.cinematicOrbitPhase * 0.42) * 1.6) * scale;

            this.desiredPos.set(
              tx + Math.sin(orbitAngle) * dist,
              ty + heightOff,
              tz + Math.cos(orbitAngle) * dist,
            );
            this.desiredLook.set(
              tx + fwdX * (4.5 * scale),
              ty + (target.isDriving ? vehicleHeight * 0.55 : 1.15),
              tz + fwdZ * (4.5 * scale),
            );
            targetFov = 50 + normSpeed * 4.0 - slowMoDepth * 3.0;
            targetRoll = sweep * 0.02;
            minGroundClearance = 1.6;
            break;
          }

          case 'front_hero': {
            // Front-quarter hero drift & stunt showcase looking back at the headlights
            const leadDist = (8.8 + normSpeed * 2.6 + (target.isAirborne ? 3.5 : 0)) * scale;
            const lateralOff = side * (4.6 + normSpeed * 1.4) * scale;
            const heightOff =
              (target.isDriving ? 1.55 + vehicleHeight * 0.35 : 1.5) +
              (target.isAirborne ? 0.6 : 0) +
              sweep * 0.35;

            this.desiredPos.set(
              tx + fwdX * leadDist + rightX * lateralOff,
              ty + heightOff,
              tz + fwdZ * leadDist + rightZ * lateralOff,
            );
            this.desiredLook.set(
              tx + fwdX * (0.8 * scale),
              ty + (target.isDriving ? vehicleHeight * 0.6 : 1.3),
              tz + fwdZ * (0.8 * scale),
            );
            targetFov = 54 + (target.isNitro ? 6.5 : 0) - slowMoDepth * 5.5;
            targetRoll = -side * 0.038;
            minGroundClearance = 0.7;
            break;
          }

          case 'side_sweep': {
            // Classic sweeping side profile tracker ideal for skyline & waterfront runs
            const forwardOff = (1.6 + sweep * 3.8) * scale;
            const lateralOff = side * (9.2 + normSpeed * 2.2) * scale;
            const heightOff = (2.6 + vehicleHeight * 0.5 + Math.abs(sweep) * 0.8) * scale;

            this.desiredPos.set(
              tx + fwdX * forwardOff + rightX * lateralOff,
              ty + heightOff,
              tz + fwdZ * forwardOff + rightZ * lateralOff,
            );
            this.desiredLook.set(
              tx + fwdX * (2.6 * scale),
              ty + (target.isDriving ? vehicleHeight * 0.65 : 1.25),
              tz + fwdZ * (2.6 * scale),
            );
            targetFov = 52 + normSpeed * 5.0 - slowMoDepth * 4.5;
            targetRoll = side * 0.025;
            minGroundClearance = 0.8;
            break;
          }
        }

        // Smooth glide between cinematic director shots
        posSmoothRate = 4.6;
        lookSmoothRate = 8.2;
        break;
      }
    }

    this.wasAirborne = target.isAirborne;

    // Prevent camera from dipping underground or beneath West Lake / Qiantang River
    if (clampToGround) {
      this.desiredPos.y = this.clampAboveSurface(
        this.desiredPos.x,
        this.desiredPos.y,
        this.desiredPos.z,
        minGroundClearance,
      );
    }

    // Frame-rate-independent exponential smoothing
    const posAlpha = 1 - Math.exp(-dt * posSmoothRate);
    const lookAlpha = 1 - Math.exp(-dt * lookSmoothRate);
    this.currentPos.lerp(this.desiredPos, posAlpha);
    this.currentLook.lerp(this.desiredLook, lookAlpha);

    // Extra safety clamp on smoothed position so rapid transitions never clip terrain
    if (clampToGround) {
      this.currentPos.y = this.clampAboveSurface(
        this.currentPos.x,
        this.currentPos.y,
        this.currentPos.z,
        minGroundClearance * 0.85,
      );
    }

    // Smooth camera roll
    const rollAlpha = 1 - Math.exp(-dt * 6.5);
    this.currentRoll += (targetRoll - this.currentRoll) * rollAlpha;

    // Apply procedural shake (impact trauma + subtle nitro micro-rumble)
    this.finalPos.copy(this.currentPos);
    this.finalLook.copy(this.currentLook);

    let activeShake = 0;
    if (this.shakeTimeLeft > 0 && this.shakeDuration > 0) {
      this.shakeTimeLeft = Math.max(0, this.shakeTimeLeft - dt);
      const frac = this.shakeTimeLeft / this.shakeDuration;
      activeShake = this.shakeIntensity * frac * frac;
    }

    const nitroRumble =
      target.isDriving && target.isNitro ? (this.mode === 'hood' ? 0.045 : 0.065) : 0;
    const totalShake = activeShake + nitroRumble;

    // Compute camera basis vectors for camera-space shake & roll
    this.viewForward.subVectors(this.finalLook, this.finalPos);
    if (this.viewForward.lengthSq() < 1e-6) {
      this.viewForward.set(0, 0, 1);
    } else {
      this.viewForward.normalize();
    }

    this.viewRight.crossVectors(this.viewForward, this.worldUp);
    if (this.viewRight.lengthSq() < 1e-6) {
      this.viewRight.set(1, 0, 0);
    } else {
      this.viewRight.normalize();
    }

    let shakeRoll = 0;
    if (totalShake > 0.0005) {
      const s = time * 31.0 + this.shakeSeed * 7.3;
      const sx =
        (Math.sin(s * 1.13) * 0.65 + Math.cos(s * 2.41) * 0.35) * totalShake * 0.52;
      const sy =
        (Math.cos(s * 1.37) * 0.65 + Math.sin(s * 2.83) * 0.35) * totalShake * 0.44;
      const lookJitter = activeShake * 0.28;

      this.finalPos.addScaledVector(this.viewRight, sx);
      this.finalPos.y += sy;
      this.finalLook.addScaledVector(this.viewRight, sx * 0.45 + Math.sin(s * 1.9) * lookJitter);
      this.finalLook.y += sy * 0.45 + Math.cos(s * 2.2) * lookJitter;

      shakeRoll = Math.sin(s * 1.65) * activeShake * 0.045;
    }

    // Apply rolled camera up vector cleanly before lookAt
    const totalRoll = clamp(this.currentRoll + shakeRoll, -0.14, 0.14);
    if (Math.abs(totalRoll) > 0.0002) {
      const cosR = Math.cos(totalRoll);
      const sinR = Math.sin(totalRoll);
      this.viewUp
        .copy(this.worldUp)
        .multiplyScalar(cosR)
        .addScaledVector(this.viewRight, sinR)
        .normalize();
      this.camera.up.copy(this.viewUp);
    } else {
      this.camera.up.set(0, 1, 0);
    }

    this.camera.position.copy(this.finalPos);
    this.camera.lookAt(this.finalLook);

    // Smooth dynamic FOV surge
    const clampedFov = clamp(targetFov, 42, 96);
    if (Math.abs(this.camera.fov - clampedFov) > 0.04) {
      const fovEase = 1 - Math.exp(-dt * (target.isNitro ? 8.5 : 6.0));
      this.camera.fov += (clampedFov - this.camera.fov) * fovEase;
      this.camera.updateProjectionMatrix();
    }
  }

  private updateChaseAutoFollow(
    dt: number,
    target: CameraTargetState,
    vehicleYaw: number,
    speed: number,
    isDragging: boolean,
    defaultPitch: number,
    yawRate: number,
  ): void {
    if (!target.isDriving || isDragging || this.manualOrbitTimer > 0) {
      return;
    }

    const desiredYaw = speed < -2.2 ? normalizeAngle(vehicleYaw + Math.PI) : vehicleYaw;
    const diff = normalizeAngle(desiredYaw - this.yaw);
    const speedBoost = 1 + clamp(Math.abs(speed) / Math.max(1, target.maxSpeed), 0, 1) * 0.35;
    this.yaw = normalizeAngle(this.yaw + diff * Math.min(1, dt * yawRate * speedBoost));

    const pitchTarget = target.isAirborne ? Math.max(defaultPitch, 0.32) : defaultPitch;
    this.pitch += (pitchTarget - this.pitch) * Math.min(1, dt * 3.0);
  }

  private clampAboveSurface(x: number, y: number, z: number, clearance: number): number {
    const terrainY = getTerrainHeightAt(x, z);
    const minSurface = Math.max(WATER_LEVEL + 0.55, terrainY) + clearance;
    return Math.max(minSurface, y);
  }
}

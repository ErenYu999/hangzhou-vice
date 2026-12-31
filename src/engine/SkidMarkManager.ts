import * as THREE from 'three';
import { getTerrainHeightAt, isWaterAt } from '../world/hangzhouData';

interface SkidSlot {
  active: boolean;
  age: number;
  life: number;
  baseOpacity: number;
}

const SKID_POOL_SIZE = 420;
const SKID_LIFETIME_SEC = 25.0;
const SKID_SURFACE_OFFSET = 0.045;
const SKID_TIRE_WIDTH = 0.30;
const SKID_DEFAULT_LENGTH = 1.02;
const MIN_STEP_DIST = 0.28;
const MAX_CONTINUITY_DIST = 4.2;
const MAX_CONTINUITY_GAP_SEC = 0.24;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Generates a soft-feathered procedural tire rubber tread texture so consecutive
 * instanced skid quads blend seamlessly into continuous dark asphalt rubber streaks.
 */
function createSkidMarkTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 64, 64);

  // Base dark tire contact patch with subtle longitudinal tread grooves
  const img = ctx.createImageData(64, 64);
  const data = img.data;

  for (let y = 0; y < 64; y++) {
    const v = y / 63; // 0..1 along tire travel length
    // Smooth feathering at leading & trailing edges for seamless overlap
    const edgeV = Math.min(v / 0.22, (1 - v) / 0.22, 1.0);
    const smoothV = edgeV * edgeV * (3 - 2 * edgeV);

    for (let x = 0; x < 64; x++) {
      const u = x / 63; // 0..1 across tire width
      const edgeU = Math.min(u / 0.14, (1 - u) / 0.14, 1.0);
      const smoothU = edgeU * edgeU * (3 - 2 * edgeU);

      // Subtle twin/triple rain-groove channels in sports rubber tread
      const g1 = Math.abs(u - 0.32) < 0.045 ? 0.52 : 1.0;
      const g2 = Math.abs(u - 0.68) < 0.045 ? 0.52 : 1.0;
      const centerRib = Math.abs(u - 0.50) < 0.03 ? 0.72 : 1.0;

      // Subtle asphalt grain micro-variation
      const grain = 0.88 + 0.12 * Math.sin(x * 1.9 + y * 0.7);
      const alpha = clamp(smoothU * smoothV * g1 * g2 * centerRib * grain, 0, 1);

      const idx = (y * 64 + x) * 4;
      data[idx] = 14;
      data[idx + 1] = 16;
      data[idx + 2] = 22;
      data[idx + 3] = Math.round(alpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-performance zero-GC ring-buffer pool of 420 instanced 3D tire skid quads
 * laid just above Hangzhou's asphalt roads, bridges, hills, and stunt ramps.
 */
export class SkidMarkManager {
  private readonly mesh: THREE.InstancedMesh;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly texture: THREE.CanvasTexture | null;
  private readonly slots: SkidSlot[];
  private readonly opacities: Float32Array;
  private readonly opacityAttr: THREE.InstancedBufferAttribute;

  private cursor = 0;

  // Trail continuity state so consecutive stamps form crisp curved tire ribbons
  private hasPrevPair = false;
  private prevLX = 0;
  private prevLZ = 0;
  private prevRX = 0;
  private prevRZ = 0;
  private hasPrevSingle = false;
  private prevSX = 0;
  private prevSZ = 0;
  private timeSinceLastAdd = 999;

  // Scratch math objects to guarantee zero per-frame allocations
  private readonly scratchMatrix = new THREE.Matrix4();
  private readonly scratchPos = new THREE.Vector3();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly scratchScale = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);

    this.opacities = new Float32Array(SKID_POOL_SIZE);
    this.opacityAttr = new THREE.InstancedBufferAttribute(this.opacities, 1);
    this.opacityAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aOpacity', this.opacityAttr);

    this.texture = createSkidMarkTexture();

    this.material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: this.texture,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    if (!this.texture) {
      this.material.color.setHex(0x101319);
    }

    // Inject per-instance alpha fading while preserving Three.js fog & tone mapping
    this.material.customProgramCacheKey = () => 'hangzhou-skid-instanced-alpha';
    this.material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float aOpacity;\nvarying float vOpacity;',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvOpacity = aOpacity;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying float vOpacity;',
        )
        .replace(
          '#include <map_fragment>',
          '#include <map_fragment>\ndiffuseColor.a *= vOpacity;',
        );
    };

    this.mesh = new THREE.InstancedMesh(geo, this.material, SKID_POOL_SIZE);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;

    this.slots = [];
    this.scratchPos.set(0, -1000, 0);
    this.scratchQuat.identity();
    this.scratchScale.set(0, 0, 0);
    this.scratchMatrix.compose(this.scratchPos, this.scratchQuat, this.scratchScale);

    for (let i = 0; i < SKID_POOL_SIZE; i++) {
      this.opacities[i] = 0;
      this.mesh.setMatrixAt(i, this.scratchMatrix);
      this.slots.push({
        active: false,
        age: 0,
        life: SKID_LIFETIME_SEC,
        baseOpacity: 0,
      });
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    this.opacityAttr.needsUpdate = true;
    scene.add(this.mesh);
  }

  /**
   * Lays down twin left/right rear tire rubber tracks on Hangzhou asphalt whenever
   * a land vehicle drifts or brakes hard. Supports single-track vehicles (e-scooters)
   * when trackHalfWidth <= 0.05.
   *
   * @param x Vehicle center X
   * @param y Vehicle center Y (used to skip airborne vehicles above terrain)
   * @param z Vehicle center Z
   * @param yaw Vehicle heading yaw in radians (0 = +Z)
   * @param trackHalfWidth Half distance between left & right rear tires in meters
   * @param rearOffset Distance from vehicle center to rear axle (positive or signed negative)
   * @param intensity Rubber opacity strength in [0, 1]
   */
  public addTirePair(
    x: number,
    y: number,
    z: number,
    yaw: number,
    trackHalfWidth: number,
    rearOffset: number,
    intensity: number,
  ): void {
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(z) ||
      !Number.isFinite(yaw) ||
      !Number.isFinite(intensity)
    ) {
      return;
    }

    const clampedIntensity = clamp(intensity, 0, 1);
    if (clampedIntensity <= 0.03) return;

    // Break ribbon continuity if there was a pause between skids
    if (this.timeSinceLastAdd > MAX_CONTINUITY_GAP_SEC) {
      this.hasPrevPair = false;
      this.hasPrevSingle = false;
    }

    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const leftX = Math.cos(yaw);
    const leftZ = -Math.sin(yaw);

    // Accept both positive rear distance (e.g. 1.6) and signed negative offset (-1.6)
    const signedRear = rearOffset > 0 ? -rearOffset : rearOffset;
    const axleX = x + fwdX * signedRear;
    const axleZ = z + fwdZ * signedRear;

    const halfW = Math.max(0, Number.isFinite(trackHalfWidth) ? trackHalfWidth : 0);

    // Single-track mode (e.g. Hangzhou Turbo E-Scooter)
    if (halfW <= 0.05) {
      this.hasPrevPair = false;
      let stampedSingle = false;
      if (this.hasPrevSingle) {
        const dx = axleX - this.prevSX;
        const dz = axleZ - this.prevSZ;
        const dist = Math.hypot(dx, dz);
        if (dist < MIN_STEP_DIST) return;
        if (dist <= MAX_CONTINUITY_DIST) {
          const segYaw = Math.atan2(dx, dz);
          const midX = (this.prevSX + axleX) * 0.5;
          const midZ = (this.prevSZ + axleZ) * 0.5;
          const segLen = Math.max(0.58, dist * 1.35);
          stampedSingle = this.stampSingleQuad(
            midX,
            y,
            midZ,
            segYaw,
            SKID_TIRE_WIDTH * 0.68,
            segLen,
            clampedIntensity,
          );
          this.prevSX = axleX;
          this.prevSZ = axleZ;
          this.timeSinceLastAdd = 0;
          if (stampedSingle) {
            this.mesh.instanceMatrix.needsUpdate = true;
            this.opacityAttr.needsUpdate = true;
          }
          return;
        }
      }

      stampedSingle = this.stampSingleQuad(
        axleX,
        y,
        axleZ,
        yaw,
        SKID_TIRE_WIDTH * 0.68,
        SKID_DEFAULT_LENGTH * 0.85,
        clampedIntensity,
      );
      this.prevSX = axleX;
      this.prevSZ = axleZ;
      this.hasPrevSingle = true;
      this.timeSinceLastAdd = 0;
      if (stampedSingle) {
        this.mesh.instanceMatrix.needsUpdate = true;
        this.opacityAttr.needsUpdate = true;
      }
      return;
    }

    // Twin rear tire mode (cars, taxis, interceptors, SUVs)
    this.hasPrevSingle = false;
    const lx = axleX + leftX * halfW;
    const lz = axleZ + leftZ * halfW;
    const rx = axleX - leftX * halfW;
    const rz = axleZ - leftZ * halfW;

    let stamped = false;

    if (this.hasPrevPair) {
      const dlx = lx - this.prevLX;
      const dlz = lz - this.prevLZ;
      const drx = rx - this.prevRX;
      const drz = rz - this.prevRZ;
      const distL = Math.hypot(dlx, dlz);
      const distR = Math.hypot(drx, drz);
      const maxDist = Math.max(distL, distR);

      if (maxDist < MIN_STEP_DIST) {
        return;
      }

      if (maxDist <= MAX_CONTINUITY_DIST) {
        if (distL > 0.06) {
          const yawL = Math.atan2(dlx, dlz);
          const lenL = Math.max(0.62, distL * 1.36);
          stamped =
            this.stampSingleQuad(
              (this.prevLX + lx) * 0.5,
              y,
              (this.prevLZ + lz) * 0.5,
              yawL,
              SKID_TIRE_WIDTH,
              lenL,
              clampedIntensity,
            ) || stamped;
        }
        if (distR > 0.06) {
          const yawR = Math.atan2(drx, drz);
          const lenR = Math.max(0.62, distR * 1.36);
          stamped =
            this.stampSingleQuad(
              (this.prevRX + rx) * 0.5,
              y,
              (this.prevRZ + rz) * 0.5,
              yawR,
              SKID_TIRE_WIDTH,
              lenR,
              clampedIntensity,
            ) || stamped;
        }

        this.prevLX = lx;
        this.prevLZ = lz;
        this.prevRX = rx;
        this.prevRZ = rz;
        this.timeSinceLastAdd = 0;

        if (stamped) {
          this.mesh.instanceMatrix.needsUpdate = true;
          this.opacityAttr.needsUpdate = true;
        }
        return;
      }
    }

    // Fresh skid start: lay both rear tire marks aligned to vehicle heading
    stamped =
      this.stampSingleQuad(
        lx,
        y,
        lz,
        yaw,
        SKID_TIRE_WIDTH,
        SKID_DEFAULT_LENGTH,
        clampedIntensity,
      ) || stamped;
    stamped =
      this.stampSingleQuad(
        rx,
        y,
        rz,
        yaw,
        SKID_TIRE_WIDTH,
        SKID_DEFAULT_LENGTH,
        clampedIntensity,
      ) || stamped;

    this.prevLX = lx;
    this.prevLZ = lz;
    this.prevRX = rx;
    this.prevRZ = rz;
    this.hasPrevPair = true;
    this.timeSinceLastAdd = 0;

    if (stamped) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.opacityAttr.needsUpdate = true;
    }
  }

  private stampSingleQuad(
    tx: number,
    vehicleY: number,
    tz: number,
    travelYaw: number,
    width: number,
    length: number,
    intensity: number,
  ): boolean {
    if (isWaterAt(tx, tz)) return false;

    const terrainY = getTerrainHeightAt(tx, tz);
    // Do not paint skids on the road when vehicle is high airborne above terrain
    if (vehicleY > terrainY + 0.65) return false;

    // Sample road slope along tire travel direction so skids hug hills, bridges & ramps
    const sampleDist = Math.max(0.35, length * 0.45);
    const dirX = Math.sin(travelYaw);
    const dirZ = Math.cos(travelYaw);
    const hFront = getTerrainHeightAt(tx + dirX * sampleDist, tz + dirZ * sampleDist);
    const hBack = getTerrainHeightAt(tx - dirX * sampleDist, tz - dirZ * sampleDist);
    const slopePitch = clamp(-Math.atan2(hFront - hBack, sampleDist * 2), -0.45, 0.45);

    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % SKID_POOL_SIZE;

    const slot = this.slots[idx];
    slot.active = true;
    slot.age = 0;
    slot.life = SKID_LIFETIME_SEC;
    slot.baseOpacity = clamp(0.28 + intensity * 0.68, 0.22, 0.96);

    this.scratchPos.set(tx, terrainY + SKID_SURFACE_OFFSET, tz);
    this.scratchEuler.set(slopePitch, travelYaw, 0, 'YXZ');
    this.scratchQuat.setFromEuler(this.scratchEuler);
    this.scratchScale.set(width, 1, length);
    this.scratchMatrix.compose(this.scratchPos, this.scratchQuat, this.scratchScale);

    this.mesh.setMatrixAt(idx, this.scratchMatrix);
    this.opacities[idx] = slot.baseOpacity;
    return true;
  }

  /**
   * Gradually fades old tire skid marks over ~25 seconds before recycling their slots.
   */
  public update(dt: number): void {
    const safeDt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0.016;
    if (safeDt <= 0) return;

    this.timeSinceLastAdd += safeDt;

    let matrixDirty = false;
    let opacityDirty = false;

    for (let i = 0; i < SKID_POOL_SIZE; i++) {
      const slot = this.slots[i];
      if (!slot.active) continue;

      slot.age += safeDt;
      const t = slot.age / slot.life;

      if (t >= 1) {
        slot.active = false;
        this.opacities[i] = 0;
        this.scratchPos.set(0, -1000, 0);
        this.scratchQuat.identity();
        this.scratchScale.set(0, 0, 0);
        this.scratchMatrix.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
        this.mesh.setMatrixAt(i, this.scratchMatrix);
        matrixDirty = true;
        opacityDirty = true;
        continue;
      }

      // Stay bold while fresh, then weather away smoothly across the second half of lifetime
      const fade =
        t < 0.45
          ? 1.0 - t * 0.22
          : 0.901 * Math.pow(1.0 - (t - 0.45) / 0.55, 1.45);
      this.opacities[i] = slot.baseOpacity * clamp(fade, 0, 1);
      opacityDirty = true;
    }

    if (matrixDirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
    if (opacityDirty) {
      this.opacityAttr.needsUpdate = true;
    }
  }

  /**
   * Immediately clears all active tire skid marks from the world.
   */
  public clear(): void {
    this.scratchPos.set(0, -1000, 0);
    this.scratchQuat.identity();
    this.scratchScale.set(0, 0, 0);
    this.scratchMatrix.compose(this.scratchPos, this.scratchQuat, this.scratchScale);

    for (let i = 0; i < SKID_POOL_SIZE; i++) {
      const slot = this.slots[i];
      slot.active = false;
      slot.age = 0;
      slot.baseOpacity = 0;
      this.opacities[i] = 0;
      this.mesh.setMatrixAt(i, this.scratchMatrix);
    }

    this.cursor = 0;
    this.hasPrevPair = false;
    this.hasPrevSingle = false;
    this.timeSinceLastAdd = 999;

    this.mesh.instanceMatrix.needsUpdate = true;
    this.opacityAttr.needsUpdate = true;
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.material.dispose();
    if (this.texture) {
      this.texture.dispose();
    }
  }
}

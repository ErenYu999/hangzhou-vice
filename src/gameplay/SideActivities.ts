import * as THREE from 'three';
import { getTerrainHeightAt, ROADS } from '../world/hangzhouData';

export interface SpeedTrapDef {
  id: string;
  nameZh: string;
  nameEn: string;
  x: number;
  z: number;
  rotationY: number;
  targetKmh: number;
  rewardCash: number;
}

export const SPEED_TRAPS: SpeedTrapDef[] = [
  {
    id: 'trap_yanan',
    nameZh: '延安路霓虹测速门',
    nameEn: "Yan'an Rd Neon Speed Trap",
    x: 82,
    z: -105,
    rotationY: 0,
    targetKmh: 110,
    rewardCash: 1200,
  },
  {
    id: 'trap_riverfront',
    nameZh: '钱塘江滨极速门',
    nameEn: 'Qiantang Riverfront Velocity Gate',
    x: 352,
    z: 90,
    rotationY: 0,
    targetKmh: 155,
    rewardCash: 2000,
  },
  {
    id: 'trap_bridge',
    nameZh: '钱塘江大桥测速门',
    nameEn: 'Qiantang Bridge Radar Gate',
    x: 402,
    z: -165,
    rotationY: Math.PI / 2,
    targetKmh: 130,
    rewardCash: 1600,
  },
  {
    id: 'trap_jiangnan',
    nameZh: '江南大道超跑测速门',
    nameEn: 'Jiangnan Blvd Supercar Trap',
    x: 295,
    z: 315,
    rotationY: Math.PI / 2,
    targetKmh: 145,
    rewardCash: 1800,
  },
  {
    id: 'trap_beishan',
    nameZh: '北山街西湖测速门',
    nameEn: 'Beishan West Lake Speed Gate',
    x: -150,
    z: -225,
    rotationY: Math.PI / 2,
    targetKmh: 105,
    rewardCash: 1200,
  },
];

export interface SpeedTrapHit {
  trap: SpeedTrapDef;
  speedKmh: number;
  passedTarget: boolean;
  isNewRecord: boolean;
  rewardCash: number;
}

const TRAP_TRIGGER_RADIUS = 8.5;
const TRAP_TRIGGER_RADIUS_SQ = TRAP_TRIGGER_RADIUS * TRAP_TRIGGER_RADIUS;
const TRAP_COOLDOWN_SEC = 12;
const MIN_TRIGGER_SPEED_KMH = 15;
const FLASH_DURATION_SEC = 1.15;

const COLOR_CYAN = new THREE.Color(0x00e5ff);
const COLOR_JADE = new THREE.Color(0x1ee3cf);
const COLOR_AMBER = new THREE.Color(0xffb830);
const COLOR_WHITE = new THREE.Color(0xffffff);
const COLOR_LENS_IDLE = new THREE.Color(0xff3b5c);
const COLOR_TEMP = new THREE.Color();

interface TrapRuntime {
  def: SpeedTrapDef;
  group: THREE.Group;
  cooldown: number;
  flashTimer: number;
  flashPassed: boolean;
  neonMat: THREE.MeshStandardMaterial;
  lensMat: THREE.MeshStandardMaterial;
  laserMat: THREE.MeshBasicMaterial;
  strobeMat: THREE.MeshBasicMaterial;
  strobeHalos: THREE.Mesh[];
  signMat: THREE.MeshStandardMaterial;
}

/**
 * Resolves the clean roadside pillar half-span from ROADS so gantries frame
 * each arterial or bridge deck without encroaching on drivable lanes.
 */
function resolveGantryHalfSpan(trap: SpeedTrapDef): number {
  const isNorthSouthRoad = Math.abs(Math.cos(trap.rotationY)) > 0.5;
  let matchedWidth = 18;
  let isBridge = false;

  for (const road of ROADS) {
    const roadNS = Math.abs(road.x1 - road.x2) < 1;
    if (roadNS !== isNorthSouthRoad) continue;

    if (roadNS) {
      const minZ = Math.min(road.z1, road.z2);
      const maxZ = Math.max(road.z1, road.z2);
      if (Math.abs(trap.x - road.x1) <= 2 && trap.z >= minZ && trap.z <= maxZ) {
        matchedWidth = road.width;
        isBridge = Boolean(road.isBridge);
        break;
      }
    } else {
      const minX = Math.min(road.x1, road.x2);
      const maxX = Math.max(road.x1, road.x2);
      if (Math.abs(trap.z - road.z1) <= 2 && trap.x >= minX && trap.x <= maxX) {
        matchedWidth = road.width;
        isBridge = Boolean(road.isBridge);
        break;
      }
    }
  }

  // On elevated bridges, sit right on the outer girder edge; on ground roads, sit on the curb/sidewalk
  return isBridge ? matchedWidth * 0.5 + 0.2 : matchedWidth * 0.5 + 1.05;
}

/**
 * Creates a crisp procedural neon LED gantry signboard texture showing target speed.
 */
function createSignboardTexture(trap: SpeedTrapDef): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Deep obsidian LED panel backing
  ctx.fillStyle = '#070e19';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle scanlines
  ctx.fillStyle = 'rgba(0, 229, 255, 0.06)';
  for (let y = 0; y < canvas.height; y += 6) {
    ctx.fillRect(0, y, canvas.width, 2);
  }

  // Outer neon border
  ctx.strokeStyle = '#1ee3cf';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

  // Accent corner brackets
  ctx.fillStyle = '#ffb830';
  ctx.fillRect(10, 10, 22, 6);
  ctx.fillRect(canvas.width - 32, 10, 22, 6);
  ctx.fillRect(10, canvas.height - 16, 22, 6);
  ctx.fillRect(canvas.width - 32, canvas.height - 16, 22, 6);

  // Left section: title badge
  ctx.fillStyle = '#00e5ff';
  ctx.font = 'bold 28px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('⚡ 杭城霓虹测速', 26, 44);

  ctx.fillStyle = '#a8d8ea';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText('SPEED TRAP GATE', 28, 86);

  // Divider
  ctx.fillStyle = 'rgba(30, 227, 207, 0.45)';
  ctx.fillRect(284, 22, 3, 84);

  // Right section: target km/h
  ctx.fillStyle = '#ffb830';
  ctx.font = '900 50px "Orbitron", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${trap.targetKmh}`, 398, 54);

  ctx.fillStyle = '#1ee3cf';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('KM/H TARGET', 398, 96);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Creates a soft radial glow texture for camera flash bursts.
 */
function createFlashHaloTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.28, 'rgba(210, 255, 248, 0.85)');
  grad.addColorStop(0.6, 'rgba(30, 227, 207, 0.3)');
  grad.addColorStop(1, 'rgba(30, 227, 207, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Manages Hangzhou open-world side activities starting with illuminated
 * roadside Speed Trap Gantry Arches (杭城霓虹测速点).
 */
export class SideActivityManager {
  public readonly bestSpeeds: Record<string, number> = {};

  private readonly scene: THREE.Scene;
  private readonly root: THREE.Group;
  private readonly traps: TrapRuntime[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'HangzhouSpeedTraps';
    this.scene.add(this.root);

    this.buildAllSpeedTraps();
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  private trackTex<T extends THREE.Texture>(tex: T): T {
    this.textures.push(tex);
    return tex;
  }

  private buildAllSpeedTraps(): void {
    // Shared structural materials (zero road collision — visual scenery only)
    const pillarMetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x162030,
        metalness: 0.72,
        roughness: 0.32,
      })
    );
    const plinthMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2a3342,
        metalness: 0.25,
        roughness: 0.78,
      })
    );
    const cameraBodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0d131d,
        metalness: 0.8,
        roughness: 0.24,
      })
    );
    const trimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b4d66,
        metalness: 0.65,
        roughness: 0.35,
      })
    );

    const haloTex = createFlashHaloTexture();
    if (haloTex) this.trackTex(haloTex);

    // Shared reusable geometries
    const plinthGeo = this.trackGeo(new THREE.BoxGeometry(1.15, 0.9, 1.35));
    const pillarGeo = this.trackGeo(new THREE.BoxGeometry(0.62, 7.6, 0.78));
    const pillarFinGeo = this.trackGeo(new THREE.BoxGeometry(0.24, 6.4, 1.08));
    const pillarStripGeo = this.trackGeo(new THREE.BoxGeometry(0.12, 6.7, 0.22));
    const braceGeo = this.trackGeo(new THREE.BoxGeometry(2.2, 0.36, 0.48));
    const camHousingGeo = this.trackGeo(new THREE.BoxGeometry(0.75, 0.52, 0.96));
    const lensRingGeo = this.trackGeo(new THREE.CylinderGeometry(0.16, 0.19, 0.14, 16));
    lensRingGeo.rotateX(Math.PI / 2);
    const strobeGeo = this.trackGeo(new THREE.BoxGeometry(0.46, 0.2, 0.12));
    const haloGeo = this.trackGeo(new THREE.PlaneGeometry(4.4, 4.4));

    const clearanceY = 7.15;

    for (const def of SPEED_TRAPS) {
      const halfSpan = resolveGantryHalfSpan(def);
      const totalSpan = halfSpan * 2;
      const groundY = getTerrainHeightAt(def.x, def.z);

      const group = new THREE.Group();
      group.name = `SpeedTrap_${def.id}`;
      group.position.set(def.x, groundY, def.z);
      group.rotation.y = def.rotationY;

      // Per-trap dynamic emissive materials for independent pulse & flash feedback
      const neonMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x00e5ff,
          emissive: COLOR_CYAN.clone(),
          emissiveIntensity: 2.2,
          roughness: 0.2,
          metalness: 0.1,
        })
      );

      const lensMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xff4b6e,
          emissive: COLOR_LENS_IDLE.clone(),
          emissiveIntensity: 2.6,
          roughness: 0.15,
          metalness: 0.2,
        })
      );

      const laserMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x00e5ff,
          transparent: true,
          opacity: 0.26,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );

      const strobeMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          map: haloTex ?? undefined,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        })
      );

      const signTex = createSignboardTexture(def);
      if (signTex) this.trackTex(signTex);
      const signMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: signTex ?? undefined,
          emissive: new THREE.Color(0x9ff7ee),
          emissiveMap: signTex ?? undefined,
          emissiveIntensity: 1.35,
          roughness: 0.22,
          metalness: 0.1,
        })
      );

      // 1. Twin Roadside Pillars (left & right along local X)
      for (const side of [-1, 1] as const) {
        const px = side * halfSpan;

        const plinth = new THREE.Mesh(plinthGeo, plinthMat);
        plinth.position.set(px, 0.45, 0);
        group.add(plinth);

        const pillar = new THREE.Mesh(pillarGeo, pillarMetalMat);
        pillar.position.set(px, 4.1, 0);
        group.add(pillar);

        const fin = new THREE.Mesh(pillarFinGeo, trimMat);
        fin.position.set(px + side * 0.28, 3.85, 0);
        group.add(fin);

        // Glowing inner-edge vertical neon strips (visible from both approaches)
        const stripFront = new THREE.Mesh(pillarStripGeo, neonMat);
        stripFront.position.set(px - side * 0.34, 4.0, 0.28);
        group.add(stripFront);

        const stripBack = new THREE.Mesh(pillarStripGeo, neonMat);
        stripBack.position.set(px - side * 0.34, 4.0, -0.28);
        group.add(stripBack);

        // Diagonal cyber corner brace into overhead beam
        const brace = new THREE.Mesh(braceGeo, trimMat);
        brace.position.set(px - side * 1.05, clearanceY - 0.85, 0);
        brace.rotation.z = side * (Math.PI / 4);
        group.add(brace);
      }

      // 2. Overhead Aero Truss Beam + Digital Neon Light Bars
      const beamGeo = this.trackGeo(new THREE.BoxGeometry(totalSpan + 0.9, 0.82, 0.92));
      const beam = new THREE.Mesh(beamGeo, pillarMetalMat);
      beam.position.set(0, clearanceY + 0.42, 0);
      group.add(beam);

      const topBarGeo = this.trackGeo(new THREE.BoxGeometry(totalSpan + 0.4, 0.16, 1.04));
      const topBar = new THREE.Mesh(topBarGeo, neonMat);
      topBar.position.set(0, clearanceY + 0.88, 0);
      group.add(topBar);

      const bottomBarGeo = this.trackGeo(new THREE.BoxGeometry(totalSpan - 1.2, 0.14, 0.98));
      const bottomBar = new THREE.Mesh(bottomBarGeo, neonMat);
      bottomBar.position.set(0, clearanceY - 0.02, 0);
      group.add(bottomBar);

      // 3. Center Dual-Sided Overhead Digital Signboard
      const signWidth = Math.min(8.6, Math.max(6.2, totalSpan * 0.4));
      const signHeight = 1.65;
      const signFrameGeo = this.trackGeo(new THREE.BoxGeometry(signWidth + 0.28, signHeight + 0.24, 0.36));
      const signFrame = new THREE.Mesh(signFrameGeo, cameraBodyMat);
      signFrame.position.set(0, clearanceY + 1.12, 0);
      group.add(signFrame);

      const signFaceGeo = this.trackGeo(new THREE.PlaneGeometry(signWidth, signHeight));
      const signFront = new THREE.Mesh(signFaceGeo, signMat);
      signFront.position.set(0, clearanceY + 1.12, 0.195);
      group.add(signFront);

      const signBack = new THREE.Mesh(signFaceGeo, signMat);
      signBack.position.set(0, clearanceY + 1.12, -0.195);
      signBack.rotation.y = Math.PI;
      group.add(signBack);

      // 4. Twin Pulsing Speed Camera Pods + Bidirectional Lenses + Flash Halos
      const strobeHalos: THREE.Mesh[] = [];
      const podOffsets = [-totalSpan * 0.22, totalSpan * 0.22];
      for (const ox of podOffsets) {
        const pod = new THREE.Mesh(camHousingGeo, cameraBodyMat);
        pod.position.set(ox, clearanceY - 0.3, 0);
        group.add(pod);

        // Front & rear pulsing camera lenses
        for (const dir of [-1, 1] as const) {
          const lens = new THREE.Mesh(lensRingGeo, lensMat);
          lens.position.set(ox, clearanceY - 0.3, dir * 0.5);
          group.add(lens);

          const strobeBar = new THREE.Mesh(strobeGeo, neonMat);
          strobeBar.position.set(ox, clearanceY + 0.08, dir * 0.5);
          group.add(strobeBar);

          const halo = new THREE.Mesh(haloGeo, strobeMat);
          halo.position.set(ox, clearanceY - 0.22, dir * 0.65);
          halo.visible = false;
          group.add(halo);
          strobeHalos.push(halo);
        }
      }

      // 5. Subtle Holographic Ground Threshold Laser Line across the roadway
      const laserGeo = this.trackGeo(new THREE.PlaneGeometry(totalSpan - 1.1, 0.45));
      laserGeo.rotateX(-Math.PI / 2);
      const laserLine = new THREE.Mesh(laserGeo, laserMat);
      laserLine.position.set(0, 0.08, 0);
      group.add(laserLine);

      this.root.add(group);
      this.traps.push({
        def,
        group,
        cooldown: 0,
        flashTimer: 0,
        flashPassed: false,
        neonMat,
        lensMat,
        laserMat,
        strobeMat,
        strobeHalos,
        signMat,
      });
    }
  }

  /**
   * Animates gantry LEDs and detects vehicle pass-throughs.
   * Returns a SpeedTrapHit on trigger, or null otherwise.
   */
  public update(
    dt: number,
    elapsed: number,
    vehicleX: number,
    vehicleZ: number,
    speedKmh: number,
    isBoat: boolean,
    nightFactor: number
  ): SpeedTrapHit | null {
    const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
    const nf = Math.max(0, Math.min(1, Number.isFinite(nightFactor) ? nightFactor : 0.5));

    let triggeredHit: SpeedTrapHit | null = null;

    for (let i = 0; i < this.traps.length; i++) {
      const runtime = this.traps[i];
      const { def } = runtime;

      if (runtime.cooldown > 0) {
        runtime.cooldown = Math.max(0, runtime.cooldown - safeDt);
      }

      // Check high-speed pass-through within 8.5m (road vehicles only)
      if (!triggeredHit && !isBoat && runtime.cooldown <= 0 && speedKmh >= MIN_TRIGGER_SPEED_KMH) {
        const dx = vehicleX - def.x;
        const dz = vehicleZ - def.z;
        if (dx * dx + dz * dz <= TRAP_TRIGGER_RADIUS_SQ) {
          const measuredKmh = Math.round(speedKmh);
          const prevBest = this.bestSpeeds[def.id] ?? 0;
          const alreadyPassed = prevBest >= def.targetKmh;
          const passedTarget = measuredKmh >= def.targetKmh;
          const isNewRecord = measuredKmh > prevBest;

          if (isNewRecord) {
            this.bestSpeeds[def.id] = measuredKmh;
          }

          let rewardCash = 0;
          if (passedTarget) {
            if (!alreadyPassed) {
              rewardCash = def.rewardCash;
            } else if (isNewRecord) {
              rewardCash = Math.round(def.rewardCash * 0.5);
            } else {
              rewardCash = Math.round(def.rewardCash * 0.2);
            }
          }

          runtime.cooldown = TRAP_COOLDOWN_SEC;
          runtime.flashTimer = FLASH_DURATION_SEC;
          runtime.flashPassed = passedTarget;

          triggeredHit = {
            trap: def,
            speedKmh: measuredKmh,
            passedTarget,
            isNewRecord,
            rewardCash,
          };
        }
      }

      // Animate gantry LEDs, pulsing camera lenses, and trigger camera strobe flash
      const isMastered = (this.bestSpeeds[def.id] ?? 0) >= def.targetKmh;
      const baseColor = isMastered ? COLOR_JADE : COLOR_CYAN;
      const phase = elapsed * 2.8 + i * 1.15;
      const breathe = 0.5 + 0.5 * Math.sin(phase);
      const lensPulse = 0.5 + 0.5 * Math.sin(elapsed * 5.2 + i * 0.9);
      const nightBoost = 0.9 + nf * 1.15;

      if (runtime.flashTimer > 0) {
        runtime.flashTimer = Math.max(0, runtime.flashTimer - safeDt);
        const progress = runtime.flashTimer / FLASH_DURATION_SEC; // 1 -> 0
        // Double-strobe envelope mimicking high-speed road radar camera flash
        const strobePulse = progress > 0.72 ? 1.0 : progress > 0.52 ? 0.35 : progress * 1.4;
        const accentTarget = runtime.flashPassed ? COLOR_JADE : COLOR_AMBER;

        COLOR_TEMP.copy(accentTarget).lerp(COLOR_WHITE, Math.min(1, strobePulse * 0.85));
        runtime.neonMat.color.copy(COLOR_TEMP);
        runtime.neonMat.emissive.copy(COLOR_TEMP);
        runtime.neonMat.emissiveIntensity = (2.4 + strobePulse * 6.5) * nightBoost;

        runtime.lensMat.color.copy(COLOR_WHITE);
        runtime.lensMat.emissive.copy(COLOR_TEMP);
        runtime.lensMat.emissiveIntensity = 4.0 + strobePulse * 7.0;

        runtime.laserMat.color.copy(COLOR_TEMP);
        runtime.laserMat.opacity = Math.min(0.95, 0.35 + strobePulse * 0.6);

        runtime.signMat.emissiveIntensity = 1.6 + strobePulse * 2.2;

        runtime.strobeMat.color.copy(COLOR_TEMP);
        runtime.strobeMat.opacity = Math.min(0.95, strobePulse * 0.95);
        const haloScale = 0.7 + (1 - progress) * 1.45;
        for (const halo of runtime.strobeHalos) {
          halo.visible = runtime.flashTimer > 0.01;
          halo.scale.setScalar(haloScale);
        }
      } else {
        // Calm idle/cooldown neon animation
        const onCooldown = runtime.cooldown > 0;
        if (onCooldown) {
          COLOR_TEMP.copy(baseColor).lerp(COLOR_AMBER, 0.25);
        } else {
          COLOR_TEMP.copy(baseColor);
        }

        runtime.neonMat.color.copy(COLOR_TEMP);
        runtime.neonMat.emissive.copy(COLOR_TEMP);
        runtime.neonMat.emissiveIntensity = (1.35 + breathe * 0.95) * nightBoost;

        // Camera optical lens pulses crimson-amber when armed, jade when mastered
        if (isMastered) {
          runtime.lensMat.color.copy(COLOR_JADE);
          runtime.lensMat.emissive.copy(COLOR_JADE);
        } else {
          runtime.lensMat.color.copy(COLOR_LENS_IDLE);
          runtime.lensMat.emissive.copy(COLOR_LENS_IDLE);
        }
        runtime.lensMat.emissiveIntensity = (1.4 + lensPulse * 2.2) * nightBoost;

        runtime.laserMat.color.copy(COLOR_TEMP);
        runtime.laserMat.opacity = (0.14 + breathe * 0.14) * (0.7 + nf * 0.65);

        runtime.signMat.emissiveIntensity = 0.95 + nf * 0.95;

        if (runtime.strobeMat.opacity > 0) {
          runtime.strobeMat.opacity = 0;
          for (const halo of runtime.strobeHalos) {
            halo.visible = false;
          }
        }
      }
    }

    return triggeredHit;
  }

  /**
   * Returns how many unique Hangzhou speed traps have met or exceeded their target speed.
   */
  public getTotalPassed(): number {
    let count = 0;
    for (const trap of SPEED_TRAPS) {
      if ((this.bestSpeeds[trap.id] ?? 0) >= trap.targetKmh) {
        count++;
      }
    }
    return count;
  }

  public dispose(): void {
    this.scene.remove(this.root);
    for (const geo of this.geometries) {
      geo.dispose();
    }
    for (const mat of this.materials) {
      mat.dispose();
    }
    for (const tex of this.textures) {
      tex.dispose();
    }
    this.traps.length = 0;
    this.geometries.length = 0;
    this.materials.length = 0;
    this.textures.length = 0;
  }
}

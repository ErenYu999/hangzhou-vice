import * as THREE from 'three';
import type { ParticleSystem } from '../engine/ParticleSystem';
import {
  getTerrainHeightAt,
  isWaterAt,
  ROADS,
  STUNT_RAMPS,
  WORLD_HALF_SIZE,
} from '../world/hangzhouData';

export interface ChaosUpdateResult {
  chopperActive: boolean;
  chopperDistance: number;
  propsSmashed: number;
}

type ChopperState = 'inactive' | 'active' | 'departing';
type DynamicPropKind =
  | 'cone'
  | 'barrier'
  | 'crate'
  | 'roadblock_barricade'
  | 'roadblock_cone';
type DynamicPropState = 'intact' | 'flying' | 'settled';

interface DynamicProp {
  mesh: THREE.Group;
  kind: DynamicPropKind;
  homeX: number;
  homeY: number;
  homeZ: number;
  homeYaw: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  angVx: number;
  angVy: number;
  angVz: number;
  radius: number;
  halfHeight: number;
  massFactor: number;
  state: DynamicPropState;
  respawnTimer: number;
  popInTimer: number;
  isRoadblock: boolean;
}

interface PropPlacement {
  x: number;
  z: number;
  yaw: number;
  kind: 'cone' | 'barrier' | 'crate';
}

interface RoadblockBeacon {
  redBulbMat: THREE.MeshBasicMaterial;
  blueBulbMat: THREE.MeshBasicMaterial;
  redHalo: THREE.Mesh;
  blueHalo: THREE.Mesh;
  redHaloMat: THREE.MeshBasicMaterial;
  blueHaloMat: THREE.MeshBasicMaterial;
}

const PROP_RESPAWN_SECONDS = 40.0;
const CHOPPER_TARGET_ALTITUDE = 34.0;
const ROADBLOCK_AHEAD_DISTANCE = 65.0;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function lerpAngle(current: number, target: number, alpha: number): number {
  return current + wrapAngle(target - current) * clamp(alpha, 0, 1);
}

/**
 * Generates a soft vertical-fade volumetric beam canvas texture for the helicopter searchlight cone.
 * Top of canvas (v = 1) sits at the chin lens; bottom (v = 0) fades smoothly near the ground.
 */
function createSearchlightBeamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0.0, 'rgba(235, 250, 255, 0.0)');
    grad.addColorStop(0.04, 'rgba(240, 252, 255, 0.92)');
    grad.addColorStop(0.24, 'rgba(215, 244, 255, 0.54)');
    grad.addColorStop(0.65, 'rgba(195, 236, 255, 0.28)');
    grad.addColorStop(0.92, 'rgba(185, 232, 255, 0.10)');
    grad.addColorStop(1.0, 'rgba(180, 230, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a luminous radial spotlight disc texture for the ground projection under the searchlight.
 */
function createGroundSpotlightTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.98)');
    grad.addColorStop(0.32, 'rgba(235, 250, 255, 0.72)');
    grad.addColorStop(0.58, 'rgba(195, 238, 255, 0.34)');
    grad.addColorStop(0.74, 'rgba(220, 248, 255, 0.26)');
    grad.addColorStop(0.84, 'rgba(160, 224, 255, 0.08)');
    grad.addColorStop(1.0, 'rgba(150, 220, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a crisp diagonal hazard stripe canvas texture for construction barriers.
 */
function createHazardStripeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#ff571a';
    for (let x = -64; x < 320; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 64);
      ctx.lineTo(x + 24, 64);
      ctx.lineTo(x + 56, 0);
      ctx.lineTo(x + 32, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(12, 20, 34, 0.22)';
    ctx.fillRect(0, 0, 256, 6);
    ctx.fillRect(0, 58, 256, 6);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a Hangzhou Police ("杭城警务 / POLICE") barricade board texture with reflective chevrons.
 */
function createPoliceBarricadeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0c2142';
    ctx.fillRect(0, 0, 512, 128);

    // Top & bottom reflective white-cyan stripes
    ctx.fillStyle = '#eef5ff';
    ctx.fillRect(0, 0, 512, 20);
    ctx.fillRect(0, 108, 512, 20);

    // Diagonal navy-blue/red reflective chevrons along the strips
    for (let x = -32; x < 544; x += 42) {
      ctx.fillStyle = '#1868f0';
      ctx.beginPath();
      ctx.moveTo(x, 20);
      ctx.lineTo(x + 18, 20);
      ctx.lineTo(x + 32, 0);
      ctx.lineTo(x + 14, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ff2640';
      ctx.beginPath();
      ctx.moveTo(x, 128);
      ctx.lineTo(x + 18, 128);
      ctx.lineTo(x + 32, 108);
      ctx.lineTo(x + 14, 108);
      ctx.closePath();
      ctx.fill();
    }

    // Center police lettering
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('警 戒 路 障  POLICE', 256, 65);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Curated 42 roadside & corner prop placements across Hangzhou.
 * Every position sits cleanly on road shoulders / intersection curbs (outside AI lane offsets ±3.1m)
 * and verified off-water.
 */
function buildRoadsidePropPlacements(): PropPlacement[] {
  return [
    // --- Hubin In77 & Yan'an Rd corners (x = 0, 82) ---
    { x: 9.8, z: -70.5, yaw: 0.2, kind: 'cone' },
    { x: 10.6, z: -67.8, yaw: -0.15, kind: 'cone' },
    { x: 9.8, z: 18.5, yaw: Math.PI * 0.5, kind: 'barrier' },
    { x: 10.5, z: 41.2, yaw: 0.35, kind: 'crate' },
    { x: 71.2, z: -90.2, yaw: 0.0, kind: 'cone' },
    { x: 71.4, z: -69.5, yaw: 0.4, kind: 'barrier' },
    { x: 92.8, z: -69.8, yaw: -0.25, kind: 'cone' },
    { x: 92.5, z: -40.0, yaw: Math.PI * 0.5, kind: 'barrier' },
    { x: 71.4, z: 19.2, yaw: 0.1, kind: 'cone' },
    { x: 92.8, z: 41.0, yaw: -0.3, kind: 'crate' },
    { x: 92.6, z: 43.2, yaw: 0.5, kind: 'cone' },
    { x: 71.5, z: 149.2, yaw: 0.2, kind: 'barrier' },

    // --- Hefang Ancient Street night market edges (z = 232, halfWidth = 6.5m) ---
    { x: 24.0, z: 224.6, yaw: 0.12, kind: 'crate' },
    { x: 27.2, z: 224.8, yaw: -0.25, kind: 'crate' },
    { x: 46.0, z: 239.4, yaw: 0.08, kind: 'crate' },
    { x: 65.5, z: 224.6, yaw: -0.18, kind: 'crate' },
    { x: 99.0, z: 239.3, yaw: 0.22, kind: 'crate' },
    { x: 118.5, z: 224.6, yaw: -0.1, kind: 'crate' },
    { x: 142.0, z: 239.4, yaw: 0.3, kind: 'crate' },
    { x: 158.0, z: 224.7, yaw: 0.0, kind: 'cone' },

    // --- Zhonghe Ave & Qianjiang CBD corners (x = 172, 262) ---
    { x: 161.2, z: -90.0, yaw: 0.0, kind: 'barrier' },
    { x: 182.8, z: -69.6, yaw: 0.3, kind: 'cone' },
    { x: 182.8, z: -66.8, yaw: -0.1, kind: 'cone' },
    { x: 161.4, z: 41.2, yaw: 0.15, kind: 'cone' },
    { x: 182.6, z: 149.0, yaw: Math.PI * 0.5, kind: 'barrier' },
    { x: 252.2, z: -89.8, yaw: 0.0, kind: 'barrier' },
    { x: 271.8, z: -69.6, yaw: 0.45, kind: 'cone' },
    { x: 272.0, z: 19.2, yaw: -0.2, kind: 'barrier' },
    { x: 252.2, z: 41.0, yaw: 0.1, kind: 'cone' },
    { x: 271.8, z: 149.4, yaw: 0.35, kind: 'crate' },

    // --- Riverfront Blvd & Qiantang Bridge approaches (x = 352, halfWidth = 10m) ---
    { x: 340.5, z: -89.5, yaw: 0.0, kind: 'cone' },
    { x: 340.5, z: -86.6, yaw: 0.25, kind: 'cone' },
    { x: 340.6, z: 19.0, yaw: Math.PI * 0.5, kind: 'barrier' },
    { x: 340.6, z: 41.5, yaw: -0.15, kind: 'cone' },
    { x: 340.6, z: 149.2, yaw: 0.0, kind: 'barrier' },
    { x: 340.6, z: 304.2, yaw: 0.2, kind: 'cone' },

    // --- Binjiang Tech Park & Jiangnan Blvd (z = 315) ---
    { x: 92.6, z: 304.2, yaw: -0.2, kind: 'crate' },
    { x: 182.6, z: 325.8, yaw: 0.0, kind: 'barrier' },
    { x: 271.8, z: 304.5, yaw: 0.4, kind: 'cone' },

    // --- Beishan St, Nanshan Rd & Olympic Blvd outer corners ---
    { x: 71.5, z: -215.2, yaw: 0.0, kind: 'cone' },
    { x: -16.0, z: 169.8, yaw: 0.25, kind: 'crate' },
    { x: 461.8, z: -155.2, yaw: Math.PI * 0.5, kind: 'barrier' },
  ];
}

/**
 * GTA6-Intensity Police Chopper (with volumetric night searchlight),
 * Dynamic Police Roadblocks (Wanted >= 2★), and 42 Destructible Hangzhou Street Props.
 */
export class PoliceAndChaosSystem {
  private readonly rootGroup: THREE.Group;

  // --- Shared disposable assets ---
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];

  // --- 1. Hangzhou Police Helicopter (杭城警航直升机) ---
  private readonly chopperGroup: THREE.Group;
  private readonly mainRotorGroup: THREE.Group;
  private readonly tailRotorGroup: THREE.Group;
  private readonly chinGimbalLocal = new THREE.Vector3(0, -1.08, 3.05);
  private readonly redStrobeMat: THREE.MeshBasicMaterial;
  private readonly blueStrobeMat: THREE.MeshBasicMaterial;
  private readonly redStrobeHalo: THREE.Mesh;
  private readonly blueStrobeHalo: THREE.Mesh;
  private readonly tailBeaconMat: THREE.MeshBasicMaterial;
  private readonly bellyStrobeLight: THREE.PointLight;
  private readonly rotorBlurMat: THREE.MeshBasicMaterial;

  // Volumetric searchlight cone + ground spotlight disc
  private readonly searchlightBeamGroup: THREE.Group;
  private readonly outerBeamMat: THREE.MeshBasicMaterial;
  private readonly innerBeamMat: THREE.MeshBasicMaterial;
  private readonly lensFlareMesh: THREE.Mesh;
  private readonly lensFlareMat: THREE.MeshBasicMaterial;
  private readonly groundSpotGroup: THREE.Group;
  private readonly groundSpotOuterMat: THREE.MeshBasicMaterial;
  private readonly groundSpotInnerMat: THREE.MeshBasicMaterial;

  private chopperState: ChopperState = 'inactive';
  private chopperX = 0;
  private chopperY = 55;
  private chopperZ = 0;
  private chopperVx = 0;
  private chopperVy = 0;
  private chopperVz = 0;
  private chopperYaw = 0;
  private chopperPitch = 0;
  private chopperRoll = 0;
  private orbitAngle = 0;
  private orbitDir = 1;
  private orbitFlipTimer = 18;
  private departDirX = 1;
  private departDirZ = 0;
  private departTimer = 0;
  private spotX = 0;
  private spotY = 0;
  private spotZ = 0;
  private searchlightAlpha = 0;

  // --- 2. Destructible Roadside Props (42 props) ---
  private readonly roadsideProps: DynamicProp[] = [];
  private readonly barrierBeaconMats: THREE.MeshBasicMaterial[] = [];

  // --- 3. Dynamic Police Roadblock (2 barricades + 4 cones) ---
  private readonly roadblockProps: DynamicProp[] = [];
  private readonly roadblockBeacons: RoadblockBeacon[] = [];
  private roadblockActive = false;
  private roadblockOriginX = 0;
  private roadblockOriginZ = 0;
  private roadblockDirX = 0;
  private roadblockDirZ = 1;
  private roadblockCooldown = 1.5;
  private roadblockDismissTimer = 0;

  // Persistent player heading estimate when player brakes to zero
  private lastPlayerDirX = 0;
  private lastPlayerDirZ = 1;

  // Scratch vectors (zero per-frame GC allocations)
  private readonly scratchGimbalWorld = new THREE.Vector3();
  private readonly scratchSpotTarget = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    this.rootGroup = new THREE.Group();
    this.rootGroup.name = 'PoliceAndChaosRoot';
    scene.add(this.rootGroup);

    // Build shared textures
    const beamTex = this.trackTex(createSearchlightBeamTexture());
    const spotTex = this.trackTex(createGroundSpotlightTexture());
    const hazardTex = this.trackTex(createHazardStripeTexture());
    const policeTex = this.trackTex(createPoliceBarricadeTexture());

    // Build Police Helicopter + Volumetric Searchlight
    const heliBuilt = this.buildPoliceHelicopter(beamTex, spotTex);
    this.chopperGroup = heliBuilt.chopperGroup;
    this.mainRotorGroup = heliBuilt.mainRotorGroup;
    this.tailRotorGroup = heliBuilt.tailRotorGroup;
    this.redStrobeMat = heliBuilt.redStrobeMat;
    this.blueStrobeMat = heliBuilt.blueStrobeMat;
    this.redStrobeHalo = heliBuilt.redStrobeHalo;
    this.blueStrobeHalo = heliBuilt.blueStrobeHalo;
    this.tailBeaconMat = heliBuilt.tailBeaconMat;
    this.bellyStrobeLight = heliBuilt.bellyStrobeLight;
    this.rotorBlurMat = heliBuilt.rotorBlurMat;
    this.searchlightBeamGroup = heliBuilt.searchlightBeamGroup;
    this.outerBeamMat = heliBuilt.outerBeamMat;
    this.innerBeamMat = heliBuilt.innerBeamMat;
    this.lensFlareMesh = heliBuilt.lensFlareMesh;
    this.lensFlareMat = heliBuilt.lensFlareMat;
    this.groundSpotGroup = heliBuilt.groundSpotGroup;
    this.groundSpotOuterMat = heliBuilt.groundSpotOuterMat;
    this.groundSpotInnerMat = heliBuilt.groundSpotInnerMat;

    this.chopperGroup.visible = false;
    this.searchlightBeamGroup.visible = false;
    this.lensFlareMesh.visible = false;
    this.groundSpotGroup.visible = false;

    this.rootGroup.add(this.chopperGroup);
    this.rootGroup.add(this.searchlightBeamGroup);
    this.rootGroup.add(this.lensFlareMesh);
    this.rootGroup.add(this.groundSpotGroup);

    // Build 42 Destructible Roadside Props across Hangzhou
    this.buildRoadsideProps(hazardTex);

    // Build Dynamic Police Roadblock pool (2 barricades + 4 cones)
    this.buildRoadblockPool(policeTex);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private trackTex<T extends THREE.Texture>(t: T): T {
    this.textures.push(t);
    return t;
  }

  private buildPoliceHelicopter(
    beamTex: THREE.CanvasTexture,
    spotTex: THREE.CanvasTexture,
  ) {
    const chopperGroup = new THREE.Group();
    chopperGroup.rotation.order = 'YXZ';

    const whiteMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf4f7fc,
        roughness: 0.3,
        metalness: 0.25,
      }),
    );
    const navyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0c2142,
        roughness: 0.32,
        metalness: 0.35,
      }),
    );
    const cyanStripeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1ee3cf,
        emissive: 0x0a5e63,
        emissiveIntensity: 0.55,
        roughness: 0.25,
        metalness: 0.4,
      }),
    );
    const darkMetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1a202c,
        roughness: 0.42,
        metalness: 0.72,
      }),
    );
    const glassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0a253a,
        emissive: 0x09354d,
        emissiveIntensity: 0.35,
        roughness: 0.12,
        metalness: 0.85,
      }),
    );
    const bladeTipMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xffe04a }),
    );

    // --- Main Fuselage (local +Z = forward nose) ---
    // Upper white cabin
    const cabinMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(2.35, 1.35, 4.35)),
      whiteMat,
    );
    cabinMesh.position.set(0, 0.25, 0.15);
    cabinMesh.castShadow = true;
    chopperGroup.add(cabinMesh);

    // Lower navy police belly
    const bellyMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(2.26, 0.76, 4.7)),
      navyMat,
    );
    bellyMesh.position.set(0, -0.62, 0.3);
    chopperGroup.add(bellyMesh);

    // Sleek police accent stripes along cabin sides
    const stripeGeo = this.trackGeo(new THREE.BoxGeometry(2.41, 0.16, 4.25));
    const stripeMesh = new THREE.Mesh(stripeGeo, cyanStripeMat);
    stripeMesh.position.set(0, -0.18, 0.15);
    chopperGroup.add(stripeMesh);

    // Tapered nose cone & chin
    const noseLower = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.62, 1.18, 1.85, 12)),
      navyMat,
    );
    noseLower.rotation.x = Math.PI * 0.5;
    noseLower.scale.set(1.0, 1.0, 0.68);
    noseLower.position.set(0, -0.35, 3.05);
    chopperGroup.add(noseLower);

    // Tinted bubble cockpit canopy
    const cockpitDome = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(1.26, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6)),
      glassMat,
    );
    cockpitDome.scale.set(0.94, 0.88, 1.48);
    cockpitDome.position.set(0, -0.04, 2.05);
    chopperGroup.add(cockpitDome);

    // Side tinted observation windows
    const sideWinMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(2.39, 0.68, 2.05)),
      glassMat,
    );
    sideWinMesh.position.set(0, 0.34, 0.72);
    chopperGroup.add(sideWinMesh);

    // Top twin-turbine engine housing + exhausts
    const engineDeck = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.42, 0.68, 3.05)),
      whiteMat,
    );
    engineDeck.position.set(0, 1.16, -0.35);
    chopperGroup.add(engineDeck);

    const intakeGeo = this.trackGeo(new THREE.CylinderGeometry(0.22, 0.25, 0.85, 10));
    intakeGeo.rotateX(Math.PI * 0.5);
    for (const side of [-0.42, 0.42]) {
      const exhaust = new THREE.Mesh(intakeGeo, darkMetalMat);
      exhaust.position.set(side, 1.18, -1.92);
      chopperGroup.add(exhaust);
    }

    // Nose chin FLIR / Searchlight Gimbal Pod
    const gimbalMesh = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.36, 12, 10)),
      darkMetalMat,
    );
    gimbalMesh.position.copy(this.chinGimbalLocal);
    chopperGroup.add(gimbalMesh);

    const lensGlass = new THREE.Mesh(
      this.trackGeo(new THREE.CircleGeometry(0.26, 12)),
      this.trackMat(new THREE.MeshBasicMaterial({ color: 0xe6fbff })),
    );
    lensGlass.position.set(0, -1.16, 3.36);
    lensGlass.rotation.x = 0.45;
    chopperGroup.add(lensGlass);

    // --- Landing Skids & Diagonal Struts ---
    const skidTubeGeo = this.trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 4.9, 8));
    skidTubeGeo.rotateX(Math.PI * 0.5);
    const skidTipGeo = this.trackGeo(new THREE.CylinderGeometry(0.08, 0.085, 0.65, 8));
    const strutGeo = this.trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 1.18, 6));

    for (const side of [-1, 1]) {
      const skid = new THREE.Mesh(skidTubeGeo, darkMetalMat);
      skid.position.set(side * 1.42, -1.62, 0.45);
      chopperGroup.add(skid);

      const tip = new THREE.Mesh(skidTipGeo, darkMetalMat);
      tip.position.set(side * 1.42, -1.42, 3.06);
      tip.rotation.x = Math.PI * 0.34;
      chopperGroup.add(tip);

      for (const sz of [-0.95, 1.55]) {
        const strut = new THREE.Mesh(strutGeo, darkMetalMat);
        strut.position.set(side * 1.12, -1.16, sz);
        strut.rotation.z = side * 0.44;
        chopperGroup.add(strut);
      }
    }

    // --- Tapered Tail Boom, Stabilizers & Tail Fin ---
    const tailBoom = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.24, 0.58, 5.4, 10)),
      whiteMat,
    );
    tailBoom.rotation.x = Math.PI * 0.5;
    tailBoom.position.set(0, 0.12, -4.55);
    chopperGroup.add(tailBoom);

    const tailStripe = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.35, 0.42, 1.5, 10)),
      navyMat,
    );
    tailStripe.rotation.x = Math.PI * 0.5;
    tailStripe.position.set(0, 0.12, -5.2);
    chopperGroup.add(tailStripe);

    // Horizontal tailplane
    const hStab = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(2.3, 0.09, 0.62)),
      navyMat,
    );
    hStab.position.set(0, 0.15, -5.35);
    chopperGroup.add(hStab);

    // Swept vertical tail fin
    const vFin = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.16, 1.95, 0.95)),
      navyMat,
    );
    vFin.position.set(0, 0.78, -7.15);
    vFin.rotation.x = -0.26;
    chopperGroup.add(vFin);

    // Tail fin top anti-collision strobe
    const tailBeaconMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xff2238 }),
    );
    const tailBeacon = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.14, 8, 8)),
      tailBeaconMat,
    );
    tailBeacon.position.set(0, 1.78, -7.42);
    chopperGroup.add(tailBeacon);

    // Fast-spinning 2-blade Tail Rotor
    const tailRotorGroup = new THREE.Group();
    tailRotorGroup.position.set(0.28, 0.85, -7.18);
    const tailHub = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.12, 0.12, 0.16, 8)),
      darkMetalMat,
    );
    tailHub.rotation.z = Math.PI * 0.5;
    tailRotorGroup.add(tailHub);

    const tailBlade = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.05, 1.85, 0.18)),
      darkMetalMat,
    );
    tailRotorGroup.add(tailBlade);

    const tailTipGeo = this.trackGeo(new THREE.BoxGeometry(0.06, 0.22, 0.19));
    for (const ty of [-0.82, 0.82]) {
      const tt = new THREE.Mesh(tailTipGeo, bladeTipMat);
      tt.position.set(0, ty, 0);
      tailRotorGroup.add(tt);
    }
    chopperGroup.add(tailRotorGroup);

    // --- Main Rotor Mast + 4-Blade Main Rotor + High-RPM Blur Disc ---
    const rotorMast = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 0.72, 10)),
      darkMetalMat,
    );
    rotorMast.position.set(0, 1.72, 0.0);
    chopperGroup.add(rotorMast);

    const mainRotorGroup = new THREE.Group();
    mainRotorGroup.position.set(0, 2.04, 0.0);

    const mainHub = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.38, 0.34, 0.24, 10)),
      darkMetalMat,
    );
    mainRotorGroup.add(mainHub);

    const bladeGeo = this.trackGeo(new THREE.BoxGeometry(0.32, 0.06, 5.4));
    const tipGeo = this.trackGeo(new THREE.BoxGeometry(0.33, 0.07, 0.45));
    for (let i = 0; i < 4; i++) {
      const bladeHolder = new THREE.Group();
      bladeHolder.rotation.y = (i * Math.PI) / 2;

      const blade = new THREE.Mesh(bladeGeo, darkMetalMat);
      blade.position.set(0, 0, 2.85);
      bladeHolder.add(blade);

      const tip = new THREE.Mesh(tipGeo, bladeTipMat);
      tip.position.set(0, 0, 5.38);
      bladeHolder.add(tip);

      mainRotorGroup.add(bladeHolder);
    }

    // Subtle translucent spinning rotor disc
    const rotorBlurMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xdbe8f8,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const rotorDisc = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.65, 5.6, 32)),
      rotorBlurMat,
    );
    rotorDisc.rotation.x = -Math.PI * 0.5;
    rotorDisc.position.y = -0.02;
    mainRotorGroup.add(rotorDisc);
    chopperGroup.add(mainRotorGroup);

    // --- Flashing Red/Blue Belly Police Strobe Pod ---
    const redStrobeMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xff1e38 }),
    );
    const blueStrobeMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0x1e84ff }),
    );
    const haloGeo = this.trackGeo(new THREE.SphereGeometry(0.55, 10, 8));
    const bulbGeo = this.trackGeo(new THREE.SphereGeometry(0.18, 8, 8));

    const redBulb = new THREE.Mesh(bulbGeo, redStrobeMat);
    redBulb.position.set(-0.52, -1.04, 0.35);
    chopperGroup.add(redBulb);

    const blueBulb = new THREE.Mesh(bulbGeo, blueStrobeMat);
    blueBulb.position.set(0.52, -1.04, 0.35);
    chopperGroup.add(blueBulb);

    const redStrobeHalo = new THREE.Mesh(
      haloGeo,
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xff2040,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    redStrobeHalo.position.copy(redBulb.position);
    chopperGroup.add(redStrobeHalo);

    const blueStrobeHalo = new THREE.Mesh(
      haloGeo,
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x1c84ff,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    blueStrobeHalo.position.copy(blueBulb.position);
    chopperGroup.add(blueStrobeHalo);

    // Lightweight under-fuselage alternating police strobe PointLight
    const bellyStrobeLight = new THREE.PointLight(0xff2040, 8, 22, 1.8);
    bellyStrobeLight.position.set(0, -1.35, 0.35);
    chopperGroup.add(bellyStrobeLight);

    // --- Volumetric Searchlight Cone (Apex at local origin, extends along +Z to 1.0) ---
    const searchlightBeamGroup = new THREE.Group();

    const coneGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 1.0, 1.0, 24, 1, true));
    coneGeo.translate(0, -0.5, 0);
    coneGeo.rotateX(-Math.PI * 0.5);

    const outerBeamMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: beamTex,
        color: 0xdaf4ff,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const outerCone = new THREE.Mesh(coneGeo, outerBeamMat);
    outerCone.frustumCulled = false;
    searchlightBeamGroup.add(outerCone);

    const innerBeamMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: beamTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const innerCone = new THREE.Mesh(coneGeo, innerBeamMat);
    innerCone.scale.set(0.46, 0.46, 1.0);
    innerCone.frustumCulled = false;
    searchlightBeamGroup.add(innerCone);

    // Dazzling nose searchlight lens flare glow
    const lensFlareMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xeefbff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const lensFlareMesh = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.85, 10, 10)),
      lensFlareMat,
    );
    lensFlareMesh.frustumCulled = false;

    // --- Ground Spotlight Disc (soft outer halo + crisp bright core) ---
    const groundSpotGroup = new THREE.Group();
    const spotPlaneGeo = this.trackGeo(new THREE.PlaneGeometry(1, 1));
    spotPlaneGeo.rotateX(-Math.PI * 0.5);

    const groundSpotOuterMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: spotTex,
        color: 0xdaf5ff,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    const spotOuter = new THREE.Mesh(spotPlaneGeo, groundSpotOuterMat);
    spotOuter.scale.set(14.5, 1, 14.5);
    spotOuter.frustumCulled = false;
    groundSpotGroup.add(spotOuter);

    const groundSpotInnerMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: spotTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      }),
    );
    const spotInner = new THREE.Mesh(spotPlaneGeo, groundSpotInnerMat);
    spotInner.position.y = 0.02;
    spotInner.scale.set(7.4, 1, 7.4);
    spotInner.frustumCulled = false;
    groundSpotGroup.add(spotInner);

    return {
      chopperGroup,
      mainRotorGroup,
      tailRotorGroup,
      redStrobeMat,
      blueStrobeMat,
      redStrobeHalo,
      blueStrobeHalo,
      tailBeaconMat,
      bellyStrobeLight,
      rotorBlurMat,
      searchlightBeamGroup,
      outerBeamMat,
      innerBeamMat,
      lensFlareMesh,
      lensFlareMat,
      groundSpotGroup,
      groundSpotOuterMat,
      groundSpotInnerMat,
    };
  }

  private buildRoadsideProps(hazardTex: THREE.CanvasTexture): void {
    // Shared materials & geometries for all 42 roadside props
    const coneOrangeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff5a18,
        emissive: 0x5c1800,
        emissiveIntensity: 0.25,
        roughness: 0.42,
        metalness: 0.05,
      }),
    );
    const coneWhiteMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0x708090,
        emissiveIntensity: 0.35,
        roughness: 0.3,
        metalness: 0.1,
      }),
    );
    const rubberBaseMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e242e,
        roughness: 0.85,
        metalness: 0.05,
      }),
    );
    const barrierBoardMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: hazardTex,
        roughness: 0.45,
        metalness: 0.18,
      }),
    );
    const steelLegMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b4454,
        roughness: 0.5,
        metalness: 0.65,
      }),
    );
    const crateWoodMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb97c46,
        roughness: 0.82,
        metalness: 0.04,
      }),
    );
    const crateTrimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7d4c24,
        roughness: 0.86,
        metalness: 0.04,
      }),
    );
    const crateGoodsMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x26b888,
        emissive: 0x0a3826,
        emissiveIntensity: 0.18,
        roughness: 0.6,
        metalness: 0.05,
      }),
    );
    const crateRedClothMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd9383a,
        emissive: 0x3a0c0e,
        emissiveIntensity: 0.22,
        roughness: 0.68,
        metalness: 0.04,
      }),
    );

    const coneBaseGeo = this.trackGeo(new THREE.BoxGeometry(0.62, 0.09, 0.62));
    const coneBodyGeo = this.trackGeo(new THREE.ConeGeometry(0.24, 0.88, 10));
    const coneBand1Geo = this.trackGeo(new THREE.CylinderGeometry(0.115, 0.155, 0.15, 10));
    const coneBand2Geo = this.trackGeo(new THREE.CylinderGeometry(0.175, 0.21, 0.14, 10));

    const barrierBoardGeo = this.trackGeo(new THREE.BoxGeometry(2.15, 0.42, 0.14));
    const barrierLegGeo = this.trackGeo(new THREE.BoxGeometry(0.1, 1.04, 0.1));
    const barrierLampGeo = this.trackGeo(new THREE.SphereGeometry(0.11, 8, 8));

    const crateMainGeo = this.trackGeo(new THREE.BoxGeometry(1.08, 0.86, 1.08));
    const crateBandGeo = this.trackGeo(new THREE.BoxGeometry(1.13, 0.14, 1.13));
    const crateTopGeo = this.trackGeo(new THREE.BoxGeometry(0.84, 0.24, 0.84));

    const placements = buildRoadsidePropPlacements();

    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      if (isWaterAt(p.x, p.z)) continue;

      const mesh = new THREE.Group();
      let radius = 0.65;
      let halfHeight = 0.45;
      let massFactor = 1.2;

      if (p.kind === 'cone') {
        const base = new THREE.Mesh(coneBaseGeo, rubberBaseMat);
        base.position.y = 0.045;
        mesh.add(base);

        const body = new THREE.Mesh(coneBodyGeo, coneOrangeMat);
        body.position.y = 0.48;
        mesh.add(body);

        const band1 = new THREE.Mesh(coneBand1Geo, coneWhiteMat);
        band1.position.y = 0.62;
        mesh.add(band1);

        const band2 = new THREE.Mesh(coneBand2Geo, coneWhiteMat);
        band2.position.y = 0.36;
        mesh.add(band2);

        radius = 0.52;
        halfHeight = 0.46;
        massFactor = 1.45;
      } else if (p.kind === 'barrier') {
        const upperBoard = new THREE.Mesh(barrierBoardGeo, barrierBoardMat);
        upperBoard.position.y = 0.82;
        mesh.add(upperBoard);

        const lowerBoard = new THREE.Mesh(barrierBoardGeo, barrierBoardMat);
        lowerBoard.position.y = 0.36;
        lowerBoard.scale.set(0.96, 0.65, 1);
        mesh.add(lowerBoard);

        for (const lx of [-0.88, 0.88]) {
          const legF = new THREE.Mesh(barrierLegGeo, steelLegMat);
          legF.position.set(lx, 0.5, 0.16);
          legF.rotation.x = -0.26;
          mesh.add(legF);

          const legB = new THREE.Mesh(barrierLegGeo, steelLegMat);
          legB.position.set(lx, 0.5, -0.16);
          legB.rotation.x = 0.26;
          mesh.add(legB);
        }

        const amberMat = this.trackMat(
          new THREE.MeshBasicMaterial({ color: 0xffaa18 }),
        );
        this.barrierBeaconMats.push(amberMat);
        const lamp = new THREE.Mesh(barrierLampGeo, amberMat);
        lamp.position.set(0, 1.12, 0);
        mesh.add(lamp);

        radius = 1.12;
        halfHeight = 0.55;
        massFactor = 1.05;
      } else {
        // Night Market Crate (夜市货箱 / 龙井茶箱)
        const box = new THREE.Mesh(crateMainGeo, crateWoodMat);
        box.position.y = 0.43;
        mesh.add(box);

        const topBand = new THREE.Mesh(crateBandGeo, crateTrimMat);
        topBand.position.y = 0.76;
        mesh.add(topBand);

        const botBand = new THREE.Mesh(crateBandGeo, crateTrimMat);
        botBand.position.y = 0.12;
        mesh.add(botBand);

        const topGoods = new THREE.Mesh(
          crateTopGeo,
          i % 2 === 0 ? crateGoodsMat : crateRedClothMat,
        );
        topGoods.position.y = 0.92;
        topGoods.rotation.y = 0.22;
        mesh.add(topGoods);

        radius = 0.78;
        halfHeight = 0.5;
        massFactor = 1.15;
      }

      const groundY = getTerrainHeightAt(p.x, p.z);
      mesh.position.set(p.x, groundY, p.z);
      mesh.rotation.set(0, p.yaw, 0);
      this.rootGroup.add(mesh);

      this.roadsideProps.push({
        mesh,
        kind: p.kind,
        homeX: p.x,
        homeY: groundY,
        homeZ: p.z,
        homeYaw: p.yaw,
        x: p.x,
        y: groundY,
        z: p.z,
        vx: 0,
        vy: 0,
        vz: 0,
        rotX: 0,
        rotY: p.yaw,
        rotZ: 0,
        angVx: 0,
        angVy: 0,
        angVz: 0,
        radius,
        halfHeight,
        massFactor,
        state: 'intact',
        respawnTimer: 0,
        popInTimer: 0,
        isRoadblock: false,
      });
    }
  }

  private buildRoadblockPool(policeTex: THREE.CanvasTexture): void {
    const boardMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: policeTex,
        emissive: 0x0b1f44,
        emissiveIntensity: 0.35,
        roughness: 0.36,
        metalness: 0.3,
      }),
    );
    const frameMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1d2638,
        roughness: 0.45,
        metalness: 0.7,
      }),
    );
    const coneOrangeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff4c12,
        emissive: 0x6e1a00,
        emissiveIntensity: 0.35,
        roughness: 0.38,
        metalness: 0.08,
      }),
    );
    const coneReflectMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x90b4d8,
        emissiveIntensity: 0.45,
        roughness: 0.25,
        metalness: 0.1,
      }),
    );

    const boardGeo = this.trackGeo(new THREE.BoxGeometry(3.35, 0.88, 0.22));
    const legGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 1.15, 0.14));
    const footGeo = this.trackGeo(new THREE.BoxGeometry(0.22, 0.1, 0.92));
    const bulbGeo = this.trackGeo(new THREE.SphereGeometry(0.15, 8, 8));
    const haloGeo = this.trackGeo(new THREE.SphereGeometry(0.46, 10, 8));

    // 2 heavy Police Roadblock Barricades with dual red/blue flashing beacons
    for (let i = 0; i < 2; i++) {
      const group = new THREE.Group();

      const board = new THREE.Mesh(boardGeo, boardMat);
      board.position.y = 0.76;
      group.add(board);

      for (const lx of [-1.35, 1.35]) {
        const leg = new THREE.Mesh(legGeo, frameMat);
        leg.position.set(lx, 0.58, 0);
        group.add(leg);

        const foot = new THREE.Mesh(footGeo, frameMat);
        foot.position.set(lx, 0.05, 0);
        group.add(foot);
      }

      const redBulbMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: 0xff1e38 }),
      );
      const blueBulbMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: 0x1c84ff }),
      );
      const redHaloMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xff2240,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const blueHaloMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x2088ff,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );

      const redBulb = new THREE.Mesh(bulbGeo, redBulbMat);
      redBulb.position.set(-1.12, 1.32, 0);
      group.add(redBulb);

      const blueBulb = new THREE.Mesh(bulbGeo, blueBulbMat);
      blueBulb.position.set(1.12, 1.32, 0);
      group.add(blueBulb);

      const redHalo = new THREE.Mesh(haloGeo, redHaloMat);
      redHalo.position.copy(redBulb.position);
      group.add(redHalo);

      const blueHalo = new THREE.Mesh(haloGeo, blueHaloMat);
      blueHalo.position.copy(blueBulb.position);
      group.add(blueHalo);

      this.roadblockBeacons.push({
        redBulbMat,
        blueBulbMat,
        redHalo,
        blueHalo,
        redHaloMat,
        blueHaloMat,
      });

      group.visible = false;
      this.rootGroup.add(group);

      this.roadblockProps.push({
        mesh: group,
        kind: 'roadblock_barricade',
        homeX: 0,
        homeY: 0,
        homeZ: 0,
        homeYaw: 0,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        angVx: 0,
        angVy: 0,
        angVz: 0,
        radius: 1.55,
        halfHeight: 0.65,
        massFactor: 0.96,
        state: 'intact',
        respawnTimer: 0,
        popInTimer: 0,
        isRoadblock: true,
      });
    }

    // 4 reflective warning cones flanking the police roadblock
    const rbConeBaseGeo = this.trackGeo(new THREE.BoxGeometry(0.68, 0.1, 0.68));
    const rbConeBodyGeo = this.trackGeo(new THREE.ConeGeometry(0.26, 0.94, 10));
    const rbConeBandGeo = this.trackGeo(new THREE.CylinderGeometry(0.13, 0.18, 0.18, 10));

    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();

      const base = new THREE.Mesh(rbConeBaseGeo, frameMat);
      base.position.y = 0.05;
      group.add(base);

      const body = new THREE.Mesh(rbConeBodyGeo, coneOrangeMat);
      body.position.y = 0.52;
      group.add(body);

      const band = new THREE.Mesh(rbConeBandGeo, coneReflectMat);
      band.position.y = 0.62;
      group.add(band);

      group.visible = false;
      this.rootGroup.add(group);

      this.roadblockProps.push({
        mesh: group,
        kind: 'roadblock_cone',
        homeX: 0,
        homeY: 0,
        homeZ: 0,
        homeYaw: 0,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        angVx: 0,
        angVy: 0,
        angVz: 0,
        radius: 0.58,
        halfHeight: 0.48,
        massFactor: 1.5,
        state: 'intact',
        respawnTimer: 0,
        popInTimer: 0,
        isRoadblock: true,
      });
    }
  }

  public update(
    dt: number,
    elapsed: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerVx: number,
    playerVz: number,
    wantedStars: number,
    nightFactor: number,
    particles: ParticleSystem,
  ): ChaosUpdateResult {
    const safeDt = Number.isFinite(dt) ? clamp(dt, 0.001, 0.08) : 0.016;
    const night = clamp(Number.isFinite(nightFactor) ? nightFactor : 0.5, 0, 1);
    const stars = Math.max(0, Math.floor(Number.isFinite(wantedStars) ? wantedStars : 0));

    const playerSpeed = Math.hypot(playerVx, playerVz);
    if (playerSpeed > 2.5) {
      this.lastPlayerDirX = playerVx / playerSpeed;
      this.lastPlayerDirZ = playerVz / playerSpeed;
    }

    // 1. Update Hangzhou Police Helicopter & Volumetric Searchlight
    const chopperDist = this.updateChopper(
      safeDt,
      elapsed,
      playerX,
      playerY,
      playerZ,
      playerVx,
      playerVz,
      stars,
      night,
    );

    // 2. Update 42 Destructible Roadside Props + blinking construction beacons
    let propsSmashed = this.updateDynamicPropList(
      this.roadsideProps,
      safeDt,
      playerX,
      playerY,
      playerZ,
      playerVx,
      playerVz,
      playerSpeed,
      particles,
    );
    const constructionBlink = Math.sin(elapsed * 5.2) > 0;
    for (let i = 0; i < this.barrierBeaconMats.length; i++) {
      const on = (i % 2 === 0 ? constructionBlink : !constructionBlink);
      this.barrierBeaconMats[i].color.setHex(on ? 0xffb824 : 0x5c3408);
    }

    // 3. Update Dynamic Police Roadblocks (active at Wanted >= 2★)
    propsSmashed += this.updatePoliceRoadblocks(
      safeDt,
      elapsed,
      playerX,
      playerY,
      playerZ,
      playerVx,
      playerVz,
      playerSpeed,
      stars,
      night,
      particles,
    );

    return {
      chopperActive: this.chopperState === 'active',
      chopperDistance: chopperDist,
      propsSmashed,
    };
  }

  public getChopperPosition(): { x: number; z: number; yaw: number } | null {
    if (this.chopperState === 'inactive') {
      return null;
    }
    return {
      x: this.chopperX,
      z: this.chopperZ,
      yaw: this.chopperYaw,
    };
  }

  private updateChopper(
    dt: number,
    elapsed: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerVx: number,
    playerVz: number,
    wantedStars: number,
    nightFactor: number,
  ): number {
    // State transitions
    if (wantedStars >= 3) {
      if (this.chopperState === 'inactive') {
        const spawnAngle = Math.atan2(this.lastPlayerDirX, this.lastPlayerDirZ) + 0.65;
        const spawnDist = 185;
        this.chopperX = clamp(
          playerX + Math.sin(spawnAngle) * spawnDist,
          -WORLD_HALF_SIZE + 20,
          WORLD_HALF_SIZE - 20,
        );
        this.chopperZ = clamp(
          playerZ + Math.cos(spawnAngle) * spawnDist,
          -WORLD_HALF_SIZE + 20,
          WORLD_HALF_SIZE - 20,
        );
        this.chopperY = Math.max(playerY, 0) + 56;
        this.chopperYaw = Math.atan2(playerX - this.chopperX, playerZ - this.chopperZ);
        this.chopperVx = Math.sin(this.chopperYaw) * 42;
        this.chopperVy = -4;
        this.chopperVz = Math.cos(this.chopperYaw) * 42;
        this.chopperPitch = 0.22;
        this.chopperRoll = 0;
        this.orbitAngle = spawnAngle;
        this.orbitDir = Math.random() < 0.5 ? 1 : -1;
        this.orbitFlipTimer = 16 + Math.random() * 12;
        this.spotX = playerX + Math.sin(spawnAngle) * 18;
        this.spotZ = playerZ + Math.cos(spawnAngle) * 18;
        this.spotY = Math.max(playerY, getTerrainHeightAt(this.spotX, this.spotZ));
        this.searchlightAlpha = 0;
        this.chopperState = 'active';
        this.chopperGroup.visible = true;
      } else if (this.chopperState === 'departing') {
        this.chopperState = 'active';
      }
    } else if (this.chopperState === 'active') {
      // Wanted dropped below 3★: smoothly climb and fly away into the horizon
      this.chopperState = 'departing';
      this.departTimer = 0;
      const awayX = this.chopperX - playerX;
      const awayZ = this.chopperZ - playerZ;
      const awayLen = Math.hypot(awayX, awayZ);
      if (awayLen > 1) {
        this.departDirX = awayX / awayLen;
        this.departDirZ = awayZ / awayLen;
      } else {
        this.departDirX = Math.sin(this.chopperYaw);
        this.departDirZ = Math.cos(this.chopperYaw);
      }
    }

    if (this.chopperState === 'inactive') {
      this.chopperGroup.visible = false;
      this.searchlightBeamGroup.visible = false;
      this.lensFlareMesh.visible = false;
      this.groundSpotGroup.visible = false;
      return Infinity;
    }

    let desiredVx = 0;
    let desiredVy = 0;
    let desiredVz = 0;
    let targetYaw = this.chopperYaw;

    if (this.chopperState === 'active') {
      // Periodically reverse orbit direction for dynamic cinematic flight
      this.orbitFlipTimer -= dt;
      if (this.orbitFlipTimer <= 0) {
        this.orbitDir *= -1;
        this.orbitFlipTimer = 18 + Math.random() * 14;
      }

      const orbitAngularSpeed = 0.42;
      this.orbitAngle = wrapAngle(this.orbitAngle + this.orbitDir * orbitAngularSpeed * dt);

      // Lead moving player slightly so the chopper tracks fast supercars aggressively
      const leadScale = 0.72;
      const rawLeadX = playerVx * leadScale;
      const rawLeadZ = playerVz * leadScale;
      const rawLeadLen = Math.hypot(rawLeadX, rawLeadZ);
      const leadClamp = rawLeadLen > 32 ? 32 / rawLeadLen : 1;
      const centerX = playerX + rawLeadX * leadClamp;
      const centerZ = playerZ + rawLeadZ * leadClamp;

      const orbitRadius = 34 + Math.sin(elapsed * 0.42) * 5.5;
      const targetX = centerX + Math.sin(this.orbitAngle) * orbitRadius;
      const targetZ = centerZ + Math.cos(this.orbitAngle) * orbitRadius;
      const groundUnder = Math.max(0, getTerrainHeightAt(this.chopperX, this.chopperZ));
      const targetY =
        Math.max(playerY, groundUnder) +
        CHOPPER_TARGET_ALTITUDE +
        Math.sin(elapsed * 0.95) * 1.6;

      const toX = targetX - this.chopperX;
      const toY = targetY - this.chopperY;
      const toZ = targetZ - this.chopperZ;

      // Feed-forward orbital tangential velocity + player velocity
      const tangX = Math.cos(this.orbitAngle) * orbitRadius * orbitAngularSpeed * this.orbitDir;
      const tangZ = -Math.sin(this.orbitAngle) * orbitRadius * orbitAngularSpeed * this.orbitDir;

      desiredVx = playerVx * 0.92 + tangX + toX * 1.25;
      desiredVz = playerVz * 0.92 + tangZ + toZ * 1.25;
      desiredVy = clamp(toY * 1.85, -14, 16);

      const horizSpeed = Math.hypot(desiredVx, desiredVz);
      const maxChopperSpeed = 68;
      if (horizSpeed > maxChopperSpeed) {
        const s = maxChopperSpeed / horizSpeed;
        desiredVx *= s;
        desiredVz *= s;
      }

      // Face along travel vector when sprinting, blend toward player when orbiting closely
      const velYaw = Math.atan2(this.chopperVx, this.chopperVz);
      const playerYaw = Math.atan2(playerX - this.chopperX, playerZ - this.chopperZ);
      const speedBlend = clamp((Math.hypot(this.chopperVx, this.chopperVz) - 10) / 24, 0.25, 0.88);
      targetYaw = lerpAngle(playerYaw, velYaw, speedBlend);

      this.searchlightAlpha = Math.min(1, this.searchlightAlpha + dt * 1.6);
    } else {
      // 'departing': climb high and cruise smoothly into the distance
      this.departTimer += dt;
      desiredVx = this.departDirX * 58;
      desiredVz = this.departDirZ * 58;
      desiredVy = clamp((78 - this.chopperY) * 0.9, 2, 14);
      targetYaw = Math.atan2(desiredVx, desiredVz);
      this.searchlightAlpha = Math.max(0, this.searchlightAlpha - dt * 2.1);
    }

    // Smooth inertial acceleration
    const prevVx = this.chopperVx;
    const prevVz = this.chopperVz;
    const velLerp = 1 - Math.exp(-2.8 * dt);
    this.chopperVx += (desiredVx - this.chopperVx) * velLerp;
    this.chopperVy += (desiredVy - this.chopperVy) * (1 - Math.exp(-2.4 * dt));
    this.chopperVz += (desiredVz - this.chopperVz) * velLerp;

    const ax = (this.chopperVx - prevVx) / dt;
    const az = (this.chopperVz - prevVz) / dt;

    this.chopperX += this.chopperVx * dt;
    this.chopperY += this.chopperVy * dt;
    this.chopperZ += this.chopperVz * dt;

    // Smooth yaw + realistic roll banking & nose-down pitch
    const prevYaw = this.chopperYaw;
    this.chopperYaw = lerpAngle(this.chopperYaw, targetYaw, 1 - Math.exp(-3.4 * dt));
    const yawRate = wrapAngle(this.chopperYaw - prevYaw) / dt;

    const fwdX = Math.sin(this.chopperYaw);
    const fwdZ = Math.cos(this.chopperYaw);
    const leftX = Math.cos(this.chopperYaw);
    const leftZ = -Math.sin(this.chopperYaw);

    const fwdSpeed = this.chopperVx * fwdX + this.chopperVz * fwdZ;
    const fwdAccel = ax * fwdX + az * fwdZ;
    const leftAccel = ax * leftX + az * leftZ;

    // Positive rotation.x tilts local +Z nose DOWN; negative rotation.z banks LEFT side down
    const targetPitch = clamp(fwdSpeed * 0.0055 + fwdAccel * 0.009, -0.18, 0.34);
    const targetRoll = clamp(-yawRate * 0.34 - leftAccel * 0.015, -0.44, 0.44);
    const attLerp = 1 - Math.exp(-4.8 * dt);
    this.chopperPitch += (targetPitch - this.chopperPitch) * attLerp;
    this.chopperRoll += (targetRoll - this.chopperRoll) * attLerp;

    this.chopperGroup.position.set(this.chopperX, this.chopperY, this.chopperZ);
    this.chopperGroup.rotation.set(this.chopperPitch, this.chopperYaw, this.chopperRoll);

    // Spin 4-blade main rotor & fast tail rotor
    this.mainRotorGroup.rotation.y += 23.5 * dt;
    this.tailRotorGroup.rotation.x += 38.0 * dt;
    this.rotorBlurMat.opacity = 0.1 + (1 - nightFactor) * 0.08;

    // Alternating red/blue belly strobe + tail anti-collision beacon
    const redPhase = Math.floor(elapsed * 7.5) % 2 === 0;
    const strobeBoost = 0.7 + nightFactor * 0.5;
    this.redStrobeMat.color.setHex(redPhase ? 0xff2240 : 0x3a0810);
    this.blueStrobeMat.color.setHex(redPhase ? 0x0a1c42 : 0x208cff);
    this.redStrobeHalo.visible = redPhase;
    this.blueStrobeHalo.visible = !redPhase;
    const haloScale = 0.85 + Math.sin(elapsed * 32) * 0.18;
    this.redStrobeHalo.scale.setScalar(haloScale * strobeBoost);
    this.blueStrobeHalo.scale.setScalar(haloScale * strobeBoost);

    this.bellyStrobeLight.color.setHex(redPhase ? 0xff2240 : 0x208cff);
    this.bellyStrobeLight.intensity = (6.5 + nightFactor * 7.5);

    const tailFlash = Math.sin(elapsed * 9.0) > 0.35;
    this.tailBeaconMat.color.setHex(tailFlash ? 0xff3048 : 0x33080e);

    const horizDist = Math.hypot(this.chopperX - playerX, this.chopperZ - playerZ);

    // Finish departure once far away
    if (this.chopperState === 'departing' && (horizDist > 235 || this.departTimer > 7.0)) {
      this.chopperState = 'inactive';
      this.chopperGroup.visible = false;
      this.searchlightBeamGroup.visible = false;
      this.lensFlareMesh.visible = false;
      this.groundSpotGroup.visible = false;
      return Infinity;
    }

    // --- Update Volumetric Searchlight Cone + Glowing Ground Spotlight Disc ---
    this.chopperGroup.updateMatrixWorld(true);
    this.scratchGimbalWorld.copy(this.chinGimbalLocal).applyMatrix4(this.chopperGroup.matrixWorld);

    // Sweep broadly while closing in, then smoothly lock onto the player's car
    const playerSpeed = Math.hypot(playerVx, playerVz);
    const approachFactor = clamp((horizDist - 42) / 95, 0, 1);
    const sweepAmp = 0.85 + approachFactor * 11.5 + clamp(playerSpeed / 45, 0, 1) * 1.4;
    const desiredSpotX = playerX + Math.sin(elapsed * 1.35) * sweepAmp;
    const desiredSpotZ = playerZ + Math.cos(elapsed * 0.92) * sweepAmp * 0.82;

    const spotTrackRate = approachFactor > 0.3 ? 3.2 : 5.4;
    const spotLerp = 1 - Math.exp(-spotTrackRate * dt);
    this.spotX += (desiredSpotX - this.spotX) * spotLerp;
    this.spotZ += (desiredSpotZ - this.spotZ) * spotLerp;
    const terrainAtSpot = getTerrainHeightAt(this.spotX, this.spotZ);
    this.spotY = Math.max(terrainAtSpot, playerY - 0.15);

    const showBeam = this.searchlightAlpha > 0.02;
    this.searchlightBeamGroup.visible = showBeam;
    this.lensFlareMesh.visible = showBeam;
    this.groundSpotGroup.visible = showBeam;

    if (showBeam) {
      this.scratchSpotTarget.set(this.spotX, this.spotY, this.spotZ);
      const beamDist = Math.max(4, this.scratchGimbalWorld.distanceTo(this.scratchSpotTarget));
      const coneGroundRadius = clamp(4.8 + beamDist * 0.068, 5.2, 9.6);

      this.searchlightBeamGroup.position.copy(this.scratchGimbalWorld);
      this.searchlightBeamGroup.lookAt(this.scratchSpotTarget);
      this.searchlightBeamGroup.scale.set(coneGroundRadius, coneGroundRadius, beamDist);

      // Night amplifies volumetric drama while preserving crisp vehicle details under HDR bloom
      const visScale = this.searchlightAlpha * (0.28 + nightFactor * 0.72);
      this.outerBeamMat.opacity = 0.18 * visScale;
      this.innerBeamMat.opacity = 0.12 * visScale;

      this.lensFlareMesh.position.copy(this.scratchGimbalWorld);
      const flareScale = 0.8 + nightFactor * 0.4 + Math.sin(elapsed * 14) * 0.06;
      this.lensFlareMesh.scale.setScalar(flareScale);
      this.lensFlareMat.opacity = 0.62 * visScale;

      this.groundSpotGroup.position.set(this.spotX, this.spotY + 0.09, this.spotZ);
      const discScale = (coneGroundRadius / 6.6) * (0.98 + Math.sin(elapsed * 5.0) * 0.03);
      this.groundSpotGroup.scale.set(discScale, 1, discScale);
      this.groundSpotOuterMat.opacity = 0.26 * visScale;
      this.groundSpotInnerMat.opacity = 0.20 * visScale;
    }

    return horizDist;
  }

  private updateDynamicPropList(
    props: DynamicProp[],
    dt: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerVx: number,
    playerVz: number,
    playerSpeed: number,
    particles: ParticleSystem,
  ): number {
    let smashedCount = 0;

    for (let i = 0; i < props.length; i++) {
      const prop = props[i];
      if (!prop.mesh.visible) continue;

      // Smooth scale-in pop after respawn
      if (prop.popInTimer > 0) {
        prop.popInTimer = Math.max(0, prop.popInTimer - dt);
        const t = 1 - prop.popInTimer / 0.35;
        const ease = 1 - Math.pow(1 - t, 3);
        prop.mesh.scale.setScalar(Math.max(0.01, ease));
      }

      // Check collision with player's vehicle
      const dx = prop.x - playerX;
      const dz = prop.z - playerZ;
      const distSq = dx * dx + dz * dz;
      const hitRadius = prop.radius + 1.65;

      if (
        distSq < hitRadius * hitRadius &&
        Math.abs(playerY - prop.y) < 2.6 &&
        playerSpeed > 1.8
      ) {
        const dist = Math.sqrt(distSq) || 0.01;
        const radX = dx / dist;
        const radZ = dz / dist;
        const pDirX = playerVx / playerSpeed;
        const pDirZ = playerVz / playerSpeed;

        // Combine player momentum with outward knock direction for dramatic arc
        const launchDirX = pDirX * 0.72 + radX * 0.55;
        const launchDirZ = pDirZ * 0.72 + radZ * 0.55;
        const lLen = Math.hypot(launchDirX, launchDirZ) || 1;

        const impactSpeed = Math.max(9.5, playerSpeed * (0.95 + 0.32 * prop.massFactor));
        prop.vx = (launchDirX / lLen) * impactSpeed + (Math.random() - 0.5) * 3.8;
        prop.vz = (launchDirZ / lLen) * impactSpeed + (Math.random() - 0.5) * 3.8;
        prop.vy = (4.8 + Math.min(playerSpeed, 48) * 0.25) * prop.massFactor;

        const spinMag = 5.5 + Math.min(playerSpeed, 42) * 0.28;
        prop.angVx = (Math.random() - 0.5) * 2 * spinMag;
        prop.angVy = (Math.random() - 0.5) * 2 * spinMag;
        prop.angVz = (Math.random() - 0.5) * 2 * spinMag;

        if (prop.state === 'intact') {
          smashedCount++;
          prop.respawnTimer = PROP_RESPAWN_SECONDS;
          particles.emitSparks(
            prop.x,
            prop.y + prop.halfHeight,
            prop.z,
            prop.isRoadblock ? 16 : 9,
          );
        } else if (prop.state === 'settled') {
          particles.emitSparks(prop.x, prop.y + 0.35, prop.z, 5);
        }

        prop.state = 'flying';
        prop.mesh.scale.setScalar(1);
        prop.popInTimer = 0;
      }

      // Ballistic 3D flight, gravity, bounce & tumble
      if (prop.state === 'flying') {
        prop.vy -= 24.5 * dt;
        const airDrag = Math.exp(-0.42 * dt);
        prop.vx *= airDrag;
        prop.vz *= airDrag;

        prop.x += prop.vx * dt;
        prop.y += prop.vy * dt;
        prop.z += prop.vz * dt;

        prop.rotX += prop.angVx * dt;
        prop.rotY += prop.angVy * dt;
        prop.rotZ += prop.angVz * dt;

        const groundY = getTerrainHeightAt(prop.x, prop.z);
        const floorY = groundY + prop.halfHeight * 0.45;
        if (prop.y <= floorY) {
          prop.y = floorY;
          if (prop.vy < -2.4) {
            prop.vy = -prop.vy * 0.42;
            prop.vx *= 0.68;
            prop.vz *= 0.68;
            prop.angVx *= 0.68;
            prop.angVy *= 0.72;
            prop.angVz *= 0.68;
            if (Math.hypot(prop.vx, prop.vz) > 10) {
              particles.emitSparks(prop.x, prop.y, prop.z, 4);
            }
          } else {
            prop.vy = 0;
            const slideDamp = Math.exp(-6.8 * dt);
            prop.vx *= slideDamp;
            prop.vz *= slideDamp;
            prop.angVx *= slideDamp;
            prop.angVy *= slideDamp;
            prop.angVz *= slideDamp;

            const hSpd = Math.hypot(prop.vx, prop.vz);
            const aSpd = Math.abs(prop.angVx) + Math.abs(prop.angVy) + Math.abs(prop.angVz);
            if (hSpd < 0.25 && aSpd < 0.35) {
              prop.vx = 0;
              prop.vy = 0;
              prop.vz = 0;
              prop.angVx = 0;
              prop.angVy = 0;
              prop.angVz = 0;
              prop.state = 'settled';
            }
          }
        }

        prop.mesh.position.set(prop.x, prop.y, prop.z);
        prop.mesh.rotation.set(prop.rotX, prop.rotY, prop.rotZ);
      }

      // Clean respawn after 40 seconds for roadside props (wait until player is clear)
      if (!prop.isRoadblock && prop.state !== 'intact') {
        prop.respawnTimer -= dt;
        if (prop.respawnTimer <= 0) {
          const homeDistSq =
            (prop.homeX - playerX) * (prop.homeX - playerX) +
            (prop.homeZ - playerZ) * (prop.homeZ - playerZ);
          if (homeDistSq > 64) {
            this.resetPropToHome(prop);
          }
        }
      }
    }

    return smashedCount;
  }

  private resetPropToHome(prop: DynamicProp): void {
    prop.x = prop.homeX;
    prop.y = prop.homeY;
    prop.z = prop.homeZ;
    prop.vx = 0;
    prop.vy = 0;
    prop.vz = 0;
    prop.rotX = 0;
    prop.rotY = prop.homeYaw;
    prop.rotZ = 0;
    prop.angVx = 0;
    prop.angVy = 0;
    prop.angVz = 0;
    prop.state = 'intact';
    prop.respawnTimer = 0;
    prop.popInTimer = 0.35;
    prop.mesh.position.set(prop.homeX, prop.homeY, prop.homeZ);
    prop.mesh.rotation.set(0, prop.homeYaw, 0);
    prop.mesh.scale.setScalar(0.01);
  }

  private updatePoliceRoadblocks(
    dt: number,
    elapsed: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerVx: number,
    playerVz: number,
    playerSpeed: number,
    wantedStars: number,
    nightFactor: number,
    particles: ParticleSystem,
  ): number {
    if (this.roadblockCooldown > 0) {
      this.roadblockCooldown = Math.max(0, this.roadblockCooldown - dt);
    }

    if (wantedStars < 2) {
      if (this.roadblockActive) {
        // Let any mid-air smashed barricades finish tumbling briefly before hiding
        const smashed = this.updateDynamicPropList(
          this.roadblockProps,
          dt,
          playerX,
          playerY,
          playerZ,
          playerVx,
          playerVz,
          playerSpeed,
          particles,
        );
        this.roadblockDismissTimer += dt;
        const anyFlying = this.roadblockProps.some((p) => p.state === 'flying');
        if (!anyFlying || this.roadblockDismissTimer > 1.8) {
          this.hideRoadblock();
        }
        return smashed;
      }
      return 0;
    }

    this.roadblockDismissTimer = 0;

    // Deploy a fresh roadblock ~65m ahead when wanted >= 2★
    if (!this.roadblockActive && this.roadblockCooldown <= 0 && playerSpeed > 3.5) {
      this.tryDeployRoadblockAhead(playerX, playerZ);
    }

    if (!this.roadblockActive) {
      return 0;
    }

    // Flash red/blue police warning beacons on the roadblock barricades
    const flashPhase = Math.floor(elapsed * 8.0) % 2 === 0;
    const haloScale = 0.85 + nightFactor * 0.45 + Math.sin(elapsed * 28) * 0.14;
    for (let i = 0; i < this.roadblockBeacons.length; i++) {
      const b = this.roadblockBeacons[i];
      const redOn = i % 2 === 0 ? flashPhase : !flashPhase;
      b.redBulbMat.color.setHex(redOn ? 0xff2240 : 0x3b0812);
      b.blueBulbMat.color.setHex(redOn ? 0x0a1c42 : 0x228eff);
      b.redHalo.visible = redOn;
      b.blueHalo.visible = !redOn;
      b.redHalo.scale.setScalar(haloScale);
      b.blueHalo.scale.setScalar(haloScale);
      b.redHaloMat.opacity = 0.58 + nightFactor * 0.34;
      b.blueHaloMat.opacity = 0.58 + nightFactor * 0.34;
    }

    // Run collision & ballistic physics against roadblock barricades & cones
    const smashed = this.updateDynamicPropList(
      this.roadblockProps,
      dt,
      playerX,
      playerY,
      playerZ,
      playerVx,
      playerVz,
      playerSpeed,
      particles,
    );

    // Check if player has driven past or far away from this roadblock to redeploy ahead
    const relX = playerX - this.roadblockOriginX;
    const relZ = playerZ - this.roadblockOriginZ;
    const dist = Math.hypot(relX, relZ);
    const forwardPast = relX * this.roadblockDirX + relZ * this.roadblockDirZ;
    const barricadesBroken =
      this.roadblockProps[0].state !== 'intact' && this.roadblockProps[1].state !== 'intact';

    if (forwardPast > 36 || dist > 125 || (barricadesBroken && dist > 28)) {
      this.hideRoadblock();
      this.roadblockCooldown = 5.5;
    }

    return smashed;
  }

  private tryDeployRoadblockAhead(playerX: number, playerZ: number): void {
    const dirX = this.lastPlayerDirX;
    const dirZ = this.lastPlayerDirZ;
    const aimX = playerX + dirX * ROADBLOCK_AHEAD_DISTANCE;
    const aimZ = playerZ + dirZ * ROADBLOCK_AHEAD_DISTANCE;

    let bestX = aimX;
    let bestZ = aimZ;
    let bestRoadDirX = dirX;
    let bestRoadDirZ = dirZ;
    let bestScore = Infinity;
    let foundRoad = false;

    for (let i = 0; i < ROADS.length; i++) {
      const road = ROADS[i];
      const segX = road.x2 - road.x1;
      const segZ = road.z2 - road.z1;
      const segLen = Math.hypot(segX, segZ);
      if (segLen < 24) continue;

      const uX = segX / segLen;
      const uZ = segZ / segLen;
      const proj = clamp((aimX - road.x1) * uX + (aimZ - road.z1) * uZ, 12, segLen - 12);
      const px = road.x1 + uX * proj;
      const pz = road.z1 + uZ * proj;

      const distFromPlayer = Math.hypot(px - playerX, pz - playerZ);
      if (distFromPlayer < 46 || distFromPlayer > 92) continue;

      // Must actually be in front of the player
      const aheadDot = ((px - playerX) * dirX + (pz - playerZ) * dirZ) / distFromPlayer;
      if (aheadDot < 0.45) continue;

      if (isWaterAt(px, pz) || this.isNearStuntRamp(px, pz)) continue;

      const distToAim = Math.hypot(px - aimX, pz - aimZ);
      if (distToAim > 28) continue;

      const alignment = Math.abs(uX * dirX + uZ * dirZ);
      const score = distToAim - alignment * 10;
      if (score < bestScore) {
        bestScore = score;
        bestX = px;
        bestZ = pz;
        const sign = uX * dirX + uZ * dirZ >= 0 ? 1 : -1;
        bestRoadDirX = uX * sign;
        bestRoadDirZ = uZ * sign;
        foundRoad = true;
      }
    }

    if (!foundRoad) {
      // Fallback: deploy on dry ground ahead perpendicular to player heading
      if (
        Math.abs(aimX) > WORLD_HALF_SIZE - 25 ||
        Math.abs(aimZ) > WORLD_HALF_SIZE - 25 ||
        isWaterAt(aimX, aimZ) ||
        this.isNearStuntRamp(aimX, aimZ)
      ) {
        this.roadblockCooldown = 1.2;
        return;
      }
    }

    // Perpendicular axis across the road (right-hand side of travel direction)
    const rightX = -bestRoadDirZ;
    const rightZ = bestRoadDirX;
    const barricadeYaw = Math.atan2(bestRoadDirX, bestRoadDirZ);

    // Pair of police barricades spanning left & right lanes + 4 warning cones
    const layout: Array<{ lateral: number; longitudinal: number }> = [
      { lateral: -2.85, longitudinal: 0.0 }, // Left police barricade
      { lateral: 2.85, longitudinal: 0.0 }, // Right police barricade
      { lateral: -5.55, longitudinal: -1.6 }, // Far-left cone
      { lateral: -0.75, longitudinal: -2.2 }, // Center-left cone
      { lateral: 0.75, longitudinal: -2.2 }, // Center-right cone
      { lateral: 5.55, longitudinal: -1.6 }, // Far-right cone
    ];

    for (let i = 0; i < this.roadblockProps.length; i++) {
      const prop = this.roadblockProps[i];
      const slot = layout[i];
      const px = bestX + rightX * slot.lateral + bestRoadDirX * slot.longitudinal;
      const pz = bestZ + rightZ * slot.lateral + bestRoadDirZ * slot.longitudinal;
      const py = getTerrainHeightAt(px, pz);

      prop.homeX = px;
      prop.homeY = py;
      prop.homeZ = pz;
      prop.homeYaw = barricadeYaw;
      prop.x = px;
      prop.y = py;
      prop.z = pz;
      prop.vx = 0;
      prop.vy = 0;
      prop.vz = 0;
      prop.rotX = 0;
      prop.rotY = barricadeYaw;
      prop.rotZ = 0;
      prop.angVx = 0;
      prop.angVy = 0;
      prop.angVz = 0;
      prop.state = 'intact';
      prop.popInTimer = 0.25;
      prop.mesh.position.set(px, py, pz);
      prop.mesh.rotation.set(0, barricadeYaw, 0);
      prop.mesh.scale.setScalar(0.01);
      prop.mesh.visible = true;
    }

    this.roadblockOriginX = bestX;
    this.roadblockOriginZ = bestZ;
    this.roadblockDirX = bestRoadDirX;
    this.roadblockDirZ = bestRoadDirZ;
    this.roadblockActive = true;
  }

  private isNearStuntRamp(x: number, z: number): boolean {
    for (let i = 0; i < STUNT_RAMPS.length; i++) {
      const r = STUNT_RAMPS[i];
      if (Math.hypot(x - r.x, z - r.z) < 22) {
        return true;
      }
    }
    return false;
  }

  private hideRoadblock(): void {
    this.roadblockActive = false;
    this.roadblockDismissTimer = 0;
    for (let i = 0; i < this.roadblockProps.length; i++) {
      const prop = this.roadblockProps[i];
      prop.mesh.visible = false;
      prop.state = 'intact';
      prop.vx = 0;
      prop.vy = 0;
      prop.vz = 0;
    }
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.rootGroup);
    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
    }
    for (let i = 0; i < this.textures.length; i++) {
      this.textures[i].dispose();
    }
    this.geometries.length = 0;
    this.materials.length = 0;
    this.textures.length = 0;
  }
}

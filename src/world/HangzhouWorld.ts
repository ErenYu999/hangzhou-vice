import * as THREE from 'three';
import type { AABB, RampDef, TimePreset } from '../types';
import {
  COLLECTIBLES,
  GARAGES,
  LANDMARKS,
  ROADS,
  STUNT_RAMPS,
  WATER_LEVEL,
  WORLD_HALF_SIZE,
  getTerrainHeightAt,
  isOnQiantangBridge,
  isQiantangRiverBasin,
  isSolitaryHillIsland,
  isWaterAt,
  isWestLakeBasin,
} from './hangzhouData';
import type { RoadSegment } from './hangzhouData';
import { buildHangzhouLandmarks } from './Landmarks';
import type { LandmarkBuildResult } from './Landmarks';
import {
  createGrassTexture,
  createJiangnanWallTexture,
  createRampTexture,
  createRoadTexture,
  createShopSignTexture,
  createSkyscraperTexture,
} from './textures';
import {
  createHangzhouWaterMaterial,
  updateHangzhouWaterUniforms,
} from './WaterShader';

interface CollectibleAnimRef {
  group: THREE.Group;
  core: THREE.Mesh;
  ring: THREE.Mesh;
  baseY: number;
  phase: number;
}

interface GarageRingRef {
  outerRing: THREE.Mesh;
  innerDisc: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  phase: number;
}

interface CruiseBoatRef {
  group: THREE.Group;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  angularSpeed: number;
  phase: number;
  bobPhase: number;
  wakeMesh: THREE.Mesh;
  wakeMat: THREE.MeshBasicMaterial;
  glowMat: THREE.MeshBasicMaterial;
}

interface QianjiangLightShowBand {
  facadeMat: THREE.MeshStandardMaterial;
  haloMat: THREE.MeshStandardMaterial;
  baseEmissive: THREE.Color;
  phase: number;
}

interface ExclusionRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Deterministic PRNG so Hangzhou's city skyline is rich, cohesive, and repeatable.
 */
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Exact arch elevation helper for Qiantang River bridges.
 */
function getQiantangArchY(x: number): number {
  const bDist = Math.abs(x - 403);
  if (bDist < 48) {
    const a = Math.cos((bDist / 48) * (Math.PI / 2));
    return 0.4 + a * 4.2;
  }
  return 0.4;
}

/**
 * Exact arch elevation helper for Broken Bridge.
 */
function getBrokenBridgeArchY(x: number): number {
  const archDist = Math.abs(x - -58);
  if (archDist < 24) {
    const a = Math.cos((archDist / 24) * (Math.PI / 2));
    return 0.35 + a * 2.4;
  }
  return 0.35;
}

export class HangzhouWorld {
  public readonly group: THREE.Group;
  public readonly colliders: AABB[];
  public readonly collectibleMeshes: Map<string, THREE.Group>;

  private readonly landmarks: LandmarkBuildResult;
  private readonly westLakeWaterMat: THREE.ShaderMaterial;
  private readonly qiantangWaterMat: THREE.ShaderMaterial;
  private readonly defaultCamPos = new THREE.Vector3(0, 20, -120);
  private readonly skyscraperMats: THREE.MeshStandardMaterial[];
  private readonly qianjiangLightShowBands: QianjiangLightShowBand[];
  private readonly nightEmissiveMats: THREE.MeshStandardMaterial[];
  private readonly beaconMats: THREE.MeshStandardMaterial[];
  private readonly collectibleRefs: CollectibleAnimRef[];
  private readonly garageRings: GarageRingRef[];
  private readonly cruiseBoats: CruiseBoatRef[];
  private readonly exclusionZones: ExclusionRect[];
  private readonly tmpColor: THREE.Color;

  constructor(scene: THREE.Scene) {
    this.group = new THREE.Group();
    this.group.name = 'HangzhouOpenWorld';
    this.colliders = [];
    this.collectibleMeshes = new Map<string, THREE.Group>();
    this.skyscraperMats = [];
    this.qianjiangLightShowBands = [];
    this.nightEmissiveMats = [];
    this.beaconMats = [];
    this.collectibleRefs = [];
    this.garageRings = [];
    this.cruiseBoats = [];
    this.tmpColor = new THREE.Color();
    this.exclusionZones = this.buildExclusionZones();

    // 1. Ground terrain + sculpted hills (Sunset Hill & Solitary Hill) + river/lake basins
    this.buildTerrain();

    // 2. Next-gen GLSL Fresnel water (West Lake + Qiantang River), floating lotus & Hubin Pier
    const { westLakeMat, qiantangMat } = this.buildWaterAndShorelines();
    this.westLakeWaterMat = westLakeMat;
    this.qiantangWaterMat = qiantangMat;

    // 3. Complete road network, elevated arched bridges, sidewalks & crosswalks
    this.buildRoadNetwork();

    // 4. Iconic Hangzhou Landmarks
    this.landmarks = buildHangzhouLandmarks();
    this.landmarks.group.userData.isDynamic = true;
    this.group.add(this.landmarks.group);
    for (const c of this.landmarks.colliders) {
      this.colliders.push(c);
    }

    // 5. Stunt Ramps
    this.buildStuntRamps();

    // 6. Drive-in Garages (Pay & Spray / Tuners)
    this.buildGarages();

    // 7. Procedural City Districts (Hubin/Yan'an, Hefang Ancient St, Qianjiang CBD, Binjiang Tech)
    this.buildCityDistricts();

    // 8. Instanced West Lake Willow Trees, Urban Street Trees & Streetlamps
    this.buildFoliageAndStreetlamps();

    // 9. 12 Levitating Rotating Jade Collectibles (龙井秘匣)
    this.buildCollectibles();

    // 10. 3 Animated Traditional West Lake Painted Pleasure Boats (西湖画舫)
    this.buildWestLakeCruiseBoats();

    scene.add(this.group);

    // 11. Freeze transform matrices on static world meshes to cut per-frame CPU overhead
    this.optimizeStaticMatrices();
  }

  /**
   * Builds protected zones around landmarks, garages, ramps, pier, and collectibles
   * so procedural filler buildings NEVER overlap roads, landmarks, or objectives.
   */
  private buildExclusionZones(): ExclusionRect[] {
    const zones: ExclusionRect[] = [
      // Hubin Wooden Boat Pier & approach
      { minX: -28, maxX: 12, minZ: -54, maxZ: -10 },
      // Hubin In77 Mall + open courtyard plaza (protects jade_5)
      { minX: 10, maxX: 72, minZ: -64, maxZ: 14 },
      // Golden Globe & open plaza (protects jade_7)
      { minX: 266, maxX: 334, minZ: -58, maxZ: 22 },
      // Hangzhou Grand Theatre & reflecting pool (protects jade_8 & ramp_theatre)
      { minX: 268, maxX: 338, minZ: 46, maxZ: 146 },
      // Civic Center & central civic square (protects jade_9)
      { minX: 186, maxX: 256, minZ: -158, maxZ: -94 },
      // Big Lotus Olympic Stadium & entrance plaza (protects jade_11)
      { minX: 454, maxX: 520, minZ: -38, maxZ: 58 },
      // Sunset Hill / Leifeng Pagoda hill (protects jade_2)
      { minX: -194, maxX: -62, minZ: 152, maxZ: 280 },
      // Hefang Street Archways & promenade
      { minX: 8, maxX: 162, minZ: 218, maxZ: 246 },
      // Hefang Garage + driveway corridor south to Hefang St
      { minX: 106, maxX: 146, minZ: 176, maxZ: 234 },
      // Qianjiang Garage + driveway corridor north to Beishan St
      { minX: 195, maxX: 235, minZ: -226, maxZ: -168 },
      // Player spawn safety zone near Hubin / Qingchun
      { minX: -12, maxX: 26, minZ: 10, maxZ: 52 },
    ];

    // Protect all stunt ramps (generous run-up and landing buffer)
    for (const r of STUNT_RAMPS) {
      const pad = Math.max(r.length, r.width) * 0.9 + 12;
      zones.push({
        minX: r.x - pad,
        maxX: r.x + pad,
        minZ: r.z - pad,
        maxZ: r.z + pad,
      });
    }

    // Protect all collectibles
    for (const c of COLLECTIBLES) {
      zones.push({
        minX: c.x - 10,
        maxX: c.x + 10,
        minZ: c.z - 10,
        maxZ: c.z + 10,
      });
    }

    // Protect landmark center markers
    for (const lm of LANDMARKS) {
      zones.push({
        minX: lm.x - 14,
        maxX: lm.x + 14,
        minZ: lm.z - 14,
        maxZ: lm.z + 14,
      });
    }

    // Protect garages
    for (const gar of GARAGES) {
      zones.push({
        minX: gar.x - gar.radius - 8,
        maxX: gar.x + gar.radius + 8,
        minZ: gar.z - gar.radius - 8,
        maxZ: gar.z + gar.radius + 8,
      });
    }

    return zones;
  }

  /**
   * Strict clearance check guaranteeing procedural filler buildings NEVER overlap
   * any road, bridge, lake, river, hill, landmark, ramp, garage, or collectible!
   */
  private isClearOfRoadsAndWater(
    cx: number,
    cz: number,
    halfW: number,
    halfD: number,
    margin = 4.5
  ): boolean {
    const minX = cx - halfW - margin;
    const maxX = cx + halfW + margin;
    const minZ = cz - halfD - margin;
    const maxZ = cz + halfD + margin;

    // World bounds check
    const bound = WORLD_HALF_SIZE - 20;
    if (minX < -bound || maxX > bound || minZ < -bound || maxZ > bound) {
      return false;
    }

    // 1. Check against EVERY road segment
    for (let i = 0; i < ROADS.length; i++) {
      const r = ROADS[i];
      const rMinX = Math.min(r.x1, r.x2) - r.width * 0.5 - 2.5;
      const rMaxX = Math.max(r.x1, r.x2) + r.width * 0.5 + 2.5;
      const rMinZ = Math.min(r.z1, r.z2) - r.width * 0.5 - 2.5;
      const rMaxZ = Math.max(r.z1, r.z2) + r.width * 0.5 + 2.5;
      if (maxX > rMinX && minX < rMaxX && maxZ > rMinZ && minZ < rMaxZ) {
        return false;
      }
    }

    // 2. Check against water basins & steep hill slopes at 9 sample points
    const xs = [minX, cx, maxX];
    const zs = [minZ, cz, maxZ];
    for (let ix = 0; ix < 3; ix++) {
      for (let iz = 0; iz < 3; iz++) {
        const px = xs[ix];
        const pz = zs[iz];
        if (
          isWestLakeBasin(px, pz) ||
          isQiantangRiverBasin(px, pz) ||
          isWaterAt(px, pz)
        ) {
          return false;
        }
        // Keep clear of Sunset Hill slopes
        if (Math.hypot(px - -128, pz - 215) < 64) {
          return false;
        }
      }
    }

    // 3. Check against all landmark / garage / ramp / collectible exclusion zones
    for (let i = 0; i < this.exclusionZones.length; i++) {
      const z = this.exclusionZones[i];
      if (maxX > z.minX && minX < z.maxX && maxZ > z.minZ && minZ < z.maxZ) {
        return false;
      }
    }

    // 4. Check against existing colliders (2.2m alleyway spacing)
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (
        cx + halfW + 2.2 > c.minX &&
        cx - halfW - 2.2 < c.maxX &&
        cz + halfD + 2.2 > c.minZ &&
        cz - halfD - 2.2 < c.maxZ
      ) {
        return false;
      }
    }

    return true;
  }

  /**
   * 1. Ground terrain with grass texture + sculpted 3D Sunset Hill & Solitary Hill
   *    and carved basins for West Lake & Qiantang River.
   */
  private buildTerrain(): void {
    const size = WORLD_HALF_SIZE * 2 + 160;
    const segs = 160;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cLush = new THREE.Color(0x52804a);
    const cUrban = new THREE.Color(0x6d7578);
    const cHill = new THREE.Color(0x416e3d);
    const cBed = new THREE.Color(0x1f363c);
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      let vy = 0;
      cTmp.copy(cLush);

      // Sunset Hill (Leifeng Pagoda hill) exact match to getTerrainHeightAt
      const lDist = Math.hypot(vx - -128, vz - 215);
      if (lDist < 62) {
        const t = Math.max(0, 1 - lDist / 62);
        const smooth = t * t * (3 - 2 * t);
        vy = Math.max(vy, smooth * 11.5);
        cTmp.copy(cHill);
      }

      // Solitary Hill Island exact match to getTerrainHeightAt
      if (isSolitaryHillIsland(vx, vz)) {
        const sdx = (vx - -175) / 48;
        const sdz = (vz - -135) / 28;
        const r = Math.hypot(sdx, sdz);
        vy = Math.max(vy, Math.max(0, 1 - r) * 3.2);
        cTmp.copy(cHill);
      } else if (isWestLakeBasin(vx, vz)) {
        // Carve West Lake basin smoothly below WATER_LEVEL
        const dx = (vx - -188) / 165;
        const dz = (vz - -32) / 158;
        const r = Math.hypot(dx, dz);
        const depthFactor = Math.min(1, Math.max(0, (1 - r) * 6.5));
        vy = -2.6 * depthFactor;
        cTmp.copy(cBed);
      } else if (vx > 368 && vx < 438 && Math.abs(vz) < 520) {
        // Carve Qiantang River channel cleanly below WATER_LEVEL
        const edgeDist = Math.min(vx - 368, 438 - vx);
        const depthFactor = Math.min(1, edgeDist / 5.5);
        vy = -3.2 * depthFactor;
        cTmp.copy(cBed);
      } else if (vx >= 2 && vx <= 364 && vz >= -240 && vz <= 365) {
        // Urban Hangzhou plaza tint
        cTmp.copy(cUrban);
      }

      // Keep Hubin Pier approach land gently graded
      if (vx > -24 && vx < 2 && vz > -48 && vz < -16) {
        vy = Math.min(vy, -1.6);
      }

      pos.setY(i, vy);
      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const grassTex = createGrassTexture();
    grassTex.repeat.set(90, 90);

    const terrainMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.04,
    });

    const terrain = new THREE.Mesh(geo, terrainMat);
    terrain.receiveShadow = true;
    this.group.add(terrain);
  }

  /**
   * 2. West Lake & Qiantang River shimmering water planes, stone embankments,
   *    floating lotus clusters (荷叶), and Hubin Wooden Boat Pier (-12, 0.2, -32).
   */
  private buildWaterAndShorelines(): {
    westLakeMat: THREE.ShaderMaterial;
    qiantangMat: THREE.ShaderMaterial;
  } {
    const westLakeMat = createHangzhouWaterMaterial(false);
    const qiantangMat = createHangzhouWaterMaterial(true);

    // Subdivided radial elliptical water surface for smooth vertex waves across West Lake
    const rings = 18;
    const segs = 64;
    const lakePos: number[] = [0, 0, 0];
    const lakeUv: number[] = [0.5, 0.5];
    const lakeIdx: number[] = [];
    for (let r = 1; r <= rings; r++) {
      const frac = r / rings;
      for (let s = 0; s < segs; s++) {
        const theta = (s / segs) * Math.PI * 2;
        const x = Math.cos(theta) * frac * 174;
        const z = Math.sin(theta) * frac * 166;
        lakePos.push(x, 0, z);
        lakeUv.push(0.5 + 0.5 * Math.cos(theta) * frac, 0.5 + 0.5 * Math.sin(theta) * frac);
      }
    }
    for (let s = 0; s < segs; s++) {
      const next = (s + 1) % segs;
      lakeIdx.push(0, 1 + next, 1 + s);
    }
    for (let r = 1; r < rings; r++) {
      const rowA = 1 + (r - 1) * segs;
      const rowB = 1 + r * segs;
      for (let s = 0; s < segs; s++) {
        const next = (s + 1) % segs;
        lakeIdx.push(rowA + s, rowA + next, rowB + next);
        lakeIdx.push(rowA + s, rowB + next, rowB + s);
      }
    }
    const lakeGeo = new THREE.BufferGeometry();
    lakeGeo.setAttribute('position', new THREE.Float32BufferAttribute(lakePos, 3));
    lakeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lakeUv, 2));
    lakeGeo.setIndex(lakeIdx);
    lakeGeo.computeVertexNormals();

    const westLake = new THREE.Mesh(lakeGeo, westLakeMat);
    westLake.position.set(-188, WATER_LEVEL, -32);
    westLake.userData.isDynamic = true;
    this.group.add(westLake);

    // Qiantang River wide subdivided water channel x ∈ [364, 442]
    const riverGeo = new THREE.PlaneGeometry(80, WORLD_HALF_SIZE * 2 + 160, 16, 72);
    riverGeo.rotateX(-Math.PI / 2);
    const qiantangRiver = new THREE.Mesh(riverGeo, qiantangMat);
    qiantangRiver.position.set(403, WATER_LEVEL, 0);
    qiantangRiver.userData.isDynamic = true;
    this.group.add(qiantangRiver);

    // Crisp granite riverfront seawalls along Qiantang River banks (x = 368 and x = 438)
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x8f97a0, roughness: 0.8 });
    for (const bx of [367.2, 438.8]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.6, WORLD_HALF_SIZE * 2), wallMat);
      wall.position.set(bx, -1.65, 0);
      wall.receiveShadow = true;
      this.group.add(wall);
    }

    // Floating West Lake Lotus Leaf Clusters (荷叶 + pink lotus flowers) near shores!
    this.buildLotusClusters();

    // Hubin Wooden Boat Pier at (-12, 0.2, -32), covering x ∈ [-24, 0], z ∈ [-46, -18]
    this.buildHubinWoodenPier();

    return { westLakeMat, qiantangMat };
  }

  private buildLotusClusters(): void {
    const rand = createSeededRandom(202605);
    const clusterCenters: Array<[number, number, number]> = [
      [-40, -108, 12],
      [-76, -112, 10],
      [-120, -120, 12],
      [-36, 18, 14],
      [-65, 78, 14],
      [-125, 106, 13],
      [-228, -68, 12],
      [-228, 36, 14],
      [-262, -18, 12],
      [-145, 34, 11],
      [-182, -96, 11],
      [-44, -68, 10],
    ];

    const leafPositions: Array<{ x: number; z: number; scale: number; rot: number }> = [];
    const flowerPositions: Array<{ x: number; z: number; scale: number }> = [];

    for (const [cx, cz, count] of clusterCenters) {
      for (let i = 0; i < count; i++) {
        const ang = rand() * Math.PI * 2;
        const dist = 1.2 + rand() * 11;
        const lx = cx + Math.cos(ang) * dist;
        const lz = cz + Math.sin(ang) * dist;
        if (!isWaterAt(lx, lz)) continue;
        leafPositions.push({
          x: lx,
          z: lz,
          scale: 0.75 + rand() * 0.95,
          rot: rand() * Math.PI * 2,
        });
        if (rand() < 0.28) {
          flowerPositions.push({ x: lx, z: lz, scale: 0.5 + rand() * 0.4 });
        }
      }
    }

    const leafGeo = new THREE.CylinderGeometry(0.85, 0.85, 0.06, 10, 1, false, 0, Math.PI * 1.88);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f7a44, roughness: 0.7 });
    const leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, leafPositions.length);
    const dummy = new THREE.Object3D();

    leafPositions.forEach((p, idx) => {
      dummy.position.set(p.x, WATER_LEVEL + 0.05, p.z);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.set(p.scale, 1, p.scale);
      dummy.updateMatrix();
      leafMesh.setMatrixAt(idx, dummy.matrix);
    });
    leafMesh.instanceMatrix.needsUpdate = true;
    this.group.add(leafMesh);

    if (flowerPositions.length > 0) {
      const flowerGeo = new THREE.ConeGeometry(0.45, 0.52, 6);
      const flowerMat = new THREE.MeshStandardMaterial({
        color: 0xffa6c4,
        emissive: 0x5c1f38,
        emissiveIntensity: 0.35,
        roughness: 0.45,
      });
      const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerPositions.length);
      flowerPositions.forEach((p, idx) => {
        dummy.position.set(p.x, WATER_LEVEL + 0.26, p.z);
        dummy.rotation.set(Math.PI, idx * 0.7, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        flowerMesh.setMatrixAt(idx, dummy.matrix);
      });
      flowerMesh.instanceMatrix.needsUpdate = true;
      this.group.add(flowerMesh);
    }
  }

  private buildHubinWoodenPier(): void {
    const pier = new THREE.Group();
    const deckWoodMat = new THREE.MeshStandardMaterial({ color: 0x7c5334, roughness: 0.8 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x4a2f1c, roughness: 0.85 });
    const roofTileMat = new THREE.MeshStandardMaterial({ color: 0x262d36, roughness: 0.7 });
    const lanternMat = this.registerNightMat(
      {
        color: 0xffe9b5,
        emissive: 0xffb340,
        emissiveIntensity: 1.0,
        roughness: 0.2,
      },
      0.55,
      2.35
    );

    // Main drivable/walkable wooden boardwalk deck: x ∈ [-24, 0], z ∈ [-46, -18], top at y = 0.2
    const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(24, 0.45, 28), deckWoodMat);
    mainDeck.position.set(-12, -0.02, -32);
    mainDeck.receiveShadow = true;
    pier.add(mainDeck);

    // Wooden support pilings descending into West Lake
    for (let px = -23; px <= -3; px += 5) {
      for (let pz = -45; pz <= -19; pz += 6.5) {
        const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 3.2, 8), darkWoodMat);
        piling.position.set(px, -1.6, pz);
        pier.add(piling);
      }
    }

    // Perimeter wooden mooring bollards + warm pier lanterns along the north & south edges
    for (const pz of [-45.3, -18.7]) {
      for (const px of [-23, -15, -7]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 2.2, 8), darkWoodMat);
        post.position.set(px, 1.3, pz);
        pier.add(post);

        const light = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.36), lanternMat);
        light.position.set(px, 2.55, pz);
        pier.add(light);
      }
    }

    // Traditional lakeside boat-ticket awning pavilion on the north side of the pier (leaves dock open!)
    const pavilion = new THREE.Group();
    pavilion.position.set(-10, 0.2, -42.2);
    for (const sx of [-3.2, 3.2]) {
      for (const sz of [-1.8, 1.8]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 3.6, 8), darkWoodMat);
        col.position.set(sx, 1.8, sz);
        pavilion.add(col);
      }
    }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(5.2, 1.6, 4), roofTileMat);
    roof.scale.set(1.2, 1, 0.85);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 4.35;
    pavilion.add(roof);

    const pierSignTex = createShopSignTexture('西湖游船码头', '#102736', '#33f5e6', 'HUBIN SPEEDBOAT PIER');
    const pierSignMat = this.registerNightMat(
      {
        map: pierSignTex,
        emissive: 0xffffff,
        emissiveMap: pierSignTex,
        emissiveIntensity: 0.75,
        roughness: 0.3,
      },
      0.45,
      1.6
    );
    const signBoard = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.35), pierSignMat);
    signBoard.position.set(0, 3.4, 2.05);
    pavilion.add(signBoard);
    pier.add(pavilion);

    this.group.add(pier);
  }

  /**
   * 3. Road Network, Elevated Arched Bridges, Sidewalks/Curbs & Crosswalk Stripes.
   */
  private buildRoadNetwork(): void {
    const roadGroup = new THREE.Group();
    roadGroup.name = 'RoadNetwork';

    const roadTex = createRoadTexture(false);
    const bridgeTex = createRoadTexture(true);

    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: 0.78,
      metalness: 0.08,
    });
    const bridgeMat = new THREE.MeshStandardMaterial({
      map: bridgeTex,
      roughness: 0.72,
      metalness: 0.1,
    });
    const sidewalkMat = new THREE.MeshStandardMaterial({
      color: 0xa4abb5,
      roughness: 0.86,
    });
    const girderMat = new THREE.MeshStandardMaterial({
      color: 0x626a75,
      roughness: 0.8,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xf0f4f8,
      roughness: 0.65,
    });

    for (const road of ROADS) {
      if (road.isBridge) {
        this.buildBridgeRoadMesh(roadGroup, road, bridgeMat, girderMat);
      } else {
        this.buildFlatRoadMesh(roadGroup, road, roadMat, sidewalkMat);
      }
    }

    // Add clean intersection pads & white zebra crosswalks at major N-S / E-W crossings
    const nsRoads = ROADS.filter((r) => !r.isBridge && Math.abs(r.x1 - r.x2) < 1);
    const ewRoads = ROADS.filter((r) => !r.isBridge && Math.abs(r.z1 - r.z2) < 1);
    const padMat = new THREE.MeshStandardMaterial({ color: 0x262b33, roughness: 0.82 });

    for (const ns of nsRoads) {
      const rx = ns.x1;
      const zMin = Math.min(ns.z1, ns.z2);
      const zMax = Math.max(ns.z1, ns.z2);

      for (const ew of ewRoads) {
        const rz = ew.z1;
        const xMin = Math.min(ew.x1, ew.x2);
        const xMax = Math.max(ew.x1, ew.x2);

        if (rx >= xMin - 2 && rx <= xMax + 2 && rz >= zMin - 2 && rz <= zMax + 2) {
          // Dark asphalt intersection square to eliminate overlapping lane markings
          const pad = new THREE.Mesh(
            new THREE.PlaneGeometry(ns.width + 0.6, ew.width + 0.6),
            padMat
          );
          pad.rotation.x = -Math.PI / 2;
          pad.position.set(rx, 0.085, rz);
          pad.receiveShadow = true;
          roadGroup.add(pad);

          // Zebra crosswalk stripes on 4 sides of major city intersections
          const stripeCount = 5;
          for (const side of [-1, 1]) {
            const cz = rz + side * (ew.width * 0.5 + 1.9);
            for (let s = 0; s < stripeCount; s++) {
              const t = (s / (stripeCount - 1) - 0.5) * (ns.width - 3.6);
              const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 2.6), stripeMat);
              stripe.rotation.x = -Math.PI / 2;
              stripe.position.set(rx + t, 0.095, cz);
              roadGroup.add(stripe);
            }

            const cx = rx + side * (ns.width * 0.5 + 1.9);
            for (let s = 0; s < stripeCount; s++) {
              const t = (s / (stripeCount - 1) - 0.5) * (ew.width - 3.6);
              const stripe = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.95), stripeMat);
              stripe.rotation.x = -Math.PI / 2;
              stripe.position.set(cx, 0.095, rz + t);
              roadGroup.add(stripe);
            }
          }
        }
      }
    }

    this.group.add(roadGroup);
  }

  private buildFlatRoadMesh(
    parent: THREE.Group,
    road: RoadSegment,
    roadMat: THREE.MeshStandardMaterial,
    sidewalkMat: THREE.MeshStandardMaterial
  ): void {
    const dx = road.x2 - road.x1;
    const dz = road.z2 - road.z1;
    const length = Math.hypot(dx, dz);
    const cx = (road.x1 + road.x2) * 0.5;
    const cz = (road.z1 + road.z2) * 0.5;
    const isNS = Math.abs(dx) < Math.abs(dz);

    // Road asphalt plane with exact UV tiling along V (matching createRoadTexture vertical lanes!)
    const planeGeo = new THREE.PlaneGeometry(road.width, length);
    const uv = planeGeo.attributes.uv;
    const vRepeat = Math.max(1, length / 18);
    for (let i = 0; i < uv.count; i++) {
      uv.setY(i, uv.getY(i) * vRepeat);
    }
    planeGeo.rotateX(-Math.PI / 2);
    if (!isNS) {
      planeGeo.rotateY(Math.PI / 2);
    }

    const roadMesh = new THREE.Mesh(planeGeo, roadMat);
    // Tiny Y offset between N-S and E-W roads prevents Z-fighting completely
    roadMesh.position.set(cx, isNS ? 0.055 : 0.068, cz);
    roadMesh.receiveShadow = true;
    parent.add(roadMesh);

    // Wide concrete sidewalks flanking both edges underneath the road
    const swGeo = new THREE.PlaneGeometry(road.width + 4.4, length);
    swGeo.rotateX(-Math.PI / 2);
    if (!isNS) {
      swGeo.rotateY(Math.PI / 2);
    }
    const sidewalk = new THREE.Mesh(swGeo, sidewalkMat);
    sidewalk.position.set(cx, 0.032, cz);
    sidewalk.receiveShadow = true;
    parent.add(sidewalk);
  }

  /**
   * Builds elevated/arched bridge road surfaces matching getTerrainHeightAt EXACTLY:
   * - Broken Bridge / Bai Causeway (z = -135)
   * - Su Causeway (x = -245)
   * - Qiantang River Bridges (z = -165 and z = 185)
   */
  private buildBridgeRoadMesh(
    parent: THREE.Group,
    road: RoadSegment,
    bridgeMat: THREE.MeshStandardMaterial,
    girderMat: THREE.MeshStandardMaterial
  ): void {
    const isNS = Math.abs(road.x2 - road.x1) < Math.abs(road.z2 - road.z1);

    if (isNS) {
      // Su Causeway (x = -245, z ∈ [-225, 175], flat crown at y = 0.40)
      const length = Math.abs(road.z2 - road.z1);
      const cz = (road.z1 + road.z2) * 0.5;

      // Stone causeway embankment descending into West Lake
      const embank = new THREE.Mesh(
        new THREE.BoxGeometry(road.width + 2.6, 2.8, length),
        new THREE.MeshStandardMaterial({ color: 0x878d8a, roughness: 0.85 })
      );
      embank.position.set(road.x1, -1.0, cz);
      embank.receiveShadow = true;
      parent.add(embank);

      const deckGeo = new THREE.PlaneGeometry(road.width, length);
      const uv = deckGeo.attributes.uv;
      const vRepeat = Math.max(1, length / 16);
      for (let i = 0; i < uv.count; i++) {
        uv.setY(i, uv.getY(i) * vRepeat);
      }
      deckGeo.rotateX(-Math.PI / 2);
      const deck = new THREE.Mesh(deckGeo, bridgeMat);
      deck.position.set(road.x1, 0.42, cz);
      deck.receiveShadow = true;
      parent.add(deck);
      return;
    }

    // East-West Arched Bridges (Broken Bridge & Qiantang Bridges)
    const xStart = Math.min(road.x1, road.x2);
    const xEnd = Math.max(road.x1, road.x2);
    const rz = road.z1;
    const isBroken = Math.abs(rz - -135) < 5;
    const segs = isBroken ? 56 : 44;
    const halfW = road.width * 0.5;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = xStart + t * (xEnd - xStart);
      const y = (isBroken ? getBrokenBridgeArchY(x) : getQiantangArchY(x)) + 0.04;
      const vCoord = (x - xStart) / 16;

      // Left edge (z = rz - halfW), Right edge (z = rz + halfW)
      positions.push(x, y, rz - halfW);
      uvs.push(0, vCoord);

      positions.push(x, y, rz + halfW);
      uvs.push(1, vCoord);

      if (i < segs) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2);
        indices.push(base + 1, base + 3, base + 2);
      }
    }

    const deckGeo = new THREE.BufferGeometry();
    deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    deckGeo.setIndex(indices);
    deckGeo.computeVertexNormals();

    const deckMesh = new THREE.Mesh(deckGeo, bridgeMat);
    deckMesh.receiveShadow = true;
    parent.add(deckMesh);

    // Underside structural box-girder / causeway stone support following the exact arch
    const stepX = (xEnd - xStart) / segs;
    for (let i = 0; i < segs; i++) {
      const x0 = xStart + i * stepX;
      const x1 = x0 + stepX;
      const xm = (x0 + x1) * 0.5;
      const y0 = isBroken ? getBrokenBridgeArchY(x0) : getQiantangArchY(x0);
      const y1 = isBroken ? getBrokenBridgeArchY(x1) : getQiantangArchY(x1);
      const ym = (y0 + y1) * 0.5;
      const segLen = Math.hypot(stepX, y1 - y0);
      const pitch = Math.atan2(y1 - y0, stepX);

      // On Bai Causeway outside the Broken Bridge arch, extend stone embankment into lake
      if (isBroken && Math.abs(xm - -58) >= 24) {
        const stoneBase = new THREE.Mesh(new THREE.BoxGeometry(stepX + 0.1, 2.5, road.width + 1.8), girderMat);
        stoneBase.position.set(xm, ym - 1.28, rz);
        parent.add(stoneBase);
      } else {
        const girder = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.1, 1.15, road.width + 1.0), girderMat);
        girder.position.set(xm, ym - 0.62, rz);
        girder.rotation.z = pitch;
        parent.add(girder);
      }
    }
  }

  /**
   * 5. All 6 Stunt Ramps (STUNT_RAMPS) with exact wedge geometry aligned to getTerrainHeightAt,
   *    glowing chevron ramp texture, and neon side rails!
   */
  private buildStuntRamps(): void {
    const rampTex = createRampTexture();
    const deckMat = this.registerNightMat(
      {
        map: rampTex,
        emissive: 0xffffff,
        emissiveMap: rampTex,
        emissiveIntensity: 0.75,
        roughness: 0.35,
        metalness: 0.25,
      },
      0.45,
      1.35
    );
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x1e2633,
      metalness: 0.65,
      roughness: 0.4,
    });
    const railCyanMat = this.registerNightMat(
      {
        color: 0x2df5e6,
        emissive: 0x1ee3cf,
        emissiveIntensity: 1.3,
        roughness: 0.2,
      },
      0.7,
      2.6
    );
    const railCoralMat = this.registerNightMat(
      {
        color: 0xff6b5a,
        emissive: 0xff5442,
        emissiveIntensity: 1.3,
        roughness: 0.2,
      },
      0.7,
      2.6
    );

    for (const r of STUNT_RAMPS) {
      this.buildSingleRamp(r, deckMat, frameMat, railCyanMat, railCoralMat);
    }
  }

  private buildSingleRamp(
    r: RampDef,
    deckMat: THREE.MeshStandardMaterial,
    frameMat: THREE.MeshStandardMaterial,
    railCyanMat: THREE.MeshStandardMaterial,
    railCoralMat: THREE.MeshStandardMaterial
  ): void {
    const g = new THREE.Group();
    const baseY = isOnQiantangBridge(r.x, r.z) ? getQiantangArchY(r.x) + 0.05 : 0.06;
    g.position.set(r.x, baseY, r.z);
    // Three.js rotationY maps local +Z top lip to (+sin(ry), +cos(ry)), matching getTerrainHeightAt
    g.rotation.y = r.rotationY;

    const hw = r.width * 0.5;
    const hl = r.length * 0.5;
    const h = r.height;

    // Top sloped deck quad: bottom lip at localZ = -hl (y = 0, V = 0), top launch lip at localZ = +hl (y = h, V = 1)
    const deckGeo = new THREE.BufferGeometry();
    const deckVerts = new Float32Array([
      -hw, 0.02, -hl,
      hw, 0.02, -hl,
      hw, h, hl,
      -hw, h, hl,
    ]);
    const deckUvs = new Float32Array([
      0, 0,
      1, 0,
      1, 1,
      0, 1,
    ]);
    deckGeo.setAttribute('position', new THREE.BufferAttribute(deckVerts, 3));
    deckGeo.setAttribute('uv', new THREE.BufferAttribute(deckUvs, 2));
    deckGeo.setIndex([0, 2, 1, 0, 3, 2]);
    deckGeo.computeVertexNormals();

    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.castShadow = true;
    deckMesh.receiveShadow = true;
    g.add(deckMesh);

    // Solid metallic wedge side walls & back support face
    const wedgeGeo = new THREE.BufferGeometry();
    const wedgeVerts = new Float32Array([
      // Left triangular side (x = -hw)
      -hw, 0, -hl,  -hw, 0, hl,  -hw, h, hl,
      // Right triangular side (x = +hw)
      hw, 0, -hl,  hw, h, hl,  hw, 0, hl,
      // Back vertical face (z = +hl)
      -hw, 0, hl,  hw, 0, hl,  hw, h, hl,
      -hw, 0, hl,  hw, h, hl,  -hw, h, hl,
    ]);
    wedgeGeo.setAttribute('position', new THREE.BufferAttribute(wedgeVerts, 3));
    wedgeGeo.computeVertexNormals();
    const wedgeMesh = new THREE.Mesh(wedgeGeo, frameMat);
    wedgeMesh.castShadow = true;
    g.add(wedgeMesh);

    // Neon glowing side rails following the ramp slope
    const slopeLen = Math.hypot(r.length, h);
    const slopePitch = Math.atan2(h, r.length);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.34, slopeLen),
        side < 0 ? railCyanMat : railCoralMat
      );
      rail.position.set(side * (hw + 0.12), h * 0.5 + 0.2, 0);
      rail.rotation.x = -slopePitch;
      g.add(rail);
    }

    // Glowing launch lip strip at the very top edge
    const lipBar = new THREE.Mesh(new THREE.BoxGeometry(r.width + 0.4, 0.2, 0.28), railCyanMat);
    lipBar.position.set(0, h + 0.05, hl);
    g.add(lipBar);

    this.group.add(g);
  }

  /**
   * 6. Both Drive-In Garages (河坊街改装喷漆厂 & 钱江超跑定制中心)
   *    Open bay arches, glowing cyan pulsing ground markers, and 改装喷漆坊 signage.
   */
  private buildGarages(): void {
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x2a313d,
      roughness: 0.6,
      metalness: 0.35,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x1b222c,
      roughness: 0.5,
      metalness: 0.5,
    });
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0x454d58,
      roughness: 0.8,
    });
    const neonCyanMat = this.registerNightMat(
      {
        color: 0x2bf5e6,
        emissive: 0x1ee3cf,
        emissiveIntensity: 1.5,
        roughness: 0.2,
      },
      0.8,
      2.8
    );
    const neonGoldMat = this.registerNightMat(
      {
        color: 0xffd266,
        emissive: 0xffae2b,
        emissiveIntensity: 1.3,
        roughness: 0.2,
      },
      0.65,
      2.4
    );

    GARAGES.forEach((gar, idx) => {
      const g = new THREE.Group();
      g.position.set(gar.x, 0, gar.z);

      // Hefang Garage opens South (+Z toward Hefang St z=232); Qianjiang Garage opens North (-Z toward Beishan St z=-225)
      const openDirZ = gar.id === 'hefang_garage' ? 1 : -1;
      const rotY = openDirZ > 0 ? 0 : Math.PI;
      g.rotation.y = rotY;

      // Paved concrete driveway & bay floor apron connecting out toward the street
      const apron = new THREE.Mesh(new THREE.BoxGeometry(21, 0.14, 34), apronMat);
      apron.position.set(0, 0.07, 8);
      apron.receiveShadow = true;
      g.add(apron);

      // Left wall, Right wall, Back wall (open drive-in bay on +Z front!)
      const bayHalfW = 9.5;
      const bayDepth = 16;
      const bayH = 7.4;

      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(1.4, bayH, bayDepth), wallMat);
      leftWall.position.set(-bayHalfW, bayH * 0.5, 0);
      leftWall.castShadow = true;
      g.add(leftWall);

      const rightWall = new THREE.Mesh(new THREE.BoxGeometry(1.4, bayH, bayDepth), wallMat);
      rightWall.position.set(bayHalfW, bayH * 0.5, 0);
      rightWall.castShadow = true;
      g.add(rightWall);

      const backWall = new THREE.Mesh(new THREE.BoxGeometry(bayHalfW * 2 + 1.4, bayH, 1.4), wallMat);
      backWall.position.set(0, bayH * 0.5, -bayDepth * 0.5);
      backWall.castShadow = true;
      g.add(backWall);

      // Roof canopy with cantilevered overhang over the open entrance
      const roof = new THREE.Mesh(new THREE.BoxGeometry(bayHalfW * 2 + 2.8, 1.0, bayDepth + 4.5), roofMat);
      roof.position.set(0, bayH + 0.5, 1.2);
      roof.castShadow = true;
      g.add(roof);

      // Glowing neon cyan arch framing the open drive-in bay entrance
      const topArch = new THREE.Mesh(new THREE.BoxGeometry(bayHalfW * 2 + 2.4, 0.42, 0.42), neonCyanMat);
      topArch.position.set(0, bayH - 0.1, bayDepth * 0.5 + 0.1);
      g.add(topArch);

      for (const side of [-1, 1]) {
        const postGlow = new THREE.Mesh(new THREE.BoxGeometry(0.35, bayH, 0.35), neonCyanMat);
        postGlow.position.set(side * (bayHalfW - 0.72), bayH * 0.5, bayDepth * 0.5 + 0.1);
        g.add(postGlow);
      }

      // Interior overhead gold work light bars
      for (const lz of [-3.5, 2.5]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(12, 0.22, 0.4), neonGoldMat);
        bar.position.set(0, bayH - 0.25, lz);
        g.add(bar);
      }

      // Prominent "改装喷漆坊" illuminated signboard on the front fascia
      const signTex = createShopSignTexture('改装喷漆坊', '#0d1e2b', '#2af5e6', gar.nameZh);
      const signMat = this.registerNightMat(
        {
          map: signTex,
          emissive: 0xffffff,
          emissiveMap: signTex,
          emissiveIntensity: 0.9,
          roughness: 0.25,
        },
        0.55,
        1.85
      );
      const signBoard = new THREE.Mesh(new THREE.PlaneGeometry(15.5, 3.2), signMat);
      signBoard.position.set(0, bayH + 2.2, bayDepth * 0.5 + 1.8);
      g.add(signBoard);

      const signBack = new THREE.Mesh(new THREE.BoxGeometry(16.0, 3.6, 0.5), roofMat);
      signBack.position.set(0, bayH + 2.2, bayDepth * 0.5 + 1.5);
      g.add(signBack);

      // Glowing animated cyan ground marker ring right at (gar.x, gar.z)
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x24f5e6,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const outerRing = new THREE.Mesh(new THREE.RingGeometry(4.4, 5.2, 36), ringMat);
      outerRing.rotation.x = -Math.PI / 2;
      outerRing.position.set(0, 0.18, 0);
      outerRing.userData.isDynamic = true;
      g.add(outerRing);

      const innerDisc = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.75, 28), ringMat);
      innerDisc.rotation.x = -Math.PI / 2;
      innerDisc.position.set(0, 0.18, 0);
      innerDisc.userData.isDynamic = true;
      g.add(innerDisc);

      this.garageRings.push({ outerRing, innerDisc, mat: ringMat, phase: idx * 1.9 });
      this.group.add(g);

      // Colliders ONLY on outer side walls & back wall — full drive-in interior around (gar.x, gar.z) is OPEN!
      const backZ = gar.z - openDirZ * (bayDepth * 0.5);
      this.colliders.push(
        {
          minX: gar.x - bayHalfW - 0.9,
          maxX: gar.x - bayHalfW + 0.9,
          minZ: gar.z - bayDepth * 0.5,
          maxZ: gar.z + bayDepth * 0.5,
          maxY: bayH + 1,
          tag: `${gar.id}_l`,
        },
        {
          minX: gar.x + bayHalfW - 0.9,
          maxX: gar.x + bayHalfW + 0.9,
          minZ: gar.z - bayDepth * 0.5,
          maxZ: gar.z + bayDepth * 0.5,
          maxY: bayH + 1,
          tag: `${gar.id}_r`,
        },
        {
          minX: gar.x - bayHalfW - 0.9,
          maxX: gar.x + bayHalfW + 0.9,
          minZ: backZ - 0.9,
          maxZ: backZ + 0.9,
          maxY: bayH + 1,
          tag: `${gar.id}_back`,
        }
      );
    });
  }

  /**
   * 7. Procedural City Districts across Hangzhou:
   *    - Hubin / Yan'an Rd (mid-rise commercial + glowing Chinese neon shop signs)
   *    - Hefang Ancient Street (low-rise Jiangnan 粉墙黛瓦 + red lanterns)
   *    - Qianjiang New City CBD (45m-115m skyscrapers + aviation beacons)
   *    - Binjiang Hi-Tech Park (sleek glass tech campuses + cyan LED trims)
   */
  private buildCityDistricts(): void {
    const rand = createSeededRandom(952708);
    const cityGroup = new THREE.Group();
    cityGroup.name = 'HangzhouDistricts';

    // Shared skyscraper materials (variants 0..3)
    const skyColors = [0xdbe8f5, 0xf2e4c8, 0xcbe8f0, 0xdfe4ee];
    const skyEmissives = [0x9ae4ff, 0xffd27d, 0x73f2eb, 0xffb88c];
    const skyTexSets: Array<{ map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture }> = [];
    for (let v = 0; v < 4; v++) {
      const texSet = createSkyscraperTexture(v);
      skyTexSets.push(texSet);
      const mat = new THREE.MeshStandardMaterial({
        color: skyColors[v],
        map: texSet.map,
        emissive: skyEmissives[v],
        emissiveMap: texSet.emissiveMap,
        emissiveIntensity: 0.9,
        roughness: 0.28,
        metalness: 0.55,
      });
      this.skyscraperMats.push(mat);
    }

    // Dedicated Qianjiang New City LED Light Show (钱塘江灯光秀) skyline wave bands
    const cbdBandCount = 12;
    for (let b = 0; b < cbdBandCount; b++) {
      const v = b % 4;
      const texSet = skyTexSets[v];
      const baseEmissive = new THREE.Color(skyEmissives[v]);
      const facadeMat = new THREE.MeshStandardMaterial({
        color: skyColors[v],
        map: texSet.map,
        emissive: baseEmissive.clone(),
        emissiveMap: texSet.emissiveMap,
        emissiveIntensity: 0.9,
        roughness: 0.26,
        metalness: 0.58,
      });
      const haloMat = new THREE.MeshStandardMaterial({
        color: 0x3ef7ec,
        emissive: 0x1ee3cf,
        emissiveIntensity: 1.35,
        roughness: 0.2,
      });
      this.qianjiangLightShowBands.push({
        facadeMat,
        haloMat,
        baseEmissive,
        phase: (b / cbdBandCount) * Math.PI * 2,
      });
    }

    // Shared Jiangnan white-wall & dark-tile materials for Hefang Street
    const jiangnanWallTex = createJiangnanWallTexture();
    const jiangnanWallMat = new THREE.MeshStandardMaterial({
      map: jiangnanWallTex,
      roughness: 0.82,
    });
    const darkTileMat = new THREE.MeshStandardMaterial({
      color: 0x262c35,
      roughness: 0.72,
      metalness: 0.14,
    });
    const roofTrimMat = new THREE.MeshStandardMaterial({
      color: 0x2d3644,
      roughness: 0.45,
      metalness: 0.55,
    });
    const cyanLedMat = this.registerNightMat(
      {
        color: 0x3ef7ec,
        emissive: 0x1ee3cf,
        emissiveIntensity: 1.35,
        roughness: 0.2,
      },
      0.55,
      2.6
    );
    const redLanternMat = this.registerNightMat(
      {
        color: 0xff3b2f,
        emissive: 0xff281a,
        emissiveIntensity: 1.35,
        roughness: 0.28,
      },
      0.8,
      2.8
    );
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xff3333,
      emissive: 0xff1e1e,
      emissiveIntensity: 2.2,
    });
    this.beaconMats.push(beaconMat);

    // Prebuild glowing Chinese neon shop sign materials for Hubin & Yan'an Rd
    const hubinSigns: Array<{ text: string; bg: string; fg: string; sub: string }> = [
      { text: '知味观', bg: '#6e1418', fg: '#ffd966', sub: 'ZHIWEIGUAN DIM SUM' },
      { text: '龙井茶庄', bg: '#0f3b2c', fg: '#7df7c8', sub: 'WEST LAKE LONGJING TEA' },
      { text: '西湖游船', bg: '#0d263d', fg: '#3bf5eb', sub: 'WEST LAKE CRUISE' },
      { text: '杭州大厦', bg: '#161b2e', fg: '#ffbe4f', sub: 'HANGZHOU TOWER' },
      { text: '片儿川', bg: '#5e1a1a', fg: '#ffe082', sub: 'HANGZHOU NOODLES' },
      { text: '浙A超充站', bg: '#0b2e33', fg: '#29ffcf', sub: 'ZHE-A EV SUPERCHARGE' },
      { text: '湖滨夜市', bg: '#2e103d', fg: '#ff70a6', sub: 'HUBIN NIGHT MARKET' },
      { text: '丝绸名品', bg: '#1e2538', fg: '#f5d27a', sub: 'HANGZHOU SILK' },
    ];
    const hubinSignMats = hubinSigns.map((s) => {
      const tex = createShopSignTexture(s.text, s.bg, s.fg, s.sub);
      return this.registerNightMat(
        {
          map: tex,
          emissive: 0xffffff,
          emissiveMap: tex,
          emissiveIntensity: 0.9,
          roughness: 0.25,
        },
        0.5,
        1.9
      );
    });

    // Prebuild Hefang traditional shop plaques
    const hefangSigns: Array<{ text: string; bg: string; fg: string; sub: string }> = [
      { text: '胡庆余堂', bg: '#5c1212', fg: '#ffd86b', sub: 'HU QING YU TANG' },
      { text: '王星记扇庄', bg: '#3b1c12', fg: '#f7d070', sub: 'WANG XING JI FANS' },
      { text: '张小泉', bg: '#1e2229', fg: '#f5cb5c', sub: 'ZHANG XIAO QUAN' },
      { text: '定胜糕', bg: '#731919', fg: '#ffe38c', sub: 'DING SHENG CAKE' },
      { text: '南宋茶肆', bg: '#1d3629', fg: '#f7d87c', sub: 'SONG DYNASTY TEA' },
    ];
    const hefangSignMats = hefangSigns.map((s) => {
      const tex = createShopSignTexture(s.text, s.bg, s.fg, s.sub);
      return this.registerNightMat(
        {
          map: tex,
          emissive: 0xffb347,
          emissiveMap: tex,
          emissiveIntensity: 0.75,
          roughness: 0.35,
        },
        0.4,
        1.65
      );
    });

    // Prebuild Binjiang Hi-Tech campus signs
    const techSigns: Array<{ text: string; bg: string; fg: string; sub: string }> = [
      { text: '云谷科技', bg: '#091a2e', fg: '#2cf5e8', sub: 'YUNGU CLOUD TECH' },
      { text: '星辰AI', bg: '#121033', fg: '#68e8ff', sub: 'STARLIGHT AI LABS' },
      { text: '未来智算', bg: '#0a212e', fg: '#3dffcf', sub: 'FUTURE COMPUTE' },
      { text: '钱塘量子', bg: '#0f1830', fg: '#78b8ff', sub: 'QIANTANG QUANTUM' },
      { text: '西湖智驾', bg: '#0b2229', fg: '#2ef5d0', sub: 'WESTLAKE AUTONOMY' },
    ];
    const techSignMats = techSigns.map((s) => {
      const tex = createShopSignTexture(s.text, s.bg, s.fg, s.sub);
      return this.registerNightMat(
        {
          map: tex,
          emissive: 0xffffff,
          emissiveMap: tex,
          emissiveIntensity: 0.95,
          roughness: 0.22,
        },
        0.55,
        2.0
      );
    });

    let hubinSignIdx = 0;
    let hefangSignIdx = 0;
    let techSignIdx = 0;

    // ---------------------------------------------------------
    // District A: Hubin / Yan'an Rd Commercial Blocks
    // ---------------------------------------------------------
    const hubinBlocks: Array<[number, number, number, number]> = [
      [14, 70, -212, -92],
      [94, 160, -212, -92],
      [94, 160, -68, 18],
      [14, 70, 44, 148],
      [94, 160, 44, 148],
      // North of Beishan St scenic commercial edge
      [14, 70, -305, -240],
      [94, 160, -305, -240],
    ];

    for (const [bx1, bx2, bz1, bz2] of hubinBlocks) {
      const stepX = 25;
      const stepZ = 24;
      for (let x = bx1 + 11; x <= bx2 - 11; x += stepX) {
        for (let z = bz1 + 10; z <= bz2 - 10; z += stepZ) {
          const w = 14 + rand() * 7;
          const d = 14 + rand() * 7;
          if (!this.isClearOfRoadsAndWater(x, z, w * 0.5, d * 0.5, 4.0)) continue;

          const h = 18 + rand() * 24; // sleek mid-rise commercial 18m–42m
          const mat = this.skyscraperMats[Math.floor(rand() * this.skyscraperMats.length)];
          const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
          b.position.set(x, h * 0.5, z);
          b.castShadow = true;
          b.receiveShadow = true;
          cityGroup.add(b);

          // Rooftop mechanical crown & glowing trim
          const crown = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 2.4, d * 0.72), roofTrimMat);
          crown.position.set(x, h + 1.2, z);
          cityGroup.add(crown);

          if (rand() < 0.6) {
            const ledTrim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.36, d + 0.35), cyanLedMat);
            ledTrim.position.set(x, h - 0.5, z);
            cityGroup.add(ledTrim);
          }

          // Glowing Chinese neon shop sign on the street-facing lower facade!
          const signMat = hubinSignMats[hubinSignIdx % hubinSignMats.length];
          hubinSignIdx++;
          const signW = Math.min(w - 1.5, 11.5);
          const sign = new THREE.Mesh(new THREE.PlaneGeometry(signW, 2.8), signMat);
          // Orient sign toward nearest main avenue
          const faceWest = Math.abs(x - 0) < Math.abs(x - 82) || Math.abs(x - 82) < Math.abs(x - 172);
          if (faceWest) {
            sign.position.set(x - w * 0.5 - 0.14, 5.8, z);
            sign.rotation.y = -Math.PI / 2;
          } else {
            sign.position.set(x + w * 0.5 + 0.14, 5.8, z);
            sign.rotation.y = Math.PI / 2;
          }
          cityGroup.add(sign);

          // Second south/north facing sign on corner buildings
          if (rand() < 0.55) {
            const sign2 = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(w - 2, 10), 2.5), signMat);
            sign2.position.set(x, 6.2, z + d * 0.5 + 0.14);
            cityGroup.add(sign2);
          }

          this.colliders.push({
            minX: x - w * 0.5,
            maxX: x + w * 0.5,
            minZ: z - d * 0.5,
            maxZ: z + d * 0.5,
            maxY: h,
            tag: 'hubin_building',
          });
        }
      }
    }

    // ---------------------------------------------------------
    // District B: Hefang Ancient Street (粉墙黛瓦 Jiangnan Low-Rise + Lanterns)
    // ---------------------------------------------------------
    const hefangRows: Array<[number, number, number, number]> = [
      [14, 70, 174, 217],
      [94, 160, 174, 217],
      [14, 70, 246, 302],
      [94, 160, 246, 302],
    ];
    const lanternGeo = new THREE.SphereGeometry(0.36, 8, 6);

    for (const [bx1, bx2, bz1, bz2] of hefangRows) {
      for (let x = bx1 + 8; x <= bx2 - 8; x += 18) {
        for (let z = bz1 + 8; z <= bz2 - 8; z += 18) {
          const w = 11.5 + rand() * 3.5;
          const d = 10.5 + rand() * 3.5;
          if (!this.isClearOfRoadsAndWater(x, z, w * 0.5, d * 0.5, 3.8)) continue;

          const h = 7.2 + rand() * 4.0; // authentic 2-story Jiangnan height 7m–11m
          const bGroup = new THREE.Group();
          bGroup.position.set(x, 0, z);

          // Whitewashed Jiangnan plaster walls
          const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), jiangnanWallMat);
          walls.position.y = h * 0.5;
          walls.castShadow = true;
          walls.receiveShadow = true;
          bGroup.add(walls);

          // Stepped Horse-Head Gable Walls (马头墙) on East & West ends
          for (const sx of [-1, 1]) {
            const gable = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.2, d + 0.5), jiangnanWallMat);
            gable.position.set(sx * (w * 0.5 - 0.1), h + 1.0, 0);
            bGroup.add(gable);

            const gableCap = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.32, d + 0.9), darkTileMat);
            gableCap.position.set(sx * (w * 0.5 - 0.1), h + 2.22, 0);
            bGroup.add(gableCap);
          }

          // Pitched dark-grey Jiangnan tile roof (黛瓦)
          const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.3, d * 0.72, w + 1.6, 3), darkTileMat);
          roof.rotation.z = Math.PI / 2;
          roof.rotation.x = Math.PI / 6;
          roof.scale.set(0.65, 1, 1.08);
          roof.position.y = h + 1.45;
          roof.castShadow = true;
          bGroup.add(roof);

          // Hanging warm red lanterns under front eaves facing Hefang Street (z = 232)
          const frontSide = z < 232 ? 1 : -1;
          const eaveZ = frontSide * (d * 0.5 + 0.55);
          for (const lx of [-w * 0.32, 0, w * 0.32]) {
            const lantern = new THREE.Mesh(lanternGeo, redLanternMat);
            lantern.position.set(lx, 4.4, eaveZ);
            bGroup.add(lantern);
          }

          // Traditional carved wooden shop plaque on street-facing side
          const signMat = hefangSignMats[hefangSignIdx % hefangSignMats.length];
          hefangSignIdx++;
          const plaque = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 1.45), signMat);
          plaque.position.set(0, 5.2, frontSide * (d * 0.5 + 0.12));
          if (frontSide < 0) plaque.rotation.y = Math.PI;
          bGroup.add(plaque);

          cityGroup.add(bGroup);

          this.colliders.push({
            minX: x - w * 0.5,
            maxX: x + w * 0.5,
            minZ: z - d * 0.5,
            maxZ: z + d * 0.5,
            maxY: h + 2.5,
            tag: 'hefang_jiangnan',
          });
        }
      }
    }

    // ---------------------------------------------------------
    // District C: Qianjiang New City CBD (45m–115m Gleaming Skyscrapers!)
    // ---------------------------------------------------------
    const cbdBlocks: Array<[number, number, number, number]> = [
      [184, 250, -212, -92],
      [274, 338, -212, -92],
      [184, 250, -68, 18],
      [184, 250, 44, 148],
      // North riverfront skyline
      [184, 250, -295, -240],
      [274, 338, -295, -240],
    ];

    for (const [bx1, bx2, bz1, bz2] of cbdBlocks) {
      for (let x = bx1 + 14; x <= bx2 - 14; x += 28) {
        for (let z = bz1 + 14; z <= bz2 - 14; z += 28) {
          const w = 16 + rand() * 7;
          const d = 16 + rand() * 7;
          if (!this.isClearOfRoadsAndWater(x, z, w * 0.5, d * 0.5, 4.5)) continue;

          const h = 48 + rand() * 67; // towering 48m–115m Qianjiang CBD skyscrapers!
          // Consume RNG value to preserve deterministic layout across districts
          void rand();
          const zNorm = Math.max(0, Math.min(0.999, (z + 295) / 445));
          const xShift = x > 262 ? 0.14 : 0;
          const bandIdx = Math.floor(((zNorm + xShift) % 1) * this.qianjiangLightShowBands.length);
          const band = this.qianjiangLightShowBands[bandIdx];

          // Main stepped tower shaft
          const lowerH = h * 0.72;
          const lower = new THREE.Mesh(new THREE.BoxGeometry(w, lowerH, d), band.facadeMat);
          lower.position.set(x, lowerH * 0.5, z);
          lower.castShadow = true;
          lower.receiveShadow = true;
          cityGroup.add(lower);

          const upperH = h - lowerH;
          const upper = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, upperH, d * 0.78), band.facadeMat);
          upper.position.set(x, lowerH + upperH * 0.5, z);
          upper.castShadow = true;
          cityGroup.add(upper);

          // Glowing illuminated sky-crown LED halo synchronized to Qianjiang Light Show
          const halo = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8 + 0.35, 0.55, d * 0.8 + 0.35), band.haloMat);
          halo.position.set(x, h - 0.5, z);
          cityGroup.add(halo);

          // Architectural spire + red aviation warning beacon!
          const spireH = 6 + rand() * 10;
          const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.45, spireH, 6), roofTrimMat);
          spire.position.set(x, h + spireH * 0.5, z);
          cityGroup.add(spire);

          const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.52, 8, 8), beaconMat);
          beacon.position.set(x, h + spireH + 0.35, z);
          cityGroup.add(beacon);

          this.colliders.push({
            minX: x - w * 0.5,
            maxX: x + w * 0.5,
            minZ: z - d * 0.5,
            maxZ: z + d * 0.5,
            maxY: h,
            tag: 'qianjiang_cbd',
          });
        }
      }
    }

    // ---------------------------------------------------------
    // District D: Binjiang Hi-Tech Park (Sleek Futuristic Glass Tech Campuses + Cyan LEDs)
    // ---------------------------------------------------------
    const binjiangBlocks: Array<[number, number, number, number]> = [
      [184, 250, 174, 302],
      [274, 338, 174, 302],
      [184, 250, 328, 385],
      [274, 338, 328, 385],
      // South of Jiangnan Blvd west side & East Olympic Bank residential skyline
      [16, 158, 330, 388],
      [466, 502, -148, -42],
      [466, 502, 64, 168],
    ];

    const techBodyMat = new THREE.MeshStandardMaterial({
      color: 0xd9e4f0,
      roughness: 0.28,
      metalness: 0.45,
    });

    for (const [bx1, bx2, bz1, bz2] of binjiangBlocks) {
      for (let x = bx1 + 14; x <= bx2 - 14; x += 28) {
        for (let z = bz1 + 14; z <= bz2 - 14; z += 28) {
          const w = 16 + rand() * 8;
          const d = 15 + rand() * 8;
          if (!this.isClearOfRoadsAndWater(x, z, w * 0.5, d * 0.5, 4.5)) continue;

          const h = 24 + rand() * 34; // sleek 24m–58m futuristic campuses
          const glassMat = this.skyscraperMats[2]; // cool futuristic blue-cyan glass

          const campus = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glassMat);
          campus.position.set(x, h * 0.5, z);
          campus.castShadow = true;
          campus.receiveShadow = true;
          cityGroup.add(campus);

          // Cantilevered white aluminum horizontal tech bands + cyan LED accent strips
          const bandCount = Math.max(2, Math.floor(h / 12));
          for (let b = 1; b <= bandCount; b++) {
            const by = (b / bandCount) * h;
            const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 1.1, 0.72, d + 1.1), techBodyMat);
            slab.position.set(x, by, z);
            cityGroup.add(slab);

            if (b === bandCount || b === 1) {
              const led = new THREE.Mesh(new THREE.BoxGeometry(w + 1.35, 0.28, d + 1.35), cyanLedMat);
              led.position.set(x, by + 0.45, z);
              cityGroup.add(led);
            }
          }

          // Illuminated tech company campus sign on Binjiang buildings!
          if (x >= 180 && x <= 345 && z >= 170) {
            const tMat = techSignMats[techSignIdx % techSignMats.length];
            techSignIdx++;
            const sign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(w - 1, 13), 3.1), tMat);
            const faceEast = x < 262;
            sign.position.set(faceEast ? x + w * 0.5 + 0.65 : x - w * 0.5 - 0.65, h - 4.2, z);
            sign.rotation.y = faceEast ? Math.PI / 2 : -Math.PI / 2;
            cityGroup.add(sign);
          }

          this.colliders.push({
            minX: x - w * 0.5,
            maxX: x + w * 0.5,
            minZ: z - d * 0.5,
            maxZ: z + d * 0.5,
            maxY: h,
            tag: 'binjiang_tech',
          });
        }
      }
    }

    this.group.add(cityGroup);
  }

  /**
   * 8. Instanced West Lake Willow Trees (垂柳), Urban Street Trees & Glowing Streetlamps.
   */
  private buildFoliageAndStreetlamps(): void {
    const rand = createSeededRandom(773311);
    const dummy = new THREE.Object3D();

    // ---------------------------------------------------------
    // A. West Lake Willow Trees (垂柳) along shoreline, Su Causeway, Solitary Hill & Sunset Hill
    // ---------------------------------------------------------
    const willowCoords: Array<{ x: number; y: number; z: number; s: number }> = [];

    // Along both banks of Su Causeway (x = -245 ± 6.2)
    for (let z = -212; z <= 162; z += 18) {
      if (Math.abs(z - -135) < 16) continue;
      for (const side of [-1, 1]) {
        const wx = -245 + side * 6.2;
        willowCoords.push({ x: wx, y: 0.35, z, s: 0.85 + rand() * 0.35 });
      }
    }

    // Around West Lake perimeter shoreline (avoiding Broken Bridge, Su Causeway, Pier & Roads)
    for (let i = 0; i < 64; i++) {
      const ang = (i / 64) * Math.PI * 2;
      const wx = -188 + Math.cos(ang) * 169;
      const wz = -32 + Math.sin(ang) * 162;
      if (wx > -10) continue; // Hubin Rd curb handled separately
      if (isWaterAt(wx, wz)) continue;
      if (Math.abs(wz - -135) < 12 || Math.abs(wx - -245) < 14) continue;
      if (Math.abs(wz - -225) < 12 || Math.abs(wz - 160) < 12) continue;
      if (wx > -26 && wz > -50 && wz < -14) continue;
      willowCoords.push({ x: wx, y: getTerrainHeightAt(wx, wz), z: wz, s: 0.9 + rand() * 0.45 });
    }

    // Along Hubin lakeside promenade west of Hubin Rd (x = -11)
    for (let z = -120; z <= 145; z += 22) {
      if (z > -52 && z < -12) continue; // Hubin pier gap
      if (!isWaterAt(-11, z)) {
        willowCoords.push({ x: -11, y: 0, z, s: 0.95 + rand() * 0.3 });
      }
    }

    // Solitary Hill & Sunset Hill scenic groves
    for (let i = 0; i < 24; i++) {
      const ang = rand() * Math.PI * 2;
      const r = 18 + rand() * 34;
      const wx = -128 + Math.cos(ang) * r;
      const wz = 215 + Math.sin(ang) * r;
      if (Math.hypot(wx - -128, wz - 192) < 10) continue; // keep jade_2 clear
      if (wz < 172) continue; // keep Nanshan Rd clear
      willowCoords.push({ x: wx, y: getTerrainHeightAt(wx, wz), z: wz, s: 0.95 + rand() * 0.45 });
    }
    for (let i = 0; i < 14; i++) {
      const ang = rand() * Math.PI * 2;
      const wx = -175 + Math.cos(ang) * (10 + rand() * 28);
      const wz = -135 + Math.sin(ang) * (10 + rand() * 14);
      if (Math.abs(wz - -135) < 9) continue; // keep Bai Causeway clear
      if (isSolitaryHillIsland(wx, wz)) {
        willowCoords.push({ x: wx, y: getTerrainHeightAt(wx, wz), z: wz, s: 0.9 + rand() * 0.35 });
      }
    }

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4028, roughness: 0.9 });
    const willowCanopyMat = new THREE.MeshStandardMaterial({ color: 0x3b8c4e, roughness: 0.78 });
    const willowFrondMat = new THREE.MeshStandardMaterial({
      color: 0x58ab5d,
      roughness: 0.8,
      side: THREE.DoubleSide,
    });

    const wCount = willowCoords.length;
    const wTrunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.38, 4.4, 6), trunkMat, wCount);
    const wCrowns = new THREE.InstancedMesh(new THREE.SphereGeometry(3.2, 10, 8), willowCanopyMat, wCount);
    const wCurtains = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(2.6, 3.4, 3.8, 10, 1, true),
      willowFrondMat,
      wCount
    );

    willowCoords.forEach((p, idx) => {
      dummy.position.set(p.x, p.y + 2.1 * p.s, p.z);
      dummy.rotation.set(0, idx * 1.1, 0.06);
      dummy.scale.setScalar(p.s);
      dummy.updateMatrix();
      wTrunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x, p.y + 5.2 * p.s, p.z);
      dummy.rotation.set(0, idx * 0.7, 0);
      dummy.scale.set(p.s * 1.1, p.s * 0.72, p.s * 1.1);
      dummy.updateMatrix();
      wCrowns.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x, p.y + 3.4 * p.s, p.z);
      dummy.scale.setScalar(p.s);
      dummy.updateMatrix();
      wCurtains.setMatrixAt(idx, dummy.matrix);
    });
    wTrunks.instanceMatrix.needsUpdate = true;
    wCrowns.instanceMatrix.needsUpdate = true;
    wCurtains.instanceMatrix.needsUpdate = true;
    this.group.add(wTrunks, wCrowns, wCurtains);

    // ---------------------------------------------------------
    // B. Urban Street Trees (Plane Trees 法国梧桐) & Glowing Streetlamps along main avenues
    // ---------------------------------------------------------
    const streetTreeCoords: Array<{ x: number; z: number; s: number }> = [];
    const lampCoords: Array<{ x: number; z: number; rotY: number }> = [];

    const checkPointClearForProp = (px: number, pz: number): boolean => {
      if (isWaterAt(px, pz) || isWestLakeBasin(px, pz) || isQiantangRiverBasin(px, pz)) return false;
      for (let i = 0; i < ROADS.length; i++) {
        const r = ROADS[i];
        const rMinX = Math.min(r.x1, r.x2) - r.width * 0.5 - 0.6;
        const rMaxX = Math.max(r.x1, r.x2) + r.width * 0.5 + 0.6;
        const rMinZ = Math.min(r.z1, r.z2) - r.width * 0.5 - 0.6;
        const rMaxZ = Math.max(r.z1, r.z2) + r.width * 0.5 + 0.6;
        if (px > rMinX && px < rMaxX && pz > rMinZ && pz < rMaxZ) return false;
      }
      for (let i = 0; i < this.colliders.length; i++) {
        const c = this.colliders[i];
        if (px > c.minX - 0.8 && px < c.maxX + 0.8 && pz > c.minZ - 0.8 && pz < c.maxZ + 0.8) return false;
      }
      return true;
    };

    for (const road of ROADS) {
      if (road.isBridge) continue;
      const isNS = Math.abs(road.x2 - road.x1) < Math.abs(road.z2 - road.z1);
      const offset = road.width * 0.5 + 1.55;

      if (isNS) {
        const zMin = Math.min(road.z1, road.z2) + 12;
        const zMax = Math.max(road.z1, road.z2) - 12;
        for (let z = zMin; z <= zMax; z += 34) {
          for (const side of [-1, 1]) {
            const px = road.x1 + side * offset;
            if (checkPointClearForProp(px, z)) {
              lampCoords.push({ x: px, z, rotY: side < 0 ? 0 : Math.PI });
            }
            const tz = z + 17;
            if (tz <= zMax && checkPointClearForProp(px + side * 0.6, tz)) {
              streetTreeCoords.push({ x: px + side * 0.6, z: tz, s: 0.85 + rand() * 0.35 });
            }
          }
        }
      } else {
        const xMin = Math.min(road.x1, road.x2) + 12;
        const xMax = Math.max(road.x1, road.x2) - 12;
        for (let x = xMin; x <= xMax; x += 36) {
          for (const side of [-1, 1]) {
            const pz = road.z1 + side * offset;
            if (checkPointClearForProp(x, pz)) {
              lampCoords.push({ x, z: pz, rotY: side < 0 ? -Math.PI / 2 : Math.PI / 2 });
            }
            const tx = x + 18;
            if (tx <= xMax && checkPointClearForProp(tx, pz + side * 0.6)) {
              streetTreeCoords.push({ x: tx, z: pz + side * 0.6, s: 0.85 + rand() * 0.35 });
            }
          }
        }
      }
    }

    // Instanced Urban Street Trees
    if (streetTreeCoords.length > 0) {
      const sCount = streetTreeCoords.length;
      const urbanLeafMat = new THREE.MeshStandardMaterial({ color: 0x4b8744, roughness: 0.82 });
      const sTrunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.28, 3.6, 6), trunkMat, sCount);
      const sCrowns = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(2.3, 1), urbanLeafMat, sCount);

      streetTreeCoords.forEach((p, idx) => {
        dummy.position.set(p.x, 1.8 * p.s, p.z);
        dummy.rotation.set(0, idx * 0.8, 0);
        dummy.scale.setScalar(p.s);
        dummy.updateMatrix();
        sTrunks.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(p.x, 4.4 * p.s, p.z);
        dummy.scale.set(p.s * 1.05, p.s * 0.88, p.s * 1.05);
        dummy.updateMatrix();
        sCrowns.setMatrixAt(idx, dummy.matrix);
      });
      sTrunks.instanceMatrix.needsUpdate = true;
      sCrowns.instanceMatrix.needsUpdate = true;
      this.group.add(sTrunks, sCrowns);
    }

    // Instanced Glowing Streetlamps
    if (lampCoords.length > 0) {
      const lCount = lampCoords.length;
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a323e, metalness: 0.65, roughness: 0.4 });
      const lampHeadMat = this.registerNightMat(
        {
          color: 0xfff0c4,
          emissive: 0xffc154,
          emissiveIntensity: 1.25,
          roughness: 0.2,
        },
        0.35,
        2.85
      );

      const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.14, 7.2, 6), poleMat, lCount);
      const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.12, 0.14), poleMat, lCount);
      const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.85, 0.22, 0.42), lampHeadMat, lCount);

      lampCoords.forEach((p, idx) => {
        dummy.position.set(p.x, 3.6, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poles.setMatrixAt(idx, dummy.matrix);

        const armDirX = Math.cos(p.rotY);
        const armDirZ = -Math.sin(p.rotY);
        dummy.position.set(p.x + armDirX * 0.85, 7.15, p.z + armDirZ * 0.85);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.updateMatrix();
        arms.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(p.x + armDirX * 1.55, 7.05, p.z + armDirZ * 1.55);
        dummy.updateMatrix();
        heads.setMatrixAt(idx, dummy.matrix);
      });
      poles.instanceMatrix.needsUpdate = true;
      arms.instanceMatrix.needsUpdate = true;
      heads.instanceMatrix.needsUpdate = true;
      this.group.add(poles, arms, heads);
    }
  }

  /**
   * 9. All 12 Collectibles (龙井秘匣) as levitating rotating jade-and-gold crystals
   *    with subtle vertical emerald light beams!
   */
  private buildCollectibles(): void {
    const jadeCoreMat = this.registerNightMat(
      {
        color: 0x1ef0b8,
        emissive: 0x10d998,
        emissiveIntensity: 1.5,
        metalness: 0.35,
        roughness: 0.15,
      },
      1.1,
      2.6
    );
    const goldRingMat = this.registerNightMat(
      {
        color: 0xffd766,
        emissive: 0xffb32c,
        emissiveIntensity: 1.1,
        metalness: 0.82,
        roughness: 0.2,
      },
      0.7,
      2.1
    );
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x22f5c0,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const coreGeo = new THREE.OctahedronGeometry(0.95, 0);
    const ringGeo = new THREE.TorusGeometry(1.38, 0.1, 8, 24);
    const beamGeo = new THREE.CylinderGeometry(0.32, 0.95, 22, 12, 1, true);

    COLLECTIBLES.forEach((c, idx) => {
      const container = new THREE.Group();
      container.position.set(c.x, c.y, c.z);
      container.userData.isDynamic = true;

      const core = new THREE.Mesh(coreGeo, jadeCoreMat);
      container.add(core);

      const ring = new THREE.Mesh(ringGeo, goldRingMat);
      ring.rotation.x = Math.PI * 0.32;
      container.add(ring);

      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 8.5;
      container.add(beam);

      this.group.add(container);
      this.collectibleMeshes.set(c.id, container);
      this.collectibleRefs.push({
        group: container,
        core,
        ring,
        baseY: c.y,
        phase: idx * 0.65,
      });
    });
  }

  /**
   * 10. 3 Animated Traditional Jiangnan Painted Pleasure Boats (西湖画舫)
   *     gently cruising circular paths across West Lake (x ∈ [-210, -70], z ∈ [-105, 85])
   *     with carved wooden cabins, upturned eaves, and glowing warm paper lanterns.
   */
  private buildWestLakeCruiseBoats(): void {
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x4a2416,
      roughness: 0.72,
      metalness: 0.08,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x8f5d36,
      roughness: 0.78,
    });
    const crimsonMat = new THREE.MeshStandardMaterial({
      color: 0xa6211c,
      roughness: 0.55,
      metalness: 0.12,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x252c36,
      roughness: 0.68,
      metalness: 0.18,
    });
    const goldTrimMat = new THREE.MeshStandardMaterial({
      color: 0xe3b14b,
      roughness: 0.35,
      metalness: 0.65,
    });
    const cabinWindowMat = this.registerNightMat(
      {
        color: 0xffe4a8,
        emissive: 0xffa638,
        emissiveIntensity: 0.9,
        roughness: 0.25,
      },
      0.45,
      2.15
    );
    const lanternMat = this.registerNightMat(
      {
        color: 0xfff0c2,
        emissive: 0xff9b26,
        emissiveIntensity: 1.3,
        roughness: 0.2,
      },
      0.75,
      3.1
    );

    // Shared lightweight geometries across all 3 pleasure boats
    const hullBodyGeo = new THREE.BoxGeometry(3.2, 0.95, 7.2);
    const prowGeo = new THREE.ConeGeometry(2.26, 2.5, 4);
    const deckGeo = new THREE.BoxGeometry(3.0, 0.16, 7.8);
    const trimRailGeo = new THREE.BoxGeometry(3.38, 0.24, 7.3);
    const cabinCoreGeo = new THREE.BoxGeometry(2.35, 1.55, 4.4);
    const pillarGeo = new THREE.CylinderGeometry(0.09, 0.1, 1.75, 6);
    const lowerRoofGeo = new THREE.BoxGeometry(3.55, 0.26, 5.5);
    const upperRoofGeo = new THREE.CylinderGeometry(0.28, 2.45, 1.25, 4);
    const ridgeGeo = new THREE.BoxGeometry(0.2, 0.2, 3.8);
    const lanternGeo = new THREE.SphereGeometry(0.28, 8, 6);
    const lanternCapGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.1, 6);
    const poleGeo = new THREE.CylinderGeometry(0.05, 0.06, 1.8, 6);
    const wakeGeo = new THREE.PlaneGeometry(3.8, 7.2);
    const glowGeo = new THREE.CircleGeometry(4.8, 20);

    // 3 obstacle-free circular/elliptical West Lake routes strictly within x ∈ [-210, -70], z ∈ [-105, 85]
    const routes: Array<{
      centerX: number;
      centerZ: number;
      radiusX: number;
      radiusZ: number;
      angularSpeed: number;
      phase: number;
      bobPhase: number;
    }> = [
      // North-east open water facing Broken Bridge & Hubin Promenade: x ∈ [-138, -78], z ∈ [-84, -28]
      { centerX: -108, centerZ: -56, radiusX: 30, radiusZ: 28, angularSpeed: 0.085, phase: 0.4, bobPhase: 0.0 },
      // West-central scenic basin near Su Causeway & Solitary Hill: x ∈ [-206, -162], z ∈ [-72, -24]
      { centerX: -184, centerZ: -48, radiusX: 22, radiusZ: 24, angularSpeed: -0.095, phase: 2.3, bobPhase: 2.1 },
      // Southern open basin gazing at Three Pools & Leifeng Pagoda: x ∈ [-138, -90], z ∈ [30, 74]
      { centerX: -114, centerZ: 52, radiusX: 24, radiusZ: 22, angularSpeed: 0.078, phase: 4.1, bobPhase: 4.2 },
    ];

    for (const r of routes) {
      const boat = new THREE.Group();
      boat.userData.isDynamic = true;

      // Sculpted dark walnut wooden hull + tapered bow (+Z) & stern (-Z) prows
      const hullBody = new THREE.Mesh(hullBodyGeo, hullMat);
      hullBody.position.y = 0.25;
      hullBody.castShadow = true;
      hullBody.receiveShadow = true;
      boat.add(hullBody);

      const bow = new THREE.Mesh(prowGeo, hullMat);
      bow.rotation.x = Math.PI / 2;
      bow.rotation.y = Math.PI / 4;
      bow.scale.set(1.0, 1.0, 0.42);
      bow.position.set(0, 0.32, 4.85);
      boat.add(bow);

      const stern = new THREE.Mesh(prowGeo, hullMat);
      stern.rotation.x = -Math.PI / 2;
      stern.rotation.y = Math.PI / 4;
      stern.scale.set(0.95, 0.9, 0.42);
      stern.position.set(0, 0.3, -4.7);
      boat.add(stern);

      // Crimson painted gunwale band & golden prow ornament
      const gunwale = new THREE.Mesh(trimRailGeo, crimsonMat);
      gunwale.position.y = 0.68;
      boat.add(gunwale);

      const bowFinial = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.62, 0.55), goldTrimMat);
      bowFinial.position.set(0, 0.95, 5.75);
      bowFinial.rotation.x = -0.35;
      boat.add(bowFinial);

      // Cedar boarding deck
      const deck = new THREE.Mesh(deckGeo, deckMat);
      deck.position.y = 0.78;
      deck.receiveShadow = true;
      boat.add(deck);

      // Midship traditional painted pavilion cabin with glowing lattice windows
      const cabin = new THREE.Mesh(cabinCoreGeo, cabinWindowMat);
      cabin.position.set(0, 1.62, -0.1);
      boat.add(cabin);

      // 6 carved crimson cabin columns framing the open gallery
      for (const sx of [-1.25, 1.25]) {
        for (const sz of [-2.3, 0.0, 2.2]) {
          const col = new THREE.Mesh(pillarGeo, crimsonMat);
          col.position.set(sx, 1.68, sz);
          boat.add(col);
        }
      }

      // Sweeping double-tiered dark-tile Jiangnan pavilion roof (黛瓦飞檐)
      const lowerRoof = new THREE.Mesh(lowerRoofGeo, roofMat);
      lowerRoof.position.set(0, 2.6, -0.1);
      lowerRoof.castShadow = true;
      boat.add(lowerRoof);

      const upperRoof = new THREE.Mesh(upperRoofGeo, roofMat);
      upperRoof.rotation.y = Math.PI / 4;
      upperRoof.scale.set(0.95, 1.0, 1.55);
      upperRoof.position.set(0, 3.28, -0.1);
      upperRoof.castShadow = true;
      boat.add(upperRoof);

      const roofRidge = new THREE.Mesh(ridgeGeo, goldTrimMat);
      roofRidge.position.set(0, 3.92, -0.1);
      boat.add(roofRidge);

      // 4 glowing warm paper lanterns hanging from the cabin roof eaves
      for (const sx of [-1.62, 1.62]) {
        for (const sz of [-2.45, 2.25]) {
          const lantern = new THREE.Mesh(lanternGeo, lanternMat);
          lantern.scale.set(0.9, 1.25, 0.9);
          lantern.position.set(sx, 2.22, sz);
          boat.add(lantern);

          const cap = new THREE.Mesh(lanternCapGeo, crimsonMat);
          cap.position.set(sx, 2.55, sz);
          boat.add(cap);
        }
      }

      // Bow & stern timber lantern poles with warm paper lanterns
      for (const pz of [4.25, -4.15]) {
        const pole = new THREE.Mesh(poleGeo, crimsonMat);
        pole.position.set(0, 1.65, pz);
        boat.add(pole);

        const poleLantern = new THREE.Mesh(lanternGeo, lanternMat);
        poleLantern.scale.set(0.95, 1.3, 0.95);
        poleLantern.position.set(0, 2.38, pz + (pz > 0 ? 0.22 : -0.22));
        boat.add(poleLantern);
      }

      // Warm golden lantern reflection pool shimmering on West Lake water beneath the boat
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0xffb84d,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const glowHalo = new THREE.Mesh(glowGeo, glowMat);
      glowHalo.rotation.x = -Math.PI / 2;
      glowHalo.scale.set(1.0, 1.55, 1.0);
      glowHalo.position.set(0, 0.04, 0);
      boat.add(glowHalo);

      // Subtle trailing water wake ripple behind the stern (-Z)
      const wakeMat = new THREE.MeshBasicMaterial({
        color: 0xaef0ff,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
      wakeMesh.rotation.x = -Math.PI / 2;
      wakeMesh.position.set(0, 0.03, -7.8);
      boat.add(wakeMesh);

      // Place at initial position along circular cruise path
      const initX = r.centerX + Math.cos(r.phase) * r.radiusX;
      const initZ = r.centerZ + Math.sin(r.phase) * r.radiusZ;
      const initVx = -Math.sin(r.phase) * r.radiusX * r.angularSpeed;
      const initVz = Math.cos(r.phase) * r.radiusZ * r.angularSpeed;
      boat.position.set(initX, WATER_LEVEL + 0.06, initZ);
      boat.rotation.y = Math.atan2(initVx, initVz);

      this.group.add(boat);
      this.cruiseBoats.push({
        group: boat,
        centerX: r.centerX,
        centerZ: r.centerZ,
        radiusX: r.radiusX,
        radiusZ: r.radiusZ,
        angularSpeed: r.angularSpeed,
        phase: r.phase,
        bobPhase: r.bobPhase,
        wakeMesh,
        wakeMat,
        glowMat,
      });
    }
  }

  /**
   * 11. Static-matrix optimization pass: freezes local matrices on all static terrain,
   *     road, curb, bridge, building, pier, ramp, foliage, and streetlamp meshes while
   *     skipping dynamic/animated objects (water, landmarks/fountain, collectibles,
   *     garage rings, and West Lake cruise boats) to reduce per-frame CPU overhead.
   */
  private optimizeStaticMatrices(): void {
    const freezeRecursive = (obj: THREE.Object3D): void => {
      if (obj.userData.isDynamic) return;
      for (let i = 0; i < obj.children.length; i++) {
        freezeRecursive(obj.children[i]);
      }
      if (obj !== this.group) {
        obj.updateMatrix();
        obj.matrixAutoUpdate = false;
      }
    };
    freezeRecursive(this.group);
    this.group.updateMatrixWorld(true);
  }

  private registerNightMat(
    params: THREE.MeshStandardMaterialParameters,
    baseIntensity: number,
    nightIntensity: number
  ): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial(params);
    mat.userData.baseEmissive = baseIntensity;
    mat.userData.nightEmissive = nightIntensity;
    this.nightEmissiveMats.push(mat);
    return mat;
  }

  /**
   * Hides a collected Jade Relic box.
   */
  public setCollectibleCollected(id: string): void {
    const mesh = this.collectibleMeshes.get(id);
    if (mesh) {
      mesh.visible = false;
    }
  }

  /**
   * Per-frame world animations: water shimmer, music fountain, Big Lotus LED pulse,
   * Qianjiang New City LED Light Show, West Lake cruise boats, skyscraper window glow,
   * aviation beacons, streetlamps, rotating collectibles, and garage rings.
   */
  public update(
    _dt: number,
    elapsed: number,
    nightFactor: number,
    preset: TimePreset = 'sunset',
    cameraPos?: THREE.Vector3,
  ): void {
    const nf = Math.max(0, Math.min(1, nightFactor));
    const cam = cameraPos ?? this.defaultCamPos;

    // Update custom GLSL Fresnel water shaders (waves, Fresnel reflection, raindrop rings, neon shimmer)
    updateHangzhouWaterUniforms(this.westLakeWaterMat, elapsed, preset, cam);
    updateHangzhouWaterUniforms(this.qiantangWaterMat, elapsed, preset, cam);

    // Update all 11 iconic landmarks (Music Fountain, Big Lotus LED wave, Three Pools, Golden Globe, etc.)
    this.landmarks.update(elapsed, nf);

    // Skyscraper illuminated window intensity driven by nightFactor
    const skyIntensity = 0.18 + 1.55 * nf;
    for (let i = 0; i < this.skyscraperMats.length; i++) {
      this.skyscraperMats[i].emissiveIntensity = skyIntensity;
    }

    // Qianjiang New City LED Light Show (钱塘江灯光秀) animated hue/intensity skyline wave
    if (nf > 0.5) {
      const showBlend = Math.min(1, (nf - 0.5) / 0.35);
      for (let i = 0; i < this.qianjiangLightShowBands.length; i++) {
        const band = this.qianjiangLightShowBands[i];
        const wave = 0.5 + 0.5 * Math.sin(elapsed * 0.9 - band.phase * 1.15);
        const shimmer = 0.5 + 0.5 * Math.cos(elapsed * 0.42 + band.phase * 0.65);
        // Flowing Vice cyan -> indigo -> magenta -> warm coral-gold riverfront palette
        const hue = (0.48 + 0.52 * ((elapsed * 0.055 + band.phase * 0.095) % 1)) % 1;
        this.tmpColor.setHSL(hue, 0.85, 0.56 + 0.12 * shimmer);

        band.facadeMat.emissive.copy(band.baseEmissive).lerp(this.tmpColor, showBlend * 0.85);
        band.facadeMat.emissiveIntensity = skyIntensity * (0.88 + 0.62 * wave * showBlend);

        band.haloMat.color.copy(this.tmpColor);
        band.haloMat.emissive.copy(this.tmpColor);
        band.haloMat.emissiveIntensity = (0.75 + 2.05 * nf) * (0.8 + 0.65 * wave);
      }
    } else {
      const haloIntensity = 0.55 + (2.6 - 0.55) * nf;
      for (let i = 0; i < this.qianjiangLightShowBands.length; i++) {
        const band = this.qianjiangLightShowBands[i];
        band.facadeMat.emissive.copy(band.baseEmissive);
        band.facadeMat.emissiveIntensity = skyIntensity;
        band.haloMat.color.setHex(0x3ef7ec);
        band.haloMat.emissive.setHex(0x1ee3cf);
        band.haloMat.emissiveIntensity = haloIntensity;
      }
    }

    // Animated West Lake Painted Pleasure Boats (西湖画舫)
    for (let i = 0; i < this.cruiseBoats.length; i++) {
      const boat = this.cruiseBoats[i];
      const angle = boat.phase + elapsed * boat.angularSpeed;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const bx = boat.centerX + cosA * boat.radiusX;
      const bz = boat.centerZ + sinA * boat.radiusZ;
      const vx = -sinA * boat.radiusX * boat.angularSpeed;
      const vz = cosA * boat.radiusZ * boat.angularSpeed;

      boat.group.position.set(
        bx,
        WATER_LEVEL + 0.06 + Math.sin(elapsed * 1.7 + boat.bobPhase) * 0.07,
        bz
      );
      boat.group.rotation.y = Math.atan2(vx, vz);
      boat.group.rotation.z = Math.sin(elapsed * 1.3 + boat.bobPhase) * 0.032;
      boat.group.rotation.x = Math.cos(elapsed * 1.1 + boat.bobPhase) * 0.018;

      const wakePulse = 0.9 + 0.14 * Math.sin(elapsed * 2.8 + boat.bobPhase);
      boat.wakeMesh.scale.set(wakePulse, 1 + 0.1 * Math.cos(elapsed * 2.4 + boat.bobPhase), 1);
      boat.wakeMat.opacity = 0.14 + 0.1 * nf + 0.05 * Math.sin(elapsed * 2.2 + boat.bobPhase);
      boat.glowMat.opacity = 0.1 + 0.28 * nf + 0.04 * Math.sin(elapsed * 2.1 + boat.bobPhase);
    }

    // Streetlamps, shop signs, lanterns, garage neons
    for (let i = 0; i < this.nightEmissiveMats.length; i++) {
      const m = this.nightEmissiveMats[i];
      const base = (m.userData.baseEmissive as number) ?? 0.45;
      const night = (m.userData.nightEmissive as number) ?? 2.2;
      m.emissiveIntensity = base + (night - base) * nf;
    }

    // Blinking rooftop aviation beacons on Qianjiang CBD skyscrapers
    const blink = Math.sin(elapsed * 3.8) > 0.25 ? 2.8 : 0.35;
    for (let i = 0; i < this.beaconMats.length; i++) {
      this.beaconMats[i].emissiveIntensity = blink;
    }

    // Rotating & levitating Jade Collectibles
    for (let i = 0; i < this.collectibleRefs.length; i++) {
      const item = this.collectibleRefs[i];
      if (!item.group.visible) continue;
      item.group.position.y = item.baseY + Math.sin(elapsed * 2.4 + item.phase) * 0.35;
      item.core.rotation.y = elapsed * 1.8 + item.phase;
      item.ring.rotation.z = -elapsed * 2.2 + item.phase;
      item.ring.rotation.y = elapsed * 1.1;
    }

    // Pulsing & rotating cyan garage ground markers
    for (let i = 0; i < this.garageRings.length; i++) {
      const gr = this.garageRings[i];
      const pulse = 0.92 + 0.12 * Math.sin(elapsed * 3.2 + gr.phase);
      gr.outerRing.scale.setScalar(pulse);
      gr.innerDisc.scale.setScalar(1.06 - 0.1 * Math.sin(elapsed * 3.2 + gr.phase));
      gr.mat.opacity = 0.45 + 0.42 * (0.5 + 0.5 * Math.sin(elapsed * 3.2 + gr.phase));
    }
  }

  /**
   * Fast 2D circle-vs-AABB collision resolution against all solid buildings,
   * landmark bases, and world boundaries [-WORLD_HALF_SIZE+10, WORLD_HALF_SIZE-10].
   */
  public resolveCircleCollision(
    x: number,
    z: number,
    radius: number
  ): { x: number; z: number; hit: boolean; normalX: number; normalZ: number } {
    let rx = x;
    let rz = z;
    let hit = false;
    let normalX = 0;
    let normalZ = 0;
    const rSq = radius * radius;

    // 2 relaxation passes cleanly resolve corner contacts between adjacent AABBs
    for (let pass = 0; pass < 2; pass++) {
      let passHit = false;

      for (let i = 0; i < this.colliders.length; i++) {
        const box = this.colliders[i];
        // Quick broad-phase rejection
        if (
          rx + radius < box.minX ||
          rx - radius > box.maxX ||
          rz + radius < box.minZ ||
          rz - radius > box.maxZ
        ) {
          continue;
        }

        const cx = rx < box.minX ? box.minX : rx > box.maxX ? box.maxX : rx;
        const cz = rz < box.minZ ? box.minZ : rz > box.maxZ ? box.maxZ : rz;
        const dx = rx - cx;
        const dz = rz - cz;
        const distSq = dx * dx + dz * dz;

        if (distSq < rSq) {
          hit = true;
          passHit = true;

          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const nz = dz / dist;
            rx = cx + nx * radius;
            rz = cz + nz * radius;
            normalX = nx;
            normalZ = nz;
          } else {
            // Center is strictly inside AABB: eject along shallowest axis
            const penLeft = rx - box.minX;
            const penRight = box.maxX - rx;
            const penTop = rz - box.minZ;
            const penBottom = box.maxZ - rz;
            const minPen = Math.min(penLeft, penRight, penTop, penBottom);

            if (minPen === penLeft) {
              rx = box.minX - radius;
              normalX = -1;
              normalZ = 0;
            } else if (minPen === penRight) {
              rx = box.maxX + radius;
              normalX = 1;
              normalZ = 0;
            } else if (minPen === penTop) {
              rz = box.minZ - radius;
              normalX = 0;
              normalZ = -1;
            } else {
              rz = box.maxZ + radius;
              normalX = 0;
              normalZ = 1;
            }
          }
        }
      }

      if (!passHit) break;
    }

    // Clamp cleanly within world bounds [-WORLD_HALF_SIZE + 10, WORLD_HALF_SIZE - 10]
    const limit = WORLD_HALF_SIZE - 10;
    if (rx < -limit) {
      rx = -limit;
      hit = true;
      normalX = 1;
      normalZ = 0;
    } else if (rx > limit) {
      rx = limit;
      hit = true;
      normalX = -1;
      normalZ = 0;
    }
    if (rz < -limit) {
      rz = -limit;
      hit = true;
      normalX = 0;
      normalZ = 1;
    } else if (rz > limit) {
      rz = limit;
      hit = true;
      normalX = 0;
      normalZ = -1;
    }

    return { x: rx, z: rz, hit, normalX, normalZ };
  }
}

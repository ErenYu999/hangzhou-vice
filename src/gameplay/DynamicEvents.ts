import * as THREE from 'three';
import type { ParticleSystem } from '../engine/ParticleSystem';
import { Vehicle, type VehicleInput } from '../entities/Vehicle';
import type { LandmarkDef } from '../types';
import {
  getTerrainHeightAt,
  isWaterAt,
  LANDMARKS,
  WATER_LEVEL,
} from '../world/hangzhouData';

export type DynamicEventType = 'street_duel' | 'data_van' | 'midnight_delivery';

export interface DynamicEventStatus {
  active: boolean;
  type: DynamicEventType | null;
  titleZh: string;
  titleEn: string;
  targetX: number;
  targetZ: number;
  timeRemaining: number;
  rewardCash: number;
}

export interface DynamicEventOutcome {
  started?: {
    titleZh: string;
    titleEn: string;
    descZh: string;
    descEn: string;
  };
  completed?: {
    titleZh: string;
    titleEn: string;
    rewardCash: number;
    rewardRep: number;
  };
  failed?: {
    titleZh: string;
    titleEn: string;
  };
}

export interface DynamicEventUpdateContext {
  canSpawn: boolean;
  playerX: number;
  playerZ: number;
  playerVehicle: Vehicle | null;
  world: {
    resolveCircleCollision: (
      x: number,
      z: number,
      r: number,
    ) => { x: number; z: number; hit: boolean; normalX: number; normalZ: number };
  };
  particles: ParticleSystem;
  nightFactor: number;
  scene: THREE.Scene;
}

interface RoadNode {
  id: number;
  x: number;
  z: number;
  neighbors: number[];
}

interface Waypoint2D {
  x: number;
  z: number;
}

const EVENT_TYPES: readonly DynamicEventType[] = [
  'street_duel',
  'data_van',
  'midnight_delivery',
];

const DUEL_REWARD_CASH = 2500;
const DUEL_REWARD_REP = 250;
const DUEL_TIME_LIMIT = 75;

const DATA_VAN_REWARD_CASH = 3500;
const DATA_VAN_REWARD_REP = 350;
const DATA_VAN_TIME_LIMIT = 85;

const DELIVERY_REWARD_CASH = 1800;
const DELIVERY_REWARD_REP = 180;
const DELIVERY_TIME_LIMIT = 45;

const LANE_OFFSET = 3.0;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function nextSpawnCooldown(): number {
  // Average ~55 seconds between open-world blue-dot encounters (49–61s)
  return 49 + Math.random() * 12;
}

/**
 * Builds the dry-land Hangzhou arterial road network (matching ROADS in hangzhouData.ts)
 * so dynamic event vehicles cruise avenues and race cleanly without driving into West Lake
 * or the Qiantang River.
 */
function buildRoadGraph(): RoadNode[] {
  const nodes: RoadNode[] = [];
  const addNode = (x: number, z: number): number => {
    const id = nodes.length;
    nodes.push({ id, x, z, neighbors: [] });
    return id;
  };
  const connect = (a: number, b: number): void => {
    if (a === b) return;
    if (!nodes[a].neighbors.includes(b)) nodes[a].neighbors.push(b);
    if (!nodes[b].neighbors.includes(a)) nodes[b].neighbors.push(a);
  };

  // Core 5x5 urban arterial grid (Hubin, Yan'an, Zhonghe, Fuchun, Riverfront)
  const xCols = [0, 82, 172, 262, 352];
  const zRows = [-225, -80, 30, 160, 315];
  const grid: number[][] = [];

  for (let r = 0; r < zRows.length; r++) {
    grid[r] = [];
    for (let c = 0; c < xCols.length; c++) {
      grid[r][c] = addNode(xCols[c], zRows[r]);
    }
  }

  for (let r = 0; r < zRows.length; r++) {
    for (let c = 0; c < xCols.length; c++) {
      if (c + 1 < xCols.length) {
        connect(grid[r][c], grid[r][c + 1]);
      }
      if (r + 1 < zRows.length) {
        if (!(c === 4 && (r === 0 || r === 3))) {
          connect(grid[r][c], grid[r + 1][c]);
        }
      }
    }
  }

  // West Lake outer dry ring (Beishan St -> Yanggong Causeway -> Nanshan Rd)
  const nwCorner = addNode(-385, -225);
  const swCorner = addNode(-385, 160);
  connect(nwCorner, grid[0][0]);
  connect(nwCorner, swCorner);
  connect(swCorner, grid[3][0]);

  // Qiantang River bridges & Olympic Blvd east loop
  const northBridgeWest = addNode(352, -165);
  const northBridgeEast = addNode(452, -165);
  const southBridgeWest = addNode(352, 185);
  const southBridgeEast = addNode(452, 185);

  connect(grid[0][4], northBridgeWest);
  connect(northBridgeWest, grid[1][4]);
  connect(northBridgeWest, northBridgeEast);

  connect(grid[3][4], southBridgeWest);
  connect(southBridgeWest, grid[4][4]);
  connect(southBridgeWest, southBridgeEast);

  connect(northBridgeEast, southBridgeEast);

  return nodes;
}

/**
 * GTA-style Open-World Dynamic Random Street Events manager for Hangzhou Vice:
 * 1. street_duel (钱江地下约战) — Beat a glowing coral/gold Weichi GT rival to a distant landmark
 * 2. data_van (加密数据车拦截) — Intercept a flashing armored SUV via [Q] EMP or high-speed ramming
 * 3. midnight_delivery (深夜葱包桧急单) — 45-second gourmet sprint across Hangzhou landmarks
 */
export class DynamicEventManager {
  private readonly roadNodes: RoadNode[];

  // Active event state
  private active = false;
  private eventType: DynamicEventType | null = null;
  private titleZh = '';
  private titleEn = '';
  private targetX = 0;
  private targetZ = 0;
  private timeRemaining = 0;
  private rewardCash = 0;
  private rewardRep = 0;

  // Spawn pacing
  private spawnTimer: number;
  private lastEventType: DynamicEventType | null = null;

  // Event vehicle & AI driving state
  private eventVehicle: Vehicle | null = null;
  private waypoints: Waypoint2D[] = [];
  private waypointIdx = 0;
  private cruiseFromNode = 0;
  private cruiseToNode = 1;
  private prevEmpStunTimer = 0;
  private ramCooldown = 0;

  // Stuck detection & reverse recovery for event vehicles
  private lastCheckX = 0;
  private lastCheckZ = 0;
  private stuckTimer = 0;
  private reverseTimer = 0;
  private steerBias = 1;

  // Event vehicle custom glowing/flashing decorator materials (disposed by Vehicle.dispose)
  private vanLightLeftMat: THREE.MeshStandardMaterial | null = null;
  private vanLightRightMat: THREE.MeshStandardMaterial | null = null;
  private vanCoreMat: THREE.MeshBasicMaterial | null = null;
  private rivalGlowMat: THREE.MeshBasicMaterial | null = null;

  // Glowing blue/cyan 3D objective ring & sky beam
  private readonly beaconGroup: THREE.Group;
  private readonly pillarMat: THREE.MeshBasicMaterial;
  private readonly coreBeamMat: THREE.MeshBasicMaterial;
  private readonly outerRingMesh: THREE.Mesh;
  private readonly outerRingMat: THREE.MeshBasicMaterial;
  private readonly innerDiamondMesh: THREE.Mesh;
  private readonly innerDiamondMat: THREE.MeshBasicMaterial;
  private readonly floatingMarker: THREE.Group;
  private readonly markerMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    this.roadNodes = buildRoadGraph();
    this.spawnTimer = nextSpawnCooldown();

    // Build signature GTA blue-dot electric blue/cyan 3D objective beacon
    this.beaconGroup = new THREE.Group();
    this.beaconGroup.visible = false;

    // Translucent cyan sky beam
    const pillarGeo = new THREE.CylinderGeometry(2.6, 3.8, 115, 24, 1, true);
    this.pillarMat = new THREE.MeshBasicMaterial({
      color: 0x00d9ff,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pillarMesh = new THREE.Mesh(pillarGeo, this.pillarMat);
    pillarMesh.position.y = 57.5;
    this.beaconGroup.add(pillarMesh);

    // Bright electric-blue inner core beam
    const coreBeamGeo = new THREE.CylinderGeometry(0.65, 1.1, 115, 16, 1, true);
    this.coreBeamMat = new THREE.MeshBasicMaterial({
      color: 0x6bf7ff,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreBeamMesh = new THREE.Mesh(coreBeamGeo, this.coreBeamMat);
    coreBeamMesh.position.y = 57.5;
    this.beaconGroup.add(coreBeamMesh);

    // Outer pulsing cyan ground ring
    const outerRingGeo = new THREE.RingGeometry(4.4, 5.8, 36);
    outerRingGeo.rotateX(-Math.PI / 2);
    this.outerRingMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.outerRingMesh = new THREE.Mesh(outerRingGeo, this.outerRingMat);
    this.outerRingMesh.position.y = 0.26;
    this.beaconGroup.add(this.outerRingMesh);

    // Inner counter-rotating electric-blue diamond ring
    const innerDiamondGeo = new THREE.RingGeometry(2.3, 3.1, 4);
    innerDiamondGeo.rotateX(-Math.PI / 2);
    this.innerDiamondMat = new THREE.MeshBasicMaterial({
      color: 0x2b9dff,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.innerDiamondMesh = new THREE.Mesh(innerDiamondGeo, this.innerDiamondMat);
    this.innerDiamondMesh.position.y = 0.22;
    this.beaconGroup.add(this.innerDiamondMesh);

    // Floating spinning diamond + downward chevron indicator
    this.floatingMarker = new THREE.Group();
    this.markerMat = new THREE.MeshBasicMaterial({
      color: 0x38f6ff,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const diamondGeo = new THREE.OctahedronGeometry(1.35, 0);
    const diamondMesh = new THREE.Mesh(diamondGeo, this.markerMat);
    diamondMesh.position.y = 2.0;
    this.floatingMarker.add(diamondMesh);

    const coneGeo = new THREE.ConeGeometry(1.15, 2.0, 4);
    coneGeo.rotateX(Math.PI);
    const coneMesh = new THREE.Mesh(coneGeo, this.markerMat);
    coneMesh.position.y = -0.25;
    this.floatingMarker.add(coneMesh);

    this.floatingMarker.position.y = 6.8;
    this.beaconGroup.add(this.floatingMarker);

    scene.add(this.beaconGroup);
  }

  public cancel(scene: THREE.Scene): void {
    if (this.eventVehicle) {
      this.eventVehicle.dispose(scene);
      this.eventVehicle = null;
    }
    this.vanLightLeftMat = null;
    this.vanLightRightMat = null;
    this.vanCoreMat = null;
    this.rivalGlowMat = null;

    this.active = false;
    this.eventType = null;
    this.titleZh = '';
    this.titleEn = '';
    this.targetX = 0;
    this.targetZ = 0;
    this.timeRemaining = 0;
    this.rewardCash = 0;
    this.rewardRep = 0;
    this.waypoints = [];
    this.waypointIdx = 0;
    this.prevEmpStunTimer = 0;
    this.ramCooldown = 0;
    this.stuckTimer = 0;
    this.reverseTimer = 0;

    this.beaconGroup.visible = false;
    this.spawnTimer = nextSpawnCooldown();
  }

  public getStatus(): DynamicEventStatus {
    return {
      active: this.active,
      type: this.eventType,
      titleZh: this.titleZh,
      titleEn: this.titleEn,
      targetX: this.targetX,
      targetZ: this.targetZ,
      timeRemaining: this.timeRemaining,
      rewardCash: this.rewardCash,
    };
  }

  public getEventVehicle(): Vehicle | null {
    return this.eventVehicle;
  }

  public update(
    dt: number,
    elapsed: number,
    ctx: DynamicEventUpdateContext,
  ): DynamicEventOutcome {
    const safeDt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0.016;
    const outcome: DynamicEventOutcome = {};

    // 1. Idle free-roam countdown toward next random street encounter
    if (!this.active) {
      this.beaconGroup.visible = false;
      if (ctx.canSpawn) {
        this.spawnTimer -= safeDt;
        if (this.spawnTimer <= 0) {
          // Wait briefly if player is currently out in the middle of West Lake / Qiantang water
          if (isWaterAt(ctx.playerX, ctx.playerZ)) {
            this.spawnTimer = 4.0;
          } else {
            const started = this.triggerRandomEvent(ctx);
            if (started) {
              outcome.started = started;
              this.syncBeaconTransform(elapsed);
            } else {
              this.spawnTimer = 8.0;
            }
          }
        }
      }
      return outcome;
    }

    // 2. Countdown timer for active encounter
    this.timeRemaining = Math.max(0, this.timeRemaining - safeDt);
    if (this.ramCooldown > 0) {
      this.ramCooldown = Math.max(0, this.ramCooldown - safeDt);
    }

    // 3. Per-event active update logic
    if (this.eventType === 'street_duel') {
      this.updateStreetDuel(safeDt, elapsed, ctx, outcome);
    } else if (this.eventType === 'data_van') {
      this.updateDataVan(safeDt, elapsed, ctx, outcome);
    } else if (this.eventType === 'midnight_delivery') {
      this.updateMidnightDelivery(ctx, outcome);
    }

    // 4. Sync glowing blue/cyan 3D objective ring & sky beam
    this.syncBeaconTransform(elapsed);

    return outcome;
  }

  // ==================== EVENT SPAWNING ====================

  private triggerRandomEvent(
    ctx: DynamicEventUpdateContext,
  ): { titleZh: string; titleEn: string; descZh: string; descEn: string } | null {
    // Pick a random encounter type without repeating the immediately previous one
    const candidates = EVENT_TYPES.filter((t) => t !== this.lastEventType);
    const chosen =
      candidates[Math.floor(Math.random() * candidates.length)] ?? 'street_duel';
    this.lastEventType = chosen;

    if (chosen === 'street_duel') {
      return this.startStreetDuel(ctx);
    }
    if (chosen === 'data_van') {
      return this.startDataVan(ctx);
    }
    return this.startMidnightDelivery(ctx);
  }

  private startStreetDuel(
    ctx: DynamicEventUpdateContext,
  ): { titleZh: string; titleEn: string; descZh: string; descEn: string } | null {
    const landmark = this.pickLandmark(ctx.playerX, ctx.playerZ, 320, true);
    if (!landmark) return null;

    const spawn = this.findRoadSpawnPoint(ctx.playerX, ctx.playerZ, 24, 65, ctx.world);
    if (!spawn) return null;

    // Build road-node path from rival spawn node to the target landmark
    const destNodeId = this.findNearestRoadNode(landmark.x, landmark.z);
    const pathNodes = this.computeShortestRoadPath(spawn.nodeId, destNodeId);
    const waypoints: Waypoint2D[] = [];
    for (let i = 1; i < pathNodes.length; i++) {
      const n = this.roadNodes[pathNodes[i]];
      waypoints.push({ x: n.x, z: n.z });
    }
    waypoints.push({ x: landmark.x, z: landmark.z });

    const firstTarget = waypoints[0] ?? { x: landmark.x, z: landmark.z };
    const startYaw = Math.atan2(firstTarget.x - spawn.x, firstTarget.z - spawn.z);

    // Spawn glowing coral/gold Weichi GT rival racer
    const rival = new Vehicle(
      `dyn_duel_${Date.now()}`,
      'weichi_gt',
      spawn.x,
      spawn.z,
      startYaw,
      ctx.scene,
      0xff6b4a,
    );
    rival.isRacer = true;
    this.attachRivalGlowDecor(rival);

    this.eventVehicle = rival;
    this.waypoints = waypoints;
    this.waypointIdx = 0;
    this.lastCheckX = rival.x;
    this.lastCheckZ = rival.z;
    this.stuckTimer = 0;
    this.reverseTimer = 0;
    this.prevEmpStunTimer = 0;

    this.active = true;
    this.eventType = 'street_duel';
    this.titleZh = `钱江地下约战 · ${landmark.nameZh}`;
    this.titleEn = `Qianjiang Street Duel · ${landmark.nameEn}`;
    this.targetX = landmark.x;
    this.targetZ = landmark.z;
    this.timeRemaining = DUEL_TIME_LIMIT;
    this.rewardCash = DUEL_REWARD_CASH;
    this.rewardRep = DUEL_REWARD_REP;

    return {
      titleZh: '钱江地下约战',
      titleEn: 'Qianjiang Street Duel',
      descZh: `珊瑚金蔚驰 GT 车手向你发起街头约战！抢先冲抵「${landmark.nameZh}」青色光柱赢取 ¥2,500！`,
      descEn: `A glowing coral-gold Weichi GT rival just challenged you! Beat them to the cyan finish pillar at ${landmark.nameEn} for ¥2,500!`,
    };
  }

  private startDataVan(
    ctx: DynamicEventUpdateContext,
  ): { titleZh: string; titleEn: string; descZh: string; descEn: string } | null {
    const spawn = this.findRoadSpawnPoint(ctx.playerX, ctx.playerZ, 42, 105, ctx.world);
    if (!spawn) return null;

    const fromNode = this.roadNodes[spawn.nodeId];
    const nextNodeId =
      fromNode.neighbors[Math.floor(Math.random() * fromNode.neighbors.length)] ??
      spawn.nodeId;
    const toNode = this.roadNodes[nextNodeId];
    const startYaw = Math.atan2(toNode.x - spawn.x, toNode.z - spawn.z);

    // Spawn flashing armored SUV cruising Hangzhou avenues
    const van = new Vehicle(
      `dyn_datavan_${Date.now()}`,
      'suv',
      spawn.x,
      spawn.z,
      startYaw,
      ctx.scene,
      0x142038,
    );
    van.isRacer = true;
    van.health = 100;
    van.maxHealth = 100;
    this.attachDataVanDecor(van);

    this.eventVehicle = van;
    this.cruiseFromNode = spawn.nodeId;
    this.cruiseToNode = nextNodeId;
    this.lastCheckX = van.x;
    this.lastCheckZ = van.z;
    this.stuckTimer = 0;
    this.reverseTimer = 0;
    this.prevEmpStunTimer = 0;
    this.ramCooldown = 0;

    this.active = true;
    this.eventType = 'data_van';
    this.titleZh = '加密数据车拦截';
    this.titleEn = 'Encrypted Data Van Intercept';
    this.targetX = van.x;
    this.targetZ = van.z;
    this.timeRemaining = DATA_VAN_TIME_LIMIT;
    this.rewardCash = DATA_VAN_REWARD_CASH;
    this.rewardRep = DATA_VAN_REWARD_REP;

    return {
      titleZh: '加密数据车拦截',
      titleEn: 'Encrypted Data Van Intercept',
      descZh: '一辆满载杭城加密核心的装甲 SUV 正在主干道疾驰！追上并用 [Q] EMP 瘫痪或高速撞停它，夺取 ¥3,500 赏金！',
      descEn: 'A flashing armored SUV carrying an encrypted Hangzhou core is cruising the avenues! Catch up and hit it with [Q] EMP or ram it down for ¥3,500!',
    };
  }

  private startMidnightDelivery(
    ctx: DynamicEventUpdateContext,
  ): { titleZh: string; titleEn: string; descZh: string; descEn: string } | null {
    // Pick a dry-land Hangzhou landmark ideally 220m–480m away for a thrilling 45s dash
    const landmark = this.pickLandmark(ctx.playerX, ctx.playerZ, 220, false, 480);
    if (!landmark) return null;

    this.eventVehicle = null;
    this.active = true;
    this.eventType = 'midnight_delivery';
    this.titleZh = `深夜葱包桧急单 · ${landmark.nameZh}`;
    this.titleEn = `Midnight Gourmet Dash · ${landmark.nameEn}`;
    this.targetX = landmark.x;
    this.targetZ = landmark.z;
    this.timeRemaining = DELIVERY_TIME_LIMIT;
    this.rewardCash = DELIVERY_REWARD_CASH;
    this.rewardRep = DELIVERY_REWARD_REP;

    return {
      titleZh: '深夜葱包桧急单',
      titleEn: 'Midnight Gourmet Dash',
      descZh: `老周茶馆刚出锅的秘制葱包桧！45 秒内极速闪送至「${landmark.nameZh}」光柱，立拿 ¥1,800 急单赏金！`,
      descEn: `Piping-hot Congbaohui straight off the griddle! Deliver it to ${landmark.nameEn} within 45 seconds for ¥1,800!`,
    };
  }

  // ==================== PER-EVENT UPDATE LOOPS ====================

  private updateStreetDuel(
    dt: number,
    elapsed: number,
    ctx: DynamicEventUpdateContext,
    outcome: DynamicEventOutcome,
  ): void {
    const rival = this.eventVehicle;

    // Pulse rival coral/gold neon halo
    if (this.rivalGlowMat) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 8.0);
      this.rivalGlowMat.color.setHex(pulse > 0.5 ? 0xffd166 : 0xff6b4a);
      this.rivalGlowMat.opacity = 0.62 + pulse * 0.34;
    }

    // Check if player crossed the cyan finish pillar first
    const playerDist = Math.hypot(ctx.playerX - this.targetX, ctx.playerZ - this.targetZ);
    if (playerDist <= 18.0) {
      const groundY = getTerrainHeightAt(this.targetX, this.targetZ);
      ctx.particles.emitCollectBurst(this.targetX, groundY + 1.6, this.targetZ, 0x00e5ff);
      ctx.particles.emitCollectBurst(this.targetX, groundY + 2.4, this.targetZ, 0xffd166);
      outcome.completed = {
        titleZh: '钱江地下约战 · 完胜！',
        titleEn: 'Qianjiang Street Duel Won!',
        rewardCash: this.rewardCash,
        rewardRep: this.rewardRep,
      };
      this.cancel(ctx.scene);
      return;
    }

    // Update rival racer AI along the computed Hangzhou street route
    if (rival) {
      const currentWp = this.waypoints[this.waypointIdx] ?? {
        x: this.targetX,
        z: this.targetZ,
      };
      const distToWp = Math.hypot(currentWp.x - rival.x, currentWp.z - rival.z);
      if (distToWp < 18 && this.waypointIdx < this.waypoints.length - 1) {
        this.waypointIdx++;
      }

      const activeWp = this.waypoints[this.waypointIdx] ?? {
        x: this.targetX,
        z: this.targetZ,
      };
      const rivalDistToFinish = Math.hypot(this.targetX - rival.x, this.targetZ - rival.z);

      // Gentle rubber-banding keeps the street duel tense and fair
      const distAdvantage = playerDist - rivalDistToFinish; // positive = rival ahead
      let paceRatio = 0.72;
      if (distAdvantage > 85) {
        paceRatio = 0.56;
      } else if (distAdvantage < -75) {
        paceRatio = 0.86;
      }

      const input = this.computeAiDriveInput(
        dt,
        rival,
        activeWp.x,
        activeWp.z,
        rival.spec.maxSpeed * paceRatio,
        distAdvantage < -35 && rivalDistToFinish > 70,
      );
      rival.update(dt, elapsed, input, ctx.world, ctx.particles, ctx.nightFactor);

      // Soft bump if player side-swipes rival during the duel
      if (ctx.playerVehicle && ctx.playerVehicle !== rival) {
        this.resolveSoftVehicleBump(ctx.playerVehicle, rival, ctx.particles, false);
      }

      // Rival crossed the finish line first -> player loses duel
      const newRivalDist = Math.hypot(this.targetX - rival.x, this.targetZ - rival.z);
      if (newRivalDist <= 14.5) {
        outcome.failed = {
          titleZh: '钱江地下约战 · 惜败',
          titleEn: 'Street Duel Lost',
        };
        this.cancel(ctx.scene);
        return;
      }
    }

    if (this.timeRemaining <= 0) {
      outcome.failed = {
        titleZh: '钱江地下约战 · 超时',
        titleEn: 'Street Duel Timed Out',
      };
      this.cancel(ctx.scene);
    }
  }

  private updateDataVan(
    dt: number,
    elapsed: number,
    ctx: DynamicEventUpdateContext,
    outcome: DynamicEventOutcome,
  ): void {
    const van = this.eventVehicle;
    if (!van) {
      this.cancel(ctx.scene);
      return;
    }

    // Flash roof cyan/amber beacons + armored data core
    const stunned = van.empStunTimer > 0;
    if (this.vanLightLeftMat && this.vanLightRightMat && this.vanCoreMat) {
      if (stunned) {
        const flicker = Math.sin(elapsed * 42) > 0 ? 4.5 : 0.3;
        this.vanLightLeftMat.emissiveIntensity = flicker;
        this.vanLightRightMat.emissiveIntensity = flicker;
        this.vanCoreMat.color.setHex(0x38f6ff);
        this.vanCoreMat.opacity = 0.55 + Math.abs(Math.sin(elapsed * 24)) * 0.45;
      } else {
        const phase = (elapsed * 7.5) % 2;
        this.vanLightLeftMat.emissiveIntensity = phase < 1 ? 4.8 : 0.25;
        this.vanLightRightMat.emissiveIntensity = phase >= 1 ? 4.8 : 0.25;
        this.vanCoreMat.color.setHex(phase < 1 ? 0x00e5ff : 0xffb830);
        this.vanCoreMat.opacity = 0.78;
      }
    }

    // Detect fresh [Q] EMP hit on the armored data van
    if (van.empStunTimer > this.prevEmpStunTimer + 0.4) {
      van.health = Math.max(0, van.health - 55);
      ctx.particles.emitSparks(van.x, van.y + 1.3, van.z, 20);
      ctx.particles.emitCollectBurst(van.x, van.y + 1.6, van.z, 0x00f0ff);
    }
    this.prevEmpStunTimer = van.empStunTimer;

    // Cruise along Hangzhou's arterial road graph
    const fromNode = this.roadNodes[this.cruiseFromNode] ?? this.roadNodes[0];
    const toNode = this.roadNodes[this.cruiseToNode] ?? this.roadNodes[1];
    const segDx = toNode.x - fromNode.x;
    const segDz = toNode.z - fromNode.z;
    const segLen = Math.hypot(segDx, segDz) || 1;
    // Right-hand lane offset along current avenue
    const laneX = toNode.x + (-segDz / segLen) * LANE_OFFSET;
    const laneZ = toNode.z + (segDx / segLen) * LANE_OFFSET;

    if (Math.hypot(laneX - van.x, laneZ - van.z) < 16) {
      const prevId = this.cruiseFromNode;
      this.cruiseFromNode = this.cruiseToNode;
      const neighbors = this.roadNodes[this.cruiseFromNode].neighbors;
      const forwardChoices = neighbors.filter((id) => id !== prevId);
      const pool = forwardChoices.length > 0 ? forwardChoices : neighbors;
      this.cruiseToNode = pool[Math.floor(Math.random() * pool.length)] ?? prevId;
    }

    const playerDist = Math.hypot(ctx.playerX - van.x, ctx.playerZ - van.z);
    // Cruise briskly; accelerate slightly when pursued, slow/halt when EMP stunned
    const cruiseTargetSpeed = playerDist < 70 ? 27 : 22;
    const input = this.computeAiDriveInput(
      dt,
      van,
      laneX,
      laneZ,
      cruiseTargetSpeed,
      false,
    );
    van.update(dt, elapsed, input, ctx.world, ctx.particles, ctx.nightFactor);

    // Keep live objective coordinates locked onto the moving armored SUV
    this.targetX = van.x;
    this.targetZ = van.z;

    // Check high-speed ramming by player vehicle
    let intercepted = false;
    if (ctx.playerVehicle === van) {
      intercepted = true;
    } else if (ctx.playerVehicle) {
      const rammed = this.resolveSoftVehicleBump(
        ctx.playerVehicle,
        van,
        ctx.particles,
        true,
      );
      if (rammed && (van.health <= 0 || van.empStunTimer > 0)) {
        intercepted = true;
      }
    }

    // Also allow instant core extraction if the van is EMP-stunned and player closes within 14m,
    // or if its armor health has been reduced to 0
    const distAfter = Math.hypot(ctx.playerX - van.x, ctx.playerZ - van.z);
    if (van.health <= 0 || (van.empStunTimer > 0 && distAfter <= 14.5)) {
      intercepted = true;
    }

    if (intercepted) {
      ctx.particles.emitCollectBurst(van.x, van.y + 1.6, van.z, 0x00f0ff);
      ctx.particles.emitCollectBurst(van.x, van.y + 2.3, van.z, 0xffd166);
      ctx.particles.emitSparks(van.x, van.y + 1.1, van.z, 22);
      outcome.completed = {
        titleZh: '加密数据车拦截 · 核心到手！',
        titleEn: 'Encrypted Hangzhou Core Secured!',
        rewardCash: this.rewardCash,
        rewardRep: this.rewardRep,
      };
      this.cancel(ctx.scene);
      return;
    }

    if (this.timeRemaining <= 0) {
      outcome.failed = {
        titleZh: '加密数据车逃脱',
        titleEn: 'Data Van Escaped',
      };
      this.cancel(ctx.scene);
    }
  }

  private updateMidnightDelivery(
    ctx: DynamicEventUpdateContext,
    outcome: DynamicEventOutcome,
  ): void {
    const dist = Math.hypot(ctx.playerX - this.targetX, ctx.playerZ - this.targetZ);
    if (dist <= 17.5) {
      const groundY = getTerrainHeightAt(this.targetX, this.targetZ);
      ctx.particles.emitCollectBurst(this.targetX, groundY + 1.5, this.targetZ, 0x00e5ff);
      ctx.particles.emitCollectBurst(this.targetX, groundY + 2.1, this.targetZ, 0xffd166);
      outcome.completed = {
        titleZh: '深夜葱包桧急单 · 准时送达！',
        titleEn: 'Midnight Gourmet Dash Complete!',
        rewardCash: this.rewardCash,
        rewardRep: this.rewardRep,
      };
      this.cancel(ctx.scene);
      return;
    }

    if (this.timeRemaining <= 0) {
      outcome.failed = {
        titleZh: '深夜葱包桧急单 · 超时',
        titleEn: 'Midnight Delivery Timed Out',
      };
      this.cancel(ctx.scene);
    }
  }

  // ==================== AI DRIVING & COLLISION HELPERS ====================

  private computeAiDriveInput(
    dt: number,
    v: Vehicle,
    targetX: number,
    targetZ: number,
    targetSpeed: number,
    allowNitro: boolean,
  ): VehicleInput {
    // Respect EMP stun cleanly
    if (v.empStunTimer > 0) {
      return {
        throttle: 0,
        brake: 0.75,
        steer: 0,
        handbrake: true,
        nitro: false,
      };
    }

    // Stuck detection & reverse recovery so AI never wedges permanently on corners
    this.stuckTimer += dt;
    if (this.stuckTimer >= 1.6) {
      const moved = Math.hypot(v.x - this.lastCheckX, v.z - this.lastCheckZ);
      this.lastCheckX = v.x;
      this.lastCheckZ = v.z;
      this.stuckTimer = 0;
      if (moved < 2.2 && this.reverseTimer <= 0) {
        this.reverseTimer = 0.9;
        this.steerBias = -this.steerBias;
      }
    }

    if (this.reverseTimer > 0) {
      this.reverseTimer = Math.max(0, this.reverseTimer - dt);
      return {
        throttle: 0,
        brake: 0.9,
        steer: this.steerBias * 0.85,
        handbrake: false,
        nitro: false,
      };
    }

    const dx = targetX - v.x;
    const dz = targetZ - v.z;
    const desiredYaw = Math.atan2(dx, dz);
    const angDiff = wrapAngle(desiredYaw - v.yaw);
    const steer = clamp(angDiff * 1.9, -1, 1);

    const sharpTurn = Math.abs(angDiff) > 0.68;
    const effectiveSpeed = sharpTurn ? targetSpeed * 0.54 : targetSpeed;
    const throttle = v.speed < effectiveSpeed ? (sharpTurn ? 0.62 : 0.94) : 0.22;
    const brake = sharpTurn && v.speed > effectiveSpeed * 1.25 ? 0.58 : 0;

    return {
      throttle,
      brake,
      steer,
      handbrake: Math.abs(angDiff) > 1.25 && v.speed > 17,
      nitro: allowNitro && !sharpTurn && v.nitro > 35,
    };
  }

  private resolveSoftVehicleBump(
    playerVeh: Vehicle,
    eventVeh: Vehicle,
    particles: ParticleSystem,
    applyRamDamage: boolean,
  ): boolean {
    const dx = eventVeh.x - playerVeh.x;
    const dz = eventVeh.z - playerVeh.z;
    const dist = Math.hypot(dx, dz);
    const minDist = (playerVeh.spec.length + eventVeh.spec.length) * 0.42;

    if (dist <= 0.001 || dist >= minDist) {
      return false;
    }

    const nx = dx / dist;
    const nz = dz / dist;
    const overlap = minDist - dist;

    // Separate overlapping vehicles cleanly
    eventVeh.x += nx * overlap * 0.65;
    eventVeh.z += nz * overlap * 0.65;
    playerVeh.x -= nx * overlap * 0.35;
    playerVeh.z -= nz * overlap * 0.35;

    const relVx = playerVeh.vx - eventVeh.vx;
    const relVz = playerVeh.vz - eventVeh.vz;
    const relSpeed = Math.hypot(relVx, relVz);
    const closingSpeed = relVx * nx + relVz * nz;

    if (closingSpeed > 1.2) {
      const push = Math.min(18, closingSpeed * 0.72 + 2.5);
      eventVeh.vx += nx * push;
      eventVeh.vz += nz * push;
      playerVeh.vx -= nx * push * 0.28;
      playerVeh.vz -= nz * push * 0.28;
    }

    if (!applyRamDamage || this.ramCooldown > 0) {
      return false;
    }

    const playerSpeed = Math.hypot(playerVeh.vx, playerVeh.vz);
    if (relSpeed > 4.2 || playerSpeed > 11.5) {
      const dmg = clamp(20 + relSpeed * 1.9 + playerSpeed * 0.45, 26, 52);
      eventVeh.health = Math.max(0, eventVeh.health - dmg);
      this.ramCooldown = 0.55;

      const midX = (playerVeh.x + eventVeh.x) * 0.5;
      const midZ = (playerVeh.z + eventVeh.z) * 0.5;
      particles.emitSparks(midX, eventVeh.y + 0.9, midZ, 16);
      return true;
    }

    return false;
  }

  // ==================== VEHICLE VISUAL DECORATORS ====================

  private attachRivalGlowDecor(rival: Vehicle): void {
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.rivalGlowMat = glowMat;

    // Glowing coral/gold halo ring hovering above the rival Weichi GT
    const haloGeo = new THREE.TorusGeometry(1.55, 0.08, 8, 28);
    haloGeo.rotateX(Math.PI / 2);
    const haloMesh = new THREE.Mesh(haloGeo, glowMat);
    haloMesh.position.set(0, 1.85, 0);
    rival.mesh.add(haloMesh);

    // Subtle ground aura ring beneath the rival car
    const auraGeo = new THREE.RingGeometry(1.7, 2.3, 24);
    auraGeo.rotateX(-Math.PI / 2);
    const auraMesh = new THREE.Mesh(auraGeo, glowMat);
    auraMesh.position.set(0, 0.14, 0);
    rival.mesh.add(auraMesh);
  }

  private attachDataVanDecor(van: Vehicle): void {
    // Armored roof data-core housing
    const podGeo = new THREE.BoxGeometry(1.15, 0.28, 1.45);
    const podMat = new THREE.MeshStandardMaterial({
      color: 0x0e1624,
      metalness: 0.7,
      roughness: 0.3,
    });
    const podMesh = new THREE.Mesh(podGeo, podMat);
    podMesh.position.set(0, van.spec.height + 0.06, -0.15);
    van.mesh.add(podMesh);

    // Alternating flashing cyan & amber roof strobes
    const strobeGeo = new THREE.BoxGeometry(0.46, 0.18, 0.32);
    this.vanLightLeftMat = new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: 0x00e5ff,
      emissiveIntensity: 3.5,
      roughness: 0.2,
    });
    this.vanLightRightMat = new THREE.MeshStandardMaterial({
      color: 0xffb830,
      emissive: 0xffb830,
      emissiveIntensity: 3.5,
      roughness: 0.2,
    });

    const leftStrobe = new THREE.Mesh(strobeGeo, this.vanLightLeftMat);
    leftStrobe.position.set(-0.36, van.spec.height + 0.26, -0.15);
    van.mesh.add(leftStrobe);

    const rightStrobe = new THREE.Mesh(strobeGeo, this.vanLightRightMat);
    rightStrobe.position.set(0.36, van.spec.height + 0.26, -0.15);
    van.mesh.add(rightStrobe);

    // Glowing holographic encrypted core orb above roof
    const coreGeo = new THREE.OctahedronGeometry(0.42, 0);
    this.vanCoreMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMesh = new THREE.Mesh(coreGeo, this.vanCoreMat);
    coreMesh.position.set(0, van.spec.height + 0.88, -0.15);
    van.mesh.add(coreMesh);
  }

  // ==================== GRAPH & LANDMARK UTILITIES ====================

  private pickLandmark(
    fromX: number,
    fromZ: number,
    minDist: number,
    preferRoadAccessible: boolean,
    maxDist?: number,
  ): LandmarkDef | null {
    const excludedForRival = new Set(['broken_bridge', 'hubin_pier']);

    const matches = LANDMARKS.filter((lm) => {
      if (isWaterAt(lm.x, lm.z)) return false;
      if (preferRoadAccessible && excludedForRival.has(lm.id)) return false;
      const d = Math.hypot(lm.x - fromX, lm.z - fromZ);
      if (d < minDist) return false;
      if (maxDist !== undefined && d > maxDist) return false;
      return true;
    });

    if (matches.length > 0) {
      return matches[Math.floor(Math.random() * matches.length)];
    }

    // Fallback: relax maxDist first, then pick farthest dry-land landmark
    const relaxed = LANDMARKS.filter((lm) => {
      if (isWaterAt(lm.x, lm.z)) return false;
      if (preferRoadAccessible && excludedForRival.has(lm.id)) return false;
      return Math.hypot(lm.x - fromX, lm.z - fromZ) >= minDist * 0.75;
    });
    if (relaxed.length > 0) {
      return relaxed[Math.floor(Math.random() * relaxed.length)];
    }

    let best: LandmarkDef | null = null;
    let bestDist = -1;
    for (let i = 0; i < LANDMARKS.length; i++) {
      const lm = LANDMARKS[i];
      if (isWaterAt(lm.x, lm.z)) continue;
      const d = Math.hypot(lm.x - fromX, lm.z - fromZ);
      if (d > bestDist) {
        bestDist = d;
        best = lm;
      }
    }
    return best;
  }

  private findNearestRoadNode(x: number, z: number): number {
    let bestId = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.roadNodes.length; i++) {
      const n = this.roadNodes[i];
      const dx = n.x - x;
      const dz = n.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestId = n.id;
      }
    }
    return bestId;
  }

  private findRoadSpawnPoint(
    playerX: number,
    playerZ: number,
    minDist: number,
    maxDist: number,
    world: DynamicEventUpdateContext['world'],
  ): { x: number; z: number; nodeId: number } | null {
    // Sample candidate points along road segments near the player
    const candidates: Array<{ x: number; z: number; nodeId: number; dist: number }> = [];

    for (let i = 0; i < this.roadNodes.length; i++) {
      const a = this.roadNodes[i];
      for (let j = 0; j < a.neighbors.length; j++) {
        const nbId = a.neighbors[j];
        if (nbId < i) continue;
        const b = this.roadNodes[nbId];

        const steps = 4;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const sx = a.x + (b.x - a.x) * t;
          const sz = a.z + (b.z - a.z) * t;
          const d = Math.hypot(sx - playerX, sz - playerZ);
          if (d < minDist || d > maxDist) continue;
          if (isWaterAt(sx, sz)) continue;

          const col = world.resolveCircleCollision(sx, sz, 2.4);
          if (col.hit) continue;

          candidates.push({
            x: sx,
            z: sz,
            nodeId: t < 0.5 ? a.id : b.id,
            dist: d,
          });
        }
      }
    }

    if (candidates.length > 0) {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }

    // Fallback: pick closest dry road intersection at least minDist away
    let fallback: { x: number; z: number; nodeId: number; dist: number } | null = null;
    for (let i = 0; i < this.roadNodes.length; i++) {
      const n = this.roadNodes[i];
      if (isWaterAt(n.x, n.z)) continue;
      const d = Math.hypot(n.x - playerX, n.z - playerZ);
      if (d < minDist) continue;
      if (!fallback || d < fallback.dist) {
        fallback = { x: n.x, z: n.z, nodeId: n.id, dist: d };
      }
    }
    return fallback;
  }

  private computeShortestRoadPath(startId: number, goalId: number): number[] {
    if (startId === goalId) return [startId];

    const n = this.roadNodes.length;
    const dist = new Array<number>(n).fill(Infinity);
    const prev = new Array<number>(n).fill(-1);
    const visited = new Array<boolean>(n).fill(false);

    dist[startId] = 0;

    for (let iter = 0; iter < n; iter++) {
      let u = -1;
      let best = Infinity;
      for (let i = 0; i < n; i++) {
        if (!visited[i] && dist[i] < best) {
          best = dist[i];
          u = i;
        }
      }
      if (u === -1 || u === goalId) break;
      visited[u] = true;

      const nodeU = this.roadNodes[u];
      for (let j = 0; j < nodeU.neighbors.length; j++) {
        const v = nodeU.neighbors[j];
        if (visited[v]) continue;
        const nodeV = this.roadNodes[v];
        const edgeLen = Math.hypot(nodeV.x - nodeU.x, nodeV.z - nodeU.z);
        const cand = dist[u] + edgeLen;
        if (cand < dist[v]) {
          dist[v] = cand;
          prev[v] = u;
        }
      }
    }

    const path: number[] = [];
    let cur = goalId;
    while (cur !== -1) {
      path.push(cur);
      if (cur === startId) break;
      cur = prev[cur];
    }
    path.reverse();
    return path.length > 0 && path[0] === startId ? path : [startId, goalId];
  }

  // ==================== 3D BEACON ANIMATION ====================

  private syncBeaconTransform(elapsed: number): void {
    if (!this.active) {
      this.beaconGroup.visible = false;
      return;
    }

    this.beaconGroup.visible = true;
    const baseY = isWaterAt(this.targetX, this.targetZ)
      ? WATER_LEVEL + 0.15
      : getTerrainHeightAt(this.targetX, this.targetZ);
    this.beaconGroup.position.set(this.targetX, baseY, this.targetZ);

    // Compact pulsing ring when tracking the moving armored data van; wider ring at landmarks
    const baseScale = this.eventType === 'data_van' ? 0.72 : 1.15;
    const pulse = 1 + Math.sin(elapsed * 4.8) * 0.1;
    this.outerRingMesh.scale.set(baseScale * pulse, 1, baseScale * pulse);

    this.innerDiamondMesh.rotation.z = -elapsed * 1.85;
    const innerScale = baseScale * (0.94 + Math.cos(elapsed * 4.0) * 0.09);
    this.innerDiamondMesh.scale.set(innerScale, 1, innerScale);

    // Vibrant electric-blue / cyan breathing glow
    const cyanShift = 0.5 + 0.5 * Math.sin(elapsed * 3.6);
    this.pillarMat.opacity = 0.16 + cyanShift * 0.08;
    this.coreBeamMat.opacity = 0.28 + cyanShift * 0.14;
    this.outerRingMat.opacity = 0.72 + cyanShift * 0.24;

    const floatBase = this.eventType === 'data_van' ? 5.2 : 6.8;
    this.floatingMarker.position.y = floatBase + Math.sin(elapsed * 4.2) * 0.95;
    this.floatingMarker.rotation.y = elapsed * 2.4;
  }
}

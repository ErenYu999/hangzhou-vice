import * as THREE from 'three';
import type { VehicleType } from '../types';
import {
  getTerrainHeightAt,
  isWaterAt,
  PAINT_SWATCHES,
  WORLD_HALF_SIZE,
} from '../world/hangzhouData';
import { Vehicle, type VehicleInput } from './Vehicle';
import type { ParticleSystem } from '../engine/ParticleSystem';

export interface WantedUpdateResult {
  wantedStars: number;
  wantedCleared: boolean;
  playerDamaged: number;
  busted: boolean;
}

export interface MinimapActor {
  x: number;
  z: number;
  yaw: number;
  type: 'traffic' | 'patrol' | 'racer' | 'boat';
}

export interface TrafficWorldCollider {
  resolveCircleCollision: (
    x: number,
    z: number,
    r: number
  ) => { x: number; z: number; hit: boolean; normalX: number; normalZ: number };
}

type VehicleRole = 'parked' | 'traffic' | 'patrol';

interface RoadNode {
  id: number;
  x: number;
  z: number;
  neighbors: number[];
}

interface VehicleAgent {
  vehicle: Vehicle;
  role: VehicleRole;
  // Traffic road-graph state
  fromNodeId: number;
  toNodeId: number;
  cruiseSpeed: number;
  // Stuck detection & patrol reverse recovery
  lastCheckX: number;
  lastCheckZ: number;
  stuckTimer: number;
  reverseTimer: number;
  steerBias: number;
}

interface Pedestrian {
  mesh: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  x: number;
  y: number;
  z: number;
  yaw: number;
  walkPhase: number;
  walkSpeed: number;
  waypoints: Array<{ x: number; z: number }>;
  targetIdx: number;
  fleeTimer: number;
  fleeDirX: number;
  fleeDirZ: number;
  knockVx: number;
  knockVz: number;
}

const LANE_OFFSET = 3.1;
const TRAFFIC_COUNT = 16;
const ESCAPE_DETECTION_RADIUS = 68;
const MAX_PATROL_CAP = 5;

const IDLE_VEHICLE_INPUT: VehicleInput = {
  throttle: 0,
  brake: 0.65,
  steer: 0,
  handbrake: true,
  nitro: false,
};

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Builds a clean directed-friendly intersection graph strictly aligned with Hangzhou's
 * dry road corridors & bridges from ROADS (never crossing West Lake or Qiantang water).
 */
function buildHangzhouRoadGraph(): RoadNode[] {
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

  // Core 5x5 urban Hangzhou arterial grid (strictly east of West Lake & west of Qiantang River)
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
        // Riverfront column (c=4, x=352) gets bridge splice nodes below
        if (!(c === 4 && (r === 0 || r === 3))) {
          connect(grid[r][c], grid[r + 1][c]);
        }
      }
    }
  }

  // West Lake outer dry ring (Beishan St -> Yanggong Causeway -> Nanshan Rd)
  const nwCorner = addNode(-385, -225);
  const swCorner = addNode(-385, 160);
  connect(nwCorner, grid[0][0]); // Beishan St west
  connect(nwCorner, swCorner); // Yanggong Causeway
  connect(swCorner, grid[3][0]); // Nanshan Rd west

  // Qiantang River bridges & Olympic Blvd loop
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

  connect(northBridgeEast, southBridgeEast); // Olympic Blvd

  return nodes;
}

/**
 * Computes right-hand-traffic lane offset for segment from (ax, az) -> (bx, bz).
 */
function getLaneOffset(ax: number, az: number, bx: number, bz: number): { ox: number; oz: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  // Right-hand side of travel direction (ux, uz) in Y-up right-handed space is (-uz, +ux)
  return {
    ox: -uz * LANE_OFFSET,
    oz: ux * LANE_OFFSET,
  };
}

/**
 * Manages Living Hangzhou AI:
 * - Ambient traffic navigating N-S and E-W Hangzhou arterials
 * - Parked iconic Hangzhou vehicles (Weichi GT, Speedboat, E-Scooter, Classic Taxi)
 * - 34 animated Hangzhou pedestrians strolling sidewalks & fleeing fast cars
 * - 1★–5★ Wanted system, dynamic Patrol Interceptor pursuit, EMP stun respect, and soft vehicle collisions
 */
export class TrafficAndNPCs {
  vehicles: Vehicle[] = [];
  wantedStars: number = 0;
  wantedHeat: number = 0;
  escapeTimer: number = 0;

  private readonly scene: THREE.Scene;
  private readonly roadNodes: RoadNode[];
  private readonly agents: Map<Vehicle, VehicleAgent> = new Map();
  private readonly pedestrians: Pedestrian[] = [];
  private vehicleIdCounter: number = 1;

  private patrolSpawnCooldown: number = 0;
  private playerHitCooldown: number = 0;
  private bustedHoldTimer: number = 0;
  private civRamAccumulator: number = 0;
  private sharedPedGeos: {
    torso: THREE.BoxGeometry;
    head: THREE.BoxGeometry;
    hair: THREE.BoxGeometry;
    leg: THREE.BoxGeometry;
    arm: THREE.BoxGeometry;
  };

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.roadNodes = buildHangzhouRoadGraph();

    this.sharedPedGeos = {
      torso: new THREE.BoxGeometry(0.4, 0.52, 0.22),
      head: new THREE.BoxGeometry(0.22, 0.23, 0.22),
      hair: new THREE.BoxGeometry(0.24, 0.09, 0.24),
      leg: new THREE.BoxGeometry(0.15, 0.68, 0.16),
      arm: new THREE.BoxGeometry(0.11, 0.48, 0.12),
    };

    this.spawnParkedIconicVehicles();
    this.spawnAmbientTraffic();
    this.spawnPedestrians();
  }

  private nextVehicleId(prefix: string): string {
    return `${prefix}_${this.vehicleIdCounter++}`;
  }

  addWanted(starsDelta: number, minStars?: number): void {
    const prev = this.wantedStars;
    const next = Math.min(5, Math.max(this.wantedStars + starsDelta, minStars ?? 0));
    this.wantedStars = Math.max(0, Math.round(next));
    if (this.wantedStars > 0) {
      this.escapeTimer = this.getMaxEscapeDuration(this.wantedStars);
      this.wantedHeat = Math.min(100, this.wantedStars * 20);
      if (prev === 0) {
        this.patrolSpawnCooldown = 0.6;
      }
    }
  }

  clearWanted(): void {
    this.wantedStars = 0;
    this.wantedHeat = 0;
    this.escapeTimer = 0;
    this.bustedHoldTimer = 0;
    this.civRamAccumulator = 0;

    for (const agent of this.agents.values()) {
      if (agent.role === 'patrol' && !agent.vehicle.isPlayerControlled) {
        agent.vehicle.sirenActive = false;
      }
    }
  }

  spawnVehicleNear(
    type: VehicleType,
    x: number,
    z: number,
    yaw: number,
    colorOverride?: number
  ): Vehicle {
    const v = new Vehicle(
      this.nextVehicleId(type),
      type,
      x,
      z,
      yaw,
      this.scene,
      colorOverride
    );
    if (type === 'patrol') {
      v.isPatrol = true;
    }
    this.vehicles.push(v);
    this.agents.set(v, {
      vehicle: v,
      role: 'parked',
      fromNodeId: 0,
      toNodeId: 1,
      cruiseSpeed: 13,
      lastCheckX: x,
      lastCheckZ: z,
      stuckTimer: 0,
      reverseTimer: 0,
      steerBias: 0,
    });
    return v;
  }

  findNearestEnterableVehicle(x: number, z: number, maxDist = 7.5): Vehicle | null {
    let best: Vehicle | null = null;
    let bestDist = maxDist;

    for (const v of this.vehicles) {
      if (v.isPlayerControlled) continue;
      // Boats moored at Hubin Pier get a generous boarding reach from the wooden deck
      const effectiveMax = v.spec.isBoat ? Math.max(maxDist, 10.5) : maxDist;
      const dist = Math.hypot(v.x - x, v.z - z);
      if (dist <= effectiveMax && dist < bestDist) {
        bestDist = dist;
        best = v;
      }
    }
    return best;
  }

  update(
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerSpeed: number,
    playerVehicle: Vehicle | null,
    world: TrafficWorldCollider,
    particles: ParticleSystem,
    nightFactor: number
  ): WantedUpdateResult {
    const step = Math.min(dt, 0.05);
    const result: WantedUpdateResult = {
      wantedStars: this.wantedStars,
      wantedCleared: false,
      playerDamaged: 0,
      busted: false,
    };
    if (step <= 0) return result;

    if (this.patrolSpawnCooldown > 0) {
      this.patrolSpawnCooldown = Math.max(0, this.patrolSpawnCooldown - step);
    }
    if (this.playerHitCooldown > 0) {
      this.playerHitCooldown = Math.max(0, this.playerHitCooldown - step);
    }
    if (this.civRamAccumulator > 0) {
      this.civRamAccumulator = Math.max(0, this.civRamAccumulator - step * 0.35);
    }

    // 1. Manage Wanted Patrol spawning / cleanup
    this.updatePatrolSpawning(playerX, playerZ);

    // 2. Update every AI / parked vehicle (skip player-controlled vehicle, which main loop updates)
    let closestActivePatrolDist = Infinity;

    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      const agent = this.agents.get(v);
      if (!agent) continue;

      if (v.isPlayerControlled || v === playerVehicle) {
        // If player hijacked an ambient traffic car, mark it parked so it won't wander off after exit
        if (agent.role === 'traffic') {
          agent.role = 'parked';
        }
        continue;
      }

      if (agent.role === 'parked') {
        v.update(step, elapsed, IDLE_VEHICLE_INPUT, world, particles, nightFactor);
        continue;
      }

      if (agent.role === 'traffic') {
        this.updateTrafficVehicle(agent, step, elapsed, playerX, playerZ, world, particles, nightFactor);
        continue;
      }

      if (agent.role === 'patrol') {
        // Despawn patrol cars if wanted is cleared and car is far away
        const distToPlayer = Math.hypot(v.x - playerX, v.z - playerZ);
        if (this.wantedStars === 0 && distToPlayer > 115) {
          this.removeVehicleAt(i);
          continue;
        }

        if (this.wantedStars > 0 && distToPlayer > 225) {
          // Relocate far-behind patrol car onto a road ahead of the player
          this.relocatePatrolNearPlayer(agent, playerX, playerZ);
        }

        this.updatePatrolVehicle(
          agent,
          step,
          elapsed,
          playerX,
          playerZ,
          playerVehicle,
          world,
          particles,
          nightFactor
        );

        const postDist = Math.hypot(v.x - playerX, v.z - playerZ);
        if (v.empStunTimer <= 0 && this.wantedStars > 0) {
          if (postDist < closestActivePatrolDist) {
            closestActivePatrolDist = postDist;
          }
          // Patrol ramming player on foot
          if (!playerVehicle && postDist < 2.85 && v.speed > 5.2 && this.playerHitCooldown <= 0) {
            const dmg = Math.min(24, Math.round(7 + v.speed * 0.55));
            result.playerDamaged += dmg;
            this.playerHitCooldown = 1.05;
            particles.emitSparks(playerX, getTerrainHeightAt(playerX, playerZ) + 0.7, playerZ, 8);
          }
        }
      }
    }

    // 3. Soft vehicle-to-vehicle collision separation & impact sparks
    this.resolveVehicleCollisions(playerVehicle, particles);

    // 4. Wanted escape timer & Busted check
    if (this.wantedStars > 0) {
      const maxEscape = this.getMaxEscapeDuration(this.wantedStars);
      if (closestActivePatrolDist > ESCAPE_DETECTION_RADIUS) {
        this.escapeTimer = Math.max(0, this.escapeTimer - step);
        this.wantedHeat = Math.max(0, (this.escapeTimer / maxEscape) * this.wantedStars * 20);
        if (this.escapeTimer <= 0) {
          this.clearWanted();
          result.wantedCleared = true;
        }
      } else {
        this.escapeTimer = Math.min(maxEscape, this.escapeTimer + step * 3.5);
        this.wantedHeat = Math.min(100, this.wantedStars * 20);
      }

      if (this.wantedStars > 0 && closestActivePatrolDist < 5.6 && playerSpeed < 2.2) {
        this.bustedHoldTimer += step;
        if (this.bustedHoldTimer >= 2.8) {
          result.busted = true;
          this.bustedHoldTimer = 0;
        }
      } else {
        this.bustedHoldTimer = Math.max(0, this.bustedHoldTimer - step * 1.8);
      }
    } else {
      this.bustedHoldTimer = 0;
    }

    // 5. Update Hangzhou pedestrians
    this.updatePedestrians(step, playerX, playerZ, playerSpeed, playerVehicle);

    result.wantedStars = this.wantedStars;
    return result;
  }

  getMinimapActors(): MinimapActor[] {
    const actors: MinimapActor[] = [];
    for (const v of this.vehicles) {
      if (v.isPlayerControlled) continue;
      let type: MinimapActor['type'] = 'traffic';
      if (v.spec.isBoat) {
        type = 'boat';
      } else if (v.isPatrol || this.agents.get(v)?.role === 'patrol') {
        type = 'patrol';
      }
      actors.push({
        x: v.x,
        z: v.z,
        yaw: v.yaw,
        type,
      });
    }
    return actors;
  }

  // ---------------------------------------------------------------------------
  // Spawning: Iconic Parked Vehicles & Ambient Traffic
  // ---------------------------------------------------------------------------

  private spawnParkedIconicVehicles(): void {
    // 1. Gleaming Weichi GT-X EV Supercar near Broken Bridge / Hubin Rd
    this.spawnVehicleNear('weichi_gt', 5, -124, Math.PI, 0x1ee3cf);
    // 2. Speedboat moored at Hubin Pier in West Lake
    this.spawnVehicleNear('speedboat', -28, -32, -Math.PI * 0.5);
    // 3. Hangzhou Turbo E-Scooter near Hefang Ancient Street
    this.spawnVehicleNear('escooter', 66, 224, Math.PI * 0.5, 0xffb830);
    // 4. Hangzhou Classic Taxi on Yan'an Rd
    this.spawnVehicleNear('taxi', 86, -45, Math.PI);
  }

  private spawnAmbientTraffic(): void {
    const roster: VehicleType[] = [
      'taxi',
      'weichi_gt',
      'suv',
      'escooter',
      'taxi',
      'suv',
      'weichi_gt',
      'taxi',
      'escooter',
      'suv',
      'taxi',
      'weichi_gt',
      'suv',
      'taxi',
      'weichi_gt',
      'escooter',
    ];

    // Collect core dry urban road edges
    const edges = this.getAllDirectedRoadEdges(true);

    for (let i = 0; i < TRAFFIC_COUNT; i++) {
      const type = roster[i % roster.length];
      const edge = edges[(i * 7 + 3) % edges.length];
      const from = this.roadNodes[edge.from];
      const to = this.roadNodes[edge.to];
      const t = 0.22 + ((i * 0.19) % 0.56);
      const lane = getLaneOffset(from.x, from.z, to.x, to.z);
      const x = from.x + (to.x - from.x) * t + lane.ox;
      const z = from.z + (to.z - from.z) * t + lane.oz;
      const yaw = Math.atan2(to.x - from.x, to.z - from.z);

      let colorOverride: number | undefined;
      if (type === 'weichi_gt' || type === 'suv') {
        colorOverride = PAINT_SWATCHES[(i * 3) % PAINT_SWATCHES.length].hex;
      }

      const v = new Vehicle(
        this.nextVehicleId(`traffic_${type}`),
        type,
        x,
        z,
        yaw,
        this.scene,
        colorOverride
      );
      this.vehicles.push(v);
      this.agents.set(v, {
        vehicle: v,
        role: 'traffic',
        fromNodeId: edge.from,
        toNodeId: edge.to,
        cruiseSpeed: this.getCruiseSpeedForType(type),
        lastCheckX: x,
        lastCheckZ: z,
        stuckTimer: 0,
        reverseTimer: 0,
        steerBias: 0,
      });
    }
  }

  private getCruiseSpeedForType(type: VehicleType): number {
    switch (type) {
      case 'weichi_gt':
        return 16.5 + Math.random() * 2.5;
      case 'taxi':
        return 13.5 + Math.random() * 2.0;
      case 'suv':
        return 12.5 + Math.random() * 2.0;
      case 'escooter':
        return 10.0 + Math.random() * 1.8;
      default:
        return 13.0;
    }
  }

  private getAllDirectedRoadEdges(urbanPreferred: boolean): Array<{ from: number; to: number }> {
    const edges: Array<{ from: number; to: number }> = [];
    for (const node of this.roadNodes) {
      if (urbanPreferred && (node.x < -10 || node.x > 360)) continue;
      for (const nId of node.neighbors) {
        const nb = this.roadNodes[nId];
        if (urbanPreferred && (nb.x < -10 || nb.x > 360)) continue;
        edges.push({ from: node.id, to: nId });
      }
    }
    return edges;
  }

  // ---------------------------------------------------------------------------
  // AI Traffic Driving & Respawn
  // ---------------------------------------------------------------------------

  private updateTrafficVehicle(
    agent: VehicleAgent,
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    world: TrafficWorldCollider,
    particles: ParticleSystem,
    nightFactor: number
  ): void {
    const v = agent.vehicle;

    // EMP stun override
    if (v.empStunTimer > 0) {
      v.update(
        dt,
        elapsed,
        { throttle: 0, brake: 1, steer: 0, handbrake: true, nitro: false },
        world,
        particles,
        nightFactor
      );
      return;
    }

    // Recycle traffic if far away, stuck, or somehow pushed into water
    const distToPlayer = Math.hypot(v.x - playerX, v.z - playerZ);
    const moved = Math.hypot(v.x - agent.lastCheckX, v.z - agent.lastCheckZ);
    if (moved < 1.2) {
      agent.stuckTimer += dt;
    } else {
      agent.stuckTimer = 0;
      agent.lastCheckX = v.x;
      agent.lastCheckZ = v.z;
    }

    if (
      isWaterAt(v.x, v.z) ||
      (distToPlayer > 340 && distToPlayer > 90) ||
      (agent.stuckTimer > 7.0 && distToPlayer > 45)
    ) {
      this.relocateTrafficNearPlayer(agent, playerX, playerZ);
    }

    const fromNode = this.roadNodes[agent.fromNodeId];
    const toNode = this.roadNodes[agent.toNodeId];
    const lane = getLaneOffset(fromNode.x, fromNode.z, toNode.x, toNode.z);
    const targetX = toNode.x + lane.ox;
    const targetZ = toNode.z + lane.oz;

    const dx = targetX - v.x;
    const dz = targetZ - v.z;
    const distToNode = Math.hypot(dx, dz);

    // Advance cleanly through intersection to next road edge
    if (distToNode < 8.0) {
      const nextNodeId = this.pickNextTrafficNode(agent.fromNodeId, agent.toNodeId);
      agent.fromNodeId = agent.toNodeId;
      agent.toNodeId = nextNodeId;
    }

    const desiredYaw = Math.atan2(dx, dz);
    const angleErr = wrapAngle(desiredYaw - v.yaw);
    const steer = Math.max(-1, Math.min(1, angleErr * 1.9));

    // Check forward clearance against other vehicles & player on foot
    const blocked = this.isForwardPathBlocked(v, playerX, playerZ);

    let throttle = 0;
    let brake = 0;

    if (blocked) {
      throttle = 0;
      brake = 1.0;
    } else {
      const turnFactor = Math.abs(angleErr) > 0.4 ? 0.55 : 1.0;
      const desiredSpd = agent.cruiseSpeed * turnFactor;
      if (v.speed < desiredSpd) {
        throttle = Math.min(0.75, 0.32 + (desiredSpd - v.speed) * 0.08);
      } else if (v.speed > desiredSpd + 3) {
        brake = 0.45;
      }
    }

    // Brief reverse-unstuck wiggle if stuck right next to an obstacle
    if (agent.stuckTimer > 3.2 && !blocked) {
      throttle = -0.35;
      brake = 0;
    }

    v.update(
      dt,
      elapsed,
      {
        throttle,
        brake,
        steer,
        handbrake: false,
        nitro: false,
      },
      world,
      particles,
      nightFactor
    );
  }

  private pickNextTrafficNode(prevId: number, currentId: number): number {
    const curr = this.roadNodes[currentId];
    const prev = this.roadNodes[prevId];
    const candidates = curr.neighbors.filter((id) => id !== prevId);
    if (candidates.length === 0) return prevId;

    // Slightly favor continuing straight for natural arterial flow, while turning often enough
    const inDx = curr.x - prev.x;
    const inDz = curr.z - prev.z;
    const inLen = Math.hypot(inDx, inDz) || 1;
    const inUx = inDx / inLen;
    const inUz = inDz / inLen;

    let straightId: number | null = null;
    for (const cid of candidates) {
      const n = this.roadNodes[cid];
      const outDx = n.x - curr.x;
      const outDz = n.z - curr.z;
      const outLen = Math.hypot(outDx, outDz) || 1;
      const dot = (outDx / outLen) * inUx + (outDz / outLen) * inUz;
      if (dot > 0.85) {
        straightId = cid;
        break;
      }
    }

    if (straightId !== null && Math.random() < 0.52) {
      return straightId;
    }
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  private isForwardPathBlocked(v: Vehicle, playerX: number, playerZ: number): boolean {
    const fwdX = Math.sin(v.yaw);
    const fwdZ = Math.cos(v.yaw);
    const rightX = -Math.cos(v.yaw);
    const rightZ = Math.sin(v.yaw);

    // Check player on foot directly ahead
    const pdx = playerX - v.x;
    const pdz = playerZ - v.z;
    const pFwd = pdx * fwdX + pdz * fwdZ;
    const pLat = Math.abs(pdx * rightX + pdz * rightZ);
    if (pFwd > 1.5 && pFwd < 10.5 && pLat < 2.2) {
      return true;
    }

    // Check other vehicles ahead in same lane
    for (const other of this.vehicles) {
      if (other === v || other.spec.isBoat) continue;
      const odx = other.x - v.x;
      const odz = other.z - v.z;
      const distSq = odx * odx + odz * odz;
      if (distSq > 225) continue; // > 15m
      const oFwd = odx * fwdX + odz * fwdZ;
      const oLat = Math.abs(odx * rightX + odz * rightZ);
      if (oFwd > 2.2 && oFwd < 13.5 && oLat < 2.65) {
        return true;
      }
    }
    return false;
  }

  private relocateTrafficNearPlayer(agent: VehicleAgent, playerX: number, playerZ: number): void {
    const spot = this.findRoadSpawnPoint(playerX, playerZ, 95, 210);
    if (!spot) return;

    const v = agent.vehicle;
    v.x = spot.x;
    v.z = spot.z;
    v.y = getTerrainHeightAt(spot.x, spot.z);
    v.vx = 0;
    v.vz = 0;
    v.speed = 0;
    v.yaw = spot.yaw;
    agent.fromNodeId = spot.fromNodeId;
    agent.toNodeId = spot.toNodeId;
    agent.stuckTimer = 0;
    agent.lastCheckX = spot.x;
    agent.lastCheckZ = spot.z;
  }

  // ---------------------------------------------------------------------------
  // Wanted System & Patrol Interceptors
  // ---------------------------------------------------------------------------

  private getMaxEscapeDuration(stars: number): number {
    return Math.min(28, 11 + stars * 3.2);
  }

  private updatePatrolSpawning(playerX: number, playerZ: number): void {
    if (this.wantedStars <= 0) return;

    const desiredPatrols = Math.min(MAX_PATROL_CAP, this.wantedStars + 1);
    let activePatrols = 0;
    for (const agent of this.agents.values()) {
      if (agent.role === 'patrol' && !agent.vehicle.isPlayerControlled) {
        activePatrols++;
      }
    }

    if (activePatrols >= desiredPatrols || this.patrolSpawnCooldown > 0) return;

    const spot = this.findRoadSpawnPoint(playerX, playerZ, 55, 110);
    if (!spot) return;

    const patrol = new Vehicle(
      this.nextVehicleId('patrol'),
      'patrol',
      spot.x,
      spot.z,
      spot.yaw,
      this.scene
    );
    patrol.isPatrol = true;
    patrol.sirenActive = true;
    this.vehicles.push(patrol);
    this.agents.set(patrol, {
      vehicle: patrol,
      role: 'patrol',
      fromNodeId: spot.fromNodeId,
      toNodeId: spot.toNodeId,
      cruiseSpeed: 32,
      lastCheckX: spot.x,
      lastCheckZ: spot.z,
      stuckTimer: 0,
      reverseTimer: 0,
      steerBias: (Math.random() - 0.5) * 0.25,
    });
    this.patrolSpawnCooldown = Math.max(1.4, 3.4 - this.wantedStars * 0.4);
  }

  private updatePatrolVehicle(
    agent: VehicleAgent,
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerVehicle: Vehicle | null,
    world: TrafficWorldCollider,
    particles: ParticleSystem,
    nightFactor: number
  ): void {
    const v = agent.vehicle;

    // Respect EMP stun!
    if (v.empStunTimer > 0) {
      v.sirenActive = false;
      v.update(
        dt,
        elapsed,
        { throttle: 0, brake: 1, steer: 0, handbrake: true, nitro: false },
        world,
        particles,
        nightFactor
      );
      return;
    }

    // If wanted level is cleared, patrol turns off sirens and cruises peacefully on roads
    if (this.wantedStars <= 0) {
      v.sirenActive = false;
      this.updateTrafficVehicle(agent, dt, elapsed, playerX, playerZ, world, particles, nightFactor);
      return;
    }

    v.sirenActive = true;

    // Track stuck state so patrol can reverse cleanly around buildings
    const moved = Math.hypot(v.x - agent.lastCheckX, v.z - agent.lastCheckZ);
    if (moved < 1.1) {
      agent.stuckTimer += dt;
    } else {
      agent.stuckTimer = 0;
      agent.lastCheckX = v.x;
      agent.lastCheckZ = v.z;
    }

    if (agent.stuckTimer > 2.2 && agent.reverseTimer <= 0) {
      agent.reverseTimer = 1.15;
      agent.steerBias = Math.random() < 0.5 ? -0.9 : 0.9;
    }
    if (agent.stuckTimer > 8.0) {
      this.relocatePatrolNearPlayer(agent, playerX, playerZ);
    }

    // Predict slight lead point when player is driving fast
    let aimX = playerX;
    let aimZ = playerZ;
    const distToPlayer = Math.hypot(playerX - v.x, playerZ - v.z);
    if (playerVehicle && distToPlayer > 14) {
      const lead = Math.min(1.1, distToPlayer / 38);
      aimX += playerVehicle.vx * lead;
      aimZ += playerVehicle.vz * lead;
    }

    // If player is out on West Lake / Qiantang water, patrol holds nearest dry shore road instead of drowning
    if (isWaterAt(aimX, aimZ)) {
      const shoreNode = this.findNearestRoadNode(aimX, aimZ);
      aimX = shoreNode.x;
      aimZ = shoreNode.z;
    }

    // Also look ahead 9m to avoid driving straight into water edge
    const lookX = v.x + Math.sin(v.yaw) * 9.5;
    const lookZ = v.z + Math.cos(v.yaw) * 9.5;
    if (isWaterAt(lookX, lookZ)) {
      const safeNode = this.findNearestRoadNode(v.x, v.z);
      aimX = safeNode.x;
      aimZ = safeNode.z;
    }

    let throttle = 0;
    let brake = 0;
    let steer = 0;
    let handbrake = false;

    if (agent.reverseTimer > 0) {
      agent.reverseTimer = Math.max(0, agent.reverseTimer - dt);
      throttle = -0.75;
      steer = agent.steerBias;
    } else {
      const desiredYaw = Math.atan2(aimX - v.x, aimZ - v.z);
      const angleErr = wrapAngle(desiredYaw - v.yaw);
      steer = Math.max(-1, Math.min(1, angleErr * 2.15));

      const starAggression = 0.68 + this.wantedStars * 0.065; // 0.745 at 1★ -> 1.0 at 5★
      if (Math.abs(angleErr) > 1.35 && v.speed > 10) {
        throttle = 0.25;
        brake = 0.55;
        handbrake = true;
      } else if (distToPlayer < 8 && !playerVehicle && v.speed > 13) {
        // Close in tightly without flying miles past an on-foot player
        throttle = 0.35;
        brake = 0.35;
      } else {
        throttle = starAggression;
      }
    }

    v.update(
      dt,
      elapsed,
      {
        throttle,
        brake,
        steer,
        handbrake,
        nitro: this.wantedStars >= 4 && distToPlayer > 35 && Math.abs(steer) < 0.22,
      },
      world,
      particles,
      nightFactor
    );
  }

  private relocatePatrolNearPlayer(agent: VehicleAgent, playerX: number, playerZ: number): void {
    const spot = this.findRoadSpawnPoint(playerX, playerZ, 58, 108);
    if (!spot) return;

    const v = agent.vehicle;
    v.x = spot.x;
    v.z = spot.z;
    v.y = getTerrainHeightAt(spot.x, spot.z);
    v.vx = 0;
    v.vz = 0;
    v.speed = 0;
    v.yaw = Math.atan2(playerX - spot.x, playerZ - spot.z);
    agent.stuckTimer = 0;
    agent.reverseTimer = 0;
    agent.lastCheckX = spot.x;
    agent.lastCheckZ = spot.z;
  }

  private findNearestRoadNode(x: number, z: number): RoadNode {
    let best = this.roadNodes[0];
    let bestDist = Infinity;
    for (const n of this.roadNodes) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = n;
      }
    }
    return best;
  }

  private findRoadSpawnPoint(
    playerX: number,
    playerZ: number,
    minDist: number,
    maxDist: number
  ): { x: number; z: number; yaw: number; fromNodeId: number; toNodeId: number } | null {
    const edges = this.getAllDirectedRoadEdges(false);
    const startIdx = Math.floor(Math.random() * edges.length);

    for (let attempt = 0; attempt < edges.length; attempt++) {
      const edge = edges[(startIdx + attempt) % edges.length];
      const from = this.roadNodes[edge.from];
      const to = this.roadNodes[edge.to];
      const lane = getLaneOffset(from.x, from.z, to.x, to.z);

      for (const t of [0.25, 0.5, 0.75]) {
        const cx = from.x + (to.x - from.x) * t + lane.ox;
        const cz = from.z + (to.z - from.z) * t + lane.oz;
        if (isWaterAt(cx, cz)) continue;

        const dPlayer = Math.hypot(cx - playerX, cz - playerZ);
        if (dPlayer < minDist || dPlayer > maxDist) continue;

        // Avoid spawning on top of another vehicle
        let clear = true;
        for (const other of this.vehicles) {
          if (Math.hypot(other.x - cx, other.z - cz) < 13) {
            clear = false;
            break;
          }
        }
        if (!clear) continue;

        return {
          x: cx,
          z: cz,
          yaw: Math.atan2(to.x - from.x, to.z - from.z),
          fromNodeId: edge.from,
          toNodeId: edge.to,
        };
      }
    }
    return null;
  }

  private removeVehicleAt(index: number): void {
    const v = this.vehicles[index];
    this.agents.delete(v);
    v.dispose(this.scene);
    this.vehicles.splice(index, 1);
  }

  // ---------------------------------------------------------------------------
  // Soft Vehicle-to-Vehicle Collision Separation
  // ---------------------------------------------------------------------------

  private resolveVehicleCollisions(
    playerVehicle: Vehicle | null,
    particles: ParticleSystem
  ): void {
    const list: Vehicle[] =
      playerVehicle && !this.vehicles.includes(playerVehicle)
        ? [...this.vehicles, playerVehicle]
        : this.vehicles;

    const count = list.length;
    for (let i = 0; i < count; i++) {
      const a = list[i];
      const rA = (a.spec.width + a.spec.length) * 0.27;
      for (let j = i + 1; j < count; j++) {
        const b = list[j];
        // Boats on water don't collide with cars on bridges overhead
        if (Boolean(a.spec.isBoat) !== Boolean(b.spec.isBoat)) continue;

        const rB = (b.spec.width + b.spec.length) * 0.27;
        const minSep = rA + rB;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const distSq = dx * dx + dz * dz;
        if (distSq >= minSep * minSep) continue;

        const dist = Math.sqrt(distSq) || 0.001;
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minSep - dist;

        // Mass-weighted separation
        const invMassA = 1 / Math.max(200, a.spec.mass);
        const invMassB = 1 / Math.max(200, b.spec.mass);
        const invSum = invMassA + invMassB;
        const pushA = (overlap * invMassA) / invSum;
        const pushB = (overlap * invMassB) / invSum;

        const nextAx = a.x - nx * pushA;
        const nextAz = a.z - nz * pushA;
        if (a.spec.isBoat || !isWaterAt(nextAx, nextAz)) {
          a.x = nextAx;
          a.z = nextAz;
        }

        const nextBx = b.x + nx * pushB;
        const nextBz = b.z + nz * pushB;
        if (b.spec.isBoat || !isWaterAt(nextBx, nextBz)) {
          b.x = nextBx;
          b.z = nextBz;
        }

        a.mesh.position.x = a.x;
        a.mesh.position.z = a.z;
        b.mesh.position.x = b.x;
        b.mesh.position.z = b.z;

        // Elastic velocity impulse along normal
        const rvx = b.vx - a.vx;
        const rvz = b.vz - a.vz;
        const velAlongNormal = rvx * nx + rvz * nz;

        if (velAlongNormal < 0) {
          const restitution = 0.34;
          const jImpulse = (-(1 + restitution) * velAlongNormal) / invSum;
          a.vx -= jImpulse * invMassA * nx;
          a.vz -= jImpulse * invMassA * nz;
          b.vx += jImpulse * invMassB * nx;
          b.vz += jImpulse * invMassB * nz;

          a.speed = a.vx * Math.sin(a.yaw) + a.vz * Math.cos(a.yaw);
          b.speed = b.vx * Math.sin(b.yaw) + b.vz * Math.cos(b.yaw);

          const impactSpeed = -velAlongNormal;
          if (impactSpeed > 7.5) {
            const mx = (a.x + b.x) * 0.5;
            const my = (a.y + b.y) * 0.5 + 0.65;
            const mz = (a.z + b.z) * 0.5;
            particles.emitSparks(mx, my, mz, Math.min(14, Math.round(impactSpeed * 0.8)));

            // Wanted escalation if player aggressively rams patrol or civilians
            const playerInvolved = a === playerVehicle || b === playerVehicle;
            if (playerInvolved) {
              const other = a === playerVehicle ? b : a;
              if (other.isPatrol && impactSpeed > 8.5) {
                this.addWanted(this.wantedStars === 0 ? 1 : 0, 1);
              } else if (impactSpeed > 15.5) {
                this.civRamAccumulator += 1.0;
                if (this.civRamAccumulator >= 2.2) {
                  this.civRamAccumulator = 0;
                  this.addWanted(1, 1);
                }
              }
            }
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Stylized Hangzhou Pedestrians (~34 citizens)
  // ---------------------------------------------------------------------------

  private spawnPedestrians(): void {
    const jacketPalette = [
      0x2dd4bf, // West Lake teal
      0xfb7185, // Coral rose
      0xfbbf24, // Golden osmanthus
      0x60a5fa, // Qiantang sky blue
      0xe2e8f0, // Silk ivory
      0xa78bfa, // Neon lavender
      0xf97316, // Sunset orange
      0x34d399, // Longjing green
      0xe11d48, // Imperial crimson
      0x38bdf8, // Tech cyan
    ];

    const pantsPalette = [0x1e293b, 0x27272a, 0x334155, 0x1f2937, 0x3f3f46];

    // Authentic pedestrian stroll paths along Hubin promenade, Hefang Street, Qianjiang Plaza, Yan'an Rd
    const routes: Array<Array<{ x: number; z: number }>> = [
      // Hubin / West Lake Promenade (9 citizens)
      [{ x: -10, z: -110 }, { x: -10, z: -50 }],
      [{ x: -10, z: -12 }, { x: -10, z: 45 }],
      [{ x: 10, z: -105 }, { x: 10, z: -30 }],
      [{ x: 10, z: -20 }, { x: 10, z: 55 }],
      [{ x: 26, z: -48 }, { x: 56, z: -48 }, { x: 56, z: -10 }, { x: 26, z: -10 }],
      [{ x: 35, z: -5 }, { x: 58, z: -5 }],
      [{ x: -11, z: -44 }, { x: -11, z: -20 }],
      [{ x: 10, z: 60 }, { x: 10, z: 120 }],
      [{ x: -8, z: 75 }, { x: -8, z: 135 }],

      // Hefang Ancient Street (9 citizens)
      [{ x: 14, z: 224 }, { x: 64, z: 224 }],
      [{ x: 70, z: 224 }, { x: 132, z: 224 }],
      [{ x: 18, z: 240 }, { x: 78, z: 240 }],
      [{ x: 86, z: 240 }, { x: 148, z: 240 }],
      [{ x: 34, z: 226 }, { x: 96, z: 226 }],
      [{ x: 52, z: 239 }, { x: 120, z: 239 }],
      [{ x: 95, z: 225 }, { x: 156, z: 225 }],
      [{ x: 24, z: 239 }, { x: 62, z: 239 }],
      [{ x: 112, z: 238 }, { x: 158, z: 238 }],

      // Qianjiang New City Plaza — Golden Globe, Grand Theatre, Civic Center (9 citizens)
      [{ x: 274, z: -52 }, { x: 318, z: -52 }, { x: 318, z: 6 }, { x: 274, z: 6 }],
      [{ x: 276, z: 48 }, { x: 318, z: 48 }],
      [{ x: 276, z: 112 }, { x: 318, z: 112 }],
      [{ x: 332, z: -60 }, { x: 332, z: 12 }],
      [{ x: 332, z: 44 }, { x: 332, z: 118 }],
      [{ x: 200, z: -102 }, { x: 244, z: -102 }],
      [{ x: 202, z: -158 }, { x: 244, z: -158 }],
      [{ x: 272, z: -12 }, { x: 272, z: 42 }],
      [{ x: 340, z: -120 }, { x: 340, z: -40 }],

      // Yan'an Rd & Zhonghe Sidewalks (7 citizens)
      [{ x: 70, z: -150 }, { x: 70, z: -96 }],
      [{ x: 94, z: -145 }, { x: 94, z: -92 }],
      [{ x: 70, z: -65 }, { x: 70, z: 14 }],
      [{ x: 94, z: -60 }, { x: 94, z: 18 }],
      [{ x: 70, z: 45 }, { x: 70, z: 130 }],
      [{ x: 94, z: 48 }, { x: 94, z: 135 }],
      [{ x: 160, z: -58 }, { x: 160, z: 16 }],
    ];

    for (let i = 0; i < routes.length; i++) {
      const wp = routes[i];
      const start = wp[0];
      const next = wp[1 % wp.length];
      const t = (i * 0.31) % 0.85;
      const x = start.x + (next.x - start.x) * t;
      const z = start.z + (next.z - start.z) * t;

      const shirtColor = jacketPalette[i % jacketPalette.length];
      const pantsColor = pantsPalette[i % pantsPalette.length];
      const ped = this.createPedestrianMesh(x, z, shirtColor, pantsColor, wp, 1 % wp.length);
      this.pedestrians.push(ped);
    }
  }

  private createPedestrianMesh(
    x: number,
    z: number,
    shirtColor: number,
    pantsColor: number,
    waypoints: Array<{ x: number; z: number }>,
    targetIdx: number
  ): Pedestrian {
    const root = new THREE.Group();

    const shirtMat = new THREE.MeshStandardMaterial({
      color: shirtColor,
      roughness: 0.65,
      metalness: 0.05,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: pantsColor,
      roughness: 0.78,
      metalness: 0.04,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xecc39e,
      roughness: 0.7,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: 0x191d26,
      roughness: 0.45,
    });

    const torso = new THREE.Mesh(this.sharedPedGeos.torso, shirtMat);
    torso.position.y = 1.06;
    torso.castShadow = true;
    root.add(torso);

    const head = new THREE.Mesh(this.sharedPedGeos.head, skinMat);
    head.position.y = 1.47;
    head.castShadow = true;
    root.add(head);

    const hair = new THREE.Mesh(this.sharedPedGeos.hair, hairMat);
    hair.position.set(0, 1.58, -0.01);
    root.add(hair);

    const makeLimb = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      px: number,
      py: number,
      offsetY: number
    ): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(px, py, 0);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = offsetY;
      mesh.castShadow = true;
      pivot.add(mesh);
      root.add(pivot);
      return pivot;
    };

    const leftLeg = makeLimb(this.sharedPedGeos.leg, pantsMat, 0.1, 0.76, -0.36);
    const rightLeg = makeLimb(this.sharedPedGeos.leg, pantsMat, -0.1, 0.76, -0.36);
    const leftArm = makeLimb(this.sharedPedGeos.arm, shirtMat, 0.26, 1.28, -0.22);
    const rightArm = makeLimb(this.sharedPedGeos.arm, shirtMat, -0.26, 1.28, -0.22);

    const y = getTerrainHeightAt(x, z);
    root.position.set(x, y, z);
    this.scene.add(root);

    return {
      mesh: root,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      x,
      y,
      z,
      yaw: 0,
      walkPhase: Math.random() * Math.PI * 2,
      walkSpeed: 1.45 + Math.random() * 0.65,
      waypoints,
      targetIdx,
      fleeTimer: 0,
      fleeDirX: 0,
      fleeDirZ: 1,
      knockVx: 0,
      knockVz: 0,
    };
  }

  private updatePedestrians(
    dt: number,
    playerX: number,
    playerZ: number,
    playerSpeed: number,
    playerVehicle: Vehicle | null
  ): void {
    const limit = WORLD_HALF_SIZE - 10;

    for (const p of this.pedestrians) {
      // Skip detailed animation if far away (> 190m) for buttery FPS
      const distPlayer = Math.hypot(p.x - playerX, p.z - playerZ);
      if (distPlayer > 195) continue;

      // Check fast vehicles within 8m to trigger flee reaction
      let threatX = 0;
      let threatZ = 0;
      let hasThreat = false;

      if (playerVehicle && playerSpeed > 4.5 && distPlayer < 8.5) {
        threatX = playerVehicle.x;
        threatZ = playerVehicle.z;
        hasThreat = true;

        // Stylized bump away if clipped closely
        if (distPlayer < 2.2 && playerSpeed > 8.5) {
          const awayX = p.x - playerVehicle.x;
          const awayZ = p.z - playerVehicle.z;
          const aLen = Math.hypot(awayX, awayZ) || 1;
          p.knockVx = (awayX / aLen) * 9.5;
          p.knockVz = (awayZ / aLen) * 9.5;
          this.civRamAccumulator += 0.85;
          if (this.civRamAccumulator >= 2.2) {
            this.civRamAccumulator = 0;
            this.addWanted(1, 1);
          }
        }
      }

      if (!hasThreat) {
        for (const v of this.vehicles) {
          if (v.spec.isBoat || v.speed < 5.0) continue;
          const d = Math.hypot(p.x - v.x, p.z - v.z);
          if (d < 8.0) {
            threatX = v.x;
            threatZ = v.z;
            hasThreat = true;
            break;
          }
        }
      }

      if (hasThreat) {
        const fx = p.x - threatX;
        const fz = p.z - threatZ;
        const fl = Math.hypot(fx, fz) || 1;
        p.fleeDirX = fx / fl;
        p.fleeDirZ = fz / fl;
        p.fleeTimer = 2.4;
      }

      let moveX = 0;
      let moveZ = 0;
      let speed = p.walkSpeed;

      if (p.fleeTimer > 0) {
        p.fleeTimer = Math.max(0, p.fleeTimer - dt);
        moveX = p.fleeDirX;
        moveZ = p.fleeDirZ;
        speed = 5.2;
      } else {
        const wp = p.waypoints[p.targetIdx];
        const dx = wp.x - p.x;
        const dz = wp.z - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 1.3) {
          p.targetIdx = (p.targetIdx + 1) % p.waypoints.length;
        } else {
          moveX = dx / dist;
          moveZ = dz / dist;
        }
      }

      // Decay any knockback
      p.knockVx *= Math.max(0, 1 - dt * 5.5);
      p.knockVz *= Math.max(0, 1 - dt * 5.5);

      const candX = Math.max(-limit, Math.min(limit, p.x + (moveX * speed + p.knockVx) * dt));
      const candZ = Math.max(-limit, Math.min(limit, p.z + (moveZ * speed + p.knockVz) * dt));

      if (!isWaterAt(candX, candZ)) {
        p.x = candX;
        p.z = candZ;
      } else if (p.fleeTimer > 0) {
        // Turn away from shoreline if fleeing toward water
        p.fleeDirX = -p.fleeDirX;
        p.fleeDirZ = -p.fleeDirZ;
      }

      p.y = getTerrainHeightAt(p.x, p.z);

      if (Math.hypot(moveX, moveZ) > 0.05) {
        const targetYaw = Math.atan2(moveX, moveZ);
        p.yaw = wrapAngle(p.yaw + wrapAngle(targetYaw - p.yaw) * Math.min(1, dt * 10));
      }

      // Animate walking / fleeing stride
      const isFleeing = p.fleeTimer > 0;
      p.walkPhase += dt * (isFleeing ? 15.5 : 6.2);
      const swing = Math.sin(p.walkPhase);
      const amp = isFleeing ? 0.78 : 0.42;

      p.leftLeg.rotation.x = swing * amp;
      p.rightLeg.rotation.x = -swing * amp;
      p.leftArm.rotation.x = isFleeing ? -1.1 + swing * 0.5 : -swing * amp * 0.85;
      p.rightArm.rotation.x = isFleeing ? -1.1 - swing * 0.5 : swing * amp * 0.85;

      const bob = Math.abs(Math.sin(p.walkPhase)) * (isFleeing ? 0.055 : 0.025);
      p.mesh.position.set(p.x, p.y + bob, p.z);
      p.mesh.rotation.y = p.yaw;
    }
  }
}

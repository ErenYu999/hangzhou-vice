#!/usr/bin/env node
/**
 * World-integrity and game-data verification suite for
 * "杭城风云 VI：西湖霓虹" (Hangzhou Vice VI).
 *
 * Runs directly on Node 22+ with native TypeScript execution (zero extra deps):
 *   node scripts/verify-world.ts
 */

import assert from 'node:assert/strict';
import type { AchievementId, DistrictId, VehicleType } from '../src/types.ts';
import { ACHIEVEMENTS, DISTRICTS } from '../src/i18n.ts';
import {
  COLLECTIBLES,
  GARAGES,
  LANDMARKS,
  STUNT_RAMPS,
  VEHICLE_SPECS,
  WORLD_HALF_SIZE,
  getDistrictAt,
  getTerrainHeightAt,
  isQiantangRiverBasin,
  isWaterAt,
  isWestLakeBasin,
} from '../src/world/hangzhouData.ts';

interface CheckResult {
  name: string;
  passed: boolean;
  details: string;
}

const results: CheckResult[] = [];

function runCheck(name: string, fn: () => string | void): void {
  try {
    const info = fn();
    results.push({ name, passed: true, details: info ?? 'OK' });
    console.log(`  [PASS] ${name}${info ? ` — ${info}` : ''}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    results.push({ name, passed: false, details: message });
    console.log(`  [FAIL] ${name}\n         ${message}`);
  }
}

function isWithinWorldBounds(x: number, z: number): boolean {
  return (
    Number.isFinite(x) &&
    Number.isFinite(z) &&
    Math.abs(x) <= WORLD_HALF_SIZE &&
    Math.abs(z) <= WORLD_HALF_SIZE
  );
}

console.log('=== Hangzhou Vice VI — World Integrity & Data Validation Suite ===\n');

// 1. Landmarks validation
runCheck('LANDMARKS (10 landmarks, bounds, dry land / pier edge)', () => {
  assert.equal(LANDMARKS.length, 10, `Expected 10 landmarks, found ${LANDMARKS.length}`);

  const ids = new Set<string>();
  const validDistricts = new Set<string>(Object.keys(DISTRICTS));

  for (const lm of LANDMARKS) {
    assert.ok(!ids.has(lm.id), `Duplicate landmark id: ${lm.id}`);
    ids.add(lm.id);

    assert.ok(lm.nameZh.trim().length > 0, `Landmark ${lm.id} missing nameZh`);
    assert.ok(lm.nameEn.trim().length > 0, `Landmark ${lm.id} missing nameEn`);
    assert.ok(lm.icon.trim().length > 0, `Landmark ${lm.id} missing icon`);
    assert.ok(
      validDistricts.has(lm.district),
      `Landmark ${lm.id} has invalid district "${lm.district}"`,
    );

    assert.ok(
      isWithinWorldBounds(lm.x, lm.z),
      `Landmark ${lm.id} (${lm.x}, ${lm.z}) is outside [-${WORLD_HALF_SIZE}, ${WORLD_HALF_SIZE}]`,
    );

    const h = getTerrainHeightAt(lm.x, lm.z);
    assert.ok(
      Number.isFinite(h) && h >= 0,
      `Landmark ${lm.id} has invalid terrain height ${h}`,
    );

    if (lm.id === 'hubin_pier') {
      // hubin_pier is allowed at the pier edge, but must not be surrounded by deep water
      const nearbyDry =
        !isWaterAt(lm.x, lm.z) ||
        !isWaterAt(lm.x + 8, lm.z) ||
        !isWaterAt(lm.x - 8, lm.z) ||
        !isWaterAt(lm.x, lm.z + 8) ||
        !isWaterAt(lm.x, lm.z - 8);
      assert.ok(nearbyDry, `Landmark hubin_pier (${lm.x}, ${lm.z}) is stranded in deep water`);
    } else {
      assert.equal(
        isWaterAt(lm.x, lm.z),
        false,
        `Landmark ${lm.id} (${lm.x}, ${lm.z}) is accidentally placed in water`,
      );
    }
  }

  return `${LANDMARKS.length} landmarks verified within ±${WORLD_HALF_SIZE}m`;
});

// 2. Garages validation
runCheck('GARAGES (2 garages on dry land with finite terrain height)', () => {
  assert.equal(GARAGES.length, 2, `Expected 2 garages, found ${GARAGES.length}`);

  const ids = new Set<string>();
  for (const g of GARAGES) {
    assert.ok(!ids.has(g.id), `Duplicate garage id: ${g.id}`);
    ids.add(g.id);

    assert.ok(g.nameZh.trim().length > 0, `Garage ${g.id} missing nameZh`);
    assert.ok(g.nameEn.trim().length > 0, `Garage ${g.id} missing nameEn`);
    assert.ok(
      Number.isFinite(g.radius) && g.radius > 0,
      `Garage ${g.id} has invalid radius ${g.radius}`,
    );
    assert.ok(
      isWithinWorldBounds(g.x, g.z),
      `Garage ${g.id} (${g.x}, ${g.z}) is outside world bounds`,
    );

    // Check center and cardinal interior points for dry land
    const checkPoints: Array<[number, number]> = [
      [g.x, g.z],
      [g.x + g.radius * 0.5, g.z],
      [g.x - g.radius * 0.5, g.z],
      [g.x, g.z + g.radius * 0.5],
      [g.x, g.z - g.radius * 0.5],
    ];
    for (const [px, pz] of checkPoints) {
      assert.equal(
        isWaterAt(px, pz),
        false,
        `Garage ${g.id} overlaps water at (${px}, ${pz})`,
      );
      const h = getTerrainHeightAt(px, pz);
      assert.ok(
        Number.isFinite(h) && h >= 0,
        `Garage ${g.id} has invalid terrain height ${h} at (${px}, ${pz})`,
      );
    }
  }

  return `${GARAGES.length} garages verified dry and grounded`;
});

// 3. Stunt Ramps validation
runCheck('STUNT_RAMPS (6 ramps on dry land/bridge, monotonically rising height)', () => {
  assert.equal(STUNT_RAMPS.length, 6, `Expected 6 stunt ramps, found ${STUNT_RAMPS.length}`);

  const ids = new Set<string>();
  const failures: string[] = [];

  for (const r of STUNT_RAMPS) {
    assert.ok(!ids.has(r.id), `Duplicate ramp id: ${r.id}`);
    ids.add(r.id);

    assert.ok(r.nameZh.trim().length > 0, `Ramp ${r.id} missing nameZh`);
    assert.ok(r.nameEn.trim().length > 0, `Ramp ${r.id} missing nameEn`);
    assert.ok(Number.isFinite(r.width) && r.width > 0, `Ramp ${r.id} invalid width ${r.width}`);
    assert.ok(Number.isFinite(r.length) && r.length > 0, `Ramp ${r.id} invalid length ${r.length}`);
    assert.ok(Number.isFinite(r.height) && r.height > 0, `Ramp ${r.id} invalid height ${r.height}`);
    assert.ok(
      isWithinWorldBounds(r.x, r.z),
      `Ramp ${r.id} (${r.x}, ${r.z}) is outside world bounds`,
    );

    // Three.js rotationY maps local +Z to (+sin(rot), +cos(rot))
    const fwdX = Math.sin(r.rotationY);
    const fwdZ = Math.cos(r.rotationY);

    const sampleCount = 9;
    const heights: number[] = [];

    for (let i = 0; i < sampleCount; i++) {
      const t = i / (sampleCount - 1);
      const localZ = -r.length * 0.45 + t * (r.length * 0.9);
      const px = r.x + fwdX * localZ;
      const pz = r.z + fwdZ * localZ;

      assert.equal(
        isWaterAt(px, pz),
        false,
        `Ramp ${r.id} is over open water at sample ${i} (${px.toFixed(1)}, ${pz.toFixed(1)})`,
      );

      const h = getTerrainHeightAt(px, pz);
      assert.ok(
        Number.isFinite(h) && h >= 0,
        `Ramp ${r.id} has invalid height ${h} at sample ${i}`,
      );
      heights.push(h);
    }

    for (let i = 1; i < heights.length; i++) {
      if (!(heights[i] > heights[i - 1])) {
        const profile = heights.map((v) => v.toFixed(3)).join(' -> ');
        failures.push(
          `${r.id} (${r.x}, ${r.z}) is NOT monotonically increasing along forward axis: [${profile}]`,
        );
        break;
      }
    }
  }

  if (failures.length > 0) {
    assert.fail(
      `Ramp elevation monotonicity failed:\n         ${failures.join('\n         ')}`,
    );
  }

  return `${STUNT_RAMPS.length} ramps verified dry and strictly ascending`;
});

// 4. Collectibles validation
runCheck('COLLECTIBLES (12 collectibles, finite coordinates within world bounds)', () => {
  assert.equal(COLLECTIBLES.length, 12, `Expected 12 collectibles, found ${COLLECTIBLES.length}`);

  const ids = new Set<string>();
  for (const c of COLLECTIBLES) {
    assert.ok(!ids.has(c.id), `Duplicate collectible id: ${c.id}`);
    ids.add(c.id);

    assert.ok(c.nameZh.trim().length > 0, `Collectible ${c.id} missing nameZh`);
    assert.ok(c.nameEn.trim().length > 0, `Collectible ${c.id} missing nameEn`);
    assert.ok(
      isWithinWorldBounds(c.x, c.z),
      `Collectible ${c.id} (${c.x}, ${c.z}) is outside [-${WORLD_HALF_SIZE}, ${WORLD_HALF_SIZE}]`,
    );
    assert.ok(
      Number.isFinite(c.y) && c.y >= 0,
      `Collectible ${c.id} has invalid y=${c.y}`,
    );

    const terrainY = getTerrainHeightAt(c.x, c.z);
    assert.ok(
      c.y >= terrainY,
      `Collectible ${c.id} at y=${c.y} is buried below terrainY=${terrainY.toFixed(2)}`,
    );
  }

  return `${COLLECTIBLES.length} collectibles verified finite and above terrain`;
});

// 5. 200x200 world grid terrain, water bodies, and bridge continuity
runCheck('WORLD GRID 200x200 (terrain height, West Lake & Qiantang water, 4 dry crossings)', () => {
  const GRID = 200;
  const validDistricts = new Set<string>(Object.keys(DISTRICTS));

  let westLakeWaterSamples = 0;
  let qiantangWaterSamples = 0;
  let minHeight = Infinity;
  let maxHeight = -Infinity;

  for (let ix = 0; ix < GRID; ix++) {
    const x = -WORLD_HALF_SIZE + (ix / (GRID - 1)) * (2 * WORLD_HALF_SIZE);
    for (let iz = 0; iz < GRID; iz++) {
      const z = -WORLD_HALF_SIZE + (iz / (GRID - 1)) * (2 * WORLD_HALF_SIZE);

      const h = getTerrainHeightAt(x, z);
      assert.ok(
        Number.isFinite(h),
        `getTerrainHeightAt(${x.toFixed(2)}, ${z.toFixed(2)}) returned non-finite value ${h}`,
      );
      assert.ok(
        h >= 0,
        `getTerrainHeightAt(${x.toFixed(2)}, ${z.toFixed(2)}) returned negative height ${h}`,
      );

      if (h < minHeight) minHeight = h;
      if (h > maxHeight) maxHeight = h;

      const district: DistrictId = getDistrictAt(x, z);
      assert.ok(
        validDistricts.has(district),
        `getDistrictAt(${x.toFixed(2)}, ${z.toFixed(2)}) returned unknown district "${district}"`,
      );

      if (isWaterAt(x, z)) {
        if (isWestLakeBasin(x, z)) westLakeWaterSamples++;
        if (isQiantangRiverBasin(x, z)) qiantangWaterSamples++;
      }
    }
  }

  assert.ok(
    westLakeWaterSamples > 1000,
    `West Lake navigable water too small: ${westLakeWaterSamples} samples (expected > 1000)`,
  );
  assert.ok(
    qiantangWaterSamples > 500,
    `Qiantang River navigable water too small: ${qiantangWaterSamples} samples (expected > 500)`,
  );

  // Verify continuous dry crossings across all 4 bridges/causeways
  const crossings: Array<{
    name: string;
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    sideCheckOffset: [number, number];
  }> = [
    {
      name: 'Broken Bridge (白堤断桥)',
      x1: -185,
      z1: -135,
      x2: 8,
      z2: -135,
      sideCheckOffset: [0, 15],
    },
    {
      name: 'Su Causeway (苏堤)',
      x1: -245,
      z1: -225,
      x2: -245,
      z2: 175,
      sideCheckOffset: [15, 0],
    },
    {
      name: 'North Qiantang Bridge (钱江三桥)',
      x1: 350,
      z1: -165,
      x2: 455,
      z2: -165,
      sideCheckOffset: [0, 18],
    },
    {
      name: 'Qiantang River Bridge (钱塘江大桥)',
      x1: 350,
      z1: 185,
      x2: 455,
      z2: 185,
      sideCheckOffset: [0, 18],
    },
  ];

  const STEPS = 250;
  for (const bridge of crossings) {
    let adjacentWaterCount = 0;

    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      const x = bridge.x1 + (bridge.x2 - bridge.x1) * t;
      const z = bridge.z1 + (bridge.z2 - bridge.z1) * t;

      assert.equal(
        isWaterAt(x, z),
        false,
        `${bridge.name} has water gap at (${x.toFixed(2)}, ${z.toFixed(2)})`,
      );

      const h = getTerrainHeightAt(x, z);
      assert.ok(
        Number.isFinite(h) && h >= 0,
        `${bridge.name} has invalid elevation ${h} at (${x.toFixed(2)}, ${z.toFixed(2)})`,
      );

      if (isWaterAt(x + bridge.sideCheckOffset[0], z + bridge.sideCheckOffset[1])) {
        adjacentWaterCount++;
      }
    }

    assert.ok(
      adjacentWaterCount > 0,
      `${bridge.name} does not appear to span across navigable water`,
    );
  }

  return (
    `40,000 samples (y∈[${minHeight.toFixed(2)}, ${maxHeight.toFixed(2)}]), ` +
    `West Lake=${westLakeWaterSamples}, Qiantang=${qiantangWaterSamples}, 4/4 bridges dry`
  );
});

// 6. Achievements validation
runCheck('ACHIEVEMENTS (all AchievementId entries have non-empty zh & en titles/descriptions)', () => {
  const expectedIds = Object.keys({
    FIRST_WHEELS: true,
    WEST_LAKE_DRIFT: true,
    LAKE_CAPTAIN: true,
    STUNT_ACE: true,
    ESCAPE_ARTIST: true,
    GOLDEN_GLOBE_HEIST: true,
    STREET_KING: true,
    JADE_HUNTER: true,
    TAXI_HUSTLER: true,
    KING_OF_HANGZHOU: true,
  } satisfies Record<AchievementId, true>) as AchievementId[];

  const actualKeys = Object.keys(ACHIEVEMENTS);
  assert.equal(
    actualKeys.length,
    expectedIds.length,
    `Expected ${expectedIds.length} achievements, found ${actualKeys.length}`,
  );

  for (const id of expectedIds) {
    const ach = ACHIEVEMENTS[id];
    assert.ok(ach, `Missing achievement entry for ${id}`);
    assert.ok(ach.titleZh.trim().length > 0, `Achievement ${id} has empty titleZh`);
    assert.ok(ach.titleEn.trim().length > 0, `Achievement ${id} has empty titleEn`);
    assert.ok(ach.descZh.trim().length > 0, `Achievement ${id} has empty descZh`);
    assert.ok(ach.descEn.trim().length > 0, `Achievement ${id} has empty descEn`);
    assert.ok(ach.icon.trim().length > 0, `Achievement ${id} has empty icon`);
  }

  return `${expectedIds.length} achievements verified (zh + en)`;
});

// 7. Vehicle specs validation
runCheck('VEHICLE_SPECS (all VehicleType entries have valid physics & non-empty plates)', () => {
  const expectedTypes = Object.keys({
    weichi_gt: true,
    taxi: true,
    escooter: true,
    patrol: true,
    suv: true,
    speedboat: true,
  } satisfies Record<VehicleType, true>) as VehicleType[];

  const actualKeys = Object.keys(VEHICLE_SPECS);
  assert.equal(
    actualKeys.length,
    expectedTypes.length,
    `Expected ${expectedTypes.length} vehicle types, found ${actualKeys.length}`,
  );

  for (const vType of expectedTypes) {
    const spec = VEHICLE_SPECS[vType];
    assert.ok(spec, `Missing vehicle spec for ${vType}`);
    assert.equal(spec.type, vType, `Vehicle spec key "${vType}" mismatches spec.type "${spec.type}"`);
    assert.ok(spec.nameZh.trim().length > 0, `Vehicle ${vType} missing nameZh`);
    assert.ok(spec.nameEn.trim().length > 0, `Vehicle ${vType} missing nameEn`);
    assert.ok(spec.plate.trim().length > 0, `Vehicle ${vType} has empty plate`);

    assert.ok(
      Number.isFinite(spec.maxSpeed) && spec.maxSpeed > 0,
      `Vehicle ${vType} has non-positive maxSpeed=${spec.maxSpeed}`,
    );
    assert.ok(
      Number.isFinite(spec.accel) && spec.accel > 0,
      `Vehicle ${vType} has non-positive accel=${spec.accel}`,
    );
    assert.ok(
      Number.isFinite(spec.brake) && spec.brake > 0,
      `Vehicle ${vType} has non-positive brake=${spec.brake}`,
    );
    assert.ok(
      Number.isFinite(spec.turnSpeed) && spec.turnSpeed > 0,
      `Vehicle ${vType} has non-positive turnSpeed=${spec.turnSpeed}`,
    );
    assert.ok(
      Number.isFinite(spec.mass) && spec.mass > 0,
      `Vehicle ${vType} has non-positive mass=${spec.mass}`,
    );
    assert.ok(
      Number.isFinite(spec.length) && spec.length > 0 &&
      Number.isFinite(spec.width) && spec.width > 0 &&
      Number.isFinite(spec.height) && spec.height > 0,
      `Vehicle ${vType} has invalid dimensions (${spec.length}x${spec.width}x${spec.height})`,
    );
    assert.ok(
      Number.isFinite(spec.driftFactor) && spec.driftFactor > 0 && spec.driftFactor <= 1,
      `Vehicle ${vType} has invalid driftFactor=${spec.driftFactor}`,
    );
    assert.ok(
      Number.isFinite(spec.price) && spec.price >= 0,
      `Vehicle ${vType} has negative price=${spec.price}`,
    );
  }

  assert.equal(VEHICLE_SPECS.speedboat.isBoat, true, 'speedboat must have isBoat === true');
  assert.equal(VEHICLE_SPECS.speedboat.plateType, 'boat', 'speedboat must have plateType === "boat"');

  return `${expectedTypes.length} vehicle specs verified`;
});

const passed = results.filter((r) => r.passed).length;
const failed = results.length - passed;

console.log(`\nSummary: ${passed}/${results.length} checks passed${failed > 0 ? `, ${failed} failed` : ''}.`);

if (failed > 0) {
  process.exit(1);
}

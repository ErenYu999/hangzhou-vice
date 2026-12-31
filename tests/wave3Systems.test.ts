#!/usr/bin/env node
/**
 * Wave-3 Automated QA Test Suite for "杭城风云 VI：西湖霓虹" (Hangzhou Vice VI) v2.0.
 *
 * Validates:
 *   1. SPEED_TRAPS & SideActivityManager (bounds, dry land/bridge, road alignment, KM/H targets, rewards, trigger/cooldown logic)
 *   2. PhotoModeController, PHOTO_FILTERS, PHOTO_FILTER_LABELS, PHOTO_FILTER_CSS (bilingual parity, orbit/FOV clamps, filter cycling)
 *   3. CameraRig & CAMERA_MODE_LABELS (dynamically imported when CameraRig.ts is present)
 *   4. Portraits & getCharacterPortraitSvg (dynamically imported when Portraits.ts is present — validates SVG markup for every main character)
 *   5. HangzhouCityDetails road intersection coordinates & WATER_LEVEL hydrographic consistency
 *   6. CheatsAndExtras dynamic integration sanity checks
 *
 * Runs natively on Node 22+ with TypeScript type-stripping (zero external test runner):
 *   node tests/wave3Systems.test.ts
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Register a minimal ESM resolve hook so extensionless relative TS imports inside src/
// (e.g. `../world/hangzhouData`, `./Vehicle`) resolve cleanly under Node 22.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !path.extname(specifier) &&
      context.parentURL
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidateTs = path.resolve(parentDir, `${specifier}.ts`);
      if (fs.existsSync(candidateTs)) {
        return {
          url: pathToFileURL(candidateTs).href,
          shortCircuit: true,
        };
      }
    }
    return nextResolve(specifier, context);
  },
});

import * as THREE from 'three';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(THIS_DIR, '..');

// Dynamic imports of core & Wave-3 modules
const {
  ROADS,
  WATER_LEVEL,
  WORLD_HALF_SIZE,
  getTerrainHeightAt,
  isOnBrokenBridge,
  isOnQiantangBridge,
  isOnSuCauseway,
  isQiantangRiverBasin,
  isWaterAt,
  isWestLakeBasin,
} = await import('../src/world/hangzhouData.ts');

const { SPEED_TRAPS, SideActivityManager } = await import(
  '../src/gameplay/SideActivities.ts'
);

const {
  PHOTO_FILTERS,
  PHOTO_FILTER_CSS,
  PHOTO_FILTER_LABELS,
  PhotoModeController,
} = await import('../src/gameplay/PhotoMode.ts');

const { CheatCodeDetector, DriftComboTracker } = await import(
  '../src/gameplay/CheatsAndExtras.ts'
);

const { STORY_MISSIONS } = await import('../src/gameplay/Missions.ts');

interface TestResult {
  name: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function runTest(name: string, fn: () => string | void): void {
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

async function runAsyncTest(name: string, fn: () => Promise<string | void>): Promise<void> {
  try {
    const info = await fn();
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

/**
 * Resolves the first existing module path from a list of repo-relative candidates
 * and dynamically imports it, returning null if none exist on disk yet.
 */
async function tryImportOptionalModule(
  relativeCandidates: string[],
): Promise<{ path: string; mod: Record<string, unknown> } | null> {
  for (const relPath of relativeCandidates) {
    const absPath = path.join(ROOT_DIR, relPath);
    if (fs.existsSync(absPath)) {
      const mod = (await import(pathToFileURL(absPath).href)) as Record<string, unknown>;
      return { path: relPath, mod };
    }
  }
  return null;
}

/**
 * Computes all orthogonal intersections between North-South and East-West segments in ROADS.
 */
function computeRoadIntersections(): Array<{
  x: number;
  z: number;
  nsRoad: string;
  ewRoad: string;
}> {
  const nsRoads = ROADS.filter((r) => Math.abs(r.x1 - r.x2) < 1);
  const ewRoads = ROADS.filter((r) => Math.abs(r.z1 - r.z2) < 1);
  const intersections: Array<{ x: number; z: number; nsRoad: string; ewRoad: string }> = [];
  const seen = new Set<string>();

  for (const ns of nsRoads) {
    const minZ = Math.min(ns.z1, ns.z2);
    const maxZ = Math.max(ns.z1, ns.z2);
    for (const ew of ewRoads) {
      const minX = Math.min(ew.x1, ew.x2);
      const maxX = Math.max(ew.x1, ew.x2);
      if (ns.x1 >= minX - 1 && ns.x1 <= maxX + 1 && ew.z1 >= minZ - 1 && ew.z1 <= maxZ + 1) {
        const key = `${Math.round(ns.x1)},${Math.round(ew.z1)}`;
        if (!seen.has(key)) {
          seen.add(key);
          intersections.push({
            x: ns.x1,
            z: ew.z1,
            nsRoad: ns.name,
            ewRoad: ew.name,
          });
        }
      }
    }
  }
  return intersections;
}

console.log('=== Hangzhou Vice VI v2.0 — Wave-3 Systems Automated QA Suite ===\n');

// ============================================================================
// 1. SPEED_TRAPS & SideActivityManager
// ============================================================================
runTest('SPEED_TRAPS: 5 traps within bounds, dry land/bridge, unique IDs, realistic KM/H & rewards', () => {
  assert.equal(SPEED_TRAPS.length, 5, `Expected 5 Hangzhou speed traps, found ${SPEED_TRAPS.length}`);

  const ids = new Set<string>();
  let bridgeTraps = 0;

  for (const trap of SPEED_TRAPS) {
    assert.ok(trap.id.trim().length > 0, 'Speed trap ID must be non-empty');
    assert.ok(!ids.has(trap.id), `Duplicate speed trap ID: "${trap.id}"`);
    ids.add(trap.id);

    assert.ok(trap.nameZh.trim().length > 0, `Speed trap "${trap.id}" missing nameZh`);
    assert.ok(trap.nameEn.trim().length > 0, `Speed trap "${trap.id}" missing nameEn`);
    assert.ok(Number.isFinite(trap.rotationY), `Speed trap "${trap.id}" has non-finite rotationY`);

    // Bounds & dry surface check (ground or bridge deck)
    assert.ok(
      isWithinWorldBounds(trap.x, trap.z),
      `Speed trap "${trap.id}" (${trap.x}, ${trap.z}) outside ±${WORLD_HALF_SIZE}m world bounds`,
    );
    assert.equal(
      isWaterAt(trap.x, trap.z),
      false,
      `Speed trap "${trap.id}" (${trap.x}, ${trap.z}) must be on dry land or a bridge deck`,
    );

    const terrainY = getTerrainHeightAt(trap.x, trap.z);
    assert.ok(
      Number.isFinite(terrainY) && terrainY >= 0 && terrainY > WATER_LEVEL,
      `Speed trap "${trap.id}" terrain height (${terrainY}) must be finite and above WATER_LEVEL (${WATER_LEVEL})`,
    );

    // Must lie cleanly on a matching arterial road or bridge in ROADS
    const isNS = Math.abs(Math.cos(trap.rotationY)) > 0.5;
    const matchedRoad = ROADS.find((road) => {
      const roadNS = Math.abs(road.x1 - road.x2) < 1;
      if (roadNS !== isNS) return false;
      if (roadNS) {
        return (
          Math.abs(trap.x - road.x1) <= 2 &&
          trap.z >= Math.min(road.z1, road.z2) &&
          trap.z <= Math.max(road.z1, road.z2)
        );
      }
      return (
        Math.abs(trap.z - road.z1) <= 2 &&
        trap.x >= Math.min(road.x1, road.x2) &&
        trap.x <= Math.max(road.x1, road.x2)
      );
    });
    assert.ok(
      matchedRoad,
      `Speed trap "${trap.id}" at (${trap.x}, ${trap.z}) does not align with any road/bridge in ROADS`,
    );
    if (matchedRoad.isBridge) bridgeTraps++;

    // Realistic target KM/H & cash reward bounds
    assert.ok(
      Number.isFinite(trap.targetKmh) && trap.targetKmh >= 80 && trap.targetKmh <= 220,
      `Speed trap "${trap.id}" targetKmh=${trap.targetKmh} outside realistic [80, 220] km/h range`,
    );
    assert.ok(
      Number.isFinite(trap.rewardCash) && trap.rewardCash >= 500 && trap.rewardCash <= 10000,
      `Speed trap "${trap.id}" rewardCash=${trap.rewardCash} outside realistic [¥500, ¥10,000] range`,
    );
  }

  assert.ok(bridgeTraps >= 1, 'Expected at least 1 speed trap on a bridge (e.g. Qiantang Bridge)');
  return `5/5 speed traps validated (${bridgeTraps} on bridge, targets ${Math.min(...SPEED_TRAPS.map((t) => t.targetKmh))}-${Math.max(...SPEED_TRAPS.map((t) => t.targetKmh))} km/h)`;
});

runTest('SideActivityManager: triggers, cooldowns, boat filtering, and record reward tiers', () => {
  const scene = new THREE.Scene();
  const manager = new SideActivityManager(scene);
  const trap = SPEED_TRAPS[0];

  assert.equal(manager.getTotalPassed(), 0, 'Initial passed trap count should be 0');

  // Boats should never trigger roadside speed traps
  const boatHit = manager.update(0.016, 1.0, trap.x, trap.z, trap.targetKmh + 30, true, 0.5);
  assert.equal(boatHit, null, 'Boats must not trigger road speed traps');

  // Below minimum trigger speed (< 15 km/h) should not trigger
  const crawlHit = manager.update(0.016, 1.1, trap.x, trap.z, 10, false, 0.5);
  assert.equal(crawlHit, null, 'Speed below 15 km/h must not trigger speed trap');

  // Sub-target pass triggers hit with ¥0 reward & records best speed
  const slowSpeed = trap.targetKmh - 20;
  const subHit = manager.update(0.016, 1.2, trap.x, trap.z, slowSpeed, false, 0.5);
  assert.ok(subHit !== null, 'Expected sub-target pass to trigger speed trap readout');
  assert.equal(subHit.passedTarget, false);
  assert.equal(subHit.isNewRecord, true);
  assert.equal(subHit.rewardCash, 0);
  assert.equal(manager.bestSpeeds[trap.id], slowSpeed);
  assert.equal(manager.getTotalPassed(), 0);

  // Immediately re-crossing must be blocked by 12s cooldown
  const cooldownHit = manager.update(0.05, 1.3, trap.x, trap.z, trap.targetKmh + 40, false, 0.5);
  assert.equal(cooldownHit, null, 'Trap must remain on cooldown immediately after trigger');

  // Advance past 12s cooldown (dt clamped to 0.1s inside update -> 125 steps = 12.5s)
  for (let i = 0; i < 125; i++) {
    manager.update(0.1, 2.0 + i * 0.1, 0, 0, 0, false, 0.5);
  }

  // First passing run -> 100% rewardCash
  const firstPassSpeed = trap.targetKmh + 10;
  const firstPass = manager.update(0.016, 15.0, trap.x, trap.z, firstPassSpeed, false, 0.8);
  assert.ok(firstPass !== null, 'Expected speed trap to fire after cooldown');
  assert.equal(firstPass.passedTarget, true);
  assert.equal(firstPass.isNewRecord, true);
  assert.equal(firstPass.rewardCash, trap.rewardCash);
  assert.equal(manager.getTotalPassed(), 1);

  // Advance cooldown again & set a new faster record -> 50% rewardCash
  for (let i = 0; i < 125; i++) {
    manager.update(0.1, 16.0 + i * 0.1, 0, 0, 0, false, 0.8);
  }
  const recordPass = manager.update(0.016, 29.0, trap.x, trap.z, firstPassSpeed + 15, false, 0.8);
  assert.ok(recordPass !== null && recordPass.passedTarget && recordPass.isNewRecord);
  assert.equal(recordPass.rewardCash, Math.round(trap.rewardCash * 0.5));

  // Advance cooldown again & pass target without beating record -> 20% rewardCash
  for (let i = 0; i < 125; i++) {
    manager.update(0.1, 30.0 + i * 0.1, 0, 0, 0, false, 0.8);
  }
  const repeatPass = manager.update(0.016, 43.0, trap.x, trap.z, trap.targetKmh, false, 0.8);
  assert.ok(repeatPass !== null && repeatPass.passedTarget && !repeatPass.isNewRecord);
  assert.equal(repeatPass.rewardCash, Math.round(trap.rewardCash * 0.2));

  manager.dispose();
  assert.equal(scene.children.length, 0, 'dispose() must remove gantry root group from scene');
  return `100% / 50% / 20% reward tiers, 12s cooldown, boat guard, and dispose() verified`;
});

// ============================================================================
// 2. PhotoModeController & Filters
// ============================================================================
runTest('PhotoMode: PHOTO_FILTERS, PHOTO_FILTER_LABELS (zh/en), and PHOTO_FILTER_CSS parity', () => {
  assert.equal(PHOTO_FILTERS.length, 5, `Expected 5 photo filters, found ${PHOTO_FILTERS.length}`);

  const uniqueFilters = new Set(PHOTO_FILTERS);
  assert.equal(uniqueFilters.size, PHOTO_FILTERS.length, 'Duplicate entries in PHOTO_FILTERS');

  const labelKeys = Object.keys(PHOTO_FILTER_LABELS);
  const cssKeys = Object.keys(PHOTO_FILTER_CSS);
  assert.equal(labelKeys.length, PHOTO_FILTERS.length, 'PHOTO_FILTER_LABELS key count mismatch');
  assert.equal(cssKeys.length, PHOTO_FILTERS.length, 'PHOTO_FILTER_CSS key count mismatch');

  for (const filter of PHOTO_FILTERS) {
    const label = PHOTO_FILTER_LABELS[filter];
    assert.ok(label, `Missing PHOTO_FILTER_LABELS entry for "${filter}"`);
    assert.ok(label.zh.trim().length > 0, `PHOTO_FILTER_LABELS["${filter}"].zh must be non-empty`);
    assert.ok(label.en.trim().length > 0, `PHOTO_FILTER_LABELS["${filter}"].en must be non-empty`);

    const css = PHOTO_FILTER_CSS[filter];
    assert.equal(typeof css, 'string', `PHOTO_FILTER_CSS["${filter}"] must be a string`);
    assert.ok(css.trim().length > 0, `PHOTO_FILTER_CSS["${filter}"] must be non-empty`);
    if (filter === 'none') {
      assert.equal(css, 'none', '"none" filter CSS must equal "none"');
    } else {
      assert.ok(
        /\w+\([^)]+\)/.test(css),
        `PHOTO_FILTER_CSS["${filter}"] should contain valid CSS filter function(s): got "${css}"`,
      );
    }
  }

  return `${PHOTO_FILTERS.length} filters (${PHOTO_FILTERS.join(', ')}) verified with zh/en labels & CSS`;
});

runTest('PhotoModeController: enter/exit lifecycle, filter cycling, orbit/FOV clamps, camera math', () => {
  const mockCanvas = { style: { filter: 'brightness(1.01)' } } as unknown as HTMLCanvasElement;
  const controller = new PhotoModeController(mockCanvas);
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 950);

  assert.equal(controller.active, false);
  assert.equal(controller.filter, 'none');

  controller.enter(42, 1.5, -26, 0.5);
  assert.equal(controller.active, true);
  assert.equal(mockCanvas.style.filter, '', 'Entering with "none" filter clears canvas CSS filter');

  // Cycle through all filters and ensure full wrap-around
  const visited: string[] = [controller.filter];
  for (let i = 0; i < PHOTO_FILTERS.length; i++) {
    const next = controller.cycleFilter();
    visited.push(next);
    const expectedCss = PHOTO_FILTER_CSS[next];
    assert.equal(
      mockCanvas.style.filter,
      expectedCss === 'none' ? '' : expectedCss,
      `Canvas filter mismatch after cycling to "${next}"`,
    );
  }
  assert.equal(visited[visited.length - 1], 'none', 'Cycling through all filters should wrap to "none"');

  // FOV clamping [32, 95]
  assert.equal(controller.setFov(10), 32, 'FOV should clamp at minimum 32°');
  assert.equal(controller.setFov(140), 95, 'FOV should clamp at maximum 95°');
  assert.equal(controller.adjustFov(-15), 80, 'adjustFov(-15) from 95° should yield 80°');

  // Orbit pitch & distance clamping
  controller.adjustOrbit(100, -10000, -500);
  assert.ok(controller.orbitPitch >= -0.18 - 1e-9, `orbitPitch below min: ${controller.orbitPitch}`);
  assert.ok(controller.orbitDist >= 3.2 - 1e-9, `orbitDist below min: ${controller.orbitDist}`);

  controller.adjustOrbit(-100, 10000, 500);
  assert.ok(controller.orbitPitch <= 1.35 + 1e-9, `orbitPitch above max: ${controller.orbitPitch}`);
  assert.ok(controller.orbitDist <= 42 + 1e-9, `orbitDist above max: ${controller.orbitDist}`);

  // Update camera & verify finite position above ground floor (0.45m)
  controller.updateCamera(camera);
  assert.ok(Number.isFinite(camera.position.x) && Number.isFinite(camera.position.z));
  assert.ok(camera.position.y >= 0.45, `Camera Y (${camera.position.y}) must stay >= 0.45m`);
  assert.equal(camera.fov, 80);

  // Exit restores previous FOV & canvas filter cleanly
  controller.exit(camera);
  assert.equal(controller.active, false);
  assert.equal(controller.filter, 'none');
  assert.equal(camera.fov, 62, 'exit() must restore original camera FOV');
  assert.equal(mockCanvas.style.filter, 'brightness(1.01)', 'exit() must restore prior canvas filter');

  return 'enter/exit restoration, 5-filter cycle wrap, FOV [32..95], and orbit clamp verified';
});

// ============================================================================
// 3. CameraRig & CAMERA_MODE_LABELS (Dynamic Wave-3 Module)
// ============================================================================
await runAsyncTest('CameraRig: CAMERA_MODE_LABELS bilingual parity & mode cycling (dynamic)', async () => {
  const loaded = await tryImportOptionalModule([
    'src/engine/CameraRig.ts',
    'src/world/CameraRig.ts',
    'src/gameplay/CameraRig.ts',
    'src/camera/CameraRig.ts',
  ]);

  if (!loaded) {
    return 'CameraRig.ts not yet present on disk — dynamic hook ready for Wave-3 merge';
  }

  const labels = loaded.mod.CAMERA_MODE_LABELS as
    | Record<string, { zh: string; en: string }>
    | undefined;
  assert.ok(labels && typeof labels === 'object', `${loaded.path} must export CAMERA_MODE_LABELS`);

  const modes = Object.keys(labels);
  assert.ok(modes.length >= 2, `Expected >= 2 camera modes in CAMERA_MODE_LABELS, found ${modes.length}`);
  for (const mode of modes) {
    const entry = labels[mode];
    assert.ok(entry && typeof entry.zh === 'string' && entry.zh.trim().length > 0, `CAMERA_MODE_LABELS["${mode}"].zh empty`);
    assert.ok(entry && typeof entry.en === 'string' && entry.en.trim().length > 0, `CAMERA_MODE_LABELS["${mode}"].en empty`);
  }

  // If CameraRig class is exported, verify instantiation and full mode cycling
  const CameraRigCtor = loaded.mod.CameraRig as
    | (new (camera: THREE.PerspectiveCamera) => Record<string, unknown>)
    | undefined;
  if (typeof CameraRigCtor === 'function') {
    const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 950);
    const rig = new CameraRigCtor(cam);
    if (typeof rig.cycleMode === 'function') {
      const seen = new Set<string>();
      for (let i = 0; i < modes.length + 1; i++) {
        const modeVal = (rig.cycleMode as () => string)();
        if (typeof modeVal === 'string') {
          assert.ok(modeVal in labels, `CameraRig.cycleMode() returned unknown mode "${modeVal}"`);
          seen.add(modeVal);
        }
      }
      assert.equal(seen.size, modes.length, 'CameraRig.cycleMode() should visit every camera mode');
    }
  }

  return `${loaded.path} verified (${modes.length} bilingual modes: ${modes.join(', ')})`;
});

// ============================================================================
// 4. Portraits & getCharacterPortraitSvg (Dynamic Wave-3 Module)
// ============================================================================
await runAsyncTest('Portraits: getCharacterPortraitSvg returns valid <svg> markup for all main characters (dynamic)', async () => {
  const loaded = await tryImportOptionalModule([
    'src/ui/Portraits.ts',
    'src/gameplay/Portraits.ts',
    'src/world/Portraits.ts',
  ]);

  // Collect every main character from STORY_MISSIONS plus core cast aliases
  const storySpeakers = new Set<string>();
  for (const mission of STORY_MISSIONS) {
    storySpeakers.add(mission.speakerZh);
    storySpeakers.add(mission.speakerEn);
  }
  const canonicalCast = [
    '陈霄',
    'Chen Xiao',
    '老周',
    'Old Zhou',
    '阿琳',
    'A-Lin',
    '阿龙',
    'Ah Long',
    '沈老板',
    'Boss Shen',
    '林溪',
    'Lin Xi',
    '白船长',
    'Captain Bai',
    'K 哥',
    'King K',
    '杭城铁骑调度',
    'Patrol Dispatch',
    ...storySpeakers,
  ];

  if (!loaded) {
    assert.ok(storySpeakers.size >= 10, 'Expected bilingual speakers across all 6 story chapters');
    return `Portraits.ts not yet present on disk — ${storySpeakers.size} mission speaker cues ready for Wave-3 SVG validation`;
  }

  const getSvg = loaded.mod.getCharacterPortraitSvg as ((speaker: string) => string) | undefined;
  assert.equal(
    typeof getSvg,
    'function',
    `${loaded.path} must export function getCharacterPortraitSvg(speaker)`,
  );

  const distinctSvgs = new Set<string>();
  for (const name of canonicalCast) {
    const svg = getSvg(name);
    assert.equal(typeof svg, 'string', `Portrait for "${name}" must be a string`);
    assert.ok(svg.includes('<svg'), `Portrait for "${name}" must contain "<svg" opening tag`);
    assert.ok(svg.includes('</svg>'), `Portrait for "${name}" must contain "</svg>" closing tag`);
    assert.ok(!svg.includes('undefined'), `Portrait for "${name}" contains "undefined"`);
    assert.ok(!svg.includes('NaN'), `Portrait for "${name}" contains "NaN"`);
    assert.ok(svg.length > 80, `Portrait SVG for "${name}" appears too short (${svg.length} chars)`);
    distinctSvgs.add(svg);
  }

  assert.ok(
    distinctSvgs.size >= 4,
    `Expected >= 4 distinct character portrait SVGs across cast, found ${distinctSvgs.size}`,
  );

  // Fallback check for unknown NPC speaker
  const fallbackSvg = getSvg('Unknown Hangzhou Citizen');
  assert.ok(
    typeof fallbackSvg === 'string' && fallbackSvg.includes('<svg') && fallbackSvg.includes('</svg>'),
    'getCharacterPortraitSvg must return a valid fallback <svg> for unknown speakers',
  );

  return `${loaded.path} verified valid <svg> portraits (${distinctSvgs.size} unique artworks across ${canonicalCast.length} names + fallback)`;
});

// ============================================================================
// 5. HangzhouCityDetails Road Intersections & WATER_LEVEL Consistency
// ============================================================================
await runAsyncTest('HangzhouCityDetails: road intersection coordinates & WATER_LEVEL consistency', async () => {
  // 5a. Verify WATER_LEVEL and hydrographic invariants
  assert.ok(
    Number.isFinite(WATER_LEVEL) && WATER_LEVEL < 0 && WATER_LEVEL > -2.0,
    `WATER_LEVEL (${WATER_LEVEL}) must sit cleanly below road grade Y=0`,
  );

  // West Lake basin vs. dry crossings
  assert.equal(isWestLakeBasin(-155, 20), true, 'Three Pools (-155, 20) should be inside West Lake basin');
  assert.equal(isWaterAt(-155, 20), true, 'West Lake open basin (-155, 20) must be navigable water');
  assert.equal(isOnBrokenBridge(-58, -135), true, 'Broken Bridge center (-58, -135) must be on bridge');
  assert.equal(isWaterAt(-58, -135), false, 'Broken Bridge (-58, -135) must be dry');
  assert.equal(isOnSuCauseway(-245, 0), true, 'Su Causeway (-245, 0) must be on causeway');
  assert.equal(isWaterAt(-245, 0), false, 'Su Causeway (-245, 0) must be dry');

  // Qiantang River basin vs. twin bridges
  assert.equal(isQiantangRiverBasin(403, 0), true, 'Qiantang River channel (403, 0) should be inside river basin');
  assert.equal(isWaterAt(403, 0), true, 'Qiantang River open water (403, 0) must be navigable water');
  assert.equal(isOnQiantangBridge(403, 185), true, 'Qiantang Bridge (403, 185) must be on bridge');
  assert.equal(isOnQiantangBridge(403, -165), true, 'North Bridge (403, -165) must be on bridge');
  assert.equal(isWaterAt(403, 185), false, 'Qiantang Bridge deck must be dry');
  assert.equal(isWaterAt(403, -165), false, 'North Bridge deck must be dry');
  assert.ok(
    getTerrainHeightAt(403, 185) > WATER_LEVEL + 4.0,
    'Qiantang Bridge center arch must clear WATER_LEVEL by > 4m',
  );

  // 5b. Validate every orthogonal road intersection computed from ROADS
  const intersections = computeRoadIntersections();
  assert.ok(
    intersections.length >= 20,
    `Expected >= 20 Hangzhou arterial intersections, found ${intersections.length}`,
  );

  for (const pt of intersections) {
    assert.ok(
      isWithinWorldBounds(pt.x, pt.z),
      `Intersection (${pt.x}, ${pt.z}) [${pt.nsRoad} × ${pt.ewRoad}] out of world bounds`,
    );
    assert.equal(
      isWaterAt(pt.x, pt.z),
      false,
      `Intersection (${pt.x}, ${pt.z}) [${pt.nsRoad} × ${pt.ewRoad}] must not sit in open water`,
    );
    const h = getTerrainHeightAt(pt.x, pt.z);
    assert.ok(
      Number.isFinite(h) && h > WATER_LEVEL && h >= 0,
      `Intersection (${pt.x}, ${pt.z}) elevation (${h}) must be >= 0 and strictly above WATER_LEVEL (${WATER_LEVEL})`,
    );
  }

  // 5c. Dynamically inspect CityDetails / HangzhouCityDetails if present on disk
  const cityDetailsLoaded = await tryImportOptionalModule([
    'src/world/CityDetails.ts',
    'src/world/HangzhouCityDetails.ts',
  ]);

  if (cityDetailsLoaded) {
    const exportedIntersections =
      (cityDetailsLoaded.mod.ROAD_INTERSECTIONS as Array<{ x: number; z: number }> | undefined) ??
      (cityDetailsLoaded.mod.TRAFFIC_LIGHT_INTERSECTIONS as Array<{ x: number; z: number }> | undefined);

    if (Array.isArray(exportedIntersections)) {
      assert.ok(exportedIntersections.length > 0, `${cityDetailsLoaded.path} exported empty intersections`);
      for (const pt of exportedIntersections) {
        assert.ok(isWithinWorldBounds(pt.x, pt.z), `CityDetails intersection (${pt.x}, ${pt.z}) out of bounds`);
        assert.equal(isWaterAt(pt.x, pt.z), false, `CityDetails intersection (${pt.x}, ${pt.z}) sits in water`);
        assert.ok(
          getTerrainHeightAt(pt.x, pt.z) > WATER_LEVEL,
          `CityDetails intersection (${pt.x}, ${pt.z}) below WATER_LEVEL`,
        );
      }
    }

    const DetailsCtor =
      (cityDetailsLoaded.mod.HangzhouCityDetails as (new (scene: THREE.Scene) => { update?: (dt: number, elapsed: number, nf: number) => void; dispose?: () => void }) | undefined) ??
      (cityDetailsLoaded.mod.CityDetails as (new (scene: THREE.Scene) => { update?: (dt: number, elapsed: number, nf: number) => void; dispose?: () => void }) | undefined);

    if (typeof DetailsCtor === 'function') {
      const prevDoc = (globalThis as unknown as Record<string, unknown>).document;
      if (!prevDoc) {
        const noop = () => {};
        const mockGrad = { addColorStop: noop };
        const mockCtx = new Proxy(
          {
            measureText: () => ({ width: 80 }),
            createLinearGradient: () => mockGrad,
            createRadialGradient: () => mockGrad,
          } as Record<string, unknown>,
          {
            get(target, prop: string) {
              return prop in target ? target[prop] : noop;
            },
          },
        );
        (globalThis as unknown as Record<string, unknown>).document = {
          createElement: () => ({
            width: 256,
            height: 256,
            getContext: () => mockCtx,
          }),
        };
      }
      try {
        const testScene = new THREE.Scene();
        const details = new DetailsCtor(testScene);
        if (typeof details.update === 'function') {
          details.update(0.016, 1.0, 0.8);
        }
        if (typeof details.dispose === 'function') {
          details.dispose();
        }
      } finally {
        if (!prevDoc) {
          delete (globalThis as unknown as Record<string, unknown>).document;
        }
      }
    }

    return `${intersections.length} ROADS intersections + ${cityDetailsLoaded.path} & WATER_LEVEL (${WATER_LEVEL}m) verified`;
  }

  return `${intersections.length} Hangzhou arterial road intersections & WATER_LEVEL (${WATER_LEVEL}m) hydrography verified`;
});

// ============================================================================
// 6. CheatsAndExtras Dynamic Sanity Check
// ============================================================================
runTest('CheatsAndExtras: weather/utility cheat codes & DriftComboTracker payout boundaries', () => {
  const detector = new CheatCodeDetector();
  const feed = (s: string) => {
    let out = null;
    for (const ch of s) out = detector.feedKey(ch);
    return out;
  };

  assert.equal(feed('YANYU')?.effect, 'WEATHER_RAIN');
  assert.equal(feed('NIHONG')?.effect, 'WEATHER_NIGHT');
  assert.equal(feed('LUORI')?.effect, 'WEATHER_SUNSET');
  assert.equal(feed('NITRO')?.effect, 'FULL_NITRO');
  assert.equal(feed('LAOWEI')?.effect, 'REPAIR_ALL');

  // Short drift yielding < 150 pts should bank score but ¥0 cash
  const drift = new DriftComboTracker();
  drift.update(0.1, 2.0, 60, false); // 2 * 12 * 1 = 24 pts
  const lowBank = drift.update(2.0, 0, 60, false);
  assert.equal(lowBank.bankedScore, 24);
  assert.equal(lowBank.bankedCash, 0, 'Scores below 150 pts must award ¥0 cash');

  // Huge drift should cap payout strictly at ¥1,500
  for (let i = 0; i < 120; i++) {
    drift.update(0.1, 5.0, 120, false);
  }
  const maxBank = drift.update(2.0, 0, 60, false);
  assert.equal(maxBank.bankedCash, 1500, 'Drift combo payout must cap at ¥1,500');

  return '5 utility/weather cheats & drift payout bounds (¥0 floor, ¥1,500 cap) verified';
});

// ============================================================================
// Summary
// ============================================================================
const passed = results.filter((r) => r.passed).length;
const failed = results.length - passed;

console.log(
  `\nSummary: ${passed}/${results.length} Wave-3 tests passed${failed > 0 ? `, ${failed} failed` : ''}.`,
);

if (failed > 0) {
  process.exit(1);
}

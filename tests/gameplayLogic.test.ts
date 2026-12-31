#!/usr/bin/env node
/**
 * Automated QA test suite for gameplay logic, story missions, cheat codes,
 * drift combo mechanics, landmark discovery lore, and bilingual i18n parity
 * for "杭城风云 VI：西湖霓虹" (Hangzhou Vice VI).
 *
 * Runs natively on Node 22+ with TypeScript type-stripping (zero external test runner):
 *   node tests/gameplayLogic.test.ts
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Register a minimal ESM resolve hook so extensionless relative TS imports inside src/
// (e.g. `../world/hangzhouData`, `../entities/Vehicle`) resolve cleanly under Node 22.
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

import type { AchievementId, DistrictId, TimePreset } from '../src/types.ts';
import type { DictKey } from '../src/i18n.ts';
import type { CheatResult } from '../src/gameplay/CheatsAndExtras.ts';

const { STORY_MISSIONS } = await import('../src/gameplay/Missions.ts');
const { CheatCodeDetector, DriftComboTracker } = await import(
  '../src/gameplay/CheatsAndExtras.ts'
);
const {
  DiscoveryTracker,
  DISCOVERY_BONUS_CASH,
  DISCOVERY_RADIUS,
  LANDMARK_LORE,
} = await import('../src/world/HangzhouLore.ts');
const {
  getTerrainHeightAt,
  isWaterAt,
  LANDMARKS,
  VEHICLE_SPECS,
  WORLD_HALF_SIZE,
} = await import('../src/world/hangzhouData.ts');
const { ACHIEVEMENTS, DISTRICTS, RADIO_STATIONS, TIME_LABELS, t } =
  await import('../src/i18n.ts');

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(THIS_DIR, '..');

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

function isWithinWorldBounds(x: number, z: number): boolean {
  return (
    Number.isFinite(x) &&
    Number.isFinite(z) &&
    Math.abs(x) <= WORLD_HALF_SIZE &&
    Math.abs(z) <= WORLD_HALF_SIZE
  );
}

/**
 * Extracts top-level keys of `zh: { ... }` and `en: { ... }` from src/i18n.ts
 * so every single dictionary key is tested dynamically without drift.
 */
function extractDictKeysFromSource(source: string): { zhKeys: string[]; enKeys: string[] } {
  const dictMatch = source.match(/const\s+DICT\s*=\s*\{([\s\S]*?)\}\s*as\s+const;/);
  assert.ok(dictMatch, 'Could not locate `const DICT = { ... } as const;` in src/i18n.ts');
  const dictBody = dictMatch[1];

  const extractLangKeys = (lang: 'zh' | 'en'): string[] => {
    const langMatch = dictBody.match(
      new RegExp(`\\b${lang}\\s*:\\s*\\{([\\s\\S]*?)\\n\\s*\\},`),
    );
    assert.ok(langMatch, `Could not locate "${lang}: { ... }" block inside DICT`);
    const keys: string[] = [];
    const keyRegex = /^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*:/gm;
    let m: RegExpExecArray | null;
    while ((m = keyRegex.exec(langMatch[1])) !== null) {
      keys.push(m[1]);
    }
    return keys;
  };

  return {
    zhKeys: extractLangKeys('zh'),
    enKeys: extractLangKeys('en'),
  };
}

console.log('=== Hangzhou Vice VI — Gameplay Logic & Localization QA Suite ===\n');

// ============================================================================
// 1. STORY_MISSIONS Integrity
// ============================================================================
runTest('STORY_MISSIONS: 6 chapters, unique IDs, sequential chapters 1..6, bilingual copy', () => {
  assert.equal(STORY_MISSIONS.length, 6, `Expected 6 story missions, found ${STORY_MISSIONS.length}`);

  const ids = new Set<string>();
  STORY_MISSIONS.forEach((mission, idx) => {
    assert.ok(mission.id.trim().length > 0, `Mission index ${idx} has empty id`);
    assert.ok(!ids.has(mission.id), `Duplicate mission id: ${mission.id}`);
    ids.add(mission.id);

    assert.equal(
      mission.chapter,
      idx + 1,
      `Mission "${mission.id}" has chapter=${mission.chapter}, expected ${idx + 1}`,
    );

    for (const field of [
      'titleZh',
      'titleEn',
      'speakerZh',
      'speakerEn',
      'briefZh',
      'briefEn',
      'completeZh',
      'completeEn',
    ] as const) {
      assert.ok(
        mission[field].trim().length > 0,
        `Mission "${mission.id}" missing non-empty "${field}"`,
      );
    }

    assert.ok(
      Number.isFinite(mission.rewardCash) && mission.rewardCash > 0,
      `Mission "${mission.id}" must have positive rewardCash (got ${mission.rewardCash})`,
    );
    assert.ok(
      Number.isFinite(mission.rewardRep) && mission.rewardRep > 0,
      `Mission "${mission.id}" must have positive rewardRep (got ${mission.rewardRep})`,
    );
    if (mission.timeLimit !== undefined) {
      assert.ok(
        Number.isFinite(mission.timeLimit) && mission.timeLimit > 0,
        `Mission "${mission.id}" has invalid timeLimit=${mission.timeLimit}`,
      );
    }
  });

  return `${STORY_MISSIONS.length} chapters (1..6) verified with positive cash/rep rewards`;
});

runTest('STORY_MISSIONS: valid startPos, spawnVehicle, and dry/water checkpoint placement', () => {
  let totalCheckpoints = 0;
  let boatCheckpoints = 0;
  let dryCheckpoints = 0;

  for (const mission of STORY_MISSIONS) {
    // Validate startPos is inside world bounds & on dry land
    assert.ok(
      isWithinWorldBounds(mission.startPos.x, mission.startPos.z),
      `Mission "${mission.id}" startPos (${mission.startPos.x}, ${mission.startPos.z}) out of ±${WORLD_HALF_SIZE}m bounds`,
    );
    assert.equal(
      isWaterAt(mission.startPos.x, mission.startPos.z),
      false,
      `Mission "${mission.id}" startPos (${mission.startPos.x}, ${mission.startPos.z}) must be on dry land`,
    );
    const startH = getTerrainHeightAt(mission.startPos.x, mission.startPos.z);
    assert.ok(
      Number.isFinite(startH) && startH >= 0,
      `Mission "${mission.id}" startPos terrain height invalid: ${startH}`,
    );

    // Validate optional spawnVehicle placement matches boat vs land vehicle type
    if (mission.spawnVehicle) {
      const sv = mission.spawnVehicle;
      const spec = VEHICLE_SPECS[sv.type];
      assert.ok(spec, `Mission "${mission.id}" spawnVehicle has unknown type "${sv.type}"`);
      assert.ok(
        isWithinWorldBounds(sv.x, sv.z),
        `Mission "${mission.id}" spawnVehicle (${sv.x}, ${sv.z}) out of bounds`,
      );
      assert.ok(Number.isFinite(sv.yaw), `Mission "${mission.id}" spawnVehicle yaw is non-finite`);
      const svInWater = isWaterAt(sv.x, sv.z);
      if (spec.isBoat) {
        assert.equal(
          svInWater,
          true,
          `Mission "${mission.id}" boat spawnVehicle (${sv.x}, ${sv.z}) must be on water`,
        );
      } else {
        assert.equal(
          svInWater,
          false,
          `Mission "${mission.id}" land spawnVehicle (${sv.x}, ${sv.z}) must be on dry land`,
        );
      }
    }

    // Validate checkpoints
    assert.ok(
      Array.isArray(mission.checkpoints) && mission.checkpoints.length > 0,
      `Mission "${mission.id}" must have at least 1 checkpoint`,
    );

    mission.checkpoints.forEach((cp, cpIdx) => {
      totalCheckpoints++;
      assert.ok(
        isWithinWorldBounds(cp.x, cp.z),
        `Mission "${mission.id}" cp[${cpIdx}] (${cp.x}, ${cp.z}) out of bounds`,
      );
      assert.ok(
        Number.isFinite(cp.radius) && cp.radius > 0,
        `Mission "${mission.id}" cp[${cpIdx}] has invalid radius=${cp.radius}`,
      );
      assert.ok(
        cp.labelZh.trim().length > 0 && cp.labelEn.trim().length > 0,
        `Mission "${mission.id}" cp[${cpIdx}] missing bilingual labels`,
      );
      if (cp.hackDuration !== undefined) {
        assert.ok(
          Number.isFinite(cp.hackDuration) && cp.hackDuration > 0,
          `Mission "${mission.id}" cp[${cpIdx}] invalid hackDuration=${cp.hackDuration}`,
        );
      }

      const inWater = isWaterAt(cp.x, cp.z);
      if (cp.requireBoat) {
        boatCheckpoints++;
        assert.equal(
          inWater,
          true,
          `Mission "${mission.id}" cp[${cpIdx}] (${cp.x}, ${cp.z}) has requireBoat=true but isWaterAt()===false`,
        );
      } else {
        dryCheckpoints++;
        assert.equal(
          inWater,
          false,
          `Mission "${mission.id}" cp[${cpIdx}] (${cp.x}, ${cp.z}) is a dry checkpoint but isWaterAt()===true`,
        );
      }
    });
  }

  assert.ok(boatCheckpoints > 0, 'Expected at least 1 boat checkpoint across story missions');
  return `${totalCheckpoints} checkpoints verified (${dryCheckpoints} dry-land, ${boatCheckpoints} West Lake water)`;
});

runTest('STORY_MISSIONS: valid achievementOnComplete keys in ACHIEVEMENTS', () => {
  const validAchievementIds = new Set<string>(Object.keys(ACHIEVEMENTS));
  const linkedAchievements: string[] = [];

  for (const mission of STORY_MISSIONS) {
    if (mission.achievementOnComplete !== undefined) {
      assert.ok(
        validAchievementIds.has(mission.achievementOnComplete),
        `Mission "${mission.id}" references unknown achievementOnComplete "${mission.achievementOnComplete}"`,
      );
      linkedAchievements.push(`${mission.id}->${mission.achievementOnComplete}`);
    }
  }

  assert.ok(
    linkedAchievements.length >= 3,
    `Expected at least 3 story-linked achievements, found ${linkedAchievements.length}`,
  );
  return `${linkedAchievements.length} linked achievements valid (${linkedAchievements.join(', ')})`;
});

// ============================================================================
// 2. CheatCodeDetector
// ============================================================================
runTest('CheatCodeDetector: primary cheat codes trigger exact CheatResult & ignore non-alpha keys', () => {
  const detector = new CheatCodeDetector();

  const expectedCheats: Array<{ code: string; effect: CheatResult['effect'] }> = [
    { code: 'JINQIU', effect: 'CASH' },
    { code: 'XIHU', effect: 'CLEAR_WANTED' },
    { code: 'WEICHI', effect: 'SPAWN_GT' },
    { code: 'FENGYUN', effect: 'MAX_WANTED' },
    { code: 'LAOWEI', effect: 'REPAIR_ALL' },
    { code: 'NITRO', effect: 'FULL_NITRO' },
    { code: 'YANYU', effect: 'WEATHER_RAIN' },
    { code: 'NIHONG', effect: 'WEATHER_NIGHT' },
    { code: 'LUORI', effect: 'WEATHER_SUNSET' },
  ];

  const nonAlphaNoise = ['1', '0', ' ', '-', '!', 'Enter', 'Shift', 'ArrowUp', 'Escape', 'Tab'];

  const feedWord = (word: string, injectNoise = false): CheatResult | null => {
    let lastResult: CheatResult | null = null;
    for (let i = 0; i < word.length; i++) {
      if (injectNoise) {
        const noise = nonAlphaNoise[i % nonAlphaNoise.length];
        assert.equal(
          detector.feedKey(noise),
          null,
          `Non-alpha key "${noise}" must return null`,
        );
      }
      const res = detector.feedKey(word[i]);
      if (i < word.length - 1) {
        assert.equal(
          res,
          null,
          `Partial input "${word.slice(0, i + 1)}" should not trigger prematurely`,
        );
      }
      lastResult = res;
    }
    return lastResult;
  };

  // Verify uppercase with non-alpha noise interspersed
  for (const { code, effect } of expectedCheats) {
    const res = feedWord(code, true);
    assert.ok(res !== null, `Cheat code "${code}" failed to trigger`);
    assert.equal(res.code, code, `Expected code "${code}", got "${res.code}"`);
    assert.equal(res.effect, effect, `Expected effect "${effect}" for "${code}", got "${res.effect}"`);
    assert.ok(res.titleZh.trim().length > 0, `Cheat "${code}" missing titleZh`);
    assert.ok(res.titleEn.trim().length > 0, `Cheat "${code}" missing titleEn`);
  }

  // Verify lowercase input works identically
  const lowerRes = feedWord('jinqiu', false);
  assert.ok(lowerRes !== null && lowerRes.code === 'JINQIU' && lowerRes.effect === 'CASH');

  // Verify unrelated prefix letters followed by valid cheat still trigger cleanly
  detector.feedKey('A');
  detector.feedKey('B');
  detector.feedKey('C');
  const suffixRes = feedWord('XIHU', false);
  assert.ok(suffixRes !== null && suffixRes.code === 'XIHU' && suffixRes.effect === 'CLEAR_WANTED');

  // Verify buffer clears after trigger (re-sending final letter alone must not re-trigger)
  assert.equal(detector.feedKey('U'), null, 'Buffer should clear after successful cheat match');

  return `${expectedCheats.length} cheat codes + lowercase + non-alpha key filtering verified`;
});

// ============================================================================
// 3. DriftComboTracker
// ============================================================================
runTest('DriftComboTracker: builds multiplier up to 5x, banks after grace period, resets on crash', () => {
  const tracker = new DriftComboTracker();

  // Below speed threshold (<= 25 km/h) should not accumulate
  const slowTick = tracker.update(0.1, 2.0, 20, false);
  assert.equal(slowTick.bankedCash, 0);
  assert.equal(slowTick.bankedScore, 0);
  assert.equal(tracker.activeMeters, 0);
  assert.equal(tracker.activeScore, 0);
  assert.equal(tracker.multiplier, 1);

  // Continuous drifting builds multiplier 1x -> 2x -> 3x -> 4x -> 5x and caps at 5x
  const seenMultipliers = new Set<number>();
  for (let i = 0; i < 45; i++) {
    const out = tracker.update(0.1, 4.0, 85, false); // 45 * 4m = 180m (> 140m needed for 5x)
    assert.equal(out.bankedCash, 0, 'Should not bank cash while actively drifting');
    assert.equal(out.bankedScore, 0, 'Should not bank score while actively drifting');
    seenMultipliers.add(tracker.multiplier);
  }

  for (const expectedMult of [1, 2, 3, 4, 5]) {
    assert.ok(
      seenMultipliers.has(expectedMult),
      `Expected drift multiplier progression to hit ${expectedMult}x (seen: ${Array.from(seenMultipliers).join(', ')})`,
    );
  }
  assert.equal(tracker.multiplier, 5, 'Multiplier should reach 5x at >= 140m drift');

  // Extra drifting beyond 250m must stay capped at 5x
  for (let i = 0; i < 20; i++) {
    tracker.update(0.1, 5.0, 95, false);
  }
  assert.equal(tracker.multiplier, 5, 'Multiplier must stay capped at 5x');
  assert.ok(tracker.activeScore > 0, 'Active drift score should be positive');

  // Grace period (1.65s): stopping drift does not bank immediately
  const midGrace = tracker.update(1.0, 0, 60, false);
  assert.equal(midGrace.bankedCash, 0, 'Should not bank before grace period expires');
  assert.equal(midGrace.bankedScore, 0, 'Should not bank before grace period expires');
  assert.ok(tracker.activeScore > 0, 'Active score should persist during grace period');

  // Grace period expires -> banks cash & score, and resets cleanly
  const banked = tracker.update(0.7, 0, 60, false);
  assert.ok(banked.bankedScore > 0, `Expected bankedScore > 0, got ${banked.bankedScore}`);
  assert.ok(
    banked.bankedCash > 0 && banked.bankedCash <= 1500,
    `Expected 0 < bankedCash <= 1500, got ${banked.bankedCash}`,
  );
  assert.equal(tracker.activeMeters, 0, 'activeMeters should reset to 0 after banking');
  assert.equal(tracker.activeScore, 0, 'activeScore should reset to 0 after banking');
  assert.equal(tracker.multiplier, 1, 'multiplier should reset to 1 after banking');

  // Crash while combo is active -> cancels combo cleanly with 0 payout
  for (let i = 0; i < 15; i++) {
    tracker.update(0.1, 4.0, 80, false);
  }
  assert.ok(tracker.activeScore > 0 && tracker.activeMeters > 0, 'Pre-crash combo should be active');
  const crashed = tracker.update(0.1, 0, 0, true);
  assert.equal(crashed.bankedCash, 0, 'Crashing must award 0 cash');
  assert.equal(crashed.bankedScore, 0, 'Crashing must award 0 score');
  assert.equal(tracker.activeMeters, 0, 'activeMeters must reset to 0 on crash');
  assert.equal(tracker.activeScore, 0, 'activeScore must reset to 0 on crash');
  assert.equal(tracker.multiplier, 1, 'multiplier must reset to 1 on crash');

  return `1x..5x progression, grace-period bank (score=${banked.bankedScore}, ¥${banked.bankedCash}), and crash reset verified`;
});

// ============================================================================
// 4. DiscoveryTracker & LANDMARK_LORE Coverage
// ============================================================================
runTest('DiscoveryTracker: 100% LANDMARK_LORE coverage, discovers all 10 landmarks once for ¥500 each', () => {
  assert.equal(LANDMARKS.length, 10, `Expected 10 Hangzhou landmarks, found ${LANDMARKS.length}`);
  assert.equal(DISCOVERY_BONUS_CASH, 500, `Expected DISCOVERY_BONUS_CASH=500, got ${DISCOVERY_BONUS_CASH}`);

  // 100% bidirectional parity between LANDMARKS and LANDMARK_LORE
  const landmarkIds = new Set(LANDMARKS.map((lm) => lm.id));
  const loreIds = new Set(Object.keys(LANDMARK_LORE));
  assert.equal(
    loreIds.size,
    landmarkIds.size,
    `LANDMARK_LORE count (${loreIds.size}) must match LANDMARKS count (${landmarkIds.size})`,
  );

  for (const lm of LANDMARKS) {
    const lore = LANDMARK_LORE[lm.id];
    assert.ok(lore, `Missing LANDMARK_LORE entry for landmark "${lm.id}"`);
    assert.equal(lore.landmarkId, lm.id, `Lore landmarkId mismatch for "${lm.id}"`);
    for (const field of ['titleZh', 'titleEn', 'factZh', 'factEn', 'slangZh', 'slangEn'] as const) {
      assert.ok(
        lore[field].trim().length > 0,
        `LANDMARK_LORE["${lm.id}"].${field} must be non-empty`,
      );
    }
  }

  let callbackCalls = 0;
  let totalCashEarned = 0;
  const tracker = new DiscoveryTracker(undefined, (ev) => {
    callbackCalls++;
    totalCashEarned += ev.bonusCash;
  });

  assert.equal(tracker.getDiscoveredCount(), 0);
  assert.equal(tracker.getTotalCount(), 10);
  assert.equal(tracker.getProgressRatio(), 0);

  // Far away from any landmark -> no discovery
  assert.equal(tracker.update(490, -490), null, 'Should not discover anything far from landmarks');

  // Visit each landmark within radius (offset slightly inside DISCOVERY_RADIUS)
  LANDMARKS.forEach((lm, idx) => {
    const offsetX = lm.x + Math.min(10, DISCOVERY_RADIUS * 0.25);
    const offsetZ = lm.z - Math.min(10, DISCOVERY_RADIUS * 0.25);

    const event = tracker.update(offsetX, offsetZ);
    assert.ok(event !== null, `Expected to discover landmark "${lm.id}" within ${DISCOVERY_RADIUS}m radius`);
    assert.equal(event.landmark.id, lm.id, `Discovered wrong landmark: expected "${lm.id}", got "${event.landmark.id}"`);
    assert.equal(event.bonusCash, 500, `Landmark "${lm.id}" should award ¥500`);
    assert.equal(event.discoveredCount, idx + 1);
    assert.equal(event.totalCount, 10);
    assert.ok(event.bannerZh.includes(event.lore.titleZh), `bannerZh missing lore title for "${lm.id}"`);
    assert.ok(event.bannerEn.includes(event.lore.titleEn), `bannerEn missing lore title for "${lm.id}"`);
    assert.equal(tracker.isDiscovered(lm.id), true);

    // Re-visiting the exact same landmark MUST NOT double-award
    const duplicate = tracker.update(lm.x, lm.z);
    assert.equal(
      duplicate,
      null,
      `Re-entering landmark "${lm.id}" must never double-award discovery bonus`,
    );
  });

  assert.equal(tracker.getDiscoveredCount(), 10);
  assert.equal(tracker.getProgressRatio(), 1);
  assert.equal(callbackCalls, 10, `Expected exactly 10 callback invocations, got ${callbackCalls}`);
  assert.equal(totalCashEarned, 5000, `Expected ¥5,000 total discovery cash, got ¥${totalCashEarned}`);

  // All codex entries should now be discovered and carry valid lore
  const codex = tracker.getCodexEntries();
  assert.equal(codex.length, 10);
  assert.ok(
    codex.every((entry) => entry.discovered && Boolean(entry.lore)),
    'Every codex entry must be discovered with valid lore',
  );

  // Verify load() ignores unknown IDs and reset() clears state cleanly
  tracker.load(['broken_bridge', 'leifeng_pagoda', 'nonexistent_place']);
  assert.equal(tracker.getDiscoveredCount(), 2, 'load() should only accept valid landmark IDs');
  tracker.reset();
  assert.equal(tracker.getDiscoveredCount(), 0, 'reset() should clear all discovered landmarks');

  return `10/10 landmarks & lore verified, ¥${totalCashEarned} awarded once per landmark, zero double-awards`;
});

// ============================================================================
// 5. i18n Bilingual Parity
// ============================================================================
runTest('i18n: DICT zh/en key parity and t("zh", k) / t("en", k) non-empty for every key', () => {
  const i18nSource = fs.readFileSync(path.join(ROOT_DIR, 'src/i18n.ts'), 'utf-8');
  const { zhKeys, enKeys } = extractDictKeysFromSource(i18nSource);

  assert.ok(zhKeys.length >= 40, `Expected >= 40 i18n keys, found ${zhKeys.length}`);

  const zhSet = new Set(zhKeys);
  const enSet = new Set(enKeys);
  assert.equal(zhSet.size, zhKeys.length, 'Duplicate keys detected in DICT.zh');
  assert.equal(enSet.size, enKeys.length, 'Duplicate keys detected in DICT.en');

  const missingInEn = zhKeys.filter((k) => !enSet.has(k));
  const missingInZh = enKeys.filter((k) => !zhSet.has(k));
  assert.deepEqual(missingInEn, [], `Keys present in DICT.zh but missing in DICT.en: ${missingInEn.join(', ')}`);
  assert.deepEqual(missingInZh, [], `Keys present in DICT.en but missing in DICT.zh: ${missingInZh.join(', ')}`);

  for (const key of zhKeys) {
    const zhVal = t('zh', key as DictKey);
    const enVal = t('en', key as DictKey);
    assert.equal(typeof zhVal, 'string', `t('zh', '${key}') is not a string`);
    assert.equal(typeof enVal, 'string', `t('en', '${key}') is not a string`);
    assert.ok(zhVal.trim().length > 0, `t('zh', '${key}') is empty`);
    assert.ok(enVal.trim().length > 0, `t('en', '${key}') is empty`);
  }

  return `${zhKeys.length} dictionary keys verified with 100% zh/en parity`;
});

runTest('i18n: DISTRICTS, TIME_LABELS, RADIO_STATIONS, and ACHIEVEMENTS bilingual completeness', () => {
  const expectedDistricts: DistrictId[] = [
    'westlake',
    'hubin',
    'hefang',
    'qianjiang',
    'binjiang',
    'qiantang',
  ];
  assert.equal(Object.keys(DISTRICTS).length, expectedDistricts.length);
  for (const d of expectedDistricts) {
    const entry = DISTRICTS[d];
    assert.ok(entry, `Missing DISTRICTS entry "${d}"`);
    assert.ok(entry.zh.trim().length > 0, `DISTRICTS.${d}.zh empty`);
    assert.ok(entry.en.trim().length > 0, `DISTRICTS.${d}.en empty`);
    assert.ok(entry.subZh.trim().length > 0, `DISTRICTS.${d}.subZh empty`);
    assert.ok(entry.subEn.trim().length > 0, `DISTRICTS.${d}.subEn empty`);
  }

  const expectedTimes: TimePreset[] = ['sunset', 'night', 'rain', 'dawn'];
  assert.equal(Object.keys(TIME_LABELS).length, expectedTimes.length);
  for (const tp of expectedTimes) {
    const entry = TIME_LABELS[tp];
    assert.ok(entry, `Missing TIME_LABELS entry "${tp}"`);
    assert.ok(entry.zh.trim().length > 0, `TIME_LABELS.${tp}.zh empty`);
    assert.ok(entry.en.trim().length > 0, `TIME_LABELS.${tp}.en empty`);
  }

  assert.ok(RADIO_STATIONS.length >= 4, `Expected >= 4 radio stations, found ${RADIO_STATIONS.length}`);
  const stationIds = new Set<number>();
  for (const st of RADIO_STATIONS) {
    assert.ok(!stationIds.has(st.id), `Duplicate radio station id: ${st.id}`);
    stationIds.add(st.id);
    assert.ok(st.freq.trim().length > 0, `Radio station ${st.id} missing freq`);
    assert.ok(st.zh.trim().length > 0, `Radio station ${st.id} missing zh`);
    assert.ok(st.en.trim().length > 0, `Radio station ${st.id} missing en`);
  }

  const expectedAchievements: AchievementId[] = [
    'FIRST_WHEELS',
    'WEST_LAKE_DRIFT',
    'LAKE_CAPTAIN',
    'STUNT_ACE',
    'ESCAPE_ARTIST',
    'GOLDEN_GLOBE_HEIST',
    'STREET_KING',
    'JADE_HUNTER',
    'TAXI_HUSTLER',
    'KING_OF_HANGZHOU',
  ];
  assert.equal(Object.keys(ACHIEVEMENTS).length, expectedAchievements.length);
  for (const id of expectedAchievements) {
    const ach = ACHIEVEMENTS[id];
    assert.ok(ach, `Missing ACHIEVEMENTS entry "${id}"`);
    assert.ok(ach.titleZh.trim().length > 0, `ACHIEVEMENTS.${id}.titleZh empty`);
    assert.ok(ach.titleEn.trim().length > 0, `ACHIEVEMENTS.${id}.titleEn empty`);
    assert.ok(ach.descZh.trim().length > 0, `ACHIEVEMENTS.${id}.descZh empty`);
    assert.ok(ach.descEn.trim().length > 0, `ACHIEVEMENTS.${id}.descEn empty`);
    assert.ok(ach.icon.trim().length > 0, `ACHIEVEMENTS.${id}.icon empty`);
  }

  return `${expectedDistricts.length} districts, ${expectedTimes.length} weather presets, ${RADIO_STATIONS.length} radio stations, ${expectedAchievements.length} achievements verified`;
});

// ============================================================================
// Summary
// ============================================================================
const passed = results.filter((r) => r.passed).length;
const failed = results.length - passed;

console.log(
  `\nSummary: ${passed}/${results.length} tests passed${failed > 0 ? `, ${failed} failed` : ''}.`,
);

if (failed > 0) {
  process.exit(1);
}

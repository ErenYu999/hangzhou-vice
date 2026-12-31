#!/usr/bin/env node
/**
 * Steam & Electron Release Package Completeness Verifier for
 * "杭城风云 VI：西湖霓虹" (Hangzhou Vice VI).
 *
 * Runs natively on Node 22+ with TypeScript type-stripping (zero external deps):
 *   node scripts/verify-steam-package.ts
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACHIEVEMENTS } from '../src/i18n.ts';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(THIS_DIR, '..');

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

function readExistingFile(relPath: string): string {
  const fullPath = path.join(ROOT_DIR, relPath);
  assert.ok(fs.existsSync(fullPath), `Required file missing: ${relPath}`);
  const stat = fs.statSync(fullPath);
  assert.ok(stat.isFile() && stat.size > 0, `File is empty or not a regular file: ${relPath}`);
  return fs.readFileSync(fullPath, 'utf-8');
}

function assertBalancedVdfBraces(content: string, relPath: string): void {
  // Strip line comments (// ...) before counting braces
  const stripped = content.replace(/\/\/.*$/gm, '');
  let depth = 0;
  let openCount = 0;
  for (const ch of stripped) {
    if (ch === '{') {
      depth++;
      openCount++;
    } else if (ch === '}') {
      depth--;
      assert.ok(depth >= 0, `${relPath}: unmatched closing brace '}'`);
    }
  }
  assert.ok(openCount > 0, `${relPath}: expected at least one VDF block '{ ... }'`);
  assert.equal(depth, 0, `${relPath}: unbalanced braces (depth=${depth})`);
}

console.log('=== Hangzhou Vice VI — Steam & Electron Release Package Verification ===\n');

// 1. Electron main, preload, and electron-builder.json
runCheck('Electron wrapper (electron/main.cjs, electron/preload.cjs, electron-builder.json)', () => {
  const mainCjs = readExistingFile('electron/main.cjs');
  assert.ok(
    mainCjs.includes('BrowserWindow') && mainCjs.includes('preload.cjs'),
    'electron/main.cjs must configure BrowserWindow and preload.cjs',
  );
  assert.ok(
    mainCjs.includes("loadFile(path.join(__dirname, '..', 'dist', 'index.html'))"),
    'electron/main.cjs must load dist/index.html for packaged builds',
  );
  assert.ok(
    mainCjs.includes('in-process-gpu') && mainCjs.includes('steamworks.js'),
    'electron/main.cjs must include Steam Overlay GPU flags and steamworks.js integration',
  );

  const preloadCjs = readExistingFile('electron/preload.cjs');
  assert.ok(
    preloadCjs.includes("exposeInMainWorld('steamAPI'"),
    'electron/preload.cjs must expose window.steamAPI via contextBridge',
  );
  for (const method of ['getInfo', 'unlockAchievement', 'setRichPresence', 'cloudWrite', 'cloudRead']) {
    assert.ok(
      preloadCjs.includes(method),
      `electron/preload.cjs missing steamAPI.${method}`,
    );
  }

  const builderRaw = readExistingFile('electron-builder.json');
  const builder = JSON.parse(builderRaw) as {
    appId?: string;
    productName?: string;
    files?: string[];
    win?: Record<string, unknown>;
    linux?: Record<string, unknown>;
  };
  assert.ok(typeof builder.appId === 'string' && builder.appId.length > 0, 'electron-builder.json missing appId');
  assert.ok(
    typeof builder.productName === 'string' && builder.productName.length > 0,
    'electron-builder.json missing productName',
  );
  assert.ok(Array.isArray(builder.files), 'electron-builder.json missing files array');
  assert.ok(builder.files.includes('dist/**/*'), 'electron-builder.json files must include "dist/**/*"');
  assert.ok(builder.files.includes('electron/**/*'), 'electron-builder.json files must include "electron/**/*"');
  assert.ok(Boolean(builder.win), 'electron-builder.json missing win target config');
  assert.ok(Boolean(builder.linux), 'electron-builder.json missing linux target config');

  return `main.cjs, preload.cjs, and electron-builder.json (${builder.appId}) valid`;
});

// 2. SteamPipe VDF build scripts & release guide
runCheck('SteamPipe VDFs & Release Guide (app_build, depot_win, depot_linux, STEAM_RELEASE_GUIDE)', () => {
  const appBuild = readExistingFile('steam/app_build.vdf');
  assertBalancedVdfBraces(appBuild, 'steam/app_build.vdf');
  assert.ok(/"appbuild"/i.test(appBuild), 'steam/app_build.vdf missing "appbuild" root');
  assert.ok(/"appid"\s+"\d+"/i.test(appBuild), 'steam/app_build.vdf missing numeric "appid"');
  assert.ok(
    appBuild.includes('depot_build_win.vdf'),
    'steam/app_build.vdf must reference depot_build_win.vdf',
  );
  assert.ok(
    appBuild.includes('depot_build_linux.vdf'),
    'steam/app_build.vdf must reference depot_build_linux.vdf',
  );

  const depotWin = readExistingFile('steam/depot_build_win.vdf');
  assertBalancedVdfBraces(depotWin, 'steam/depot_build_win.vdf');
  assert.ok(/"DepotBuildConfig"/i.test(depotWin), 'steam/depot_build_win.vdf missing "DepotBuildConfig"');
  assert.ok(/"DepotID"\s+"\d+"/i.test(depotWin), 'steam/depot_build_win.vdf missing numeric "DepotID"');
  assert.ok(/"FileMapping"/i.test(depotWin), 'steam/depot_build_win.vdf missing "FileMapping"');
  assert.ok(
    depotWin.includes('steam_appid.txt'),
    'steam/depot_build_win.vdf must exclude steam_appid.txt',
  );

  const depotLinux = readExistingFile('steam/depot_build_linux.vdf');
  assertBalancedVdfBraces(depotLinux, 'steam/depot_build_linux.vdf');
  assert.ok(/"DepotBuildConfig"/i.test(depotLinux), 'steam/depot_build_linux.vdf missing "DepotBuildConfig"');
  assert.ok(/"DepotID"\s+"\d+"/i.test(depotLinux), 'steam/depot_build_linux.vdf missing numeric "DepotID"');
  assert.ok(/"FileMapping"/i.test(depotLinux), 'steam/depot_build_linux.vdf missing "FileMapping"');
  assert.ok(
    depotLinux.includes('steam_appid.txt'),
    'steam/depot_build_linux.vdf must exclude steam_appid.txt',
  );

  const guide = readExistingFile('steam/STEAM_RELEASE_GUIDE.md');
  assert.ok(guide.length >= 2000, `steam/STEAM_RELEASE_GUIDE.md unexpectedly short (${guide.length} chars)`);
  for (const keyword of ['Steamworks', 'SteamPipe', 'Steam Cloud', 'achievements_schema.json']) {
    assert.ok(
      guide.includes(keyword),
      `steam/STEAM_RELEASE_GUIDE.md should document "${keyword}"`,
    );
  }

  return `3 VDF manifests balanced & linked, release guide ${(guide.length / 1024).toFixed(1)}KB`;
});

// 3. Steam Achievements Schema parity with src/i18n.ts ACHIEVEMENTS
runCheck('steam/achievements_schema.json (valid JSON matching all 10 AchievementIds in ACHIEVEMENTS)', () => {
  interface SchemaAchievement {
    apiName: string;
    setBy: string;
    hidden: boolean;
    displayName?: { schinese?: string; english?: string };
    description?: { schinese?: string; english?: string };
  }
  interface AchievementsSchema {
    appId?: number;
    gameName?: string;
    schemaVersion?: number;
    achievements?: SchemaAchievement[];
  }

  const raw = readExistingFile('steam/achievements_schema.json');
  const schema = JSON.parse(raw) as AchievementsSchema;

  assert.ok(typeof schema.appId === 'number' && schema.appId > 0, 'achievements_schema.json missing positive appId');
  assert.ok(Array.isArray(schema.achievements), 'achievements_schema.json missing achievements array');

  const expectedIds = Object.keys(ACHIEVEMENTS);
  assert.equal(expectedIds.length, 10, `Expected 10 ACHIEVEMENTS in src/i18n.ts, found ${expectedIds.length}`);
  assert.equal(
    schema.achievements.length,
    expectedIds.length,
    `Expected ${expectedIds.length} achievements in schema, found ${schema.achievements.length}`,
  );

  const seenIds = new Set<string>();
  for (const entry of schema.achievements) {
    assert.ok(typeof entry.apiName === 'string' && entry.apiName.length > 0, 'Schema achievement missing apiName');
    assert.ok(!seenIds.has(entry.apiName), `Duplicate apiName in achievements_schema.json: ${entry.apiName}`);
    seenIds.add(entry.apiName);

    const gameDef = ACHIEVEMENTS[entry.apiName as keyof typeof ACHIEVEMENTS];
    assert.ok(
      gameDef,
      `Schema achievement "${entry.apiName}" does not exist in src/i18n.ts ACHIEVEMENTS`,
    );

    assert.equal(
      entry.displayName?.schinese,
      gameDef.titleZh,
      `Chinese title mismatch for "${entry.apiName}"`,
    );
    assert.equal(
      entry.displayName?.english,
      gameDef.titleEn,
      `English title mismatch for "${entry.apiName}"`,
    );
    assert.equal(
      entry.description?.schinese,
      gameDef.descZh,
      `Chinese description mismatch for "${entry.apiName}"`,
    );
    assert.equal(
      entry.description?.english,
      gameDef.descEn,
      `English description mismatch for "${entry.apiName}"`,
    );
  }

  for (const id of expectedIds) {
    assert.ok(seenIds.has(id), `Achievement "${id}" from src/i18n.ts missing in steam/achievements_schema.json`);
  }

  return `10/10 AchievementIds & bilingual strings match ACHIEVEMENTS exactly`;
});

// 4. Steam Store capsule JPEG binaries
runCheck('Steam Store capsule JPEGs in steam/assets/ (valid FF D8 FF header, > 50KB each)', () => {
  const requiredCapsules = [
    'steam/assets/header_capsule.jpg',
    'steam/assets/library_hero.jpg',
    'steam/assets/vertical_capsule.jpg',
  ];
  const minBytes = 50 * 1024;
  const sizes: string[] = [];

  for (const relPath of requiredCapsules) {
    const fullPath = path.join(ROOT_DIR, relPath);
    assert.ok(fs.existsSync(fullPath), `Missing Steam capsule image: ${relPath}`);
    const buf = fs.readFileSync(fullPath);

    assert.ok(
      buf.length > minBytes,
      `${relPath} is too small (${buf.length} bytes, expected > ${minBytes} bytes)`,
    );
    assert.ok(
      buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
      `${relPath} does not start with valid JPEG magic bytes FF D8 FF (got ${buf.subarray(0, 3).toString('hex')})`,
    );
    assert.ok(
      buf[buf.length - 2] === 0xff && buf[buf.length - 1] === 0xd9,
      `${relPath} missing JPEG EOI marker FF D9`,
    );

    sizes.push(`${path.basename(relPath)} (${Math.round(buf.length / 1024)}KB)`);
  }

  return sizes.join(', ');
});

// 5. Production dist/index.html bundle & Electron-safe relative ./assets/ paths
runCheck('Production bundle dist/index.html (exists, uses relative ./assets/ paths for Electron file://)', () => {
  const html = readExistingFile('dist/index.html');

  // Ensure no broken root-absolute /assets/ references (fatal under Electron file://)
  const absoluteAssetRefs = html.match(/(?:src|href)=["']\/assets\/[^"']+["']/g) ?? [];
  assert.equal(
    absoluteAssetRefs.length,
    0,
    `dist/index.html contains root-absolute /assets/ paths that break Electron file:// loading: ${absoluteAssetRefs.join(', ')}`,
  );

  // Must reference relative ./assets/ JS module and CSS stylesheet
  const jsMatches = [...html.matchAll(/<script[^>]+src=["'](\.\/assets\/[^"']+\.js)["']/g)];
  const cssMatches = [...html.matchAll(/<link[^>]+href=["'](\.\/assets\/[^"']+\.css)["']/g)];
  assert.ok(jsMatches.length > 0, 'dist/index.html missing relative ./assets/*.js script reference');
  assert.ok(cssMatches.length > 0, 'dist/index.html missing relative ./assets/*.css stylesheet reference');

  // Verify every referenced ./assets/* file actually exists inside dist/
  const allRelAssets = [
    ...new Set(
      [...html.matchAll(/(?:src|href)=["'](\.\/assets\/[^"']+)["']/g)].map((m) => m[1]),
    ),
  ];
  assert.ok(allRelAssets.length >= 2, 'Expected at least JS and CSS relative ./assets/ entries');

  for (const relAsset of allRelAssets) {
    const assetPath = path.resolve(ROOT_DIR, 'dist', relAsset);
    assert.ok(
      fs.existsSync(assetPath) && fs.statSync(assetPath).size > 0,
      `Referenced asset "${relAsset}" in dist/index.html is missing or empty at ${assetPath}`,
    );
  }

  return `${allRelAssets.length} relative ./assets/ references verified on disk (${allRelAssets.join(', ')})`;
});

// Summary
const passed = results.filter((r) => r.passed).length;
const failed = results.length - passed;

console.log(
  `\nSummary: ${passed}/${results.length} checks passed${failed > 0 ? `, ${failed} failed` : ''}.`,
);

if (failed > 0) {
  process.exit(1);
}

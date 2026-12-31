import * as THREE from 'three';
import {
  COLLECTIBLES,
  GARAGES,
  ROADS,
  STUNT_RAMPS,
  isQiantangRiverBasin,
  isWaterAt,
  isWestLakeBasin,
} from './hangzhouData';

export type TrafficLightState = 'green' | 'yellow' | 'red';

const FONT_STACK_CN =
  '"PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", "Hiragino Sans GB", "Heiti SC", sans-serif';

const TRAFFIC_CYCLE_SECONDS = 18.0;
const DRONE_COUNT = 180;
const DRONE_CENTER_X = 405;
const DRONE_CENTER_Y = 85;
const DRONE_CENTER_Z = 10;

interface IntersectionDef {
  x: number;
  z: number;
  nsHalfW: number;
  ewHalfW: number;
  nsZh: string;
  nsEn: string;
  ewZh: string;
  ewEn: string;
  /** Place EW gantry on NE corner instead of NW (e.g. near West Lake shore). */
  ewUseEastSide?: boolean;
}

interface BillboardDef {
  id: string;
  titleZh: string;
  subtitle: string;
  tag: string;
  theme: 'asian_games' | 'weichi_ev' | 'longjing' | 'radio_fm' | 'hubin_in77' | 'cloud_ai';
  x: number;
  /** Base Y where structural legs rest (0 = street ground, >0 = rooftop). */
  baseY: number;
  /** Screen vertical center Y. */
  screenY: number;
  z: number;
  width: number;
  height: number;
  rotY: number;
  accentHex: string;
  secondaryHex: string;
  curvedCorner?: boolean;
}

interface AnimatedBillboard {
  screenMat: THREE.MeshStandardMaterial;
  shimmerTex: THREE.CanvasTexture;
  shimmerMat: THREE.MeshBasicMaterial;
  frameNeonMat: THREE.MeshStandardMaterial;
  phaseOffset: number;
  scrollSpeed: number;
}

interface DroneTarget {
  positions: Float32Array;
  colors: Float32Array;
}

function makeCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create 2D canvas context in HangzhouCityDetails');
  }
  return { canvas, ctx };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function finalizeCanvasTexture(
  canvas: HTMLCanvasElement,
  repeatS = false,
  repeatT = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeatS ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatT ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Checks whether a sidewalk prop center (x, z) with footprint padding is cleanly
 * clear of all road surfaces, water bodies, stunt ramps, garages, and collectibles.
 */
function isSafeSidewalkSpot(x: number, z: number, pad = 1.2): boolean {
  if (isWaterAt(x, z) || isWestLakeBasin(x, z) || isQiantangRiverBasin(x, z)) {
    return false;
  }

  for (let i = 0; i < ROADS.length; i++) {
    const r = ROADS[i];
    const minX = Math.min(r.x1, r.x2) - r.width * 0.5 - pad;
    const maxX = Math.max(r.x1, r.x2) + r.width * 0.5 + pad;
    const minZ = Math.min(r.z1, r.z2) - r.width * 0.5 - pad;
    const maxZ = Math.max(r.z1, r.z2) + r.width * 0.5 + pad;
    if (x > minX && x < maxX && z > minZ && z < maxZ) {
      return false;
    }
  }

  for (let i = 0; i < STUNT_RAMPS.length; i++) {
    const ramp = STUNT_RAMPS[i];
    const safeR = Math.max(ramp.length, ramp.width) * 0.65 + 4;
    if (Math.abs(x - ramp.x) < safeR && Math.abs(z - ramp.z) < safeR) {
      return false;
    }
  }

  for (let i = 0; i < GARAGES.length; i++) {
    const g = GARAGES[i];
    if (Math.hypot(x - g.x, z - g.z) < g.radius + 6) {
      return false;
    }
  }

  // Keep Hefang Garage southern driveway corridor clear (x ∈ [106, 146], z ∈ [176, 232])
  if (x > 106 && x < 146 && z > 176 && z < 231) {
    return false;
  }

  for (let i = 0; i < COLLECTIBLES.length; i++) {
    const c = COLLECTIBLES[i];
    if (Math.hypot(x - c.x, z - c.z) < 6.5) {
      return false;
    }
  }

  return true;
}

/**
 * Generates an authentic Hangzhou municipal green-and-white street sign plaque texture
 * (绿底白字杭州路牌) with compass header, bold Chinese name, and English/Pinyin subtitle.
 */
function createHangzhouStreetSignTexture(
  nameZh: string,
  nameEn: string,
  axis: 'ns' | 'ew',
): THREE.CanvasTexture {
  const w = 512;
  const h = 160;
  const { canvas, ctx } = makeCanvas(w, h);

  // Outer brushed aluminum housing border
  ctx.fillStyle = '#dce4ec';
  ctx.fillRect(0, 0, w, h);

  // Crisp Hangzhou emerald-green municipal road plate background
  drawRoundedRect(ctx, 6, 6, w - 12, h - 12, 10);
  const bgGrad = ctx.createLinearGradient(0, 6, 0, h - 6);
  bgGrad.addColorStop(0, '#007a49');
  bgGrad.addColorStop(1, '#005936');
  ctx.fillStyle = bgGrad;
  ctx.fill();

  // Inner white municipal frame line
  drawRoundedRect(ctx, 13, 13, w - 26, h - 26, 7);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Top white orientation header bar (authentic Hangzhou sign layout)
  ctx.fillStyle = '#f5f9fc';
  ctx.fillRect(15, 15, w - 30, 32);

  ctx.fillStyle = '#005e39';
  ctx.font = `800 20px ${FONT_STACK_CN}`;
  ctx.textBaseline = 'middle';
  if (axis === 'ns') {
    ctx.textAlign = 'left';
    ctx.fillText('← 北 N', 28, 32);
    ctx.textAlign = 'center';
    ctx.fillText('杭 州 市 政 · HANGZHOU', w * 0.5, 32);
    ctx.textAlign = 'right';
    ctx.fillText('S 南 →', w - 28, 32);
  } else {
    ctx.textAlign = 'left';
    ctx.fillText('← 西 W', 28, 32);
    ctx.textAlign = 'center';
    ctx.fillText('杭 州 市 政 · HANGZHOU', w * 0.5, 32);
    ctx.textAlign = 'right';
    ctx.fillText('E 东 →', w - 28, 32);
  }

  // Bold white Chinese road name
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  let zhSize = 54;
  while (zhSize > 28) {
    ctx.font = `900 ${zhSize}px ${FONT_STACK_CN}`;
    if (ctx.measureText(nameZh).width <= w - 64) break;
    zhSize -= 2;
  }
  ctx.font = `900 ${zhSize}px ${FONT_STACK_CN}`;
  ctx.fillText(nameZh, w * 0.5, 86);

  // Crisp English / Pinyin line
  ctx.font = `800 24px ${FONT_STACK_CN}`;
  ctx.fillStyle = '#e8fff3';
  ctx.fillText(nameEn.toUpperCase(), w * 0.5, 130);

  return finalizeCanvasTexture(canvas, false, false);
}

/**
 * Generates high-contrast procedural Canvas2D LED billboard artwork for Hangzhou's
 * 6 signature giant neon / naked-eye 3D screens.
 */
function createBillboardTexture(def: BillboardDef): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);

  // Deep obsidian-navy LED panel base
  const bg = ctx.createLinearGradient(0, 0, w, h);
  switch (def.theme) {
    case 'asian_games':
      bg.addColorStop(0, '#071430');
      bg.addColorStop(0.5, '#190f3d');
      bg.addColorStop(1, '#08253d');
      break;
    case 'weichi_ev':
      bg.addColorStop(0, '#050c18');
      bg.addColorStop(0.55, '#092438');
      bg.addColorStop(1, '#04121f');
      break;
    case 'longjing':
      bg.addColorStop(0, '#071f17');
      bg.addColorStop(0.5, '#0e3628');
      bg.addColorStop(1, '#061a14');
      break;
    case 'radio_fm':
      bg.addColorStop(0, '#1e082b');
      bg.addColorStop(0.5, '#3b0c3d');
      bg.addColorStop(1, '#120b2e');
      break;
    case 'hubin_in77':
      bg.addColorStop(0, '#160928');
      bg.addColorStop(0.5, '#0b1e3d');
      bg.addColorStop(1, '#290d33');
      break;
    case 'cloud_ai':
      bg.addColorStop(0, '#061326');
      bg.addColorStop(0.5, '#082942');
      bg.addColorStop(1, '#07142b');
      break;
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle LED dot-pitch grid feel
  ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
  for (let y = 0; y < h; y += 8) {
    ctx.fillRect(0, y, w, 2);
  }

  // Bespoke theme graphic illustrations
  ctx.save();
  if (def.theme === 'asian_games') {
    // Glowing neon Big Lotus petal silhouette + Qianjiang skyline waves
    const rad = ctx.createRadialGradient(w * 0.5, h * 0.56, 20, w * 0.5, h * 0.56, 340);
    rad.addColorStop(0, 'rgba(0, 245, 255, 0.34)');
    rad.addColorStop(0.55, 'rgba(255, 64, 160, 0.22)');
    rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = def.accentHex;
    ctx.lineWidth = 4;
    for (let i = -4; i <= 4; i++) {
      ctx.beginPath();
      ctx.ellipse(w * 0.5 + i * 52, h * 0.66, 95, 195, i * 0.14, Math.PI, Math.PI * 2);
      ctx.globalAlpha = 0.26;
      ctx.stroke();
    }
    // Neon river light waves
    ctx.globalAlpha = 0.65;
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = k % 2 === 0 ? def.accentHex : def.secondaryHex;
      ctx.lineWidth = 5;
      ctx.beginPath();
      for (let x = 40; x <= w - 40; x += 24) {
        const wy = h - 78 + k * 18 + Math.sin(x * 0.02 + k * 1.4) * 14;
        if (x === 40) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
  } else if (def.theme === 'weichi_ev') {
    // High-speed electric speedlines & futuristic GT-X car silhouette arc
    for (let i = 0; i < 16; i++) {
      const ly = 56 + i * 28;
      ctx.strokeStyle = i % 3 === 0 ? def.secondaryHex : def.accentHex;
      ctx.globalAlpha = 0.18 + (i % 4) * 0.07;
      ctx.lineWidth = 2 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(0, ly);
      ctx.lineTo(w, ly - 35);
      ctx.stroke();
    }
    // Sleek cyber supercar roofline & twin neon tail-light blade
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = def.accentHex;
    ctx.lineWidth = 7;
    ctx.shadowColor = def.accentHex;
    ctx.shadowBlur = 22;
    ctx.beginPath();
    ctx.moveTo(150, h - 98);
    ctx.quadraticCurveTo(320, h - 185, 530, h - 190);
    ctx.quadraticCurveTo(720, h - 192, 875, h - 102);
    ctx.stroke();

    ctx.strokeStyle = '#ff385c';
    ctx.shadowColor = '#ff385c';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(220, h - 86);
    ctx.lineTo(800, h - 86);
    ctx.stroke();
  } else if (def.theme === 'longjing') {
    // Misty golden sun behind West Lake hills + jade tea leaves + red seal stamp
    const sun = ctx.createRadialGradient(w * 0.78, h * 0.34, 15, w * 0.78, h * 0.34, 165);
    sun.addColorStop(0, 'rgba(255, 224, 128, 0.75)');
    sun.addColorStop(0.5, 'rgba(245, 185, 66, 0.25)');
    sun.addColorStop(1, 'rgba(245, 185, 66, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);

    // Layered Jiangnan tea terraces
    ctx.fillStyle = 'rgba(42, 168, 118, 0.26)';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.quadraticCurveTo(w * 0.28, h - 170, w * 0.56, h - 95);
    ctx.quadraticCurveTo(w * 0.82, h - 35, w, h - 140);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // Traditional Chinese vermilion seal stamp (印章: 龙井)
    drawRoundedRect(ctx, w - 134, 54, 76, 76, 8);
    ctx.fillStyle = '#c92a2a';
    ctx.fill();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#fff5db';
    ctx.font = `900 32px ${FONT_STACK_CN}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('明前', w - 96, 93);
  } else if (def.theme === 'radio_fm') {
    // Synthwave retro sun + glowing audio equalizer spectrum bars
    const sun = ctx.createLinearGradient(0, 75, 0, 310);
    sun.addColorStop(0, '#ffde59');
    sun.addColorStop(0.5, '#ff5e7e');
    sun.addColorStop(1, '#c42bff');
    ctx.fillStyle = sun;
    ctx.globalAlpha = 0.42;
    ctx.beginPath();
    ctx.arc(w * 0.5, 220, 148, 0, Math.PI * 2);
    ctx.fill();

    // Equalizer bars across bottom
    ctx.globalAlpha = 0.72;
    const barCount = 34;
    const barW = (w - 120) / barCount;
    for (let i = 0; i < barCount; i++) {
      const mag = 36 + Math.abs(Math.sin(i * 0.55) * 90 + Math.cos(i * 1.3) * 45);
      const bx = 60 + i * barW;
      const barGrad = ctx.createLinearGradient(0, h - 36 - mag, 0, h - 36);
      barGrad.addColorStop(0, def.accentHex);
      barGrad.addColorStop(1, def.secondaryHex);
      ctx.fillStyle = barGrad;
      ctx.fillRect(bx + 3, h - 36 - mag, barW - 6, mag);
    }
  } else if (def.theme === 'hubin_in77') {
    // Naked-eye 3D perspective neon prism grid & fashion diamond beams
    ctx.strokeStyle = def.accentHex;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.3;
    for (let i = 0; i < 6; i++) {
      const pad = 28 + i * 24;
      drawRoundedRect(ctx, pad, pad * 0.55, w - pad * 2, h - pad * 1.1, 18);
      ctx.stroke();
    }
    const prism = ctx.createLinearGradient(80, 0, w - 80, h);
    prism.addColorStop(0, 'rgba(255, 62, 165, 0.28)');
    prism.addColorStop(0.5, 'rgba(0, 245, 212, 0.16)');
    prism.addColorStop(1, 'rgba(255, 196, 61, 0.28)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = prism;
    ctx.fillRect(0, 0, w, h);
  } else {
    // Cloud Valley AI: holographic neural circuit rings & matrix nodes
    ctx.strokeStyle = def.accentHex;
    ctx.lineWidth = 3;
    for (let r = 70; r <= 230; r += 40) {
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      ctx.arc(w * 0.8, h * 0.5, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.42;
    for (let i = 0; i < 12; i++) {
      const y = 60 + i * 34;
      ctx.strokeStyle = i % 2 === 0 ? def.accentHex : def.secondaryHex;
      ctx.beginPath();
      ctx.moveTo(44, y);
      ctx.lineTo(220 + (i % 4) * 55, y);
      ctx.lineTo(260 + (i % 4) * 55, y + 18);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Outer glowing neon LED frame with naked-eye 3D double rim
  ctx.save();
  drawRoundedRect(ctx, 18, 18, w - 36, h - 36, 22);
  ctx.strokeStyle = def.accentHex;
  ctx.lineWidth = 8;
  ctx.shadowColor = def.accentHex;
  ctx.shadowBlur = 24;
  ctx.stroke();

  drawRoundedRect(ctx, 30, 30, w - 60, h - 60, 16);
  ctx.strokeStyle = def.secondaryHex;
  ctx.lineWidth = 3;
  ctx.shadowColor = def.secondaryHex;
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.restore();

  // Top-left live tag badge ("裸眼3D · LIVE" / district badge)
  ctx.save();
  drawRoundedRect(ctx, 56, 52, 270, 44, 22);
  ctx.fillStyle = def.secondaryHex;
  ctx.fill();
  ctx.fillStyle = '#070b14';
  ctx.font = `900 22px ${FONT_STACK_CN}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(def.tag, 56 + 135, 75);
  ctx.restore();

  // Hero Chinese headline (auto-fitted for ultra-crisp legibility from distance)
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let titleSize = 86;
  while (titleSize > 44) {
    ctx.font = `900 ${titleSize}px ${FONT_STACK_CN}`;
    if (ctx.measureText(def.titleZh).width <= w - 120) break;
    titleSize -= 2;
  }
  ctx.font = `900 ${titleSize}px ${FONT_STACK_CN}`;
  ctx.shadowColor = def.accentHex;
  ctx.shadowBlur = 30;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(def.titleZh, w * 0.5, h * 0.48);

  // Subtle colored edge stroke for high daytime & nighttime pop
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = def.accentHex;
  ctx.strokeText(def.titleZh, w * 0.5, h * 0.48);
  ctx.restore();

  // Bilingual glowing subtitle bar
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 32px ${FONT_STACK_CN}`;
  ctx.shadowColor = def.secondaryHex;
  ctx.shadowBlur = 16;
  ctx.fillStyle = def.accentHex;
  ctx.fillText(def.subtitle, w * 0.5, h * 0.72);
  ctx.restore();

  return finalizeCanvasTexture(canvas, false, false);
}

/**
 * Generates a tileable diagonal holographic scan-shimmer texture that sweeps horizontally
 * across each giant LED billboard to create an unmistakable live animated screen feel.
 */
function createScanShimmerTexture(accentHex: string): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  // Sweeping luminous band
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.36, 'rgba(255,255,255,0)');
  grad.addColorStop(0.47, accentHex);
  grad.addColorStop(0.5, '#ffffff');
  grad.addColorStop(0.53, accentHex);
  grad.addColorStop(0.64, 'rgba(255,255,255,0)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0)');

  ctx.save();
  ctx.globalAlpha = 0.38;
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // Fine CRT/LED scanlines
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  for (let y = 0; y < h; y += 6) {
    ctx.fillRect(0, y, w, 1.5);
  }

  return finalizeCanvasTexture(canvas, true, false);
}

/**
 * Generates a soft glowing radial sprite texture for the EV supercharger ground pads.
 */
function createEvPadTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);

  ctx.fillStyle = '#0e1b1d';
  ctx.fillRect(0, 0, w, h);

  // Crisp emerald-cyan EV charging bay border
  ctx.strokeStyle = '#00f0b5';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  // Inner charging lightning icon
  ctx.fillStyle = '#00f0b5';
  ctx.beginPath();
  ctx.moveTo(w * 0.54, 120);
  ctx.lineTo(w * 0.32, 245);
  ctx.lineTo(w * 0.5, 245);
  ctx.lineTo(w * 0.44, 345);
  ctx.lineTo(w * 0.68, 215);
  ctx.lineTo(w * 0.5, 215);
  ctx.closePath();
  ctx.fill();

  ctx.font = `900 38px ${FONT_STACK_CN}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('浙A 超充', w * 0.5, 420);

  return finalizeCanvasTexture(canvas, false, false);
}

/**
 * Builds the 3 drone swarm formations (180 drones each) in local space relative to
 * (DRONE_CENTER_X, DRONE_CENTER_Y, DRONE_CENTER_Z):
 *   0: Glowing Hangzhou Lotus (莲花)
 *   1: Iconic "HZ VI" Aerial Sky Emblem (facing West -X toward Qianjiang CBD)
 *   2: Spinning Galaxy Spiral Wave
 */
function buildDroneFormations(): [DroneTarget, DroneTarget, DroneTarget] {
  const lotusPos = new Float32Array(DRONE_COUNT * 3);
  const lotusCol = new Float32Array(DRONE_COUNT * 3);

  const emblemPos = new Float32Array(DRONE_COUNT * 3);
  const emblemCol = new Float32Array(DRONE_COUNT * 3);

  const galaxyPos = new Float32Array(DRONE_COUNT * 3);
  const galaxyCol = new Float32Array(DRONE_COUNT * 3);

  const tmpColor = new THREE.Color();

  // ------------------------------------------------------------------
  // Formation 0: Glowing 3D Hangzhou Lotus (莲花) — 180 drones
  // ------------------------------------------------------------------
  let idx = 0;
  const pushLotus = (x: number, y: number, z: number, hex: number): void => {
    if (idx >= DRONE_COUNT) return;
    const o = idx * 3;
    lotusPos[o] = x;
    lotusPos[o + 1] = y;
    lotusPos[o + 2] = z;
    tmpColor.setHex(hex);
    lotusCol[o] = tmpColor.r;
    lotusCol[o + 1] = tmpColor.g;
    lotusCol[o + 2] = tmpColor.b;
    idx++;
  };

  // Golden glowing stamen core (18 drones)
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const r = i < 6 ? 2.2 : 5.2;
    const y = i < 6 ? -2.0 : -3.5 + (i % 2) * 1.4;
    pushLotus(Math.cos(a) * r, y, Math.sin(a) * r, i < 6 ? 0xfff08a : 0xffbe3b);
  }

  // 3 concentric sculpted 3D lotus petal layers (6 inner, 8 middle, 10 outer = 24 petals * 6 pts = 144 drones)
  const petalLayers: Array<{
    petals: number;
    baseR: number;
    tipR: number;
    height: number;
    spread: number;
    baseHex: number;
    tipHex: number;
  }> = [
    { petals: 6, baseR: 5.5, tipR: 13.5, height: 14.0, spread: 0.24, baseHex: 0xff85c0, tipHex: 0xffe0f0 },
    { petals: 8, baseR: 7.5, tipR: 22.5, height: 11.5, spread: 0.21, baseHex: 0xff3d9a, tipHex: 0xff9ad0 },
    { petals: 10, baseR: 9.5, tipR: 31.0, height: 6.0, spread: 0.17, baseHex: 0xc22bff, tipHex: 0x26ffe6 },
  ];

  for (let li = 0; li < petalLayers.length; li++) {
    const layer = petalLayers[li];
    const phase = li * 0.35;
    for (let p = 0; p < layer.petals; p++) {
      const centerAngle = (p / layer.petals) * Math.PI * 2 + phase;
      // 6 drones outline each cupped lotus petal (left edge, right edge, ridge, tip)
      const petalSamples: Array<[number, number]> = [
        [0.25, -0.75],
        [0.25, 0.75],
        [0.62, -0.95],
        [0.62, 0.95],
        [0.72, 0.0],
        [1.0, 0.0],
      ];
      for (const [u, side] of petalSamples) {
        const radius = THREE.MathUtils.lerp(layer.baseR, layer.tipR, u);
        const angle = centerAngle + side * layer.spread * Math.sin(u * Math.PI);
        // Cupped upward curve
        const y = -8.0 + Math.sin(u * Math.PI * 0.85) * layer.height + u * 4.2;
        const c = u > 0.75 ? layer.tipHex : layer.baseHex;
        pushLotus(Math.cos(angle) * radius, y, Math.sin(angle) * radius, c);
      }
    }
  }

  // Remaining 18 drones form a shimmering jade water-lily halo ring beneath the lotus
  const remLotus = DRONE_COUNT - idx;
  for (let i = 0; i < remLotus; i++) {
    const a = (i / remLotus) * Math.PI * 2;
    const r = 34.5;
    pushLotus(Math.cos(a) * r, -11.5 + Math.sin(a * 4) * 1.2, Math.sin(a) * r, 0x1ee3cf);
  }

  // ------------------------------------------------------------------
  // Formation 1: Iconic "HZ VI" Aerial Sky Emblem — 180 drones
  // Laid out along Z (left=-Z, right=+Z when viewing East from Qianjiang CBD)
  // ------------------------------------------------------------------
  let eIdx = 0;
  const pushEmblem = (x: number, y: number, z: number, hex: number): void => {
    if (eIdx >= DRONE_COUNT) return;
    const o = eIdx * 3;
    emblemPos[o] = x;
    emblemPos[o + 1] = y;
    emblemPos[o + 2] = z;
    tmpColor.setHex(hex);
    emblemCol[o] = tmpColor.r;
    emblemCol[o + 1] = tmpColor.g;
    emblemCol[o + 2] = tmpColor.b;
    eIdx++;
  };

  const addStroke = (
    z0: number,
    y0: number,
    z1: number,
    y1: number,
    steps: number,
    hex: number,
    xDepth = 0,
  ): void => {
    for (let s = 0; s < steps; s++) {
      const t = steps === 1 ? 0.5 : s / (steps - 1);
      const zz = THREE.MathUtils.lerp(z0, z1, t);
      const yy = THREE.MathUtils.lerp(y0, y1, t);
      // Slight gentle bow in X for rich 3D depth
      const xx = xDepth + Math.cos(zz * 0.032) * 3.0;
      pushEmblem(xx, yy, zz, hex);
    }
  };

  // Letter 'H' (z ∈ [-42, -26], y ∈ [-12, +12]) -> 32 drones
  addStroke(-42, -12, -42, 12, 12, 0x00f5ff);
  addStroke(-26, -12, -26, 12, 12, 0x00f5ff);
  addStroke(-40, 0, -28, 0, 8, 0x45fff4);

  // Letter 'Z' (z ∈ [-19, -3], y ∈ [-12, +12]) -> 34 drones
  addStroke(-19, 12, -3, 12, 11, 0x00e5ff);
  addStroke(-3, 10, -19, -10, 12, 0x7df9ff);
  addStroke(-19, -12, -3, -12, 11, 0x00e5ff);

  // Center neon diamond separator between HZ and VI (z ≈ +4) -> 8 drones
  addStroke(4, 4.5, 7.5, 0, 2, 0xffd166, -1.5);
  addStroke(7.5, 0, 4, -4.5, 2, 0xffd166, -1.5);
  addStroke(4, -4.5, 0.5, 0, 2, 0xffd166, -1.5);
  addStroke(0.5, 0, 4, 4.5, 2, 0xffd166, -1.5);

  // Roman 'V' (z ∈ [+12, +30], y ∈ [-12, +12]) -> 28 drones
  addStroke(12, 12, 21, -12, 14, 0xff3b9a);
  addStroke(21, -12, 30, 12, 14, 0xff3b9a);

  // Roman 'I' with serifs (z ∈ [+36, +44], y ∈ [-12, +12]) -> 24 drones
  addStroke(40, -12, 40, 12, 12, 0xff6b4a);
  addStroke(36, 12, 44, 12, 6, 0xff9f43);
  addStroke(36, -12, 44, -12, 6, 0xff9f43);

  // Framing Vice-style cyber sky arcs above & below "HZ VI" -> remaining 54 drones
  const remEmblem = DRONE_COUNT - eIdx;
  const topArcCount = Math.floor(remEmblem / 2);
  const botArcCount = remEmblem - topArcCount;
  for (let i = 0; i < topArcCount; i++) {
    const t = i / Math.max(1, topArcCount - 1);
    const zz = THREE.MathUtils.lerp(-48, 48, t);
    const yy = 16.5 + Math.sin(t * Math.PI) * 5.0;
    const xx = Math.cos(zz * 0.032) * 3.0 - 2.0;
    pushEmblem(xx, yy, zz, i % 2 === 0 ? 0xffd166 : 0x00f5ff);
  }
  for (let i = 0; i < botArcCount; i++) {
    const t = i / Math.max(1, botArcCount - 1);
    const zz = THREE.MathUtils.lerp(-48, 48, t);
    const yy = -16.5 - Math.sin(t * Math.PI) * 4.5;
    const xx = Math.cos(zz * 0.032) * 3.0 - 2.0;
    pushEmblem(xx, yy, zz, i % 2 === 0 ? 0xff3b9a : 0xffd166);
  }

  // ------------------------------------------------------------------
  // Formation 2: Spinning 3D Galaxy Spiral Wave — 180 drones
  // ------------------------------------------------------------------
  const armColors = [0x00f5ff, 0xff4fa3, 0xffd166];
  for (let i = 0; i < DRONE_COUNT; i++) {
    const arm = i % 3;
    const frac = Math.floor(i / 3) / (DRONE_COUNT / 3); // 0..1 from core to rim
    const r = 3.0 + Math.pow(frac, 0.85) * 38.0;
    const spiralAngle = arm * ((Math.PI * 2) / 3) + frac * Math.PI * 3.6;
    const gx = Math.cos(spiralAngle) * r;
    const gz = Math.sin(spiralAngle) * r;
    // Tilted dramatic 3D ribbon wave
    const gy = Math.sin(frac * Math.PI * 3.0) * 6.5 + gz * 0.24;

    const o = i * 3;
    galaxyPos[o] = gx;
    galaxyPos[o + 1] = gy;
    galaxyPos[o + 2] = gz;

    // Bright gold/white core blending out into neon arm hues
    const baseCol = new THREE.Color(armColors[arm]);
    const coreCol = new THREE.Color(0xfff5d6);
    tmpColor.copy(coreCol).lerp(baseCol, Math.min(1, frac * 1.45));
    galaxyCol[o] = tmpColor.r;
    galaxyCol[o + 1] = tmpColor.g;
    galaxyCol[o + 2] = tmpColor.b;
  }

  return [
    { positions: lotusPos, colors: lotusCol },
    { positions: emblemPos, colors: emblemCol },
    { positions: galaxyPos, colors: galaxyCol },
  ];
}

export class HangzhouCityDetails {
  private readonly group: THREE.Group;

  // Shared traffic signal emissive materials (only 6 materials control all 10 intersections!)
  private readonly nsRedMat: THREE.MeshStandardMaterial;
  private readonly nsYellowMat: THREE.MeshStandardMaterial;
  private readonly nsGreenMat: THREE.MeshStandardMaterial;
  private readonly ewRedMat: THREE.MeshStandardMaterial;
  private readonly ewYellowMat: THREE.MeshStandardMaterial;
  private readonly ewGreenMat: THREE.MeshStandardMaterial;
  private currentPhaseTime = 0;

  // Animated giant LED billboards
  private readonly billboards: AnimatedBillboard[] = [];

  // Night-reactive street furniture materials & accents
  private readonly evGlowMat: THREE.MeshStandardMaterial;
  private readonly evPadMat: THREE.MeshStandardMaterial;
  private readonly stallLanternMat: THREE.MeshStandardMaterial;
  private readonly stallWarmGlowMat: THREE.MeshStandardMaterial;
  private readonly bikeKioskGlowMat: THREE.MeshStandardMaterial;
  private readonly hefangNightLights: THREE.PointLight[] = [];

  // Qiantang River 180-drone night sky light show
  private readonly droneCoreMesh: THREE.InstancedMesh;
  private readonly droneHaloMesh: THREE.InstancedMesh;
  private readonly droneHaloMat: THREE.MeshBasicMaterial;
  private readonly droneFormations: [DroneTarget, DroneTarget, DroneTarget];
  private readonly droneDummy = new THREE.Object3D();
  private readonly droneColor = new THREE.Color();
  private readonly droneColorA = new THREE.Color();
  private readonly droneColorB = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.group = new THREE.Group();
    this.group.name = 'HangzhouCityDetails';
    scene.add(this.group);

    // 1. Traffic light shared emissive materials
    this.nsRedMat = new THREE.MeshStandardMaterial({
      color: 0x330808,
      emissive: 0xff2222,
      emissiveIntensity: 0.08,
      roughness: 0.25,
    });
    this.nsYellowMat = new THREE.MeshStandardMaterial({
      color: 0x332406,
      emissive: 0xffb700,
      emissiveIntensity: 0.08,
      roughness: 0.25,
    });
    this.nsGreenMat = new THREE.MeshStandardMaterial({
      color: 0x06301b,
      emissive: 0x00ff7f,
      emissiveIntensity: 2.2,
      roughness: 0.25,
    });
    this.ewRedMat = new THREE.MeshStandardMaterial({
      color: 0x330808,
      emissive: 0xff2222,
      emissiveIntensity: 2.2,
      roughness: 0.25,
    });
    this.ewYellowMat = new THREE.MeshStandardMaterial({
      color: 0x332406,
      emissive: 0xffb700,
      emissiveIntensity: 0.08,
      roughness: 0.25,
    });
    this.ewGreenMat = new THREE.MeshStandardMaterial({
      color: 0x06301b,
      emissive: 0x00ff7f,
      emissiveIntensity: 0.08,
      roughness: 0.25,
    });

    // Shared street furniture night-glow materials
    this.evGlowMat = new THREE.MeshStandardMaterial({
      color: 0x00f5c4,
      emissive: 0x00f5c4,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    this.evPadMat = new THREE.MeshStandardMaterial({
      map: createEvPadTexture(),
      emissive: 0x00c896,
      emissiveIntensity: 0.22,
      roughness: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.stallLanternMat = new THREE.MeshStandardMaterial({
      color: 0xff5a2a,
      emissive: 0xff6e24,
      emissiveIntensity: 0.9,
      roughness: 0.35,
    });
    this.stallWarmGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffd28a,
      emissive: 0xff9f38,
      emissiveIntensity: 0.55,
      roughness: 0.45,
    });
    this.bikeKioskGlowMat = new THREE.MeshStandardMaterial({
      color: 0xff3b3b,
      emissive: 0xe62020,
      emissiveIntensity: 0.6,
      roughness: 0.35,
    });

    // Build all 4 Hangzhou urban life systems
    this.buildTrafficLightIntersections();
    this.buildGiantLedBillboards();
    this.buildRedPublicBikeDocks();
    this.buildEvSuperchargerBays();
    this.buildHefangNightMarketStalls();

    // 4. Qiantang River Night Drone Swarm Show (180 glowing drones)
    this.droneFormations = buildDroneFormations();

    const droneCoreGeo = new THREE.OctahedronGeometry(0.62, 1);
    const droneCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    this.droneCoreMesh = new THREE.InstancedMesh(droneCoreGeo, droneCoreMat, DRONE_COUNT);
    this.droneCoreMesh.frustumCulled = false;
    this.droneCoreMesh.visible = false;

    const droneHaloGeo = new THREE.SphereGeometry(1.45, 8, 6);
    this.droneHaloMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.droneHaloMesh = new THREE.InstancedMesh(droneHaloGeo, this.droneHaloMat, DRONE_COUNT);
    this.droneHaloMesh.frustumCulled = false;
    this.droneHaloMesh.visible = false;

    // Seed initial drone colors & transforms
    const initForm = this.droneFormations[0];
    for (let i = 0; i < DRONE_COUNT; i++) {
      const o = i * 3;
      this.droneDummy.position.set(
        DRONE_CENTER_X + initForm.positions[o],
        DRONE_CENTER_Y + initForm.positions[o + 1],
        DRONE_CENTER_Z + initForm.positions[o + 2],
      );
      this.droneDummy.scale.setScalar(1);
      this.droneDummy.updateMatrix();
      this.droneCoreMesh.setMatrixAt(i, this.droneDummy.matrix);
      this.droneHaloMesh.setMatrixAt(i, this.droneDummy.matrix);
      this.droneColor.setRGB(initForm.colors[o], initForm.colors[o + 1], initForm.colors[o + 2]);
      this.droneCoreMesh.setColorAt(i, this.droneColor);
      this.droneHaloMesh.setColorAt(i, this.droneColor);
    }
    this.droneCoreMesh.instanceMatrix.needsUpdate = true;
    this.droneHaloMesh.instanceMatrix.needsUpdate = true;
    if (this.droneCoreMesh.instanceColor) this.droneCoreMesh.instanceColor.needsUpdate = true;
    if (this.droneHaloMesh.instanceColor) this.droneHaloMesh.instanceColor.needsUpdate = true;

    this.group.add(this.droneCoreMesh, this.droneHaloMesh);
  }

  /**
   * Returns live signal phase ('green' | 'yellow' | 'red') for the requested arterial axis.
   * 18-second realistic Chinese intersection cycle:
   *   0.0 -  7.0s : NS green,  EW red
   *   7.0 -  8.5s : NS yellow, EW red
   *   8.5 -  9.0s : All-red clearance
   *   9.0 - 16.0s : NS red,    EW green
   *  16.0 - 17.5s : NS red,    EW yellow
   *  17.5 - 18.0s : All-red clearance
   */
  public getTrafficLightState(axis: 'ns' | 'ew'): TrafficLightState {
    const t = ((this.currentPhaseTime % TRAFFIC_CYCLE_SECONDS) + TRAFFIC_CYCLE_SECONDS) % TRAFFIC_CYCLE_SECONDS;
    if (axis === 'ns') {
      if (t < 7.0) return 'green';
      if (t < 8.5) return 'yellow';
      return 'red';
    }
    if (t >= 9.0 && t < 16.0) return 'green';
    if (t >= 16.0 && t < 17.5) return 'yellow';
    return 'red';
  }

  /**
   * 1. Builds 10 working cantilevered Chinese traffic light intersections with
   *    green-and-white Hangzhou street plaques (绿底白字杭州路牌).
   *    All poles are placed outside road curb edges so cars never collide with them.
   */
  private buildTrafficLightIntersections(): void {
    const intersections: IntersectionDef[] = [
      { x: 0, z: -80, nsHalfW: 8, ewHalfW: 8, nsZh: '湖滨路', nsEn: 'HUBIN RD', ewZh: '解放路', ewEn: 'JIEFANG RD', ewUseEastSide: true },
      { x: 82, z: -80, nsHalfW: 9, ewHalfW: 8, nsZh: '延安路', nsEn: "YAN'AN RD", ewZh: '解放路', ewEn: 'JIEFANG RD' },
      { x: 82, z: 30, nsHalfW: 9, ewHalfW: 9, nsZh: '延安路', nsEn: "YAN'AN RD", ewZh: '庆春东路', ewEn: 'QINGCHUN' },
      { x: 172, z: -80, nsHalfW: 9, ewHalfW: 8, nsZh: '中河中路', nsEn: 'ZHONGHE AVE', ewZh: '解放路', ewEn: 'JIEFANG RD' },
      { x: 172, z: 30, nsHalfW: 9, ewHalfW: 9, nsZh: '中河中路', nsEn: 'ZHONGHE AVE', ewZh: '庆春东路', ewEn: 'QINGCHUN' },
      { x: 262, z: -80, nsHalfW: 8, ewHalfW: 8, nsZh: '富春路', nsEn: 'FUCHUN RD', ewZh: '解放路', ewEn: 'JIEFANG RD' },
      { x: 262, z: 30, nsHalfW: 8, ewHalfW: 9, nsZh: '富春路', nsEn: 'FUCHUN RD', ewZh: '庆春东路', ewEn: 'QINGCHUN' },
      { x: 82, z: 160, nsHalfW: 9, ewHalfW: 8, nsZh: '延安路', nsEn: "YAN'AN RD", ewZh: '南山路', ewEn: 'NANSHAN RD' },
      { x: 172, z: 160, nsHalfW: 9, ewHalfW: 8, nsZh: '中河中路', nsEn: 'ZHONGHE AVE', ewZh: '南山路', ewEn: 'NANSHAN RD' },
      { x: 262, z: 160, nsHalfW: 8, ewHalfW: 8, nsZh: '富春路', nsEn: 'FUCHUN RD', ewZh: '南山路', ewEn: 'NANSHAN RD' },
    ];

    interface GantryPlacement {
      px: number;
      pz: number;
      /** Yaw aligning local +X along the cantilevered horizontal arm extending over the road. */
      rotY: number;
      armLen: number;
      axis: 'ns' | 'ew';
      signZh: string;
      signEn: string;
    }

    const gantries: GantryPlacement[] = [];
    const curbMargin = 1.95;

    for (const inter of intersections) {
      const ox = inter.nsHalfW + curbMargin;
      const oz = inter.ewHalfW + curbMargin;

      // NS Traffic Gantry: stands at SE sidewalk corner, arm reaches West (-X) over NS lanes
      gantries.push({
        px: inter.x + ox,
        pz: inter.z + oz,
        rotY: Math.PI,
        armLen: inter.nsHalfW + 1.1,
        axis: 'ns',
        signZh: inter.ewZh,
        signEn: inter.ewEn,
      });

      // EW Traffic Gantry: stands at NW (or NE near West Lake) sidewalk corner, arm reaches South (+Z) over EW lanes
      const ewSideX = inter.ewUseEastSide ? inter.x + ox : inter.x - ox;
      gantries.push({
        px: ewSideX,
        pz: inter.z - oz,
        rotY: -Math.PI / 2,
        armLen: inter.ewHalfW + 1.1,
        axis: 'ew',
        signZh: inter.nsZh,
        signEn: inter.nsEn,
      });
    }

    const totalGantries = gantries.length; // 20 gantries across 10 intersections
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0xb9c5d1,
      metalness: 0.68,
      roughness: 0.34,
    });
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x3b4450,
      metalness: 0.45,
      roughness: 0.55,
    });
    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x161a21,
      metalness: 0.35,
      roughness: 0.52,
    });

    const poleHeight = 6.7;
    const armY = 6.25;

    const baseInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.32, 0.38, 0.7, 8), baseMat, totalGantries);
    const poleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.21, poleHeight, 8), poleMat, totalGantries);
    const armInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.13, 1, 8), poleMat, totalGantries);
    const braceInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.06, 1.9, 6), poleMat, totalGantries);
    const housingInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.35, 0.82, 0.56), housingMat, totalGantries);

    // Double-sided glowing signal orbs (2 faces per gantry => 10 NS gantries * 2 = 20 orbs per color)
    const nsCount = gantries.filter((g) => g.axis === 'ns').length;
    const ewCount = gantries.filter((g) => g.axis === 'ew').length;
    const orbGeo = new THREE.SphereGeometry(0.22, 10, 8);

    const nsRedInst = new THREE.InstancedMesh(orbGeo, this.nsRedMat, nsCount * 2);
    const nsYellowInst = new THREE.InstancedMesh(orbGeo, this.nsYellowMat, nsCount * 2);
    const nsGreenInst = new THREE.InstancedMesh(orbGeo, this.nsGreenMat, nsCount * 2);

    const ewRedInst = new THREE.InstancedMesh(orbGeo, this.ewRedMat, ewCount * 2);
    const ewYellowInst = new THREE.InstancedMesh(orbGeo, this.ewYellowMat, ewCount * 2);
    const ewGreenInst = new THREE.InstancedMesh(orbGeo, this.ewGreenMat, ewCount * 2);

    // Cache green Chinese street sign textures by road label
    const signMatCache = new Map<string, THREE.MeshStandardMaterial>();
    const signGeo = new THREE.PlaneGeometry(3.4, 1.06);
    const signBackGeo = new THREE.BoxGeometry(3.48, 1.12, 0.08);
    const signBackingInst = new THREE.InstancedMesh(signBackGeo, poleMat, totalGantries);

    const dummy = new THREE.Object3D();
    const localPos = new THREE.Vector3();
    let nsOrbIdx = 0;
    let ewOrbIdx = 0;

    gantries.forEach((g, idx) => {
      const cos = Math.cos(g.rotY);
      const sin = Math.sin(g.rotY);

      // Helper mapping local gantry coords (+X along arm, +Y up, +Z perpendicular to arm) to world
      const toWorld = (lx: number, ly: number, lz: number): THREE.Vector3 => {
        return localPos.set(
          g.px + lx * cos + lz * sin,
          ly,
          g.pz - lx * sin + lz * cos,
        );
      };

      // Base pedestal
      dummy.position.set(g.px, 0.35, g.pz);
      dummy.rotation.set(0, g.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      baseInst.setMatrixAt(idx, dummy.matrix);

      // Vertical mast
      dummy.position.set(g.px, poleHeight * 0.5, g.pz);
      dummy.rotation.set(0, g.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(idx, dummy.matrix);

      // Horizontal cantilevered arm extending along local +X
      toWorld(g.armLen * 0.5, armY, 0);
      dummy.position.copy(localPos);
      dummy.rotation.set(0, g.rotY, Math.PI / 2);
      dummy.scale.set(1, g.armLen, 1);
      dummy.updateMatrix();
      armInst.setMatrixAt(idx, dummy.matrix);

      // Diagonal gusset brace near mast joint
      toWorld(0.9, armY - 0.55, 0);
      dummy.position.copy(localPos);
      dummy.rotation.set(0, g.rotY, -Math.PI / 4);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      braceInst.setMatrixAt(idx, dummy.matrix);

      // Overhead horizontal Chinese 3-lens traffic signal box near tip of cantilevered arm
      const boxOffset = g.armLen - 1.35;
      toWorld(boxOffset, armY - 0.45, 0);
      dummy.position.copy(localPos);
      dummy.rotation.set(0, g.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      housingInst.setMatrixAt(idx, dummy.matrix);

      // Glowing Red / Yellow / Green orbs on BOTH faces (+Z and -Z of the arm) so opposing traffic sees them
      const orbOffsets: [number, number, number] = [-0.72, 0.0, 0.72];
      for (const faceZ of [-0.29, 0.29]) {
        const writeOrb = (
          mesh: THREE.InstancedMesh,
          slot: number,
          dx: number,
        ): void => {
          toWorld(boxOffset + dx, armY - 0.45, faceZ);
          dummy.position.copy(localPos);
          dummy.rotation.set(0, g.rotY, 0);
          dummy.scale.set(1, 1, 0.65);
          dummy.updateMatrix();
          mesh.setMatrixAt(slot, dummy.matrix);
        };

        if (g.axis === 'ns') {
          writeOrb(nsRedInst, nsOrbIdx, orbOffsets[0]);
          writeOrb(nsYellowInst, nsOrbIdx, orbOffsets[1]);
          writeOrb(nsGreenInst, nsOrbIdx, orbOffsets[2]);
          nsOrbIdx++;
        } else {
          writeOrb(ewRedInst, ewOrbIdx, orbOffsets[0]);
          writeOrb(ewYellowInst, ewOrbIdx, orbOffsets[1]);
          writeOrb(ewGreenInst, ewOrbIdx, orbOffsets[2]);
          ewOrbIdx++;
        }
      }

      // Crisp green-and-white Hangzhou street name plaque mounted inboard along the cantilevered arm
      const signOffset = Math.max(2.35, boxOffset - 3.35);
      toWorld(signOffset, armY + 0.04, 0);
      dummy.position.copy(localPos);
      dummy.rotation.set(0, g.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      signBackingInst.setMatrixAt(idx, dummy.matrix);

      const signKey = `${g.axis}|${g.signZh}|${g.signEn}`;
      let signMat = signMatCache.get(signKey);
      if (!signMat) {
        const signTex = createHangzhouStreetSignTexture(g.signZh, g.signEn, g.axis);
        signMat = new THREE.MeshStandardMaterial({
          map: signTex,
          emissiveMap: signTex,
          emissive: 0xd9ffee,
          emissiveIntensity: 0.42,
          roughness: 0.38,
        });
        signMatCache.set(signKey, signMat);
      }

      // Front & back sign faces so street name is readable from both directions
      for (const side of [-1, 1]) {
        const plaque = new THREE.Mesh(signGeo, signMat);
        toWorld(signOffset, armY + 0.04, side * 0.055);
        plaque.position.copy(localPos);
        plaque.rotation.y = side > 0 ? g.rotY : g.rotY + Math.PI;
        this.group.add(plaque);
      }
    });

    for (const inst of [
      baseInst,
      poleInst,
      armInst,
      braceInst,
      housingInst,
      signBackingInst,
      nsRedInst,
      nsYellowInst,
      nsGreenInst,
      ewRedInst,
      ewYellowInst,
      ewGreenInst,
    ]) {
      inst.instanceMatrix.needsUpdate = true;
      this.group.add(inst);
    }
  }

  /**
   * 2. Builds 6 Giant Animated LED Neon Billboards (巨幕裸眼3D广告牌) across Hubin In77,
   *    Yan'an Rd, Qianjiang CBD, and Binjiang Tech Park.
   */
  private buildGiantLedBillboards(): void {
    const defs: BillboardDef[] = [
      {
        id: 'billboard_in77',
        titleZh: '湖滨 in77 潮流地标',
        subtitle: 'HUBIN IN77 · WEST LAKE NAKED-EYE 3D',
        tag: '裸眼3D · 湖滨银泰',
        theme: 'hubin_in77',
        x: 62,
        baseY: 16,
        screenY: 22.8,
        z: -6,
        width: 15.6,
        height: 7.8,
        rotY: Math.PI * 0.25,
        accentHex: '#00f5e9',
        secondaryHex: '#ff42a1',
        curvedCorner: true,
      },
      {
        id: 'billboard_asian_games',
        titleZh: '杭州 · 亚运霓虹之城',
        subtitle: 'HANGZHOU · ASIAN GAMES NEON METROPOLIS',
        tag: '钱江新城 · 灯光秀',
        theme: 'asian_games',
        x: 276,
        baseY: 0,
        screenY: 22.5,
        z: 15,
        width: 17.5,
        height: 8.8,
        rotY: -Math.PI * 0.25,
        accentHex: '#00f2fe',
        secondaryHex: '#ff3fa4',
        curvedCorner: true,
      },
      {
        id: 'billboard_weichi',
        titleZh: '蔚驰 GT-X 纯电觉醒',
        subtitle: 'WEICHI GT-X · 1000V HYPER EV SUPERCAR',
        tag: '延安路旗舰首秀',
        theme: 'weichi_ev',
        x: 66.5,
        baseY: 0,
        screenY: 18.8,
        z: -62.5,
        width: 14.8,
        height: 7.4,
        rotY: Math.PI * 0.75,
        accentHex: '#1ee3cf',
        secondaryHex: '#ff4d6d',
      },
      {
        id: 'billboard_longjing',
        titleZh: '西湖龙井 · 明前臻品',
        subtitle: 'WEST LAKE LONGJING · IMPERIAL FIRST FLUSH',
        tag: '杭州非遗 · 狮峰茶庄',
        theme: 'longjing',
        x: 24,
        baseY: 23,
        screenY: 29.2,
        z: -51,
        width: 15.2,
        height: 7.6,
        rotY: -Math.PI * 0.75,
        accentHex: '#52ffb8',
        secondaryHex: '#f5b942',
      },
      {
        id: 'billboard_fm918',
        titleZh: '钱塘夜未央 · FM 91.8',
        subtitle: 'QIANTANG LATE NIGHT · HANGZHOU SYNTHWAVE',
        tag: 'ON AIR · 24H 霓虹电台',
        theme: 'radio_fm',
        x: 335,
        baseY: 0,
        screenY: 24.5,
        z: 12,
        width: 18.0,
        height: 9.0,
        rotY: Math.PI * 0.42,
        accentHex: '#ffcf54',
        secondaryHex: '#ff4593',
      },
      {
        id: 'billboard_cloud_ai',
        titleZh: '云谷智算 · 未来已来',
        subtitle: 'CLOUD VALLEY AI · BINJIANG HI-TECH PARK',
        tag: '滨江高新 · 算力中心',
        theme: 'cloud_ai',
        x: 247,
        baseY: 0,
        screenY: 21.8,
        z: 250,
        width: 16.4,
        height: 8.2,
        rotY: Math.PI * 0.45,
        accentHex: '#28f0ff',
        secondaryHex: '#5b8cff',
        curvedCorner: true,
      },
    ];

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x1a202c,
      metalness: 0.78,
      roughness: 0.34,
    });
    const backShellMat = new THREE.MeshStandardMaterial({
      color: 0x10151f,
      metalness: 0.65,
      roughness: 0.42,
    });

    defs.forEach((def, index) => {
      const bGroup = new THREE.Group();
      bGroup.position.set(def.x, 0, def.z);
      bGroup.rotation.y = def.rotY;

      const screenTex = createBillboardTexture(def);
      const screenMat = new THREE.MeshStandardMaterial({
        map: screenTex,
        emissiveMap: screenTex,
        emissive: 0xffffff,
        emissiveIntensity: 1.15,
        roughness: 0.2,
        metalness: 0.1,
      });

      const shimmerTex = createScanShimmerTexture(def.accentHex);
      const shimmerMat = new THREE.MeshBasicMaterial({
        map: shimmerTex,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const frameNeonMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(def.accentHex),
        emissive: new THREE.Color(def.accentHex),
        emissiveIntensity: 1.6,
        roughness: 0.2,
      });

      // Structural architectural twin-truss steel support columns down to baseY
      const bottomY = def.screenY - def.height * 0.5;
      const legHeight = Math.max(2.0, bottomY - def.baseY + 0.4);
      const legSpan = def.width * 0.34;
      for (const sx of [-1, 1]) {
        const leg = new THREE.Mesh(
          new THREE.BoxGeometry(0.68, legHeight, 0.68),
          steelMat,
        );
        leg.position.set(sx * legSpan, def.baseY + legHeight * 0.5, -0.55);
        bGroup.add(leg);
      }

      // Cross-bracing beam on taller freestanding pylons
      if (legHeight > 7) {
        const brace = new THREE.Mesh(
          new THREE.BoxGeometry(legSpan * 2, 0.45, 0.45),
          steelMat,
        );
        brace.position.set(0, def.baseY + legHeight * 0.52, -0.55);
        bGroup.add(brace);
      }

      // Heavy LED cabinet housing behind the screen
      const cabinet = new THREE.Mesh(
        new THREE.BoxGeometry(def.width + 0.85, def.height + 0.85, 0.9),
        backShellMat,
      );
      cabinet.position.set(0, def.screenY, -0.48);
      bGroup.add(cabinet);

      // Glowing extruded "naked-eye 3D" outer rim bars (top, bottom, left, right)
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(def.width + 1.05, 0.24, 0.32), frameNeonMat);
      topBar.position.set(0, def.screenY + def.height * 0.5 + 0.38, 0.14);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(def.width + 1.05, 0.24, 0.32), frameNeonMat);
      botBar.position.set(0, def.screenY - def.height * 0.5 - 0.38, 0.14);
      const leftBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, def.height + 1.0, 0.32), frameNeonMat);
      leftBar.position.set(-def.width * 0.5 - 0.38, def.screenY, 0.14);
      const rightBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, def.height + 1.0, 0.32), frameNeonMat);
      rightBar.position.set(def.width * 0.5 + 0.38, def.screenY, 0.14);
      bGroup.add(topBar, botBar, leftBar, rightBar);

      // Main glowing LED screen panel
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(def.width, def.height), screenMat);
      screen.position.set(0, def.screenY, 0.02);
      bGroup.add(screen);

      // Horizontal animated scan-shimmer overlay plane
      const shimmer = new THREE.Mesh(new THREE.PlaneGeometry(def.width, def.height), shimmerMat);
      shimmer.position.set(0, def.screenY, 0.09);
      bGroup.add(shimmer);

      // For signature "naked-eye 3D" corner screens, add angled wraparound holographic wing fins
      if (def.curvedCorner) {
        const wingMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(def.secondaryHex),
          emissive: new THREE.Color(def.secondaryHex),
          emissiveIntensity: 1.35,
          roughness: 0.25,
        });
        for (const sx of [-1, 1]) {
          const wing = new THREE.Mesh(new THREE.BoxGeometry(0.32, def.height * 0.86, 1.45), wingMat);
          wing.position.set(sx * (def.width * 0.5 + 0.65), def.screenY, 0.55);
          wing.rotation.y = sx * -0.35;
          bGroup.add(wing);
        }
      }

      this.group.add(bGroup);
      this.billboards.push({
        screenMat,
        shimmerTex,
        shimmerMat,
        frameNeonMat,
        phaseOffset: index * 1.17,
        scrollSpeed: 0.22 + (index % 3) * 0.05,
      });
    });
  }

  /**
   * 3A. Hangzhou Iconic Street Furniture — 杭州小红车 (Red Public Rental Bike Docks)
   *     InstancedMesh rows along Hubin lakeside & Yan'an Rd sidewalks.
   */
  private buildRedPublicBikeDocks(): void {
    interface BikeStationDef {
      x: number;
      z: number;
      /** Direction along which bikes are arrayed ('ns' = along Z, 'ew' = along X). */
      lineAxis: 'ns' | 'ew';
      /** Yaw angle each bike faces. */
      bikeYaw: number;
      count: number;
    }

    const stationDefs: BikeStationDef[] = [
      // Hubin lakeside promenade west sidewalk
      { x: -10.8, z: -108, lineAxis: 'ns', bikeYaw: Math.PI / 2, count: 7 },
      { x: -10.8, z: -68, lineAxis: 'ns', bikeYaw: Math.PI / 2, count: 6 },
      { x: -10.8, z: 66, lineAxis: 'ns', bikeYaw: Math.PI / 2, count: 7 },
      { x: -10.8, z: 112, lineAxis: 'ns', bikeYaw: Math.PI / 2, count: 6 },
      // Hubin Rd east commercial sidewalk
      { x: 10.6, z: -106, lineAxis: 'ns', bikeYaw: -Math.PI / 2, count: 6 },
      { x: 10.6, z: 74, lineAxis: 'ns', bikeYaw: -Math.PI / 2, count: 7 },
      // Yan'an Rd sidewalks (Hubin flagship shopping strip)
      { x: 70.6, z: -48, lineAxis: 'ns', bikeYaw: Math.PI / 2, count: 7 },
      { x: 93.4, z: -44, lineAxis: 'ns', bikeYaw: -Math.PI / 2, count: 7 },
      { x: 70.6, z: 68, lineAxis: 'ns', bikeYaw: Math.PI / 2, count: 6 },
      { x: 93.4, z: 106, lineAxis: 'ns', bikeYaw: -Math.PI / 2, count: 7 },
      // Qingchun Ave & Nanshan Rd lakeside connector sidewalks
      { x: 42, z: 18.6, lineAxis: 'ew', bikeYaw: 0, count: 6 },
      { x: 42, z: 149.4, lineAxis: 'ew', bikeYaw: 0, count: 6 },
    ];

    interface BikeSlot {
      x: number;
      z: number;
      yaw: number;
    }

    const bikeSlots: BikeSlot[] = [];
    const kioskSpots: Array<{ x: number; z: number; yaw: number }> = [];
    const spacing = 1.28;

    for (const st of stationDefs) {
      const validSlots: BikeSlot[] = [];
      for (let i = 0; i < st.count; i++) {
        const offset = (i - (st.count - 1) * 0.5) * spacing;
        const bx = st.lineAxis === 'ew' ? st.x + offset : st.x;
        const bz = st.lineAxis === 'ns' ? st.z + offset : st.z;
        if (isSafeSidewalkSpot(bx, bz, 0.9)) {
          validSlots.push({ x: bx, z: bz, yaw: st.bikeYaw });
        }
      }
      if (validSlots.length === 0) continue;

      for (const s of validSlots) bikeSlots.push(s);

      // Place one Hangzhou Public Bike service kiosk pillar at the start of the rack
      const first = validSlots[0];
      const kx = st.lineAxis === 'ew' ? first.x - 1.55 : first.x;
      const kz = st.lineAxis === 'ns' ? first.z - 1.55 : first.z;
      if (isSafeSidewalkSpot(kx, kz, 0.9)) {
        kioskSpots.push({ x: kx, z: kz, yaw: st.bikeYaw });
      }
    }

    if (bikeSlots.length === 0) return;

    const count = bikeSlots.length;
    const redFrameMat = new THREE.MeshStandardMaterial({
      color: 0xd92323,
      roughness: 0.34,
      metalness: 0.35,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x202630,
      roughness: 0.65,
      metalness: 0.4,
    });
    const dockSteelMat = new THREE.MeshStandardMaterial({
      color: 0x7b8794,
      roughness: 0.45,
      metalness: 0.6,
    });
    const basketMat = new THREE.MeshStandardMaterial({
      color: 0xb01b1b,
      roughness: 0.5,
      metalness: 0.25,
    });

    const dockPostInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.82, 0.22), dockSteelMat, count);
    const frameInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.42, 1.02), redFrameMat, count);
    const handleInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.56, 0.08, 0.08), darkMetalMat, count);
    const basketInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.24, 0.28), basketMat, count);
    const seatInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.08, 0.26), darkMetalMat, count);
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.07, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelsInst = new THREE.InstancedMesh(wheelGeo, darkMetalMat, count * 2);

    const dummy = new THREE.Object3D();
    const tmp = new THREE.Vector3();

    bikeSlots.forEach((b, idx) => {
      const cos = Math.cos(b.yaw);
      const sin = Math.sin(b.yaw);
      const placeLocal = (lx: number, ly: number, lz: number): void => {
        tmp.set(b.x + lx * cos + lz * sin, ly, b.z - lx * sin + lz * cos);
        dummy.position.copy(tmp);
        dummy.rotation.set(0, b.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
      };

      // Dock lock post at front wheel
      placeLocal(0, 0.41, 0.68);
      dockPostInst.setMatrixAt(idx, dummy.matrix);

      // Iconic crimson-red Hangzhou 小红车 frame
      placeLocal(0, 0.56, 0);
      frameInst.setMatrixAt(idx, dummy.matrix);

      // Handlebars
      placeLocal(0, 0.96, 0.38);
      handleInst.setMatrixAt(idx, dummy.matrix);

      // Front red utility basket
      placeLocal(0, 0.82, 0.52);
      basketInst.setMatrixAt(idx, dummy.matrix);

      // Saddle seat
      placeLocal(0, 0.88, -0.22);
      seatInst.setMatrixAt(idx, dummy.matrix);

      // Front & rear wheels
      placeLocal(0, 0.32, 0.44);
      wheelsInst.setMatrixAt(idx * 2, dummy.matrix);
      placeLocal(0, 0.32, -0.44);
      wheelsInst.setMatrixAt(idx * 2 + 1, dummy.matrix);
    });

    for (const inst of [dockPostInst, frameInst, handleInst, basketInst, seatInst, wheelsInst]) {
      inst.instanceMatrix.needsUpdate = true;
      this.group.add(inst);
    }

    // Service kiosk pillars (杭州公共自行车小红车服务柱)
    if (kioskSpots.length > 0) {
      const kCount = kioskSpots.length;
      const kioskBodyInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.46, 2.05, 0.28), redFrameMat, kCount);
      const kioskTopInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.42, 0.32), this.bikeKioskGlowMat, kCount);

      kioskSpots.forEach((k, idx) => {
        dummy.position.set(k.x, 1.025, k.z);
        dummy.rotation.set(0, k.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        kioskBodyInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(k.x, 2.15, k.z);
        dummy.updateMatrix();
        kioskTopInst.setMatrixAt(idx, dummy.matrix);
      });

      kioskBodyInst.instanceMatrix.needsUpdate = true;
      kioskTopInst.instanceMatrix.needsUpdate = true;
      this.group.add(kioskBodyInst, kioskTopInst);
    }
  }

  /**
   * 3B. Hangzhou Iconic Street Furniture — 浙A超充站 (EV Supercharger Bays)
   *     Futuristic white-and-obsidian charger pillars with glowing emerald/cyan LED strips
   *     near Hubin, Qianjiang CBD, and Binjiang Hi-Tech Park.
   */
  private buildEvSuperchargerBays(): void {
    interface EvStationDef {
      x: number;
      z: number;
      yaw: number;
      bays: number;
    }

    const stations: EvStationDef[] = [
      // Hubin In77 South Plaza EV supercharging bay (facing South toward Qingchun Ave)
      { x: 34, z: 14.2, yaw: 0, bays: 4 },
      // Hubin Lakeside West Promenade EV supercharging bay (facing East toward Hubin Rd)
      { x: -13.2, z: -98, yaw: Math.PI / 2, bays: 4 },
      // Qianjiang New City CBD EV supercharging hubs (Civic Center, Golden Globe, Grand Theatre plazas)
      { x: 249.5, z: -104, yaw: -Math.PI / 2, bays: 4 },
      { x: 273.5, z: -48, yaw: Math.PI / 2, bays: 4 },
      { x: 273.5, z: 60, yaw: Math.PI / 2, bays: 4 },
      // Binjiang Hi-Tech Park EV supercharging hubs
      { x: 218, z: 173.4, yaw: Math.PI, bays: 4 },
      { x: 249.5, z: 260, yaw: -Math.PI / 2, bays: 4 },
    ];

    interface ChargerBay {
      x: number;
      z: number;
      yaw: number;
    }

    const bays: ChargerBay[] = [];
    const canopies: Array<{ x: number; z: number; yaw: number; length: number }> = [];
    const baySpacing = 3.0;
    const padDist = 1.55;

    for (const st of stations) {
      const valid: ChargerBay[] = [];
      const cos = Math.cos(st.yaw);
      const sin = Math.sin(st.yaw);
      for (let i = 0; i < st.bays; i++) {
        const localX = (i - (st.bays - 1) * 0.5) * baySpacing;
        const bx = st.x + localX * cos;
        const bz = st.z - localX * sin;
        const padX = bx + sin * padDist;
        const padZ = bz + cos * padDist;
        if (isSafeSidewalkSpot(bx, bz, 1.0) && isSafeSidewalkSpot(padX, padZ, 1.0)) {
          valid.push({ x: bx, z: bz, yaw: st.yaw });
        }
      }
      if (valid.length >= 2) {
        for (const b of valid) bays.push(b);
        const mid = valid[Math.floor(valid.length / 2)];
        canopies.push({
          x: mid.x,
          z: mid.z,
          yaw: st.yaw,
          length: valid.length * baySpacing + 0.8,
        });
      }
    }

    if (bays.length === 0) return;

    const bCount = bays.length;
    const pillarWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.28,
      metalness: 0.22,
    });
    const pillarCoreMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.32,
      metalness: 0.55,
    });

    const pillarBodyInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.68, 2.25, 0.36), pillarWhiteMat, bCount);
    const pillarScreenInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 1.45, 0.4), pillarCoreMat, bCount);
    const pillarGlowInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.56, 1.72, 0.42), this.evGlowMat, bCount);
    const padInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.15, 3.2), this.evPadMat, bCount);

    const dummy = new THREE.Object3D();

    bays.forEach((b, idx) => {
      const sin = Math.sin(b.yaw);
      const cos = Math.cos(b.yaw);

      // Charger pillar body
      dummy.position.set(b.x, 1.125, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pillarBodyInst.setMatrixAt(idx, dummy.matrix);

      // Obsidian screen inset
      dummy.position.set(b.x, 1.24, b.z);
      dummy.updateMatrix();
      pillarScreenInst.setMatrixAt(idx, dummy.matrix);

      // Glowing emerald/cyan status lightbar strip
      dummy.position.set(b.x, 1.24, b.z);
      dummy.scale.set(0.18, 1.0, 1.02);
      dummy.updateMatrix();
      pillarGlowInst.setMatrixAt(idx, dummy.matrix);

      // Painted emerald charging bay pad in front of pillar (+Z local)
      dummy.position.set(b.x + sin * padDist, 0.055, b.z + cos * padDist);
      dummy.rotation.set(-Math.PI / 2, 0, b.yaw);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      padInst.setMatrixAt(idx, dummy.matrix);
    });

    for (const inst of [pillarBodyInst, pillarScreenInst, pillarGlowInst, padInst]) {
      inst.instanceMatrix.needsUpdate = true;
      this.group.add(inst);
    }

    // Sleek overhead EV supercharger canopies with glowing emerald trim
    if (canopies.length > 0) {
      const cCount = canopies.length;
      const roofInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.24, 2.7), pillarCoreMat, cCount);
      const trimInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.12, 2.82), this.evGlowMat, cCount);
      const supportInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 3.35, 0.26), pillarWhiteMat, cCount * 2);

      canopies.forEach((c, idx) => {
        const cos = Math.cos(c.yaw);
        const sin = Math.sin(c.yaw);

        dummy.position.set(c.x + sin * 0.55, 3.45, c.z + cos * 0.55);
        dummy.rotation.set(0, c.yaw, 0);
        dummy.scale.set(c.length, 1, 1);
        dummy.updateMatrix();
        roofInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(c.x + sin * 0.55, 3.34, c.z + cos * 0.55);
        dummy.scale.set(c.length + 0.14, 1, 1);
        dummy.updateMatrix();
        trimInst.setMatrixAt(idx, dummy.matrix);

        // Two canopy support columns behind the charger row
        for (let s = 0; s < 2; s++) {
          const lx = (s === 0 ? -1 : 1) * (c.length * 0.36);
          const lz = -0.38;
          dummy.position.set(
            c.x + lx * cos + lz * sin,
            1.675,
            c.z - lx * sin + lz * cos,
          );
          dummy.rotation.set(0, c.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          supportInst.setMatrixAt(idx * 2 + s, dummy.matrix);
        }
      });

      roofInst.instanceMatrix.needsUpdate = true;
      trimInst.instanceMatrix.needsUpdate = true;
      supportInst.instanceMatrix.needsUpdate = true;
      this.group.add(roofInst, trimInst, supportInst);
    }
  }

  /**
   * 3C. Hangzhou Iconic Street Furniture — 河坊街夜市摊位 (Hefang Night Market Stalls)
   *     Warm wooden stalls, glowing canopies, and warm lantern lighting along
   *     Hefang Street sidewalks (z = 222 & z = 242), strictly clear of roads & driveways.
   */
  private buildHefangNightMarketStalls(): void {
    interface StallSpot {
      x: number;
      z: number;
      /** Yaw facing toward Hefang Street center (z = 232). */
      yaw: number;
      colorHex: number;
    }

    const canopyPalette = [0xc92c2c, 0xd96b27, 0xb82438, 0xcf8423, 0xa82222];
    const stalls: StallSpot[] = [];

    // North sidewalk (z = 222) faces South (yaw = 0); South sidewalk (z = 242) faces North (yaw = PI)
    const rows: Array<{ z: number; yaw: number }> = [
      { z: 222, yaw: 0 },
      { z: 242, yaw: Math.PI },
    ];

    let paletteIdx = 0;
    for (const row of rows) {
      // West segment (Hubin Rd -> Yan'an Rd) and East segment (Yan'an Rd -> Zhonghe Ave)
      for (let x = 18; x <= 156; x += 6.2) {
        // Keep Yan'an Rd intersection (x = 82) generously clear
        if (x > 66 && x < 98) continue;
        // Keep Hefang Garage northern driveway (x ∈ [106, 146]) clear on z = 222
        if (row.z < 232 && x > 103 && x < 149) continue;

        if (!isSafeSidewalkSpot(x, row.z, 1.3)) continue;

        stalls.push({
          x,
          z: row.z,
          yaw: row.yaw,
          colorHex: canopyPalette[paletteIdx % canopyPalette.length],
        });
        paletteIdx++;
      }
    }

    if (stalls.length === 0) return;

    const sCount = stalls.length;
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x5c331c,
      roughness: 0.78,
      metalness: 0.08,
    });
    const counterTopMat = new THREE.MeshStandardMaterial({
      color: 0x875230,
      roughness: 0.62,
    });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, // Tinted per instance via setColorAt
      emissive: 0x6b260c,
      emissiveIntensity: 0.35,
      roughness: 0.55,
    });

    const counterInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, 0.96, 1.35), woodMat, sCount);
    const topShelfInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.55, 0.1, 1.52), counterTopMat, sCount);
    const displayGlowInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.75, 0.24, 0.86), this.stallWarmGlowMat, sCount);
    const canopyInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.85, 0.16, 2.35), canopyMat, sCount);
    const postsInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.07, 2.55, 6), woodMat, sCount * 4);
    const lanternsInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 8, 6), this.stallLanternMat, sCount * 2);

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    stalls.forEach((st, idx) => {
      const cos = Math.cos(st.yaw);
      const sin = Math.sin(st.yaw);
      const setLocal = (lx: number, ly: number, lz: number, pitch = 0): void => {
        dummy.position.set(
          st.x + lx * cos + lz * sin,
          ly,
          st.z - lx * sin + lz * cos,
        );
        dummy.rotation.set(pitch, st.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
      };

      // Warm timber market counter
      setLocal(0, 0.48, 0);
      counterInst.setMatrixAt(idx, dummy.matrix);

      // Counter tabletop
      setLocal(0, 0.99, 0.05);
      topShelfInst.setMatrixAt(idx, dummy.matrix);

      // Warmly lit street-food / craft display tray on counter
      setLocal(0, 1.14, 0.12);
      displayGlowInst.setMatrixAt(idx, dummy.matrix);

      // Gently pitched fabric/tile night-market canopy
      setLocal(0, 2.68, 0.12, 0.14);
      canopyInst.setMatrixAt(idx, dummy.matrix);
      tint.setHex(st.colorHex);
      canopyInst.setColorAt(idx, tint);

      // 4 wooden corner support posts
      const postCorners: Array<[number, number]> = [
        [-1.62, -0.62],
        [1.62, -0.62],
        [-1.62, 0.62],
        [1.62, 0.62],
      ];
      for (let p = 0; p < 4; p++) {
        setLocal(postCorners[p][0], 1.275, postCorners[p][1]);
        postsInst.setMatrixAt(idx * 4 + p, dummy.matrix);
      }

      // Twin hanging glowing red-amber paper lanterns under front eaves
      setLocal(-1.25, 2.28, 0.95);
      dummy.scale.set(1.0, 1.25, 1.0);
      dummy.updateMatrix();
      lanternsInst.setMatrixAt(idx * 2, dummy.matrix);

      setLocal(1.25, 2.28, 0.95);
      dummy.scale.set(1.0, 1.25, 1.0);
      dummy.updateMatrix();
      lanternsInst.setMatrixAt(idx * 2 + 1, dummy.matrix);
    });

    for (const inst of [counterInst, topShelfInst, displayGlowInst, canopyInst, postsInst, lanternsInst]) {
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      this.group.add(inst);
    }

    // Two lightweight warm promenade glow lights (no shadows) to bathe Hefang Night Market at night
    const lightPositions: Array<[number, number, number]> = [
      [42, 4.2, 232],
      [126, 4.2, 236],
    ];
    for (const [lx, ly, lz] of lightPositions) {
      const light = new THREE.PointLight(0xff8c3b, 0, 34, 1.6);
      light.position.set(lx, ly, lz);
      this.group.add(light);
      this.hefangNightLights.push(light);
    }
  }

  /**
   * Per-frame animation for:
   * - 18s N-S / E-W traffic light phase + night intensity boost
   * - Giant LED billboard emissive pulse & horizontal scan shimmer
   * - EV supercharger pulse & Hefang night market lantern warmth
   * - Qiantang River 180-drone night sky morphing show (when nightFactor > 0.45)
   */
  public update(_dt: number, elapsed: number, nightFactor: number): void {
    const night = THREE.MathUtils.clamp(nightFactor, 0, 1);

    // ------------------------------------------------------------------
    // 1. Traffic Light Signals (18-second N-S / E-W realistic cycle)
    // ------------------------------------------------------------------
    this.currentPhaseTime = elapsed;
    const t = ((elapsed % TRAFFIC_CYCLE_SECONDS) + TRAFFIC_CYCLE_SECONDS) % TRAFFIC_CYCLE_SECONDS;
    const nsState = this.getTrafficLightState('ns');
    const ewState = this.getTrafficLightState('ew');

    const activeGlow = 2.0 + night * 2.2;
    const dimGlow = 0.06;

    // Authentic Chinese green countdown flash during final 1.2s before yellow
    const nsGreenBlink = t > 5.8 && t < 7.0 ? (Math.sin(elapsed * 18) > 0 ? 1 : 0.25) : 1;
    const ewGreenBlink = t > 14.8 && t < 16.0 ? (Math.sin(elapsed * 18) > 0 ? 1 : 0.25) : 1;

    this.nsRedMat.emissiveIntensity = nsState === 'red' ? activeGlow : dimGlow;
    this.nsYellowMat.emissiveIntensity = nsState === 'yellow' ? activeGlow : dimGlow;
    this.nsGreenMat.emissiveIntensity = nsState === 'green' ? activeGlow * nsGreenBlink : dimGlow;

    this.ewRedMat.emissiveIntensity = ewState === 'red' ? activeGlow : dimGlow;
    this.ewYellowMat.emissiveIntensity = ewState === 'yellow' ? activeGlow : dimGlow;
    this.ewGreenMat.emissiveIntensity = ewState === 'green' ? activeGlow * ewGreenBlink : dimGlow;

    // ------------------------------------------------------------------
    // 2. Giant LED Billboards (Emissive Pulse + Horizontal Scan Shimmer)
    // ------------------------------------------------------------------
    for (let i = 0; i < this.billboards.length; i++) {
      const b = this.billboards[i];
      const pulse = 0.92 + 0.14 * Math.sin(elapsed * 2.2 + b.phaseOffset);
      b.screenMat.emissiveIntensity = (0.78 + night * 1.15) * pulse;
      b.frameNeonMat.emissiveIntensity = (0.85 + night * 1.65) * (0.9 + 0.16 * Math.sin(elapsed * 3.1 + b.phaseOffset));
      b.shimmerTex.offset.x = (elapsed * b.scrollSpeed + b.phaseOffset * 0.17) % 1;
      b.shimmerMat.opacity = (0.24 + night * 0.3) * (0.85 + 0.15 * Math.sin(elapsed * 4.0 + b.phaseOffset));
    }

    // ------------------------------------------------------------------
    // 3. Street Furniture Night Glow (EV Superchargers, Red Bike Kiosks, Hefang Stalls)
    // ------------------------------------------------------------------
    const evBreath = 0.86 + 0.2 * Math.sin(elapsed * 2.8);
    this.evGlowMat.emissiveIntensity = (0.75 + night * 1.85) * evBreath;
    this.evPadMat.emissiveIntensity = 0.12 + night * 0.52;
    this.bikeKioskGlowMat.emissiveIntensity = 0.25 + night * 1.15;

    const lanternFlicker = 0.94 + 0.08 * Math.sin(elapsed * 5.2) * Math.cos(elapsed * 2.7);
    this.stallLanternMat.emissiveIntensity = (0.35 + night * 2.15) * lanternFlicker;
    this.stallWarmGlowMat.emissiveIntensity = (0.2 + night * 1.25) * lanternFlicker;

    const marketLightIntensity = night > 0.25 ? ((night - 0.25) / 0.75) * 18.0 * lanternFlicker : 0;
    for (let i = 0; i < this.hefangNightLights.length; i++) {
      this.hefangNightLights[i].intensity = marketLightIntensity;
    }

    // ------------------------------------------------------------------
    // 4. Qiantang River 180-Drone Night Sky Show (visible when nightFactor > 0.45)
    // ------------------------------------------------------------------
    const showAlpha = THREE.MathUtils.smoothstep(night, 0.45, 0.72);
    if (showAlpha <= 0.002) {
      if (this.droneCoreMesh.visible) {
        this.droneCoreMesh.visible = false;
        this.droneHaloMesh.visible = false;
      }
      return;
    }

    this.droneCoreMesh.visible = true;
    this.droneHaloMesh.visible = true;
    this.droneHaloMat.opacity = 0.3 * showAlpha;

    // 3 formations, 10 seconds each, with a smooth 2.2s choreographed morph
    const slotDuration = 10.0;
    const morphDuration = 2.2;
    const totalCycle = slotDuration * 3;
    const cycleT = ((elapsed % totalCycle) + totalCycle) % totalCycle;
    const curIndex = Math.floor(cycleT / slotDuration) % 3;
    const prevIndex = (curIndex + 2) % 3;
    const slotTime = cycleT - curIndex * slotDuration;

    const rawMorph = Math.min(1, slotTime / morphDuration);
    const morph = rawMorph * rawMorph * (3 - 2 * rawMorph); // smoothstep

    const fromForm = this.droneFormations[prevIndex];
    const toForm = this.droneFormations[curIndex];

    // Gentle per-formation 3D animation parameters
    const lotusYaw = elapsed * 0.32;
    const lotusBreath = 1.0 + 0.06 * Math.sin(elapsed * 1.4);
    const emblemSway = Math.sin(elapsed * 0.45) * 0.09; // gentle presentation sway facing CBD
    const galaxyYaw = elapsed * 0.55;

    const evalFormationPoint = (
      formIdx: number,
      data: Float32Array,
      i: number,
      out: [number, number, number],
    ): void => {
      const o = i * 3;
      const lx = data[o];
      const ly = data[o + 1];
      const lz = data[o + 2];

      if (formIdx === 0) {
        // Blooming rotating Hangzhou Lotus
        const c = Math.cos(lotusYaw);
        const s = Math.sin(lotusYaw);
        const bx = lx * lotusBreath;
        const bz = lz * lotusBreath;
        out[0] = bx * c - bz * s;
        out[1] = ly * (0.96 + 0.06 * Math.sin(elapsed * 1.4 + i * 0.05));
        out[2] = bx * s + bz * c;
      } else if (formIdx === 1) {
        // Iconic "HZ VI" sky emblem facing West toward Qianjiang CBD
        const c = Math.cos(emblemSway);
        const s = Math.sin(emblemSway);
        const shimmerY = Math.sin(elapsed * 2.2 + lz * 0.09) * 0.55;
        out[0] = lx * c - lz * s;
        out[1] = ly + shimmerY;
        out[2] = lx * s + lz * c;
      } else {
        // Spinning 3D Galaxy Spiral Wave
        const c = Math.cos(galaxyYaw);
        const s = Math.sin(galaxyYaw);
        const rx = lx * c - lz * s;
        const rz = lx * s + lz * c;
        const dist = Math.hypot(lx, lz);
        const wave = Math.sin(dist * 0.24 - elapsed * 2.8) * 3.4;
        out[0] = rx;
        out[1] = ly + wave;
        out[2] = rz;
      }
    };

    const pFrom: [number, number, number] = [0, 0, 0];
    const pTo: [number, number, number] = [0, 0, 0];
    const swirlAmp = Math.sin(morph * Math.PI) * 5.5;
    const baseScale = 0.25 + showAlpha * 0.75;

    for (let i = 0; i < DRONE_COUNT; i++) {
      evalFormationPoint(prevIndex, fromForm.positions, i, pFrom);
      evalFormationPoint(curIndex, toForm.positions, i, pTo);

      // Choreographed helical weave during morph transitions
      const swirlAngle = i * 0.43 + elapsed * 1.6;
      const sx = Math.cos(swirlAngle) * swirlAmp;
      const sz = Math.sin(swirlAngle) * swirlAmp;
      const hoverY = Math.sin(elapsed * 2.6 + i * 0.71) * 0.45;

      const wx = DRONE_CENTER_X + THREE.MathUtils.lerp(pFrom[0], pTo[0], morph) + sx;
      const wy = THREE.MathUtils.clamp(
        DRONE_CENTER_Y + THREE.MathUtils.lerp(pFrom[1], pTo[1], morph) + hoverY,
        65,
        105,
      );
      const wz = DRONE_CENTER_Z + THREE.MathUtils.lerp(pFrom[2], pTo[2], morph) + sz;

      const twinkle = 0.85 + 0.25 * Math.sin(elapsed * 4.5 + i * 1.37);
      this.droneDummy.position.set(wx, wy, wz);
      this.droneDummy.rotation.set(0, elapsed + i * 0.2, 0);
      this.droneDummy.scale.setScalar(baseScale * twinkle);
      this.droneDummy.updateMatrix();
      this.droneCoreMesh.setMatrixAt(i, this.droneDummy.matrix);

      this.droneDummy.scale.setScalar(baseScale * (1.05 + 0.25 * twinkle));
      this.droneDummy.updateMatrix();
      this.droneHaloMesh.setMatrixAt(i, this.droneDummy.matrix);

      const o = i * 3;
      this.droneColorA.setRGB(fromForm.colors[o], fromForm.colors[o + 1], fromForm.colors[o + 2]);
      this.droneColorB.setRGB(toForm.colors[o], toForm.colors[o + 1], toForm.colors[o + 2]);
      this.droneColor.copy(this.droneColorA).lerp(this.droneColorB, morph);
      // Slight brightness boost for vibrant sky visibility
      this.droneColor.multiplyScalar(0.85 + showAlpha * 0.45);
      this.droneCoreMesh.setColorAt(i, this.droneColor);
      this.droneHaloMesh.setColorAt(i, this.droneColor);
    }

    this.droneCoreMesh.instanceMatrix.needsUpdate = true;
    this.droneHaloMesh.instanceMatrix.needsUpdate = true;
    if (this.droneCoreMesh.instanceColor) this.droneCoreMesh.instanceColor.needsUpdate = true;
    if (this.droneHaloMesh.instanceColor) this.droneHaloMesh.instanceColor.needsUpdate = true;
  }
}

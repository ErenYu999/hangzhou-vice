import * as THREE from 'three';

export interface SkyscraperTextureSet {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

export type LicensePlateType = 'ev' | 'blue' | 'police' | 'boat';

const FONT_STACK_CN =
  '"PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", "Hiragino Sans GB", "Heiti SC", sans-serif';
const FONT_STACK_PLATE =
  '"PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", "Arial Narrow", "Arial", sans-serif';

const roadCache = new Map<string, THREE.CanvasTexture>();
const skyscraperCache = new Map<number, SkyscraperTextureSet>();
let jiangnanWallCache: THREE.CanvasTexture | null = null;
const shopSignCache = new Map<string, THREE.CanvasTexture>();
const licensePlateCache = new Map<string, THREE.CanvasTexture>();
let rampCache: THREE.CanvasTexture | null = null;
let waterNormalCache: THREE.CanvasTexture | null = null;
let grassCache: THREE.CanvasTexture | null = null;

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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
    throw new Error('Failed to create 2D canvas context for procedural texture');
  }
  return { canvas, ctx };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  options: {
    srgb?: boolean;
    repeat?: boolean;
    anisotropy?: number;
  } = {},
): THREE.CanvasTexture {
  const { srgb = true, repeat = true, anisotropy = 8 } = options;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function drawRoundedRectPath(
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

/**
 * Dark Hangzhou asphalt with subtle aggregate grain, crisp double yellow center line,
 * white dashed lanes, subtle tire wear, and optional stone/bridge deck styling.
 */
export function createRoadTexture(isBridge = false): THREE.CanvasTexture {
  const key = isBridge ? 'bridge' : 'asphalt';
  const cached = roadCache.get(key);
  if (cached) return cached;

  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = createRng(isBridge ? 202602 : 202601);

  // Base road surface
  ctx.fillStyle = isBridge ? '#2d333d' : '#1f232b';
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal tonal band variation (subtle asphalt sheen)
  const surfaceGrad = ctx.createLinearGradient(0, 0, size, 0);
  if (isBridge) {
    surfaceGrad.addColorStop(0, '#3a414c');
    surfaceGrad.addColorStop(0.08, '#2b313a');
    surfaceGrad.addColorStop(0.5, '#313844');
    surfaceGrad.addColorStop(0.92, '#2b313a');
    surfaceGrad.addColorStop(1, '#3a414c');
  } else {
    surfaceGrad.addColorStop(0, '#272c36');
    surfaceGrad.addColorStop(0.06, '#1c2028');
    surfaceGrad.addColorStop(0.5, '#222730');
    surfaceGrad.addColorStop(0.94, '#1c2028');
    surfaceGrad.addColorStop(1, '#272c36');
  }
  ctx.fillStyle = surfaceGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle darker tire-wear tracks in the main driving lanes
  const wheelTracks = isBridge ? [120, 175, 337, 392] : [96, 152, 200, 312, 360, 416];
  for (const tx of wheelTracks) {
    const trackGrad = ctx.createLinearGradient(tx - 18, 0, tx + 18, 0);
    trackGrad.addColorStop(0, 'rgba(10, 12, 16, 0)');
    trackGrad.addColorStop(0.5, 'rgba(10, 12, 16, 0.22)');
    trackGrad.addColorStop(1, 'rgba(10, 12, 16, 0)');
    ctx.fillStyle = trackGrad;
    ctx.fillRect(tx - 18, 0, 36, size);
  }

  // Fine asphalt grain / mineral aggregate (seamless via image data)
  const imgData = ctx.getImageData(0, 0, size, size);
  const data = imgData.data;
  const grainAmp = isBridge ? 14 : 18;
  for (let i = 0; i < data.length; i += 4) {
    const n = (rand() - 0.5) * grainAmp;
    const sparkle = rand() > 0.992 ? 18 : 0;
    data[i] = Math.max(0, Math.min(255, data[i] + n + sparkle));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n + sparkle));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n + sparkle + 1));
  }
  ctx.putImageData(imgData, 0, 0);

  // Bridge expansion joints & carved granite curbs
  if (isBridge) {
    // Stone side walkways / curbs
    ctx.fillStyle = '#5a6270';
    ctx.fillRect(0, 0, 26, size);
    ctx.fillRect(size - 26, 0, 26, size);
    ctx.fillStyle = '#757e8c';
    ctx.fillRect(24, 0, 4, size);
    ctx.fillRect(size - 28, 0, 4, size);

    // Subtle stone block divisions along curbs
    ctx.strokeStyle = 'rgba(20, 24, 30, 0.45)';
    ctx.lineWidth = 2;
    for (let y = 0; y < size; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(26, y);
      ctx.moveTo(size - 26, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }

    // Transverse bridge expansion seams
    for (const seamY of [128, 384]) {
      ctx.fillStyle = 'rgba(12, 14, 18, 0.55)';
      ctx.fillRect(26, seamY - 2, size - 52, 4);
      ctx.fillStyle = 'rgba(130, 142, 160, 0.16)';
      ctx.fillRect(26, seamY + 2, size - 52, 2);
    }
  } else {
    // Crisp urban curb gutter lines
    ctx.fillStyle = '#3c4350';
    ctx.fillRect(0, 0, 14, size);
    ctx.fillRect(size - 14, 0, 14, size);

    // Solid white shoulder edge lines
    ctx.fillStyle = 'rgba(232, 238, 246, 0.85)';
    ctx.fillRect(22, 0, 6, size);
    ctx.fillRect(size - 28, 0, 6, size);
  }

  // Crisp double yellow center line (standard Chinese urban arterial)
  const yellow = '#f2b729';
  ctx.fillStyle = yellow;
  ctx.fillRect(size * 0.5 - 10, 0, 6, size);
  ctx.fillRect(size * 0.5 + 4, 0, 6, size);

  // Subtle weathered breaks on paint so it feels grounded
  ctx.fillStyle = isBridge ? 'rgba(45, 51, 61, 0.25)' : 'rgba(31, 35, 43, 0.28)';
  for (let i = 0; i < 45; i++) {
    const px = size * 0.5 - 11 + rand() * 22;
    const py = rand() * size;
    ctx.fillRect(px, py, 2 + rand() * 3, 2 + rand() * 5);
  }

  // White dashed lane dividers
  ctx.fillStyle = 'rgba(238, 244, 252, 0.88)';
  const dashPositions = isBridge ? [142, size - 148] : [136, size - 142];
  for (const dx of dashPositions) {
    for (let y = 16; y < size; y += 128) {
      ctx.fillRect(dx, y, 6, 62);
    }
  }

  const tex = finalizeTexture(canvas, { srgb: true, repeat: true, anisotropy: 12 });
  roadCache.set(key, tex);
  return tex;
}

interface SkyscraperStyle {
  baseTop: string;
  baseBottom: string;
  mullionColor: string;
  spandrelColor: string;
  unlitGlassTop: string;
  unlitGlassBottom: string;
  cols: number;
  rows: number;
  litPalette: string[];
  ledPrimary: string;
  ledSecondary: string;
  horizontalBandEvery: number;
  horizontalBandColor: string;
  litRatio: number;
}

const SKYSCRAPER_STYLES: SkyscraperStyle[] = [
  // Variant 0: Qianjiang New City Cyber Glass (teal-navy + cyan/magenta LED light-show bands)
  {
    baseTop: '#12243b',
    baseBottom: '#0b1626',
    mullionColor: '#09111d',
    spandrelColor: '#162d47',
    unlitGlassTop: '#1a3656',
    unlitGlassBottom: '#0f2036',
    cols: 8,
    rows: 16,
    litPalette: ['#ffd17a', '#63f3ff', '#fff0cf', '#ffb469', '#82d8ff'],
    ledPrimary: '#00f2fe',
    ledSecondary: '#ff3fa4',
    horizontalBandEvery: 8,
    horizontalBandColor: '#00e5ff',
    litRatio: 0.44,
  },
  // Variant 1: Golden Globe Luxury Bronze & Champagne Gold
  {
    baseTop: '#241e1b',
    baseBottom: '#141110',
    mullionColor: '#120e0c',
    spandrelColor: '#5c4627',
    unlitGlassTop: '#332920',
    unlitGlassBottom: '#1a1512',
    cols: 8,
    rows: 14,
    litPalette: ['#ffcf6e', '#ffe9ad', '#ff9d47', '#ffd98a', '#fff4d6'],
    ledPrimary: '#ffca4b',
    ledSecondary: '#ff7b3a',
    horizontalBandEvery: 7,
    horizontalBandColor: '#f7c148',
    litRatio: 0.48,
  },
  // Variant 2: Binjiang Hi-Tech Prism (slate blue + emerald/cyan tech floors)
  {
    baseTop: '#16253b',
    baseBottom: '#0e1929',
    mullionColor: '#0c1320',
    spandrelColor: '#223854',
    unlitGlassTop: '#213a59',
    unlitGlassBottom: '#122338',
    cols: 6,
    rows: 14,
    litPalette: ['#42ffd9', '#7ec8ff', '#eef7ff', '#ffe09e', '#32d9ff'],
    ledPrimary: '#1ee3cf',
    ledSecondary: '#3b82f6',
    horizontalBandEvery: 7,
    horizontalBandColor: '#28f0d4',
    litRatio: 0.42,
  },
  // Variant 3: Hubin Vice Sunset Neon Tower (obsidian indigo + coral/amber vice accents)
  {
    baseTop: '#1b1830',
    baseBottom: '#0e0d1d',
    mullionColor: '#0a0916',
    spandrelColor: '#2c2247',
    unlitGlassTop: '#292246',
    unlitGlassBottom: '#141229',
    cols: 8,
    rows: 16,
    litPalette: ['#ff8a6b', '#ffd07d', '#c78cff', '#fff2db', '#ff5f87'],
    ledPrimary: '#ff5e7e',
    ledSecondary: '#ffb347',
    horizontalBandEvery: 4,
    horizontalBandColor: '#ff6b78',
    litRatio: 0.46,
  },
];

/**
 * Sleek Qianjiang New City glass tower facade with glowing warm amber/cyan/gold
 * office windows and vertical LED light-show bands for night.
 * Supports 4 distinct variants (`variant % 4`).
 */
export function createSkyscraperTexture(variant: number): SkyscraperTextureSet {
  const idx = ((Math.floor(variant) % 4) + 4) % 4;
  const cached = skyscraperCache.get(idx);
  if (cached) return cached;

  const style = SKYSCRAPER_STYLES[idx];
  const size = 512;
  const { canvas: mapCanvas, ctx: mapCtx } = makeCanvas(size, size);
  const { canvas: emCanvas, ctx: emCtx } = makeCanvas(size, size);
  const rand = createRng(9001 + idx * 1337);

  // Albedo backdrop
  const bgGrad = mapCtx.createLinearGradient(0, 0, 0, size);
  bgGrad.addColorStop(0, style.baseTop);
  bgGrad.addColorStop(1, style.baseBottom);
  mapCtx.fillStyle = bgGrad;
  mapCtx.fillRect(0, 0, size, size);

  // Emissive backdrop must be pure black so unlit mullions/glass stay dark
  emCtx.fillStyle = '#000000';
  emCtx.fillRect(0, 0, size, size);

  const sideMargin = 18;
  const usableW = size - sideMargin * 2;
  const colW = usableW / style.cols;
  const rowH = size / style.rows;

  // Floor-by-floor office lighting with realistic suite clustering
  for (let row = 0; row < style.rows; row++) {
    const y = row * rowH;

    // Spandrel structural floor band
    mapCtx.fillStyle = style.spandrelColor;
    mapCtx.fillRect(0, y, size, 6);

    // Choose a suite mood per floor so adjacent offices feel coherent
    const floorActivity = rand();
    const floorTint = style.litPalette[Math.floor(rand() * style.litPalette.length)];
    let suiteLit = false;

    for (let col = 0; col < style.cols; col++) {
      const x = sideMargin + col * colW;
      const winX = x + 4;
      const winY = y + 7;
      const winW = colW - 8;
      const winH = rowH - 11;

      // Decide if window is lit (clustered office suites)
      const threshold = floorActivity > 0.72 ? style.litRatio + 0.28 : style.litRatio - 0.1;
      if (col === 0 || rand() < 0.45) {
        suiteLit = rand() < threshold;
      }

      if (suiteLit) {
        const winColor = rand() < 0.65 ? floorTint : style.litPalette[Math.floor(rand() * style.litPalette.length)];
        const brightness = 0.72 + rand() * 0.28;

        // Warm interior gradient (ceiling fixture brighter than floor)
        const wGrad = mapCtx.createLinearGradient(winX, winY, winX, winY + winH);
        wGrad.addColorStop(0, winColor);
        wGrad.addColorStop(0.65, winColor);
        wGrad.addColorStop(1, '#3b2d26');

        mapCtx.save();
        mapCtx.globalAlpha = brightness;
        mapCtx.fillStyle = wGrad;
        mapCtx.fillRect(winX, winY, winW, winH);
        mapCtx.restore();

        // Matching emissive window
        emCtx.save();
        emCtx.globalAlpha = brightness;
        emCtx.fillStyle = wGrad;
        emCtx.fillRect(winX, winY, winW, winH);

        // Subtle interior vertical partition / blinds silhouette
        if (rand() < 0.5) {
          const blindH = winH * (0.18 + rand() * 0.28);
          emCtx.fillStyle = 'rgba(0, 0, 0, 0.35)';
          emCtx.fillRect(winX, winY, winW, blindH);
          mapCtx.fillStyle = 'rgba(10, 14, 24, 0.25)';
          mapCtx.fillRect(winX, winY, winW, blindH);
        }
        emCtx.restore();
      } else {
        // Reflective dark architectural curtain-wall glass
        const glassGrad = mapCtx.createLinearGradient(winX, winY, winX + winW, winY + winH);
        glassGrad.addColorStop(0, style.unlitGlassTop);
        glassGrad.addColorStop(1, style.unlitGlassBottom);
        mapCtx.fillStyle = glassGrad;
        mapCtx.fillRect(winX, winY, winW, winH);

        // Crisp subtle diagonal specular reflection glint on glass
        if (rand() < 0.35) {
          mapCtx.fillStyle = 'rgba(180, 215, 255, 0.08)';
          mapCtx.beginPath();
          mapCtx.moveTo(winX, winY);
          mapCtx.lineTo(winX + winW * 0.55, winY);
          mapCtx.lineTo(winX, winY + winH * 0.7);
          mapCtx.closePath();
          mapCtx.fill();
        }
      }

      // Vertical mullion rib
      mapCtx.fillStyle = style.mullionColor;
      mapCtx.fillRect(x, y, 3, rowH);
    }

    // Horizontal Qianjiang LED facade accent trim every N floors
    if (row % style.horizontalBandEvery === 0) {
      mapCtx.fillStyle = style.horizontalBandColor;
      mapCtx.fillRect(sideMargin, y + 1, usableW, 3);

      emCtx.save();
      emCtx.shadowColor = style.horizontalBandColor;
      emCtx.shadowBlur = 6;
      emCtx.fillStyle = style.horizontalBandColor;
      emCtx.fillRect(sideMargin, y + 1, usableW, 3);
      emCtx.restore();
    }
  }

  // Signature Qianjiang New City vertical LED light-show bands along left & right edges
  const ledBands = [
    { x: 5, w: 6, c1: style.ledPrimary, c2: style.ledSecondary },
    { x: size - 11, w: 6, c1: style.ledSecondary, c2: style.ledPrimary },
  ];

  for (const band of ledBands) {
    const ledGrad = mapCtx.createLinearGradient(0, 0, 0, size);
    ledGrad.addColorStop(0, band.c1);
    ledGrad.addColorStop(0.5, band.c2);
    ledGrad.addColorStop(1, band.c1);

    mapCtx.fillStyle = ledGrad;
    mapCtx.fillRect(band.x, 0, band.w, size);

    emCtx.save();
    emCtx.shadowColor = band.c1;
    emCtx.shadowBlur = 10;
    emCtx.fillStyle = ledGrad;
    emCtx.fillRect(band.x, 0, band.w, size);
    emCtx.restore();

    // Subtle LED pixel segmentation ticks
    emCtx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    for (let y = 0; y < size; y += 16) {
      emCtx.fillRect(band.x, y, band.w, 2);
    }
  }

  const result: SkyscraperTextureSet = {
    map: finalizeTexture(mapCanvas, { srgb: true, repeat: true, anisotropy: 8 }),
    emissiveMap: finalizeTexture(emCanvas, { srgb: true, repeat: true, anisotropy: 8 }),
  };
  skyscraperCache.set(idx, result);
  return result;
}

/**
 * Authentic Hefang Street whitewashed plaster wall (粉墙) with dark wood beams,
 * carved lattice windows (花窗) glowing warmly, and grey-blue Jiangnan brick trim (青砖).
 */
export function createJiangnanWallTexture(): THREE.CanvasTexture {
  if (jiangnanWallCache) return jiangnanWallCache;

  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = createRng(77123);

  // Base warm Jiangnan whitewashed lime plaster (粉墙)
  ctx.fillStyle = '#ece6da';
  ctx.fillRect(0, 0, size, size);

  // Subtle aged lime plaster patina & soft rain weathering streaks
  for (let i = 0; i < 65; i++) {
    const px = rand() * size;
    const py = 56 + rand() * 340;
    const r = 18 + rand() * 48;
    const g = ctx.createRadialGradient(px, py, 2, px, py, r);
    const tone = rand() > 0.5 ? 'rgba(182, 174, 158, 0.14)' : 'rgba(255, 252, 246, 0.18)';
    g.addColorStop(0, tone);
    g.addColorStop(1, 'rgba(236, 230, 218, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - r, py - r, r * 2, r * 2);
  }

  // Subtle vertical rain stains below the eaves
  for (let i = 0; i < 32; i++) {
    const sx = rand() * size;
    const sh = 30 + rand() * 90;
    const sg = ctx.createLinearGradient(sx, 58, sx, 58 + sh);
    sg.addColorStop(0, 'rgba(92, 90, 84, 0.22)');
    sg.addColorStop(1, 'rgba(92, 90, 84, 0)');
    ctx.fillStyle = sg;
    ctx.fillRect(sx, 58, 3 + rand() * 7, sh);
  }

  // Top charcoal tile eaves trim (黛瓦檐口) & dark timber fascia
  ctx.fillStyle = '#262b33';
  ctx.fillRect(0, 0, size, 34);
  for (let x = 0; x < size; x += 24) {
    ctx.fillStyle = '#363d48';
    ctx.beginPath();
    ctx.arc(x + 12, 34, 11, 0, Math.PI, false);
    ctx.fill();
    ctx.strokeStyle = '#181c22';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Dark lacquered timber horizontal eaves beam & dado beam
  const drawWoodBeam = (x: number, y: number, w: number, h: number): void => {
    const wg = ctx.createLinearGradient(x, y, x, y + h);
    wg.addColorStop(0, '#4a2e20');
    wg.addColorStop(0.5, '#362016');
    wg.addColorStop(1, '#25150e');
    ctx.fillStyle = wg;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(20, 10, 6, 0.6)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
  };

  drawWoodBeam(0, 42, size, 18);
  drawWoodBeam(0, 386, size, 16);

  // Vertical dark timber columns dividing architectural bays
  for (const colX of [0, 246, size - 18]) {
    const cw = colX === 246 ? 20 : 18;
    const cg = ctx.createLinearGradient(colX, 0, colX + cw, 0);
    cg.addColorStop(0, '#2a1810');
    cg.addColorStop(0.5, '#462b1e');
    cg.addColorStop(1, '#24140d');
    ctx.fillStyle = cg;
    ctx.fillRect(colX, 42, cw, 360);
  }

  // Traditional carved lattice windows (花窗) glowing warmly from within
  const windowCenters = [132, 384];
  for (const cx of windowCenters) {
    const winW = 128;
    const winH = 148;
    const wx = cx - winW * 0.5;
    const wy = 144;

    // Subtle soft amber spill on plaster around window
    const halo = ctx.createRadialGradient(cx, wy + winH * 0.5, 30, cx, wy + winH * 0.5, 108);
    halo.addColorStop(0, 'rgba(255, 186, 88, 0.28)');
    halo.addColorStop(1, 'rgba(255, 186, 88, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(cx - 110, wy - 40, 220, winH + 80);

    // Outer dark carved wood frame
    ctx.fillStyle = '#311d14';
    ctx.fillRect(wx - 8, wy - 8, winW + 16, winH + 16);

    // Warm paper-screen glowing interior (窗纸暖光)
    const glow = ctx.createRadialGradient(
      cx,
      wy + winH * 0.45,
      10,
      cx,
      wy + winH * 0.5,
      winW * 0.72,
    );
    glow.addColorStop(0, '#ffe39e');
    glow.addColorStop(0.55, '#f5a94c');
    glow.addColorStop(1, '#a85a24');
    ctx.fillStyle = glow;
    ctx.fillRect(wx, wy, winW, winH);

    // Traditional Song-style wooden latticework (花窗格栅)
    ctx.strokeStyle = '#331c13';
    ctx.lineWidth = 4;
    ctx.strokeRect(wx + 2, wy + 2, winW - 4, winH - 4);

    // Inner nested frame
    ctx.lineWidth = 3;
    ctx.strokeRect(wx + 14, wy + 14, winW - 28, winH - 28);

    // Vertical & horizontal muntins
    ctx.beginPath();
    ctx.moveTo(cx, wy);
    ctx.lineTo(cx, wy + winH);
    ctx.moveTo(wx, wy + winH * 0.5);
    ctx.lineTo(wx + winW, wy + winH * 0.5);
    ctx.stroke();

    // Central diamond lattice motif
    ctx.beginPath();
    ctx.moveTo(cx, wy + 16);
    ctx.lineTo(wx + winW - 16, wy + winH * 0.5);
    ctx.lineTo(cx, wy + winH - 16);
    ctx.lineTo(wx + 16, wy + winH * 0.5);
    ctx.closePath();
    ctx.stroke();

    // Corner step frets
    ctx.lineWidth = 2.5;
    for (const [fx, fy] of [
      [wx + 14, wy + 14],
      [wx + winW - 32, wy + 14],
      [wx + 14, wy + winH - 32],
      [wx + winW - 32, wy + winH - 32],
    ]) {
      ctx.strokeRect(fx, fy, 18, 18);
    }

    // Window sill ledge
    ctx.fillStyle = '#474f5c';
    ctx.fillRect(wx - 12, wy + winH + 6, winW + 24, 10);
  }

  // Bottom Jiangnan grey-blue brick plinth (青砖墙裙)
  const plinthY = 402;
  ctx.fillStyle = '#4c5460';
  ctx.fillRect(0, plinthY, size, size - plinthY);

  const brickH = 22;
  const brickW = 64;
  for (let row = 0; row * brickH < size - plinthY; row++) {
    const by = plinthY + row * brickH;
    const offset = (row % 2) * (brickW * 0.5);
    for (let x = -brickW; x < size + brickW; x += brickW) {
      const shade = Math.floor((rand() - 0.5) * 18);
      const r = 74 + shade;
      const g = 82 + shade;
      const b = 94 + shade;
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(x + offset + 2, by + 2, brickW - 3, brickH - 3);
    }
  }

  // Mortar lines & subtle damp moss near ground line
  const dampGrad = ctx.createLinearGradient(0, size - 26, 0, size);
  dampGrad.addColorStop(0, 'rgba(32, 46, 38, 0)');
  dampGrad.addColorStop(1, 'rgba(26, 40, 32, 0.45)');
  ctx.fillStyle = dampGrad;
  ctx.fillRect(0, size - 26, size, 26);

  jiangnanWallCache = finalizeTexture(canvas, { srgb: true, repeat: true, anisotropy: 8 });
  return jiangnanWallCache;
}

/**
 * Vibrant Chinese/bilingual neon signboard texture for Hangzhou landmarks and shops
 * (湖滨银泰 in77, 龙井茶庄, 河坊古街, 知味观, 片儿川, 钱江新城, 西湖游船, 改装喷漆坊, etc.).
 */
export function createShopSignTexture(
  text: string,
  bgColor: string,
  textColor: string,
  subText?: string,
): THREE.CanvasTexture {
  const key = `${text}|${bgColor}|${textColor}|${subText ?? ''}`;
  const cached = shopSignCache.get(key);
  if (cached) return cached;

  const width = 512;
  const height = 160;
  const { canvas, ctx } = makeCanvas(width, height);

  // Outer dark metallic housing
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, width, height);

  // Inner vibrant sign panel with deep edge vignette
  drawRoundedRectPath(ctx, 8, 8, width - 16, height - 16, 14);
  ctx.fillStyle = bgColor;
  ctx.fill();

  // Subtle vertical glossy acrylic gradient overlay
  const sheen = ctx.createLinearGradient(0, 8, 0, height - 8);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
  sheen.addColorStop(0.45, 'rgba(0, 0, 0, 0.08)');
  sheen.addColorStop(1, 'rgba(0, 0, 0, 0.36)');
  drawRoundedRectPath(ctx, 8, 8, width - 16, height - 16, 14);
  ctx.fillStyle = sheen;
  ctx.fill();

  // Glowing neon border frame
  ctx.save();
  drawRoundedRectPath(ctx, 13, 13, width - 26, height - 26, 10);
  ctx.strokeStyle = textColor;
  ctx.lineWidth = 4;
  ctx.shadowColor = textColor;
  ctx.shadowBlur = 16;
  ctx.stroke();

  // Bright core of neon border tube
  drawRoundedRectPath(ctx, 13, 13, width - 26, height - 26, 10);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.shadowBlur = 0;
  ctx.stroke();
  ctx.restore();

  // Decorative Jiangnan corner brackets
  ctx.strokeStyle = textColor;
  ctx.lineWidth = 2.5;
  const bLen = 14;
  const corners: Array<[number, number, number, number]> = [
    [24, 24, 1, 1],
    [width - 24, 24, -1, 1],
    [24, height - 24, 1, -1],
    [width - 24, height - 24, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * bLen);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * bLen, cy);
    ctx.stroke();
  }

  // Main title text (auto-fitted to avoid horizontal overflow)
  const maxTextW = width - 64;
  let fontSize = subText ? 54 : 66;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  while (fontSize > 24) {
    ctx.font = `900 ${fontSize}px ${FONT_STACK_CN}`;
    if (ctx.measureText(text).width <= maxTextW) break;
    fontSize -= 2;
  }

  const mainY = subText ? height * 0.41 : height * 0.52;

  // Dual-pass neon glow text
  ctx.save();
  ctx.font = `900 ${fontSize}px ${FONT_STACK_CN}`;
  ctx.shadowColor = textColor;
  ctx.shadowBlur = 20;
  ctx.fillStyle = textColor;
  ctx.fillText(text, width * 0.5, mainY);

  // Crisp bright highlight pass
  ctx.shadowBlur = 6;
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.28;
  ctx.fillText(text, width * 0.5, mainY);
  ctx.restore();

  // Optional bilingual / subtitle line
  if (subText) {
    let subSize = 23;
    while (subSize > 13) {
      ctx.font = `700 ${subSize}px ${FONT_STACK_CN}`;
      if (ctx.measureText(subText).width <= maxTextW) break;
      subSize -= 1;
    }

    // Subtle divider line
    ctx.save();
    ctx.strokeStyle = textColor;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(width * 0.2, height * 0.66);
    ctx.lineTo(width * 0.8, height * 0.66);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.font = `700 ${subSize}px ${FONT_STACK_CN}`;
    ctx.fillStyle = '#f5f8ff';
    ctx.shadowColor = textColor;
    ctx.shadowBlur = 8;
    ctx.fillText(subText, width * 0.5, height * 0.8);
    ctx.restore();
  }

  const tex = finalizeTexture(canvas, { srgb: true, repeat: false, anisotropy: 8 });
  shopSignCache.set(key, tex);
  return tex;
}

/**
 * Authentic Chinese license plate texture:
 * - 'ev': green gradient New Energy plate (浙A·D88888)
 * - 'blue': classic blue passenger plate (浙A·T6688)
 * - 'police': crisp white plate with red 警 (浙A·0110警)
 * - 'boat': navy & metallic gold West Lake marine plate (浙杭游·08)
 */
export function createLicensePlateTexture(
  plate: string,
  plateType: LicensePlateType,
): THREE.CanvasTexture {
  const key = `${plateType}|${plate}`;
  const cached = licensePlateCache.get(key);
  if (cached) return cached;

  const width = 512;
  const height = 160;
  const { canvas, ctx } = makeCanvas(width, height);

  // Plate silhouette background
  ctx.fillStyle = '#0e1117';
  ctx.fillRect(0, 0, width, height);

  drawRoundedRectPath(ctx, 6, 6, width - 12, height - 12, 14);
  if (plateType === 'ev') {
    const grad = ctx.createLinearGradient(0, 6, 0, height - 6);
    grad.addColorStop(0, '#f4fff7');
    grad.addColorStop(0.28, '#dcfce4');
    grad.addColorStop(0.65, '#3be072');
    grad.addColorStop(1, '#12b84d');
    ctx.fillStyle = grad;
  } else if (plateType === 'blue') {
    const grad = ctx.createLinearGradient(0, 6, 0, height - 6);
    grad.addColorStop(0, '#1965cf');
    grad.addColorStop(0.55, '#0f4aa3');
    grad.addColorStop(1, '#093478');
    ctx.fillStyle = grad;
  } else if (plateType === 'police') {
    const grad = ctx.createLinearGradient(0, 6, 0, height - 6);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#e8eef5');
    ctx.fillStyle = grad;
  } else {
    const grad = ctx.createLinearGradient(0, 6, 0, height - 6);
    grad.addColorStop(0, '#102c54');
    grad.addColorStop(0.55, '#0a1e3d');
    grad.addColorStop(1, '#061329');
    ctx.fillStyle = grad;
  }
  ctx.fill();

  // Inner embossed plate border
  drawRoundedRectPath(ctx, 14, 14, width - 28, height - 28, 10);
  if (plateType === 'ev') {
    ctx.strokeStyle = '#121820';
    ctx.lineWidth = 5;
  } else if (plateType === 'blue') {
    ctx.strokeStyle = '#eef4ff';
    ctx.lineWidth = 5;
  } else if (plateType === 'police') {
    ctx.strokeStyle = '#122238';
    ctx.lineWidth = 5;
  } else {
    ctx.strokeStyle = '#f2c34f';
    ctx.lineWidth = 5;
  }
  ctx.stroke();

  if (plateType === 'boat') {
    drawRoundedRectPath(ctx, 22, 22, width - 44, height - 44, 6);
    ctx.strokeStyle = 'rgba(242, 195, 79, 0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Mounting bolt rivets
  const rivetColor =
    plateType === 'blue'
      ? 'rgba(235, 244, 255, 0.75)'
      : plateType === 'boat'
        ? 'rgba(242, 195, 79, 0.8)'
        : 'rgba(25, 32, 42, 0.55)';
  ctx.fillStyle = rivetColor;
  for (const [rx, ry] of [
    [122, 26],
    [width - 122, 26],
    [122, height - 26],
    [width - 122, height - 26],
  ]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fit plate string
  const maxW = width - 70;
  let fontSize = 76;
  ctx.textBaseline = 'middle';
  while (fontSize > 34) {
    ctx.font = `900 ${fontSize}px ${FONT_STACK_PLATE}`;
    if (ctx.measureText(plate).width <= maxW) break;
    fontSize -= 2;
  }
  ctx.font = `900 ${fontSize}px ${FONT_STACK_PLATE}`;

  const centerY = height * 0.53;

  if (plateType === 'police' && plate.includes('警')) {
    // Render characters sequentially so '警' stands out in authentic police red
    const totalW = ctx.measureText(plate).width;
    let cursorX = (width - totalW) * 0.5;
    ctx.textAlign = 'left';
    for (const ch of plate) {
      ctx.fillStyle = ch === '警' ? '#e01b24' : '#101824';
      ctx.fillText(ch, cursorX, centerY);
      cursorX += ctx.measureText(ch).width;
    }
  } else {
    ctx.textAlign = 'center';
    if (plateType === 'ev') {
      ctx.fillStyle = '#0f1720';
    } else if (plateType === 'blue') {
      ctx.fillStyle = '#f8fbff';
    } else if (plateType === 'police') {
      ctx.fillStyle = '#101824';
    } else {
      ctx.fillStyle = '#ffe082';
    }
    ctx.fillText(plate, width * 0.5, centerY);
  }

  // Subtle top glossy highlight across plate
  const gloss = ctx.createLinearGradient(0, 8, 0, height * 0.45);
  gloss.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  gloss.addColorStop(1, 'rgba(255, 255, 255, 0)');
  drawRoundedRectPath(ctx, 10, 10, width - 20, height * 0.4, 10);
  ctx.fillStyle = gloss;
  ctx.fill();

  const tex = finalizeTexture(canvas, { srgb: true, repeat: false, anisotropy: 8 });
  licensePlateCache.set(key, tex);
  return tex;
}

/**
 * Stunt ramp asphalt deck with industrial hazard side borders and bright glowing
 * coral/cyan neon chevron boost arrows (>>>).
 */
export function createRampTexture(): THREE.CanvasTexture {
  if (rampCache) return rampCache;

  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = createRng(515099);

  // Dark grippy stunt asphalt base
  ctx.fillStyle = '#1a1e28';
  ctx.fillRect(0, 0, size, size);

  // Asphalt micro-grain
  const imgData = ctx.getImageData(0, 0, size, size);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (rand() - 0.5) * 18;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n + 2));
  }
  ctx.putImageData(imgData, 0, 0);

  // Subtle steel deck ribs
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  for (let y = 0; y < size; y += 32) {
    ctx.fillRect(36, y, size - 72, 3);
  }

  // Diagonal hazard stripes along left & right edges
  const stripW = 34;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, stripW, size);
  ctx.rect(size - stripW, 0, stripW, size);
  ctx.clip();

  ctx.fillStyle = '#11151d';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#ff9f1c';
  for (let y = -size; y < size * 2; y += 44) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y - 40);
    ctx.lineTo(size, y - 20);
    ctx.lineTo(0, y + 20);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Glowing side neon rails (cyan left, coral right)
  ctx.save();
  ctx.shadowBlur = 14;
  ctx.shadowColor = '#00f5d4';
  ctx.fillStyle = '#00f5d4';
  ctx.fillRect(stripW + 4, 0, 6, size);

  ctx.shadowColor = '#ff5a5f';
  ctx.fillStyle = '#ff5a5f';
  ctx.fillRect(size - stripW - 10, 0, 6, size);
  ctx.restore();

  // Three bold glowing neon chevron arrows pointing upwards along ramp launch axis
  const chevrons = [
    { tipY: 90, color: '#00f5d4' },
    { tipY: 235, color: '#ff5a5f' },
    { tipY: 380, color: '#00f5d4' },
  ];

  for (const chev of chevrons) {
    const cx = size * 0.5;
    const halfSpan = 152;
    const drop = 82;
    const thickness = 34;

    const drawChevronPath = (): void => {
      ctx.beginPath();
      ctx.moveTo(cx, chev.tipY);
      ctx.lineTo(cx + halfSpan, chev.tipY + drop);
      ctx.lineTo(cx + halfSpan, chev.tipY + drop + thickness);
      ctx.lineTo(cx, chev.tipY + thickness);
      ctx.lineTo(cx - halfSpan, chev.tipY + drop + thickness);
      ctx.lineTo(cx - halfSpan, chev.tipY + drop);
      ctx.closePath();
    };

    ctx.save();
    ctx.shadowColor = chev.color;
    ctx.shadowBlur = 26;
    ctx.fillStyle = chev.color;
    drawChevronPath();
    ctx.fill();

    // Inner bright white-hot core highlight
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - halfSpan + 14, chev.tipY + drop + thickness * 0.5);
    ctx.lineTo(cx, chev.tipY + thickness * 0.5);
    ctx.lineTo(cx + halfSpan - 14, chev.tipY + drop + thickness * 0.5);
    ctx.stroke();
    ctx.restore();
  }

  rampCache = finalizeTexture(canvas, { srgb: true, repeat: true, anisotropy: 12 });
  return rampCache;
}

/**
 * Seamless procedural water ripple normal map texture (periodic multi-octave wavelets)
 * for West Lake and Qiantang River surfaces.
 */
export function createWaterNormalTexture(): THREE.CanvasTexture {
  if (waterNormalCache) return waterNormalCache;

  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  // Periodic integer-frequency wavelets guarantee mathematically seamless tiling
  const waves: ReadonlyArray<{
    kx: number;
    ky: number;
    amp: number;
    phase: number;
  }> = [
    { kx: 2, ky: 1, amp: 0.34, phase: 0.4 },
    { kx: -1, ky: 3, amp: 0.28, phase: 1.7 },
    { kx: 4, ky: -2, amp: 0.2, phase: 2.9 },
    { kx: -3, ky: -4, amp: 0.16, phase: 0.8 },
    { kx: 6, ky: 3, amp: 0.12, phase: 4.1 },
    { kx: -5, ky: 6, amp: 0.1, phase: 2.2 },
    { kx: 9, ky: -4, amp: 0.075, phase: 5.0 },
    { kx: -8, ky: -7, amp: 0.065, phase: 1.1 },
    { kx: 13, ky: 5, amp: 0.045, phase: 3.6 },
    { kx: -11, ky: 12, amp: 0.04, phase: 0.3 },
  ];

  const twoPi = Math.PI * 2;
  const normalStrength = 0.22;

  for (let y = 0; y < size; y++) {
    const v = (y / size) * twoPi;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * twoPi;
      let dhdu = 0;
      let dhdv = 0;

      for (let i = 0; i < waves.length; i++) {
        const w = waves[i];
        const c = Math.cos(w.kx * u + w.ky * v + w.phase) * w.amp;
        dhdu += c * w.kx;
        dhdv += c * w.ky;
      }

      const nx = -dhdu * normalStrength;
      const ny = -dhdv * normalStrength;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  waterNormalCache = finalizeTexture(canvas, { srgb: false, repeat: true, anisotropy: 8 });
  return waterNormalCache;
}

/**
 * Rich Jiangnan parkland turf texture with subtle organic tonal variation
 * and wrap-safe fine grass-blade texture for West Lake parks & hills.
 */
export function createGrassTexture(): THREE.CanvasTexture {
  if (grassCache) return grassCache;

  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = createRng(884422);
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  // Periodic multi-scale organic color variation (100% seamless)
  const twoPi = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const v = (y / size) * twoPi;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * twoPi;
      const macro =
        Math.sin(u + 0.6) * Math.cos(v - 0.4) * 0.5 +
        Math.sin(2 * u - v + 1.2) * 0.3 +
        Math.cos(3 * u + 2 * v + 2.4) * 0.2;
      const grain = (rand() - 0.5) * 18;

      const idx = (y * size + x) * 4;
      data[idx] = Math.max(24, Math.min(110, Math.round(48 + macro * 13 + grain * 0.6)));
      data[idx + 1] = Math.max(60, Math.min(165, Math.round(108 + macro * 20 + grain)));
      data[idx + 2] = Math.max(26, Math.min(95, Math.round(54 + macro * 10 + grain * 0.5)));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // Subtle wrap-safe grass blade tufts & sunlit jade flecks
  for (let i = 0; i < 650; i++) {
    const bx = rand() * size;
    const by = rand() * size;
    const len = 3 + rand() * 5;
    const lean = (rand() - 0.5) * 3;
    ctx.strokeStyle =
      rand() > 0.45 ? 'rgba(116, 178, 92, 0.28)' : 'rgba(26, 62, 34, 0.26)';
    ctx.lineWidth = 1;

    // Draw wrapped across boundaries so tiling stays seamless
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = bx + ox;
        const py = by + oy;
        if (px < -10 || px > size + 10 || py < -10 || py > size + 10) continue;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + lean, py - len);
        ctx.stroke();
      }
    }
  }

  grassCache = finalizeTexture(canvas, { srgb: true, repeat: true, anisotropy: 8 });
  return grassCache;
}

/**
 * Convenience class facade wrapping all cached procedural textures for Hangzhou Vice VI.
 */
export class TextureAtlas {
  createRoadTexture(isBridge = false): THREE.CanvasTexture {
    return createRoadTexture(isBridge);
  }

  createSkyscraperTexture(variant: number): SkyscraperTextureSet {
    return createSkyscraperTexture(variant);
  }

  createJiangnanWallTexture(): THREE.CanvasTexture {
    return createJiangnanWallTexture();
  }

  createShopSignTexture(
    text: string,
    bgColor: string,
    textColor: string,
    subText?: string,
  ): THREE.CanvasTexture {
    return createShopSignTexture(text, bgColor, textColor, subText);
  }

  createLicensePlateTexture(
    plate: string,
    plateType: LicensePlateType,
  ): THREE.CanvasTexture {
    return createLicensePlateTexture(plate, plateType);
  }

  createRampTexture(): THREE.CanvasTexture {
    return createRampTexture();
  }

  createWaterNormalTexture(): THREE.CanvasTexture {
    return createWaterNormalTexture();
  }

  createGrassTexture(): THREE.CanvasTexture {
    return createGrassTexture();
  }

  disposeAll(): void {
    for (const tex of roadCache.values()) tex.dispose();
    roadCache.clear();

    for (const set of skyscraperCache.values()) {
      set.map.dispose();
      set.emissiveMap.dispose();
    }
    skyscraperCache.clear();

    if (jiangnanWallCache) {
      jiangnanWallCache.dispose();
      jiangnanWallCache = null;
    }

    for (const tex of shopSignCache.values()) tex.dispose();
    shopSignCache.clear();

    for (const tex of licensePlateCache.values()) tex.dispose();
    licensePlateCache.clear();

    if (rampCache) {
      rampCache.dispose();
      rampCache = null;
    }

    if (waterNormalCache) {
      waterNormalCache.dispose();
      waterNormalCache = null;
    }

    if (grassCache) {
      grassCache.dispose();
      grassCache = null;
    }
  }
}

export const textureAtlas = new TextureAtlas();

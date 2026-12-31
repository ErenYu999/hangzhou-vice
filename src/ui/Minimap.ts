import type { LandmarkDef, Language } from '../types';
import {
  COLLECTIBLES,
  GARAGES,
  LANDMARKS,
  ROADS,
  STUNT_RAMPS,
} from '../world/hangzhouData';

export interface MinimapActor {
  x: number;
  z: number;
  yaw: number;
  type: 'traffic' | 'patrol' | 'racer' | 'boat';
}

export interface MinimapTarget {
  x: number;
  z: number;
  color: string;
}

export interface MinimapRenderState {
  x: number;
  z: number;
  yaw: number;
  cameraYaw: number;
  target: MinimapTarget | null;
  actors: MinimapActor[];
  collectedJades: string[];
  wantedStars?: number;
}

const RADAR_LOGICAL_SIZE = 210;
const FULLMAP_LOGICAL_W = 640;
const FULLMAP_LOGICAL_H = 480;

// Full-map world bounds encompassing West Lake (-415) through Big Lotus (+515)
const WORLD_MIN_X = -430;
const WORLD_MAX_X = 525;
const WORLD_MIN_Z = -345;
const WORLD_MAX_Z = 405;

export class MinimapRenderer {
  private radarCanvas: HTMLCanvasElement | null;
  private radarCtx: CanvasRenderingContext2D | null;
  private fullCanvas: HTMLCanvasElement | null;
  private fullCtx: CanvasRenderingContext2D | null;

  private lang: Language = 'zh';
  private hoveredLandmarkId: string | null = null;
  private fullScale = 0.6;
  private fullOffsetX = 0;
  private fullOffsetY = 0;

  constructor(
    radarCanvas: HTMLCanvasElement | null,
    fullCanvas: HTMLCanvasElement | null
  ) {
    this.radarCanvas = radarCanvas;
    this.radarCtx = radarCanvas ? radarCanvas.getContext('2d') : null;
    this.fullCanvas = fullCanvas;
    this.fullCtx = fullCanvas ? fullCanvas.getContext('2d') : null;

    this.configureHiDPI();
    this.computeFullMapTransform();
  }

  public setLanguage(lang: Language): void {
    this.lang = lang;
  }

  public setHoveredLandmark(id: string | null): void {
    this.hoveredLandmarkId = id;
  }

  private configureHiDPI(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.radarCanvas && this.radarCtx) {
      this.radarCanvas.width = Math.round(RADAR_LOGICAL_SIZE * dpr);
      this.radarCanvas.height = Math.round(RADAR_LOGICAL_SIZE * dpr);
      this.radarCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if (this.fullCanvas && this.fullCtx) {
      this.fullCanvas.width = Math.round(FULLMAP_LOGICAL_W * dpr);
      this.fullCanvas.height = Math.round(FULLMAP_LOGICAL_H * dpr);
      this.fullCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  private computeFullMapTransform(): void {
    const pad = 22;
    const spanX = WORLD_MAX_X - WORLD_MIN_X;
    const spanZ = WORLD_MAX_Z - WORLD_MIN_Z;
    this.fullScale = Math.min(
      (FULLMAP_LOGICAL_W - pad * 2) / spanX,
      (FULLMAP_LOGICAL_H - pad * 2) / spanZ
    );
    const drawnW = spanX * this.fullScale;
    const drawnH = spanZ * this.fullScale;
    this.fullOffsetX = (FULLMAP_LOGICAL_W - drawnW) * 0.5 - WORLD_MIN_X * this.fullScale;
    this.fullOffsetY = (FULLMAP_LOGICAL_H - drawnH) * 0.5 - WORLD_MIN_Z * this.fullScale;
  }

  private worldToFullX(wx: number): number {
    return this.fullOffsetX + wx * this.fullScale;
  }

  private worldToFullY(wz: number): number {
    return this.fullOffsetY + wz * this.fullScale;
  }

  /**
   * Hit-tests clickable landmarks on the full-screen Hangzhou map for instant Fast Travel.
   */
  public hitTestFullMap(clientX: number, clientY: number): LandmarkDef | null {
    if (!this.fullCanvas) return null;
    const rect = this.fullCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const lx = ((clientX - rect.left) / rect.width) * FULLMAP_LOGICAL_W;
    const ly = ((clientY - rect.top) / rect.height) * FULLMAP_LOGICAL_H;

    let best: LandmarkDef | null = null;
    let bestDistSq = 22 * 22; // generous 22px click radius in logical map space

    for (const lm of LANDMARKS) {
      const mx = this.worldToFullX(lm.x);
      const my = this.worldToFullY(lm.z);
      const dx = lx - mx;
      const dy = ly - my;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = lm;
      }
    }

    return best;
  }

  /**
   * Renders the rotating live GTA radar minimap (#minimap-canvas).
   */
  public renderRadar(state: MinimapRenderState): void {
    const ctx = this.radarCtx;
    if (!ctx) return;

    const size = RADAR_LOGICAL_SIZE;
    const cx = size * 0.5;
    const cy = size * 0.5;
    const scale = 0.72; // px per meter (~290m visible diameter)
    const now = performance.now();
    const collectedSet = new Set(state.collectedJades);

    ctx.save();
    ctx.clearRect(0, 0, size, size);

    // Base obsidian map fill
    ctx.fillStyle = '#0d1520';
    ctx.fillRect(0, 0, size, size);

    // Rotating world layer (camera forward maps straight UP)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(state.cameraYaw - Math.PI);
    ctx.scale(scale, scale);
    ctx.translate(-state.x, -state.z);

    this.drawWorldGeography(ctx, false);
    this.drawRoads(ctx, false);

    // Subtle uncollected Jade pips
    for (const jade of COLLECTIBLES) {
      if (collectedSet.has(jade.id)) continue;
      ctx.fillStyle = 'rgba(255, 184, 108, 0.78)';
      ctx.beginPath();
      ctx.arc(jade.x, jade.z, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Garages (wrench badges)
    for (const g of GARAGES) {
      this.drawGarageMarker(ctx, g.x, g.z, 1 / scale, false);
    }

    // Subtle Landmark pins on radar
    for (const lm of LANDMARKS) {
      ctx.fillStyle = 'rgba(244, 246, 250, 0.45)';
      ctx.beginPath();
      ctx.arc(lm.x, lm.z, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Live actors (traffic, patrol, racers, boats)
    const patrolPhase = Math.floor(now / 180) % 2 === 0;
    for (const actor of state.actors) {
      if (actor.type === 'patrol') {
        // Patrol vision radius
        ctx.fillStyle = patrolPhase
          ? 'rgba(239, 68, 68, 0.14)'
          : 'rgba(59, 130, 246, 0.14)';
        ctx.beginPath();
        ctx.arc(actor.x, actor.z, 32, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = patrolPhase
          ? 'rgba(239, 68, 68, 0.45)'
          : 'rgba(59, 130, 246, 0.45)';
        ctx.lineWidth = 1.4 / scale;
        ctx.stroke();

        // Flashing patrol blip
        ctx.fillStyle = patrolPhase ? '#ef4444' : '#3b82f6';
        ctx.beginPath();
        ctx.arc(actor.x, actor.z, 4.6 / scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2 / scale;
        ctx.stroke();
      } else if (actor.type === 'racer') {
        ctx.fillStyle = '#ff6b4a';
        ctx.beginPath();
        ctx.arc(actor.x, actor.z, 4.2 / scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#10141c';
        ctx.lineWidth = 1.1 / scale;
        ctx.stroke();
      } else if (actor.type === 'boat') {
        ctx.fillStyle = 'rgba(30, 227, 207, 0.72)';
        ctx.beginPath();
        ctx.arc(actor.x, actor.z, 3 / scale, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(215, 226, 240, 0.48)';
        ctx.beginPath();
        ctx.arc(actor.x, actor.z, 2.4 / scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore(); // End world rotation

    // Active Mission Target Beacon + Edge Pointer when off-radar
    if (state.target) {
      const dx = state.target.x - state.x;
      const dz = state.target.z - state.z;
      const rx = scale * (-dx * Math.cos(state.cameraYaw) + dz * Math.sin(state.cameraYaw));
      const ry = -scale * (dx * Math.sin(state.cameraYaw) + dz * Math.cos(state.cameraYaw));
      const margin = 14;
      const maxExtent = cx - margin;
      const color = state.target.color || '#ffb86c';

      const inside = Math.abs(rx) <= maxExtent && Math.abs(ry) <= maxExtent;
      const pulse = (Math.sin(now * 0.007) + 1) * 0.5;

      if (inside) {
        const tx = cx + rx;
        const ty = cy + ry;
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.35 + pulse * 0.55;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(tx, ty, 6 + pulse * 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(tx, ty, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0a0e16';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        // Clamp onto rounded square perimeter & draw directional chevron
        const clampedScale = Math.min(
          maxExtent / Math.max(Math.abs(rx), 0.001),
          maxExtent / Math.max(Math.abs(ry), 0.001)
        );
        const ex = cx + rx * clampedScale;
        const ey = cy + ry * clampedScale;
        const angle = Math.atan2(ry, rx);

        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(angle);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(7, 0);
        ctx.lineTo(-5, -5);
        ctx.lineTo(-2.5, 0);
        ctx.lineTo(-5, 5);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#0a0e16';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Rotating North 'N' Badge on Radar Edge
    const northAngle = state.cameraYaw - Math.PI; // screen angle of world North (0, -1)
    const nx = Math.sin(northAngle);
    const ny = -Math.cos(northAngle);
    const edgeDist = cx - 12;
    const nScale = Math.min(
      edgeDist / Math.max(Math.abs(nx), 0.001),
      edgeDist / Math.max(Math.abs(ny), 0.001)
    );
    const badgeX = cx + nx * Math.min(nScale, edgeDist);
    const badgeY = cy + ny * Math.min(nScale, edgeDist);

    ctx.fillStyle = 'rgba(10, 14, 22, 0.88)';
    ctx.beginPath();
    ctx.arc(badgeX, badgeY, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#ffb86c';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', badgeX, badgeY + 0.5);

    // Subtle edge vignette inside radar
    const grad = ctx.createRadialGradient(cx, cy, size * 0.34, cx, cy, size * 0.65);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(6,10,16,0.45)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Wanted subtle red-blue rim pulse when active
    if (state.wantedStars && state.wantedStars > 0) {
      const flash = Math.floor(now / 260) % 2 === 0;
      ctx.strokeStyle = flash ? 'rgba(239, 68, 68, 0.65)' : 'rgba(59, 130, 246, 0.65)';
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
    }

    // Crisp Player Arrow centered at (cx, cy)
    this.drawPlayerArrow(ctx, cx, cy, state.cameraYaw - state.yaw, 1);

    ctx.restore();
  }

  /**
   * Renders the interactive full-screen Hangzhou map (#fullmap-canvas).
   */
  public renderFullMap(state: MinimapRenderState): void {
    const ctx = this.fullCtx;
    if (!ctx) return;

    const w = FULLMAP_LOGICAL_W;
    const h = FULLMAP_LOGICAL_H;
    const now = performance.now();
    const collectedSet = new Set(state.collectedJades);

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    // Obsidian base
    ctx.fillStyle = '#0b121c';
    ctx.fillRect(0, 0, w, h);

    // World space rendering (North-up)
    ctx.save();
    ctx.translate(this.fullOffsetX, this.fullOffsetY);
    ctx.scale(this.fullScale, this.fullScale);

    this.drawWorldGeography(ctx, true);
    this.drawRoads(ctx, true);

    // Stunt ramps subtle chevron ticks
    ctx.fillStyle = 'rgba(255, 107, 74, 0.55)';
    for (const ramp of STUNT_RAMPS) {
      ctx.save();
      ctx.translate(ramp.x, ramp.z);
      ctx.rotate(-ramp.rotationY);
      ctx.fillRect(-4, -7, 8, 14);
      ctx.restore();
    }

    // Uncollected Longjing Jade collectibles
    for (const jade of COLLECTIBLES) {
      if (collectedSet.has(jade.id)) continue;
      ctx.save();
      ctx.translate(jade.x, jade.z);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#ffb86c';
      ctx.fillRect(-4, -4, 8, 8);
      ctx.strokeStyle = '#0a0e16';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-4, -4, 8, 8);
      ctx.restore();
    }

    // Garages
    for (const g of GARAGES) {
      this.drawGarageMarker(ctx, g.x, g.z, 1 / this.fullScale, true);
    }

    // Live actors on full map
    const patrolPhase = Math.floor(now / 200) % 2 === 0;
    for (const actor of state.actors) {
      if (actor.type === 'patrol') {
        ctx.fillStyle = patrolPhase ? '#ef4444' : '#3b82f6';
        ctx.beginPath();
        ctx.arc(actor.x, actor.z, 5.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (actor.type === 'racer') {
        ctx.fillStyle = '#ff6b4a';
        ctx.beginPath();
        ctx.arc(actor.x, actor.z, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (actor.type === 'boat') {
        ctx.fillStyle = 'rgba(30, 227, 207, 0.65)';
        ctx.beginPath();
        ctx.arc(actor.x, actor.z, 3.8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(220, 230, 245, 0.32)';
        ctx.beginPath();
        ctx.arc(actor.x, actor.z, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore(); // Back to logical 640x480 screen coordinates for razor-sharp text & pins

    // Subtle District Watermarks
    this.drawDistrictWatermarks(ctx);

    // Active Mission Beacon
    if (state.target) {
      const tx = this.worldToFullX(state.target.x);
      const ty = this.worldToFullY(state.target.z);
      const pulse = (Math.sin(now * 0.006) + 1) * 0.5;
      const color = state.target.color || '#ffb86c';

      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.3 + pulse * 0.6;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tx, ty, 8 + pulse * 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(tx, ty, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0a0e16';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Explicit clean label offsets to prevent overlap in dense districts
    const labelOffsets: Record<
      string,
      { dx: number; dy: number; align: 'left' | 'center' | 'right' }
    > = {
      hubin_pier: { dx: -10, dy: -4, align: 'right' },
      hubin_in77: { dx: 10, dy: -10, align: 'left' },
      golden_globe: { dx: 0, dy: -16, align: 'center' },
      grand_theatre: { dx: 0, dy: 16, align: 'center' },
      civic_center: { dx: -6, dy: -14, align: 'center' },
    };

    // Pass 1: Clickable Landmark Pins
    for (const lm of LANDMARKS) {
      const lx = this.worldToFullX(lm.x);
      const ly = this.worldToFullY(lm.z);
      const isHovered = this.hoveredLandmarkId === lm.id;

      if (isHovered) {
        ctx.strokeStyle = '#ffb86c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(lx, ly, 13, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = isHovered ? '#ffb86c' : 'rgba(13, 20, 31, 0.92)';
      ctx.beginPath();
      ctx.arc(lx, ly, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isHovered ? '#ffffff' : 'rgba(30, 227, 207, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lm.icon, lx, ly + 0.5);
    }

    // Pass 2: Crisp Landmark Labels (non-hovered first, hovered on top)
    const orderedLandmarks = this.hoveredLandmarkId
      ? [
          ...LANDMARKS.filter((lm) => lm.id !== this.hoveredLandmarkId),
          ...LANDMARKS.filter((lm) => lm.id === this.hoveredLandmarkId),
        ]
      : LANDMARKS;

    for (const lm of orderedLandmarks) {
      const lx = this.worldToFullX(lm.x);
      const ly = this.worldToFullY(lm.z);
      const isHovered = this.hoveredLandmarkId === lm.id;
      const offset = labelOffsets[lm.id] ?? { dx: 0, dy: 17, align: 'center' as const };

      const label = this.lang === 'zh' ? lm.nameZh : lm.nameEn;
      ctx.font = isHovered
        ? '700 10.5px "Noto Sans SC", "Space Grotesk", sans-serif'
        : '600 9.5px "Noto Sans SC", "Space Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const metrics = ctx.measureText(label);
      const padX = 4;
      const pillW = metrics.width + padX * 2;
      const pillH = 13;
      const labelY = ly + offset.dy;

      let pillX: number;
      if (offset.align === 'right') {
        pillX = lx + offset.dx - pillW;
      } else if (offset.align === 'left') {
        pillX = lx + offset.dx;
      } else {
        pillX = lx + offset.dx - pillW * 0.5;
      }
      pillX = Math.max(6, Math.min(FULLMAP_LOGICAL_W - pillW - 6, pillX));

      ctx.fillStyle = isHovered ? 'rgba(10, 14, 22, 0.92)' : 'rgba(10, 14, 22, 0.8)';
      ctx.fillRect(pillX, labelY - pillH * 0.5, pillW, pillH);
      ctx.fillStyle = isHovered ? '#ffb86c' : 'rgba(244, 246, 250, 0.9)';
      ctx.fillText(label, pillX + pillW * 0.5, labelY + 0.5);
    }

    // Player Arrow on Full Map (North-up -> rotation = PI - yaw)
    const px = this.worldToFullX(state.x);
    const py = this.worldToFullY(state.z);
    this.drawPlayerArrow(ctx, px, py, Math.PI - state.yaw, 1.15);

    // Compass & Legend
    this.drawFullMapOverlay(ctx);

    ctx.restore();
  }

  private drawWorldGeography(ctx: CanvasRenderingContext2D, detailed: boolean): void {
    // Urban landmass tone
    ctx.fillStyle = '#141e2c';
    ctx.fillRect(-430, -345, 955, 750);

    // West Lake scenic green parklands around the lake & Leifeng hill
    ctx.fillStyle = 'rgba(22, 58, 52, 0.58)';
    ctx.beginPath();
    ctx.ellipse(-190, -10, 225, 255, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sunset Hill (Leifeng Pagoda)
    ctx.fillStyle = 'rgba(28, 72, 58, 0.82)';
    ctx.beginPath();
    ctx.arc(-128, 215, 62, 0, Math.PI * 2);
    ctx.fill();
    if (detailed) {
      ctx.strokeStyle = 'rgba(255, 184, 108, 0.2)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(-128, 215, 34, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Qianjiang CBD subtle architectural blocks tint
    ctx.fillStyle = 'rgba(30, 44, 66, 0.55)';
    ctx.fillRect(175, -220, 180, 365);

    // Hefang Ancient Street warm district tint
    ctx.fillStyle = 'rgba(64, 42, 34, 0.35)';
    ctx.fillRect(-8, 155, 178, 145);

    // Binjiang Hi-Tech tint
    ctx.fillStyle = 'rgba(26, 46, 62, 0.45)';
    ctx.fillRect(175, 165, 180, 215);

    // West Lake Water Basin (-188, -32), rx=165, rz=158
    ctx.fillStyle = '#0c3b4c';
    ctx.beginPath();
    ctx.ellipse(-188, -32, 165, 158, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(30, 227, 207, 0.34)';
    ctx.lineWidth = detailed ? 2.5 : 2;
    ctx.stroke();

    // Solitary Hill Island (-175, -135), rx=48, rz=28
    ctx.fillStyle = '#1b473e';
    ctx.beginPath();
    ctx.ellipse(-175, -135, 48, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(30, 227, 207, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Three Pools Mirroring the Moon (-155, +20)
    ctx.fillStyle = 'rgba(255, 184, 108, 0.42)';
    ctx.beginPath();
    ctx.arc(-155, 16, 4, 0, Math.PI * 2);
    ctx.arc(-162, 25, 4, 0, Math.PI * 2);
    ctx.arc(-148, 25, 4, 0, Math.PI * 2);
    ctx.fill();

    // Hubin Wooden Pier Deck
    ctx.fillStyle = '#334155';
    ctx.fillRect(-24, -46, 24, 28);

    // Qiantang River (x ∈ [368, 438])
    ctx.fillStyle = '#0b3648';
    ctx.fillRect(368, -360, 70, 780);
    ctx.strokeStyle = 'rgba(30, 227, 207, 0.32)';
    ctx.lineWidth = detailed ? 2.5 : 2;
    ctx.beginPath();
    ctx.moveTo(368, -360);
    ctx.lineTo(368, 420);
    ctx.moveTo(438, -360);
    ctx.lineTo(438, 420);
    ctx.stroke();

    // Landmark footprints: Golden Globe & Big Lotus
    ctx.fillStyle = 'rgba(255, 184, 108, 0.32)';
    ctx.beginPath();
    ctx.arc(295, -22, 19, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(30, 227, 207, 0.22)';
    ctx.beginPath();
    ctx.arc(478, 10, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  private drawRoads(ctx: CanvasRenderingContext2D, detailed: boolean): void {
    ctx.lineCap = 'round';

    // Non-bridge roads first
    for (const r of ROADS) {
      if (r.isBridge) continue;
      ctx.strokeStyle = '#0a1019';
      ctx.lineWidth = r.width + 4;
      ctx.beginPath();
      ctx.moveTo(r.x1, r.z1);
      ctx.lineTo(r.x2, r.z2);
      ctx.stroke();

      ctx.strokeStyle = detailed ? '#29374b' : '#2f3f56';
      ctx.lineWidth = r.width;
      ctx.beginPath();
      ctx.moveTo(r.x1, r.z1);
      ctx.lineTo(r.x2, r.z2);
      ctx.stroke();
    }

    // Bridges & Causeways on top of water
    for (const r of ROADS) {
      if (!r.isBridge) continue;
      ctx.strokeStyle = 'rgba(255, 184, 108, 0.45)';
      ctx.lineWidth = r.width + 4;
      ctx.beginPath();
      ctx.moveTo(r.x1, r.z1);
      ctx.lineTo(r.x2, r.z2);
      ctx.stroke();

      ctx.strokeStyle = '#3b4c63';
      ctx.lineWidth = r.width;
      ctx.beginPath();
      ctx.moveTo(r.x1, r.z1);
      ctx.lineTo(r.x2, r.z2);
      ctx.stroke();
    }
  }

  private drawGarageMarker(
    ctx: CanvasRenderingContext2D,
    x: number,
    z: number,
    invScale: number,
    detailed: boolean
  ): void {
    const r = (detailed ? 7.5 : 6) * invScale;
    ctx.save();
    ctx.translate(x, z);
    ctx.fillStyle = 'rgba(10, 14, 22, 0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1ee3cf';
    ctx.lineWidth = 1.6 * invScale;
    ctx.stroke();

    // Minimalist wrench cross/glyph
    ctx.strokeStyle = '#1ee3cf';
    ctx.lineWidth = 1.8 * invScale;
    ctx.beginPath();
    ctx.moveTo(-r * 0.42, r * 0.42);
    ctx.lineTo(r * 0.42, -r * 0.42);
    ctx.stroke();
    ctx.restore();
  }

  private drawPlayerArrow(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    rotation: number,
    scale: number
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.scale(scale, scale);

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -8.5);
    ctx.lineTo(6.2, 6.8);
    ctx.lineTo(0, 3.6);
    ctx.lineTo(-6.2, 6.8);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#0a0e16';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }

  private drawDistrictWatermarks(ctx: CanvasRenderingContext2D): void {
    const marks: { x: number; z: number; zh: string; en: string }[] = [
      { x: -188, z: -52, zh: '西湖', en: 'WEST LAKE' },
      { x: 126, z: 95, zh: '湖滨商圈', en: 'HUBIN' },
      { x: 41, z: 196, zh: '河坊古街', en: 'HEFANG' },
      { x: 312, z: -122, zh: '钱江新城 CBD', en: 'QIANJIANG CBD' },
      { x: 288, z: 358, zh: '滨江高新', en: 'BINJIANG' },
      { x: 403, z: -60, zh: '钱塘江', en: 'QIANTANG' },
    ];

    ctx.save();
    ctx.font = '700 10px "Space Grotesk", "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(235, 242, 252, 0.24)';

    for (const m of marks) {
      ctx.fillText(
        this.lang === 'zh' ? m.zh : m.en,
        this.worldToFullX(m.x),
        this.worldToFullY(m.z)
      );
    }
    ctx.restore();
  }

  private drawFullMapOverlay(ctx: CanvasRenderingContext2D): void {
    // North compass in top-left of map
    const cx = 26;
    const cy = 26;
    ctx.fillStyle = 'rgba(10, 14, 22, 0.82)';
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#ffb86c';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', cx, cy + 0.5);

    // Compact legend in bottom-left
    const items =
      this.lang === 'zh'
        ? [
            { color: '#ffffff', label: '当前位置' },
            { color: '#1ee3cf', label: '改装厂' },
            { color: '#ffb86c', label: '龙井秘匣' },
          ]
        : [
            { color: '#ffffff', label: 'Player' },
            { color: '#1ee3cf', label: 'Garage' },
            { color: '#ffb86c', label: 'Jade' },
          ];

    ctx.fillStyle = 'rgba(10, 14, 22, 0.82)';
    ctx.fillRect(10, FULLMAP_LOGICAL_H - 28, 225, 20);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.strokeRect(10, FULLMAP_LOGICAL_H - 28, 225, 20);

    let lx = 20;
    ctx.font = '600 10px "Noto Sans SC", "Space Grotesk", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const item of items) {
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(lx, FULLMAP_LOGICAL_H - 18, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(235, 240, 248, 0.82)';
      ctx.fillText(item.label, lx + 8, FULLMAP_LOGICAL_H - 17.5);
      lx += 72;
    }
  }
}

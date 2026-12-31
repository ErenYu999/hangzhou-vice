import * as THREE from 'three';
import type { VehicleSpec } from '../types';
import { createLicensePlateTexture } from '../world/textures';

export interface BuiltVehicleMesh {
  group: THREE.Group;
  bodyMaterials: THREE.MeshStandardMaterial[];
  wheels: THREE.Object3D[];
  frontWheelPivots: THREE.Object3D[];
  brakeLightMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  headlightBeam: THREE.Object3D | null;
  underglowMat: THREE.MeshBasicMaterial | null;
  sirenRedMat?: THREE.MeshStandardMaterial;
  sirenBlueMat?: THREE.MeshStandardMaterial;
}

// Cached UI-style vehicle decal, glass reflection, and soft-gradient headlight beam textures
let cachedTaxiSignTex: THREE.CanvasTexture | null = null;
let cachedPatrolDecalTex: THREE.CanvasTexture | null = null;
let cachedPatrolRearStripeTex: THREE.CanvasTexture | null = null;
let cachedGlassReflectionTex: THREE.CanvasTexture | null = null;
let cachedHeadlightPoolTex: THREE.CanvasTexture | null = null;
let cachedHeadlightShaftTex: THREE.CanvasTexture | null = null;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function getTaxiSignTexture(): THREE.CanvasTexture {
  if (cachedTaxiSignTex) return cachedTaxiSignTex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0d262b';
    ctx.fillRect(0, 0, 256, 96);
    ctx.fillStyle = '#ffe066';
    ctx.fillRect(6, 6, 244, 84);
    ctx.fillStyle = '#0c1c24';
    ctx.font = 'bold 34px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('空车  TAXI', 128, 50);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedTaxiSignTex = tex;
  return tex;
}

function getPatrolDecalTexture(): THREE.CanvasTexture {
  if (cachedPatrolDecalTex) return cachedPatrolDecalTex;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f4f7fb';
    ctx.fillRect(0, 0, 512, 128);
    // Deep navy interceptor stripe
    ctx.fillStyle = '#0c2142';
    ctx.fillRect(0, 82, 512, 46);
    // Gold-cyan accent line
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 74, 512, 8);
    // Crisp text
    ctx.fillStyle = '#0c2142';
    ctx.font = 'bold 46px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('公 安  PATROL', 256, 40);
    ctx.fillStyle = '#dbeafe';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('HANGZHOU INTERCEPTOR · 110', 256, 106);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedPatrolDecalTex = tex;
  return tex;
}

function getPatrolRearStripeTexture(): THREE.CanvasTexture {
  if (cachedPatrolRearStripeTex) return cachedPatrolRearStripeTex;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Deep interceptor navy base
    ctx.fillStyle = '#0b1e3b';
    ctx.fillRect(0, 0, 512, 64);

    // High-visibility retro-reflective diagonal chevron stripes (outward V-pattern)
    const stripeW = 24;
    ctx.save();
    for (let x = -64; x < 248; x += stripeW * 2) {
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath();
      ctx.moveTo(x, 64);
      ctx.lineTo(x + stripeW, 64);
      ctx.lineTo(x + stripeW + 26, 0);
      ctx.lineTo(x + 26, 0);
      ctx.closePath();
      ctx.fill();
    }
    for (let x = 264; x < 576; x += stripeW * 2) {
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath();
      ctx.moveTo(x, 64);
      ctx.lineTo(x + stripeW, 64);
      ctx.lineTo(x + stripeW - 26, 0);
      ctx.lineTo(x - 26, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Crisp reflective cyan-silver top & bottom pin-borders
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(0, 0, 512, 4);
    ctx.fillRect(0, 60, 512, 4);

    // Center tactical badge block ("公安 · 110")
    ctx.fillStyle = '#091830';
    ctx.fillRect(194, 4, 124, 56);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.strokeRect(196, 6, 120, 52);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 26px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('公安 110', 256, 33);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedPatrolRearStripeTex = tex;
  return tex;
}

function getGlassReflectionTexture(): THREE.CanvasTexture {
  if (cachedGlassReflectionTex) return cachedGlassReflectionTex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Deep automotive tinted sapphire-obsidian base with upper sky gradient
    const baseGrad = ctx.createLinearGradient(0, 0, 0, 256);
    baseGrad.addColorStop(0.0, '#1f4166');
    baseGrad.addColorStop(0.32, '#10243d');
    baseGrad.addColorStop(0.62, '#081322');
    baseGrad.addColorStop(1.0, '#0c1b2e');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, 256, 256);

    // Sharp angled automotive specular reflection bands (simulating skyline + sky sheen)
    ctx.save();
    ctx.translate(128, 128);
    ctx.rotate(-0.46);

    const sheen1 = ctx.createLinearGradient(-180, -34, -180, 22);
    sheen1.addColorStop(0.0, 'rgba(180, 232, 255, 0)');
    sheen1.addColorStop(0.35, 'rgba(180, 232, 255, 0.24)');
    sheen1.addColorStop(0.5, 'rgba(235, 248, 255, 0.42)');
    sheen1.addColorStop(0.68, 'rgba(140, 210, 255, 0.14)');
    sheen1.addColorStop(1.0, 'rgba(140, 210, 255, 0)');
    ctx.fillStyle = sheen1;
    ctx.fillRect(-200, -38, 400, 62);

    // Crisp secondary thin razor highlight
    const sheen2 = ctx.createLinearGradient(-180, 38, -180, 62);
    sheen2.addColorStop(0.0, 'rgba(255, 220, 200, 0)');
    sheen2.addColorStop(0.5, 'rgba(215, 238, 255, 0.22)');
    sheen2.addColorStop(1.0, 'rgba(215, 238, 255, 0)');
    ctx.fillStyle = sheen2;
    ctx.fillRect(-200, 38, 400, 24);
    ctx.restore();

    // Subtle dark ceramic frit border around glass perimeter
    ctx.strokeStyle = 'rgba(4, 8, 16, 0.72)';
    ctx.lineWidth = 14;
    ctx.strokeRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedGlassReflectionTex = tex;
  return tex;
}

function getHeadlightPoolTexture(): THREE.CanvasTexture {
  if (cachedHeadlightPoolTex) return cachedHeadlightPoolTex;
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(w, h);
    const data = img.data;
    for (let py = 0; py < h; py++) {
      // py = 0 -> near headlamp; py = h - 1 -> far ahead on asphalt
      const v = py / (h - 1);
      const nearIn = smoothstep(0.0, 0.085, v);
      const farOut = Math.pow(1 - v, 1.95);
      // Graceful beam expansion from focused lens out across road lane
      const halfWidth = 0.13 + Math.pow(v, 0.72) * 0.82;
      const coreThrow = Math.pow(1 - v, 1.4) * smoothstep(0.0, 0.055, v);

      for (let px = 0; px < w; px++) {
        const u = (px / (w - 1)) * 2 - 1;
        const lat = Math.abs(u) / halfWidth;
        let intensity = 0;
        if (lat < 1.0) {
          const latFalloff = Math.pow(1 - lat * lat, 2.2);
          const core = Math.exp(-lat * lat * 5.0) * coreThrow;
          intensity = Math.min(1, nearIn * farOut * latFalloff * 0.82 + core * 0.36);
        }

        const idx = (py * w + px) * 4;
        // Warm bright center near headlamp shifting subtly cooler toward outer atmospheric fade
        const warmth = (1 - v) * Math.max(0, 1 - lat);
        data[idx] = Math.round(230 + warmth * 25);
        data[idx + 1] = Math.round(244 + warmth * 11);
        data[idx + 2] = 255;
        data[idx + 3] = Math.round(intensity * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedHeadlightPoolTex = tex;
  return tex;
}

function getHeadlightShaftTexture(): THREE.CanvasTexture {
  if (cachedHeadlightShaftTex) return cachedHeadlightShaftTex;
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(w, h);
    const data = img.data;
    for (let py = 0; py < h; py++) {
      const v = py / (h - 1);
      const nearIn = smoothstep(0.0, 0.05, v);
      const farOut = Math.pow(1 - v, 2.45);
      const halfWidth = 0.09 + Math.pow(v, 0.84) * 0.8;

      for (let px = 0; px < w; px++) {
        const u = (px / (w - 1)) * 2 - 1;
        const lat = Math.abs(u) / halfWidth;
        let intensity = 0;
        if (lat < 1.0) {
          const latFalloff = Math.pow(1 - lat * lat, 2.5);
          intensity = Math.min(1, nearIn * farOut * latFalloff);
        }

        const idx = (py * w + px) * 4;
        data[idx] = 242;
        data[idx + 1] = 249;
        data[idx + 2] = 255;
        data[idx + 3] = Math.round(intensity * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedHeadlightShaftTex = tex;
  return tex;
}

interface WheelAssembly {
  pivot: THREE.Group;
  spinner: THREE.Group;
}

function createWheel(
  radius: number,
  width: number,
  rimColor: number,
  accentSpokeColor = 0x94a3b8,
): WheelAssembly {
  const pivot = new THREE.Group();
  const spinner = new THREE.Group();
  pivot.add(spinner);

  // Rubber tire (cylinder axis aligned along X)
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 16);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x16191f,
    roughness: 0.88,
    metalness: 0.08,
  });
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  spinner.add(tire);

  // Metallic rim barrel
  const rimGeo = new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, width + 0.015, 14);
  rimGeo.rotateZ(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    roughness: 0.25,
    metalness: 0.85,
  });
  const rim = new THREE.Mesh(rimGeo, rimMat);
  spinner.add(rim);

  // Crossed spokes so wheel rotation reads clearly at any speed
  const spokeMat = new THREE.MeshStandardMaterial({
    color: accentSpokeColor,
    roughness: 0.2,
    metalness: 0.9,
  });
  const spokeGeo1 = new THREE.BoxGeometry(width + 0.025, radius * 1.12, radius * 0.14);
  const spoke1 = new THREE.Mesh(spokeGeo1, spokeMat);
  spinner.add(spoke1);

  const spokeGeo2 = new THREE.BoxGeometry(width + 0.025, radius * 0.14, radius * 1.12);
  const spoke2 = new THREE.Mesh(spokeGeo2, spokeMat);
  spinner.add(spoke2);

  // Hub cap
  const hubGeo = new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width + 0.035, 10);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, spokeMat);
  spinner.add(hub);

  return { pivot, spinner };
}

function createLicensePlate(
  spec: VehicleSpec,
  plateW: number,
  plateH: number,
): THREE.Mesh {
  const tex = createLicensePlateTexture(spec.plate, spec.plateType);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.4,
    metalness: 0.15,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0.22,
  });
  const geo = new THREE.PlaneGeometry(plateW, plateH);
  return new THREE.Mesh(geo, mat);
}

function createHeadlightBeams(
  halfSpanX: number,
  frontZ: number,
  beamY: number,
  beamLength = 9.5,
  color = 0xfff4d6,
): THREE.Group {
  const beamGroup = new THREE.Group();
  beamGroup.name = 'headlightBeams';

  const poolTex = getHeadlightPoolTexture();
  const shaftTex = getHeadlightShaftTexture();

  const isDual = halfSpanX > 0.05;
  const poolWidth = isDual ? 3.5 : 2.9;
  const poolLength = beamLength * 1.18;
  const poolGeo = new THREE.PlaneGeometry(poolWidth, poolLength);
  // Map top of canvas (v=1, near lens) to z=0 and bottom (v=0, far fade) to z=+poolLength
  poolGeo.rotateX(-Math.PI / 2);
  poolGeo.translate(0, 0, poolLength * 0.5);

  const poolMat = new THREE.MeshBasicMaterial({
    color,
    map: poolTex,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  const shaftWidth = isDual ? 2.4 : 2.0;
  const shaftLength = beamLength * 0.68;
  const shaftGeo = new THREE.PlaneGeometry(shaftWidth, shaftLength);
  shaftGeo.rotateX(-Math.PI / 2);
  shaftGeo.translate(0, 0, shaftLength * 0.5);

  const shaftMat = new THREE.MeshBasicMaterial({
    color,
    map: shaftTex,
    transparent: true,
    opacity: 0.12,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Angle volumetric haze beam cleanly down from headlamp lens toward asphalt without clipping road
  const downAngle = Math.atan2(Math.max(0.12, beamY - 0.16), shaftLength);
  const offsets = isDual ? [-halfSpanX, halfSpanX] : [0];

  for (const ox of offsets) {
    const splayYaw = ox > 0 ? 0.035 : ox < 0 ? -0.035 : 0;

    // 1. Primary soft-gradient asphalt light-projection pool
    const poolMesh = new THREE.Mesh(poolGeo, poolMat);
    poolMesh.position.set(ox * 0.92, 0.085, frontZ - 0.12);
    poolMesh.rotation.y = splayYaw;
    poolMesh.renderOrder = 2;
    poolMesh.userData.opacityScale = 1.0;
    beamGroup.add(poolMesh);

    // 2. Subtle angled volumetric projection beam from headlamp onto asphalt
    const shaftMesh = new THREE.Mesh(shaftGeo, shaftMat);
    shaftMesh.position.set(ox, beamY - 0.02, frontZ + 0.04);
    shaftMesh.rotation.set(downAngle, splayYaw, 0);
    shaftMesh.renderOrder = 2;
    shaftMesh.userData.opacityScale = 0.44;
    beamGroup.add(shaftMesh);
  }

  beamGroup.visible = false;
  return beamGroup;
}

function createUnderglowPlane(
  width: number,
  length: number,
  color: number,
): { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial } {
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.35,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const geo = new THREE.PlaneGeometry(width * 1.12, length * 0.96);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.05;
  return { mesh, mat };
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  castShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addExhaustTip(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  length: number,
  outerMat: THREE.Material,
  innerMat: THREE.Material,
  glowRingMat?: THREE.Material,
): void {
  const outerGeo = new THREE.CylinderGeometry(radius, radius * 1.06, length, 10);
  outerGeo.rotateX(Math.PI / 2);
  const outer = new THREE.Mesh(outerGeo, outerMat);
  outer.position.set(x, y, z);
  parent.add(outer);

  const boreGeo = new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, length * 0.25, 10);
  boreGeo.rotateX(Math.PI / 2);
  const bore = new THREE.Mesh(boreGeo, innerMat);
  bore.position.set(x, y, z - length * 0.42);
  parent.add(bore);

  if (glowRingMat) {
    const ringGeo = new THREE.RingGeometry(radius * 0.72, radius * 0.94, 12);
    const ring = new THREE.Mesh(ringGeo, glowRingMat);
    ring.position.set(x, y, z - length * 0.515);
    ring.rotation.y = Math.PI;
    parent.add(ring);
  }
}

/**
 * Builds a distinctive, multi-part 3D Hangzhou vehicle facing +Z forward.
 */
export function buildVehicleMesh(
  spec: VehicleSpec,
  colorOverride?: number,
): BuiltVehicleMesh {
  const group = new THREE.Group();
  const chassis = new THREE.Group();
  chassis.name = 'chassis';
  group.add(chassis);

  const primaryHex = colorOverride ?? spec.primaryColor;
  const bodyMat = new THREE.MeshStandardMaterial({
    color: primaryHex,
    roughness: spec.type === 'weichi_gt' ? 0.2 : 0.32,
    metalness: spec.type === 'weichi_gt' ? 0.72 : 0.45,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    roughness: 0.45,
    metalness: 0.35,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x12161f,
    roughness: 0.62,
    metalness: 0.28,
  });

  const glassTex = getGlassReflectionTexture();
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: glassTex,
    emissive: 0x62a8d8,
    emissiveMap: glassTex,
    emissiveIntensity: 0.24,
    roughness: 0.06,
    metalness: 0.52,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdbe5f0,
    roughness: 0.16,
    metalness: 0.92,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf4fbff,
    emissive: 0xdcf4ff,
    emissiveIntensity: 1.2,
    roughness: 0.15,
    metalness: 0.1,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x991118,
    emissive: 0xff1e2d,
    emissiveIntensity: 0.8,
    roughness: 0.2,
    metalness: 0.15,
  });

  const bodyMaterials: THREE.MeshStandardMaterial[] = [bodyMat];
  const wheels: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Object3D[] = [];
  let headlightBeam: THREE.Object3D | null = null;
  let underglowMat: THREE.MeshBasicMaterial | null = null;
  let sirenRedMat: THREE.MeshStandardMaterial | undefined;
  let sirenBlueMat: THREE.MeshStandardMaterial | undefined;

  const mountFourWheels = (
    radius: number,
    width: number,
    trackHalfX: number,
    frontZ: number,
    rearZ: number,
    rimColor: number,
    spokeColor: number,
  ) => {
    const configs: Array<{ x: number; z: number; isFront: boolean }> = [
      { x: trackHalfX, z: frontZ, isFront: true },
      { x: -trackHalfX, z: frontZ, isFront: true },
      { x: trackHalfX, z: rearZ, isFront: false },
      { x: -trackHalfX, z: rearZ, isFront: false },
    ];
    for (const cfg of configs) {
      const w = createWheel(radius, width, rimColor, spokeColor);
      w.pivot.position.set(cfg.x, radius, cfg.z);
      group.add(w.pivot);
      wheels.push(w.spinner);
      if (cfg.isFront) {
        frontWheelPivots.push(w.pivot);
      }
    }
  };

  switch (spec.type) {
    case 'weichi_gt': {
      // Low-slung futuristic EV supercar (wedge nose, wide haunches, panoramic canopy, neon underglow)
      const sillMat = new THREE.MeshBasicMaterial({ color: 0x18f5ff });

      // Lower carbon splitter & side skirts
      addBox(chassis, 2.04, 0.14, 4.72, 0, 0.25, 0, darkTrimMat);
      // Main sculpted body tub
      addBox(chassis, 1.98, 0.44, 4.46, 0, 0.52, -0.04, bodyMat);
      // Wedge sloping front hood
      const hood = addBox(chassis, 1.82, 0.22, 1.55, 0, 0.66, 1.44, bodyMat);
      hood.rotation.x = 0.14;
      // Sculpted front & rear wide fender flares + muscular rear haunch tapers
      addBox(chassis, 0.28, 0.34, 1.15, 0.94, 0.62, 1.38, bodyMat);
      addBox(chassis, 0.28, 0.34, 1.15, -0.94, 0.62, 1.38, bodyMat);
      addBox(chassis, 0.32, 0.38, 1.35, 0.95, 0.67, -1.32, bodyMat);
      addBox(chassis, 0.32, 0.38, 1.35, -0.95, 0.67, -1.32, bodyMat);
      addBox(chassis, 0.26, 0.24, 0.42, 0.92, 0.72, -2.06, bodyMat, false);
      addBox(chassis, 0.26, 0.24, 0.42, -0.92, 0.72, -2.06, bodyMat, false);

      // Sleek fastback panoramic glass canopy
      const cabin = addBox(chassis, 1.54, 0.44, 1.85, 0, 0.96, -0.18, glassMat);
      cabin.castShadow = true;
      // Painted roof spine strip + aero shark-fin antenna
      addBox(chassis, 1.24, 0.07, 1.35, 0, 1.2, -0.22, bodyMat, false);
      const sharkFin = addBox(chassis, 0.04, 0.11, 0.24, 0, 1.26, -0.76, darkTrimMat, false);
      sharkFin.rotation.x = -0.24;

      // Sloped windshield & sharp reflective fastback rear glass
      const windshield = addBox(chassis, 1.5, 0.08, 0.92, 0, 0.95, 0.92, glassMat, false);
      windshield.rotation.x = 0.48;
      const rearGlass = addBox(chassis, 1.44, 0.08, 1.06, 0, 0.96, -1.32, glassMat, false);
      rearGlass.rotation.x = -0.34;
      // Sculpted body-colored fastback C-pillar buttresses framing the rear window
      const buttressL = addBox(chassis, 0.14, 0.15, 1.08, 0.76, 0.95, -1.34, bodyMat, false);
      buttressL.rotation.x = -0.34;
      const buttressR = addBox(chassis, 0.14, 0.15, 1.08, -0.76, 0.95, -1.34, bodyMat, false);
      buttressR.rotation.x = -0.34;
      // Stepped carbon aero engine-deck louvers over sloped rear glass
      const louverPositions = [-0.28, 0.0, 0.28];
      for (let i = 0; i < louverPositions.length; i++) {
        const lz = louverPositions[i];
        const louver = addBox(
          chassis,
          1.34 - i * 0.06,
          0.025,
          0.08,
          0,
          0.96 + lz * 0.333 + 0.05,
          -1.32 + lz * 0.943 - 0.015,
          darkTrimMat,
          false,
        );
        louver.rotation.x = -0.18;
      }

      // Aggressive GT carbon rear wing spoiler with sculpted endplates, cyan trim & 3rd brake LED
      const wingBlade = addBox(chassis, 1.98, 0.055, 0.36, 0, 1.11, -2.14, darkTrimMat);
      wingBlade.rotation.x = 0.07;
      addBox(chassis, 0.045, 0.21, 0.42, 0.99, 1.1, -2.14, darkTrimMat, false);
      addBox(chassis, 0.045, 0.21, 0.42, -0.99, 1.1, -2.14, darkTrimMat, false);
      addBox(chassis, 0.05, 0.028, 0.38, 1.0, 1.03, -2.14, sillMat, false);
      addBox(chassis, 0.05, 0.028, 0.38, -1.0, 1.03, -2.14, sillMat, false);
      // Twin aero struts with metallic mounting brackets
      addBox(chassis, 0.07, 0.36, 0.2, 0.56, 0.91, -2.08, darkTrimMat, false);
      addBox(chassis, 0.07, 0.36, 0.2, -0.56, 0.91, -2.08, darkTrimMat, false);
      addBox(chassis, 0.09, 0.05, 0.22, 0.56, 0.77, -2.08, chromeMat, false);
      addBox(chassis, 0.09, 0.05, 0.22, -0.56, 0.77, -2.08, chromeMat, false);
      // High-mount 3rd brake light strip tucked cleanly under wing
      addBox(chassis, 0.64, 0.028, 0.05, 0, 1.06, -2.29, brakeLightMat, false);

      // Glowing cyber tail-bar rear fascia (recessed gloss channel + dual-layer crimson blades + cyan EV accent)
      addBox(chassis, 1.94, 0.23, 0.1, 0, 0.66, -2.26, darkTrimMat, false);
      // Upper full-width crimson LED razor blade
      addBox(chassis, 1.88, 0.065, 0.06, 0, 0.7, -2.31, brakeLightMat, false);
      // Sculpted lower outer crimson C-claw wing bars + vertical outer fangs
      addBox(chassis, 0.46, 0.048, 0.06, 0.69, 0.605, -2.31, brakeLightMat, false);
      addBox(chassis, 0.46, 0.048, 0.06, -0.69, 0.605, -2.31, brakeLightMat, false);
      addBox(chassis, 0.06, 0.15, 0.06, 0.91, 0.655, -2.31, brakeLightMat, false);
      addBox(chassis, 0.06, 0.15, 0.06, -0.91, 0.655, -2.31, brakeLightMat, false);
      // Center glowing cyber-cyan EV light strip + metallic center emblem
      addBox(chassis, 0.84, 0.024, 0.05, 0, 0.61, -2.315, sillMat, false);
      addBox(chassis, 0.18, 0.032, 0.04, 0, 0.7, -2.335, chromeMat, false);

      // Rear bumper corner air-curtain aero vents with vertical metallic vanes
      addBox(chassis, 0.22, 0.18, 0.08, 0.87, 0.46, -2.28, darkTrimMat, false);
      addBox(chassis, 0.22, 0.18, 0.08, -0.87, 0.46, -2.28, darkTrimMat, false);
      addBox(chassis, 0.025, 0.16, 0.09, 0.86, 0.46, -2.3, chromeMat, false);
      addBox(chassis, 0.025, 0.16, 0.09, -0.86, 0.46, -2.3, chromeMat, false);

      // Crisp sculpted multi-fin rear diffuser + quad metallic cyber-plasma exhaust outlets
      addBox(chassis, 1.84, 0.21, 0.22, 0, 0.26, -2.3, accentMat, false);
      addBox(chassis, 1.76, 0.025, 0.12, 0, 0.365, -2.34, chromeMat, false);
      const gtStrakes = [-0.36, -0.18, 0, 0.18, 0.36];
      for (let i = 0; i < gtStrakes.length; i++) {
        addBox(chassis, 0.038, 0.2, 0.24, gtStrakes[i], 0.255, -2.32, darkTrimMat, false);
      }
      addBox(chassis, 0.035, 0.16, 0.2, 0.88, 0.25, -2.33, sillMat, false);
      addBox(chassis, 0.035, 0.16, 0.2, -0.88, 0.25, -2.33, sillMat, false);
      // Quad titanium/chrome circular exhaust ports with subtle cyan plasma accent rings
      addExhaustTip(chassis, 0.56, 0.27, -2.39, 0.056, 0.14, chromeMat, darkTrimMat, sillMat);
      addExhaustTip(chassis, 0.72, 0.27, -2.39, 0.056, 0.14, chromeMat, darkTrimMat, sillMat);
      addExhaustTip(chassis, -0.56, 0.27, -2.39, 0.056, 0.14, chromeMat, darkTrimMat, sillMat);
      addExhaustTip(chassis, -0.72, 0.27, -2.39, 0.056, 0.14, chromeMat, darkTrimMat, sillMat);

      // Sharp angular front LED DRLs
      addBox(chassis, 0.52, 0.09, 0.16, 0.64, 0.58, 2.25, headlightMat, false);
      addBox(chassis, 0.52, 0.09, 0.16, -0.64, 0.58, 2.25, headlightMat, false);
      // Center nose LED accent bar
      addBox(chassis, 0.68, 0.04, 0.08, 0, 0.52, 2.32, headlightMat, false);

      // Neon cyan side sill accent strips + underglow plane
      const glow = createUnderglowPlane(spec.width, spec.length, 0x00f2ff);
      underglowMat = glow.mat;
      group.add(glow.mesh);

      addBox(chassis, 0.05, 0.04, 2.35, 1.03, 0.22, 0, sillMat, false);
      addBox(chassis, 0.05, 0.04, 2.35, -1.03, 0.22, 0, sillMat, false);

      // Side mirrors
      addBox(chassis, 0.24, 0.09, 0.14, 1.04, 0.84, 0.52, bodyMat, false);
      addBox(chassis, 0.24, 0.09, 0.14, -1.04, 0.84, 0.52, bodyMat, false);

      // License plates (EV green 浙A·D88888)
      const frontPlate = createLicensePlate(spec, 0.56, 0.18);
      frontPlate.position.set(0, 0.36, 2.37);
      chassis.add(frontPlate);

      const rearPlate = createLicensePlate(spec, 0.56, 0.18);
      rearPlate.position.set(0, 0.47, -2.32);
      rearPlate.rotation.y = Math.PI;
      chassis.add(rearPlate);

      // Headlight night beams
      headlightBeam = createHeadlightBeams(0.64, 2.3, 0.56, 12.0, 0xd8f8ff);
      chassis.add(headlightBeam);

      // Sporty low-profile wheels
      mountFourWheels(0.35, 0.28, 0.94, 1.4, -1.36, 0x1f2937, 0x38f6ff);
      break;
    }

    case 'taxi': {
      // Iconic Hangzhou teal-and-silver classic sedan with glowing 空车 TAXI beacon
      // Silver lower cladding & bumpers
      addBox(chassis, 1.88, 0.24, 4.52, 0, 0.36, 0, accentMat);
      // Teal mid-body beltline
      addBox(chassis, 1.84, 0.44, 4.38, 0, 0.68, 0, bodyMat);
      // Contrasting silver racing/city side stripe
      addBox(chassis, 1.87, 0.09, 4.2, 0, 0.55, 0, accentMat, false);

      // Classic sedan cabin greenhouse
      addBox(chassis, 1.56, 0.54, 2.02, 0, 1.15, -0.1, glassMat);
      // Painted teal roof panel
      addBox(chassis, 1.52, 0.09, 1.72, 0, 1.44, -0.12, bodyMat);
      // Front & rear pillars
      addBox(chassis, 0.08, 0.52, 0.12, 0.76, 1.15, 0.85, bodyMat, false);
      addBox(chassis, 0.08, 0.52, 0.12, -0.76, 1.15, 0.85, bodyMat, false);
      addBox(chassis, 0.08, 0.52, 0.14, 0.76, 1.15, -1.04, bodyMat, false);
      addBox(chassis, 0.08, 0.52, 0.14, -0.76, 1.15, -1.04, bodyMat, false);

      // Glowing 空车 TAXI roof beacon
      const taxiTex = getTaxiSignTexture();
      const signMat = new THREE.MeshStandardMaterial({
        map: taxiTex,
        emissive: 0xffd54f,
        emissiveMap: taxiTex,
        emissiveIntensity: 1.55,
        roughness: 0.25,
      });
      const signBox = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.22, 0.28), [
        accentMat,
        accentMat,
        signMat,
        accentMat,
        signMat,
        signMat,
      ]);
      signBox.position.set(0, 1.58, 0.08);
      chassis.add(signBox);

      // Front grille, headlights, recessed rear taillights & chrome trunk trim
      addBox(chassis, 0.92, 0.22, 0.08, 0, 0.62, 2.24, darkTrimMat, false);
      addBox(chassis, 0.38, 0.16, 0.1, 0.66, 0.68, 2.22, headlightMat, false);
      addBox(chassis, 0.38, 0.16, 0.1, -0.66, 0.68, 2.22, headlightMat, false);
      addBox(chassis, 0.5, 0.22, 0.07, 0.64, 0.72, -2.18, darkTrimMat, false);
      addBox(chassis, 0.5, 0.22, 0.07, -0.64, 0.72, -2.18, darkTrimMat, false);
      addBox(chassis, 0.44, 0.16, 0.08, 0.64, 0.72, -2.21, brakeLightMat, false);
      addBox(chassis, 0.44, 0.16, 0.08, -0.64, 0.72, -2.21, brakeLightMat, false);
      addBox(chassis, 0.88, 0.035, 0.04, 0, 0.74, -2.21, chromeMat, false);
      // Lower rear diffuser valance & chrome tailpipe
      addBox(chassis, 1.72, 0.12, 0.12, 0, 0.25, -2.24, darkTrimMat, false);
      addExhaustTip(chassis, -0.58, 0.24, -2.29, 0.048, 0.12, chromeMat, darkTrimMat);

      // Side mirrors
      addBox(chassis, 0.2, 0.11, 0.12, 0.96, 0.96, 0.68, bodyMat, false);
      addBox(chassis, 0.2, 0.11, 0.12, -0.96, 0.96, 0.68, bodyMat, false);

      // Blue license plates (浙A·T6688)
      const frontPlate = createLicensePlate(spec, 0.52, 0.17);
      frontPlate.position.set(0, 0.38, 2.27);
      chassis.add(frontPlate);

      const rearPlate = createLicensePlate(spec, 0.52, 0.17);
      rearPlate.position.set(0, 0.52, -2.23);
      rearPlate.rotation.y = Math.PI;
      chassis.add(rearPlate);

      headlightBeam = createHeadlightBeams(0.64, 2.24, 0.66, 9.5, 0xfff0cc);
      chassis.add(headlightBeam);

      mountFourWheels(0.34, 0.22, 0.88, 1.34, -1.32, 0xcbd5e1, 0x64748b);
      break;
    }

    case 'escooter': {
      // Authentic Hangzhou electric moped (小电驴)!
      // Compact floorboard chassis
      addBox(chassis, 0.54, 0.14, 1.36, 0, 0.3, -0.05, accentMat);
      // Curved front leg shield fairing
      const shield = addBox(chassis, 0.6, 0.68, 0.22, 0, 0.66, 0.58, bodyMat);
      shield.rotation.x = -0.18;
      // Front mudguard
      addBox(chassis, 0.22, 0.08, 0.42, 0, 0.52, 0.72, bodyMat, false);
      // Rear body panels enclosing battery compartment
      addBox(chassis, 0.56, 0.36, 0.86, 0, 0.58, -0.45, bodyMat);
      // Thick padded dark cushion seat
      addBox(chassis, 0.46, 0.16, 0.78, 0, 0.84, -0.34, darkTrimMat);
      // Rear chrome grab rail / cargo rack
      addBox(chassis, 0.42, 0.05, 0.36, 0, 0.86, -0.88, chromeMat, false);

      // Steering column & handlebars (steers with front wheel!)
      const frontSteerPivot = new THREE.Group();
      frontSteerPivot.position.set(0, 0.25, 0.68);
      group.add(frontSteerPivot);
      frontWheelPivots.push(frontSteerPivot);

      // Front chunky scooter wheel inside steering pivot
      const frontWheel = createWheel(0.25, 0.16, 0x334155, 0xfbbf24);
      frontSteerPivot.add(frontWheel.pivot);
      wheels.push(frontWheel.spinner);

      // Fork tubes + handlebar stem attached to steering pivot
      addBox(frontSteerPivot, 0.06, 0.78, 0.06, 0.11, 0.38, -0.02, chromeMat, false);
      addBox(frontSteerPivot, 0.06, 0.78, 0.06, -0.11, 0.38, -0.02, chromeMat, false);
      // Handlebar crossbar + rubber grips
      addBox(frontSteerPivot, 0.84, 0.05, 0.05, 0, 0.82, -0.06, chromeMat, false);
      addBox(frontSteerPivot, 0.16, 0.07, 0.07, 0.38, 0.82, -0.06, darkTrimMat, false);
      addBox(frontSteerPivot, 0.16, 0.07, 0.07, -0.38, 0.82, -0.06, darkTrimMat, false);
      // Glowing digital speedo pod
      addBox(frontSteerPivot, 0.22, 0.12, 0.14, 0, 0.88, -0.04, accentMat, false);
      const dashScreenMat = new THREE.MeshBasicMaterial({ color: 0x38f6ff });
      addBox(frontSteerPivot, 0.16, 0.07, 0.02, 0, 0.89, -0.12, dashScreenMat, false);

      // Iconic glowing round LED headlight on front fairing
      const lampGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.09, 14);
      lampGeo.rotateX(Math.PI / 2);
      const lamp = new THREE.Mesh(lampGeo, headlightMat);
      lamp.position.set(0, 0.82, 0.72);
      chassis.add(lamp);

      // Cute wire-style front basket
      const basketMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.5,
        metalness: 0.6,
      });
      addBox(chassis, 0.38, 0.24, 0.28, 0, 0.62, 0.84, basketMat, false);
      addBox(chassis, 0.34, 0.2, 0.24, 0, 0.64, 0.84, accentMat, false);

      // Rear wheel (fixed)
      const rearWheel = createWheel(0.25, 0.16, 0x334155, 0xfbbf24);
      rearWheel.pivot.position.set(0, 0.25, -0.66);
      group.add(rearWheel.pivot);
      wheels.push(rearWheel.spinner);

      // Rear glowing red taillight & Hangzhou green EV scooter plate (杭州·09527)
      addBox(chassis, 0.24, 0.1, 0.07, 0, 0.74, -0.9, brakeLightMat, false);
      const rearPlate = createLicensePlate(spec, 0.34, 0.15);
      rearPlate.position.set(0, 0.52, -0.91);
      rearPlate.rotation.y = Math.PI;
      chassis.add(rearPlate);

      headlightBeam = createHeadlightBeams(0, 0.78, 0.8, 7.5, 0xfff8dc);
      chassis.add(headlightBeam);
      break;
    }

    case 'patrol': {
      // Crisp white & deep-navy Hangzhou Patrol Interceptor with roof red/blue lightbar
      // Deep navy lower chassis, hood, and trunk
      addBox(chassis, 1.98, 0.26, 4.78, 0, 0.38, 0, accentMat);
      // Crisp white mid-body doors & fenders
      addBox(chassis, 1.94, 0.46, 4.58, 0, 0.7, 0, bodyMat);
      // Navy interceptor hood & trunk inlays
      addBox(chassis, 1.48, 0.05, 1.42, 0, 0.94, 1.5, accentMat, false);
      addBox(chassis, 1.54, 0.05, 1.05, 0, 0.94, -1.72, accentMat, false);

      // Cabin greenhouse + white roof + crisp A/C pillars framing reflective glass
      addBox(chassis, 1.66, 0.54, 2.1, 0, 1.18, -0.1, glassMat);
      addBox(chassis, 1.6, 0.09, 1.82, 0, 1.47, -0.12, bodyMat);
      addBox(chassis, 0.09, 0.52, 0.14, 0.8, 1.18, 0.89, bodyMat, false);
      addBox(chassis, 0.09, 0.52, 0.14, -0.8, 1.18, 0.89, bodyMat, false);
      addBox(chassis, 0.1, 0.52, 0.16, 0.8, 1.18, -1.09, bodyMat, false);
      addBox(chassis, 0.1, 0.52, 0.16, -0.8, 1.18, -1.09, bodyMat, false);

      // Side door "公安 PATROL" livery decals
      const decalTex = getPatrolDecalTexture();
      const decalMat = new THREE.MeshStandardMaterial({
        map: decalTex,
        roughness: 0.35,
        metalness: 0.2,
      });
      const leftDecal = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 0.44), decalMat);
      leftDecal.position.set(0.98, 0.71, -0.05);
      leftDecal.rotation.y = Math.PI / 2;
      chassis.add(leftDecal);

      const rightDecal = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 0.44), decalMat);
      rightDecal.position.set(-0.98, 0.71, -0.05);
      rightDecal.rotation.y = -Math.PI / 2;
      chassis.add(rightDecal);

      // Clean sculpted aerodynamic roof LED red/blue police lightbar housing
      sirenRedMat = new THREE.MeshStandardMaterial({
        color: 0xff1e2d,
        emissive: 0xff1022,
        emissiveIntensity: 0.3,
        roughness: 0.15,
      });
      sirenBlueMat = new THREE.MeshStandardMaterial({
        color: 0x1e7aff,
        emissive: 0x1466ff,
        emissiveIntensity: 0.3,
        roughness: 0.15,
      });
      // Roof mounting stanchion feet + full-width dark aerodynamic base tray
      addBox(chassis, 0.14, 0.06, 0.28, 0.62, 1.52, -0.05, darkTrimMat, false);
      addBox(chassis, 0.14, 0.06, 0.28, -0.62, 1.52, -0.05, darkTrimMat, false);
      addBox(chassis, 1.48, 0.04, 0.3, 0, 1.55, -0.05, darkTrimMat, false);
      // Outer endcap pods + aerodynamic top shroud strip
      addBox(chassis, 0.11, 0.125, 0.29, 0.695, 1.615, -0.05, darkTrimMat, false);
      addBox(chassis, 0.11, 0.125, 0.29, -0.695, 1.615, -0.05, darkTrimMat, false);
      addBox(chassis, 1.46, 0.025, 0.14, 0, 1.685, -0.05, darkTrimMat, false);
      // Center white/graphite acoustic speaker & divider module
      addBox(chassis, 0.28, 0.13, 0.29, 0, 1.62, -0.05, bodyMat, false);
      addBox(chassis, 0.2, 0.075, 0.03, 0, 1.615, -0.195, darkTrimMat, false);
      addBox(chassis, 0.2, 0.075, 0.03, 0, 1.615, 0.095, darkTrimMat, false);
      // Red left LED pod & Blue right LED pod housed cleanly inside the bar frame
      addBox(chassis, 0.49, 0.11, 0.24, 0.395, 1.615, -0.05, sirenRedMat, false);
      addBox(chassis, 0.49, 0.11, 0.24, -0.395, 1.615, -0.05, sirenBlueMat, false);

      // Heavy-duty matte-black front push-bumper (bull bar)
      addBox(chassis, 1.46, 0.1, 0.12, 0, 0.54, 2.52, darkTrimMat);
      addBox(chassis, 1.46, 0.08, 0.1, 0, 0.78, 2.5, darkTrimMat, false);
      addBox(chassis, 0.1, 0.56, 0.14, 0.44, 0.62, 2.48, darkTrimMat, false);
      addBox(chassis, 0.1, 0.56, 0.14, -0.44, 0.62, 2.48, darkTrimMat, false);

      // Tactical headlights & recessed wide rear lightbar with reverse lamps
      addBox(chassis, 0.46, 0.14, 0.1, 0.68, 0.7, 2.34, headlightMat, false);
      addBox(chassis, 0.46, 0.14, 0.1, -0.68, 0.7, 2.34, headlightMat, false);
      addBox(chassis, 1.86, 0.19, 0.08, 0, 0.75, -2.28, darkTrimMat, false);
      addBox(chassis, 1.8, 0.1, 0.06, 0, 0.77, -2.315, brakeLightMat, false);
      addBox(chassis, 0.32, 0.038, 0.06, 0.58, 0.695, -2.315, headlightMat, false);
      addBox(chassis, 0.32, 0.038, 0.06, -0.58, 0.695, -2.315, headlightMat, false);

      // Sleek interceptor matte-black trunk lip spoiler
      addBox(chassis, 1.84, 0.055, 0.22, 0, 0.96, -2.2, darkTrimMat, false);

      // High-visibility retro-reflective rear bumper chevron stripes ("公安 110")
      const rearStripeTex = getPatrolRearStripeTexture();
      const rearStripeMat = new THREE.MeshStandardMaterial({
        map: rearStripeTex,
        emissive: 0xffffff,
        emissiveMap: rearStripeTex,
        emissiveIntensity: 0.32,
        roughness: 0.24,
        metalness: 0.35,
      });
      const rearBumperStripe = new THREE.Mesh(
        new THREE.PlaneGeometry(1.88, 0.14),
        rearStripeMat,
      );
      rearBumperStripe.position.set(0, 0.37, -2.402);
      rearBumperStripe.rotation.y = Math.PI;
      chassis.add(rearBumperStripe);

      // Lower tactical diffuser valance with strakes & dual brushed-chrome interceptor exhausts
      addBox(chassis, 1.8, 0.14, 0.14, 0, 0.23, -2.37, darkTrimMat, false);
      const patrolStrakes = [-0.24, 0, 0.24];
      for (let i = 0; i < patrolStrakes.length; i++) {
        addBox(chassis, 0.035, 0.13, 0.16, patrolStrakes[i], 0.225, -2.39, darkTrimMat, false);
      }
      addExhaustTip(chassis, 0.66, 0.23, -2.43, 0.054, 0.14, chromeMat, darkTrimMat);
      addExhaustTip(chassis, -0.66, 0.23, -2.43, 0.054, 0.14, chromeMat, darkTrimMat);

      // Whip antenna on rear quarter
      addBox(chassis, 0.025, 0.75, 0.025, -0.78, 1.32, -1.95, darkTrimMat, false);

      // Police license plates (浙A·0110警)
      const frontPlate = createLicensePlate(spec, 0.54, 0.18);
      frontPlate.position.set(0, 0.38, 2.41);
      chassis.add(frontPlate);

      const rearPlate = createLicensePlate(spec, 0.54, 0.18);
      rearPlate.position.set(0, 0.56, -2.31);
      rearPlate.rotation.y = Math.PI;
      chassis.add(rearPlate);

      headlightBeam = createHeadlightBeams(0.66, 2.36, 0.68, 11.5, 0xe8f6ff);
      chassis.add(headlightBeam);

      mountFourWheels(0.36, 0.25, 0.92, 1.44, -1.4, 0x181f2a, 0xcbd5e1);
      break;
    }

    case 'suv': {
      // Tall muscular luxury flagship EV SUV
      // Dark cladding lower body & running boards
      addBox(chassis, 2.18, 0.32, 5.04, 0, 0.48, 0, accentMat);
      addBox(chassis, 2.32, 0.08, 2.3, 0, 0.34, 0, darkTrimMat, false);
      // Tall muscular main body
      addBox(chassis, 2.12, 0.62, 4.92, 0, 0.92, 0, bodyMat);
      // Pronounced fender flares
      addBox(chassis, 0.18, 0.32, 1.12, 1.06, 0.64, 1.54, accentMat, false);
      addBox(chassis, 0.18, 0.32, 1.12, -1.06, 0.64, 1.54, accentMat, false);
      addBox(chassis, 0.18, 0.32, 1.12, 1.06, 0.64, -1.5, accentMat, false);
      addBox(chassis, 0.18, 0.32, 1.12, -1.06, 0.64, -1.5, accentMat, false);

      // Long luxury SUV greenhouse cabin + crisp rear D-pillars framing reflective rear window
      addBox(chassis, 1.88, 0.64, 2.95, 0, 1.5, -0.34, glassMat);
      addBox(chassis, 0.11, 0.62, 0.18, 0.9, 1.5, -1.75, bodyMat, false);
      addBox(chassis, 0.11, 0.62, 0.18, -0.9, 1.5, -1.75, bodyMat, false);
      // Floating roof cap
      addBox(chassis, 1.86, 0.1, 2.84, 0, 1.84, -0.36, bodyMat);
      // Metallic roof rails
      addBox(chassis, 0.07, 0.09, 2.55, 0.82, 1.92, -0.36, chromeMat, false);
      addBox(chassis, 0.07, 0.09, 2.55, -0.82, 1.92, -0.36, chromeMat, false);
      // Rear roof spoiler
      addBox(chassis, 1.82, 0.08, 0.28, 0, 1.84, -1.9, bodyMat, false);

      // Bold upright luxury grille + full-width split DRL bar
      addBox(chassis, 1.38, 0.42, 0.1, 0, 0.78, 2.48, darkTrimMat, false);
      for (let i = -2; i <= 2; i++) {
        addBox(chassis, 0.05, 0.36, 0.12, i * 0.25, 0.78, 2.5, chromeMat, false);
      }
      addBox(chassis, 1.96, 0.09, 0.1, 0, 1.08, 2.47, headlightMat, false);
      addBox(chassis, 0.38, 0.16, 0.1, 0.78, 0.84, 2.47, headlightMat, false);
      addBox(chassis, 0.38, 0.16, 0.1, -0.78, 0.84, 2.47, headlightMat, false);

      // Recessed full-width rear LED taillight channel + sculpted metallic skid diffuser & exhausts
      addBox(chassis, 2.02, 0.2, 0.08, 0, 1.04, -2.45, darkTrimMat, false);
      addBox(chassis, 1.98, 0.12, 0.08, 0, 1.04, -2.48, brakeLightMat, false);
      addBox(chassis, 1.86, 0.18, 0.14, 0, 0.37, -2.51, darkTrimMat, false);
      addBox(chassis, 1.56, 0.04, 0.12, 0, 0.46, -2.53, chromeMat, false);
      const suvStrakes = [-0.26, 0, 0.26];
      for (let i = 0; i < suvStrakes.length; i++) {
        addBox(chassis, 0.04, 0.15, 0.15, suvStrakes[i], 0.36, -2.54, chromeMat, false);
      }
      addExhaustTip(chassis, 0.68, 0.37, -2.57, 0.062, 0.14, chromeMat, darkTrimMat);
      addExhaustTip(chassis, -0.68, 0.37, -2.57, 0.062, 0.14, chromeMat, darkTrimMat);

      // Side mirrors
      addBox(chassis, 0.24, 0.14, 0.15, 1.12, 1.24, 0.82, bodyMat, false);
      addBox(chassis, 0.24, 0.14, 0.15, -1.12, 1.24, 0.82, bodyMat, false);

      // EV Green license plates (浙A·D66666)
      const frontPlate = createLicensePlate(spec, 0.56, 0.18);
      frontPlate.position.set(0, 0.48, 2.54);
      chassis.add(frontPlate);

      const rearPlate = createLicensePlate(spec, 0.56, 0.18);
      rearPlate.position.set(0, 0.68, -2.5);
      rearPlate.rotation.y = Math.PI;
      chassis.add(rearPlate);

      headlightBeam = createHeadlightBeams(0.76, 2.5, 0.84, 11.0, 0xf2f8ff);
      chassis.add(headlightBeam);

      mountFourWheels(0.43, 0.3, 1.02, 1.54, -1.5, 0x262f3d, 0xe2e8f0);
      break;
    }

    case 'speedboat': {
      // Sleek pointed-bow West Lake electric speedboat
      // Extruded pointed-bow hull profile in XZ plane, extruded upward along Y
      const hullShape = new THREE.Shape();
      hullShape.moveTo(0, 2.95); // sharp pointed bow at +Z
      hullShape.quadraticCurveTo(1.12, 1.65, 1.18, 0.15); // starboard flare
      hullShape.lineTo(1.06, -2.75); // stern right
      hullShape.lineTo(-1.06, -2.75); // flat transom stern
      hullShape.lineTo(-1.18, 0.15); // port flare
      hullShape.quadraticCurveTo(-1.12, 1.65, 0, 2.95);

      const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
        depth: 0.72,
        bevelEnabled: true,
        bevelThickness: 0.12,
        bevelSize: 0.08,
        bevelSegments: 2,
      });
      // Shape is in XY (x=width, y=length, z=depth). rotateX(+PI/2) maps bow (+Y) to +Z and depth (+Z) to -Y.
      hullGeo.rotateX(Math.PI / 2);
      hullGeo.translate(0, 0.56, 0);

      const hullMesh = new THREE.Mesh(hullGeo, bodyMat);
      hullMesh.castShadow = true;
      hullMesh.receiveShadow = true;
      chassis.add(hullMesh);

      // Coral-orange racing waterline stripe along hull sides
      const stripeGeo = new THREE.ExtrudeGeometry(hullShape, {
        depth: 0.15,
        bevelEnabled: false,
      });
      stripeGeo.rotateX(Math.PI / 2);
      stripeGeo.scale(1.025, 1.0, 1.015);
      stripeGeo.translate(0, 0.42, 0);
      const stripeMesh = new THREE.Mesh(stripeGeo, accentMat);
      chassis.add(stripeMesh);

      // Recessed luxury teak/dark cockpit deck
      const deckMat = new THREE.MeshStandardMaterial({
        color: 0x263242,
        roughness: 0.55,
        metalness: 0.25,
      });
      addBox(chassis, 1.66, 0.14, 2.55, 0, 0.62, -0.75, deckMat, false);

      // Swept wraparound tinted cyan windshield
      const windCenter = addBox(chassis, 1.62, 0.42, 0.1, 0, 0.92, 0.62, glassMat, false);
      windCenter.rotation.x = -0.52;
      const windLeft = addBox(chassis, 0.1, 0.36, 0.95, 0.82, 0.88, 0.14, glassMat, false);
      windLeft.rotation.y = 0.08;
      const windRight = addBox(chassis, 0.1, 0.36, 0.95, -0.82, 0.88, 0.14, glassMat, false);
      windRight.rotation.y = -0.08;

      // Steering console + glowing cyan helm display
      addBox(chassis, 1.48, 0.34, 0.48, 0, 0.78, 0.42, darkTrimMat, false);
      const helmScreenMat = new THREE.MeshBasicMaterial({ color: 0x2ef5d0 });
      addBox(chassis, 0.46, 0.16, 0.04, 0.32, 0.88, 0.17, helmScreenMat, false);

      // Twin bolstered sport seats (coral-orange + dark trim)
      addBox(chassis, 0.52, 0.52, 0.46, 0.42, 0.86, -0.35, accentMat, false);
      addBox(chassis, 0.52, 0.52, 0.46, -0.42, 0.86, -0.35, accentMat, false);
      // Rear sunpad lounge bench
      addBox(chassis, 1.56, 0.24, 0.82, 0, 0.74, -1.62, accentMat, false);

      // Glowing navigation lights: port red (+X? port is left = +X), starboard green (-X), bow spotlight
      const portMat = new THREE.MeshStandardMaterial({
        color: 0xff2233,
        emissive: 0xff2233,
        emissiveIntensity: 2.2,
      });
      const stbdMat = new THREE.MeshStandardMaterial({
        color: 0x18ff66,
        emissive: 0x18ff66,
        emissiveIntensity: 2.2,
      });
      addBox(chassis, 0.12, 0.1, 0.22, 0.76, 0.66, 1.55, portMat, false);
      addBox(chassis, 0.12, 0.1, 0.22, -0.76, 0.66, 1.55, stbdMat, false);
      // Bow white LED searchlight
      addBox(chassis, 0.34, 0.12, 0.14, 0, 0.64, 2.58, headlightMat, false);
      // Stern LED bar
      addBox(chassis, 1.38, 0.1, 0.08, 0, 0.62, -2.76, brakeLightMat, false);

      // Steerable rear electric outboard motor pod + spinning propeller
      const outboardPivot = new THREE.Group();
      outboardPivot.position.set(0, 0.42, -2.92);
      chassis.add(outboardPivot);
      frontWheelPivots.push(outboardPivot);

      addBox(outboardPivot, 0.34, 0.54, 0.46, 0, 0.34, -0.05, darkTrimMat);
      addBox(outboardPivot, 0.36, 0.12, 0.48, 0, 0.48, -0.05, accentMat, false);
      addBox(outboardPivot, 0.14, 0.65, 0.22, 0, -0.18, -0.06, darkTrimMat, false);

      const propGroup = new THREE.Group();
      propGroup.name = 'propeller';
      propGroup.position.set(0, -0.42, -0.22);
      outboardPivot.add(propGroup);
      addBox(propGroup, 0.42, 0.09, 0.04, 0, 0, 0, chromeMat, false);
      addBox(propGroup, 0.09, 0.42, 0.04, 0, 0, 0, chromeMat, false);

      // Boat registration plates on stern & hull sides (浙杭游·08)
      const sternPlate = createLicensePlate(spec, 0.66, 0.22);
      sternPlate.position.set(0.54, 0.42, -2.81);
      sternPlate.rotation.y = Math.PI;
      chassis.add(sternPlate);

      const leftBoatPlate = createLicensePlate(spec, 0.72, 0.22);
      leftBoatPlate.position.set(1.22, 0.46, 0.05);
      leftBoatPlate.rotation.y = Math.PI / 2;
      chassis.add(leftBoatPlate);

      const rightBoatPlate = createLicensePlate(spec, 0.72, 0.22);
      rightBoatPlate.position.set(-1.22, 0.46, 0.05);
      rightBoatPlate.rotation.y = -Math.PI / 2;
      chassis.add(rightBoatPlate);

      // Aqua under-hull neon water glow
      const glow = createUnderglowPlane(spec.width * 1.15, spec.length * 0.92, 0x00e5ff);
      glow.mesh.position.y = -0.02;
      underglowMat = glow.mat;
      group.add(glow.mesh);

      headlightBeam = createHeadlightBeams(0, 2.65, 0.64, 13.0, 0xe8fbff);
      chassis.add(headlightBeam);
      break;
    }
  }

  return {
    group,
    bodyMaterials,
    wheels,
    frontWheelPivots,
    brakeLightMat,
    headlightMat,
    headlightBeam,
    underglowMat,
    sirenRedMat,
    sirenBlueMat,
  };
}

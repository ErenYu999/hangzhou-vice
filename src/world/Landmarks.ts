import * as THREE from 'three';
import type { AABB } from '../types';
import { WATER_LEVEL } from './hangzhouData';
import { createShopSignTexture, createSkyscraperTexture } from './textures';

export interface LandmarkBuildResult {
  group: THREE.Group;
  colliders: AABB[];
  emissiveMaterials: THREE.MeshStandardMaterial[];
  update: (elapsed: number, nightFactor: number) => void;
}

interface FountainJetRef {
  column: THREE.Mesh;
  mist: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  angle: number;
  isInner: boolean;
  phase: number;
}

interface LotusPetalRef {
  mat: THREE.MeshStandardMaterial;
  angleIndex: number;
}

interface PoolGlowRef {
  coreMat: THREE.MeshStandardMaterial;
  reflectionMat: THREE.MeshBasicMaterial;
  phase: number;
}

interface ArchwayLanternRef {
  group: THREE.Group;
  phase: number;
}

/**
 * Helper to create a glowing MeshStandardMaterial and register it for nightFactor scaling.
 */
function makeGlowMat(
  emissiveList: THREE.MeshStandardMaterial[],
  params: THREE.MeshStandardMaterialParameters,
  baseIntensity = 0.65,
  nightIntensity = 2.2
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial(params);
  mat.userData.baseEmissive = baseIntensity;
  mat.userData.nightEmissive = nightIntensity;
  emissiveList.push(mat);
  return mat;
}

/**
 * Exact height profile for Broken Bridge matching hangzhouData.ts getTerrainHeightAt.
 */
function brokenBridgeY(x: number): number {
  const archDist = Math.abs(x - -58);
  if (archDist < 24) {
    const a = Math.cos((archDist / 24) * (Math.PI / 2));
    return 0.35 + a * 2.4;
  }
  return 0.35;
}

/**
 * Exact height profile for Qiantang Bridges matching hangzhouData.ts getTerrainHeightAt.
 */
function qiantangBridgeY(x: number): number {
  const bDist = Math.abs(x - 403);
  if (bDist < 48) {
    const a = Math.cos((bDist / 48) * (Math.PI / 2));
    return 0.4 + a * 4.2;
  }
  return 0.4;
}

/**
 * 1. 雷峰塔 Leifeng Pagoda at (-128, 11.5, 215) on Sunset Hill
 */
function buildLeifengPagoda(
  parent: THREE.Group,
  colliders: AABB[],
  emissiveMaterials: THREE.MeshStandardMaterial[]
): void {
  const g = new THREE.Group();
  g.position.set(-128, 11.5, 215);

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xb9aea0,
    roughness: 0.85,
    metalness: 0.05,
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({
    color: 0x6f675d,
    roughness: 0.9,
  });
  const timberMat = new THREE.MeshStandardMaterial({
    color: 0x5c231c,
    roughness: 0.65,
    metalness: 0.1,
  });
  const bronzeRoofMat = new THREE.MeshStandardMaterial({
    color: 0x3b332b,
    roughness: 0.45,
    metalness: 0.55,
  });
  const goldMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xf0be4a,
      emissive: 0xffb32c,
      emissiveIntensity: 0.55,
      metalness: 0.82,
      roughness: 0.22,
    },
    0.35,
    1.55
  );
  const warmWindowMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xffe4ad,
      emissive: 0xffa73b,
      emissiveIntensity: 1.1,
      roughness: 0.3,
    },
    0.75,
    2.6
  );
  const eaveUplightMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xffd584,
      emissive: 0xffa233,
      emissiveIntensity: 0.9,
      roughness: 0.4,
    },
    0.45,
    2.1
  );

  // Deep skirt pedestal embedded into Sunset Hill so it sits seamlessly on the slope
  const subFoundation = new THREE.Mesh(new THREE.CylinderGeometry(13.8, 15.6, 5.5, 8), darkStoneMat);
  subFoundation.position.y = -2.2;
  subFoundation.receiveShadow = true;
  g.add(subFoundation);

  // Main octagonal carved stone pedestal terrace
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 13.5, 4.2, 8), stoneMat);
  pedestal.position.y = 2.1;
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  g.add(pedestal);

  // Glowing uplight cornice around pedestal
  const pedestalGlow = new THREE.Mesh(new THREE.CylinderGeometry(12.35, 12.35, 0.32, 8), eaveUplightMat);
  pedestalGlow.position.y = 4.15;
  g.add(pedestalGlow);

  // Pedestal balustrade ring + north ceremonial steps facing West Lake (-Z)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.35, 0.55), stoneMat);
    post.position.set(Math.cos(a) * 11.7, 4.85, Math.sin(a) * 11.7);
    g.add(post);
  }
  const stairs = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.8, 5.5), stoneMat);
  stairs.position.set(0, 1.6, -13.2);
  stairs.rotation.x = 0.28;
  g.add(stairs);

  // 5 Tapered Octagonal Tiers
  const tierCount = 5;
  let currentY = 4.2;
  for (let t = 0; t < tierCount; t++) {
    const progress = t / (tierCount - 1);
    const coreRadius = 8.4 - progress * 2.8;
    const tierHeight = 5.4 - progress * 0.85;
    const eaveRadius = coreRadius + 3.1 - progress * 0.55;

    // Lacquered timber octagonal body
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(coreRadius * 0.96, coreRadius, tierHeight, 8),
      timberMat
    );
    body.position.y = currentY + tierHeight * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Warm-lit golden lattice window band wrapping the octagonal faces
    const windows = new THREE.Mesh(
      new THREE.CylinderGeometry(coreRadius * 0.99, coreRadius * 1.01, tierHeight * 0.52, 8),
      warmWindowMat
    );
    windows.position.y = currentY + tierHeight * 0.52;
    g.add(windows);

    // 8 dark vertical timber corner columns + balcony railing
    for (let c = 0; c < 8; c++) {
      const ang = (c / 8) * Math.PI * 2 + Math.PI / 8;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, tierHeight, 6), timberMat);
      col.position.set(Math.cos(ang) * (coreRadius + 0.12), currentY + tierHeight * 0.5, Math.sin(ang) * (coreRadius + 0.12));
      g.add(col);
    }

    // Balcony deck
    const balcony = new THREE.Mesh(
      new THREE.CylinderGeometry(coreRadius + 1.15, coreRadius + 1.05, 0.35, 8),
      timberMat
    );
    balcony.position.y = currentY + 0.2;
    g.add(balcony);

    // Warm uplight strip directly under the bronze eaves
    const underEaveLight = new THREE.Mesh(
      new THREE.CylinderGeometry(eaveRadius * 0.84, coreRadius * 1.04, 0.36, 8),
      eaveUplightMat
    );
    underEaveLight.position.y = currentY + tierHeight - 0.15;
    g.add(underEaveLight);

    // Sweeping wide bronze octagonal roof eave
    const roof = new THREE.Mesh(
      new THREE.CylinderGeometry(coreRadius * 0.86, eaveRadius, 1.55, 8),
      bronzeRoofMat
    );
    roof.position.y = currentY + tierHeight + 0.65;
    roof.castShadow = true;
    g.add(roof);

    // 8 Upturned corner ridge ornaments (飞檐翘角)
    for (let c = 0; c < 8; c++) {
      const ang = (c / 8) * Math.PI * 2 + Math.PI / 8;
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 2.1), goldMat);
      const rMid = eaveRadius * 0.92;
      ridge.position.set(Math.cos(ang) * rMid, currentY + tierHeight + 0.22, Math.sin(ang) * rMid);
      ridge.rotation.y = -ang + Math.PI / 2;
      ridge.rotation.x = -0.38;
      g.add(ridge);
    }

    currentY += tierHeight + 1.1;
  }

  // Steep octagonal top bronze pavilion roof
  const topRoof = new THREE.Mesh(new THREE.ConeGeometry(7.2, 5.2, 8), bronzeRoofMat);
  topRoof.position.y = currentY + 2.4;
  topRoof.castShadow = true;
  g.add(topRoof);

  // Golden Spire (塔刹)
  const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.55, 1.4, 8), goldMat);
  spireBase.position.y = currentY + 5.1;
  g.add(spireBase);

  const spireShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.45, 7.6, 10), goldMat);
  spireShaft.position.y = currentY + 9.2;
  g.add(spireShaft);

  // Stacked golden rings on spire
  for (let r = 0; r < 4; r++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75 - r * 0.12, 0.11, 8, 16), goldMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = currentY + 6.4 + r * 1.15;
    g.add(ring);
  }

  // Radiant golden finial orb at peak
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.72, 12, 12), warmWindowMat);
  orb.position.y = currentY + 13.3;
  g.add(orb);

  parent.add(g);

  // Collider strictly around pedestal (leaves jade_2 at (-128, 12.2, 192) completely accessible)
  colliders.push({
    minX: -140,
    maxX: -116,
    minZ: 203,
    maxZ: 227,
    maxY: 60,
    tag: 'leifeng_pagoda',
  });
}

/**
 * 2. 西湖断桥 Broken Bridge at (-58, 0, -135)
 */
function buildBrokenBridge(
  parent: THREE.Group,
  colliders: AABB[],
  emissiveMaterials: THREE.MeshStandardMaterial[]
): void {
  const g = new THREE.Group();
  const centerZ = -135;

  const whiteStoneMat = new THREE.MeshStandardMaterial({
    color: 0xe6e3dc,
    roughness: 0.72,
    metalness: 0.04,
  });
  const warmStoneMat = new THREE.MeshStandardMaterial({
    color: 0xd0cbc2,
    roughness: 0.8,
  });
  const lanternGlowMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xfff0cc,
      emissive: 0xffb84d,
      emissiveIntensity: 1.0,
      roughness: 0.2,
    },
    0.55,
    2.5
  );

  // Sculpted stone arch side walls & curved balustrades spanning x ∈ [-84, -32]
  const startX = -84;
  const endX = -32;
  const segments = 26;
  const stepX = (endX - startX) / segments;
  const railOffsetZ = 6.1;

  for (let i = 0; i < segments; i++) {
    const x0 = startX + i * stepX;
    const x1 = x0 + stepX;
    const xm = (x0 + x1) * 0.5;
    const y0 = brokenBridgeY(x0);
    const y1 = brokenBridgeY(x1);
    const ym = (y0 + y1) * 0.5;
    const segLen = Math.hypot(stepX, y1 - y0);
    const pitch = Math.atan2(y1 - y0, stepX);

    // Side stone curb & balustrade wall on north and south edges
    for (const side of [-1, 1]) {
      const zPos = centerZ + side * railOffsetZ;

      // Upper carved white stone handrail
      const rail = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.08, 0.92, 0.45), whiteStoneMat);
      rail.position.set(xm, ym + 0.46, zPos);
      rail.rotation.z = pitch;
      rail.castShadow = true;
      rail.receiveShadow = true;
      g.add(rail);

      // Stone spandrel fascia descending toward water (hollowed out in central arch x ∈ [-66, -50])
      const archDist = Math.abs(xm - -58);
      const bottomY = archDist < 9.5 ? Math.max(-1.2, WATER_LEVEL + Math.cos((archDist / 9.5) * (Math.PI / 2)) * 1.95) : -1.5;
      const wallH = Math.max(0.45, ym - bottomY);
      const spandrel = new THREE.Mesh(new THREE.BoxGeometry(stepX + 0.05, wallH, 0.72), warmStoneMat);
      spandrel.position.set(xm, bottomY + wallH * 0.5, centerZ + side * 5.85);
      g.add(spandrel);
    }

    // Underside stone arch vault lining the central water opening
    const archDist = Math.abs(xm - -58);
    if (archDist < 9.8) {
      const vaultY = WATER_LEVEL + Math.cos((archDist / 9.8) * (Math.PI / 2)) * 1.95;
      const vault = new THREE.Mesh(new THREE.BoxGeometry(stepX + 0.12, 0.4, 11.4), warmStoneMat);
      vault.position.set(xm, Math.min(ym - 0.25, vaultY), centerZ);
      g.add(vault);
    }
  }

  // Traditional carved stone pillars + warm glowing bollard lanterns along both sides
  const pillarCount = 11;
  for (let i = 0; i <= pillarCount; i++) {
    const px = startX + (i / pillarCount) * (endX - startX);
    const py = brokenBridgeY(px);
    const hasLantern = i % 2 === 0;

    for (const side of [-1, 1]) {
      const pz = centerZ + side * railOffsetZ;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.38, 0.62), whiteStoneMat);
      pillar.position.set(px, py + 0.69, pz);
      pillar.castShadow = true;
      g.add(pillar);

      if (hasLantern) {
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.3, 4), warmStoneMat);
        cap.position.set(px, py + 1.85, pz);
        cap.rotation.y = Math.PI / 4;
        g.add(cap);

        const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.36), lanternGlowMat);
        lantern.position.set(px, py + 1.52, pz);
        g.add(lantern);
      } else {
        const finial = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), whiteStoneMat);
        finial.position.set(px, py + 1.48, pz);
        g.add(finial);
      }
    }
  }

  // Iconic "断桥残雪" stone stele tablet perched off the northeast abutment (clear of roadway)
  const steleTex = createShopSignTexture('断桥残雪', '#2b241d', '#f5d487', 'BROKEN BRIDGE');
  const steleBase = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.9, 2.2), warmStoneMat);
  steleBase.position.set(-28, 0.45, centerZ - 9.2);
  g.add(steleBase);
  const steleBoard = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 2.2, 0.45),
    new THREE.MeshStandardMaterial({ map: steleTex, roughness: 0.5 })
  );
  steleBoard.position.set(-28, 2.0, centerZ - 9.2);
  g.add(steleBoard);

  parent.add(g);

  // Thin railing colliders OUTSIDE the 11m road (z ∈ [-140.5, -129.5] stays 100% open!)
  colliders.push(
    { minX: startX, maxX: endX, minZ: centerZ - 6.65, maxZ: centerZ - 5.75, maxY: 5, tag: 'broken_bridge_n' },
    { minX: startX, maxX: endX, minZ: centerZ + 5.75, maxZ: centerZ + 6.65, maxY: 5, tag: 'broken_bridge_s' }
  );
}

/**
 * 3. 三潭印月 Three Pools Mirroring the Moon around (-155, -0.35, 20)
 */
function buildThreePools(
  parent: THREE.Group,
  colliders: AABB[],
  emissiveMaterials: THREE.MeshStandardMaterial[]
): PoolGlowRef[] {
  const refs: PoolGlowRef[] = [];
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xa69f92,
    roughness: 0.85,
    metalness: 0.05,
  });
  const roofStoneMat = new THREE.MeshStandardMaterial({
    color: 0x7b756b,
    roughness: 0.8,
  });

  // Equilateral triangle around (-155, 20), leaving center (-154, 22) wide open for boats & jade_3
  const positions: Array<[number, number]> = [
    [-155, 5],
    [-168, 27.5],
    [-142, 27.5],
  ];

  positions.forEach(([px, pz], idx) => {
    const p = new THREE.Group();
    p.position.set(px, WATER_LEVEL, pz);

    // Submerged pedestal emerging from lake
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 2.05, 1.8, 6), stoneMat);
    base.position.y = 0.25;
    p.add(base);

    // Carved lotus collar
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.48, 0.75, 6), stoneMat);
    collar.position.y = 1.45;
    p.add(collar);

    // Sculpted hollow gourd/orb middle chamber
    const gourdBody = new THREE.Mesh(new THREE.SphereGeometry(1.22, 12, 10), stoneMat);
    gourdBody.scale.set(1, 0.92, 1);
    gourdBody.position.y = 2.65;
    p.add(gourdBody);

    // Glowing inner candle core + 5 iconic circular moon holes around the equator
    const coreMat = makeGlowMat(
      emissiveMaterials,
      {
        color: 0xfff2c2,
        emissive: 0xffb838,
        emissiveIntensity: 1.5,
        roughness: 0.2,
      },
      0.9,
      3.0
    );

    for (let h = 0; h < 5; h++) {
      const ang = (h / 5) * Math.PI * 2;
      const moonHole = new THREE.Mesh(new THREE.CircleGeometry(0.32, 12), coreMat);
      moonHole.position.set(Math.cos(ang) * 1.24, 2.65, Math.sin(ang) * 1.24);
      moonHole.lookAt(Math.cos(ang) * 5, 2.65, Math.sin(ang) * 5);
      p.add(moonHole);
    }

    // Hexagonal upturned stone canopy roof
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.85, 1.15, 6), roofStoneMat);
    roof.position.y = 4.05;
    p.add(roof);

    // Gourd finial spire
    const finialLower = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), stoneMat);
    finialLower.position.y = 4.82;
    p.add(finialLower);

    const finialUpper = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.9, 8), stoneMat);
    finialUpper.position.y = 5.55;
    p.add(finialUpper);

    // Shimmering warm golden water reflection halo directly beneath on the lake
    const reflectionMat = new THREE.MeshBasicMaterial({
      color: 0xffc857,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const reflection = new THREE.Mesh(new THREE.CircleGeometry(3.8, 20), reflectionMat);
    reflection.rotation.x = -Math.PI / 2;
    reflection.position.y = 0.08;
    p.add(reflection);

    parent.add(p);

    refs.push({ coreMat, reflectionMat, phase: idx * 2.1 });

    colliders.push({
      minX: px - 1.9,
      maxX: px + 1.9,
      minZ: pz - 1.9,
      maxZ: pz + 1.9,
      maxY: 6.5,
      tag: `three_pools_${idx}`,
    });
  });

  return refs;
}

/**
 * 4. 西湖音乐喷泉 West Lake Music Fountain at (-34, -0.2, -36)
 */
function buildMusicFountain(
  parent: THREE.Group,
  emissiveMaterials: THREE.MeshStandardMaterial[]
): FountainJetRef[] {
  const g = new THREE.Group();
  g.position.set(-34, -0.2, -36);

  const platformMat = new THREE.MeshStandardMaterial({
    color: 0x26323d,
    metalness: 0.65,
    roughness: 0.4,
  });
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(8.5, 0.45, 8, 32), platformMat);
  baseRing.rotation.x = Math.PI / 2;
  g.add(baseRing);

  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.35, 8, 24), platformMat);
  innerRing.rotation.x = Math.PI / 2;
  g.add(innerRing);

  // Glowing underwater LED accent ring
  const ledRingMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0x24f0e8,
      emissive: 0x1ee3cf,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    },
    0.75,
    2.6
  );
  const ledRing = new THREE.Mesh(new THREE.TorusGeometry(8.5, 0.16, 6, 32), ledRingMat);
  ledRing.rotation.x = Math.PI / 2;
  ledRing.position.y = 0.25;
  g.add(ledRing);

  // 16 Animated shimmering water jet columns (12 outer + 4 inner)
  const jets: FountainJetRef[] = [];
  const columnGeo = new THREE.CylinderGeometry(0.16, 0.42, 1, 8, 1, true);
  columnGeo.translate(0, 0.5, 0); // anchor bottom at y = 0 so scale.y grows upward cleanly!
  const mistGeo = new THREE.SphereGeometry(0.55, 8, 8);

  for (let i = 0; i < 16; i++) {
    const isInner = i >= 12;
    const idxInRing = isInner ? i - 12 : i;
    const countInRing = isInner ? 4 : 12;
    const radius = isInner ? 3.8 : 8.5;
    const angle = (idxInRing / countInRing) * Math.PI * 2;

    const jetMat = new THREE.MeshStandardMaterial({
      color: 0xbffcff,
      emissive: 0x1ef0e6,
      emissiveIntensity: 1.2,
      transparent: true,
      opacity: 0.72,
      roughness: 0.15,
      metalness: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const column = new THREE.Mesh(columnGeo, jetMat);
    column.position.set(Math.cos(angle) * radius, 0.1, Math.sin(angle) * radius);
    column.scale.y = isInner ? 10 : 7;
    g.add(column);

    const mist = new THREE.Mesh(mistGeo, jetMat);
    mist.position.set(Math.cos(angle) * radius, isInner ? 10.2 : 7.2, Math.sin(angle) * radius);
    g.add(mist);

    jets.push({
      column,
      mist,
      mat: jetMat,
      angle,
      isInner,
      phase: (i / 16) * Math.PI * 2,
    });
  }

  parent.add(g);
  return jets;
}

/**
 * 5. 杭州大金球 InterContinental Golden Globe at (295, 0, -22)
 */
function buildGoldenGlobe(
  parent: THREE.Group,
  colliders: AABB[],
  emissiveMaterials: THREE.MeshStandardMaterial[]
): THREE.MeshStandardMaterial {
  const g = new THREE.Group();
  g.position.set(295, 0, -22);

  const podiumMat = new THREE.MeshStandardMaterial({
    color: 0x3a3228,
    roughness: 0.45,
    metalness: 0.4,
  });
  const champagneMat = new THREE.MeshStandardMaterial({
    color: 0xc89a3c,
    roughness: 0.3,
    metalness: 0.75,
  });

  // Sweeping terraced circular podium base (radius 21.5m — completely clear of Fuchun Rd & jade_7!)
  const podiumLower = new THREE.Mesh(new THREE.CylinderGeometry(20.5, 22.0, 2.2, 32), podiumMat);
  podiumLower.position.y = 1.1;
  podiumLower.receiveShadow = true;
  g.add(podiumLower);

  const podiumUpper = new THREE.Mesh(new THREE.CylinderGeometry(18.5, 20.2, 3.8, 32), champagneMat);
  podiumUpper.position.y = 4.1;
  podiumUpper.castShadow = true;
  g.add(podiumUpper);

  // Sweeping entrance canopy ring
  const canopyRing = new THREE.Mesh(new THREE.TorusGeometry(20.8, 0.55, 8, 36), champagneMat);
  canopyRing.rotation.x = Math.PI / 2;
  canopyRing.position.y = 5.4;
  g.add(canopyRing);

  // Huge 34m-radius sculpted golden sphere centered at y = 34m
  // (At y = 8m vehicle clearance, horizontal radius is only 21.9m — zero overlap with Fuchun Rd or jade_7!)
  const sphereRadius = 34;
  const sphereCenterY = 34;

  const goldGlassMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xd9a12b,
      emissive: 0x7c4f0a,
      emissiveIntensity: 0.45,
      metalness: 0.82,
      roughness: 0.18,
    },
    0.25,
    1.05
  );

  const globe = new THREE.Mesh(new THREE.SphereGeometry(sphereRadius, 36, 26), goldGlassMat);
  globe.position.y = sphereCenterY;
  globe.castShadow = true;
  globe.receiveShadow = true;
  g.add(globe);

  // Horizontal glowing ribbed architectural rings hugging the sphere latitudes
  const ribGlowMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xffe08a,
      emissive: 0xffbe3b,
      emissiveIntensity: 1.1,
      metalness: 0.5,
      roughness: 0.25,
    },
    0.55,
    2.45
  );

  const bronzeRibMat = new THREE.MeshStandardMaterial({
    color: 0x4b3518,
    metalness: 0.78,
    roughness: 0.35,
  });

  const ringCount = 13;
  for (let i = 1; i < ringCount; i++) {
    // Latitude from -58° to +72°
    const lat = -1.02 + (i / ringCount) * 2.28;
    const ringR = Math.cos(lat) * (sphereRadius + 0.25);
    const ringY = sphereCenterY + Math.sin(lat) * sphereRadius;
    if (ringR < 5 || ringY < 6.5) continue;

    const isGlowing = i % 2 === 1;
    const rib = new THREE.Mesh(
      new THREE.TorusGeometry(ringR, isGlowing ? 0.36 : 0.46, 8, 48),
      isGlowing ? ribGlowMat : bronzeRibMat
    );
    rib.rotation.x = Math.PI / 2;
    rib.position.y = ringY;
    g.add(rib);
  }

  // 6 Vertical architectural structural meridian ribs
  for (let m = 0; m < 6; m++) {
    const meridian = new THREE.Mesh(new THREE.TorusGeometry(sphereRadius + 0.18, 0.28, 6, 40), bronzeRibMat);
    meridian.position.y = sphereCenterY;
    meridian.rotation.y = (m / 6) * Math.PI;
    g.add(meridian);
  }

  // Crown halo & aviation beacon at apex (y = 68m)
  const apexRing = new THREE.Mesh(new THREE.TorusGeometry(8.5, 0.35, 8, 28), ribGlowMat);
  apexRing.rotation.x = Math.PI / 2;
  apexRing.position.y = sphereCenterY + sphereRadius - 1.1;
  g.add(apexRing);

  const beaconMat = makeGlowMat(
    emissiveMaterials,
    { color: 0xff3b3b, emissive: 0xff2222, emissiveIntensity: 2.0 },
    1.0,
    3.0
  );
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), beaconMat);
  beacon.position.y = sphereCenterY + sphereRadius + 0.9;
  g.add(beacon);

  parent.add(g);

  // Collider strictly on ground podium footprint (Fuchun Rd edge is x=270, jade_7 is z=12)
  colliders.push({
    minX: 274,
    maxX: 316,
    minZ: -43,
    maxZ: -1,
    maxY: 68,
    tag: 'golden_globe',
  });

  return ribGlowMat;
}

/**
 * 6. 杭州大剧院 Hangzhou Grand Theatre at (295, 0, 86)
 */
function buildGrandTheatre(
  parent: THREE.Group,
  colliders: AABB[],
  emissiveMaterials: THREE.MeshStandardMaterial[]
): void {
  const g = new THREE.Group();
  g.position.set(295, 0, 86);

  const silverShellMat = new THREE.MeshStandardMaterial({
    color: 0xe7edf5,
    metalness: 0.72,
    roughness: 0.2,
    side: THREE.DoubleSide,
  });
  const poolWaterMat = new THREE.MeshStandardMaterial({
    color: 0x15a4b8,
    emissive: 0x0b5868,
    emissiveIntensity: 0.45,
    roughness: 0.12,
    metalness: 0.35,
  });
  const graniteMat = new THREE.MeshStandardMaterial({
    color: 0xc8ccd4,
    roughness: 0.7,
  });
  const glassFacadeMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0x8be9ff,
      emissive: 0x2fd6f0,
      emissiveIntensity: 0.9,
      roughness: 0.18,
      metalness: 0.45,
      transparent: true,
      opacity: 0.88,
    },
    0.5,
    2.1
  );
  const warmHallGlow = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xffdf9e,
      emissive: 0xffab3d,
      emissiveIntensity: 1.0,
      roughness: 0.25,
    },
    0.55,
    2.2
  );

  // Turquoise reflecting pool plaza encircling the theatre base
  const poolRim = new THREE.Mesh(new THREE.CylinderGeometry(23.5, 24.2, 0.55, 40), graniteMat);
  poolRim.position.y = 0.27;
  poolRim.receiveShadow = true;
  g.add(poolRim);

  const poolWater = new THREE.Mesh(new THREE.CircleGeometry(22.4, 40), poolWaterMat);
  poolWater.rotation.x = -Math.PI / 2;
  poolWater.position.y = 0.58;
  g.add(poolWater);

  // North grand walkway across the reflecting pool toward jade_8 (295, 54)
  const walkway = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.72, 12), graniteMat);
  walkway.position.set(0, 0.38, -19.5);
  g.add(walkway);

  // Glowing cyan pool rim ring
  const poolLed = new THREE.Mesh(new THREE.TorusGeometry(22.6, 0.2, 6, 48), glassFacadeMat);
  poolLed.rotation.x = Math.PI / 2;
  poolLed.position.y = 0.62;
  g.add(poolLed);

  // Interior glowing curved glass concert hall drum
  const hallGlass = new THREE.Mesh(new THREE.CylinderGeometry(14.5, 16.2, 13.5, 28), glassFacadeMat);
  hallGlass.position.set(-1.5, 7.2, 0);
  hallGlass.castShadow = true;
  g.add(hallGlass);

  // Warm golden concert hall core glowing inside the glass
  const innerHall = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 12.8, 10.5, 20), warmHallGlow);
  innerHall.position.set(-1.5, 6.2, 0);
  g.add(innerHall);

  // Iconic dramatic silver-white tilted CRESCENT MOON SHELL roof!
  // Crafted from a sculpted sweeping dome shell tilted toward the Qiantang River (+X)
  const crescentGroup = new THREE.Group();
  crescentGroup.position.set(0, 8.5, 0);
  crescentGroup.rotation.z = -0.44; // dramatic soaring tilt toward riverfront (+X)

  // Outer silver-titanium crescent carapace
  const shellGeo = new THREE.SphereGeometry(22.5, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.48);
  shellGeo.scale(1.08, 0.76, 0.94);
  const shell = new THREE.Mesh(shellGeo, silverShellMat);
  shell.castShadow = true;
  shell.receiveShadow = true;
  crescentGroup.add(shell);

  // Glowing illuminated crescent rim edge
  const crescentRim = new THREE.Mesh(new THREE.TorusGeometry(21.8, 0.45, 8, 48), glassFacadeMat);
  crescentRim.rotation.x = Math.PI / 2;
  crescentRim.scale.set(1.08, 0.94, 1);
  crescentRim.position.y = 0.4;
  crescentGroup.add(crescentRim);

  // Dramatic silver crescent moon horn arch crowning the roofline
  const moonArch = new THREE.Mesh(new THREE.TorusGeometry(19.2, 1.35, 10, 36, Math.PI * 1.15), silverShellMat);
  moonArch.rotation.y = Math.PI / 2;
  moonArch.rotation.z = -0.15;
  moonArch.position.set(3.2, 7.5, 0);
  crescentGroup.add(moonArch);

  g.add(crescentGroup);

  parent.add(g);

  // Clear of Fuchun Rd (270), jade_8 (295, 54), and ramp_theatre (325, 128)
  colliders.push({
    minX: 276,
    maxX: 316,
    minZ: 67,
    maxZ: 107,
    maxY: 32,
    tag: 'grand_theatre',
  });
}

/**
 * 7. 杭州市民中心 Civic Center at (222, 0, -130)
 */
function buildCivicCenter(
  parent: THREE.Group,
  colliders: AABB[],
  emissiveMaterials: THREE.MeshStandardMaterial[]
): void {
  const g = new THREE.Group();
  g.position.set(222, 0, -130);

  const skyTex = createSkyscraperTexture(1);
  const towerGlassMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xf2c86b,
      map: skyTex.map,
      emissive: 0xffc652,
      emissiveMap: skyTex.emissiveMap,
      emissiveIntensity: 0.95,
      metalness: 0.72,
      roughness: 0.22,
    },
    0.35,
    1.85
  );
  const goldFrameMat = new THREE.MeshStandardMaterial({
    color: 0xc9963a,
    metalness: 0.78,
    roughness: 0.28,
  });
  const skybridgeGlowMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xffe8a3,
      emissive: 0xffbe42,
      emissiveIntensity: 1.1,
      roughness: 0.2,
      metalness: 0.4,
    },
    0.5,
    2.2
  );
  const cyanAccentMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0x3ef5eb,
      emissive: 0x1ee3cf,
      emissiveIntensity: 1.1,
      roughness: 0.25,
    },
    0.5,
    2.3
  );

  // Twin curved golden-glass towers flanking the central civic plaza (x = -20 and x = +20)
  for (const side of [-1, 1]) {
    const tx = side * 20;
    const towerGroup = new THREE.Group();
    towerGroup.position.set(tx, 0, -2);

    // Curved elliptical golden tower core (height 60m)
    const core = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.8, 60, 18), towerGlassMat);
    core.scale.set(0.95, 1, 1.32);
    core.position.y = 30;
    core.castShadow = true;
    core.receiveShadow = true;
    towerGroup.add(core);

    // Sculpted architectural vertical golden fins wrapping the facade
    for (let f = 0; f < 6; f++) {
      const ang = (f / 6) * Math.PI * 2;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.65, 61, 1.4), goldFrameMat);
      fin.position.set(Math.cos(ang) * 8.1, 30.5, Math.sin(ang) * 10.8);
      fin.rotation.y = -ang;
      towerGroup.add(fin);
    }

    // Horizontal crown rings
    for (const ry of [18, 36, 54, 60]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(9.6, 0.38, 8, 28), ry === 60 ? skybridgeGlowMat : goldFrameMat);
      ring.rotation.x = Math.PI / 2;
      ring.scale.set(0.86, 1.18, 1);
      ring.position.y = ry;
      towerGroup.add(ring);
    }

    g.add(towerGroup);
  }

  // Elevated illuminated skybridge connecting the twin towers at y = 44m
  const bridgeBody = new THREE.Mesh(new THREE.BoxGeometry(44, 7.6, 12.5), towerGlassMat);
  bridgeBody.position.set(0, 44, -2);
  bridgeBody.castShadow = true;
  g.add(bridgeBody);

  // Glowing top and bottom horizontal light ribbons on the skybridge
  for (const offsetY of [-4.0, 4.0]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(45.2, 0.55, 13.1), offsetY > 0 ? skybridgeGlowMat : cyanAccentMat);
    strip.position.set(0, 44 + offsetY, -2);
    g.add(strip);
  }

  // Monumental rooftop circular halo ring ("天圆地方") crowning the skybridge
  const roofHalo = new THREE.Mesh(new THREE.TorusGeometry(19.5, 0.72, 10, 40), skybridgeGlowMat);
  roofHalo.rotation.x = Math.PI / 2;
  roofHalo.position.set(0, 61.5, -2);
  g.add(roofHalo);

  // Central inlaid plaza emblem on ground (drivable!)
  const emblem = new THREE.Mesh(new THREE.RingGeometry(6.5, 7.4, 32), cyanAccentMat);
  emblem.rotation.x = -Math.PI / 2;
  emblem.position.set(0, 0.08, -2);
  g.add(emblem);

  parent.add(g);

  // Colliders on the twin towers only — central underpass & jade_9 (222, -105) stay open!
  colliders.push(
    { minX: 193, maxX: 211, minZ: -144, maxZ: -120, maxY: 62, tag: 'civic_center_w' },
    { minX: 233, maxX: 251, minZ: -144, maxZ: -120, maxY: 62, tag: 'civic_center_e' }
  );
}

/**
 * 8. 杭州奥体中心“大莲花” Big Lotus Olympic Stadium at (480, 0, 10)
 */
function buildBigLotus(
  parent: THREE.Group,
  colliders: AABB[],
  emissiveMaterials: THREE.MeshStandardMaterial[]
): LotusPetalRef[] {
  const g = new THREE.Group();
  // Positioned at (486, 0, 10) so the massive 26m flared petals sit cleanly east of Olympic Blvd (x=460)
  // while jade_11 (468, 1.6, 10) sits unobstructed on the grand entrance plaza!
  g.position.set(486, 0, 10);

  const podiumMat = new THREE.MeshStandardMaterial({
    color: 0xd6dce5,
    roughness: 0.6,
    metalness: 0.15,
  });
  const pitchMat = new THREE.MeshStandardMaterial({
    color: 0x1e8f4e,
    emissive: 0x0c4524,
    emissiveIntensity: 0.65,
    roughness: 0.8,
  });
  const interiorRingMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xffffff,
      emissive: 0x5df7ff,
      emissiveIntensity: 1.5,
      roughness: 0.15,
    },
    0.85,
    2.9
  );

  // Sculpted tiered stadium base podium (radius 14.5m at ground so x=468 jade_11 is clear!)
  const podium = new THREE.Mesh(new THREE.CylinderGeometry(15.2, 14.5, 4.2, 36), podiumMat);
  podium.position.y = 2.1;
  podium.receiveShadow = true;
  g.add(podium);

  // Illuminated inner bowl wall & pitch
  const innerBowl = new THREE.Mesh(
    new THREE.CylinderGeometry(18.5, 13.5, 17, 32, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x26354a,
      emissive: 0x12263f,
      emissiveIntensity: 0.6,
      side: THREE.DoubleSide,
      roughness: 0.45,
    })
  );
  innerBowl.position.y = 12.2;
  g.add(innerBowl);

  const pitch = new THREE.Mesh(new THREE.CircleGeometry(12.5, 28), pitchMat);
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.y = 4.3;
  g.add(pitch);

  // Glowing interior stadium floodlight ring crowning the bowl
  const stadiumRing = new THREE.Mesh(new THREE.TorusGeometry(18.2, 0.72, 10, 48), interiorRingMat);
  stadiumRing.rotation.x = Math.PI / 2;
  stadiumRing.position.y = 20.5;
  g.add(stadiumRing);

  // Build sculpted curved lotus petal geometry (pointed lotus leaf silhouette curving outward & upward)
  const petalShape = new THREE.Shape();
  petalShape.moveTo(0, 0);
  petalShape.bezierCurveTo(2.4, 4.5, 3.2, 13.5, 0, 23.5);
  petalShape.bezierCurveTo(-3.2, 13.5, -2.4, 4.5, 0, 0);

  const petalGeo = new THREE.ExtrudeGeometry(petalShape, {
    depth: 0.42,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.12,
    bevelSegments: 2,
    curveSegments: 10,
  });

  // Bend the extruded petal slightly outward in a graceful lotus cup curve
  const posAttr = petalGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const py = posAttr.getY(i);
    const t = Math.max(0, Math.min(1, py / 23.5));
    // Cup outward then curl gently back inward near the petal tip
    const curveZ = Math.sin(t * Math.PI) * 5.2 - t * t * 1.4;
    posAttr.setZ(i, posAttr.getZ(i) + curveZ);
  }
  petalGeo.computeVertexNormals();

  // 28 Outer Curved Translucent Pearl-White Lotus Petals with animated LED pulse!
  const petalRefs: LotusPetalRef[] = [];
  const petalCount = 28;
  for (let i = 0; i < petalCount; i++) {
    const angle = (i / petalCount) * Math.PI * 2;
    const petalMat = new THREE.MeshStandardMaterial({
      color: 0xf4f7fc,
      emissive: 0x38d9f5,
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.28,
      transparent: true,
      opacity: 0.88,
    });

    const petal = new THREE.Mesh(petalGeo, petalMat);
    const pivot = new THREE.Group();
    pivot.rotation.y = angle;
    petal.position.set(0, 3.2, 14.2);
    petal.rotation.x = 0.26; // flare gracefully outward into iconic lotus bloom
    pivot.add(petal);
    g.add(pivot);

    petalRefs.push({ mat: petalMat, angleIndex: i });
  }

  // Inner staggered ring of 28 smaller warm-pearl petals for layered realism
  const innerPetalMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xf9fbff,
      emissive: 0xaad8ff,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.2,
      transparent: true,
      opacity: 0.82,
    },
    0.3,
    1.3
  );
  for (let i = 0; i < petalCount; i++) {
    const angle = ((i + 0.5) / petalCount) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.rotation.y = angle;
    const innerPetal = new THREE.Mesh(petalGeo, innerPetalMat);
    innerPetal.scale.set(0.76, 0.82, 0.8);
    innerPetal.position.set(0, 4.5, 13.0);
    innerPetal.rotation.x = 0.14;
    pivot.add(innerPetal);
    g.add(pivot);
  }

  parent.add(g);

  // Collider strictly on podium base so Olympic Blvd (x<=460) and jade_11 (468, 10) are completely clear!
  colliders.push({
    minX: 471.5,
    maxX: 501.5,
    minZ: -5.5,
    maxZ: 25.5,
    maxY: 28,
    tag: 'big_lotus',
  });

  return petalRefs;
}

/**
 * 9. 河坊街古牌坊 Hefang Street Archway + Hanging Red Lantern Strings along z = 232, x ∈ [10, 155]
 */
function buildHefangArchwaysAndLanterns(
  parent: THREE.Group,
  colliders: AABB[],
  emissiveMaterials: THREE.MeshStandardMaterial[]
): ArchwayLanternRef[] {
  const g = new THREE.Group();
  const streetZ = 232;

  const redWoodMat = new THREE.MeshStandardMaterial({
    color: 0x8f1d1d,
    roughness: 0.55,
    metalness: 0.08,
  });
  const darkTileMat = new THREE.MeshStandardMaterial({
    color: 0x262c34,
    roughness: 0.72,
    metalness: 0.15,
  });
  const stoneBaseMat = new THREE.MeshStandardMaterial({
    color: 0xc9c3b8,
    roughness: 0.82,
  });
  const goldTrimMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xf0be4a,
      emissive: 0xd9921e,
      emissiveIntensity: 0.5,
      metalness: 0.72,
      roughness: 0.28,
    },
    0.25,
    1.25
  );
  const redLanternMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xff3b2f,
      emissive: 0xff2c1a,
      emissiveIntensity: 1.35,
      roughness: 0.3,
    },
    0.85,
    2.85
  );
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9 });

  const plaqueTex = createShopSignTexture('河坊古街', '#7a1212', '#ffd966', 'HEFANG ANCIENT ST');
  const plaqueMat = makeGlowMat(
    emissiveMaterials,
    {
      map: plaqueTex,
      emissive: 0xffa633,
      emissiveMap: plaqueTex,
      emissiveIntensity: 0.75,
      roughness: 0.35,
    },
    0.45,
    1.65
  );

  // Build TWO ornate traditional archways spanning across Hefang Street (x = 20 and x = 100)
  // Pillars sit outside the 13m road (z = 232 ± 7.8 and ± 10.4), leaving full drivable clearance!
  for (const ax of [20, 100]) {
    const arch = new THREE.Group();
    arch.position.set(ax, 0, streetZ);

    for (const side of [-1, 1]) {
      // Inner main pillar & outer flanking pillar
      for (const [zOff, h] of [
        [side * 7.8, 10.2],
        [side * 10.6, 8.2],
      ]) {
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.82, 1.3, 8), stoneBaseMat);
        drum.position.set(0, 0.65, zOff);
        arch.add(drum);

        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, h, 10), redWoodMat);
        pillar.position.set(0, h * 0.5 + 0.8, zOff);
        pillar.castShadow = true;
        arch.add(pillar);
      }

      // Side bay lintel & upturned tiled roof
      const sideBeam = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 3.2), redWoodMat);
      sideBeam.position.set(0, 7.6, side * 9.2);
      arch.add(sideBeam);

      const sideRoof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.35, 4), darkTileMat);
      sideRoof.scale.set(0.75, 1, 1.35);
      sideRoof.rotation.y = Math.PI / 4;
      sideRoof.position.set(0, 9.2, side * 9.2);
      arch.add(sideRoof);
    }

    // Main central crossbeams high above road (y = 8.4m and y = 10.2m — clears every vehicle!)
    const lowerBeam = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.95, 16.4), redWoodMat);
    lowerBeam.position.set(0, 8.3, 0);
    lowerBeam.castShadow = true;
    arch.add(lowerBeam);

    const goldFrieze = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.42, 15.8), goldTrimMat);
    goldFrieze.position.set(0, 9.0, 0);
    arch.add(goldFrieze);

    const upperBeam = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.85, 16.2), redWoodMat);
    upperBeam.position.set(0, 10.2, 0);
    arch.add(upperBeam);

    // Ornate "河坊古街" gilded plaque facing both East (+X) and West (-X)
    const plaqueFrame = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.15, 6.8), goldTrimMat);
    plaqueFrame.position.set(0, 9.5, 0);
    arch.add(plaqueFrame);

    const plaqueFaceE = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 1.8), plaqueMat);
    plaqueFaceE.position.set(0.36, 9.5, 0);
    plaqueFaceE.rotation.y = Math.PI / 2;
    arch.add(plaqueFaceE);

    const plaqueFaceW = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 1.8), plaqueMat);
    plaqueFaceW.position.set(-0.36, 9.5, 0);
    plaqueFaceW.rotation.y = -Math.PI / 2;
    arch.add(plaqueFaceW);

    // Multi-tier grand central upturned dark-tiled roof
    const mainRoof = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.65, 17.8), darkTileMat);
    mainRoof.position.set(0, 11.4, 0);
    mainRoof.castShadow = true;
    arch.add(mainRoof);

    const upperRoof = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 2.2, 1.5, 4), darkTileMat);
    upperRoof.scale.set(0.95, 1, 5.2);
    upperRoof.rotation.y = Math.PI / 4;
    upperRoof.position.set(0, 12.25, 0);
    arch.add(upperRoof);

    // Roof ridge golden beam
    const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, 15.0), goldTrimMat);
    ridgeBeam.position.set(0, 13.05, 0);
    arch.add(ridgeBeam);

    g.add(arch);

    // Colliders strictly on the outer pillar clusters outside the 13m roadway
    colliders.push(
      { minX: ax - 1.1, maxX: ax + 1.1, minZ: streetZ - 11.4, maxZ: streetZ - 7.1, maxY: 11, tag: 'hefang_arch_n' },
      { minX: ax - 1.1, maxX: ax + 1.1, minZ: streetZ + 7.1, maxZ: streetZ + 11.4, maxY: 11, tag: 'hefang_arch_s' }
    );
  }

  // Hanging Red Lantern Strings draped overhead across Hefang Street (skipping Yan'an Rd intersection x ∈ [71, 93])
  const lanternStrings: ArchwayLanternRef[] = [];
  const stringXs = [12, 29, 39, 49, 59, 68, 108, 118, 128, 138, 148, 155];
  const lanternGeo = new THREE.SphereGeometry(0.48, 10, 8);
  const capGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.16, 8);
  const tasselGeo = new THREE.CylinderGeometry(0.05, 0.1, 0.42, 6);

  stringXs.forEach((sx, sIdx) => {
    const strGroup = new THREE.Group();
    strGroup.position.set(sx, 0, streetZ);

    // Overhead support cable
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 15.6, 5), wireMat);
    cable.rotation.x = Math.PI / 2;
    cable.position.y = 7.75;
    strGroup.add(cable);

    // 7 glowing crimson lanterns along the catenary arc
    const count = 7;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1); // 0..1
      const lz = (t - 0.5) * 13.6;
      const sag = Math.sin(t * Math.PI) * 1.15;
      const ly = 7.65 - sag;

      const lBody = new THREE.Mesh(lanternGeo, redLanternMat);
      lBody.scale.set(1, 0.85, 1);
      lBody.position.set(0, ly, lz);
      strGroup.add(lBody);

      const topCap = new THREE.Mesh(capGeo, goldTrimMat);
      topCap.position.set(0, ly + 0.42, lz);
      strGroup.add(topCap);

      const tassel = new THREE.Mesh(tasselGeo, goldTrimMat);
      tassel.position.set(0, ly - 0.58, lz);
      strGroup.add(tassel);
    }

    g.add(strGroup);
    lanternStrings.push({ group: strGroup, phase: sIdx * 0.7 });
  });

  parent.add(g);
  return lanternStrings;
}

/**
 * 10. 湖滨银泰 in77 Mall at (42, 0, -26)
 * Open U-shaped luxury plaza facing south so jade_5 at (44, 1.4, -14) sits gleaming inside the courtyard!
 */
function buildHubinIn77(
  parent: THREE.Group,
  colliders: AABB[],
  emissiveMaterials: THREE.MeshStandardMaterial[]
): void {
  const g = new THREE.Group();

  const skyTex = createSkyscraperTexture(2);
  const glassMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xdbeeff,
      map: skyTex.map,
      emissive: 0xffe4ad,
      emissiveMap: skyTex.emissiveMap,
      emissiveIntensity: 0.9,
      metalness: 0.6,
      roughness: 0.2,
    },
    0.4,
    1.8
  );
  const bronzeTrimMat = new THREE.MeshStandardMaterial({
    color: 0x3b3530,
    metalness: 0.65,
    roughness: 0.35,
  });
  const neonTrimMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0x45f5eb,
      emissive: 0x1ee3cf,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    },
    0.6,
    2.4
  );
  const warmLampMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xfff0cc,
      emissive: 0xffba52,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    },
    0.6,
    2.5
  );

  // Illuminated stone plaza floor covering the courtyard & Mall footprint
  const plazaFloor = new THREE.Mesh(
    new THREE.BoxGeometry(56, 0.22, 64),
    new THREE.MeshStandardMaterial({ color: 0xcfd4dc, roughness: 0.65 })
  );
  plazaFloor.position.set(42, 0.11, -28);
  plazaFloor.receiveShadow = true;
  g.add(plazaFloor);

  // North Flagship 4-level Pavilion: x ∈ [18, 66], z ∈ [-56, -24], height 22m
  const northWing = new THREE.Mesh(new THREE.BoxGeometry(48, 22, 32), glassMat);
  northWing.position.set(42, 11, -40);
  northWing.castShadow = true;
  northWing.receiveShadow = true;
  g.add(northWing);

  // Horizontal cantilevered luxury mall floor ledges & glowing LED trims
  for (const fy of [5.5, 11, 16.5, 22.1]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(49.4, 0.65, 33.4), bronzeTrimMat);
    slab.position.set(42, fy, -40);
    g.add(slab);

    if (fy === 5.5 || fy === 22.1) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(49.7, 0.28, 33.7), neonTrimMat);
      led.position.set(42, fy + 0.42, -40);
      g.add(led);
    }
  }

  // West Lakeside Luxury Wing: x ∈ [16, 29], z ∈ [-24, -4], height 15m
  const westWing = new THREE.Mesh(new THREE.BoxGeometry(13, 15, 20), glassMat);
  westWing.position.set(22.5, 7.5, -14);
  westWing.castShadow = true;
  westWing.receiveShadow = true;
  g.add(westWing);

  const westTrim = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.4, 20.6), neonTrimMat);
  westTrim.position.set(22.5, 15.2, -14);
  g.add(westTrim);

  // East Yan'an Luxury Wing: x ∈ [55, 68], z ∈ [-24, -4], height 15m
  const eastWing = new THREE.Mesh(new THREE.BoxGeometry(13, 15, 20), glassMat);
  eastWing.position.set(61.5, 7.5, -14);
  eastWing.castShadow = true;
  eastWing.receiveShadow = true;
  g.add(eastWing);

  const eastTrim = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.4, 20.6), neonTrimMat);
  eastTrim.position.set(61.5, 15.2, -14);
  g.add(eastTrim);

  // Giant glowing "湖滨银泰 in77" billboards facing West Lake (-X) and South courtyard (+Z)
  const billboardTex = createShopSignTexture('湖滨银泰 in77', '#0e1b2e', '#24f2e2', 'HUBIN LUXURY PLAZA · WEST LAKE');
  const billboardMat = makeGlowMat(
    emissiveMaterials,
    {
      map: billboardTex,
      emissive: 0xffffff,
      emissiveMap: billboardTex,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    },
    0.55,
    1.75
  );

  const southSign = new THREE.Mesh(new THREE.PlaneGeometry(28, 6.2), billboardMat);
  southSign.position.set(42, 18.2, -23.15);
  g.add(southSign);

  const westSign = new THREE.Mesh(new THREE.PlaneGeometry(24, 5.8), billboardMat);
  westSign.position.set(17.15, 18.2, -40);
  westSign.rotation.y = -Math.PI / 2;
  g.add(westSign);

  // Sleek lakeside promenade lamps framing the open courtyard
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a303a, metalness: 0.6, roughness: 0.4 });
  const lampPositions: Array<[number, number]> = [
    [33, -4],
    [51, -4],
    [33, 3],
    [51, 3],
    [12, -12],
    [12, -32],
    [12, -52],
  ];
  for (const [lx, lz] of lampPositions) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.2, 6), poleMat);
    pole.position.set(lx, 2.6, lz);
    g.add(pole);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), warmLampMat);
    bulb.position.set(lx, 5.35, lz);
    g.add(bulb);
  }

  parent.add(g);

  // 3 Wing colliders — leaves courtyard (x ∈ [29, 55], z ∈ [-24, 4]) and jade_5 (44, -14) wide open!
  colliders.push(
    { minX: 18, maxX: 66, minZ: -56, maxZ: -24, maxY: 23, tag: 'hubin_in77_n' },
    { minX: 16, maxX: 29, minZ: -24, maxZ: -4, maxY: 16, tag: 'hubin_in77_w' },
    { minX: 55, maxX: 68, minZ: -24, maxZ: -4, maxY: 16, tag: 'hubin_in77_e' }
  );
}

/**
 * 11. 钱塘江双跨大桥 Qiantang River Bridges at z = 185 and z = -165 (x ∈ [350, 455])
 */
function buildQiantangBridges(
  parent: THREE.Group,
  colliders: AABB[],
  emissiveMaterials: THREE.MeshStandardMaterial[]
): void {
  const redSteelMat = new THREE.MeshStandardMaterial({
    color: 0xc92c2a,
    metalness: 0.55,
    roughness: 0.35,
  });
  const goldSteelMat = new THREE.MeshStandardMaterial({
    color: 0xe3b242,
    metalness: 0.7,
    roughness: 0.28,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x8e96a0,
    roughness: 0.82,
  });
  const cableMat = new THREE.MeshStandardMaterial({
    color: 0xdce4ee,
    metalness: 0.7,
    roughness: 0.3,
  });
  const bridgeLightMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xffe9a8,
      emissive: 0xffb83d,
      emissiveIntensity: 1.15,
      roughness: 0.2,
    },
    0.55,
    2.5
  );
  const archLedMat = makeGlowMat(
    emissiveMaterials,
    {
      color: 0xff704d,
      emissive: 0xff4526,
      emissiveIntensity: 1.0,
      roughness: 0.25,
    },
    0.45,
    2.2
  );

  const bridges: Array<{ z: number; width: number; tag: string }> = [
    { z: -165, width: 16, tag: 'north_bridge' },
    { z: 185, width: 18, tag: 'qiantang_bridge' },
  ];

  for (const br of bridges) {
    const g = new THREE.Group();
    const archHalfZ = br.width * 0.5 + 1.25;
    const spanStart = 355;
    const spanEnd = 451;
    const spanCenter = (spanStart + spanEnd) * 0.5; // 403
    const halfSpan = (spanEnd - spanStart) * 0.5; // 48
    const archPeakExtra = 23.5;

    // 4 Concrete river piers supporting the bridge deck from the riverbed
    for (const px of [366, 386, 420, 440]) {
      const deckY = qiantangBridgeY(px);
      const pierH = deckY + 4.0;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(3.4, pierH, br.width + 2.4), concreteMat);
      pier.position.set(px, deckY - pierH * 0.5 - 0.5, br.z);
      g.add(pier);
    }

    // Twin red-and-gold parabolic steel arches on north & south flanks
    const archSegs = 24;
    const stepX = (spanEnd - spanStart) / archSegs;

    for (let i = 0; i < archSegs; i++) {
      const x0 = spanStart + i * stepX;
      const x1 = x0 + stepX;
      const xm = (x0 + x1) * 0.5;

      const u0 = (x0 - spanCenter) / halfSpan;
      const u1 = (x1 - spanCenter) / halfSpan;
      const y0 = qiantangBridgeY(x0) + Math.max(0, 1 - u0 * u0) * archPeakExtra;
      const y1 = qiantangBridgeY(x1) + Math.max(0, 1 - u1 * u1) * archPeakExtra;
      const ym = (y0 + y1) * 0.5;
      const len = Math.hypot(stepX, y1 - y0);
      const angle = Math.atan2(y1 - y0, stepX);

      for (const side of [-1, 1]) {
        const az = br.z + side * archHalfZ;

        // Primary crimson steel arch rib
        const seg = new THREE.Mesh(new THREE.BoxGeometry(len + 0.16, 1.45, 1.15), redSteelMat);
        seg.position.set(xm, ym, az);
        seg.rotation.z = angle;
        seg.castShadow = true;
        g.add(seg);

        // Glowing accent LED tube along top of the arch
        const led = new THREE.Mesh(new THREE.BoxGeometry(len + 0.1, 0.25, 0.35), archLedMat);
        led.position.set(xm, ym + 0.82, az);
        led.rotation.z = angle;
        g.add(led);

        // Side bridge guardrail
        const deckY = qiantangBridgeY(xm);
        const guard = new THREE.Mesh(new THREE.BoxGeometry(stepX + 0.08, 1.05, 0.38), goldSteelMat);
        guard.position.set(xm, deckY + 0.55, br.z + side * (br.width * 0.5 + 0.65));
        g.add(guard);
      }

      // Vertical suspender cables every segment where arch is > 2.5m above deck
      const deckY = qiantangBridgeY(xm);
      const cableH = ym - deckY;
      if (cableH > 2.2) {
        for (const side of [-1, 1]) {
          const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, cableH, 6), cableMat);
          cable.position.set(xm, deckY + cableH * 0.5, br.z + side * archHalfZ);
          g.add(cable);
        }
      }

      // High overhead cross-bracing struts linking the twin arches (y > 14.5m so traffic clears easily!)
      if (i % 3 === 1 && ym > 14.5) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, archHalfZ * 2), goldSteelMat);
        brace.position.set(xm, ym, br.z);
        g.add(brace);
      }
    }

    // Bridge deck streetlights along outer edges
    for (let lx = 358; lx <= 448; lx += 15) {
      const deckY = qiantangBridgeY(lx);
      for (const side of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 4.8, 6), redSteelMat);
        pole.position.set(lx, deckY + 2.4, br.z + side * (br.width * 0.5 + 0.85));
        g.add(pole);

        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), bridgeLightMat);
        lamp.position.set(lx, deckY + 4.95, br.z + side * (br.width * 0.5 + 0.85));
        g.add(lamp);
      }
    }

    parent.add(g);

    // Thin outer guardrail colliders ONLY — entire roadway & ramp_bridge at (400, 185) remain 100% clear!
    colliders.push(
      {
        minX: 352,
        maxX: 454,
        minZ: br.z - br.width * 0.5 - 1.6,
        maxZ: br.z - br.width * 0.5 - 0.55,
        maxY: 28,
        tag: `${br.tag}_n`,
      },
      {
        minX: 352,
        maxX: 454,
        minZ: br.z + br.width * 0.5 + 0.55,
        maxZ: br.z + br.width * 0.5 + 1.6,
        maxY: 28,
        tag: `${br.tag}_s`,
      }
    );
  }
}

/**
 * Builds all 11 iconic Hangzhou landmarks and returns colliders + live animation updater.
 */
export function buildHangzhouLandmarks(): LandmarkBuildResult {
  const group = new THREE.Group();
  group.name = 'HangzhouLandmarks';
  const colliders: AABB[] = [];
  const emissiveMaterials: THREE.MeshStandardMaterial[] = [];

  buildLeifengPagoda(group, colliders, emissiveMaterials);
  buildBrokenBridge(group, colliders, emissiveMaterials);
  const poolRefs = buildThreePools(group, colliders, emissiveMaterials);
  const fountainJets = buildMusicFountain(group, emissiveMaterials);
  const globeRibMat = buildGoldenGlobe(group, colliders, emissiveMaterials);
  buildGrandTheatre(group, colliders, emissiveMaterials);
  buildCivicCenter(group, colliders, emissiveMaterials);
  const lotusPetals = buildBigLotus(group, colliders, emissiveMaterials);
  const hefangLanterns = buildHefangArchwaysAndLanterns(group, colliders, emissiveMaterials);
  buildHubinIn77(group, colliders, emissiveMaterials);
  buildQiantangBridges(group, colliders, emissiveMaterials);

  // Reusable colors for smooth zero-allocation LED animation
  const cCyan = new THREE.Color(0x1ef0e6);
  const cGold = new THREE.Color(0xffc94d);
  const cCoral = new THREE.Color(0xff665a);
  const cViolet = new THREE.Color(0xa855f7);
  const cTmp = new THREE.Color();

  const update = (elapsed: number, nightFactor: number): void => {
    const nf = Math.max(0, Math.min(1, nightFactor));

    // Scale standard landmark emissive intensities with time of day
    for (let i = 0; i < emissiveMaterials.length; i++) {
      const m = emissiveMaterials[i];
      const base = (m.userData.baseEmissive as number) ?? 0.5;
      const night = (m.userData.nightEmissive as number) ?? 2.0;
      m.emissiveIntensity = base + (night - base) * nf;
    }

    // Golden Globe warm rhythmic golden shimmer
    globeRibMat.emissiveIntensity *= 0.9 + 0.14 * Math.sin(elapsed * 1.8);

    // Three Pools Mirroring the Moon gentle warm candlelight flicker & water shimmer
    for (let i = 0; i < poolRefs.length; i++) {
      const p = poolRefs[i];
      const flicker = 0.88 + 0.16 * Math.sin(elapsed * 3.1 + p.phase) + 0.08 * Math.sin(elapsed * 7.3 + p.phase);
      p.coreMat.emissiveIntensity *= flicker;
      p.reflectionMat.opacity = (0.2 + 0.34 * nf) * flicker;
    }

    // West Lake Music Fountain rhythmic dancing water columns + cyan/gold/coral color show
    const beatSurge = 0.5 + 0.5 * Math.sin(elapsed * 1.15);
    for (let i = 0; i < fountainJets.length; i++) {
      const jet = fountainJets[i];
      const wave = 0.5 + 0.5 * Math.sin(elapsed * 2.6 - jet.phase * 2.0);
      const minH = jet.isInner ? 4.5 : 2.2;
      const maxH = jet.isInner ? 17.5 : 12.2;
      const h = minH + (maxH - minH) * (0.35 * beatSurge + 0.65 * wave);
      jet.column.scale.y = h;
      jet.mist.position.y = h + 0.25;
      const mistScale = 0.75 + 0.55 * wave;
      jet.mist.scale.setScalar(mistScale);

      // Cycle smoothly through cyan -> gold -> coral
      const cycle = ((elapsed * 0.28 + jet.phase / (Math.PI * 2)) % 1 + 1) % 1;
      if (cycle < 0.333) {
        cTmp.lerpColors(cCyan, cGold, cycle * 3);
      } else if (cycle < 0.666) {
        cTmp.lerpColors(cGold, cCoral, (cycle - 0.333) * 3);
      } else {
        cTmp.lerpColors(cCoral, cCyan, (cycle - 0.666) * 3);
      }
      jet.mat.emissive.copy(cTmp);
      jet.mat.emissiveIntensity = 0.55 + (1.75 + 0.6 * wave) * nf;
    }

    // Big Lotus Stadium sweeping Asian Games LED light wave across all 28 petals
    const petalCount = lotusPetals.length;
    for (let i = 0; i < petalCount; i++) {
      const ref = lotusPetals[i];
      const wavePos = ((i / petalCount - elapsed * 0.16) % 1 + 1) % 1;
      if (wavePos < 0.333) {
        cTmp.lerpColors(cCyan, cViolet, wavePos * 3);
      } else if (wavePos < 0.666) {
        cTmp.lerpColors(cViolet, cCoral, (wavePos - 0.333) * 3);
      } else {
        cTmp.lerpColors(cCoral, cCyan, (wavePos - 0.666) * 3);
      }
      ref.mat.emissive.copy(cTmp);
      const pulse = 0.65 + 0.35 * Math.sin(elapsed * 2.2 + i * 0.45);
      ref.mat.emissiveIntensity = (0.15 + 1.55 * nf) * pulse;
    }

    // Gentle breeze sway on Hefang Street hanging lantern strings
    for (let i = 0; i < hefangLanterns.length; i++) {
      const item = hefangLanterns[i];
      item.group.rotation.z = Math.sin(elapsed * 1.4 + item.phase) * 0.018;
    }
  };

  return { group, colliders, emissiveMaterials, update };
}

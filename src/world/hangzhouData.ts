import type {
  CollectibleDef,
  DistrictId,
  GarageDef,
  LandmarkDef,
  RampDef,
  VehicleSpec,
  VehicleType,
} from '../types';

export const WORLD_HALF_SIZE = 520;
export const WATER_LEVEL = -0.35;

/**
 * Spatial blueprint of Hangzhou (Right-handed Y-up, 1 unit = 1m)
 *
 * West Lake occupies x ∈ [-360, -25], z ∈ [-195, +135] (organic ellipse)
 *   - Broken Bridge / Bai Causeway runs East-West at z ≈ -135, x ∈ [-165, -20]
 *   - Su Causeway runs North-South at x ≈ -245, z ∈ [-190, +130]
 *   - Solitary Hill Island around (-175, -135)
 *   - Three Pools Mirroring the Moon around (-155, +20)
 *   - Leifeng Pagoda Hill at (-125, +195)
 * Hubin In77 & Yan'an Rd: x ∈ [-15, +160], z ∈ [-240, +120]
 * Hefang Ancient Street: x ∈ [-10, +165], z ∈ [+135, +295]
 * Qianjiang New City CBD: x ∈ [+175, +365], z ∈ [-220, +145]
 *   - Golden Globe at (292, -22)
 *   - Grand Theatre at (292, +74)
 *   - Civic Center at (232, -125)
 * Qiantang River: x > +372 to +440 (wide scenic river!)
 *   - Qiantang River Bridge at z = +185 crossing x ∈ [350, 455]
 *   - North River Bridge at z = -165 crossing x ∈ [350, 455]
 *   - Olympic Big Lotus Stadium at (480, +10) on the eastern riverfront!
 * Binjiang Hi-Tech District: x ∈ [+175, +360], z ∈ [+175, +390]
 */

export interface RoadSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
  isBridge?: boolean;
  name: string;
}

export const ROADS: RoadSegment[] = [
  // North-South Arterials
  { x1: 0, z1: -320, x2: 0, z2: 320, width: 16, name: '湖滨路 Hubin Rd' },
  { x1: 82, z1: -320, x2: 82, z2: 360, width: 18, name: '延安路 Yan\'an Rd' },
  { x1: 172, z1: -320, x2: 172, z2: 380, width: 18, name: '中河中路 Zhonghe Ave' },
  { x1: 262, z1: -280, x2: 262, z2: 380, width: 16, name: '富春路 Fuchun Rd' },
  { x1: 352, z1: -300, x2: 352, z2: 380, width: 20, name: '之江路江滨大道 Riverfront Blvd' },
  // East side Olympic Rd
  { x1: 452, z1: -210, x2: 452, z2: 230, width: 16, name: '闻涛路奥体大道 Olympic Blvd' },
  // West Lake Su Causeway & West Shore Rd
  { x1: -245, z1: -225, x2: -245, z2: 175, width: 11, isBridge: true, name: '苏堤 Su Causeway' },
  { x1: -385, z1: -230, x2: -385, z2: 240, width: 14, name: '杨公堤 Yanggong Causeway' },

  // East-West Arterials
  { x1: -395, z1: -225, x2: 365, z2: -225, width: 16, name: '北山街 Beishan St' },
  { x1: -185, z1: -135, x2: 8, z2: -135, width: 11, isBridge: true, name: '白堤断桥 Broken Bridge' },
  { x1: 0, z1: -80, x2: 360, z2: -80, width: 16, name: '解放路 Jiefang Rd' },
  { x1: 0, z1: 30, x2: 360, z2: 30, width: 18, name: '庆春东路 Qingchun Ave' },
  { x1: -395, z1: 160, x2: 360, z2: 160, width: 16, name: '南山路 Nanshan Rd' },
  { x1: -10, z1: 232, x2: 175, z2: 232, width: 13, name: '河坊街 Hefang St' },
  { x1: -10, z1: 315, x2: 360, z2: 315, width: 18, name: '江南大道 Jiangnan Blvd' },

  // Qiantang River Bridges (connect Riverfront x=352 to Olympic Blvd x=452)
  { x1: 350, z1: -165, x2: 455, z2: -165, width: 16, isBridge: true, name: '钱江三桥 North Bridge' },
  { x1: 350, z1: 185, x2: 455, z2: 185, width: 18, isBridge: true, name: '钱塘江大桥 Qiantang Bridge' },
];

export const LANDMARKS: LandmarkDef[] = [
  { id: 'broken_bridge', nameZh: '西湖·断桥残雪', nameEn: 'Broken Bridge', district: 'westlake', x: -58, z: -135, icon: '🌉' },
  { id: 'leifeng_pagoda', nameZh: '雷峰夕照塔', nameEn: 'Leifeng Pagoda', district: 'westlake', x: -128, z: 215, icon: '🏯' },
  { id: 'hubin_pier', nameZh: '湖滨游船码头', nameEn: 'Hubin Speedboat Pier', district: 'hubin', x: -12, z: -32, icon: '🚤' },
  { id: 'hubin_in77', nameZh: '湖滨银泰 in77', nameEn: 'Hubin In77 Mall', district: 'hubin', x: 42, z: -26, icon: '🛍️' },
  { id: 'hefang_street', nameZh: '河坊古街牌坊', nameEn: 'Hefang Ancient Street', district: 'hefang', x: 82, z: 232, icon: '🏮' },
  { id: 'golden_globe', nameZh: '钱江新城·大金球', nameEn: 'InterContinental Golden Globe', district: 'qianjiang', x: 295, z: -22, icon: '🌐' },
  { id: 'grand_theatre', nameZh: '杭州大剧院', nameEn: 'Hangzhou Grand Theatre', district: 'qianjiang', x: 295, z: 86, icon: '🌙' },
  { id: 'civic_center', nameZh: '杭州市民中心', nameEn: 'Civic Center', district: 'qianjiang', x: 222, z: -130, icon: '🏛️' },
  { id: 'binjiang_tech', nameZh: '滨江云谷科技城', nameEn: 'Binjiang Tech Park', district: 'binjiang', x: 256, z: 252, icon: '💻' },
  { id: 'big_lotus', nameZh: '杭州奥体大莲花', nameEn: 'Big Lotus Stadium', district: 'qiantang', x: 478, z: 10, icon: '🏟️' },
];

export const GARAGES: GarageDef[] = [
  { id: 'hefang_garage', nameZh: '河坊街改装喷漆厂', nameEn: 'Hefang Pay & Spray', x: 126, z: 196, radius: 13 },
  { id: 'qianjiang_garage', nameZh: '钱江超跑定制中心', nameEn: 'Qianjiang Tuners', x: 215, z: -188, radius: 13 },
];

export const STUNT_RAMPS: RampDef[] = [
  { id: 'ramp_theatre', nameZh: '大剧院飞月跳台', nameEn: 'Grand Theatre Moon Jump', x: 325, z: 128, rotationY: Math.PI, width: 8, length: 18, height: 4.5 },
  { id: 'ramp_riverfront', nameZh: '钱塘江滨极速跳台', nameEn: 'Qiantang Riverfront Launch', x: 352, z: -55, rotationY: 0, width: 8.5, length: 18, height: 4.2 },
  { id: 'ramp_yanan', nameZh: '延安路霓虹跳台', nameEn: 'Yan\'an Neon Ramp', x: 82, z: -145, rotationY: 0, width: 8, length: 16, height: 3.8 },
  { id: 'ramp_binjiang', nameZh: '滨江云谷腾空台', nameEn: 'Binjiang Tech Leap', x: 220, z: 315, rotationY: Math.PI / 2, width: 8, length: 17, height: 4.2 },
  { id: 'ramp_bridge', nameZh: '钱江大桥飞跃台', nameEn: 'Qiantang Bridge Vault', x: 400, z: 185, rotationY: Math.PI / 2, width: 7.5, length: 16, height: 3.8 },
  { id: 'ramp_beishan', nameZh: '北山街西湖跳台', nameEn: 'Beishan Lake Overlook', x: -85, z: -225, rotationY: Math.PI / 2, width: 7.5, length: 15, height: 3.6 },
];

export const COLLECTIBLES: CollectibleDef[] = [
  { id: 'jade_1', nameZh: '断桥龙井匣', nameEn: 'Broken Bridge Jade', x: -92, y: 2.2, z: -135 },
  { id: 'jade_2', nameZh: '雷峰塔秘匣', nameEn: 'Leifeng Summit Jade', x: -128, y: 12.2, z: 192 },
  { id: 'jade_3', nameZh: '三潭印月匣', nameEn: 'Three Pools Jade', x: -154, y: 1.4, z: 22 },
  { id: 'jade_4', nameZh: '湖滨喷泉匣', nameEn: 'Hubin Fountain Jade', x: -10, y: 1.4, z: -48 },
  { id: 'jade_5', nameZh: '银泰霓虹匣', nameEn: 'In77 Plaza Jade', x: 44, y: 1.4, z: -14 },
  { id: 'jade_6', nameZh: '河坊牌坊匣', nameEn: 'Hefang Arch Jade', x: 52, y: 1.4, z: 232 },
  { id: 'jade_7', nameZh: '大金球秘匣', nameEn: 'Golden Globe Jade', x: 295, y: 1.6, z: 12 },
  { id: 'jade_8', nameZh: '大剧院新月匣', nameEn: 'Grand Theatre Jade', x: 295, y: 1.6, z: 54 },
  { id: 'jade_9', nameZh: '市民中心匣', nameEn: 'Civic Center Jade', x: 222, y: 1.6, z: -105 },
  { id: 'jade_10', nameZh: '滨江云谷匣', nameEn: 'Binjiang Tech Jade', x: 256, y: 1.6, z: 232 },
  { id: 'jade_11', nameZh: '奥体大莲花匣', nameEn: 'Big Lotus Jade', x: 468, y: 1.6, z: 10 },
  { id: 'jade_12', nameZh: '苏堤春晓匣', nameEn: 'Su Causeway Jade', x: -245, y: 1.8, z: -30 },
];

export const VEHICLE_SPECS: Record<VehicleType, VehicleSpec> = {
  weichi_gt: {
    type: 'weichi_gt',
    nameZh: '蔚驰 GT-X 纯电超跑',
    nameEn: 'Weichi GT-X EV Supercar',
    plate: '浙A·D88888',
    plateType: 'ev',
    primaryColor: 0x1ee3cf,
    accentColor: 0x101824,
    maxSpeed: 54,
    accel: 28,
    brake: 36,
    turnSpeed: 2.35,
    driftFactor: 0.94,
    mass: 1550,
    length: 4.7,
    width: 2.05,
    height: 1.28,
    price: 0,
  },
  taxi: {
    type: 'taxi',
    nameZh: '浙A 西湖经典出租车',
    nameEn: 'Hangzhou Classic Taxi',
    plate: '浙A·T6688',
    plateType: 'blue',
    primaryColor: 0x1598b5,
    accentColor: 0xe6edf5,
    maxSpeed: 39,
    accel: 19,
    brake: 30,
    turnSpeed: 2.45,
    driftFactor: 0.91,
    mass: 1450,
    length: 4.5,
    width: 1.86,
    height: 1.48,
    price: 0,
  },
  escooter: {
    type: 'escooter',
    nameZh: '西湖爆改小电驴',
    nameEn: 'Hangzhou Turbo E-Scooter',
    plate: '杭州·09527',
    plateType: 'ev',
    primaryColor: 0xffb830,
    accentColor: 0x1b2333,
    maxSpeed: 31,
    accel: 24,
    brake: 32,
    turnSpeed: 3.2,
    driftFactor: 0.88,
    mass: 220,
    length: 2.05,
    width: 0.86,
    height: 1.18,
    price: 0,
  },
  patrol: {
    type: 'patrol',
    nameZh: '杭城铁骑巡逻车',
    nameEn: 'Hangzhou Patrol Interceptor',
    plate: '浙A·0110警',
    plateType: 'police',
    primaryColor: 0xf4f7fb,
    accentColor: 0x0c2142,
    maxSpeed: 48,
    accel: 25,
    brake: 34,
    turnSpeed: 2.45,
    driftFactor: 0.93,
    mass: 1750,
    length: 4.8,
    width: 1.98,
    height: 1.52,
    price: 3500,
  },
  suv: {
    type: 'suv',
    nameZh: '钱塘领航旗舰 SUV',
    nameEn: 'Qiantang Apex SUV',
    plate: '浙A·D66666',
    plateType: 'ev',
    primaryColor: 0xd9483b,
    accentColor: 0x171b24,
    maxSpeed: 43,
    accel: 21,
    brake: 28,
    turnSpeed: 2.1,
    driftFactor: 0.9,
    mass: 2350,
    length: 5.05,
    width: 2.16,
    height: 1.85,
    price: 2500,
  },
  speedboat: {
    type: 'speedboat',
    nameZh: '西湖夜航电动快艇',
    nameEn: 'West Lake Cyber Speedboat',
    plate: '浙杭游·08',
    plateType: 'boat',
    primaryColor: 0xf7f9fc,
    accentColor: 0xff6b4a,
    maxSpeed: 36,
    accel: 18,
    brake: 16,
    turnSpeed: 2.2,
    driftFactor: 0.95,
    mass: 1400,
    isBoat: true,
    length: 5.8,
    width: 2.35,
    height: 1.4,
    price: 0,
  },
};

export const PAINT_SWATCHES = [
  { nameZh: '西湖碧玉', nameEn: 'West Lake Jade', hex: 0x1ee3cf },
  { nameZh: '钱塘落日橘', nameEn: 'Sunset Coral', hex: 0xff6b4a },
  { nameZh: '大金球鎏金', nameEn: 'Golden Globe', hex: 0xf5b942 },
  { nameZh: '南宋朱砂红', nameEn: 'Imperial Crimson', hex: 0xd9383a },
  { nameZh: '黑曜石哑光', nameEn: 'Obsidian Matte', hex: 0x1d232e },
  { nameZh: '云谷冰川白', nameEn: 'Glacier Pearl', hex: 0xeef3f9 },
];

/**
 * Determine which Hangzhou district a coordinate (x, z) belongs to.
 */
export function getDistrictAt(x: number, z: number): DistrictId {
  if (x > 362) return 'qiantang';
  if (x < -12 && z > -240 && z < 260) return 'westlake';
  if (x >= 170 && z >= 155) return 'binjiang';
  if (x >= 170 && z < 155) return 'qianjiang';
  if (x < 170 && z >= 135) return 'hefang';
  return 'hubin';
}

/**
 * Returns true if (x, z) lies inside West Lake water body (excluding bridges, islands, causeways).
 */
export function isWestLakeBasin(x: number, z: number): boolean {
  const cx = -188;
  const cz = -32;
  const rx = 165;
  const rz = 158;
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  return dx * dx + dz * dz < 1.0;
}

export function isSolitaryHillIsland(x: number, z: number): boolean {
  const dx = (x - -175) / 48;
  const dz = (z - -135) / 28;
  return dx * dx + dz * dz < 1.0;
}

export function isOnBrokenBridge(x: number, z: number): boolean {
  return x >= -190 && x <= 10 && Math.abs(z - -135) <= 7.5;
}

export function isOnSuCauseway(x: number, z: number): boolean {
  return Math.abs(x - -245) <= 7.5 && z >= -230 && z <= 180;
}

export function isQiantangRiverBasin(x: number, z: number): boolean {
  return x > 368 && x < 438 && z > -460 && z < 460;
}

export function isOnQiantangBridge(x: number, z: number): boolean {
  return (
    x >= 348 &&
    x <= 456 &&
    (Math.abs(z - 185) <= 10.5 || Math.abs(z - -165) <= 9.5)
  );
}

/**
 * Returns true if point is navigable water (for boats / blocking cars).
 */
export function isWaterAt(x: number, z: number): boolean {
  if (isQiantangRiverBasin(x, z)) {
    return !isOnQiantangBridge(x, z);
  }
  if (isWestLakeBasin(x, z)) {
    if (isSolitaryHillIsland(x, z)) return false;
    if (isOnBrokenBridge(x, z)) return false;
    if (isOnSuCauseway(x, z)) return false;
    // Hubin pier wooden deck
    if (x > -24 && x < 0 && z > -46 && z < -18) return false;
    return true;
  }
  return false;
}

/**
 * Computes exact ground / bridge / hill / stunt-ramp elevation Y at (x, z).
 */
export function getTerrainHeightAt(x: number, z: number): number {
  let y = 0;

  // Sunset Hill (Leifeng Pagoda hill) around (-128, 215)
  const ldx = x - -128;
  const ldz = z - 215;
  const lDist = Math.hypot(ldx, ldz);
  if (lDist < 62) {
    const t = Math.max(0, 1 - lDist / 62);
    const smooth = t * t * (3 - 2 * t);
    y = Math.max(y, smooth * 11.5);
  }

  // Solitary Hill subtle rise
  if (isSolitaryHillIsland(x, z)) {
    const sdx = (x - -175) / 48;
    const sdz = (z - -135) / 28;
    const r = Math.hypot(sdx, sdz);
    y = Math.max(y, Math.max(0, 1 - r) * 3.2);
  }

  // Broken Bridge gentle arch at x = -58
  if (isOnBrokenBridge(x, z)) {
    const archDist = Math.abs(x - -58);
    if (archDist < 24) {
      const a = Math.cos((archDist / 24) * (Math.PI / 2));
      y = Math.max(y, 0.35 + a * 2.4);
    } else {
      y = Math.max(y, 0.35);
    }
  }

  // Su Causeway slight crown
  if (isOnSuCauseway(x, z)) {
    y = Math.max(y, 0.4);
  }

  // Qiantang River Bridges slight arch over river
  if (isOnQiantangBridge(x, z)) {
    const bDist = Math.abs(x - 403);
    if (bDist < 48) {
      const a = Math.cos((bDist / 48) * (Math.PI / 2));
      y = Math.max(y, 0.4 + a * 4.2);
    }
  }

  // Check stunt ramps (Three.js rotationY maps local +Z to (+sin(ry), +cos(ry)))
  for (const r of STUNT_RAMPS) {
    const dx = x - r.x;
    const dz = z - r.z;
    const cos = Math.cos(r.rotationY);
    const sin = Math.sin(r.rotationY);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    if (Math.abs(localX) <= r.width * 0.52 && Math.abs(localZ) <= r.length * 0.5) {
      const progress = (localZ + r.length * 0.5) / r.length; // 0 at bottom, 1 at top lip
      y += progress * r.height;
    }
  }

  return y;
}

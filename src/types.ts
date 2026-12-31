export type Language = 'zh' | 'en';

export type TimePreset = 'sunset' | 'night' | 'rain' | 'dawn';

export type DistrictId =
  | 'westlake'
  | 'hubin'
  | 'hefang'
  | 'qianjiang'
  | 'binjiang'
  | 'qiantang';

export type VehicleType =
  | 'weichi_gt'
  | 'taxi'
  | 'escooter'
  | 'patrol'
  | 'suv'
  | 'speedboat';

export type AchievementId =
  | 'FIRST_WHEELS'
  | 'WEST_LAKE_DRIFT'
  | 'LAKE_CAPTAIN'
  | 'STUNT_ACE'
  | 'ESCAPE_ARTIST'
  | 'GOLDEN_GLOBE_HEIST'
  | 'STREET_KING'
  | 'JADE_HUNTER'
  | 'TAXI_HUSTLER'
  | 'KING_OF_HANGZHOU';

export interface VehicleSpec {
  type: VehicleType;
  nameZh: string;
  nameEn: string;
  plate: string;
  plateType: 'ev' | 'blue' | 'police' | 'boat';
  primaryColor: number;
  accentColor: number;
  maxSpeed: number; // m/s
  accel: number; // m/s^2
  brake: number;
  turnSpeed: number; // rad/s
  driftFactor: number;
  mass: number;
  isBoat?: boolean;
  length: number;
  width: number;
  height: number;
  price: number;
}

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
  tag?: string;
}

export interface RampDef {
  id: string;
  nameZh: string;
  nameEn: string;
  x: number;
  z: number;
  rotationY: number; // direction of travel up the ramp (radians, 0 = +Z)
  width: number;
  length: number;
  height: number;
}

export interface LandmarkDef {
  id: string;
  nameZh: string;
  nameEn: string;
  district: DistrictId;
  x: number;
  z: number;
  icon: string;
}

export interface GarageDef {
  id: string;
  nameZh: string;
  nameEn: string;
  x: number;
  z: number;
  radius: number;
}

export interface CollectibleDef {
  id: string;
  nameZh: string;
  nameEn: string;
  x: number;
  y: number;
  z: number;
}

export interface MissionCheckpoint {
  x: number;
  z: number;
  radius: number;
  labelZh: string;
  labelEn: string;
  requireOnFoot?: boolean;
  requireBoat?: boolean;
  requireVehicle?: boolean;
  hackDuration?: number; // seconds to hold/stand inside
  triggerWanted?: number;
  clearWantedTarget?: boolean;
}

export interface MissionDef {
  id: string;
  chapter: number;
  titleZh: string;
  titleEn: string;
  speakerZh: string;
  speakerEn: string;
  briefZh: string;
  briefEn: string;
  completeZh: string;
  completeEn: string;
  rewardCash: number;
  rewardRep: number;
  timeLimit?: number; // seconds
  isRace?: boolean;
  startPos: { x: number; z: number };
  spawnVehicle?: { type: VehicleType; x: number; z: number; yaw: number };
  checkpoints: MissionCheckpoint[];
  achievementOnComplete?: AchievementId;
}

export interface SaveData {
  version: number;
  cash: number;
  reputation: number;
  completedMissions: string[];
  collectedJades: string[];
  completedStunts: string[];
  achievements: AchievementId[];
  ownedPaintColor: number | null;
  nitroUpgrade: number;
  armorUpgrade: number;
  language: Language;
  timePreset: TimePreset;
  radioStation: number;
  totalDriftMeters: number;
  taxiFaresDone: number;
}

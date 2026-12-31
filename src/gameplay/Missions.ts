import * as THREE from 'three';
import type { ParticleSystem } from '../engine/ParticleSystem';
import { Vehicle } from '../entities/Vehicle';
import type { MissionDef, VehicleType } from '../types';
import {
  getTerrainHeightAt,
  isWaterAt,
  LANDMARKS,
  WATER_LEVEL,
} from '../world/hangzhouData';

export const STORY_MISSIONS: MissionDef[] = [
  {
    id: 'ch1_broken_bridge',
    chapter: 1,
    titleZh: '序章 · 断桥逃逸',
    titleEn: 'Chapter 1: Broken Bridge Escape',
    speakerZh: '阿龙（河坊街联络人）',
    speakerEn: 'Ah Long (Hefang Fixer)',
    briefZh:
      '陈霄，断桥东头的蔚驰 GT-X 已经备好！立刻上车冲下延安路穿过湖滨银泰 in77，顶住巡逻警报直奔河坊街老茶馆安全屋！',
    briefEn:
      'Chen Xiao, your Weichi GT-X is waiting at Broken Bridge! Grab the wheel, blaze down Yan\'an Rd through Hubin In77, and reach the Hefang Street safehouse!',
    completeZh:
      '干净利落！你甩掉了第一波巡逻铁骑，河坊街的红灯笼已经为你点亮，杭城之路正式开启！',
    completeEn:
      'Clean getaway! You shook the patrol right at the safehouse gates. Hefang Street is safe — welcome to Hangzhou.',
    rewardCash: 3000,
    rewardRep: 250,
    startPos: { x: -18, z: -135 },
    spawnVehicle: { type: 'weichi_gt', x: -8, z: -135, yaw: Math.PI / 2 },
    checkpoints: [
      {
        x: 82,
        z: -40,
        radius: 16,
        labelZh: '沿延安路全速冲过湖滨银泰 in77',
        labelEn: 'Blaze down Yan\'an Rd through Hubin In77',
        requireVehicle: true,
        triggerWanted: 1,
      },
      {
        x: 82,
        z: 115,
        radius: 16,
        labelZh: '高速穿越延安南路甩开追踪',
        labelEn: 'Tear down South Yan\'an Rd',
        requireVehicle: true,
      },
      {
        x: 82,
        z: 232,
        radius: 16,
        labelZh: '抵达河坊街老茶馆安全屋（消除通缉）',
        labelEn: 'Reach Hefang Street Safehouse (Clears Heat)',
        triggerWanted: 0,
      },
    ],
  },
  {
    id: 'ch2_longjing_express',
    chapter: 2,
    titleZh: '第二章 · 龙井闪送',
    titleEn: 'Chapter 2: Longjing Express',
    speakerZh: '沈老板（狮峰茶庄）',
    speakerEn: 'Boss Shen (Shifeng Tea House)',
    briefZh:
      '三盒顶级明前狮峰龙井必须在 95 秒内依次送达湖滨步行街、钱江市民中心与滨江云谷科技城，全速狂飙别超时！',
    briefEn:
      'Three crates of rare first-flush Longjing tea must reach Hubin Promenade, Qianjiang Civic Center, and Binjiang Tech Park inside 95 seconds. Floor it!',
    completeZh:
      '三单全部压哨签收！整个钱江新城和滨江都在传颂你的「浙A极速闪送传奇」！',
    completeEn:
      'Every crate delivered ahead of schedule! Qianjiang and Binjiang are buzzing about Hangzhou\'s fastest courier!',
    rewardCash: 4500,
    rewardRep: 400,
    timeLimit: 95,
    startPos: { x: 82, z: 232 },
    spawnVehicle: { type: 'weichi_gt', x: 82, z: 220, yaw: Math.PI },
    checkpoints: [
      {
        x: 0,
        z: -35,
        radius: 16,
        labelZh: '交付头采龙井：湖滨步行街 (1/3)',
        labelEn: 'Tea Drop 1/3: Hubin Promenade',
      },
      {
        x: 222,
        z: -130,
        radius: 16,
        labelZh: '交付贵宾茶礼：钱江市民中心 (2/3)',
        labelEn: 'Tea Drop 2/3: Qianjiang Civic Center',
      },
      {
        x: 256,
        z: 252,
        radius: 17,
        labelZh: '最终签收：滨江云谷科技城 (3/3)',
        labelEn: 'Final Drop 3/3: Binjiang Tech Park',
      },
    ],
  },
  {
    id: 'ch3_golden_globe',
    chapter: 3,
    titleZh: '第三章 · 大金球之夜',
    titleEn: 'Chapter 3: Golden Globe Heist',
    speakerZh: '林溪（钱江黑客）',
    speakerEn: 'Lin Xi (Qianjiang Hacker)',
    briefZh:
      '驾车潜入钱江新城大金球广场，下车步行依次破解大金球与大剧院两座数据终端。一旦触发 3 星封锁，立刻逃往钱江改装厂消星或彻底甩掉铁骑！',
    briefEn:
      'Drive to Qianjiang New City, exit on foot, and hack 2 encrypted terminals at the Golden Globe and Grand Theatre. Survive the 3-star lockdown by reaching Qianjiang Garage or losing the Patrol!',
    completeZh:
      '加密核心到手！大金球的秘密账本已全面解锁，「大金球潜行者」的威名传遍杭城！',
    completeEn:
      'Encrypted core extracted! Qianjiang\'s deepest secrets are yours — you are officially the Golden Globe Phantom!',
    rewardCash: 8000,
    rewardRep: 650,
    startPos: { x: 262, z: -78 },
    spawnVehicle: { type: 'weichi_gt', x: 262, z: -68, yaw: 0 },
    checkpoints: [
      {
        x: 270,
        z: -22,
        radius: 15,
        labelZh: '驾车抵达钱江新城大金球广场',
        labelEn: 'Drive to Qianjiang New City Plaza',
        requireVehicle: true,
      },
      {
        x: 295,
        z: 16,
        radius: 8.5,
        labelZh: '按 [F] 下车步行破解大金球数据终端 #1（停留 3 秒）',
        labelEn: 'Exit [F] On Foot: Hack Golden Globe Terminal #1 (3s)',
        requireOnFoot: true,
        hackDuration: 3.0,
      },
      {
        x: 295,
        z: 58,
        radius: 8.5,
        labelZh: '步行破解大剧院数据终端 #2（将触发 3 星通缉）',
        labelEn: 'On Foot: Hack Grand Theatre Terminal #2 (Triggers 3-Star)',
        requireOnFoot: true,
        hackDuration: 3.0,
        triggerWanted: 3,
      },
      {
        x: 215,
        z: -188,
        radius: 17,
        labelZh: '突围三星封锁！逃往钱江改装厂消星或甩掉铁骑',
        labelEn: 'Break 3-Star Lockdown: Reach Qianjiang Garage or Evade Patrol',
        clearWantedTarget: true,
        triggerWanted: 0,
      },
    ],
    achievementOnComplete: 'GOLDEN_GLOBE_HEIST',
  },
  {
    id: 'ch4_west_lake_mirage',
    chapter: 4,
    titleZh: '第四章 · 西湖夜航',
    titleEn: 'Chapter 4: West Lake Mirage',
    speakerZh: '白船长（湖滨游船码头）',
    speakerEn: 'Captain Bai (Hubin Pier)',
    briefZh:
      '前往湖滨游船码头登上西湖电动快艇，在 100 秒内环绕三潭印月穿过 4 座荧光浮标，并全速返航泊回湖滨码头！',
    briefEn:
      'Head to Hubin Pier, board the West Lake Speedboat, race through 4 glowing buoys around Three Pools Mirroring the Moon, and return to Hubin Pier within 100 seconds!',
    completeZh:
      '惊艳全湖的霓虹航迹！西湖十景的夜色都在为你沸腾，三潭船长名不虚传！',
    completeEn:
      'Flawless midnight run across West Lake! The neon waters around Three Pools belong to you now.',
    rewardCash: 6500,
    rewardRep: 550,
    timeLimit: 100,
    startPos: { x: -12, z: -32 },
    spawnVehicle: { type: 'speedboat', x: -30, z: -32, yaw: -Math.PI / 2 },
    checkpoints: [
      {
        x: -30,
        z: -32,
        radius: 22,
        labelZh: '前往湖滨码头并按 [F] 登上西湖快艇',
        labelEn: 'Board West Lake Speedboat [F] at Hubin Pier',
        requireBoat: true,
      },
      {
        x: -110,
        z: -20,
        radius: 19,
        labelZh: '穿越西湖荧光浮标 1/4（湖心东航道）',
        labelEn: 'Glowing Lake Buoy 1/4 (East Basin)',
        requireBoat: true,
      },
      {
        x: -155,
        z: 25,
        radius: 19,
        labelZh: '环绕三潭印月浮标 2/4',
        labelEn: 'Glowing Lake Buoy 2/4 (Three Pools Mirroring the Moon)',
        requireBoat: true,
      },
      {
        x: -205,
        z: -45,
        radius: 19,
        labelZh: '极速穿越西湖深水区浮标 3/4',
        labelEn: 'Glowing Lake Buoy 3/4 (Deep Lake West)',
        requireBoat: true,
      },
      {
        x: -120,
        z: -90,
        radius: 19,
        labelZh: '掠过孤山南麓浮标 4/4',
        labelEn: 'Glowing Lake Buoy 4/4 (Solitary Hill South)',
        requireBoat: true,
      },
      {
        x: -30,
        z: -32,
        radius: 19,
        labelZh: '全速返航冲线：湖滨游船码头',
        labelEn: 'Return to Hubin Pier Finish',
        requireBoat: true,
      },
    ],
  },
  {
    id: 'ch5_qiantang_race',
    chapter: 5,
    titleZh: '第五章 · 钱塘极速王',
    titleEn: 'Chapter 5: Qiantang Street King',
    speakerZh: 'K 哥（钱塘地下车会）',
    speakerEn: 'King K (Qiantang Street Syndicate)',
    briefZh:
      '钱塘江午夜地下飙车赛打响！在江滨大道迎战 3 名杭城顶尖车手：南下跨过钱塘江大桥 -> 环绕奥体大莲花 -> 经钱江三桥杀回大金球广场冲线夺冠！',
    briefEn:
      'Qiantang Midnight Street Race! Challenge 3 elite AI rival racers on Riverfront Blvd: blast south -> cross Qiantang Bridge -> loop Olympic Big Lotus -> cross North Bridge -> finish at Golden Globe Plaza!',
    completeZh:
      '燃爆钱塘江两岸的绝对胜利！三位顶尖车手只能仰望你的尾灯，钱塘极速王实至名归！',
    completeEn:
      'Total domination on both banks of the Qiantang! All three rivals ate your neon dust — hail the Street King!',
    rewardCash: 10000,
    rewardRep: 850,
    isRace: true,
    startPos: { x: 352, z: -140 },
    spawnVehicle: { type: 'weichi_gt', x: 352, z: -138, yaw: 0 },
    checkpoints: [
      {
        x: 352,
        z: 30,
        radius: 19,
        labelZh: '江滨大道极速直道 (1/7)',
        labelEn: 'Riverfront Straightaway (1/7)',
        requireVehicle: true,
      },
      {
        x: 352,
        z: 185,
        radius: 19,
        labelZh: '左切驶入钱塘江大桥引桥 (2/7)',
        labelEn: 'Turn East onto Qiantang Bridge (2/7)',
        requireVehicle: true,
      },
      {
        x: 452,
        z: 185,
        radius: 19,
        labelZh: '跨越钱塘江大桥切入奥体大道 (3/7)',
        labelEn: 'Cross Qiantang Bridge to Olympic Blvd (3/7)',
        requireVehicle: true,
      },
      {
        x: 452,
        z: 10,
        radius: 19,
        labelZh: '全速掠过奥体大莲花体育场 (4/7)',
        labelEn: 'Blast Past Olympic Big Lotus (4/7)',
        requireVehicle: true,
      },
      {
        x: 452,
        z: -165,
        radius: 19,
        labelZh: '左切驶上钱江三桥北返西岸 (5/7)',
        labelEn: 'Turn West onto North Bridge (5/7)',
        requireVehicle: true,
      },
      {
        x: 352,
        z: -165,
        radius: 19,
        labelZh: '飞跃钱江三桥直冲大金球 (6/7)',
        labelEn: 'Exit North Bridge Southbound (6/7)',
        requireVehicle: true,
      },
      {
        x: 352,
        z: -22,
        radius: 20,
        labelZh: '终极冲线：钱江新城大金球广场 (7/7)',
        labelEn: 'Finish Line: Golden Globe Plaza (7/7)',
        requireVehicle: true,
      },
    ],
    achievementOnComplete: 'STREET_KING',
  },
  {
    id: 'ch6_king_of_hangzhou',
    chapter: 6,
    titleZh: '终章 · 杭城风云',
    titleEn: 'Finale: King of Hangzhou',
    speakerZh: '阿龙 & 林溪（全城紧急频道）',
    speakerEn: 'Ah Long & Lin Xi (Citywide Comms)',
    briefZh:
      '终局时刻已至！奥体大莲花全城 4 星铁骑戒严启动！强闯钱塘江大桥 -> 贯穿钱江新城 CBD -> 杀穿河坊古街 -> 登顶夕照山雷峰塔观景台，加冕杭城之王！',
    briefEn:
      'The grand finale! 4-star city lockdown begins at Big Lotus! Smash across Qiantang Bridge -> fly through Qianjiang CBD -> weave through Hefang Street -> ascend Sunset Hill to Leifeng Pagoda and claim the city!',
    completeZh:
      '立于雷峰塔巅，西湖落日与钱江霓虹尽收眼底！从断桥到大莲花，整个杭州都在见证你的传奇！',
    completeEn:
      'Atop Leifeng Pagoda overlooking West Lake and Qianjiang\'s neon skyline — you are the undisputed King of Hangzhou!',
    rewardCash: 20000,
    rewardRep: 1500,
    startPos: { x: 452, z: 10 },
    spawnVehicle: { type: 'weichi_gt', x: 452, z: 18, yaw: 0 },
    checkpoints: [
      {
        x: 452,
        z: 68,
        radius: 22,
        labelZh: '全城 4 星戒严启动！南下冲向钱塘江大桥',
        labelEn: '4-Star City Lockdown! Charge South to Qiantang Bridge',
        triggerWanted: 4,
      },
      {
        x: 352,
        z: 185,
        radius: 19,
        labelZh: '强闯钱塘江大桥突入西岸封锁线',
        labelEn: 'Smash Across Qiantang Bridge',
      },
      {
        x: 295,
        z: 45,
        radius: 19,
        labelZh: '极速贯穿钱江新城 CBD 核心区',
        labelEn: 'Fly Through Qianjiang CBD',
      },
      {
        x: 82,
        z: 232,
        radius: 17,
        labelZh: '穿越河坊古街红灯笼夜市',
        labelEn: 'Weave Through Hefang Ancient Street',
      },
      {
        x: -128,
        z: 178,
        radius: 17,
        labelZh: '登顶夕照山雷峰塔观景台 · 加冕杭城之王',
        labelEn: 'Ascend Sunset Hill to Leifeng Pagoda Overlook',
        triggerWanted: 0,
      },
    ],
    achievementOnComplete: 'KING_OF_HANGZHOU',
  },
];

interface RivalRacerState {
  vehicle: Vehicle;
  cpIndex: number;
  finished: boolean;
  baseSpeedRatio: number;
  laneOffset: number;
}

export interface TaxiTarget {
  x: number;
  z: number;
  nameZh: string;
  nameEn: string;
  reward: number;
}

export interface MissionUpdateState {
  playerX: number;
  playerZ: number;
  inVehicle: Vehicle | null;
  wantedStars: number;
  world: {
    resolveCircleCollision: (
      x: number,
      z: number,
      r: number,
    ) => { x: number; z: number; hit: boolean; normalX: number; normalZ: number };
  };
  particles: ParticleSystem;
  nightFactor: number;
  scene: THREE.Scene;
}

export interface MissionUpdateResult {
  completedMission?: MissionDef;
  failedMission?: MissionDef;
  triggerWanted?: number;
  taxiCompletedReward?: number;
  racePosition?: number;
  checkpointAdvanced?: boolean;
}

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Manages the 6-chapter Hangzhou Vice Story Missions, Instant Taxi/Delivery Gigs,
 * AI Street Race Rivals, and the animated 3D Waypoint Beacon.
 */
export class MissionManager {
  public activeMission: MissionDef | null = null;
  public checkpointIndex = 0;
  public timeRemaining = 0;
  public hackProgress = 0;
  public taxiTarget: TaxiTarget | null = null;
  public racerVehicles: Vehicle[] = [];

  private rivalStates: RivalRacerState[] = [];
  private checkpointElapsed = 0;

  // Animated 3D Waypoint Beacon components
  private readonly beaconGroup: THREE.Group;
  private readonly pillarMesh: THREE.Mesh;
  private readonly pillarMat: THREE.MeshBasicMaterial;
  private readonly coreBeamMesh: THREE.Mesh;
  private readonly coreBeamMat: THREE.MeshBasicMaterial;
  private readonly outerRingMesh: THREE.Mesh;
  private readonly outerRingMat: THREE.MeshBasicMaterial;
  private readonly innerHexMesh: THREE.Mesh;
  private readonly innerHexMat: THREE.MeshBasicMaterial;
  private readonly arrowGroup: THREE.Group;
  private readonly arrowMat: THREE.MeshBasicMaterial;
  private readonly hackFillMesh: THREE.Mesh;
  private readonly hackFillMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    this.beaconGroup = new THREE.Group();
    this.beaconGroup.visible = false;

    // Tall translucent vertical sky pillar visible from across Hangzhou
    const pillarGeo = new THREE.CylinderGeometry(1.1, 2.35, 72, 20, 1, true);
    this.pillarMat = new THREE.MeshBasicMaterial({
      color: 0x1ee3cf,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.pillarMesh = new THREE.Mesh(pillarGeo, this.pillarMat);
    this.pillarMesh.position.y = 36;
    this.pillarMesh.frustumCulled = false;
    this.beaconGroup.add(this.pillarMesh);

    // Bright inner laser core
    const coreGeo = new THREE.CylinderGeometry(0.28, 0.55, 72, 12, 1, true);
    this.coreBeamMat = new THREE.MeshBasicMaterial({
      color: 0x9ffff5,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.coreBeamMesh = new THREE.Mesh(coreGeo, this.coreBeamMat);
    this.coreBeamMesh.position.y = 36;
    this.coreBeamMesh.frustumCulled = false;
    this.beaconGroup.add(this.coreBeamMesh);

    // Outer pulsing ground torus ring
    const outerRingGeo = new THREE.TorusGeometry(4.2, 0.24, 10, 40);
    outerRingGeo.rotateX(Math.PI / 2);
    this.outerRingMat = new THREE.MeshBasicMaterial({
      color: 0x1ee3cf,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.outerRingMesh = new THREE.Mesh(outerRingGeo, this.outerRingMat);
    this.outerRingMesh.position.y = 0.28;
    this.beaconGroup.add(this.outerRingMesh);

    // Inner rotating neon hexagon ring
    const innerHexGeo = new THREE.RingGeometry(2.1, 2.75, 6);
    innerHexGeo.rotateX(-Math.PI / 2);
    this.innerHexMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.innerHexMesh = new THREE.Mesh(innerHexGeo, this.innerHexMat);
    this.innerHexMesh.position.y = 0.22;
    this.beaconGroup.add(this.innerHexMesh);

    // Expanding disc fill while hacking terminal
    const hackFillGeo = new THREE.CircleGeometry(3.8, 28);
    hackFillGeo.rotateX(-Math.PI / 2);
    this.hackFillMat = new THREE.MeshBasicMaterial({
      color: 0x2ef5d0,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.hackFillMesh = new THREE.Mesh(hackFillGeo, this.hackFillMat);
    this.hackFillMesh.position.y = 0.18;
    this.hackFillMesh.visible = false;
    this.beaconGroup.add(this.hackFillMesh);

    // Floating spinning directional arrow + crystal diamond
    this.arrowGroup = new THREE.Group();
    this.arrowMat = new THREE.MeshBasicMaterial({
      color: 0x1ee3cf,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const arrowTipGeo = new THREE.ConeGeometry(1.35, 2.4, 4);
    arrowTipGeo.rotateX(Math.PI);
    const arrowTip = new THREE.Mesh(arrowTipGeo, this.arrowMat);
    arrowTip.position.y = 0;
    this.arrowGroup.add(arrowTip);

    const arrowShaftGeo = new THREE.BoxGeometry(0.62, 1.8, 0.62);
    const arrowShaft = new THREE.Mesh(arrowShaftGeo, this.arrowMat);
    arrowShaft.position.y = 1.9;
    this.arrowGroup.add(arrowShaft);

    this.arrowGroup.position.y = 6.5;
    this.beaconGroup.add(this.arrowGroup);

    scene.add(this.beaconGroup);
  }

  public startMission(
    missionId: string,
    scene: THREE.Scene,
    onSpawnVehicle?: (type: VehicleType, x: number, z: number, yaw: number) => void,
  ): MissionDef | null {
    const mission = STORY_MISSIONS.find((m) => m.id === missionId);
    if (!mission) return null;

    this.cancelMission(scene);

    this.activeMission = mission;
    this.checkpointIndex = 0;
    this.timeRemaining = mission.timeLimit ?? 0;
    this.hackProgress = 0;
    this.checkpointElapsed = 0;
    this.taxiTarget = null;

    if (mission.spawnVehicle && onSpawnVehicle) {
      const sv = mission.spawnVehicle;
      onSpawnVehicle(sv.type, sv.x, sv.z, sv.yaw);
    }

    if (mission.isRace) {
      this.spawnRaceRivals(scene, mission);
    }

    this.syncBeaconTransform(0);
    return mission;
  }

  public cancelMission(scene: THREE.Scene): void {
    for (let i = 0; i < this.racerVehicles.length; i++) {
      this.racerVehicles[i].dispose(scene);
    }
    this.racerVehicles = [];
    this.rivalStates = [];
    this.activeMission = null;
    this.checkpointIndex = 0;
    this.timeRemaining = 0;
    this.hackProgress = 0;
    this.checkpointElapsed = 0;

    if (!this.taxiTarget) {
      this.beaconGroup.visible = false;
    }
  }

  public startTaxiGig(
    fromX: number,
    fromZ: number,
  ): { nameZh: string; nameEn: string; reward: number } {
    // Pick a random dry-land landmark > 180m away from player
    const eligible = LANDMARKS.filter((lm) => {
      const dist = Math.hypot(lm.x - fromX, lm.z - fromZ);
      return dist > 180 && !isWaterAt(lm.x, lm.z);
    });

    let chosen = eligible[Math.floor(Math.random() * eligible.length)];
    if (!chosen) {
      // Fallback: pick farthest landmark on map
      let maxDist = -1;
      for (const lm of LANDMARKS) {
        const d = Math.hypot(lm.x - fromX, lm.z - fromZ);
        if (d > maxDist) {
          maxDist = d;
          chosen = lm;
        }
      }
    }

    const dist = Math.hypot(chosen.x - fromX, chosen.z - fromZ);
    // Scale reward smoothly from ¥1,200 to ¥2,400 based on trip distance
    const rawReward = 1200 + Math.min(1200, Math.max(0, (dist - 180) * 3.1));
    const reward = Math.max(1200, Math.min(2400, Math.round(rawReward / 50) * 50));

    this.taxiTarget = {
      x: chosen.x,
      z: chosen.z,
      nameZh: chosen.nameZh,
      nameEn: chosen.nameEn,
      reward,
    };

    if (!this.activeMission) {
      this.syncBeaconTransform(0);
    }

    return {
      nameZh: chosen.nameZh,
      nameEn: chosen.nameEn,
      reward,
    };
  }

  public getActiveTarget(): {
    x: number;
    z: number;
    labelZh: string;
    labelEn: string;
    color: string;
  } | null {
    if (this.activeMission) {
      const cp = this.activeMission.checkpoints[this.checkpointIndex];
      if (!cp) return null;
      let color = '#1ee3cf';
      if (this.activeMission.isRace) {
        color = '#ff9f2e';
      } else if (cp.requireBoat) {
        color = '#00e5ff';
      } else if (cp.hackDuration && cp.hackDuration > 0) {
        color = '#ff6b4a';
      } else if (cp.clearWantedTarget) {
        color = '#f5b942';
      }
      return {
        x: cp.x,
        z: cp.z,
        labelZh: cp.labelZh,
        labelEn: cp.labelEn,
        color,
      };
    }

    if (this.taxiTarget) {
      return {
        x: this.taxiTarget.x,
        z: this.taxiTarget.z,
        labelZh: `闪送/出租车目的地：${this.taxiTarget.nameZh}`,
        labelEn: `Fare Drop-Off: ${this.taxiTarget.nameEn}`,
        color: '#ffd13b',
      };
    }

    return null;
  }

  public update(
    dt: number,
    elapsed: number,
    state: MissionUpdateState,
  ): MissionUpdateResult {
    const safeDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;
    const result: MissionUpdateResult = {};

    // 1. Update Story Mission
    if (this.activeMission) {
      const mission = this.activeMission;
      this.checkpointElapsed += safeDt;

      // Countdown timer for timed chapters (Chapter 2 & Chapter 4)
      if (mission.timeLimit && mission.timeLimit > 0) {
        this.timeRemaining = Math.max(0, this.timeRemaining - safeDt);
        if (this.timeRemaining <= 0) {
          this.cancelMission(state.scene);
          result.failedMission = mission;
          this.syncBeaconTransform(elapsed);
          return result;
        }
      }

      // Drive AI Rival Racers during street race chapters (Chapter 5)
      if (mission.isRace && this.rivalStates.length > 0) {
        this.updateRaceRivals(safeDt, elapsed, mission, state);
        result.racePosition = this.computePlayerRacePosition(
          mission,
          state.playerX,
          state.playerZ,
        );
      }

      const cp = mission.checkpoints[this.checkpointIndex];
      if (cp) {
        const dist = Math.hypot(state.playerX - cp.x, state.playerZ - cp.z);
        const insideRadius = dist <= cp.radius;

        const meetsOnFoot = !cp.requireOnFoot || state.inVehicle === null;
        const meetsBoat =
          !cp.requireBoat ||
          (state.inVehicle !== null && Boolean(state.inVehicle.spec.isBoat));
        const meetsVehicle = !cp.requireVehicle || state.inVehicle !== null;
        const meetsRequirements = meetsOnFoot && meetsBoat && meetsVehicle;

        const evadedPatrol =
          Boolean(cp.clearWantedTarget) &&
          this.checkpointElapsed > 1.5 &&
          state.wantedStars === 0;

        let reached = false;
        if (evadedPatrol) {
          reached = true;
        } else if (insideRadius && meetsRequirements) {
          if (cp.hackDuration && cp.hackDuration > 0) {
            this.hackProgress = Math.min(1, this.hackProgress + safeDt / cp.hackDuration);
            if (this.hackProgress >= 1) {
              reached = true;
            }
          } else {
            reached = true;
          }
        } else if (cp.hackDuration && cp.hackDuration > 0 && this.hackProgress > 0) {
          this.hackProgress = Math.max(0, this.hackProgress - safeDt * 0.45);
        }

        if (reached) {
          const groundY = isWaterAt(cp.x, cp.z)
            ? WATER_LEVEL + 0.3
            : getTerrainHeightAt(cp.x, cp.z);
          const burstColor = mission.isRace
            ? 0xff9f2e
            : cp.requireBoat
              ? 0x00e5ff
              : 0x2ef5d0;
          state.particles.emitCollectBurst(cp.x, groundY + 1.4, cp.z, burstColor);

          if (cp.triggerWanted !== undefined) {
            result.triggerWanted = cp.triggerWanted;
          }

          this.hackProgress = 0;
          this.checkpointElapsed = 0;
          this.checkpointIndex++;
          result.checkpointAdvanced = true;

          if (this.checkpointIndex >= mission.checkpoints.length) {
            result.completedMission = mission;
            this.cancelMission(state.scene);
          }
        }
      }
    }

    // 2. Update Instant Taxi / Delivery Side-Gig
    if (this.taxiTarget) {
      const dist = Math.hypot(
        state.playerX - this.taxiTarget.x,
        state.playerZ - this.taxiTarget.z,
      );
      if (dist <= 16.5) {
        const groundY = getTerrainHeightAt(this.taxiTarget.x, this.taxiTarget.z);
        state.particles.emitCollectBurst(
          this.taxiTarget.x,
          groundY + 1.5,
          this.taxiTarget.z,
          0xffd13b,
        );
        result.taxiCompletedReward = this.taxiTarget.reward;
        this.taxiTarget = null;
      }
    }

    // 3. Animate 3D Waypoint Beacon
    this.syncBeaconTransform(elapsed);

    return result;
  }

  private spawnRaceRivals(scene: THREE.Scene, mission: MissionDef): void {
    const startX = mission.startPos.x;
    const startZ = mission.startPos.z;

    const rivalConfigs: Array<{
      id: string;
      type: VehicleType;
      color: number;
      dx: number;
      dz: number;
      speedRatio: number;
      laneOffset: number;
    }> = [
      {
        id: 'rival_coral_gt',
        type: 'weichi_gt',
        color: 0xff6b4a, // Sunset Coral
        dx: -4.4,
        dz: 6,
        speedRatio: 0.84,
        laneOffset: -3.2,
      },
      {
        id: 'rival_gold_gt',
        type: 'weichi_gt',
        color: 0xf5b942, // Golden Globe Gold
        dx: 4.4,
        dz: 6,
        speedRatio: 0.80,
        laneOffset: 3.2,
      },
      {
        id: 'rival_pearl_suv',
        type: 'suv',
        color: 0xeef3f9, // Glacier Pearl
        dx: -4.4,
        dz: -4,
        speedRatio: 0.92,
        laneOffset: 0,
      },
    ];

    for (const cfg of rivalConfigs) {
      const v = new Vehicle(
        cfg.id,
        cfg.type,
        startX + cfg.dx,
        startZ + cfg.dz,
        0, // Facing +Z south along Riverfront Blvd
        scene,
        cfg.color,
      );
      v.isRacer = true;
      this.racerVehicles.push(v);
      this.rivalStates.push({
        vehicle: v,
        cpIndex: 0,
        finished: false,
        baseSpeedRatio: cfg.speedRatio,
        laneOffset: cfg.laneOffset,
      });
    }
  }

  private updateRaceRivals(
    dt: number,
    elapsed: number,
    mission: MissionDef,
    state: MissionUpdateState,
  ): void {
    const playerProgress = this.computeProgressScore(
      mission,
      this.checkpointIndex,
      state.playerX,
      state.playerZ,
    );

    for (let i = 0; i < this.rivalStates.length; i++) {
      const rival = this.rivalStates[i];
      const v = rival.vehicle;

      if (rival.finished) {
        v.update(
          dt,
          elapsed,
          { throttle: 0, brake: 0.7, steer: 0, handbrake: true, nitro: false },
          state.world,
          state.particles,
          state.nightFactor,
        );
        continue;
      }

      const cp = mission.checkpoints[rival.cpIndex];
      if (!cp) {
        rival.finished = true;
        continue;
      }

      // Slight lane separation on long straights so rivals look like a real racing pack
      const targetX = cp.x + rival.laneOffset * 0.45;
      const targetZ = cp.z;
      const dx = targetX - v.x;
      const dz = targetZ - v.z;
      const dist = Math.hypot(dx, dz);

      if (dist <= Math.max(14, cp.radius * 0.85)) {
        rival.cpIndex++;
        if (rival.cpIndex >= mission.checkpoints.length) {
          rival.finished = true;
        }
        continue;
      }

      const desiredYaw = Math.atan2(dx, dz);
      const angDiff = wrapAngle(desiredYaw - v.yaw);
      const steer = Math.max(-1, Math.min(1, angDiff * 1.85));

      // Gentle rubber-banding keeps the race exciting and fair
      const rivalProgress = this.computeProgressScore(mission, rival.cpIndex, v.x, v.z);
      const leadDiff = rivalProgress - playerProgress;
      let paceMult = rival.baseSpeedRatio;
      if (leadDiff > 70) {
        paceMult *= 0.72;
      } else if (leadDiff < -70) {
        paceMult = Math.min(1.0, paceMult * 1.12);
      }

      const sharpTurn = Math.abs(angDiff) > 0.65;
      const targetSpeed = v.spec.maxSpeed * paceMult * (sharpTurn ? 0.56 : 1.0);
      const throttle = v.speed < targetSpeed ? (sharpTurn ? 0.62 : 0.94) : 0.25;
      const brake = sharpTurn && v.speed > targetSpeed * 1.2 ? 0.55 : 0;
      const useNitro = !sharpTurn && dist > 65 && leadDiff < -20 && v.nitro > 30;

      v.update(
        dt,
        elapsed,
        {
          throttle,
          brake,
          steer,
          handbrake: Math.abs(angDiff) > 1.15 && v.speed > 18,
          nitro: useNitro,
        },
        state.world,
        state.particles,
        state.nightFactor,
      );
    }
  }

  private computeProgressScore(
    mission: MissionDef,
    cpIndex: number,
    x: number,
    z: number,
  ): number {
    if (cpIndex >= mission.checkpoints.length) {
      return mission.checkpoints.length * 1000 + 500;
    }
    const cp = mission.checkpoints[cpIndex];
    const dist = Math.hypot(cp.x - x, cp.z - z);
    return cpIndex * 1000 - dist;
  }

  private computePlayerRacePosition(
    mission: MissionDef,
    playerX: number,
    playerZ: number,
  ): number {
    const playerScore = this.computeProgressScore(
      mission,
      this.checkpointIndex,
      playerX,
      playerZ,
    );
    let position = 1;
    for (let i = 0; i < this.rivalStates.length; i++) {
      const r = this.rivalStates[i];
      const rivalScore = this.computeProgressScore(
        mission,
        r.cpIndex,
        r.vehicle.x,
        r.vehicle.z,
      );
      if (rivalScore > playerScore) {
        position++;
      }
    }
    return position;
  }

  private syncBeaconTransform(elapsed: number): void {
    const target = this.getActiveTarget();
    if (!target) {
      this.beaconGroup.visible = false;
      return;
    }

    this.beaconGroup.visible = true;
    const baseY = isWaterAt(target.x, target.z)
      ? WATER_LEVEL + 0.15
      : getTerrainHeightAt(target.x, target.z);
    this.beaconGroup.position.set(target.x, baseY, target.z);

    // Apply vibrant checkpoint color
    const hexColor = parseInt(target.color.replace('#', ''), 16);
    this.pillarMat.color.setHex(hexColor);
    this.outerRingMat.color.setHex(hexColor);
    this.arrowMat.color.setHex(hexColor);

    // Pulse & rotate rings and floating directional arrow
    const pulse = 1 + Math.sin(elapsed * 4.2) * 0.08;
    const cpRadius =
      this.activeMission?.checkpoints[this.checkpointIndex]?.radius ?? 14;
    const ringScale = Math.max(0.85, Math.min(1.65, cpRadius / 11)) * pulse;
    this.outerRingMesh.scale.set(ringScale, 1, ringScale);

    this.innerHexMesh.rotation.z = elapsed * 1.45;
    this.innerHexMesh.scale.setScalar(0.95 + Math.cos(elapsed * 3.6) * 0.08);

    this.pillarMat.opacity = 0.2 + Math.sin(elapsed * 3.0) * 0.05;
    this.coreBeamMat.opacity = 0.32 + Math.sin(elapsed * 5.0) * 0.08;

    this.arrowGroup.position.y = 6.8 + Math.sin(elapsed * 4.0) * 1.15;
    this.arrowGroup.rotation.y = elapsed * 2.1;

    // Show radial fill while player is actively hacking a terminal
    if (this.hackProgress > 0.005) {
      this.hackFillMesh.visible = true;
      const fillScale = Math.max(0.1, this.hackProgress * ringScale);
      this.hackFillMesh.scale.set(fillScale, 1, fillScale);
      this.hackFillMat.opacity = 0.38 + Math.sin(elapsed * 14) * 0.12;
    } else {
      this.hackFillMesh.visible = false;
    }
  }
}

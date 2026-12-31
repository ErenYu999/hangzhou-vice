import type { LandmarkDef } from '../types';
import { LANDMARKS } from './hangzhouData';

export interface LandmarkLore {
  landmarkId: string;
  titleZh: string;
  titleEn: string;
  factZh: string;
  factEn: string;
  slangZh: string;
  slangEn: string;
}

export interface DiscoveryEvent {
  landmark: LandmarkDef;
  lore: LandmarkLore;
  bonusCash: number;
  discoveredCount: number;
  totalCount: number;
  bannerZh: string;
  bannerEn: string;
}

export interface CodexEntry {
  landmark: LandmarkDef;
  lore: LandmarkLore;
  discovered: boolean;
}

export const DISCOVERY_RADIUS = 36;
export const DISCOVERY_BONUS_CASH = 500;

export const LANDMARK_LORE: Record<string, LandmarkLore> = {
  broken_bridge: {
    landmarkId: 'broken_bridge',
    titleZh: '断桥残雪 · 白堤起点',
    titleEn: 'Broken Bridge · Lingering Snow',
    factZh:
      '白堤东端的千年石拱桥，因冬雪初霁时阳面先融、远望桥面似断非断而得名，也是许仙与白素贞借伞定情的传说之地。清晨常有老杭州提着紫砂壶泡一盏头采龙井茶，迎着湖风看晨光洒满西湖。',
    factEn:
      'Standing at the eastern start of Bai Causeway, Broken Bridge earned its name because winter snow melts first on its sunny crown, creating the illusion of a split arch. Immortalized by the Legend of the White Snake, it is where locals sip fragrant Longjing tea at dawn.',
    slangZh: '老底子杭州人讲：断桥看夕阳配一盏西湖龙井茶，真是毛好类！',
    slangEn: 'Old-school locals say: "Broken Bridge sunset with West Lake Longjing tea — mao hao lei (pure perfection)!"',
  },
  leifeng_pagoda: {
    landmarkId: 'leifeng_pagoda',
    titleZh: '雷峰夕照 · 夕照山巅',
    titleEn: 'Leifeng Pagoda · Sunset Ridge',
    factZh:
      '始建于公元975年吴越国时期，巍立于西湖南岸夕照山巅。每逢黄昏，残阳如金流淌在八面铜瓦飞檐之上，“雷峰夕照”与远方的断桥遥相呼应，是杭城最佳的高地全景机位。',
    factEn:
      'First erected in 975 AD during the Wuyue Kingdom atop Sunset Hill, Leifeng Pagoda crowns West Lake\'s southern shore. At golden hour its octagonal bronze eaves blaze like molten copper—the finest panoramic vantage point in Hangzhou.',
    slangZh: '站到夕照山顶俯瞰西湖全景，整个杭城尽收眼底，木佬佬赞！',
    slangEn: 'Looking over West Lake from Sunset Hill as the city lights ignite — mu lao lao zan (absolutely phenomenal)!',
  },
  hubin_pier: {
    landmarkId: 'hubin_pier',
    titleZh: '湖滨游船码头 · 三潭航线',
    titleEn: 'Hubin Pier · Three Pools Mooring',
    factZh:
      '驶向一元人民币背面风景“三潭印月”的黄金起点，毗邻每晚人潮涌动的西湖音乐喷泉。登艇夜游前，在岸边买一套刚在铁板上压得焦香酥脆、抹满甜面酱的葱包桧，才是地道湖滨打开方式。',
    factEn:
      'The flagship dock for cruises to Three Pools Mirroring the Moon—featured on the 1-yuan banknote—right beside the nightly West Lake Musical Fountain. Locals grab a sizzling, griddle-pressed Congbaohui scallion pancake before casting off.',
    slangZh: '吹吹西湖夜风，咬一口现压焦香个葱包桧，心里头老落胃个！',
    slangEn: 'Evening lake breeze plus a piping-hot Congbaohui pancake — lao luo wei (deeply comforting to the soul)!',
  },
  hubin_in77: {
    landmarkId: 'hubin_in77',
    titleZh: '湖滨银泰 in77 · 延安路潮核',
    titleEn: 'Hubin In77 · Neon Fashion Pulse',
    factZh:
      '西湖东岸最炙手可热的潮流地标，国际潮牌巨幕、复古洋楼与午夜超跑聚会在这里无缝碰撞。转角深巷里还藏着老字号面馆，一碗笋片雪菜瘦肉滚烫出锅的片儿川，瞬间唤醒整座城市的烟火气。',
    factEn:
      'Hangzhou\'s premier lakeside style district, where glowing luxury facades and midnight supercar meets sit steps from historic lanes. Duck around the corner for a steaming bowl of Pian\'erchuan noodles loaded with crisp bamboo shoots and pickled mustard greens.',
    slangZh: '延安路荡马路逛完 in77，拐进巷口整一碗热腾腾个片儿川，介套夜生活毛好类！',
    slangEn: 'Cruising Yan\'an Rd past In77, then scoring midnight Pian\'erchuan noodles in a side lane — mao hao lei!',
  },
  hefang_street: {
    landmarkId: 'hefang_street',
    titleZh: '河坊街 · 南宋御街烟火',
    titleEn: 'Hefang Street · Southern Song Alleys',
    factZh:
      '昔日南宋都城临安的皇城根商业通衢，粉墙黛瓦与红灯笼绵延成河。百年中药铺、丝绸扇庄与小吃摊比邻而居，刚出笼的绯红定胜糕松软清甜，配上滋滋作响的葱包桧，满街都是老杭城记忆。',
    factEn:
      'Once the bustling heart of Southern Song capital Lin\'an, Hefang Street glows beneath crimson lanterns and whitewashed eaves. Century-old apothecaries stand beside stalls steaming rosy Dingsheng Victory Rice Cakes and pressing crispy Congbaohui.',
    slangZh: '来河坊街买块热乎乎个定胜糕，保你飙车做任务样样灵光、木佬佬赞！',
    slangEn: 'Grab a fresh Dingsheng Victory Cake on Hefang Street — guaranteed ling guang (top luck) and mu lao lao zan!',
  },
  golden_globe: {
    landmarkId: 'golden_globe',
    titleZh: '钱江新城·大金球 · 日月同辉',
    titleEn: 'The Golden Globe · Sun & Moon Icon',
    factZh:
      '高达85米的金色玻璃穹顶球体建筑，以“旭日”之姿与南侧弯月造型的杭州大剧院遥相呼应，共同构成钱江新城最具辨识度的“日月同辉”天际线，也是杭城夜色赛车圈公认的终极打卡点。',
    factEn:
      'This 85-meter gilded glass sphere rises like a golden sun opposite the crescent-shaped Grand Theatre, forming Qianjiang New City\'s celebrated "Sun and Moon in Harmony" skyline and the city\'s ultimate midnight drift backdrop.',
    slangZh: '大金球一亮灯，钱江新城个排面直接拉满，煞克得不得了！',
    slangEn: 'Once the Golden Globe ignites along the riverfront, Qianjiang looks sha ke (razor-sharp and dazzling)!',
  },
  grand_theatre: {
    landmarkId: 'grand_theatre',
    titleZh: '杭州大剧院 · 钱塘新月',
    titleEn: 'Hangzhou Grand Theatre · Silver Crescent',
    factZh:
      '形如一弯银色新月轻卧在镜面水池之上，与大金球组成“日月同辉”。夜幕降临时，这里是欣赏钱江新城百栋摩天楼联动巨幕灯光秀的最佳前排看台，江风与合成器音浪交织出赛博江南。',
    factEn:
      'Sculpted like a silver crescent moon resting atop a reflecting pool, the Grand Theatre pairs with the Golden Globe as Qianjiang\'s signature silhouette—and serves as the front-row terrace for Hangzhou\'s city-wide skyscraper light show.',
    slangZh: '大剧院广场吹着江风看灯光秀，再听一曲西湖电音，落胃到家啦！',
    slangEn: 'Watching the CBD light show from the Grand Theatre plaza with river wind and synthwave — pure luo wei bliss!',
  },
  civic_center: {
    landmarkId: 'civic_center',
    titleZh: '杭州市民中心 · 天圆地方',
    titleEn: 'Hangzhou Civic Center · Heaven & Earth',
    factZh:
      '六座通透玻璃塔楼环抱高空环形连廊，将传统“天圆地方”意象化作未来主义几何奇观。入夜后数以万计的 LED 幕墙流光奔涌，与西湖的古典柔波形成跨越千年的双城对话。',
    factEn:
      'Six glass towers linked by a sweeping elevated sky-ring translate the ancient ideal of "Round Heaven, Square Earth" into futuristic geometry. After dark, animated LED curtains ripple across the plaza like neon tides.',
    slangZh: '六座高楼围成大圆环，天圆地方个格局，老杭州看了都要夸木佬佬赞！',
    slangEn: 'Six towers crowning a glowing sky-ring — even old-school locals nod and say mu lao lao zan!',
  },
  binjiang_tech: {
    landmarkId: 'binjiang_tech',
    titleZh: '滨江云谷 · 硅谷极速带',
    titleEn: 'Binjiang Tech Park · Silicon Corridor',
    factZh:
      '钱塘江南岸的硬核科创走廊，汇聚了云计算、人工智能与智能纯电超跑研发中心。深夜写字楼灯火通明，工程师们手捧冰萃龙井茶配一碗外卖片儿川，窗外江南大道则是霓虹电车的极速试炼场。',
    factEn:
      'South of the Qiantang River pulses Hangzhou\'s AI, cloud, and EV innovation hub. Late-night engineers refuel on iced Longjing cold brew and Pian\'erchuan noodles while neon electric supercars test their launch control along Jiangnan Boulevard.',
    slangZh: '滨江熬完夜开纯电超跑兜一圈江南大道，吹吹钱塘晚风毛好类！',
    slangEn: 'Finish a midnight deploy in Binjiang, then rip an EV supercar down Jiangnan Blvd — mao hao lei!',
  },
  big_lotus: {
    landmarkId: 'big_lotus',
    titleZh: '杭州奥体大莲花 · 钱塘潮涌',
    titleEn: 'Big Lotus Stadium · Qiantang Crown',
    factZh:
      '由28片巨型银白钢构花瓣编织而成的八万人主体育场，灵感源自西湖荷韵与杭州丝绸经纬。矗立在钱塘江畔，既见证了亚运荣光，也俯瞰着奔腾东去的钱塘大潮与霓虹跨江大桥。',
    factEn:
      'Woven from 28 sweeping steel petals inspired by West Lake lotuses and Hangzhou silk, this 80,000-seat Asian Games centerpiece anchors the eastern riverfront beside the legendary Qiantang tidal bore and illuminated river bridges.',
    slangZh: '轰着油门冲过钱塘江大桥直奔大莲花，这波排面木佬佬赞、爽到落胃！',
    slangEn: 'Blasting across Qiantang Bridge straight toward the Big Lotus — mu lao lao zan and totally luo wei!',
  },
};

export class DiscoveryTracker {
  readonly radius: number;
  readonly bonusCash: number;
  private discovered: Set<string>;
  private onDiscover?: (event: DiscoveryEvent) => void;

  constructor(
    initialDiscovered?: Iterable<string>,
    onDiscover?: (event: DiscoveryEvent) => void,
    radius = DISCOVERY_RADIUS,
    bonusCash = DISCOVERY_BONUS_CASH,
  ) {
    this.discovered = new Set<string>();
    this.onDiscover = onDiscover;
    this.radius = radius;
    this.bonusCash = bonusCash;

    if (initialDiscovered) {
      this.load(initialDiscovered);
    }
  }

  /**
   * Check player world coordinates against all Hangzhou landmarks.
   * Awards a one-time ¥500 discovery bonus + lore banner the first time the player enters a landmark's 36m radius.
   */
  update(playerX: number, playerZ: number): DiscoveryEvent | null {
    const radiusSq = this.radius * this.radius;

    for (const landmark of LANDMARKS) {
      if (this.discovered.has(landmark.id)) continue;

      const dx = playerX - landmark.x;
      const dz = playerZ - landmark.z;
      if (dx * dx + dz * dz <= radiusSq) {
        this.discovered.add(landmark.id);
        const lore = LANDMARK_LORE[landmark.id] ?? {
          landmarkId: landmark.id,
          titleZh: landmark.nameZh,
          titleEn: landmark.nameEn,
          factZh: landmark.nameZh,
          factEn: landmark.nameEn,
          slangZh: '木佬佬赞！',
          slangEn: 'Mu lao lao zan!',
        };

        const discoveredCount = this.discovered.size;
        const totalCount = LANDMARKS.length;
        const event: DiscoveryEvent = {
          landmark,
          lore,
          bonusCash: this.bonusCash,
          discoveredCount,
          totalCount,
          bannerZh: `${landmark.icon} 发现新地标「${lore.titleZh}」+¥${this.bonusCash} (${discoveredCount}/${totalCount}) · ${lore.slangZh}`,
          bannerEn: `${landmark.icon} Landmark Discovered: ${lore.titleEn} +¥${this.bonusCash} (${discoveredCount}/${totalCount}) · ${lore.slangEn}`,
        };

        this.onDiscover?.(event);
        return event;
      }
    }

    return null;
  }

  isDiscovered(landmarkId: string): boolean {
    return this.discovered.has(landmarkId);
  }

  getDiscoveredIds(): string[] {
    return Array.from(this.discovered);
  }

  getDiscoveredCount(): number {
    return this.discovered.size;
  }

  getTotalCount(): number {
    return LANDMARKS.length;
  }

  getProgressRatio(): number {
    return LANDMARKS.length > 0 ? this.discovered.size / LANDMARKS.length : 0;
  }

  getLore(landmarkId: string): LandmarkLore | undefined {
    return LANDMARK_LORE[landmarkId];
  }

  getCodexEntries(): CodexEntry[] {
    return LANDMARKS.map((landmark) => ({
      landmark,
      lore: LANDMARK_LORE[landmark.id],
      discovered: this.discovered.has(landmark.id),
    }));
  }

  getNearestLandmark(
    x: number,
    z: number,
  ): { landmark: LandmarkDef; lore: LandmarkLore; distance: number; discovered: boolean } | null {
    let best: LandmarkDef | null = null;
    let bestDistSq = Infinity;

    for (const landmark of LANDMARKS) {
      const dx = x - landmark.x;
      const dz = z - landmark.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        best = landmark;
      }
    }

    if (!best) return null;
    return {
      landmark: best,
      lore: LANDMARK_LORE[best.id],
      distance: Math.sqrt(bestDistSq),
      discovered: this.discovered.has(best.id),
    };
  }

  setOnDiscover(callback: ((event: DiscoveryEvent) => void) | undefined): void {
    this.onDiscover = callback;
  }

  load(ids: Iterable<string>): void {
    this.discovered.clear();
    const validIds = new Set(LANDMARKS.map((lm) => lm.id));
    for (const id of ids) {
      if (validIds.has(id)) {
        this.discovered.add(id);
      }
    }
  }

  reset(): void {
    this.discovered.clear();
  }
}

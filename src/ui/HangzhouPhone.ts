import type { Language, TimePreset, VehicleType } from '../types';
import { RADIO_STATIONS, TIME_LABELS } from '../i18n';
import { VEHICLE_SPECS } from '../world/hangzhouData';

export interface PhoneCallbacks {
  onSpawnVehicle: (type: VehicleType) => void;
  onStartMission: (missionId: string) => void;
  onSelectRadio: (idx: number) => void;
  onSelectWeather: (preset: TimePreset) => void;
  onBribeClearWanted: () => boolean;
  onTogglePhotoMode: () => void;
  onCycleCamera: () => void;
}

export interface SocialPost {
  id: string;
  handle: string;
  avatar: string;
  textZh: string;
  textEn: string;
  tag: string;
  likes: number;
  timeAgo: string;
}

export type ReactivePostKind =
  | 'drift'
  | 'stunt'
  | 'wanted'
  | 'speedtrap'
  | 'mission'
  | 'boat'
  | 'jade';

type AppId = 'home' | 'social' | 'vehicles' | 'contacts' | 'radio' | 'weather' | 'hacker';

interface InternalPost extends SocialPost {
  createdAt: number;
  likedByPlayer: boolean;
  viralBoostRemaining: number;
  isLive?: boolean;
}

interface VehicleOption {
  type: VehicleType;
  icon: string;
  labelZh: string;
  labelEn: string;
  tagZh: string;
  tagEn: string;
}

interface ContactChapter {
  missionId: string;
  chapterLabelZh: string;
  chapterLabelEn: string;
  titleZh: string;
  titleEn: string;
}

interface ContactEntry {
  id: string;
  nameZh: string;
  nameEn: string;
  roleZh: string;
  roleEn: string;
  avatar: string;
  accent: string;
  chapters: ContactChapter[];
}

const BRIBE_COST = 1500;
const MAX_FEED_POSTS = 26;

const VEHICLE_OPTIONS: VehicleOption[] = [
  {
    type: 'weichi_gt',
    icon: '⚡',
    labelZh: '蔚驰 GT-X',
    labelEn: 'Weichi GT-X',
    tagZh: '纯电超跑',
    tagEn: 'EV Supercar',
  },
  {
    type: 'taxi',
    icon: '🚕',
    labelZh: '浙A出租车',
    labelEn: 'Zhe-A Taxi',
    tagZh: '西湖经典',
    tagEn: 'Classic Cab',
  },
  {
    type: 'escooter',
    icon: '🛵',
    labelZh: '西湖小电驴',
    labelEn: 'West Lake E-Scooter',
    tagZh: '街头爆改',
    tagEn: 'Turbo Agile',
  },
  {
    type: 'suv',
    icon: '🚙',
    labelZh: '钱塘 SUV',
    labelEn: 'Qiantang SUV',
    tagZh: '重装旗舰',
    tagEn: 'Apex Armored',
  },
  {
    type: 'patrol',
    icon: '🚓',
    labelZh: '杭城铁骑',
    labelEn: 'Hangzhou Patrol',
    tagZh: '高速拦截',
    tagEn: 'Interceptor',
  },
  {
    type: 'speedboat',
    icon: '🚤',
    labelZh: '西湖快艇',
    labelEn: 'West Lake Boat',
    tagZh: '夜航电动',
    tagEn: 'Cyber Boat',
  },
];

const CONTACTS: ContactEntry[] = [
  {
    id: 'zhou',
    nameZh: '茶馆老周',
    nameEn: 'Old Zhou · Tea House',
    roleZh: '河坊街 · 地下情报掌柜',
    roleEn: 'Hefang St · Underground Fixer',
    avatar: '🍵',
    accent: '#ffb86c',
    chapters: [
      {
        missionId: 'ch1_broken_bridge',
        chapterLabelZh: '第 1 章',
        chapterLabelEn: 'CH.1',
        titleZh: '断桥逃逸',
        titleEn: 'Broken Bridge Escape',
      },
      {
        missionId: 'ch2_longjing_express',
        chapterLabelZh: '第 2 章',
        chapterLabelEn: 'CH.2',
        titleZh: '龙井闪送',
        titleEn: 'Longjing Express',
      },
    ],
  },
  {
    id: 'alin',
    nameZh: '钱江阿琳',
    nameEn: 'A-Lin · Qianjiang',
    roleZh: '钱江新城 · 霓虹数据黑客',
    roleEn: 'Qianjiang CBD · Cyber Hacker',
    avatar: '🛰️',
    accent: '#1ee3cf',
    chapters: [
      {
        missionId: 'ch3_golden_globe',
        chapterLabelZh: '第 3 章',
        chapterLabelEn: 'CH.3',
        titleZh: '大金球之夜',
        titleEn: 'Golden Globe Heist',
      },
      {
        missionId: 'ch4_west_lake_mirage',
        chapterLabelZh: '第 4 章',
        chapterLabelEn: 'CH.4',
        titleZh: '西湖夜航',
        titleEn: 'West Lake Mirage',
      },
    ],
  },
  {
    id: 'kingk',
    nameZh: '滨江K哥',
    nameEn: 'King K · Binjiang',
    roleZh: '钱塘地下车会 · 极速教父',
    roleEn: 'Binjiang · Street Syndicate',
    avatar: '👑',
    accent: '#ff6b4a',
    chapters: [
      {
        missionId: 'ch5_qiantang_race',
        chapterLabelZh: '第 5 章',
        chapterLabelEn: 'CH.5',
        titleZh: '钱塘极速王',
        titleEn: 'Qiantang Street King',
      },
      {
        missionId: 'ch6_king_of_hangzhou',
        chapterLabelZh: '第 6 章',
        chapterLabelEn: 'CH.6',
        titleZh: '终章 · 杭城风云',
        titleEn: 'Finale: King of Hangzhou',
      },
    ],
  },
];

const WEATHER_ORDER: TimePreset[] = ['sunset', 'night', 'rain', 'dawn'];

const WEATHER_META: Record<
  TimePreset,
  { icon: string; baseHour: number; baseMin: number; temp: string; grad: string }
> = {
  sunset: {
    icon: '🌅',
    baseHour: 18,
    baseMin: 42,
    temp: '24°C',
    grad: 'linear-gradient(135deg, rgba(255,107,74,0.30), rgba(255,184,108,0.18))',
  },
  night: {
    icon: '🌃',
    baseHour: 22,
    baseMin: 18,
    temp: '19°C',
    grad: 'linear-gradient(135deg, rgba(30,227,207,0.24), rgba(59,130,246,0.22))',
  },
  rain: {
    icon: '🌧️',
    baseHour: 16,
    baseMin: 35,
    temp: '17°C',
    grad: 'linear-gradient(135deg, rgba(96,165,250,0.24), rgba(30,227,207,0.16))',
  },
  dawn: {
    icon: '🌤️',
    baseHour: 6,
    baseMin: 24,
    temp: '21°C',
    grad: 'linear-gradient(135deg, rgba(255,184,108,0.28), rgba(251,191,36,0.16))',
  },
};

const SEED_POSTS: SocialPost[] = [
  {
    id: 'seed_1',
    handle: '@西湖摄影老王',
    avatar: '📸',
    textZh:
      '刚在断桥架好三脚架拍西湖落日，一辆蔚驰 GT-X 贴地横着漂过去，把我保温杯里的明前龙井都震出拉花了！',
    textEn:
      'Just set up my tripod on Broken Bridge for sunset—a Weichi GT-X drifted by sideways and shook latte art into my Longjing tea!',
    tag: '#西湖落日 #断桥漂移',
    likes: 2481,
    timeAgo: '3m',
  },
  {
    id: 'seed_2',
    handle: '@钱江超跑俱乐部',
    avatar: '🏎️',
    textZh:
      '大金球地下车库今晚别停 C 区了，听说有位浙A狠人要在江滨大道刷午夜圈速，声浪比钱塘江潮水还炸！',
    textEn:
      'Skip Zone C at the Golden Globe garage tonight—word is a Zhe-A legend is setting midnight laps on Riverfront Blvd louder than the Qiantang tide!',
    tag: '#钱江新城 #大金球',
    likes: 4190,
    timeAgo: '11m',
  },
  {
    id: 'seed_3',
    handle: '@河坊葱包桧大妈',
    avatar: '🥟',
    textZh:
      '刚出锅的葱包桧还冒热气呢，巷口警笛一响排队的全跑去拍短视频了，谁来把这份双蛋素烧鹅领走啊！',
    textEn:
      'Fresh Congbaohui just came off the griddle and the whole line ran off to film a siren chase! Who is claiming this double-egg order?!',
    tag: '#河坊街 #杭城烟火',
    likes: 1865,
    timeAgo: '24m',
  },
  {
    id: 'seed_4',
    handle: '@浙A铁骑播报',
    avatar: '🚔',
    textZh:
      '延安路至庆春东路发现多处霓虹烧胎痕，请过往小电驴注意避让，铁骑高速拦截编队已在高架匝道就位。',
    textEn:
      'Multiple neon tire marks spotted along Yan\'an Rd & Qingchun Ave. E-scooters stay clear—Patrol interceptors are staged on viaduct ramps.',
    tag: '#杭城铁骑 #实时路况',
    likes: 5320,
    timeAgo: '38m',
  },
  {
    id: 'seed_5',
    handle: '@滨江码农不加班',
    avatar: '💻',
    textZh:
      '刚合完代码下楼骑小电驴，江南大道一台超跑喷着氮气蓝火贴脸飞过，我写的微服务延迟都没他零百加速快。',
    textEn:
      'Merged my PR and hopped on my e-scooter when a nitro supercar blasted past on Jiangnan Blvd—lower latency than my microservices.',
    tag: '#滨江云谷 #浙A极速',
    likes: 3142,
    timeAgo: '52m',
  },
];

interface ReactiveTemplate {
  handles: { handle: string; avatar: string }[];
  tag: string;
  baseLikes: [number, number];
  prefixZh: string;
  prefixEn: string;
}

const REACTIVE_TEMPLATES: Record<ReactivePostKind, ReactiveTemplate> = {
  drift: {
    handles: [
      { handle: '@湖滨漂移目击者', avatar: '💨' },
      { handle: '@西湖摄影老王', avatar: '📸' },
      { handle: '@延安路夜跑团', avatar: '🔥' },
    ],
    tag: '#西湖漂移 #烧胎现场',
    baseLikes: [680, 1950],
    prefixZh: '【现场直拍】离谱！刚刚街头上演教科书级横滑漂移：',
    prefixEn: '[LIVE CLIP] Unreal sideways tire-smoke drift caught right on camera: ',
  },
  stunt: {
    handles: [
      { handle: '@钱塘航拍小哥', avatar: '🚁' },
      { handle: '@大剧院观潮客', avatar: '🌙' },
      { handle: '@钱江超跑俱乐部', avatar: '🏎️' },
    ],
    tag: '#飞跃杭城 #高能特技',
    baseLikes: [1240, 3400],
    prefixZh: '【热搜爆了】这车会飞吗？！刚才有台浙A直接凌空起飞：',
    prefixEn: '[VIRAL] Did that car just take flight?! Insane aerial launch over Hangzhou: ',
  },
  wanted: {
    handles: [
      { handle: '@浙A铁骑播报', avatar: '🚔' },
      { handle: '@杭城紧急路况', avatar: '🚨' },
      { handle: '@河坊葱包桧大妈', avatar: '🥟' },
    ],
    tag: '#全城通缉 #铁骑追击',
    baseLikes: [2100, 4800],
    prefixZh: '【全城警报】警灯拉满！杭城多路铁骑正在火速合围：',
    prefixEn: '[CITY ALERT] Sirens blazing across town as Patrol interceptors close in: ',
  },
  speedtrap: {
    handles: [
      { handle: '@杭州测速电子眼', avatar: '⚡' },
      { handle: '@滨江码农不加班', avatar: '💻' },
      { handle: '@钱江超跑俱乐部', avatar: '🏎️' },
    ],
    tag: '#超速抓拍 #贴地飞行',
    baseLikes: [950, 2900],
    prefixZh: '【雷达爆表】测速仪差点烧冒烟！刚拍到残影级极速：',
    prefixEn: '[RADAR FRIED] Speed camera barely caught a neon blur ripping by: ',
  },
  mission: {
    handles: [
      { handle: '@杭城夜线密报', avatar: '📰' },
      { handle: '@钱江风云录', avatar: '🌐' },
      { handle: '@西湖茶馆听风者', avatar: '🍵' },
    ],
    tag: '#杭城头条 #风云再起',
    baseLikes: [3200, 7400],
    prefixZh: '【重磅速递】今晚杭州彻底沸腾了！全城都在热议：',
    prefixEn: '[BREAKING] Hangzhou is buzzing tonight—everyone is talking about: ',
  },
  boat: {
    handles: [
      { handle: '@三潭印月船老大', avatar: '🚤' },
      { handle: '@西湖摄影老王', avatar: '📸' },
      { handle: '@湖滨夜游人', avatar: '🌊' },
    ],
    tag: '#西湖夜航 #霓虹浪花',
    baseLikes: [840, 2300],
    prefixZh: '【西湖快讯】湖面炸出一道荧光白浪！快艇贴水狂飙：',
    prefixEn: '[WEST LAKE LIVE] Neon wake lighting up the water at full throttle: ',
  },
  jade: {
    handles: [
      { handle: '@龙井鉴宝老陈', avatar: '🍵' },
      { handle: '@河坊古玩街', avatar: '🏮' },
      { handle: '@西湖寻宝榜', avatar: '💎' },
    ],
    tag: '#龙井秘匣 #杭城传奇',
    baseLikes: [1100, 2850],
    prefixZh: '【江湖异闻】失传已久的西湖秘宝现世！有人刚刚入手：',
    prefixEn: '[RELIC FOUND] A legendary Hangzhou artifact just surfaced: ',
  },
};

const STYLE_ID = 'hzp-styles';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatCash(cash: number): string {
  return `¥${Math.max(0, Math.floor(cash)).toLocaleString('en-US')}`;
}

function formatLikes(count: number): string {
  if (count >= 10000) {
    return `${(count / 10000).toFixed(1)}w`;
  }
  return count.toLocaleString('en-US');
}

function formatClock(hour: number, minute: number): string {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  const m = ((Math.floor(minute) % 60) + 60) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function injectScopedStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
/* ==================== HANGZHOU PHONE OS (hzp-*) ==================== */
#hzp-root {
  position: fixed;
  inset: 0;
  z-index: 35;
  pointer-events: none;
  font-family: 'Noto Sans SC', 'Space Grotesk', -apple-system, BlinkMacSystemFont, sans-serif;
  color: #f4f6fa;
  -webkit-font-smoothing: antialiased;
  user-select: none;
}

#hzp-root * {
  box-sizing: border-box;
}

/* Floating Bottom-Right Phone Trigger Pill (stacked cleanly above Speedometer) */
.hzp-dock-wrap {
  position: fixed;
  bottom: 122px;
  right: 22px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  pointer-events: none;
  transition: opacity 0.24s ease, transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

.hzp-dock-wrap.hzp-hidden {
  opacity: 0;
  transform: translateY(14px) scale(0.92);
}

.hzp-dock-wrap.hzp-hidden .hzp-dock-btn,
.hzp-dock-wrap.hzp-hidden .hzp-mini-toast {
  pointer-events: none;
}

.hzp-dock-btn {
  pointer-events: auto;
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  height: 44px;
  padding: 0 14px 0 12px;
  border-radius: 999px;
  background: linear-gradient(145deg, rgba(12, 17, 28, 0.90), rgba(8, 12, 20, 0.86));
  backdrop-filter: blur(16px) saturate(1.3);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow:
    0 10px 28px rgba(0, 0, 0, 0.45),
    inset 0 1px 0 rgba(255, 255, 255, 0.12);
  color: #f4f6fa;
  cursor: pointer;
  transition: transform 0.18s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}

.hzp-dock-btn:hover {
  transform: translateY(-2px);
  border-color: rgba(255, 184, 108, 0.55);
  box-shadow:
    0 14px 32px rgba(0, 0, 0, 0.52),
    0 0 18px rgba(255, 184, 108, 0.18);
}

.hzp-dock-btn:active {
  transform: translateY(0) scale(0.97);
}

.hzp-dock-icon {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  background: linear-gradient(135deg, #ff6b4a, #ffb86c 55%, #1ee3cf);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  box-shadow: 0 2px 10px rgba(255, 107, 74, 0.35);
}

.hzp-dock-label {
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.03em;
}

.hzp-dock-kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 20px;
  padding: 0 6px;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.10);
  border: 1px solid rgba(255, 255, 255, 0.18);
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 10px;
  font-weight: 600;
  color: rgba(255, 184, 108, 0.95);
}

.hzp-unread-dot {
  position: absolute;
  top: -3px;
  right: -2px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: linear-gradient(135deg, #ff4d4d, #ff7b4a);
  border: 2px solid #0a0e16;
  color: #fff;
  font-family: 'JetBrains Mono', monospace;
  font-size: 9px;
  font-weight: 700;
  display: none;
  align-items: center;
  justify-content: center;
  box-shadow: 0 0 12px rgba(255, 77, 77, 0.72);
  animation: hzpPulseDot 1.8s ease-in-out infinite;
}

.hzp-unread-dot.hzp-visible {
  display: inline-flex;
}

@keyframes hzpPulseDot {
  0%, 100% { transform: scale(1); box-shadow: 0 0 10px rgba(255, 77, 77, 0.7); }
  50% { transform: scale(1.12); box-shadow: 0 0 16px rgba(255, 123, 74, 0.95); }
}

/* Mini Live Social Push Toast above Phone Dock */
.hzp-mini-toast {
  pointer-events: auto;
  width: 268px;
  padding: 9px 12px;
  border-radius: 13px;
  background: rgba(11, 16, 26, 0.92);
  backdrop-filter: blur(18px);
  border: 1px solid rgba(255, 184, 108, 0.34);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.48);
  cursor: pointer;
  opacity: 0;
  transform: translateY(10px) scale(0.96);
  transition: opacity 0.28s ease, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
  display: none;
}

.hzp-mini-toast.hzp-show {
  display: block;
  opacity: 1;
  transform: translateY(0) scale(1);
}

.hzp-mini-toast-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 3px;
  font-size: 11px;
  font-weight: 700;
  color: #ffb86c;
}

.hzp-mini-toast-tag {
  font-size: 9.5px;
  font-weight: 600;
  color: #1ee3cf;
}

.hzp-mini-toast-body {
  font-size: 11.5px;
  line-height: 1.38;
  color: rgba(244, 246, 250, 0.88);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* ==================== FRAMELESS OBSIDIAN SMARTPHONE CHASSIS ==================== */
.hzp-phone {
  position: fixed;
  bottom: 22px;
  right: 22px;
  width: 332px;
  height: min(604px, calc(100vh - 44px));
  border-radius: 36px;
  padding: 2px;
  background: linear-gradient(
    155deg,
    rgba(255, 184, 108, 0.46) 0%,
    rgba(255, 255, 255, 0.16) 28%,
    rgba(30, 227, 207, 0.34) 72%,
    rgba(255, 107, 74, 0.40) 100%
  );
  box-shadow:
    0 28px 68px rgba(0, 0, 0, 0.72),
    0 0 38px rgba(30, 227, 207, 0.10),
    0 0 24px rgba(255, 184, 108, 0.10);
  transform: translate3d(0, calc(100% + 48px), 0) scale(0.94);
  opacity: 0;
  pointer-events: none;
  transition:
    transform 0.38s cubic-bezier(0.18, 0.89, 0.24, 1.04),
    opacity 0.26s ease;
}

.hzp-phone.hzp-open {
  transform: translate3d(0, 0, 0) scale(1);
  opacity: 1;
  pointer-events: auto;
}

.hzp-screen {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: 34px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(120% 55% at 15% 0%, rgba(255, 107, 74, 0.18) 0%, transparent 56%),
    radial-gradient(110% 55% at 92% 14%, rgba(30, 227, 207, 0.15) 0%, transparent 54%),
    radial-gradient(120% 55% at 50% 100%, rgba(255, 184, 108, 0.11) 0%, transparent 60%),
    rgba(8, 12, 20, 0.93);
  backdrop-filter: blur(26px) saturate(1.45);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
}

/* Status Bar + Dynamic Island */
.hzp-statusbar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 18px 7px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.02em;
  flex-shrink: 0;
}

.hzp-time {
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  font-weight: 700;
  color: #f4f6fa;
}

.hzp-island {
  position: absolute;
  left: 50%;
  top: 9px;
  transform: translateX(-50%);
  height: 20px;
  min-width: 84px;
  padding: 0 10px;
  border-radius: 999px;
  background: #03050a;
  border: 1px solid rgba(255, 255, 255, 0.09);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  font-size: 9.5px;
  font-weight: 600;
  color: rgba(244, 246, 250, 0.78);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.5);
}

.hzp-island-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #1ee3cf;
  box-shadow: 0 0 8px #1ee3cf;
}

.hzp-island-dot.hzp-wanted-pulse {
  background: #ef4444;
  box-shadow: 0 0 10px #ef4444;
  animation: hzpSiren 0.65s steps(2) infinite;
}

@keyframes hzpSiren {
  0% { background: #ef4444; box-shadow: 0 0 10px #ef4444; }
  50% { background: #3b82f6; box-shadow: 0 0 10px #3b82f6; }
}

.hzp-status-right {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  color: rgba(244, 246, 250, 0.86);
}

.hzp-carrier {
  font-weight: 700;
  color: #1ee3cf;
  font-size: 9.5px;
  letter-spacing: 0.02em;
}

.hzp-battery {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.hzp-battery-body {
  width: 19px;
  height: 10px;
  border-radius: 3px;
  border: 1.2px solid rgba(244, 246, 250, 0.78);
  padding: 1.5px;
  display: flex;
  align-items: center;
}

.hzp-battery-fill {
  width: 82%;
  height: 100%;
  border-radius: 1.5px;
  background: linear-gradient(90deg, #1ee3cf, #22c55e);
}

.hzp-battery-cap {
  width: 2px;
  height: 4.5px;
  border-radius: 0 1.5px 1.5px 0;
  background: rgba(244, 246, 250, 0.7);
}

/* Sub-Status Strip: District + Cash + Wanted */
.hzp-subbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 16px 8px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  flex-shrink: 0;
}

.hzp-district {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 600;
  color: rgba(235, 240, 248, 0.78);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.hzp-cash-wanted {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-shrink: 0;
}

.hzp-cash {
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 11.5px;
  font-weight: 700;
  color: #ffb86c;
  background: rgba(255, 184, 108, 0.12);
  border: 1px solid rgba(255, 184, 108, 0.24);
  padding: 2px 7px;
  border-radius: 999px;
}

.hzp-mini-stars {
  font-size: 10px;
  letter-spacing: 1px;
  color: #ff5c5c;
  text-shadow: 0 0 8px rgba(239, 68, 68, 0.8);
  display: none;
}

.hzp-mini-stars.hzp-visible {
  display: inline;
}

/* App Header (Visible when inside an App) */
.hzp-appbar {
  display: none;
  align-items: center;
  justify-content: space-between;
  padding: 8px 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.025);
  flex-shrink: 0;
}

.hzp-appbar.hzp-visible {
  display: flex;
}

.hzp-back-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: #ffb86c;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.16s ease, transform 0.14s ease;
}

.hzp-back-btn:hover {
  background: rgba(255, 184, 108, 0.18);
  transform: translateX(-1px);
}

.hzp-app-title {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: #f4f6fa;
}

.hzp-close-icon {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.10);
  color: rgba(244, 246, 250, 0.72);
  font-size: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}

.hzp-close-icon:hover {
  background: rgba(239, 68, 68, 0.24);
  color: #fff;
}

/* Main Scrollable Body */
.hzp-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 12px 14px;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 184, 108, 0.35) transparent;
}

.hzp-body::-webkit-scrollbar {
  width: 4px;
}

.hzp-body::-webkit-scrollbar-track {
  background: transparent;
}

.hzp-body::-webkit-scrollbar-thumb {
  background: rgba(255, 184, 108, 0.35);
  border-radius: 999px;
}

/* Feedback Banner inside Phone */
.hzp-feedback {
  margin-bottom: 10px;
  padding: 8px 11px;
  border-radius: 11px;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.4;
  display: none;
  animation: hzpFadeSlide 0.22s ease;
}

.hzp-feedback.hzp-show {
  display: block;
}

.hzp-feedback.hzp-tone-jade {
  background: rgba(30, 227, 207, 0.14);
  border: 1px solid rgba(30, 227, 207, 0.40);
  color: #7df6e8;
}

.hzp-feedback.hzp-tone-gold {
  background: rgba(255, 184, 108, 0.14);
  border: 1px solid rgba(255, 184, 108, 0.40);
  color: #ffd09a;
}

.hzp-feedback.hzp-tone-danger {
  background: rgba(239, 68, 68, 0.16);
  border: 1px solid rgba(239, 68, 68, 0.45);
  color: #fca5a5;
}

@keyframes hzpFadeSlide {
  from { opacity: 0; transform: translateY(-5px); }
  to { opacity: 1; transform: translateY(0); }
}

/* ==================== HOME SCREEN ==================== */
.hzp-hero-card {
  position: relative;
  padding: 12px 13px;
  border-radius: 18px;
  background: linear-gradient(135deg, rgba(255, 107, 74, 0.16), rgba(15, 22, 36, 0.72) 55%, rgba(30, 227, 207, 0.15));
  border: 1px solid rgba(255, 255, 255, 0.12);
  margin-bottom: 13px;
  cursor: pointer;
  transition: border-color 0.2s ease, transform 0.16s ease;
}

.hzp-hero-card:hover {
  border-color: rgba(255, 184, 108, 0.42);
  transform: translateY(-1px);
}

.hzp-hero-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}

.hzp-hero-brand {
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  background: linear-gradient(90deg, #ffb86c, #ff6b4a, #1ee3cf);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.hzp-hero-weather {
  font-size: 11px;
  font-weight: 600;
  color: rgba(244, 246, 250, 0.84);
}

.hzp-hero-ticker {
  font-size: 11.5px;
  line-height: 1.42;
  color: rgba(244, 246, 250, 0.90);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.hzp-hero-meta {
  margin-top: 7px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 10px;
  color: rgba(215, 224, 238, 0.62);
}

.hzp-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}

.hzp-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: space-between;
  min-height: 98px;
  padding: 12px;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid rgba(255, 255, 255, 0.11);
  color: #f4f6fa;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), background 0.18s ease, border-color 0.18s ease, box-shadow 0.2s ease;
}

.hzp-tile:hover {
  transform: translateY(-2px);
  background: rgba(255, 255, 255, 0.085);
  border-color: rgba(255, 184, 108, 0.42);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.34);
}

.hzp-tile:active {
  transform: scale(0.97);
}

.hzp-tile-icon {
  width: 36px;
  height: 36px;
  border-radius: 11px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 19px;
  margin-bottom: 10px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.30);
}

.hzp-tile-title {
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1.2;
}

.hzp-tile-sub {
  margin-top: 2px;
  font-size: 10px;
  color: rgba(215, 224, 238, 0.62);
  line-height: 1.25;
}

.hzp-tile-badge {
  position: absolute;
  top: 9px;
  right: 9px;
  min-width: 19px;
  height: 19px;
  padding: 0 5px;
  border-radius: 999px;
  background: linear-gradient(135deg, #ff4d4d, #ff7b4a);
  color: #fff;
  font-family: 'JetBrains Mono', monospace;
  font-size: 10px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 0 12px rgba(255, 77, 77, 0.65);
}

.hzp-tile.hzp-tile-alert {
  border-color: rgba(239, 68, 68, 0.55);
  background: rgba(239, 68, 68, 0.10);
  box-shadow: 0 0 18px rgba(239, 68, 68, 0.18);
}

/* ==================== SOCIAL FEED (杭城热搜) ==================== */
.hzp-feed-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  padding: 8px 11px;
  border-radius: 12px;
  background: linear-gradient(90deg, rgba(255, 107, 74, 0.16), rgba(255, 184, 108, 0.10));
  border: 1px solid rgba(255, 184, 108, 0.24);
}

.hzp-feed-live {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 700;
  color: #ffb86c;
}

.hzp-live-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #ff4d4d;
  box-shadow: 0 0 8px #ff4d4d;
  animation: hzpPulseDot 1.4s ease-in-out infinite;
}

.hzp-feed-count {
  font-size: 10px;
  color: rgba(235, 240, 248, 0.68);
}

.hzp-feed-list {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.hzp-post {
  padding: 11px 12px;
  border-radius: 15px;
  background: rgba(255, 255, 255, 0.042);
  border: 1px solid rgba(255, 255, 255, 0.095);
  transition: border-color 0.18s ease, background 0.18s ease;
}

.hzp-post.hzp-post-live {
  background: linear-gradient(145deg, rgba(255, 107, 74, 0.11), rgba(255, 255, 255, 0.045));
  border-color: rgba(255, 184, 108, 0.34);
}

.hzp-post-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.hzp-post-author {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.hzp-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.09);
  border: 1px solid rgba(255, 255, 255, 0.16);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  flex-shrink: 0;
}

.hzp-handle {
  font-size: 12px;
  font-weight: 700;
  color: #f4f6fa;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.hzp-post-time {
  font-size: 10px;
  color: rgba(215, 224, 238, 0.52);
  flex-shrink: 0;
}

.hzp-post-text {
  font-size: 12px;
  line-height: 1.5;
  color: rgba(244, 246, 250, 0.90);
  margin-bottom: 8px;
  word-break: break-word;
}

.hzp-post-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.hzp-post-tag {
  font-size: 10.5px;
  font-weight: 600;
  color: #1ee3cf;
}

.hzp-like-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.10);
  color: rgba(244, 246, 250, 0.80);
  font-family: 'JetBrains Mono', monospace;
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.hzp-like-btn:hover {
  background: rgba(255, 107, 74, 0.18);
  border-color: rgba(255, 107, 74, 0.45);
}

.hzp-like-btn.hzp-liked {
  background: rgba(255, 77, 109, 0.20);
  border-color: rgba(255, 77, 109, 0.55);
  color: #ff8fa3;
}

/* ==================== VEHICLE DROP (蔚驰空投) ==================== */
.hzp-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.hzp-veh-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 11px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid rgba(255, 255, 255, 0.10);
  cursor: pointer;
  color: #f4f6fa;
  text-align: left;
  width: 100%;
  transition: transform 0.15s ease, background 0.16s ease, border-color 0.16s ease;
}

.hzp-veh-card:hover {
  transform: translateY(-1px);
  background: rgba(255, 255, 255, 0.085);
  border-color: rgba(30, 227, 207, 0.48);
}

.hzp-veh-card:active {
  transform: scale(0.98);
}

.hzp-veh-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.hzp-veh-icon {
  width: 38px;
  height: 38px;
  border-radius: 11px;
  background: rgba(30, 227, 207, 0.12);
  border: 1px solid rgba(30, 227, 207, 0.28);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 19px;
  flex-shrink: 0;
}

.hzp-veh-info {
  min-width: 0;
}

.hzp-veh-name {
  font-size: 12.5px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.hzp-veh-meta {
  margin-top: 2px;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  color: rgba(215, 224, 238, 0.64);
}

.hzp-plate {
  font-family: 'JetBrains Mono', monospace;
  font-size: 9.5px;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(30, 227, 207, 0.14);
  color: #7df6e8;
  white-space: nowrap;
  flex-shrink: 0;
}

.hzp-drop-pill {
  padding: 5px 10px;
  border-radius: 999px;
  background: linear-gradient(135deg, rgba(30, 227, 207, 0.22), rgba(255, 184, 108, 0.18));
  border: 1px solid rgba(30, 227, 207, 0.42);
  color: #f4f6fa;
  font-size: 10.5px;
  font-weight: 700;
  flex-shrink: 0;
}

/* ==================== CONTACTS / MISSIONS (杭城联络人) ==================== */
.hzp-contact-card {
  padding: 11px 12px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.042);
  border: 1px solid rgba(255, 255, 255, 0.10);
  margin-bottom: 10px;
}

.hzp-contact-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 9px;
}

.hzp-contact-avatar {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 19px;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.16);
  flex-shrink: 0;
}

.hzp-contact-name {
  font-size: 13px;
  font-weight: 700;
}

.hzp-contact-role {
  font-size: 10.5px;
  color: rgba(215, 224, 238, 0.62);
}

.hzp-chapter-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.hzp-chapter-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.10);
  color: #f4f6fa;
  cursor: pointer;
  transition: background 0.16s ease, border-color 0.16s ease, transform 0.14s ease;
}

.hzp-chapter-btn:hover {
  background: rgba(255, 184, 108, 0.14);
  border-color: rgba(255, 184, 108, 0.45);
  transform: translateX(2px);
}

.hzp-chapter-left {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.hzp-ch-badge {
  font-family: 'JetBrains Mono', monospace;
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 5px;
  background: rgba(255, 184, 108, 0.16);
  color: #ffb86c;
  flex-shrink: 0;
}

.hzp-ch-title {
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.hzp-call-pill {
  font-size: 10.5px;
  font-weight: 700;
  color: #1ee3cf;
  flex-shrink: 0;
}

/* ==================== RADIO TUNER (杭城电台) ==================== */
.hzp-radio-hero {
  padding: 14px;
  border-radius: 16px;
  background: linear-gradient(135deg, rgba(30, 227, 207, 0.16), rgba(15, 20, 34, 0.80) 60%, rgba(255, 107, 74, 0.16));
  border: 1px solid rgba(30, 227, 207, 0.30);
  margin-bottom: 11px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.hzp-radio-freq {
  font-family: 'JetBrains Mono', monospace;
  font-size: 22px;
  font-weight: 800;
  letter-spacing: 0.03em;
  color: #1ee3cf;
}

.hzp-radio-now {
  margin-top: 2px;
  font-size: 11px;
  color: rgba(244, 246, 250, 0.78);
}

.hzp-eq {
  display: flex;
  align-items: flex-end;
  gap: 3px;
  height: 24px;
}

.hzp-eq-bar {
  width: 4px;
  border-radius: 999px;
  background: linear-gradient(180deg, #ffb86c, #1ee3cf);
  height: 6px;
}

.hzp-eq.hzp-eq-on .hzp-eq-bar:nth-child(1) { animation: hzpEq 0.72s ease-in-out infinite alternate; }
.hzp-eq.hzp-eq-on .hzp-eq-bar:nth-child(2) { animation: hzpEq 0.54s 0.15s ease-in-out infinite alternate; }
.hzp-eq.hzp-eq-on .hzp-eq-bar:nth-child(3) { animation: hzpEq 0.84s 0.25s ease-in-out infinite alternate; }
.hzp-eq.hzp-eq-on .hzp-eq-bar:nth-child(4) { animation: hzpEq 0.62s 0.10s ease-in-out infinite alternate; }

@keyframes hzpEq {
  0% { height: 5px; }
  100% { height: 22px; }
}

.hzp-station-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 11px 12px;
  border-radius: 13px;
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid rgba(255, 255, 255, 0.10);
  color: #f4f6fa;
  text-align: left;
  cursor: pointer;
  transition: background 0.16s ease, border-color 0.16s ease, transform 0.14s ease;
}

.hzp-station-btn:hover {
  background: rgba(255, 255, 255, 0.085);
}

.hzp-station-btn.hzp-active {
  background: rgba(30, 227, 207, 0.14);
  border-color: rgba(30, 227, 207, 0.52);
  box-shadow: 0 0 16px rgba(30, 227, 207, 0.14);
}

.hzp-station-freq {
  font-family: 'JetBrains Mono', monospace;
  font-size: 12px;
  font-weight: 700;
  color: #ffb86c;
}

.hzp-station-name {
  margin-top: 2px;
  font-size: 11.5px;
  color: rgba(244, 246, 250, 0.85);
}

.hzp-active-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #1ee3cf;
  box-shadow: 0 0 10px #1ee3cf;
}

/* ==================== WEATHER & CAM (天机气象) ==================== */
.hzp-section-label {
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(215, 224, 238, 0.58);
  margin: 2px 0 8px;
}

.hzp-weather-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 9px;
  margin-bottom: 14px;
}

.hzp-weather-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 11px;
  border-radius: 15px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: #f4f6fa;
  cursor: pointer;
  text-align: left;
  transition: transform 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
}

.hzp-weather-card:hover {
  transform: translateY(-2px);
  border-color: rgba(255, 184, 108, 0.48);
}

.hzp-weather-card.hzp-active {
  border-color: #ffb86c;
  box-shadow: 0 0 18px rgba(255, 184, 108, 0.24);
}

.hzp-weather-top {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 7px;
}

.hzp-weather-icon {
  font-size: 21px;
}

.hzp-weather-temp {
  font-family: 'JetBrains Mono', monospace;
  font-size: 11px;
  font-weight: 700;
  color: rgba(244, 246, 250, 0.80);
}

.hzp-weather-name {
  font-size: 12px;
  font-weight: 700;
}

.hzp-cam-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 11px 13px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.055);
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: #f4f6fa;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  margin-bottom: 8px;
  transition: background 0.16s ease, border-color 0.16s ease, transform 0.14s ease;
}

.hzp-cam-btn:hover {
  background: rgba(255, 184, 108, 0.14);
  border-color: rgba(255, 184, 108, 0.45);
  transform: translateY(-1px);
}

.hzp-cam-btn.hzp-cam-photo {
  background: linear-gradient(135deg, rgba(255, 107, 74, 0.18), rgba(255, 184, 108, 0.14));
  border-color: rgba(255, 184, 108, 0.36);
}

/* ==================== WANTED HACKER (暗网消星) ==================== */
.hzp-hacker-panel {
  padding: 14px;
  border-radius: 17px;
  background:
    linear-gradient(160deg, rgba(8, 18, 28, 0.92), rgba(14, 10, 22, 0.92));
  border: 1px solid rgba(30, 227, 207, 0.28);
  box-shadow: inset 0 0 28px rgba(30, 227, 207, 0.06);
}

.hzp-hacker-code {
  font-family: 'JetBrains Mono', monospace;
  font-size: 10px;
  color: #1ee3cf;
  letter-spacing: 0.06em;
  margin-bottom: 10px;
  opacity: 0.9;
}

.hzp-stars-box {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 14px 10px;
  border-radius: 13px;
  background: rgba(0, 0, 0, 0.38);
  border: 1px solid rgba(255, 255, 255, 0.08);
  margin-bottom: 12px;
}

.hzp-star {
  font-size: 22px;
  color: rgba(255, 255, 255, 0.15);
  transition: color 0.2s ease, transform 0.2s ease;
}

.hzp-star.hzp-star-on {
  color: #ff5555;
  text-shadow: 0 0 14px rgba(239, 68, 68, 0.85);
  transform: scale(1.06);
}

.hzp-hacker-stats {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
  margin-bottom: 12px;
}

.hzp-stat-box {
  padding: 9px 10px;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.hzp-stat-k {
  font-size: 10px;
  color: rgba(215, 224, 238, 0.58);
}

.hzp-stat-v {
  margin-top: 2px;
  font-family: 'JetBrains Mono', monospace;
  font-size: 13.5px;
  font-weight: 700;
  color: #ffb86c;
}

.hzp-hack-btn {
  width: 100%;
  padding: 12px 14px;
  border-radius: 13px;
  background: linear-gradient(135deg, #1ee3cf, #0ea5e9);
  color: #061018;
  font-size: 12.5px;
  font-weight: 800;
  letter-spacing: 0.03em;
  border: none;
  cursor: pointer;
  box-shadow: 0 8px 22px rgba(30, 227, 207, 0.28);
  transition: transform 0.15s ease, filter 0.15s ease, opacity 0.15s ease;
}

.hzp-hack-btn:hover {
  transform: translateY(-1px);
  filter: brightness(1.08);
}

.hzp-hack-btn:active {
  transform: scale(0.98);
}

.hzp-hack-btn.hzp-disabled {
  background: rgba(255, 255, 255, 0.10);
  color: rgba(244, 246, 250, 0.45);
  box-shadow: none;
}

.hzp-hacker-note {
  margin-top: 10px;
  font-size: 10.5px;
  line-height: 1.45;
  color: rgba(215, 224, 238, 0.62);
}

/* ==================== BOTTOM HOME BAR ==================== */
.hzp-footer {
  padding: 7px 14px 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.07);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  background: rgba(5, 8, 14, 0.50);
}

.hzp-footer-row {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 10.5px;
  color: rgba(215, 224, 238, 0.62);
}

.hzp-footer-action {
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: rgba(244, 246, 250, 0.86);
  border-radius: 999px;
  padding: 3px 10px;
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s ease;
}

.hzp-footer-action:hover {
  background: rgba(255, 184, 108, 0.20);
  color: #fff;
}

.hzp-home-indicator {
  width: 104px;
  height: 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.34);
  cursor: pointer;
}

@media (max-width: 720px) {
  .hzp-dock-wrap {
    right: 16px;
    bottom: 144px;
  }
  .hzp-phone {
    right: 12px;
    bottom: 12px;
    width: min(324px, calc(100vw - 24px));
  }
}
`;
  document.head.appendChild(style);
}

export class HangzhouPhone {
  private callbacks: PhoneCallbacks;
  private openState = false;
  private lang: Language = 'zh';
  private activeApp: AppId = 'home';

  // Live synced game state
  private cash = 0;
  private wantedStars = 0;
  private districtName = '西湖风景区';
  private radioIdx = 0;
  private preset: TimePreset = 'sunset';

  // Virtual Hangzhou clock
  private virtualHour = 18;
  private virtualMin = 42;
  private tickCounter = 0;

  // Social feed & notifications
  private posts: InternalPost[] = [];
  private postSeq = 100;
  private unreadCount = 0;

  // Transient UI state
  private feedbackText = '';
  private feedbackTone: 'jade' | 'gold' | 'danger' = 'jade';
  private feedbackTimer: number | null = null;
  private miniToastTimer: number | null = null;
  private tickerInterval: number | null = null;

  // DOM references
  private rootEl: HTMLDivElement;
  private dockWrapEl: HTMLDivElement;
  private dockBtnEl: HTMLButtonElement;
  private dockLabelEl: HTMLSpanElement;
  private unreadDotEl: HTMLSpanElement;
  private miniToastEl: HTMLDivElement;
  private miniToastHeadEl: HTMLDivElement;
  private miniToastBodyEl: HTMLDivElement;

  private phoneEl: HTMLDivElement;
  private timeEl: HTMLSpanElement;
  private islandDotEl: HTMLSpanElement;
  private islandTextEl: HTMLSpanElement;
  private carrierEl: HTMLSpanElement;
  private districtEl: HTMLSpanElement;
  private cashEl: HTMLSpanElement;
  private miniStarsEl: HTMLSpanElement;
  private appBarEl: HTMLDivElement;
  private backBtnEl: HTMLButtonElement;
  private appTitleEl: HTMLSpanElement;
  private bodyEl: HTMLDivElement;
  private footerHintEl: HTMLSpanElement;
  private footerCloseBtnEl: HTMLButtonElement;

  constructor(callbacks: PhoneCallbacks) {
    this.callbacks = callbacks;
    injectScopedStyles();

    const now = Date.now();
    this.posts = SEED_POSTS.map((p, idx) => ({
      ...p,
      createdAt: now - (idx + 1) * 180_000,
      likedByPlayer: false,
      viralBoostRemaining: idx === 0 ? 4 : 0,
    }));

    // Build DOM skeleton
    this.rootEl = document.createElement('div');
    this.rootEl.id = 'hzp-root';

    this.rootEl.innerHTML = `
      <div class="hzp-dock-wrap" data-hzp-dock-wrap>
        <div class="hzp-mini-toast" data-hzp-mini-toast>
          <div class="hzp-mini-toast-head" data-hzp-mini-toast-head></div>
          <div class="hzp-mini-toast-body" data-hzp-mini-toast-body></div>
        </div>
        <button type="button" class="hzp-dock-btn" data-hzp-dock-btn>
          <span class="hzp-dock-icon">📱</span>
          <span class="hzp-dock-label" data-hzp-dock-label>杭城通</span>
          <span class="hzp-dock-kbd">Tab</span>
          <span class="hzp-unread-dot" data-hzp-unread-dot>0</span>
        </button>
      </div>

      <aside class="hzp-phone" data-hzp-phone aria-label="Hangzhou Phone">
        <div class="hzp-screen">
          <div class="hzp-statusbar">
            <span class="hzp-time" data-hzp-time>18:42</span>
            <div class="hzp-island">
              <span class="hzp-island-dot" data-hzp-island-dot></span>
              <span data-hzp-island-text>杭城通 OS</span>
            </div>
            <div class="hzp-status-right">
              <span class="hzp-carrier" data-hzp-carrier>5G 杭城通</span>
              <span class="hzp-battery" aria-label="Battery">
                <span class="hzp-battery-body"><span class="hzp-battery-fill"></span></span>
                <span class="hzp-battery-cap"></span>
              </span>
            </div>
          </div>

          <div class="hzp-subbar">
            <span class="hzp-district" data-hzp-district>📍 西湖风景区</span>
            <div class="hzp-cash-wanted">
              <span class="hzp-mini-stars" data-hzp-mini-stars></span>
              <span class="hzp-cash" data-hzp-cash>¥0</span>
            </div>
          </div>

          <div class="hzp-appbar" data-hzp-appbar>
            <button type="button" class="hzp-back-btn" data-hzp-back>← 返回</button>
            <span class="hzp-app-title" data-hzp-app-title></span>
            <button type="button" class="hzp-close-icon" data-hzp-close-icon title="Close [Tab]">✕</button>
          </div>

          <div class="hzp-body" data-hzp-body></div>

          <div class="hzp-footer">
            <div class="hzp-footer-row">
              <span data-hzp-footer-hint>按 [Tab] 随时收起</span>
              <button type="button" class="hzp-footer-action" data-hzp-footer-close>收起</button>
            </div>
            <div class="hzp-home-indicator" data-hzp-home-bar></div>
          </div>
        </div>
      </aside>
    `;

    document.body.appendChild(this.rootEl);

    // Query elements
    this.dockWrapEl = this.rootEl.querySelector('[data-hzp-dock-wrap]') as HTMLDivElement;
    this.dockBtnEl = this.rootEl.querySelector('[data-hzp-dock-btn]') as HTMLButtonElement;
    this.dockLabelEl = this.rootEl.querySelector('[data-hzp-dock-label]') as HTMLSpanElement;
    this.unreadDotEl = this.rootEl.querySelector('[data-hzp-unread-dot]') as HTMLSpanElement;
    this.miniToastEl = this.rootEl.querySelector('[data-hzp-mini-toast]') as HTMLDivElement;
    this.miniToastHeadEl = this.rootEl.querySelector('[data-hzp-mini-toast-head]') as HTMLDivElement;
    this.miniToastBodyEl = this.rootEl.querySelector('[data-hzp-mini-toast-body]') as HTMLDivElement;

    this.phoneEl = this.rootEl.querySelector('[data-hzp-phone]') as HTMLDivElement;
    this.timeEl = this.rootEl.querySelector('[data-hzp-time]') as HTMLSpanElement;
    this.islandDotEl = this.rootEl.querySelector('[data-hzp-island-dot]') as HTMLSpanElement;
    this.islandTextEl = this.rootEl.querySelector('[data-hzp-island-text]') as HTMLSpanElement;
    this.carrierEl = this.rootEl.querySelector('[data-hzp-carrier]') as HTMLSpanElement;
    this.districtEl = this.rootEl.querySelector('[data-hzp-district]') as HTMLSpanElement;
    this.cashEl = this.rootEl.querySelector('[data-hzp-cash]') as HTMLSpanElement;
    this.miniStarsEl = this.rootEl.querySelector('[data-hzp-mini-stars]') as HTMLSpanElement;
    this.appBarEl = this.rootEl.querySelector('[data-hzp-appbar]') as HTMLDivElement;
    this.backBtnEl = this.rootEl.querySelector('[data-hzp-back]') as HTMLButtonElement;
    this.appTitleEl = this.rootEl.querySelector('[data-hzp-app-title]') as HTMLSpanElement;
    this.bodyEl = this.rootEl.querySelector('[data-hzp-body]') as HTMLDivElement;
    this.footerHintEl = this.rootEl.querySelector('[data-hzp-footer-hint]') as HTMLSpanElement;
    this.footerCloseBtnEl = this.rootEl.querySelector('[data-hzp-footer-close]') as HTMLButtonElement;

    const closeIconBtn = this.rootEl.querySelector('[data-hzp-close-icon]') as HTMLButtonElement;
    const homeBar = this.rootEl.querySelector('[data-hzp-home-bar]') as HTMLDivElement;

    // Prevent clicks/scrolls inside phone from leaking into the 3D canvas
    const stopPropagation = (e: Event): void => {
      e.stopPropagation();
    };
    this.phoneEl.addEventListener('mousedown', stopPropagation);
    this.phoneEl.addEventListener('pointerdown', stopPropagation);
    this.phoneEl.addEventListener('wheel', stopPropagation);
    this.dockBtnEl.addEventListener('mousedown', stopPropagation);
    this.dockBtnEl.addEventListener('pointerdown', stopPropagation);
    this.miniToastEl.addEventListener('mousedown', stopPropagation);
    this.miniToastEl.addEventListener('pointerdown', stopPropagation);

    this.dockBtnEl.addEventListener('click', () => {
      this.toggle();
    });

    this.miniToastEl.addEventListener('click', () => {
      this.hideMiniToast();
      this.activeApp = 'social';
      this.unreadCount = 0;
      this.updateUnreadBadge();
      this.open();
      this.renderBody();
    });

    this.backBtnEl.addEventListener('click', () => {
      this.navigateTo('home');
    });

    closeIconBtn.addEventListener('click', () => {
      this.close();
    });

    this.footerCloseBtnEl.addEventListener('click', () => {
      this.close();
    });

    homeBar.addEventListener('click', () => {
      if (this.activeApp !== 'home') {
        this.navigateTo('home');
      } else {
        this.close();
      }
    });

    // Event delegation for interactive content inside the screen body
    this.bodyEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const appTile = target.closest<HTMLElement>('[data-open-app]');
      if (appTile) {
        const app = appTile.dataset.openApp as AppId;
        if (app) this.navigateTo(app);
        return;
      }

      const likeBtn = target.closest<HTMLElement>('[data-like-post]');
      if (likeBtn) {
        const postId = likeBtn.dataset.likePost;
        if (postId) this.toggleLike(postId);
        return;
      }

      const vehBtn = target.closest<HTMLElement>('[data-spawn-vehicle]');
      if (vehBtn) {
        const type = vehBtn.dataset.spawnVehicle as VehicleType;
        if (type) this.handleVehicleDrop(type);
        return;
      }

      const missionBtn = target.closest<HTMLElement>('[data-start-mission]');
      if (missionBtn) {
        const missionId = missionBtn.dataset.startMission;
        if (missionId) this.handleMissionCall(missionId);
        return;
      }

      const radioBtn = target.closest<HTMLElement>('[data-select-radio]');
      if (radioBtn) {
        const idx = Number(radioBtn.dataset.selectRadio);
        if (Number.isFinite(idx)) {
          this.radioIdx = idx;
          this.callbacks.onSelectRadio(idx);
          this.updateStatusChrome();
          this.renderBody();
        }
        return;
      }

      const weatherBtn = target.closest<HTMLElement>('[data-select-weather]');
      if (weatherBtn) {
        const preset = weatherBtn.dataset.selectWeather as TimePreset;
        if (preset && WEATHER_META[preset]) {
          this.preset = preset;
          this.virtualHour = WEATHER_META[preset].baseHour;
          this.virtualMin = WEATHER_META[preset].baseMin;
          this.callbacks.onSelectWeather(preset);
          this.updateStatusChrome();
          this.renderBody();
        }
        return;
      }

      if (target.closest('[data-cycle-cam]')) {
        this.callbacks.onCycleCamera();
        this.showFeedback(
          this.lang === 'zh' ? '🎥 已切换车载/追踪镜头视角' : '🎥 Camera angle cycled',
          'gold',
        );
        return;
      }

      if (target.closest('[data-photo-mode]')) {
        this.close();
        this.callbacks.onTogglePhotoMode();
        return;
      }

      if (target.closest('[data-bribe-clear]')) {
        this.handleBribeClear();
      }
    });

    // Lightweight live background ticker (clock + organic viral likes)
    this.tickerInterval = window.setInterval(() => {
      this.onTick();
    }, 1500);

    this.updateStatusChrome();
    this.updateUnreadBadge();
    this.renderBody();
  }

  public toggle(): boolean {
    if (this.openState) {
      this.close();
    } else {
      this.open();
    }
    return this.openState;
  }

  public open(): void {
    if (this.openState) return;
    this.openState = true;
    this.phoneEl.classList.add('hzp-open');
    this.dockWrapEl.classList.add('hzp-hidden');
    this.hideMiniToast();
    if (this.activeApp === 'social') {
      this.unreadCount = 0;
      this.updateUnreadBadge();
    }
    this.updateStatusChrome();
    this.renderBody();
  }

  public close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.phoneEl.classList.remove('hzp-open');
    this.dockWrapEl.classList.remove('hzp-hidden');
  }

  public isOpen(): boolean {
    return this.openState;
  }

  public setLanguage(lang: Language): void {
    if (this.lang === lang) return;
    this.lang = lang;
    this.updateStatusChrome();
    if (this.openState) {
      this.renderBody();
    }
  }

  public updateStatus(
    cash: number,
    wantedStars: number,
    districtName: string,
    radioIdx: number,
    preset: TimePreset,
  ): void {
    const presetChanged = this.preset !== preset;
    const statusChanged =
      Math.floor(this.cash) !== Math.floor(cash) ||
      this.wantedStars !== wantedStars ||
      this.districtName !== districtName ||
      this.radioIdx !== radioIdx ||
      presetChanged;

    this.cash = cash;
    this.wantedStars = Math.max(0, Math.min(5, Math.floor(wantedStars)));
    if (districtName) {
      this.districtName = districtName;
    }
    this.radioIdx = radioIdx;

    if (presetChanged && WEATHER_META[preset]) {
      this.preset = preset;
      this.virtualHour = WEATHER_META[preset].baseHour;
      this.virtualMin = WEATHER_META[preset].baseMin;
    }

    if (!statusChanged) return;

    this.updateStatusChrome();

    // Only re-render body dynamically when open and showing apps sensitive to live values
    if (
      this.openState &&
      (this.activeApp === 'home' ||
        this.activeApp === 'hacker' ||
        this.activeApp === 'radio' ||
        this.activeApp === 'weather')
    ) {
      this.renderBody();
    }
  }

  public pushReactivePost(
    kind: ReactivePostKind,
    detailZh: string,
    detailEn: string,
  ): void {
    const tpl = REACTIVE_TEMPLATES[kind];
    const picked = tpl.handles[this.postSeq % tpl.handles.length];
    const [minL, maxL] = tpl.baseLikes;
    const initialLikes = minL + Math.floor(Math.random() * (maxL - minL));
    const cleanZh = detailZh.trim();
    const cleanEn = detailEn.trim();

    const post: InternalPost = {
      id: `live_${++this.postSeq}`,
      handle: picked.handle,
      avatar: picked.avatar,
      textZh: cleanZh ? `${tpl.prefixZh}${cleanZh}` : tpl.prefixZh.replace(/[：:]\s*$/, '！'),
      textEn: cleanEn ? `${tpl.prefixEn}${cleanEn}` : tpl.prefixEn.replace(/:\s*$/, '!'),
      tag: tpl.tag,
      likes: initialLikes,
      timeAgo: this.lang === 'zh' ? '刚刚' : 'Just now',
      createdAt: Date.now(),
      likedByPlayer: false,
      viralBoostRemaining: 14,
      isLive: true,
    };

    this.posts.unshift(post);
    if (this.posts.length > MAX_FEED_POSTS) {
      this.posts.length = MAX_FEED_POSTS;
    }

    if (!this.openState || this.activeApp !== 'social') {
      this.unreadCount = Math.min(99, this.unreadCount + 1);
      this.updateUnreadBadge();
    }

    if (!this.openState) {
      this.showMiniToast(post);
    } else if (this.activeApp === 'social' || this.activeApp === 'home') {
      this.renderBody();
    }
  }

  public dispose(): void {
    if (this.tickerInterval !== null) {
      window.clearInterval(this.tickerInterval);
      this.tickerInterval = null;
    }
    if (this.feedbackTimer !== null) {
      window.clearTimeout(this.feedbackTimer);
      this.feedbackTimer = null;
    }
    if (this.miniToastTimer !== null) {
      window.clearTimeout(this.miniToastTimer);
      this.miniToastTimer = null;
    }
    this.rootEl.remove();
  }

  // ==================== INTERNAL NAVIGATION & ACTIONS ====================

  private navigateTo(app: AppId): void {
    this.activeApp = app;
    this.feedbackText = '';
    if (app === 'social') {
      this.unreadCount = 0;
      this.updateUnreadBadge();
    }
    this.updateStatusChrome();
    this.renderBody();
    this.bodyEl.scrollTop = 0;
  }

  private toggleLike(postId: string): void {
    const post = this.posts.find((p) => p.id === postId);
    if (!post) return;
    post.likedByPlayer = !post.likedByPlayer;
    post.likes += post.likedByPlayer ? 1 : -1;
    this.renderBody();
  }

  private handleVehicleDrop(type: VehicleType): void {
    this.callbacks.onSpawnVehicle(type);
    const spec = VEHICLE_SPECS[type];
    const name = this.lang === 'zh' ? spec.nameZh : spec.nameEn;
    this.showFeedback(
      this.lang === 'zh'
        ? `✅ 蔚驰空投已就位：${name} 已送达身旁！`
        : `✅ Drop Complete: ${name} delivered nearby!`,
      'jade',
    );
  }

  private handleMissionCall(missionId: string): void {
    this.showFeedback(
      this.lang === 'zh' ? '📞 正在接通杭城加密频道...' : '📞 Connecting encrypted Hangzhou line...',
      'gold',
    );
    window.setTimeout(() => {
      this.callbacks.onStartMission(missionId);
      this.close();
    }, 240);
  }

  private handleBribeClear(): void {
    if (this.wantedStars <= 0) {
      this.showFeedback(
        this.lang === 'zh' ? '✅ 当前无通缉记录，无需消星' : '✅ Record clean — 0 Wanted stars active.',
        'jade',
      );
      return;
    }
    if (this.cash < BRIBE_COST) {
      this.showFeedback(
        this.lang === 'zh'
          ? `⚠️ 余额不足！暗网消星需要 ¥${BRIBE_COST.toLocaleString('en-US')}`
          : `⚠️ Insufficient funds — ¥${BRIBE_COST.toLocaleString('en-US')} required.`,
        'danger',
      );
      return;
    }

    const ok = this.callbacks.onBribeClearWanted();
    if (ok) {
      this.wantedStars = 0;
      this.cash = Math.max(0, this.cash - BRIBE_COST);
      this.updateStatusChrome();
      this.showFeedback(
        this.lang === 'zh'
          ? '🛡️ [OK] 铁骑数据库已覆盖！全城通缉已清零'
          : '🛡️ [OK] Patrol DB overwritten — All Wanted stars cleared!',
        'jade',
      );
    } else {
      this.showFeedback(
        this.lang === 'zh'
          ? '⚠️ 操作被拒绝：请确保处于通缉状态且余额 ≥ ¥1,500'
          : '⚠️ Denied: Requires active Wanted level & ≥ ¥1,500.',
        'danger',
      );
    }
  }

  private showFeedback(text: string, tone: 'jade' | 'gold' | 'danger'): void {
    this.feedbackText = text;
    this.feedbackTone = tone;
    if (this.feedbackTimer !== null) {
      window.clearTimeout(this.feedbackTimer);
    }
    this.renderBody();
    this.feedbackTimer = window.setTimeout(() => {
      this.feedbackText = '';
      this.feedbackTimer = null;
      if (this.openState) {
        this.renderBody();
      }
    }, 3200);
  }

  private showMiniToast(post: InternalPost): void {
    const body = this.lang === 'zh' ? post.textZh : post.textEn;
    this.miniToastHeadEl.innerHTML = `
      <span>🔥 ${escapeHtml(post.handle)}</span>
      <span class="hzp-mini-toast-tag">${this.lang === 'zh' ? '杭城热搜' : 'Trending'}</span>
    `;
    this.miniToastBodyEl.textContent = body;
    this.miniToastEl.classList.add('hzp-show');

    if (this.miniToastTimer !== null) {
      window.clearTimeout(this.miniToastTimer);
    }
    this.miniToastTimer = window.setTimeout(() => {
      this.hideMiniToast();
    }, 4200);
  }

  private hideMiniToast(): void {
    this.miniToastEl.classList.remove('hzp-show');
    if (this.miniToastTimer !== null) {
      window.clearTimeout(this.miniToastTimer);
      this.miniToastTimer = null;
    }
  }

  private onTick(): void {
    this.tickCounter++;

    // Advance virtual Hangzhou clock every ~4.5s
    if (this.tickCounter % 3 === 0) {
      this.virtualMin += 1;
      if (this.virtualMin >= 60) {
        this.virtualMin = 0;
        this.virtualHour = (this.virtualHour + 1) % 24;
      }
      this.timeEl.textContent = formatClock(this.virtualHour, this.virtualMin);
    }

    // Organic rising like counters on live viral posts
    let likesUpdated = false;
    for (const post of this.posts) {
      if (post.viralBoostRemaining > 0) {
        const delta = 14 + Math.floor(Math.random() * 68);
        post.likes += delta;
        post.viralBoostRemaining--;
        likesUpdated = true;
      }
    }

    if (likesUpdated && this.openState && this.activeApp === 'social') {
      // Patch like numbers smoothly in-place without resetting scroll position
      for (const post of this.posts) {
        const countEl = this.bodyEl.querySelector<HTMLElement>(
          `[data-like-count="${post.id}"]`,
        );
        if (countEl) {
          countEl.textContent = formatLikes(post.likes);
        }
      }
    }
  }

  // ==================== CHROME & VIEW RENDERING ====================

  private updateUnreadBadge(): void {
    if (this.unreadCount > 0) {
      this.unreadDotEl.textContent = this.unreadCount > 9 ? '9+' : String(this.unreadCount);
      this.unreadDotEl.classList.add('hzp-visible');
    } else {
      this.unreadDotEl.classList.remove('hzp-visible');
    }
  }

  private updateStatusChrome(): void {
    const zh = this.lang === 'zh';

    this.timeEl.textContent = formatClock(this.virtualHour, this.virtualMin);
    this.carrierEl.textContent = zh ? '5G 杭城通' : '5G HZ-OS';
    this.dockLabelEl.textContent = zh ? '杭城通' : 'Phone';
    this.districtEl.textContent = `📍 ${this.districtName}`;
    this.cashEl.textContent = formatCash(this.cash);

    if (this.wantedStars > 0) {
      this.miniStarsEl.textContent = '★'.repeat(this.wantedStars);
      this.miniStarsEl.classList.add('hzp-visible');
      this.islandDotEl.classList.add('hzp-wanted-pulse');
      this.islandTextEl.textContent = zh
        ? `通缉 ${this.wantedStars}★`
        : `WANTED ${this.wantedStars}★`;
    } else {
      this.miniStarsEl.classList.remove('hzp-visible');
      this.islandDotEl.classList.remove('hzp-wanted-pulse');
      const station = RADIO_STATIONS[this.radioIdx] ?? RADIO_STATIONS[0];
      this.islandTextEl.textContent =
        station.id === 3 ? (zh ? '杭城通 OS' : 'HZ Phone') : `♫ ${station.freq}`;
    }

    // App bar vs Home screen
    if (this.activeApp === 'home') {
      this.appBarEl.classList.remove('hzp-visible');
    } else {
      this.appBarEl.classList.add('hzp-visible');
      this.backBtnEl.textContent = zh ? '← 返回' : '← Home';
      this.appTitleEl.textContent = this.getAppTitle(this.activeApp);
    }

    this.footerHintEl.textContent = zh ? '按 [Tab] 随时收起' : 'Press [Tab] to close';
    this.footerCloseBtnEl.textContent = zh ? '收起' : 'Close';
  }

  private getAppTitle(app: AppId): string {
    const zh = this.lang === 'zh';
    switch (app) {
      case 'social':
        return zh ? '🔥 杭城热搜' : '🔥 Hangzhou Buzz';
      case 'vehicles':
        return zh ? '🚗 蔚驰空投' : '🚗 Vehicle Drop';
      case 'contacts':
        return zh ? '📞 杭城联络人' : '📞 Contacts';
      case 'radio':
        return zh ? '📻 杭城电台' : '📻 FM Tuner';
      case 'weather':
        return zh ? '🌤️ 天机气象' : '🌤️ Sky & Cam';
      case 'hacker':
        return zh ? '🛡️ 暗网消星' : '🛡️ Clear Heat';
      case 'home':
      default:
        return zh ? '杭城通' : 'Hangzhou Phone';
    }
  }

  private renderBody(): void {
    const feedbackHtml = this.feedbackText
      ? `<div class="hzp-feedback hzp-show hzp-tone-${this.feedbackTone}">${escapeHtml(this.feedbackText)}</div>`
      : '';

    let content = '';
    switch (this.activeApp) {
      case 'home':
        content = this.renderHome();
        break;
      case 'social':
        content = this.renderSocial();
        break;
      case 'vehicles':
        content = this.renderVehicles();
        break;
      case 'contacts':
        content = this.renderContacts();
        break;
      case 'radio':
        content = this.renderRadio();
        break;
      case 'weather':
        content = this.renderWeather();
        break;
      case 'hacker':
        content = this.renderHacker();
        break;
    }

    this.bodyEl.innerHTML = `${feedbackHtml}${content}`;
  }

  private renderHome(): string {
    const zh = this.lang === 'zh';
    const topPost = this.posts[0];
    const wMeta = WEATHER_META[this.preset] ?? WEATHER_META.sunset;
    const wLabel = TIME_LABELS[this.preset] ?? TIME_LABELS.sunset;
    const station = RADIO_STATIONS[this.radioIdx] ?? RADIO_STATIONS[0];

    const unreadBadge =
      this.unreadCount > 0
        ? `<span class="hzp-tile-badge">${this.unreadCount > 9 ? '9+' : this.unreadCount}</span>`
        : '';

    const wantedAlertClass = this.wantedStars > 0 ? ' hzp-tile-alert' : '';
    const wantedBadge =
      this.wantedStars > 0 ? `<span class="hzp-tile-badge">${this.wantedStars}★</span>` : '';

    return `
      <div class="hzp-hero-card" data-open-app="social">
        <div class="hzp-hero-top">
          <span class="hzp-hero-brand">${zh ? '🔥 杭城热搜 · LIVE' : '🔥 HANGZHOU BUZZ · LIVE'}</span>
          <span class="hzp-hero-weather">${wMeta.icon} ${wMeta.temp} · ${escapeHtml(zh ? wLabel.zh : wLabel.en)}</span>
        </div>
        <div class="hzp-hero-ticker">
          <strong>${escapeHtml(topPost.handle)}</strong>: ${escapeHtml(zh ? topPost.textZh : topPost.textEn)}
        </div>
        <div class="hzp-hero-meta">
          <span>❤️ ${formatLikes(topPost.likes)} · ${escapeHtml(topPost.tag)}</span>
          <span>${station.id === 3 ? '🔇 OFF' : `📻 ${station.freq}`}</span>
        </div>
      </div>

      <div class="hzp-grid">
        <button type="button" class="hzp-tile" data-open-app="social">
          ${unreadBadge}
          <span class="hzp-tile-icon" style="background:linear-gradient(135deg,#ff4d4d,#ff8c42)">🔥</span>
          <div>
            <div class="hzp-tile-title">${zh ? '杭城热搜' : 'Hangzhou Buzz'}</div>
            <div class="hzp-tile-sub">${zh ? '全城实时动态' : 'Live Social Feed'}</div>
          </div>
        </button>

        <button type="button" class="hzp-tile" data-open-app="vehicles">
          <span class="hzp-tile-icon" style="background:linear-gradient(135deg,#1ee3cf,#0ea5e9)">🚗</span>
          <div>
            <div class="hzp-tile-title">${zh ? '蔚驰空投' : 'Vehicle Drop'}</div>
            <div class="hzp-tile-sub">${zh ? '6 款载具秒达' : 'Instant Delivery'}</div>
          </div>
        </button>

        <button type="button" class="hzp-tile" data-open-app="contacts">
          <span class="hzp-tile-icon" style="background:linear-gradient(135deg,#ffb86c,#f59e0b)">📞</span>
          <div>
            <div class="hzp-tile-title">${zh ? '杭城联络人' : 'Contacts'}</div>
            <div class="hzp-tile-sub">${zh ? '直通 6 章主线' : 'Story Missions'}</div>
          </div>
        </button>

        <button type="button" class="hzp-tile" data-open-app="radio">
          <span class="hzp-tile-icon" style="background:linear-gradient(135deg,#a855f7,#ec4899)">📻</span>
          <div>
            <div class="hzp-tile-title">${zh ? '杭城电台' : 'FM Tuner'}</div>
            <div class="hzp-tile-sub">${escapeHtml(station.freq)}</div>
          </div>
        </button>

        <button type="button" class="hzp-tile" data-open-app="weather">
          <span class="hzp-tile-icon" style="background:linear-gradient(135deg,#38bdf8,#6366f1)">🌤️</span>
          <div>
            <div class="hzp-tile-title">${zh ? '天机气象' : 'Sky & Cam'}</div>
            <div class="hzp-tile-sub">${zh ? '天气 · 视角 · 摄影' : 'Weather & Photo'}</div>
          </div>
        </button>

        <button type="button" class="hzp-tile${wantedAlertClass}" data-open-app="hacker">
          ${wantedBadge}
          <span class="hzp-tile-icon" style="background:linear-gradient(135deg,#ef4444,#b91c1c)">🛡️</span>
          <div>
            <div class="hzp-tile-title">${zh ? '暗网消星' : 'Clear Heat'}</div>
            <div class="hzp-tile-sub">${zh ? '¥1,500 瞬间清零' : '¥1,500 Instant Wipe'}</div>
          </div>
        </button>
      </div>
    `;
  }

  private renderSocial(): string {
    const zh = this.lang === 'zh';
    const items = this.posts
      .map((post) => {
        const text = zh ? post.textZh : post.textEn;
        const timeLabel = post.isLive ? this.formatRelativeAge(post.createdAt) : post.timeAgo;
        return `
          <article class="hzp-post${post.isLive ? ' hzp-post-live' : ''}">
            <div class="hzp-post-top">
              <div class="hzp-post-author">
                <span class="hzp-avatar">${post.avatar}</span>
                <span class="hzp-handle">${escapeHtml(post.handle)}</span>
              </div>
              <span class="hzp-post-time">${escapeHtml(timeLabel)}</span>
            </div>
            <div class="hzp-post-text">${escapeHtml(text)}</div>
            <div class="hzp-post-foot">
              <span class="hzp-post-tag">${escapeHtml(post.tag)}</span>
              <button type="button" class="hzp-like-btn${post.likedByPlayer ? ' hzp-liked' : ''}" data-like-post="${post.id}">
                <span>${post.likedByPlayer ? '❤️' : '🤍'}</span>
                <span data-like-count="${post.id}">${formatLikes(post.likes)}</span>
              </button>
            </div>
          </article>
        `;
      })
      .join('');

    return `
      <div class="hzp-feed-head">
        <span class="hzp-feed-live">
          <span class="hzp-live-dot"></span>
          ${zh ? '杭城实时热榜 · 24H' : 'LIVE HANGZHOU TRENDING'}
        </span>
        <span class="hzp-feed-count">${this.posts.length} ${zh ? '条动态' : 'posts'}</span>
      </div>
      <div class="hzp-feed-list">${items}</div>
    `;
  }

  private formatRelativeAge(createdAt: number): string {
    const secs = Math.max(0, Math.floor((Date.now() - createdAt) / 1000));
    if (secs < 15) return this.lang === 'zh' ? '刚刚' : 'Just now';
    if (secs < 60) return `${secs}s`;
    const mins = Math.floor(secs / 60);
    return `${mins}m`;
  }

  private renderVehicles(): string {
    const zh = this.lang === 'zh';
    const cards = VEHICLE_OPTIONS.map((v) => {
      const spec = VEHICLE_SPECS[v.type];
      const topKmh = Math.round(spec.maxSpeed * 3.6);
      return `
        <button type="button" class="hzp-veh-card" data-spawn-vehicle="${v.type}">
          <div class="hzp-veh-left">
            <span class="hzp-veh-icon">${v.icon}</span>
            <div class="hzp-veh-info">
              <div class="hzp-veh-name">${escapeHtml(zh ? v.labelZh : v.labelEn)}</div>
              <div class="hzp-veh-meta">
                <span class="hzp-plate">${escapeHtml(spec.plate)}</span>
                <span>${escapeHtml(zh ? v.tagZh : v.tagEn)} · ${topKmh} km/h</span>
              </div>
            </div>
          </div>
          <span class="hzp-drop-pill">${zh ? '空投' : 'DROP'}</span>
        </button>
      `;
    }).join('');

    return `
      <div class="hzp-section-label">${zh ? '一键召唤 · 免费即刻送达身边' : 'ONE-TAP INSTANT DELIVERY'}</div>
      <div class="hzp-list">${cards}</div>
    `;
  }

  private renderContacts(): string {
    const zh = this.lang === 'zh';
    const cards = CONTACTS.map((c) => {
      const chaptersHtml = c.chapters
        .map(
          (ch) => `
          <button type="button" class="hzp-chapter-btn" data-start-mission="${ch.missionId}">
            <span class="hzp-chapter-left">
              <span class="hzp-ch-badge">${escapeHtml(zh ? ch.chapterLabelZh : ch.chapterLabelEn)}</span>
              <span class="hzp-ch-title">${escapeHtml(zh ? ch.titleZh : ch.titleEn)}</span>
            </span>
            <span class="hzp-call-pill">${zh ? '📞 呼叫' : '📞 CALL'}</span>
          </button>
        `,
        )
        .join('');

      return `
        <div class="hzp-contact-card">
          <div class="hzp-contact-head">
            <span class="hzp-contact-avatar" style="border-color:${c.accent}66">${c.avatar}</span>
            <div>
              <div class="hzp-contact-name" style="color:${c.accent}">${escapeHtml(zh ? c.nameZh : c.nameEn)}</div>
              <div class="hzp-contact-role">${escapeHtml(zh ? c.roleZh : c.roleEn)}</div>
            </div>
          </div>
          <div class="hzp-chapter-row">${chaptersHtml}</div>
        </div>
      `;
    }).join('');

    return `
      <div class="hzp-section-label">${zh ? '点击章节立即致电并开启剧情' : 'TAP ANY CHAPTER TO DIAL & LAUNCH'}</div>
      ${cards}
    `;
  }

  private renderRadio(): string {
    const zh = this.lang === 'zh';
    const current = RADIO_STATIONS[this.radioIdx] ?? RADIO_STATIONS[0];
    const isPlaying = current.id !== 3;

    const listHtml = RADIO_STATIONS.map((s) => {
      const active = s.id === this.radioIdx;
      return `
        <button type="button" class="hzp-station-btn${active ? ' hzp-active' : ''}" data-select-radio="${s.id}">
          <div>
            <div class="hzp-station-freq">${escapeHtml(s.freq)}</div>
            <div class="hzp-station-name">${escapeHtml(zh ? s.zh : s.en)}</div>
          </div>
          ${active ? '<span class="hzp-active-dot"></span>' : ''}
        </button>
      `;
    }).join('');

    return `
      <div class="hzp-radio-hero">
        <div>
          <div class="hzp-radio-freq">${escapeHtml(current.freq)}</div>
          <div class="hzp-radio-now">${escapeHtml(zh ? current.zh : current.en)}</div>
        </div>
        <div class="hzp-eq${isPlaying ? ' hzp-eq-on' : ''}">
          <span class="hzp-eq-bar"></span>
          <span class="hzp-eq-bar"></span>
          <span class="hzp-eq-bar"></span>
          <span class="hzp-eq-bar"></span>
        </div>
      </div>
      <div class="hzp-list">${listHtml}</div>
    `;
  }

  private renderWeather(): string {
    const zh = this.lang === 'zh';
    const cards = WEATHER_ORDER.map((preset) => {
      const meta = WEATHER_META[preset];
      const label = TIME_LABELS[preset];
      const active = preset === this.preset;
      return `
        <button
          type="button"
          class="hzp-weather-card${active ? ' hzp-active' : ''}"
          style="background:${meta.grad}"
          data-select-weather="${preset}"
        >
          <div class="hzp-weather-top">
            <span class="hzp-weather-icon">${meta.icon}</span>
            <span class="hzp-weather-temp">${meta.temp}</span>
          </div>
          <div class="hzp-weather-name">${escapeHtml(zh ? label.zh : label.en)}</div>
        </button>
      `;
    }).join('');

    return `
      <div class="hzp-section-label">${zh ? '杭州天时 · 一键切换光影与天气' : 'HANGZHOU SKY & WEATHER'}</div>
      <div class="hzp-weather-grid">${cards}</div>

      <div class="hzp-section-label">${zh ? '镜头与摄影工作室' : 'CAMERA & PHOTO STUDIO'}</div>
      <button type="button" class="hzp-cam-btn" data-cycle-cam>
        <span>🎥 ${zh ? '切换驾驶 / 追踪视角' : 'Cycle Camera View'}</span>
        <span style="color:#1ee3cf;font-size:11px">[C]</span>
      </button>
      <button type="button" class="hzp-cam-btn hzp-cam-photo" data-photo-mode>
        <span>📸 ${zh ? '启动西湖霓虹摄影模式' : 'Launch Photo Mode'}</span>
        <span style="color:#ffb86c;font-size:11px">[P]</span>
      </button>
    `;
  }

  private renderHacker(): string {
    const zh = this.lang === 'zh';
    const starsHtml = [1, 2, 3, 4, 5]
      .map(
        (n) =>
          `<span class="hzp-star${n <= this.wantedStars ? ' hzp-star-on' : ''}">★</span>`,
      )
      .join('');

    const canAfford = this.cash >= BRIBE_COST;
    const isWanted = this.wantedStars > 0;
    const ready = isWanted && canAfford;

    let btnLabel: string;
    if (!isWanted) {
      btnLabel = zh ? '当前清白 · 无需消星' : 'RECORD CLEAN · 0 STARS';
    } else if (!canAfford) {
      btnLabel = zh ? `资金不足（需要 ¥${BRIBE_COST.toLocaleString('en-US')}）` : `NEED ¥${BRIBE_COST.toLocaleString('en-US')}`;
    } else {
      btnLabel = zh
        ? `⚡ 立即抹除通缉记录 · ¥${BRIBE_COST.toLocaleString('en-US')}`
        : `⚡ WIPE WANTED HEAT · ¥${BRIBE_COST.toLocaleString('en-US')}`;
    }

    return `
      <div class="hzp-hacker-panel">
        <div class="hzp-hacker-code">
          &gt; HZ_DARKNET://PATROL_OVERRIDE_V6<br/>
          &gt; STATUS: ${isWanted ? 'HEAT_ACTIVE' : 'CLEAN_SIGNAL'}
        </div>

        <div class="hzp-stars-box">${starsHtml}</div>

        <div class="hzp-hacker-stats">
          <div class="hzp-stat-box">
            <div class="hzp-stat-k">${zh ? '当前通缉' : 'Wanted Heat'}</div>
            <div class="hzp-stat-v" style="color:${isWanted ? '#ff5c5c' : '#1ee3cf'}">${this.wantedStars} / 5 ★</div>
          </div>
          <div class="hzp-stat-box">
            <div class="hzp-stat-k">${zh ? '持有现金' : 'Your Cash'}</div>
            <div class="hzp-stat-v">${formatCash(this.cash)}</div>
          </div>
        </div>

        <button
          type="button"
          class="hzp-hack-btn${ready ? '' : ' hzp-disabled'}"
          data-bribe-clear
        >
          ${escapeHtml(btnLabel)}
        </button>

        <div class="hzp-hacker-note">
          ${
            zh
              ? '通过钱江暗网节点远程篡改铁骑调度信号，无论身处西湖湖心还是高架高速，支付 ¥1,500 即可瞬间消除全部通缉星级。'
              : 'Spoofs Qianjiang Patrol dispatch telemetry via darknet relay. Pay ¥1,500 to instantly wipe all Wanted Stars from anywhere in Hangzhou.'
          }
        </div>
      </div>
    `;
  }
}

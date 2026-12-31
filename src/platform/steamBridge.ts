import type { AchievementId, Language, SaveData, TimePreset } from '../types';

export interface SteamInfo {
  active: boolean;
  playerName: string;
  steamId?: string;
  appId: number;
}

export interface SteamAPI {
  getInfo: () => Promise<SteamInfo>;
  unlockAchievement: (id: AchievementId | string) => Promise<boolean>;
  setRichPresence: (key: string, value: string) => Promise<boolean>;
  cloudWrite: (jsonText: string) => Promise<boolean>;
  cloudRead: () => Promise<string | null>;
}

declare global {
  interface Window {
    steamAPI?: SteamAPI;
  }
}

interface GamepadHapticActuatorLike {
  playEffect?: (
    type: string,
    params: {
      startDelay?: number;
      duration: number;
      weakMagnitude: number;
      strongMagnitude: number;
    },
  ) => Promise<unknown>;
}

interface GamepadWithOptionalHaptics {
  vibrationActuator?: GamepadHapticActuatorLike | null;
}

const LOCAL_STORAGE_KEY = 'hangzhou_vice_save_v1';
const STICK_DEADZONE = 0.16;
const TRIGGER_DEADZONE = 0.05;
const RICH_PRESENCE_THROTTLE_MS = 4000;

const VALID_LANGUAGES: ReadonlySet<Language> = new Set(['zh', 'en']);
const VALID_TIME_PRESETS: ReadonlySet<TimePreset> = new Set(['sunset', 'night', 'rain', 'dawn']);
const VALID_ACHIEVEMENTS: ReadonlySet<AchievementId> = new Set([
  'FIRST_WHEELS',
  'WEST_LAKE_DRIFT',
  'LAKE_CAPTAIN',
  'STUNT_ACE',
  'ESCAPE_ARTIST',
  'GOLDEN_GLOBE_HEIST',
  'STREET_KING',
  'JADE_HUNTER',
  'TAXI_HUSTLER',
  'KING_OF_HANGZHOU',
]);

export const DEFAULT_SAVE_DATA: SaveData = {
  version: 1,
  cash: 2000,
  reputation: 0,
  completedMissions: [],
  collectedJades: [],
  completedStunts: [],
  achievements: [],
  ownedPaintColor: null,
  nitroUpgrade: 0,
  armorUpgrade: 0,
  language: 'zh',
  timePreset: 'sunset',
  radioStation: 0,
  totalDriftMeters: 0,
  taxiFaresDone: 0,
};

export interface GamepadState {
  connected: boolean;
  name: string;
  moveX: number;
  moveZ: number;
  lookX: number;
  lookY: number;
  throttle: number;
  brake: number;
  steer: number;
  sprintOrNitro: boolean;
  jumpOrHandbrake: boolean;
  enterExitPressed: boolean;
  empPressed: boolean;
  radioPressed: boolean;
  weatherPressed: boolean;
  pausePressed: boolean;
}

function createFreshSaveData(): SaveData {
  return {
    ...DEFAULT_SAVE_DATA,
    completedMissions: [],
    collectedJades: [],
    completedStunts: [],
    achievements: [],
  };
}

function createDisconnectedGamepadState(): GamepadState {
  return {
    connected: false,
    name: '',
    moveX: 0,
    moveZ: 0,
    lookX: 0,
    lookY: 0,
    throttle: 0,
    brake: 0,
    steer: 0,
    sprintOrNitro: false,
    jumpOrHandbrake: false,
    enterExitPressed: false,
    empPressed: false,
    radioPressed: false,
    weatherPressed: false,
    pausePressed: false,
  };
}

function asFiniteNumber(value: unknown, fallback: number, min?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  if (min !== undefined && value < min) return min;
  return value;
}

function asUniqueStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === 'string' && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function mergeSaveData(raw: unknown): SaveData {
  const base = createFreshSaveData();
  if (!raw || typeof raw !== 'object') {
    return base;
  }

  const obj = raw as Record<string, unknown>;
  const language = VALID_LANGUAGES.has(obj.language as Language)
    ? (obj.language as Language)
    : base.language;
  const timePreset = VALID_TIME_PRESETS.has(obj.timePreset as TimePreset)
    ? (obj.timePreset as TimePreset)
    : base.timePreset;

  const achievements = asUniqueStringArray(obj.achievements).filter((id): id is AchievementId =>
    VALID_ACHIEVEMENTS.has(id as AchievementId),
  );

  const ownedPaintColor =
    typeof obj.ownedPaintColor === 'number' && Number.isFinite(obj.ownedPaintColor)
      ? obj.ownedPaintColor
      : null;

  return {
    version: asFiniteNumber(obj.version, base.version, 1),
    cash: asFiniteNumber(obj.cash, base.cash, 0),
    reputation: asFiniteNumber(obj.reputation, base.reputation, 0),
    completedMissions: asUniqueStringArray(obj.completedMissions),
    collectedJades: asUniqueStringArray(obj.collectedJades),
    completedStunts: asUniqueStringArray(obj.completedStunts),
    achievements,
    ownedPaintColor,
    nitroUpgrade: Math.floor(asFiniteNumber(obj.nitroUpgrade, base.nitroUpgrade, 0)),
    armorUpgrade: Math.floor(asFiniteNumber(obj.armorUpgrade, base.armorUpgrade, 0)),
    language,
    timePreset,
    radioStation: Math.floor(asFiniteNumber(obj.radioStation, base.radioStation, 0)),
    totalDriftMeters: asFiniteNumber(obj.totalDriftMeters, base.totalDriftMeters, 0),
    taxiFaresDone: Math.floor(asFiniteNumber(obj.taxiFaresDone, base.taxiFaresDone, 0)),
  };
}

function parseSaveJson(jsonText: string | null | undefined): SaveData | null {
  if (!jsonText || typeof jsonText !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(jsonText);
    return mergeSaveData(parsed);
  } catch {
    return null;
  }
}

function applyRadialDeadzone(rawX: number, rawY: number, deadzone: number): [number, number] {
  const x = Number.isFinite(rawX) ? rawX : 0;
  const y = Number.isFinite(rawY) ? rawY : 0;
  const magnitude = Math.hypot(x, y);
  if (magnitude < deadzone) {
    return [0, 0];
  }
  const scaled = Math.min(1, (magnitude - deadzone) / (1 - deadzone));
  const factor = scaled / magnitude;
  return [x * factor, y * factor];
}

function readTriggerValue(button: GamepadButton | undefined): number {
  if (!button) return 0;
  const raw = typeof button.value === 'number' && Number.isFinite(button.value)
    ? button.value
    : button.pressed
      ? 1
      : 0;
  if (raw <= TRIGGER_DEADZONE) return 0;
  return Math.min(1, (raw - TRIGGER_DEADZONE) / (1 - TRIGGER_DEADZONE));
}

function isButtonPressed(button: GamepadButton | undefined): boolean {
  if (!button) return false;
  return Boolean(button.pressed || button.value > 0.5);
}

interface EdgeButtonState {
  enterExit: boolean;
  emp: boolean;
  radio: boolean;
  weather: boolean;
  pause: boolean;
}

export class SteamBridge {
  isSteamActive = false;
  playerName = '杭城车手';
  appId = 480;
  steamId?: string;

  private lastRichPresenceAt = 0;
  private lastRichPresenceText = '';
  private activeGamepadIndex: number | null = null;
  private prevEdges: EdgeButtonState = {
    enterExit: false,
    emp: false,
    radio: false,
    weather: false,
    pause: false,
  };

  async init(): Promise<void> {
    const api = typeof window !== 'undefined' ? window.steamAPI : undefined;
    if (!api?.getInfo) {
      this.isSteamActive = false;
      this.playerName = '杭城车手';
      this.appId = 480;
      return;
    }

    try {
      const info = await api.getInfo();
      this.isSteamActive = Boolean(info?.active);
      this.playerName = info?.playerName || '杭城车手';
      this.appId = typeof info?.appId === 'number' && Number.isFinite(info.appId) ? info.appId : 480;
      this.steamId = info?.steamId;
    } catch {
      this.isSteamActive = false;
      this.playerName = '杭城车手';
      this.appId = 480;
    }
  }

  async loadSave(): Promise<SaveData> {
    const api = typeof window !== 'undefined' ? window.steamAPI : undefined;

    if (api?.cloudRead) {
      try {
        const cloudJson = await api.cloudRead();
        const parsedCloud = parseSaveJson(cloudJson);
        if (parsedCloud) {
          return parsedCloud;
        }
      } catch {
        // Fall through to localStorage
      }
    }

    try {
      if (typeof localStorage !== 'undefined') {
        const localJson = localStorage.getItem(LOCAL_STORAGE_KEY);
        const parsedLocal = parseSaveJson(localJson);
        if (parsedLocal) {
          return parsedLocal;
        }
      }
    } catch {
      // Ignore storage access errors (e.g. restricted sandbox)
    }

    return createFreshSaveData();
  }

  async writeSave(data: SaveData): Promise<void> {
    const sanitized = mergeSaveData(data);
    const jsonText = JSON.stringify(sanitized);

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LOCAL_STORAGE_KEY, jsonText);
      }
    } catch {
      // Ignore quota / private mode errors
    }

    const api = typeof window !== 'undefined' ? window.steamAPI : undefined;
    if (api?.cloudWrite) {
      try {
        await api.cloudWrite(jsonText);
      } catch {
        // Best-effort Steam Cloud write
      }
    }
  }

  async resetSave(): Promise<SaveData> {
    const fresh = createFreshSaveData();

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(LOCAL_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }

    const api = typeof window !== 'undefined' ? window.steamAPI : undefined;
    if (api?.cloudWrite) {
      try {
        await api.cloudWrite(JSON.stringify(fresh));
      } catch {
        // Best-effort Steam Cloud overwrite so stale cloud data does not return
      }
    }

    return fresh;
  }

  unlockAchievement(id: AchievementId, save: SaveData): boolean {
    if (!VALID_ACHIEVEMENTS.has(id) || save.achievements.includes(id)) {
      return false;
    }

    save.achievements.push(id);

    const api = typeof window !== 'undefined' ? window.steamAPI : undefined;
    if (api?.unlockAchievement) {
      void api.unlockAchievement(id).catch(() => {
        // Non-fatal in standalone / offline desktop sessions
      });
    }

    return true;
  }

  setRichPresence(statusText: string): void {
    const trimmed = statusText.trim();
    if (!trimmed) return;

    const now = Date.now();
    if (
      now - this.lastRichPresenceAt < RICH_PRESENCE_THROTTLE_MS &&
      (this.lastRichPresenceAt > 0 || trimmed === this.lastRichPresenceText)
    ) {
      return;
    }

    this.lastRichPresenceAt = now;
    this.lastRichPresenceText = trimmed;

    const api = typeof window !== 'undefined' ? window.steamAPI : undefined;
    if (api?.setRichPresence) {
      void api.setRichPresence('status', trimmed).catch(() => {
        // Non-fatal when Steam overlay/client is unavailable
      });
    }
  }

  pollGamepad(): GamepadState {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      this.resetEdgeState();
      this.activeGamepadIndex = null;
      return createDisconnectedGamepadState();
    }

    let pads: (Gamepad | null)[];
    try {
      pads = Array.from(navigator.getGamepads() ?? []);
    } catch {
      this.resetEdgeState();
      this.activeGamepadIndex = null;
      return createDisconnectedGamepadState();
    }

    // Prefer a standard-mapped connected gamepad (Xbox, DualSense, Steam Deck),
    // falling back to the first connected gamepad available.
    let pad: Gamepad | null = null;
    for (const candidate of pads) {
      if (candidate && candidate.connected) {
        if (!pad || (pad.mapping !== 'standard' && candidate.mapping === 'standard')) {
          pad = candidate;
        }
      }
    }

    if (!pad) {
      this.resetEdgeState();
      this.activeGamepadIndex = null;
      return createDisconnectedGamepadState();
    }

    this.activeGamepadIndex = pad.index;

    const axes = pad.axes;
    const buttons = pad.buttons;

    const [moveX, moveZ] = applyRadialDeadzone(axes[0] ?? 0, axes[1] ?? 0, STICK_DEADZONE);
    const [lookX, lookY] = applyRadialDeadzone(axes[2] ?? 0, axes[3] ?? 0, STICK_DEADZONE);

    // W3C Standard Gamepad layout (Xbox / DualSense / Steam Deck):
    // 0: A/Cross, 1: B/Circle, 2: X/Square, 3: Y/Triangle,
    // 4: LB/L1, 5: RB/R1, 6: LT/L2, 7: RT/R2,
    // 9: Start/Menu, 10: L3, 12: D-pad Up, 15: D-pad Right
    const brake = readTriggerValue(buttons[6]);
    const throttle = readTriggerValue(buttons[7]);
    const steer = moveX;

    const sprintOrNitro =
      isButtonPressed(buttons[4]) ||
      isButtonPressed(buttons[2]) ||
      isButtonPressed(buttons[10]);

    const jumpOrHandbrake = isButtonPressed(buttons[0]);

    const enterExitDown = isButtonPressed(buttons[3]);
    const empDown = isButtonPressed(buttons[1]) || isButtonPressed(buttons[5]);
    const radioDown = isButtonPressed(buttons[15]);
    const weatherDown = isButtonPressed(buttons[12]);
    const pauseDown = isButtonPressed(buttons[9]);

    const enterExitPressed = enterExitDown && !this.prevEdges.enterExit;
    const empPressed = empDown && !this.prevEdges.emp;
    const radioPressed = radioDown && !this.prevEdges.radio;
    const weatherPressed = weatherDown && !this.prevEdges.weather;
    const pausePressed = pauseDown && !this.prevEdges.pause;

    this.prevEdges.enterExit = enterExitDown;
    this.prevEdges.emp = empDown;
    this.prevEdges.radio = radioDown;
    this.prevEdges.weather = weatherDown;
    this.prevEdges.pause = pauseDown;

    return {
      connected: true,
      name: pad.id || 'Standard Gamepad',
      moveX,
      moveZ,
      lookX,
      lookY,
      throttle,
      brake,
      steer,
      sprintOrNitro,
      jumpOrHandbrake,
      enterExitPressed,
      empPressed,
      radioPressed,
      weatherPressed,
      pausePressed,
    };
  }

  vibrate(intensity: number, durationMs = 120): void {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return;
    }

    const clampedIntensity = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 0));
    const clampedDuration = Math.max(10, Math.min(2000, Math.round(durationMs)));
    if (clampedIntensity <= 0) return;

    try {
      const pads = navigator.getGamepads();
      const target =
        (this.activeGamepadIndex !== null ? pads[this.activeGamepadIndex] : null) ??
        Array.from(pads).find((p): p is Gamepad => Boolean(p && p.connected)) ??
        null;

      const hapticPad = target as unknown as GamepadWithOptionalHaptics | null;
      const actuator = hapticPad?.vibrationActuator;
      if (actuator && typeof actuator.playEffect === 'function') {
        void actuator
          .playEffect('dual-rumble', {
            startDelay: 0,
            duration: clampedDuration,
            weakMagnitude: Math.min(1, clampedIntensity * 0.7),
            strongMagnitude: clampedIntensity,
          })
          .catch(() => {
            // Ignore unsupported haptic actuator errors
          });
      }
    } catch {
      // Ignore browser gamepad API errors
    }
  }

  private resetEdgeState(): void {
    this.prevEdges.enterExit = false;
    this.prevEdges.emp = false;
    this.prevEdges.radio = false;
    this.prevEdges.weather = false;
    this.prevEdges.pause = false;
  }
}

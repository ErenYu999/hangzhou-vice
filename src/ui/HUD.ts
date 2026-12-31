import type {
  AchievementId,
  DistrictId,
  LandmarkDef,
  Language,
  MissionDef,
  SaveData,
  TimePreset,
  VehicleType,
} from '../types';
import { ACHIEVEMENTS, DISTRICTS, TIME_LABELS, t } from '../i18n';
import {
  COLLECTIBLES,
  LANDMARKS,
  PAINT_SWATCHES,
  VEHICLE_SPECS,
  getDistrictAt,
} from '../world/hangzhouData';
import { MinimapRenderer } from './Minimap';
import { getCharacterPortraitSvg } from './Portraits';

export type PauseTab = 'map' | 'missions' | 'garage' | 'achievements' | 'settings';

export type BannerTone = 'gold' | 'jade' | 'danger' | 'info';

export interface HUDCallbacks {
  onStartStory: () => void;
  onContinue: () => void;
  onStartFreeRoam: () => void;
  onResume: () => void;
  onFastTravel: (landmark: LandmarkDef) => void;
  onStartMission: (missionId: string) => void;
  onSpawnVehicle: (type: VehicleType) => void;
  onPaintVehicle: (hex: number) => void;
  onUpgradeNitro: () => void;
  onUpgradeArmor: () => void;
  onSetTimePreset: (preset: TimePreset) => void;
  onSetLanguage: (lang: Language) => void;
  onSetVolume: (vol: number) => void;
  onSaveNow: () => void;
  onResetSave: () => void;
}

export interface HUDFrameState {
  x: number;
  z: number;
  yaw: number;
  cameraYaw: number;
  health: number;
  stamina: number;
  nitro: number;
  empCooldown: number;
  cash: number;
  reputation: number;
  wantedStars: number;
  escapeProgress: number;
  inVehicle: {
    nameZh: string;
    nameEn: string;
    plate: string;
    speedKmh: number;
    isDrifting: boolean;
    isBoat: boolean;
    health: number;
  } | null;
  promptText: string;
  missionTitle: string;
  missionObjective: string;
  missionDist: number | null;
  missionTimer: number | null;
  hackProgress: number;
  target: { x: number; z: number; color: string } | null;
  actors: { x: number; z: number; yaw: number; type: 'traffic' | 'patrol' | 'racer' | 'boat' }[];
  fps: number;
  collectedJades: string[];
}

const WEATHER_ORDER: TimePreset[] = ['sunset', 'night', 'rain', 'dawn'];
const WEATHER_ICONS: Record<TimePreset, string> = {
  sunset: '🌅',
  night: '🌃',
  rain: '🌧️',
  dawn: '🌤️',
};

const VEHICLE_ORDER: VehicleType[] = [
  'weichi_gt',
  'taxi',
  'escooter',
  'patrol',
  'suv',
  'speedboat',
];

const ACHIEVEMENT_ORDER: AchievementId[] = [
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
];

const MAX_UPGRADE_LEVEL = 3;

function byId<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function clampPct(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, val));
}

function formatCash(amount: number): string {
  return Math.max(0, Math.floor(amount)).toLocaleString('en-US');
}

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function inferPlateClass(plate: string, isBoat: boolean): 'ev' | 'blue' | 'police' | 'boat' {
  if (isBoat || plate.includes('游')) return 'boat';
  if (plate.includes('警')) return 'police';
  if (plate.includes('·D') || plate.includes('杭州')) return 'ev';
  return 'blue';
}

function hexToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

export class HUD {
  private callbacks: HUDCallbacks;
  private minimap: MinimapRenderer;

  private lang: Language = 'zh';
  private timePreset: TimePreset = 'sunset';
  private activeTab: PauseTab = 'map';
  private pauseOpen = false;
  private titleVisible = true;
  private steamConnected = false;
  private steamPlayerName = '';
  private gamepadConnected = false;
  private gamepadName = '';

  private missions: MissionDef[] = [];
  private completedMissions: Set<string> = new Set();
  private activeMissionId: string | null = null;
  private unlockedAchievements: Set<AchievementId> = new Set();
  private collectedJades: string[] = [];
  private ownedPaintColor: number | null = null;
  private nitroUpgrade = 0;
  private armorUpgrade = 0;
  private currentCash = 0;
  private controlsBarVisible = true;
  private resetConfirmArmed = false;

  private lastFrameState: HUDFrameState | null = null;

  // Timers for auto-dismiss overlays
  private dialogueTimerId: number | null = null;
  private bannerTimerId: number | null = null;
  private radioTimerId: number | null = null;
  private achTimerId: number | null = null;
  private damageTimerId: number | null = null;
  private resetConfirmTimerId: number | null = null;
  private saveFeedbackTimerId: number | null = null;

  // Diff caches for silky 60fps DOM updates
  private lastCashStr = '';
  private lastDistrict: DistrictId | null = null;
  private lastWanted = -1;
  private lastPrompt = '';
  private lastMissionKey = '';
  private lastSpeedInt = -1;
  private lastInVehicleKey = '';
  private lastFpsUpdate = 0;
  private lastFpsVal = -1;
  private lastNitroVal = 100;

  // Cached DOM references
  private titleScreen: HTMLElement | null;
  private titleBackdrop: HTMLElement | null;
  private hudRoot: HTMLElement | null;
  private pauseModal: HTMLElement | null;
  private damageVignette: HTMLElement | null;
  private fullMapCanvas: HTMLCanvasElement | null;
  private fullMapTooltip: HTMLElement | null;
  private wantedStarsEls: Element[];

  constructor(callbacks: HUDCallbacks) {
    this.callbacks = callbacks;

    this.titleScreen = byId('title-screen');
    this.titleBackdrop = byId('title-backdrop');
    this.hudRoot = byId('hud');
    this.pauseModal = byId('pause-modal');
    this.damageVignette = byId('damage-vignette');
    this.fullMapCanvas = byId<HTMLCanvasElement>('fullmap-canvas');
    this.fullMapTooltip = byId('fullmap-tooltip');

    const radarCanvas = byId<HTMLCanvasElement>('minimap-canvas');
    this.minimap = new MinimapRenderer(radarCanvas, this.fullMapCanvas);
    this.wantedStarsEls = Array.from(document.querySelectorAll('#wanted-stars-row .wanted-star'));

    this.bindEvents();
    this.applyLocalization();
    this.applyTimePresetUI();
    this.renderLandmarkList();
    this.renderGarageTab();
    this.renderAchievementsTab();
    this.renderControlsReference();
    this.updateSteamUI();
    this.updateGamepadUI();
  }

  private bindEvents(): void {
    // Title screen buttons
    byId('btn-start-story')?.addEventListener('click', () => {
      this.callbacks.onStartStory();
    });
    byId('btn-continue')?.addEventListener('click', () => {
      this.callbacks.onContinue();
    });
    byId('btn-free-roam')?.addEventListener('click', () => {
      this.callbacks.onStartFreeRoam();
    });
    byId('btn-title-controls')?.addEventListener('click', () => {
      this.openPauseMenu('settings');
    });
    byId('btn-title-settings')?.addEventListener('click', () => {
      this.openPauseMenu('settings');
    });
    byId('btn-title-weather')?.addEventListener('click', () => {
      const idx = WEATHER_ORDER.indexOf(this.timePreset);
      const next = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
      this.setTimePreset(next);
      this.callbacks.onSetTimePreset(next);
    });
    byId('btn-title-lang')?.addEventListener('click', () => {
      const next: Language = this.lang === 'zh' ? 'en' : 'zh';
      this.setLanguage(next);
      this.callbacks.onSetLanguage(next);
    });

    // HUD controls
    byId('btn-hud-menu')?.addEventListener('click', () => {
      this.openPauseMenu('map');
    });
    byId('btn-toggle-controls')?.addEventListener('click', () => {
      this.toggleControlsBar();
    });

    // Pause modal header & tabs
    byId('btn-resume')?.addEventListener('click', () => {
      this.closePauseMenu();
      this.callbacks.onResume();
    });

    document.querySelectorAll<HTMLButtonElement>('.pause-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab as PauseTab | undefined;
        if (tab) this.switchTab(tab);
      });
    });

    // Interactive Full-Screen Hangzhou Map hover & click-to-fast-travel
    if (this.fullMapCanvas) {
      this.fullMapCanvas.addEventListener('mousemove', (e) => {
        const hit = this.minimap.hitTestFullMap(e.clientX, e.clientY);
        this.minimap.setHoveredLandmark(hit ? hit.id : null);
        this.fullMapCanvas?.classList.toggle('hovering', Boolean(hit));

        if (hit && this.fullMapTooltip && this.fullMapCanvas) {
          const rect = this.fullMapCanvas.getBoundingClientRect();
          const name = this.lang === 'zh' ? hit.nameZh : hit.nameEn;
          const action = this.lang === 'zh' ? '点击快速传送' : 'Click to Fast Travel';
          this.fullMapTooltip.textContent = `${hit.icon} ${name} · ${action}`;
          this.fullMapTooltip.style.left = `${e.clientX - rect.left}px`;
          this.fullMapTooltip.style.top = `${e.clientY - rect.top}px`;
          this.fullMapTooltip.classList.remove('hidden');
        } else {
          this.fullMapTooltip?.classList.add('hidden');
        }

        if (this.pauseOpen && this.activeTab === 'map' && this.lastFrameState) {
          this.minimap.renderFullMap(this.lastFrameState);
        }
      });

      this.fullMapCanvas.addEventListener('mouseleave', () => {
        this.minimap.setHoveredLandmark(null);
        this.fullMapCanvas?.classList.remove('hovering');
        this.fullMapTooltip?.classList.add('hidden');
      });

      this.fullMapCanvas.addEventListener('click', (e) => {
        const hit = this.minimap.hitTestFullMap(e.clientX, e.clientY);
        if (hit) {
          this.closePauseMenu();
          this.callbacks.onFastTravel(hit);
        }
      });
    }

    // Garage upgrades
    byId('btn-upgrade-nitro')?.addEventListener('click', () => {
      this.callbacks.onUpgradeNitro();
    });
    byId('btn-upgrade-armor')?.addEventListener('click', () => {
      this.callbacks.onUpgradeArmor();
    });

    // Settings weather presets
    document.querySelectorAll<HTMLButtonElement>('#settings-weather-grid .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.preset as TimePreset | undefined;
        if (!preset) return;
        this.setTimePreset(preset);
        this.callbacks.onSetTimePreset(preset);
      });
    });

    // Settings language buttons
    byId('btn-lang-zh')?.addEventListener('click', () => {
      this.setLanguage('zh');
      this.callbacks.onSetLanguage('zh');
    });
    byId('btn-lang-en')?.addEventListener('click', () => {
      this.setLanguage('en');
      this.callbacks.onSetLanguage('en');
    });

    // Volume slider
    const slider = byId<HTMLInputElement>('volume-slider');
    slider?.addEventListener('input', () => {
      const pct = Number(slider.value);
      const valEl = byId('volume-val');
      if (valEl) valEl.textContent = `${pct}%`;
      this.callbacks.onSetVolume(pct / 100);
    });

    // Save & Reset Save (two-click confirm for reset)
    byId('btn-save-now')?.addEventListener('click', () => {
      this.callbacks.onSaveNow();
      this.showSaveFeedback(t(this.lang, 'savedToast'));
    });

    byId('btn-reset-save')?.addEventListener('click', () => {
      const btn = byId<HTMLButtonElement>('btn-reset-save');
      if (!this.resetConfirmArmed) {
        this.resetConfirmArmed = true;
        if (btn) {
          btn.textContent = this.lang === 'zh' ? '再次点击确认重置' : 'CLICK AGAIN TO CONFIRM';
        }
        if (this.resetConfirmTimerId !== null) window.clearTimeout(this.resetConfirmTimerId);
        this.resetConfirmTimerId = window.setTimeout(() => {
          this.resetConfirmArmed = false;
          if (btn) btn.textContent = t(this.lang, 'resetSave');
        }, 3500);
      } else {
        this.resetConfirmArmed = false;
        if (this.resetConfirmTimerId !== null) window.clearTimeout(this.resetConfirmTimerId);
        if (btn) btn.textContent = t(this.lang, 'resetSave');
        this.callbacks.onResetSave();
        this.showSaveFeedback(
          this.lang === 'zh' ? '存档已重置' : 'Save data has been reset'
        );
      }
    });
  }

  private showSaveFeedback(msg: string): void {
    const el = byId('save-feedback');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    if (this.saveFeedbackTimerId !== null) window.clearTimeout(this.saveFeedbackTimerId);
    this.saveFeedbackTimerId = window.setTimeout(() => {
      el.classList.add('hidden');
    }, 3000);
  }

  // ==================== STATE SETTERS ====================

  public setLanguage(lang: Language): void {
    this.lang = lang;
    this.minimap.setLanguage(lang);
    this.lastDistrict = null;
    this.lastInVehicleKey = '';
    this.applyLocalization();
    this.applyTimePresetUI();
    this.renderLandmarkList();
    this.renderMissionsTab();
    this.renderGarageTab();
    this.renderAchievementsTab();
    this.renderControlsReference();
    this.updateSteamUI();
    this.updateGamepadUI();
    if (this.pauseOpen && this.activeTab === 'map' && this.lastFrameState) {
      this.minimap.renderFullMap(this.lastFrameState);
    }
  }

  public setTimePreset(preset: TimePreset): void {
    this.timePreset = preset;
    this.applyTimePresetUI();
  }

  public setVolume(vol: number): void {
    const pct = Math.round(Math.max(0, Math.min(1, vol)) * 100);
    const slider = byId<HTMLInputElement>('volume-slider');
    if (slider) slider.value = String(pct);
    const valEl = byId('volume-val');
    if (valEl) valEl.textContent = `${pct}%`;
  }

  public setSteamStatus(connected: boolean, playerName?: string): void {
    this.steamConnected = connected;
    this.steamPlayerName = playerName || '';
    this.updateSteamUI();
  }

  public setGamepadStatus(connected: boolean, name?: string): void {
    this.gamepadConnected = connected;
    this.gamepadName = name || '';
    this.updateGamepadUI();
  }

  public setMissions(
    missions: MissionDef[],
    completedIds?: string[],
    activeMissionId?: string | null
  ): void {
    this.missions = missions;
    if (completedIds) {
      this.completedMissions = new Set(completedIds);
    }
    if (activeMissionId !== undefined) {
      this.activeMissionId = activeMissionId;
    }
    this.renderMissionsTab();
  }

  public setSaveData(save: SaveData, hasExistingSave?: boolean): void {
    this.currentCash = save.cash;
    this.completedMissions = new Set(save.completedMissions);
    this.unlockedAchievements = new Set(save.achievements);
    this.collectedJades = [...save.collectedJades];
    this.ownedPaintColor = save.ownedPaintColor;
    this.nitroUpgrade = save.nitroUpgrade;
    this.armorUpgrade = save.armorUpgrade;

    const showContinue =
      hasExistingSave ??
      (save.completedMissions.length > 0 ||
        save.collectedJades.length > 0 ||
        save.cash > 0 ||
        save.achievements.length > 0);
    const continueBtn = byId('btn-continue');
    if (continueBtn) {
      continueBtn.hidden = !showContinue;
    }
    const continueMeta = byId('continue-meta');
    if (continueMeta) {
      continueMeta.textContent = `¥${formatCash(save.cash)} · ${save.completedMissions.length}/6`;
    }

    const pauseCash = byId('pause-cash-val');
    if (pauseCash) pauseCash.textContent = formatCash(save.cash);

    if (save.language !== this.lang) {
      this.setLanguage(save.language);
    } else {
      this.renderMissionsTab();
      this.renderGarageTab();
      this.renderAchievementsTab();
      this.updateJadeCounter();
    }

    if (save.timePreset !== this.timePreset) {
      this.setTimePreset(save.timePreset);
    }
  }

  // ==================== SCREEN & MODAL CONTROL ====================

  public showTitleScreen(hasSave?: boolean): void {
    this.titleVisible = true;
    this.closePauseMenu();
    this.hudRoot?.classList.add('hidden');
    if (this.titleScreen) {
      this.titleScreen.classList.remove('hidden', 'fade-out');
    }
    if (hasSave !== undefined) {
      const continueBtn = byId('btn-continue');
      if (continueBtn) continueBtn.hidden = !hasSave;
    }
  }

  public hideTitleScreen(): void {
    this.titleVisible = false;
    if (this.titleScreen) {
      this.titleScreen.classList.add('fade-out');
      window.setTimeout(() => {
        if (!this.titleVisible) {
          this.titleScreen?.classList.add('hidden');
        }
      }, 360);
    }
    this.hudRoot?.classList.remove('hidden');
  }

  public isTitleVisible(): boolean {
    return this.titleVisible;
  }

  public isPauseOpen(): boolean {
    return this.pauseOpen;
  }

  public openPauseMenu(tab: PauseTab = 'map'): void {
    this.pauseOpen = true;
    this.pauseModal?.classList.remove('hidden');
    this.switchTab(tab);
    const pauseCash = byId('pause-cash-val');
    if (pauseCash) pauseCash.textContent = formatCash(this.currentCash);
  }

  public closePauseMenu(): void {
    this.pauseOpen = false;
    this.pauseModal?.classList.add('hidden');
    this.fullMapTooltip?.classList.add('hidden');
  }

  public togglePauseMenu(tab: PauseTab = 'map'): boolean {
    if (this.pauseOpen) {
      this.closePauseMenu();
    } else {
      this.openPauseMenu(tab);
    }
    return this.pauseOpen;
  }

  public switchTab(tab: PauseTab): void {
    this.activeTab = tab;
    document.querySelectorAll<HTMLButtonElement>('.pause-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    document.querySelectorAll<HTMLElement>('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tab}`);
    });

    if (tab === 'map' && this.lastFrameState) {
      this.minimap.renderFullMap(this.lastFrameState);
    }
  }

  public toggleControlsBar(): void {
    this.controlsBarVisible = !this.controlsBarVisible;
    byId('controls-bar')?.classList.toggle('hidden', !this.controlsBarVisible);
  }

  // ==================== REAL-TIME HUD UPDATE LOOP ====================

  public update(state: HUDFrameState): void {
    this.lastFrameState = state;
    this.currentCash = state.cash;

    // 1. Live Radar Minimap (and full map if visible)
    this.minimap.renderRadar(state);
    if (this.pauseOpen && this.activeTab === 'map') {
      this.minimap.renderFullMap(state);
    }

    // 2. District Badge
    const district = getDistrictAt(state.x, state.z);
    if (district !== this.lastDistrict) {
      this.lastDistrict = district;
      const info = DISTRICTS[district];
      const nameEl = byId('district-name');
      const subEl = byId('district-sub');
      if (nameEl) nameEl.textContent = this.lang === 'zh' ? info.zh : info.en;
      if (subEl) subEl.textContent = this.lang === 'zh' ? info.subZh : info.subEn;
    }

    // 3. Vitals Bars (Health, Stamina/Armor, Nitro)
    const healthEl = byId('bar-health');
    const staminaEl = byId('bar-stamina');
    const nitroEl = byId('bar-nitro');
    if (healthEl) healthEl.style.width = `${clampPct(state.health)}%`;
    if (staminaEl) {
      const secondary = state.inVehicle ? state.inVehicle.health : state.stamina;
      staminaEl.style.width = `${clampPct(secondary)}%`;
    }
    if (nitroEl) nitroEl.style.width = `${clampPct(state.nitro)}%`;

    // 4. Cash Readout
    const cashStr = formatCash(state.cash);
    if (cashStr !== this.lastCashStr) {
      this.lastCashStr = cashStr;
      const hudCashVal = byId('hud-cash-val');
      if (hudCashVal) hudCashVal.textContent = cashStr;
      if (this.pauseOpen) {
        const pauseCashVal = byId('pause-cash-val');
        if (pauseCashVal) pauseCashVal.textContent = cashStr;
      }
    }

    // 5. Wanted Stars & Escape Bar
    const clampedStars = Math.max(0, Math.min(5, Math.round(state.wantedStars)));
    if (clampedStars !== this.lastWanted) {
      this.lastWanted = clampedStars;
      const container = byId('wanted-stars');
      container?.classList.toggle('inactive', clampedStars === 0);
      for (let i = 0; i < this.wantedStarsEls.length; i++) {
        this.wantedStarsEls[i].classList.toggle('active', i < clampedStars);
      }
    }

    const escapeWrap = byId('escape-bar-wrap');
    const escapeFill = byId('escape-bar-fill');
    if (escapeWrap && escapeFill) {
      const showEscape = clampedStars > 0 && state.escapeProgress > 0.01;
      escapeWrap.classList.toggle('hidden', !showEscape);
      if (showEscape) {
        const pct = state.escapeProgress <= 1 ? state.escapeProgress * 100 : state.escapeProgress;
        escapeFill.style.width = `${clampPct(pct)}%`;
      }
    }

    // 6. Throttled FPS pill (~4 Hz)
    const now = performance.now();
    const roundedFps = Math.max(0, Math.round(state.fps));
    if (now - this.lastFpsUpdate > 240 && roundedFps !== this.lastFpsVal) {
      this.lastFpsUpdate = now;
      this.lastFpsVal = roundedFps;
      const fpsEl = byId('hud-fps');
      if (fpsEl) fpsEl.textContent = `${roundedFps} FPS`;
    }

    // 7. Mission Banner
    const missionBanner = byId('mission-banner');
    const hasMission = Boolean(state.missionTitle || state.missionObjective);
    if (missionBanner) {
      missionBanner.classList.toggle('hidden', !hasMission);
      if (hasMission) {
        const distRounded = state.missionDist !== null ? Math.round(state.missionDist) : null;
        const timerSec = state.missionTimer !== null ? Math.ceil(state.missionTimer) : null;
        const hackPct = Math.round(clampPct(state.hackProgress <= 1 ? state.hackProgress * 100 : state.hackProgress));
        const key = `${state.missionTitle}|${state.missionObjective}|${distRounded}|${timerSec}|${hackPct}`;
        if (key !== this.lastMissionKey) {
          this.lastMissionKey = key;
          const titleEl = byId('mission-title');
          const objEl = byId('mission-objective');
          const distEl = byId('mission-dist');
          const timerEl = byId('mission-timer');
          const hackWrap = byId('hack-bar-wrap');
          const hackFill = byId('hack-bar-fill');
          const hackPctEl = byId('hack-bar-pct');

          if (titleEl) titleEl.textContent = state.missionTitle;
          if (objEl) objEl.textContent = state.missionObjective;

          if (distEl) {
            distEl.classList.toggle('hidden', distRounded === null);
            if (distRounded !== null) distEl.textContent = `${distRounded}m`;
          }

          if (timerEl) {
            timerEl.classList.toggle('hidden', timerSec === null);
            if (timerSec !== null) {
              timerEl.textContent = formatTimer(timerSec);
              timerEl.classList.toggle('urgent', timerSec <= 20);
            }
          }

          if (hackWrap && hackFill && hackPctEl) {
            const hacking = hackPct > 0;
            hackWrap.classList.toggle('hidden', !hacking);
            if (hacking) {
              hackFill.style.width = `${hackPct}%`;
              hackPctEl.textContent = `${hackPct}%`;
            }
          }
        }
      }
    }

    // 8. Interaction Prompt
    if (state.promptText !== this.lastPrompt) {
      this.lastPrompt = state.promptText;
      const promptEl = byId('interaction-prompt');
      if (promptEl) {
        promptEl.textContent = state.promptText;
        promptEl.classList.toggle('hidden', !state.promptText);
      }
    }

    // 9. Speedometer (in vehicle) vs EMP Tactical Status (on foot)
    const speedoVeh = byId('speedo-vehicle');
    const speedoFoot = byId('speedo-onfoot');
    if (state.inVehicle) {
      speedoVeh?.classList.remove('hidden');
      speedoFoot?.classList.add('hidden');

      const v = state.inVehicle;
      const speedInt = Math.max(0, Math.round(v.speedKmh));
      if (speedInt !== this.lastSpeedInt) {
        this.lastSpeedInt = speedInt;
        const numEl = byId('speedo-num');
        const barEl = byId('speedo-bar-fill');
        if (numEl) numEl.textContent = String(speedInt);
        if (barEl) barEl.style.width = `${clampPct((speedInt / 220) * 100)}%`;
      }

      const vKey = `${v.nameZh}|${v.nameEn}|${v.plate}|${v.isBoat}`;
      if (vKey !== this.lastInVehicleKey) {
        this.lastInVehicleKey = vKey;
        const nameEl = byId('vehicle-name');
        const plateEl = byId('vehicle-plate');
        if (nameEl) nameEl.textContent = this.lang === 'zh' ? v.nameZh : v.nameEn;
        if (plateEl) {
          plateEl.textContent = v.plate;
          plateEl.className = `plate-pill ${inferPlateClass(v.plate, v.isBoat)}`;
        }
        byId('badge-boat')?.classList.toggle('hidden', !v.isBoat);
      }

      byId('badge-drift')?.classList.toggle('hidden', !v.isDrifting);
      const nitroUsing = state.nitro < this.lastNitroVal - 0.15;
      byId('badge-nitro')?.classList.toggle('hidden', !nitroUsing);
    } else {
      speedoVeh?.classList.add('hidden');
      speedoFoot?.classList.remove('hidden');
      this.lastInVehicleKey = '';

      const ready = state.empCooldown <= 0.05;
      const empDot = byId('emp-dot');
      const empLabel = byId('emp-label');
      const empBar = byId('emp-bar-fill');
      if (empDot) empDot.classList.toggle('ready', ready);
      if (empLabel) {
        empLabel.textContent = ready
          ? t(this.lang, 'empReady')
          : `${t(this.lang, 'empCooldown')} (${Math.ceil(state.empCooldown)}s)`;
      }
      if (empBar) {
        const pct = ready ? 100 : clampPct((1 - state.empCooldown / 10) * 100);
        empBar.style.width = `${pct}%`;
      }
    }

    this.lastNitroVal = state.nitro;

    // 10. Sync Jade counter if changed
    if (state.collectedJades.length !== this.collectedJades.length) {
      this.collectedJades = [...state.collectedJades];
      this.updateJadeCounter();
    }
  }

  // ==================== OVERLAYS & NOTIFICATIONS ====================

  public showDialogue(speaker: string, text: string, durationSec = 5.5): void {
    const box = byId('dialogue-box');
    const spEl = byId('dialogue-speaker');
    const txtEl = byId('dialogue-text');
    if (!box || !spEl || !txtEl) return;

    // Lazily inject stylized character portrait container on first dialogue
    let portraitEl = byId('dialogue-portrait');
    if (!portraitEl) {
      box.style.display = 'flex';
      box.style.alignItems = 'center';
      box.style.gap = '14px';
      portraitEl = document.createElement('div');
      portraitEl.id = 'dialogue-portrait';
      portraitEl.style.cssText =
        'width:56px;height:56px;flex:0 0 56px;border-radius:10px;overflow:hidden;border:1px solid rgba(255,184,108,0.45);box-shadow:0 4px 14px rgba(0,0,0,0.45);background:#0c1220;';
      const contentWrap = document.createElement('div');
      contentWrap.style.cssText = 'flex:1;min-width:0;';
      contentWrap.appendChild(spEl);
      contentWrap.appendChild(txtEl);
      box.innerHTML = '';
      box.appendChild(portraitEl);
      box.appendChild(contentWrap);
    }
    portraitEl.innerHTML = getCharacterPortraitSvg(speaker);

    spEl.textContent = speaker;
    txtEl.textContent = text;
    box.classList.remove('hidden');

    if (this.dialogueTimerId !== null) window.clearTimeout(this.dialogueTimerId);
    if (durationSec > 0) {
      this.dialogueTimerId = window.setTimeout(() => {
        box.classList.add('hidden');
      }, durationSec * 1000);
    }
  }

  public hideDialogue(): void {
    byId('dialogue-box')?.classList.add('hidden');
    if (this.dialogueTimerId !== null) {
      window.clearTimeout(this.dialogueTimerId);
      this.dialogueTimerId = null;
    }
  }

  public showCenterBanner(
    title: string,
    subtitle = '',
    tone: BannerTone = 'gold',
    durationSec = 3.2
  ): void {
    const banner = byId('center-banner');
    const titleEl = byId('center-banner-title');
    const subEl = byId('center-banner-sub');
    if (!banner || !titleEl || !subEl) return;

    banner.classList.remove('hidden', 'tone-gold', 'tone-jade', 'tone-danger', 'tone-info');
    banner.classList.add(`tone-${tone}`);
    titleEl.textContent = title;
    subEl.textContent = subtitle;
    subEl.classList.toggle('hidden', !subtitle);

    // Retrigger animation cleanly
    banner.style.animation = 'none';
    void banner.offsetWidth;
    banner.style.animation = '';

    if (this.bannerTimerId !== null) window.clearTimeout(this.bannerTimerId);
    this.bannerTimerId = window.setTimeout(() => {
      banner.classList.add('hidden');
    }, durationSec * 1000);
  }

  public showRadioToast(freq: string, name: string): void {
    const toast = byId('radio-toast');
    const freqEl = byId('radio-freq');
    const nameEl = byId('radio-name');
    if (!toast || !freqEl || !nameEl) return;

    freqEl.textContent = freq;
    nameEl.textContent = name;
    toast.classList.remove('hidden');

    if (this.radioTimerId !== null) window.clearTimeout(this.radioTimerId);
    this.radioTimerId = window.setTimeout(() => {
      toast.classList.add('hidden');
    }, 3200);
  }

  public showAchievementToast(id: AchievementId): void {
    const def = ACHIEVEMENTS[id];
    if (!def) return;

    this.unlockedAchievements.add(id);
    this.renderAchievementsTab();

    const toast = byId('achievement-toast');
    const iconEl = byId('ach-toast-icon');
    const kickerEl = byId('ach-toast-kicker');
    const titleEl = byId('ach-toast-title');
    const descEl = byId('ach-toast-desc');
    if (!toast || !iconEl || !kickerEl || !titleEl || !descEl) return;

    iconEl.textContent = def.icon;
    kickerEl.textContent =
      this.lang === 'zh' ? 'STEAM 成就已解锁' : 'STEAM ACHIEVEMENT UNLOCKED';
    titleEl.textContent = this.lang === 'zh' ? def.titleZh : def.titleEn;
    descEl.textContent = this.lang === 'zh' ? def.descZh : def.descEn;
    toast.classList.remove('hidden');

    if (this.achTimerId !== null) window.clearTimeout(this.achTimerId);
    this.achTimerId = window.setTimeout(() => {
      toast.classList.add('hidden');
    }, 4500);
  }

  public flashDamage(intensity = 0.85): void {
    if (!this.damageVignette) return;
    this.damageVignette.style.opacity = String(Math.max(0.25, Math.min(1, intensity)));
    this.damageVignette.classList.add('active');

    if (this.damageTimerId !== null) window.clearTimeout(this.damageTimerId);
    this.damageTimerId = window.setTimeout(() => {
      if (this.damageVignette) {
        this.damageVignette.classList.remove('active');
        this.damageVignette.style.opacity = '0';
      }
    }, 220);
  }

  // ==================== LOCALIZATION & DYNAMIC TAB RENDERING ====================

  private applyLocalization(): void {
    const l = this.lang;
    const setText = (id: string, value: string): void => {
      const el = byId(id);
      if (el) el.textContent = value;
    };

    // Title screen
    setText('title-tagline', t(l, 'titleTagline'));
    const titleMain = byId('title-main');
    if (titleMain) {
      titleMain.innerHTML =
        l === 'zh'
          ? '杭城风云 <span class="title-roman">VI</span>'
          : 'HANGZHOU VICE <span class="title-roman">VI</span>';
    }
    setText('title-sub', t(l, 'titleSub'));
    setText('label-start-story', t(l, 'btnStart'));
    setText('label-continue', t(l, 'btnContinue'));
    setText('label-free-roam', t(l, 'btnFreeRoam'));
    setText('label-title-controls', t(l, 'btnControls'));
    setText('label-title-settings', t(l, 'btnSettings'));
    setText('title-lang-label', l === 'zh' ? '简体中文 / EN' : 'EN / 简体中文');

    // HUD
    setText('hack-bar-text', t(l, 'hacking'));
    setText('hud-menu-label', l === 'zh' ? '菜单' : 'Menu');
    setText('controls-hint-text', t(l, 'controlsHint'));

    // Pause Header & Tabs
    setText('pause-title', t(l, 'paused'));
    setText('label-resume', t(l, 'resume'));
    setText('tab-btn-map', t(l, 'tabMap'));
    setText('tab-btn-missions', t(l, 'tabMissions'));
    setText('tab-btn-garage', t(l, 'tabGarage'));
    setText('tab-btn-achievements', t(l, 'tabAchievements'));
    setText('tab-btn-settings', t(l, 'tabSettings'));

    // Map Tab
    setText('map-fast-travel-hint', t(l, 'fastTravelHint'));
    setText(
      'map-landmarks-heading',
      l === 'zh' ? '杭州地标快速传送' : 'Hangzhou Fast Travel'
    );
    this.updateJadeCounter();

    // Missions Tab
    setText('missions-heading', l === 'zh' ? '杭城主线剧情' : 'Hangzhou Vice Storyline');

    // Garage Tab
    setText('garage-spawn-heading', t(l, 'spawnCar'));
    setText('garage-paint-heading', t(l, 'paintCar'));
    setText('garage-upgrade-heading', l === 'zh' ? '性能改装升级' : 'Performance Tuning');
    setText('upgrade-nitro-title', t(l, 'upgradeNitro'));
    setText('upgrade-armor-title', t(l, 'upgradeArmor'));

    // Achievements Tab
    setText('ach-heading', l === 'zh' ? 'Steam 成就进度' : 'Steam Achievement Progress');

    // Settings Tab
    setText('settings-weather-label', t(l, 'timeOfDay'));
    setText('settings-lang-label', t(l, 'languageLabel'));
    setText('settings-volume-label', t(l, 'audioVolume'));
    setText('settings-save-label', l === 'zh' ? '存档与 Steam 云同步' : 'Save & Steam Cloud');
    setText('btn-save-now', t(l, 'saveNow'));
    if (!this.resetConfirmArmed) {
      setText('btn-reset-save', t(l, 'resetSave'));
    }
    setText(
      'controls-ref-heading',
      l === 'zh' ? '键盘 & 手柄操作指南' : 'Keyboard & Gamepad Controls'
    );

    // Settings weather preset labels
    document.querySelectorAll<HTMLElement>('[data-preset-label]').forEach((el) => {
      const preset = el.dataset.presetLabel as TimePreset | undefined;
      if (preset && TIME_LABELS[preset]) {
        el.textContent = l === 'zh' ? TIME_LABELS[preset].zh : TIME_LABELS[preset].en;
      }
    });

    // Language segmented buttons
    byId('btn-lang-zh')?.classList.toggle('active', l === 'zh');
    byId('btn-lang-en')?.classList.toggle('active', l === 'en');
  }

  private applyTimePresetUI(): void {
    const label =
      this.lang === 'zh'
        ? TIME_LABELS[this.timePreset].zh
        : TIME_LABELS[this.timePreset].en;

    const hudTime = byId('hud-time');
    if (hudTime) hudTime.textContent = `${WEATHER_ICONS[this.timePreset]} ${label}`;

    const titleWeatherIcon = byId('title-weather-icon');
    const titleWeatherLabel = byId('title-weather-label');
    if (titleWeatherIcon) titleWeatherIcon.textContent = WEATHER_ICONS[this.timePreset];
    if (titleWeatherLabel) titleWeatherLabel.textContent = label;

    if (this.titleBackdrop) {
      this.titleBackdrop.dataset.weather = this.timePreset;
    }

    document
      .querySelectorAll<HTMLButtonElement>('#settings-weather-grid .preset-btn')
      .forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.preset === this.timePreset);
      });
  }

  private updateJadeCounter(): void {
    const el = byId('map-jades-counter');
    if (!el) return;
    el.textContent =
      this.lang === 'zh'
        ? `龙井秘匣 ${this.collectedJades.length}/${COLLECTIBLES.length}`
        : `Jades ${this.collectedJades.length}/${COLLECTIBLES.length}`;
  }

  private updateSteamUI(): void {
    const text = this.steamConnected
      ? `${t(this.lang, 'steamConnected')}${this.steamPlayerName ? ` · ${this.steamPlayerName}` : ''}`
      : t(this.lang, 'steamWebMode');

    const titleSteamText = byId('title-steam-text');
    if (titleSteamText) {
      titleSteamText.textContent = this.steamConnected
        ? `STEAMWORKS · ${this.steamPlayerName || 'ONLINE'}`
        : 'WEB & STEAM EDITION';
    }
    const titleDot = document.querySelector('#title-steam-badge .status-dot');
    titleDot?.classList.toggle('connected', this.steamConnected);

    const achText = byId('ach-steam-status-text');
    if (achText) achText.textContent = text;
    const achDot = document.querySelector('#ach-steam-pill .status-dot');
    achDot?.classList.toggle('connected', this.steamConnected);
  }

  private updateGamepadUI(): void {
    const label = t(this.lang, 'gamepadConnected');
    const titleBadge = byId('title-gamepad-badge');
    const titleText = byId('title-gamepad-text');
    if (titleBadge) titleBadge.hidden = !this.gamepadConnected;
    if (titleText) titleText.textContent = this.gamepadName ? `${label} · ${this.gamepadName}` : label;

    const hudPill = byId('hud-gamepad-pill');
    if (hudPill) {
      hudPill.classList.toggle('hidden', !this.gamepadConnected);
      hudPill.textContent = `🎮 ${label}`;
    }

    const settingsPill = byId('settings-gamepad-pill');
    if (settingsPill) {
      settingsPill.classList.toggle('connected', this.gamepadConnected);
      settingsPill.textContent = this.gamepadConnected
        ? `🎮 ${this.gamepadName || label}`
        : 'Xbox / DualSense / Steam Deck';
    }
  }

  private renderLandmarkList(): void {
    const list = byId('map-landmark-list');
    if (!list) return;
    list.innerHTML = '';

    for (const lm of LANDMARKS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'landmark-item';
      const distInfo = DISTRICTS[lm.district];
      const name = this.lang === 'zh' ? lm.nameZh : lm.nameEn;
      const distName = this.lang === 'zh' ? distInfo.zh : distInfo.en;

      btn.innerHTML = `
        <span class="landmark-icon">${lm.icon}</span>
        <span class="landmark-meta">
          <div class="landmark-name">${name}</div>
          <div class="landmark-dist-label">${distName}</div>
        </span>
        <span class="landmark-go">${this.lang === 'zh' ? '传送' : 'GO'}</span>
      `;
      btn.addEventListener('mouseenter', () => {
        this.minimap.setHoveredLandmark(lm.id);
        if (this.pauseOpen && this.activeTab === 'map' && this.lastFrameState) {
          this.minimap.renderFullMap(this.lastFrameState);
        }
      });
      btn.addEventListener('mouseleave', () => {
        this.minimap.setHoveredLandmark(null);
      });
      btn.addEventListener('click', () => {
        this.closePauseMenu();
        this.callbacks.onFastTravel(lm);
      });
      list.appendChild(btn);
    }
  }

  private renderMissionsTab(): void {
    const list = byId('missions-list');
    const prog = byId('missions-progress-text');
    const total = this.missions.length || 6;
    const doneCount = this.completedMissions.size;

    if (prog) {
      prog.textContent =
        this.lang === 'zh'
          ? `已完成 ${doneCount} / ${total} 章`
          : `${doneCount} / ${total} Chapters Completed`;
    }

    if (!list) return;
    list.innerHTML = '';

    for (const m of this.missions) {
      const isDone = this.completedMissions.has(m.id);
      const isActive = this.activeMissionId === m.id;
      const card = document.createElement('div');
      card.className = `mission-card${isActive ? ' active' : ''}${isDone ? ' completed' : ''}`;

      const badgeClass = isActive ? 'active' : isDone ? 'completed' : 'ready';
      const badgeLabel = isActive
        ? t(this.lang, 'active')
        : isDone
          ? t(this.lang, 'completed')
          : this.lang === 'zh'
            ? '可接取'
            : 'AVAILABLE';
      const title = this.lang === 'zh' ? m.titleZh : m.titleEn;
      const speaker = this.lang === 'zh' ? m.speakerZh : m.speakerEn;
      const brief = this.lang === 'zh' ? m.briefZh : m.briefEn;
      const btnLabel = isDone ? t(this.lang, 'replayMission') : t(this.lang, 'startMission');

      card.innerHTML = `
        <div>
          <div class="mission-card-top">
            <div>
              <div class="mission-chapter">CHAPTER 0${m.chapter} · ${speaker}</div>
              <div class="mission-card-title">${title}</div>
            </div>
            <span class="mission-status-badge ${badgeClass}">${badgeLabel}</span>
          </div>
          <p class="mission-card-brief" style="margin-top: 8px;">${brief}</p>
        </div>
        <div class="mission-card-footer">
          <span class="mission-reward">¥ ${formatCash(m.rewardCash)} · +${m.rewardRep} REP</span>
          <button type="button" class="action-btn ${isActive ? '' : 'primary'}">${btnLabel}</button>
        </div>
      `;

      const startBtn = card.querySelector<HTMLButtonElement>('button');
      startBtn?.addEventListener('click', () => {
        this.closePauseMenu();
        this.callbacks.onStartMission(m.id);
      });

      list.appendChild(card);
    }
  }

  private renderGarageTab(): void {
    // 1. Vehicle Spawner Cards
    const vehicleList = byId('garage-vehicle-list');
    if (vehicleList) {
      vehicleList.innerHTML = '';
      for (const type of VEHICLE_ORDER) {
        const spec = VEHICLE_SPECS[type];
        const card = document.createElement('div');
        card.className = 'vehicle-card';

        const name = this.lang === 'zh' ? spec.nameZh : spec.nameEn;
        const speedPct = clampPct((spec.maxSpeed / 56) * 100);
        const accelPct = clampPct((spec.accel / 30) * 100);
        const handlePct = clampPct((spec.turnSpeed / 3.3) * 100);
        const priceLabel =
          spec.price > 0
            ? `¥ ${formatCash(spec.price)}`
            : this.lang === 'zh'
              ? '车库免费'
              : 'FREE';

        card.innerHTML = `
          <div class="vehicle-card-head">
            <div class="vehicle-card-name">${name}</div>
            <span class="plate-pill ${spec.plateType}">${spec.plate}</span>
          </div>
          <div class="vehicle-stats">
            <div class="stat-row">
              <span>${this.lang === 'zh' ? '极速' : 'SPEED'}</span>
              <div class="bar-track thin"><div class="bar-fill gold" style="width:${speedPct}%"></div></div>
            </div>
            <div class="stat-row">
              <span>${this.lang === 'zh' ? '加速' : 'ACCEL'}</span>
              <div class="bar-track thin"><div class="bar-fill jade" style="width:${accelPct}%"></div></div>
            </div>
            <div class="stat-row">
              <span>${this.lang === 'zh' ? '操控' : 'HANDL'}</span>
              <div class="bar-track thin"><div class="bar-fill emerald" style="width:${handlePct}%"></div></div>
            </div>
          </div>
          <div class="vehicle-card-foot">
            <span class="vehicle-price">${priceLabel}</span>
            <button type="button" class="action-btn primary">${t(this.lang, 'spawnCar')}</button>
          </div>
        `;

        const btn = card.querySelector<HTMLButtonElement>('button');
        btn?.addEventListener('click', () => {
          this.closePauseMenu();
          this.callbacks.onSpawnVehicle(type);
        });
        vehicleList.appendChild(card);
      }
    }

    // 2. Paint Swatches
    const paintList = byId('garage-paint-list');
    if (paintList) {
      paintList.innerHTML = '';
      for (const swatch of PAINT_SWATCHES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `paint-btn${this.ownedPaintColor === swatch.hex ? ' active' : ''}`;
        const label = this.lang === 'zh' ? swatch.nameZh : swatch.nameEn;
        btn.innerHTML = `
          <span class="paint-swatch" style="background:${hexToCss(swatch.hex)}"></span>
          <span>${label}</span>
        `;
        btn.addEventListener('click', () => {
          this.ownedPaintColor = swatch.hex;
          this.callbacks.onPaintVehicle(swatch.hex);
          this.renderGarageTab();
        });
        paintList.appendChild(btn);
      }
    }

    // 3. Nitro & Armor Upgrade Pips
    this.renderUpgradeControl('upgrade-nitro-pips', 'btn-upgrade-nitro', this.nitroUpgrade);
    this.renderUpgradeControl('upgrade-armor-pips', 'btn-upgrade-armor', this.armorUpgrade);
  }

  private renderUpgradeControl(pipsId: string, btnId: string, level: number): void {
    const pips = byId(pipsId);
    if (pips) {
      pips.innerHTML = '';
      for (let i = 0; i < MAX_UPGRADE_LEVEL; i++) {
        const pip = document.createElement('span');
        pip.className = `upgrade-pip${i < level ? ' filled' : ''}`;
        pips.appendChild(pip);
      }
    }

    const btn = byId<HTMLButtonElement>(btnId);
    if (btn) {
      if (level >= MAX_UPGRADE_LEVEL) {
        btn.textContent = 'MAX';
        btn.disabled = true;
      } else {
        const cost = 1500 * (level + 1);
        btn.textContent = `¥ ${formatCash(cost)}`;
        btn.disabled = false;
      }
    }
  }

  private renderAchievementsTab(): void {
    const list = byId('achievements-list');
    const prog = byId('ach-progress-text');
    const unlockedCount = this.unlockedAchievements.size;

    if (prog) {
      prog.textContent =
        this.lang === 'zh'
          ? `${unlockedCount} / ${ACHIEVEMENT_ORDER.length} 已解锁`
          : `${unlockedCount} / ${ACHIEVEMENT_ORDER.length} Unlocked`;
    }

    if (!list) return;
    list.innerHTML = '';

    for (const id of ACHIEVEMENT_ORDER) {
      const def = ACHIEVEMENTS[id];
      const unlocked = this.unlockedAchievements.has(id);
      const card = document.createElement('div');
      card.className = `ach-card${unlocked ? ' unlocked' : ''}`;
      const title = this.lang === 'zh' ? def.titleZh : def.titleEn;
      const desc = this.lang === 'zh' ? def.descZh : def.descEn;
      const stateLabel = unlocked
        ? t(this.lang, 'owned')
        : this.lang === 'zh'
          ? '未解锁'
          : 'LOCKED';

      card.innerHTML = `
        <div class="ach-icon">${def.icon}</div>
        <div class="ach-body">
          <div class="ach-title-row">
            <span class="ach-title">${title}</span>
            <span class="ach-state">${stateLabel}</span>
          </div>
          <p class="ach-desc">${desc}</p>
        </div>
      `;
      list.appendChild(card);
    }
  }

  private renderControlsReference(): void {
    const table = byId('controls-ref-table');
    if (!table) return;

    const rows: { zh: string; en: string; key: string; pad: string }[] = [
      { zh: '移动 / 驾驶转向', en: 'Move / Steer', key: 'W A S D', pad: 'L-Stick / RT · LT' },
      { zh: '旋转视角', en: 'Orbit Camera', key: 'Mouse Drag', pad: 'R-Stick' },
      { zh: '冲刺 / 氮气加速', en: 'Sprint / Nitro Boost', key: 'Shift', pad: 'A / Cross / LB' },
      { zh: '跳跃 / 手刹漂移', en: 'Jump / Handbrake Drift', key: 'Space', pad: 'B / Circle / RB' },
      { zh: '上下车 / 登艇', en: 'Enter / Exit Vehicle', key: 'F', pad: 'Y / Triangle' },
      { zh: '电磁脉冲 EMP', en: 'EMP Pulse', key: 'Q', pad: 'X / Square' },
      { zh: '切换杭州电台', en: 'Switch FM Radio', key: 'R', pad: 'D-Pad Right' },
      { zh: '切换天气与时间', en: 'Cycle Weather / Time', key: 'T', pad: 'D-Pad Up' },
      { zh: '出租车/闪送接单', en: 'Taxi / Delivery Gig', key: 'G', pad: 'D-Pad Left' },
      { zh: '改装厂喷漆消星', en: 'Garage Respray & Repair', key: 'B', pad: 'D-Pad Down' },
      { zh: '地图 / 暂停终端', en: 'Hangzhou Map / Menu', key: 'M / Esc', pad: 'Start / View' },
    ];

    const hAction = this.lang === 'zh' ? '操作' : 'Action';
    const hKey = this.lang === 'zh' ? '键鼠' : 'Keyboard';
    const hPad = this.lang === 'zh' ? '手柄' : 'Gamepad';

    table.innerHTML = `
      <div class="control-row head">
        <span>${hAction}</span>
        <span>${hKey}</span>
        <span>${hPad}</span>
      </div>
      ${rows
        .map(
          (r) => `
        <div class="control-row">
          <span class="control-action">${this.lang === 'zh' ? r.zh : r.en}</span>
          <span class="control-key">${r.key}</span>
          <span class="control-pad">${r.pad}</span>
        </div>
      `
        )
        .join('')}
    `;
  }
}

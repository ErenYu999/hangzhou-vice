import * as THREE from 'three';
import { AmbientAudioEngine } from './audio/AmbientAudio';
import { AudioEngine } from './audio/AudioEngine';
import { CAMERA_MODE_LABELS, CameraRig } from './engine/CameraRig';
import { ParticleSystem } from './engine/ParticleSystem';
import { PostFXPipeline } from './engine/PostFX';
import type { QualityLevel } from './engine/PostFX';
import { SkidMarkManager } from './engine/SkidMarkManager';
import { Player } from './entities/Player';
import { PoliceAndChaosSystem } from './entities/PoliceAndChaos';
import { TrafficAndNPCs } from './entities/TrafficAndNPCs';
import { Vehicle } from './entities/Vehicle';
import { VehicleEffectsController } from './entities/VehicleEffects';
import { CheatCodeDetector, DriftComboTracker } from './gameplay/CheatsAndExtras';
import { DynamicEventManager } from './gameplay/DynamicEvents';
import { MissionManager, STORY_MISSIONS } from './gameplay/Missions';
import { PHOTO_FILTER_LABELS, PhotoModeController } from './gameplay/PhotoMode';
import { SideActivityManager } from './gameplay/SideActivities';
import { DISTRICTS, RADIO_STATIONS, TIME_LABELS, t } from './i18n';
import { DEFAULT_SAVE_DATA, SteamBridge } from './platform/steamBridge';
import type {
  AchievementId,
  LandmarkDef,
  Language,
  SaveData,
  TimePreset,
  VehicleType,
} from './types';
import { HangzhouPhone } from './ui/HangzhouPhone';
import { HUD } from './ui/HUD';
import { MobileControls } from './ui/MobileControls';
import { HangzhouCityDetails } from './world/CityDetails';
import {
  COLLECTIBLES,
  GARAGES,
  VEHICLE_SPECS,
  getDistrictAt,
  isWaterAt,
} from './world/hangzhouData';
import { DiscoveryTracker } from './world/HangzhouLore';
import { HangzhouWorld } from './world/HangzhouWorld';
import { SkyAndWeather } from './world/SkyAndWeather';

const TIME_PRESETS: TimePreset[] = ['sunset', 'night', 'rain', 'dawn'];

export class HangzhouViceGame {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private postFx: PostFXPipeline;
  private cameraRig: CameraRig;

  private sky: SkyAndWeather;
  private world: HangzhouWorld;
  private cityDetails: HangzhouCityDetails;
  private particles: ParticleSystem;
  private skids: SkidMarkManager;
  private vehicleFx: VehicleEffectsController;
  private player: Player;
  private traffic: TrafficAndNPCs;
  private chaos: PoliceAndChaosSystem;
  private missions: MissionManager;
  private sideActivities: SideActivityManager;
  private dynamicEvents: DynamicEventManager;
  private audio: AudioEngine;
  private ambientAudio: AmbientAudioEngine;
  private steam: SteamBridge;
  private hud: HUD;
  private phone: HangzhouPhone;
  private mobile: MobileControls;
  private photoMode: PhotoModeController;
  private discovery: DiscoveryTracker;
  private cheats: CheatCodeDetector;
  private driftCombo: DriftComboTracker;

  private save: SaveData = { ...DEFAULT_SAVE_DATA };
  private hasExistingSave = false;
  private started = false;
  private paused = false;

  // Input state
  private keys = new Set<string>();
  private isMouseDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private lastSteerInput = 0;
  private titleOrbitAngle = 0.45;

  // Loop & telemetry
  private lastTime = performance.now();
  private elapsed = 0;
  private fpsSmooth = 60;
  private autoSaveTimer = 0;
  private lastDistrict = '';
  private lastWantedStars = 0;
  private gamepadWasConnected = false;
  private currentNitroFactor = 0;

  constructor(container: HTMLElement) {
    this.container = container;

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // Enables Photo Mode crisp PNG capture
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.container.appendChild(this.renderer.domElement);

    // Scene, Camera & PostFX HDR Bloom Pipeline
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / window.innerHeight,
      0.3,
      950,
    );
    this.postFx = new PostFXPipeline(this.renderer, this.scene, this.camera);
    this.cameraRig = new CameraRig(this.camera);

    // Core Subsystems
    this.sky = new SkyAndWeather(this.scene);
    this.world = new HangzhouWorld(this.scene);
    this.cityDetails = new HangzhouCityDetails(this.scene);
    this.particles = new ParticleSystem(this.scene);
    this.skids = new SkidMarkManager(this.scene);
    this.vehicleFx = new VehicleEffectsController(this.skids);
    this.player = new Player(this.scene, 1, -124);
    this.traffic = new TrafficAndNPCs(this.scene);
    this.chaos = new PoliceAndChaosSystem(this.scene);
    this.missions = new MissionManager(this.scene);
    this.sideActivities = new SideActivityManager(this.scene);
    this.dynamicEvents = new DynamicEventManager(this.scene);
    this.audio = new AudioEngine();
    this.ambientAudio = new AmbientAudioEngine();
    this.steam = new SteamBridge();
    this.photoMode = new PhotoModeController(this.renderer.domElement);
    this.discovery = new DiscoveryTracker();
    this.cheats = new CheatCodeDetector();
    this.driftCombo = new DriftComboTracker();

    // In-Game GTA6 Smartphone OS ("杭城通")
    this.phone = new HangzhouPhone({
      onSpawnVehicle: (type) => this.spawnPlayerVehicle(type),
      onStartMission: (id) => this.launchMission(id),
      onSelectRadio: (idx) => this.selectRadio(idx),
      onSelectWeather: (preset) => this.setTimePreset(preset, true),
      onBribeClearWanted: () => this.bribeClearWanted(),
      onTogglePhotoMode: () => {
        this.phone.close();
        this.togglePhotoMode();
      },
      onCycleCamera: () => this.cycleCameraMode(),
    });

    // Multi-Touch Mobile Controls (auto-activates on phones & tablets)
    this.mobile = new MobileControls(this.renderer.domElement, {
      onEnterExit: () => {
        this.audio.unlock();
        this.ambientAudio.unlock();
        this.handleEnterExitVehicle();
      },
      onEmp: () => this.handleEmpPulse(),
      onCycleCamera: () => this.cycleCameraMode(),
      onTogglePhone: () => {
        this.audio.playClick();
        this.phone.toggle();
      },
      onCycleWeather: () => this.cycleWeather(),
      onCycleRadio: () => this.cycleRadio(),
      onOpenMap: () => {
        this.phone.close();
        this.paused = true;
        this.hud.openPauseMenu('map');
        this.syncHudMissions();
      },
      onGarageOrTaxi: () => {
        this.handleGarageService();
        this.handleStartTaxiGig();
      },
      onCameraDrag: (dx, dy) => this.cameraRig.onMouseOrbit(dx, dy),
    });

    // Quality Preset Selector (default balanced, cap mobile DPR smoothly)
    const qualitySel = document.getElementById('select-quality') as HTMLSelectElement | null;
    if (qualitySel) {
      this.applyQualityPreset((qualitySel.value as QualityLevel) || 'balanced');
      qualitySel.addEventListener('change', () => {
        this.applyQualityPreset(qualitySel.value as QualityLevel);
      });
    } else {
      this.applyQualityPreset('balanced');
    }

    // HUD & UI Callbacks
    this.hud = new HUD({
      onStartStory: () => this.beginGame(true, false),
      onContinue: () => this.beginGame(false, false),
      onStartFreeRoam: () => this.beginGame(false, true),
      onResume: () => this.resumeGame(),
      onFastTravel: (lm) => this.fastTravelTo(lm),
      onStartMission: (id) => this.launchMission(id),
      onSpawnVehicle: (type) => this.spawnPlayerVehicle(type),
      onPaintVehicle: (hex) => this.paintCurrentVehicle(hex),
      onUpgradeNitro: () => this.upgradeNitro(),
      onUpgradeArmor: () => this.upgradeArmor(),
      onSetTimePreset: (preset) => this.setTimePreset(preset, true),
      onSetLanguage: (lang) => this.setLanguage(lang),
      onSetVolume: (vol) => {
        this.audio.setVolume(vol);
        this.ambientAudio.setVolume(vol);
      },
      onSaveNow: () => this.saveNow(true),
      onResetSave: () => this.resetAllProgress(),
    });

    this.bindEvents();
    void this.bootstrapAsync();

    // Debug/inspection handle
    (window as unknown as Record<string, unknown>).__HZ_GAME__ = this;
  }

  private async bootstrapAsync(): Promise<void> {
    await this.steam.init();
    const rawLocal = localStorage.getItem('hangzhou_vice_save_v1');
    this.hasExistingSave = Boolean(rawLocal);
    this.save = await this.steam.loadSave();
    if (
      this.save.completedMissions.length > 0 ||
      this.save.collectedJades.length > 0 ||
      this.save.cash !== DEFAULT_SAVE_DATA.cash
    ) {
      this.hasExistingSave = true;
    }

    this.sky.setPreset(this.save.timePreset);
    this.audio.setRadioStation(this.save.radioStation);
    this.hud.setLanguage(this.save.language);
    this.phone.setLanguage(this.save.language);
    this.hud.setTimePreset(this.save.timePreset);
    this.hud.setSteamStatus(this.steam.isSteamActive, this.steam.playerName);
    this.hud.setSaveData(this.save, this.hasExistingSave);
    this.hud.setMissions(STORY_MISSIONS, this.save.completedMissions, null);

    for (const id of this.save.collectedJades) {
      this.world.setCollectibleCollected(id);
    }

    this.hud.showTitleScreen(this.hasExistingSave);
    this.lastTime = performance.now();
    requestAnimationFrame(this.loop);
  }

  private applyQualityPreset(quality: QualityLevel): void {
    this.sky.setQuality(quality);
    this.postFx.setQuality(quality);
    if (quality === 'high') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.shadowMap.enabled = true;
    } else if (quality === 'balanced') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      this.renderer.shadowMap.enabled = true;
    } else {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
    }
    this.postFx.setSize(window.innerWidth, window.innerHeight);
  }

  private beginGame(startFirstUnfinishedMission: boolean, freeRoam: boolean): void {
    this.audio.unlock();
    this.ambientAudio.unlock();
    this.audio.playClick();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.started = true;
    this.paused = false;
    this.hud.hideTitleScreen();
    this.hud.closePauseMenu();

    if (!this.player.inVehicle) {
      this.player.teleport(1, -124);
      this.player.yaw = 0;
    }
    this.cameraRig.snapTo(this.player.x, this.player.y, this.player.z, 0);

    const station = RADIO_STATIONS[this.audio.getRadioStation()] ?? RADIO_STATIONS[0];
    this.hud.showRadioToast(
      station.freq,
      this.save.language === 'zh' ? station.zh : station.en,
    );

    if (!freeRoam) {
      const nextMission = startFirstUnfinishedMission
        ? STORY_MISSIONS.find((m) => !this.save.completedMissions.includes(m.id)) ?? STORY_MISSIONS[0]
        : STORY_MISSIONS.find((m) => !this.save.completedMissions.includes(m.id));
      if (nextMission) {
        this.launchMission(nextMission.id);
      } else {
        this.hud.showCenterBanner(
          this.save.language === 'zh' ? '欢迎回到杭城' : 'WELCOME BACK TO HANGZHOU',
          this.save.language === 'zh' ? '全主线已通关 · 自由探索西湖与钱江新城' : 'All chapters cleared · Free Roam active',
          'gold',
          4,
        );
      }
    } else {
      this.missions.cancelMission(this.scene);
      this.hud.showCenterBanner(
        this.save.language === 'zh' ? '杭州自由漫游' : 'HANGZHOU FREE ROAM',
        this.save.language === 'zh'
          ? '按 [F] 驾车/登艇 · [Tab] 杭城通手机 · [V] 切换视角'
          : 'Press [F] Drive/Board · [Tab] Hangzhou Phone · [V] Camera',
        'jade',
        4.2,
      );
    }

    this.syncHudMissions();
  }

  private resumeGame(): void {
    this.audio.unlock();
    this.ambientAudio.unlock();
    this.audio.playClick();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.paused = false;
    this.hud.closePauseMenu();
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.postFx.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      this.keys.add(code);

      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        if (this.started && !this.paused) e.preventDefault();
      }

      if (!this.started) return;

      this.audio.unlock();
      this.ambientAudio.unlock();

      // Photo Mode active shortcuts
      if (this.photoMode.active) {
        if (code === 'KeyP' || code === 'Escape') {
          this.togglePhotoMode();
        } else if (code === 'KeyC') {
          const next = this.photoMode.cycleFilter();
          const label = PHOTO_FILTER_LABELS[next];
          this.hud.showCenterBanner(
            this.save.language === 'zh' ? `滤镜：${label.zh}` : `Filter: ${label.en}`,
            this.save.language === 'zh' ? '按 [Enter] 保存高清截图 · [P] 退出摄影模式' : 'Press [Enter] to Save PNG · [P] Exit Photo Mode',
            'info',
            2.2,
          );
        } else if (code === 'Enter') {
          this.audio.playClick();
          this.photoMode.captureScreenshot(this.renderer, this.scene, this.camera);
          this.hud.showCenterBanner(
            this.save.language === 'zh' ? '📸 杭城大片已保存！' : '📸 SNAPSHOT SAVED!',
            'hangzhou-vice-photo.png',
            'jade',
            2.2,
          );
        }
        return;
      }

      // Smartphone OS ("杭城通") toggle with Tab
      if (code === 'Tab' && !this.paused) {
        this.audio.playClick();
        this.phone.toggle();
        return;
      }

      // Pause / Map toggle
      if (code === 'Escape') {
        if (this.phone.isOpen()) {
          this.phone.close();
          return;
        }
        if (this.hud.isPauseOpen()) {
          this.resumeGame();
        } else {
          this.paused = true;
          this.hud.openPauseMenu('map');
          this.syncHudMissions();
        }
        return;
      }

      if (code === 'KeyM') {
        this.phone.close();
        const opened = this.hud.togglePauseMenu('map');
        this.paused = opened;
        if (opened) this.syncHudMissions();
        return;
      }

      if (this.paused) return;

      // Cheat code detection
      const cheat = this.cheats.feedKey(e.key);
      if (cheat) {
        this.applyCheat(cheat);
      }

      if (code === 'KeyF' || code === 'KeyE') {
        this.handleEnterExitVehicle();
      } else if (code === 'KeyV') {
        this.cycleCameraMode();
      } else if (code === 'KeyQ') {
        this.handleEmpPulse();
      } else if (code === 'KeyR') {
        this.cycleRadio();
      } else if (code === 'KeyT') {
        this.cycleWeather();
      } else if (code === 'KeyH') {
        if (this.player.inVehicle) {
          const isPatrol = this.player.inVehicle.spec.type === 'patrol';
          if (isPatrol) {
            this.player.inVehicle.sirenActive = !this.player.inVehicle.sirenActive;
          }
          this.audio.playHorn(isPatrol);
        }
      } else if (code === 'KeyG') {
        this.handleStartTaxiGig();
      } else if (code === 'KeyB') {
        this.handleGarageService();
      } else if (code === 'KeyP') {
        this.togglePhotoMode();
      } else if (code === 'F1') {
        e.preventDefault();
        this.hud.toggleControlsBar();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.isMouseDragging = false;
    });

    // Mouse orbit on game canvas
    const canvas = this.renderer.domElement;
    canvas.addEventListener('mousedown', (e) => {
      this.audio.unlock();
      this.ambientAudio.unlock();
      if (!this.started || this.paused) return;
      if (e.button === 0 || e.button === 2) {
        this.isMouseDragging = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
    });
    window.addEventListener('mouseup', () => {
      this.isMouseDragging = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.isMouseDragging || !this.started || this.paused) return;
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;

      if (this.photoMode.active) {
        this.photoMode.adjustOrbit(dx * 0.008, dy * 0.006, 0);
      } else {
        this.cameraRig.onMouseOrbit(dx, dy);
      }
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.photoMode.active) {
          e.preventDefault();
          this.photoMode.adjustOrbit(0, 0, e.deltaY * 0.012);
        }
      },
      { passive: false },
    );
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private cycleCameraMode(): void {
    const mode = this.cameraRig.cycleMode();
    const label = CAMERA_MODE_LABELS[mode];
    this.audio.playClick();
    this.hud.showCenterBanner(
      `🎥 ${this.save.language === 'zh' ? label.zh : label.en}`,
      this.save.language === 'zh' ? '按 [V] 循环切换 4 种视角' : 'Press [V] to cycle 4 camera views',
      'info',
      1.8,
    );
  }

  private bribeClearWanted(): boolean {
    if (this.traffic.wantedStars <= 0 || this.save.cash < 1500) return false;
    this.save.cash -= 1500;
    this.traffic.clearWanted();
    this.audio.playMissionComplete();
    this.unlockAchievement('ESCAPE_ARTIST');
    this.hud.setSaveData(this.save, true);
    this.hud.showCenterBanner(
      this.save.language === 'zh' ? '🛡️ 暗网通道已清空通缉记录' : '🛡️ DARKNET WANTED WIPED',
      '-¥1,500',
      'jade',
      3.0,
    );
    return true;
  }

  private togglePhotoMode(): void {
    if (this.photoMode.active) {
      this.photoMode.exit(this.camera);
      this.hud.showCenterBanner(
        this.save.language === 'zh' ? '退出摄影模式' : 'PHOTO MODE OFF',
        '',
        'info',
        1.4,
      );
    } else {
      const fx = this.player.inVehicle ? this.player.inVehicle.x : this.player.x;
      const fy = (this.player.inVehicle ? this.player.inVehicle.y : this.player.y) + 1.5;
      const fz = this.player.inVehicle ? this.player.inVehicle.z : this.player.z;
      this.photoMode.enter(fx, fy, fz, this.cameraRig.yaw);
      this.hud.showCenterBanner(
        this.save.language === 'zh' ? '📷 杭城摄影模式' : '📷 HANGZHOU PHOTO MODE',
        this.save.language === 'zh'
          ? '鼠标拖动环绕 · 滚轮缩放 · [C] 滤镜 · [Enter] 拍照 · [P] 退出'
          : 'Drag Orbit · Scroll Zoom · [C] Filter · [Enter] Capture · [P] Exit',
        'gold',
        4.2,
      );
    }
  }

  private applyCheat(cheat: ReturnType<CheatCodeDetector['feedKey']>): void {
    if (!cheat) return;
    this.audio.playAchievement();
    const title = this.save.language === 'zh' ? cheat.titleZh : cheat.titleEn;
    this.hud.showCenterBanner(`CHEAT · ${cheat.code}`, title, 'gold', 3.5);

    switch (cheat.effect) {
      case 'CASH':
        this.save.cash += 50000;
        this.hud.setSaveData(this.save, true);
        break;
      case 'CLEAR_WANTED':
        this.traffic.clearWanted();
        break;
      case 'MAX_WANTED':
        this.traffic.addWanted(5, 5);
        break;
      case 'SPAWN_GT':
        this.spawnPlayerVehicle('weichi_gt');
        break;
      case 'REPAIR_ALL':
        this.player.health = this.player.maxHealth;
        if (this.player.inVehicle) this.player.inVehicle.repair();
        break;
      case 'WEATHER_RAIN':
        this.setTimePreset('rain', false);
        break;
      case 'WEATHER_NIGHT':
        this.setTimePreset('night', false);
        break;
      case 'WEATHER_SUNSET':
        this.setTimePreset('sunset', false);
        break;
      case 'FULL_NITRO':
        if (this.player.inVehicle) {
          this.player.inVehicle.nitro = this.player.inVehicle.maxNitro;
        }
        break;
    }
  }

  private handleEnterExitVehicle(): void {
    if (this.player.inVehicle) {
      this.player.exitVehicle(this.world);
      this.audio.playClick();
      return;
    }

    const nearest = this.traffic.findNearestEnterableVehicle(this.player.x, this.player.z, 7.5);
    if (!nearest) return;

    if (nearest.spec.type === 'patrol') {
      this.traffic.addWanted(2, 2);
    } else if (Math.abs(nearest.speed) > 2.5) {
      this.traffic.addWanted(1, 1);
    }

    this.applyUpgradesToVehicle(nearest);
    this.player.enterVehicle(nearest);
    this.cameraRig.yaw = nearest.yaw;
    this.audio.playClick();

    this.unlockAchievement('FIRST_WHEELS');
    if (nearest.spec.isBoat) {
      this.unlockAchievement('LAKE_CAPTAIN');
      this.phone.pushReactivePost(
        'boat',
        '西湖湖滨码头惊现电动快艇全速劈浪！三潭印月都被溅起霓虹水花！',
        'Cyber speedboat spotted blasting past Three Pools Mirroring the Moon on West Lake!',
      );
    }
  }

  private handleEmpPulse(): void {
    const evCar = this.dynamicEvents.getEventVehicle();
    const allVehicles = [
      ...this.traffic.vehicles,
      ...this.missions.racerVehicles,
      ...(evCar ? [evCar] : []),
    ];
    const stunned = this.player.triggerEmp(this.particles, allVehicles);
    if (this.player.empCooldown > 6.5) {
      this.audio.playEmp();
      this.cameraRig.triggerShake(0.42, 0.35);
      this.steam.vibrate(0.65, 220);
      if (stunned > 0) {
        if (stunned >= 2) {
          this.cameraRig.triggerSlowMo(1.0, 0.35);
          this.ambientAudio.playSlowMoWhoosh();
        }
        this.hud.showCenterBanner(
          this.save.language === 'zh' ? `⚡ EMP 瘫痪了 ${stunned} 辆载具！` : `⚡ EMP STUNNED ${stunned} VEHICLE(S)!`,
          '',
          'jade',
          2.2,
        );
      }
    }
  }

  private selectRadio(idx: number): void {
    this.audio.setRadioStation(idx);
    this.save.radioStation = idx;
    const st = RADIO_STATIONS[idx] ?? RADIO_STATIONS[0];
    this.hud.showRadioToast(st.freq, this.save.language === 'zh' ? st.zh : st.en);
  }

  private cycleRadio(): void {
    const idx = this.audio.cycleRadio();
    this.save.radioStation = idx;
    const st = RADIO_STATIONS[idx] ?? RADIO_STATIONS[0];
    this.hud.showRadioToast(st.freq, this.save.language === 'zh' ? st.zh : st.en);
  }

  private cycleWeather(): void {
    const cur = TIME_PRESETS.indexOf(this.sky.preset);
    const next = TIME_PRESETS[(cur + 1) % TIME_PRESETS.length];
    this.setTimePreset(next, true);
  }

  private setTimePreset(preset: TimePreset, showBanner: boolean): void {
    this.sky.setPreset(preset);
    this.save.timePreset = preset;
    this.hud.setTimePreset(preset);
    if (showBanner) {
      const label = TIME_LABELS[preset];
      this.hud.showCenterBanner(
        this.save.language === 'zh' ? label.zh : label.en,
        this.save.language === 'zh' ? '杭州天光与天气已切换' : 'Hangzhou Time & Weather Updated',
        'info',
        2.0,
      );
    }
  }

  private setLanguage(lang: Language): void {
    this.save.language = lang;
    this.hud.setLanguage(lang);
    this.phone.setLanguage(lang);
    this.hud.setSaveData(this.save, this.hasExistingSave);
    this.syncHudMissions();
  }

  private handleStartTaxiGig(): void {
    const v = this.player.inVehicle;
    if (!v || (v.spec.type !== 'taxi' && v.spec.type !== 'escooter')) return;
    if (this.missions.activeMission) return;

    this.dynamicEvents.cancel(this.scene);
    const gig = this.missions.startTaxiGig(v.x, v.z);
    this.audio.playClick();
    this.hud.showCenterBanner(
      t(this.save.language, 'taxiStarted'),
      `${this.save.language === 'zh' ? gig.nameZh : gig.nameEn} · ¥${gig.reward.toLocaleString()}`,
      'gold',
      3.5,
    );
  }

  private handleGarageService(): void {
    const v = this.player.inVehicle;
    if (!v || v.spec.isBoat) return;
    const inGarage = GARAGES.some(
      (g) => Math.hypot(v.x - g.x, v.z - g.z) <= g.radius + 4,
    );
    if (!inGarage) return;

    const hadWanted = this.traffic.wantedStars > 0;
    v.repair();
    this.player.health = this.player.maxHealth;
    const palette = [0x1ee3cf, 0xff6b4a, 0xf5b942, 0xd9383a, 0xeef3f9, 0x1d232e];
    const nextColor = palette[Math.floor(Math.random() * palette.length)];
    v.setPaintColor(nextColor);
    this.traffic.clearWanted();
    this.audio.playMissionComplete();
    this.hud.showCenterBanner(
      this.save.language === 'zh' ? '改装喷漆完成' : 'PAY & SPRAY COMPLETE',
      t(this.save.language, 'garageRepaired'),
      'jade',
      3.6,
    );
    if (hadWanted) {
      this.unlockAchievement('ESCAPE_ARTIST');
    }
  }

  private fastTravelTo(lm: LandmarkDef): void {
    this.audio.playClick();
    let tx = lm.x;
    let tz = lm.z;
    if (lm.id === 'hubin_pier') {
      tx = -8;
      tz = -32;
    } else if (lm.id === 'leifeng_pagoda') {
      tx = -128;
      tz = 178;
    } else if (lm.id === 'golden_globe') {
      tx = 262;
      tz = -22;
    } else if (lm.id === 'big_lotus') {
      tx = 452;
      tz = 10;
    }

    if (this.player.inVehicle && !this.player.inVehicle.spec.isBoat) {
      const v = this.player.inVehicle;
      v.x = tx;
      v.z = tz;
      v.vx = 0;
      v.vz = 0;
      v.speed = 0;
      this.player.x = tx;
      this.player.z = tz;
    } else {
      if (this.player.inVehicle) this.player.exitVehicle(this.world);
      this.player.teleport(tx, tz);
    }

    this.cameraRig.snapTo(tx, this.player.y, tz, this.player.yaw);
    this.paused = false;
    this.hud.closePauseMenu();
    this.hud.showCenterBanner(
      `${lm.icon} ${this.save.language === 'zh' ? lm.nameZh : lm.nameEn}`,
      this.save.language === 'zh' ? '已快速传送抵达' : 'Fast Travel Arrived',
      'info',
      2.6,
    );
  }

  private launchMission(missionId: string): void {
    this.dynamicEvents.cancel(this.scene);
    const mission = this.missions.startMission(missionId, this.scene, (type, x, z, yaw) => {
      const color = type === 'weichi_gt' && this.save.ownedPaintColor ? this.save.ownedPaintColor : undefined;
      const v = this.traffic.spawnVehicleNear(type, x, z, yaw, color);
      this.applyUpgradesToVehicle(v);
    });
    if (!mission) return;

    if (this.player.inVehicle) {
      this.player.exitVehicle(this.world);
    }
    this.player.teleport(mission.startPos.x, mission.startPos.z);
    this.cameraRig.snapTo(mission.startPos.x, this.player.y, mission.startPos.z, 0);
    this.traffic.clearWanted();

    this.paused = false;
    this.phone.close();
    this.hud.closePauseMenu();
    this.audio.playClick();

    const lang = this.save.language;
    this.hud.showCenterBanner(
      t(lang, 'missionStarted'),
      lang === 'zh' ? mission.titleZh : mission.titleEn,
      'gold',
      3.5,
    );
    this.hud.showDialogue(
      lang === 'zh' ? mission.speakerZh : mission.speakerEn,
      lang === 'zh' ? mission.briefZh : mission.briefEn,
      7.5,
    );
    this.syncHudMissions();
  }

  private spawnPlayerVehicle(type: VehicleType): void {
    const spec = VEHICLE_SPECS[type];
    if (spec.price > 0 && this.save.cash < spec.price) {
      this.hud.showCenterBanner(
        this.save.language === 'zh' ? '资金不足' : 'INSUFFICIENT FUNDS',
        `¥${spec.price.toLocaleString()}`,
        'danger',
        2.2,
      );
      return;
    }

    let sx = this.player.x + Math.sin(this.player.yaw) * 6;
    let sz = this.player.z + Math.cos(this.player.yaw) * 6;
    let yaw = this.player.yaw;

    if (type === 'speedboat') {
      sx = -30;
      sz = -32;
      yaw = -Math.PI / 2;
    } else if (isWaterAt(sx, sz)) {
      sx = 4;
      sz = -32;
    }

    const color =
      type === 'weichi_gt' && this.save.ownedPaintColor
        ? this.save.ownedPaintColor
        : undefined;
    const v = this.traffic.spawnVehicleNear(type, sx, sz, yaw, color);
    this.applyUpgradesToVehicle(v);
    this.player.enterVehicle(v);
    this.cameraRig.snapTo(v.x, v.y, v.z, v.yaw);

    this.paused = false;
    this.phone.close();
    this.hud.closePauseMenu();
    this.audio.playClick();
    this.unlockAchievement('FIRST_WHEELS');
    if (type === 'speedboat') this.unlockAchievement('LAKE_CAPTAIN');

    this.hud.showCenterBanner(
      this.save.language === 'zh' ? spec.nameZh : spec.nameEn,
      spec.plate,
      'jade',
      2.6,
    );
  }

  private paintCurrentVehicle(hex: number): void {
    this.save.ownedPaintColor = hex;
    if (this.player.inVehicle) {
      this.player.inVehicle.setPaintColor(hex);
    }
    this.audio.playClick();
    this.hud.setSaveData(this.save, true);
    void this.saveNow(false);
  }

  private upgradeNitro(): void {
    if (this.save.nitroUpgrade >= 3) return;
    const cost = 2000 * (this.save.nitroUpgrade + 1);
    if (this.save.cash < cost) return;
    this.save.cash -= cost;
    this.save.nitroUpgrade += 1;
    if (this.player.inVehicle) this.applyUpgradesToVehicle(this.player.inVehicle);
    this.audio.playAchievement();
    this.hud.setSaveData(this.save, true);
    void this.saveNow(false);
  }

  private upgradeArmor(): void {
    if (this.save.armorUpgrade >= 3) return;
    const cost = 2500 * (this.save.armorUpgrade + 1);
    if (this.save.cash < cost) return;
    this.save.cash -= cost;
    this.save.armorUpgrade += 1;
    if (this.player.inVehicle) this.applyUpgradesToVehicle(this.player.inVehicle);
    this.audio.playAchievement();
    this.hud.setSaveData(this.save, true);
    void this.saveNow(false);
  }

  private applyUpgradesToVehicle(v: Vehicle): void {
    v.maxNitro = 100 + this.save.nitroUpgrade * 35;
    v.nitro = Math.min(v.maxNitro, Math.max(v.nitro, 100));
    v.maxHealth = 100 + this.save.armorUpgrade * 40;
    v.health = v.maxHealth;
  }

  private unlockAchievement(id: AchievementId): void {
    if (this.steam.unlockAchievement(id, this.save)) {
      this.audio.playAchievement();
      this.hud.showAchievementToast(id);
      this.hud.setSaveData(this.save, true);
      void this.saveNow(false);
    }
  }

  private async saveNow(showToast: boolean): Promise<void> {
    this.hasExistingSave = true;
    await this.steam.writeSave(this.save);
    if (showToast) {
      this.hud.showCenterBanner(
        t(this.save.language, 'saveNow'),
        t(this.save.language, 'savedToast'),
        'jade',
        2.5,
      );
    }
  }

  private async resetAllProgress(): Promise<void> {
    this.save = await this.steam.resetSave();
    this.hasExistingSave = false;
    this.missions.cancelMission(this.scene);
    this.dynamicEvents.cancel(this.scene);
    this.traffic.clearWanted();
    this.discovery.reset();
    this.skids.clear();
    this.hud.setSaveData(this.save, false);
    this.syncHudMissions();
    this.hud.showCenterBanner(
      this.save.language === 'zh' ? '存档已重置' : 'SAVE RESET',
      '',
      'info',
      2.2,
    );
  }

  private syncHudMissions(): void {
    this.hud.setMissions(
      STORY_MISSIONS,
      this.save.completedMissions,
      this.missions.activeMission?.id ?? null,
    );
  }

  private loop = (now: number): void => {
    requestAnimationFrame(this.loop);

    const rawFrameDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const rawDt = Math.min(0.05, Math.max(0.001, rawFrameDt));
    this.fpsSmooth = this.fpsSmooth * 0.92 + (1 / Math.max(0.001, rawFrameDt)) * 0.08;

    const nightFactor = this.sky.getNightFactor();

    // Keep mobile touch overlay visible only during active gameplay (hidden on title/pause/phone/photo)
    this.mobile.setVisible(
      this.started && !this.paused && !this.photoMode.active && !this.phone.isOpen(),
    );

    // Title screen live orbital vista over West Lake, Golden Globe & Drone Show
    if (!this.started) {
      this.elapsed += rawDt;
      this.titleOrbitAngle += rawDt * 0.09;
      const cx = -35 + Math.cos(this.titleOrbitAngle) * 145;
      const cz = -40 + Math.sin(this.titleOrbitAngle) * 145;
      this.camera.position.set(cx, 54 + Math.sin(this.titleOrbitAngle * 1.3) * 8, cz);
      this.camera.lookAt(70, 12, -25);
      this.sky.update(rawDt, 0, -40);
      this.world.update(rawDt, this.elapsed, nightFactor, this.sky.preset, this.camera.position);
      this.cityDetails.update(rawDt, this.elapsed, nightFactor);
      this.postFx.setAtmosphere(nightFactor, 0, 1);
      this.postFx.render();
      return;
    }

    // Photo mode freezes gameplay physics while allowing free camera orbit
    if (this.photoMode.active) {
      this.photoMode.updateCamera(this.camera);
      this.postFx.setAtmosphere(nightFactor, 0, 1);
      this.postFx.render();
      return;
    }

    // Poll Gamepad
    const pad = this.steam.pollGamepad();
    if (pad.connected !== this.gamepadWasConnected) {
      this.gamepadWasConnected = pad.connected;
      this.hud.setGamepadStatus(pad.connected, pad.name);
    }
    if (pad.pausePressed) {
      const opened = this.hud.togglePauseMenu('map');
      this.paused = opened;
      if (opened) this.syncHudMissions();
    }

    if (this.paused) {
      this.audio.updateEngine(false, 0, 'weichi_gt', false, false);
      this.audio.updateSiren(false);
      this.postFx.render();
      return;
    }

    // Gamepad actions
    if (pad.enterExitPressed) this.handleEnterExitVehicle();
    if (pad.empPressed) this.handleEmpPulse();
    if (pad.radioPressed) this.cycleRadio();
    if (pad.weatherPressed) this.cycleWeather();
    if (Math.abs(pad.lookX) > 0.05 || Math.abs(pad.lookY) > 0.05) {
      this.cameraRig.onGamepadLook(pad.lookX, pad.lookY, rawDt);
    }

    // Apply Rockstar Stunt Slow-Motion time scaling!
    const timeScale = this.cameraRig.getTimeScale(rawDt);
    const dt = rawDt * timeScale;
    this.elapsed += dt;

    this.stepGameplay(dt, rawDt, nightFactor, timeScale, pad);

    // Update 4-Mode Camera Rig with unscaled rawDt so camera stays silky in slow-mo
    const v = this.player.inVehicle;
    this.cameraRig.update(
      rawDt,
      this.elapsed,
      {
        x: v ? v.x : this.player.x,
        y: v ? v.y : this.player.y,
        z: v ? v.z : this.player.z,
        yaw: v ? v.yaw : this.player.yaw,
        speed: v ? v.speed : 0,
        maxSpeed: v ? v.spec.maxSpeed : 10,
        isDriving: Boolean(v),
        isBoat: Boolean(v?.spec.isBoat),
        isDrifting: Boolean(v?.isDrifting),
        driftSign: this.lastSteerInput,
        isNitro: this.currentNitroFactor > 0.2,
        isAirborne: Boolean(v?.isAirborne),
        vehicleHeight: v ? v.spec.height : 1.7,
      },
      this.isMouseDragging,
    );

    this.postFx.setAtmosphere(nightFactor, this.currentNitroFactor, timeScale);
    this.postFx.render();
  };

  private stepGameplay(
    dt: number,
    rawDt: number,
    nightFactor: number,
    timeScale: number,
    pad: ReturnType<SteamBridge['pollGamepad']>,
  ): void {
    const lang = this.save.language;
    const v = this.player.inVehicle;

    // 1. Update Player or Driven Vehicle
    let collisionSpeed = 0;
    let driftedMeters = 0;
    let playerSpeed = 0;
    let isNitroActive = false;

    const mob = this.mobile.state;

    if (v) {
      const kThrottle =
        (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
      const kSteer =
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) -
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0);
      const handbrake = this.keys.has('Space') || pad.jumpOrHandbrake || mob.jumpOrHandbrake;
      const nitro =
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        pad.sprintOrNitro ||
        mob.sprintOrNitro;

      const mobThrottle = mob.throttle - mob.brake;
      const throttle =
        Math.abs(mobThrottle) > 0.05
          ? mobThrottle
          : pad.connected && (pad.throttle > 0.05 || pad.brake > 0.05)
            ? pad.throttle - pad.brake
            : kThrottle;
      const steer =
        Math.abs(mob.steer) > 0.05
          ? mob.steer
          : pad.connected && Math.abs(pad.steer) > 0.05
            ? -pad.steer
            : kSteer;
      this.lastSteerInput = steer;

      const ev = v.update(
        dt,
        this.elapsed,
        {
          throttle: Math.max(0, throttle),
          brake: Math.max(0, -throttle),
          steer,
          handbrake,
          nitro,
        },
        this.world,
        this.particles,
        nightFactor,
        1 + this.save.nitroUpgrade * 0.1,
      );

      collisionSpeed = ev.collisionSpeed;
      driftedMeters = ev.driftedMeters;
      playerSpeed = Math.abs(v.speed);
      isNitroActive = nitro && v.nitro > 1 && throttle > 0.1;

      this.player.update(
        dt,
        { moveX: 0, moveZ: 0, sprint: false, jump: false, cameraYaw: this.cameraRig.yaw },
        this.world,
      );

      // Persistent 3D Tire Skid Marks, Engine Damage Smoke, Drift Sparks & Nitro Afterburner
      this.vehicleFx.update(dt, v, isNitroActive, this.particles);

      // Impact audio, shake & haptics
      if (collisionSpeed > 7) {
        const hitNorm = Math.min(1, collisionSpeed / 28);
        this.audio.playImpact(hitNorm);
        this.cameraRig.triggerShake(0.25 + hitNorm * 0.55, 0.28);
        this.steam.vibrate(hitNorm, 160);
        if (collisionSpeed > 18) this.hud.flashDamage(0.55);
      }

      // Drift tracking, combo payouts & reactive Hangzhou Phone Social Post!
      if (driftedMeters > 0) {
        this.save.totalDriftMeters += driftedMeters;
        if (this.save.totalDriftMeters >= 300) {
          this.unlockAchievement('WEST_LAKE_DRIFT');
        }
      }
      const banked = this.driftCombo.update(dt, driftedMeters, v.getSpeedKmh(), collisionSpeed > 15);
      if (banked.bankedCash > 0) {
        this.save.cash += banked.bankedCash;
        this.save.reputation += Math.round(banked.bankedCash / 20);
        this.hud.showCenterBanner(
          lang === 'zh' ? `💨 漂移连击 +¥${banked.bankedCash}` : `💨 DRIFT COMBO +¥${banked.bankedCash}`,
          `${banked.bankedScore} PTS`,
          'jade',
          2.2,
        );
        if (banked.bankedCash >= 500) {
          const d = DISTRICTS[getDistrictAt(v.x, v.z)];
          this.phone.pushReactivePost(
            'drift',
            `刚刚有人驾驶 ${v.spec.nameZh} 在${d.zh}拉出 ${banked.bankedScore} 分神级漂移胎痕！`,
            `Insane ${banked.bankedScore}-pt drift marks just laid down in ${d.en} by a ${v.spec.nameEn}!`,
          );
        }
      }

      // Stunt jump landing + Cinematic Slow-Motion Bullet-Time!
      if (ev.landedStuntId && ev.landedAirDistance >= 18) {
        const bonus = Math.round(800 + ev.landedAirDistance * 25);
        this.save.cash += bonus;
        this.save.reputation += 80;
        if (!this.save.completedStunts.includes(ev.landedStuntId)) {
          this.save.completedStunts.push(ev.landedStuntId);
        }
        this.audio.playStunt();
        this.ambientAudio.playSlowMoWhoosh();
        this.cameraRig.triggerSlowMo(1.25, 0.30);
        this.cameraRig.triggerShake(0.45, 0.32);
        this.steam.vibrate(0.85, 260);
        this.unlockAchievement('STUNT_ACE');
        this.hud.showCenterBanner(
          t(lang, 'stuntSuccess'),
          `${Math.round(ev.landedAirDistance)}m · +¥${bonus.toLocaleString()}`,
          'gold',
          3.2,
        );
        this.phone.pushReactivePost(
          'stunt',
          `【目击】一台 ${v.spec.plate} 刚在杭州飞车腾空 ${Math.round(ev.landedAirDistance)} 米稳稳落地！`,
          `Witnessed ${v.spec.plate} flying ${Math.round(ev.landedAirDistance)}m through the Hangzhou skyline!`,
        );
      }

      this.audio.updateEngine(
        true,
        Math.min(1, Math.abs(v.speed) / v.spec.maxSpeed),
        v.spec.type,
        v.isDrifting,
        isNitroActive,
      );
    } else {
      const kMoveZ =
        (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
      const kMoveX =
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
      const moveX =
        Math.abs(mob.moveX) > 0.05
          ? mob.moveX
          : pad.connected && Math.abs(pad.moveX) > 0.05
            ? pad.moveX
            : kMoveX;
      const moveZ =
        Math.abs(mob.moveZ) > 0.05
          ? mob.moveZ
          : pad.connected && Math.abs(pad.moveZ) > 0.05
            ? -pad.moveZ
            : kMoveZ;
      const sprint =
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        pad.sprintOrNitro ||
        mob.sprintOrNitro;
      const jump = this.keys.has('Space') || pad.jumpOrHandbrake || mob.jumpOrHandbrake;

      this.player.update(
        dt,
        { moveX, moveZ, sprint, jump, cameraYaw: this.cameraRig.yaw },
        this.world,
      );
      this.vehicleFx.update(dt, null, false, this.particles);
      this.audio.updateEngine(false, 0, 'weichi_gt', false, false);
    }

    this.currentNitroFactor += ((isNitroActive ? 1 : 0) - this.currentNitroFactor) * Math.min(1, rawDt * 8);

    // 2. Update World, GLSL Water, City Details (Traffic Lights + Drone Show), Particles, Skids & Speed Traps
    this.sky.update(dt, this.player.x, this.player.z);
    this.world.update(dt, this.elapsed, nightFactor, this.sky.preset, this.camera.position);
    this.cityDetails.update(dt, this.elapsed, nightFactor);
    this.particles.update(dt);
    this.skids.update(dt);
    this.audio.updateRain(this.sky.preset === 'rain');

    const speedTrapHit = this.sideActivities.update(
      dt,
      this.elapsed,
      this.player.x,
      this.player.z,
      v ? v.getSpeedKmh() : 0,
      Boolean(v?.spec.isBoat),
      nightFactor,
    );
    if (speedTrapHit) {
      this.audio.playSpeedTrap(speedTrapHit.passedTarget);
      if (speedTrapHit.rewardCash > 0) {
        this.save.cash += speedTrapHit.rewardCash;
        this.save.reputation += 60;
        this.hud.setSaveData(this.save, true);
      }
      const trapName = lang === 'zh' ? speedTrapHit.trap.nameZh : speedTrapHit.trap.nameEn;
      this.hud.showCenterBanner(
        speedTrapHit.passedTarget
          ? `📸 ${trapName} · ${Math.round(speedTrapHit.speedKmh)} KM/H`
          : `📸 ${trapName} · ${Math.round(speedTrapHit.speedKmh)} / ${speedTrapHit.trap.targetKmh} KM/H`,
        speedTrapHit.passedTarget
          ? `${speedTrapHit.isNewRecord ? (lang === 'zh' ? '新纪录！' : 'NEW RECORD! ') : ''}+¥${speedTrapHit.rewardCash.toLocaleString()}`
          : lang === 'zh'
            ? '加速冲过目标时速即可赢得奖金！'
            : 'Exceed target speed to earn bonus cash!',
        speedTrapHit.passedTarget ? 'gold' : 'info',
        3.2,
      );
      if (speedTrapHit.passedTarget) {
        this.phone.pushReactivePost(
          'speedtrap',
          `${speedTrapHit.trap.nameZh}拍到 ${Math.round(speedTrapHit.speedKmh)} KM/H 极速幻影，摄像头差点过载！`,
          `Speed camera at ${speedTrapHit.trap.nameEn} clocked a blistering ${Math.round(speedTrapHit.speedKmh)} KM/H!`,
        );
      }
    }

    // 3. Traffic, Patrol Wanted AI & Police Chopper / Roadblocks / Destructible Props
    const wantedRes = this.traffic.update(
      dt,
      this.elapsed,
      this.player.x,
      this.player.z,
      playerSpeed,
      v,
      this.world,
      this.particles,
      nightFactor,
    );

    if (wantedRes.wantedStars > this.lastWantedStars) {
      this.ambientAudio.playPoliceDispatch(wantedRes.wantedStars);
      if (wantedRes.wantedStars >= 3 && this.lastWantedStars < 3) {
        this.hud.showDialogue(
          lang === 'zh' ? '杭城铁骑指挥中心' : 'Hangzhou Patrol Dispatch',
          lang === 'zh'
            ? '所有单位注意！目标通缉升至 3 星，警航直升机与地面路障已全面出动！'
            : 'All units! Suspect escalated to 3 Stars — Police Chopper and roadblocks deployed!',
          5.0,
        );
        this.phone.pushReactivePost(
          'wanted',
          `【紧急播报】杭城上空警航直升机探照灯全开，街头爆发 ${wantedRes.wantedStars} 星追击战！`,
          `BREAKING: Police helicopter searchlight sweeping Hangzhou skyline in a ${wantedRes.wantedStars}-Star pursuit!`,
        );
      }
    }
    this.lastWantedStars = wantedRes.wantedStars;

    const chaosRes = this.chaos.update(
      dt,
      this.elapsed,
      this.player.x,
      this.player.y,
      this.player.z,
      v ? v.vx : 0,
      v ? v.vz : 0,
      wantedRes.wantedStars,
      nightFactor,
      this.particles,
    );
    if (chaosRes.propsSmashed > 0) {
      this.audio.playImpact(0.32);
      this.cameraRig.triggerShake(0.18, 0.14);
    }

    const districtId = getDistrictAt(this.player.x, this.player.z);
    this.ambientAudio.update(
      rawDt,
      districtId,
      chaosRes.chopperActive,
      chaosRes.chopperDistance,
      timeScale,
      isNitroActive,
      wantedRes.wantedStars,
    );

    const anySiren =
      wantedRes.wantedStars > 0 || Boolean(v && v.spec.type === 'patrol' && v.sirenActive);
    this.audio.updateSiren(anySiren);

    if (wantedRes.wantedCleared) {
      this.unlockAchievement('ESCAPE_ARTIST');
      this.hud.showCenterBanner(
        lang === 'zh' ? '通缉解除' : 'WANTED CLEARED',
        t(lang, 'wantedCleared'),
        'jade',
        3.4,
      );
    }

    if (wantedRes.playerDamaged > 0) {
      this.player.health = Math.max(0, this.player.health - wantedRes.playerDamaged);
      this.hud.flashDamage(0.75);
      this.cameraRig.triggerShake(0.4, 0.25);
      this.audio.playImpact(0.7);
    }

    if (wantedRes.busted || this.player.health <= 0) {
      const penalty = Math.min(this.save.cash, 500);
      this.save.cash -= penalty;
      this.player.health = this.player.maxHealth;
      if (this.player.inVehicle) this.player.exitVehicle(this.world);
      this.player.teleport(82, 232);
      this.cameraRig.snapTo(82, this.player.y, 232, 0);
      this.traffic.clearWanted();
      this.hud.showCenterBanner(
        wantedRes.busted
          ? lang === 'zh'
            ? '被杭城铁骑拦截！'
            : 'BUSTED!'
          : lang === 'zh'
            ? '送往浙大一院急救'
            : 'WASTED!',
        lang === 'zh'
          ? `已在河坊街安全屋重整旗鼓 (-¥${penalty})`
          : `Recovered at Hefang Safehouse (-¥${penalty})`,
        'danger',
        4.0,
      );
    }

    // 4. Collectibles & Cultural Discovery Codex
    for (const c of COLLECTIBLES) {
      if (this.save.collectedJades.includes(c.id)) continue;
      if (Math.hypot(this.player.x - c.x, this.player.z - c.z) < 4.5) {
        this.save.collectedJades.push(c.id);
        this.save.cash += 1500;
        this.save.reputation += 100;
        this.world.setCollectibleCollected(c.id);
        this.particles.emitCollectBurst(c.x, c.y, c.z, 0x1ee3cf);
        this.audio.playCollect();
        this.hud.showCenterBanner(
          `${t(lang, 'jadeFound')} (${this.save.collectedJades.length}/${COLLECTIBLES.length})`,
          `${lang === 'zh' ? c.nameZh : c.nameEn} · +¥1,500`,
          'jade',
          3.4,
        );
        if (this.save.collectedJades.length >= 4) {
          this.unlockAchievement('JADE_HUNTER');
        }
        this.hud.setSaveData(this.save, true);
        void this.saveNow(false);
      }
    }

    const discovered = this.discovery.update(this.player.x, this.player.z);
    if (discovered) {
      this.save.cash += discovered.bonusCash;
      this.save.reputation += 50;
      this.audio.playCollect();
      this.hud.showDialogue(
        lang === 'zh' ? discovered.lore.titleZh : discovered.lore.titleEn,
        lang === 'zh'
          ? `${discovered.lore.factZh}（${discovered.lore.slangZh}）`
          : `${discovered.lore.factEn} (${discovered.lore.slangEn})`,
        6.5,
      );
    }

    // 5. Story Missions, Taxi Gigs & Dynamic Random Street Events
    const mRes = this.missions.update(dt, this.elapsed, {
      playerX: this.player.x,
      playerZ: this.player.z,
      inVehicle: v,
      wantedStars: wantedRes.wantedStars,
      world: this.world,
      particles: this.particles,
      nightFactor,
      scene: this.scene,
    });

    if (mRes.triggerWanted && mRes.triggerWanted > 0) {
      this.traffic.addWanted(mRes.triggerWanted, mRes.triggerWanted);
    }
    if (mRes.checkpointAdvanced) {
      this.audio.playCollect();
    }
    if (mRes.completedMission) {
      const cm = mRes.completedMission;
      this.save.cash += cm.rewardCash;
      this.save.reputation += cm.rewardRep;
      if (!this.save.completedMissions.includes(cm.id)) {
        this.save.completedMissions.push(cm.id);
      }
      this.traffic.clearWanted();
      this.audio.playMissionComplete();
      this.hud.showCenterBanner(
        t(lang, 'missionComplete'),
        `${lang === 'zh' ? cm.titleZh : cm.titleEn} · +¥${cm.rewardCash.toLocaleString()}`,
        'gold',
        4.5,
      );
      this.hud.showDialogue(
        lang === 'zh' ? cm.speakerZh : cm.speakerEn,
        lang === 'zh' ? cm.completeZh : cm.completeEn,
        6.5,
      );
      this.phone.pushReactivePost(
        'mission',
        `杭城地下圈热议：「${cm.titleZh}」行动圆满收官，幕后车手名声大噪！`,
        `Hangzhou underground buzzing after "${cm.titleEn}" was pulled off cleanly!`,
      );
      if (cm.achievementOnComplete) {
        this.unlockAchievement(cm.achievementOnComplete);
      }
      this.syncHudMissions();
      this.hud.setSaveData(this.save, true);
      void this.saveNow(false);
    }
    if (mRes.failedMission) {
      this.hud.showCenterBanner(
        t(lang, 'missionFailed'),
        lang === 'zh' ? mRes.failedMission.titleZh : mRes.failedMission.titleEn,
        'danger',
        4.0,
      );
      this.syncHudMissions();
    }
    if (mRes.taxiCompletedReward) {
      this.save.cash += mRes.taxiCompletedReward;
      this.save.taxiFaresDone += 1;
      this.audio.playMissionComplete();
      this.unlockAchievement('TAXI_HUSTLER');
      this.hud.showCenterBanner(
        t(lang, 'taxiDone'),
        `+¥${mRes.taxiCompletedReward.toLocaleString()}`,
        'gold',
        3.2,
      );
      this.hud.setSaveData(this.save, true);
    }

    // Dynamic Free-Roam Street Events (only when not in story mission or taxi gig)
    const dynOut = this.dynamicEvents.update(dt, this.elapsed, {
      canSpawn: !this.missions.activeMission && !this.missions.taxiTarget,
      playerX: this.player.x,
      playerZ: this.player.z,
      playerVehicle: v,
      world: this.world,
      particles: this.particles,
      nightFactor,
      scene: this.scene,
    });
    if (dynOut.started) {
      this.audio.playCollect();
      this.hud.showCenterBanner(
        `⚡ ${lang === 'zh' ? dynOut.started.titleZh : dynOut.started.titleEn}`,
        lang === 'zh' ? dynOut.started.descZh : dynOut.started.descEn,
        'info',
        3.8,
      );
    }
    if (dynOut.completed) {
      this.save.cash += dynOut.completed.rewardCash;
      this.save.reputation += dynOut.completed.rewardRep;
      this.audio.playMissionComplete();
      this.hud.showCenterBanner(
        `🏆 ${lang === 'zh' ? dynOut.completed.titleZh : dynOut.completed.titleEn}`,
        `+¥${dynOut.completed.rewardCash.toLocaleString()}`,
        'gold',
        3.8,
      );
      this.hud.setSaveData(this.save, true);
    }
    if (dynOut.failed) {
      this.hud.showCenterBanner(
        lang === 'zh' ? dynOut.failed.titleZh : dynOut.failed.titleEn,
        lang === 'zh' ? '突发事件已结束' : 'Street event ended',
        'danger',
        2.8,
      );
    }

    // 6. Phone status, Steam Rich Presence & Auto-Save
    const dInfo = DISTRICTS[districtId];
    const distLabel = lang === 'zh' ? dInfo.zh : dInfo.en;
    this.phone.updateStatus(
      this.save.cash,
      wantedRes.wantedStars,
      distLabel,
      this.audio.getRadioStation(),
      this.sky.preset,
    );

    if (districtId !== this.lastDistrict) {
      this.lastDistrict = districtId;
      const vLabel = v
        ? lang === 'zh'
          ? v.spec.nameZh
          : v.spec.nameEn
        : lang === 'zh'
          ? '步行探索'
          : 'On Foot';
      this.steam.setRichPresence(
        `${vLabel} · ${distLabel}${wantedRes.wantedStars > 0 ? ` ★${wantedRes.wantedStars}` : ''}`,
      );
    }

    this.autoSaveTimer += rawDt;
    if (this.autoSaveTimer > 30) {
      this.autoSaveTimer = 0;
      void this.saveNow(false);
    }

    // 7. Contextual prompt & HUD Frame Update
    let promptText = '';
    let nearEnterable = false;
    let hasMobileExtra = false;
    let mobileExtraLabel = '';
    if (!v) {
      const nearV = this.traffic.findNearestEnterableVehicle(this.player.x, this.player.z, 7.5);
      if (nearV) {
        nearEnterable = true;
        const vName = lang === 'zh' ? nearV.spec.nameZh : nearV.spec.nameEn;
        promptText = nearV.spec.isBoat
          ? `${t(lang, 'pressFBoard')} ${vName}`
          : `${t(lang, 'pressFEnter')} ${vName}`;
      }
    } else {
      const nearGarage =
        !v.spec.isBoat &&
        GARAGES.some((g) => Math.hypot(v.x - g.x, v.z - g.z) <= g.radius + 4);
      if (nearGarage) {
        promptText = t(lang, 'pressGarage');
        hasMobileExtra = true;
        mobileExtraLabel = lang === 'zh' ? '🔧 喷漆消星' : '🔧 Respray';
      } else if (
        (v.spec.type === 'taxi' || v.spec.type === 'escooter') &&
        !this.missions.activeMission &&
        !this.missions.taxiTarget
      ) {
        promptText = t(lang, 'pressGTaxi');
        hasMobileExtra = true;
        mobileExtraLabel = lang === 'zh' ? '🚕 立即接单' : '🚕 Start Gig';
      }
    }
    this.mobile.setContext(Boolean(v), nearEnterable, hasMobileExtra, mobileExtraLabel);

    const dynStatus = this.dynamicEvents.getStatus();
    const activeTarget = this.missions.getActiveTarget();
    const effectiveTarget = activeTarget
      ? { x: activeTarget.x, z: activeTarget.z, color: activeTarget.color }
      : dynStatus.active
        ? { x: dynStatus.targetX, z: dynStatus.targetZ, color: '#38bdf8' }
        : null;

    const missionDist = effectiveTarget
      ? Math.hypot(effectiveTarget.x - this.player.x, effectiveTarget.z - this.player.z)
      : null;

    const chopperPos = this.chaos.getChopperPosition();
    const dynVeh = this.dynamicEvents.getEventVehicle();
    const actors = [
      ...this.traffic.getMinimapActors(),
      ...this.missions.racerVehicles.map((rv) => ({
        x: rv.x,
        z: rv.z,
        yaw: rv.yaw,
        type: 'racer' as const,
      })),
      ...(chopperPos ? [{ x: chopperPos.x, z: chopperPos.z, yaw: chopperPos.yaw, type: 'patrol' as const }] : []),
      ...(dynVeh ? [{ x: dynVeh.x, z: dynVeh.z, yaw: dynVeh.yaw, type: 'racer' as const }] : []),
    ];

    this.hud.update({
      x: this.player.x,
      z: this.player.z,
      yaw: this.player.yaw,
      cameraYaw: this.cameraRig.yaw,
      health: this.player.health,
      stamina: this.player.stamina,
      nitro: v ? (v.nitro / v.maxNitro) * 100 : 0,
      empCooldown: this.player.empCooldown,
      cash: this.save.cash,
      reputation: this.save.reputation,
      wantedStars: wantedRes.wantedStars,
      escapeProgress: wantedRes.wantedStars > 0 ? Math.max(0, Math.min(1, 1 - this.traffic.escapeTimer / 14)) : 0,
      inVehicle: v
        ? {
            nameZh: v.spec.nameZh,
            nameEn: v.spec.nameEn,
            plate: v.spec.plate,
            speedKmh: v.getSpeedKmh(),
            isDrifting: v.isDrifting,
            isBoat: Boolean(v.spec.isBoat),
            health: (v.health / v.maxHealth) * 100,
          }
        : null,
      promptText,
      missionTitle: this.missions.activeMission
        ? lang === 'zh'
          ? this.missions.activeMission.titleZh
          : this.missions.activeMission.titleEn
        : this.missions.taxiTarget
          ? lang === 'zh'
            ? '浙A 闪送订单'
            : 'EXPRESS FARE'
          : dynStatus.active
            ? lang === 'zh'
              ? dynStatus.titleZh
              : dynStatus.titleEn
            : '',
      missionObjective: activeTarget
        ? lang === 'zh'
          ? activeTarget.labelZh
          : activeTarget.labelEn
        : dynStatus.active
          ? lang === 'zh'
            ? '追踪蓝色光柱完成突发街头事件'
            : 'Track the blue beacon to complete the street event'
          : '',
      missionDist,
      missionTimer:
        this.missions.activeMission?.timeLimit && this.missions.timeRemaining > 0
          ? this.missions.timeRemaining
          : dynStatus.active && dynStatus.timeRemaining > 0
            ? dynStatus.timeRemaining
            : null,
      hackProgress: this.missions.hackProgress,
      target: effectiveTarget,
      actors,
      fps: this.fpsSmooth,
      collectedJades: this.save.collectedJades,
    });
  }
}

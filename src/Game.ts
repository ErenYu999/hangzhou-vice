import * as THREE from 'three';
import { AudioEngine } from './audio/AudioEngine';
import { ParticleSystem } from './engine/ParticleSystem';
import { Player } from './entities/Player';
import { TrafficAndNPCs } from './entities/TrafficAndNPCs';
import { Vehicle } from './entities/Vehicle';
import { CheatCodeDetector, DriftComboTracker } from './gameplay/CheatsAndExtras';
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
import { HUD } from './ui/HUD';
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

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export class HangzhouViceGame {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private sky: SkyAndWeather;
  private world: HangzhouWorld;
  private particles: ParticleSystem;
  private player: Player;
  private traffic: TrafficAndNPCs;
  private missions: MissionManager;
  private sideActivities: SideActivityManager;
  private audio: AudioEngine;
  private steam: SteamBridge;
  private hud: HUD;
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
  private manualCameraTimer = 0;

  // Camera rig
  private cameraYaw = 0.25;
  private cameraPitch = 0.24;
  private cameraPos = new THREE.Vector3(-4, 14, -150);
  private cameraLook = new THREE.Vector3(-4, 2, -135);
  private titleOrbitAngle = 0.45;

  // Loop & telemetry
  private lastTime = performance.now();
  private elapsed = 0;
  private fpsSmooth = 60;
  private autoSaveTimer = 0;
  private lastDistrict = '';
  private gamepadWasConnected = false;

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

    // Scene & Camera
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / window.innerHeight,
      0.3,
      950,
    );

    // Core Subsystems
    this.sky = new SkyAndWeather(this.scene);
    this.world = new HangzhouWorld(this.scene);
    this.particles = new ParticleSystem(this.scene);
    this.player = new Player(this.scene, 1, -124);
    this.traffic = new TrafficAndNPCs(this.scene);
    this.missions = new MissionManager(this.scene);
    this.sideActivities = new SideActivityManager(this.scene);
    this.audio = new AudioEngine();
    this.steam = new SteamBridge();
    this.photoMode = new PhotoModeController(this.renderer.domElement);
    this.discovery = new DiscoveryTracker();
    this.cheats = new CheatCodeDetector();
    this.driftCombo = new DriftComboTracker();

    const qualitySel = document.getElementById('select-quality') as HTMLSelectElement | null;
    if (qualitySel) {
      this.applyQualityPreset((qualitySel.value as 'high' | 'balanced' | 'fast') || 'balanced');
      qualitySel.addEventListener('change', () => {
        const val = qualitySel.value as 'high' | 'balanced' | 'fast';
        this.applyQualityPreset(val);
      });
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
      onSetVolume: (vol) => this.audio.setVolume(vol),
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

    // Apply saved preferences
    this.sky.setPreset(this.save.timePreset);
    this.audio.setRadioStation(this.save.radioStation);
    this.hud.setLanguage(this.save.language);
    this.hud.setTimePreset(this.save.timePreset);
    this.hud.setSteamStatus(this.steam.isSteamActive, this.steam.playerName);
    this.hud.setSaveData(this.save, this.hasExistingSave);
    this.hud.setMissions(STORY_MISSIONS, this.save.completedMissions, null);

    // Hide already-collected Longjing Jades
    for (const id of this.save.collectedJades) {
      this.world.setCollectibleCollected(id);
    }

    this.hud.showTitleScreen(this.hasExistingSave);
    this.lastTime = performance.now();
    requestAnimationFrame(this.loop);
  }

  private applyQualityPreset(quality: 'high' | 'balanced' | 'fast'): void {
    this.sky.setQuality(quality);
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
  }

  private beginGame(startFirstUnfinishedMission: boolean, freeRoam: boolean): void {
    this.audio.unlock();
    this.audio.playClick();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.started = true;
    this.paused = false;
    this.hud.hideTitleScreen();
    this.hud.closePauseMenu();

    // Start player beside the Weichi GT-X near Broken Bridge / Hubin
    if (!this.player.inVehicle) {
      this.player.teleport(1, -124);
      this.player.yaw = 0;
    }
    this.cameraYaw = 0;
    this.cameraPitch = 0.24;

    // Show radio toast for active station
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
          ? '按 [F] 驾车/登艇 · 按 [M] 打开全景地图传送'
          : 'Press [F] to Drive/Board · Press [M] for Fast Travel Map',
        'jade',
        4.2,
      );
    }

    this.syncHudMissions();
  }

  private resumeGame(): void {
    this.audio.unlock();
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
    });

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      this.keys.add(code);

      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        if (this.started && !this.paused) e.preventDefault();
      }

      if (!this.started) return;

      // Unlock Web Audio on first keypress
      this.audio.unlock();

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

      // Pause / Map toggle
      if (code === 'Escape') {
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
        const opened = this.hud.togglePauseMenu('map');
        this.paused = opened;
        if (opened) this.syncHudMissions();
        return;
      }

      if (this.paused) return;

      // Cheat code detection during live gameplay
      const cheat = this.cheats.feedKey(e.key);
      if (cheat) {
        this.applyCheat(cheat);
      }

      if (code === 'KeyF' || code === 'KeyE') {
        this.handleEnterExitVehicle();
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
        this.cameraYaw -= dx * 0.0065;
        this.cameraPitch = Math.max(0.06, Math.min(0.85, this.cameraPitch + dy * 0.0045));
        this.manualCameraTimer = 2.6;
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
      this.photoMode.enter(fx, fy, fz, this.cameraYaw);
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

    // Hijacking a moving traffic car or a patrol car triggers Wanted heat!
    if (nearest.spec.type === 'patrol') {
      this.traffic.addWanted(2, 2);
    } else if (Math.abs(nearest.speed) > 2.5) {
      this.traffic.addWanted(1, 1);
    }

    this.applyUpgradesToVehicle(nearest);
    this.player.enterVehicle(nearest);
    this.cameraYaw = nearest.yaw;
    this.audio.playClick();

    this.unlockAchievement('FIRST_WHEELS');
    if (nearest.spec.isBoat) {
      this.unlockAchievement('LAKE_CAPTAIN');
    }
  }

  private handleEmpPulse(): void {
    const allVehicles = [...this.traffic.vehicles, ...this.missions.racerVehicles];
    const stunned = this.player.triggerEmp(this.particles, allVehicles);
    if (this.player.empCooldown > 6.5) {
      this.audio.playEmp();
      this.steam.vibrate(0.65, 220);
      if (stunned > 0) {
        this.hud.showCenterBanner(
          this.save.language === 'zh' ? `⚡ EMP 瘫痪了 ${stunned} 辆载具！` : `⚡ EMP STUNNED ${stunned} VEHICLE(S)!`,
          '',
          'jade',
          2.2,
        );
      }
    }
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
    this.hud.setSaveData(this.save, this.hasExistingSave);
    this.syncHudMissions();
  }

  private handleStartTaxiGig(): void {
    const v = this.player.inVehicle;
    if (!v || (v.spec.type !== 'taxi' && v.spec.type !== 'escooter')) return;
    if (this.missions.activeMission) return;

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
    const mission = this.missions.startMission(missionId, this.scene, (type, x, z, yaw) => {
      const color = type === 'weichi_gt' && this.save.ownedPaintColor ? this.save.ownedPaintColor : undefined;
      const v = this.traffic.spawnVehicleNear(type, x, z, yaw, color);
      this.applyUpgradesToVehicle(v);
    });
    if (!mission) return;

    // Teleport player cleanly to mission start if far away
    if (this.player.inVehicle) {
      this.player.exitVehicle(this.world);
    }
    this.player.teleport(mission.startPos.x, mission.startPos.z);
    this.traffic.clearWanted();

    this.paused = false;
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
      // Spawn speedboat right at Hubin Pier in West Lake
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
    this.cameraYaw = v.yaw;

    this.paused = false;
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
    this.traffic.clearWanted();
    this.discovery.reset();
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

    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.elapsed += dt;
    this.fpsSmooth = this.fpsSmooth * 0.92 + (1 / Math.max(0.001, rawDt)) * 0.08;

    const nightFactor = this.sky.getNightFactor();

    // Title screen live orbital camera over West Lake & Qianjiang skyline
    if (!this.started) {
      this.titleOrbitAngle += dt * 0.09;
      const cx = -35 + Math.cos(this.titleOrbitAngle) * 145;
      const cz = -40 + Math.sin(this.titleOrbitAngle) * 145;
      this.camera.position.set(cx, 54 + Math.sin(this.titleOrbitAngle * 1.3) * 8, cz);
      this.camera.lookAt(70, 12, -25);
      this.sky.update(dt, 0, -40);
      this.world.update(dt, this.elapsed, nightFactor);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    // Photo mode freezes gameplay physics while allowing free camera orbit
    if (this.photoMode.active) {
      this.photoMode.updateCamera(this.camera);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    // Poll Gamepad (works even when paused so Start button can resume)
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
      this.renderer.render(this.scene, this.camera);
      return;
    }

    // Gamepad edge-triggered actions
    if (pad.enterExitPressed) this.handleEnterExitVehicle();
    if (pad.empPressed) this.handleEmpPulse();
    if (pad.radioPressed) this.cycleRadio();
    if (pad.weatherPressed) this.cycleWeather();

    if (Math.abs(pad.lookX) > 0.05 || Math.abs(pad.lookY) > 0.05) {
      this.cameraYaw -= pad.lookX * dt * 2.2;
      this.cameraPitch = Math.max(0.08, Math.min(0.82, this.cameraPitch + pad.lookY * dt * 1.4));
      this.manualCameraTimer = 2.0;
    }

    this.stepGameplay(dt, nightFactor, pad);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  };

  private stepGameplay(
    dt: number,
    nightFactor: number,
    pad: ReturnType<SteamBridge['pollGamepad']>,
  ): void {
    const lang = this.save.language;

    // 1. Update Player or Driven Vehicle
    let collisionSpeed = 0;
    let driftedMeters = 0;
    let playerSpeed = 0;
    const v = this.player.inVehicle;

    if (v) {
      const kThrottle =
        (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
      const kSteer =
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) -
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0);
      const handbrake = this.keys.has('Space') || pad.jumpOrHandbrake;
      const nitro =
        this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || pad.sprintOrNitro;

      const throttle = pad.connected && (pad.throttle > 0.05 || pad.brake > 0.05)
        ? pad.throttle - pad.brake
        : kThrottle;
      const steer = pad.connected && Math.abs(pad.steer) > 0.05 ? -pad.steer : kSteer;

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

      // Sync player transform to vehicle
      this.player.update(
        dt,
        { moveX: 0, moveZ: 0, sprint: false, jump: false, cameraYaw: this.cameraYaw },
        this.world,
      );

      // Impact audio & haptics
      if (collisionSpeed > 7) {
        this.audio.playImpact(Math.min(1, collisionSpeed / 30));
        this.steam.vibrate(Math.min(1, collisionSpeed / 25), 160);
        if (collisionSpeed > 18) this.hud.flashDamage(0.55);
      }

      // Drift tracking & combo payouts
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
      }

      // Stunt jump landing!
      if (ev.landedStuntId && ev.landedAirDistance >= 18) {
        const bonus = Math.round(800 + ev.landedAirDistance * 25);
        this.save.cash += bonus;
        this.save.reputation += 80;
        if (!this.save.completedStunts.includes(ev.landedStuntId)) {
          this.save.completedStunts.push(ev.landedStuntId);
        }
        this.audio.playStunt();
        this.steam.vibrate(0.8, 260);
        this.unlockAchievement('STUNT_ACE');
        this.hud.showCenterBanner(
          t(lang, 'stuntSuccess'),
          `${Math.round(ev.landedAirDistance)}m · +¥${bonus.toLocaleString()}`,
          'gold',
          3.2,
        );
      }

      this.audio.updateEngine(
        true,
        Math.min(1, Math.abs(v.speed) / v.spec.maxSpeed),
        v.spec.type,
        v.isDrifting,
        nitro && v.nitro > 1,
      );
    } else {
      const kMoveZ =
        (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
      const kMoveX =
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
      const moveX = pad.connected && Math.abs(pad.moveX) > 0.05 ? pad.moveX : kMoveX;
      const moveZ = pad.connected && Math.abs(pad.moveZ) > 0.05 ? -pad.moveZ : kMoveZ;
      const sprint =
        this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || pad.sprintOrNitro;
      const jump = this.keys.has('Space') || pad.jumpOrHandbrake;

      this.player.update(
        dt,
        { moveX, moveZ, sprint, jump, cameraYaw: this.cameraYaw },
        this.world,
      );
      this.audio.updateEngine(false, 0, 'weichi_gt', false, false);
    }

    // 2. Update World, Sky, Particles, Speed Traps, Traffic & Wanted Patrol
    this.sky.update(dt, this.player.x, this.player.z);
    this.world.update(dt, this.elapsed, nightFactor);
    this.particles.update(dt);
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
    }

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
      this.audio.playImpact(0.7);
    }

    if (wantedRes.busted || this.player.health <= 0) {
      // Respawn at Hubin Hospital / Safehouse cleanly like GTA
      const penalty = Math.min(this.save.cash, 500);
      this.save.cash -= penalty;
      this.player.health = this.player.maxHealth;
      if (this.player.inVehicle) this.player.exitVehicle(this.world);
      this.player.teleport(82, 232);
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

    // 3. Check 12 Longjing Jade Collectibles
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

    // 4. Landmark Cultural Discovery Codex
    const discovered = this.discovery.update(this.player.x, this.player.z);
    if (discovered) {
      this.save.cash += discovered.bonusCash;
      this.save.reputation += 50;
      this.audio.playCollect();
      this.hud.showDialogue(
        lang === 'zh' ? discovered.lore.titleZh : discovered.lore.titleEn,
        lang === 'zh' ? `${discovered.lore.factZh}（${discovered.lore.slangZh}）` : `${discovered.lore.factEn} (${discovered.lore.slangEn})`,
        6.5,
      );
    }

    // 5. Story Missions & Taxi Gigs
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

    // 6. Steam Rich Presence & Auto-Save
    const districtId = getDistrictAt(this.player.x, this.player.z);
    if (districtId !== this.lastDistrict) {
      this.lastDistrict = districtId;
      const d = DISTRICTS[districtId];
      const vLabel = v ? (lang === 'zh' ? v.spec.nameZh : v.spec.nameEn) : lang === 'zh' ? '步行探索' : 'On Foot';
      this.steam.setRichPresence(
        `${vLabel} · ${lang === 'zh' ? d.zh : d.en}${wantedRes.wantedStars > 0 ? ` ★${wantedRes.wantedStars}` : ''}`,
      );
    }

    this.autoSaveTimer += dt;
    if (this.autoSaveTimer > 30) {
      this.autoSaveTimer = 0;
      void this.saveNow(false);
    }

    // 7. Build contextual interaction prompt & update HUD
    let promptText = '';
    if (!v) {
      const nearV = this.traffic.findNearestEnterableVehicle(this.player.x, this.player.z, 7.5);
      if (nearV) {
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
      } else if (
        (v.spec.type === 'taxi' || v.spec.type === 'escooter') &&
        !this.missions.activeMission &&
        !this.missions.taxiTarget
      ) {
        promptText = t(lang, 'pressGTaxi');
      }
    }

    const activeTarget = this.missions.getActiveTarget();
    const missionDist = activeTarget
      ? Math.hypot(activeTarget.x - this.player.x, activeTarget.z - this.player.z)
      : null;

    const actors = [
      ...this.traffic.getMinimapActors(),
      ...this.missions.racerVehicles.map((rv) => ({
        x: rv.x,
        z: rv.z,
        yaw: rv.yaw,
        type: 'racer' as const,
      })),
    ];

    this.hud.update({
      x: this.player.x,
      z: this.player.z,
      yaw: this.player.yaw,
      cameraYaw: this.cameraYaw,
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
          : '',
      missionObjective: activeTarget
        ? lang === 'zh'
          ? activeTarget.labelZh
          : activeTarget.labelEn
        : '',
      missionDist,
      missionTimer:
        this.missions.activeMission?.timeLimit && this.missions.timeRemaining > 0
          ? this.missions.timeRemaining
          : null,
      hackProgress: this.missions.hackProgress,
      target: activeTarget
        ? { x: activeTarget.x, z: activeTarget.z, color: activeTarget.color }
        : null,
      actors,
      fps: this.fpsSmooth,
      collectedJades: this.save.collectedJades,
    });
  }

  private updateCamera(dt: number): void {
    const v = this.player.inVehicle;
    if (this.manualCameraTimer > 0) {
      this.manualCameraTimer -= dt;
    }

    // Auto-follow behind vehicle smoothly when driving
    if (v && !this.isMouseDragging && this.manualCameraTimer <= 0) {
      const targetYaw = v.speed < -2 ? v.yaw + Math.PI : v.yaw;
      const diff = normalizeAngle(targetYaw - this.cameraYaw);
      this.cameraYaw += diff * Math.min(1, dt * 4.5);
      this.cameraPitch += (0.24 - this.cameraPitch) * Math.min(1, dt * 3.0);
    }

    const focusX = v ? v.x : this.player.x;
    const focusY = v ? v.y : this.player.y;
    const focusZ = v ? v.z : this.player.z;

    const speedRatio = v ? Math.min(1, Math.abs(v.speed) / Math.max(1, v.spec.maxSpeed)) : 0;
    const dist = v ? (v.spec.isBoat ? 11.5 : 8.4 + speedRatio * 2.4) : 5.4;
    const height = v ? 3.2 + Math.sin(this.cameraPitch) * 4.2 : 2.1 + Math.sin(this.cameraPitch) * 3.0;

    const desiredPos = new THREE.Vector3(
      focusX - Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch) * dist,
      Math.max(1.2, focusY + height),
      focusZ - Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch) * dist,
    );
    const desiredLook = new THREE.Vector3(
      focusX + Math.sin(this.cameraYaw) * (v ? 7.5 : 3.0),
      focusY + (v ? 1.55 : 1.45),
      focusZ + Math.cos(this.cameraYaw) * (v ? 7.5 : 3.0),
    );

    const smooth = 1 - Math.exp(-dt * 9.5);
    this.cameraPos.lerp(desiredPos, smooth);
    this.cameraLook.lerp(desiredLook, smooth);

    this.camera.position.copy(this.cameraPos);
    this.camera.lookAt(this.cameraLook);

    // Dynamic speed FOV surge
    const targetFov = v ? 62 + speedRatio * 14 : 60;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();
    }
  }
}

export interface MobileInputState {
  active: boolean;
  moveX: number;
  moveZ: number;
  steer: number; // +1 left, -1 right
  throttle: number;
  brake: number;
  sprintOrNitro: boolean;
  jumpOrHandbrake: boolean;
}

export interface MobileCallbacks {
  onEnterExit: () => void;
  onEmp: () => void;
  onCycleCamera: () => void;
  onTogglePhone: () => void;
  onCycleWeather: () => void;
  onCycleRadio: () => void;
  onOpenMap: () => void;
  onGarageOrTaxi: () => void;
  onCameraDrag: (dx: number, dy: number) => void;
}

const MOBILE_CSS = `
/* Touch & small-screen optimizations */
@media (pointer: coarse), (max-width: 900px) {
  html, body, #game-canvas-container, #game-canvas-container canvas {
    touch-action: none;
    overscroll-behavior: none;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
  }

  #controls-bar {
    display: none !important;
  }

  /* Compact Radar at top-left on mobile so left thumb has clean space below */
  .hud-bottom-left {
    bottom: auto !important;
    top: 12px !important;
    left: 12px !important;
    gap: 5px !important;
  }

  .minimap-frame {
    width: 112px !important;
    height: 112px !important;
    border-radius: 12px !important;
  }

  #minimap-canvas {
    width: 112px !important;
    height: 112px !important;
  }

  .hud-district-pill {
    font-size: 10px !important;
    padding: 4px 8px !important;
    max-width: 150px !important;
  }

  .hud-bars {
    width: 112px !important;
    gap: 3px !important;
  }

  /* Compact top-center mission banner */
  .hud-top-center {
    top: 10px !important;
    max-width: 44vw !important;
  }

  .mission-banner {
    padding: 7px 11px !important;
  }

  .mission-title {
    font-size: 11px !important;
  }

  .mission-objective {
    font-size: 10px !important;
  }

  /* Compact top-right telemetry */
  .hud-top-right {
    top: 10px !important;
    right: 10px !important;
    gap: 5px !important;
  }

  .hud-cash {
    font-size: 15px !important;
    padding: 4px 10px !important;
  }

  /* Move speedometer up slightly above mobile right pedals */
  .hud-bottom-right {
    bottom: 186px !important;
    right: 12px !important;
  }

  .speedometer {
    min-width: 142px !important;
    padding: 8px 11px !important;
  }

  .speedo-value {
    font-size: 26px !important;
  }

  /* Hide desktop phone dock pill on mobile (replaced by touch quick-bar) */
  .hzp-dock-wrap {
    display: none !important;
  }

  /* Dialogue & interaction prompt cleanly above pedals */
  .hud-bottom-center {
    bottom: 162px !important;
    max-width: 62vw !important;
  }

  .dialogue-box {
    padding: 9px 12px !important;
    font-size: 12px !important;
  }

  /* Responsive Title Screen on phones */
  .title-content {
    padding: 20px 18px !important;
    max-height: 94vh;
    overflow-y: auto;
  }

  .title-main {
    font-size: clamp(32px, 9vw, 56px) !important;
  }

  .title-actions {
    flex-wrap: wrap !important;
    gap: 8px !important;
  }

  .title-actions .btn {
    padding: 11px 16px !important;
    font-size: 13px !important;
  }

  /* Responsive Pause/Map Modal on phones */
  .pause-card {
    width: 96vw !important;
    height: 92vh !important;
    max-height: 92vh !important;
  }

  .pause-tabs {
    overflow-x: auto !important;
    flex-wrap: nowrap !important;
  }
}

#hz-mobile-root {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 32;
  display: none;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}

#hz-mobile-root.hz-mob-visible {
  display: block;
}

/* Left Thumb Zone */
.hzm-left {
  position: fixed;
  left: max(16px, env(safe-area-inset-left, 16px));
  bottom: max(18px, env(safe-area-inset-bottom, 18px));
  pointer-events: none;
}

.hzm-joystick {
  width: 128px;
  height: 128px;
  border-radius: 50%;
  background: rgba(10, 14, 22, 0.52);
  border: 2px solid rgba(255, 255, 255, 0.22);
  backdrop-filter: blur(8px);
  position: relative;
  pointer-events: auto;
  touch-action: none;
}

.hzm-joystick-knob {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, #5ff7e7, #1ee3cf 65%, #0e7c74);
  border: 2px solid rgba(255, 255, 255, 0.72);
  box-shadow: 0 4px 16px rgba(30, 227, 207, 0.45);
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.hzm-steer-row {
  display: flex;
  gap: 12px;
  pointer-events: none;
}

.hzm-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  background: rgba(10, 14, 22, 0.68);
  border: 1.5px solid rgba(255, 255, 255, 0.22);
  backdrop-filter: blur(10px);
  color: #f4f7fb;
  font-family: 'Noto Sans SC', sans-serif;
  font-weight: 700;
  pointer-events: auto;
  touch-action: none;
  cursor: pointer;
  transition: transform 0.08s ease, background 0.1s ease, border-color 0.1s ease;
}

.hzm-btn:active,
.hzm-btn.hzm-pressed {
  transform: scale(0.93);
  background: rgba(30, 227, 207, 0.34);
  border-color: #1ee3cf;
}

.hzm-steer-btn {
  width: 74px;
  height: 74px;
  font-size: 26px;
  border-radius: 20px;
}

/* Right Thumb Zone */
.hzm-right {
  position: fixed;
  right: max(16px, env(safe-area-inset-right, 16px));
  bottom: max(18px, env(safe-area-inset-bottom, 18px));
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  pointer-events: none;
}

.hzm-pedal-row {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  pointer-events: none;
}

.hzm-gas {
  width: 74px;
  height: 92px;
  background: linear-gradient(180deg, rgba(30, 227, 207, 0.28), rgba(10, 14, 22, 0.78));
  border-color: rgba(30, 227, 207, 0.55);
  font-size: 13px;
  gap: 3px;
}

.hzm-brake {
  width: 66px;
  height: 74px;
  background: linear-gradient(180deg, rgba(255, 107, 74, 0.28), rgba(10, 14, 22, 0.78));
  border-color: rgba(255, 107, 74, 0.55);
  font-size: 12px;
  gap: 3px;
}

.hzm-sub-row {
  display: flex;
  gap: 8px;
  pointer-events: none;
}

.hzm-pill {
  min-width: 60px;
  height: 44px;
  padding: 0 12px;
  border-radius: 14px;
  font-size: 12px;
}

.hzm-nitro {
  border-color: rgba(255, 184, 108, 0.65);
  background: linear-gradient(135deg, rgba(255, 184, 108, 0.28), rgba(10, 14, 22, 0.78));
  color: #ffd59e;
}

.hzm-action-highlight {
  background: linear-gradient(135deg, rgba(30, 227, 207, 0.42), rgba(255, 184, 108, 0.28));
  border-color: #1ee3cf;
  box-shadow: 0 0 18px rgba(30, 227, 207, 0.42);
}

/* Quick Utility Strip along top-right below cash */
.hzm-quick-bar {
  position: fixed;
  right: max(12px, env(safe-area-inset-right, 12px));
  top: 96px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  pointer-events: none;
}

.hzm-quick-btn {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  font-size: 18px;
}

.hzm-hidden {
  display: none !important;
}
`;

export function isTouchDevice(): boolean {
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    (navigator.maxTouchPoints ?? 0) > 0
  );
}

export class MobileControls {
  public readonly isTouch: boolean;
  public readonly state: MobileInputState = {
    active: false,
    moveX: 0,
    moveZ: 0,
    steer: 0,
    throttle: 0,
    brake: 0,
    sprintOrNitro: false,
    jumpOrHandbrake: false,
  };

  private root: HTMLDivElement;
  private joystickEl: HTMLDivElement;
  private knobEl: HTMLDivElement;
  private steerRowEl: HTMLDivElement;
  private driveRightEl: HTMLDivElement;
  private footRightEl: HTMLDivElement;
  private enterBtn: HTMLButtonElement;
  private extraBtn: HTMLButtonElement;

  private joyPointerId: number | null = null;
  private joyCenterX = 0;
  private joyCenterY = 0;
  private steerLeftHeld = false;
  private steerRightHeld = false;
  private camTouchId: number | null = null;
  private lastCamX = 0;
  private lastCamY = 0;
  private visible = false;

  constructor(canvas: HTMLCanvasElement, callbacks: MobileCallbacks) {
    this.isTouch = isTouchDevice();
    this.state.active = this.isTouch;

    // Inject mobile stylesheet once
    if (!document.getElementById('hz-mobile-styles')) {
      const style = document.createElement('style');
      style.id = 'hz-mobile-styles';
      style.textContent = MOBILE_CSS;
      document.head.appendChild(style);
    }

    // Build touch HUD DOM
    this.root = document.createElement('div');
    this.root.id = 'hz-mobile-root';
    this.root.innerHTML = `
      <div class="hzm-quick-bar">
        <button id="hzm-btn-enter" class="hzm-btn hzm-quick-btn" aria-label="上车/下车">🚗</button>
        <button id="hzm-btn-phone" class="hzm-btn hzm-quick-btn" aria-label="杭城通手机">📱</button>
        <button id="hzm-btn-cam" class="hzm-btn hzm-quick-btn" aria-label="切换视角">🎥</button>
        <button id="hzm-btn-weather" class="hzm-btn hzm-quick-btn" aria-label="切换天气">🌤️</button>
        <button id="hzm-btn-radio" class="hzm-btn hzm-quick-btn" aria-label="切换电台">📻</button>
        <button id="hzm-btn-map" class="hzm-btn hzm-quick-btn" aria-label="全景地图">🗺️</button>
      </div>

      <div class="hzm-left">
        <div id="hzm-joystick" class="hzm-joystick">
          <div id="hzm-knob" class="hzm-joystick-knob"></div>
        </div>
        <div id="hzm-steer-row" class="hzm-steer-row hzm-hidden">
          <button id="hzm-steer-left" class="hzm-btn hzm-steer-btn" aria-label="左转">◀</button>
          <button id="hzm-steer-right" class="hzm-btn hzm-steer-btn" aria-label="右转">▶</button>
        </div>
      </div>

      <div class="hzm-right">
        <button id="hzm-btn-extra" class="hzm-btn hzm-pill hzm-action-highlight hzm-hidden">🚕 接单</button>

        <div id="hzm-drive-right" class="hzm-hidden" style="display:flex;flex-direction:column;align-items:flex-end;gap:9px;pointer-events:none;">
          <div class="hzm-sub-row">
            <button id="hzm-btn-drift" class="hzm-btn hzm-pill">💨 漂移</button>
            <button id="hzm-btn-nitro" class="hzm-btn hzm-pill hzm-nitro">⚡ 氮气</button>
          </div>
          <div class="hzm-pedal-row">
            <button id="hzm-btn-brake" class="hzm-btn hzm-brake"><span>▼</span><span>刹车</span></button>
            <button id="hzm-btn-gas" class="hzm-btn hzm-gas"><span>▲</span><span>油门</span></button>
          </div>
        </div>

        <div id="hzm-foot-right" style="display:flex;flex-direction:column;align-items:flex-end;gap:9px;pointer-events:none;">
          <div class="hzm-sub-row">
            <button id="hzm-btn-emp" class="hzm-btn hzm-pill hzm-nitro">⚡ 脉冲</button>
            <button id="hzm-btn-sprint" class="hzm-btn hzm-pill">🏃 冲刺</button>
          </div>
          <div class="hzm-pedal-row">
            <button id="hzm-btn-jump" class="hzm-btn hzm-gas" style="height:74px;"><span>⤒</span><span>跳跃</span></button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(this.root);

    this.joystickEl = this.root.querySelector('#hzm-joystick') as HTMLDivElement;
    this.knobEl = this.root.querySelector('#hzm-knob') as HTMLDivElement;
    this.steerRowEl = this.root.querySelector('#hzm-steer-row') as HTMLDivElement;
    this.driveRightEl = this.root.querySelector('#hzm-drive-right') as HTMLDivElement;
    this.footRightEl = this.root.querySelector('#hzm-foot-right') as HTMLDivElement;
    this.enterBtn = this.root.querySelector('#hzm-btn-enter') as HTMLButtonElement;
    this.extraBtn = this.root.querySelector('#hzm-btn-extra') as HTMLButtonElement;

    this.bindJoystick();
    this.bindHold('#hzm-steer-left', (held) => {
      this.steerLeftHeld = held;
      this.syncSteer();
    });
    this.bindHold('#hzm-steer-right', (held) => {
      this.steerRightHeld = held;
      this.syncSteer();
    });
    this.bindHold('#hzm-btn-gas', (held) => {
      this.state.throttle = held ? 1 : 0;
    });
    this.bindHold('#hzm-btn-brake', (held) => {
      this.state.brake = held ? 1 : 0;
    });
    this.bindHold('#hzm-btn-drift', (held) => {
      this.state.jumpOrHandbrake = held;
    });
    this.bindHold('#hzm-btn-nitro', (held) => {
      this.state.sprintOrNitro = held;
    });
    this.bindHold('#hzm-btn-sprint', (held) => {
      this.state.sprintOrNitro = held;
    });
    this.bindHold('#hzm-btn-jump', (held) => {
      this.state.jumpOrHandbrake = held;
    });

    this.bindTap('#hzm-btn-emp', callbacks.onEmp);
    this.bindTap('#hzm-btn-enter', callbacks.onEnterExit);
    this.bindTap('#hzm-btn-phone', callbacks.onTogglePhone);
    this.bindTap('#hzm-btn-cam', callbacks.onCycleCamera);
    this.bindTap('#hzm-btn-weather', callbacks.onCycleWeather);
    this.bindTap('#hzm-btn-radio', callbacks.onCycleRadio);
    this.bindTap('#hzm-btn-map', callbacks.onOpenMap);
    this.bindTap('#hzm-btn-extra', callbacks.onGarageOrTaxi);

    // Touch-drag anywhere on the 3D WebGL canvas to rotate camera smoothly
    canvas.addEventListener(
      'touchstart',
      (e) => {
        if (!this.visible) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (this.camTouchId === null) {
            this.camTouchId = t.identifier;
            this.lastCamX = t.clientX;
            this.lastCamY = t.clientY;
            break;
          }
        }
      },
      { passive: true },
    );
    canvas.addEventListener(
      'touchmove',
      (e) => {
        if (!this.visible || this.camTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.camTouchId) {
            const dx = t.clientX - this.lastCamX;
            const dy = t.clientY - this.lastCamY;
            this.lastCamX = t.clientX;
            this.lastCamY = t.clientY;
            callbacks.onCameraDrag(dx * 1.25, dy * 1.15);
            break;
          }
        }
      },
      { passive: true },
    );
    const clearCamTouch = (e: TouchEvent) => {
      if (this.camTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.camTouchId) {
          this.camTouchId = null;
          break;
        }
      }
    };
    canvas.addEventListener('touchend', clearCamTouch, { passive: true });
    canvas.addEventListener('touchcancel', clearCamTouch, { passive: true });
  }

  public setVisible(visible: boolean): void {
    this.visible = visible && this.isTouch;
    this.root.classList.toggle('hz-mob-visible', this.visible);
    if (!this.visible) {
      this.resetInputs();
    }
  }

  public setContext(
    inVehicle: boolean,
    nearEnterable: boolean,
    hasExtraAction: boolean,
    extraLabel: string,
  ): void {
    if (!this.visible) return;
    this.joystickEl.classList.toggle('hzm-hidden', inVehicle);
    this.steerRowEl.classList.toggle('hzm-hidden', !inVehicle);
    this.driveRightEl.classList.toggle('hzm-hidden', !inVehicle);
    this.footRightEl.classList.toggle('hzm-hidden', inVehicle);

    this.enterBtn.classList.toggle('hzm-action-highlight', nearEnterable || inVehicle);
    this.enterBtn.textContent = inVehicle ? '🚪' : '🚗';

    this.extraBtn.classList.toggle('hzm-hidden', !hasExtraAction);
    if (hasExtraAction && this.extraBtn.textContent !== extraLabel) {
      this.extraBtn.textContent = extraLabel;
    }
  }

  public resetInputs(): void {
    this.state.moveX = 0;
    this.state.moveZ = 0;
    this.state.steer = 0;
    this.state.throttle = 0;
    this.state.brake = 0;
    this.state.sprintOrNitro = false;
    this.state.jumpOrHandbrake = false;
    this.steerLeftHeld = false;
    this.steerRightHeld = false;
    this.joyPointerId = null;
    this.camTouchId = null;
    this.knobEl.style.transform = 'translate(-50%, -50%)';
  }

  private syncSteer(): void {
    this.state.steer = (this.steerLeftHeld ? 1 : 0) - (this.steerRightHeld ? 1 : 0);
  }

  private bindJoystick(): void {
    const maxR = 42;
    const updateFromPointer = (clientX: number, clientY: number) => {
      const dx = clientX - this.joyCenterX;
      const dy = clientY - this.joyCenterY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(maxR, dist);
      const angle = Math.atan2(dy, dx);
      const ox = Math.cos(angle) * clamped;
      const oy = Math.sin(angle) * clamped;
      this.knobEl.style.transform = `translate(calc(-50% + ${ox.toFixed(1)}px), calc(-50% + ${oy.toFixed(1)}px))`;
      this.state.moveX = ox / maxR;
      this.state.moveZ = -oy / maxR; // Pushing thumb up -> +moveZ forward
    };

    this.joystickEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.joyPointerId = e.pointerId;
      this.joystickEl.setPointerCapture(e.pointerId);
      const rect = this.joystickEl.getBoundingClientRect();
      this.joyCenterX = rect.left + rect.width / 2;
      this.joyCenterY = rect.top + rect.height / 2;
      updateFromPointer(e.clientX, e.clientY);
    });

    this.joystickEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.preventDefault();
      updateFromPointer(e.clientX, e.clientY);
    });

    const endJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = null;
      this.state.moveX = 0;
      this.state.moveZ = 0;
      this.knobEl.style.transform = 'translate(-50%, -50%)';
    };
    this.joystickEl.addEventListener('pointerup', endJoy);
    this.joystickEl.addEventListener('pointercancel', endJoy);
  }

  private bindHold(selector: string, onChange: (held: boolean) => void): void {
    const el = this.root.querySelector(selector) as HTMLElement | null;
    if (!el) return;
    let activeId: number | null = null;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      activeId = e.pointerId;
      el.setPointerCapture(e.pointerId);
      el.classList.add('hzm-pressed');
      onChange(true);
    });
    const release = (e: PointerEvent) => {
      if (e.pointerId !== activeId) return;
      activeId = null;
      el.classList.remove('hzm-pressed');
      onChange(false);
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
  }

  private bindTap(selector: string, onTap: () => void): void {
    const el = this.root.querySelector(selector) as HTMLElement | null;
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.classList.add('hzm-pressed');
      onTap();
      window.setTimeout(() => el.classList.remove('hzm-pressed'), 120);
    });
  }
}

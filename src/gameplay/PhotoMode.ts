import type * as THREE from 'three';

export type PhotoFilter =
  | 'none'
  | 'sunset_film'
  | 'cyber_neon'
  | 'jiangnan_ink'
  | 'noir_gold';

export const PHOTO_FILTERS: readonly PhotoFilter[] = [
  'none',
  'sunset_film',
  'cyber_neon',
  'jiangnan_ink',
  'noir_gold',
];

export const PHOTO_FILTER_CSS: Record<PhotoFilter, string> = {
  none: 'none',
  sunset_film: 'contrast(1.15) saturate(1.28) sepia(0.24) brightness(1.04) hue-rotate(-6deg)',
  cyber_neon: 'contrast(1.24) saturate(1.58) brightness(1.04) hue-rotate(-10deg)',
  jiangnan_ink: 'grayscale(0.94) contrast(1.4) brightness(1.06) sepia(0.08)',
  noir_gold: 'grayscale(0.72) sepia(0.56) contrast(1.34) brightness(0.96) saturate(1.45)',
};

export const PHOTO_FILTER_LABELS: Record<PhotoFilter, { zh: string; en: string }> = {
  none: { zh: '原画直出', en: 'Natural' },
  sunset_film: { zh: '西湖落日胶片', en: 'Sunset Film' },
  cyber_neon: { zh: '钱江赛博霓虹', en: 'Cyber Neon' },
  jiangnan_ink: { zh: '江南水墨', en: 'Jiangnan Ink' },
  noir_gold: { zh: '大金球黑金', en: 'Noir Gold' },
};

const MIN_FOV = 32;
const MAX_FOV = 95;
const DEFAULT_FOV = 60;
const MIN_PITCH = -0.18;
const MAX_PITCH = 1.35;
const MIN_DIST = 3.2;
const MAX_DIST = 42;
const DEFAULT_PITCH = 0.24;
const DEFAULT_DIST = 9.5;
const ORBIT_SENSITIVITY = 0.0075;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function formatPhotoTimestamp(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `${y}${m}${d}-${hh}${mm}${ss}`;
}

export class PhotoModeController {
  active: boolean;
  filter: PhotoFilter;
  fov: number;
  orbitYaw: number;
  orbitPitch: number;
  orbitDist: number;

  private canvas: HTMLCanvasElement;
  private focusX: number;
  private focusY: number;
  private focusZ: number;
  private savedFov: number | null;
  private previousCanvasFilter: string;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.active = false;
    this.filter = 'none';
    this.fov = DEFAULT_FOV;
    this.orbitYaw = 0;
    this.orbitPitch = DEFAULT_PITCH;
    this.orbitDist = DEFAULT_DIST;
    this.focusX = 0;
    this.focusY = 0;
    this.focusZ = 0;
    this.savedFov = null;
    this.previousCanvasFilter = '';
  }

  enter(focusX: number, focusY: number, focusZ: number, initialYaw: number): void {
    if (!this.active) {
      this.previousCanvasFilter = this.canvas.style.filter;
    }
    this.active = true;
    this.focusX = focusX;
    this.focusY = focusY;
    this.focusZ = focusZ;
    this.orbitYaw = initialYaw;
    this.orbitPitch = DEFAULT_PITCH;
    this.orbitDist = DEFAULT_DIST;
    this.fov = DEFAULT_FOV;
    this.savedFov = null;
    this.applyFilterToCanvas();
  }

  exit(camera: THREE.PerspectiveCamera): void {
    if (!this.active) return;

    this.active = false;
    this.filter = 'none';
    this.canvas.style.filter = this.previousCanvasFilter || '';

    const restoreFov = this.savedFov ?? DEFAULT_FOV;
    this.savedFov = null;
    if (camera.fov !== restoreFov) {
      camera.fov = restoreFov;
      camera.updateProjectionMatrix();
    }
  }

  cycleFilter(): PhotoFilter {
    const currentIndex = PHOTO_FILTERS.indexOf(this.filter);
    const nextIndex = (currentIndex + 1) % PHOTO_FILTERS.length;
    this.filter = PHOTO_FILTERS[nextIndex];
    this.applyFilterToCanvas();
    return this.filter;
  }

  setFilter(filter: PhotoFilter): PhotoFilter {
    this.filter = filter;
    this.applyFilterToCanvas();
    return this.filter;
  }

  setFov(fov: number): number {
    this.fov = clamp(fov, MIN_FOV, MAX_FOV);
    return this.fov;
  }

  adjustFov(delta: number): number {
    return this.setFov(this.fov + delta);
  }

  adjustOrbit(dx: number, dy: number, zoomDelta: number): void {
    this.orbitYaw -= dx * ORBIT_SENSITIVITY;
    this.orbitPitch = clamp(this.orbitPitch + dy * ORBIT_SENSITIVITY, MIN_PITCH, MAX_PITCH);
    this.orbitDist = clamp(this.orbitDist + zoomDelta, MIN_DIST, MAX_DIST);
  }

  updateCamera(camera: THREE.PerspectiveCamera): void {
    if (!this.active) return;

    if (this.savedFov === null) {
      this.savedFov = camera.fov;
    }

    this.fov = clamp(this.fov, MIN_FOV, MAX_FOV);
    if (Math.abs(camera.fov - this.fov) > 1e-4) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }

    const cosPitch = Math.cos(this.orbitPitch);
    const camX = this.focusX + Math.sin(this.orbitYaw) * cosPitch * this.orbitDist;
    const camY = Math.max(0.45, this.focusY + Math.sin(this.orbitPitch) * this.orbitDist);
    const camZ = this.focusZ + Math.cos(this.orbitYaw) * cosPitch * this.orbitDist;

    camera.position.set(camX, camY, camZ);
    camera.lookAt(this.focusX, this.focusY + 0.65, this.focusZ);
  }

  captureScreenshot(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
  ): void {
    renderer.render(scene, camera);

    const sourceCanvas = renderer.domElement;
    const cssFilter = PHOTO_FILTER_CSS[this.filter];
    let dataUrl: string;

    if (this.filter !== 'none' && cssFilter !== 'none') {
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = sourceCanvas.width;
      exportCanvas.height = sourceCanvas.height;
      const ctx = exportCanvas.getContext('2d');
      if (ctx) {
        ctx.filter = cssFilter;
        ctx.drawImage(sourceCanvas, 0, 0, exportCanvas.width, exportCanvas.height);
        dataUrl = exportCanvas.toDataURL('image/png');
      } else {
        dataUrl = sourceCanvas.toDataURL('image/png');
      }
    } else {
      dataUrl = sourceCanvas.toDataURL('image/png');
    }

    const timestamp = formatPhotoTimestamp(new Date());
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `hangzhou-vice-photo-${timestamp}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  private applyFilterToCanvas(): void {
    const css = PHOTO_FILTER_CSS[this.filter];
    this.canvas.style.filter = css === 'none' ? '' : css;
  }
}

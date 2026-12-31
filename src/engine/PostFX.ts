import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

export type QualityLevel = 'high' | 'balanced' | 'fast';

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Lightweight post-tonemapping cinematic polish pass tuned for
 * "杭城风云 VI：西湖霓虹" (GTA6 Hangzhou Vice).
 *
 * Runs after OutputPass (in display sRGB space) to add:
 * - Subtle edge vignette that deepens smoothly at night, on NOS, and in slow-mo
 * - Peripheral radial chromatic boost exclusively during Nitro overdrive
 * - Cool jade-tinted focus desaturation during Slow-Mo / bullet-time
 * - Micro-saturation polish so neon & sunset dusk stay vibrant without clipping
 */
const GTA6_CINEMATIC_SHADER = {
  name: 'GTA6HangzhouCinematicShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uNightFactor: { value: 0.55 },
    uNitroFactor: { value: 0.0 },
    uSlowMoFactor: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uNightFactor;
    uniform float uNitroFactor;
    uniform float uSlowMoFactor;
    varying vec2 vUv;

    void main() {
      vec2 centered = vUv - 0.5;
      float distSq = dot(centered, centered);
      float dist = sqrt(distSq);

      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 color = texel.rgb;

      // Peripheral radial chromatic fringe during Nitro overdrive
      if (uNitroFactor > 0.005) {
        vec2 offset = centered * (distSq * uNitroFactor * 0.011);
        float r = texture2D(tDiffuse, clamp(vUv + offset, 0.0, 1.0)).r;
        float b = texture2D(tDiffuse, clamp(vUv - offset, 0.0, 1.0)).b;
        color.r = mix(color.r, r, 0.85);
        color.b = mix(color.b, b, 0.85);
      }

      // Subtle saturation polish (lush dusk & neon night; slightly desaturated in slow-mo)
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      float satBoost = 1.0 + 0.04 * (0.4 + 0.6 * uNightFactor) + 0.07 * uNitroFactor - 0.22 * uSlowMoFactor;
      color = mix(vec3(luma), color, satBoost);

      // Slow-mo cool Hangzhou-jade focus grade
      if (uSlowMoFactor > 0.005) {
        vec3 slowTint = vec3(0.93, 0.99, 1.06);
        color = mix(color, color * slowTint, uSlowMoFactor * 0.65);
      }

      // Crisp cinematic edge vignette (keeps center ~75% completely clear)
      float vigStrength = 0.09 + 0.08 * uNightFactor + 0.14 * uNitroFactor + 0.22 * uSlowMoFactor;
      float vig = 1.0 - smoothstep(0.36, 1.02, dist) * vigStrength;
      color *= vig;

      gl_FragColor = vec4(clamp(color, 0.0, 1.0), texel.a);
    }
  `,
};

const MIN_BUFFER_DIM = 32;
const BALANCED_RES_SCALE = 0.75;

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rawRenderer = debugInfo
      ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    if (typeof rawRenderer === 'string') {
      return /swiftshader|llvmpipe|softpipe|software|microsoft basic render/i.test(rawRenderer);
    }
  } catch {
    // Ignore probe errors on restricted contexts
  }
  return false;
}

/**
 * Next-Gen GTA6 HDR Selective Neon Bloom & Cinematic Post-Processing Pipeline
 * for "杭城风云 VI：西湖霓虹" (Hangzhou Vice VI).
 */
export class PostFXPipeline {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;
  private gradePass: ShaderPass | null = null;

  private quality: QualityLevel = 'balanced';
  private width: number;
  private height: number;
  private composerReady = false;
  private composerFailed = false;
  private disposed = false;

  private nightFactor = 0.55;
  private nitroFactor = 0;
  private slowMoFactor = 0;
  private isSoftwareWebGL: boolean;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    const size = renderer.getSize(new THREE.Vector2());
    this.width = Math.max(MIN_BUFFER_DIM, Math.floor(size.width || window.innerWidth || 1280));
    this.height = Math.max(MIN_BUFFER_DIM, Math.floor(size.height || window.innerHeight || 720));
    this.isSoftwareWebGL = detectSoftwareWebGL(renderer);

    this.initComposer();
    this.setAtmosphere(this.nightFactor, this.nitroFactor, this.slowMoFactor);
    this.setQuality(this.quality);
  }

  private initComposer(): void {
    try {
      const isWebGL2 = this.renderer.capabilities.isWebGL2;
      const supportsHalfFloat =
        isWebGL2 ||
        this.renderer.extensions.has('EXT_color_buffer_half_float') ||
        this.renderer.extensions.has('OES_texture_half_float');

      const canMultisampleHDR =
        isWebGL2 &&
        !this.isSoftwareWebGL &&
        supportsHalfFloat &&
        this.renderer.extensions.has('EXT_color_buffer_float') &&
        this.renderer.capabilities.maxSamples >= 2;

      const pixelRatio = this.getEffectivePixelRatio();
      const rtWidth = Math.max(MIN_BUFFER_DIM, Math.round(this.width * pixelRatio));
      const rtHeight = Math.max(MIN_BUFFER_DIM, Math.round(this.height * pixelRatio));

      const renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
        type: supportsHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
        samples: canMultisampleHDR ? Math.min(4, this.renderer.capabilities.maxSamples) : 0,
      });
      renderTarget.texture.name = 'PostFX.HDRTarget';

      const composer = new EffectComposer(this.renderer, renderTarget);
      composer.setPixelRatio(pixelRatio);
      composer.setSize(this.width, this.height);

      const renderPass = new RenderPass(this.scene, this.camera);
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(rtWidth, rtHeight),
        0.42, // sunset default strength
        0.44, // tight selective glow radius
        0.72, // selective threshold so sky & roads stay crisp
      );
      const outputPass = new OutputPass();
      const gradePass = new ShaderPass(GTA6_CINEMATIC_SHADER);

      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(outputPass);
      composer.addPass(gradePass);

      this.composer = composer;
      this.renderPass = renderPass;
      this.bloomPass = bloomPass;
      this.outputPass = outputPass;
      this.gradePass = gradePass;
      this.composerReady = true;
    } catch {
      this.composerReady = false;
      this.composerFailed = true;
      this.disposeComposerResources();
    }
  }

  private getResolutionScale(): number {
    return this.quality === 'balanced' ? BALANCED_RES_SCALE : 1.0;
  }

  private getEffectivePixelRatio(): number {
    const basePixelRatio = Math.max(0.5, this.renderer.getPixelRatio() || 1);
    return Math.max(0.5, basePixelRatio * this.getResolutionScale());
  }

  private syncComposerSize(): void {
    if (!this.composer || !this.composerReady || this.composerFailed || this.disposed) {
      return;
    }
    try {
      const pixelRatio = this.getEffectivePixelRatio();
      this.composer.setPixelRatio(pixelRatio);
      this.composer.setSize(this.width, this.height);
    } catch {
      this.composerFailed = true;
    }
  }

  private applyAtmosphereToPasses(): void {
    if (this.disposed) return;

    const n = this.nightFactor;
    const nitro = this.nitroFactor;
    const slowMo = this.slowMoFactor;

    // Selective HDR threshold: keeps roads & cars razor-sharp while neon signs/skyline bloom crisply
    let baseThreshold: number;
    if (n <= 0.55) {
      baseThreshold = lerp(0.80, 0.76, n / 0.55);
    } else {
      baseThreshold = lerp(0.76, 0.70, (n - 0.55) / 0.45);
    }
    const threshold = Math.max(0.64, baseThreshold - nitro * 0.04);

    // Dynamic bloom strength calibrated for crisp GTA6 night contrast
    let baseStrength: number;
    if (n <= 0.15) {
      baseStrength = lerp(0.18, 0.22, n / 0.15);
    } else if (n <= 0.55) {
      baseStrength = lerp(0.22, 0.34, (n - 0.15) / 0.4);
    } else {
      baseStrength = lerp(0.34, 0.48, (n - 0.55) / 0.45);
    }
    const strength = baseStrength + nitro * 0.14 + slowMo * 0.05;

    // Tight, crisp glow radius (avoids hazy sky/road washout)
    const radius = lerp(0.30, 0.44, n) + nitro * 0.06;

    if (this.bloomPass) {
      this.bloomPass.threshold = threshold;
      this.bloomPass.strength = strength;
      this.bloomPass.radius = Math.min(0.75, radius);
    }

    if (this.gradePass) {
      this.gradePass.uniforms['uNightFactor'].value = n;
      this.gradePass.uniforms['uNitroFactor'].value = nitro;
      this.gradePass.uniforms['uSlowMoFactor'].value = slowMo;
    }
  }

  public setQuality(quality: QualityLevel): void {
    this.quality = quality;
    if (this.disposed) return;

    if (quality === 'fast') {
      if (this.bloomPass) this.bloomPass.enabled = false;
      if (this.gradePass) this.gradePass.enabled = false;
      return;
    }

    if (this.bloomPass) this.bloomPass.enabled = true;
    if (this.gradePass) this.gradePass.enabled = true;
    this.syncComposerSize();
  }

  public setSize(width: number, height: number): void {
    if (this.disposed) return;
    this.width = Math.max(MIN_BUFFER_DIM, Math.floor(Number.isFinite(width) ? width : this.width));
    this.height = Math.max(MIN_BUFFER_DIM, Math.floor(Number.isFinite(height) ? height : this.height));

    if (this.quality !== 'fast') {
      this.syncComposerSize();
    }
  }

  public setAtmosphere(nightFactor: number, nitroFactor: number, slowMoFactor: number): void {
    this.nightFactor = clamp01(nightFactor);
    this.nitroFactor = clamp01(nitroFactor);
    this.slowMoFactor = clamp01(slowMoFactor);
    this.applyAtmosphereToPasses();
  }

  public getQuality(): QualityLevel {
    return this.quality;
  }

  public isComposerActive(): boolean {
    return (
      !this.disposed &&
      this.quality !== 'fast' &&
      this.composerReady &&
      !this.composerFailed &&
      this.composer !== null
    );
  }

  public render(): void {
    if (this.disposed) return;

    try {
      const gl = this.renderer.getContext();
      if (gl && typeof gl.isContextLost === 'function' && gl.isContextLost()) {
        return;
      }
    } catch {
      // Proceed with guarded render attempt
    }

    if (this.isComposerActive() && this.composer) {
      try {
        this.composer.render();
        return;
      } catch {
        // Gracefully degrade to direct rendering on constrained WebGL contexts
        this.composerFailed = true;
        try {
          this.renderer.setRenderTarget(null);
        } catch {
          // Ignore secondary cleanup error
        }
      }
    }

    try {
      this.renderer.render(this.scene, this.camera);
    } catch {
      // Prevent unhandled exception on severely constrained / lost WebGL contexts
    }
  }

  private disposeComposerResources(): void {
    try {
      this.renderPass?.dispose();
    } catch {
      // Ignore disposal errors
    }
    try {
      this.bloomPass?.dispose();
    } catch {
      // Ignore disposal errors
    }
    try {
      this.outputPass?.dispose();
    } catch {
      // Ignore disposal errors
    }
    try {
      this.gradePass?.dispose();
    } catch {
      // Ignore disposal errors
    }
    try {
      this.composer?.dispose();
    } catch {
      // Ignore disposal errors
    }

    this.renderPass = null;
    this.bloomPass = null;
    this.outputPass = null;
    this.gradePass = null;
    this.composer = null;
    this.composerReady = false;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.disposeComposerResources();
  }
}

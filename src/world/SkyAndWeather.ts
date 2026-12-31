import * as THREE from 'three';
import type { TimePreset } from '../types';

interface SkyPresetConfig {
  zenithColor: number;
  midColor: number;
  horizonColor: number;
  groundColor: number;
  sunColor: number;
  sunGlowIntensity: number;
  horizonGlowColor: number;
  horizonGlowStrength: number;
  starIntensity: number;
  sunDir: [number, number, number];
  sunLightColor: number;
  sunLightIntensity: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  ambientColor: number;
  ambientIntensity: number;
  fogColor: number;
  fogDensity: number;
  cloudTopColor: number;
  cloudBaseColor: number;
  cloudOpacity: number;
  nightFactor: number;
}

const PRESET_CONFIGS: Record<TimePreset, SkyPresetConfig> = {
  // GTA6 Vice coral-amber-indigo dusk over West Lake
  sunset: {
    zenithColor: 0x191847,
    midColor: 0x7b3368,
    horizonColor: 0xff7b54,
    groundColor: 0x2a1a30,
    sunColor: 0xffd384,
    sunGlowIntensity: 1.35,
    horizonGlowColor: 0xff9a5c,
    horizonGlowStrength: 0.42,
    starIntensity: 0.28,
    sunDir: [-0.82, 0.24, -0.52],
    sunLightColor: 0xffa66b,
    sunLightIntensity: 2.35,
    hemiSkyColor: 0xff8c7a,
    hemiGroundColor: 0x2a2442,
    hemiIntensity: 0.95,
    ambientColor: 0x5c3c66,
    ambientIntensity: 0.55,
    fogColor: 0x6b3b5c,
    fogDensity: 0.00145,
    cloudTopColor: 0xffb38a,
    cloudBaseColor: 0xd94b6a,
    cloudOpacity: 0.72,
    nightFactor: 0.55,
  },
  // Deep cyber-neon indigo night for Qianjiang Light Show & West Lake neon reflections
  night: {
    zenithColor: 0x060a1c,
    midColor: 0x101a42,
    horizonColor: 0x222c60,
    groundColor: 0x0d1229,
    sunColor: 0xa6cbff,
    sunGlowIntensity: 0.52,
    horizonGlowColor: 0x4658b2,
    horizonGlowStrength: 0.38,
    starIntensity: 1.0,
    sunDir: [-0.45, 0.62, 0.64],
    sunLightColor: 0x7aa2ff,
    sunLightIntensity: 0.72,
    hemiSkyColor: 0x5674c4,
    hemiGroundColor: 0x2a3458,
    hemiIntensity: 0.65,
    ambientColor: 0x5267a3,
    ambientIntensity: 0.35,
    fogColor: 0x121b3d,
    fogDensity: 0.00155,
    cloudTopColor: 0x2e3f78,
    cloudBaseColor: 0x1a234a,
    cloudOpacity: 0.46,
    nightFactor: 1.0,
  },
  // Misty Jiangnan teal-slate overcast + dynamic 3D rain streaks
  rain: {
    zenithColor: 0x1c2b36,
    midColor: 0x2f4654,
    horizonColor: 0x56737d,
    groundColor: 0x1d2b30,
    sunColor: 0xb6d4db,
    sunGlowIntensity: 0.18,
    horizonGlowColor: 0x4b7480,
    horizonGlowStrength: 0.28,
    starIntensity: 0.0,
    sunDir: [0.22, 0.86, -0.46],
    sunLightColor: 0x9fc2cc,
    sunLightIntensity: 1.05,
    hemiSkyColor: 0x6c8c99,
    hemiGroundColor: 0x25343b,
    hemiIntensity: 0.9,
    ambientColor: 0x3f5761,
    ambientIntensity: 0.65,
    fogColor: 0x3d555e,
    fogDensity: 0.0031,
    cloudTopColor: 0x566e78,
    cloudBaseColor: 0x2e3f47,
    cloudOpacity: 0.86,
    nightFactor: 0.45,
  },
  // Soft golden-rose morning mist rising over West Lake & Qiantang River
  dawn: {
    zenithColor: 0x3b6399,
    midColor: 0xc28a9e,
    horizonColor: 0xffcfa0,
    groundColor: 0x695a66,
    sunColor: 0xfff0c4,
    sunGlowIntensity: 1.15,
    horizonGlowColor: 0xffdfb3,
    horizonGlowStrength: 0.36,
    starIntensity: 0.05,
    sunDir: [0.84, 0.26, -0.47],
    sunLightColor: 0xffdfb3,
    sunLightIntensity: 2.2,
    hemiSkyColor: 0xffd2be,
    hemiGroundColor: 0x4a5759,
    hemiIntensity: 1.05,
    ambientColor: 0x8a7d8f,
    ambientIntensity: 0.52,
    fogColor: 0xdbaea0,
    fogDensity: 0.0014,
    cloudTopColor: 0xfff1dc,
    cloudBaseColor: 0xf0a899,
    cloudOpacity: 0.7,
    nightFactor: 0.15,
  },
};

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uZenithColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uSunGlowIntensity;
  uniform vec3 uHorizonGlowColor;
  uniform float uHorizonGlowStrength;
  uniform float uStarIntensity;
  uniform float uTime;

  varying vec3 vDir;

  float hash31(vec3 p) {
    p = fract(p * vec3(443.8975, 397.2973, 491.1871));
    p += dot(p.zxy, p.yxz + 19.19);
    return fract(p.x * p.y * p.z);
  }

  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;

    // Multi-stop vertical gradient
    vec3 skyColor;
    if (h >= 0.0) {
      float tMid = smoothstep(0.0, 0.24, h);
      float tZenith = smoothstep(0.16, 0.78, h);
      skyColor = mix(uHorizonColor, uMidColor, tMid);
      skyColor = mix(skyColor, uZenithColor, tZenith);
    } else {
      float tGround = smoothstep(0.0, -0.35, h);
      skyColor = mix(uHorizonColor, uGroundColor, tGround);
    }

    // Subtle atmospheric horizon haze / neon city glow band
    float horizonBand = exp(-abs(h) * 11.0);
    skyColor += uHorizonGlowColor * (horizonBand * uHorizonGlowStrength);

    // Sun / moon atmospheric scattering halo + crisp solar disc
    vec3 sDir = normalize(uSunDir);
    float sunDot = max(dot(dir, sDir), 0.0);
    float broadGlow = pow(sunDot, 7.0) * 0.42;
    float tightGlow = pow(sunDot, 64.0) * 0.65;
    float sunDisc = smoothstep(0.9986, 0.9994, sunDot) * 1.45;
    float horizonMask = smoothstep(-0.08, 0.04, h);
    skyColor += uSunColor * (broadGlow + tightGlow + sunDisc) * uSunGlowIntensity * horizonMask;

    // Subtle drifting high-altitude atmospheric wisps
    if (h > 0.03) {
      vec2 skyUv = dir.xz / (h + 0.35);
      float wisp = sin(skyUv.x * 2.4 + uTime * 0.035) * cos(skyUv.y * 2.1 - uTime * 0.025);
      float wispMask = smoothstep(0.15, 0.9, wisp) * smoothstep(0.03, 0.28, h) * (1.0 - smoothstep(0.45, 0.9, h));
      skyColor = mix(skyColor, mix(uHorizonColor, uSunColor, 0.35), wispMask * 0.09);
    }

    // Procedural twinkling stars in the upper hemisphere
    if (uStarIntensity > 0.01 && h > 0.05) {
      vec3 starGrid = floor(dir * 260.0);
      float rnd = hash31(starGrid);
      if (rnd > 0.9935) {
        vec3 cellCenter = normalize(starGrid + 0.5);
        float dist = length(dir - cellCenter) * 260.0;
        float core = smoothstep(0.42, 0.05, dist);
        float twinkle = 0.62 + 0.38 * sin(uTime * (2.0 + fract(rnd * 97.3) * 3.5) + rnd * 120.0);
        float heightFade = smoothstep(0.05, 0.32, h);
        vec3 starTint = mix(vec3(0.82, 0.9, 1.0), vec3(1.0, 0.94, 0.82), fract(rnd * 41.7));
        skyColor += starTint * core * twinkle * heightFade * uStarIntensity * 1.15;
      }
    }

    gl_FragColor = vec4(skyColor, 1.0);
  }
`;

interface CloudPuffRecord {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
  driftSpeed: number;
}

const RAIN_COUNT = 1600;
const RAIN_BOX_XZ = 112;
const RAIN_HALF_XZ = RAIN_BOX_XZ * 0.5;
const RAIN_HEIGHT = 54;
const CLOUD_SPAN = 1280;
const CLOUD_HALF_SPAN = CLOUD_SPAN * 0.5;
const SHADOW_EXTENT = 90; // 180m x 180m shadow coverage around player

function createDeterministicRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapCoord(value: number, center: number, span: number, halfSpan: number): number {
  let offset = value - center;
  offset = ((((offset + halfSpan) % span) + span) % span) - halfSpan;
  return center + offset;
}

export class SkyAndWeather {
  preset: TimePreset;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  ambientLight: THREE.AmbientLight;

  private readonly scene: THREE.Scene;
  private readonly fog: THREE.FogExp2;
  private readonly sunDir: THREE.Vector3;
  private readonly skyUniforms: {
    uZenithColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uGroundColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunGlowIntensity: { value: number };
    uHorizonGlowColor: { value: THREE.Color };
    uHorizonGlowStrength: { value: number };
    uStarIntensity: { value: number };
    uTime: { value: number };
  };
  private readonly skyDome: THREE.Mesh;

  // Stylized floating sunset clouds (2 instanced draw calls total)
  private readonly cloudTopMesh: THREE.InstancedMesh;
  private readonly cloudBaseMesh: THREE.InstancedMesh;
  private readonly cloudTopMat: THREE.MeshBasicMaterial;
  private readonly cloudBaseMat: THREE.MeshBasicMaterial;
  private readonly cloudPuffs: CloudPuffRecord[];
  private readonly cloudMatrixDummy: THREE.Object3D;

  // 3D rain particle system
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPositions: Float32Array;
  private readonly rainPosAttr: THREE.BufferAttribute;
  private readonly rainDropX: Float32Array;
  private readonly rainDropY: Float32Array;
  private readonly rainDropZ: Float32Array;
  private readonly rainSpeed: Float32Array;
  private readonly rainLength: Float32Array;

  private elapsedTime: number;
  private quality: 'high' | 'balanced' | 'fast';
  private activeRainCount: number;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.preset = 'sunset';
    this.sunDir = new THREE.Vector3(-0.82, 0.24, -0.52).normalize();
    this.elapsedTime = 0;
    this.quality = 'high';
    this.activeRainCount = RAIN_COUNT;

    // 1. Custom Gradient Sky Dome
    this.skyUniforms = {
      uZenithColor: { value: new THREE.Color(0x191847) },
      uMidColor: { value: new THREE.Color(0x7b3368) },
      uHorizonColor: { value: new THREE.Color(0xff7b54) },
      uGroundColor: { value: new THREE.Color(0x2a1a30) },
      uSunColor: { value: new THREE.Color(0xffd384) },
      uSunDir: { value: this.sunDir.clone() },
      uSunGlowIntensity: { value: 1.35 },
      uHorizonGlowColor: { value: new THREE.Color(0xff9a5c) },
      uHorizonGlowStrength: { value: 0.42 },
      uStarIntensity: { value: 0.28 },
      uTime: { value: 0 },
    };

    const skyGeo = new THREE.SphereGeometry(920, 36, 24);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -10;
    this.scene.add(this.skyDome);

    // 2. Directional Sun / Moon Light with 2048x2048 player-following shadow map
    this.sunLight = new THREE.DirectionalLight(0xffa66b, 2.35);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.left = -SHADOW_EXTENT;
    this.sunLight.shadow.camera.right = SHADOW_EXTENT;
    this.sunLight.shadow.camera.top = SHADOW_EXTENT;
    this.sunLight.shadow.camera.bottom = -SHADOW_EXTENT;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 420;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 3. Hemisphere & Ambient fill lighting
    this.hemiLight = new THREE.HemisphereLight(0xff8c7a, 0x2a2442, 0.95);
    this.scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight(0x5c3c66, 0.55);
    this.scene.add(this.ambientLight);

    // 4. Atmospheric exponential fog
    this.fog = new THREE.FogExp2(0x6b3b5c, 0.00145);
    this.scene.fog = this.fog;

    // 5. Stylized Floating Sunset Clouds (2 instanced layers: crown + glowing underside)
    this.cloudPuffs = [];
    this.cloudMatrixDummy = new THREE.Object3D();
    const rand = createDeterministicRng(40499);
    const cloudClusterCount = 26;

    for (let i = 0; i < cloudClusterCount; i++) {
      const cx = (rand() - 0.5) * CLOUD_SPAN;
      const cz = (rand() - 0.5) * CLOUD_SPAN;
      const cy = 138 + rand() * 88;
      const drift = 4.0 + rand() * 5.5;
      const baseRot = rand() * Math.PI;
      const puffCount = 3 + Math.floor(rand() * 2);

      for (let p = 0; p < puffCount; p++) {
        const spread = p === 0 ? 0 : (p - 1.5) * (20 + rand() * 14);
        this.cloudPuffs.push({
          x: cx + Math.cos(baseRot) * spread + (rand() - 0.5) * 14,
          y: cy + (p === 0 ? 4.5 : (rand() - 0.5) * 5.5),
          z: cz + Math.sin(baseRot) * spread + (rand() - 0.5) * 14,
          sx: (p === 0 ? 34 : 20) + rand() * 22,
          sy: (p === 0 ? 8.5 : 5.5) + rand() * 4.5,
          sz: (p === 0 ? 18 : 13) + rand() * 12,
          rotY: baseRot + (rand() - 0.5) * 0.4,
          driftSpeed: drift,
        });
      }
    }

    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    this.cloudTopMat = new THREE.MeshBasicMaterial({
      color: 0xffb38a,
      transparent: true,
      opacity: 0.72,
      fog: false,
      depthWrite: false,
    });
    this.cloudBaseMat = new THREE.MeshBasicMaterial({
      color: 0xd94b6a,
      transparent: true,
      opacity: 0.58,
      fog: false,
      depthWrite: false,
    });

    this.cloudTopMesh = new THREE.InstancedMesh(
      puffGeo,
      this.cloudTopMat,
      this.cloudPuffs.length,
    );
    this.cloudBaseMesh = new THREE.InstancedMesh(
      puffGeo,
      this.cloudBaseMat,
      this.cloudPuffs.length,
    );
    this.cloudTopMesh.frustumCulled = false;
    this.cloudBaseMesh.frustumCulled = false;
    this.cloudTopMesh.renderOrder = -5;
    this.cloudBaseMesh.renderOrder = -6;
    this.scene.add(this.cloudBaseMesh);
    this.scene.add(this.cloudTopMesh);

    // 6. 3D Rain Particle System (1600 dynamic streaks around player)
    this.rainDropX = new Float32Array(RAIN_COUNT);
    this.rainDropY = new Float32Array(RAIN_COUNT);
    this.rainDropZ = new Float32Array(RAIN_COUNT);
    this.rainSpeed = new Float32Array(RAIN_COUNT);
    this.rainLength = new Float32Array(RAIN_COUNT);
    this.rainPositions = new Float32Array(RAIN_COUNT * 6);

    for (let i = 0; i < RAIN_COUNT; i++) {
      this.rainDropX[i] = (rand() - 0.5) * RAIN_BOX_XZ;
      this.rainDropY[i] = rand() * RAIN_HEIGHT;
      this.rainDropZ[i] = (rand() - 0.5) * RAIN_BOX_XZ;
      this.rainSpeed[i] = 32 + rand() * 15;
      this.rainLength[i] = 1.15 + rand() * 1.05;
    }

    const rainGeo = new THREE.BufferGeometry();
    this.rainPosAttr = new THREE.BufferAttribute(this.rainPositions, 3);
    this.rainPosAttr.setUsage(THREE.DynamicDrawUsage);
    rainGeo.setAttribute('position', this.rainPosAttr);

    const rainMat = new THREE.LineBasicMaterial({
      color: 0xc2e6f2,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);

    // Apply default 'sunset' preset & initialize transforms
    this.setPreset('sunset');
    this.setQuality(this.quality);
    this.updateShadowTarget(0, 0);
    this.syncCloudInstances(0, 0);
    this.updateRain(0, 0, 0);
  }

  /**
   * Scales directional shadow casting, rain streak density, and cloud layers
   * for smooth performance across high-end GPUs and software WebGL.
   */
  public setQuality(quality: 'high' | 'balanced' | 'fast'): void {
    this.quality = quality;
    if (quality === 'high') {
      this.sunLight.castShadow = true;
      this.activeRainCount = RAIN_COUNT;
      this.cloudBaseMesh.visible = true;
    } else if (quality === 'balanced') {
      this.sunLight.castShadow = true;
      this.activeRainCount = Math.floor(RAIN_COUNT * 0.5);
      this.cloudBaseMesh.visible = true;
    } else {
      // 'fast': disable dynamic directional shadows & trim weather overdraw for max FPS
      this.sunLight.castShadow = false;
      this.activeRainCount = Math.floor(RAIN_COUNT * 0.35);
      this.cloudBaseMesh.visible = false;
    }
    this.rainLines.geometry.setDrawRange(0, this.activeRainCount * 2);
  }

  /**
   * Configures vivid, atmospheric sky, lighting, fog, clouds, and weather
   * for the chosen time/weather preset.
   */
  setPreset(preset: TimePreset): void {
    this.preset = preset;
    const cfg = PRESET_CONFIGS[preset];

    this.sunDir.set(cfg.sunDir[0], cfg.sunDir[1], cfg.sunDir[2]).normalize();

    this.skyUniforms.uZenithColor.value.setHex(cfg.zenithColor);
    this.skyUniforms.uMidColor.value.setHex(cfg.midColor);
    this.skyUniforms.uHorizonColor.value.setHex(cfg.horizonColor);
    this.skyUniforms.uGroundColor.value.setHex(cfg.groundColor);
    this.skyUniforms.uSunColor.value.setHex(cfg.sunColor);
    this.skyUniforms.uSunDir.value.copy(this.sunDir);
    this.skyUniforms.uSunGlowIntensity.value = cfg.sunGlowIntensity;
    this.skyUniforms.uHorizonGlowColor.value.setHex(cfg.horizonGlowColor);
    this.skyUniforms.uHorizonGlowStrength.value = cfg.horizonGlowStrength;
    this.skyUniforms.uStarIntensity.value = cfg.starIntensity;

    this.sunLight.color.setHex(cfg.sunLightColor);
    this.sunLight.intensity = cfg.sunLightIntensity;

    this.hemiLight.color.setHex(cfg.hemiSkyColor);
    this.hemiLight.groundColor.setHex(cfg.hemiGroundColor);
    this.hemiLight.intensity = cfg.hemiIntensity;

    this.ambientLight.color.setHex(cfg.ambientColor);
    this.ambientLight.intensity = cfg.ambientIntensity;

    this.fog.color.setHex(cfg.fogColor);
    this.fog.density = cfg.fogDensity;

    this.cloudTopMat.color.setHex(cfg.cloudTopColor);
    this.cloudTopMat.opacity = cfg.cloudOpacity;
    this.cloudBaseMat.color.setHex(cfg.cloudBaseColor);
    this.cloudBaseMat.opacity = cfg.cloudOpacity * 0.82;

    this.rainLines.visible = preset === 'rain';

    // Re-align directional sun position with current shadow target
    const tx = this.sunLight.target.position.x;
    const tz = this.sunLight.target.position.z;
    this.updateShadowTarget(tx, tz);
  }

  /**
   * Returns 0..1 night emissive multiplier:
   * sunset: 0.55, night: 1.0, rain: 0.45, dawn: 0.15
   */
  getNightFactor(): number {
    return PRESET_CONFIGS[this.preset].nightFactor;
  }

  /**
   * Keeps the 180m directional shadow frustum smoothly centered on the player.
   */
  updateShadowTarget(x: number, z: number): void {
    // Snap slightly to reduce shadow-edge shimmer during slow motion
    const snap = 0.25;
    const sx = Math.round(x / snap) * snap;
    const sz = Math.round(z / snap) * snap;

    this.sunLight.target.position.set(sx, 0, sz);
    this.sunLight.position.set(
      sx + this.sunDir.x * 185,
      Math.max(25, this.sunDir.y * 185),
      sz + this.sunDir.z * 185,
    );
    this.sunLight.target.updateMatrixWorld();
  }

  /**
   * Advances sky shader time, drifts stylized clouds, tracks shadow camera,
   * and animates dynamic 3D rain streaks around (focusX, focusZ).
   */
  update(dt: number, focusX: number, focusZ: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    this.elapsedTime += safeDt;
    this.skyUniforms.uTime.value = this.elapsedTime;

    // Keep sky dome centered on camera/player focus so horizon stays infinite
    this.skyDome.position.set(focusX, 0, focusZ);

    // Follow player with shadow frustum
    this.updateShadowTarget(focusX, focusZ);

    // Drift stylized clouds gently across West Lake sky
    const windMul = this.preset === 'rain' ? 2.1 : 1.0;
    for (let i = 0; i < this.cloudPuffs.length; i++) {
      const c = this.cloudPuffs[i];
      c.x += c.driftSpeed * windMul * safeDt;
      c.z += c.driftSpeed * 0.22 * windMul * safeDt;
    }
    this.syncCloudInstances(focusX, focusZ);

    // Animate 3D rain streaks when in 'rain' preset
    if (this.rainLines.visible) {
      this.updateRain(safeDt, focusX, focusZ);
    }
  }

  private syncCloudInstances(focusX: number, focusZ: number): void {
    const dummy = this.cloudMatrixDummy;
    const puffs = this.cloudPuffs;
    const updateBase = this.cloudBaseMesh.visible;

    for (let i = 0; i < puffs.length; i++) {
      const c = puffs[i];
      const wx = wrapCoord(c.x, focusX, CLOUD_SPAN, CLOUD_HALF_SPAN);
      const wz = wrapCoord(c.z, focusZ, CLOUD_SPAN, CLOUD_HALF_SPAN);

      // Upper crown puff
      dummy.position.set(wx, c.y, wz);
      dummy.rotation.set(0, c.rotY, 0);
      dummy.scale.set(c.sx, c.sy, c.sz);
      dummy.updateMatrix();
      this.cloudTopMesh.setMatrixAt(i, dummy.matrix);

      // Lower sunset-lit underside puff (slightly wider & lower)
      if (updateBase) {
        dummy.position.set(wx + 2.5, c.y - c.sy * 0.42, wz + 1.5);
        dummy.scale.set(c.sx * 1.06, c.sy * 0.65, c.sz * 1.04);
        dummy.updateMatrix();
        this.cloudBaseMesh.setMatrixAt(i, dummy.matrix);
      }
    }

    this.cloudTopMesh.instanceMatrix.needsUpdate = true;
    if (updateBase) {
      this.cloudBaseMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateRain(dt: number, focusX: number, focusZ: number): void {
    const windX = -4.2;
    const windZ = 1.8;
    const pos = this.rainPositions;
    const count = this.activeRainCount;

    for (let i = 0; i < count; i++) {
      const speed = this.rainSpeed[i];
      const len = this.rainLength[i];

      let rx = this.rainDropX[i] + windX * dt;
      let ry = this.rainDropY[i] - speed * dt;
      let rz = this.rainDropZ[i] + windZ * dt;

      if (ry < 0) {
        ry += RAIN_HEIGHT;
      }

      rx = wrapCoord(rx, focusX, RAIN_BOX_XZ, RAIN_HALF_XZ);
      rz = wrapCoord(rz, focusZ, RAIN_BOX_XZ, RAIN_HALF_XZ);

      this.rainDropX[i] = rx;
      this.rainDropY[i] = ry;
      this.rainDropZ[i] = rz;

      const tailFactor = len / speed;
      const base = i * 6;
      // Head of raindrop streak
      pos[base] = rx;
      pos[base + 1] = ry;
      pos[base + 2] = rz;
      // Tail of slanted raindrop streak
      pos[base + 3] = rx - windX * tailFactor;
      pos[base + 4] = ry + len;
      pos[base + 5] = rz - windZ * tailFactor;
    }

    this.rainPosAttr.needsUpdate = true;
  }

  dispose(): void {
    this.scene.remove(this.skyDome);
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();

    this.scene.remove(this.cloudTopMesh);
    this.scene.remove(this.cloudBaseMesh);
    this.cloudTopMesh.geometry.dispose();
    this.cloudTopMat.dispose();
    this.cloudBaseMat.dispose();

    this.scene.remove(this.rainLines);
    this.rainLines.geometry.dispose();
    (this.rainLines.material as THREE.Material).dispose();

    this.scene.remove(this.sunLight);
    this.scene.remove(this.sunLight.target);
    this.scene.remove(this.hemiLight);
    this.scene.remove(this.ambientLight);
  }
}

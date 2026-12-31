import * as THREE from 'three';
import type { TimePreset } from '../types';
import { WATER_LEVEL } from './hangzhouData';

interface WaterPresetPalette {
  sunDir: readonly [number, number, number];
  sunColor: number;
  sunIntensity: number;
  skyZenith: number;
  skyMid: number;
  skyHorizon: number;
  horizonGlow: number;
  deepColor: number;
  shallowColor: number;
  foamColor: number;
  rainFactor: number;
  nightFactor: number;
}

/**
 * Weather & time-of-day water palettes synchronized with SkyAndWeather.ts
 * for West Lake (西湖) and Qiantang River (钱塘江).
 */
const WATER_PRESETS: Record<TimePreset, WaterPresetPalette> = {
  // GTA6 Vice coral-gold sunset over West Lake & Qiantang River
  sunset: {
    sunDir: [-0.82, 0.24, -0.52],
    sunColor: 0xffd27d,
    sunIntensity: 1.75,
    skyZenith: 0x191847,
    skyMid: 0x7b3368,
    skyHorizon: 0xff7b54,
    horizonGlow: 0xffa666,
    deepColor: 0x052836,
    shallowColor: 0x0e6366,
    foamColor: 0xffc6a8,
    rainFactor: 0.0,
    nightFactor: 0.42,
  },
  // Deep cyber-neon indigo night with silvery moonlight & skyline neon bands
  night: {
    sunDir: [-0.45, 0.62, 0.64],
    sunColor: 0x9cd6ff,
    sunIntensity: 1.05,
    skyZenith: 0x060a1c,
    skyMid: 0x101a42,
    skyHorizon: 0x243470,
    horizonGlow: 0x3b66b8,
    deepColor: 0x031220,
    shallowColor: 0x09404b,
    foamColor: 0x6ea8cc,
    rainFactor: 0.0,
    nightFactor: 1.0,
  },
  // Misty Jiangnan silvery-teal rain with animated concentric raindrop ripples
  rain: {
    sunDir: [0.22, 0.86, -0.46],
    sunColor: 0xc2dfe8,
    sunIntensity: 0.42,
    skyZenith: 0x1c2b36,
    skyMid: 0x2f4654,
    skyHorizon: 0x678a94,
    horizonGlow: 0x5c8996,
    deepColor: 0x07242b,
    shallowColor: 0x155256,
    foamColor: 0x95b8c0,
    rainFactor: 1.0,
    nightFactor: 0.48,
  },
  // Warm rose-gold Jiangnan morning mist rising over jade-emerald waters
  dawn: {
    sunDir: [0.84, 0.26, -0.47],
    sunColor: 0xfff0c4,
    sunIntensity: 1.55,
    skyZenith: 0x3b6399,
    skyMid: 0xc28a9e,
    skyHorizon: 0xffcfa0,
    horizonGlow: 0xffe0b8,
    deepColor: 0x083b45,
    shallowColor: 0x1a7a70,
    foamColor: 0xffead9,
    rainFactor: 0.0,
    nightFactor: 0.12,
  },
};

const WATER_VERTEX_SHADER = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uIsRiver;
uniform float uRainFactor;

varying vec3 vWorldPos;
varying vec2 vWaveSlope;
varying float vWaveHeight;

#include <fog_pars_vertex>

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vec2 p = worldPos.xz;

  // River flows briskly along Z; West Lake breathes with gentle serene ripples
  float speedScale = mix(1.0, 1.65, uIsRiver);
  float ampScale = mix(0.030, 0.095, uIsRiver) * (1.0 + uRainFactor * 0.25);
  float t = uTime * speedScale;

  // Four non-orthogonal directional swells in world space (zero UV/scale distortion)
  vec2 d1 = normalize(mix(vec2(0.86, 0.51), vec2(0.22, 0.97), uIsRiver));
  vec2 d2 = normalize(mix(vec2(-0.62, 0.78), vec2(-0.30, 0.95), uIsRiver));
  vec2 d3 = normalize(mix(vec2(0.31, -0.95), vec2(0.54, 0.84), uIsRiver));
  vec2 d4 = normalize(mix(vec2(-0.91, -0.41), vec2(-0.66, 0.75), uIsRiver));

  float f1 = 0.095;
  float f2 = 0.165;
  float f3 = 0.285;
  float f4 = 0.460;

  float p1 = dot(p, d1) * f1 + t * 1.05;
  float p2 = dot(p, d2) * f2 + t * 1.38;
  float p3 = dot(p, d3) * f3 - t * 1.72;
  float p4 = dot(p, d4) * f4 + t * 2.15;

  float a1 = 0.44;
  float a2 = 0.28;
  float a3 = 0.17;
  float a4 = 0.11;

  float h =
    sin(p1) * a1 +
    sin(p2) * a2 +
    sin(p3) * a3 +
    sin(p4) * a4;

  // Analytical horizontal slope (dh/dx, dh/dz)
  vec2 slope = (
    d1 * (f1 * a1 * cos(p1)) +
    d2 * (f2 * a2 * cos(p2)) +
    d3 * (f3 * a3 * cos(p3)) +
    d4 * (f4 * a4 * cos(p4))
  ) * ampScale;

  worldPos.y += h * ampScale;

  vWorldPos = worldPos.xyz;
  vWaveSlope = slope;
  vWaveHeight = h;

  vec4 mvPosition = viewMatrix * worldPos;
  gl_Position = projectionMatrix * mvPosition;

  #include <fog_vertex>
}
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uIsRiver;
uniform float uWaterLevel;
uniform vec3 uCameraPos;

uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunIntensity;

uniform vec3 uSkyZenith;
uniform vec3 uSkyMid;
uniform vec3 uSkyHorizon;
uniform vec3 uHorizonGlow;

uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uFoamColor;

uniform float uRainFactor;
uniform float uNightFactor;

varying vec3 vWorldPos;
varying vec2 vWaveSlope;
varying float vWaveHeight;

#include <fog_pars_fragment>

// Fast, artifact-free 2D -> 2D hash for procedural raindrop cells & city lights
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

/**
 * Analytical multi-octave directional wave gradient with golden-angle rotation
 * and subtle domain warping — silky smooth, crisp, zero tiling artifacts.
 */
vec3 computeAnalyticalWaveNormal(vec2 pos, float t, float isRiver, float distFade, float rain) {
  // River advection pushes ripples down the Qiantang channel
  vec2 flowPos = pos + vec2(0.0, -t * 1.35) * isRiver;
  float riverChop = mix(1.0, 1.38, isRiver);
  float rainChop = 1.0 + rain * 0.22;

  vec2 grad = vWaveSlope * 0.75;
  vec2 dir = normalize(mix(vec2(0.84, 0.54), vec2(0.24, 0.97), isRiver));

  // Golden-angle rotation matrix prevents repeating periodic grids at any scale
  mat2 goldenRot = mat2(-0.7373688, -0.6754903, 0.6754903, -0.7373688);

  float freq = 0.14;
  float amp = 0.042 * riverChop * rainChop;
  float speed = mix(0.88, 1.42, isRiver);

  for (int i = 0; i < 7; i++) {
    // Attenuate higher octaves with camera distance to eliminate distant aliasing
    float octFade = mix(1.0, distFade, clamp(float(i) / 5.0, 0.0, 1.0));

    // Domain-warp phase by lower-octave slope for crisp, liquid trochoidal crests
    vec2 warpedPos = flowPos + grad * 0.55;
    float phase = dot(warpedPos, dir) * freq + t * speed + float(i) * 1.618;

    float c = cos(phase);
    float s = sin(phase);
    // Sharpen wave crests gently using crest modulation
    float crestBoost = 1.0 + 0.28 * s;

    grad += dir * (c * freq * amp * crestBoost * octFade);

    // River waves bias slightly more toward cross-channel chop on fine octaves
    dir = normalize(goldenRot * dir + vec2(0.0, 0.16 * isRiver));
    freq *= 1.63;
    amp *= 0.58;
    speed *= 1.19;
  }

  return normalize(vec3(-grad.x, 1.0, -grad.y));
}

/**
 * Single layer of expanding concentric raindrop ripple rings using a clipping-free
 * 2x2 neighborhood search (drop jitter <= 0.22, max radius <= 0.68 < 0.75).
 * Returns vec3(dH/dx, dH/dz, ringHighlight).
 */
vec3 rainRippleLayer(vec2 p, float scale, float t, float speedBase) {
  vec2 gp = p * scale;
  vec2 base = floor(gp - 0.5);

  vec2 totalGrad = vec2(0.0);
  float totalHighlight = 0.0;

  for (int iy = 0; iy < 2; iy++) {
    for (int ix = 0; ix < 2; ix++) {
      vec2 cell = base + vec2(float(ix), float(iy));
      vec2 rnd = hash22(cell);
      float lifeSpeed = speedBase + rnd.x * 0.45;
      float cycle = t * lifeSpeed + rnd.y * 7.13;
      float epoch = floor(cycle);
      float age = fract(cycle);

      // Re-jitter drop center every splash cycle so rings never repeat in the same spot
      vec2 dropRnd = hash22(cell + epoch * 17.31);
      vec2 center = cell + vec2(0.5) + (dropRnd - 0.5) * 0.44;

      vec2 delta = gp - center;
      float dist = length(delta);
      float radius = age * 0.66;
      float ringDelta = dist - radius;

      // Smooth fade-in and fade-out over the drop lifetime
      float envelope = smoothstep(0.0, 0.08, age) * (1.0 - age) * (1.0 - age);
      // Concentric multi-crest packet localized around expanding radius
      float packet = exp(-ringDelta * ringDelta * 72.0) * smoothstep(0.68, 0.02, dist);
      float radialSlope = cos(ringDelta * 34.0) * packet * envelope;
      float crestRing = max(sin(ringDelta * 34.0), 0.0) * packet * envelope;

      vec2 radialDir = delta / max(dist, 0.001);
      totalGrad += radialDir * radialSlope;
      totalHighlight += crestRing;
    }
  }

  return vec3(totalGrad, totalHighlight);
}

/**
 * Dual rotated layers of concentric raindrop ripples across the water surface.
 */
vec3 computeRainRipples(vec2 pos, float t, float rainStrength, float distFade) {
  if (rainStrength <= 0.001 || distFade <= 0.001) {
    return vec3(0.0);
  }

  mat2 rot37 = mat2(0.7986355, -0.6018150, 0.6018150, 0.7986355);
  mat2 invRot37 = mat2(0.7986355, 0.6018150, -0.6018150, 0.7986355);

  vec3 layerA = rainRippleLayer(pos, 0.48, t, 0.85);
  vec3 layerB = rainRippleLayer(rot37 * (pos + vec2(19.3, -11.7)), 0.76, t + 1.37, 1.12);

  // Rotate layerB gradient back into world XZ space
  vec2 gradB = invRot37 * layerB.xy;
  vec2 grad = (layerA.xy * 0.24 + gradB * 0.18) * rainStrength * distFade;
  float highlight = (layerA.z * 0.55 + layerB.z * 0.45) * rainStrength * distFade;

  return vec3(grad, highlight);
}

/**
 * Hangzhou geography-aware shoreline proximity factor [0 = deep basin, 1 = shoreline/bridge].
 */
float computeShoreFactor(vec2 p, float isRiver) {
  if (isRiver > 0.5) {
    // Qiantang River seawalls sit at x = 368 and x = 438 (center x = 403, half-width = 35)
    float bankDist = abs(p.x - 403.0);
    float bankShore = smoothstep(25.0, 35.5, bankDist);
    // Subtle wake near Qiantang River Bridges (z = 185 and z = -165)
    float bridgeN = 1.0 - smoothstep(6.0, 18.0, abs(p.y + 165.0));
    float bridgeS = 1.0 - smoothstep(7.0, 20.0, abs(p.y - 185.0));
    return clamp(max(bankShore, max(bridgeN, bridgeS) * 0.45), 0.0, 1.0);
  } else {
    // West Lake ellipse centered at (-188, -32) with radii (165, 158)
    vec2 lakeUv = (p - vec2(-188.0, -32.0)) / vec2(165.0, 158.0);
    float outerEdge = smoothstep(0.76, 1.01, length(lakeUv));

    // Solitary Hill Island around (-175, -135), radii (48, 28)
    vec2 islandUv = (p - vec2(-175.0, -135.0)) / vec2(48.0, 28.0);
    float islandEdge = 1.0 - smoothstep(0.95, 1.28, length(islandUv));

    // Broken Bridge / Bai Causeway (z = -135, x in [-190, 10])
    float baiMask = step(-192.0, p.x) * step(p.x, 12.0);
    float baiEdge = (1.0 - smoothstep(6.0, 16.0, abs(p.y + 135.0))) * baiMask * 0.65;

    // Su Causeway (x = -245, z in [-230, 180])
    float suMask = step(-230.0, p.y) * step(p.y, 180.0);
    float suEdge = (1.0 - smoothstep(6.0, 16.0, abs(p.x + 245.0))) * suMask * 0.65;

    return clamp(max(max(outerEdge, islandEdge), max(baiEdge, suEdge)), 0.0, 1.0);
  }
}

/**
 * Sky reflection color sampled analytically along reflection ray R,
 * matching SkyAndWeather.ts gradients + drifting high-altitude wisps.
 */
vec3 sampleSkyReflection(vec3 R, float t) {
  float h = max(R.y, 0.0);

  float tMid = smoothstep(0.0, 0.26, h);
  float tZenith = smoothstep(0.16, 0.78, h);

  vec3 sky = mix(uSkyHorizon, uSkyMid, tMid);
  sky = mix(sky, uSkyZenith, tZenith);

  // Horizon atmospheric glow band
  float horizonBand = exp(-h * 9.5);
  sky += uHorizonGlow * (horizonBand * 0.42);

  // Subtle reflected cloud wisps so wide water surfaces feel alive
  vec2 cloudUv = R.xz / (h + 0.32);
  float wisp = sin(cloudUv.x * 2.1 + t * 0.04) * cos(cloudUv.y * 1.9 - t * 0.03);
  float wispMask = smoothstep(0.15, 0.88, wisp) * smoothstep(0.03, 0.25, h) * (1.0 - smoothstep(0.42, 0.88, h));
  sky = mix(sky, mix(uSkyHorizon, uSunColor, 0.35), wispMask * 0.14);

  return sky;
}

/**
 * Night & twilight Hangzhou skyline neon reflections:
 * - Qiantang River: Qianjiang New City CBD Light Show (Golden Globe, Grand Theatre,
 *   Civic Center coral/gold/cyan LED columns) + Olympic Big Lotus Stadium on east bank!
 * - West Lake: Hubin In77 neon shore (coral/cyan/gold) + Leifeng Pagoda warm gold shimmer!
 */
vec3 computeCityNeonReflections(vec2 p, vec3 N, vec3 V, float fresnel, float t, float isRiver, float night) {
  if (night <= 0.02) {
    return vec3(0.0);
  }

  // Palette inspired by Hangzhou Vice neon skyline
  vec3 neonCoral  = vec3(1.00, 0.26, 0.44);
  vec3 neonGold   = vec3(1.00, 0.72, 0.20);
  vec3 neonCyan   = vec3(0.10, 0.90, 0.96);
  vec3 neonViolet = vec3(0.56, 0.30, 1.00);

  // Wave distortion creates liquid vertical shimmering reflection bars
  float rippleWarp = N.x * 16.0 + N.z * 11.0;
  float shimmerBars =
    0.55 +
    0.45 * sin(p.x * 1.35 + N.z * 22.0 + t * 2.4) *
           cos(p.y * 0.95 - N.x * 18.0 - t * 1.8);
  float sparkGlint = smoothstep(0.32, 0.92, shimmerBars);

  vec3 neonTotal = vec3(0.0);

  if (isRiver > 0.5) {
    // --- Qiantang River: Qianjiang CBD west bank (x ~ 368) & Big Lotus east bank (x ~ 438) ---
    float zCoord = p.y + rippleWarp * 0.75;
    float colId = floor(zCoord * 0.085);
    float colLocal = fract(zCoord * 0.085);
    float colRnd = hash21(vec2(colId, 3.7));
    float colMask = smoothstep(0.08, 0.48, colLocal) * (1.0 - smoothstep(0.52, 0.92, colLocal));

    // Gently animated Qianjiang Light Show color wave along the riverfront
    float showPhase = sin(zCoord * 0.022 - t * 0.55 + colRnd * 6.2831);
    vec3 cbdColor = mix(neonCyan, neonCoral, smoothstep(-0.6, 0.6, showPhase));
    cbdColor = mix(cbdColor, neonGold, smoothstep(0.55, 0.92, colRnd));

    // Reach across river from west bank CBD (x = 368 -> 435)
    float westReach = exp(-max(p.x - 368.0, 0.0) * 0.024);
    neonTotal += cbdColor * colMask * westReach * (0.35 + 0.85 * sparkGlint) * 0.78;

    // Iconic landmark reflection accents along Qiantang River:
    // 1. InterContinental Golden Globe at z = -22 (molten gold pillar)
    float dGlobe = (p.y + 22.0 + N.x * 8.0) * 0.042;
    float globeBand = exp(-(dGlobe * dGlobe)) * westReach;
    neonTotal += neonGold * globeBand * (0.55 + 0.95 * sparkGlint) * 0.85;

    // 2. Hangzhou Grand Theatre at z = +74 (electric crescent cyan)
    float dTheatre = (p.y - 74.0 + N.x * 8.0) * 0.045;
    float theatreBand = exp(-(dTheatre * dTheatre)) * westReach;
    neonTotal += neonCyan * theatreBand * (0.50 + 0.90 * sparkGlint) * 0.72;

    // 3. Civic Center at z = -125 (vibrant coral-violet)
    float dCivic = (p.y + 125.0 + N.x * 7.0) * 0.038;
    float civicBand = exp(-(dCivic * dCivic)) * westReach;
    neonTotal += mix(neonCoral, neonViolet, 0.35) * civicBand * (0.45 + 0.85 * sparkGlint) * 0.62;

    // 4. Olympic Big Lotus Stadium on east bank (x ~ 438, z ~ +10)
    float eastReach = exp(-max(438.0 - p.x, 0.0) * 0.030);
    float dLotus = (p.y - 10.0 - N.x * 9.0) * 0.032;
    float lotusBand = exp(-(dLotus * dLotus)) * eastReach;
    float lotusPulse = 0.72 + 0.28 * sin(t * 1.15 + p.y * 0.06);
    vec3 lotusColor = mix(neonCyan, neonViolet, 0.5 + 0.5 * sin(t * 0.45));
    neonTotal += lotusColor * lotusBand * lotusPulse * (0.50 + 0.90 * sparkGlint) * 0.75;
  } else {
    // --- West Lake: Hubin In77 East Shore (x -> -25) & Leifeng Pagoda South Shore ---
    float hubinReach = smoothstep(-155.0, -24.0, p.x);
    float zCoord = p.y + rippleWarp * 0.65;
    float bandId = floor(zCoord * 0.075);
    float bandLocal = fract(zCoord * 0.075);
    float bandRnd = hash21(vec2(bandId, 9.1));
    float bandMask = smoothstep(0.10, 0.45, bandLocal) * (1.0 - smoothstep(0.55, 0.90, bandLocal));

    vec3 hubinColor = mix(neonCoral, neonCyan, step(0.45, bandRnd));
    hubinColor = mix(hubinColor, neonGold, smoothstep(0.68, 0.96, bandRnd));

    neonTotal += hubinColor * bandMask * hubinReach * (0.30 + 0.85 * sparkGlint) * 0.68;

    // Leifeng Pagoda warm golden reflection pillar on south West Lake (x ~ -128, z > 20)
    float dLeifeng = (p.x + 128.0 + N.z * 10.0) * 0.036;
    float leifengX = exp(-(dLeifeng * dLeifeng));
    float leifengZ = smoothstep(-10.0, 128.0, p.y);
    neonTotal += neonGold * leifengX * leifengZ * (0.48 + 0.88 * sparkGlint) * 0.74;

    // Broken Bridge & Beishan Street warm lantern glow along north shore (z < -80)
    float northReach = smoothstep(-75.0, -142.0, p.y) * smoothstep(-210.0, -40.0, p.x);
    float lanternWave = 0.5 + 0.5 * sin(p.x * 0.28 + N.z * 14.0);
    neonTotal += mix(neonGold, neonCoral, 0.30) * northReach * lanternWave * (0.35 + 0.65 * sparkGlint) * 0.42;
  }

  // Grazing view angles stretch and amplify neon water reflections
  float viewBoost = mix(0.28, 1.15, fresnel) * (1.0 - smoothstep(0.55, 0.95, abs(V.y)));
  return neonTotal * night * viewBoost;
}

void main() {
  vec3 toCam = uCameraPos - vWorldPos;
  float camDist = length(toCam);
  vec3 V = toCam / max(camDist, 0.001);

  // Smooth distance anti-aliasing for micro-ripples & raindrops
  float normalDistFade = 1.0 / (1.0 + camDist * 0.011);
  float rainDistFade = 1.0 - smoothstep(42.0, 130.0, camDist);

  // 1. Analytical multi-octave directional wave normal
  vec3 N = computeAnalyticalWaveNormal(vWorldPos.xz, uTime, uIsRiver, normalDistFade, uRainFactor);

  // 2. Concentric expanding raindrop ripple rings when uRainFactor is active (> 0.5 full strength)
  float rainStrength = smoothstep(0.05, 0.55, uRainFactor);
  vec3 rainData = computeRainRipples(vWorldPos.xz, uTime, rainStrength, rainDistFade);
  N = normalize(vec3(N.x - rainData.x, N.y, N.z - rainData.y));

  // Ensure normal faces upward toward camera hemisphere
  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  vec3 R = reflect(-V, N);
  R.y = max(R.y, 0.005);

  // 3. Schlick Fresnel factor (grazing = vivid sky reflection, steep = Jiangnan jade depth)
  float fresnel = 0.035 + 0.965 * pow(max(1.0 - NdotV, 0.0001), 4.1);

  // 4. Jiangnan jade-emerald water body & shallow shoreline / caustic depth tint
  float shoreFactor = computeShoreFactor(vWorldPos.xz, uIsRiver);

  // Subtle animated underwater jade caustic shimmer visible when looking downward
  float causticA = sin(vWorldPos.x * 0.42 + uTime * 0.95 + N.z * 3.5);
  float causticB = cos(vWorldPos.z * 0.38 - uTime * 0.82 - N.x * 3.5);
  float caustic = smoothstep(0.25, 0.95, 0.5 + 0.5 * causticA * causticB) * (1.0 - fresnel) * normalDistFade;

  float shallowBlend = clamp(shoreFactor * 0.72 + (1.0 - fresnel) * 0.32, 0.0, 1.0);
  vec3 waterBody = mix(uDeepColor, uShallowColor, shallowBlend);
  waterBody += uShallowColor * caustic * 0.24;

  // Backlit emerald subsurface scattering through sunlit / moonlit wave crests
  vec3 L = uSunDir / max(length(uSunDir), 0.001);
  vec3 sssRaw = -L + N * 0.55;
  vec3 sssDir = sssRaw / max(length(sssRaw), 0.001);
  float sssView = pow(max(dot(V, sssDir), 0.0001), 3.0);
  float crestMask = clamp(vWaveHeight * 0.5 + 0.5, 0.0, 1.0);
  vec3 sssTint = mix(uShallowColor, uSunColor, 0.35);
  waterBody += sssTint * sssView * crestMask * (0.16 + 0.14 * uIsRiver) * clamp(uSunIntensity, 0.25, 1.5);

  // 5. Sky Fresnel reflection
  vec3 skyRefl = sampleSkyReflection(R, uTime);
  vec3 color = mix(waterBody, skyRefl, clamp(fresnel * 0.94, 0.0, 0.96));

  // 6. Sun / Moon Specular Glitter Trail (sparkling golden trail or silvery-cyan moonlight)
  vec3 halfVec = L + V;
  vec3 H = halfVec / max(length(halfVec), 0.001);
  float NdotH = max(dot(N, H), 0.0);
  float RdotL = max(dot(R, L), 0.0);

  float rainSoften = mix(1.0, 0.38, uRainFactor);
  // Crisp dancing diamond sparkles along the water reflection path
  float glitterCore = pow(max(NdotH, 0.0001), 340.0) * 3.6;
  // Mid-frequency shimmering highlights
  float glitterMid = pow(max(NdotH, 0.0001), 64.0) * 0.85;
  // Broad glowing horizon reflection path across the lake/river
  float glitterTrail = pow(max(RdotL, 0.0001), 15.0) * 0.42 * smoothstep(-0.05, 0.25, L.y);

  color += uSunColor * (glitterCore + glitterMid + glitterTrail) * uSunIntensity * rainSoften;

  // 7. City Neon Skyline Reflection Shimmer (Qianjiang Light Show, Big Lotus, Hubin, Leifeng)
  color += computeCityNeonReflections(vWorldPos.xz, N, V, fresnel, uTime, uIsRiver, uNightFactor);

  // 8. Delicate shoreline foam, Qiantang current streaks, & raindrop impact glint
  float shoreRipple = 0.5 + 0.5 * sin(shoreFactor * 26.0 - uTime * 2.6 + N.x * 5.0);
  float shoreFoam = smoothstep(0.80, 0.99, shoreFactor) * shoreRipple * 0.32;

  float riverFoam =
    uIsRiver *
    smoothstep(0.58, 0.95, crestMask) *
    smoothstep(0.10, 0.32, length(N.xz)) *
    0.16 *
    normalDistFade;

  float rainGlint = rainData.z * 0.30 * rainStrength;
  color += uFoamColor * (shoreFoam + riverFoam + rainGlint);

  // Subtle height-relative depth darkening if vertex sits below nominal WATER_LEVEL
  float levelDelta = clamp((vWorldPos.y - uWaterLevel) * 2.5, -0.15, 0.15);
  color *= 1.0 + levelDelta * 0.25;

  // Grazing angles become nearly opaque mirror-like; steep angles keep slight jade translucency
  float alpha = clamp(mix(0.87, 0.99, fresnel) + shoreFoam * 0.25, 0.86, 0.99);

  gl_FragColor = vec4(color, alpha);

  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

interface WaterMaterialState {
  initialized: boolean;
  lastElapsed: number;
  targetSunDir: THREE.Vector3;
  targetColor: THREE.Color;
}

/**
 * Creates a custom WebGL2-safe GLSL Fresnel reflective water ShaderMaterial
 * tailored for West Lake (isRiver = false) and Qiantang River (isRiver = true).
 */
export function createHangzhouWaterMaterial(isRiver = false): THREE.ShaderMaterial {
  const initial = WATER_PRESETS.sunset;
  const sunDir = new THREE.Vector3(
    initial.sunDir[0],
    initial.sunDir[1],
    initial.sunDir[2],
  ).normalize();

  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0.0 },
      uIsRiver: { value: isRiver ? 1.0 : 0.0 },
      uWaterLevel: { value: WATER_LEVEL },
      uCameraPos: { value: new THREE.Vector3(0, 12, 0) },

      uSunDir: { value: sunDir },
      uSunColor: { value: new THREE.Color(initial.sunColor) },
      uSunIntensity: { value: initial.sunIntensity },

      uSkyZenith: { value: new THREE.Color(initial.skyZenith) },
      uSkyMid: { value: new THREE.Color(initial.skyMid) },
      uSkyHorizon: { value: new THREE.Color(initial.skyHorizon) },
      uHorizonGlow: { value: new THREE.Color(initial.horizonGlow) },

      uDeepColor: { value: new THREE.Color(initial.deepColor) },
      uShallowColor: { value: new THREE.Color(initial.shallowColor) },
      uFoamColor: { value: new THREE.Color(initial.foamColor) },

      uRainFactor: { value: initial.rainFactor },
      uNightFactor: { value: initial.nightFactor },
    },
  ]);

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
    fog: true,
    toneMapped: true,
  });

  const state: WaterMaterialState = {
    initialized: false,
    lastElapsed: 0,
    targetSunDir: new THREE.Vector3(),
    targetColor: new THREE.Color(),
  };
  material.userData._hangzhouWaterState = state;

  return material;
}

/**
 * Updates animated time, camera position, and smooth weather/time-of-day
 * lighting & reflection uniforms for a Hangzhou water ShaderMaterial.
 */
export function updateHangzhouWaterUniforms(
  mat: THREE.ShaderMaterial,
  elapsed: number,
  preset: TimePreset,
  cameraPos: THREE.Vector3,
): void {
  const uniforms = mat.uniforms;
  if (!uniforms || !uniforms.uTime) return;

  const cfg = WATER_PRESETS[preset];
  uniforms.uTime.value = elapsed;
  (uniforms.uCameraPos.value as THREE.Vector3).copy(cameraPos);

  let state = mat.userData._hangzhouWaterState as WaterMaterialState | undefined;
  if (!state) {
    state = {
      initialized: false,
      lastElapsed: elapsed,
      targetSunDir: new THREE.Vector3(),
      targetColor: new THREE.Color(),
    };
    mat.userData._hangzhouWaterState = state;
  }

  const dt = Math.max(0, Math.min(elapsed - state.lastElapsed, 0.1));
  state.lastElapsed = elapsed;

  // Snap instantaneously on first update or time reset; ease smoothly when switching presets live
  const snap = !state.initialized || dt <= 0;
  const alpha = snap ? 1.0 : 1.0 - Math.exp(-dt * 4.5);
  state.initialized = true;

  const targetSunDir = state.targetSunDir
    .set(cfg.sunDir[0], cfg.sunDir[1], cfg.sunDir[2])
    .normalize();
  const currentSunDir = uniforms.uSunDir.value as THREE.Vector3;
  if (snap) {
    currentSunDir.copy(targetSunDir);
  } else {
    currentSunDir.lerp(targetSunDir, alpha).normalize();
  }

  const tmpColor = state.targetColor;
  const blendColor = (key: string, hex: number): void => {
    const uColor = uniforms[key].value as THREE.Color;
    tmpColor.setHex(hex);
    if (snap) {
      uColor.copy(tmpColor);
    } else {
      uColor.lerp(tmpColor, alpha);
    }
  };

  blendColor('uSunColor', cfg.sunColor);
  blendColor('uSkyZenith', cfg.skyZenith);
  blendColor('uSkyMid', cfg.skyMid);
  blendColor('uSkyHorizon', cfg.skyHorizon);
  blendColor('uHorizonGlow', cfg.horizonGlow);
  blendColor('uDeepColor', cfg.deepColor);
  blendColor('uShallowColor', cfg.shallowColor);
  blendColor('uFoamColor', cfg.foamColor);

  const blendFloat = (key: string, target: number): void => {
    const cur = uniforms[key].value as number;
    uniforms[key].value = snap ? target : cur + (target - cur) * alpha;
  };

  blendFloat('uSunIntensity', cfg.sunIntensity);
  blendFloat('uRainFactor', cfg.rainFactor);
  blendFloat('uNightFactor', cfg.nightFactor);
}

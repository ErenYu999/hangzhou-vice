import type { DistrictId } from '../types';

// Jiangnan pentatonic shimmer notes (D-E-G-A-B across upper octaves, Hz)
const CHIME_NOTES = [
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0, // A5
  987.77, // B5
  1174.66, // D6
  1318.51, // E6
  1567.98, // G6
] as const;

type AmbienceGroup = 'water' | 'metro' | 'hefang';

/**
 * Next-Gen 100% Procedural Web Audio API Ambient Soundscape & Tactical Audio Engine
 * for "杭城风云 VI：西湖霓虹" (Hangzhou Vice).
 *
 * Layers:
 * - District-aware Hangzhou ambience (West Lake / Qiantang lapping water & distant pentatonic chimes,
 *   Hubin / Qianjiang / Binjiang metropolitan nocturnal hum, Hefang warm evening atmosphere)
 * - Police helicopter ~11 Hz rhythmic rotor blade slap + sub-bass pulse with distance attenuation
 * - Automatic turbo blow-off valve ("pssshhh!" + flutter) on nitro release
 * - Iconic GTA police dispatch radio squelch & Motorola-style dual-tone alert
 * - Dynamic slow-motion low-pass master filter & cinematic sub-bass drop
 *
 * Gracefully degrades as a silent no-op when Web Audio is unavailable or suspended.
 */
export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private slowMoFilter: BiquadFilterNode | null = null;
  private ambienceBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private directSfxBus: GainNode | null = null;

  // Shared procedural noise buffers
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  // 1. District ambience continuous nodes
  // 1a. Lakeside / Riverfront lapping water
  private waterSource: AudioBufferSourceNode | null = null;
  private waterFilter: BiquadFilterNode | null = null;
  private waterWaveLfo: OscillatorNode | null = null;
  private waterWaveFilterLfo: OscillatorNode | null = null;
  private waterAmpNode: GainNode | null = null;
  private waterMixGain: GainNode | null = null;

  // 1b. Metropolitan nocturnal hum
  private metroNoiseSource: AudioBufferSourceNode | null = null;
  private metroNoiseFilter: BiquadFilterNode | null = null;
  private metroDroneOsc1: OscillatorNode | null = null;
  private metroDroneOsc2: OscillatorNode | null = null;
  private metroBreathLfo: OscillatorNode | null = null;
  private metroMixGain: GainNode | null = null;

  // 1c. Hefang warm quiet evening atmosphere
  private hefangNoiseSource: AudioBufferSourceNode | null = null;
  private hefangWarmOsc: OscillatorNode | null = null;
  private hefangMixGain: GainNode | null = null;

  // 2. Police helicopter rotor chop nodes
  private chopperNoiseSource: AudioBufferSourceNode | null = null;
  private chopperNoiseFilter: BiquadFilterNode | null = null;
  private chopperSubOsc: OscillatorNode | null = null;
  private chopperTurbineSource: AudioBufferSourceNode | null = null;
  private chopperTurbineGain: GainNode | null = null;
  private chopperLfo: OscillatorNode | null = null;
  private chopperMasterGain: GainNode | null = null;

  // Lifecycle & volume state
  private volume = 0.65;
  private muted = false;
  private initialized = false;
  private unlockBound = false;
  private unlockHandler: (() => void) | null = null;

  // Dynamic gameplay tracking state
  private chimeTimer = 4.5;
  private hefangBreezeTimer = 6.0;
  private wasNitro = false;
  private nitroBoostDuration = 0;
  private lastBlowOffTime = -10;
  private lastWantedStars = 0;
  private lastDispatchTime = -10;
  private wasSlowMo = false;
  private lastSlowMoWhooshTime = -10;

  constructor() {
    this.bindAutoUnlock();
  }

  private bindAutoUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const handler = (): void => {
      this.unlock();
    };
    this.unlockHandler = handler;
    window.addEventListener('pointerdown', handler, { passive: true });
    window.addEventListener('keydown', handler, { passive: true });
    window.addEventListener('touchstart', handler, { passive: true });
  }

  /**
   * Lazily create and unlock the Web Audio graph on user gesture.
   * Safe to call repeatedly; never throws.
   */
  public unlock(): void {
    try {
      if (!this.initialized) {
        this.initContext();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // Ignore autoplay restriction errors until next user gesture
        });
      }
    } catch {
      // Headless or unsupported Web Audio environment
    }
  }

  private initContext(): void {
    if (this.initialized || typeof window === 'undefined') return;
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return;

    const ctx = new AudioCtxCtor();
    this.ctx = ctx;

    // Gentle safety limiter/compressor at output
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 18;
    compressor.ratio.value = 5;
    compressor.attack.value = 0.006;
    compressor.release.value = 0.14;
    compressor.connect(ctx.destination);

    // Master gain synced with AudioEngine volume
    const masterGain = ctx.createGain();
    masterGain.gain.value = this.muted ? 0 : this.volume;
    masterGain.connect(compressor);
    this.masterGain = masterGain;

    // Dynamic slow-motion master low-pass filter (transparent at 1.0x, muffled underwater vibe in slow-mo)
    const slowMoFilter = ctx.createBiquadFilter();
    slowMoFilter.type = 'lowpass';
    slowMoFilter.frequency.value = 18500;
    slowMoFilter.Q.value = 0.707;
    slowMoFilter.connect(masterGain);
    this.slowMoFilter = slowMoFilter;

    // Sub-buses routed through slow-mo filter
    const ambienceBus = ctx.createGain();
    ambienceBus.gain.value = 0.82;
    ambienceBus.connect(slowMoFilter);
    this.ambienceBus = ambienceBus;

    const chopperBus = ctx.createGain();
    chopperBus.gain.value = 0.95;
    chopperBus.connect(slowMoFilter);

    const sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.9;
    sfxBus.connect(slowMoFilter);
    this.sfxBus = sfxBus;

    // Direct SFX bus bypassing slow-mo muffling so bass drops & police radio stay punchy
    const directSfxBus = ctx.createGain();
    directSfxBus.gain.value = 0.92;
    directSfxBus.connect(masterGain);
    this.directSfxBus = directSfxBus;

    // Shared procedural noise buffers
    this.whiteNoiseBuffer = this.createWhiteNoiseBuffer(ctx, 2.5);
    this.pinkNoiseBuffer = this.createPinkNoiseBuffer(ctx, 4.0);

    // Build continuous ambient & helicopter channels
    this.setupWaterAmbience(ctx, ambienceBus);
    this.setupMetroAmbience(ctx, ambienceBus);
    this.setupHefangAmbience(ctx, ambienceBus);
    this.setupChopperNodes(ctx, chopperBus);

    this.initialized = true;
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private createPinkNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.042;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private setupWaterAmbience(ctx: AudioContext, dest: GainNode): void {
    if (!this.pinkNoiseBuffer) return;

    const source = ctx.createBufferSource();
    source.buffer = this.pinkNoiseBuffer;
    source.loop = true;

    // Gentle shore-lap bandpass/lowpass shaping
    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 110;

    const waterFilter = ctx.createBiquadFilter();
    waterFilter.type = 'lowpass';
    waterFilter.frequency.value = 460;
    waterFilter.Q.value = 1.4;

    // Organic dual-LFO ripple modulation (slow wave swell + filter shimmer)
    const waterAmpNode = ctx.createGain();
    waterAmpNode.gain.value = 0.65;

    const waveLfo = ctx.createOscillator();
    waveLfo.type = 'sine';
    waveLfo.frequency.value = 0.21;
    const waveDepth = ctx.createGain();
    waveDepth.gain.value = 0.28;
    waveLfo.connect(waveDepth);
    waveDepth.connect(waterAmpNode.gain);

    const filterLfo = ctx.createOscillator();
    filterLfo.type = 'sine';
    filterLfo.frequency.value = 0.14;
    const filterDepth = ctx.createGain();
    filterDepth.gain.value = 155;
    filterLfo.connect(filterDepth);
    filterDepth.connect(waterFilter.frequency);

    const mixGain = ctx.createGain();
    mixGain.gain.value = 0.0001;

    source.connect(highpass);
    highpass.connect(waterFilter);
    waterFilter.connect(waterAmpNode);
    waterAmpNode.connect(mixGain);
    mixGain.connect(dest);

    source.start();
    waveLfo.start();
    filterLfo.start();

    this.waterSource = source;
    this.waterFilter = waterFilter;
    this.waterWaveLfo = waveLfo;
    this.waterWaveFilterLfo = filterLfo;
    this.waterAmpNode = waterAmpNode;
    this.waterMixGain = mixGain;
  }

  private setupMetroAmbience(ctx: AudioContext, dest: GainNode): void {
    if (!this.pinkNoiseBuffer) return;

    // Distant nocturnal traffic & skyscraper HVAC bed
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.pinkNoiseBuffer;
    noiseSrc.loop = true;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = 210;
    noiseFilter.Q.value = 0.9;

    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.72;

    // Subtle deep urban harmonic hum (55 Hz + 82.4 Hz)
    const droneOsc1 = ctx.createOscillator();
    droneOsc1.type = 'sine';
    droneOsc1.frequency.value = 55;

    const droneOsc2 = ctx.createOscillator();
    droneOsc2.type = 'triangle';
    droneOsc2.frequency.value = 82.41;

    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 135;

    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.055;

    // Very slow nocturnal breathing modulation
    const breathLfo = ctx.createOscillator();
    breathLfo.type = 'sine';
    breathLfo.frequency.value = 0.09;
    const breathDepth = ctx.createGain();
    breathDepth.gain.value = 0.018;
    breathLfo.connect(breathDepth);
    breathDepth.connect(droneGain.gain);

    const mixGain = ctx.createGain();
    mixGain.gain.value = 0.0001;

    noiseSrc.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(mixGain);

    droneOsc1.connect(droneFilter);
    droneOsc2.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(mixGain);

    mixGain.connect(dest);

    noiseSrc.start();
    droneOsc1.start();
    droneOsc2.start();
    breathLfo.start();

    this.metroNoiseSource = noiseSrc;
    this.metroNoiseFilter = noiseFilter;
    this.metroDroneOsc1 = droneOsc1;
    this.metroDroneOsc2 = droneOsc2;
    this.metroBreathLfo = breathLfo;
    this.metroMixGain = mixGain;
  }

  private setupHefangAmbience(ctx: AudioContext, dest: GainNode): void {
    if (!this.pinkNoiseBuffer) return;

    // Warm quiet old-town evening breeze & distant lantern-alley murmur
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.pinkNoiseBuffer;
    noiseSrc.loop = true;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 330;
    bandpass.Q.value = 0.75;

    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.55;

    // Soft warm low-mid evening resonance
    const warmOsc = ctx.createOscillator();
    warmOsc.type = 'sine';
    warmOsc.frequency.value = 110;

    const warmGain = ctx.createGain();
    warmGain.gain.value = 0.022;

    const mixGain = ctx.createGain();
    mixGain.gain.value = 0.0001;

    noiseSrc.connect(bandpass);
    bandpass.connect(noiseGain);
    noiseGain.connect(mixGain);

    warmOsc.connect(warmGain);
    warmGain.connect(mixGain);

    mixGain.connect(dest);

    noiseSrc.start();
    warmOsc.start();

    this.hefangNoiseSource = noiseSrc;
    this.hefangWarmOsc = warmOsc;
    this.hefangMixGain = mixGain;
  }

  private setupChopperNodes(ctx: AudioContext, dest: GainNode): void {
    if (!this.pinkNoiseBuffer || !this.whiteNoiseBuffer) return;

    // Rotor blade-slap filtered noise ("thump-thump-thump")
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.pinkNoiseBuffer;
    noiseSrc.loop = true;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = 420;
    noiseFilter.Q.value = 1.8;

    const noiseChopGain = ctx.createGain();
    noiseChopGain.gain.value = 0.56;

    // Sub-bass rotor thump pulse synchronized to the same ~11 Hz rotor LFO
    const subOsc = ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.value = 50;

    const subFilter = ctx.createBiquadFilter();
    subFilter.type = 'lowpass';
    subFilter.frequency.value = 115;

    const subChopGain = ctx.createGain();
    subChopGain.gain.value = 0.22;

    // Shared ~11 Hz rotor blade-pass LFO
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 11.0;

    const noiseLfoDepth = ctx.createGain();
    noiseLfoDepth.gain.value = 0.44; // Oscillates noiseChopGain between ~0.12 and ~1.0

    const subLfoDepth = ctx.createGain();
    subLfoDepth.gain.value = 0.19; // Oscillates subChopGain between ~0.03 and ~0.41

    lfo.connect(noiseLfoDepth);
    noiseLfoDepth.connect(noiseChopGain.gain);
    lfo.connect(subLfoDepth);
    subLfoDepth.connect(subChopGain.gain);

    // Subtle overhead turbine jet whine (fades in only at close proximity)
    const turbineSrc = ctx.createBufferSource();
    turbineSrc.buffer = this.whiteNoiseBuffer;
    turbineSrc.loop = true;

    const turbineFilter = ctx.createBiquadFilter();
    turbineFilter.type = 'bandpass';
    turbineFilter.frequency.value = 1680;
    turbineFilter.Q.value = 4.2;

    const turbineGain = ctx.createGain();
    turbineGain.gain.value = 0.0001;

    // Distance-attenuated master chopper gain
    const chopperMasterGain = ctx.createGain();
    chopperMasterGain.gain.value = 0.0001;

    noiseSrc.connect(noiseFilter);
    noiseFilter.connect(noiseChopGain);
    noiseChopGain.connect(chopperMasterGain);

    subOsc.connect(subFilter);
    subFilter.connect(subChopGain);
    subChopGain.connect(chopperMasterGain);

    turbineSrc.connect(turbineFilter);
    turbineFilter.connect(turbineGain);
    turbineGain.connect(chopperMasterGain);

    chopperMasterGain.connect(dest);

    noiseSrc.start();
    subOsc.start();
    turbineSrc.start();
    lfo.start();

    this.chopperNoiseSource = noiseSrc;
    this.chopperNoiseFilter = noiseFilter;
    this.chopperSubOsc = subOsc;
    this.chopperTurbineSource = turbineSrc;
    this.chopperTurbineGain = turbineGain;
    this.chopperLfo = lfo;
    this.chopperMasterGain = chopperMasterGain;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0.65));
    this.applyMasterVolume();
  }

  public getVolume(): number {
    return this.volume;
  }

  public setMuted(m: boolean): void {
    this.muted = Boolean(m);
    this.applyMasterVolume();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private applyMasterVolume(): void {
    try {
      if (!this.ctx || !this.masterGain) return;
      const target = this.muted ? 0 : this.volume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
    } catch {
      // Safe no-op
    }
  }

  private getAmbienceGroup(district: DistrictId): AmbienceGroup {
    if (district === 'westlake' || district === 'qiantang') {
      return 'water';
    }
    if (district === 'hefang') {
      return 'hefang';
    }
    return 'metro';
  }

  /**
   * Frame update driving district ambience crossfades, wind-chime shimmers,
   * helicopter rotor chop attenuation, slow-mo low-pass filtering, turbo BOV release,
   * and wanted-star police dispatch triggers.
   */
  public update(
    dt: number,
    district: DistrictId,
    chopperActive: boolean,
    chopperDistance: number,
    slowMoFactor: number,
    isNitro: boolean,
    wantedStars: number
  ): void {
    const safeDt = Math.max(0, Math.min(0.25, Number.isFinite(dt) ? dt : 0.016));
    const safeSlowMo = Math.max(0.15, Math.min(1.0, Number.isFinite(slowMoFactor) ? slowMoFactor : 1.0));
    const safeStars = Math.max(0, Math.floor(Number.isFinite(wantedStars) ? wantedStars : 0));

    // Track turbo nitro boost state & auto-trigger blow-off valve on release
    if (isNitro) {
      this.nitroBoostDuration += safeDt;
    } else if (this.wasNitro) {
      if (this.nitroBoostDuration >= 0.1) {
        const intensity = Math.min(1, 0.45 + this.nitroBoostDuration * 0.55);
        this.playTurboBlowOff(intensity);
      }
      this.nitroBoostDuration = 0;
    }
    this.wasNitro = isNitro;

    // Detect Wanted star increase -> Police Dispatch Radio Squelch
    if (safeStars > this.lastWantedStars) {
      this.playPoliceDispatch(safeStars);
    }
    this.lastWantedStars = safeStars;

    // Detect Slow-Motion onset with hysteresis (deduplicated with direct playSlowMoWhoosh calls)
    if (!this.wasSlowMo && safeSlowMo < 0.72) {
      this.wasSlowMo = true;
      this.playSlowMoWhoosh();
    } else if (this.wasSlowMo && safeSlowMo > 0.85) {
      this.wasSlowMo = false;
    }

    try {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;

      // 1. Slow-motion master low-pass filter sweep
      if (this.slowMoFilter) {
        const norm = Math.max(0, Math.min(1, (safeSlowMo - 0.2) / 0.8));
        const cutoffHz = 420 * Math.pow(18500 / 420, Math.pow(norm, 1.35));
        const resonance = 0.707 + (1 - norm) * 0.95;
        this.slowMoFilter.frequency.setTargetAtTime(cutoffHz, now, 0.075);
        this.slowMoFilter.Q.setTargetAtTime(resonance, now, 0.09);
      }

      // 2. District-aware Hangzhou ambience crossfading
      const group = this.getAmbienceGroup(district);
      const waterTarget = group === 'water' ? (district === 'qiantang' ? 0.26 : 0.22) : 0.0001;
      const metroTarget = group === 'metro' ? (district === 'qianjiang' ? 0.24 : 0.2) : 0.0001;
      const hefangTarget = group === 'hefang' ? 0.17 : 0.0001;

      if (this.waterMixGain) {
        this.waterMixGain.gain.setTargetAtTime(waterTarget, now, 0.65);
      }
      if (this.waterFilter) {
        // Qiantang River has deeper wide wash; West Lake has crisp serene shore lapping
        const waterCutoff = district === 'qiantang' ? 340 : 480;
        this.waterFilter.frequency.setTargetAtTime(waterCutoff, now, 0.5);
      }
      if (this.waterAmpNode) {
        this.waterAmpNode.gain.setTargetAtTime(district === 'qiantang' ? 0.74 : 0.64, now, 0.5);
      }

      if (this.metroMixGain) {
        this.metroMixGain.gain.setTargetAtTime(metroTarget, now, 0.65);
      }
      if (this.metroNoiseFilter) {
        const metroCutoff = district === 'hubin' ? 245 : district === 'binjiang' ? 215 : 175;
        this.metroNoiseFilter.frequency.setTargetAtTime(metroCutoff, now, 0.5);
      }

      if (this.hefangMixGain) {
        this.hefangMixGain.gain.setTargetAtTime(hefangTarget, now, 0.65);
      }

      // 2b. Occasional subtle distant pentatonic wind-chime shimmer in West Lake / Qiantang
      if (group === 'water' && !chopperActive && safeStars < 3) {
        this.chimeTimer -= safeDt;
        if (this.chimeTimer <= 0) {
          this.playDistantWindChime(district === 'westlake' ? 1.0 : 0.72);
          this.chimeTimer = (district === 'westlake' ? 5.5 : 8.0) + Math.random() * 6.5;
        }
      } else {
        // Gently reset timer so returning to West Lake brings a pleasant chime soon after arrival
        this.chimeTimer = Math.min(this.chimeTimer, 4.0);
      }

      // 2c. Ultra-subtle warm evening chime / wooden air nuance in Hefang
      if (group === 'hefang' && !chopperActive && safeStars < 2) {
        this.hefangBreezeTimer -= safeDt;
        if (this.hefangBreezeTimer <= 0) {
          this.playHefangEveningWarmth();
          this.hefangBreezeTimer = 7.5 + Math.random() * 7.0;
        }
      }

      // 3. Police Helicopter Rotor Chop (~11 Hz blade slap + distance falloff)
      if (this.chopperMasterGain) {
        if (chopperActive) {
          const dist = Math.max(0, Number.isFinite(chopperDistance) ? chopperDistance : 160);
          const proximity = Math.max(0, Math.min(1, 1 - Math.max(0, dist - 20) / 240));
          const atten = Math.pow(proximity, 1.45);
          const targetGain = Math.max(0.0001, atten * 0.44);

          this.chopperMasterGain.gain.setTargetAtTime(targetGain, now, 0.085);

          if (this.chopperNoiseFilter) {
            // Closer helicopter has sharper blade slap; distant chopper is muffled low thump
            const chopCutoff = 200 + proximity * 540;
            this.chopperNoiseFilter.frequency.setTargetAtTime(chopCutoff, now, 0.09);
          }

          if (this.chopperLfo) {
            const bladeRate = (10.7 + proximity * 0.8) * Math.max(0.32, safeSlowMo);
            this.chopperLfo.frequency.setTargetAtTime(bladeRate, now, 0.08);
          }

          if (this.chopperSubOsc) {
            const subFreq = (48 + proximity * 6) * Math.max(0.45, safeSlowMo);
            this.chopperSubOsc.frequency.setTargetAtTime(subFreq, now, 0.08);
          }

          if (this.chopperTurbineGain) {
            const turbineLevel = Math.max(0.0001, proximity * proximity * 0.055);
            this.chopperTurbineGain.gain.setTargetAtTime(turbineLevel, now, 0.1);
          }
        } else {
          this.chopperMasterGain.gain.setTargetAtTime(0.0001, now, 0.24);
          if (this.chopperTurbineGain) {
            this.chopperTurbineGain.gain.setTargetAtTime(0.0001, now, 0.18);
          }
        }
      }
    } catch {
      // Safe no-op
    }
  }

  /**
   * Subtle distant Jiangnan pentatonic wind-chime shimmer for West Lake & Qiantang River.
   */
  private playDistantWindChime(level = 1.0): void {
    try {
      if (!this.ctx || !this.ambienceBus || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const noteCount = Math.random() < 0.55 ? 2 : 3;
      const startIndex = Math.floor(Math.random() * (CHIME_NOTES.length - noteCount));

      for (let i = 0; i < noteCount; i++) {
        const freq = CHIME_NOTES[startIndex + i];
        const offset = i * (0.22 + Math.random() * 0.16);
        const dur = 1.9 + Math.random() * 0.9;
        const start = now + offset;
        const peak = (0.028 - i * 0.004) * level;

        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        // Delicate metallic bell overtone
        const overtone = this.ctx.createOscillator();
        overtone.type = 'sine';
        overtone.frequency.setValueAtTime(freq * 2.756, start);

        const overtoneGain = this.ctx.createGain();
        overtoneGain.gain.setValueAtTime(peak * 0.22, start);
        overtoneGain.gain.exponentialRampToValueAtTime(0.0001, start + dur * 0.45);

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2800, start);
        filter.frequency.exponentialRampToValueAtTime(1100, start + dur);

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(peak, start + 0.025);
        env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

        osc.connect(filter);
        overtone.connect(overtoneGain);
        overtoneGain.connect(filter);
        filter.connect(env);
        env.connect(this.ambienceBus);

        osc.start(start);
        overtone.start(start);
        osc.stop(start + dur + 0.04);
        overtone.stop(start + dur + 0.04);
      }
    } catch {
      // Safe no-op
    }
  }

  /**
   * Soft warm wooden resonance / evening breeze nuance for Hefang Historic Street.
   */
  private playHefangEveningWarmth(): void {
    try {
      if (!this.ctx || !this.ambienceBus || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const warmNotes = [293.66, 329.63, 392.0, 440.0]; // Warm lower-mid D4-E4-G4-A4
      const freq = warmNotes[Math.floor(Math.random() * warmNotes.length)];
      const dur = 2.4;

      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 720;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.014, now + 0.45);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(filter);
      filter.connect(env);
      env.connect(this.ambienceBus);

      osc.start(now);
      osc.stop(now + dur + 0.05);
    } catch {
      // Safe no-op
    }
  }

  /**
   * Crisp high-pass turbo blow-off valve ("pssshhh!" + compressor surge flutter).
   * Automatically triggered by `update()` when `isNitro` transitions from true to false.
   */
  public playTurboBlowOff(intensity = 0.85): void {
    try {
      if (!this.ctx || !this.sfxBus || !this.whiteNoiseBuffer || this.ctx.state !== 'running') {
        return;
      }
      const now = this.ctx.currentTime;
      if (now - this.lastBlowOffTime < 0.32) return;
      this.lastBlowOffTime = now;

      const power = Math.max(0.25, Math.min(1, Number.isFinite(intensity) ? intensity : 0.85));

      // 1. Primary high-pressure BOV hiss ("pssshhh!")
      const hissSrc = this.ctx.createBufferSource();
      hissSrc.buffer = this.whiteNoiseBuffer;

      const hpFilter = this.ctx.createBiquadFilter();
      hpFilter.type = 'highpass';
      hpFilter.frequency.setValueAtTime(2600, now);
      hpFilter.frequency.exponentialRampToValueAtTime(4800, now + 0.24);

      const bpFilter = this.ctx.createBiquadFilter();
      bpFilter.type = 'bandpass';
      bpFilter.frequency.setValueAtTime(4200, now);
      bpFilter.frequency.exponentialRampToValueAtTime(1900, now + 0.3);
      bpFilter.Q.value = 2.4;

      const hissEnv = this.ctx.createGain();
      hissEnv.gain.setValueAtTime(0.0001, now);
      hissEnv.gain.linearRampToValueAtTime(0.24 * power, now + 0.01);
      hissEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

      hissSrc.connect(hpFilter);
      hpFilter.connect(bpFilter);
      bpFilter.connect(hissEnv);
      hissEnv.connect(this.sfxBus);
      hissSrc.start(now);
      hissSrc.stop(now + 0.35);

      // 2. Iconic compressor surge flutter ("tu-tu-tu")
      const flutterOffsets = [0.055, 0.11, 0.168, 0.23];
      for (let i = 0; i < flutterOffsets.length; i++) {
        const start = now + flutterOffsets[i];
        const puffDur = 0.046;
        const puffSrc = this.ctx.createBufferSource();
        puffSrc.buffer = this.whiteNoiseBuffer;

        const puffFilter = this.ctx.createBiquadFilter();
        puffFilter.type = 'bandpass';
        puffFilter.frequency.setValueAtTime(3100 - i * 420, start);
        puffFilter.Q.value = 5.2;

        const puffEnv = this.ctx.createGain();
        const peak = 0.15 * power * Math.pow(0.7, i);
        puffEnv.gain.setValueAtTime(0.0001, start);
        puffEnv.gain.linearRampToValueAtTime(peak, start + 0.007);
        puffEnv.gain.exponentialRampToValueAtTime(0.0001, start + puffDur);

        puffSrc.connect(puffFilter);
        puffFilter.connect(puffEnv);
        puffEnv.connect(this.sfxBus);
        puffSrc.start(start);
        puffSrc.stop(start + puffDur + 0.012);
      }

      // 3. Subtle turbine whistle spool-down
      const whistle = this.ctx.createOscillator();
      whistle.type = 'sine';
      whistle.frequency.setValueAtTime(2150, now);
      whistle.frequency.exponentialRampToValueAtTime(760, now + 0.24);

      const whistleEnv = this.ctx.createGain();
      whistleEnv.gain.setValueAtTime(0.0001, now);
      whistleEnv.gain.linearRampToValueAtTime(0.032 * power, now + 0.014);
      whistleEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);

      whistle.connect(whistleEnv);
      whistleEnv.connect(this.sfxBus);
      whistle.start(now);
      whistle.stop(now + 0.28);
    } catch {
      // Safe no-op
    }
  }

  /**
   * Iconic GTA Police Dispatch Radio Squelch:
   * VHF radio static click + Motorola-style dual dispatch alert tone + squelch tail.
   */
  public playPoliceDispatch(wantedStars: number): void {
    try {
      const stars = Math.max(1, Math.min(5, Math.floor(Number.isFinite(wantedStars) ? wantedStars : 1)));
      this.lastWantedStars = Math.max(this.lastWantedStars, stars);

      this.unlock();
      if (!this.ctx || !this.directSfxBus || !this.whiteNoiseBuffer || this.ctx.state !== 'running') {
        return;
      }

      const now = this.ctx.currentTime;
      if (now - this.lastDispatchTime < 0.35) return;
      this.lastDispatchTime = now;

      // Shared VHF transceiver bandpass shaping (crisp 350Hz - 3kHz handheld radio tone)
      const radioFilter = this.ctx.createBiquadFilter();
      radioFilter.type = 'bandpass';
      radioFilter.frequency.value = 1480;
      radioFilter.Q.value = 1.05;

      const radioGain = this.ctx.createGain();
      radioGain.gain.value = 0.85;
      radioFilter.connect(radioGain);
      radioGain.connect(this.directSfxBus);

      // 1. Mic key-open static burst ("kshht!")
      this.scheduleRadioStaticBurst(now, 0.055, 2200, 0.16, radioFilter);

      // Subtle mechanical push-to-talk click
      const keyClick = this.ctx.createOscillator();
      keyClick.type = 'triangle';
      keyClick.frequency.setValueAtTime(980, now);
      keyClick.frequency.exponentialRampToValueAtTime(280, now + 0.015);
      const clickEnv = this.ctx.createGain();
      clickEnv.gain.setValueAtTime(0.11, now);
      clickEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
      keyClick.connect(clickEnv);
      clickEnv.connect(radioFilter);
      keyClick.start(now);
      keyClick.stop(now + 0.022);

      // 2. Motorola-style dual dispatch alert tones (escalates in urgency with wantedStars)
      const tones: Array<{ freq: number; offset: number; dur: number; gain: number }> =
        stars >= 4
          ? [
              { freq: 1180, offset: 0.055, dur: 0.075, gain: 0.17 },
              { freq: 1760, offset: 0.135, dur: 0.075, gain: 0.18 },
              { freq: 1180, offset: 0.215, dur: 0.075, gain: 0.17 },
              { freq: 1760, offset: 0.295, dur: 0.11, gain: 0.19 },
            ]
          : stars >= 2
            ? [
                { freq: 1050, offset: 0.06, dur: 0.085, gain: 0.16 },
                { freq: 1580, offset: 0.155, dur: 0.12, gain: 0.17 },
                { freq: 1320, offset: 0.295, dur: 0.06, gain: 0.12 },
              ]
            : [
                { freq: 1000, offset: 0.06, dur: 0.09, gain: 0.15 },
                { freq: 1480, offset: 0.16, dur: 0.13, gain: 0.16 },
              ];

      for (const tone of tones) {
        const start = now + tone.offset;
        const osc = this.ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(tone.freq, start);

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(tone.gain, start + 0.006);
        env.gain.setValueAtTime(tone.gain, start + Math.max(0.01, tone.dur - 0.012));
        env.gain.exponentialRampToValueAtTime(0.0001, start + tone.dur);

        osc.connect(env);
        env.connect(radioFilter);
        osc.start(start);
        osc.stop(start + tone.dur + 0.015);
      }

      // 3. Faint VHF carrier hiss bed under the tones + squelch release tail ("chk!")
      const tailTime = stars >= 4 ? now + 0.42 : stars >= 2 ? now + 0.37 : now + 0.31;
      this.scheduleRadioStaticBurst(now + 0.05, tailTime - now - 0.03, 1850, 0.035, radioFilter);
      this.scheduleRadioStaticBurst(tailTime, 0.075, 2650, 0.18, radioFilter);
    } catch {
      // Safe no-op
    }
  }

  private scheduleRadioStaticBurst(
    startTime: number,
    duration: number,
    centerHz: number,
    peakGain: number,
    dest: AudioNode
  ): void {
    if (!this.ctx || !this.whiteNoiseBuffer) return;
    const dur = Math.max(0.02, duration);
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerHz, startTime);
    filter.Q.value = 1.9;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.006);
    env.gain.setValueAtTime(peakGain * 0.85, startTime + dur * 0.65);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    src.connect(filter);
    filter.connect(env);
    env.connect(dest);
    src.start(startTime);
    src.stop(startTime + dur + 0.02);
  }

  /**
   * Deep cinematic sub-bass sweep & time-warp air whoosh when stunt slow-motion kicks in.
   */
  public playSlowMoWhoosh(): void {
    try {
      this.unlock();
      if (!this.ctx || !this.directSfxBus || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      if (now - this.lastSlowMoWhooshTime < 0.5) return;
      this.lastSlowMoWhooshTime = now;

      // 1. Deep cinematic sub-bass dive (138 Hz -> 32 Hz)
      const subOsc = this.ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(138, now);
      subOsc.frequency.exponentialRampToValueAtTime(32, now + 0.68);

      const subEnv = this.ctx.createGain();
      subEnv.gain.setValueAtTime(0.0001, now);
      subEnv.gain.linearRampToValueAtTime(0.46, now + 0.032);
      subEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.88);

      subOsc.connect(subEnv);
      subEnv.connect(this.directSfxBus);
      subOsc.start(now);
      subOsc.stop(now + 0.92);

      // 2. Warm low-mid harmonic sweep for punch on smaller speakers
      const bodyOsc = this.ctx.createOscillator();
      bodyOsc.type = 'triangle';
      bodyOsc.frequency.setValueAtTime(260, now);
      bodyOsc.frequency.exponentialRampToValueAtTime(64, now + 0.56);

      const bodyFilter = this.ctx.createBiquadFilter();
      bodyFilter.type = 'lowpass';
      bodyFilter.frequency.setValueAtTime(640, now);
      bodyFilter.frequency.exponentialRampToValueAtTime(135, now + 0.56);

      const bodyEnv = this.ctx.createGain();
      bodyEnv.gain.setValueAtTime(0.0001, now);
      bodyEnv.gain.linearRampToValueAtTime(0.2, now + 0.028);
      bodyEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.64);

      bodyOsc.connect(bodyFilter);
      bodyFilter.connect(bodyEnv);
      bodyEnv.connect(this.directSfxBus);
      bodyOsc.start(now);
      bodyOsc.stop(now + 0.68);

      // 3. Downward time-warp filtered air whoosh
      if (this.pinkNoiseBuffer) {
        const whooshSrc = this.ctx.createBufferSource();
        whooshSrc.buffer = this.pinkNoiseBuffer;

        const whooshFilter = this.ctx.createBiquadFilter();
        whooshFilter.type = 'bandpass';
        whooshFilter.frequency.setValueAtTime(1750, now);
        whooshFilter.frequency.exponentialRampToValueAtTime(150, now + 0.58);
        whooshFilter.Q.value = 2.0;

        const whooshEnv = this.ctx.createGain();
        whooshEnv.gain.setValueAtTime(0.0001, now);
        whooshEnv.gain.linearRampToValueAtTime(0.32, now + 0.07);
        whooshEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.66);

        whooshSrc.connect(whooshFilter);
        whooshFilter.connect(whooshEnv);
        whooshEnv.connect(this.directSfxBus);
        whooshSrc.start(now);
        whooshSrc.stop(now + 0.7);
      }
    } catch {
      // Safe no-op
    }
  }

  public dispose(): void {
    if (this.unlockHandler && typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.unlockHandler);
      window.removeEventListener('keydown', this.unlockHandler);
      window.removeEventListener('touchstart', this.unlockHandler);
      this.unlockHandler = null;
      this.unlockBound = false;
    }

    const stoppableNodes: Array<{ stop: () => void } | null> = [
      this.waterSource,
      this.waterWaveLfo,
      this.waterWaveFilterLfo,
      this.metroNoiseSource,
      this.metroDroneOsc1,
      this.metroDroneOsc2,
      this.metroBreathLfo,
      this.hefangNoiseSource,
      this.hefangWarmOsc,
      this.chopperNoiseSource,
      this.chopperSubOsc,
      this.chopperTurbineSource,
      this.chopperLfo,
    ];

    for (const node of stoppableNodes) {
      try {
        node?.stop();
      } catch {
        // Ignore already-stopped nodes
      }
    }

    try {
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }

    this.ctx = null;
    this.masterGain = null;
    this.slowMoFilter = null;
    this.ambienceBus = null;
    this.sfxBus = null;
    this.directSfxBus = null;
    this.whiteNoiseBuffer = null;
    this.pinkNoiseBuffer = null;
    this.waterSource = null;
    this.waterFilter = null;
    this.waterWaveLfo = null;
    this.waterWaveFilterLfo = null;
    this.waterAmpNode = null;
    this.waterMixGain = null;
    this.metroNoiseSource = null;
    this.metroNoiseFilter = null;
    this.metroDroneOsc1 = null;
    this.metroDroneOsc2 = null;
    this.metroBreathLfo = null;
    this.metroMixGain = null;
    this.hefangNoiseSource = null;
    this.hefangWarmOsc = null;
    this.hefangMixGain = null;
    this.chopperNoiseSource = null;
    this.chopperNoiseFilter = null;
    this.chopperSubOsc = null;
    this.chopperTurbineSource = null;
    this.chopperTurbineGain = null;
    this.chopperLfo = null;
    this.chopperMasterGain = null;
    this.initialized = false;
  }
}

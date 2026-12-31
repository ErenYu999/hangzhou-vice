import { RADIO_STATIONS } from '../i18n';
import type { VehicleType } from '../types';

const STATION_COUNT = RADIO_STATIONS.length; // 4: 0=Synthwave, 1=Guzheng, 2=CyberBass, 3=OFF

// Note frequencies (Hz)
const NOTE: Record<string, number> = {
  E1: 41.20,
  G1: 49.00,
  A1: 55.00,
  B1: 61.74,
  C2: 65.41,
  D2: 73.42,
  E2: 82.41,
  F2: 87.31,
  G2: 98.00,
  A2: 110.00,
  B2: 123.47,
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  G3: 196.00,
  A3: 220.00,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  Fs4: 369.99,
  G4: 392.00,
  A4: 440.00,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
  A5: 880.00,
  B5: 987.77,
  C6: 1046.50,
  D6: 1174.66,
};

/**
 * 100% Procedural Web Audio API Sound & Hangzhou FM Radio Engine.
 * Gracefully degrades in suspended or headless browser environments without throwing.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;

  // Engine synth nodes
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private nitroOsc: OscillatorNode | null = null;
  private nitroGain: GainNode | null = null;
  private currentEngineProfile: 'ev' | 'ice' | 'boat' | null = null;

  // Continuous filtered noise buffers & nodes
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  private driftSource: AudioBufferSourceNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;

  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;

  // Police siren nodes
  private sirenOsc: OscillatorNode | null = null;
  private sirenLfo: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;

  // State
  private volume = 0.65;
  private muted = false;
  private initialized = false;
  private unlockBound = false;

  // Radio sequencer state
  private radioStation = 0;
  private radioTimer: number | null = null;
  private radioStep = 0;
  private activeGear = 0;

  constructor() {
    this.bindAutoUnlock();
  }

  private bindAutoUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const handler = (): void => {
      this.unlock();
    };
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
      this.ensureRadioLoop();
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

    // Master dynamics compressor prevents clipping across engine + siren + music + sfx
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.12;
    compressor.connect(ctx.destination);

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.muted ? 0 : this.volume;
    masterGain.connect(compressor);
    this.masterGain = masterGain;

    const sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.9;
    sfxGain.connect(masterGain);
    this.sfxGain = sfxGain;

    const musicGain = ctx.createGain();
    musicGain.gain.value = 0.42;
    musicGain.connect(masterGain);
    this.musicGain = musicGain;

    const engineBusGain = ctx.createGain();
    engineBusGain.gain.value = 0.55;
    engineBusGain.connect(masterGain);

    const ambienceGain = ctx.createGain();
    ambienceGain.gain.value = 0.5;
    ambienceGain.connect(masterGain);

    // Generate shared procedural noise buffers
    this.whiteNoiseBuffer = this.createWhiteNoiseBuffer(ctx, 2.5);
    this.pinkNoiseBuffer = this.createPinkNoiseBuffer(ctx, 3.0);

    // Setup continuous synth channels
    this.setupEngineNodes(ctx, engineBusGain);
    this.setupDriftNodes(ctx, engineBusGain);
    this.setupSirenNodes(ctx, sfxGain);
    this.setupRainNodes(ctx, ambienceGain);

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
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private setupEngineNodes(ctx: AudioContext, dest: GainNode): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;
    filter.Q.value = 2.2;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.value = 90;

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 180;

    const osc2Mix = ctx.createGain();
    osc2Mix.gain.value = 0.45;

    osc1.connect(filter);
    osc2.connect(osc2Mix);
    osc2Mix.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start();
    osc2.start();

    // Nitro turbine harmonic whine
    const nitroOsc = ctx.createOscillator();
    nitroOsc.type = 'sawtooth';
    nitroOsc.frequency.value = 420;
    const nitroFilter = ctx.createBiquadFilter();
    nitroFilter.type = 'bandpass';
    nitroFilter.frequency.value = 900;
    nitroFilter.Q.value = 2.5;
    const nitroGain = ctx.createGain();
    nitroGain.gain.value = 0.0001;
    nitroOsc.connect(nitroFilter);
    nitroFilter.connect(nitroGain);
    nitroGain.connect(dest);
    nitroOsc.start();

    this.engineOsc1 = osc1;
    this.engineOsc2 = osc2;
    this.engineFilter = filter;
    this.engineGain = gain;
    this.nitroOsc = nitroOsc;
    this.nitroGain = nitroGain;
  }

  private setupDriftNodes(ctx: AudioContext, dest: GainNode): void {
    if (!this.whiteNoiseBuffer) return;
    const source = ctx.createBufferSource();
    source.buffer = this.whiteNoiseBuffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1420;
    filter.Q.value = 6.5;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    source.start();

    this.driftSource = source;
    this.driftFilter = filter;
    this.driftGain = gain;
  }

  private setupSirenNodes(ctx: AudioContext, dest: GainNode): void {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 760;

    // Smooth dual-tone patrol oscillation (630Hz <-> 890Hz)
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 1.45;

    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 135;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1650;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    lfo.connect(lfoDepth);
    lfoDepth.connect(osc.frequency);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc.start();
    lfo.start();

    this.sirenOsc = osc;
    this.sirenLfo = lfo;
    this.sirenGain = gain;
  }

  private setupRainNodes(ctx: AudioContext, dest: GainNode): void {
    if (!this.pinkNoiseBuffer) return;
    const source = ctx.createBufferSource();
    source.buffer = this.pinkNoiseBuffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1150;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    source.start();

    this.rainSource = source;
    this.rainGain = gain;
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

  /**
   * Update continuous vehicle engine synth, nitro turbine, and tire drift screech.
   */
  public updateEngine(
    active: boolean,
    speedRatio: number,
    vehicleType: VehicleType,
    isDrifting: boolean,
    isNitro: boolean
  ): void {
    try {
      if (!this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter || !this.engineGain) {
        return;
      }
      const now = this.ctx.currentTime;
      const clampedSpeed = Math.max(0, Math.min(1.35, Math.abs(speedRatio)));

      if (!active || this.ctx.state !== 'running') {
        this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
        this.nitroGain?.gain.setTargetAtTime(0.0001, now, 0.06);
        this.driftGain?.gain.setTargetAtTime(0.0001, now, 0.05);
        return;
      }

      const profile: 'ev' | 'ice' | 'boat' =
        vehicleType === 'speedboat'
          ? 'boat'
          : vehicleType === 'weichi_gt' || vehicleType === 'escooter'
            ? 'ev'
            : 'ice';

      if (this.currentEngineProfile !== profile) {
        this.currentEngineProfile = profile;
        if (profile === 'ev') {
          this.engineOsc1.type = 'sine';
          this.engineOsc2.type = 'triangle';
        } else if (profile === 'boat') {
          this.engineOsc1.type = 'sawtooth';
          this.engineOsc2.type = 'sine';
        } else {
          this.engineOsc1.type = 'sawtooth';
          this.engineOsc2.type = 'triangle';
        }
      }

      const nitroBoost = isNitro ? 1.18 : 1.0;

      if (profile === 'ev') {
        // Sleek futuristic EV harmonic turbine whine
        const isScooter = vehicleType === 'escooter';
        const baseFreq = isScooter ? 165 : 112;
        const span = isScooter ? 390 : 410;
        const f1 = (baseFreq + clampedSpeed * span) * nitroBoost;
        this.engineOsc1.frequency.setTargetAtTime(f1, now, 0.05);
        this.engineOsc2.frequency.setTargetAtTime(f1 * 2.01, now, 0.05);
        this.engineFilter.frequency.setTargetAtTime(750 + clampedSpeed * 2200, now, 0.06);
        const targetVol = (isScooter ? 0.08 : 0.13) + clampedSpeed * (isScooter ? 0.09 : 0.14);
        this.engineGain.gain.setTargetAtTime(targetVol, now, 0.06);
      } else if (profile === 'boat') {
        // Deep throaty speedboat hum
        const f1 = (46 + clampedSpeed * 112) * nitroBoost;
        this.engineOsc1.frequency.setTargetAtTime(f1, now, 0.07);
        this.engineOsc2.frequency.setTargetAtTime(f1 * 1.5, now, 0.07);
        this.engineFilter.frequency.setTargetAtTime(210 + clampedSpeed * 640, now, 0.07);
        this.engineGain.gain.setTargetAtTime(0.14 + clampedSpeed * 0.16, now, 0.07);
      } else {
        // Multi-gear combustion / hybrid growl for taxi, suv, patrol
        const gear = Math.min(3, Math.floor(clampedSpeed * 3.6));
        this.activeGear = gear;
        const gearLocal = Math.max(0, Math.min(1, clampedSpeed * 3.6 - this.activeGear * 0.72));
        const baseLow = vehicleType === 'suv' ? 46 : vehicleType === 'patrol' ? 58 : 52;
        const f1 = (baseLow + gearLocal * 105 + gear * 14) * nitroBoost;
        this.engineOsc1.frequency.setTargetAtTime(f1, now, 0.05);
        this.engineOsc2.frequency.setTargetAtTime(f1 * 2.0, now, 0.05);
        this.engineFilter.frequency.setTargetAtTime(260 + gearLocal * 920 + (isNitro ? 500 : 0), now, 0.06);
        this.engineGain.gain.setTargetAtTime(0.14 + clampedSpeed * 0.15, now, 0.06);
      }

      // Nitro whoosh/turbine layer
      if (this.nitroOsc && this.nitroGain) {
        if (isNitro) {
          this.nitroOsc.frequency.setTargetAtTime(340 + clampedSpeed * 420, now, 0.05);
          this.nitroGain.gain.setTargetAtTime(0.13, now, 0.05);
        } else {
          this.nitroGain.gain.setTargetAtTime(0.0001, now, 0.08);
        }
      }

      // Tire drift screech (ground vehicles only)
      if (this.driftGain && this.driftFilter) {
        const screechActive = profile !== 'boat' && isDrifting && clampedSpeed > 0.14;
        if (screechActive) {
          this.driftFilter.frequency.setTargetAtTime(1250 + clampedSpeed * 480, now, 0.04);
          this.driftGain.gain.setTargetAtTime(Math.min(0.24, 0.1 + clampedSpeed * 0.14), now, 0.04);
        } else {
          this.driftGain.gain.setTargetAtTime(0.0001, now, 0.06);
        }
      }
    } catch {
      // Safe no-op
    }
  }

  /**
   * Toggle dual-tone Hangzhou Patrol siren.
   */
  public updateSiren(active: boolean): void {
    try {
      if (!this.ctx || !this.sirenGain) return;
      const now = this.ctx.currentTime;
      const target = active && this.ctx.state === 'running' ? 0.14 : 0.0001;
      this.sirenGain.gain.setTargetAtTime(target, now, 0.09);
    } catch {
      // Safe no-op
    }
  }

  /**
   * Toggle gentle Jiangnan rain filtered pink noise ambience.
   */
  public updateRain(active: boolean): void {
    try {
      if (!this.ctx || !this.rainGain) return;
      const now = this.ctx.currentTime;
      const target = active && this.ctx.state === 'running' ? 0.24 : 0.0001;
      this.rainGain.gain.setTargetAtTime(target, now, 0.25);
    } catch {
      // Safe no-op
    }
  }

  // =========================================================================
  // HANGZHOU FM RADIO SEQUENCER (4 STATIONS)
  // =========================================================================

  public getRadioStation(): number {
    return this.radioStation;
  }

  public setRadioStation(idx: number): void {
    const normalized = ((Math.floor(idx) % STATION_COUNT) + STATION_COUNT) % STATION_COUNT;
    const changed = normalized !== this.radioStation;
    this.radioStation = normalized;
    this.radioStep = 0;

    this.stopRadioLoop();
    if (this.radioStation !== 3) {
      this.ensureRadioLoop();
    }
    if (changed) {
      this.playRadioTuningClick();
    }
  }

  public cycleRadio(): number {
    const next = (this.radioStation + 1) % STATION_COUNT;
    this.setRadioStation(next);
    return next;
  }

  private stopRadioLoop(): void {
    if (this.radioTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.radioTimer);
      this.radioTimer = null;
    }
  }

  private ensureRadioLoop(): void {
    if (typeof window === 'undefined') return;
    if (this.radioStation === 3) {
      this.stopRadioLoop();
      return;
    }
    if (this.radioTimer !== null) return;

    const bpm = this.radioStation === 0 ? 112 : this.radioStation === 1 ? 84 : 128;
    const stepMs = Math.round((60 / bpm / 4) * 1000);

    this.radioTimer = window.setInterval(() => {
      this.tickRadioSequencer();
    }, stepMs);
  }

  private tickRadioSequencer(): void {
    try {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running' || this.muted) {
        return;
      }
      const now = this.ctx.currentTime + 0.02;
      const step = this.radioStep;
      this.radioStep = (this.radioStep + 1) % 32;

      if (this.radioStation === 0) {
        this.playSynthwaveStep(step, now);
      } else if (this.radioStation === 1) {
        this.playGuzhengStep(step, now);
      } else if (this.radioStation === 2) {
        this.playCyberBassStep(step, now);
      }
    } catch {
      // Safe no-op
    }
  }

  /**
   * FM 91.8 钱塘霓虹 — 112 BPM Vice Synthwave (Am -> F -> C -> G)
   */
  private playSynthwaveStep(step: number, time: number): void {
    const bar = Math.floor(step / 8); // 4 chords across 32 16th-steps
    const bassRoots = [NOTE.A1, NOTE.F2 * 0.5, NOTE.C2, NOTE.G1];
    const arpChords: number[][] = [
      [NOTE.A3, NOTE.C4, NOTE.E4, NOTE.A4],
      [NOTE.F3, NOTE.A3, NOTE.C4, NOTE.F4],
      [NOTE.C4, NOTE.E4, NOTE.G4, NOTE.C5],
      [NOTE.G3, NOTE.B3, NOTE.D4, NOTE.G4],
    ];

    // Rolling 8th-note retro analog bass
    if (step % 2 === 0) {
      const root = bassRoots[bar];
      const freq = step % 4 === 2 ? root * 2 : root;
      this.scheduleSynthNote(freq, time, 0.19, 'sawtooth', 0.24, 620, 0.01);
    }

    // Lush 16th-note Vice City arpeggio
    const chord = arpChords[bar];
    const arpNote = chord[step % 4];
    if (step % 2 === 0 || step % 8 === 7) {
      this.scheduleSynthNote(arpNote, time, 0.16, 'triangle', 0.13, 2400, 0.008);
    }

    // Warm sunset pad on chord changes
    if (step % 8 === 0) {
      for (let i = 0; i < 3; i++) {
        this.scheduleSynthNote(chord[i], time, 0.95, 'sine', 0.07, 1400, 0.12);
      }
    }

    // Soft punchy 80s drums
    if (step % 8 === 0) {
      this.scheduleKick(time, 0.34, 128, 42);
    }
    if (step % 8 === 4) {
      this.scheduleSnare(time, 0.18, 1600);
    }
    if (step % 2 === 1) {
      this.scheduleHiHat(time, 0.055);
    }
  }

  /**
   * FM 95.0 西湖古韵 — 84 BPM Jiangnan Pentatonic Guzheng (D-E-G-A-B) + Lo-Fi Chords
   */
  private playGuzhengStep(step: number, time: number): void {
    // Classic Jiangnan D-E-G-A-B pentatonic melody pattern
    const melody: (number | null)[] = [
      NOTE.D5, null, NOTE.E5, null, NOTE.G5, NOTE.A5, NOTE.G5, null,
      NOTE.E5, null, NOTE.D5, NOTE.B4, NOTE.A4, null, null, NOTE.G4,
      NOTE.A4, null, NOTE.B4, NOTE.D5, NOTE.E5, null, NOTE.G5, null,
      NOTE.A5, NOTE.G5, NOTE.E5, null, NOTE.D5, null, NOTE.B4, null,
    ];

    const noteFreq = melody[step];
    if (noteFreq) {
      this.scheduleGuzhengPluck(noteFreq, time, 0.22);
      // Occasional delicate octave shimmer
      if (step === 4 || step === 20) {
        this.scheduleGuzhengPluck(noteFreq * 0.5, time + 0.045, 0.1);
      }
    }

    // Warm lo-fi chords every 8 steps
    const lofiChords: number[][] = [
      [NOTE.D3, NOTE.A3, NOTE.E4],
      [NOTE.G3, NOTE.B3, NOTE.D4],
      [NOTE.E3, NOTE.B3, NOTE.G4],
      [NOTE.A3, NOTE.D4, NOTE.E4],
    ];
    if (step % 8 === 0) {
      const chord = lofiChords[Math.floor(step / 8)];
      for (const f of chord) {
        this.scheduleSynthNote(f, time, 1.35, 'sine', 0.08, 950, 0.08);
      }
    }

    // Subtle chill lo-fi pulse
    if (step % 8 === 0 || step === 14 || step === 30) {
      this.scheduleKick(time, 0.2, 95, 38);
    }
    if (step % 8 === 4) {
      this.scheduleHiHat(time, 0.05);
    }
  }

  /**
   * FM 102.2 滨江电音 — 128 BPM Hi-Tech Cyber Bass
   */
  private playCyberBassStep(step: number, time: number): void {
    const bassLine: (number | null)[] = [
      NOTE.E1, NOTE.E2, null, NOTE.E1, NOTE.G1, null, NOTE.A1, NOTE.E1,
      NOTE.E1, NOTE.E2, NOTE.B1, null, NOTE.A1, null, NOTE.G1, NOTE.A1,
      NOTE.E1, NOTE.E2, null, NOTE.E1, NOTE.B1, null, NOTE.D2, NOTE.B1,
      NOTE.A1, null, NOTE.G1, NOTE.A1, NOTE.B1, NOTE.E2, NOTE.D2, NOTE.B1,
    ];

    const bass = bassLine[step];
    if (bass) {
      const cutoff = step % 4 === 0 ? 1150 : 680;
      this.scheduleSynthNote(bass, time, 0.14, 'sawtooth', 0.28, cutoff, 0.005);
    }

    // Syncopated neon cyber lead stabs
    const leadPattern: (number | null)[] = [
      null, null, NOTE.E4, null, null, NOTE.G4, null, NOTE.B4,
      null, null, NOTE.D5, null, NOTE.B4, null, NOTE.A4, null,
      null, null, NOTE.E5, null, null, NOTE.D5, null, NOTE.B4,
      null, NOTE.A4, null, NOTE.G4, null, NOTE.B4, null, null,
    ];
    const lead = leadPattern[step];
    if (lead) {
      this.scheduleSynthNote(lead, time, 0.12, 'square', 0.09, 2800, 0.005);
    }

    // Four-on-the-floor electronic club kick + hats + clap
    if (step % 4 === 0) {
      this.scheduleKick(time, 0.38, 150, 40);
    }
    if (step % 8 === 4) {
      this.scheduleSnare(time, 0.2, 2200);
    }
    if (step % 2 === 1) {
      this.scheduleHiHat(time, 0.08);
    }
  }

  private scheduleSynthNote(
    freq: number,
    time: number,
    duration: number,
    type: OscillatorType,
    peakGain: number,
    cutoffHz: number,
    attackSec: number
  ): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(180, cutoffHz * 0.35), time + duration);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peakGain, time + attackSec);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.musicGain);

    osc.start(time);
    osc.stop(time + duration + 0.02);
  }

  private scheduleGuzhengPluck(freq: number, time: number, peakGain: number): void {
    if (!this.ctx || !this.musicGain) return;
    const dur = 0.72;

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);

    // Slight detuned harmonic for silk-string shimmer
    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2.003, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3400, time);
    filter.frequency.exponentialRampToValueAtTime(520, time + dur);
    filter.Q.value = 3.0;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peakGain, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    const harmGain = this.ctx.createGain();
    harmGain.gain.value = 0.25;

    osc1.connect(filter);
    osc2.connect(harmGain);
    harmGain.connect(filter);
    filter.connect(env);
    env.connect(this.musicGain);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.02);
    osc2.stop(time + dur + 0.02);
  }

  private scheduleKick(time: number, gainPeak: number, startHz: number, endHz: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, time);
    osc.frequency.exponentialRampToValueAtTime(endHz, time + 0.11);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(gainPeak, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);

    osc.connect(env);
    env.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.18);
  }

  private scheduleSnare(time: number, gainPeak: number, cutoffHz: number): void {
    if (!this.ctx || !this.musicGain || !this.whiteNoiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cutoffHz, time);
    filter.Q.value = 1.2;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(gainPeak, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.musicGain);
    src.start(time);
    src.stop(time + 0.16);
  }

  private scheduleHiHat(time: number, gainPeak: number): void {
    if (!this.ctx || !this.musicGain || !this.whiteNoiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6500, time);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(gainPeak, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.musicGain);
    src.start(time);
    src.stop(time + 0.06);
  }

  private playRadioTuningClick(): void {
    try {
      if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running' || !this.whiteNoiseBuffer) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 2600;
      filter.Q.value = 2.0;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.12, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);

      src.connect(filter);
      filter.connect(env);
      env.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.08);
    } catch {
      // Safe no-op
    }
  }

  // =========================================================================
  // ONE-SHOT PROCEDURAL SFX
  // =========================================================================

  public playImpact(intensity: number): void {
    try {
      this.unlock();
      if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
      const power = Math.max(0.1, Math.min(1, Number.isFinite(intensity) ? intensity : 0.5));
      const now = this.ctx.currentTime;

      // Low body thud
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(115 + power * 55, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);

      const oscEnv = this.ctx.createGain();
      oscEnv.gain.setValueAtTime(0.35 * power, now);
      oscEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

      osc.connect(oscEnv);
      oscEnv.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.24);

      // Metallic/chassis crunch burst
      if (this.whiteNoiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.whiteNoiseBuffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(700 + power * 900, now);
        filter.Q.value = 1.4;

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.28 * power, now);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

        src.connect(filter);
        filter.connect(env);
        env.connect(this.sfxGain);
        src.start(now);
        src.stop(now + 0.18);
      }
    } catch {
      // Safe no-op
    }
  }

  public playHorn(isPatrol = false): void {
    try {
      this.unlock();
      if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;

      if (isPatrol) {
        // Crisp double patrol electronic chirp
        const pulses = [0, 0.13];
        for (const offset of pulses) {
          const osc = this.ctx.createOscillator();
          osc.type = 'square';
          osc.frequency.setValueAtTime(880, now + offset);
          osc.frequency.linearRampToValueAtTime(1180, now + offset + 0.09);

          const filter = this.ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 2200;

          const env = this.ctx.createGain();
          env.gain.setValueAtTime(0.0001, now + offset);
          env.gain.linearRampToValueAtTime(0.18, now + offset + 0.01);
          env.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.1);

          osc.connect(filter);
          filter.connect(env);
          env.connect(this.sfxGain);
          osc.start(now + offset);
          osc.stop(now + offset + 0.11);
        }
        return;
      }

      // Authentic dual-tone urban car horn (400Hz + 500Hz)
      const freqs = [400, 500];
      for (const freq of freqs) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1450;

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(0.14, now + 0.018);
        env.gain.setValueAtTime(0.14, now + 0.2);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

        osc.connect(filter);
        filter.connect(env);
        env.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.3);
      }
    } catch {
      // Safe no-op
    }
  }

  public playEmp(): void {
    try {
      this.unlock();
      if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;

      // Sub-bass shockwave boom
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(190, now);
      sub.frequency.exponentialRampToValueAtTime(28, now + 0.55);

      const subEnv = this.ctx.createGain();
      subEnv.gain.setValueAtTime(0.45, now);
      subEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);

      sub.connect(subEnv);
      subEnv.connect(this.sfxGain);
      sub.start(now);
      sub.stop(now + 0.62);

      // Descending electromagnetic laser sweep
      const sweep = this.ctx.createOscillator();
      sweep.type = 'sawtooth';
      sweep.frequency.setValueAtTime(2400, now);
      sweep.frequency.exponentialRampToValueAtTime(130, now + 0.48);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2600, now);
      filter.frequency.exponentialRampToValueAtTime(260, now + 0.48);
      filter.Q.value = 5.0;

      const sweepEnv = this.ctx.createGain();
      sweepEnv.gain.setValueAtTime(0.28, now);
      sweepEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);

      sweep.connect(filter);
      filter.connect(sweepEnv);
      sweepEnv.connect(this.sfxGain);
      sweep.start(now);
      sweep.stop(now + 0.54);
    } catch {
      // Safe no-op
    }
  }

  public playCollect(): void {
    try {
      this.unlock();
      if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const notes = [NOTE.D5, NOTE.G5, NOTE.A5, NOTE.D6];

      notes.forEach((freq, i) => {
        if (!this.ctx || !this.sfxGain) return;
        const start = now + i * 0.065;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(0.2, start + 0.01);
        env.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);

        osc.connect(env);
        env.connect(this.sfxGain);
        osc.start(start);
        osc.stop(start + 0.36);
      });
    } catch {
      // Safe no-op
    }
  }

  public playStunt(): void {
    try {
      this.unlock();
      if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const chord = [NOTE.D4, NOTE.A4, NOTE.D5, NOTE.Fs4 * 2];

      chord.forEach((freq, i) => {
        if (!this.ctx || !this.sfxGain) return;
        const start = now + i * 0.04;
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq * 0.96, start);
        osc.frequency.exponentialRampToValueAtTime(freq, start + 0.12);

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(0.16, start + 0.03);
        env.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);

        osc.connect(env);
        env.connect(this.sfxGain);
        osc.start(start);
        osc.stop(start + 0.68);
      });
    } catch {
      // Safe no-op
    }
  }

  public playMissionComplete(): void {
    try {
      this.unlock();
      if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;

      // Uplifting Vice synth fanfare
      const motif: Array<{ freq: number; offset: number; dur: number; gain: number }> = [
        { freq: NOTE.C5, offset: 0.0, dur: 0.18, gain: 0.2 },
        { freq: NOTE.E5, offset: 0.13, dur: 0.18, gain: 0.2 },
        { freq: NOTE.G5, offset: 0.26, dur: 0.22, gain: 0.22 },
        { freq: NOTE.C6, offset: 0.42, dur: 0.78, gain: 0.24 },
        { freq: NOTE.E5, offset: 0.42, dur: 0.78, gain: 0.15 },
        { freq: NOTE.G5, offset: 0.42, dur: 0.78, gain: 0.15 },
      ];

      for (const n of motif) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(n.freq, now + n.offset);

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(3200, now + n.offset);
        filter.frequency.exponentialRampToValueAtTime(1100, now + n.offset + n.dur);

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, now + n.offset);
        env.gain.linearRampToValueAtTime(n.gain, now + n.offset + 0.02);
        env.gain.exponentialRampToValueAtTime(0.0001, now + n.offset + n.dur);

        osc.connect(filter);
        filter.connect(env);
        env.connect(this.sfxGain);
        osc.start(now + n.offset);
        osc.stop(now + n.offset + n.dur + 0.04);
      }
    } catch {
      // Safe no-op
    }
  }

  public playAchievement(): void {
    try {
      this.unlock();
      if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const notes = [
        { freq: NOTE.G5, offset: 0.0, dur: 0.35 },
        { freq: NOTE.D6, offset: 0.11, dur: 0.55 },
      ];

      for (const n of notes) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, now + n.offset);

        const shimmer = this.ctx.createOscillator();
        shimmer.type = 'triangle';
        shimmer.frequency.setValueAtTime(n.freq * 2, now + n.offset);

        const shimmerGain = this.ctx.createGain();
        shimmerGain.gain.value = 0.2;

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, now + n.offset);
        env.gain.linearRampToValueAtTime(0.22, now + n.offset + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0001, now + n.offset + n.dur);

        osc.connect(env);
        shimmer.connect(shimmerGain);
        shimmerGain.connect(env);
        env.connect(this.sfxGain);

        osc.start(now + n.offset);
        shimmer.start(now + n.offset);
        osc.stop(now + n.offset + n.dur + 0.03);
        shimmer.stop(now + n.offset + n.dur + 0.03);
      }
    } catch {
      // Safe no-op
    }
  }

  public playClick(): void {
    try {
      this.unlock();
      if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1080, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.028);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.14, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.036);
    } catch {
      // Safe no-op
    }
  }

  /**
   * Speed Trap camera SFX: crisp mechanical shutter snap + flash pop,
   * followed by an ascending futuristic neon chime when beating the target
   * speed or a subtle telemetry radar beep when under speed.
   */
  public playSpeedTrap(passedTarget: boolean): void {
    try {
      this.unlock();
      if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;

      // 1. Crisp dual-curtain camera shutter snap ("ka-chk!")
      if (this.whiteNoiseBuffer) {
        const shutterClicks = [
          { offset: 0.0, freq: 3800, dur: 0.026, gain: 0.24 },
          { offset: 0.032, freq: 4700, dur: 0.022, gain: 0.17 },
        ];
        for (const click of shutterClicks) {
          const src = this.ctx.createBufferSource();
          src.buffer = this.whiteNoiseBuffer;

          const filter = this.ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(click.freq, now + click.offset);
          filter.Q.value = 1.8;

          const env = this.ctx.createGain();
          env.gain.setValueAtTime(click.gain, now + click.offset);
          env.gain.exponentialRampToValueAtTime(0.0001, now + click.offset + click.dur);

          src.connect(filter);
          filter.connect(env);
          env.connect(this.sfxGain);
          src.start(now + click.offset);
          src.stop(now + click.offset + click.dur + 0.01);
        }
      }

      // Subtle camera strobe capacitor transient
      const pop = this.ctx.createOscillator();
      pop.type = 'sine';
      pop.frequency.setValueAtTime(1950, now);
      pop.frequency.exponentialRampToValueAtTime(620, now + 0.024);

      const popEnv = this.ctx.createGain();
      popEnv.gain.setValueAtTime(0.11, now);
      popEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

      pop.connect(popEnv);
      popEnv.connect(this.sfxGain);
      pop.start(now);
      pop.stop(now + 0.032);

      // 2. Target-passed ascending neon chime vs. under-speed subtle radar beep
      if (passedTarget) {
        const chimeNotes = [
          { freq: NOTE.G5, offset: 0.055, dur: 0.24, gain: 0.17 },
          { freq: NOTE.B5, offset: 0.115, dur: 0.26, gain: 0.18 },
          { freq: NOTE.D6, offset: 0.175, dur: 0.34, gain: 0.2 },
          { freq: 1567.98, offset: 0.24, dur: 0.56, gain: 0.21 }, // G6 neon shimmer
        ];

        for (const n of chimeNotes) {
          const start = now + n.offset;
          const osc = this.ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(n.freq, start);

          const harmonic = this.ctx.createOscillator();
          harmonic.type = 'triangle';
          harmonic.frequency.setValueAtTime(n.freq * 1.5, start);

          const harmGain = this.ctx.createGain();
          harmGain.gain.value = 0.22;

          const filter = this.ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(5400, start);
          filter.frequency.exponentialRampToValueAtTime(1600, start + n.dur);

          const env = this.ctx.createGain();
          env.gain.setValueAtTime(0.0001, start);
          env.gain.linearRampToValueAtTime(n.gain, start + 0.01);
          env.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);

          osc.connect(filter);
          harmonic.connect(harmGain);
          harmGain.connect(filter);
          filter.connect(env);
          env.connect(this.sfxGain);

          osc.start(start);
          harmonic.start(start);
          osc.stop(start + n.dur + 0.03);
          harmonic.stop(start + n.dur + 0.03);
        }
      } else {
        // Under-speed subtle telemetry radar double-beep
        const beeps = [
          { freq: NOTE.E5, offset: 0.06, dur: 0.075, gain: 0.11 },
          { freq: NOTE.C5, offset: 0.155, dur: 0.11, gain: 0.09 },
        ];
        for (const b of beeps) {
          const start = now + b.offset;
          const osc = this.ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(b.freq, start);

          const env = this.ctx.createGain();
          env.gain.setValueAtTime(0.0001, start);
          env.gain.linearRampToValueAtTime(b.gain, start + 0.008);
          env.gain.exponentialRampToValueAtTime(0.0001, start + b.dur);

          osc.connect(env);
          env.connect(this.sfxGain);
          osc.start(start);
          osc.stop(start + b.dur + 0.02);
        }
      }
    } catch {
      // Safe no-op
    }
  }

  public dispose(): void {
    this.stopRadioLoop();
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.nitroOsc?.stop();
      this.driftSource?.stop();
      this.rainSource?.stop();
      this.sirenOsc?.stop();
      this.sirenLfo?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
    this.initialized = false;
  }
}

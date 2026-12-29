import type { GameSettings } from '../types/game';

/**
 * Procedural Web Audio synthesizer for Chhatrapati: The Swarajya Saga.
 * Synthesizes authentic Sahyadri wind ambience, distant war drum (dhol/nagara)
 * pulse, steel talwar clashes, leather-brass shield blocks, timed parry chimes,
 * stone footsteps, and pentatonic victory/defeat stings. Zero external MP3 dependencies.
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private windNode: AudioBufferSourceNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private envFilter: BiquadFilterNode | null = null;
  private echoGain: GainNode | null = null;
  private activeEnv: 'outdoor' | 'fort_interior' | 'valley' | 'forest' | 'battlefield' = 'outdoor';
  private activeMood: 'exploration' | 'danger' | 'battle' | 'victory' = 'exploration';
  private drumTimerId: number | null = null;
  private active = false;
  private paused = false;
  private settings: Pick<GameSettings, 'masterVolume' | 'sfxVolume' | 'ambienceVolume' | 'muted'> = {
    masterVolume: 0.72,
    sfxVolume: 0.85,
    ambienceVolume: 0.52,
    muted: false,
  };

  public applySettings(
    s: Pick<GameSettings, 'masterVolume' | 'sfxVolume' | 'ambienceVolume' | 'muted'>
  ): void {
    this.settings = { ...s };
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    const targetMaster = s.muted || this.paused ? 0 : s.masterVolume;
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(s.sfxVolume, now, 0.04);
    this.ambienceGain.gain.setTargetAtTime(s.ambienceVolume, now, 0.08);
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const activation = (navigator as { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (activation && !activation.hasBeenActive) return;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      try {
        this.ctx = new AudioCtor();
        this.masterGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.ambienceGain = this.ctx.createGain();

        this.envFilter = this.ctx.createBiquadFilter();
        this.envFilter.type = 'lowpass';
        this.envFilter.frequency.value = 3000;

        const echoDelay = this.ctx.createDelay(1.0);
        echoDelay.delayTime.value = 0.28;
        this.echoGain = this.ctx.createGain();
        this.echoGain.gain.value = 0.14;

        this.sfxGain.connect(this.envFilter);
        this.envFilter.connect(this.masterGain);
        this.envFilter.connect(echoDelay);
        echoDelay.connect(this.echoGain);
        this.echoGain.connect(this.masterGain);

        this.ambienceGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.noiseBuffer = this.createNoiseBuffer(2.5);
        this.setEnvironment(this.activeEnv);
        this.startWindLoop();
        this.applySettings(this.settings);
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setPlayingState(playing: boolean, paused: boolean): void {
    this.active = playing;
    this.paused = paused;
    this.applySettings(this.settings);
    if (playing && !paused) {
      this.startDrumLoop();
    } else {
      this.stopDrumLoop();
    }
  }

  private createNoiseBuffer(durationSec: number): AudioBuffer | null {
    if (!this.ctx) return null;
    const length = Math.floor(this.ctx.sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Warm pink-ish noise
      data[i] = (lastOut + 0.04 * white) / 1.04;
      lastOut = data[i];
      data[i] *= 2.8;
    }
    return buffer;
  }

  private startWindLoop(): void {
    if (!this.ctx || !this.noiseBuffer || !this.ambienceGain || this.windNode) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 1.4;

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 140;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    const g = this.ctx.createGain();
    g.gain.value = 0.28;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ambienceGain);
    src.start();
    this.windNode = src;
  }

  private startDrumLoop(): void {
    if (this.drumTimerId !== null || typeof window === 'undefined') return;
    let beat = 0;
    const intervalMs =
      this.activeMood === 'battle'
        ? 290
        : this.activeMood === 'danger'
          ? 360
          : this.activeMood === 'victory'
            ? 340
            : 480;
    const strengthScale =
      this.activeMood === 'battle' ? 0.36 : this.activeMood === 'danger' ? 0.28 : 0.22;
    const pattern =
      this.activeMood === 'battle'
        ? [1.0, 0.5, 0.75, 0.9, 0.4, 0.8, 1.0, 0.65]
        : [1.0, 0, 0.45, 0.72, 0, 0.4, 0.85, 0.3];
    const tick = () => {
      if (!this.active || this.paused) return;
      const strength = pattern[beat % pattern.length];
      if (strength > 0) {
        this.playWarDrum(strength * strengthScale, beat % 4 === 0 ? 78 : 108);
      }
      beat++;
    };
    tick();
    this.drumTimerId = window.setInterval(tick, intervalMs);
  }

  private stopDrumLoop(): void {
    if (this.drumTimerId !== null) {
      window.clearInterval(this.drumTimerId);
      this.drumTimerId = null;
    }
  }

  private playWarDrum(gainVal: number, baseFreq: number): void {
    if (!this.ctx || !this.ambienceGain || this.settings.muted || this.paused) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 1.4, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.55, now + 0.24);
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.ambienceGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  private pitchJitter(base: number): number {
    return base * (0.92 + Math.random() * 0.16);
  }

  public playSwordSwing(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(this.pitchJitter(1250), now);
    bp.frequency.exponentialRampToValueAtTime(380, now + 0.18);
    bp.Q.value = 1.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.21);
  }

  public playHit(heavy = false): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    // Metallic talwar ring
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(this.pitchJitter(heavy ? 520 : 680), now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.14);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(heavy ? 0.28 : 0.2, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(og);
    og.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.17);

    // Impact burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = heavy ? 1100 : 850;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(heavy ? 0.36 : 0.24, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    src.connect(lp);
    lp.connect(ng);
    ng.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.12);
  }

  public playShieldBlock(parry: boolean): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = parry ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(this.pitchJitter(parry ? 1180 : 210), now);
    osc.frequency.exponentialRampToValueAtTime(parry ? 880 : 95, now + (parry ? 0.32 : 0.15));
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(parry ? 0.34 : 0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (parry ? 0.35 : 0.18));
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  public playTelegraphCue(): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.linearRampToValueAtTime(420, now + 0.22);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playStep(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = this.pitchJitter(420);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.07);
  }

  public playJump(land = false): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(land ? 115 : 155, now);
    osc.frequency.exponentialRampToValueAtTime(land ? 48 : 230, now + 0.1);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(land ? 0.16 : 0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playOutcomeSting(victory: boolean): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    // Raga Bhupali-inspired ascending triad (victory) or solemn descending notes (defeat)
    const notes = victory ? [261.63, 329.63, 392.0, 523.25] : [220.0, 196.0, 164.81];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * (victory ? 0.16 : 0.24);
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.7);
    });
  }

  public setEnvironment(env: 'outdoor' | 'fort_interior' | 'valley' | 'forest' | 'battlefield'): void {
    this.activeEnv = env;
    if (!this.ctx || !this.envFilter || !this.echoGain) return;
    const now = this.ctx.currentTime;
    const cfg =
      env === 'fort_interior'
        ? { freq: 1850, echo: 0.28 }
        : env === 'valley'
          ? { freq: 2600, echo: 0.34 }
          : env === 'forest'
            ? { freq: 1450, echo: 0.08 }
            : env === 'battlefield'
              ? { freq: 3400, echo: 0.22 }
              : { freq: 3000, echo: 0.14 };
    this.envFilter.frequency.setTargetAtTime(cfg.freq, now, 0.25);
    this.echoGain.gain.setTargetAtTime(cfg.echo, now, 0.25);
  }

  public setMood(mood: 'exploration' | 'danger' | 'battle' | 'victory'): void {
    this.activeMood = mood;
    if (this.active && !this.paused) {
      this.stopDrumLoop();
      this.startDrumLoop();
    }
  }

  public updateListener(x: number, y: number, z: number, forwardX: number, forwardZ: number): void {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = x;
      l.positionY.value = y;
      l.positionZ.value = z;
      l.forwardX.value = forwardX;
      l.forwardY.value = 0;
      l.forwardZ.value = forwardZ;
    }
  }

  private createSpatialTarget(worldPos?: { x: number; y: number; z: number }): AudioNode | null {
    if (!this.ctx || !this.sfxGain) return null;
    if (!worldPos || typeof this.ctx.createPanner !== 'function') return this.sfxGain;
    try {
      const p = this.ctx.createPanner();
      p.panningModel = 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = 6;
      p.maxDistance = 120;
      p.rolloffFactor = 1.0;
      if (p.positionX) {
        p.positionX.value = worldPos.x;
        p.positionY.value = worldPos.y;
        p.positionZ.value = worldPos.z;
      }
      p.connect(this.sfxGain);
      return p;
    } catch {
      return this.sfxGain;
    }
  }

  public playTutariBlast(worldPos?: { x: number; y: number; z: number }): void {
    const out = this.createSpatialTarget(worldPos);
    if (!this.ctx || !out || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const notes = [293.66, 392.0, 440.0, 587.33];
    notes.forEach((f, i) => {
      if (!this.ctx) return;
      const t = now + i * 0.14;
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.96, t);
      osc.frequency.linearRampToValueAtTime(f, t + 0.06);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, t);
      lp.frequency.exponentialRampToValueAtTime(680, t + 0.45);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
      osc.connect(lp);
      lp.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + 0.5);
    });
  }

  public playConchShell(worldPos?: { x: number; y: number; z: number }): void {
    const out = this.createSpatialTarget(worldPos);
    if (!this.ctx || !out || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(178, now);
    osc.frequency.linearRampToValueAtTime(196, now + 0.6);
    osc.frequency.exponentialRampToValueAtTime(184, now + 1.9);
    bp.type = 'bandpass';
    bp.frequency.value = 390;
    bp.Q.value = 2.6;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.25);
    g.gain.setValueAtTime(0.28, now + 1.35);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.0);
    osc.connect(bp);
    bp.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 2.05);
  }

  public playCannonFire(worldPos?: { x: number; y: number; z: number }): void {
    const out = this.createSpatialTarget(worldPos);
    if (!this.ctx || !out || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    // Sub-bass cannon thump
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(135, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.55);
    sg.gain.setValueAtTime(0.55, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    sub.connect(sg);
    sg.connect(out);
    sub.start(now);
    sub.stop(now + 0.65);

    // Gunpowder blast & valley echo tail
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(980, now);
    lp.frequency.exponentialRampToValueAtTime(180, now + 1.15);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.45, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    noise.connect(lp);
    lp.connect(ng);
    ng.connect(out);
    noise.start(now);
    noise.stop(now + 1.3);
  }

  public playMusketShot(worldPos?: { x: number; y: number; z: number }): void {
    const out = this.createSpatialTarget(worldPos);
    if (!this.ctx || !out || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1900, now);
    hp.frequency.exponentialRampToValueAtTime(380, now + 0.25);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.36, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(hp);
    hp.connect(g);
    g.connect(out);
    src.start(now);
    src.stop(now + 0.3);
  }

  public playBowRelease(worldPos?: { x: number; y: number; z: number }): void {
    const out = this.createSpatialTarget(worldPos);
    if (!this.ctx || !out || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.14);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playHorseHoof(isGallop = false, worldPos?: { x: number; y: number; z: number }): void {
    const out = this.createSpatialTarget(worldPos);
    if (!this.ctx || !out || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const hits = isGallop ? [0, 0.1, 0.22] : [0, 0.18];
    hits.forEach((offset) => {
      if (!this.ctx || !this.noiseBuffer) return;
      const t = now + offset;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = this.pitchJitter(520);
      bp.Q.value = 3.0;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(isGallop ? 0.15 : 0.1, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      src.connect(bp);
      bp.connect(g);
      g.connect(out);
      src.start(t);
      src.stop(t + 0.07);
    });
  }

  public playDebrisCrash(worldPos?: { x: number; y: number; z: number }): void {
    const out = this.createSpatialTarget(worldPos);
    if (!this.ctx || !out || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, now);
    lp.frequency.exponentialRampToValueAtTime(220, now + 0.55);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.38, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    src.connect(lp);
    lp.connect(g);
    g.connect(out);
    src.start(now);
    src.stop(now + 0.65);
  }

  public playLootChime(rare = false): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const notes = rare ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 880.0];
    notes.forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.08;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  public dispose(): void {
    this.stopDrumLoop();
    try {
      this.windNode?.stop();
    } catch {
      // Ignore already stopped
    }
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}

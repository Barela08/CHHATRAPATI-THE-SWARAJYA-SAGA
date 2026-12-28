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
        this.sfxGain.connect(this.masterGain);
        this.ambienceGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.noiseBuffer = this.createNoiseBuffer(2.5);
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
    const tick = () => {
      if (!this.active || this.paused) return;
      // Subtle heroic Maratha dhol/nagara pulse
      const pattern = [1.0, 0, 0.45, 0.72, 0, 0.4, 0.85, 0.3];
      const strength = pattern[beat % pattern.length];
      if (strength > 0) {
        this.playWarDrum(strength * 0.28, beat % 4 === 0 ? 78 : 108);
      }
      beat++;
    };
    tick();
    this.drumTimerId = window.setInterval(tick, 420);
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

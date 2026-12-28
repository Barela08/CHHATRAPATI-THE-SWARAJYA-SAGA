/**
 * Spatialized Web Audio API Engine for Chhatrapati Shivaji Maharaj's tactical cues.
 *
 * Features:
 * - Preload/stream optional CDN Marathi/Hindi voice packs when `VITE_CDN_ASSETS_BASE_URL` is configured.
 * - Honest procedural brass-horn/tutari cadence fallback + subtitle emission when audio packs are absent.
 * - Spatial 3D positioning via `PannerNode` (falls back gracefully when unsupported).
 * - Ambience ducking envelope during commander orders.
 * - Priority queue with per-cue cooldowns preventing audio spam on mobile.
 * - Mobile autoplay unlock guarded by `navigator.userActivation`.
 */

export type VoiceCuePriority = 1 | 2 | 3; // 3 = urgent (rally/victory), 2 = tactical, 1 = ambient

export interface VoiceOrderCue {
  cueId: string;
  speaker: 'shivaji' | 'mavla';
  priority: VoiceCuePriority;
  subtitleText: string;
  lang: 'en' | 'mr' | 'hi';
  worldPos?: { x: number; y: number; z: number };
  cooldownMs?: number;
  cdnAudioPath?: string;
}

export interface ShivajiVoiceCallbacks {
  onSubtitle?: (cue: VoiceOrderCue | null) => void;
  onDuckAmbience?: (duckLevel: number) => void;
}

const DEFAULT_COOLDOWN_MS = 6_000;

export class ShivajiVoiceEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private volume = 0.85;
  private queue: VoiceOrderCue[] = [];
  private isPlaying = false;
  private lastPlayedAt = new Map<string, number>();
  private audioCache = new Map<string, AudioBuffer>();
  private callbacks: ShivajiVoiceCallbacks;
  private subtitleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(callbacks: ShivajiVoiceCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public unlock(): boolean {
    if (typeof window === 'undefined') return false;
    const nav = navigator as Navigator & { userActivation?: { hasBeenActive: boolean } };
    if (nav.userActivation && !nav.userActivation.hasBeenActive) {
      return false;
    }

    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return false;
      this.ctx = new AudioCtor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public updateListener(x: number, y: number, z: number, forwardX: number, forwardZ: number): void {
    if (!this.ctx) return;
    const listener = this.ctx.listener;
    if (listener.positionX) {
      listener.positionX.value = x;
      listener.positionY.value = y;
      listener.positionZ.value = z;
      listener.forwardX.value = forwardX;
      listener.forwardY.value = 0;
      listener.forwardZ.value = forwardZ;
    }
  }

  /**
   * Enqueue a commander order cue respecting cooldowns and priority ordering.
   * Always emits subtitle fallback even if muted or awaiting mobile audio unlock.
   */
  public enqueueOrder(cue: VoiceOrderCue, nowMs = Date.now()): boolean {
    const cooldown = cue.cooldownMs ?? DEFAULT_COOLDOWN_MS;
    const last = this.lastPlayedAt.get(cue.cueId);
    if (last !== undefined && nowMs - last < cooldown) {
      return false;
    }

    this.lastPlayedAt.set(cue.cueId, nowMs);
    this.queue.push(cue);
    this.queue.sort((a, b) => b.priority - a.priority);
    if (this.queue.length > 5) {
      this.queue.pop();
    }

    this.processNext();
    return true;
  }

  private async processNext(): Promise<void> {
    if (this.isPlaying || this.queue.length === 0) return;
    const cue = this.queue.shift()!;
    this.isPlaying = true;

    // Emit subtitle immediately so players on muted mobile always see tactical orders
    this.callbacks.onSubtitle?.(cue);
    this.callbacks.onDuckAmbience?.(0.32);

    const cdnBase = (import.meta.env as Record<string, string | undefined> | undefined)
      ?.VITE_CDN_ASSETS_BASE_URL;
    let durationMs = 2600;

    if (!this.muted && this.unlock() && this.ctx && this.masterGain) {
      if (cdnBase && cue.cdnAudioPath) {
        const buffer = await this.loadCdnAudioBuffer(
          `${cdnBase.replace(/\/+$/, '')}/${cue.cdnAudioPath.replace(/^\/+/, '')}`
        );
        if (buffer) {
          durationMs = Math.max(1200, Math.round(buffer.duration * 1000));
          this.playSpatialBuffer(buffer, cue.worldPos);
        } else {
          this.playProceduralTutariCadence(cue.priority, cue.worldPos);
        }
      } else {
        this.playProceduralTutariCadence(cue.priority, cue.worldPos);
      }
    }

    if (this.subtitleTimer) clearTimeout(this.subtitleTimer);
    this.subtitleTimer = setTimeout(() => {
      this.callbacks.onDuckAmbience?.(1.0);
      this.callbacks.onSubtitle?.(null);
      this.isPlaying = false;
      this.processNext();
    }, durationMs);
  }

  private async loadCdnAudioBuffer(url: string): Promise<AudioBuffer | null> {
    if (!this.ctx) return null;
    if (this.audioCache.has(url)) return this.audioCache.get(url)!;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const decoded = await this.ctx.decodeAudioData(arr);
      this.audioCache.set(url, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  private playSpatialBuffer(buffer: AudioBuffer, pos?: { x: number; y: number; z: number }): void {
    if (!this.ctx || !this.masterGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    if (pos && typeof this.ctx.createPanner === 'function') {
      const panner = this.ctx.createPanner();
      panner.panningModel = 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = 8;
      panner.maxDistance = 70;
      panner.positionX.value = pos.x;
      panner.positionY.value = pos.y;
      panner.positionZ.value = pos.z;
      src.connect(panner);
      panner.connect(this.masterGain);
    } else {
      src.connect(this.masterGain);
    }

    src.start();
  }

  /**
   * Honest procedural brass-horn (tutari-inspired) signal played when CDN actor
   * voice recordings are not configured.
   */
  private playProceduralTutariCadence(
    priority: VoiceCuePriority,
    pos?: { x: number; y: number; z: number }
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    osc.type = 'sawtooth';
    const baseFreq = priority === 3 ? 220 : priority === 2 ? 196 : 165;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.498, now + 0.28);
    osc.frequency.setValueAtTime(baseFreq * 1.498, now + 0.65);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(680, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.16, now + 0.08);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);

    osc.connect(filter);
    filter.connect(env);

    if (pos && typeof this.ctx.createPanner === 'function') {
      const panner = this.ctx.createPanner();
      panner.panningModel = 'equalpower';
      panner.positionX.value = pos.x;
      panner.positionY.value = pos.y;
      panner.positionZ.value = pos.z;
      env.connect(panner);
      panner.connect(this.masterGain);
    } else {
      env.connect(this.masterGain);
    }

    osc.start(now);
    osc.stop(now + 1.0);
  }

  public dispose(): void {
    if (this.subtitleTimer) {
      clearTimeout(this.subtitleTimer);
      this.subtitleTimer = null;
    }
    this.queue = [];
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

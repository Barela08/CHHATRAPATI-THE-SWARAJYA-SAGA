import type { GameSettings, GraphicsQuality } from '../types/game';

const SETTINGS_STORAGE_KEY = 'chhatrapati_swarajya_settings_v1';
const BEST_SCORE_STORAGE_KEY = 'chhatrapati_swarajya_best_score_v1';

export function detectDeviceCapabilities(): {
  isTouch: boolean;
  isMobileViewport: boolean;
  isSoftwareRenderer: boolean;
  recommendedQuality: GraphicsQuality;
} {
  if (typeof window === 'undefined') {
    return {
      isTouch: false,
      isMobileViewport: false,
      isSoftwareRenderer: false,
      recommendedQuality: 'medium',
    };
  }

  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const isMobileViewport = window.innerWidth <= 900 || window.innerHeight <= 560;
  let isSoftwareRenderer = false;

  try {
    const testCanvas = document.createElement('canvas');
    const gl =
      testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const renderer = String(
          gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || ''
        ).toLowerCase();
        isSoftwareRenderer =
          renderer.includes('swiftshader') ||
          renderer.includes('llvmpipe') ||
          renderer.includes('software');
      }
      const loseExt = gl.getExtension('WEBGL_lose_context');
      loseExt?.loseContext();
    }
  } catch {
    isSoftwareRenderer = false;
  }

  const memoryGb = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 4;

  let recommendedQuality: GraphicsQuality = 'high';
  if (isSoftwareRenderer || isMobileViewport || memoryGb <= 4 || cores <= 4) {
    recommendedQuality = 'medium';
  }
  if (isSoftwareRenderer || (isMobileViewport && memoryGb <= 3)) {
    recommendedQuality = 'low';
  }

  return { isTouch, isMobileViewport, isSoftwareRenderer, recommendedQuality };
}

export function getPresetOverrides(
  quality: GraphicsQuality
): Pick<GameSettings, 'renderScale' | 'shadows' | 'fogEnabled'> {
  switch (quality) {
    case 'low':
      return { renderScale: 0.75, shadows: false, fogEnabled: true };
    case 'medium':
      return { renderScale: 0.9, shadows: true, fogEnabled: true };
    case 'high':
    default:
      return { renderScale: 1.0, shadows: true, fogEnabled: true };
  }
}

export function getDefaultSettings(): GameSettings {
  const caps = detectDeviceCapabilities();
  const preset = getPresetOverrides(caps.recommendedQuality);
  return {
    quality: caps.recommendedQuality,
    renderScale: preset.renderScale,
    shadows: preset.shadows,
    fogEnabled: preset.fogEnabled,
    atmosphere: 'clear',
    masterVolume: 0.72,
    sfxVolume: 0.85,
    ambienceVolume: 0.52,
    muted: false,
    mouseSensitivity: 1.0,
    invertY: false,
    language: 'en',
    theme: 'dark',
    touchControls: 'auto',
  };
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || Number.isNaN(v) || !Number.isFinite(v)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, v));
}

export function loadSettings(): GameSettings {
  const defaults = getDefaultSettings();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const quality: GraphicsQuality =
      parsed.quality === 'low' || parsed.quality === 'medium' || parsed.quality === 'high'
        ? parsed.quality
        : defaults.quality;
    return {
      quality,
      renderScale: clampNum(parsed.renderScale, 0.65, 1.0, defaults.renderScale),
      shadows: typeof parsed.shadows === 'boolean' ? parsed.shadows : defaults.shadows,
      fogEnabled: typeof parsed.fogEnabled === 'boolean' ? parsed.fogEnabled : defaults.fogEnabled,
      atmosphere:
        parsed.atmosphere === 'clear' ||
        parsed.atmosphere === 'monsoon_rain' ||
        parsed.atmosphere === 'night_watch'
          ? parsed.atmosphere
          : defaults.atmosphere,
      masterVolume: clampNum(parsed.masterVolume, 0, 1, defaults.masterVolume),
      sfxVolume: clampNum(parsed.sfxVolume, 0, 1, defaults.sfxVolume),
      ambienceVolume: clampNum(parsed.ambienceVolume, 0, 1, defaults.ambienceVolume),
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : defaults.muted,
      mouseSensitivity: clampNum(parsed.mouseSensitivity, 0.4, 2.0, defaults.mouseSensitivity),
      invertY: typeof parsed.invertY === 'boolean' ? parsed.invertY : defaults.invertY,
      language:
        parsed.language === 'en' || parsed.language === 'mr' || parsed.language === 'hi'
          ? parsed.language
          : defaults.language,
      theme: parsed.theme === 'dark' || parsed.theme === 'light' ? parsed.theme : defaults.theme,
      touchControls:
        parsed.touchControls === 'auto' ||
        parsed.touchControls === 'always' ||
        parsed.touchControls === 'off'
          ? parsed.touchControls
          : defaults.touchControls,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: GameSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage quota or privacy mode fallback
  }
}

export function loadBestScore(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_STORAGE_KEY);
    const val = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

export function saveBestScore(score: number): void {
  if (typeof window === 'undefined') return;
  try {
    const current = loadBestScore();
    if (score > current) {
      window.localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(Math.round(score)));
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Runtime Feature Flags controlling progressive rollout of historical forts,
 * Jasoosi espionage, multiplayer lobbies, WebGPU compute grass, and voice packs.
 */

export interface FeatureFlags {
  jasoosiStealthMode: boolean;
  tacticalUndoStack: boolean;
  authoritativeMultiplayer: boolean;
  webgpuComputeGrass: boolean;
  cdnPhotogrammetryStreaming: boolean;
  actorVoicePackCdn: boolean;
  sentryTelemetry: boolean;
  expandedFortsPreview: boolean;
}

const DEFAULT_FLAGS: FeatureFlags = {
  jasoosiStealthMode: true,
  tacticalUndoStack: true,
  authoritativeMultiplayer: false,
  webgpuComputeGrass: false,
  cdnPhotogrammetryStreaming: false,
  actorVoicePackCdn: false,
  sentryTelemetry: false,
  expandedFortsPreview: true,
};

let currentFlags: FeatureFlags = { ...DEFAULT_FLAGS };

export function getFeatureFlags(): FeatureFlags {
  return { ...currentFlags };
}

export function applyServerFeatureFlags(partial: Partial<FeatureFlags>): FeatureFlags {
  currentFlags = {
    ...currentFlags,
    ...Object.fromEntries(
      Object.entries(partial).filter(
        ([k, v]) => k in DEFAULT_FLAGS && typeof v === 'boolean'
      )
    ),
  };
  return getFeatureFlags();
}

export async function refreshFeatureFlagsFromApi(): Promise<FeatureFlags> {
  try {
    const res = await fetch('/api/feature-flags', { headers: { Accept: 'application/json' } });
    if (!res.ok) return getFeatureFlags();
    const data = (await res.json()) as { flags?: Partial<FeatureFlags> };
    if (data && data.flags && typeof data.flags === 'object') {
      return applyServerFeatureFlags(data.flags);
    }
  } catch {
    // Gracefully retain local safe defaults when offline
  }
  return getFeatureFlags();
}

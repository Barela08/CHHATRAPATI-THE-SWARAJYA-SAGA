/**
 * Secure Cross-Origin `postMessage` Bridge for embedded overlays, iframes, and UI widgets.
 *
 * Safeguards:
 * - Strictly validates `event.origin` against an explicit allowlist (NEVER accepts `*` in production).
 * - Strictly validates typed payload shape & message version before forwarding.
 * - Rejects malformed or oversized messages safely without throwing.
 */

export type BridgeMessageType =
  | 'SWARAJYA_PING'
  | 'SWARAJYA_PONG'
  | 'SWARAJYA_SET_THEME'
  | 'SWARAJYA_SET_LANG'
  | 'SWARAJYA_TACTICAL_ORDER';

export interface BridgeEnvelope {
  channel: 'swarajya.bridge.v1';
  type: BridgeMessageType;
  nonce?: string;
  payload?: Record<string, string | number | boolean>;
}

const VALID_TYPES = new Set<BridgeMessageType>([
  'SWARAJYA_PING',
  'SWARAJYA_PONG',
  'SWARAJYA_SET_THEME',
  'SWARAJYA_SET_LANG',
  'SWARAJYA_TACTICAL_ORDER',
]);

export function getAllowedBridgeOrigins(): string[] {
  const configured = (import.meta.env as Record<string, string | undefined> | undefined)
    ?.VITE_ALLOWED_EMBED_ORIGINS;
  const origins = new Set<string>();
  if (typeof window !== 'undefined' && window.location?.origin) {
    origins.add(window.location.origin);
  }
  if (configured) {
    for (const part of configured.split(',')) {
      const trimmed = part.trim();
      if (trimmed && trimmed !== '*' && /^https?:\/\//.test(trimmed)) {
        origins.add(trimmed);
      }
    }
  }
  return Array.from(origins);
}

export function validateIncomingBridgeMessage(
  origin: string,
  data: unknown,
  allowedOrigins: string[]
): { valid: true; message: BridgeEnvelope } | { valid: false; reason: string } {
  if (!origin || origin === 'null' || !allowedOrigins.includes(origin)) {
    return { valid: false, reason: 'disallowed_origin' };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { valid: false, reason: 'invalid_envelope_type' };
  }

  const candidate = data as Record<string, unknown>;
  if (candidate.channel !== 'swarajya.bridge.v1') {
    return { valid: false, reason: 'channel_mismatch' };
  }
  if (typeof candidate.type !== 'string' || !VALID_TYPES.has(candidate.type as BridgeMessageType)) {
    return { valid: false, reason: 'unknown_message_type' };
  }

  const safePayload: Record<string, string | number | boolean> = {};
  if (candidate.payload !== undefined) {
    if (typeof candidate.payload !== 'object' || candidate.payload === null || Array.isArray(candidate.payload)) {
      return { valid: false, reason: 'invalid_payload_type' };
    }
    const entries = Object.entries(candidate.payload as Record<string, unknown>);
    if (entries.length > 16) {
      return { valid: false, reason: 'payload_too_large' };
    }
    for (const [k, v] of entries) {
      if (typeof v === 'string' && v.length <= 240) {
        safePayload[k] = v;
      } else if (typeof v === 'number' && Number.isFinite(v)) {
        safePayload[k] = v;
      } else if (typeof v === 'boolean') {
        safePayload[k] = v;
      } else {
        return { valid: false, reason: 'unsafe_payload_value' };
      }
    }
  }

  return {
    valid: true,
    message: {
      channel: 'swarajya.bridge.v1',
      type: candidate.type as BridgeMessageType,
      nonce: typeof candidate.nonce === 'string' ? candidate.nonce.slice(0, 64) : undefined,
      payload: Object.keys(safePayload).length > 0 ? safePayload : undefined,
    },
  };
}

export function postBridgeMessage(
  targetWindow: Window,
  targetOrigin: string,
  message: BridgeEnvelope,
  allowedOrigins: string[]
): boolean {
  if (!targetOrigin || targetOrigin === '*' || !allowedOrigins.includes(targetOrigin)) {
    return false;
  }
  targetWindow.postMessage(message, targetOrigin);
  return true;
}

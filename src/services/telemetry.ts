/**
 * Honest client telemetry & error tracking hook (Sentry-compatible interface).
 *
 * When `VITE_SENTRY_DSN` is unset, events are kept strictly in an in-memory
 * bounded ring buffer — no fake remote telemetry calls are ever emitted.
 */

export interface TelemetryEvent {
  id: string;
  level: 'info' | 'warning' | 'error';
  message: string;
  context?: Record<string, string | number | boolean>;
  timestampIso: string;
}

const MAX_BUFFER = 32;
const buffer: TelemetryEvent[] = [];

export function isSentryConfigured(): boolean {
  const dsn = (import.meta.env as Record<string, string | undefined> | undefined)?.VITE_SENTRY_DSN;
  return typeof dsn === 'string' && dsn.trim().startsWith('https://');
}

export function captureTelemetryEvent(
  level: TelemetryEvent['level'],
  message: string,
  context?: TelemetryEvent['context']
): TelemetryEvent {
  const evt: TelemetryEvent = {
    id: `tel_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
    level,
    message: message.slice(0, 280),
    context,
    timestampIso: new Date().toISOString(),
  };
  buffer.push(evt);
  if (buffer.length > MAX_BUFFER) buffer.shift();
  return evt;
}

export function getRecentTelemetryEvents(): TelemetryEvent[] {
  return [...buffer];
}

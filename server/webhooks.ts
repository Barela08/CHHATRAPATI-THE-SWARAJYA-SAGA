import crypto from 'node:crypto';
import type { Request, Response } from 'express';

const MAX_WEBHOOK_SKEW_SEC = 300; // 5-minute replay window
const MAX_SEEN_EVENTS = 2048;

// Bounded replay-protection dedupe store (eventId -> unix expiry sec)
const seenEventIds = new Map<string, number>();

function pruneSeenEvents(nowUnixSec: number): void {
  if (seenEventIds.size < MAX_SEEN_EVENTS) return;
  for (const [id, exp] of seenEventIds.entries()) {
    if (exp <= nowUnixSec) seenEventIds.delete(id);
  }
  while (seenEventIds.size >= MAX_SEEN_EVENTS) {
    const oldestKey = seenEventIds.keys().next().value;
    if (!oldestKey) break;
    seenEventIds.delete(oldestKey);
  }
}

export interface WebhookVerifyResult {
  ok: true;
  eventId: string;
}

export interface WebhookVerifyFailure {
  ok: false;
  status: number;
  error: string;
}

/**
 * Timing-safe HMAC-SHA256 webhook signature verification with replay protection.
 * Required headers:
 *   x-swarajya-timestamp: unix seconds
 *   x-swarajya-signature: sha256=<64-char hex>
 *   x-swarajya-event-id: optional unique idempotency key (falls back to body digest)
 */
export function verifyWebhookRequest(
  rawBody: Buffer,
  timestampHeader: string | undefined,
  signatureHeader: string | undefined,
  eventIdHeader: string | undefined,
  secret: string,
  nowUnixSec = Math.floor(Date.now() / 1000)
): WebhookVerifyResult | WebhookVerifyFailure {
  if (!timestampHeader || !signatureHeader) {
    return { ok: false, status: 401, error: 'Missing webhook signature or timestamp header.' };
  }

  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts) || Math.abs(nowUnixSec - ts) > MAX_WEBHOOK_SKEW_SEC) {
    return { ok: false, status: 401, error: 'Webhook timestamp expired or outside allowed skew.' };
  }

  if (!signatureHeader.startsWith('sha256=')) {
    return { ok: false, status: 401, error: 'Invalid signature scheme; expected sha256=.' };
  }

  const providedHex = signatureHeader.slice('sha256='.length).trim();
  if (!/^[0-9a-f]{64}$/i.test(providedHex)) {
    return { ok: false, status: 401, error: 'Malformed HMAC-SHA256 digest.' };
  }

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(`${timestampHeader}.`)
    .update(rawBody)
    .digest('hex');

  const providedBuf = Buffer.from(providedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return { ok: false, status: 401, error: 'Webhook signature mismatch.' };
  }

  pruneSeenEvents(nowUnixSec);
  const eventId =
    eventIdHeader && eventIdHeader.trim().length > 0
      ? eventIdHeader.trim().slice(0, 128)
      : crypto.createHash('sha256').update(rawBody).digest('hex');

  const existingExp = seenEventIds.get(eventId);
  if (existingExp && existingExp > nowUnixSec) {
    return { ok: false, status: 409, error: 'Duplicate webhook event rejected (replay protection).' };
  }

  seenEventIds.set(eventId, nowUnixSec + MAX_WEBHOOK_SKEW_SEC * 2);
  return { ok: true, eventId };
}

export function resetWebhookDedupeStoreForTests(): void {
  seenEventIds.clear();
}

export function createWebhookVerifyHandler() {
  return (req: Request, res: Response): void => {
    const secret = process.env.WEBHOOK_SECRET?.trim() ?? '';
    if (!secret) {
      res.status(503).json({
        ok: false,
        error: 'WEBHOOK_SECRET is not configured on this server.',
      });
      return;
    }

    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    const result = verifyWebhookRequest(
      rawBody,
      req.header('x-swarajya-timestamp'),
      req.header('x-swarajya-signature'),
      req.header('x-swarajya-event-id'),
      secret
    );

    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }

    res.status(200).json({
      ok: true,
      verified: true,
      eventId: result.eventId,
      receivedBytes: rawBody.byteLength,
      verifiedAtIso: new Date().toISOString(),
    });
  };
}

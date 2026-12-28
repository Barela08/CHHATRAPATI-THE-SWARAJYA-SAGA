import type { NextFunction, Request, Response } from 'express';

/**
 * Sliding-window in-memory rate limiter for HTTP API and WebSocket frames.
 * Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
 */

interface Bucket {
  timestamps: number[];
}

export class SlidingWindowRateLimiter {
  private buckets = new Map<string, Bucket>();
  private maxRequests: number;
  private windowMs: number;
  private lastCleanup = Date.now();

  constructor(maxRequests: number, windowMs: number) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  public allow(key: string, nowMs = Date.now()): { allowed: boolean; remaining: number; retryAfterSec: number } {
    if (nowMs - this.lastCleanup > Math.max(30_000, this.windowMs * 2)) {
      this.cleanup(nowMs);
    }

    const cutoff = nowMs - this.windowMs;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [] };
      this.buckets.set(key, bucket);
    }

    // Drop timestamps outside window
    while (bucket.timestamps.length > 0 && bucket.timestamps[0] <= cutoff) {
      bucket.timestamps.shift();
    }

    if (bucket.timestamps.length >= this.maxRequests) {
      const oldest = bucket.timestamps[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      return { allowed: false, remaining: 0, retryAfterSec };
    }

    bucket.timestamps.push(nowMs);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - bucket.timestamps.length),
      retryAfterSec: 0,
    };
  }

  public removeKey(key: string): void {
    this.buckets.delete(key);
  }

  private cleanup(nowMs: number): void {
    this.lastCleanup = nowMs;
    const cutoff = nowMs - this.windowMs;
    for (const [k, b] of this.buckets.entries()) {
      while (b.timestamps.length > 0 && b.timestamps[0] <= cutoff) {
        b.timestamps.shift();
      }
      if (b.timestamps.length === 0) {
        this.buckets.delete(k);
      }
    }
  }
}

export function createRateLimitMiddleware(limiter: SlidingWindowRateLimiter, scope: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const result = limiter.allow(`${scope}:${ip}`);
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(429).json({
        ok: false,
        code: 'rate_limited',
        message: `Too many requests for ${scope}. Please retry in ${result.retryAfterSec}s.`,
      });
      return;
    }
    next();
  };
}

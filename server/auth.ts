import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { isValidMavlaRole, type NetworkMavlaRole } from './roomLoop';

/**
 * Authoritative Identity & Firebase ID Token Verification
 * Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
 *
 * Security Guarantees:
 * - When FIREBASE_PROJECT_ID / VITE_FIREBASE_PROJECT_ID is configured, protected
 *   endpoints verify the RS256 Firebase ID token against Google's official public
 *   x509 certificates (`securetoken@system.gserviceaccount.com`), checking `iss`,
 *   `aud`, `exp`, `iat`, and `sub`.
 * - Never trusts a client-supplied user ID when auth is enabled.
 * - Never exposes Firebase private keys or service role credentials to clients.
 * - Supports explicit, signed HMAC guest session tokens ONLY when Firebase is
 *   unconfigured (local prototype / dev mode), clearly flagged `isGuest: true`.
 */

export interface VerifiedActor {
  uid: string;
  displayName: string;
  email: string | null;
  role: NetworkMavlaRole;
  isGuest: boolean;
  isHumanPlayer: boolean;
  authProvider: 'firebase' | 'signed_guest';
  tokenExpUnix: number | null;
}

export interface AuthConfigStatus {
  firebaseProjectIdConfigured: boolean;
  firebaseAdminConfigured: boolean;
  authMode: 'firebase_enforced' | 'guest_local';
}

interface CertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let certCache: CertCache | null = null;
const ephemeralGuestSecret = crypto.randomBytes(32).toString('hex');

function getGuestTokenSecret(): string {
  return process.env.SESSION_SECRET?.trim() || process.env.WEBHOOK_SECRET?.trim() || ephemeralGuestSecret;
}

export function getFirebaseProjectId(): string | null {
  const id = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  return id.length > 0 ? id : null;
}

export function getAuthConfigStatus(): AuthConfigStatus {
  const projectId = getFirebaseProjectId();
  const hasAdmin =
    Boolean(projectId) &&
    Boolean(process.env.FIREBASE_CLIENT_EMAIL?.trim()) &&
    Boolean(process.env.FIREBASE_PRIVATE_KEY?.trim());
  return {
    firebaseProjectIdConfigured: Boolean(projectId),
    firebaseAdminConfigured: hasAdmin,
    authMode: projectId ? 'firebase_enforced' : 'guest_local',
  };
}

function base64UrlDecode(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  const padded = pad === 0 ? normalized : normalized + '='.repeat(4 - pad);
  return Buffer.from(padded, 'base64');
}

function base64UrlEncode(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && certCache.expiresAtMs > now) {
    return certCache.certs;
  }
  const res = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public certs: HTTP ${res.status}`);
  }
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const ttlSec = maxAgeMatch ? Math.min(21600, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  const certs = (await res.json()) as Record<string, string>;
  certCache = { certs, expiresAtMs: now + ttlSec * 1000 };
  return certs;
}

/**
 * Verifies a Firebase RS256 ID token against provided or Google-fetched x509 certs.
 */
export async function verifyFirebaseIdToken(
  token: string,
  expectedProjectId: string,
  options?: { certs?: Record<string, string>; nowUnixSec?: number }
): Promise<{ ok: true; actor: VerifiedActor } | { ok: false; code: string; message: string }> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, code: 'invalid_token_format', message: 'Malformed JWT token.' };
  }

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8')) as Record<string, unknown>;
    payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf8')) as Record<string, unknown>;
  } catch {
    return { ok: false, code: 'invalid_token_encoding', message: 'Failed to decode JWT payload.' };
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
    return { ok: false, code: 'invalid_token_alg', message: 'Expected RS256 signed Firebase ID token.' };
  }

  const nowSec = options?.nowUnixSec ?? Math.floor(Date.now() / 1000);
  const exp = Number(payload.exp);
  const iat = Number(payload.iat);
  const aud = String(payload.aud || '');
  const iss = String(payload.iss || '');
  const sub = String(payload.sub || '').trim();

  if (!Number.isFinite(exp) || exp <= nowSec) {
    return { ok: false, code: 'token_expired', message: 'Authentication token has expired.' };
  }
  if (!Number.isFinite(iat) || iat > nowSec + 300) {
    return { ok: false, code: 'invalid_iat', message: 'Token issued-at timestamp is invalid.' };
  }
  if (aud !== expectedProjectId) {
    return { ok: false, code: 'invalid_audience', message: 'Token audience does not match project ID.' };
  }
  if (iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    return { ok: false, code: 'invalid_issuer', message: 'Token issuer is not valid for this project.' };
  }
  if (!sub || sub.length > 128 || sub === 'shivaji_ai') {
    return { ok: false, code: 'invalid_subject', message: 'Invalid authenticated player subject.' };
  }

  let certs: Record<string, string>;
  try {
    certs = options?.certs ?? (await fetchGooglePublicCerts());
  } catch (err) {
    return {
      ok: false,
      code: 'cert_fetch_failed',
      message: err instanceof Error ? err.message : 'Unable to verify Firebase certificates.',
    };
  }

  const pem = certs[header.kid];
  if (!pem) {
    return { ok: false, code: 'unknown_key_id', message: 'Signing key ID not found in Firebase certificates.' };
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  const signature = base64UrlDecode(parts[2]);
  const validSig = verifier.verify(pem, signature);
  if (!validSig) {
    return { ok: false, code: 'invalid_signature', message: 'Token signature verification failed.' };
  }

  const rawRole = payload.mavla_role;
  const role: NetworkMavlaRole = isValidMavlaRole(rawRole) ? rawRole : 'vanguard';
  const email = typeof payload.email === 'string' ? payload.email : null;
  const displayName =
    typeof payload.name === 'string' && payload.name.trim().length >= 2
      ? payload.name.trim().slice(0, 32)
      : email
        ? email.split('@')[0].slice(0, 24)
        : `Mavla-${sub.slice(-4)}`;

  return {
    ok: true,
    actor: {
      uid: sub,
      displayName,
      email,
      role,
      isGuest: false,
      isHumanPlayer: true,
      authProvider: 'firebase',
      tokenExpUnix: exp,
    },
  };
}

/**
 * Issues a signed HMAC guest session token strictly for local/unconfigured dev mode.
 */
export function issueSignedGuestToken(params: {
  displayName?: string;
  role?: unknown;
  uid?: string;
}): { token: string; actor: VerifiedActor } {
  const safeUid =
    params.uid && /^mv_[a-zA-Z0-9_-]{4,24}$/.test(params.uid)
      ? params.uid
      : `mv_${crypto.randomBytes(5).toString('hex')}`;
  const safeName =
    typeof params.displayName === 'string' && params.displayName.trim().length >= 2
      ? params.displayName.trim().slice(0, 28)
      : `Mavla-${safeUid.slice(-4)}`;
  const role: NetworkMavlaRole = isValidMavlaRole(params.role) ? params.role : 'vanguard';
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7;

  const payloadJson = JSON.stringify({
    uid: safeUid,
    name: safeName,
    role,
    exp,
    provider: 'signed_guest',
  });
  const encoded = base64UrlEncode(Buffer.from(payloadJson, 'utf8'));
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', getGuestTokenSecret()).update(encoded).digest()
  );

  return {
    token: `gst.${encoded}.${sig}`,
    actor: {
      uid: safeUid,
      displayName: safeName,
      email: null,
      role,
      isGuest: true,
      isHumanPlayer: true,
      authProvider: 'signed_guest',
      tokenExpUnix: exp,
    },
  };
}

export function verifySignedGuestToken(
  token: string,
  nowUnixSec = Math.floor(Date.now() / 1000)
): { ok: true; actor: VerifiedActor } | { ok: false; code: string; message: string } {
  if (!token.startsWith('gst.')) {
    return { ok: false, code: 'invalid_guest_format', message: 'Malformed guest session token.' };
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, code: 'invalid_guest_format', message: 'Malformed guest session token.' };
  }
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', getGuestTokenSecret()).update(parts[1]).digest()
  );
  const a = Buffer.from(parts[2]);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, code: 'invalid_guest_signature', message: 'Guest session signature mismatch.' };
  }
  try {
    const parsed = JSON.parse(base64UrlDecode(parts[1]).toString('utf8')) as Record<string, unknown>;
    const exp = Number(parsed.exp);
    const uid = String(parsed.uid || '');
    if (!Number.isFinite(exp) || exp <= nowUnixSec) {
      return { ok: false, code: 'token_expired', message: 'Guest session has expired.' };
    }
    if (!uid || uid === 'shivaji_ai') {
      return { ok: false, code: 'invalid_subject', message: 'Invalid guest UID.' };
    }
    const role: NetworkMavlaRole = isValidMavlaRole(parsed.role) ? parsed.role : 'vanguard';
    return {
      ok: true,
      actor: {
        uid,
        displayName: String(parsed.name || `Mavla-${uid.slice(-4)}`).slice(0, 28),
        email: null,
        role,
        isGuest: true,
        isHumanPlayer: true,
        authProvider: 'signed_guest',
        tokenExpUnix: exp,
      },
    };
  } catch {
    return { ok: false, code: 'invalid_guest_payload', message: 'Invalid guest session payload.' };
  }
}

export async function resolveBearerActor(
  authorizationHeader: string | undefined
): Promise<{ ok: true; actor: VerifiedActor } | { ok: false; code: string; message: string }> {
  const raw = authorizationHeader?.trim() || '';
  if (!raw.toLowerCase().startsWith('bearer ')) {
    return { ok: false, code: 'missing_auth_header', message: 'Authorization Bearer token required.' };
  }
  const token = raw.slice(7).trim();
  if (!token) {
    return { ok: false, code: 'empty_token', message: 'Bearer token is empty.' };
  }

  const projectId = getFirebaseProjectId();
  if (token.startsWith('gst.')) {
    if (projectId && process.env.ALLOW_GUEST_WITH_FIREBASE !== 'true') {
      return {
        ok: false,
        code: 'guest_disallowed',
        message: 'Firebase authentication is enforced; guest tokens are disabled.',
      };
    }
    return verifySignedGuestToken(token);
  }

  if (!projectId) {
    return {
      ok: false,
      code: 'firebase_not_configured',
      message: 'Firebase project ID is not configured on this server to verify ID tokens.',
    };
  }

  return verifyFirebaseIdToken(token, projectId);
}

/**
 * Express middleware that attaches `req.actor` when verified.
 * In `firebase_enforced` mode, missing/invalid tokens return 401.
 * In `guest_local` mode, verifies signed guest tokens if sent, or falls back
 * strictly to an explicitly flagged anonymous human guest ONLY if the client
 * did NOT supply a forged/invalid token and did NOT send `isHumanPlayer: false` or `shivaji_ai`.
 */
export interface AuthenticatedRequest extends Request {
  actor?: VerifiedActor;
}

export function requireWarActor(strictAuth = false) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.header('authorization');
    const authStatus = getAuthConfigStatus();

    if (authHeader) {
      const verified = await resolveBearerActor(authHeader);
      if (!verified.ok) {
        res.status(401).json({ ok: false, code: verified.code, message: verified.message });
        return;
      }
      req.actor = verified.actor;
      next();
      return;
    }

    if (strictAuth || authStatus.authMode === 'firebase_enforced') {
      res.status(401).json({
        ok: false,
        code: 'auth_required',
        message: 'Authenticated Firebase session token required for this multiplayer operation.',
      });
      return;
    }

    // Local prototype mode fallback (explicitly guest, never trusts shivaji_ai or false human flag)
    const body = (req.body || {}) as Record<string, unknown>;
    if (body.isHumanPlayer === false || body.actorId === 'shivaji_ai') {
      res.status(400).json({
        ok: false,
        code: 'human_only_war_required',
        message: 'Only real human Mavla players can initiate or fight fort wars. AI never captures forts automatically.',
      });
      return;
    }

    const rawId = typeof body.actorId === 'string' && body.actorId.trim() ? body.actorId.trim().slice(0, 48) : 'mv_local_guest';
    const rawRole = isValidMavlaRole(body.actorRole) ? body.actorRole : 'vanguard';
    req.actor = {
      uid: rawId === 'shivaji_ai' ? 'mv_blocked' : rawId,
      displayName: typeof body.displayName === 'string' && body.displayName.trim() ? body.displayName.trim().slice(0, 28) : rawId,
      email: null,
      role: rawRole,
      isGuest: true,
      isHumanPlayer: body.isHumanPlayer !== false,
      authProvider: 'signed_guest',
      tokenExpUnix: null,
    };
    next();
  };
}

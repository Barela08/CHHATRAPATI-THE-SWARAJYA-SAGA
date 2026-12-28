/**
 * Client Authentication Service (Firebase Identity Toolkit REST + Signed Local Guest)
 * Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
 *
 * Security Rules:
 * - Uses ONLY public VITE_FIREBASE_API_KEY in the browser. Never stores admin keys.
 * - Verifies all tokens on the Node.js server before privileged multiplayer writes.
 * - Stores only non-secret session metadata in localStorage for UX convenience;
 *   world sovereignty and player stats NEVER live in localStorage.
 */

export interface AuthSession {
  uid: string;
  displayName: string;
  email: string | null;
  role: 'vanguard' | 'jasoos_scout' | 'cliff_climber' | 'sea_raider';
  isGuest: boolean;
  authProvider: 'firebase' | 'signed_guest';
  idToken: string;
  refreshToken: string | null;
  expiresAtMs: number | null;
  accountStatus: 'active';
}

const SESSION_PREF_KEY = 'swarajya_auth_session_v1';

function getFirebaseApiKey(): string | null {
  const key = (import.meta.env as Record<string, string | undefined>)?.VITE_FIREBASE_API_KEY;
  return key && key.trim().length > 0 ? key.trim() : null;
}

export function isFirebaseClientConfigured(): boolean {
  return Boolean(getFirebaseApiKey());
}

export function loadStoredSession(): AuthSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_PREF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed || typeof parsed.idToken !== 'string' || !parsed.uid) return null;
    if (parsed.expiresAtMs && parsed.expiresAtMs < Date.now() && !parsed.refreshToken) {
      window.localStorage.removeItem(SESSION_PREF_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveSession(session: AuthSession | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!session) {
      window.localStorage.removeItem(SESSION_PREF_KEY);
    } else {
      window.localStorage.setItem(SESSION_PREF_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota/privacy restrictions
  }
}

function mapFirebaseError(code: string): string {
  if (code.includes('EMAIL_EXISTS')) return 'An account with this email already exists.';
  if (code.includes('EMAIL_NOT_FOUND') || code.includes('INVALID_PASSWORD') || code.includes('INVALID_LOGIN_CREDENTIALS')) {
    return 'Invalid email or password.';
  }
  if (code.includes('WEAK_PASSWORD')) return 'Password must be at least 6 characters long.';
  if (code.includes('INVALID_EMAIL')) return 'Please enter a valid email address.';
  if (code.includes('TOO_MANY_ATTEMPTS')) return 'Too many attempts. Please wait and try again.';
  return `Authentication error: ${code}`;
}

export async function registerWithEmail(params: {
  email: string;
  password: string;
  displayName: string;
  role: AuthSession['role'];
}): Promise<{ ok: true; session: AuthSession } | { ok: false; error: string }> {
  const apiKey = getFirebaseApiKey();
  if (!apiKey) {
    return {
      ok: false,
      error: 'Firebase client credentials (VITE_FIREBASE_API_KEY) are not configured on this deployment. Use Guest Mavla session or configure Firebase.',
    };
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: params.email.trim(),
          password: params.password,
          returnSecureToken: true,
        }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: mapFirebaseError(String(data?.error?.message || 'SIGNUP_FAILED')) };
    }

    // Set display name on Firebase profile
    await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:update?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idToken: data.idToken,
          displayName: params.displayName.trim().slice(0, 28),
          returnSecureToken: false,
        }),
      }
    ).catch(() => {});

    const session: AuthSession = {
      uid: String(data.localId),
      displayName: params.displayName.trim().slice(0, 28),
      email: String(data.email || params.email),
      role: params.role,
      isGuest: false,
      authProvider: 'firebase',
      idToken: String(data.idToken),
      refreshToken: data.refreshToken ? String(data.refreshToken) : null,
      expiresAtMs: Date.now() + Math.max(60, Number(data.expiresIn || 3600)) * 1000,
      accountStatus: 'active',
    };
    saveSession(session);
    return { ok: true, session };
  } catch {
    return { ok: false, error: 'Network error connecting to Firebase Authentication.' };
  }
}

export async function loginWithEmail(params: {
  email: string;
  password: string;
  role: AuthSession['role'];
}): Promise<{ ok: true; session: AuthSession } | { ok: false; error: string }> {
  const apiKey = getFirebaseApiKey();
  if (!apiKey) {
    return {
      ok: false,
      error: 'Firebase client credentials (VITE_FIREBASE_API_KEY) are not configured on this deployment. Use Guest Mavla session or configure Firebase.',
    };
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: params.email.trim(),
          password: params.password,
          returnSecureToken: true,
        }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: mapFirebaseError(String(data?.error?.message || 'LOGIN_FAILED')) };
    }

    const session: AuthSession = {
      uid: String(data.localId),
      displayName: String(data.displayName || params.email.split('@')[0]).slice(0, 28),
      email: String(data.email || params.email),
      role: params.role,
      isGuest: false,
      authProvider: 'firebase',
      idToken: String(data.idToken),
      refreshToken: data.refreshToken ? String(data.refreshToken) : null,
      expiresAtMs: Date.now() + Math.max(60, Number(data.expiresIn || 3600)) * 1000,
      accountStatus: 'active',
    };
    saveSession(session);
    return { ok: true, session };
  } catch {
    return { ok: false, error: 'Network error connecting to Firebase Authentication.' };
  }
}

export async function startSignedGuestSession(params: {
  displayName: string;
  role: AuthSession['role'];
}): Promise<{ ok: true; session: AuthSession } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/auth/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.message || 'Guest session rejected by server.' };
    }
    const session: AuthSession = {
      uid: data.actor.uid,
      displayName: data.actor.displayName,
      email: null,
      role: data.actor.role,
      isGuest: true,
      authProvider: 'signed_guest',
      idToken: data.token,
      refreshToken: null,
      expiresAtMs: data.actor.tokenExpUnix ? data.actor.tokenExpUnix * 1000 : null,
      accountStatus: 'active',
    };
    saveSession(session);
    return { ok: true, session };
  } catch {
    return { ok: false, error: 'Unable to reach server auth endpoint.' };
  }
}

export function logoutSession(): void {
  saveSession(null);
}

export function getAuthHeaders(session: AuthSession | null): Record<string, string> {
  if (!session?.idToken) return {};
  return { Authorization: `Bearer ${session.idToken}` };
}

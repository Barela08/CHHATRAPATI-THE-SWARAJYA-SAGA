import { useEffect, useState } from 'react';
import {
  isFirebaseClientConfigured,
  loginWithEmail,
  logoutSession,
  registerWithEmail,
  startSignedGuestSession,
  type AuthSession,
} from '../services/auth';

interface AuthModalProps {
  open: boolean;
  session: AuthSession | null;
  onSessionChange: (session: AuthSession | null) => void;
  onClose: () => void;
}

type ServerAuthStatus = {
  firebaseProjectIdConfigured: boolean;
  firebaseAdminConfigured: boolean;
  authMode: 'firebase_enforced' | 'guest_local';
};

export function AuthModal({ open, session, onSessionChange, onClose }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'guest'>('guest');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('Mavla Sardar');
  const [role, setRole] = useState<AuthSession['role']>('vanguard');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverStatus, setServerStatus] = useState<ServerAuthStatus | null>(null);

  const clientFirebaseReady = isFirebaseClientConfigured();

  useEffect(() => {
    if (!open) return;
    fetch('/api/auth/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ServerAuthStatus | null) => {
        if (data) {
          setServerStatus(data);
          if (data.authMode === 'firebase_enforced') {
            setMode('login');
          }
        }
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'register') {
        const res = await registerWithEmail({ email, password, displayName, role });
        if (!res.ok) setError(res.error);
        else {
          onSessionChange(res.session);
          onClose();
        }
      } else if (mode === 'login') {
        const res = await loginWithEmail({ email, password, role });
        if (!res.ok) setError(res.error);
        else {
          onSessionChange(res.session);
          onClose();
        }
      } else {
        const res = await startSignedGuestSession({ displayName, role });
        if (!res.ok) setError(res.error);
        else {
          onSessionChange(res.session);
          onClose();
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Player Identity and Authentication"
    >
      <div className="w-full max-w-md rounded-lg border border-[#c89b3c]/70 bg-[#18120d] p-5 text-[#f4ede1] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#c89b3c]/30 pb-3">
          <div>
            <h2 className="font-display text-lg font-bold tracking-wider text-[#f0c878]">
              Mavla Identity
            </h2>
            <p className="text-[11px] text-[#cbba9b]">
              Chhatrapati: The Swarajya Saga · HackifyPro
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close identity modal"
            className="rounded px-2 py-1 text-sm text-[#cbba9b] hover:bg-white/10 hover:text-white"
          >
            ✕
          </button>
        </div>

        {/* Honest Auth Infrastructure Status */}
        <div className="mt-3 rounded border border-[#c89b3c]/30 bg-[#231a12] px-3 py-2 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="text-[#cbba9b]">Firebase Client SDK</span>
            <span className={clientFirebaseReady ? 'font-bold text-[#39E879]' : 'font-bold text-[#f7c85c]'}>
              {clientFirebaseReady ? 'Configured' : 'Missing VITE_FIREBASE_API_KEY'}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-[#cbba9b]">Server Auth Policy</span>
            <span className="font-semibold text-[#f0c878]">
              {serverStatus?.authMode === 'firebase_enforced' ? 'Firebase Enforced' : 'Signed Guest (Dev Mode)'}
            </span>
          </div>
        </div>

        {session ? (
          <div className="mt-4 space-y-3">
            <div className="rounded border border-[#39E879]/40 bg-[#121f17] p-3 text-xs">
              <div className="font-display text-sm font-bold text-[#39E879]">{session.displayName}</div>
              <div className="mt-1 text-[#d6e0db]">ID: <span className="font-mono">{session.uid}</span></div>
              {session.email && <div className="text-[#d6e0db]">Email: {session.email}</div>}
              <div className="mt-1 flex flex-wrap gap-2 text-[10px]">
                <span className="rounded bg-[#261d15] px-2 py-0.5 text-[#f0c878]">Role: {session.role}</span>
                <span className="rounded bg-[#261d15] px-2 py-0.5 text-[#00C8D7]">
                  Provider: {session.authProvider === 'firebase' ? 'Firebase Verified' : 'Server-Signed Guest'}
                </span>
                <span className="rounded bg-[#261d15] px-2 py-0.5 text-[#39E879]">Status: {session.accountStatus}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  logoutSession();
                  onSessionChange(null);
                }}
                className="rounded border border-[#b71c1c]/80 bg-[#3a1616] px-4 py-2 text-xs font-bold text-[#ffcdd2] hover:bg-[#4f1e1e]"
              >
                Log Out
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded bg-[#e67e22] px-4 py-2 text-xs font-bold text-[#14100d]"
              >
                Continue
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <div className="grid grid-cols-3 gap-1 rounded bg-[#231a12] p-1 text-xs">
              {(['guest', 'login', 'register'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setMode(tab);
                    setError(null);
                  }}
                  className={`rounded py-1.5 font-semibold capitalize ${
                    mode === tab ? 'bg-[#e67e22] text-[#14100d]' : 'text-[#cbba9b] hover:text-white'
                  }`}
                >
                  {tab === 'guest' ? 'Guest Mavla' : tab}
                </button>
              ))}
            </div>

            {(mode === 'register' || mode === 'guest') && (
              <div>
                <label className="block text-[11px] font-semibold text-[#e2b45d]">Display Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={28}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1 w-full rounded border border-[#c89b3c]/40 bg-[#120e0a] px-3 py-2 text-xs text-white focus:border-[#f0c878] focus:outline-none"
                />
              </div>
            )}

            {(mode === 'login' || mode === 'register') && (
              <>
                <div>
                  <label className="block text-[11px] font-semibold text-[#e2b45d]">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="mavla@example.com"
                    className="mt-1 w-full rounded border border-[#c89b3c]/40 bg-[#120e0a] px-3 py-2 text-xs text-white focus:border-[#f0c878] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#e2b45d]">Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1 w-full rounded border border-[#c89b3c]/40 bg-[#120e0a] px-3 py-2 text-xs text-white focus:border-[#f0c878] focus:outline-none"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-[#e2b45d]">Mavla Combat Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as AuthSession['role'])}
                className="mt-1 w-full rounded border border-[#c89b3c]/40 bg-[#120e0a] px-3 py-2 text-xs text-white"
              >
                <option value="vanguard">Vanguard (Sword & Dhal)</option>
                <option value="jasoos_scout">Jasoos Scout (Stealth & Sabotage)</option>
                <option value="cliff_climber">Cliff Climber (Night Ascent)</option>
                <option value="sea_raider">Sea Raider (Konkan Armada)</option>
              </select>
            </div>

            {error && (
              <div className="rounded border border-[#e53935]/60 bg-[#321212] px-3 py-2 text-[11px] text-[#ffcdd2]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded bg-[#e67e22] py-2.5 text-xs font-bold tracking-wider text-[#14100d] hover:bg-[#f39c12] disabled:opacity-50"
            >
              {busy
                ? 'Verifying…'
                : mode === 'register'
                  ? 'Create Firebase Account'
                  : mode === 'login'
                    ? 'Sign In with Firebase'
                    : 'Start Signed Guest Session'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default AuthModal;

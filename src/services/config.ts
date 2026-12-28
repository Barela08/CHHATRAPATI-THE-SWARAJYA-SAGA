/**
 * Honest runtime configuration detector for external services.
 * Never fabricates credentials or claims production services are connected
 * when environment variables are absent.
 */

export interface ExternalServiceStatus {
  firebaseConfigured: boolean;
  supabaseConfigured: boolean;
  multiplayerConfigured: boolean;
  mode: 'local_prototype' | 'hybrid' | 'production_ready';
}

function hasEnv(key: string): boolean {
  const val = (import.meta.env as Record<string, string | undefined>)[key];
  return typeof val === 'string' && val.trim().length > 0;
}

export function getExternalServiceStatus(): ExternalServiceStatus {
  const firebaseConfigured =
    hasEnv('VITE_FIREBASE_API_KEY') &&
    hasEnv('VITE_FIREBASE_AUTH_DOMAIN') &&
    hasEnv('VITE_FIREBASE_PROJECT_ID') &&
    hasEnv('VITE_FIREBASE_APP_ID');

  const supabaseConfigured =
    hasEnv('VITE_SUPABASE_URL') && hasEnv('VITE_SUPABASE_ANON_KEY');

  const multiplayerConfigured = hasEnv('VITE_MULTIPLAYER_WS_URL');

  const mode =
    firebaseConfigured && supabaseConfigured && multiplayerConfigured
      ? 'production_ready'
      : firebaseConfigured || supabaseConfigured || multiplayerConfigured
        ? 'hybrid'
        : 'local_prototype';

  return {
    firebaseConfigured,
    supabaseConfigured,
    multiplayerConfigured,
    mode,
  };
}

// Vite's pilot mode deliberately has no fallback to the production Firebase project.
export const PILOT_FIREBASE_PROJECT = 'tossit-iphone-pilot';

export function readPilotConfig(env: Record<string, string | boolean | undefined>) {
  const apiKey = env.VITE_PILOT_FIREBASE_API_KEY;
  const appId = env.VITE_PILOT_FIREBASE_APP_ID;
  const endpoint = env.VITE_SERVER_API_URL;
  if (env.VITE_USE_FIREBASE_EMULATORS === 'true' || env.VITE_DATE_POLICY_V2_ENABLED !== 'true'
    || typeof apiKey !== 'string' || !/^AIza[A-Za-z0-9_-]{35}$/.test(apiKey)
    || typeof appId !== 'string' || !/^1:\d+:web:[a-f0-9]+$/.test(appId)
    || typeof endpoint !== 'string'
    || !/^https:\/\/br-twilight-darkness-bg1c0xrm-tossitpilotapi\.compute\.(?:[a-z0-9-]+\.)+neon\.tech\/?$/.test(endpoint)) {
    throw new Error('Invalid TossIt pilot configuration; refusing to use live services.');
  }
  const messagingSenderId = appId.split(':')[1];
  return {
    apiKey, appId, messagingSenderId, projectId: PILOT_FIREBASE_PROJECT,
    authDomain: `${PILOT_FIREBASE_PROJECT}.firebaseapp.com`,
    storageBucket: `${PILOT_FIREBASE_PROJECT}.firebasestorage.app`,
  };
}

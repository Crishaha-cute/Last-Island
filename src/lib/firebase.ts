import { initializeApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';

// Load local firebase-applet-config.json if present (gitignored in external deploys like Vercel)
const localConfigs = import.meta.glob<{ default: FirebaseOptions }>(
  '../../firebase-applet-config.json',
  { eager: true },
);
const localFileConfig = Object.values(localConfigs)[0]?.default;

const envConfig: FirebaseOptions = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const resolvedConfig: FirebaseOptions | null =
  localFileConfig?.apiKey && localFileConfig?.projectId
    ? localFileConfig
    : envConfig.apiKey && envConfig.projectId
      ? envConfig
      : null;

export const isFirebaseConfigured = Boolean(resolvedConfig);

let authInstance: Auth | null = null;
let googleProviderInstance: GoogleAuthProvider | null = null;

if (resolvedConfig) {
  const app = initializeApp(resolvedConfig);
  authInstance = getAuth(app);
  googleProviderInstance = new GoogleAuthProvider();
}

export const auth = authInstance;
export const googleAuthProvider = googleProviderInstance;

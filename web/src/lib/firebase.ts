import type { FirebaseApp, FirebaseOptions } from 'firebase/app';
import type { Analytics } from 'firebase/analytics';
import type { Auth } from 'firebase/auth';

/**
 * CARTEL PLAY Firebase project.
 *
 * The web client config is public by design (it only identifies the project).
 * Every value can be overridden with a VITE_FIREBASE_* environment variable.
 */
const env = import.meta.env;

export const firebaseConfig: FirebaseOptions = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'AIzaSyCpB6oOnPn4eHd5G_0Xle3e5mSTd1gsDZI',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'cartel-play.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'cartel-play',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'cartel-play.firebasestorage.app',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '47286939136',
  appId: env.VITE_FIREBASE_APP_ID || '1:47286939136:web:c3e840413abb67f0f7f2e5',
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || 'G-910N9L846T',
};

let appPromise: Promise<FirebaseApp> | null = null;

/** The single Firebase app instance, reused across HMR reloads and StrictMode. */
export function getFirebaseApp(): Promise<FirebaseApp> {
  if (!appPromise) {
    appPromise = import('firebase/app')
      .then(({ getApp, getApps, initializeApp }) =>
        getApps().length > 0 ? getApp() : initializeApp(firebaseConfig),
      )
      .catch((error) => {
        appPromise = null;
        throw error;
      });
  }
  return appPromise;
}

let analyticsPromise: Promise<Analytics | null> | null = null;

/**
 * Analytics is only collected in production builds, or when
 * VITE_FIREBASE_ANALYTICS=true is set for a dev window.
 * Returns null when the browser cannot support analytics.
 */
export function getFirebaseAnalytics(): Promise<Analytics | null> {
  if (analyticsPromise) return analyticsPromise;

  analyticsPromise = (async () => {
    if (typeof window === 'undefined') return null;
    const enabled = import.meta.env.PROD || import.meta.env.VITE_FIREBASE_ANALYTICS === 'true';
    if (!enabled || !firebaseConfig.measurementId) return null;

    const app = await getFirebaseApp();
    const { getAnalytics, isSupported } = await import('firebase/analytics');
    if (!(await isSupported())) return null;
    return getAnalytics(app);
  })().catch((error) => {
    if (import.meta.env.DEV) console.warn('[firebase] analytics unavailable', error);
    return null;
  });

  return analyticsPromise;
}

/** Log a custom analytics event. A no-op when analytics is disabled or unsupported. */
export async function logFirebaseEvent(name: string, params?: Record<string, unknown>): Promise<void> {
  const analytics = await getFirebaseAnalytics();
  if (!analytics) return;
  const { logEvent } = await import('firebase/analytics');
  logEvent(analytics, name, params);
}

let authPromise: Promise<Auth> | null = null;

/** Firebase Auth, loaded on demand so guests never download the auth SDK. */
export function getFirebaseAuth(): Promise<Auth> {
  if (!authPromise) {
    authPromise = getFirebaseApp()
      .then(async (app) => {
        const { getAuth } = await import('firebase/auth');
        return getAuth(app);
      })
      .catch((error) => {
        authPromise = null;
        throw error;
      });
  }
  return authPromise;
}

/** Opens the Google account picker and returns a Firebase ID token for the server. */
export async function signInWithGoogle(): Promise<string> {
  const auth = await getFirebaseAuth();
  const { GoogleAuthProvider, signInWithPopup } = await import('firebase/auth');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const credential = await signInWithPopup(auth, provider);
  return credential.user.getIdToken();
}

/** Turns Firebase Auth errors into copy a player can act on. */
export function googleAuthErrorMessage(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === 'string') {
    switch (code) {
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return 'Google sign-in was cancelled. You can try again or use your email and password.';
      case 'auth/popup-blocked':
        return 'Your browser blocked the Google window. Allow pop-ups for this site and try again.';
      case 'auth/operation-not-allowed':
        return 'Google sign-in is not enabled for this Firebase project yet.';
      case 'auth/unauthorized-domain':
        return 'This domain is not authorised for Google sign-in in Firebase.';
      case 'auth/network-request-failed':
        return 'Google sign-in needs a connection. Check your network and try again.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Wait a moment and try again.';
      case 'auth/account-exists-with-different-credential':
        return 'This email already uses a different sign-in method.';
      default:
        break;
    }
  }
  return (error as Error | null)?.message || 'Google sign-in failed. Please try again.';
}

/** Boot the SDK after the app starts. Never lets Firebase break the storefront. */
export function initFirebase(): void {
  void getFirebaseApp().catch((error) => {
    if (import.meta.env.DEV) console.warn('[firebase] initialisation failed', error);
  });
  void getFirebaseAnalytics();
}

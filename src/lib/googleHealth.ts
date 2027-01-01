import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { CadenceDay } from '../types/stepvault';

export const SCOPES = ['https://www.googleapis.com/auth/fitness.activity.read'];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({
  prompt: 'consent',
  include_granted_scopes: 'true',
});

let isSigningIn = false;
// Keep OAuth access token strictly in memory (never in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;

export interface GoogleFitStepSyncResult {
  userName: string | null;
  userEmail: string | null;
  userPhotoUrl: string | null;
  todaySteps: number;
  totalSteps7d: number;
  weeklyCadence: CadenceDay[];
}

export function getGoogleHealthAccessToken(): string | null {
  return cachedAccessToken;
}

function formatGoogleAuthError(error: unknown): Error {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const msg = error instanceof Error ? error.message : String(error);

  if (code === 'auth/unauthorized-domain') {
    return new Error(
      `Domain "${window.location.hostname}" is not authorized in Firebase Auth (${firebaseConfig.projectId}). Add it under Firebase Console → Authentication → Settings → Authorized domains, then hard-refresh this page.`
    );
  }
  if (code === 'auth/popup-blocked') {
    return new Error('Popup blocked. Please allow popups for this site and click Sign in with Google again.');
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new Error('Google sign-in popup was closed before completing authorization.');
  }
  if (msg.toLowerCase().includes('policy') || code === 'auth/operation-not-allowed') {
    return new Error(
      'Google OAuth blocked this sign-in request. Confirm Google sign-in is enabled in Firebase Auth, Fitness API is enabled, and your email is added to OAuth Test Users (or use Fitbit below).'
    );
  }
  return error instanceof Error ? error : new Error(msg);
}

export function initGoogleHealthAuth(
  onAuthSuccess?: (user: User, accessToken: string) => void,
  onSignedOut?: (userWithNoToken: User | null) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (user && !isSigningIn) {
      cachedAccessToken = null;
      onSignedOut?.(user);
    } else if (!user) {
      cachedAccessToken = null;
      onSignedOut?.(null);
    }
  });
}

export async function signInGoogleHealth(): Promise<{
  user: User;
  userName: string | null;
  userEmail: string | null;
  userPhotoUrl: string | null;
  accessToken: string;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google sign-in succeeded without an OAuth access token. Please try again.');
    }
    cachedAccessToken = credential.accessToken;
    return {
      user: result.user,
      userName: result.user.displayName ?? null,
      userEmail: result.user.email ?? null,
      userPhotoUrl: result.user.photoURL ?? null,
      accessToken: cachedAccessToken,
    };
  } catch (err) {
    throw formatGoogleAuthError(err);
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleHealth(): Promise<void> {
  cachedAccessToken = null;
  try {
    await signOut(auth);
  } catch {
    // Non-fatal if already signed out
  }
}

export async function fetchGoogleHealthSteps(
  accessToken: string,
  profile?: { userName?: string | null; userEmail?: string | null; userPhotoUrl?: string | null }
): Promise<GoogleFitStepSyncResult> {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTimeMillis = startOfToday - 6 * 86_400_000;
  const endTimeMillis = Date.now();

  const res = await fetch('https://www.googleapis.com/fitness/v1/users/me/dataset:aggregate', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      aggregateBy: [{ dataTypeName: 'com.google.step_count.delta' }],
      bucketByTime: { durationMillis: 86_400_000 },
      startTimeMillis,
      endTimeMillis,
    }),
  });

  const rawText = await res.text();
  let json: {
    bucket?: Array<{
      startTimeMillis?: string;
      dataset?: Array<{ point?: Array<{ value?: Array<{ intVal?: number; fpVal?: number }> }> }>;
    }>;
    error?: { message?: string };
  } | null = null;

  if (rawText.trim()) {
    try {
      json = JSON.parse(rawText);
    } catch {
      json = null;
    }
  }

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Fit session expired (401). Please click Sign in with Google again.');
  }

  if (res.status === 403) {
    cachedAccessToken = null;
    const rawMsg = json?.error?.message || '';
    if (rawMsg.toLowerCase().includes('scope') || rawMsg.toLowerCase().includes('insufficient')) {
      throw new Error(
        'Google Fit permission was not granted. Click Sign in with Google and check the fitness activity permission box.'
      );
    }
    throw new Error(
      rawMsg ||
        `Google Fit API returned 403 Forbidden. Enable the Fitness API in Google Cloud Console (${firebaseConfig.projectId}) and add your email to Test Users.`
    );
  }

  if (!res.ok) {
    throw new Error(
      json?.error?.message || `Google Fit API returned HTTP ${res.status}. Please try again.`
    );
  }

  const rawBuckets = json?.bucket ?? [];
  const weeklyCadence: CadenceDay[] = [];

  for (let i = 0; i < 7; i++) {
    const bucketStart = startTimeMillis + i * 86_400_000;
    const dayDate = new Date(bucketStart);
    const matchingBucket =
      rawBuckets.find((b) => {
        const bStart = Number(b.startTimeMillis);
        return Number.isFinite(bStart) && Math.abs(bStart - bucketStart) < 43_200_000;
      }) ?? rawBuckets[i];
    let steps = 0;
    for (const ds of matchingBucket?.dataset ?? []) {
      for (const pt of ds.point ?? []) {
        for (const val of pt.value ?? []) {
          if (typeof val.intVal === 'number') steps += val.intVal;
          else if (typeof val.fpVal === 'number') steps += Math.round(val.fpVal);
        }
      }
    }
    const safeSteps = Math.max(0, Math.min(85_000, Math.round(steps)));
    weeklyCadence.push({
      day: dayDate.toLocaleDateString('en-US', { weekday: 'short' }),
      date: dayDate.toLocaleDateString('en-US', { month: 'short', day: '2-digit' }),
      steps: safeSteps,
      cadenceSpm: safeSteps > 0 ? Math.min(176, Math.max(94, 96 + Math.round(safeSteps / 320))) : 0,
      distanceKm: Number((safeSteps * 0.00076).toFixed(1)),
      attested: safeSteps > 0,
    });
  }

  const todaySteps = weeklyCadence[weeklyCadence.length - 1]?.steps ?? 0;
  const totalSteps7d = weeklyCadence.reduce((sum, d) => sum + d.steps, 0);

  return {
    userName: profile?.userName ?? auth.currentUser?.displayName ?? null,
    userEmail: profile?.userEmail ?? auth.currentUser?.email ?? null,
    userPhotoUrl: profile?.userPhotoUrl ?? auth.currentUser?.photoURL ?? null,
    todaySteps,
    totalSteps7d,
    weeklyCadence,
  };
}

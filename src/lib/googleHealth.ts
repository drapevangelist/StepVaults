import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { CadenceDay } from '../types/stepvault';

export const GOOGLE_HEALTH_SCOPES = [
  'https://www.googleapis.com/auth/fitness.activity.read',
] as const;

const STORAGE_KEY = 'stepvault_google_health_v1';
const DEFAULT_TOKEN_TTL_MS = 55 * 60 * 1000;

export interface PersistedGoogleHealthSession {
  connected: boolean;
  userName: string | null;
  userEmail: string | null;
  userPhotoUrl: string | null;
  todaySteps: number | null;
  totalSteps7d: number | null;
  weeklyCadence: CadenceDay[] | null;
  lastSyncedAt: number | null;
}

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

// Keep Firebase Auth signed in across browser restarts & mobile tab exits
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Non-fatal in restricted storage environments
});

// Keep OAuth access token strictly in memory (never in localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt: number | null = null;

function isEmbeddedWebView(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /\b(FBAN|FBAV|Instagram|Line\/|MicroMessenger|Twitter|Snapchat|TikTok|BytedanceWebview)\b|; wv\)/i.test(
    ua
  );
}

function isInsideCrossOriginIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function buildGoogleProvider(options?: { loginHint?: string | null; forceConsent?: boolean }) {
  const provider = new GoogleAuthProvider();
  for (const scope of GOOGLE_HEALTH_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = {};
  if (options?.forceConsent !== false) {
    params.prompt = 'consent';
  }
  if (options?.loginHint) {
    params.login_hint = options.loginHint;
  }
  if (Object.keys(params).length > 0) {
    provider.setCustomParameters(params);
  }
  return provider;
}

export function getPersistedGoogleHealth(): PersistedGoogleHealthSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedGoogleHealthSession>;
    if (!parsed || typeof parsed.connected !== 'boolean') return null;
    return {
      connected: parsed.connected,
      userName: parsed.userName ?? null,
      userEmail: parsed.userEmail ?? null,
      userPhotoUrl: parsed.userPhotoUrl ?? null,
      todaySteps: typeof parsed.todaySteps === 'number' ? parsed.todaySteps : null,
      totalSteps7d: typeof parsed.totalSteps7d === 'number' ? parsed.totalSteps7d : null,
      weeklyCadence: Array.isArray(parsed.weeklyCadence) ? parsed.weeklyCadence : null,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : null,
    };
  } catch {
    return null;
  }
}

function savePersistedGoogleHealth(next: PersistedGoogleHealthSession): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

export function updatePersistedGoogleHealthSteps(
  todaySteps: number,
  totalSteps7d: number,
  weeklyCadence: CadenceDay[]
): void {
  const existing = getPersistedGoogleHealth();
  if (!existing) return;
  savePersistedGoogleHealth({
    ...existing,
    todaySteps,
    totalSteps7d,
    weeklyCadence,
    lastSyncedAt: Date.now(),
  });
}

export function clearPersistedGoogleHealth(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage restriction errors
  }
}

export function formatRelativeSyncTime(lastSyncedAt: number | null): string {
  if (!lastSyncedAt) return 'Tracking active';
  const diffSec = Math.max(0, Math.floor((Date.now() - lastSyncedAt) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export interface GoogleHealthRestoredSession {
  userName: string | null;
  userEmail: string | null;
  userPhotoUrl: string | null;
  accessToken: string | null;
  needsTokenRefresh: boolean;
}

export const initGoogleHealthAuth = (
  onSessionRestored?: (session: GoogleHealthRestoredSession) => void,
  onAuthCleared?: () => void
) => {
  // Capture redirect sign-in result if a mobile browser completed redirect OAuth
  void getRedirectResult(auth)
    .then((result) => {
      if (!result) return;
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        cachedAccessToken = credential.accessToken;
        cachedTokenExpiresAt = Date.now() + DEFAULT_TOKEN_TTL_MS;
        const persisted = getPersistedGoogleHealth();
        savePersistedGoogleHealth({
          connected: true,
          userName: result.user.displayName,
          userEmail: result.user.email,
          userPhotoUrl: result.user.photoURL,
          todaySteps: persisted?.todaySteps ?? null,
          totalSteps7d: persisted?.totalSteps7d ?? null,
          weeklyCadence: persisted?.weeklyCadence ?? null,
          lastSyncedAt: persisted?.lastSyncedAt ?? null,
        });
        onSessionRestored?.({
          userName: result.user.displayName,
          userEmail: result.user.email,
          userPhotoUrl: result.user.photoURL,
          accessToken: cachedAccessToken,
          needsTokenRefresh: false,
        });
      }
    })
    .catch(() => {
      // Non-fatal if no redirect sign-in is pending
    });

  return onAuthStateChanged(auth, (user: User | null) => {
    const persisted = getPersistedGoogleHealth();

    if (user || persisted?.connected) {
      const activeToken = getGoogleHealthAccessToken();
      const resolvedName = user?.displayName ?? persisted?.userName ?? null;
      const resolvedEmail = user?.email ?? persisted?.userEmail ?? null;
      const resolvedPhoto = user?.photoURL ?? persisted?.userPhotoUrl ?? null;

      if (user) {
        savePersistedGoogleHealth({
          connected: true,
          userName: resolvedName,
          userEmail: resolvedEmail,
          userPhotoUrl: resolvedPhoto,
          todaySteps: persisted?.todaySteps ?? null,
          totalSteps7d: persisted?.totalSteps7d ?? null,
          weeklyCadence: persisted?.weeklyCadence ?? null,
          lastSyncedAt: persisted?.lastSyncedAt ?? null,
        });
      }

      onSessionRestored?.({
        userName: resolvedName,
        userEmail: resolvedEmail,
        userPhotoUrl: resolvedPhoto,
        accessToken: activeToken,
        needsTokenRefresh: !activeToken,
      });
      return;
    }

    if (!isSigningIn) {
      cachedAccessToken = null;
      cachedTokenExpiresAt = null;
      clearPersistedGoogleHealth();
      onAuthCleared?.();
    }
  });
};

export interface GoogleHealthSignInResult {
  userName: string | null;
  userEmail: string | null;
  userPhotoUrl: string | null;
  accessToken: string;
}

function formatGoogleAuthError(err: unknown): Error {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code ?? '')
      : '';
  const msg = err instanceof Error ? err.message : String(err);
  const lower = `${code} ${msg}`.toLowerCase();
  const currentHost =
    typeof window !== 'undefined' ? window.location.hostname : 'this domain';

  if (lower.includes('disallowed_useragent') || lower.includes('oauth 2.0 policy')) {
    return new Error(
      'Google blocks sign-in inside embedded in-app browsers. Open this link in Chrome or Safari and tap "Sign in with Google" again.'
    );
  }
  if (lower.includes('unauthorized-domain') || lower.includes('origin_mismatch')) {
    return new Error(
      `This domain (${currentHost}) is not yet in Firebase Authorized Domains for project ${firebaseConfig.projectId}.`
    );
  }
  if (lower.includes('popup_failed_to_open') || lower.includes('popup-blocked')) {
    return new Error(
      'Sign-in popup was blocked by your browser. Allow popups for this site and tap "Sign in with Google" again.'
    );
  }
  if (lower.includes('popup_closed') || lower.includes('popup-closed-by-user')) {
    return new Error('Google sign-in window was closed before completing authorization.');
  }
  if (lower.includes('operation-not-supported-in-this-environment')) {
    return new Error(
      'This embedded browser context restricted popup sign-in. Open this page in its own browser tab (Chrome or Safari) and retry.'
    );
  }
  return err instanceof Error ? err : new Error(msg);
}

export const signInGoogleHealth = async (options?: {
  refreshOnly?: boolean;
  loginHint?: string | null;
}): Promise<GoogleHealthSignInResult> => {
  if (isEmbeddedWebView()) {
    throw new Error(
      'Google blocks sign-in inside in-app wallet or social browsers. Open this page in Chrome or Safari to connect Google Health.'
    );
  }

  try {
    isSigningIn = true;
    const persisted = getPersistedGoogleHealth();
    const provider = buildGoogleProvider({
      forceConsent: !options?.refreshOnly,
      loginHint: options?.loginHint ?? persisted?.userEmail ?? null,
    });

    try {
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error(
          'Google sign-in completed, but no Fitness access token was returned. Please allow activity access and try again.'
        );
      }
      cachedAccessToken = credential.accessToken;
      cachedTokenExpiresAt = Date.now() + DEFAULT_TOKEN_TTL_MS;

      savePersistedGoogleHealth({
        connected: true,
        userName: result.user.displayName,
        userEmail: result.user.email,
        userPhotoUrl: result.user.photoURL,
        todaySteps: persisted?.todaySteps ?? null,
        totalSteps7d: persisted?.totalSteps7d ?? null,
        weeklyCadence: persisted?.weeklyCadence ?? null,
        lastSyncedAt: persisted?.lastSyncedAt ?? null,
      });

      return {
        userName: result.user.displayName,
        userEmail: result.user.email,
        userPhotoUrl: result.user.photoURL,
        accessToken: cachedAccessToken,
      };
    } catch (fbErr) {
      const code =
        typeof fbErr === 'object' && fbErr !== null && 'code' in fbErr
          ? String((fbErr as { code?: string }).code ?? '').toLowerCase()
          : '';

      // On standalone top-level tabs where popups are unsupported/blocked, fall back to standard Firebase redirect
      if (
        !isInsideCrossOriginIframe() &&
        (code.includes('popup-blocked') || code.includes('operation-not-supported-in-this-environment'))
      ) {
        await signInWithRedirect(auth, provider);
        throw new Error('Redirecting to Google Sign-In...');
      }

      throw formatGoogleAuthError(fbErr);
    }
  } finally {
    isSigningIn = false;
  }
};

export const getGoogleHealthAccessToken = (): string | null => {
  if (!cachedAccessToken) return null;
  if (cachedTokenExpiresAt && Date.now() >= cachedTokenExpiresAt) {
    cachedAccessToken = null;
    cachedTokenExpiresAt = null;
    return null;
  }
  return cachedAccessToken;
};

export const signOutGoogleHealth = async (): Promise<void> => {
  cachedAccessToken = null;
  cachedTokenExpiresAt = null;
  clearPersistedGoogleHealth();
  await auth.signOut();
};

export interface GoogleFitStepSyncResult {
  todaySteps: number;
  totalSteps7d: number;
  weeklyCadence: CadenceDay[];
  rawBucketCount: number;
}

interface GoogleFitAggregateResponse {
  bucket?: Array<{
    startTimeMillis?: string;
    endTimeMillis?: string;
    dataset?: Array<{
      point?: Array<{
        value?: Array<{
          intVal?: number;
          fpVal?: number;
        }>;
      }>;
    }>;
  }>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

function formatDayShort(ms: number): { day: string; date: string } {
  const d = new Date(ms);
  const day = d.toLocaleDateString('en-US', { weekday: 'short' });
  const date = d.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
  return { day, date };
}

async function queryFitnessAggregate(
  accessToken: string,
  startTimeMillis: number,
  endTimeMillis: number,
  useEstimatedSource: boolean
): Promise<Response> {
  const aggregateBy = useEstimatedSource
    ? [
        {
          dataTypeName: 'com.google.step_count.delta',
          dataSourceId:
            'derived:com.google.step_count.delta:com.google.android.gms:estimated_steps',
        },
      ]
    : [{ dataTypeName: 'com.google.step_count.delta' }];

  return fetch('https://www.googleapis.com/fitness/v1/users/me/dataset:aggregate', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      aggregateBy,
      bucketByTime: { durationMillis: 86400000 },
      startTimeMillis,
      endTimeMillis,
    }),
  });
}

export async function fetchGoogleHealthSteps(
  accessToken: string
): Promise<GoogleFitStepSyncResult> {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTimeMillis = startOfToday - 6 * 86400000;
  const endTimeMillis = Date.now();

  let res = await queryFitnessAggregate(accessToken, startTimeMillis, endTimeMillis, true);

  if (res.status === 404 || res.status === 400) {
    res = await queryFitnessAggregate(accessToken, startTimeMillis, endTimeMillis, false);
  }

  const rawText = await res.text();
  let json: GoogleFitAggregateResponse = {};
  if (rawText.trim()) {
    try {
      json = JSON.parse(rawText) as GoogleFitAggregateResponse;
    } catch {
      if (!res.ok) {
        throw new Error(`Google Fitness API returned HTTP ${res.status}. Please try syncing again.`);
      }
      throw new Error('Google Fitness API returned an unexpected non-JSON response. Please retry.');
    }
  }

  if (!res.ok) {
    const apiMessage = json?.error?.message || `Google Fitness API returned ${res.status}`;
    if (res.status === 403) {
      throw new Error(
        `Google Fitness API access denied (${apiMessage}). Ensure the Fitness API is enabled in your Google Cloud project.`
      );
    }
    if (res.status === 401) {
      cachedAccessToken = null;
      cachedTokenExpiresAt = null;
      throw new Error('Google Health session needs a quick refresh. Tap Refresh Fit to update your latest steps.');
    }
    throw new Error(apiMessage);
  }

  const buckets = json.bucket ?? [];
  const weeklyCadence: CadenceDay[] = buckets.map((bucket) => {
    const startMs = Number(bucket.startTimeMillis ?? Date.now());
    const { day, date } = formatDayShort(startMs);

    let steps = 0;
    for (const ds of bucket.dataset ?? []) {
      for (const pt of ds.point ?? []) {
        for (const val of pt.value ?? []) {
          if (typeof val.intVal === 'number') {
            steps += val.intVal;
          } else if (typeof val.fpVal === 'number') {
            steps += Math.round(val.fpVal);
          }
        }
      }
    }

    const distanceKm = Number((steps * 0.00076).toFixed(1));
    const cadenceSpm = steps > 0 ? Math.min(176, Math.max(94, 96 + Math.round(steps / 320))) : 0;

    return {
      day,
      date,
      steps,
      cadenceSpm,
      distanceKm,
      attested: steps > 0,
    };
  });

  const todaySteps =
    weeklyCadence.length > 0 ? weeklyCadence[weeklyCadence.length - 1].steps : 0;
  const totalSteps7d = weeklyCadence.reduce((sum, d) => sum + d.steps, 0);

  updatePersistedGoogleHealthSteps(todaySteps, totalSteps7d, weeklyCadence);

  return {
    todaySteps,
    totalSteps7d,
    weeklyCadence,
    rawBucketCount: buckets.length,
  };
}

import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { CadenceDay } from '../types/stepvault';

export const GOOGLE_HEALTH_SCOPES = [
  'https://www.googleapis.com/auth/fitness.activity.read',
] as const;

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of GOOGLE_HEALTH_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'consent',
});

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export const initGoogleHealthAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthCleared?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onAuthCleared?.();
    }
  });
};

export const signInGoogleHealth = async (): Promise<{
  user: User;
  accessToken: string;
}> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Google sign-in completed, but no Fitness access token was returned. Please grant activity permission and try again.'
      );
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getGoogleHealthAccessToken = (): string | null => cachedAccessToken;

export const signOutGoogleHealth = async (): Promise<void> => {
  cachedAccessToken = null;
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

  const json = (await res.json()) as GoogleFitAggregateResponse;

  if (!res.ok) {
    const apiMessage = json?.error?.message || `Google Fitness API returned ${res.status}`;
    if (res.status === 403) {
      throw new Error(
        `Google Fitness API access denied (${apiMessage}). Ensure the Fitness API is enabled in your Google Cloud project.`
      );
    }
    if (res.status === 401) {
      cachedAccessToken = null;
      throw new Error('Google Health session expired. Please reconnect your Google account.');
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

  return {
    todaySteps,
    totalSteps7d,
    weeklyCadence,
    rawBucketCount: buckets.length,
  };
}

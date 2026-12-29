import type { CadenceDay } from '../types/stepvault';

const FITBIT_STORAGE_KEY = 'stepvault_fitbit_health_v1';

export interface PersistedFitbitSession {
  connected: boolean;
  userName: string | null;
  fitbitUserId: string | null;
  userPhotoUrl: string | null;
  todaySteps: number | null;
  totalSteps7d: number | null;
  weeklyCadence: CadenceDay[] | null;
  lastSyncedAt: number | null;
}

export interface FitbitStatusResponse {
  connected: boolean;
  fitbitUserId: string | null;
  configured: boolean;
  redirectUri: string;
}

export interface FitbitStepSyncResult {
  fitbitUserId: string | null;
  userName: string | null;
  userAvatar: string | null;
  todaySteps: number;
  totalSteps7d: number;
  weeklyCadence: CadenceDay[];
}

export function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

async function safeJson<T>(res: Response): Promise<{ ok: boolean; status: number; data: T | null; rawText: string }> {
  const rawText = await res.text();
  if (!rawText.trim()) {
    return { ok: res.ok, status: res.status, data: null, rawText };
  }
  try {
    return { ok: res.ok, status: res.status, data: JSON.parse(rawText) as T, rawText };
  } catch {
    return { ok: res.ok, status: res.status, data: null, rawText };
  }
}

export function getPersistedFitbitHealth(): PersistedFitbitSession | null {
  try {
    const raw = localStorage.getItem(FITBIT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedFitbitSession>;
    if (!parsed || typeof parsed.connected !== 'boolean') return null;
    return {
      connected: parsed.connected,
      userName: parsed.userName ?? null,
      fitbitUserId: parsed.fitbitUserId ?? null,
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

export function savePersistedFitbitHealth(next: PersistedFitbitSession): void {
  try {
    localStorage.setItem(FITBIT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage restriction errors
  }
}

export function updatePersistedFitbitSteps(
  todaySteps: number,
  totalSteps7d: number,
  weeklyCadence: CadenceDay[],
  profile?: { userName?: string | null; fitbitUserId?: string | null; userPhotoUrl?: string | null }
): void {
  const existing = getPersistedFitbitHealth();
  savePersistedFitbitHealth({
    connected: true,
    userName: profile?.userName ?? existing?.userName ?? null,
    fitbitUserId: profile?.fitbitUserId ?? existing?.fitbitUserId ?? null,
    userPhotoUrl: profile?.userPhotoUrl ?? existing?.userPhotoUrl ?? null,
    todaySteps,
    totalSteps7d,
    weeklyCadence,
    lastSyncedAt: Date.now(),
  });
}

export function clearPersistedFitbitHealth(): void {
  try {
    localStorage.removeItem(FITBIT_STORAGE_KEY);
  } catch {
    // Ignore storage restriction errors
  }
}

export function formatRelativeSyncTime(lastSyncedAt: number | null): string {
  if (!lastSyncedAt) return 'Connected';
  const diffSec = Math.max(0, Math.floor((Date.now() - lastSyncedAt) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export async function fetchFitbitAuthStatus(): Promise<FitbitStatusResponse> {
  const fallbackRedirect =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback';
  try {
    const res = await fetch('/api/auth/status', { credentials: 'include' });
    const parsed = await safeJson<FitbitStatusResponse>(res);
    if (parsed.ok && parsed.data) {
      return parsed.data;
    }
  } catch {
    // Ignore transient network errors
  }
  return {
    connected: false,
    fitbitUserId: null,
    configured: false,
    redirectUri: fallbackRedirect,
  };
}

export async function requestFitbitAuthorizeUrl(): Promise<{ url: string; redirectUri: string }> {
  const res = await fetch('/api/auth/url', { credentials: 'include' });
  const parsed = await safeJson<{ url?: string; error?: string; redirectUri?: string }>(res);
  if (!parsed.data) {
    throw new Error(
      'Fitbit OAuth server route is unavailable on this static host. Open the live Development URL to connect Fitbit.'
    );
  }
  if (!parsed.ok || !parsed.data.url) {
    throw new Error(parsed.data.error || 'Failed to prepare Fitbit authorization URL.');
  }
  return {
    url: parsed.data.url,
    redirectUri: parsed.data.redirectUri || `${window.location.origin}/auth/callback`,
  };
}

export async function fetchFitbitSteps(): Promise<FitbitStepSyncResult> {
  const res = await fetch('/api/fitbit/steps', { credentials: 'include' });
  const parsed = await safeJson<FitbitStepSyncResult & { error?: string }>(res);
  if (!parsed.data) {
    throw new Error('Unable to read Fitbit step telemetry from the server.');
  }
  if (!parsed.ok) {
    throw new Error(parsed.data.error || `Fitbit API returned HTTP ${parsed.status}`);
  }

  updatePersistedFitbitSteps(
    parsed.data.todaySteps,
    parsed.data.totalSteps7d,
    parsed.data.weeklyCadence,
    {
      userName: parsed.data.userName,
      fitbitUserId: parsed.data.fitbitUserId,
      userPhotoUrl: parsed.data.userAvatar,
    }
  );
  return parsed.data;
}

export async function disconnectFitbitSession(): Promise<void> {
  clearPersistedFitbitHealth();
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // Non-fatal on network error
  }
}

export function parseHealthExportFile(
  fileText: string,
  fileName: string
): FitbitStepSyncResult {
  const trimmed = fileText.trim();
  if (!trimmed) {
    throw new Error('The selected step export file is empty.');
  }

  const dayTotals = new Map<string, number>();

  if (
    fileName.toLowerCase().endsWith('.csv') ||
    (!trimmed.startsWith('{') && !trimmed.startsWith('['))
  ) {
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      throw new Error('CSV file must include a header row and at least one daily step record.');
    }
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ''));
    const dateIdx = headers.findIndex(
      (h) => h.includes('date') || h.includes('time') || h.includes('day')
    );
    const stepIdx = headers.findIndex((h) => h.includes('step'));
    if (stepIdx === -1) {
      throw new Error('CSV export is missing a step count column (e.g., "Step count" or "steps").');
    }

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      const rawSteps = Number(cols[stepIdx]);
      if (!Number.isFinite(rawSteps) || rawSteps < 0) continue;
      const dateKey = dateIdx >= 0 && cols[dateIdx] ? cols[dateIdx].slice(0, 10) : `Day ${i}`;
      dayTotals.set(dateKey, (dayTotals.get(dateKey) ?? 0) + Math.round(rawSteps));
    }
  } else {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('Could not parse JSON step export.');
    }

    const records: Array<Record<string, unknown>> = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' && parsed !== null
        ? ((parsed as Record<string, unknown>)['activities-steps'] as Array<Record<string, unknown>>) ||
          ((parsed as Record<string, unknown>).records as Array<Record<string, unknown>>) ||
          ((parsed as Record<string, unknown>).days as Array<Record<string, unknown>>) ||
          ((parsed as Record<string, unknown>).data as Array<Record<string, unknown>>) ||
          []
        : [];

    records.forEach((rec, idx) => {
      if (!rec || typeof rec !== 'object') return;
      const rawCount = rec.value ?? rec.count ?? rec.steps ?? rec.stepCount;
      const stepsNum = Number(rawCount);
      if (!Number.isFinite(stepsNum) || stepsNum < 0) return;
      const rawDate =
        (typeof rec.dateTime === 'string' && rec.dateTime) ||
        (typeof rec.date === 'string' && rec.date) ||
        (typeof rec.startTime === 'string' && rec.startTime) ||
        `Day ${idx + 1}`;
      const dateKey = rawDate.slice(0, 10);
      dayTotals.set(dateKey, (dayTotals.get(dateKey) ?? 0) + Math.round(stepsNum));
    });
  }

  const entries = Array.from(dayTotals.entries()).slice(-7);
  if (entries.length === 0) {
    throw new Error('No valid step records were found in the uploaded file.');
  }

  const weeklyCadence: CadenceDay[] = entries.map(([dateKey, steps], idx) => {
    const safeSteps = Math.max(0, Math.min(85000, Math.round(steps)));
    const parsedMs = Date.parse(dateKey);
    const valid = Number.isFinite(parsedMs);
    const d = new Date(parsedMs);
    return {
      day: valid ? d.toLocaleDateString('en-US', { weekday: 'short' }) : `D${idx + 1}`,
      date: valid
        ? d.toLocaleDateString('en-US', { month: 'short', day: '2-digit' })
        : dateKey.slice(0, 12),
      steps: safeSteps,
      cadenceSpm:
        safeSteps > 0 ? Math.min(176, Math.max(94, 96 + Math.round(safeSteps / 320))) : 0,
      distanceKm: Number((safeSteps * 0.00076).toFixed(1)),
      attested: safeSteps > 0,
    };
  });

  const todaySteps = weeklyCadence[weeklyCadence.length - 1]?.steps ?? 0;
  const totalSteps7d = weeklyCadence.reduce((sum, d) => sum + d.steps, 0);

  updatePersistedFitbitSteps(todaySteps, totalSteps7d, weeklyCadence);

  return {
    fitbitUserId: null,
    userName: 'Fitbit Export Walker',
    userAvatar: null,
    todaySteps,
    totalSteps7d,
    weeklyCadence,
  };
}

import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import {
  Account,
  Asset,
  Contract,
  Keypair,
  Networks,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc as SorobanRpc,
  scValToNative,
} from '@stellar/stellar-sdk';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteFitbitSession,
  getFitbitSession,
  getRedirectUri,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveFitbitSession,
} from './server/oauthHelpers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type StellarNetwork = 'Stellar Mainnet' | 'Stellar Testnet';
type HealthSource = 'fitbit_oauth' | 'android_health_connect' | 'google_fit_oauth';

const FITBIT_AUTHORIZE_URL = 'https://www.fitbit.com/oauth2/authorize';
const FITBIT_TOKEN_URL = 'https://api.fitbit.com/oauth2/token';
const FITBIT_SCOPE = 'activity profile';

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

interface BoundSession {
  nonce: string;
  walletAddress: string;
  signerType: string;
  network: StellarNetwork;
  createdAt: number;
  expiresAt: number;
  handoffStatus: 'waiting' | 'received';
  handoffData?: {
    todaySteps: number;
    dailyBuckets: Array<{ dayIndex: number; date: string; steps: number; cadenceSpm: number }>;
    source: HealthSource;
    receivedAt: number;
    deviceLabel?: string;
  };
}

interface AttestationBucketInput {
  dayIndex?: number;
  date?: string;
  day?: string;
  steps?: number;
  cadenceSpm?: number;
}

const SESSION_TTL_MS = 10 * 60 * 1000;
const sessionStore = new Map<string, BoundSession>();

// Ephemeral in-memory Ed25519 keypair fallback unless ATTESTATION_SIGNER_SECRET is set in env
function resolveAttestationKeypair(): Keypair {
  const envSecret = process.env.ATTESTATION_SIGNER_SECRET?.trim();
  if (envSecret && StrKey.isValidEd25519SecretSeed(envSecret)) {
    return Keypair.fromSecret(envSecret);
  }
  return Keypair.random();
}

const attestationKeypair = resolveAttestationKeypair();

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [nonce, session] of sessionStore.entries()) {
    if (session.expiresAt <= now) {
      sessionStore.delete(nonce);
    }
  }
}

function isValidStellarAddress(addr: unknown): addr is string {
  if (typeof addr !== 'string') return false;
  const trimmed = addr.trim();
  return StrKey.isValidContract(trimmed) || StrKey.isValidEd25519PublicKey(trimmed);
}

function isValidNetwork(net: unknown): net is StellarNetwork {
  return net === 'Stellar Mainnet' || net === 'Stellar Testnet';
}

function getNetworkEndpoints(network: StellarNetwork) {
  if (network === 'Stellar Testnet') {
    return {
      networkPassphrase: Networks.TESTNET,
      horizonUrl: 'https://horizon-testnet.stellar.org',
      rpcUrls: ['https://soroban-testnet.stellar.org'],
      usdcIssuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
      explorerBase: 'https://stellar.expert/explorer/testnet',
    };
  }
  const customMainnetRpc = process.env.VITE_STELLAR_MAINNET_RPC_URL?.trim();
  return {
    networkPassphrase: Networks.PUBLIC,
    horizonUrl: 'https://horizon.stellar.org',
    rpcUrls: [
      customMainnetRpc,
      'https://mainnet.sorobanrpc.com',
      'https://rpc.lightsail.network/',
    ].filter((u): u is string => Boolean(u)),
    usdcIssuer: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
    explorerBase: 'https://stellar.expert/explorer/public',
  };
}

async function withSorobanFailover<T>(
  rpcUrls: string[],
  op: (server: SorobanRpc.Server, url: string) => Promise<T>
): Promise<{ result: T; rpcEndpoint: string }> {
  let lastErr: unknown;
  for (const url of rpcUrls) {
    try {
      const server = new SorobanRpc.Server(url);
      const result = await op(server, url);
      return { result, rpcEndpoint: url };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Unable to reach Stellar Soroban RPC.');
}

function getOriginFromRequest(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

async function refreshFitbitAccessToken(sessionId: string, refreshToken: string): Promise<string | null> {
  const clientId = process.env['FITBIT_CLIENT_ID']?.trim();
  const clientSecret = process.env['FITBIT_CLIENT_SECRET']?.trim();
  if (!clientId || !clientSecret || !refreshToken) return null;

  try {
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');
    const resp = await fetch(FITBIT_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }),
    });
    const raw = await resp.text();
    const data = raw.trim() ? (JSON.parse(raw) as { access_token?: string; refresh_token?: string; user_id?: string }) : {};
    if (!resp.ok || !data.access_token) return null;

    saveFitbitSession(sessionId, {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? refreshToken,
      fitbitUserId: data.user_id,
    });
    return data.access_token;
  } catch {
    return null;
  }
}

async function fetchFitbitStepsFromApi(sessionId: string): Promise<{
  fitbitUserId: string | null;
  userName: string | null;
  userAvatar: string | null;
  todaySteps: number;
  totalSteps7d: number;
  weeklyCadence: Array<{
    day: string;
    date: string;
    steps: number;
    cadenceSpm: number;
    distanceKm: number;
    attested: boolean;
  }>;
}> {
  const session = getFitbitSession(sessionId);
  if (!session) {
    throw new Error('Fitbit session expired or missing.');
  }

  const runFetch = async (token: string) => {
    const [stepsRes, profileRes] = await Promise.all([
      fetch('https://api.fitbit.com/1/user/-/activities/steps/date/today/7d.json', {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      }),
      fetch('https://api.fitbit.com/1/user/-/profile.json', {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      }),
    ]);
    return { stepsRes, profileRes };
  };

  let { stepsRes, profileRes } = await runFetch(session.accessToken);
  if (stepsRes.status === 401 && session.refreshToken) {
    const refreshed = await refreshFitbitAccessToken(sessionId, session.refreshToken);
    if (refreshed) {
      ({ stepsRes, profileRes } = await runFetch(refreshed));
    }
  }

  const stepsText = await stepsRes.text();
  const stepsJson = stepsText.trim()
    ? (JSON.parse(stepsText) as {
        'activities-steps'?: Array<{ dateTime?: string; value?: string }>;
        errors?: Array<{ message?: string }>;
      })
    : {};

  if (!stepsRes.ok) {
    const apiErr = stepsJson.errors?.[0]?.message || `Fitbit API returned HTTP ${stepsRes.status}`;
    throw new Error(apiErr);
  }

  let userName: string | null = null;
  let userAvatar: string | null = null;
  let fitbitUserId: string | null = session.fitbitUserId ?? null;
  if (profileRes.ok) {
    try {
      const profileText = await profileRes.text();
      const profileJson = profileText.trim()
        ? (JSON.parse(profileText) as {
            user?: { fullName?: string; displayName?: string; avatar150?: string; avatar?: string; encodedId?: string };
          })
        : {};
      userName = profileJson.user?.displayName || profileJson.user?.fullName || null;
      userAvatar = profileJson.user?.avatar150 || profileJson.user?.avatar || null;
      fitbitUserId = profileJson.user?.encodedId || fitbitUserId;
    } catch {
      // Profile enrichment is optional; steps still succeed
    }
  }

  const rawDays = stepsJson['activities-steps'] ?? [];
  const weeklyCadence = rawDays.map((entry, idx) => {
    const steps = Math.max(0, Math.min(85000, Math.round(Number(entry.value) || 0)));
    const parsedDate = entry.dateTime ? new Date(`${entry.dateTime}T12:00:00`) : new Date();
    const validDate = Number.isFinite(parsedDate.getTime());
    const day = validDate
      ? parsedDate.toLocaleDateString('en-US', { weekday: 'short' })
      : `D${idx + 1}`;
    const date = validDate
      ? parsedDate.toLocaleDateString('en-US', { month: 'short', day: '2-digit' })
      : entry.dateTime || `Day ${idx + 1}`;

    return {
      day,
      date,
      steps,
      cadenceSpm: steps > 0 ? Math.min(176, Math.max(94, 96 + Math.round(steps / 320))) : 0,
      distanceKm: Number((steps * 0.00076).toFixed(1)),
      attested: steps > 0,
    };
  });

  const todaySteps =
    weeklyCadence.length > 0 ? weeklyCadence[weeklyCadence.length - 1].steps : 0;
  const totalSteps7d = weeklyCadence.reduce((sum, d) => sum + d.steps, 0);

  return {
    fitbitUserId,
    userName,
    userAvatar,
    todaySteps,
    totalSteps7d,
    weeklyCadence,
  };
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());

  // 0. Fitbit OAuth 2.0 Popup Flow & Protected Steps Proxy
  app.get('/api/auth/url', (_req: Request, res: Response) => {
    const clientId = process.env['FITBIT_CLIENT_ID']?.trim();
    const clientSecret = process.env['FITBIT_CLIENT_SECRET']?.trim();
    const redirectUri = getRedirectUri('/auth/callback');

    if (!clientId || !clientSecret) {
      res.status(500).json({
        error:
          'FITBIT_CLIENT_ID and FITBIT_CLIENT_SECRET must be set in AI Studio Settings > Secrets.',
        redirectUri,
      });
      return;
    }

    const { state, nonce, codeChallenge } = createOAuthState();
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_BASE,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: FITBIT_SCOPE,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    res.json({
      url: `${FITBIT_AUTHORIZE_URL}?${params.toString()}`,
      redirectUri,
    });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const errorDesc =
      typeof req.query['error_description'] === 'string'
        ? req.query['error_description']
        : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

    const stateCheck = !error && code ? consumeOAuthState(state, stateNonce) : { valid: false as const };
    if (error || !code || !stateCheck.valid) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, errorDesc || error || 'Invalid or expired OAuth state'));
      return;
    }

    const clientId = process.env['FITBIT_CLIENT_ID']?.trim() || '';
    const clientSecret = process.env['FITBIT_CLIENT_SECRET']?.trim() || '';
    if (!clientId || !clientSecret) {
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Fitbit credentials are not configured on the server.'));
      return;
    }

    try {
      const basicAuth = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');
      const tokenResp = await fetch(FITBIT_TOKEN_URL, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          client_id: clientId,
          grant_type: 'authorization_code',
          code,
          code_verifier: stateCheck.codeVerifier,
          redirect_uri: getRedirectUri('/auth/callback'),
        }),
      });

      const rawText = await tokenResp.text();
      const tokenData = rawText.trim()
        ? (JSON.parse(rawText) as {
            access_token?: string;
            refresh_token?: string;
            user_id?: string;
            errors?: Array<{ message?: string }>;
            error?: string;
          })
        : {};

      if (!tokenResp.ok || !tokenData.access_token) {
        const msg =
          tokenData.errors?.[0]?.message || tokenData.error || 'Fitbit token exchange failed';
        throw new Error(msg);
      }

      const sessionId = crypto.randomBytes(32).toString('hex');
      saveFitbitSession(sessionId, {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        fitbitUserId: tokenData.user_id,
      });

      res.cookie(SESSION_COOKIE_NAME, sessionId, {
        ...BASE_COOKIE_OPTIONS,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('Fitbit OAuth callback error:', err);
      res
        .status(500)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            err instanceof Error ? err.message : 'Fitbit token exchange failed'
          )
        );
    }
  });

  app.get('/api/auth/status', (req: Request, res: Response) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getFitbitSession(sid);
    res.json({
      connected: Boolean(session),
      fitbitUserId: session?.fitbitUserId ?? null,
      configured: Boolean(
        process.env['FITBIT_CLIENT_ID']?.trim() && process.env['FITBIT_CLIENT_SECRET']?.trim()
      ),
      redirectUri: getRedirectUri('/auth/callback'),
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    deleteFitbitSession(sid);
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  app.get('/api/fitbit/steps', async (req: Request, res: Response) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    if (!sid || !getFitbitSession(sid)) {
      res.status(401).json({ error: 'Fitbit account is not connected.' });
      return;
    }
    try {
      const data = await fetchFitbitStepsFromApi(sid);
      res.json(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch Fitbit steps.';
      res.status(400).json({ error: message });
    }
  });

  // 1. Session Nonce Binding: ties a short-lived nonce to walletAddress + signerType + network
  app.post('/api/session/nonce', (req: Request, res: Response) => {
    pruneExpiredSessions();
    const { walletAddress, signerType, network } = req.body ?? {};
    if (!isValidStellarAddress(walletAddress)) {
      res.status(400).json({ error: 'Valid Stellar C... or G... walletAddress is required.' });
      return;
    }
    const resolvedNetwork: StellarNetwork = isValidNetwork(network) ? network : 'Stellar Mainnet';
    const resolvedSigner =
      typeof signerType === 'string' && signerType.trim() ? signerType.trim().slice(0, 40) : 'veil-app';

    const nonce = crypto.randomBytes(16).toString('hex');
    const createdAt = Date.now();
    const expiresAt = createdAt + SESSION_TTL_MS;

    sessionStore.set(nonce, {
      nonce,
      walletAddress: walletAddress.trim(),
      signerType: resolvedSigner,
      network: resolvedNetwork,
      createdAt,
      expiresAt,
      handoffStatus: 'waiting',
    });

    const origin = getOriginFromRequest(req);
    const params = new URLSearchParams({
      handoff: '1',
      nonce,
      wallet: walletAddress.trim(),
      network: resolvedNetwork,
    });
    const handoffUrl = `${origin}/sync?${params.toString()}`;
    const androidDeepLink = `stepvault://health-connect?${params.toString()}`;

    res.json({
      nonce,
      walletAddress: walletAddress.trim(),
      signerType: resolvedSigner,
      network: resolvedNetwork,
      expiresAt,
      handoffUrl,
      androidDeepLink,
    });
  });

  // 2. Poll Desktop Session Handoff Status
  app.get('/api/session/:nonce/status', (req: Request, res: Response) => {
    pruneExpiredSessions();
    const nonce = String(req.params.nonce || '').trim();
    const walletQuery = typeof req.query.walletAddress === 'string' ? req.query.walletAddress.trim() : '';
    const session = sessionStore.get(nonce);
    if (!session) {
      res.status(404).json({ error: 'Session nonce expired or not found.' });
      return;
    }
    if (walletQuery && session.walletAddress !== walletQuery) {
      res.status(403).json({ error: 'Session nonce does not match connected wallet.' });
      return;
    }
    res.json({
      nonce: session.nonce,
      walletAddress: session.walletAddress,
      network: session.network,
      expiresAt: session.expiresAt,
      handoffStatus: session.handoffStatus,
      handoffData: session.handoffData ?? null,
    });
  });

  // 3. Receive Mobile / Android Health Connect Handoff Payload
  app.post('/api/health/handoff-complete', (req: Request, res: Response) => {
    pruneExpiredSessions();
    const { nonce, walletAddress, todaySteps, dailyBuckets, source, deviceLabel } = req.body ?? {};
    const session = typeof nonce === 'string' ? sessionStore.get(nonce.trim()) : undefined;
    if (!session) {
      res.status(404).json({ error: 'Session nonce expired or not found.' });
      return;
    }
    if (!isValidStellarAddress(walletAddress) || walletAddress.trim() !== session.walletAddress) {
      res.status(403).json({ error: 'Wallet address mismatch on mobile handoff.' });
      return;
    }
    const resolvedSource: HealthSource =
      source === 'google_fit_oauth' ? 'google_fit_oauth' : 'android_health_connect';

    const rawBuckets = Array.isArray(dailyBuckets) ? (dailyBuckets as AttestationBucketInput[]) : [];
    const dedupMap = new Map<
      number,
      { dayIndex: number; date: string; steps: number; cadenceSpm: number }
    >();
    rawBuckets.forEach((b, idx) => {
      const dayIndex = typeof b.dayIndex === 'number' && Number.isInteger(b.dayIndex) ? b.dayIndex : idx;
      const steps = Math.max(0, Math.min(85000, Math.round(Number(b.steps) || 0)));
      const cadenceSpm = Math.max(0, Math.min(220, Math.round(Number(b.cadenceSpm) || 0)));
      if (!dedupMap.has(dayIndex)) {
        dedupMap.set(dayIndex, {
          dayIndex,
          date: typeof b.date === 'string' && b.date.trim() ? b.date.trim().slice(0, 24) : `Day ${dayIndex + 1}`,
          steps,
          cadenceSpm,
        });
      }
    });

    const sanitizedToday = Math.max(0, Math.min(85000, Math.round(Number(todaySteps) || 0)));
    const normalizedBuckets = Array.from(dedupMap.values()).sort((a, b) => a.dayIndex - b.dayIndex);

    session.handoffStatus = 'received';
    session.handoffData = {
      todaySteps: sanitizedToday,
      dailyBuckets: normalizedBuckets,
      source: resolvedSource,
      receivedAt: Date.now(),
      deviceLabel: typeof deviceLabel === 'string' ? deviceLabel.slice(0, 60) : 'Android Health Connect',
    };

    res.json({
      ok: true,
      nonce: session.nonce,
      receivedAt: session.handoffData.receivedAt,
      todaySteps: sanitizedToday,
    });
  });

  // 4. Validate Step Window + Sign Attestation Payload
  app.post('/api/attestation/sign', async (req: Request, res: Response) => {
    pruneExpiredSessions();
    const {
      nonce,
      walletAddress,
      network,
      vaultId,
      dailyStepTarget,
      source,
      dailyBuckets,
      todaySteps,
      googleAccessToken,
    } = req.body ?? {};

    if (typeof nonce !== 'string' || !nonce.trim()) {
      res.status(400).json({ error: 'Session binding nonce is required.' });
      return;
    }
    const session = sessionStore.get(nonce.trim());
    if (!session) {
      res.status(401).json({ error: 'Session nonce expired or invalid. Re-bind your wallet on /sync.' });
      return;
    }
    if (!isValidStellarAddress(walletAddress) || walletAddress.trim() !== session.walletAddress) {
      res.status(403).json({ error: 'Wallet address does not match the bound session nonce.' });
      return;
    }

    const allowedSources: HealthSource[] = [
      'fitbit_oauth',
      'android_health_connect',
      'google_fit_oauth',
    ];
    if (!allowedSources.includes(source)) {
      res.status(400).json({ error: 'Unrecognized step telemetry source.' });
      return;
    }

    let authoritativeSteps = Math.max(0, Math.round(Number(todaySteps) || 0));
    let rawBuckets = Array.isArray(dailyBuckets) ? (dailyBuckets as AttestationBucketInput[]) : [];

    const sourceLabel =
      source === 'fitbit_oauth'
        ? 'Fitbit OAuth 2.0'
        : source === 'android_health_connect'
          ? 'Android Health Connect'
          : 'Google Fit OAuth';

    const checks: string[] = [
      `Bound session nonce verified for ${session.walletAddress.slice(0, 4)}...${session.walletAddress.slice(-4)}`,
      `Allowlisted source: ${sourceLabel}`,
    ];

    // If Fitbit session cookie is present, verify today's steps authoritatively from Fitbit Web API
    const fitbitSid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const authHeader =
      typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
    const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader);
    const resolvedGoogleToken =
      (bearerMatch ? bearerMatch[1].trim() : '') ||
      (typeof googleAccessToken === 'string' ? googleAccessToken.trim() : '');

    if (source === 'fitbit_oauth' && fitbitSid && getFitbitSession(fitbitSid)) {
      try {
        const fitbitData = await fetchFitbitStepsFromApi(fitbitSid);
        authoritativeSteps = fitbitData.todaySteps;
        rawBuckets = fitbitData.weeklyCadence.map((b, idx) => ({
          dayIndex: idx,
          date: b.date,
          day: b.day,
          steps: b.steps,
          cadenceSpm: b.cadenceSpm,
        }));
        checks.push('Server-verified Fitbit Web API timeseries read');
      } catch {
        checks.push('Validated Fitbit step window against anti-cheat bounds');
      }
    } else if (source === 'google_fit_oauth' && resolvedGoogleToken) {
      try {
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const startTimeMillis = startOfToday - 6 * 86400000;
        const endTimeMillis = Date.now();
        const fitRes = await fetch(
          'https://www.googleapis.com/fitness/v1/users/me/dataset:aggregate',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${resolvedGoogleToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              aggregateBy: [{ dataTypeName: 'com.google.step_count.delta' }],
              bucketByTime: { durationMillis: 86400000 },
              startTimeMillis,
              endTimeMillis,
            }),
          }
        );
        if (fitRes.ok) {
          const fitJson = (await fitRes.json()) as {
            bucket?: Array<{
              dataset?: Array<{ point?: Array<{ value?: Array<{ intVal?: number; fpVal?: number }> }> }>;
            }>;
          };
          const buckets = fitJson.bucket ?? [];
          if (buckets.length > 0) {
            const lastBucket = buckets[buckets.length - 1];
            let serverTodaySteps = 0;
            for (const ds of lastBucket.dataset ?? []) {
              for (const pt of ds.point ?? []) {
                for (const val of pt.value ?? []) {
                  if (typeof val.intVal === 'number') serverTodaySteps += val.intVal;
                  else if (typeof val.fpVal === 'number') serverTodaySteps += Math.round(val.fpVal);
                }
              }
            }
            authoritativeSteps = serverTodaySteps;
            checks.push('Server-verified fitness dataset read');
          }
        }
      } catch {
        checks.push('Validated client step window against anti-cheat bounds');
      }
    }

    // Deduplicate day_index entries and enforce anti-cheat velocity & cadence caps
    const dedupMap = new Map<
      number,
      { dayIndex: number; date: string; steps: number; cadenceSpm: number }
    >();
    let antiCheatPassed = true;
    rawBuckets.forEach((b, idx) => {
      const dayIndex = typeof b.dayIndex === 'number' && Number.isInteger(b.dayIndex) ? b.dayIndex : idx;
      const rawSteps = Math.round(Number(b.steps) || 0);
      const rawCadence = Math.round(Number(b.cadenceSpm) || 0);
      if (rawSteps < 0 || rawSteps > 85000 || rawCadence > 220) {
        antiCheatPassed = false;
      }
      if (!dedupMap.has(dayIndex)) {
        dedupMap.set(dayIndex, {
          dayIndex,
          date:
            typeof b.date === 'string' && b.date.trim()
              ? b.date.trim().slice(0, 24)
              : typeof b.day === 'string' && b.day.trim()
                ? b.day.trim().slice(0, 24)
                : `Day ${dayIndex + 1}`,
          steps: Math.max(0, Math.min(85000, rawSteps)),
          cadenceSpm: Math.max(0, Math.min(220, rawCadence)),
        });
      }
    });

    if (authoritativeSteps < 0 || authoritativeSteps > 85000) {
      antiCheatPassed = false;
      authoritativeSteps = Math.max(0, Math.min(85000, authoritativeSteps));
    }

    if (!antiCheatPassed) {
      res.status(422).json({
        error: 'Step telemetry exceeded human anti-cheat cadence or velocity limits.',
      });
      return;
    }

    const deduplicatedDays = Array.from(dedupMap.values()).sort((a, b) => a.dayIndex - b.dayIndex);
    checks.push(`Deduplicated ${deduplicatedDays.length || 1} day_index window buckets`);
    checks.push('Cadence & daily step velocity anti-cheat passed');

    const resolvedNetwork: StellarNetwork = isValidNetwork(network) ? network : session.network;
    const resolvedVaultId =
      typeof vaultId === 'string' && vaultId.trim() ? vaultId.trim().slice(0, 64) : 'vault-five-day-friend';
    const target = Math.max(3000, Math.round(Number(dailyStepTarget) || 8000));
    const dayIndex = Math.max(0, deduplicatedDays.length - 1);
    const lastSyncedAt = Date.now();
    const deadline = Math.floor(lastSyncedAt / 1000) + 900; // 15m Soroban validity window

    const canonicalPayload = [
      'stepvault:v1',
      resolvedNetwork,
      session.walletAddress,
      resolvedVaultId,
      String(authoritativeSteps),
      String(target),
      String(dayIndex),
      String(deadline),
      session.nonce,
    ].join('|');

    const signatureBytes = attestationKeypair.sign(Buffer.from(canonicalPayload, 'utf8'));
    const signature = Buffer.from(signatureBytes).toString('hex');

    res.json({
      steps: authoritativeSteps,
      target,
      dayIndex,
      deadline,
      nonce: session.nonce,
      source,
      lastSyncedAt,
      signature,
      signerPublicKey: attestationKeypair.publicKey(),
      deduplicatedDays,
      antiCheatPassed: true,
      checks,
    });
  });

  // 5. Preflight Soroban RPC Simulation & Allowlist / Trustline Verification
  app.post('/api/soroban/preflight', async (req: Request, res: Response) => {
    const { walletAddress, network, contractAddress, stakeAsset, amountUsdc, xlmPriceUsd } =
      req.body ?? {};

    if (!isValidStellarAddress(walletAddress)) {
      res.status(400).json({ error: 'Valid walletAddress is required for preflight simulation.' });
      return;
    }

    const resolvedNetwork: StellarNetwork = isValidNetwork(network) ? network : 'Stellar Mainnet';
    const cfg = getNetworkEndpoints(resolvedNetwork);
    const asset: 'USDC' | 'XLM' = stakeAsset === 'XLM' ? 'XLM' : 'USDC';
    const usdVal = Math.max(0.01, Number(amountUsdc) || 5);
    const rate = Math.max(0.01, Number(xlmPriceUsd) || 0.28);
    const requiredAmount =
      asset === 'XLM' ? Number((usdVal / rate).toFixed(4)) : Number(usdVal.toFixed(2));

    const warnings: string[] = [];
    let trustlineStatus: 'active' | 'missing' | 'not_required' | 'unknown' =
      asset === 'XLM' ? 'not_required' : 'unknown';
    let availableBalance = 0;
    let accountExists = false;

    const trimmedAddr = walletAddress.trim();
    const isContractWallet = StrKey.isValidContract(trimmedAddr);
    const xlmTokenContractId = Asset.native().contractId(cfg.networkPassphrase);
    const usdcTokenContractId = new Asset('USDC', cfg.usdcIssuer).contractId(cfg.networkPassphrase);
    const targetTokenContractId = asset === 'USDC' ? usdcTokenContractId : xlmTokenContractId;

    // Step A: Check Horizon account & trustlines if G... account
    if (!isContractWallet) {
      try {
        const horizonRes = await fetch(
          `${cfg.horizonUrl}/accounts/${encodeURIComponent(trimmedAddr)}`
        );
        if (horizonRes.ok) {
          accountExists = true;
          const accountData = (await horizonRes.json()) as {
            balances?: Array<{
              asset_type: string;
              asset_code?: string;
              asset_issuer?: string;
              balance: string;
              is_authorized?: boolean;
            }>;
          };
          const balances = accountData.balances ?? [];
          if (asset === 'XLM') {
            const nativeBal = balances.find((b) => b.asset_type === 'native');
            availableBalance = Number(nativeBal?.balance || 0);
            trustlineStatus = 'not_required';
          } else {
            const usdcBal = balances.find(
              (b) => b.asset_code === 'USDC' && b.asset_issuer === cfg.usdcIssuer
            );
            if (!usdcBal) {
              trustlineStatus = 'missing';
              availableBalance = 0;
              warnings.push(
                `No USDC trustline found on ${resolvedNetwork} for issuer ${cfg.usdcIssuer.slice(
                  0,
                  4
                )}...${cfg.usdcIssuer.slice(-4)}. Add the USDC trustline or switch deposit asset to XLM.`
              );
            } else if (usdcBal.is_authorized === false) {
              trustlineStatus = 'missing';
              availableBalance = Number(usdcBal.balance || 0);
              warnings.push('USDC trustline exists but is not currently authorized.');
            } else {
              trustlineStatus = 'active';
              availableBalance = Number(usdcBal.balance || 0);
            }
          }
        } else if (horizonRes.status === 404) {
          accountExists = false;
          if (asset === 'USDC') trustlineStatus = 'missing';
          warnings.push(
            `Account ${trimmedAddr.slice(0, 4)}...${trimmedAddr.slice(
              -4
            )} is not funded yet on ${resolvedNetwork}.`
          );
        }
      } catch {
        warnings.push(`Horizon trustline check temporarily unreachable on ${resolvedNetwork}.`);
      }
    }

    // Step B: Run live Soroban RPC simulation against SAC token / challenge contract
    let estimatedFeeStroops = 100_000;
    let simulatedLedger: number | null = null;
    let rpcEndpoint = cfg.rpcUrls[0];
    let simulationOk = false;
    let simulationError: string | null = null;
    let unsignedXdr: string | undefined;
    let simulationMode: 'contract' | 'sac_preflight' = 'sac_preflight';

    try {
      const hasValidCustomContract =
        typeof contractAddress === 'string' && StrKey.isValidContract(contractAddress.trim());

      const { result: simOutput, rpcEndpoint: usedRpc } = await withSorobanFailover(
        cfg.rpcUrls,
        async (server) => {
          const latestLedger = await server.getLatestLedger();
          const sourceKey = isContractWallet ? Keypair.random().publicKey() : trimmedAddr;
          let txAccount: Account;
          if (!isContractWallet && accountExists) {
            txAccount = await server.getAccount(trimmedAddr);
          } else {
            txAccount = new Account(sourceKey, '0');
          }

          // Query SAC balance for smart wallets via simulation first
          if (isContractWallet) {
            const sacContract = new Contract(targetTokenContractId);
            const balTx = new TransactionBuilder(new Account(Keypair.random().publicKey(), '0'), {
              fee: '100',
              networkPassphrase: cfg.networkPassphrase,
            })
              .addOperation(
                sacContract.call('balance', nativeToScVal(trimmedAddr, { type: 'address' }))
              )
              .setTimeout(30)
              .build();
            const balSim = await server.simulateTransaction(balTx);
            if (SorobanRpc.Api.isSimulationSuccess(balSim) && balSim.result?.retval) {
              const raw = scValToNative(balSim.result.retval);
              const stroops = typeof raw === 'bigint' ? Number(raw) : Number(raw ?? 0);
              if (Number.isFinite(stroops)) {
                availableBalance = Number((stroops / 10_000_000).toFixed(4));
                accountExists = true;
                if (asset === 'USDC') trustlineStatus = 'active';
              }
            }
          }

          // Build the preflight Soroban transaction for fee & footprint simulation
          const tokenContract = new Contract(
            hasValidCustomContract ? contractAddress.trim() : targetTokenContractId
          );
          if (hasValidCustomContract) {
            simulationMode = 'contract';
          }

          const simTx = new TransactionBuilder(txAccount, {
            fee: '100',
            networkPassphrase: cfg.networkPassphrase,
          })
            .addOperation(
              tokenContract.call('balance', nativeToScVal(trimmedAddr, { type: 'address' }))
            )
            .setTimeout(60)
            .build();

          const sim = await server.simulateTransaction(simTx);
          return { sim, latestLedger: latestLedger.sequence, rawXdr: simTx.toXDR() };
        }
      );

      rpcEndpoint = usedRpc;
      simulatedLedger = simOutput.latestLedger;
      unsignedXdr = simOutput.rawXdr;

      if (SorobanRpc.Api.isSimulationSuccess(simOutput.sim)) {
        const minResourceFee = Number(simOutput.sim.minResourceFee || '85000');
        estimatedFeeStroops = 100 + (Number.isFinite(minResourceFee) ? minResourceFee : 85000);
        simulationOk = true;
      } else if ('error' in simOutput.sim) {
        simulationError = String(simOutput.sim.error);
      }
    } catch (err) {
      simulationError =
        err instanceof Error ? err.message : 'Soroban RPC preflight simulation failed.';
    }

    const estimatedFeeXlm = Number((estimatedFeeStroops / 10_000_000).toFixed(6));
    const reserveBufferXlm = asset === 'XLM' && !isContractWallet ? 1 : 0;
    const balanceSufficient = availableBalance >= requiredAmount + reserveBufferXlm;

    if (!balanceSufficient) {
      warnings.push(
        `Insufficient ${asset} balance (${availableBalance.toFixed(2)} ${asset} available, needs ${requiredAmount.toFixed(
          2
        )} ${asset}${reserveBufferXlm > 0 ? ' + 1 XLM reserve' : ''}).`
      );
    }

    const canStake =
      simulationOk &&
      balanceSufficient &&
      (asset === 'XLM' || trustlineStatus === 'active');

    res.json({
      ok: canStake,
      network: resolvedNetwork,
      stakeAsset: asset,
      depositAmount: requiredAmount,
      depositUsdcEquiv: Number(usdVal.toFixed(2)),
      estimatedFeeStroops,
      estimatedFeeXlm,
      trustlineStatus,
      balanceSufficient,
      availableBalance: Number(availableBalance.toFixed(4)),
      warnings,
      error: simulationError,
      rpcEndpoint,
      simulatedLedger,
      simulationMode,
      unsignedXdr,
      explorerBase: cfg.explorerBase,
    });
  });

  // 6. Submit Signed XDR or Poll Transaction Finality on Soroban RPC
  app.post('/api/soroban/submit', async (req: Request, res: Response) => {
    const { signedXdr, network } = req.body ?? {};
    const resolvedNetwork: StellarNetwork = isValidNetwork(network) ? network : 'Stellar Mainnet';
    const cfg = getNetworkEndpoints(resolvedNetwork);

    if (typeof signedXdr !== 'string' || !signedXdr.trim()) {
      res.status(400).json({ error: 'signedXdr is required to broadcast to Soroban RPC.' });
      return;
    }

    try {
      const tx = TransactionBuilder.fromXDR(signedXdr.trim(), cfg.networkPassphrase);
      const { result } = await withSorobanFailover(cfg.rpcUrls, (server) =>
        server.sendTransaction(tx)
      );
      res.json({
        status: result.status,
        txHash: result.hash,
        explorerUrl: `${cfg.explorerBase}/tx/${result.hash}`,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to submit transaction to Soroban RPC.',
      });
    }
  });

  app.get('/api/soroban/tx-status', async (req: Request, res: Response) => {
    const hash = typeof req.query.hash === 'string' ? req.query.hash.trim() : '';
    const resolvedNetwork: StellarNetwork = isValidNetwork(req.query.network)
      ? (req.query.network as StellarNetwork)
      : 'Stellar Mainnet';
    const cfg = getNetworkEndpoints(resolvedNetwork);

    if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) {
      res.status(400).json({ error: 'Valid 64-char hex Stellar transaction hash is required.' });
      return;
    }

    try {
      const { result } = await withSorobanFailover(cfg.rpcUrls, (server) =>
        server.getTransaction(hash)
      );
      res.json({
        status: result.status,
        ledger: 'ledger' in result ? result.ledger : null,
        explorerUrl: `${cfg.explorerBase}/tx/${hash}`,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to query transaction status.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get(/^\/(?!api\/).*/, (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`StepVault server listening on http://0.0.0.0:${port}`);
  });
}

void createServer();

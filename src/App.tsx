/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo, useRef } from 'react';
import { Networks } from '@stellar/stellar-sdk';
import { useInvisibleWallet } from 'invisible-wallet-sdk';
import {
  ActivitySession,
  CadenceDay,
  FunnelRoute,
  HealthSyncState,
  LeaderboardEntry,
  LegalTopic,
  MilestoneVault,
  NavView,
  NotificationItem,
  Sep10SignerName,
  SessionNonceBinding,
  SignedStepAttestation,
  SignerType,
  StakeAsset,
  StellarNetwork,
  WalletProviderId,
  WalletState,
} from './types/stepvault';
import {
  DEFAULT_CREATOR_WALLET,
  DEFAULT_USER_AVATAR,
  INITIAL_HEALTH_STATE,
  INITIAL_NOTIFICATIONS,
  INITIAL_SESSIONS,
  INITIAL_VAULTS,
  INITIAL_WALLET_STATE,
  createEmptyWeeklyCadence,
} from './data/initialData';
import {
  disconnectFitbitSession,
  fetchFitbitAuthStatus,
  fetchFitbitSteps,
  FitbitStepSyncResult,
  formatRelativeSyncTime,
  getPersistedFitbitHealth,
  isTrustedOAuthOrigin,
  requestFitbitAuthorizeUrl,
} from './lib/fitbitHealth';
import {
  fetchGoogleHealthSteps,
  getGoogleHealthAccessToken,
  initGoogleHealthAuth,
  signInGoogleHealth,
  signOutGoogleHealth,
} from './lib/googleHealth';
import {
  clearVeilStoredKeys,
  connectWithVeilApp,
  fetchFreighterConnection,
  fetchStellarBalances,
  formatShortStellarAddress,
  getMainnetVeilStorageAdapter,
  getPersistedWalletSession,
  getStoredMainnetCredentialId,
  getVeilMainnetConfig,
  isValidStellarContractOrAccount,
  savePersistedWalletSession,
  verifyContractExists,
} from './lib/veilWallet';
import { executeLiveStakeTransfer } from './lib/stellarEscrow';
import {
  claimVaultYieldOnServer,
  createLiveVault,
  fetchLiveVaults,
  finalizeVaultGraceOnServer,
  joinLiveVault,
  lookupVaultByInvite,
  syncParticipantStepsOnServer,
} from './lib/vaultsApi';
import { calculateVaultSettlement } from './lib/vaultSettlement';
import {
  DEFAULT_XLM_USD_PRICE,
  fetchLiveXlmUsdPrice,
  usdcToXlm,
} from './lib/stellarPricing';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { FunnelGateView } from './components/FunnelGateView';
import { FunnelSyncView } from './components/FunnelSyncView';
import { WalletHealthModal } from './components/WalletHealthModal';
import { DashboardView } from './components/DashboardView';
import { MilestoneVaultsView } from './components/MilestoneVaultsView';
import { LeaderboardView } from './components/LeaderboardView';
import { ActivityInsightsView } from './components/ActivityInsightsView';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { LegalInfoModal } from './components/LegalInfoModal';
import { VaultDetailModal } from './components/VaultDetailModal';
import { CreateChallengeModal } from './components/CreateChallengeModal';

function buildDeterministicProofId(dateLabel: string, steps: number, addr: string): string {
  const input = `${dateLabel}|${steps}|${addr}`;
  let h1 = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h1 ^= input.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  const hex = (h1 >>> 0).toString(16).padStart(8, '0');
  return `sv-${dateLabel.toLowerCase().replace(/[^a-z0-9]/g, '')}-${hex}`;
}

function formatWebAuthnOrVeilError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  if (lower.includes('blocked')) {
    return 'Browser blocked the Veil sign-in popup. Allow popups for this site or verify your C... Mainnet address directly.';
  }
  if (lower.includes('cancelled') || lower.includes('closed')) {
    return 'Veil sign-in window was closed before completing connection.';
  }
  if (
    lower.includes('notallowederror') ||
    lower.includes('not allowed') ||
    lower.includes('permissions policy') ||
    lower.includes('publickey-credentials')
  ) {
    return 'Passkey prompt was cancelled or blocked by the embedded iframe policy. Use "Sign in with Veil App", open the app in its own browser tab, or verify your C... Mainnet address below.';
  }
  if (lower.includes('no wallet found') || lower.includes('not yet deployed')) {
    return 'No deployed Veil Mainnet wallet was found on this device. Click "Sign in with Veil App" to link your existing Veil wallet, or verify your C... address below.';
  }
  return msg;
}

function parseFunnelRouteFromLocation(): FunnelRoute {
  if (typeof window === 'undefined') return '/';
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  if (pathname === '/sync') return '/sync';
  if (pathname === '/stake') return '/stake';
  if (pathname === '/app' || pathname === '/dashboard' || pathname === '/vaults') return '/app';
  return '/';
}

function parseMobileHandoffFromLocation(): { nonce: string; wallet: string } | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const handoff = params.get('handoff');
  const nonce = params.get('nonce')?.trim();
  const wallet = params.get('wallet')?.trim();
  if (handoff === '1' && nonce && wallet) {
    return { nonce, wallet };
  }
  return null;
}

function parseInviteFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const code = params.get('invite')?.trim();
  return code ? code.toUpperCase() : null;
}

export default function App() {
  const initialPersistedWallet = useMemo(
    () => (typeof window !== 'undefined' ? getPersistedWalletSession() : null),
    []
  );
  const initialPersistedHealth = useMemo(
    () => (typeof window !== 'undefined' ? getPersistedFitbitHealth() : null),
    []
  );
  const mobileHandoffParams = useMemo(() => parseMobileHandoffFromLocation(), []);
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() =>
    parseInviteFromLocation()
  );

  const [funnelRoute, setFunnelRoute] = useState<FunnelRoute>(() => {
    if (mobileHandoffParams) return '/sync';
    const pathRoute = parseFunnelRouteFromLocation();
    if (initialPersistedWallet && initialPersistedHealth?.connected) {
      return '/app';
    }
    if (pathRoute === '/stake') return '/app';
    if (pathRoute !== '/') return pathRoute;
    return initialPersistedWallet?.hasActiveVault ? '/app' : '/';
  });
  const [hasActiveVault, setHasActiveVault] = useState<boolean>(
    () => Boolean(initialPersistedWallet?.hasActiveVault)
  );
  const [sessionNonce, setSessionNonce] = useState<SessionNonceBinding | null>(null);
  const [signedAttestation, setSignedAttestation] = useState<SignedStepAttestation | null>(null);
  const [activeView, setActiveView] = useState<NavView>('dashboard');
  const [walletModalOpen, setWalletModalOpen] = useState<boolean>(false);
  const [createChallengeOpen, setCreateChallengeOpen] = useState<boolean>(false);
  const [inspectedVaultId, setInspectedVaultId] = useState<string | null>(null);
  const [legalTopic, setLegalTopic] = useState<LegalTopic | null>(null);

  const [wallet, setWallet] = useState<WalletState>(() =>
    initialPersistedWallet
      ? {
          ...INITIAL_WALLET_STATE,
          provider: initialPersistedWallet.provider,
          sep10Signer: initialPersistedWallet.sep10Signer,
          signerType: initialPersistedWallet.signerType,
          network: initialPersistedWallet.network,
          address: initialPersistedWallet.address,
          fullAddress: initialPersistedWallet.fullAddress,
          xlmBalance: initialPersistedWallet.xlmBalance,
          usdcBalance: initialPersistedWallet.usdcBalance,
          connected: true,
          isRealSession: true,
          isDeployed: initialPersistedWallet.isDeployed,
          connectionMode: initialPersistedWallet.connectionMode,
          authMethodLabel: initialPersistedWallet.authMethodLabel,
        }
      : INITIAL_WALLET_STATE
  );
  const [xlmPriceUsd, setXlmPriceUsd] = useState<number>(DEFAULT_XLM_USD_PRICE);
  const [xlmPriceSource, setXlmPriceSource] = useState<'live' | 'reference'>('reference');
  const [creatorWalletAddress, setCreatorWalletAddress] = useState<string>(DEFAULT_CREATOR_WALLET);
  const [veilPending, setVeilPending] = useState<boolean>(false);
  const [veilError, setVeilError] = useState<string | null>(null);

  const navigateFunnel = (nextRoute: FunnelRoute, replace = false) => {
    setFunnelRoute(nextRoute);
    if (typeof window !== 'undefined' && !mobileHandoffParams) {
      const targetPath = nextRoute === '/app' ? '/app' : nextRoute;
      if (window.location.pathname !== targetPath) {
        if (replace) {
          window.history.replaceState(null, '', targetPath);
        } else {
          window.history.pushState(null, '', targetPath);
        }
      }
    }
  };

  const [health, setHealth] = useState<HealthSyncState>(() =>
    initialPersistedHealth?.connected
      ? {
          ...INITIAL_HEALTH_STATE,
          connected: true,
          needsTokenRefresh: false,
          lastSyncedLabel: formatRelativeSyncTime(initialPersistedHealth.lastSyncedAt),
          userName: initialPersistedHealth.userName,
          userEmail: initialPersistedHealth.fitbitUserId
            ? `Fitbit ID ${initialPersistedHealth.fitbitUserId}`
            : null,
          userPhotoUrl: initialPersistedHealth.userPhotoUrl,
          activeSource: 'fitbit',
          syncedDaysCount: initialPersistedHealth.weeklyCadence?.length ?? 7,
        }
      : INITIAL_HEALTH_STATE
  );
  const [dailySteps, setDailySteps] = useState<number>(() =>
    initialPersistedHealth?.connected && typeof initialPersistedHealth.todaySteps === 'number'
      ? initialPersistedHealth.todaySteps
      : 0
  );
  const [dailyStepGoal, setDailyStepGoal] = useState<number>(10000);
  const [vaults, setVaults] = useState<MilestoneVault[]>(INITIAL_VAULTS);
  const [weeklyCadence, setWeeklyCadence] = useState<CadenceDay[]>(() =>
    initialPersistedHealth?.connected &&
    initialPersistedHealth.weeklyCadence &&
    initialPersistedHealth.weeklyCadence.length > 0
      ? initialPersistedHealth.weeklyCadence
      : createEmptyWeeklyCadence()
  );
  const [sessions, setSessions] = useState<ActivitySession[]>(INITIAL_SESSIONS);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);

  const streakDays = useMemo(() => {
    let count = 0;
    for (let i = weeklyCadence.length - 1; i >= 0; i--) {
      if (weeklyCadence[i].steps > 0) count++;
      else break;
    }
    return count;
  }, [weeklyCadence]);

  const leaderboard = useMemo<LeaderboardEntry[]>(() => {
    const map = new Map<string, LeaderboardEntry>();
    const total7d = weeklyCadence.reduce((sum, b) => sum + b.steps, 0);
    const activeCadenceDays = weeklyCadence.filter((b) => b.steps > 0);
    const avgCadence =
      activeCadenceDays.length > 0
        ? Math.round(
            activeCadenceDays.reduce((sum, b) => sum + b.cadenceSpm, 0) / activeCadenceDays.length
          )
        : 0;

    for (const v of vaults) {
      const settlement = calculateVaultSettlement(v);
      for (const b of settlement.participantBreakdowns) {
        const p = b.participant;
        const key = p.stellarAddress || p.id;
        const existing = map.get(key);
        const daysChecked = b.daysCompleted + b.daysMissed;
        const consistency =
          daysChecked > 0 ? Number(((b.daysCompleted / daysChecked) * 100).toFixed(1)) : 100;
        const pSteps = p.isCurrentUser ? Math.max(total7d, p.todaySteps) : p.todaySteps;
        if (existing) {
          existing.weeklySteps = Math.max(existing.weeklySteps, pSteps);
          existing.earnedUsdc = Number((existing.earnedUsdc + b.winnerBonusUsdc).toFixed(2));
        } else {
          map.set(key, {
            rank: 0,
            id: p.id,
            name: p.name,
            avatarUrl: p.avatarUrl || DEFAULT_USER_AVATAR,
            stellarAddress: p.stellarAddress,
            pool: 'Verified Mainnet Pool',
            weeklySteps: pSteps,
            avgCadenceSpm: p.isCurrentUser ? avgCadence : 112,
            cadenceConsistencyPct: consistency,
            streakDays: b.daysCompleted,
            earnedUsdc: b.winnerBonusUsdc,
            isCurrentUser: p.isCurrentUser,
          });
        }
      }
    }

    if (wallet.connected && total7d > 0 && !map.has(wallet.address)) {
      map.set(wallet.address, {
        rank: 0,
        id: `user-${wallet.address}`,
        name: health.userName || wallet.address,
        avatarUrl: health.userPhotoUrl || DEFAULT_USER_AVATAR,
        stellarAddress: wallet.address,
        pool: 'Verified Mainnet Pool',
        weeklySteps: total7d,
        avgCadenceSpm: avgCadence,
        cadenceConsistencyPct:
          weeklyCadence.length > 0
            ? Number(((activeCadenceDays.length / weeklyCadence.length) * 100).toFixed(1))
            : 0,
        streakDays,
        earnedUsdc: 0,
        isCurrentUser: true,
      });
    }

    return Array.from(map.values())
      .sort((a, b) => b.weeklySteps - a.weeklySteps)
      .map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  }, [vaults, weeklyCadence, wallet.connected, wallet.address, health.userName, health.userPhotoUrl, streakDays]);

  const inspectedVault = useMemo(
    () => vaults.find((v) => v.id === inspectedVaultId) ?? null,
    [vaults, inspectedVaultId]
  );

  const totalCreatorFeesUsdc = useMemo(
    () => vaults.reduce((sum, v) => sum + calculateVaultSettlement(v).creatorFeeUsdc, 0),
    [vaults]
  );

  // Sync browser Back/Forward navigation with funnel routes
  useEffect(() => {
    const onPopState = () => {
      setFunnelRoute(parseFunnelRouteFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Hydrate live walking challenges from backend persistence
  useEffect(() => {
    let active = true;
    void fetchLiveVaults().then((liveList) => {
      if (!active) return;
      const myShort = wallet.connected ? wallet.address : '';
      const mapped = liveList.map((v) => ({
        ...v,
        roster: v.roster.map((p) => ({
          ...p,
          isCurrentUser:
            Boolean(myShort) &&
            (p.stellarAddress === myShort ||
              (p as { fullAddress?: string }).fullAddress === wallet.fullAddress),
        })),
      }));
      setVaults(mapped);
      if (mapped.some((v) => v.roster.some((p) => p.isCurrentUser))) {
        setHasActiveVault(true);
      }
    });
    return () => {
      active = false;
    };
  }, [wallet.connected, wallet.address, wallet.fullAddress]);

  // URL Guard + Automatic Homescreen Entry once BOTH Wallet & Fitness are connected
  useEffect(() => {
    if (mobileHandoffParams) return;
    if (funnelRoute === '/stake') {
      if (!wallet.connected) {
        navigateFunnel('/', true);
      } else if (!health.connected || health.error) {
        navigateFunnel('/sync', true);
      } else {
        setActiveView('dashboard');
        navigateFunnel('/app', true);
      }
      return;
    }
    if (funnelRoute === '/sync' && !wallet.connected) {
      navigateFunnel('/', true);
      return;
    }
    if (
      (funnelRoute === '/' || funnelRoute === '/sync') &&
      wallet.connected &&
      health.connected &&
      !health.syncing &&
      !health.error
    ) {
      setActiveView('dashboard');
      navigateFunnel('/app', true);
    }
  }, [
    funnelRoute,
    wallet.connected,
    health.connected,
    health.syncing,
    health.error,
    mobileHandoffParams,
  ]);

  const userDisconnectedRef = useRef<boolean>(false);
  const veilNetworkConfig = useMemo(() => getVeilMainnetConfig(), []);
  const veilMainnetStorage = useMemo(() => getMainnetVeilStorageAdapter(), []);
  const veilSdk = useInvisibleWallet({
    factoryAddress: veilNetworkConfig.factoryAddress,
    rpcUrl: veilNetworkConfig.rpcUrl,
    networkPassphrase: veilNetworkConfig.networkPassphrase,
    storage: veilMainnetStorage,
  });

  // Restore Veil SDK hydrated Mainnet address if present and user hasn't disconnected
  useEffect(() => {
    if (
      !userDisconnectedRef.current &&
      veilSdk.address &&
      !wallet.connected &&
      wallet.provider === 'veil'
    ) {
      const addr = veilSdk.address;
      const shortAddr = formatShortStellarAddress(addr);
      const authLabel = veilSdk.isDeployed
        ? 'Veil Mainnet Wallet'
        : 'Veil Passkey (Un-deployed)';
      setWallet((prev) => ({
        ...prev,
        signerType: 'passkey',
        address: shortAddr,
        fullAddress: addr,
        connected: true,
        isRealSession: true,
        isDeployed: veilSdk.isDeployed,
        connectionMode: 'veil-passkey',
        authMethodLabel: authLabel,
      }));
      savePersistedWalletSession({
        provider: 'veil',
        sep10Signer: wallet.sep10Signer,
        signerType: 'passkey',
        network: wallet.network,
        address: shortAddr,
        fullAddress: addr,
        xlmBalance: wallet.xlmBalance,
        usdcBalance: wallet.usdcBalance,
        isDeployed: veilSdk.isDeployed,
        authMethodLabel: authLabel,
        connectionMode: 'veil-passkey',
        hasActiveVault,
      });
      void syncMainnetBalances(addr, wallet.network);
    }
  }, [veilSdk.address, veilSdk.isDeployed, wallet.connected, wallet.provider]);

  // Refresh persisted wallet balances silently on startup
  useEffect(() => {
    if (initialPersistedWallet?.fullAddress) {
      void syncMainnetBalances(
        initialPersistedWallet.fullAddress,
        initialPersistedWallet.network
      );
    }
  }, [initialPersistedWallet]);

  // Keep current user's name, avatar, and Stellar address synced across active vaults
  useEffect(() => {
    const resolvedName = health.userName?.trim() || null;
    const resolvedPhoto = health.userPhotoUrl || null;
    const resolvedAddress =
      wallet.connected && wallet.address !== 'Not connected' ? wallet.address : null;

    if (!resolvedName && !resolvedPhoto && !resolvedAddress) return;

    setVaults((prev) =>
      prev.map((v) => ({
        ...v,
        roster: v.roster.map((p) =>
          p.isCurrentUser
            ? {
                ...p,
                name: resolvedName ?? p.name,
                avatarUrl: resolvedPhoto ?? p.avatarUrl,
                stellarAddress: resolvedAddress ?? p.stellarAddress,
              }
            : p
        ),
      }))
    );
  }, [wallet.connected, wallet.address, health.userName, health.userPhotoUrl]);

  const fitbitPopupRef = useRef<Window | null>(null);
  const fitbitPollRef = useRef<number | null>(null);
  const prefetchedFitbitAuthRef = useRef<{ url: string; redirectUri: string; at: number } | null>(
    null
  );

  const clearFitbitPopupPolling = () => {
    if (fitbitPollRef.current !== null) {
      window.clearInterval(fitbitPollRef.current);
      fitbitPollRef.current = null;
    }
  };

  // Hydrate Fitbit OAuth session from server cookie & listen for popup OAuth postMessage events
  useEffect(() => {
    let active = true;

    const unsubscribeFirebase = initGoogleHealthAuth(
      (user, accessToken) => {
        if (!active) return;
        setHealth((prev) => ({
          ...prev,
          connected: true,
          needsTokenRefresh: false,
          activeSource: 'google_fit',
          userName: user.displayName ?? prev.userName,
          userEmail: user.email ?? prev.userEmail,
          userPhotoUrl: user.photoURL ?? prev.userPhotoUrl,
          lastSyncedLabel: prev.lastSyncedLabel === 'Ready to link' ? 'Tracking active' : prev.lastSyncedLabel,
        }));
        void fetchGoogleHealthSteps(accessToken, {
          userName: user.displayName,
          userEmail: user.email,
          userPhotoUrl: user.photoURL,
        })
          .then((syncResult) => {
            if (!active) return;
            applyHealthSteps(
              syncResult.todaySteps,
              syncResult.weeklyCadence,
              syncResult.userName,
              syncResult.userEmail,
              syncResult.userPhotoUrl,
              { lastSyncedLabel: 'Just now', needsTokenRefresh: false, activeSource: 'google_fit' }
            );
          })
          .catch(() => {
            // Token check or scope error surfaced on manual sync
          });
      },
      (userWithNoToken) => {
        if (!active) return;
        setHealth((prev) => {
          if (prev.activeSource === 'fitbit' || prev.activeSource === 'export') return prev;
          if (userWithNoToken) {
            return {
              ...prev,
              connected: false,
              needsTokenRefresh: true,
              activeSource: null,
              userName: userWithNoToken.displayName ?? prev.userName,
              userEmail: userWithNoToken.email ?? prev.userEmail,
              userPhotoUrl: userWithNoToken.photoURL ?? prev.userPhotoUrl,
            };
          }
          return {
            ...prev,
            connected: false,
            needsTokenRefresh: false,
            activeSource: null,
            lastSyncedLabel: 'Ready to link',
          };
        });
      }
    );

    void fetchFitbitAuthStatus().then(async (status) => {
      if (!active) return;
      setHealth((prev) => ({
        ...prev,
        configured: status.configured,
        redirectUri: status.redirectUri,
      }));

      if (status.connected) {
        try {
          const syncResult = await fetchFitbitSteps();
          if (!active) return;
          applyHealthSteps(
            syncResult.todaySteps,
            syncResult.weeklyCadence,
            syncResult.userName,
            syncResult.fitbitUserId ? `Fitbit ID ${syncResult.fitbitUserId}` : null,
            syncResult.userAvatar,
            { lastSyncedLabel: 'Just now', needsTokenRefresh: false, activeSource: 'fitbit' }
          );
        } catch {
          if (!active) return;
          setHealth((prev) => ({
            ...prev,
            connected: true,
            needsTokenRefresh: true,
            activeSource: 'fitbit',
          }));
        }
      } else if (status.configured) {
        void requestFitbitAuthorizeUrl()
          .then((authData) => {
            if (active) {
              prefetchedFitbitAuthRef.current = { ...authData, at: Date.now() };
            }
          })
          .catch(() => {
            // Ignore silent prefetch errors; user click surfaces full diagnostics
          });
      }
    });

    const handleOAuthMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!fitbitPopupRef.current || event.source !== fitbitPopupRef.current) return;

      const payload = event.data as { type?: string; error?: string } | null;
      if (!payload || typeof payload.type !== 'string') return;

      if (payload.type === 'OAUTH_AUTH_SUCCESS') {
        clearFitbitPopupPolling();
        fitbitPopupRef.current = null;
        void fetchFitbitSteps()
          .then((syncResult) => {
            if (!active) return;
            applyHealthSteps(
              syncResult.todaySteps,
              syncResult.weeklyCadence,
              syncResult.userName,
              syncResult.fitbitUserId ? `Fitbit ID ${syncResult.fitbitUserId}` : null,
              syncResult.userAvatar,
              { lastSyncedLabel: 'Just now', needsTokenRefresh: false, activeSource: 'fitbit' }
            );
            setNotifications((prev) => [
              {
                id: `notif-${Date.now()}`,
                title: 'Fitbit Synced',
                detail: `Synced ${syncResult.todaySteps.toLocaleString()} steps today (${syncResult.totalSteps7d.toLocaleString()} steps over 7 days) from ${syncResult.userName || 'Fitbit'}.`,
                timestamp: 'Just now',
                read: false,
                kind: 'attestation',
              },
              ...prev,
            ]);
          })
          .catch((err) => {
            if (!active) return;
            setHealth((prev) => ({
              ...prev,
              connected: true,
              syncing: false,
              activeSource: 'fitbit',
              error: err instanceof Error ? err.message : 'Unable to fetch Fitbit steps.',
            }));
          });
      } else if (payload.type === 'OAUTH_AUTH_ERROR') {
        clearFitbitPopupPolling();
        fitbitPopupRef.current = null;
        setHealth((prev) => ({
          ...prev,
          syncing: false,
          error: payload.error || 'Fitbit authorization failed. Please try again.',
        }));
      }
    };

    window.addEventListener('message', handleOAuthMessage);
    return () => {
      active = false;
      unsubscribeFirebase();
      clearFitbitPopupPolling();
      window.removeEventListener('message', handleOAuthMessage);
    };
  }, []);

  // Fetch live XLM/USD spot rate for USD-equivalent XLM staking
  useEffect(() => {
    let active = true;
    void fetchLiveXlmUsdPrice().then((res) => {
      if (!active) return;
      setXlmPriceUsd(res.priceUsd);
      setXlmPriceSource(res.source);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeView]);

  const syncMainnetBalances = async (
    address: string,
    targetNetwork: StellarNetwork = wallet.network
  ) => {
    try {
      const bal = await fetchStellarBalances(address, targetNetwork);
      if (bal.exists) {
        setWallet((prev) => ({
          ...prev,
          xlmBalance: bal.xlm,
          usdcBalance: bal.usdc,
          isDeployed: true,
        }));
        const existingSnapshot = getPersistedWalletSession();
        if (existingSnapshot && existingSnapshot.fullAddress === address) {
          savePersistedWalletSession({
            ...existingSnapshot,
            network: targetNetwork,
            xlmBalance: bal.xlm,
            usdcBalance: bal.usdc,
            isDeployed: true,
          });
        }
      }
    } catch {
      // Keep previous display balance if public RPC temporarily rate-limits
    }
  };

  const handleSelectNetwork = (nextNetwork: StellarNetwork) => {
    if (nextNetwork === wallet.network) return;
    setVeilError(null);
    setSessionNonce(null);
    setSignedAttestation(null);
    setWallet((prev) => ({
      ...prev,
      network: nextNetwork,
    }));
    const existingSnapshot = getPersistedWalletSession();
    if (existingSnapshot) {
      savePersistedWalletSession({
        ...existingSnapshot,
        network: nextNetwork,
      });
    }
    if (wallet.connected && wallet.fullAddress) {
      void syncMainnetBalances(wallet.fullAddress, nextNetwork);
    }
  };

  const handleSelectWalletProvider = (
    provider: WalletProviderId,
    signerTypeOverride?: SignerType
  ) => {
    setVeilError(null);
    setWallet((prev) => ({
      ...prev,
      provider,
      signerType: signerTypeOverride ?? (provider === 'veil' ? 'veil-app' : 'extension'),
      authMethodLabel:
        provider === 'veil' ? 'Veil Mainnet Ready' : `${prev.sep10Signer} Ready`,
    }));
  };

  const handleSelectSep10Signer = (sep10Signer: Sep10SignerName) => {
    setVeilError(null);
    setWallet((prev) => ({
      ...prev,
      provider: 'sep10',
      signerType: 'extension',
      sep10Signer,
      authMethodLabel: `${sep10Signer} Ready`,
    }));
  };

  // Synchronous popup trigger inside click gesture for existing app.useveilapp.xyz wallets
  const handleVeilAppConnect = () => {
    setVeilError(null);
    userDisconnectedRef.current = false;
    let connectPromise: Promise<{ address: string; network?: string }>;
    try {
      connectPromise = connectWithVeilApp();
    } catch (err) {
      setVeilError(formatWebAuthnOrVeilError(err));
      return;
    }

    setVeilPending(true);
    connectPromise
      .then(async (res) => {
        const addr = res?.address?.trim();
        if (!addr || !isValidStellarContractOrAccount(addr)) {
          setVeilError('Veil returned an invalid Stellar address. Please try again.');
          return;
        }
        const netLower = (res.network ?? '').toLowerCase();
        if (wallet.network === 'Stellar Mainnet' && netLower.includes('test')) {
          setVeilError(
            'Your Veil session returned a Testnet wallet. Switch the network toggle to Testnet or switch Veil to Stellar Mainnet.'
          );
          return;
        }

        const bal = await fetchStellarBalances(addr, wallet.network).catch(() => ({
          xlm: 0,
          usdc: 0,
          exists: true,
        }));

        const shortAddr = formatShortStellarAddress(addr);
        const label = `Veil App (${wallet.network === 'Stellar Testnet' ? 'Testnet' : 'Mainnet'})`;
        setWallet((prev) => ({
          ...prev,
          provider: 'veil',
          signerType: 'veil-app',
          address: shortAddr,
          fullAddress: addr,
          xlmBalance: bal.xlm,
          usdcBalance: bal.usdc,
          connected: true,
          isRealSession: true,
          isDeployed: bal.exists,
          connectionMode: 'veil-connect',
          authMethodLabel: label,
        }));

        savePersistedWalletSession({
          provider: 'veil',
          sep10Signer: wallet.sep10Signer,
          signerType: 'veil-app',
          network: wallet.network,
          address: shortAddr,
          fullAddress: addr,
          xlmBalance: bal.xlm,
          usdcBalance: bal.usdc,
          isDeployed: bal.exists,
          authMethodLabel: label,
          connectionMode: 'veil-connect',
          hasActiveVault,
        });

        setNotifications((prev) => [
          {
            id: `notif-${Date.now()}`,
            title: `Veil ${wallet.network === 'Stellar Testnet' ? 'Testnet' : 'Mainnet'} Wallet Connected`,
            detail: `Connected ${shortAddr} via Veil App (${bal.usdc.toFixed(
              2
            )} USDC · ${bal.xlm.toFixed(2)} XLM).`,
            timestamp: 'Just now',
            read: false,
            kind: 'vault',
          },
          ...prev,
        ]);

        if (funnelRoute === '/') {
          navigateFunnel('/sync');
        }
      })
      .catch((err) => {
        setVeilError(formatWebAuthnOrVeilError(err));
      })
      .finally(() => {
        setVeilPending(false);
      });
  };

  const handleVeilSignIn = async () => {
    setVeilError(null);
    userDisconnectedRef.current = false;
    setVeilPending(true);
    try {
      const storedCredentialId = getStoredMainnetCredentialId();
      const result = await veilSdk.login(
        storedCredentialId ? { credentialId: storedCredentialId } : undefined
      );
      if (!result?.walletAddress) {
        setVeilError(
          veilSdk.error ||
            'No deployed Veil Mainnet passkey wallet found on this device. Click "Connect Veil Wallet" to link your existing wallet or verify its C... address.'
        );
        return;
      }

      const addr = result.walletAddress;
      const shortAddr = formatShortStellarAddress(addr);
      const bal = await fetchStellarBalances(addr, wallet.network).catch(() => ({
        xlm: 0,
        usdc: 0,
        exists: true,
      }));
      setWallet((prev) => ({
        ...prev,
        provider: 'veil',
        signerType: 'passkey',
        address: shortAddr,
        fullAddress: addr,
        xlmBalance: bal.xlm,
        usdcBalance: bal.usdc,
        connected: true,
        isRealSession: true,
        isDeployed: true,
        connectionMode: 'veil-passkey',
        authMethodLabel: 'Veil Passkey (Mainnet)',
      }));

      savePersistedWalletSession({
        provider: 'veil',
        sep10Signer: wallet.sep10Signer,
        signerType: 'passkey',
        network: wallet.network,
        address: shortAddr,
        fullAddress: addr,
        xlmBalance: bal.xlm,
        usdcBalance: bal.usdc,
        isDeployed: true,
        authMethodLabel: 'Veil Passkey (Mainnet)',
        connectionMode: 'veil-passkey',
        hasActiveVault,
      });

      setNotifications((prev) => [
        {
          id: `notif-${Date.now()}`,
          title: 'Veil Passkey Verified',
          detail: `Signed in via passkey (${shortAddr}).`,
          timestamp: 'Just now',
          read: false,
          kind: 'vault',
        },
        ...prev,
      ]);

      if (funnelRoute === '/') {
        navigateFunnel('/sync');
      }
    } catch (err) {
      setVeilError(formatWebAuthnOrVeilError(err));
    } finally {
      setVeilPending(false);
    }
  };

  const handleVeilRegister = async (username: string) => {
    setVeilError(null);
    userDisconnectedRef.current = false;
    setVeilPending(true);
    try {
      const cleanName = username.trim() || 'StepVault Walker';
      const reg = await veilSdk.register(cleanName);
      const addr = reg.walletAddress;
      const shortAddr = formatShortStellarAddress(addr);

      const bal = await fetchStellarBalances(addr, wallet.network).catch(() => ({
        xlm: 0,
        usdc: 0,
        exists: false,
      }));
      const authLabel = bal.exists
        ? 'Veil Passkey (Mainnet)'
        : 'Mainnet Passkey Created';

      setWallet((prev) => ({
        ...prev,
        provider: 'veil',
        signerType: 'passkey',
        address: shortAddr,
        fullAddress: addr,
        connected: true,
        isRealSession: true,
        isDeployed: bal.exists,
        xlmBalance: bal.xlm,
        usdcBalance: bal.usdc,
        connectionMode: 'veil-passkey',
        authMethodLabel: authLabel,
      }));

      savePersistedWalletSession({
        provider: 'veil',
        sep10Signer: wallet.sep10Signer,
        signerType: 'passkey',
        network: wallet.network,
        address: shortAddr,
        fullAddress: addr,
        xlmBalance: bal.xlm,
        usdcBalance: bal.usdc,
        isDeployed: bal.exists,
        authMethodLabel: authLabel,
        connectionMode: 'veil-passkey',
        hasActiveVault,
      });

      setNotifications((prev) => [
        {
          id: `notif-${Date.now()}`,
          title: 'Veil Passkey Created',
          detail: `Derived deterministic wallet ${shortAddr}.`,
          timestamp: 'Just now',
          read: false,
          kind: 'vault',
        },
        ...prev,
      ]);

      if (funnelRoute === '/') {
        navigateFunnel('/sync');
      }
    } catch (err) {
      setVeilError(formatWebAuthnOrVeilError(err));
    } finally {
      setVeilPending(false);
    }
  };

  const handleVeilConnectAddress = async (rawAddress: string): Promise<boolean> => {
    setVeilError(null);
    userDisconnectedRef.current = false;
    const trimmed = rawAddress.trim();
    if (!isValidStellarContractOrAccount(trimmed)) {
      setVeilError(`Please enter a valid ${wallet.network} contract (C...) or account (G...) address.`);
      return false;
    }
    setVeilPending(true);
    try {
      if (trimmed.startsWith('C')) {
        const exists = await verifyContractExists(trimmed, wallet.network);
        if (!exists) {
          setVeilError(
            `That C... contract was not found on ${wallet.network}. Confirm your wallet is deployed on ${wallet.network}.`
          );
          return false;
        }
        const bal = await fetchStellarBalances(trimmed, wallet.network);
        const shortAddr = formatShortStellarAddress(trimmed);
        const label = `Veil Contract (${wallet.network === 'Stellar Testnet' ? 'Testnet' : 'Mainnet'})`;
        setWallet((prev) => ({
          ...prev,
          provider: 'veil',
          signerType: 'address',
          address: shortAddr,
          fullAddress: trimmed,
          xlmBalance: bal.xlm,
          usdcBalance: bal.usdc,
          connected: true,
          isRealSession: true,
          isDeployed: true,
          connectionMode: 'address',
          authMethodLabel: label,
        }));
        savePersistedWalletSession({
          provider: 'veil',
          sep10Signer: wallet.sep10Signer,
          signerType: 'address',
          network: wallet.network,
          address: shortAddr,
          fullAddress: trimmed,
          xlmBalance: bal.xlm,
          usdcBalance: bal.usdc,
          isDeployed: true,
          authMethodLabel: label,
          connectionMode: 'address',
          hasActiveVault,
        });
        setNotifications((prev) => [
          {
            id: `notif-${Date.now()}`,
            title: `${wallet.network} Contract Verified`,
            detail: `Verified ${shortAddr} (${bal.usdc.toFixed(2)} USDC · ${bal.xlm.toFixed(2)} XLM).`,
            timestamp: 'Just now',
            read: false,
            kind: 'vault',
          },
          ...prev,
        ]);
        if (funnelRoute === '/') {
          navigateFunnel('/sync');
        }
        return true;
      } else {
        const bal = await fetchStellarBalances(trimmed, wallet.network);
        if (!bal.exists) {
          setVeilError(`Account not found or unfunded on ${wallet.network} Horizon.`);
          return false;
        }
        const shortAddr = formatShortStellarAddress(trimmed);
        const label = `Stellar Account (${wallet.network === 'Stellar Testnet' ? 'Testnet' : 'Mainnet'})`;
        setWallet((prev) => ({
          ...prev,
          provider: 'sep10',
          signerType: 'address',
          address: shortAddr,
          fullAddress: trimmed,
          xlmBalance: bal.xlm,
          usdcBalance: bal.usdc,
          connected: true,
          isRealSession: true,
          isDeployed: true,
          connectionMode: 'address',
          authMethodLabel: label,
        }));
        savePersistedWalletSession({
          provider: 'sep10',
          sep10Signer: wallet.sep10Signer,
          signerType: 'address',
          network: wallet.network,
          address: shortAddr,
          fullAddress: trimmed,
          xlmBalance: bal.xlm,
          usdcBalance: bal.usdc,
          isDeployed: true,
          authMethodLabel: label,
          connectionMode: 'address',
          hasActiveVault,
        });
        setNotifications((prev) => [
          {
            id: `notif-${Date.now()}`,
            title: `${wallet.network} Account Verified`,
            detail: `Verified ${shortAddr} (${bal.usdc.toFixed(2)} USDC · ${bal.xlm.toFixed(2)} XLM).`,
            timestamp: 'Just now',
            read: false,
            kind: 'vault',
          },
          ...prev,
        ]);
        if (funnelRoute === '/') {
          navigateFunnel('/sync');
        }
        return true;
      }
    } catch (err) {
      setVeilError(formatWebAuthnOrVeilError(err));
      return false;
    } finally {
      setVeilPending(false);
    }
  };

  const handleVeilVerifySignature = async (): Promise<string | null> => {
    setVeilError(null);
    setVeilPending(true);
    try {
      const payload = crypto.getRandomValues(new Uint8Array(32));
      const sig = await veilSdk.signAuthEntry(payload);
      if (!sig) {
        setVeilError('Passkey signing returned no signature.');
        return null;
      }
      const hex = Array.from(sig.signature)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return hex;
    } catch (err) {
      setVeilError(formatWebAuthnOrVeilError(err));
      return null;
    } finally {
      setVeilPending(false);
    }
  };

  const handleConnectFreighter = async () => {
    setVeilError(null);
    userDisconnectedRef.current = false;
    setVeilPending(true);
    try {
      const { publicKey, networkPassphrase, networkName } = await fetchFreighterConnection();
      const expectedPassphrase =
        wallet.network === 'Stellar Testnet' ? Networks.TESTNET : Networks.PUBLIC;
      const isFreighterTestnet =
        networkPassphrase === Networks.TESTNET ||
        Boolean(networkName && networkName.toLowerCase().includes('test'));

      if (
        (wallet.network === 'Stellar Mainnet' && isFreighterTestnet) ||
        (wallet.network === 'Stellar Testnet' &&
          networkPassphrase &&
          networkPassphrase !== expectedPassphrase)
      ) {
        setVeilError(
          `Freighter network does not match ${wallet.network}. Switch Freighter or toggle the network pill above and reconnect.`
        );
        return;
      }

      const bal = await fetchStellarBalances(publicKey, wallet.network);
      const shortAddr = formatShortStellarAddress(publicKey);
      const authLabel = `${wallet.sep10Signer} (${wallet.network === 'Stellar Testnet' ? 'Testnet' : 'Mainnet'})`;
      setWallet((prev) => ({
        ...prev,
        provider: 'sep10',
        signerType: 'extension',
        address: shortAddr,
        fullAddress: publicKey,
        xlmBalance: bal.xlm,
        usdcBalance: bal.usdc,
        connected: true,
        isRealSession: true,
        isDeployed: bal.exists,
        connectionMode: 'sep10',
        authMethodLabel: authLabel,
      }));
      savePersistedWalletSession({
        provider: 'sep10',
        sep10Signer: wallet.sep10Signer,
        signerType: 'extension',
        network: wallet.network,
        address: shortAddr,
        fullAddress: publicKey,
        xlmBalance: bal.xlm,
        usdcBalance: bal.usdc,
        isDeployed: bal.exists,
        authMethodLabel: authLabel,
        connectionMode: 'sep10',
        hasActiveVault,
      });

      if (funnelRoute === '/') {
        navigateFunnel('/sync');
      }
    } catch (err) {
      setVeilError(err instanceof Error ? err.message : String(err));
    } finally {
      setVeilPending(false);
    }
  };

  const handleDisconnectWallet = () => {
    userDisconnectedRef.current = true;
    setVeilError(null);
    setSessionNonce(null);
    setSignedAttestation(null);
    clearVeilStoredKeys();
    setWallet((prev) => ({
      ...INITIAL_WALLET_STATE,
      provider: prev.provider,
      sep10Signer: prev.sep10Signer,
      network: prev.network,
    }));
    navigateFunnel('/');
  };

  const applyHealthSteps = (
    todayStepsVal: number,
    buckets: CadenceDay[],
    userName: string | null,
    userEmail: string | null,
    userPhotoUrl: string | null,
    meta?: {
      lastSyncedLabel?: string;
      needsTokenRefresh?: boolean;
      activeSource?: 'google_fit' | 'fitbit' | 'export';
    }
  ) => {
    setHealth((prev) => ({
      ...prev,
      connected: true,
      syncing: false,
      needsTokenRefresh: meta?.needsTokenRefresh ?? false,
      activeSource: meta?.activeSource ?? prev.activeSource ?? 'google_fit',
      lastSyncedLabel: meta?.lastSyncedLabel ?? 'Just now',
      userName,
      userEmail,
      userPhotoUrl,
      error: null,
      syncedDaysCount: buckets.length,
    }));

    if (buckets.length > 0) {
      setWeeklyCadence(buckets);
      setDailySteps(todayStepsVal);
      const total7d = buckets.reduce((sum, b) => sum + b.steps, 0);
      const sourceKind = meta?.activeSource ?? health.activeSource ?? 'google_fit';
      const sourceLabel =
        sourceKind === 'fitbit'
          ? 'Fitbit Daily Sync'
          : sourceKind === 'export'
            ? 'Health Connect Sync'
            : 'Google Fit Daily Sync';

      // Build activity sessions strictly from real synced days with movement (> 0 steps)
      const derivedSessions: ActivitySession[] = buckets
        .filter((b) => b.steps > 0)
        .slice()
        .reverse()
        .map((b, idx) => {
          const cadenceSpm = b.cadenceSpm || 108;
          const durationMin = Math.max(5, Math.round(b.steps / Math.max(85, cadenceSpm)));
          return {
            id: `sess-${b.date}-${idx}`,
            dateLabel: b.date,
            timeLabel: idx === 0 ? 'Today synced' : b.day,
            title: sourceLabel,
            type: cadenceSpm >= 135 ? 'Run' : 'Walk',
            steps: b.steps,
            distanceKm: b.distanceKm || Number((b.steps * 0.00076).toFixed(1)),
            durationMin,
            avgCadenceSpm: cadenceSpm,
            attestationHash: buildDeterministicProofId(
              b.date,
              b.steps,
              wallet.fullAddress || wallet.address
            ),
            verified: true,
            timeframeBucket: '7D',
          };
        });
      setSessions(derivedSessions);

      // Update live steps in active & 24h-grace vaults and sync with backend persistence
      setVaults((prev) =>
        prev.map((v) => {
          if (v.status !== 'active' && v.status !== 'grace_sync') return v;
          const metToday = todayStepsVal >= v.dailyStepTarget;
          const dayIdx = Math.max(0, Math.min(v.durationDays - 1, v.currentDay - 1));
          const nextRoster = v.roster.map((p) => {
            if (!p.isCurrentUser) return p;
            const nextHistory = p.dailyHistory.map((st, idx) =>
              idx === dayIdx && metToday ? 'completed' : st
            );
            return {
              ...p,
              todaySteps: todayStepsVal,
              dailyHistory: nextHistory,
            };
          });
          const updatedVault: MilestoneVault = {
            ...v,
            currentSteps: Math.min(v.targetSteps, Math.max(v.currentSteps, total7d)),
            roster: nextRoster,
          };
          const settlement = calculateVaultSettlement(updatedVault);
          return {
            ...updatedVault,
            earnedUsdc: settlement.currentUserBreakdown?.winnerBonusUsdc ?? updatedVault.earnedUsdc,
          };
        })
      );

      if (wallet.connected && wallet.fullAddress) {
        void syncParticipantStepsOnServer({
          walletAddress: wallet.fullAddress,
          todaySteps: todayStepsVal,
        });
      }
    }
  };

  const handleImportHealthExport = (result: FitbitStepSyncResult) => {
    applyHealthSteps(
      result.todaySteps,
      result.weeklyCadence,
      health.userName || result.userName || 'Health Export Walker',
      health.userEmail,
      health.userPhotoUrl,
      { lastSyncedLabel: 'Just now', needsTokenRefresh: false, activeSource: 'export' }
    );
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title: 'Step Export Verified',
        detail: `Verified ${result.todaySteps.toLocaleString()} steps today (${result.totalSteps7d.toLocaleString()} steps across ${result.weeklyCadence.length} days).`,
        timestamp: 'Just now',
        read: false,
        kind: 'attestation',
      },
      ...prev,
    ]);
  };

  const handleConnectGoogleFit = async () => {
    setHealth((prev) => ({ ...prev, syncing: true, error: null }));
    try {
      const { userName, userEmail, userPhotoUrl, accessToken } = await signInGoogleHealth();
      try {
        const syncResult = await fetchGoogleHealthSteps(accessToken, {
          userName,
          userEmail,
          userPhotoUrl,
        });
        applyHealthSteps(
          syncResult.todaySteps,
          syncResult.weeklyCadence,
          syncResult.userName,
          syncResult.userEmail,
          syncResult.userPhotoUrl,
          { lastSyncedLabel: 'Just now', needsTokenRefresh: false, activeSource: 'google_fit' }
        );
        setNotifications((prev) => [
          {
            id: `notif-${Date.now()}`,
            title: 'Google Fit Synced',
            detail: `Synced ${syncResult.todaySteps.toLocaleString()} steps today (${syncResult.totalSteps7d.toLocaleString()} steps over 7 days) from ${userEmail || 'Google Fit'}.`,
            timestamp: 'Just now',
            read: false,
            kind: 'attestation',
          },
          ...prev,
        ]);
      } catch (fitErr) {
        const fitMsg = fitErr instanceof Error ? fitErr.message : String(fitErr);
        setHealth((prev) => ({
          ...prev,
          connected: false,
          syncing: false,
          needsTokenRefresh: true,
          activeSource: 'google_fit',
          lastSyncedLabel: 'Permission needed',
          userName,
          userEmail,
          userPhotoUrl,
          error: fitMsg,
        }));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setHealth((prev) => ({
        ...prev,
        syncing: false,
        error: msg,
      }));
    }
  };

  const handleConnectFitbit = async () => {
    setHealth((prev) => ({ ...prev, syncing: true, error: null }));
    try {
      const cached = prefetchedFitbitAuthRef.current;
      const useCached = cached && Date.now() - cached.at < 240_000;
      const authData = useCached ? cached : await requestFitbitAuthorizeUrl();
      prefetchedFitbitAuthRef.current = null;

      const popup = window.open(authData.url, 'oauth_popup', 'width=600,height=700');
      if (!popup) {
        setHealth((prev) => ({
          ...prev,
          syncing: false,
          error: 'Popup blocked. Please allow popups for this site to connect your Fitbit account.',
        }));
        return;
      }

      fitbitPopupRef.current = popup;
      clearFitbitPopupPolling();

      fitbitPollRef.current = window.setInterval(() => {
        if (!fitbitPopupRef.current || fitbitPopupRef.current.closed) {
          clearFitbitPopupPolling();
          fitbitPopupRef.current = null;
          void fetchFitbitAuthStatus().then(async (status) => {
            if (status.connected) {
              try {
                const syncResult = await fetchFitbitSteps();
                applyHealthSteps(
                  syncResult.todaySteps,
                  syncResult.weeklyCadence,
                  syncResult.userName,
                  syncResult.fitbitUserId ? `Fitbit ID ${syncResult.fitbitUserId}` : null,
                  syncResult.userAvatar,
                  { lastSyncedLabel: 'Just now', needsTokenRefresh: false, activeSource: 'fitbit' }
                );
              } catch (err) {
                setHealth((prev) => ({
                  ...prev,
                  connected: true,
                  syncing: false,
                  activeSource: 'fitbit',
                  error: err instanceof Error ? err.message : 'Unable to fetch Fitbit steps.',
                }));
              }
            } else {
              setHealth((prev) => ({ ...prev, syncing: false }));
            }
          });
        }
      }, 500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setHealth((prev) => ({
        ...prev,
        syncing: false,
        error: msg,
      }));
    }
  };

  const handleSyncHealthNow = async () => {
    if (health.activeSource === 'google_fit') {
      const token = getGoogleHealthAccessToken();
      if (!token) {
        await handleConnectGoogleFit();
        return;
      }
      setHealth((prev) => ({ ...prev, syncing: true, error: null }));
      try {
        const syncResult = await fetchGoogleHealthSteps(token, {
          userName: health.userName,
          userEmail: health.userEmail,
          userPhotoUrl: health.userPhotoUrl,
        });
        applyHealthSteps(
          syncResult.todaySteps,
          syncResult.weeklyCadence,
          syncResult.userName,
          syncResult.userEmail,
          syncResult.userPhotoUrl,
          { lastSyncedLabel: 'Just now', needsTokenRefresh: false, activeSource: 'google_fit' }
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const expired = msg.includes('401') || msg.toLowerCase().includes('expired');
        setHealth((prev) => ({
          ...prev,
          connected: expired ? false : prev.connected,
          syncing: false,
          needsTokenRefresh: expired,
          error: msg,
        }));
      }
      return;
    }

    setHealth((prev) => ({ ...prev, syncing: true, error: null }));
    try {
      const syncResult = await fetchFitbitSteps();
      applyHealthSteps(
        syncResult.todaySteps,
        syncResult.weeklyCadence,
        syncResult.userName,
        syncResult.fitbitUserId ? `Fitbit ID ${syncResult.fitbitUserId}` : null,
        syncResult.userAvatar,
        { lastSyncedLabel: 'Just now', needsTokenRefresh: false, activeSource: 'fitbit' }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const needsReconnect = msg.toLowerCase().includes('not connected') || msg.toLowerCase().includes('expired');
      setHealth((prev) => ({
        ...prev,
        connected: needsReconnect ? false : prev.connected,
        syncing: false,
        needsTokenRefresh: needsReconnect,
        error: msg,
      }));
    }
  };

  const handleDisconnectHealth = async () => {
    await Promise.all([signOutGoogleHealth(), disconnectFitbitSession()]);
    setHealth((prev) => ({
      ...INITIAL_HEALTH_STATE,
      configured: prev.configured,
      redirectUri: prev.redirectUri,
      antiSpoofEnabled: prev.antiSpoofEnabled,
      autoAttestEnabled: prev.autoAttestEnabled,
    }));
  };

  // Automatically keep Google Fit / Fitbit steps synced on tab focus & every 3 minutes once linked
  useEffect(() => {
    if (!health.connected) return;
    const runSilentAutoSync = async () => {
      try {
        if (health.activeSource === 'google_fit') {
          const token = getGoogleHealthAccessToken();
          if (!token) return;
          const syncResult = await fetchGoogleHealthSteps(token, {
            userName: health.userName,
            userEmail: health.userEmail,
            userPhotoUrl: health.userPhotoUrl,
          });
          applyHealthSteps(
            syncResult.todaySteps,
            syncResult.weeklyCadence,
            syncResult.userName,
            syncResult.userEmail,
            syncResult.userPhotoUrl,
            { activeSource: 'google_fit' }
          );
        } else if (health.activeSource === 'fitbit') {
          const syncResult = await fetchFitbitSteps();
          applyHealthSteps(
            syncResult.todaySteps,
            syncResult.weeklyCadence,
            syncResult.userName,
            syncResult.fitbitUserId ? `Fitbit ID ${syncResult.fitbitUserId}` : null,
            syncResult.userAvatar,
            { activeSource: 'fitbit' }
          );
        }
      } catch {
        // Ignore transient background refresh errors
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runSilentAutoSync();
      }
    };

    const intervalId = window.setInterval(() => {
      void runSilentAutoSync();
    }, 180_000);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [health.connected, health.activeSource]);

  const handleContinueToVaults = () => {
    setWalletModalOpen(false);
    setActiveView('milestone-vaults');
  };

  const handleStakeInVault = async (
    vaultId: string,
    amountUsdc: number,
    asset: StakeAsset = 'USDC'
  ) => {
    const targetVault = vaults.find((v) => v.id === vaultId);
    if (!targetVault) {
      throw new Error('Selected challenge could not be found.');
    }

    const escrowAddr = targetVault.escrowAddress || creatorWalletAddress;
    const execResult = await executeLiveStakeTransfer({
      wallet,
      escrowAddress: escrowAddr,
      stakeAsset: asset,
      depositUsdc: amountUsdc,
      xlmPriceUsd,
      referenceCode: targetVault.inviteCode,
      onPasskeySign: handleVeilVerifySignature,
    });

    const updatedServerVault = await joinLiveVault({
      vaultId: targetVault.id,
      inviteCode: targetVault.inviteCode,
      walletAddress: wallet.fullAddress,
      displayName: health.userName || wallet.address,
      avatarUrl: health.userPhotoUrl || DEFAULT_USER_AVATAR,
      stakeAsset: asset,
      txHash: execResult.txHash,
      todaySteps: dailySteps,
    });

    const normalizedVault: MilestoneVault = {
      ...updatedServerVault,
      roster: updatedServerVault.roster.map((p) => ({
        ...p,
        isCurrentUser:
          p.stellarAddress === wallet.address ||
          (p as { fullAddress?: string }).fullAddress === wallet.fullAddress,
      })),
    };

    const xlmAmount = usdcToXlm(amountUsdc, xlmPriceUsd);
    const nextUsdcBalance =
      asset === 'USDC'
        ? Math.max(0, Number((wallet.usdcBalance - amountUsdc).toFixed(2)))
        : wallet.usdcBalance;
    const nextXlmBalance =
      asset === 'XLM'
        ? Math.max(0, Number((wallet.xlmBalance - xlmAmount).toFixed(2)))
        : wallet.xlmBalance;

    setWallet((prev) => ({
      ...prev,
      usdcBalance: nextUsdcBalance,
      xlmBalance: nextXlmBalance,
    }));
    setHasActiveVault(true);
    const existingSnapshot = getPersistedWalletSession();
    if (existingSnapshot && existingSnapshot.fullAddress === wallet.fullAddress) {
      savePersistedWalletSession({
        ...existingSnapshot,
        usdcBalance: nextUsdcBalance,
        xlmBalance: nextXlmBalance,
        hasActiveVault: true,
      });
    }

    setVaults((prev) => {
      const exists = prev.some((v) => v.id === normalizedVault.id);
      return exists
        ? prev.map((v) => (v.id === normalizedVault.id ? normalizedVault : v))
        : [normalizedVault, ...prev];
    });
    void syncMainnetBalances(wallet.fullAddress, wallet.network);

    const dailyUsd = amountUsdc / Math.max(1, normalizedVault.durationDays);
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title:
          asset === 'XLM'
            ? `Staked ${xlmAmount.toFixed(2)} XLM (~$${amountUsdc.toFixed(2)})`
            : `Staked $${amountUsdc.toFixed(2)} USDC`,
        detail: `Joined ${normalizedVault.title} (${
          asset === 'XLM'
            ? `${usdcToXlm(dailyUsd, xlmPriceUsd).toFixed(2)} XLM/day`
            : `$${dailyUsd.toFixed(2)}/day`
        }) · Tx ${execResult.txHash.slice(0, 10)}...`,
        timestamp: 'Just now',
        read: false,
        kind: 'vault',
      },
      ...prev,
    ]);
  };

  const handleClaimVaultYield = (vaultId: string) => {
    const target = vaults.find((v) => v.id === vaultId);
    if (!target || target.yieldClaimed) return;
    const settlement = calculateVaultSettlement(target);
    const payoutUsd =
      settlement.currentUserBreakdown?.totalPayoutUsdc ?? target.stakedUsdc + target.earnedUsdc;
    const payoutXlm = usdcToXlm(payoutUsd, xlmPriceUsd);
    const isXlm = target.stakeAsset === 'XLM';

    const nextUsdcBalance = !isXlm
      ? Number((wallet.usdcBalance + payoutUsd).toFixed(2))
      : wallet.usdcBalance;
    const nextXlmBalance = isXlm
      ? Number((wallet.xlmBalance + payoutXlm).toFixed(2))
      : wallet.xlmBalance;

    setWallet((prev) => ({
      ...prev,
      usdcBalance: nextUsdcBalance,
      xlmBalance: nextXlmBalance,
    }));
    const existingSnapshot = getPersistedWalletSession();
    if (existingSnapshot && existingSnapshot.fullAddress === wallet.fullAddress) {
      savePersistedWalletSession({
        ...existingSnapshot,
        usdcBalance: nextUsdcBalance,
        xlmBalance: nextXlmBalance,
      });
    }
    setVaults((prev) =>
      prev.map((v) => (v.id === vaultId ? { ...v, yieldClaimed: true } : v))
    );
    void claimVaultYieldOnServer(vaultId);
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title: isXlm
          ? `Settled ${payoutXlm.toFixed(2)} XLM (~$${payoutUsd.toFixed(2)})`
          : `Settled $${payoutUsd.toFixed(2)} USDC`,
        detail: `${target.title} settled to ${wallet.address || 'your wallet'}. 10% missed-day dev fee ($${settlement.creatorFeeUsdc.toFixed(2)}) routed to ${formatShortStellarAddress(creatorWalletAddress)}.`,
        timestamp: 'Just now',
        read: false,
        kind: 'yield',
      },
      ...prev,
    ]);
  };

  const handleCreateChallenge = async (payload: {
    title: string;
    depositUsdc: number;
    stakeAsset: StakeAsset;
    durationDays: number;
    dailyStepTarget: number;
    visibility: 'friends' | 'public';
  }) => {
    const safeDailySteps = Math.max(3000, payload.dailyStepTarget);
    const dailySliceUsd = payload.depositUsdc / Math.max(1, payload.durationDays);
    const xlmDeposit = usdcToXlm(payload.depositUsdc, xlmPriceUsd);

    const execResult = await executeLiveStakeTransfer({
      wallet,
      escrowAddress: creatorWalletAddress,
      stakeAsset: payload.stakeAsset,
      depositUsdc: payload.depositUsdc,
      xlmPriceUsd,
      referenceCode: `NEW-${payload.durationDays}D`,
      onPasskeySign: handleVeilVerifySignature,
    });

    const created = await createLiveVault({
      title: payload.title,
      depositUsdc: payload.depositUsdc,
      stakeAsset: payload.stakeAsset,
      durationDays: payload.durationDays,
      dailyStepTarget: safeDailySteps,
      visibility: payload.visibility,
      creatorWalletAddress: wallet.fullAddress,
      creatorName: health.userName || wallet.address,
      creatorAvatarUrl: health.userPhotoUrl || DEFAULT_USER_AVATAR,
      network: wallet.network,
      escrowAddress: creatorWalletAddress,
      txHash: execResult.txHash,
      todaySteps: dailySteps,
      xlmPriceUsd,
    });

    const normalizedVault: MilestoneVault = {
      ...created,
      roster: created.roster.map((p) => ({
        ...p,
        isCurrentUser:
          p.stellarAddress === wallet.address ||
          (p as { fullAddress?: string }).fullAddress === wallet.fullAddress,
      })),
    };

    const nextUsdcBalance =
      payload.stakeAsset === 'USDC'
        ? Math.max(0, Number((wallet.usdcBalance - payload.depositUsdc).toFixed(2)))
        : wallet.usdcBalance;
    const nextXlmBalance =
      payload.stakeAsset === 'XLM'
        ? Math.max(0, Number((wallet.xlmBalance - xlmDeposit).toFixed(2)))
        : wallet.xlmBalance;

    setWallet((prev) => ({
      ...prev,
      usdcBalance: nextUsdcBalance,
      xlmBalance: nextXlmBalance,
    }));
    setHasActiveVault(true);
    const existingSnapshot = getPersistedWalletSession();
    if (existingSnapshot && existingSnapshot.fullAddress === wallet.fullAddress) {
      savePersistedWalletSession({
        ...existingSnapshot,
        usdcBalance: nextUsdcBalance,
        xlmBalance: nextXlmBalance,
        hasActiveVault: true,
      });
    }
    setVaults((prev) => [normalizedVault, ...prev]);
    setInspectedVaultId(normalizedVault.id);
    void syncMainnetBalances(wallet.fullAddress, wallet.network);

    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title: `Created ${normalizedVault.title}`,
        detail:
          payload.stakeAsset === 'XLM'
            ? `Staked ${xlmDeposit.toFixed(2)} XLM (~$${payload.depositUsdc.toFixed(
                2
              )} USDC). Invite code: ${normalizedVault.inviteCode}`
            : `Staked $${payload.depositUsdc.toFixed(2)} USDC ($${dailySliceUsd.toFixed(
                2
              )}/day). Invite code: ${normalizedVault.inviteCode}`,
        timestamp: 'Just now',
        read: false,
        kind: 'vault',
      },
      ...prev,
    ]);
  };

  const handleJoinByInviteCode = async (rawCode: string) => {
    const cleanCode = rawCode.trim().toUpperCase();
    if (!cleanCode) return;
    const localMatch = vaults.find((v) => v.inviteCode.toUpperCase() === cleanCode);
    const matched = localMatch ?? (await lookupVaultByInvite(cleanCode));
    if (!matched) {
      throw new Error(`No live game found with invite code "${cleanCode}".`);
    }
    setVaults((prev) => (prev.some((v) => v.id === matched.id) ? prev : [matched, ...prev]));
    setPendingInviteCode(null);
    setInspectedVaultId(matched.id);
  };

  const handleFinalizeGraceWindow = (vaultId: string) => {
    const target = vaults.find((v) => v.id === vaultId);
    if (!target || target.status !== 'grace_sync') return;
    setVaults((prev) =>
      prev.map((v) =>
        v.id === vaultId
          ? {
              ...v,
              status: 'completed',
              daysRemaining: 0,
              graceHoursRemaining: 0,
            }
          : v
      )
    );
    void finalizeVaultGraceOnServer(vaultId);
    const settlement = calculateVaultSettlement(target);
    const meUsd = settlement.currentUserBreakdown?.totalPayoutUsdc ?? target.stakedUsdc;
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title: `24h Sync Window Complete`,
        detail: `${target.title} finalized after all players' steps synced. $${meUsd.toFixed(
          2
        )} (${target.stakeAsset}) is unlocked to claim.`,
        timestamp: 'Just now',
        read: false,
        kind: 'yield',
      },
      ...prev,
    ]);
  };

  const handleResetSession = () => {
    handleDisconnectWallet();
    void handleDisconnectHealth();
    setCreatorWalletAddress(DEFAULT_CREATOR_WALLET);
    setInspectedVaultId(null);
    setCreateChallengeOpen(false);
    setHasActiveVault(false);
    setSessionNonce(null);
    setSignedAttestation(null);
    setHealth((prev) => ({
      ...INITIAL_HEALTH_STATE,
      configured: prev.configured,
      redirectUri: prev.redirectUri,
    }));
    setDailySteps(0);
    setDailyStepGoal(10000);
    setWeeklyCadence(createEmptyWeeklyCadence());
    setSessions([]);
    setNotifications([]);
    setActiveView('dashboard');
    setWalletModalOpen(false);
    navigateFunnel('/');
  };

  if (funnelRoute === '/') {
    return (
      <FunnelGateView
        wallet={wallet}
        veilPending={veilPending}
        veilError={veilError}
        hasActiveVault={hasActiveVault}
        onSelectNetwork={handleSelectNetwork}
        onSelectWalletProvider={handleSelectWalletProvider}
        onSelectSep10Signer={handleSelectSep10Signer}
        onVeilAppConnect={handleVeilAppConnect}
        onVeilSignIn={handleVeilSignIn}
        onVeilRegister={handleVeilRegister}
        onVeilConnectAddress={handleVeilConnectAddress}
        onConnectFreighter={handleConnectFreighter}
        onDisconnectWallet={handleDisconnectWallet}
        onContinueToSync={() => navigateFunnel('/sync')}
        onResumeActiveVault={() => {
          setActiveView('dashboard');
          navigateFunnel('/app');
        }}
      />
    );
  }

  if (funnelRoute === '/sync') {
    return (
      <FunnelSyncView
        wallet={wallet}
        health={health}
        dailySteps={dailySteps}
        dailyStepGoal={dailyStepGoal}
        weeklyCadence={weeklyCadence}
        sessionNonce={sessionNonce}
        signedAttestation={signedAttestation}
        hasActiveVault={hasActiveVault}
        mobileHandoffParams={mobileHandoffParams}
        onSelectNetwork={handleSelectNetwork}
        onSessionBound={setSessionNonce}
        onAttestationSigned={setSignedAttestation}
        onReceiveHandoffSteps={(todayVal, buckets) => {
          applyHealthSteps(
            todayVal,
            buckets,
            health.userName || 'Android Health Walker',
            health.userEmail,
            health.userPhotoUrl,
            { lastSyncedLabel: 'Just now', needsTokenRefresh: false, activeSource: 'export' }
          );
        }}
        onConnectGoogleFit={handleConnectGoogleFit}
        onConnectFitbit={handleConnectFitbit}
        onSyncHealthNow={handleSyncHealthNow}
        onDisconnectHealth={handleDisconnectHealth}
        onImportHealthExport={handleImportHealthExport}
        onBackToGate={() => navigateFunnel('/')}
        onContinueToHome={() => {
          setActiveView('dashboard');
          navigateFunnel('/app');
        }}
        onResumeActiveVault={() => {
          setActiveView('dashboard');
          navigateFunnel('/app');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface pb-16 lg:pb-0">
      <Header
        activeView={activeView}
        onNavigate={(view) => {
          setActiveView(view);
          setWalletModalOpen(false);
        }}
        onSyncOrLinkHealth={() => {
          if (health.connected) {
            void handleSyncHealthNow();
          } else {
            setWalletModalOpen(true);
          }
        }}
        onOpenWalletModal={() => setWalletModalOpen(true)}
        notifications={notifications}
        onMarkAllRead={() =>
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
        }
        onSelectNotification={(id) => {
          const item = notifications.find((n) => n.id === id);
          setNotifications((prev) =>
            prev.map((n) => (n.id === id ? { ...n, read: true } : n))
          );
          if (item?.kind === 'vault' || item?.kind === 'yield') {
            setActiveView('milestone-vaults');
          } else {
            setActiveView('activity-insights');
          }
          setWalletModalOpen(false);
        }}
        wallet={wallet}
        health={health}
      />

      <main className="w-full pt-14 lg:pt-20 bg-surface flex-1">
        {activeView === 'dashboard' && (
          <DashboardView
            blurred={walletModalOpen}
            dailySteps={dailySteps}
            dailyStepGoal={dailyStepGoal}
            streakDays={streakDays}
            vaults={vaults}
            weeklyCadence={weeklyCadence}
            sessions={sessions}
            wallet={wallet}
            health={health}
            pendingInviteCode={pendingInviteCode}
            onNavigate={setActiveView}
            onInspectVault={(vault) => setInspectedVaultId(vault.id)}
            onOpenWalletModal={() => setWalletModalOpen(true)}
            onSyncHealthNow={handleSyncHealthNow}
            onOpenCreateChallenge={() => setCreateChallengeOpen(true)}
            onJoinByInviteCode={handleJoinByInviteCode}
          />
        )}

        {activeView === 'milestone-vaults' && (
          <MilestoneVaultsView
            vaults={vaults}
            wallet={wallet}
            xlmPriceUsd={xlmPriceUsd}
            creatorWalletAddress={creatorWalletAddress}
            onStakeInVault={handleStakeInVault}
            onClaimVaultYield={handleClaimVaultYield}
            onInspectVault={(vault) => setInspectedVaultId(vault.id)}
            onOpenCreateChallenge={() => setCreateChallengeOpen(true)}
            onOpenWalletModal={() => setWalletModalOpen(true)}
            onJoinByInviteCode={handleJoinByInviteCode}
          />
        )}

        {activeView === 'leaderboard' && (
          <LeaderboardView
            entries={leaderboard}
            onOpenCreateChallenge={() => setCreateChallengeOpen(true)}
          />
        )}

        {activeView === 'activity-insights' && (
          <ActivityInsightsView
            sessions={sessions}
            weeklyCadence={weeklyCadence}
            dailyStepGoal={dailyStepGoal}
            health={health}
            onSyncHealthNow={handleSyncHealthNow}
            onOpenWalletModal={() => setWalletModalOpen(true)}
          />
        )}

        {activeView === 'profile-settings' && (
          <ProfileSettingsView
            wallet={wallet}
            health={health}
            dailyStepGoal={dailyStepGoal}
            creatorWalletAddress={creatorWalletAddress}
            totalCreatorFeesUsdc={totalCreatorFeesUsdc}
            onUpdateCreatorWallet={setCreatorWalletAddress}
            onUpdateDailyGoal={setDailyStepGoal}
            onToggleAntiSpoof={() =>
              setHealth((prev) => ({ ...prev, antiSpoofEnabled: !prev.antiSpoofEnabled }))
            }
            onToggleAutoAttest={() =>
              setHealth((prev) => ({ ...prev, autoAttestEnabled: !prev.autoAttestEnabled }))
            }
            onOpenWalletModal={() => setWalletModalOpen(true)}
            onResetDemo={handleResetSession}
          />
        )}
      </main>

      <Footer onOpenLegal={setLegalTopic} />

      <MobileBottomNav
        activeView={activeView}
        onNavigate={(view) => {
          setActiveView(view);
          setWalletModalOpen(false);
        }}
      />

      <WalletHealthModal
        isOpen={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        onContinueToVaults={handleContinueToVaults}
        wallet={wallet}
        veilPending={veilPending}
        veilError={veilError}
        onSelectWalletProvider={handleSelectWalletProvider}
        onSelectSep10Signer={handleSelectSep10Signer}
        onVeilAppConnect={handleVeilAppConnect}
        onVeilSignIn={handleVeilSignIn}
        onVeilRegister={handleVeilRegister}
        onVeilConnectAddress={handleVeilConnectAddress}
        onVeilVerifySignature={handleVeilVerifySignature}
        onDisconnectWallet={handleDisconnectWallet}
        onConnectFreighter={handleConnectFreighter}
        health={health}
        onConnectGoogleFit={handleConnectGoogleFit}
        onConnectFitbit={handleConnectFitbit}
        onSyncHealthNow={handleSyncHealthNow}
        onDisconnectHealth={handleDisconnectHealth}
      />

      <VaultDetailModal
        vault={inspectedVault}
        xlmPriceUsd={xlmPriceUsd}
        creatorWalletAddress={creatorWalletAddress}
        currentUserAddress={wallet.fullAddress || wallet.address}
        onClose={() => setInspectedVaultId(null)}
        onJoinOrStake={(vault, asset) => handleStakeInVault(vault.id, vault.depositUsdc, asset)}
        onClaimYield={handleClaimVaultYield}
        onFinalizeGraceWindow={handleFinalizeGraceWindow}
      />

      <CreateChallengeModal
        isOpen={createChallengeOpen}
        wallet={wallet}
        xlmPriceUsd={xlmPriceUsd}
        xlmPriceSource={xlmPriceSource}
        onClose={() => setCreateChallengeOpen(false)}
        onCreateChallenge={handleCreateChallenge}
      />

      <LegalInfoModal topic={legalTopic} onClose={() => setLegalTopic(null)} />
    </div>
  );
}

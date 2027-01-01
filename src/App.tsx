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
  ChallengeParticipant,
  DayCheckStatus,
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
  AVATARS,
  DEFAULT_CREATOR_WALLET,
  INITIAL_HEALTH_STATE,
  INITIAL_LEADERBOARD,
  INITIAL_NOTIFICATIONS,
  INITIAL_SESSIONS,
  INITIAL_VAULTS,
  INITIAL_WALLET_STATE,
  INITIAL_WEEKLY_CADENCE,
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
import { FunnelStakeView } from './components/FunnelStakeView';
import { WalletHealthModal } from './components/WalletHealthModal';
import { DashboardView } from './components/DashboardView';
import { MilestoneVaultsView } from './components/MilestoneVaultsView';
import { LeaderboardView } from './components/LeaderboardView';
import { ActivityInsightsView } from './components/ActivityInsightsView';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { LegalInfoModal } from './components/LegalInfoModal';
import { VaultDetailModal } from './components/VaultDetailModal';
import { CreateChallengeModal } from './components/CreateChallengeModal';

function generateProofHash(): string {
  const hex = '0123456789abcdef';
  let prefix = '0x';
  let suffix = '';
  for (let i = 0; i < 8; i++) prefix += hex[Math.floor(Math.random() * 16)];
  for (let i = 0; i < 4; i++) suffix += hex[Math.floor(Math.random() * 16)];
  return `${prefix}...${suffix}`;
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

  const [funnelRoute, setFunnelRoute] = useState<FunnelRoute>(() => {
    if (mobileHandoffParams) return '/sync';
    const pathRoute = parseFunnelRouteFromLocation();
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
          syncedDaysCount: initialPersistedHealth.weeklyCadence?.length ?? 7,
        }
      : INITIAL_HEALTH_STATE
  );
  const [dailySteps, setDailySteps] = useState<number>(() =>
    initialPersistedHealth?.connected && typeof initialPersistedHealth.todaySteps === 'number'
      ? initialPersistedHealth.todaySteps
      : 8420
  );
  const [dailyStepGoal, setDailyStepGoal] = useState<number>(10000);
  const [streakDays] = useState<number>(14);
  const [vaults, setVaults] = useState<MilestoneVault[]>(INITIAL_VAULTS);
  const [weeklyCadence, setWeeklyCadence] = useState<CadenceDay[]>(() =>
    initialPersistedHealth?.connected &&
    initialPersistedHealth.weeklyCadence &&
    initialPersistedHealth.weeklyCadence.length > 0
      ? initialPersistedHealth.weeklyCadence
      : INITIAL_WEEKLY_CADENCE
  );
  const [sessions, setSessions] = useState<ActivitySession[]>(INITIAL_SESSIONS);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(INITIAL_LEADERBOARD);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);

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

  // URL Guard: /sync requires connected wallet, /stake requires connected wallet + signed attestation
  useEffect(() => {
    if (mobileHandoffParams) return;
    if (funnelRoute === '/sync' && !wallet.connected) {
      navigateFunnel('/', true);
    } else if (funnelRoute === '/stake') {
      if (!wallet.connected) {
        navigateFunnel('/', true);
      } else if (!signedAttestation) {
        navigateFunnel('/sync', true);
      }
    }
  }, [funnelRoute, wallet.connected, signedAttestation, mobileHandoffParams]);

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

  // Keep current user's name, avatar, and Stellar address synced across active vaults and leaderboard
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

    setLeaderboard((prev) =>
      prev.map((entry) =>
        entry.isCurrentUser
          ? {
              ...entry,
              name: resolvedName ?? entry.name,
              avatarUrl: resolvedPhoto ?? entry.avatarUrl,
              stellarAddress: resolvedAddress ?? entry.stellarAddress,
            }
          : entry
      )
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
      const latestBucket = buckets[buckets.length - 1];

      // Automatically log/refresh today's health telemetry session without manual entry
      if (todayStepsVal > 0) {
        const autoSessionId = `sess-health-${latestBucket?.date ?? 'today'}`;
        const distanceKm = latestBucket?.distanceKm ?? Number((todayStepsVal * 0.00076).toFixed(1));
        const cadenceSpm = latestBucket?.cadenceSpm || 114;
        const durationMin = Math.max(10, Math.round(todayStepsVal / Math.max(85, cadenceSpm)));
        const sessionTitle =
          (meta?.activeSource ?? health.activeSource) === 'fitbit'
            ? 'Fitbit Daily Stride'
            : 'Google Fit Daily Stride';
        setSessions((prev) => {
          const existing = prev.find((s) => s.id === autoSessionId);
          const autoSession: ActivitySession = {
            id: autoSessionId,
            dateLabel: latestBucket?.date ?? 'Today',
            timeLabel: 'Auto-synced',
            title: sessionTitle,
            type: cadenceSpm >= 135 ? 'Run' : 'Walk',
            steps: todayStepsVal,
            distanceKm,
            durationMin,
            avgCadenceSpm: cadenceSpm,
            attestationHash: existing?.attestationHash ?? generateProofHash(),
            verified: true,
            timeframeBucket: '7D',
          };
          return [autoSession, ...prev.filter((s) => s.id !== autoSessionId)];
        });
      }

      // Automatically attest today's steps to active & 24h-grace vaults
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

      setLeaderboard((prev) =>
        prev.map((entry) =>
          entry.isCurrentUser
            ? {
                ...entry,
                name: userName || entry.name,
                avatarUrl: userPhotoUrl || entry.avatarUrl,
                weeklySteps: total7d,
              }
            : entry
        )
      );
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

  const handleStakeInVault = (
    vaultId: string,
    amountUsdc: number,
    asset: StakeAsset = 'USDC'
  ) => {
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
      usdcBalance:
        asset === 'USDC'
          ? Math.max(0, Number((prev.usdcBalance - amountUsdc).toFixed(2)))
          : prev.usdcBalance,
      xlmBalance:
        asset === 'XLM'
          ? Math.max(0, Number((prev.xlmBalance - xlmAmount).toFixed(2)))
          : prev.xlmBalance,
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
    setVaults((prev) =>
      prev.map((v) => {
        if (v.id !== vaultId) return v;
        const alreadyInRoster = v.roster.some((p) => p.isCurrentUser);
        const currentUserParticipant: ChallengeParticipant = {
          id: 'p-elena',
          name: health.userName || 'Elena Vance',
          avatarUrl: health.userPhotoUrl || AVATARS.elena,
          stellarAddress: wallet.address !== 'Not connected' ? wallet.address : 'GD7K...4X9P',
          relationship: 'You',
          dailyHistory: Array(v.durationDays)
            .fill('pending')
            .map((_, idx) => (idx === 0 && dailySteps >= v.dailyStepTarget ? 'completed' : 'pending')),
          todaySteps: dailySteps,
          stakeAsset: asset,
          isCurrentUser: true,
        };
        const nextRoster = alreadyInRoster ? v.roster : [currentUserParticipant, ...v.roster];
        const nextVault: MilestoneVault = {
          ...v,
          status: 'active',
          stakeAsset: asset,
          stakedUsdc: v.depositUsdc,
          poolTotalUsdc: v.poolTotalUsdc + v.depositUsdc,
          participants: nextRoster.length,
          currentSteps: Math.min(v.targetSteps, dailySteps),
          roster: nextRoster,
        };
        const settlement = calculateVaultSettlement(nextVault);
        return {
          ...nextVault,
          earnedUsdc: settlement.currentUserBreakdown?.winnerBonusUsdc ?? 0,
        };
      })
    );
    const targetVault = vaults.find((v) => v.id === vaultId);
    const dailyUsd = amountUsdc / Math.max(1, targetVault?.durationDays ?? 5);
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title:
          asset === 'XLM'
            ? `Deposited ${xlmAmount.toFixed(2)} XLM (~$${amountUsdc.toFixed(2)})`
            : `Deposited $${amountUsdc.toFixed(2)} USDC`,
        detail: `Joined ${targetVault?.title ?? 'Walking Challenge'} (${
          asset === 'XLM'
            ? `${usdcToXlm(dailyUsd, xlmPriceUsd).toFixed(2)} XLM/day`
            : `$${dailyUsd.toFixed(2)}/day`
        }) on ${wallet.network}.`,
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
      usdcBalance: !isXlm ? Number((prev.usdcBalance + payoutUsd).toFixed(2)) : prev.usdcBalance,
      xlmBalance: isXlm ? Number((prev.xlmBalance + payoutXlm).toFixed(2)) : prev.xlmBalance,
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

  const handleToggleParticipantDay = (
    vaultId: string,
    participantId: string,
    dayIndex: number,
    nextStatus: DayCheckStatus
  ) => {
    setVaults((prev) =>
      prev.map((v) => {
        if (v.id !== vaultId) return v;
        const nextRoster = v.roster.map((p) => {
          if (p.id !== participantId) return p;
          const nextHistory = p.dailyHistory.map((status, idx) =>
            idx === dayIndex ? nextStatus : status
          );
          return { ...p, dailyHistory: nextHistory };
        });
        const updatedVault: MilestoneVault = { ...v, roster: nextRoster };
        const settlement = calculateVaultSettlement(updatedVault);
        const me = settlement.currentUserBreakdown;
        return {
          ...updatedVault,
          earnedUsdc: me ? me.winnerBonusUsdc : updatedVault.earnedUsdc,
          currentSteps: me
            ? Math.min(updatedVault.targetSteps, me.daysCompleted * updatedVault.dailyStepTarget)
            : updatedVault.currentSteps,
        };
      })
    );
  };

  const handleAddFriendToVault = (
    vaultId: string,
    name: string,
    relationship: 'Friend' | 'Acquaintance' | 'New Match'
  ) => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const avatarPool = [AVATARS.sora, AVATARS.marcus, AVATARS.devon, AVATARS.elena];
    const avatarUrl = avatarPool[Math.floor(Math.random() * avatarPool.length)];
    const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();

    setVaults((prev) =>
      prev.map((v) => {
        if (v.id !== vaultId) return v;
        const newParticipant: ChallengeParticipant = {
          id: `p-${Date.now()}-${randomSuffix}`,
          name: cleanName,
          avatarUrl,
          stellarAddress: `G${randomSuffix}...9K2M`,
          relationship,
          dailyHistory: Array(v.durationDays)
            .fill('pending')
            .map((_, idx) => (idx < Math.max(0, v.currentDay - 1) ? 'completed' : 'pending')),
          todaySteps: 0,
        };
        const nextRoster = [...v.roster, newParticipant];
        return {
          ...v,
          roster: nextRoster,
          participants: nextRoster.length,
          poolTotalUsdc: Number((v.poolTotalUsdc + v.depositUsdc).toFixed(2)),
        };
      })
    );

    const target = vaults.find((v) => v.id === vaultId);
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title: `${cleanName} Joined Pool`,
        detail: `${cleanName} (${relationship}) added to ${target?.title ?? 'walking challenge'}.`,
        timestamp: 'Just now',
        read: false,
        kind: 'vault',
      },
      ...prev,
    ]);
  };

  const handleCreateChallenge = (payload: {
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
    const inviteCode = `STEP-${payload.durationDays}D-${Math.random()
      .toString(36)
      .substring(2, 6)
      .toUpperCase()}`;

    const myEntry: ChallengeParticipant = {
      id: 'p-elena',
      name: health.userName || 'Elena Vance',
      avatarUrl: health.userPhotoUrl || AVATARS.elena,
      stellarAddress: wallet.address !== 'Not connected' ? wallet.address : 'GD7K...4X9P',
      relationship: 'You',
      dailyHistory: Array(payload.durationDays).fill('pending'),
      todaySteps: dailySteps,
      stakeAsset: payload.stakeAsset,
      isCurrentUser: true,
    };

    const initialRoster: ChallengeParticipant[] =
      payload.visibility === 'public'
        ? [
            myEntry,
            {
              id: `p-match-${Date.now()}`,
              name: 'Sora Takahashi',
              avatarUrl: AVATARS.sora,
              stellarAddress: 'GDM2...5P1V',
              relationship: 'New Match',
              dailyHistory: Array(payload.durationDays).fill('pending'),
              todaySteps: 9150,
              stakeAsset: payload.stakeAsset,
            },
          ]
        : [myEntry];

    const newVault: MilestoneVault = {
      id: `vault-${Date.now()}`,
      title: payload.title,
      subtitle:
        payload.stakeAsset === 'XLM'
          ? `${xlmDeposit.toFixed(2)} XLM (~$${payload.depositUsdc.toFixed(2)} USDC) across ${
              payload.durationDays
            } days at ${safeDailySteps.toLocaleString()} steps/day. 90% of missed days go to winners, 10% to creator dev.`
          : `$${payload.depositUsdc.toFixed(2)} USDC ($${dailySliceUsd.toFixed(2)}/day) across ${
              payload.durationDays
            } days at ${safeDailySteps.toLocaleString()} steps/day. 90% of missed days go to winners, 10% to creator dev.`,
      status: 'active',
      stakeAsset: payload.stakeAsset,
      durationDays: payload.durationDays,
      currentDay: 1,
      dailyStepTarget: safeDailySteps,
      depositUsdc: payload.depositUsdc,
      targetSteps: payload.durationDays * safeDailySteps,
      currentSteps: Math.min(payload.durationDays * safeDailySteps, dailySteps),
      stakedUsdc: payload.depositUsdc,
      minStakeUsdc: payload.depositUsdc,
      maxStakeUsdc: payload.depositUsdc,
      poolTotalUsdc: payload.depositUsdc * initialRoster.length,
      participants: initialRoster.length,
      estimatedYieldPct: 18.0,
      earnedUsdc: 0,
      daysRemaining: payload.durationDays,
      minCadenceSpm: 85,
      contractAddress: `CC${Math.random().toString(36).substring(2, 4).toUpperCase()}...${Math.floor(
        1000 + Math.random() * 8999
      )}`,
      visibility: payload.visibility,
      inviteCode,
      creatorFeePct: 10,
      winnerPoolPct: 90,
      roster: initialRoster,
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
      usdcBalance:
        payload.stakeAsset === 'USDC'
          ? Math.max(0, Number((prev.usdcBalance - payload.depositUsdc).toFixed(2)))
          : prev.usdcBalance,
      xlmBalance:
        payload.stakeAsset === 'XLM'
          ? Math.max(0, Number((prev.xlmBalance - xlmDeposit).toFixed(2)))
          : prev.xlmBalance,
    }));
    const existingSnapshot = getPersistedWalletSession();
    if (existingSnapshot && existingSnapshot.fullAddress === wallet.fullAddress) {
      savePersistedWalletSession({
        ...existingSnapshot,
        usdcBalance: nextUsdcBalance,
        xlmBalance: nextXlmBalance,
      });
    }
    setVaults((prev) => [newVault, ...prev]);
    setInspectedVaultId(newVault.id);
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title: `Created ${payload.title}`,
        detail:
          payload.stakeAsset === 'XLM'
            ? `Deposited ${xlmDeposit.toFixed(2)} XLM (~$${payload.depositUsdc.toFixed(
                2
              )} USDC). Share code ${inviteCode} to invite friends.`
            : `Deposited $${payload.depositUsdc.toFixed(2)} USDC ($${dailySliceUsd.toFixed(
                2
              )}/day). Share code ${inviteCode} to invite friends.`,
        timestamp: 'Just now',
        read: false,
        kind: 'vault',
      },
      ...prev,
    ]);
  };

  const handleInviteAthleteFromLeaderboard = (athlete: LeaderboardEntry): string => {
    const targetVault =
      vaults.find(
        (v) =>
          v.status === 'active' &&
          !v.roster.some((p) => p.name.toLowerCase() === athlete.name.toLowerCase())
      ) ?? vaults.find((v) => v.status === 'active');

    if (!targetVault) {
      return `Create or join a challenge first to invite ${athlete.name}.`;
    }

    const alreadyIn = targetVault.roster.some(
      (p) => p.name.toLowerCase() === athlete.name.toLowerCase()
    );
    if (alreadyIn) {
      return `${athlete.name} is already walking in ${targetVault.title}.`;
    }

    handleAddFriendToVault(
      targetVault.id,
      athlete.name,
      targetVault.visibility === 'friends' ? 'Acquaintance' : 'New Match'
    );
    return `Added ${athlete.name} to ${targetVault.title}!`;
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

  const handleResetDemo = () => {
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
    setDailySteps(8420);
    setDailyStepGoal(10000);
    setVaults(INITIAL_VAULTS);
    setWeeklyCadence(INITIAL_WEEKLY_CADENCE);
    setSessions(INITIAL_SESSIONS);
    setLeaderboard(INITIAL_LEADERBOARD);
    setNotifications(INITIAL_NOTIFICATIONS);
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
          setActiveView('milestone-vaults');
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
        onContinueToStake={() => navigateFunnel('/stake')}
        onResumeActiveVault={() => {
          setActiveView('milestone-vaults');
          navigateFunnel('/app');
        }}
      />
    );
  }

  if (funnelRoute === '/stake' && signedAttestation) {
    return (
      <FunnelStakeView
        wallet={wallet}
        vaults={vaults}
        signedAttestation={signedAttestation}
        xlmPriceUsd={xlmPriceUsd}
        creatorWalletAddress={creatorWalletAddress}
        hasActiveVault={hasActiveVault}
        onSelectNetwork={handleSelectNetwork}
        onBackToGate={() => navigateFunnel('/')}
        onBackToSync={() => navigateFunnel('/sync')}
        onVeilVerifySignature={handleVeilVerifySignature}
        onStakeSuccess={(vaultId, amountUsdc, asset) => {
          handleStakeInVault(vaultId, amountUsdc, asset);
          setHasActiveVault(true);
          const existingSnapshot = getPersistedWalletSession();
          if (existingSnapshot) {
            savePersistedWalletSession({
              ...existingSnapshot,
              hasActiveVault: true,
            });
          }
        }}
        onEnterDashboard={(vaultId) => {
          setActiveView('milestone-vaults');
          if (vaultId) setInspectedVaultId(vaultId);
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
            onNavigate={setActiveView}
            onInspectVault={(vault) => setInspectedVaultId(vault.id)}
            onOpenWalletModal={() => setWalletModalOpen(true)}
            onSyncHealthNow={handleSyncHealthNow}
            onOpenCreateChallenge={() => setCreateChallengeOpen(true)}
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
          />
        )}

        {activeView === 'leaderboard' && (
          <LeaderboardView
            entries={leaderboard}
            onInviteAthlete={handleInviteAthleteFromLeaderboard}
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
            onResetDemo={handleResetDemo}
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
        onClose={() => setInspectedVaultId(null)}
        onToggleParticipantDay={handleToggleParticipantDay}
        onAddFriendToVault={handleAddFriendToVault}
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

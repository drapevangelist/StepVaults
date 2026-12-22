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
  HealthSyncState,
  LeaderboardEntry,
  LegalTopic,
  MilestoneVault,
  NavView,
  NotificationItem,
  Sep10SignerName,
  StakeAsset,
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
  fetchMainnetBalances,
  formatShortStellarAddress,
  getMainnetVeilStorageAdapter,
  getStoredMainnetCredentialId,
  getVeilMainnetConfig,
  isValidStellarContractOrAccount,
  verifyMainnetContractExists,
} from './lib/veilWallet';
import { calculateVaultSettlement } from './lib/vaultSettlement';
import {
  DEFAULT_XLM_USD_PRICE,
  fetchLiveXlmUsdPrice,
  usdcToXlm,
} from './lib/stellarPricing';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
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

export default function App() {
  const [activeView, setActiveView] = useState<NavView>('dashboard');
  const [walletModalOpen, setWalletModalOpen] = useState<boolean>(true);
  const [createChallengeOpen, setCreateChallengeOpen] = useState<boolean>(false);
  const [inspectedVaultId, setInspectedVaultId] = useState<string | null>(null);
  const [legalTopic, setLegalTopic] = useState<LegalTopic | null>(null);

  const [wallet, setWallet] = useState<WalletState>(INITIAL_WALLET_STATE);
  const [xlmPriceUsd, setXlmPriceUsd] = useState<number>(DEFAULT_XLM_USD_PRICE);
  const [xlmPriceSource, setXlmPriceSource] = useState<'live' | 'reference'>('reference');
  const [creatorWalletAddress, setCreatorWalletAddress] = useState<string>(DEFAULT_CREATOR_WALLET);
  const [veilPending, setVeilPending] = useState<boolean>(false);
  const [veilError, setVeilError] = useState<string | null>(null);

  const [health, setHealth] = useState<HealthSyncState>(INITIAL_HEALTH_STATE);
  const [dailySteps, setDailySteps] = useState<number>(8420);
  const [dailyStepGoal, setDailyStepGoal] = useState<number>(10000);
  const [streakDays] = useState<number>(14);
  const [vaults, setVaults] = useState<MilestoneVault[]>(INITIAL_VAULTS);
  const [weeklyCadence, setWeeklyCadence] = useState<CadenceDay[]>(INITIAL_WEEKLY_CADENCE);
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
      setWallet((prev) => ({
        ...prev,
        address: formatShortStellarAddress(addr),
        fullAddress: addr,
        connected: true,
        isRealSession: true,
        isDeployed: veilSdk.isDeployed,
        connectionMode: 'veil-passkey',
        authMethodLabel: veilSdk.isDeployed
          ? 'Veil Mainnet Wallet'
          : 'Veil Passkey (Un-deployed)',
      }));
      void syncMainnetBalances(addr);
    }
  }, [veilSdk.address, veilSdk.isDeployed, wallet.connected, wallet.provider]);

  // Listen to Firebase Auth state for Google Health OAuth
  useEffect(() => {
    const unsubscribe = initGoogleHealthAuth(
      (user) => {
        setHealth((prev) => ({
          ...prev,
          connected: true,
          userName: user.displayName,
          userEmail: user.email,
          userPhotoUrl: user.photoURL,
        }));
      },
      () => {
        setHealth((prev) => ({
          ...prev,
          connected: false,
          userName: null,
          userEmail: null,
          userPhotoUrl: null,
          lastSyncedLabel: 'Ready to link',
        }));
      }
    );
    return () => unsubscribe();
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

  const syncMainnetBalances = async (address: string) => {
    try {
      const bal = await fetchMainnetBalances(address);
      if (bal.exists) {
        setWallet((prev) => ({
          ...prev,
          xlmBalance: bal.xlm,
          usdcBalance: bal.usdc,
          isDeployed: true,
        }));
      }
    } catch {
      // Keep previous display balance if public RPC temporarily rate-limits
    }
  };

  const handleSelectWalletProvider = (provider: WalletProviderId) => {
    setVeilError(null);
    setWallet((prev) => ({
      ...prev,
      provider,
      authMethodLabel:
        provider === 'veil' ? 'Veil Mainnet Ready' : `${prev.sep10Signer} Ready`,
    }));
  };

  const handleSelectSep10Signer = (sep10Signer: Sep10SignerName) => {
    setVeilError(null);
    setWallet((prev) => ({
      ...prev,
      provider: 'sep10',
      sep10Signer,
      authMethodLabel: `${sep10Signer} Ready`,
    }));
  };

  // Synchronous popup trigger inside click gesture for existing app.useveilapp.xyz Mainnet wallets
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
        if (netLower.includes('test')) {
          setVeilError(
            'Your Veil session returned a Testnet wallet. Switch Veil to Stellar Mainnet and reconnect.'
          );
          return;
        }

        const bal = await fetchMainnetBalances(addr).catch(() => ({
          xlm: 0,
          usdc: 0,
          exists: true,
        }));

        setWallet((prev) => ({
          ...prev,
          provider: 'veil',
          address: formatShortStellarAddress(addr),
          fullAddress: addr,
          xlmBalance: bal.xlm,
          usdcBalance: bal.usdc,
          connected: true,
          isRealSession: true,
          isDeployed: bal.exists,
          connectionMode: 'veil-connect',
          authMethodLabel: 'Veil App (Mainnet)',
        }));

        setNotifications((prev) => [
          {
            id: `notif-${Date.now()}`,
            title: 'Veil Mainnet Wallet Connected',
            detail: `Connected ${formatShortStellarAddress(addr)} via Veil App (${bal.usdc.toFixed(
              2
            )} USDC · ${bal.xlm.toFixed(2)} XLM).`,
            timestamp: 'Just now',
            read: false,
            kind: 'vault',
          },
          ...prev,
        ]);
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
            'No deployed Veil Mainnet passkey wallet found on this device. Click "Sign in with Veil App" to link your existing wallet or verify its C... address.'
        );
        return;
      }

      const addr = result.walletAddress;
      const bal = await fetchMainnetBalances(addr).catch(() => ({
        xlm: 0,
        usdc: 0,
        exists: true,
      }));
      setWallet((prev) => ({
        ...prev,
        provider: 'veil',
        address: formatShortStellarAddress(addr),
        fullAddress: addr,
        xlmBalance: bal.xlm,
        usdcBalance: bal.usdc,
        connected: true,
        isRealSession: true,
        isDeployed: true,
        connectionMode: 'veil-passkey',
        authMethodLabel: 'Veil Passkey (Mainnet)',
      }));

      setNotifications((prev) => [
        {
          id: `notif-${Date.now()}`,
          title: 'Veil Passkey Verified',
          detail: `Signed in via Mainnet passkey (${formatShortStellarAddress(addr)}).`,
          timestamp: 'Just now',
          read: false,
          kind: 'vault',
        },
        ...prev,
      ]);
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

      // Check if this deterministic Mainnet address is already deployed on-chain
      const bal = await fetchMainnetBalances(addr).catch(() => ({
        xlm: 0,
        usdc: 0,
        exists: false,
      }));

      setWallet((prev) => ({
        ...prev,
        provider: 'veil',
        address: formatShortStellarAddress(addr),
        fullAddress: addr,
        connected: true,
        isRealSession: true,
        isDeployed: bal.exists,
        xlmBalance: bal.xlm,
        usdcBalance: bal.usdc,
        connectionMode: 'veil-passkey',
        authMethodLabel: bal.exists
          ? 'Veil Passkey (Mainnet)'
          : 'Mainnet Passkey Created',
      }));

      setNotifications((prev) => [
        {
          id: `notif-${Date.now()}`,
          title: 'Veil Mainnet Passkey Created',
          detail: `Derived deterministic Mainnet wallet ${formatShortStellarAddress(addr)}.`,
          timestamp: 'Just now',
          read: false,
          kind: 'vault',
        },
        ...prev,
      ]);
    } catch (err) {
      setVeilError(formatWebAuthnOrVeilError(err));
    } finally {
      setVeilPending(false);
    }
  };

  const handleVeilConnectAddress = async (rawAddress: string) => {
    setVeilError(null);
    userDisconnectedRef.current = false;
    const trimmed = rawAddress.trim();
    if (!isValidStellarContractOrAccount(trimmed)) {
      setVeilError('Please enter a valid Stellar Mainnet contract (C...) or account (G...) address.');
      return;
    }
    setVeilPending(true);
    try {
      if (trimmed.startsWith('C')) {
        const exists = await verifyMainnetContractExists(trimmed);
        if (!exists) {
          setVeilError(
            'That C... contract was not found on Stellar Mainnet. Confirm your wallet is deployed on Mainnet.'
          );
          return;
        }
        const bal = await fetchMainnetBalances(trimmed);
        setWallet((prev) => ({
          ...prev,
          provider: 'veil',
          address: formatShortStellarAddress(trimmed),
          fullAddress: trimmed,
          xlmBalance: bal.xlm,
          usdcBalance: bal.usdc,
          connected: true,
          isRealSession: true,
          isDeployed: true,
          connectionMode: 'address',
          authMethodLabel: 'Veil Contract (Mainnet)',
        }));
        setNotifications((prev) => [
          {
            id: `notif-${Date.now()}`,
            title: 'Mainnet Contract Verified',
            detail: `Verified ${formatShortStellarAddress(trimmed)} on Stellar Mainnet (${bal.usdc.toFixed(
              2
            )} USDC · ${bal.xlm.toFixed(2)} XLM).`,
            timestamp: 'Just now',
            read: false,
            kind: 'vault',
          },
          ...prev,
        ]);
      } else {
        const bal = await fetchMainnetBalances(trimmed);
        if (!bal.exists) {
          setVeilError('Account not found or unfunded on Stellar Mainnet Horizon.');
          return;
        }
        setWallet((prev) => ({
          ...prev,
          provider: 'sep10',
          address: formatShortStellarAddress(trimmed),
          fullAddress: trimmed,
          xlmBalance: bal.xlm,
          usdcBalance: bal.usdc,
          connected: true,
          isRealSession: true,
          isDeployed: true,
          connectionMode: 'address',
          authMethodLabel: 'Stellar Account (Mainnet)',
        }));
      }
    } catch (err) {
      setVeilError(formatWebAuthnOrVeilError(err));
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
      if (
        (networkPassphrase && networkPassphrase !== Networks.PUBLIC) ||
        (networkName && networkName.toLowerCase().includes('test'))
      ) {
        setVeilError(
          'Freighter is currently set to Testnet. Switch Freighter to Stellar Mainnet (PUBLIC) and reconnect.'
        );
        return;
      }
      const bal = await fetchMainnetBalances(publicKey);
      setWallet((prev) => ({
        ...prev,
        provider: 'sep10',
        address: formatShortStellarAddress(publicKey),
        fullAddress: publicKey,
        xlmBalance: bal.xlm,
        usdcBalance: bal.usdc,
        connected: true,
        isRealSession: true,
        isDeployed: bal.exists,
        connectionMode: 'sep10',
        authMethodLabel: `${wallet.sep10Signer} (Mainnet)`,
      }));
    } catch (err) {
      setVeilError(err instanceof Error ? err.message : String(err));
    } finally {
      setVeilPending(false);
    }
  };

  const handleDisconnectWallet = () => {
    userDisconnectedRef.current = true;
    setVeilError(null);
    clearVeilStoredKeys();
    setWallet((prev) => ({
      ...INITIAL_WALLET_STATE,
      provider: prev.provider,
      sep10Signer: prev.sep10Signer,
    }));
  };

  const applyGoogleHealthSteps = (
    todayStepsVal: number,
    buckets: CadenceDay[],
    userName: string | null,
    userEmail: string | null,
    userPhotoUrl: string | null
  ) => {
    setHealth((prev) => ({
      ...prev,
      connected: true,
      syncing: false,
      lastSyncedLabel: 'Just now',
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

      // Automatically log/refresh today's Google Health session without manual entry
      if (todayStepsVal > 0) {
        const autoSessionId = `sess-ghealth-${latestBucket?.date ?? 'today'}`;
        const distanceKm = latestBucket?.distanceKm ?? Number((todayStepsVal * 0.00076).toFixed(1));
        const cadenceSpm = latestBucket?.cadenceSpm || 114;
        const durationMin = Math.max(10, Math.round(todayStepsVal / Math.max(85, cadenceSpm)));
        const autoSession: ActivitySession = {
          id: autoSessionId,
          dateLabel: latestBucket?.date ?? 'Today',
          timeLabel: 'Auto-synced',
          title: 'Google Health Daily Stride',
          type: cadenceSpm >= 135 ? 'Run' : 'Walk',
          steps: todayStepsVal,
          distanceKm,
          durationMin,
          avgCadenceSpm: cadenceSpm,
          attestationHash: generateProofHash(),
          verified: true,
          timeframeBucket: '7D',
        };
        setSessions((prev) => [
          autoSession,
          ...prev.filter((s) => s.id !== autoSessionId),
        ]);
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

  const handleConnectGoogleHealth = async () => {
    setHealth((prev) => ({ ...prev, syncing: true, error: null }));
    try {
      const { user, accessToken } = await signInGoogleHealth();
      const syncResult = await fetchGoogleHealthSteps(accessToken);

      applyGoogleHealthSteps(
        syncResult.todaySteps,
        syncResult.weeklyCadence,
        user.displayName,
        user.email,
        user.photoURL
      );

      setNotifications((prev) => [
        {
          id: `notif-${Date.now()}`,
          title: 'Google Health Synced',
          detail: `Synced ${syncResult.todaySteps.toLocaleString()} steps today (${syncResult.totalSteps7d.toLocaleString()} steps over 7 days) from ${user.email || 'Google Fit'}.`,
          timestamp: 'Just now',
          read: false,
          kind: 'attestation',
        },
        ...prev,
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setHealth((prev) => ({
        ...prev,
        syncing: false,
        error: msg,
      }));
    }
  };

  const handleSyncGoogleHealthNow = async () => {
    const token = getGoogleHealthAccessToken();
    if (!token) {
      await handleConnectGoogleHealth();
      return;
    }
    setHealth((prev) => ({ ...prev, syncing: true, error: null }));
    try {
      const syncResult = await fetchGoogleHealthSteps(token);
      applyGoogleHealthSteps(
        syncResult.todaySteps,
        syncResult.weeklyCadence,
        health.userName,
        health.userEmail,
        health.userPhotoUrl
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setHealth((prev) => ({ ...prev, syncing: false, error: msg }));
    }
  };

  const handleDisconnectGoogleHealth = async () => {
    await signOutGoogleHealth();
    setHealth((prev) => ({
      ...INITIAL_HEALTH_STATE,
      antiSpoofEnabled: prev.antiSpoofEnabled,
      autoAttestEnabled: prev.autoAttestEnabled,
    }));
  };

  // Automatically keep Google Health steps synced on tab focus & every 3 minutes once linked
  useEffect(() => {
    if (!health.connected) return;
    const runSilentAutoSync = async () => {
      const token = getGoogleHealthAccessToken();
      if (!token) return;
      try {
        const syncResult = await fetchGoogleHealthSteps(token);
        applyGoogleHealthSteps(
          syncResult.todaySteps,
          syncResult.weeklyCadence,
          health.userName,
          health.userEmail,
          health.userPhotoUrl
        );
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
  }, [health.connected, health.userName, health.userEmail, health.userPhotoUrl]);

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

    setWallet((prev) => ({
      ...prev,
      usdcBalance: !isXlm ? Number((prev.usdcBalance + payoutUsd).toFixed(2)) : prev.usdcBalance,
      xlmBalance: isXlm ? Number((prev.xlmBalance + payoutXlm).toFixed(2)) : prev.xlmBalance,
    }));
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
    void signOutGoogleHealth();
    setCreatorWalletAddress(DEFAULT_CREATOR_WALLET);
    setInspectedVaultId(null);
    setCreateChallengeOpen(false);
    setHealth(INITIAL_HEALTH_STATE);
    setDailySteps(8420);
    setDailyStepGoal(10000);
    setVaults(INITIAL_VAULTS);
    setWeeklyCadence(INITIAL_WEEKLY_CADENCE);
    setSessions(INITIAL_SESSIONS);
    setLeaderboard(INITIAL_LEADERBOARD);
    setNotifications(INITIAL_NOTIFICATIONS);
    setActiveView('dashboard');
    setWalletModalOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <Header
        activeView={activeView}
        onNavigate={(view) => {
          setActiveView(view);
          setWalletModalOpen(false);
        }}
        onSyncOrLinkHealth={() => {
          if (health.connected) {
            void handleSyncGoogleHealthNow();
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

      <main className="w-full pt-20 bg-surface flex-1">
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
            onSyncHealthNow={handleSyncGoogleHealthNow}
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
            onSyncHealthNow={handleSyncGoogleHealthNow}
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
        onConnectGoogleHealth={handleConnectGoogleHealth}
        onSyncGoogleHealthNow={handleSyncGoogleHealthNow}
        onDisconnectGoogleHealth={handleDisconnectGoogleHealth}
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

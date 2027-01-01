export type NavView =
  | 'dashboard'
  | 'milestone-vaults'
  | 'leaderboard'
  | 'activity-insights'
  | 'profile-settings';

export type FunnelRoute = '/' | '/sync' | '/stake' | '/app';

export type StellarNetwork = 'Stellar Mainnet' | 'Stellar Testnet';

export type SignerType = 'veil-app' | 'passkey' | 'extension' | 'address';

export type WalletProviderId = 'veil' | 'sep10';

export type Sep10SignerName = 'Freighter SEP-10' | 'Albedo Web Signer' | 'Ledger Hardware';

export type WalletConnectionMode = 'veil-connect' | 'veil-passkey' | 'address' | 'sep10';

export interface WalletState {
  provider: WalletProviderId;
  sep10Signer: Sep10SignerName;
  signerType: SignerType;
  address: string;
  fullAddress: string;
  xlmBalance: number;
  usdcBalance: number;
  network: StellarNetwork;
  connected: boolean;
  isRealSession: boolean;
  isDeployed: boolean;
  authMethodLabel: string;
  connectionMode?: WalletConnectionMode;
}

export interface SessionNonceBinding {
  nonce: string;
  walletAddress: string;
  signerType: SignerType;
  network: StellarNetwork;
  expiresAt: number;
  handoffUrl: string;
  androidDeepLink: string;
}

export interface SignedStepAttestation {
  steps: number;
  target: number;
  dayIndex: number;
  deadline: number;
  nonce: string;
  source: 'fitbit_oauth' | 'android_health_connect' | 'google_fit_oauth';
  lastSyncedAt: number;
  signature: string;
  signerPublicKey: string;
  deduplicatedDays: Array<{
    dayIndex: number;
    date: string;
    steps: number;
    cadenceSpm: number;
  }>;
  antiCheatPassed: boolean;
  checks: string[];
}

export interface PreflightSimulationResult {
  ok: boolean;
  network: StellarNetwork;
  stakeAsset: StakeAsset;
  depositAmount: number;
  depositUsdcEquiv: number;
  estimatedFeeStroops: number;
  estimatedFeeXlm: number;
  trustlineStatus: 'active' | 'missing' | 'not_required' | 'unknown';
  balanceSufficient: boolean;
  availableBalance: number;
  warnings: string[];
  error: string | null;
  rpcEndpoint: string;
  simulatedLedger: number | null;
  simulationMode: 'contract' | 'sac_preflight';
  unsignedXdr?: string;
  explorerBase: string;
}

export interface TxReconciliationState {
  phase: 'idle' | 'signing' | 'submitting' | 'confirming' | 'confirmed' | 'timeout' | 'failed';
  txHash?: string;
  explorerUrl?: string;
  ledger?: number | null;
  error?: string;
  vaultId?: string;
  isEscrowReceipt?: boolean;
}

export interface HealthSyncState {
  connected: boolean;
  syncing: boolean;
  lastSyncedLabel: string;
  antiSpoofEnabled: boolean;
  autoAttestEnabled: boolean;
  userName: string | null;
  userEmail: string | null;
  userPhotoUrl: string | null;
  error: string | null;
  syncedDaysCount: number;
  needsTokenRefresh?: boolean;
  configured?: boolean;
  redirectUri?: string;
  activeSource?: 'google_fit' | 'fitbit' | 'export' | null;
}

export type VaultStatus = 'active' | 'available' | 'grace_sync' | 'completed';

export type StakeAsset = 'USDC' | 'XLM';

export type DayCheckStatus = 'completed' | 'missed' | 'pending';

export interface ChallengeParticipant {
  id: string;
  name: string;
  avatarUrl: string;
  stellarAddress: string;
  relationship: 'You' | 'Friend' | 'Acquaintance' | 'New Match';
  dailyHistory: DayCheckStatus[];
  todaySteps: number;
  stakeAsset?: StakeAsset;
  txHash?: string;
  isCurrentUser?: boolean;
}

export interface MilestoneVault {
  id: string;
  title: string;
  subtitle: string;
  status: VaultStatus;
  stakeAsset: StakeAsset;
  durationDays: number;
  currentDay: number;
  dailyStepTarget: number;
  depositUsdc: number;
  targetSteps: number;
  currentSteps: number;
  stakedUsdc: number;
  minStakeUsdc: number;
  maxStakeUsdc: number;
  poolTotalUsdc: number;
  participants: number;
  estimatedYieldPct: number;
  earnedUsdc: number;
  daysRemaining: number;
  graceHoursRemaining?: number;
  minCadenceSpm: number;
  contractAddress: string;
  escrowAddress?: string;
  creatorAddress?: string;
  network?: StellarNetwork;
  txHash?: string;
  createdAt?: number;
  visibility: 'friends' | 'public';
  inviteCode: string;
  creatorFeePct: number;
  winnerPoolPct: number;
  roster: ChallengeParticipant[];
  yieldClaimed?: boolean;
}

export type ActivityType = 'Walk' | 'Run' | 'Trail';

export interface ActivitySession {
  id: string;
  dateLabel: string;
  timeLabel: string;
  title: string;
  type: ActivityType;
  steps: number;
  distanceKm: number;
  durationMin: number;
  avgCadenceSpm: number;
  attestationHash: string;
  verified: boolean;
  timeframeBucket: '7D' | '30D' | 'Season';
}

export interface CadenceDay {
  day: string;
  date: string;
  steps: number;
  cadenceSpm: number;
  distanceKm: number;
  attested: boolean;
}

export interface LeaderboardEntry {
  rank: number;
  id: string;
  name: string;
  avatarUrl: string;
  stellarAddress: string;
  pool: 'Botanical March 100K' | 'Global Cadence League' | 'Verified Mainnet Pool';
  weeklySteps: number;
  avgCadenceSpm: number;
  cadenceConsistencyPct: number;
  streakDays: number;
  earnedUsdc: number;
  isCurrentUser?: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  timestamp: string;
  read: boolean;
  kind: 'attestation' | 'vault' | 'yield';
}

export type LegalTopic = 'privacy' | 'terms' | 'support';

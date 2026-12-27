import type {
  PreflightSimulationResult,
  SessionNonceBinding,
  SignedStepAttestation,
  SignerType,
  StakeAsset,
  StellarNetwork,
} from '../types/stepvault';

export async function requestSessionNonce(payload: {
  walletAddress: string;
  signerType: SignerType;
  network: StellarNetwork;
}): Promise<SessionNonceBinding> {
  const res = await fetch('/api/session/nonce', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to bind session nonce.');
  }
  return data as SessionNonceBinding;
}

export async function pollSessionHandoffStatus(
  nonce: string,
  walletAddress: string
): Promise<{
  nonce: string;
  handoffStatus: 'waiting' | 'received';
  handoffData: {
    todaySteps: number;
    dailyBuckets: Array<{ dayIndex: number; date: string; steps: number; cadenceSpm: number }>;
    source: 'google_fit_oauth' | 'android_health_connect';
    receivedAt: number;
    deviceLabel?: string;
  } | null;
}> {
  const res = await fetch(
    `/api/session/${encodeURIComponent(nonce)}/status?walletAddress=${encodeURIComponent(
      walletAddress
    )}`
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Unable to poll session handoff status.');
  }
  return data;
}

export async function submitMobileHandoffSteps(payload: {
  nonce: string;
  walletAddress: string;
  todaySteps: number;
  dailyBuckets: Array<{ dayIndex: number; date: string; steps: number; cadenceSpm: number }>;
  source: 'google_fit_oauth' | 'android_health_connect';
  deviceLabel?: string;
}): Promise<{ ok: boolean; receivedAt: number; todaySteps: number }> {
  const res = await fetch('/api/health/handoff-complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to send mobile step sync.');
  }
  return data;
}

export async function signStepAttestation(payload: {
  nonce: string;
  walletAddress: string;
  network: StellarNetwork;
  vaultId: string;
  dailyStepTarget: number;
  source: 'google_fit_oauth' | 'android_health_connect';
  dailyBuckets: Array<{ dayIndex?: number; date?: string; day?: string; steps: number; cadenceSpm: number }>;
  todaySteps: number;
  googleAccessToken?: string | null;
}): Promise<SignedStepAttestation> {
  const res = await fetch('/api/attestation/sign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to sign step attestation.');
  }
  return data as SignedStepAttestation;
}

export async function runSorobanPreflight(payload: {
  walletAddress: string;
  network: StellarNetwork;
  contractAddress: string;
  vaultId: string;
  stakeAsset: StakeAsset;
  amountUsdc: number;
  xlmPriceUsd: number;
}): Promise<PreflightSimulationResult> {
  const res = await fetch('/api/soroban/preflight', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Preflight simulation failed.');
  }
  return data as PreflightSimulationResult;
}

export async function submitSignedSorobanTx(payload: {
  signedXdr: string;
  network: StellarNetwork;
}): Promise<{ status: string; txHash: string; explorerUrl: string }> {
  const res = await fetch('/api/soroban/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to broadcast Soroban transaction.');
  }
  return data;
}

export async function pollSorobanTxStatus(
  hash: string,
  network: StellarNetwork
): Promise<{ status: string; ledger: number | null; explorerUrl: string }> {
  const res = await fetch(
    `/api/soroban/tx-status?hash=${encodeURIComponent(hash)}&network=${encodeURIComponent(network)}`
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to check transaction finality.');
  }
  return data;
}

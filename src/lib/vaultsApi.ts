import type { MilestoneVault, StakeAsset, StellarNetwork } from '../types/stepvault';

const LOCAL_VAULTS_KEY = 'stepvault_live_games_v1';

async function readJsonSafe<T>(res: Response): Promise<T & { error?: string }> {
  const raw = await res.text();
  if (!raw.trim()) return {} as T & { error?: string };
  return JSON.parse(raw) as T & { error?: string };
}

function readLocalVaults(): MilestoneVault[] {
  try {
    const raw = localStorage.getItem(LOCAL_VAULTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MilestoneVault[]) : [];
  } catch {
    return [];
  }
}

function writeLocalVaults(vaults: MilestoneVault[]): void {
  try {
    localStorage.setItem(LOCAL_VAULTS_KEY, JSON.stringify(vaults));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchLiveVaults(): Promise<MilestoneVault[]> {
  try {
    const res = await fetch('/api/vaults');
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await readJsonSafe<{ vaults?: MilestoneVault[] }>(res);
      if (Array.isArray(data.vaults)) {
        writeLocalVaults(data.vaults);
        return data.vaults;
      }
    }
  } catch {
    // Fall back to locally cached live vaults if server is unreachable
  }
  return readLocalVaults();
}

export async function lookupVaultByInvite(code: string): Promise<MilestoneVault | null> {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return null;
  try {
    const res = await fetch(`/api/vaults?invite=${encodeURIComponent(normalized)}`);
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await readJsonSafe<{ vaults?: MilestoneVault[]; matched?: MilestoneVault | null }>(
        res
      );
      if (data.matched) return data.matched;
      if (Array.isArray(data.vaults)) {
        return (
          data.vaults.find((v) => v.inviteCode.toUpperCase() === normalized) ?? null
        );
      }
    }
  } catch {
    // Fall back to local cache
  }
  return readLocalVaults().find((v) => v.inviteCode.toUpperCase() === normalized) ?? null;
}

export async function createLiveVault(payload: {
  title: string;
  depositUsdc: number;
  stakeAsset: StakeAsset;
  durationDays: number;
  dailyStepTarget: number;
  visibility: 'friends' | 'public';
  creatorWalletAddress: string;
  creatorName: string;
  creatorAvatarUrl: string;
  network: StellarNetwork;
  escrowAddress: string;
  txHash?: string;
  todaySteps: number;
  xlmPriceUsd: number;
}): Promise<MilestoneVault> {
  const res = await fetch('/api/vaults', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = await readJsonSafe<{ vault?: MilestoneVault }>(res);
    if (!res.ok || !data.vault) {
      throw new Error(data.error || 'Failed to create challenge on server.');
    }
    const existing = readLocalVaults().filter((v) => v.id !== data.vault!.id);
    writeLocalVaults([data.vault, ...existing]);
    return data.vault;
  }

  // Static fallback (e.g. static Vercel preview without Express API)
  if (res.status === 404) {
    const inviteCode = `STEP-${payload.durationDays}D-${Math.random()
      .toString(36)
      .substring(2, 6)
      .toUpperCase()}`;
    const dailySliceUsd = payload.depositUsdc / Math.max(1, payload.durationDays);
    const shortAddr = `${payload.creatorWalletAddress.slice(0, 4)}...${payload.creatorWalletAddress.slice(-4)}`;
    const vault: MilestoneVault = {
      id: `vault-${Date.now()}`,
      title: payload.title,
      subtitle: `${
        payload.stakeAsset === 'XLM'
          ? `${(payload.depositUsdc / Math.max(0.01, payload.xlmPriceUsd)).toFixed(2)} XLM (~$${payload.depositUsdc.toFixed(2)})`
          : `$${payload.depositUsdc.toFixed(2)} USDC ($${dailySliceUsd.toFixed(2)}/day)`
      } across ${payload.durationDays} days at ${payload.dailyStepTarget.toLocaleString()} steps/day.`,
      status: 'active',
      stakeAsset: payload.stakeAsset,
      durationDays: payload.durationDays,
      currentDay: 1,
      dailyStepTarget: payload.dailyStepTarget,
      depositUsdc: payload.depositUsdc,
      targetSteps: payload.durationDays * payload.dailyStepTarget,
      currentSteps: Math.min(payload.durationDays * payload.dailyStepTarget, payload.todaySteps),
      stakedUsdc: payload.depositUsdc,
      minStakeUsdc: payload.depositUsdc,
      maxStakeUsdc: payload.depositUsdc,
      poolTotalUsdc: payload.depositUsdc,
      participants: 1,
      estimatedYieldPct: 18,
      earnedUsdc: 0,
      daysRemaining: payload.durationDays,
      minCadenceSpm: 85,
      contractAddress: payload.escrowAddress,
      escrowAddress: payload.escrowAddress,
      creatorAddress: payload.creatorWalletAddress,
      network: payload.network,
      txHash: payload.txHash,
      createdAt: Date.now(),
      visibility: payload.visibility,
      inviteCode,
      creatorFeePct: 10,
      winnerPoolPct: 90,
      roster: [
        {
          id: `p-${payload.creatorWalletAddress.slice(0, 8)}`,
          name: payload.creatorName,
          avatarUrl: payload.creatorAvatarUrl,
          stellarAddress: shortAddr,
          relationship: 'You',
          dailyHistory: Array(payload.durationDays)
            .fill('pending')
            .map((_, idx) =>
              idx === 0 && payload.todaySteps >= payload.dailyStepTarget ? 'completed' : 'pending'
            ),
          todaySteps: payload.todaySteps,
          stakeAsset: payload.stakeAsset,
          txHash: payload.txHash,
          isCurrentUser: true,
        },
      ],
    };
    writeLocalVaults([vault, ...readLocalVaults()]);
    return vault;
  }

  throw new Error('Unable to create challenge.');
}

export async function joinLiveVault(payload: {
  vaultId?: string;
  inviteCode?: string;
  walletAddress: string;
  displayName: string;
  avatarUrl: string;
  stakeAsset: StakeAsset;
  txHash?: string;
  todaySteps: number;
}): Promise<MilestoneVault> {
  const res = await fetch('/api/vaults/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = await readJsonSafe<{ vault?: MilestoneVault }>(res);
    if (!res.ok || !data.vault) {
      throw new Error(data.error || 'Failed to join challenge.');
    }
    const updated = readLocalVaults().map((v) => (v.id === data.vault!.id ? data.vault! : v));
    if (!updated.some((v) => v.id === data.vault!.id)) {
      updated.unshift(data.vault);
    }
    writeLocalVaults(updated);
    return data.vault;
  }

  // Static fallback (e.g. static Vercel preview without Express API)
  if (res.status === 404) {
    const local = readLocalVaults();
    const targetCode = payload.inviteCode?.trim().toUpperCase();
    const idx = local.findIndex(
      (v) =>
        (payload.vaultId && v.id === payload.vaultId) ||
        (targetCode && v.inviteCode.toUpperCase() === targetCode)
    );
    if (idx === -1) {
      throw new Error('Challenge not found for that invite code.');
    }
    const target = local[idx];
    const shortAddr = `${payload.walletAddress.slice(0, 4)}...${payload.walletAddress.slice(-4)}`;
    const alreadyIn = target.roster.some(
      (p) =>
        p.isCurrentUser ||
        p.stellarAddress === shortAddr ||
        p.stellarAddress === payload.walletAddress
    );
    if (alreadyIn) {
      throw new Error('Your wallet has already joined this walking game.');
    }
    const updatedVault: MilestoneVault = {
      ...target,
      participants: target.participants + 1,
      poolTotalUsdc: Number((target.poolTotalUsdc + target.depositUsdc).toFixed(2)),
      stakedUsdc: Number((target.stakedUsdc + target.depositUsdc).toFixed(2)),
      roster: [
        ...target.roster,
        {
          id: `p-${Date.now()}-${payload.walletAddress.slice(0, 6)}`,
          name: payload.displayName || shortAddr,
          avatarUrl: payload.avatarUrl,
          stellarAddress: shortAddr,
          relationship: 'Friend',
          dailyHistory: Array(target.durationDays)
            .fill('pending')
            .map((_, dayIdx) =>
              dayIdx === 0 && payload.todaySteps >= target.dailyStepTarget ? 'completed' : 'pending'
            ),
          todaySteps: payload.todaySteps,
          stakeAsset: payload.stakeAsset,
          txHash: payload.txHash,
          isCurrentUser: true,
        },
      ],
    };
    const next = [...local];
    next[idx] = updatedVault;
    writeLocalVaults(next);
    return updatedVault;
  }

  throw new Error('Server unavailable to join challenge.');
}

export async function syncParticipantStepsOnServer(payload: {
  walletAddress: string;
  todaySteps: number;
}): Promise<MilestoneVault[]> {
  try {
    const res = await fetch('/api/vaults/sync-steps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await readJsonSafe<{ vaults?: MilestoneVault[] }>(res);
      if (Array.isArray(data.vaults)) {
        writeLocalVaults(data.vaults);
        return data.vaults;
      }
    }
  } catch {
    // Non-fatal if background sync fails
  }
  return readLocalVaults();
}

export async function finalizeVaultGraceOnServer(vaultId: string): Promise<MilestoneVault | null> {
  try {
    const res = await fetch(`/api/vaults/${encodeURIComponent(vaultId)}/finalize-grace`, {
      method: 'POST',
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await readJsonSafe<{ vault?: MilestoneVault }>(res);
      return data.vault ?? null;
    }
  } catch {
    // Fallback
  }
  return null;
}

export async function claimVaultYieldOnServer(vaultId: string): Promise<MilestoneVault | null> {
  try {
    const res = await fetch(`/api/vaults/${encodeURIComponent(vaultId)}/claim`, {
      method: 'POST',
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await readJsonSafe<{ vault?: MilestoneVault }>(res);
      return data.vault ?? null;
    }
  } catch {
    // Fallback
  }
  return null;
}

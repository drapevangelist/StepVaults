import { ChallengeParticipant, MilestoneVault } from '../types/stepvault';

export const CREATOR_FEE_RATE = 0.1; // 10% of every missed-day forfeit goes to creator wallet
export const WINNER_POOL_RATE = 0.9; // 90% of every missed-day forfeit is shared among winners

export interface ParticipantSettlement {
  participant: ChallengeParticipant;
  daysCompleted: number;
  daysMissed: number;
  daysPending: number;
  isPerfectWinner: boolean;
  returnedPrincipalUsdc: number;
  forfeitedUsdc: number;
  winnerBonusUsdc: number;
  totalPayoutUsdc: number;
  netGainUsdc: number;
}

export interface VaultSettlementSummary {
  depositPerPlayerUsdc: number;
  durationDays: number;
  dailySliceUsdc: number;
  totalDepositsUsdc: number;
  totalMissedDays: number;
  totalLostFundsUsdc: number;
  creatorFeeUsdc: number;
  winnersBonusPoolUsdc: number;
  winnerCount: number;
  bonusPerWinnerUsdc: number;
  winnerTotalPayoutUsdc: number;
  participantBreakdowns: ParticipantSettlement[];
  currentUserBreakdown: ParticipantSettlement | null;
}

function roundCents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateVaultSettlement(vault: MilestoneVault): VaultSettlementSummary {
  const durationDays = Math.max(1, vault.durationDays);
  const depositPerPlayerUsdc = vault.stakedUsdc > 0 ? vault.stakedUsdc : vault.depositUsdc;
  const dailySliceUsdc = roundCents(depositPerPlayerUsdc / durationDays);

  let totalMissedDays = 0;
  let winnerCount = 0;

  const baseStats = vault.roster.map((participant) => {
    const daysCompleted = participant.dailyHistory.filter((d) => d === 'completed').length;
    const daysMissed = participant.dailyHistory.filter((d) => d === 'missed').length;
    const daysPending = participant.dailyHistory.filter((d) => d === 'pending').length;
    const isPerfectWinner = daysMissed === 0 && daysCompleted === durationDays;

    if (daysMissed === 0) {
      // Eligible/projected winner while challenge is active if they have 0 missed days
      // For active challenges, projected winners are those with 0 missed days so far
    }

    totalMissedDays += daysMissed;
    return {
      participant,
      daysCompleted,
      daysMissed,
      daysPending,
      isPerfectWinner,
    };
  });

  // For active/live preview: anyone with 0 missed days is currently in line to win the bonus pool.
  // Once all days finish (daysPending === 0), only players who completed all durationDays win.
  const projectedWinners = baseStats.filter((p) =>
    p.daysPending > 0 ? p.daysMissed === 0 : p.isPerfectWinner
  );
  winnerCount = projectedWinners.length;

  const totalLostFundsUsdc = roundCents(totalMissedDays * dailySliceUsdc);
  const creatorFeeUsdc = roundCents(totalLostFundsUsdc * CREATOR_FEE_RATE);
  const winnersBonusPoolUsdc = roundCents(totalLostFundsUsdc - creatorFeeUsdc);
  const bonusPerWinnerUsdc =
    winnerCount > 0 ? roundCents(winnersBonusPoolUsdc / winnerCount) : 0;

  const participantBreakdowns: ParticipantSettlement[] = baseStats.map((item) => {
    const forfeitedUsdc = roundCents(item.daysMissed * dailySliceUsdc);
    const returnedPrincipalUsdc = roundCents(
      Math.max(0, depositPerPlayerUsdc - forfeitedUsdc)
    );
    const qualifiesForBonus =
      item.daysPending > 0 ? item.daysMissed === 0 : item.isPerfectWinner;
    const winnerBonusUsdc = qualifiesForBonus ? bonusPerWinnerUsdc : 0;
    const totalPayoutUsdc = roundCents(returnedPrincipalUsdc + winnerBonusUsdc);
    const netGainUsdc = roundCents(totalPayoutUsdc - depositPerPlayerUsdc);

    return {
      participant: item.participant,
      daysCompleted: item.daysCompleted,
      daysMissed: item.daysMissed,
      daysPending: item.daysPending,
      isPerfectWinner: qualifiesForBonus,
      returnedPrincipalUsdc,
      forfeitedUsdc,
      winnerBonusUsdc,
      totalPayoutUsdc,
      netGainUsdc,
    };
  });

  const currentUserBreakdown =
    participantBreakdowns.find((b) => b.participant.isCurrentUser) ?? null;

  return {
    depositPerPlayerUsdc,
    durationDays,
    dailySliceUsdc,
    totalDepositsUsdc: roundCents(depositPerPlayerUsdc * vault.roster.length),
    totalMissedDays,
    totalLostFundsUsdc,
    creatorFeeUsdc,
    winnersBonusPoolUsdc,
    winnerCount,
    bonusPerWinnerUsdc,
    winnerTotalPayoutUsdc: roundCents(depositPerPlayerUsdc + bonusPerWinnerUsdc),
    participantBreakdowns,
    currentUserBreakdown,
  };
}

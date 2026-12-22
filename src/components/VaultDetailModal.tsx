import React, { useEffect, useState } from 'react';
import { DayCheckStatus, MilestoneVault, StakeAsset } from '../types/stepvault';
import { calculateVaultSettlement } from '../lib/vaultSettlement';
import { formatShortStellarAddress } from '../lib/veilWallet';
import { usdcToXlm } from '../lib/stellarPricing';
import { SafeVaultGraphic } from './SafeVaultGraphic';

interface VaultDetailModalProps {
  vault: MilestoneVault | null;
  xlmPriceUsd: number;
  creatorWalletAddress: string;
  onClose: () => void;
  onToggleParticipantDay: (
    vaultId: string,
    participantId: string,
    dayIndex: number,
    nextStatus: DayCheckStatus
  ) => void;
  onAddFriendToVault: (
    vaultId: string,
    name: string,
    relationship: 'Friend' | 'Acquaintance' | 'New Match'
  ) => void;
  onJoinOrStake: (vault: MilestoneVault, asset: StakeAsset) => void;
  onClaimYield: (vaultId: string) => void;
  onFinalizeGraceWindow?: (vaultId: string) => void;
}

export const VaultDetailModal: React.FC<VaultDetailModalProps> = ({
  vault,
  xlmPriceUsd,
  creatorWalletAddress,
  onClose,
  onToggleParticipantDay,
  onAddFriendToVault,
  onJoinOrStake,
  onClaimYield,
  onFinalizeGraceWindow,
}) => {
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [friendName, setFriendName] = useState('');
  const [friendRelation, setFriendRelation] = useState<'Friend' | 'Acquaintance' | 'New Match'>(
    'Friend'
  );
  const [selectedParticipantId, setSelectedParticipantId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedParticipantId(null);
  }, [vault?.id]);

  if (!vault) return null;

  const settlement = calculateVaultSettlement(vault);
  const previewBreakdown =
    settlement.participantBreakdowns.find((b) => b.participant.id === selectedParticipantId) ??
    settlement.participantBreakdowns.find((b) => b.participant.isCurrentUser) ??
    settlement.participantBreakdowns[0] ??
    null;
  const previewParticipant = previewBreakdown?.participant ?? null;
  const inviteLink = `${window.location.origin}/?invite=${vault.inviteCode}`;

  const handleCopyInvite = () => {
    navigator.clipboard?.writeText(inviteLink).catch(() => {});
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 1800);
  };

  const handleInviteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendName.trim()) return;
    onAddFriendToVault(vault.id, friendName.trim(), friendRelation);
    setFriendName('');
  };

  const cycleStatus = (current: DayCheckStatus): DayCheckStatus => {
    if (current === 'completed') return 'missed';
    if (current === 'missed') return 'pending';
    return 'completed';
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-on-surface/25 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-detail-title"
    >
      <div className="w-full max-w-[880px] bg-surface-container-lowest rounded-[2rem] shadow-xl overflow-hidden flex flex-col my-auto">
        {/* Header */}
        <div className="px-6 sm:px-8 pt-7 pb-5 flex items-start justify-between gap-4 border-b border-outline-variant/25">
          <div>
            <div className="text-[12px] font-semibold text-primary flex items-center gap-1.5 flex-wrap">
              <span>{vault.visibility === 'friends' ? 'Friends & Invite' : 'Open Community'}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {vault.stakeAsset === 'XLM'
                  ? `${usdcToXlm(settlement.depositPerPlayerUsdc, xlmPriceUsd).toFixed(2)} XLM (~$${settlement.depositPerPlayerUsdc.toFixed(2)}) ÷ ${settlement.durationDays} Days = ${usdcToXlm(settlement.dailySliceUsdc, xlmPriceUsd).toFixed(2)} XLM / day`
                  : `$${settlement.depositPerPlayerUsdc.toFixed(2)} Deposit ÷ ${settlement.durationDays} Days = $${settlement.dailySliceUsdc.toFixed(2)} / day`}
              </span>
            </div>
            <h2
              id="vault-detail-title"
              className="font-display text-[22px] sm:text-[24px] font-bold text-on-surface mt-1"
            >
              {vault.title}
            </h2>
            <p className="text-[13px] text-on-surface-variant mt-0.5">{vault.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close challenge details"
            className="w-9 h-9 rounded-full bg-surface-container-low hover:bg-surface-container flex items-center justify-center text-on-surface-variant shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Economics Strip: Daily Slice + 90% Winners + 10% Creator */}
        <div className="px-6 sm:px-8 py-5 bg-surface-container-low grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
          <div className="bg-surface-container-lowest rounded-2xl p-4">
            <div className="text-[11px] font-bold text-on-surface-variant">Daily Stake Slice</div>
            <div className="font-display text-[20px] font-bold text-on-surface mt-0.5">
              {vault.stakeAsset === 'XLM'
                ? `${usdcToXlm(settlement.dailySliceUsdc, xlmPriceUsd).toFixed(2)} XLM`
                : `$${settlement.dailySliceUsdc.toFixed(2)}`}
            </div>
            <div className="text-[12px] text-on-surface-variant">
              ${settlement.dailySliceUsdc.toFixed(2)} USD · {vault.dailyStepTarget.toLocaleString()}{' '}
              steps/day
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-2xl p-4">
            <div className="text-[11px] font-bold text-on-surface-variant">Forfeited Pool</div>
            <div className="font-display text-[20px] font-bold text-on-surface mt-0.5">
              {vault.stakeAsset === 'XLM'
                ? `${usdcToXlm(settlement.totalLostFundsUsdc, xlmPriceUsd).toFixed(2)} XLM`
                : `$${settlement.totalLostFundsUsdc.toFixed(2)}`}
            </div>
            <div className="text-[12px] text-on-surface-variant">
              {settlement.totalMissedDays} missed{' '}
              {settlement.totalMissedDays === 1 ? 'day' : 'days'} ($
              {settlement.totalLostFundsUsdc.toFixed(2)})
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-2xl p-4">
            <div className="text-[11px] font-bold text-primary">Winners Pool (90%)</div>
            <div className="font-display text-[20px] font-bold text-primary mt-0.5">
              +
              {vault.stakeAsset === 'XLM'
                ? `${usdcToXlm(settlement.winnersBonusPoolUsdc, xlmPriceUsd).toFixed(2)} XLM`
                : `$${settlement.winnersBonusPoolUsdc.toFixed(2)}`}
            </div>
            <div className="text-[12px] text-on-surface-variant">
              +${settlement.bonusPerWinnerUsdc.toFixed(2)} each ({settlement.winnerCount}{' '}
              {settlement.winnerCount === 1 ? 'finisher' : 'finishers'})
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-2xl p-4">
            <div className="text-[11px] font-bold text-secondary">Creator Dev Fee (10%)</div>
            <div className="font-display text-[20px] font-bold text-secondary mt-0.5">
              {vault.stakeAsset === 'XLM'
                ? `${usdcToXlm(settlement.creatorFeeUsdc, xlmPriceUsd).toFixed(2)} XLM`
                : `$${settlement.creatorFeeUsdc.toFixed(2)}`}
            </div>
            <div className="text-[12px] font-mono-num text-on-surface-variant truncate">
              To {formatShortStellarAddress(creatorWalletAddress)}
            </div>
          </div>
        </div>

        {/* 24-Hour Final Google Health Sync Grace Window Banner */}
        <div
          className={`px-6 sm:px-8 py-3 flex items-center justify-between gap-3 text-[12px] ${
            vault.status === 'grace_sync'
              ? 'bg-tertiary-fixed/60 text-on-tertiary-fixed'
              : 'bg-primary-fixed/25 text-on-primary-fixed-variant'
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[17px] shrink-0">schedule</span>
            <span>
              {vault.status === 'grace_sync'
                ? `24-Hour Post-Game Sync Window (${vault.graceHoursRemaining ?? 24}h left): Waiting for all players' final Google Health steps to sync before finalizing payouts.`
                : '24-Hour Final Sync Buffer: Every challenge includes an extra 24 hours after the last day ends so everyone’s final Google Health steps sync completely before payment.'}
            </span>
          </div>
        </div>

        {/* Interactive Hero 2D Bank Safe Showcase + Roster Breakdown */}
        <div className="px-6 sm:px-8 py-6 flex flex-col gap-6 max-h-[450px] overflow-y-auto">
          {/* Hero 2D Bank Safe Panel */}
          <div className="bg-surface-container-low rounded-[1.5rem] p-5 sm:p-6 flex flex-col md:flex-row items-center gap-6">
            <SafeVaultGraphic
              vault={vault}
              participant={previewParticipant}
              size="hero"
              interactive={Boolean(previewParticipant)}
              onDayClick={(dayIdx, nextStatus) => {
                if (!previewParticipant) return;
                onToggleParticipantDay(vault.id, previewParticipant.id, dayIdx, nextStatus);
              }}
              className="shrink-0"
            />

            <div className="flex-1 min-w-0 flex flex-col gap-3 w-full">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
                    2D Vault Lock Progression
                  </span>
                  <h3 className="font-display text-[18px] font-semibold text-on-surface mt-0.5">
                    {previewParticipant
                      ? `${previewParticipant.name}’s Bank Safe`
                      : `${vault.title} Safe`}
                  </h3>
                </div>
                {previewBreakdown && (
                  <div className="text-right tabular-nums">
                    <div className="text-[14px] font-bold text-on-surface">
                      {vault.stakeAsset === 'XLM'
                        ? `${usdcToXlm(previewBreakdown.totalPayoutUsdc, xlmPriceUsd).toFixed(2)} XLM`
                        : `$${previewBreakdown.totalPayoutUsdc.toFixed(2)} USDC`}
                    </div>
                    <div className="text-[11px] text-on-surface-variant">
                      {previewBreakdown.daysMissed === 0
                        ? `+$${previewBreakdown.winnerBonusUsdc.toFixed(2)} projected bonus`
                        : `$${previewBreakdown.forfeitedUsdc.toFixed(2)} forfeited`}
                    </div>
                  </div>
                )}
              </div>

              <p className="text-[13px] leading-[19px] text-on-surface-variant">
                Every day you hit{' '}
                <strong className="text-on-surface">
                  {vault.dailyStepTarget.toLocaleString()} steps
                </strong>
                , one bolt and tumbler ring snaps into{' '}
                <strong className="text-on-surface">brushed silver</strong>. Finish all{' '}
                {settlement.durationDays} days with zero misses to turn the entire bank safe{' '}
                <strong className="text-amber-700">shining gold</strong>.
              </p>

              {/* Player Safe Switcher */}
              {vault.roster.length > 0 && (
                <div className="flex flex-col gap-1.5 pt-1">
                  <span className="text-[11px] font-bold text-on-surface-variant">
                    Inspect Player Vault
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {settlement.participantBreakdowns.map((b) => {
                      const isSelected = previewParticipant?.id === b.participant.id;
                      const isGold =
                        b.daysMissed === 0 && b.daysCompleted >= settlement.durationDays;
                      return (
                        <button
                          key={b.participant.id}
                          type="button"
                          onClick={() => setSelectedParticipantId(b.participant.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold transition-colors ${
                            isSelected
                              ? 'bg-primary text-on-primary shadow-xs'
                              : 'bg-surface-container-lowest text-on-surface hover:bg-surface-container'
                          }`}
                        >
                          <img
                            src={b.participant.avatarUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-4 h-4 rounded-full object-cover"
                          />
                          <span>{b.participant.isCurrentUser ? 'You' : b.participant.name.split(' ')[0]}</span>
                          <span className="font-mono-num text-[10px] opacity-85">
                            {isGold ? '★' : `${b.daysCompleted}/${settlement.durationDays}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-[16px] font-semibold text-on-surface">
                Players &amp; Daily Accountability ({vault.roster.length})
              </h3>
              <p className="text-[12px] text-on-surface-variant">
                Click any player or day pill below to inspect their 2D safe and watch the 90% /
                10% payout recalculate live.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyInvite}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-primary-fixed/60 hover:bg-primary-fixed text-on-primary-fixed text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 w-fit"
            >
              <span className="material-symbols-outlined text-[15px]">share</span>
              <span>
                {copiedInvite ? 'Invite Link Copied' : `Invite Code: ${vault.inviteCode}`}
              </span>
            </button>
          </div>

          <div className="divide-y divide-outline-variant/25">
            {settlement.participantBreakdowns.map((item) => {
              const isInspecting = previewParticipant?.id === item.participant.id;
              return (
                <div
                  key={item.participant.id}
                  onClick={() => setSelectedParticipantId(item.participant.id)}
                  className={`py-3 px-2 -mx-2 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-3 cursor-pointer transition-colors ${
                    isInspecting ? 'bg-surface-container-low/80' : 'hover:bg-surface-container-low/40'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={item.participant.avatarUrl}
                      alt={item.participant.name}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-on-surface truncate">
                        {item.participant.name}
                        <span className="ml-2 text-[12px] font-normal text-on-surface-variant">
                          · {item.participant.relationship}
                        </span>
                      </div>
                      <div className="text-[12px] text-on-surface-variant tabular-nums">
                        {item.daysCompleted}/{settlement.durationDays} silver ·{' '}
                        {item.daysMissed} missed
                      </div>
                    </div>
                  </div>

                  {/* Day Check-in Cells */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {item.participant.dailyHistory.map((status, idx) => (
                      <button
                        key={idx}
                        type="button"
                        title={`Day ${idx + 1}: ${status} (click to toggle)`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedParticipantId(item.participant.id);
                          onToggleParticipantDay(
                            vault.id,
                            item.participant.id,
                            idx,
                            cycleStatus(status)
                          );
                        }}
                        className={`w-7 h-7 rounded-full text-[11px] font-bold flex items-center justify-center transition-colors ${
                          status === 'completed'
                            ? 'bg-primary-container text-on-primary'
                            : status === 'missed'
                              ? 'bg-error-container text-on-error-container'
                              : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                        }`}
                      >
                        {status === 'completed'
                          ? '✓'
                          : status === 'missed'
                            ? '✕'
                            : idx + 1}
                      </button>
                    ))}
                  </div>

                  {/* Payout Readout */}
                  <div className="text-left md:text-right shrink-0 tabular-nums">
                    <div className="text-[14px] font-semibold text-on-surface">
                      Payout:{' '}
                      {vault.stakeAsset === 'XLM'
                        ? `${usdcToXlm(item.totalPayoutUsdc, xlmPriceUsd).toFixed(2)} XLM`
                        : `$${item.totalPayoutUsdc.toFixed(2)}`}
                    </div>
                    <div
                      className={`text-[12px] ${
                        item.daysMissed === 0
                          ? 'text-primary font-semibold'
                          : 'text-secondary'
                      }`}
                    >
                      {item.daysMissed === 0
                        ? vault.stakeAsset === 'XLM'
                          ? `+${usdcToXlm(item.winnerBonusUsdc, xlmPriceUsd).toFixed(2)} XLM winner share`
                          : `+$${item.winnerBonusUsdc.toFixed(2)} winner share`
                        : `$${item.returnedPrincipalUsdc.toFixed(2)} back · $${item.forfeitedUsdc.toFixed(2)} lost`}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick Add Friend / New Walker */}
          <form
            onSubmit={handleInviteSubmit}
            className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
          >
            <input
              type="text"
              value={friendName}
              onChange={(e) => setFriendName(e.target.value)}
              placeholder="Add friend or acquaintance name..."
              className="flex-1 px-4 py-2 rounded-full bg-surface-container-low text-[13px] text-on-surface placeholder:text-on-surface-variant/70 focus:outline-2 focus:outline-primary"
            />
            <select
              value={friendRelation}
              onChange={(e) =>
                setFriendRelation(e.target.value as 'Friend' | 'Acquaintance' | 'New Match')
              }
              className="px-4 py-2 rounded-full bg-surface-container-low text-[13px] font-medium text-on-surface focus:outline-2 focus:outline-primary"
            >
              <option value="Friend">Friend</option>
              <option value="Acquaintance">Acquaintance</option>
              <option value="New Match">New Match</option>
            </select>
            <button
              type="submit"
              className="px-4 py-2 rounded-full bg-surface-container-high hover:bg-surface-container text-[13px] font-semibold text-primary whitespace-nowrap"
            >
              + Add to Pool
            </button>
          </form>
        </div>

        {/* Footer */}
        <div className="px-6 sm:px-8 py-5 bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-[12px] text-on-surface-variant">
            Every missed day routes <strong className="text-on-surface">10%</strong> to the
            creator wallet and <strong className="text-on-surface">90%</strong> to finishers who
            complete all {settlement.durationDays} days.
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full bg-surface-container-lowest hover:bg-surface-container text-[13px] font-semibold text-on-surface"
            >
              Close
            </button>
            {vault.status === 'available' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onJoinOrStake(vault, 'XLM');
                  }}
                  className="px-4 py-2 rounded-full bg-primary-fixed hover:bg-primary-fixed-dim text-on-primary-fixed text-[13px] font-semibold whitespace-nowrap"
                >
                  Join {usdcToXlm(vault.depositUsdc, xlmPriceUsd).toFixed(2)} XLM
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onJoinOrStake(vault, 'USDC');
                  }}
                  className="px-4 py-2 rounded-full bg-primary text-on-primary text-[13px] font-semibold whitespace-nowrap"
                >
                  Join ${vault.depositUsdc} USDC
                </button>
              </>
            )}
            {vault.status === 'grace_sync' && onFinalizeGraceWindow && (
              <button
                type="button"
                onClick={() => {
                  onFinalizeGraceWindow(vault.id);
                }}
                className="px-4 py-2 rounded-full bg-tertiary text-on-tertiary text-[13px] font-semibold whitespace-nowrap"
              >
                Complete 24h Sync &amp; Unlock Payout
              </button>
            )}
            {vault.status === 'completed' && !vault.yieldClaimed && (
              <button
                type="button"
                onClick={() => {
                  onClaimYield(vault.id);
                }}
                className="px-5 py-2 rounded-full bg-secondary-container text-on-secondary text-[13px] font-semibold whitespace-nowrap"
              >
                {vault.stakeAsset === 'XLM'
                  ? `Claim ${usdcToXlm(
                      settlement.currentUserBreakdown?.totalPayoutUsdc ?? vault.stakedUsdc,
                      xlmPriceUsd
                    ).toFixed(2)} XLM`
                  : `Claim $${
                      settlement.currentUserBreakdown?.totalPayoutUsdc.toFixed(2) ??
                      vault.stakedUsdc.toFixed(2)
                    }`}
              </button>
            )}
            {vault.status === 'completed' && vault.yieldClaimed && (
              <span className="px-4 py-2 rounded-full bg-amber-100 text-amber-950 text-[13px] font-semibold whitespace-nowrap">
                Claimed · Vault Opened
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

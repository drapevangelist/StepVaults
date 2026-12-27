import React, { useState } from 'react';
import { MilestoneVault, StakeAsset, VaultStatus, WalletState } from '../types/stepvault';
import { calculateVaultSettlement } from '../lib/vaultSettlement';
import { formatShortStellarAddress } from '../lib/veilWallet';
import { usdcToXlm } from '../lib/stellarPricing';
import { SafeVaultGraphic } from './SafeVaultGraphic';

interface MilestoneVaultsViewProps {
  vaults: MilestoneVault[];
  wallet: WalletState;
  xlmPriceUsd: number;
  creatorWalletAddress: string;
  onStakeInVault: (vaultId: string, amountUsdc: number, asset: StakeAsset) => void;
  onClaimVaultYield: (vaultId: string) => void;
  onInspectVault: (vault: MilestoneVault) => void;
  onOpenCreateChallenge: () => void;
  onOpenWalletModal: () => void;
}

export const MilestoneVaultsView: React.FC<MilestoneVaultsViewProps> = ({
  vaults,
  wallet,
  xlmPriceUsd,
  creatorWalletAddress,
  onStakeInVault,
  onClaimVaultYield,
  onInspectVault,
  onOpenCreateChallenge,
  onOpenWalletModal,
}) => {
  const [filter, setFilter] = useState<'all' | VaultStatus>('all');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'friends' | 'public'>('all');
  const [search, setSearch] = useState('');
  const [stakingVault, setStakingVault] = useState<MilestoneVault | null>(null);
  const [joinAsset, setJoinAsset] = useState<StakeAsset>('XLM');
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const filteredVaults = vaults.filter((v) => {
    const matchesStatus = filter === 'all' || v.status === filter;
    const matchesVisibility = visibilityFilter === 'all' || v.visibility === visibilityFilter;
    const matchesSearch =
      v.title.toLowerCase().includes(search.toLowerCase()) ||
      v.subtitle.toLowerCase().includes(search.toLowerCase()) ||
      v.inviteCode.toLowerCase().includes(search.toLowerCase());
    return matchesStatus && matchesVisibility && matchesSearch;
  });

  const activeVaults = vaults.filter((v) => v.status === 'active');
  const totalStakedUsd = activeVaults.reduce((acc, v) => acc + v.stakedUsdc, 0);
  const allSettlements = vaults.map((v) => calculateVaultSettlement(v));
  const totalWinnersPool = allSettlements.reduce((acc, s) => acc + s.winnersBonusPoolUsdc, 0);
  const totalCreatorFees = allSettlements.reduce((acc, s) => acc + s.creatorFeeUsdc, 0);

  const handleOpenStake = (vault: MilestoneVault) => {
    setStakingVault(vault);
    setJoinAsset(vault.stakeAsset);
  };

  const handleConfirmStake = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stakingVault) return;
    const depositUsd = stakingVault.depositUsdc;
    const xlmReq = usdcToXlm(depositUsd, xlmPriceUsd);
    const hasFunds =
      joinAsset === 'USDC' ? depositUsd <= wallet.usdcBalance : xlmReq <= wallet.xlmBalance;
    if (!hasFunds) return;

    onStakeInVault(stakingVault.id, depositUsd, joinAsset);
    setFeedbackBanner(
      joinAsset === 'XLM'
        ? `Deposited ${xlmReq.toFixed(2)} XLM (~$${depositUsd.toFixed(2)} USDC) into ${
            stakingVault.title
          } via ${wallet.authMethodLabel}.`
        : `Deposited $${depositUsd.toFixed(2)} USDC into ${stakingVault.title} via ${
            wallet.authMethodLabel
          }.`
    );
    setStakingVault(null);
    setTimeout(() => setFeedbackBanner(null), 5000);
  };

  const handleCopyInvite = (vault: MilestoneVault) => {
    const url = `${window.location.origin}/?invite=${vault.inviteCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setFeedbackBanner(
      `Copied invite link for ${vault.title} (Code: ${vault.inviteCode}). Share with friends or new walkers.`
    );
    setTimeout(() => setFeedbackBanner(null), 4000);
  };

  return (
    <div className="w-full max-w-[1280px] mx-auto px-5 md:px-8 lg:px-12 py-10 flex flex-col gap-8">
      {/* Header Summary */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
            Stellar USDC &amp; XLM Daily-Split Pools · 1 XLM ≈ ${xlmPriceUsd.toFixed(4)}
          </span>
          <h1 className="font-display text-[32px] sm:text-[36px] leading-[44px] font-bold tracking-[-0.02em] text-on-surface mt-1">
            Milestone Vaults
          </h1>
          <p className="text-[15px] text-on-surface-variant max-w-2xl mt-1">
            Walk with friends or meet new partners. Stake with USDC or its live XLM equivalent—missed
            days route 90% to finishers who complete every day and 10% to app development.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreateChallenge}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-primary text-on-primary text-[14px] font-semibold shadow-sm hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 w-fit"
        >
          <span className="material-symbols-outlined text-[18px]">add_circle</span>
          <span>Create Challenge</span>
        </button>
      </div>

      {/* Economics Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-surface-container-lowest rounded-2xl px-4 py-3.5 shadow-sm">
          <div className="text-[11px] font-bold text-on-surface-variant">Available Balances</div>
          <div className="font-display text-[18px] font-semibold text-on-surface tabular-nums mt-0.5">
            {wallet.usdcBalance.toFixed(2)} USDC
          </div>
          <div className="text-[12px] font-medium text-primary tabular-nums mt-0.5">
            {wallet.xlmBalance.toFixed(2)} XLM (~${(wallet.xlmBalance * xlmPriceUsd).toFixed(2)})
          </div>
        </div>
        <div className="bg-surface-container-lowest rounded-2xl px-4 py-3.5 shadow-sm">
          <div className="text-[11px] font-bold text-on-surface-variant">Active Deposits</div>
          <div className="font-display text-[18px] font-semibold text-primary tabular-nums mt-0.5">
            ${totalStakedUsd.toFixed(2)} Equiv
          </div>
          <div className="text-[12px] text-on-surface-variant tabular-nums mt-0.5">
            Across {activeVaults.length} live {activeVaults.length === 1 ? 'pool' : 'pools'}
          </div>
        </div>
        <div className="bg-surface-container-lowest rounded-2xl px-4 py-3.5 shadow-sm">
          <div className="text-[11px] font-bold text-primary">Winners Pool (90%)</div>
          <div className="font-display text-[18px] font-semibold text-primary tabular-nums mt-0.5">
            +${totalWinnersPool.toFixed(2)} USDC
          </div>
          <div className="text-[12px] text-on-surface-variant tabular-nums mt-0.5">
            ≈ {usdcToXlm(totalWinnersPool, xlmPriceUsd).toFixed(2)} XLM equiv
          </div>
        </div>
        <div className="bg-surface-container-lowest rounded-2xl px-4 py-3.5 shadow-sm">
          <div className="text-[11px] font-bold text-secondary">Creator Dev Fee (10%)</div>
          <div className="font-display text-[18px] font-semibold text-secondary tabular-nums mt-0.5">
            ${totalCreatorFees.toFixed(2)} USDC
          </div>
          <div className="text-[12px] font-mono-num text-on-surface-variant truncate mt-0.5">
            {formatShortStellarAddress(creatorWalletAddress)}
          </div>
        </div>
      </div>

      {feedbackBanner && (
        <div className="bg-primary-fixed/60 text-on-primary-fixed rounded-2xl px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-primary">check_circle</span>
            <span className="text-[14px] font-medium">{feedbackBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="text-[12px] font-semibold hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-surface-container-low rounded-full w-fit">
            {(
              [
                { id: 'all', label: 'All Vaults' },
                { id: 'active', label: 'Active Staked' },
                { id: 'available', label: 'Open to Join' },
                { id: 'grace_sync', label: '24h Sync Window' },
                { id: 'completed', label: 'Completed' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-4 py-1.5 rounded-full text-[13px] font-semibold whitespace-nowrap transition-colors ${
                  filter === tab.id
                    ? 'bg-surface-container-lowest text-primary shadow-sm'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-surface-container-low rounded-full w-fit">
            {(
              [
                { id: 'all', label: 'All Players' },
                { id: 'friends', label: 'Friends & Invite' },
                { id: 'public', label: 'Meet New Walkers' },
              ] as const
            ).map((vis) => (
              <button
                key={vis.id}
                type="button"
                onClick={() => setVisibilityFilter(vis.id)}
                className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap transition-colors ${
                  visibilityFilter === vis.id
                    ? 'bg-surface-container-lowest text-on-surface shadow-sm'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {vis.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full lg:w-72">
          <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2">
            search
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search challenges or invite code..."
            className="w-full pl-10 pr-4 py-2 rounded-full bg-surface-container-lowest border border-outline-variant/50 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:outline-2 focus:outline-primary"
          />
        </div>
      </div>

      {/* Vault Grid */}
      {filteredVaults.length === 0 ? (
        <div className="bg-surface-container-lowest rounded-[2rem] p-12 text-center flex flex-col items-center gap-3 shadow-sm">
          <span className="material-symbols-outlined text-[36px] text-on-surface-variant">
            inventory_2
          </span>
          <h3 className="font-display text-[18px] font-semibold text-on-surface">
            No matching challenges found
          </h3>
          <p className="text-[14px] text-on-surface-variant max-w-md">
            Try clearing your search query, changing the player access filter, or creating a new
            walking challenge for your friends.
          </p>
          <div className="flex items-center gap-2 mt-2">
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setVisibilityFilter('all');
                setSearch('');
              }}
              className="px-5 py-2 rounded-full bg-surface-container-low text-on-surface text-[13px] font-semibold"
            >
              Reset Filters
            </button>
            <button
              type="button"
              onClick={onOpenCreateChallenge}
              className="px-5 py-2 rounded-full bg-primary text-on-primary text-[13px] font-semibold"
            >
              Create Challenge
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredVaults.map((vault) => {
            const pct = Math.min(100, Math.round((vault.currentSteps / vault.targetSteps) * 100));
            const settlement = calculateVaultSettlement(vault);
            const userRow = settlement.currentUserBreakdown;
            const isXlm = vault.stakeAsset === 'XLM';
            const dailySliceDisplay = isXlm
              ? `${usdcToXlm(settlement.dailySliceUsdc, xlmPriceUsd).toFixed(2)} XLM (~$${settlement.dailySliceUsdc.toFixed(2)})`
              : `$${settlement.dailySliceUsdc.toFixed(2)}`;
            const entryDisplay = isXlm
              ? `${usdcToXlm(settlement.depositPerPlayerUsdc, xlmPriceUsd).toFixed(2)} XLM (~$${settlement.depositPerPlayerUsdc.toFixed(2)})`
              : `$${settlement.depositPerPlayerUsdc.toFixed(2)} USDC`;

            return (
              <article
                key={vault.id}
                className="bg-surface-container-lowest rounded-[2rem] p-6 shadow-sm flex flex-col justify-between gap-5"
              >
                <div className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span
                          className={`text-[11px] font-bold uppercase tracking-wider whitespace-nowrap tabular-nums ${
                            vault.status === 'active'
                              ? 'text-secondary'
                              : vault.status === 'grace_sync'
                                ? 'text-tertiary'
                                : vault.status === 'completed'
                                  ? 'text-primary'
                                  : 'text-on-surface-variant'
                          }`}
                        >
                          {vault.status === 'active'
                            ? `Day ${vault.currentDay}/${vault.durationDays} · ${vault.daysRemaining}d left`
                            : vault.status === 'grace_sync'
                              ? `24h Sync · ${vault.graceHoursRemaining ?? 24}h left`
                              : vault.status === 'completed'
                                ? `Settled · ${vault.durationDays}d`
                                : `${vault.durationDays}d window`}
                        </span>
                      </div>
                      <h2 className="font-display text-[18px] leading-[24px] font-semibold text-on-surface">
                        {vault.title}
                      </h2>
                      <p className="text-[13px] leading-[19px] text-on-surface-variant">
                        {vault.subtitle}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onInspectVault(vault)}
                      title="Inspect 2D Bank Safe & Pool Details"
                      className="shrink-0 hover:scale-[1.03] transition-transform focus:outline-none"
                    >
                      <SafeVaultGraphic vault={vault} size="compact" showLabel={true} />
                    </button>
                  </div>

                  {/* Unboxed Daily Split Metadata */}
                  <div className="text-[12px] text-on-surface-variant flex items-center gap-1.5 flex-wrap tabular-nums">
                    <span className="font-semibold text-primary">{dailySliceDisplay} / day</span>
                    <span aria-hidden="true">·</span>
                    <span>{vault.dailyStepTarget.toLocaleString()} steps/day</span>
                    <span aria-hidden="true">·</span>
                    <span>{vault.visibility === 'friends' ? 'Friends & Invite' : 'Open Match'}</span>
                  </div>

                  {/* Step Progress */}
                  <div className="pt-1 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-[12px] tabular-nums">
                      <span className="font-semibold text-on-surface">
                        {vault.currentSteps.toLocaleString()} /{' '}
                        {vault.targetSteps.toLocaleString()} steps
                      </span>
                      <span className="font-semibold text-primary">{pct}%</span>
                    </div>
                    <div className="w-full h-2.5 bg-surface-container-high rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          vault.status === 'completed'
                            ? 'bg-primary'
                            : 'bg-primary-container'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {/* Social Roster & 90%/10% Missed-Day Pool Strip */}
                  <div className="bg-surface-container-low rounded-2xl p-3.5 flex flex-col gap-2 tabular-nums">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="flex -space-x-2 shrink-0">
                          {vault.roster.slice(0, 4).map((player) => (
                            <img
                              key={player.id}
                              src={player.avatarUrl}
                              alt={player.name}
                              title={`${player.name} (${player.relationship})`}
                              referrerPolicy="no-referrer"
                              className="w-6 h-6 rounded-full object-cover ring-2 ring-surface-container-low"
                            />
                          ))}
                        </div>
                        <span className="text-[12px] font-medium text-on-surface truncate">
                          {vault.roster.length} players · {settlement.winnerCount} on streak
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyInvite(vault)}
                        className="text-[11px] font-semibold text-primary hover:underline whitespace-nowrap shrink-0"
                      >
                        Invite
                      </button>
                    </div>

                    <div className="text-[12px] text-on-surface-variant flex items-center justify-between gap-2 pt-1 border-t border-outline-variant/25">
                      <span>
                        {settlement.totalMissedDays === 0
                          ? 'No missed days yet'
                          : `${settlement.totalMissedDays} missed ($${settlement.totalLostFundsUsdc.toFixed(
                              2
                            )} lost)`}
                      </span>
                      <span className="font-semibold text-primary whitespace-nowrap">
                        90% +${settlement.winnersBonusPoolUsdc.toFixed(2)} · 10% $
                        {settlement.creatorFeeUsdc.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Footer Metrics & Action */}
                <div className="pt-4 border-t border-outline-variant/30 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-on-surface-variant">
                      {vault.stakedUsdc > 0 ? 'Your Deposit' : 'Entry Deposit'} ({vault.stakeAsset})
                    </div>
                    <div className="text-[14px] font-semibold text-on-surface tabular-nums truncate">
                      {entryDisplay}
                      {userRow && userRow.winnerBonusUsdc > 0 && (
                        <span className="text-[12px] text-primary ml-1.5">
                          (+
                          {isXlm
                            ? `${usdcToXlm(userRow.winnerBonusUsdc, xlmPriceUsd).toFixed(2)} XLM`
                            : `$${userRow.winnerBonusUsdc.toFixed(2)}`}
                          )
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onInspectVault(vault)}
                      className="px-3.5 py-2 rounded-full bg-surface-container-low hover:bg-surface-container text-on-surface text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0"
                    >
                      Pool &amp; Rules
                    </button>

                    {vault.status === 'available' && (
                      <button
                        type="button"
                        onClick={() => handleOpenStake(vault)}
                        className="px-4 py-2 rounded-full bg-primary text-on-primary text-[12px] font-semibold hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 tabular-nums"
                      >
                        {isXlm
                          ? `Join ${usdcToXlm(vault.depositUsdc, xlmPriceUsd).toFixed(1)} XLM`
                          : `Join $${vault.depositUsdc}`}
                      </button>
                    )}

                    {vault.status === 'grace_sync' && (
                      <button
                        type="button"
                        onClick={() => onInspectVault(vault)}
                        className="px-3.5 py-2 rounded-full bg-tertiary-fixed/70 hover:bg-tertiary-fixed text-on-tertiary-fixed text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums"
                      >
                        Syncing ({vault.graceHoursRemaining ?? 24}h)
                      </button>
                    )}

                    {vault.status === 'completed' && (
                      <button
                        type="button"
                        disabled={vault.yieldClaimed}
                        onClick={() => {
                          const payoutUsd =
                            userRow?.totalPayoutUsdc ?? vault.stakedUsdc + vault.earnedUsdc;
                          onClaimVaultYield(vault.id);
                          setFeedbackBanner(
                            isXlm
                              ? `Settled ${usdcToXlm(payoutUsd, xlmPriceUsd).toFixed(
                                  2
                                )} XLM (~$${payoutUsd.toFixed(2)}) from ${vault.title} to ${
                                  wallet.address || 'your wallet'
                                }.`
                              : `Settled $${payoutUsd.toFixed(2)} USDC from ${vault.title} to ${
                                  wallet.address || 'your wallet'
                                } (10% creator fee $${settlement.creatorFeeUsdc.toFixed(
                                  2
                                )} routed to ${formatShortStellarAddress(creatorWalletAddress)}).`
                          );
                        }}
                        className={`px-4 py-2 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          vault.yieldClaimed
                            ? 'bg-surface-container-low text-on-surface-variant cursor-default'
                            : 'bg-secondary-container text-on-secondary hover:opacity-90'
                        }`}
                      >
                        {vault.yieldClaimed
                          ? 'Claimed'
                          : isXlm
                            ? `Claim ${usdcToXlm(
                                userRow?.totalPayoutUsdc ?? vault.stakedUsdc + vault.earnedUsdc,
                                xlmPriceUsd
                              ).toFixed(2)} XLM`
                            : `Claim $${(
                                userRow?.totalPayoutUsdc ?? vault.stakedUsdc + vault.earnedUsdc
                              ).toFixed(2)}`}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Join Confirmation Modal (USDC or XLM USD-Equivalent) */}
      {stakingVault && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/25 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmStake}
            className="w-full max-w-md bg-surface-container-lowest rounded-[2rem] shadow-xl p-6 sm:p-8 flex flex-col gap-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-[20px] font-semibold text-on-surface">
                  Join Daily-Split Challenge
                </h2>
                <p className="text-[13px] text-on-surface-variant mt-0.5">
                  {stakingVault.title} · Contract{' '}
                  <span className="font-mono-num">{stakingVault.contractAddress}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStakingVault(null)}
                className="w-9 h-9 rounded-full bg-surface-container-low hover:bg-surface-container flex items-center justify-center text-on-surface-variant"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            {/* Choose Stake Asset: USDC or XLM */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-semibold text-on-surface">Choose Stake Asset</span>
                <span className="text-on-surface-variant tabular-nums">
                  1 XLM ≈ ${xlmPriceUsd.toFixed(4)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 p-1 bg-surface-container-low rounded-full">
                <button
                  type="button"
                  onClick={() => setJoinAsset('XLM')}
                  className={`py-2 px-3 rounded-full text-[13px] font-semibold transition-colors whitespace-nowrap ${
                    joinAsset === 'XLM'
                      ? 'bg-surface-container-lowest text-primary shadow-sm'
                      : 'text-on-surface-variant'
                  }`}
                >
                  XLM ({usdcToXlm(stakingVault.depositUsdc, xlmPriceUsd).toFixed(2)} XLM)
                </button>
                <button
                  type="button"
                  onClick={() => setJoinAsset('USDC')}
                  className={`py-2 px-3 rounded-full text-[13px] font-semibold transition-colors whitespace-nowrap ${
                    joinAsset === 'USDC'
                      ? 'bg-surface-container-lowest text-primary shadow-sm'
                      : 'text-on-surface-variant'
                  }`}
                >
                  USDC (${stakingVault.depositUsdc.toFixed(2)})
                </button>
              </div>
            </div>

            <div className="bg-surface-container-low rounded-2xl p-4 flex flex-col gap-2.5 tabular-nums">
              <div className="flex items-center justify-between text-[13px]">
                <span className="text-on-surface-variant">Signing Wallet</span>
                <button
                  type="button"
                  onClick={onOpenWalletModal}
                  className="font-mono-num font-semibold text-primary hover:underline"
                >
                  {wallet.address}
                </button>
              </div>
              <div className="flex items-center justify-between text-[13px]">
                <span className="text-on-surface-variant">Available {joinAsset}</span>
                <span className="font-semibold text-on-surface">
                  {joinAsset === 'XLM'
                    ? `${wallet.xlmBalance.toFixed(2)} XLM`
                    : `${wallet.usdcBalance.toFixed(2)} USDC`}
                </span>
              </div>
              <div className="flex items-center justify-between text-[13px]">
                <span className="text-on-surface-variant">Equal Deposit</span>
                <span className="font-semibold text-on-surface">
                  {joinAsset === 'XLM'
                    ? `${usdcToXlm(stakingVault.depositUsdc, xlmPriceUsd).toFixed(2)} XLM (~$${stakingVault.depositUsdc.toFixed(2)})`
                    : `$${stakingVault.depositUsdc.toFixed(2)} USDC`}
                </span>
              </div>
              <div className="flex items-center justify-between text-[13px]">
                <span className="text-on-surface-variant">Daily Stake Slice</span>
                <span className="font-semibold text-primary">
                  {joinAsset === 'XLM'
                    ? `${usdcToXlm(
                        stakingVault.depositUsdc / Math.max(1, stakingVault.durationDays),
                        xlmPriceUsd
                      ).toFixed(2)} XLM / day`
                    : `$${(stakingVault.depositUsdc / Math.max(1, stakingVault.durationDays)).toFixed(2)} / day`}
                </span>
              </div>
            </div>

            <div className="bg-primary-fixed/35 rounded-2xl p-4 text-[12px] text-on-primary-fixed-variant leading-relaxed tabular-nums">
              Complete all {stakingVault.durationDays} days ({stakingVault.dailyStepTarget.toLocaleString()}{' '}
              steps/day) to recover your full deposit plus an equal share of <strong>90%</strong>{' '}
              of missed-day stakes. Any day missed forfeits 1 daily slice (90% winners, 10% to
              creator wallet{' '}
              <span className="font-mono-num">
                {formatShortStellarAddress(creatorWalletAddress)}
              </span>
              ). An extra <strong>24-hour sync window</strong> runs after the final day before
              payment settles.
            </div>

            {(joinAsset === 'XLM'
              ? usdcToXlm(stakingVault.depositUsdc, xlmPriceUsd) > wallet.xlmBalance
              : stakingVault.depositUsdc > wallet.usdcBalance) && (
              <div className="text-[12px] font-medium text-error">
                Insufficient {joinAsset} balance in your connected wallet for this deposit. Switch
                asset or fund your wallet first.
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStakingVault(null)}
                className="px-5 py-2.5 rounded-full bg-surface-container-low hover:bg-surface-container text-[14px] font-semibold text-on-surface"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  joinAsset === 'XLM'
                    ? usdcToXlm(stakingVault.depositUsdc, xlmPriceUsd) > wallet.xlmBalance
                    : stakingVault.depositUsdc > wallet.usdcBalance
                }
                className="px-5 py-2.5 rounded-full bg-primary text-on-primary text-[14px] font-semibold shadow-sm hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
              >
                {joinAsset === 'XLM'
                  ? `Deposit ${usdcToXlm(stakingVault.depositUsdc, xlmPriceUsd).toFixed(2)} XLM & Join`
                  : `Deposit $${stakingVault.depositUsdc.toFixed(2)} & Join`}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

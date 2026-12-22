import React, { useState } from 'react';
import {
  ActivitySession,
  CadenceDay,
  HealthSyncState,
  MilestoneVault,
  NavView,
  WalletState,
} from '../types/stepvault';
import { calculateVaultSettlement } from '../lib/vaultSettlement';
import { SafeVaultGraphic } from './SafeVaultGraphic';

interface DashboardViewProps {
  blurred: boolean;
  dailySteps: number;
  dailyStepGoal: number;
  streakDays: number;
  vaults: MilestoneVault[];
  weeklyCadence: CadenceDay[];
  sessions: ActivitySession[];
  wallet: WalletState;
  health: HealthSyncState;
  onNavigate: (view: NavView) => void;
  onInspectVault?: (vault: MilestoneVault) => void;
  onOpenWalletModal: () => void;
  onSyncHealthNow: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  blurred,
  dailySteps,
  dailyStepGoal,
  streakDays,
  vaults,
  weeklyCadence,
  sessions,
  wallet,
  health,
  onNavigate,
  onInspectVault,
  onOpenWalletModal,
  onSyncHealthNow,
}) => {
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(weeklyCadence.length - 1);
  const [copiedHash, setCopiedHash] = useState(false);

  const activeVaults = vaults.filter((v) => v.status === 'active');
  const totalStaked = activeVaults.reduce((acc, v) => acc + v.stakedUsdc, 0);
  const totalProjectedBonus = activeVaults.reduce((acc, v) => {
    const s = calculateVaultSettlement(v);
    return acc + (s.currentUserBreakdown?.winnerBonusUsdc ?? 0);
  }, 0);
  const weeklyDistance = weeklyCadence.reduce((acc, d) => acc + d.distanceKm, 0);
  const avgDailyDistance = weeklyDistance / Math.max(1, weeklyCadence.length);

  const primaryVault =
    vaults.find((v) => v.id === 'vault-five-day-friend') ?? activeVaults[0] ?? vaults[0] ?? null;
  const primarySettlement = primaryVault ? calculateVaultSettlement(primaryVault) : null;
  const primaryVaultPct = primaryVault
    ? Math.min(100, Math.round((primaryVault.currentSteps / Math.max(1, primaryVault.targetSteps)) * 100))
    : 0;

  const goalPct = Math.min(100, Math.round((dailySteps / Math.max(1, dailyStepGoal)) * 100));
  const stepsRemaining = Math.max(0, dailyStepGoal - dailySteps);
  const circumference = 2 * Math.PI * 52; // 326.7256
  const strokeDashoffset = circumference * (1 - Math.min(1, dailySteps / Math.max(1, dailyStepGoal)));

  const latestSession = sessions[0];
  const maxWeeklySteps = Math.max(...weeklyCadence.map((d) => d.steps), 10000);
  const activeDay = weeklyCadence[selectedDayIndex] ?? weeklyCadence[weeklyCadence.length - 1];
  const displayFirstName = health.userName ? health.userName.split(' ')[0] : 'Elena';

  const handleCopyHash = () => {
    if (!latestSession) return;
    navigator.clipboard?.writeText(latestSession.attestationHash).catch(() => {});
    setCopiedHash(true);
    setTimeout(() => setCopiedHash(false), 1800);
  };

  return (
    <div className="relative w-full">
      <div
        className={`w-full max-w-[1280px] mx-auto px-5 md:px-8 lg:px-12 py-10 transition-all duration-300 ${
          blurred ? 'blur-[3px] opacity-65 select-none pointer-events-none' : ''
        }`}
      >
        <div className="flex flex-col gap-10">
          {/* Top Row: Greeting & Daily Telemetry */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-8 bg-surface-container-lowest rounded-[2rem] p-7 sm:p-10 shadow-sm flex flex-col justify-between gap-6">
              <div className="flex items-start justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] leading-[14px] font-bold uppercase tracking-wider text-primary">
                    Morning Vitality · Day {streakDays} Streak
                  </span>
                  <h2 className="font-display text-[28px] sm:text-[36px] leading-[36px] sm:leading-[44px] font-bold tracking-[-0.02em] text-on-surface">
                    Welcome back, {displayFirstName}
                  </h2>
                  <p className="text-[15px] leading-[24px] text-on-surface-variant max-w-2xl">
                    {stepsRemaining > 0
                      ? `Walk with friends and keep every daily slice protected. ${stepsRemaining.toLocaleString()} steps remaining for today’s checkpoint.`
                      : 'Today’s daily step checkpoint is complete and your stake slice is protected.'}
                  </p>
                </div>
                <div className="hidden sm:flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-[12px] leading-[16px] font-semibold tracking-[0.02em] shrink-0 whitespace-nowrap">
                  <span className="material-symbols-outlined material-symbols-filled text-[18px]">
                    local_fire_department
                  </span>
                  <span className="tabular-nums">{streakDays}d Streak</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('milestone-vaults')}
                  className="bg-surface-container-low hover:bg-surface-container rounded-[1rem] p-4 flex flex-col gap-1 text-left transition-colors"
                >
                  <span className="text-[11px] leading-[14px] font-bold tracking-[0.04em] text-on-surface-variant">
                    Active Challenges
                  </span>
                  <span className="font-display text-[24px] leading-[32px] font-semibold tracking-[-0.015em] text-on-surface tabular-nums">
                    {activeVaults.length} Pools
                  </span>
                  <span className="text-[13px] leading-[18px] text-primary tabular-nums">
                    ${totalStaked.toFixed(2)} USDC deposited
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('activity-insights')}
                  className="bg-surface-container-low hover:bg-surface-container rounded-[1rem] p-4 flex flex-col gap-1 text-left transition-colors"
                >
                  <span className="text-[11px] leading-[14px] font-bold tracking-[0.04em] text-on-surface-variant">
                    Weekly Distance
                  </span>
                  <span className="font-display text-[24px] leading-[32px] font-semibold tracking-[-0.015em] text-on-surface tabular-nums">
                    {weeklyDistance.toFixed(1)} km
                  </span>
                  <span className="text-[13px] leading-[18px] text-on-surface-variant tabular-nums">
                    Avg {avgDailyDistance.toFixed(1)} km / day
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('milestone-vaults')}
                  className="bg-surface-container-low hover:bg-surface-container rounded-[1rem] p-4 flex flex-col gap-1 text-left transition-colors"
                >
                  <span className="text-[11px] leading-[14px] font-bold tracking-[0.04em] text-on-surface-variant">
                    Projected Winner Pool
                  </span>
                  <span className="font-display text-[24px] leading-[32px] font-semibold tracking-[-0.015em] text-secondary tabular-nums">
                    +${totalProjectedBonus.toFixed(2)} USDC
                  </span>
                  <span className="text-[13px] leading-[18px] text-on-surface-variant">
                    90% of missed-day stakes
                  </span>
                </button>
              </div>
            </div>

            {/* Progress Ring Card */}
            <div className="lg:col-span-4 bg-surface-container-lowest rounded-[2rem] p-7 sm:p-10 shadow-sm flex flex-col items-center justify-center gap-4">
              <div className="relative w-40 h-40 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
                  <circle
                    className="text-surface-container-high"
                    cx="60"
                    cy="60"
                    fill="transparent"
                    r="52"
                    stroke="currentColor"
                    strokeWidth="10"
                  />
                  <circle
                    className="text-primary-container transition-all duration-500"
                    cx="60"
                    cy="60"
                    fill="transparent"
                    r="52"
                    stroke="currentColor"
                    strokeDasharray={circumference.toFixed(1)}
                    strokeDashoffset={strokeDashoffset.toFixed(1)}
                    strokeLinecap="round"
                    strokeWidth="10"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-display text-[24px] leading-[32px] font-semibold text-on-surface tabular-nums">
                    {dailySteps.toLocaleString()}
                  </span>
                  <span className="text-[11px] leading-[14px] font-bold text-on-surface-variant tabular-nums">
                    / {dailyStepGoal.toLocaleString()} steps
                  </span>
                </div>
              </div>
              <span className="text-[12px] leading-[16px] font-semibold tracking-[0.02em] text-primary tabular-nums">
                {goalPct}% Daily Goal Complete
              </span>
              {!blurred && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={health.connected ? onSyncHealthNow : onOpenWalletModal}
                    disabled={health.syncing}
                    className="px-3.5 py-1.5 rounded-full bg-surface-container-low hover:bg-surface-container text-[12px] font-semibold text-on-surface transition-colors flex items-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-[15px] text-primary">
                      {health.syncing ? 'sync' : 'monitor_heart'}
                    </span>
                    <span>
                      {health.syncing
                        ? 'Syncing...'
                        : health.connected
                          ? 'Sync Google Health'
                          : 'Link Health Stream'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Row: Bento Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Flagship Friend Daily-Split Challenge */}
            {primaryVault && primarySettlement && (
              <div
                onClick={() => {
                  if (blurred) return;
                  if (onInspectVault) {
                    onInspectVault(primaryVault);
                  } else {
                    onNavigate('milestone-vaults');
                  }
                }}
                role={blurred ? undefined : 'button'}
                tabIndex={blurred ? undefined : 0}
                onKeyDown={(e) => {
                  if (!blurred && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    if (onInspectVault) {
                      onInspectVault(primaryVault);
                    } else {
                      onNavigate('milestone-vaults');
                    }
                  }
                }}
                className="bg-surface-container-lowest rounded-[2rem] p-6 shadow-sm flex items-center justify-between gap-4 cursor-pointer hover:shadow-md transition-shadow"
              >
                <div className="flex flex-col gap-2.5 min-w-0 flex-1 h-full">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-[16px] leading-[24px] font-semibold text-on-surface truncate">
                      {primaryVault.title}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed text-[11px] font-bold tracking-[0.04em] whitespace-nowrap shrink-0 tabular-nums">
                      Day {primaryVault.currentDay}/{primaryVault.durationDays}
                    </span>
                  </div>
                  <p className="text-[13px] leading-[18px] text-on-surface-variant tabular-nums">
                    ${primarySettlement.dailySliceUsdc.toFixed(2)}/day · {primaryVault.roster.length}{' '}
                    players · +${primarySettlement.bonusPerWinnerUsdc.toFixed(2)} est. bonus
                  </p>
                  <div className="w-full h-2.5 bg-surface-container-high rounded-full overflow-hidden mt-auto">
                    <div
                      className="h-full bg-primary-container rounded-full transition-all duration-500"
                      style={{ width: `${primaryVaultPct}%` }}
                    />
                  </div>
                </div>
                <SafeVaultGraphic
                  vault={primaryVault}
                  size="compact"
                  showLabel={true}
                  className="shrink-0"
                />
              </div>
            )}

            {/* Weekly Cadence */}
            <div className="bg-surface-container-lowest rounded-[2rem] p-6 shadow-sm flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-[16px] leading-[24px] font-semibold text-on-surface">
                  Weekly Cadence
                </span>
                <span className="text-[11px] font-bold tracking-[0.04em] text-on-surface-variant tabular-nums">
                  {activeDay.day} · {activeDay.steps.toLocaleString()} steps ({activeDay.cadenceSpm}{' '}
                  spm)
                </span>
              </div>
              <div className="flex items-end justify-between gap-2 h-16 pt-2">
                {weeklyCadence.map((dayItem, idx) => {
                  const heightPct = Math.max(24, Math.round((dayItem.steps / maxWeeklySteps) * 100));
                  const isToday = idx === weeklyCadence.length - 1;
                  const isSelected = idx === selectedDayIndex;
                  return (
                    <button
                      key={dayItem.day}
                      type="button"
                      onClick={() => setSelectedDayIndex(idx)}
                      onMouseEnter={() => setSelectedDayIndex(idx)}
                      aria-label={`${dayItem.day}: ${dayItem.steps.toLocaleString()} steps`}
                      className="flex-1 h-full flex items-end justify-center group focus:outline-none"
                    >
                      <span
                        className={`w-full max-w-[24px] rounded-md transition-all duration-150 ${
                          isToday
                            ? 'bg-secondary-container'
                            : isSelected
                              ? 'bg-primary-container'
                              : 'bg-primary-container/50 group-hover:bg-primary-container/80'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Recent Attestation */}
            <div className="bg-surface-container-lowest rounded-[2rem] p-6 shadow-sm flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-display text-[16px] leading-[24px] font-semibold text-on-surface">
                  Recent Attestation
                </span>
                <button
                  type="button"
                  onClick={handleCopyHash}
                  className="text-[11px] font-semibold text-primary hover:underline"
                >
                  {copiedHash ? 'Copied' : 'Copy Hash'}
                </button>
              </div>
              <p className="text-[13px] leading-[18px] text-on-surface-variant font-mono-num">
                Soroban Contract · {latestSession?.attestationHash ?? '0x9f2a...c81e'}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('activity-insights')}
                className="mt-auto flex items-center gap-1.5 text-primary text-[12px] font-semibold tracking-[0.02em] hover:underline w-fit"
              >
                <span className="material-symbols-outlined text-[18px]">verified</span>
                <span>Cadence Proof Validated</span>
              </button>
            </div>
          </div>

          {/* Below-the-fold Actionable Stream (visible cleanly once modal is closed) */}
          {!blurred && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Wallet & Stream Connection Summary */}
              <div className="lg:col-span-5 bg-surface-container-lowest rounded-[2rem] p-6 shadow-sm flex flex-col justify-between gap-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-[18px] font-semibold text-on-surface">
                      Telemetry &amp; Escrow Readiness
                    </h3>
                    <p className="text-[13px] text-on-surface-variant mt-0.5">
                      {wallet.network} · {wallet.provider === 'veil' ? wallet.authMethodLabel : wallet.sep10Signer}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenWalletModal}
                    className="px-3.5 py-1.5 rounded-full bg-surface-container-low hover:bg-surface-container text-[12px] font-semibold text-primary transition-colors whitespace-nowrap"
                  >
                    Configure
                  </button>
                </div>

                <div className="space-y-3">
                  <div className="p-4 rounded-2xl bg-surface-container-low flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-primary-container text-on-primary flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-[18px]">
                          account_balance_wallet
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold text-on-surface font-mono-num truncate">
                          {wallet.connected ? wallet.address : 'No Stellar wallet connected'}
                        </div>
                        <div className="text-[12px] text-on-surface-variant tabular-nums">
                          {wallet.usdcBalance.toFixed(2)} USDC · {wallet.xlmBalance.toFixed(2)} XLM
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenWalletModal}
                      className="text-[12px] font-semibold text-primary hover:underline shrink-0"
                    >
                      {wallet.connected ? 'Connected' : 'Sign in'}
                    </button>
                  </div>

                  <div className="p-4 rounded-2xl bg-surface-container-low flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                          health.connected
                            ? 'bg-primary-fixed text-on-primary-fixed'
                            : 'bg-surface-container-high text-on-surface-variant'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[18px]">monitor_heart</span>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold text-on-surface">
                          Google Health API Stream
                        </div>
                        <div className="text-[12px] text-on-surface-variant">
                          Last synced: {health.lastSyncedLabel}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenWalletModal}
                      className="text-[12px] font-semibold text-primary hover:underline shrink-0"
                    >
                      {health.connected ? 'Manage' : 'Connect'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Recent Verified Sessions */}
              <div className="lg:col-span-7 bg-surface-container-lowest rounded-[2rem] p-6 shadow-sm flex flex-col gap-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-[18px] font-semibold text-on-surface">
                      Recent Verified Sessions
                    </h3>
                    <p className="text-[13px] text-on-surface-variant">
                      Automatically logged from your connected Google Health stream
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={health.connected ? onSyncHealthNow : onOpenWalletModal}
                      disabled={health.syncing}
                      className="px-3.5 py-1.5 rounded-full bg-primary-fixed/50 hover:bg-primary-fixed text-on-primary-fixed text-[12px] font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
                    >
                      {health.syncing
                        ? 'Syncing...'
                        : health.connected
                          ? 'Sync Google Health'
                          : 'Connect Health'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('activity-insights')}
                      className="px-3.5 py-1.5 rounded-full bg-surface-container-low hover:bg-surface-container text-on-surface text-[12px] font-semibold transition-colors whitespace-nowrap"
                    >
                      View All
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-outline-variant/30">
                  {sessions.slice(0, 3).map((session) => (
                    <div
                      key={session.id}
                      className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold text-on-surface truncate">
                          {session.title}
                        </div>
                        <div className="text-[12px] text-on-surface-variant flex items-center gap-1.5 flex-wrap">
                          <span>{session.type}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {session.dateLabel} at {session.timeLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">{session.attestationHash}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[14px] font-semibold text-on-surface tabular-nums">
                          {session.steps.toLocaleString()} steps
                        </div>
                        <div className="text-[12px] text-primary tabular-nums">
                          {session.avgCadenceSpm} spm · Verified
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Reopen Trigger (Visible only if modal is dismissed) */}
      {blurred ? null : (
        <div className="fixed bottom-6 right-6 z-30">
          <button
            type="button"
            onClick={onOpenWalletModal}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-primary text-on-primary text-[14px] font-semibold shadow-lg hover:opacity-95 active:scale-[0.98] transition-all"
          >
            <span className="material-symbols-outlined text-[20px]">
              account_balance_wallet
            </span>
            <span>Open Wallet &amp; Health Sync</span>
          </button>
        </div>
      )}
    </div>
  );
};

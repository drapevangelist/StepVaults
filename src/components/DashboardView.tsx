import React, { useEffect, useState } from 'react';
import {
  ActivitySession,
  CadenceDay,
  HealthSyncState,
  MilestoneVault,
  NavView,
  WalletState,
} from '../types/stepvault';
import { DEFAULT_USER_AVATAR } from '../data/initialData';
import { calculateVaultSettlement } from '../lib/vaultSettlement';
import { formatShortStellarAddress } from '../lib/veilWallet';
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
  pendingInviteCode?: string | null;
  onNavigate: (view: NavView) => void;
  onInspectVault: (vault: MilestoneVault) => void;
  onOpenWalletModal: () => void;
  onSyncHealthNow: () => void;
  onOpenCreateChallenge: () => void;
  onJoinByInviteCode: (code: string) => Promise<void>;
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
  pendingInviteCode,
  onNavigate,
  onInspectVault,
  onOpenWalletModal,
  onSyncHealthNow,
  onOpenCreateChallenge,
  onJoinByInviteCode,
}) => {
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(
    Math.max(0, weeklyCadence.length - 1)
  );
  const [copiedHash, setCopiedHash] = useState(false);
  const [inviteInput, setInviteInput] = useState(pendingInviteCode || '');
  const [inviteLookupBusy, setInviteLookupBusy] = useState(false);
  const [inviteLookupError, setInviteLookupError] = useState<string | null>(null);

  useEffect(() => {
    if (pendingInviteCode) {
      setInviteInput(pendingInviteCode);
    }
  }, [pendingInviteCode]);

  const userShort = wallet.connected ? wallet.address : '';
  const isUserInVault = (v: MilestoneVault) =>
    v.roster.some(
      (p) => p.isCurrentUser || (userShort && p.stellarAddress === userShort)
    );

  const myGames = vaults.filter((v) => isUserInVault(v));
  const openGamesToJoin = vaults.filter(
    (v) => !isUserInVault(v) && (v.status === 'active' || v.status === 'available')
  );

  const activeMyGames = myGames.filter((v) => v.status === 'active');
  const totalStaked = activeMyGames.reduce((acc, v) => acc + v.stakedUsdc, 0);
  const totalProjectedBonus = activeMyGames.reduce((acc, v) => {
    const s = calculateVaultSettlement(v);
    return acc + (s.currentUserBreakdown?.winnerBonusUsdc ?? 0);
  }, 0);
  const weeklyDistance = weeklyCadence.reduce((acc, d) => acc + d.distanceKm, 0);
  const avgDailyDistance = weeklyDistance / Math.max(1, weeklyCadence.length);

  const primaryVault = activeMyGames[0] ?? myGames[0] ?? null;
  const primarySettlement = primaryVault ? calculateVaultSettlement(primaryVault) : null;
  const primaryVaultPct = primaryVault
    ? Math.min(100, Math.round((primaryVault.currentSteps / Math.max(1, primaryVault.targetSteps)) * 100))
    : 0;
  const primaryMe = primaryVault?.roster.find((p) => p.isCurrentUser) ?? null;
  const primaryCompletedDays = primaryMe
    ? primaryMe.dailyHistory.filter((s) => s === 'completed').length
    : 0;

  const goalPct = Math.min(100, Math.round((dailySteps / Math.max(1, dailyStepGoal)) * 100));
  const stepsRemaining = Math.max(0, dailyStepGoal - dailySteps);
  const circumference = 2 * Math.PI * 52;
  const strokeDashoffset = circumference * (1 - Math.min(1, dailySteps / Math.max(1, dailyStepGoal)));

  const latestSession = sessions[0];
  const maxWeeklySteps = Math.max(...weeklyCadence.map((d) => d.steps), dailyStepGoal, 10000);
  const activeDay = weeklyCadence[selectedDayIndex] ?? weeklyCadence[weeklyCadence.length - 1];
  const displayFirstName = health.userName ? health.userName.split(' ')[0] : 'Walker';

  const handleCopyHash = () => {
    if (!latestSession) return;
    navigator.clipboard?.writeText(latestSession.attestationHash).catch(() => {});
    setCopiedHash(true);
    setTimeout(() => setCopiedHash(false), 1800);
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = inviteInput.trim();
    if (!code) return;
    setInviteLookupError(null);
    setInviteLookupBusy(true);
    try {
      await onJoinByInviteCode(code);
    } catch (err) {
      setInviteLookupError(
        err instanceof Error ? err.message : 'Unable to find game with that invite code.'
      );
    } finally {
      setInviteLookupBusy(false);
    }
  };

  return (
    <div className="relative w-full">
      <div
        className={`w-full max-w-[1280px] mx-auto px-4 sm:px-6 md:px-8 lg:px-12 py-4 sm:py-8 transition-all duration-300 ${
          blurred ? 'blur-[3px] opacity-65 select-none pointer-events-none' : ''
        }`}
      >
        <div className="flex flex-col gap-5 sm:gap-7">
          {/* Top Telemetry Hero + KPI Strip */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-stretch">
            <section className="lg:col-span-8 bg-primary text-on-primary rounded-[1.75rem] sm:rounded-[2rem] p-5 sm:p-8 shadow-md flex flex-col justify-between gap-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-primary-fixed">
                    {streakDays > 0 ? `${streakDays}-Day Streak · ` : ''}
                    {health.connected ? `Synced ${health.lastSyncedLabel}` : 'Health Not Linked'}
                  </div>
                  <h1 className="font-display text-[22px] sm:text-[30px] leading-[1.2] font-bold tracking-[-0.02em] mt-1 truncate">
                    Hey {displayFirstName}, ready to walk
                  </h1>
                </div>
                <button
                  type="button"
                  onClick={health.connected ? onSyncHealthNow : onOpenWalletModal}
                  disabled={health.syncing}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-white/12 hover:bg-white/20 text-on-primary text-[12px] font-semibold transition-colors flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                >
                  <span
                    className={`material-symbols-outlined text-[16px] text-primary-fixed ${
                      health.syncing ? 'animate-spin' : ''
                    }`}
                  >
                    {health.syncing ? 'sync' : 'monitor_heart'}
                  </span>
                  <span>
                    {health.syncing
                      ? 'Syncing'
                      : health.needsTokenRefresh
                        ? 'Refresh Sync'
                        : health.connected
                          ? 'Sync Health'
                          : 'Link Health'}
                  </span>
                </button>
              </div>

              {/* Focal Step Ring + Primary Game CTAs */}
              <div className="flex items-center gap-4 sm:gap-7">
                <div className="relative w-28 h-28 sm:w-36 sm:h-36 flex items-center justify-center shrink-0">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
                    <circle
                      className="text-primary-container"
                      cx="60"
                      cy="60"
                      fill="transparent"
                      r="52"
                      stroke="currentColor"
                      strokeWidth="10"
                    />
                    <circle
                      className="text-primary-fixed transition-all duration-500"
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
                    <span className="font-display text-[20px] sm:text-[26px] leading-tight font-bold text-on-primary tabular-nums">
                      {dailySteps.toLocaleString()}
                    </span>
                    <span className="text-[10px] sm:text-[11px] font-medium text-primary-fixed/85 tabular-nums">
                      / {dailyStepGoal.toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="flex-1 min-w-0 flex flex-col gap-3">
                  <div>
                    <div className="text-[13px] sm:text-[14px] font-semibold text-primary-fixed tabular-nums">
                      {goalPct}% of today’s goal
                    </div>
                    <p className="text-[13px] sm:text-[14px] leading-[19px] text-on-primary/85 mt-0.5">
                      {myGames.length === 0
                        ? 'Wallet and fitness synced. Create a walking challenge or join a friend’s game below.'
                        : stepsRemaining > 0
                          ? `${stepsRemaining.toLocaleString()} more steps today keeps your daily stake safe.`
                          : 'Today’s step goal is complete — today’s vault bolt is locked silver.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onOpenCreateChallenge}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-primary-fixed text-on-primary-fixed text-[13px] font-bold hover:opacity-95 active:scale-[0.98] transition-all inline-flex items-center gap-1.5"
                    >
                      <span className="material-symbols-outlined text-[18px]">add_circle</span>
                      <span>Create a Game</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('milestone-vaults')}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-white/12 hover:bg-white/20 text-on-primary text-[13px] font-semibold transition-colors"
                    >
                      Browse Games
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-3.5 border-t border-white/15 flex items-center justify-between gap-3 text-[12px]">
                <div className="min-w-0 truncate text-primary-fixed/90 tabular-nums">
                  <span className="font-mono-num">
                    {wallet.connected ? wallet.address : 'Wallet disconnected'}
                  </span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{wallet.usdcBalance.toFixed(2)} USDC</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{wallet.xlmBalance.toFixed(2)} XLM</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{wallet.network}</span>
                </div>
                <button
                  type="button"
                  onClick={onOpenWalletModal}
                  className="text-[12px] font-semibold text-primary-fixed hover:underline shrink-0 min-h-[36px] px-1"
                >
                  Manage
                </button>
              </div>
            </section>

            {/* Quick KPI Strip */}
            <div className="lg:col-span-4 grid grid-cols-2 lg:grid-cols-1 gap-3.5 sm:gap-4">
              <button
                type="button"
                onClick={() => onNavigate('milestone-vaults')}
                className="bg-surface-container-lowest hover:bg-surface-container-low rounded-[1.5rem] p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-1.5 text-left transition-colors min-h-[104px]"
              >
                <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Your Active Stake
                </span>
                <span className="font-display text-[22px] sm:text-[26px] leading-tight font-bold text-on-surface tabular-nums">
                  ${totalStaked.toFixed(2)}
                </span>
                <span className="text-[12px] text-primary font-medium tabular-nums">
                  {activeMyGames.length} active {activeMyGames.length === 1 ? 'game' : 'games'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('milestone-vaults')}
                className="bg-surface-container-lowest hover:bg-surface-container-low rounded-[1.5rem] p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-1.5 text-left transition-colors min-h-[104px]"
              >
                <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Winner Bonus
                </span>
                <span className="font-display text-[22px] sm:text-[26px] leading-tight font-bold text-secondary tabular-nums">
                  +${totalProjectedBonus.toFixed(2)}
                </span>
                <span className="text-[12px] text-on-surface-variant">
                  90% missed-day share
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('activity-insights')}
                className="col-span-2 lg:col-span-1 bg-surface-container-lowest hover:bg-surface-container-low rounded-[1.5rem] p-4 sm:p-5 shadow-sm flex items-center lg:items-start lg:flex-col justify-between gap-2 text-left transition-colors"
              >
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant block">
                    7-Day Distance
                  </span>
                  <span className="font-display text-[20px] sm:text-[24px] leading-tight font-bold text-on-surface tabular-nums">
                    {weeklyDistance.toFixed(1)} km
                  </span>
                </div>
                <span className="text-[12px] font-medium text-on-surface-variant tabular-nums">
                  Avg {avgDailyDistance.toFixed(1)} km / day
                </span>
              </button>
            </div>
          </div>

          {/* Persistent Refresh Notice if session requires refresh */}
          {health.connected && health.needsTokenRefresh && (
            <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="material-symbols-outlined text-[20px] text-primary shrink-0">
                  directions_walk
                </span>
                <p className="text-[13px] text-on-surface leading-snug">
                  Tap refresh to pull your latest live step count since your last visit.
                </p>
              </div>
              <button
                type="button"
                onClick={onSyncHealthNow}
                disabled={health.syncing}
                className="min-h-[40px] px-4 rounded-xl bg-primary text-on-primary text-[12px] font-semibold shrink-0 disabled:opacity-60"
              >
                {health.syncing ? 'Refreshing...' : 'Refresh Sync'}
              </button>
            </div>
          )}

          {/* Create or Join a Game — Live Homescreen Hub */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
            <section className="lg:col-span-6 bg-surface-container-lowest rounded-[1.75rem] p-5 sm:p-6 shadow-sm border border-outline-variant/25 flex flex-col justify-between gap-4">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
                  Start New Challenge
                </span>
                <h2 className="font-display text-[20px] font-bold text-on-surface mt-1">
                  Create a live walking game
                </h2>
                <p className="text-[13px] text-on-surface-variant mt-1 leading-relaxed">
                  Set your daily step target (3,000+), stake in XLM or USDC, and share your invite
                  code with friends or open the pool to new walkers.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenCreateChallenge}
                  className="min-h-[46px] px-5 py-2.5 rounded-full bg-primary text-on-primary text-[14px] font-semibold shadow-sm hover:opacity-95 inline-flex items-center gap-2"
                >
                  <span className="material-symbols-outlined text-[18px]">add_circle</span>
                  <span>Create a Game</span>
                </button>
                <span className="text-[12px] text-on-surface-variant">
                  90% winners · 10% dev fee
                </span>
              </div>
            </section>

            <section className="lg:col-span-6 bg-surface-container-lowest rounded-[1.75rem] p-5 sm:p-6 shadow-sm border border-outline-variant/25 flex flex-col justify-between gap-4">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                  Join With Code
                </span>
                <h2 className="font-display text-[20px] font-bold text-on-surface mt-1">
                  Join a friend’s game
                </h2>
                <p className="text-[13px] text-on-surface-variant mt-1">
                  Paste an invite code (e.g. STEP-5D-A1B2) to inspect the pool rules and stake.
                </p>
              </div>

              <form onSubmit={handleInviteSubmit} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={inviteInput}
                  onChange={(e) => {
                    setInviteInput(e.target.value);
                    setInviteLookupError(null);
                  }}
                  placeholder="Enter invite code (STEP-...)"
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-surface-container-low border border-outline-variant/40 font-mono-num text-[14px] uppercase text-on-surface focus:outline-2 focus:outline-primary"
                />
                <button
                  type="submit"
                  disabled={!inviteInput.trim() || inviteLookupBusy}
                  className="min-h-[46px] px-5 rounded-xl bg-primary text-on-primary text-[14px] font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  {inviteLookupBusy ? 'Looking up...' : 'Find Game'}
                </button>
              </form>

              {inviteLookupError && (
                <p className="text-[12px] font-medium text-error">{inviteLookupError}</p>
              )}
            </section>
          </div>

          {/* Your Active Game OR Open Live Games */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
            {primaryVault && primarySettlement ? (
              <div
                onClick={() => {
                  if (!blurred) onInspectVault(primaryVault);
                }}
                role={blurred ? undefined : 'button'}
                tabIndex={blurred ? undefined : 0}
                onKeyDown={(e) => {
                  if (!blurred && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onInspectVault(primaryVault);
                  }
                }}
                className="lg:col-span-6 bg-surface-container-lowest rounded-[1.75rem] p-5 sm:p-6 shadow-sm border border-outline-variant/25 flex items-center justify-between gap-4 cursor-pointer hover:shadow-md transition-shadow"
              >
                <div className="flex flex-col gap-2 min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-primary">
                    <span>Your Active Safe</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      Day {primaryVault.currentDay}/{primaryVault.durationDays}
                    </span>
                  </div>
                  <h2 className="font-display text-[18px] sm:text-[20px] leading-snug font-bold text-on-surface truncate">
                    {primaryVault.title}
                  </h2>
                  <p className="text-[13px] text-on-surface-variant tabular-nums">
                    {primaryCompletedDays}/{primaryVault.durationDays} days locked · $
                    {primarySettlement.dailySliceUsdc.toFixed(2)}/day
                  </p>
                  <div className="w-full h-2.5 bg-surface-container-high rounded-full overflow-hidden mt-1">
                    <div
                      className="h-full bg-primary-container rounded-full transition-all duration-500"
                      style={{ width: `${primaryVaultPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[12px] text-on-surface-variant pt-1 tabular-nums">
                    <span>
                      {primaryVault.roster.length}{' '}
                      {primaryVault.roster.length === 1 ? 'player' : 'players'} · Code{' '}
                      <strong className="font-mono-num text-on-surface">
                        {primaryVault.inviteCode}
                      </strong>
                    </span>
                    <span className="font-semibold text-primary">Details →</span>
                  </div>
                </div>
                <SafeVaultGraphic
                  vault={primaryVault}
                  size="medium"
                  showLabel={true}
                  className="shrink-0"
                />
              </div>
            ) : (
              <div className="lg:col-span-6 bg-surface-container-lowest rounded-[1.75rem] p-5 sm:p-6 shadow-sm border border-outline-variant/25 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-[18px] font-bold text-on-surface">
                      Open Live Games
                    </h2>
                    <p className="text-[12px] text-on-surface-variant mt-0.5">
                      Public pools ready for new players
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('milestone-vaults')}
                    className="min-h-[36px] px-3 rounded-lg bg-surface-container-low hover:bg-surface-container text-[12px] font-semibold text-primary shrink-0"
                  >
                    All Games
                  </button>
                </div>

                {openGamesToJoin.length === 0 ? (
                  <div className="rounded-2xl bg-surface-container-low p-5 text-center flex flex-col items-center gap-2">
                    <span className="material-symbols-outlined text-[26px] text-on-surface-variant">
                      directions_run
                    </span>
                    <div className="text-[14px] font-semibold text-on-surface">
                      No open games yet
                    </div>
                    <p className="text-[12px] text-on-surface-variant max-w-xs">
                      Create the first live walking challenge and share the invite link with your
                      friends.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-outline-variant/25">
                    {openGamesToJoin.slice(0, 3).map((game) => (
                      <div
                        key={game.id}
                        className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold text-on-surface truncate">
                            {game.title}
                          </div>
                          <div className="text-[12px] text-on-surface-variant tabular-nums">
                            {game.durationDays}d · {game.dailyStepTarget.toLocaleString()} steps/day ·{' '}
                            ${game.depositUsdc} ({game.stakeAsset}) · {game.roster.length}{' '}
                            {game.roster.length === 1 ? 'player' : 'players'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onInspectVault(game)}
                          className="px-3.5 py-1.5 rounded-full bg-primary text-on-primary text-[12px] font-semibold shrink-0"
                        >
                          Inspect &amp; Join
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Weekly Cadence Scroller */}
            <div className="lg:col-span-6 bg-surface-container-lowest rounded-[1.75rem] p-5 sm:p-6 shadow-sm border border-outline-variant/25 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-[17px] font-bold text-on-surface">
                    7-Day Step Cadence
                  </h2>
                  <p className="text-[12px] text-on-surface-variant tabular-nums mt-0.5">
                    {activeDay
                      ? `${activeDay.day}, ${activeDay.date} · ${activeDay.steps.toLocaleString()} steps · ${activeDay.cadenceSpm} spm`
                      : 'Sync fitness telemetry to view 7-day cadence'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('activity-insights')}
                  className="min-h-[36px] px-3 rounded-lg bg-surface-container-low hover:bg-surface-container text-[12px] font-semibold text-primary shrink-0"
                >
                  Details
                </button>
              </div>

              <div className="flex items-end justify-between gap-2 h-24 pt-2">
                {weeklyCadence.map((dayItem, idx) => {
                  const heightPct =
                    dayItem.steps > 0
                      ? Math.max(18, Math.round((dayItem.steps / maxWeeklySteps) * 100))
                      : 8;
                  const isToday = idx === weeklyCadence.length - 1;
                  const isSelected = idx === selectedDayIndex;
                  return (
                    <button
                      key={`${dayItem.day}-${dayItem.date}-${idx}`}
                      type="button"
                      onClick={() => setSelectedDayIndex(idx)}
                      aria-label={`${dayItem.day}: ${dayItem.steps.toLocaleString()} steps`}
                      className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 group min-w-[36px]"
                    >
                      <span
                        className={`w-full max-w-[26px] rounded-md transition-all duration-150 ${
                          dayItem.steps === 0
                            ? 'bg-surface-container-high'
                            : isToday
                              ? 'bg-secondary-container'
                              : isSelected
                                ? 'bg-primary'
                                : 'bg-primary-container/45 group-hover:bg-primary-container/75'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                      <span
                        className={`text-[11px] leading-none ${
                          isSelected || isToday
                            ? 'font-bold text-on-surface'
                            : 'font-medium text-on-surface-variant'
                        }`}
                      >
                        {dayItem.day.slice(0, 3)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Bottom Section: Real Synced Step Activity & Wallet Proof */}
          {!blurred && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
              <div className="lg:col-span-8 bg-surface-container-lowest rounded-[1.75rem] p-5 sm:p-6 shadow-sm border border-outline-variant/25 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-[17px] font-bold text-on-surface">
                      Synced Step Activity
                    </h3>
                    <p className="text-[12px] text-on-surface-variant">
                      Live days pulled from Google Fit, Fitbit, or Health Connect
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('activity-insights')}
                    className="min-h-[36px] px-3 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface text-[12px] font-semibold transition-colors shrink-0"
                  >
                    View All
                  </button>
                </div>

                {sessions.length === 0 ? (
                  <div className="py-6 text-center text-[13px] text-on-surface-variant">
                    No step days with recorded movement in this 7-day window yet. Walk or click Sync
                    Health above to update.
                  </div>
                ) : (
                  <div className="divide-y divide-outline-variant/30">
                    {sessions.slice(0, 3).map((session) => (
                      <div
                        key={session.id}
                        className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={health.userPhotoUrl || DEFAULT_USER_AVATAR}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-full object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-[14px] font-semibold text-on-surface truncate">
                              {session.title}
                            </div>
                            <div className="text-[12px] text-on-surface-variant flex items-center gap-1.5 flex-wrap">
                              <span>{session.type}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {session.dateLabel} · {session.timeLabel}
                              </span>
                            </div>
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
                )}
              </div>

              <div className="lg:col-span-4 bg-surface-container-lowest rounded-[1.75rem] p-5 sm:p-6 shadow-sm border border-outline-variant/25 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-[17px] font-bold text-on-surface">
                    Latest Proof Reference
                  </h3>
                  {latestSession && (
                    <button
                      type="button"
                      onClick={handleCopyHash}
                      className="min-h-[36px] px-2 text-[12px] font-semibold text-primary hover:underline"
                    >
                      {copiedHash ? 'Copied' : 'Copy'}
                    </button>
                  )}
                </div>
                <p className="text-[13px] text-on-surface-variant font-mono-num break-all">
                  {latestSession?.attestationHash ?? 'Awaiting synced activity'}
                </p>
                <div className="text-[12px] text-on-surface-variant">
                  Wallet{' '}
                  <span className="font-mono-num text-on-surface">
                    {wallet.connected ? formatShortStellarAddress(wallet.fullAddress) : 'disconnected'}
                  </span>{' '}
                  ·{' '}
                  <span className="font-semibold text-primary">
                    {health.connected ? 'Live fitness stream active' : 'Connect Health to verify'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

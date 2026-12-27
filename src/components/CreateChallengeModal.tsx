import React, { useEffect, useState } from 'react';
import { StakeAsset, WalletState } from '../types/stepvault';
import { usdcToXlm, xlmToUsdc } from '../lib/stellarPricing';

interface CreateChallengeModalProps {
  isOpen: boolean;
  wallet: WalletState;
  xlmPriceUsd: number;
  xlmPriceSource: 'live' | 'reference';
  onClose: () => void;
  onCreateChallenge: (payload: {
    title: string;
    depositUsdc: number;
    stakeAsset: StakeAsset;
    durationDays: number;
    dailyStepTarget: number;
    visibility: 'friends' | 'public';
  }) => void;
}

const MIN_DAILY_STEPS = 3000;

export const CreateChallengeModal: React.FC<CreateChallengeModalProps> = ({
  isOpen,
  wallet,
  xlmPriceUsd,
  xlmPriceSource,
  onClose,
  onCreateChallenge,
}) => {
  const [title, setTitle] = useState('5-Day Simple Stride Club');
  const [stakeAsset, setStakeAsset] = useState<StakeAsset>('XLM');
  const [depositUsdc, setDepositUsdc] = useState<number>(5);
  const [depositInputStr, setDepositInputStr] = useState<string>(() =>
    String(usdcToXlm(5, xlmPriceUsd))
  );
  const [durationDays, setDurationDays] = useState<number>(5);
  const [dailyStepTarget, setDailyStepTarget] = useState<number>(3000);
  const [visibility, setVisibility] = useState<'friends' | 'public'>('friends');

  useEffect(() => {
    if (!isOpen) return;
    setDepositInputStr(
      stakeAsset === 'XLM'
        ? String(usdcToXlm(depositUsdc, xlmPriceUsd))
        : String(Number(depositUsdc.toFixed(2)))
    );
  }, [isOpen, stakeAsset, xlmPriceUsd]);

  if (!isOpen) return null;

  const safeDepositUsd = Number.isFinite(depositUsdc) && depositUsdc > 0 ? depositUsdc : 0;
  const safeDuration = Math.max(2, Math.min(60, Math.round(durationDays || 2)));
  const xlmEquivalent = usdcToXlm(safeDepositUsd, xlmPriceUsd);
  const dailySliceUsd = safeDepositUsd / safeDuration;
  const dailySliceXlm = usdcToXlm(dailySliceUsd, xlmPriceUsd);
  const oneMissCreatorUsd = dailySliceUsd * 0.1;
  const oneMissWinnerPoolUsd = dailySliceUsd * 0.9;
  const oneMissRefundUsd = Math.max(0, safeDepositUsd - dailySliceUsd);

  const hasValidSteps = Number.isFinite(dailyStepTarget) && dailyStepTarget >= MIN_DAILY_STEPS;
  const hasBalance =
    stakeAsset === 'USDC'
      ? safeDepositUsd <= wallet.usdcBalance
      : xlmEquivalent <= wallet.xlmBalance;
  const canSubmit =
    Boolean(title.trim()) && safeDepositUsd >= 1 && hasValidSteps && hasBalance;

  const handleSelectAsset = (nextAsset: StakeAsset) => {
    setStakeAsset(nextAsset);
    setDepositInputStr(
      nextAsset === 'XLM'
        ? String(usdcToXlm(safeDepositUsd, xlmPriceUsd))
        : String(Number(safeDepositUsd.toFixed(2)))
    );
  };

  const handlePresetUsd = (amtUsd: number) => {
    setDepositUsdc(amtUsd);
    setDepositInputStr(
      stakeAsset === 'XLM' ? String(usdcToXlm(amtUsd, xlmPriceUsd)) : String(amtUsd)
    );
  };

  const handleDepositInputChange = (rawStr: string) => {
    setDepositInputStr(rawStr);
    const rawVal = Number(rawStr);
    if (!rawStr.trim() || Number.isNaN(rawVal) || rawVal < 0) {
      setDepositUsdc(0);
      return;
    }
    if (stakeAsset === 'XLM') {
      setDepositUsdc(xlmToUsdc(rawVal, xlmPriceUsd));
    } else {
      setDepositUsdc(rawVal);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onCreateChallenge({
      title: title.trim(),
      depositUsdc: safeDepositUsd,
      stakeAsset,
      durationDays: safeDuration,
      dailyStepTarget: Math.round(dailyStepTarget),
      visibility,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-on-surface/25 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-challenge-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg bg-surface-container-lowest rounded-[2rem] shadow-xl p-6 sm:p-8 flex flex-col gap-5 my-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="create-challenge-title"
              className="font-display text-[20px] font-semibold text-on-surface"
            >
              Create Walking Challenge
            </h2>
            <p className="text-[13px] text-on-surface-variant mt-0.5">
              Stake with USDC or native XLM (USD equivalent). Minimum 3,000 steps/day for a simple
              stride.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-9 h-9 rounded-full bg-surface-container-low hover:bg-surface-container flex items-center justify-center text-on-surface-variant shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[13px] font-semibold text-on-surface">Challenge Name</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            className="w-full px-4 py-2.5 rounded-2xl bg-surface-container-low text-[14px] text-on-surface focus:outline-2 focus:outline-primary"
          />
        </div>

        {/* Stellar Asset Selector: USDC vs XLM */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[13px] font-semibold text-on-surface">
              Stellar Stake Asset
            </label>
            <span className="text-[11px] font-medium text-on-surface-variant tabular-nums">
              1 XLM ≈ ${xlmPriceUsd.toFixed(4)} USD ({xlmPriceSource})
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 p-1 bg-surface-container-low rounded-full">
            <button
              type="button"
              onClick={() => handleSelectAsset('XLM')}
              className={`py-2 px-3 rounded-full text-[13px] font-semibold transition-colors whitespace-nowrap ${
                stakeAsset === 'XLM'
                  ? 'bg-surface-container-lowest text-primary shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              XLM (USD Equivalent)
            </button>
            <button
              type="button"
              onClick={() => handleSelectAsset('USDC')}
              className={`py-2 px-3 rounded-full text-[13px] font-semibold transition-colors whitespace-nowrap ${
                stakeAsset === 'USDC'
                  ? 'bg-surface-container-lowest text-primary shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              USDC (Stellar)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-semibold text-on-surface">
              {stakeAsset === 'XLM' ? 'Deposit (XLM)' : 'Deposit (USDC)'}
            </label>
            <input
              type="number"
              min={stakeAsset === 'XLM' ? usdcToXlm(1, xlmPriceUsd) : 1}
              step="any"
              value={depositInputStr}
              onChange={(e) => handleDepositInputChange(e.target.value)}
              required
              className="w-full px-4 py-2.5 rounded-2xl bg-surface-container-low font-mono-num text-[15px] font-semibold text-on-surface focus:outline-2 focus:outline-primary"
            />
            <div className="text-[11px] text-on-surface-variant tabular-nums">
              {stakeAsset === 'XLM'
                ? `Equivalent to $${safeDepositUsd.toFixed(2)} USDC`
                : `Or ≈ ${xlmEquivalent.toFixed(2)} XLM`}
            </div>
            <div className="flex items-center gap-1.5">
              {[5, 10, 20].map((amtUsd) => (
                <button
                  key={amtUsd}
                  type="button"
                  onClick={() => handlePresetUsd(amtUsd)}
                  className={`flex-1 py-1 rounded-full text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                    Math.abs(safeDepositUsd - amtUsd) < 0.05
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-low text-on-surface-variant'
                  }`}
                >
                  {stakeAsset === 'XLM' ? `${usdcToXlm(amtUsd, xlmPriceUsd)} XLM` : `$${amtUsd}`}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-semibold text-on-surface">Duration (Days)</label>
            <input
              type="number"
              min={2}
              max={60}
              step={1}
              value={durationDays}
              onChange={(e) => setDurationDays(Number(e.target.value))}
              required
              className="w-full px-4 py-2.5 rounded-2xl bg-surface-container-low font-mono-num text-[15px] font-semibold text-on-surface focus:outline-2 focus:outline-primary"
            />
            <div className="text-[11px] text-on-surface-variant tabular-nums">
              Split evenly into {durationDays} daily slices
            </div>
            <div className="flex items-center gap-1.5">
              {[5, 7, 14].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDurationDays(d)}
                  className={`flex-1 py-1 rounded-full text-[11px] font-semibold tabular-nums ${
                    durationDays === d
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-low text-on-surface-variant'
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Daily Step Goal (3,000 minimum simple stride) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-semibold text-on-surface">
              Daily Step Goal (Min 3,000)
            </label>
            <input
              type="number"
              min={MIN_DAILY_STEPS}
              max={50000}
              step={500}
              value={dailyStepTarget}
              onChange={(e) => setDailyStepTarget(Number(e.target.value))}
              required
              className="w-full px-4 py-2.5 rounded-2xl bg-surface-container-low font-mono-num text-[14px] font-semibold text-on-surface focus:outline-2 focus:outline-primary"
            />
            <div className="flex items-center gap-1.5">
              {[3000, 5000, 8000, 10000].map((steps) => (
                <button
                  key={steps}
                  type="button"
                  onClick={() => setDailyStepTarget(steps)}
                  className={`flex-1 py-1 rounded-full text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                    dailyStepTarget === steps
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-low text-on-surface-variant'
                  }`}
                >
                  {steps === 3000 ? '3k Stride' : `${steps / 1000}k`}
                </button>
              ))}
            </div>
            {!hasValidSteps && (
              <span className="text-[11px] font-medium text-error">
                Minimum daily goal is 3,000 steps.
              </span>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-semibold text-on-surface">Player Access</label>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as 'friends' | 'public')}
              className="w-full px-4 py-2.5 rounded-2xl bg-surface-container-low text-[14px] text-on-surface focus:outline-2 focus:outline-primary"
            >
              <option value="friends">Friends &amp; Invite Link</option>
              <option value="public">Open — Meet New Walkers</option>
            </select>
            <span className="text-[11px] text-on-surface-variant">
              Invite friends or match with community walkers.
            </span>
          </div>
        </div>

        {/* Live Daily Split & 10%/90% Preview */}
        <div className="bg-primary-fixed/35 rounded-2xl p-4 space-y-1.5 text-[13px] text-on-primary-fixed tabular-nums">
          <div className="flex items-center justify-between font-semibold">
            <span>Each Day Value</span>
            <span>
              {stakeAsset === 'XLM'
                ? `${dailySliceXlm.toFixed(2)} XLM (~$${dailySliceUsd.toFixed(2)}) / day`
                : `$${dailySliceUsd.toFixed(2)} / day (${durationDays} days)`}
            </span>
          </div>
          <div className="text-[12px] text-on-primary-fixed-variant leading-relaxed">
            If a player misses 1 day:{' '}
            <strong>
              {stakeAsset === 'XLM'
                ? `${usdcToXlm(oneMissRefundUsd, xlmPriceUsd).toFixed(2)} XLM ($${oneMissRefundUsd.toFixed(2)})`
                : `$${oneMissRefundUsd.toFixed(2)}`}
            </strong>{' '}
            returns on completing the remaining {Math.max(0, durationDays - 1)} days, while{' '}
            <strong>
              {stakeAsset === 'XLM'
                ? `${dailySliceXlm.toFixed(2)} XLM ($${dailySliceUsd.toFixed(2)})`
                : `$${dailySliceUsd.toFixed(2)}`}
            </strong>{' '}
            forfeits (<strong>${oneMissWinnerPoolUsd.toFixed(2)}</strong> 90% winners ·{' '}
            <strong>${oneMissCreatorUsd.toFixed(2)}</strong> 10% creator dev fee). Includes an extra{' '}
            <strong>24h sync window</strong> after Day {durationDays} ends before payouts settle.
          </div>
        </div>

        {!hasBalance && (
          <div className="text-[12px] font-medium text-error">
            Insufficient {stakeAsset} balance for this deposit. Switch asset or lower the deposit.
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[12px] text-on-surface-variant tabular-nums">
            Balance:{' '}
            {stakeAsset === 'XLM'
              ? `${wallet.xlmBalance.toFixed(2)} XLM`
              : `${wallet.usdcBalance.toFixed(2)} USDC`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-full bg-surface-container-low hover:bg-surface-container text-[14px] font-semibold text-on-surface"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="px-5 py-2.5 rounded-full bg-primary text-on-primary text-[14px] font-semibold shadow-sm hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
            >
              {stakeAsset === 'XLM'
                ? `Launch & Stake ${xlmEquivalent.toFixed(2)} XLM`
                : `Launch & Stake $${safeDepositUsd.toFixed(2)}`}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

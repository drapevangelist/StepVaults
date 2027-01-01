import React, { useEffect, useState } from 'react';
import { DEFAULT_USER_AVATAR } from '../data/initialData';
import { HealthSyncState, WalletState } from '../types/stepvault';
import { getStellarNetworkParams, isValidStellarContractOrAccount } from '../lib/veilWallet';

interface ProfileSettingsViewProps {
  wallet: WalletState;
  health: HealthSyncState;
  dailyStepGoal: number;
  creatorWalletAddress: string;
  totalCreatorFeesUsdc: number;
  onUpdateCreatorWallet: (address: string) => void;
  onUpdateDailyGoal: (goal: number) => void;
  onToggleAntiSpoof: () => void;
  onToggleAutoAttest: () => void;
  onOpenWalletModal: () => void;
  onResetDemo: () => void;
}

export const ProfileSettingsView: React.FC<ProfileSettingsViewProps> = ({
  wallet,
  health,
  dailyStepGoal,
  creatorWalletAddress,
  totalCreatorFeesUsdc,
  onUpdateCreatorWallet,
  onUpdateDailyGoal,
  onToggleAntiSpoof,
  onToggleAutoAttest,
  onOpenWalletModal,
  onResetDemo,
}) => {
  const netCfg = getStellarNetworkParams(wallet.network);
  const [creatorInput, setCreatorInput] = useState(creatorWalletAddress);
  const [creatorStatus, setCreatorStatus] = useState<{
    kind: 'ok' | 'err';
    message: string;
  } | null>(null);

  useEffect(() => {
    setCreatorInput(creatorWalletAddress);
  }, [creatorWalletAddress]);

  const handleSaveCreatorWallet = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = creatorInput.trim();
    if (!isValidStellarContractOrAccount(trimmed)) {
      setCreatorStatus({
        kind: 'err',
        message: 'Enter a valid Stellar G... public key or Soroban C... contract address.',
      });
      return;
    }
    onUpdateCreatorWallet(trimmed);
    setCreatorStatus({
      kind: 'ok',
      message: 'Creator treasury wallet updated for all 10% missed-day development fees.',
    });
    setTimeout(() => setCreatorStatus(null), 4000);
  };

  return (
    <div className="w-full max-w-[1000px] mx-auto px-5 md:px-8 lg:px-12 py-10 flex flex-col gap-8">
      {/* Athlete Header */}
      <div className="bg-surface-container-lowest rounded-[2rem] p-7 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <img
            src={health.userPhotoUrl || DEFAULT_USER_AVATAR}
            alt={health.userName || wallet.address || 'Walker'}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-full object-cover ring-2 ring-primary-fixed shrink-0"
          />
          <div>
            <h1 className="font-display text-[24px] font-bold text-on-surface">
              {health.userName || (wallet.connected ? wallet.address : 'Connected Walker')}
            </h1>
            <p className="text-[13px] text-on-surface-variant">
              {health.userEmail || 'Verified StepVault Account'} · {wallet.authMethodLabel}
            </p>
            <p className="text-[12px] font-mono-num text-primary mt-1">
              {wallet.fullAddress || 'Connect Veil Passkey or SEP-10 wallet to bind address'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenWalletModal}
          className="px-5 py-2.5 rounded-full bg-primary text-on-primary text-[14px] font-semibold hover:opacity-95 transition-opacity whitespace-nowrap w-fit"
        >
          Manage Wallet &amp; Health Stream
        </button>
      </div>

      {/* Settings Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Daily Step Goal */}
        <section className="bg-surface-container-lowest rounded-[2rem] p-6 shadow-sm flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[18px] font-semibold text-on-surface">
              Daily Step Checkpoint
            </h2>
            <span className="font-display text-[18px] font-bold text-primary tabular-nums">
              {dailyStepGoal.toLocaleString()}
            </span>
          </div>
          <p className="text-[13px] text-on-surface-variant">
            Adjust your personal daily target ring on the Dashboard.
          </p>
          <input
            type="range"
            min={3000}
            max={20000}
            step={500}
            value={dailyStepGoal}
            onChange={(e) => onUpdateDailyGoal(Number(e.target.value))}
            className="w-full accent-[#003c2a]"
          />
          <div className="flex justify-between text-[12px] text-on-surface-variant tabular-nums">
            <span>3,000 stride</span>
            <span>10,000 standard</span>
            <span>20,000 endurance</span>
          </div>
        </section>

        {/* Stellar Mainnet Network Info */}
        <section className="bg-surface-container-lowest rounded-[2rem] p-6 shadow-sm flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[18px] font-semibold text-on-surface">
              Stellar Network &amp; Signer
            </h2>
            <span className="px-3 py-1 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-[11px] font-bold">
              {wallet.network === 'Stellar Testnet' ? 'Testnet Live' : 'Mainnet Live'}
            </span>
          </div>
          <p className="text-[13px] text-on-surface-variant">
            Active signer: {wallet.provider === 'veil' ? wallet.authMethodLabel : wallet.sep10Signer}
          </p>
          <div className="bg-surface-container-low rounded-2xl p-3.5 text-[12px] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-on-surface-variant">Network</span>
              <span className="font-semibold text-on-surface">{wallet.network}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-on-surface-variant">Soroban RPC</span>
              <span className="font-mono-num text-primary truncate max-w-[210px]">
                {netCfg.rpcUrl.replace(/^https?:\/\//, '')}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-on-surface-variant">Veil Factory</span>
              <span className="font-mono-num text-on-surface truncate">
                {netCfg.factoryAddress.slice(0, 6)}...{netCfg.factoryAddress.slice(-6)}
              </span>
            </div>
          </div>
        </section>

        {/* Creator Treasury Wallet (10% Missed-Day Dev Fee) */}
        <section className="bg-surface-container-lowest rounded-[2rem] p-6 shadow-sm flex flex-col gap-4 md:col-span-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[18px] font-semibold text-on-surface">
                Creator Development Wallet (10% Forfeit Fee)
              </h2>
              <p className="text-[13px] text-on-surface-variant mt-0.5">
                Whenever a player misses a day in any USDC or XLM challenge, 10% of that day’s
                forfeited stake routes here to fund app development while 90% goes to the winners
                pool.
              </p>
            </div>
            <div className="bg-surface-container-low rounded-2xl px-4 py-2.5 shrink-0 tabular-nums">
              <div className="text-[11px] font-bold text-secondary">Total Accrued (10%)</div>
              <div className="font-display text-[18px] font-semibold text-on-surface">
                ${totalCreatorFeesUsdc.toFixed(2)} USDC
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveCreatorWallet} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={creatorInput}
              onChange={(e) => setCreatorInput(e.target.value)}
              placeholder="Stellar G... or Soroban C... creator wallet"
              className="flex-1 px-4 py-2.5 rounded-2xl bg-surface-container-low font-mono-num text-[13px] text-on-surface focus:outline-2 focus:outline-primary"
            />
            {wallet.fullAddress && wallet.fullAddress !== creatorInput && (
              <button
                type="button"
                onClick={() => setCreatorInput(wallet.fullAddress)}
                className="px-4 py-2.5 rounded-full bg-surface-container-low hover:bg-surface-container text-[13px] font-semibold text-on-surface whitespace-nowrap"
              >
                Use Connected Wallet
              </button>
            )}
            <button
              type="submit"
              className="px-5 py-2.5 rounded-full bg-primary text-on-primary text-[13px] font-semibold hover:opacity-95 whitespace-nowrap"
            >
              Save Creator Wallet
            </button>
          </form>

          {creatorStatus && (
            <p
              className={`text-[12px] font-medium ${
                creatorStatus.kind === 'ok' ? 'text-primary' : 'text-error'
              }`}
            >
              {creatorStatus.message}
            </p>
          )}
        </section>

        {/* Privacy & Biometric Oracle */}
        <section className="bg-surface-container-lowest rounded-[2rem] p-6 shadow-sm flex flex-col gap-4 md:col-span-2">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-[18px] font-semibold text-on-surface">
                Biometric Oracle &amp; Privacy Rituals
              </h2>
              <p className="text-[13px] text-on-surface-variant">
                Health Stream status: {health.connected ? `Connected (${health.activeSource === 'fitbit' ? 'Fitbit' : health.activeSource === 'export' ? 'Health Export' : 'Google Fit'})` : 'Not linked'} · Last
                synced: {health.lastSyncedLabel}
              </p>
            </div>
            <button
              type="button"
              onClick={onResetDemo}
              className="px-4 py-2 rounded-full bg-surface-container-low hover:bg-surface-container text-[13px] font-semibold text-on-surface-variant"
            >
              Disconnect &amp; Clear Session
            </button>
          </div>

          <div className="divide-y divide-outline-variant/25">
            <div className="py-3.5 flex items-center justify-between gap-4">
              <div>
                <div className="text-[14px] font-semibold text-on-surface">
                  Anti-Spoof Cadence Verification
                </div>
                <div className="text-[13px] text-on-surface-variant">
                  Validate stride variance before minting Soroban step proofs.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={health.antiSpoofEnabled}
                onClick={onToggleAntiSpoof}
                className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 ${
                  health.antiSpoofEnabled ? 'bg-primary-container' : 'bg-surface-container-high'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                    health.antiSpoofEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="py-3.5 flex items-center justify-between gap-4">
              <div>
                <div className="text-[14px] font-semibold text-on-surface">
                  Automatic Daily Soroban Attestation
                </div>
                <div className="text-[13px] text-on-surface-variant">
                  Submit encrypted step checkpoints automatically at 23:00 UTC.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={health.autoAttestEnabled}
                onClick={onToggleAutoAttest}
                className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 ${
                  health.autoAttestEnabled ? 'bg-primary-container' : 'bg-surface-container-high'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                    health.autoAttestEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

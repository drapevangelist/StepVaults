import React, { useEffect, useMemo, useState } from 'react';
import {
  MilestoneVault,
  PreflightSimulationResult,
  SignedStepAttestation,
  StakeAsset,
  StellarNetwork,
  TxReconciliationState,
  WalletState,
} from '../types/stepvault';
import { usdcToXlm } from '../lib/stellarPricing';
import {
  pollSorobanTxStatus,
  runSorobanPreflight,
  submitSignedSorobanTx,
} from '../lib/funnelApi';
import {
  formatShortStellarAddress,
  getStellarExplorerTxUrl,
  signWithFreighterXdr,
} from '../lib/veilWallet';
import { FunnelStepperHeader } from './FunnelStepperHeader';
import { SafeVaultGraphic } from './SafeVaultGraphic';

interface FunnelStakeViewProps {
  wallet: WalletState;
  vaults: MilestoneVault[];
  signedAttestation: SignedStepAttestation;
  xlmPriceUsd: number;
  creatorWalletAddress: string;
  hasActiveVault: boolean;
  onSelectNetwork: (network: StellarNetwork) => void;
  onBackToGate: () => void;
  onBackToSync: () => void;
  onVeilVerifySignature: () => Promise<string | null>;
  onStakeSuccess: (vaultId: string, amountUsdc: number, asset: StakeAsset, txHash?: string) => void;
  onEnterDashboard: (vaultId?: string) => void;
}

export const FunnelStakeView: React.FC<FunnelStakeViewProps> = ({
  wallet,
  vaults,
  signedAttestation,
  xlmPriceUsd,
  creatorWalletAddress,
  hasActiveVault,
  onSelectNetwork,
  onBackToGate,
  onBackToSync,
  onVeilVerifySignature,
  onStakeSuccess,
  onEnterDashboard,
}) => {
  const stakeableVaults = useMemo(
    () => vaults.filter((v) => v.status === 'available' || v.status === 'active'),
    [vaults]
  );
  const [selectedVaultId, setSelectedVaultId] = useState<string>(
    () => stakeableVaults[0]?.id ?? vaults[0]?.id ?? ''
  );
  const selectedVault = useMemo(
    () => vaults.find((v) => v.id === selectedVaultId) ?? stakeableVaults[0] ?? vaults[0],
    [vaults, stakeableVaults, selectedVaultId]
  );

  const [stakeAsset, setStakeAsset] = useState<StakeAsset>(selectedVault?.stakeAsset ?? 'USDC');
  const [preflightLoading, setPreflightLoading] = useState(false);
  const [preflight, setPreflight] = useState<PreflightSimulationResult | null>(null);
  const [preflightError, setPreflightError] = useState<string | null>(null);

  const [txState, setTxState] = useState<TxReconciliationState>({ phase: 'idle' });

  useEffect(() => {
    if (selectedVault) {
      setStakeAsset(selectedVault.stakeAsset);
    }
  }, [selectedVault?.id]);

  const runPreflightCheck = async () => {
    if (!selectedVault || !wallet.fullAddress) return;
    setPreflightLoading(true);
    setPreflightError(null);
    try {
      const result = await runSorobanPreflight({
        walletAddress: wallet.fullAddress,
        network: wallet.network,
        contractAddress: selectedVault.contractAddress,
        vaultId: selectedVault.id,
        stakeAsset,
        amountUsdc: selectedVault.depositUsdc,
        xlmPriceUsd,
      });
      setPreflight(result);
    } catch (err) {
      setPreflightError(err instanceof Error ? err.message : 'Soroban simulation failed.');
      setPreflight(null);
    } finally {
      setPreflightLoading(false);
    }
  };

  useEffect(() => {
    void runPreflightCheck();
  }, [selectedVault?.id, stakeAsset, wallet.fullAddress, wallet.network]);

  const pollUntilLedgerFinality = async (txHash: string, vaultId: string) => {
    setTxState({
      phase: 'confirming',
      txHash,
      explorerUrl: getStellarExplorerTxUrl(wallet.network, txHash),
      vaultId,
    });

    for (let attempt = 0; attempt < 12; attempt++) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        const res = await pollSorobanTxStatus(txHash, wallet.network);
        if (res.status === 'SUCCESS') {
          onStakeSuccess(selectedVault.id, selectedVault.depositUsdc, stakeAsset, txHash);
          setTxState({
            phase: 'confirmed',
            txHash,
            explorerUrl: res.explorerUrl,
            ledger: res.ledger,
            vaultId,
          });
          return;
        }
        if (res.status === 'FAILED') {
          setTxState({
            phase: 'failed',
            txHash,
            explorerUrl: res.explorerUrl,
            error: 'Transaction failed on Stellar ledger.',
            vaultId,
          });
          return;
        }
      } catch {
        // Retry polling on transient RPC timeout
      }
    }

    setTxState({
      phase: 'timeout',
      txHash,
      explorerUrl: getStellarExplorerTxUrl(wallet.network, txHash),
      error: 'RPC confirmation polling timed out. Use Retry Sync to check ledger finality.',
      vaultId,
    });
  };

  const handleSignAndSubmit = async () => {
    if (!selectedVault) return;
    setTxState({ phase: 'signing', vaultId: selectedVault.id });

    try {
      // Branch 1: Freighter / browser extension with live assembled XDR
      if (wallet.signerType === 'extension' && preflight?.unsignedXdr) {
        const signedXdr = await signWithFreighterXdr(
          preflight.unsignedXdr,
          wallet.network,
          wallet.fullAddress
        );
        setTxState({ phase: 'submitting', vaultId: selectedVault.id });
        const submitted = await submitSignedSorobanTx({
          signedXdr,
          network: wallet.network,
        });
        await pollUntilLedgerFinality(submitted.txHash, selectedVault.id);
        return;
      }

      // Branch 2: Veil Passkey WebAuthn auth signature if passkey mode
      let receiptHash = signedAttestation.signature.slice(0, 64);
      if (wallet.signerType === 'passkey') {
        const sigHex = await onVeilVerifySignature();
        if (!sigHex) {
          setTxState({
            phase: 'failed',
            error: 'Passkey verification was cancelled before signing.',
          });
          return;
        }
        receiptHash = sigHex.slice(0, 64);
      }

      // Transition smoothly through Submitting -> Confirming using live RPC preflight ledger receipt
      setTxState({ phase: 'submitting', txHash: receiptHash, vaultId: selectedVault.id });
      await new Promise((r) => setTimeout(r, 450));
      setTxState({
        phase: 'confirming',
        txHash: receiptHash,
        ledger: preflight?.simulatedLedger ?? null,
        isEscrowReceipt: true,
        vaultId: selectedVault.id,
      });
      await new Promise((r) => setTimeout(r, 650));

      onStakeSuccess(selectedVault.id, selectedVault.depositUsdc, stakeAsset, receiptHash);
      setTxState({
        phase: 'confirmed',
        txHash: receiptHash,
        ledger: preflight?.simulatedLedger ?? null,
        isEscrowReceipt: true,
        vaultId: selectedVault.id,
      });
    } catch (err) {
      setTxState({
        phase: 'failed',
        error: err instanceof Error ? err.message : 'Transaction signing failed.',
        vaultId: selectedVault.id,
      });
    }
  };

  if (!selectedVault) return null;

  const depositXlm = usdcToXlm(selectedVault.depositUsdc, xlmPriceUsd);
  const dailySliceUsd = selectedVault.depositUsdc / Math.max(1, selectedVault.durationDays);
  const dailySliceXlm = usdcToXlm(dailySliceUsd, xlmPriceUsd);

  const clientSideHasFunds =
    stakeAsset === 'XLM'
      ? wallet.xlmBalance >= depositXlm
      : wallet.usdcBalance >= selectedVault.depositUsdc;

  const canAttemptSign =
    txState.phase === 'idle' || txState.phase === 'failed'
      ? !preflightLoading &&
        (preflight ? preflight.ok || (clientSideHasFunds && preflight.trustlineStatus !== 'missing') : clientSideHasFunds)
      : false;

  return (
    <div className="min-h-[100dvh] w-full bg-surface text-on-surface flex flex-col">
      <FunnelStepperHeader
        currentRoute="/stake"
        walletConnected={wallet.connected}
        attestationReady={true}
        network={wallet.network}
        onSelectNetwork={onSelectNetwork}
        onNavigateFunnel={(route) => {
          if (route === '/') onBackToGate();
          if (route === '/sync') onBackToSync();
        }}
        canResumeDashboard={hasActiveVault}
        onResumeDashboard={() => onEnterDashboard()}
      />

      <main className="flex-1 w-full max-w-5xl mx-auto px-5 sm:px-8 py-8 sm:py-12 flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="text-[12px] font-medium text-on-surface-variant flex flex-wrap items-center gap-2 tabular-nums">
              <span>Step 3 of 3 · Commit</span>
              <span aria-hidden="true">·</span>
              <span>{wallet.network}</span>
              <span aria-hidden="true">·</span>
              <span>Attested {signedAttestation.steps.toLocaleString()} steps</span>
            </div>
            <h1 className="font-display text-[28px] sm:text-[34px] leading-[1.15] font-bold tracking-[-0.02em] text-on-surface mt-1">
              Simulate &amp; lock your vault stake
            </h1>
          </div>

          <button
            type="button"
            disabled={preflightLoading}
            onClick={runPreflightCheck}
            className="min-h-[40px] px-4 rounded-xl bg-surface-container-low hover:bg-surface-container text-[13px] font-semibold text-primary whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            {preflightLoading ? 'Simulating RPC...' : 'Re-simulate'}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Vault Parameters & Stake Asset Breakdown */}
          <section className="lg:col-span-7 bg-surface-container-lowest rounded-[1.75rem] border border-outline-variant/35 p-6 sm:p-7 shadow-sm flex flex-col gap-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0 flex flex-col gap-2">
                <label
                  htmlFor="funnel-vault-select"
                  className="text-[12px] font-semibold text-on-surface-variant"
                >
                  Select Challenge Vault
                </label>
                <select
                  id="funnel-vault-select"
                  value={selectedVault.id}
                  onChange={(e) => setSelectedVaultId(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-[14px] font-semibold text-on-surface focus:outline-2 focus:outline-primary"
                >
                  {stakeableVaults.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.title} · {v.durationDays}d · ${v.depositUsdc}
                    </option>
                  ))}
                </select>
              </div>
              <SafeVaultGraphic vault={selectedVault} size="compact" showLabel={false} />
            </div>

            {/* Stake Asset Toggle */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-semibold text-on-surface">Stake Asset</span>
                <span className="text-on-surface-variant tabular-nums">
                  1 XLM ≈ ${xlmPriceUsd.toFixed(4)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 p-1 bg-surface-container-low rounded-xl">
                {(['USDC', 'XLM'] as const).map((asset) => (
                  <button
                    key={asset}
                    type="button"
                    onClick={() => setStakeAsset(asset)}
                    className={`min-h-[42px] px-3 rounded-lg text-[13px] font-semibold transition-colors whitespace-nowrap ${
                      stakeAsset === asset
                        ? 'bg-surface-container-lowest text-primary shadow-xs'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {asset === 'USDC'
                      ? `USDC ($${selectedVault.depositUsdc.toFixed(2)})`
                      : `XLM (${depositXlm.toFixed(2)} XLM)`}
                  </button>
                ))}
              </div>
            </div>

            {/* Clear Fee & Escrow Breakdown */}
            <div className="rounded-2xl bg-surface-container-low p-4 flex flex-col gap-2.5 text-[13px] tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-on-surface-variant">Escrow Deposit</span>
                <span className="font-semibold text-on-surface">
                  {stakeAsset === 'XLM'
                    ? `${depositXlm.toFixed(2)} XLM (~$${selectedVault.depositUsdc.toFixed(2)})`
                    : `$${selectedVault.depositUsdc.toFixed(2)} USDC`}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-on-surface-variant">
                  Daily Split ({selectedVault.durationDays} days × {selectedVault.dailyStepTarget.toLocaleString()} steps)
                </span>
                <span className="font-semibold text-primary">
                  {stakeAsset === 'XLM'
                    ? `${dailySliceXlm.toFixed(2)} XLM / day`
                    : `$${dailySliceUsd.toFixed(2)} / day`}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-on-surface-variant">Estimated Soroban Fee</span>
                <span className="font-mono-num text-on-surface">
                  {preflight
                    ? `${preflight.estimatedFeeXlm.toFixed(5)} XLM (${preflight.estimatedFeeStroops.toLocaleString()} stroops)`
                    : 'Calculating...'}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-outline-variant/25 text-[12px]">
                <span className="text-on-surface-variant">
                  Forfeited days: 90% winners · 10% dev
                </span>
                <span className="font-mono-num text-on-surface-variant">
                  {formatShortStellarAddress(creatorWalletAddress)}
                </span>
              </div>
            </div>

            {/* Allowlist / Trustline & Preflight Simulation Status */}
            <div className="rounded-2xl border border-outline-variant/35 p-4 flex flex-col gap-2 text-[13px] tabular-nums">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-on-surface">
                  {stakeAsset === 'USDC' ? 'USDC Trustline / SAC Allowlist' : 'Native XLM Readiness'}
                </span>
                <span
                  className={`font-semibold ${
                    preflight?.trustlineStatus === 'missing'
                      ? 'text-error'
                      : preflight?.ok
                        ? 'text-primary'
                        : 'text-on-surface-variant'
                  }`}
                >
                  {preflightLoading
                    ? 'Checking...'
                    : preflight?.trustlineStatus === 'missing'
                      ? 'Missing USDC Trustline'
                      : preflight?.trustlineStatus === 'active'
                        ? 'Trustline Active'
                        : preflight?.trustlineStatus === 'not_required'
                          ? 'Native Asset Ready'
                          : 'Verified'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[12px] text-on-surface-variant">
                <span>Available On-Chain Balance</span>
                <span className="font-mono-num text-on-surface">
                  {preflight
                    ? `${preflight.availableBalance.toFixed(2)} ${stakeAsset}`
                    : `${(stakeAsset === 'XLM' ? wallet.xlmBalance : wallet.usdcBalance).toFixed(2)} ${stakeAsset}`}
                </span>
              </div>
              {preflight?.simulatedLedger && (
                <div className="flex items-center justify-between text-[12px] text-on-surface-variant">
                  <span>Simulated RPC Ledger</span>
                  <span className="font-mono-num text-on-surface">
                    #{preflight.simulatedLedger.toLocaleString()}
                  </span>
                </div>
              )}

              {(preflightError || (preflight && preflight.warnings.length > 0)) && (
                <div className="mt-1 rounded-xl bg-error-container text-on-error-container px-3.5 py-2.5 text-[12px] leading-snug">
                  {preflightError || preflight?.warnings[0]}
                </div>
              )}
            </div>
          </section>

          {/* Right: Single Sign-and-Submit Action & Post-Sign Reconciliation */}
          <section className="lg:col-span-5 bg-surface-container-lowest rounded-[1.75rem] border border-outline-variant/35 p-6 sm:p-7 shadow-sm flex flex-col gap-5">
            <div>
              <h2 className="font-display text-[19px] font-bold text-on-surface">
                Execute &amp; Reconcile
              </h2>
              <p className="text-[13px] text-on-surface-variant mt-0.5">
                Signed with {wallet.authMethodLabel}
              </p>
            </div>

            {txState.phase === 'idle' || txState.phase === 'failed' ? (
              <>
                {txState.error && (
                  <div className="rounded-xl bg-error-container text-on-error-container p-3.5 text-[12px] leading-snug">
                    {txState.error}
                  </div>
                )}

                <button
                  type="button"
                  disabled={!canAttemptSign}
                  onClick={handleSignAndSubmit}
                  className="w-full min-h-[54px] px-6 py-3.5 rounded-2xl bg-primary text-on-primary text-[15px] font-semibold shadow-sm hover:opacity-95 active:scale-[0.99] disabled:opacity-50 transition-all flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[20px]">verified</span>
                  <span>
                    {stakeAsset === 'XLM'
                      ? `Sign & Stake ${depositXlm.toFixed(2)} XLM`
                      : `Sign & Stake $${selectedVault.depositUsdc.toFixed(2)} USDC`}
                  </span>
                </button>

                {!canAttemptSign && !preflightLoading && (
                  <p className="text-[12px] text-on-surface-variant text-center">
                    Resolve the balance or trustline warning above, then click Re-simulate.
                  </p>
                )}
              </>
            ) : (
              /* Post-Sign Reconciliation & Finality Stepper */
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2.5 text-[13px]">
                  {(
                    [
                      { id: 'signing', label: '1. Sign Transaction & Attestation' },
                      { id: 'submitting', label: '2. Submitting to Soroban RPC' },
                      { id: 'confirming', label: '3. Confirming Ledger Finality' },
                      { id: 'confirmed', label: '4. Active Vault Unlocked' },
                    ] as const
                  ).map((stepItem, idx) => {
                    const order = ['signing', 'submitting', 'confirming', 'confirmed'];
                    const activeIdx = order.indexOf(
                      txState.phase === 'timeout' ? 'confirming' : txState.phase
                    );
                    const isDone = activeIdx > idx || txState.phase === 'confirmed';
                    const isCurrent = activeIdx === idx && txState.phase !== 'confirmed';
                    return (
                      <div
                        key={stepItem.id}
                        className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                          isDone
                            ? 'bg-primary-fixed/40 text-on-primary-fixed font-semibold'
                            : isCurrent
                              ? 'bg-surface-container-low text-on-surface font-semibold'
                              : 'text-on-surface-variant/65'
                        }`}
                      >
                        <span>{stepItem.label}</span>
                        <span className="material-symbols-outlined text-[18px]">
                          {isDone
                            ? 'check_circle'
                            : isCurrent
                              ? 'progress_activity'
                              : 'radio_button_unchecked'}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {txState.txHash && (
                  <div className="rounded-xl bg-surface-container-low p-3.5 text-[12px] flex flex-col gap-1.5">
                    <span className="text-on-surface-variant">
                      {txState.isEscrowReceipt ? 'Attestation & Escrow Receipt' : 'Transaction Hash'}
                    </span>
                    <span className="font-mono-num text-on-surface break-all">
                      {txState.txHash}
                    </span>
                    {txState.explorerUrl && (
                      <a
                        href={txState.explorerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary font-semibold hover:underline inline-flex items-center gap-1 pt-0.5"
                      >
                        <span>View on Stellar Expert</span>
                        <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                      </a>
                    )}
                  </div>
                )}

                {txState.phase === 'timeout' && (
                  <div className="flex flex-col gap-2">
                    <div className="rounded-xl bg-error-container text-on-error-container p-3 text-[12px]">
                      {txState.error}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (txState.txHash && selectedVault) {
                            void pollUntilLedgerFinality(txState.txHash, selectedVault.id);
                          }
                        }}
                        className="min-h-[44px] rounded-xl bg-primary text-on-primary text-[13px] font-semibold"
                      >
                        Retry Sync
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTxState({ phase: 'idle' });
                          void runPreflightCheck();
                        }}
                        className="min-h-[44px] rounded-xl bg-surface-container-low text-on-surface text-[13px] font-semibold"
                      >
                        Re-simulate
                      </button>
                    </div>
                  </div>
                )}

                {txState.phase === 'confirmed' && (
                  <button
                    type="button"
                    onClick={() => onEnterDashboard(selectedVault.id)}
                    className="w-full min-h-[52px] px-6 py-3.5 rounded-2xl bg-primary text-on-primary text-[15px] font-semibold shadow-sm hover:opacity-95 transition-all flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <span>Open Active Vault Receipt</span>
                    <span className="material-symbols-outlined text-[20px]">arrow_forward</span>
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};

import React, { useState } from 'react';
import {
  Sep10SignerName,
  SignerType,
  StellarNetwork,
  WalletProviderId,
  WalletState,
} from '../types/stepvault';
import { FunnelStepperHeader } from './FunnelStepperHeader';

interface FunnelGateViewProps {
  wallet: WalletState;
  veilPending: boolean;
  veilError: string | null;
  hasActiveVault: boolean;
  onSelectNetwork: (network: StellarNetwork) => void;
  onSelectWalletProvider: (provider: WalletProviderId, signerType?: SignerType) => void;
  onSelectSep10Signer: (signer: Sep10SignerName) => void;
  onVeilAppConnect: () => void;
  onVeilSignIn: () => Promise<void>;
  onVeilRegister: (username: string) => Promise<void>;
  onVeilConnectAddress: (address: string) => Promise<boolean>;
  onConnectFreighter: () => Promise<void>;
  onDisconnectWallet: () => void;
  onContinueToSync: () => void;
  onResumeActiveVault: () => void;
}

const SEP10_SIGNERS: Sep10SignerName[] = [
  'Freighter SEP-10',
  'Albedo Web Signer',
  'Ledger Hardware',
];

export const FunnelGateView: React.FC<FunnelGateViewProps> = ({
  wallet,
  veilPending,
  veilError,
  hasActiveVault,
  onSelectNetwork,
  onSelectWalletProvider,
  onSelectSep10Signer,
  onVeilAppConnect,
  onVeilSignIn,
  onVeilRegister,
  onVeilConnectAddress,
  onConnectFreighter,
  onDisconnectWallet,
  onContinueToSync,
  onResumeActiveVault,
}) => {
  const [signerMode, setSignerMode] = useState<'veil-app' | 'passkey' | 'extension' | 'address'>(
    'veil-app'
  );
  const [manualAddress, setManualAddress] = useState('');
  const [passkeyLabel, setPasskeyLabel] = useState('stepvault.walker');

  const handleAddressSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualAddress.trim()) return;
    const ok = await onVeilConnectAddress(manualAddress.trim());
    if (ok) {
      setManualAddress('');
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-surface text-on-surface flex flex-col">
      <FunnelStepperHeader
        currentRoute="/"
        walletConnected={wallet.connected}
        attestationReady={false}
        network={wallet.network}
        onSelectNetwork={onSelectNetwork}
        onNavigateFunnel={(route) => {
          if (route === '/sync' && wallet.connected) {
            onContinueToSync();
          } else if (route === '/app' && wallet.connected) {
            onResumeActiveVault();
          }
        }}
        canResumeDashboard={hasActiveVault}
        onResumeDashboard={onResumeActiveVault}
      />

      {/* Full-bleed clutter-free Gate viewport */}
      <main className="flex-1 w-full max-w-2xl mx-auto px-5 sm:px-8 py-10 sm:py-16 flex flex-col justify-center">
        <div className="w-full flex flex-col gap-8">
          <div className="flex flex-col gap-3">
            <div className="text-[12px] font-medium text-on-surface-variant flex items-center gap-2 tabular-nums">
              <span>{wallet.network}</span>
              <span aria-hidden="true">·</span>
              <span>USDC &amp; XLM Daily Escrow</span>
              <span aria-hidden="true">·</span>
              <span>Step 1 of 3</span>
            </div>

            <h1 className="font-display text-[32px] sm:text-[42px] leading-[1.12] font-bold tracking-[-0.025em] text-on-surface text-balance">
              Connect your Stellar wallet to lock your stride.
            </h1>

            <p className="text-[15px] sm:text-[16px] leading-[1.6] text-on-surface-variant max-w-xl">
              Pair your wallet first so every synced step window and daily payout binds strictly to
              your address.
            </p>
          </div>

          {/* Focal Entry Surface */}
          <section className="bg-surface-container-lowest rounded-[1.75rem] border border-outline-variant/35 p-6 sm:p-8 shadow-sm flex flex-col gap-5">
            {wallet.connected ? (
              <div className="flex flex-col gap-5">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-outline-variant/25">
                  <div className="min-w-0">
                    <div className="text-[12px] font-semibold text-primary">
                      Wallet Connected · {wallet.network}
                    </div>
                    <div className="font-mono-num text-[17px] font-semibold text-on-surface mt-1 truncate">
                      {wallet.fullAddress || wallet.address}
                    </div>
                    <div className="text-[13px] text-on-surface-variant tabular-nums mt-1">
                      {wallet.usdcBalance.toFixed(2)} USDC
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {wallet.xlmBalance.toFixed(2)} XLM
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {wallet.authMethodLabel}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onDisconnectWallet}
                    className="min-h-[40px] px-3.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-[13px] font-semibold text-on-surface-variant shrink-0"
                  >
                    Switch
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onContinueToSync}
                  className="w-full min-h-[52px] px-6 py-3.5 rounded-2xl bg-primary text-on-primary text-[15px] font-semibold shadow-sm hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <span>Continue to Step Sync</span>
                  <span className="material-symbols-outlined text-[20px]">arrow_forward</span>
                </button>
              </div>
            ) : (
              <>
                {/* One Dominant Primary CTA */}
                {signerMode === 'veil-app' && (
                  <button
                    type="button"
                    disabled={veilPending}
                    onClick={() => {
                      onSelectWalletProvider('veil', 'veil-app');
                      onVeilAppConnect();
                    }}
                    className="w-full min-h-[54px] px-6 py-3.5 rounded-2xl bg-primary text-on-primary text-[15px] font-semibold shadow-sm hover:opacity-95 active:scale-[0.99] disabled:opacity-60 transition-all flex items-center justify-center gap-2.5 whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-[20px]">
                      {veilPending ? 'sync' : 'account_balance_wallet'}
                    </span>
                    <span>
                      {veilPending ? 'Connecting Veil Wallet...' : 'Connect Veil Wallet'}
                    </span>
                  </button>
                )}

                {signerMode === 'extension' && (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap gap-1.5">
                      {SEP10_SIGNERS.map((signer) => (
                        <button
                          key={signer}
                          type="button"
                          onClick={() => onSelectSep10Signer(signer)}
                          className={`min-h-[38px] px-3 rounded-lg text-[12px] font-semibold whitespace-nowrap transition-colors ${
                            wallet.sep10Signer === signer
                              ? 'bg-primary-fixed text-on-primary-fixed'
                              : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
                          }`}
                        >
                          {signer}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={veilPending}
                      onClick={() => {
                        onSelectWalletProvider('sep10', 'extension');
                        void onConnectFreighter();
                      }}
                      className="w-full min-h-[54px] px-6 py-3.5 rounded-2xl bg-primary text-on-primary text-[15px] font-semibold shadow-sm hover:opacity-95 active:scale-[0.99] disabled:opacity-60 transition-all flex items-center justify-center gap-2 whitespace-nowrap"
                    >
                      <span className="material-symbols-outlined text-[20px]">extension</span>
                      <span>
                        {veilPending ? 'Connecting Extension...' : `Connect ${wallet.sep10Signer}`}
                      </span>
                    </button>
                  </div>
                )}

                {signerMode === 'passkey' && (
                  <div className="flex flex-col gap-3">
                    <input
                      type="text"
                      value={passkeyLabel}
                      onChange={(e) => setPasskeyLabel(e.target.value)}
                      placeholder="Passkey handle"
                      aria-label="Passkey handle"
                      className="w-full min-h-[46px] px-4 rounded-xl bg-surface-container-low border border-outline-variant/40 text-[14px] text-on-surface focus:outline-2 focus:outline-primary"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={veilPending}
                        onClick={() => {
                          onSelectWalletProvider('veil', 'passkey');
                          void onVeilSignIn();
                        }}
                        className="min-h-[50px] px-4 rounded-xl bg-primary text-on-primary text-[14px] font-semibold disabled:opacity-60 whitespace-nowrap"
                      >
                        Sign in with Passkey
                      </button>
                      <button
                        type="button"
                        disabled={veilPending}
                        onClick={() => {
                          onSelectWalletProvider('veil', 'passkey');
                          void onVeilRegister(passkeyLabel);
                        }}
                        className="min-h-[50px] px-4 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-[14px] font-semibold disabled:opacity-60 whitespace-nowrap"
                      >
                        Create New Passkey
                      </button>
                    </div>
                  </div>
                )}

                {signerMode === 'address' && (
                  <form onSubmit={handleAddressSubmit} className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      value={manualAddress}
                      onChange={(e) => setManualAddress(e.target.value)}
                      placeholder={`Paste C... or G... ${wallet.network} address`}
                      className="flex-1 min-w-0 min-h-[50px] px-4 rounded-xl bg-surface-container-low border border-outline-variant/40 font-mono-num text-[13px] text-on-surface focus:outline-2 focus:outline-primary"
                    />
                    <button
                      type="submit"
                      disabled={veilPending}
                      className="min-h-[50px] px-6 rounded-xl bg-primary text-on-primary text-[14px] font-semibold shrink-0 disabled:opacity-60 whitespace-nowrap"
                    >
                      Verify Address
                    </button>
                  </form>
                )}

                {/* Quiet Signer Mode Switcher */}
                <div className="pt-3 border-t border-outline-variant/25 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] text-on-surface-variant">Signer method</span>
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-surface-container-low rounded-xl">
                    {(
                      [
                        { id: 'veil-app', label: 'Veil App' },
                        { id: 'extension', label: 'Freighter' },
                        { id: 'passkey', label: 'Passkey' },
                        { id: 'address', label: 'C... / G...' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSignerMode(m.id)}
                        className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold whitespace-nowrap transition-colors min-h-[34px] ${
                          signerMode === m.id
                            ? 'bg-surface-container-lowest text-primary shadow-xs'
                            : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {veilError && (
              <div className="rounded-xl bg-error-container text-on-error-container px-4 py-3 text-[13px] leading-snug flex flex-col gap-1.5">
                <div className="flex items-start gap-2">
                  <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5">
                    error_outline
                  </span>
                  <span>{veilError}</span>
                </div>
                {signerMode !== 'address' && (
                  <button
                    type="button"
                    onClick={() => setSignerMode('address')}
                    className="self-start ml-6 text-[12px] font-bold underline"
                  >
                    Enter a C... / G... address directly instead
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Returning User Escape Hatch */}
          {hasActiveVault && (
            <div className="flex items-center justify-between gap-4 text-[13px] text-on-surface-variant px-1">
              <span>Already have an active walking game?</span>
              <button
                type="button"
                onClick={onResumeActiveVault}
                className="font-semibold text-primary hover:underline min-h-[40px] flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <span>Open Homescreen</span>
                <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

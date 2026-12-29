import React, { useEffect, useState } from 'react';
import {
  HealthSyncState,
  Sep10SignerName,
  WalletProviderId,
  WalletState,
} from '../types/stepvault';

interface WalletHealthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onContinueToVaults: () => void;
  wallet: WalletState;
  veilPending: boolean;
  veilError: string | null;
  onSelectWalletProvider: (provider: WalletProviderId) => void;
  onSelectSep10Signer: (signer: Sep10SignerName) => void;
  onVeilAppConnect: () => void;
  onVeilSignIn: () => Promise<void>;
  onVeilRegister: (username: string) => Promise<void>;
  onVeilConnectAddress: (address: string) => Promise<boolean>;
  onVeilVerifySignature: () => Promise<string | null>;
  onDisconnectWallet: () => void;
  onConnectFreighter: () => Promise<void>;
  health: HealthSyncState;
  onConnectGoogleFit: () => Promise<void>;
  onConnectFitbit: () => Promise<void>;
  onSyncHealthNow: () => Promise<void>;
  onDisconnectHealth: () => Promise<void>;
}

const SEP10_SIGNERS: Sep10SignerName[] = [
  'Freighter SEP-10',
  'Albedo Web Signer',
  'Ledger Hardware',
];

export const WalletHealthModal: React.FC<WalletHealthModalProps> = ({
  isOpen,
  onClose,
  onContinueToVaults,
  wallet,
  veilPending,
  veilError,
  onSelectWalletProvider,
  onSelectSep10Signer,
  onVeilAppConnect,
  onVeilSignIn,
  onVeilRegister,
  onVeilConnectAddress,
  onVeilVerifySignature,
  onDisconnectWallet,
  onConnectFreighter,
  health,
  onConnectGoogleFit,
  onConnectFitbit,
  onSyncHealthNow,
  onDisconnectHealth,
}) => {
  const [signerMenuOpen, setSignerMenuOpen] = useState(false);
  const [showPasskeyTools, setShowPasskeyTools] = useState(false);
  const [showAddressInput, setShowAddressInput] = useState(false);
  const [manualAddress, setManualAddress] = useState('');
  const [veilUsername, setVeilUsername] = useState('stepvault.walker');
  const [passkeySignStatus, setPasskeySignStatus] = useState<string | null>(null);

  useEffect(() => {
    if (health.userEmail) {
      setVeilUsername(health.userEmail.split('@')[0] || 'stepvault.walker');
    }
  }, [health.userEmail]);

  if (!isOpen) return null;

  const handleAddressSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualAddress.trim()) return;
    const ok = await onVeilConnectAddress(manualAddress.trim());
    if (ok) {
      setManualAddress('');
      setShowAddressInput(false);
    }
  };

  const handleTestSignature = async () => {
    setPasskeySignStatus(null);
    const sigHex = await onVeilVerifySignature();
    if (sigHex) {
      setPasskeySignStatus(`Passkey signature verified (${sigHex.slice(0, 12)}...)`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-on-surface/20 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-health-modal-title"
    >
      <div className="w-full max-w-[900px] bg-surface-container-lowest rounded-[2rem] shadow-xl overflow-hidden flex flex-col my-auto">
        {/* 1. Modal Header */}
        <div className="px-6 sm:px-10 pt-8 sm:pt-10 pb-6 flex items-start justify-between gap-4 bg-surface-container-lowest">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-[1rem] bg-primary-container text-on-primary flex items-center justify-center shrink-0 shadow-sm">
              <span className="material-symbols-outlined text-[24px]">
                account_balance_wallet
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <h1
                id="wallet-health-modal-title"
                className="font-display text-[22px] sm:text-[24px] leading-[32px] font-semibold tracking-[-0.015em] text-on-surface"
              >
                Connect Wallet &amp; Health Stream
              </h1>
              <p className="text-[15px] leading-[24px] text-on-surface-variant">
                Sign in with your Veil Mainnet wallet and Google Fit or Fitbit telemetry to join
                USDC &amp; XLM milestone vaults.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-10 h-10 rounded-full bg-surface-container-low hover:bg-surface-container text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-primary"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* 2. Two-Column Stepper Layout */}
        <div className="px-6 sm:px-10 py-6 bg-surface-container-low grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Section 1: Stellar Mainnet Wallet (Veil Connect / Passkey / SEP-10) */}
          <section className="bg-surface-container-lowest rounded-[2rem] p-6 shadow-sm flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-primary text-on-primary text-[11px] font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <h2 className="font-display text-[20px] leading-[28px] font-semibold tracking-[-0.01em] text-on-surface">
                    Stellar Wallet
                  </h2>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-[11px] font-bold tracking-[0.04em] whitespace-nowrap shrink-0">
                  Stellar Mainnet
                </span>
              </div>

              {/* Wallet Provider Options */}
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSelectWalletProvider('veil');
                    setSignerMenuOpen(false);
                  }}
                  className={`w-full text-left p-4 rounded-[1rem] transition-all flex items-start justify-between gap-2 ${
                    wallet.provider === 'veil'
                      ? 'bg-primary-fixed/35 hover:bg-primary-fixed/50'
                      : 'bg-surface-container-low hover:bg-surface-container'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        wallet.provider === 'veil'
                          ? 'bg-primary-container text-on-primary'
                          : 'bg-surface-container-high text-on-surface'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px]">passkey</span>
                    </div>
                    <div className="flex flex-col">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-display text-[16px] leading-[24px] font-semibold text-on-surface">
                          Veil Connect
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary text-[11px] font-bold tracking-[0.04em] whitespace-nowrap">
                          Mainnet
                        </span>
                      </div>
                      <span className="text-[13px] leading-[18px] text-on-surface-variant">
                        Existing Veil App wallet or passkey signer
                      </span>
                    </div>
                  </div>
                  <span
                    className={`material-symbols-outlined text-[20px] shrink-0 ${
                      wallet.provider === 'veil'
                        ? 'text-primary material-symbols-filled'
                        : 'text-outline-variant'
                    }`}
                  >
                    {wallet.provider === 'veil' ? 'check_circle' : 'radio_button_unchecked'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectWalletProvider('sep10')}
                  className={`w-full text-left p-4 rounded-[1rem] transition-all flex items-start justify-between gap-2 ${
                    wallet.provider === 'sep10'
                      ? 'bg-primary-fixed/35 hover:bg-primary-fixed/50'
                      : 'bg-surface-container-low hover:bg-surface-container'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        wallet.provider === 'sep10'
                          ? 'bg-primary-container text-on-primary'
                          : 'bg-surface-container-high text-on-surface'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px]">key</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="font-display text-[16px] leading-[24px] font-semibold text-on-surface">
                        Standard Stellar Wallet
                      </span>
                      <span className="text-[13px] leading-[18px] text-on-surface-variant">
                        Freighter, Albedo, or hardware signer
                      </span>
                    </div>
                  </div>
                  <span
                    className={`material-symbols-outlined text-[20px] shrink-0 ${
                      wallet.provider === 'sep10'
                        ? 'text-primary material-symbols-filled'
                        : 'text-outline-variant'
                    }`}
                  >
                    {wallet.provider === 'sep10' ? 'check_circle' : 'radio_button_unchecked'}
                  </span>
                </button>
              </div>

              {/* Veil Mainnet Actions */}
              {wallet.provider === 'veil' && (
                <div className="flex flex-col gap-2.5">
                  {!wallet.connected ? (
                    <>
                      {/* Primary: Official Veil Connect popup for existing app.useveilapp.xyz wallets */}
                      <button
                        type="button"
                        disabled={veilPending}
                        onClick={onVeilAppConnect}
                        className="w-full py-3 px-4 rounded-full bg-primary text-on-primary text-[14px] font-semibold hover:opacity-95 disabled:opacity-60 transition-all flex items-center justify-center gap-2 whitespace-nowrap shadow-sm"
                      >
                        <span className="material-symbols-outlined text-[18px]">
                          {veilPending ? 'sync' : 'open_in_new'}
                        </span>
                        <span>{veilPending ? 'Connecting...' : 'Sign in with Veil App'}</span>
                      </button>

                      {/* Secondary Toggles */}
                      <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            setShowPasskeyTools((prev) => !prev);
                            setShowAddressInput(false);
                          }}
                          className="text-[12px] font-semibold text-primary hover:underline"
                        >
                          {showPasskeyTools ? 'Hide passkey options' : 'Use device passkey'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowAddressInput((prev) => !prev);
                            setShowPasskeyTools(false);
                          }}
                          className="text-[12px] font-semibold text-primary hover:underline"
                        >
                          {showAddressInput ? 'Hide address input' : 'Verify C... / G... address'}
                        </button>
                      </div>

                      {showPasskeyTools && (
                        <div className="bg-surface-container-low rounded-2xl p-3 flex flex-col gap-2">
                          <input
                            type="text"
                            value={veilUsername}
                            onChange={(e) => setVeilUsername(e.target.value)}
                            placeholder="Passkey label (e.g. alex)"
                            aria-label="Veil passkey label"
                            className="w-full px-3.5 py-2 rounded-full bg-surface-container-lowest text-[13px] text-on-surface placeholder:text-on-surface-variant/70 focus:outline-2 focus:outline-primary"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={veilPending}
                              onClick={onVeilSignIn}
                              className="py-2 px-3 rounded-full bg-primary-container text-on-primary text-[12px] font-semibold hover:opacity-95 disabled:opacity-60 transition-all whitespace-nowrap"
                            >
                              Passkey Sign In
                            </button>
                            <button
                              type="button"
                              disabled={veilPending}
                              onClick={() => onVeilRegister(veilUsername)}
                              className="py-2 px-3 rounded-full bg-primary-fixed text-on-primary-fixed text-[12px] font-semibold hover:bg-primary-fixed-dim disabled:opacity-60 transition-all whitespace-nowrap"
                            >
                              Create Passkey
                            </button>
                          </div>
                          <p className="text-[11px] text-on-surface-variant leading-snug">
                            Passkeys created here derive a Stellar Mainnet address. To connect a
                            wallet created on <span className="font-semibold">app.useveilapp.xyz</span>,
                            use <span className="font-semibold">Sign in with Veil App</span> or
                            verify its <span className="font-mono-num">C...</span> address.
                          </p>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {wallet.connectionMode === 'veil-passkey' && (
                        <button
                          type="button"
                          disabled={veilPending}
                          onClick={handleTestSignature}
                          className="py-2 px-3.5 rounded-full bg-primary-fixed/60 hover:bg-primary-fixed text-on-primary-fixed text-[12px] font-semibold transition-colors whitespace-nowrap"
                        >
                          Verify Passkey
                        </button>
                      )}
                      {!wallet.isDeployed && (
                        <a
                          href="https://app.useveilapp.xyz"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="py-2 px-3.5 rounded-full bg-secondary-container text-on-secondary text-[12px] font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
                        >
                          Deploy in Veil App
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setPasskeySignStatus(null);
                          onDisconnectWallet();
                        }}
                        className="py-2 px-3.5 rounded-full bg-surface-container-low hover:bg-surface-container text-on-surface-variant text-[12px] font-semibold transition-colors whitespace-nowrap"
                      >
                        Disconnect
                      </button>
                    </div>
                  )}

                  {showAddressInput && !wallet.connected && (
                    <form onSubmit={handleAddressSubmit} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={manualAddress}
                        onChange={(e) => setManualAddress(e.target.value)}
                        placeholder="CC... or G... Mainnet address"
                        className="flex-1 min-w-0 px-3.5 py-2 rounded-full bg-surface-container-low font-mono-num text-[12px] text-on-surface focus:outline-2 focus:outline-primary"
                      />
                      <button
                        type="submit"
                        disabled={veilPending}
                        className="px-3.5 py-2 rounded-full bg-primary text-on-primary text-[12px] font-semibold shrink-0 disabled:opacity-60"
                      >
                        Verify
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* SEP-10 Freighter Connect Action */}
              {wallet.provider === 'sep10' && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={veilPending}
                    onClick={onConnectFreighter}
                    className="flex-1 py-2.5 px-4 rounded-full bg-primary text-on-primary text-[13px] font-semibold hover:opacity-95 disabled:opacity-60 transition-all flex items-center justify-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-[17px]">key</span>
                    <span>
                      {veilPending ? 'Connecting...' : `Connect ${wallet.sep10Signer}`}
                    </span>
                  </button>
                  {wallet.connected && (
                    <button
                      type="button"
                      onClick={onDisconnectWallet}
                      className="py-2.5 px-4 rounded-full bg-surface-container-low hover:bg-surface-container text-on-surface-variant text-[12px] font-semibold"
                    >
                      Disconnect
                    </button>
                  )}
                </div>
              )}

              {passkeySignStatus && (
                <div className="rounded-xl bg-primary-fixed/40 text-on-primary-fixed px-3 py-2 text-[12px] font-medium flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[15px] text-primary">
                    verified
                  </span>
                  <span>{passkeySignStatus}</span>
                </div>
              )}

              {veilError && (
                <div className="rounded-xl bg-error-container text-on-error-container px-3.5 py-2.5 text-[12px] leading-snug flex items-start gap-2">
                  <span className="material-symbols-outlined text-[16px] shrink-0 mt-0.5">
                    info
                  </span>
                  <span>{veilError}</span>
                </div>
              )}
            </div>

            {/* Connected / Preview State */}
            <div className="relative">
              <div className="bg-surface-container-low rounded-[1rem] p-4 flex items-center justify-between gap-2">
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        wallet.connected ? 'bg-primary-container' : 'bg-outline-variant'
                      }`}
                    />
                    <span className="font-mono-num text-[14px] leading-[20px] font-semibold text-on-surface truncate">
                      {wallet.address}
                    </span>
                  </div>
                  <span className="text-[13px] leading-[18px] text-on-surface-variant tabular-nums truncate">
                    {wallet.connected
                      ? `${wallet.usdcBalance.toFixed(2)} USDC · ${wallet.xlmBalance.toFixed(2)} XLM`
                      : wallet.authMethodLabel}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSignerMenuOpen((prev) => !prev)}
                  className="px-3 py-1.5 rounded-full bg-surface-container-lowest hover:bg-surface-container text-on-surface-variant hover:text-on-surface text-[12px] font-semibold shadow-sm transition-colors whitespace-nowrap shrink-0"
                >
                  Switch
                </button>
              </div>

              {signerMenuOpen && (
                <div className="mt-2 p-2 bg-surface-container-lowest rounded-2xl border border-outline-variant/40 shadow-md flex flex-col gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectWalletProvider('veil');
                      setSignerMenuOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-[13px] font-medium flex items-center justify-between ${
                      wallet.provider === 'veil'
                        ? 'bg-primary-fixed/40 text-primary font-semibold'
                        : 'hover:bg-surface-container-low text-on-surface'
                    }`}
                  >
                    <span>Veil Smart Wallet (Mainnet)</span>
                    <span className="text-[11px] text-primary">Soroban</span>
                  </button>
                  {SEP10_SIGNERS.map((signer) => (
                    <button
                      key={signer}
                      type="button"
                      onClick={() => {
                        onSelectWalletProvider('sep10');
                        onSelectSep10Signer(signer);
                        setSignerMenuOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl text-[13px] font-medium flex items-center justify-between ${
                        wallet.provider === 'sep10' && wallet.sep10Signer === signer
                          ? 'bg-primary-fixed/40 text-primary font-semibold'
                          : 'hover:bg-surface-container-low text-on-surface'
                      }`}
                    >
                      <span>{signer}</span>
                      <span className="text-[11px] text-on-surface-variant">Mainnet</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Section 2: Google Fit & Fitbit Sync */}
          <section className="bg-surface-container-lowest rounded-[2rem] p-6 shadow-sm flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-tertiary text-on-tertiary text-[11px] font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <h2 className="font-display text-[20px] leading-[28px] font-semibold tracking-[-0.01em] text-on-surface">
                    Health &amp; Activity Sync
                  </h2>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant text-[11px] font-bold tracking-[0.04em] whitespace-nowrap shrink-0">
                  Biometric Oracle
                </span>
              </div>

              <div className="bg-surface-container-low rounded-[1rem] p-4 flex flex-col gap-2">
                <div className="flex items-center gap-2 text-primary">
                  <span className="material-symbols-outlined text-[20px]">monitor_heart</span>
                  <span className="text-[14px] leading-[20px] font-semibold">
                    Read-Only Step Telemetry
                  </span>
                </div>
                <p className="text-[13px] leading-[18px] text-on-surface-variant">
                  Sign in with Google to read Google Fit step history, or connect Fitbit for
                  automated Soroban milestone verification.
                </p>
              </div>

              {!health.connected ? (
                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={onConnectGoogleFit}
                    disabled={health.syncing}
                    className="w-full py-3.5 px-5 rounded-full bg-white border border-[#747775]/50 hover:bg-[#f8fafd] active:scale-[0.99] text-[#1f1f1f] text-[14px] leading-[20px] font-semibold shadow-sm transition-all flex items-center justify-center gap-3 disabled:opacity-70"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    </svg>
                    <span>
                      {health.syncing ? 'Connecting Google Fit...' : 'Sign in with Google'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onConnectFitbit}
                    disabled={health.syncing}
                    className="w-full py-3 px-5 rounded-full bg-[#002A3A] hover:bg-[#00394E] active:scale-[0.99] text-white text-[13px] leading-[18px] font-semibold shadow-sm transition-all flex items-center justify-center gap-2.5 disabled:opacity-70"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true" fill="#00B0B9">
                      <circle cx="12" cy="4" r="1.4" />
                      <circle cx="12" cy="9.3" r="1.6" />
                      <circle cx="12" cy="14.7" r="1.6" />
                      <circle cx="12" cy="20" r="1.4" />
                      <circle cx="7.5" cy="6.7" r="1.3" />
                      <circle cx="7.5" cy="12" r="1.5" />
                      <circle cx="7.5" cy="17.3" r="1.3" />
                      <circle cx="3.3" cy="12" r="1.2" />
                      <circle cx="16.5" cy="6.7" r="1.4" />
                      <circle cx="16.5" cy="12" r="1.6" />
                      <circle cx="16.5" cy="17.3" r="1.4" />
                      <circle cx="20.7" cy="12" r="1.5" />
                    </svg>
                    <span>Connect Fitbit</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  <div className="bg-primary-fixed/40 rounded-[1rem] p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {health.userPhotoUrl ? (
                        <img
                          src={health.userPhotoUrl}
                          alt={health.userName || 'Health Account'}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0">
                          <span className="material-symbols-outlined text-[18px]">verified</span>
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-on-primary-fixed truncate">
                          {health.userName || 'Health Stream Linked'}
                        </div>
                        <div className="text-[11px] text-on-primary-fixed-variant truncate">
                          {health.userEmail || 'Activity API authorized'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onDisconnectHealth}
                      className="text-[12px] font-semibold text-on-primary-fixed-variant hover:underline shrink-0"
                    >
                      Sign out
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={onSyncHealthNow}
                    disabled={health.syncing}
                    className={`w-full py-3.5 px-5 rounded-full text-[14px] font-semibold shadow-sm hover:opacity-95 transition-all flex items-center justify-center gap-2 disabled:opacity-70 ${
                      health.needsTokenRefresh
                        ? 'bg-secondary-container text-on-secondary'
                        : 'bg-primary-container text-on-primary'
                    }`}
                  >
                    <span
                      className={`material-symbols-outlined text-[19px] ${
                        health.syncing ? 'animate-spin' : ''
                      }`}
                    >
                      {health.syncing ? 'sync' : 'refresh'}
                    </span>
                    <span>
                      {health.syncing
                        ? 'Fetching Steps...'
                        : health.needsTokenRefresh
                          ? 'Refresh Health Sync'
                          : 'Sync Steps Now'}
                    </span>
                  </button>
                </div>
              )}

              {health.error && (
                <div className="rounded-xl bg-error-container text-on-error-container px-3.5 py-2.5 text-[12px] leading-snug flex items-start gap-2">
                  <span className="material-symbols-outlined text-[16px] shrink-0 mt-0.5">
                    error
                  </span>
                  <span>{health.error}</span>
                </div>
              )}
            </div>

            {/* Verification Badges */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant text-[11px] font-bold tracking-[0.02em]">
                <span className="material-symbols-outlined text-[14px] text-primary">lock</span>
                End-to-End Encrypted
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant text-[11px] font-bold tracking-[0.02em]">
                <span className="material-symbols-outlined text-[14px] text-primary">
                  directions_run
                </span>
                Anti-Spoof Cadence Check
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold tracking-[0.02em] ${
                  health.connected
                    ? 'bg-primary-fixed/50 text-on-primary-fixed-variant'
                    : 'bg-surface-container-low text-on-surface-variant'
                }`}
              >
                <span
                  className={`material-symbols-outlined text-[14px] ${
                    health.connected ? 'text-primary' : ''
                  }`}
                >
                  {health.connected ? 'check_circle' : 'schedule'}
                </span>
                Last synced: {health.lastSyncedLabel}
              </span>
            </div>
          </section>
        </div>

        {/* 3. Modal Footer */}
        <div className="px-6 sm:px-10 py-6 bg-surface-container-lowest flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-on-surface-variant">
            <span className="material-symbols-outlined text-[20px] text-primary shrink-0">
              verified_user
            </span>
            <p className="text-[13px] leading-[18px]">
              Your raw health data stays private. Only cryptographic step attestations are verified
              on Stellar Mainnet.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-full bg-surface-container-low hover:bg-surface-container text-on-surface text-[14px] font-semibold transition-colors whitespace-nowrap"
            >
              Skip for now
            </button>
            <button
              type="button"
              onClick={onContinueToVaults}
              className="px-5 py-2.5 rounded-full bg-primary text-on-primary text-[14px] font-semibold shadow-sm hover:opacity-95 active:scale-[0.98] transition-all whitespace-nowrap"
            >
              Continue to Vaults
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

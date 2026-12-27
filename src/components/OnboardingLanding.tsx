import React, { useEffect, useState } from 'react';
import {
  HealthSyncState,
  MilestoneVault,
  Sep10SignerName,
  WalletProviderId,
  WalletState,
} from '../types/stepvault';
import { SafeVaultGraphic } from './SafeVaultGraphic';
import { StepVaultLogo } from './StepVaultLogo';

interface OnboardingLandingProps {
  wallet: WalletState;
  health: HealthSyncState;
  previewVault: MilestoneVault;
  veilPending: boolean;
  veilError: string | null;
  onSelectWalletProvider: (provider: WalletProviderId) => void;
  onSelectSep10Signer: (signer: Sep10SignerName) => void;
  onVeilAppConnect: () => void;
  onVeilSignIn: () => Promise<void>;
  onVeilRegister: (username: string) => Promise<void>;
  onVeilConnectAddress: (address: string) => Promise<boolean>;
  onDisconnectWallet: () => void;
  onConnectFreighter: () => Promise<void>;
  onConnectGoogleHealth: () => Promise<void>;
  onDisconnectGoogleHealth: () => Promise<void>;
  onEnterHomescreen: () => void;
}

const SEP10_SIGNERS: Sep10SignerName[] = [
  'Freighter SEP-10',
  'Albedo Web Signer',
  'Ledger Hardware',
];

export const OnboardingLanding: React.FC<OnboardingLandingProps> = ({
  wallet,
  health,
  previewVault,
  veilPending,
  veilError,
  onSelectWalletProvider,
  onSelectSep10Signer,
  onVeilAppConnect,
  onVeilSignIn,
  onVeilRegister,
  onVeilConnectAddress,
  onDisconnectWallet,
  onConnectFreighter,
  onConnectGoogleHealth,
  onDisconnectGoogleHealth,
  onEnterHomescreen,
}) => {
  const [step, setStep] = useState<1 | 2>(wallet.connected ? 2 : 1);
  const [showOtherWallets, setShowOtherWallets] = useState(false);
  const [showPasskeyTools, setShowPasskeyTools] = useState(false);
  const [showAddressInput, setShowAddressInput] = useState(false);
  const [manualAddress, setManualAddress] = useState('');
  const [veilUsername, setVeilUsername] = useState('stepvault.walker');

  // Automatically advance Step 1 -> Step 2 when wallet connects
  useEffect(() => {
    if (wallet.connected) {
      setStep(2);
    } else {
      setStep(1);
    }
  }, [wallet.connected]);

  useEffect(() => {
    if (health.userEmail) {
      setVeilUsername(health.userEmail.split('@')[0] || 'stepvault.walker');
    }
  }, [health.userEmail]);

  const handleAddressSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualAddress.trim()) return;
    const ok = await onVeilConnectAddress(manualAddress.trim());
    if (ok) {
      setManualAddress('');
      setShowAddressInput(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-surface text-on-surface flex flex-col">
      {/* Compact Top Brand Header */}
      <header className="w-full px-5 sm:px-8 pt-5 pb-3 flex items-center justify-between max-w-5xl mx-auto">
        <div className="flex items-center gap-2.5">
          <StepVaultLogo className="w-8 h-8 shrink-0" />
          <span className="font-display text-[19px] font-bold tracking-[-0.015em] text-primary">
            StepVault
          </span>
        </div>
        <span className="text-[12px] font-medium text-on-surface-variant tabular-nums">
          Stellar Mainnet · USDC / XLM
        </span>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-5 sm:px-8 py-4 sm:py-8 flex flex-col justify-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
          {/* Botanical Anchor Panel (Compact banner on mobile, full hero card on desktop) */}
          <section className="lg:col-span-6 bg-primary text-on-primary rounded-[1.75rem] sm:rounded-[2rem] p-6 sm:p-8 shadow-md relative overflow-hidden">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-primary-fixed">
                  Walk Together · Earn Every Day
                </p>
                <h1 className="font-display text-[26px] sm:text-[34px] leading-[1.15] font-bold tracking-[-0.02em] mt-2">
                  Turn daily steps into a shared vault.
                </h1>
                <p className="text-[14px] sm:text-[15px] leading-[22px] text-primary-fixed/85 mt-2.5 max-w-md">
                  Stake USDC or XLM with friends, turn your 2D safe silver each day you hit your
                  stride, and shine gold when you finish.
                </p>
              </div>
              <div className="shrink-0 hidden sm:block">
                <SafeVaultGraphic vault={previewVault} size="medium" showLabel={false} />
              </div>
            </div>

            {/* Mobile Mini Preview + Key Rule Summary */}
            <div className="mt-5 pt-4 border-t border-white/15 flex items-center justify-between gap-3">
              <div className="text-[12px] text-primary-fixed/90 leading-snug">
                <span>Daily split escrow</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>90% winners / 10% dev</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>24h sync grace</span>
              </div>
              <div className="sm:hidden shrink-0">
                <SafeVaultGraphic vault={previewVault} size="compact" showLabel={false} />
              </div>
            </div>
          </section>

          {/* Sequential Onboarding Card: Step 1 (Wallet) -> Step 2 (Google Health) */}
          <section className="lg:col-span-6 bg-surface-container-lowest rounded-[1.75rem] sm:rounded-[2rem] p-6 sm:p-8 shadow-sm border border-outline-variant/30 flex flex-col gap-5">
            {/* Sequential 2-Step Progress Indicator */}
            <div className="flex items-center gap-3" aria-label="Setup steps">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="flex items-center gap-2 text-left min-h-[36px]"
              >
                <span
                  className={`w-6 h-6 rounded-full text-[12px] font-bold flex items-center justify-center shrink-0 transition-colors ${
                    wallet.connected
                      ? 'bg-primary text-on-primary'
                      : step === 1
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-container-high text-on-surface-variant'
                  }`}
                >
                  {wallet.connected ? '✓' : '1'}
                </span>
                <span
                  className={`text-[13px] font-semibold ${
                    step === 1 || wallet.connected ? 'text-on-surface' : 'text-on-surface-variant'
                  }`}
                >
                  Wallet
                </span>
              </button>

              <div className="flex-1 h-[2px] bg-surface-container-high rounded-full overflow-hidden">
                <div
                  className={`h-full bg-primary transition-all duration-300 ${
                    step === 2 || wallet.connected ? 'w-full' : 'w-0'
                  }`}
                />
              </div>

              <button
                type="button"
                disabled={!wallet.connected}
                onClick={() => {
                  if (wallet.connected) setStep(2);
                }}
                className="flex items-center gap-2 text-left min-h-[36px] disabled:opacity-50"
              >
                <span
                  className={`w-6 h-6 rounded-full text-[12px] font-bold flex items-center justify-center shrink-0 transition-colors ${
                    health.connected
                      ? 'bg-primary text-on-primary'
                      : step === 2
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-container-high text-on-surface-variant'
                  }`}
                >
                  {health.connected ? '✓' : '2'}
                </span>
                <span
                  className={`text-[13px] font-semibold ${
                    step === 2 || health.connected ? 'text-on-surface' : 'text-on-surface-variant'
                  }`}
                >
                  Google Health
                </span>
              </button>
            </div>

            {/* STEP 1: CONNECT WALLET FIRST */}
            {step === 1 && (
              <div className="flex flex-col gap-4">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-primary">
                    Step 1 of 2
                  </span>
                  <h2 className="font-display text-[22px] sm:text-[24px] leading-[30px] font-bold text-on-surface mt-1">
                    Connect your Stellar wallet
                  </h2>
                  <p className="text-[14px] leading-[21px] text-on-surface-variant mt-1">
                    Link your Mainnet Veil wallet first so your stakes and payouts belong strictly
                    to you.
                  </p>
                </div>

                {wallet.connected ? (
                  <div className="rounded-2xl bg-primary-fixed/35 p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[12px] font-bold text-on-primary-fixed-variant">
                        Mainnet Wallet Connected
                      </div>
                      <div className="font-mono-num text-[14px] font-semibold text-on-surface truncate">
                        {wallet.address}
                      </div>
                      <div className="text-[12px] text-on-surface-variant tabular-nums">
                        {wallet.usdcBalance.toFixed(2)} USDC · {wallet.xlmBalance.toFixed(2)} XLM
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={onDisconnectWallet}
                        className="px-3 py-2 rounded-full text-[12px] font-semibold text-on-surface-variant hover:bg-surface-container min-h-[40px]"
                      >
                        Switch
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="px-4 py-2 rounded-full bg-primary text-on-primary text-[13px] font-semibold min-h-[44px]"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Primary CTA: Veil App Connect */}
                    <button
                      type="button"
                      disabled={veilPending}
                      onClick={() => {
                        onSelectWalletProvider('veil');
                        onVeilAppConnect();
                      }}
                      className="w-full min-h-[52px] px-5 py-3.5 rounded-2xl bg-primary text-on-primary text-[15px] font-semibold shadow-sm hover:opacity-95 active:scale-[0.99] disabled:opacity-60 transition-all flex items-center justify-center gap-2.5"
                    >
                      <span className="material-symbols-outlined text-[20px]">
                        {veilPending ? 'sync' : 'account_balance_wallet'}
                      </span>
                      <span>{veilPending ? 'Connecting Veil Wallet...' : 'Sign in with Veil App'}</span>
                    </button>

                    {/* Expandable Secondary Options (Kept collapsed by default for clean mobile vibes) */}
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setShowOtherWallets((prev) => !prev)}
                        className="w-full min-h-[44px] px-3 rounded-xl text-[13px] font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors flex items-center justify-between"
                      >
                        <span>Other wallet &amp; passkey options</span>
                        <span className="material-symbols-outlined text-[19px]">
                          {showOtherWallets ? 'expand_less' : 'expand_more'}
                        </span>
                      </button>

                      {showOtherWallets && (
                        <div className="mt-2 p-3.5 rounded-2xl bg-surface-container-low flex flex-col gap-3">
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onSelectWalletProvider('veil');
                                setShowAddressInput((prev) => !prev);
                                setShowPasskeyTools(false);
                              }}
                              className={`min-h-[44px] px-3 py-2 rounded-xl text-[12px] font-semibold transition-colors ${
                                showAddressInput
                                  ? 'bg-primary text-on-primary'
                                  : 'bg-surface-container-lowest text-on-surface hover:bg-surface-container'
                              }`}
                            >
                              Verify C... / G...
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectWalletProvider('veil');
                                setShowPasskeyTools((prev) => !prev);
                                setShowAddressInput(false);
                              }}
                              className={`min-h-[44px] px-3 py-2 rounded-xl text-[12px] font-semibold transition-colors ${
                                showPasskeyTools
                                  ? 'bg-primary text-on-primary'
                                  : 'bg-surface-container-lowest text-on-surface hover:bg-surface-container'
                              }`}
                            >
                              Device Passkey
                            </button>
                          </div>

                          {showAddressInput && (
                            <form onSubmit={handleAddressSubmit} className="flex items-center gap-2">
                              <input
                                type="text"
                                value={manualAddress}
                                onChange={(e) => setManualAddress(e.target.value)}
                                placeholder="CC... or G... Mainnet address"
                                className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-surface-container-lowest font-mono-num text-[12px] text-on-surface focus:outline-2 focus:outline-primary"
                              />
                              <button
                                type="submit"
                                disabled={veilPending}
                                className="min-h-[44px] px-4 rounded-xl bg-primary text-on-primary text-[12px] font-semibold shrink-0 disabled:opacity-60"
                              >
                                Verify
                              </button>
                            </form>
                          )}

                          {showPasskeyTools && (
                            <div className="flex flex-col gap-2">
                              <input
                                type="text"
                                value={veilUsername}
                                onChange={(e) => setVeilUsername(e.target.value)}
                                placeholder="Passkey label"
                                aria-label="Veil passkey label"
                                className="w-full min-h-[44px] px-3.5 rounded-xl bg-surface-container-lowest text-[13px] text-on-surface focus:outline-2 focus:outline-primary"
                              />
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  disabled={veilPending}
                                  onClick={onVeilSignIn}
                                  className="min-h-[44px] px-3 rounded-xl bg-primary-container text-on-primary text-[12px] font-semibold disabled:opacity-60"
                                >
                                  Passkey Sign In
                                </button>
                                <button
                                  type="button"
                                  disabled={veilPending}
                                  onClick={() => onVeilRegister(veilUsername)}
                                  className="min-h-[44px] px-3 rounded-xl bg-primary-fixed text-on-primary-fixed text-[12px] font-semibold disabled:opacity-60"
                                >
                                  Create Passkey
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="pt-2 border-t border-outline-variant/30 flex flex-col gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                              Extension / Hardware Signer
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {SEP10_SIGNERS.map((signer) => (
                                <button
                                  key={signer}
                                  type="button"
                                  onClick={() => onSelectSep10Signer(signer)}
                                  className={`min-h-[36px] px-3 rounded-lg text-[12px] font-medium transition-colors ${
                                    wallet.provider === 'sep10' && wallet.sep10Signer === signer
                                      ? 'bg-primary-fixed text-on-primary-fixed font-semibold'
                                      : 'bg-surface-container-lowest text-on-surface-variant hover:text-on-surface'
                                  }`}
                                >
                                  {signer}
                                </button>
                              ))}
                            </div>
                            <button
                              type="button"
                              disabled={veilPending}
                              onClick={onConnectFreighter}
                              className="w-full min-h-[44px] px-4 rounded-xl bg-surface-container-lowest hover:bg-surface-container text-on-surface text-[13px] font-semibold transition-colors"
                            >
                              Connect {wallet.sep10Signer}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {veilError && (
                  <div className="rounded-xl bg-error-container text-on-error-container px-3.5 py-2.5 text-[12px] leading-snug flex flex-col gap-1.5">
                    <div className="flex items-start gap-2">
                      <span className="material-symbols-outlined text-[16px] shrink-0 mt-0.5">
                        info
                      </span>
                      <span>{veilError}</span>
                    </div>
                    {!showOtherWallets && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowOtherWallets(true);
                          setShowAddressInput(true);
                          setShowPasskeyTools(false);
                        }}
                        className="self-start ml-6 text-[11px] font-bold underline"
                      >
                        Enter your C... / G... address instead
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* STEP 2: CONNECT GOOGLE HEALTH SECOND */}
            {step === 2 && (
              <div className="flex flex-col gap-4">
                {/* Connected Wallet Summary Strip */}
                <div className="rounded-2xl bg-primary-fixed/35 px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="material-symbols-outlined material-symbols-filled text-[20px] text-primary shrink-0">
                      check_circle
                    </span>
                    <div className="min-w-0">
                      <div className="text-[12px] font-semibold text-on-primary-fixed truncate">
                        Wallet Linked · <span className="font-mono-num">{wallet.address}</span>
                      </div>
                      <div className="text-[11px] text-on-primary-fixed-variant tabular-nums">
                        {wallet.usdcBalance.toFixed(2)} USDC · {wallet.xlmBalance.toFixed(2)} XLM
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onDisconnectWallet();
                      setStep(1);
                    }}
                    className="text-[12px] font-semibold text-primary hover:underline shrink-0 min-h-[36px] px-2"
                  >
                    Switch
                  </button>
                </div>

                <div>
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-primary">
                    Step 2 of 2
                  </span>
                  <h2 className="font-display text-[22px] sm:text-[24px] leading-[30px] font-bold text-on-surface mt-1">
                    Connect Google Health
                  </h2>
                  <p className="text-[14px] leading-[21px] text-on-surface-variant mt-1">
                    Once linked, your Google Health connection stays active even when you close
                    StepVault — steps keep counting on your phone while you move and sync
                    automatically when you return.
                  </p>
                </div>

                {!health.connected ? (
                  <button
                    type="button"
                    onClick={onConnectGoogleHealth}
                    disabled={health.syncing}
                    className="w-full min-h-[52px] px-5 py-3.5 rounded-2xl bg-white border border-outline-variant/80 hover:bg-surface-container-low active:scale-[0.99] text-[#1f1f1f] text-[15px] font-semibold shadow-sm transition-all flex items-center justify-center gap-3 disabled:opacity-70"
                  >
                    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                    <span>
                      {health.syncing ? 'Connecting Google Health...' : 'Sign in with Google Health'}
                    </span>
                  </button>
                ) : (
                  <div className="flex flex-col gap-3">
                    <div className="rounded-2xl bg-primary-fixed/40 p-4 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {health.userPhotoUrl ? (
                          <img
                            src={health.userPhotoUrl}
                            alt={health.userName || 'Google account'}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-full object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0">
                            <span className="material-symbols-outlined text-[20px]">verified</span>
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold text-on-primary-fixed truncate">
                            {health.userName || 'Google Health Linked'}
                          </div>
                          <div className="text-[12px] text-on-primary-fixed-variant truncate">
                            {health.userEmail || 'Background step counting active'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onDisconnectGoogleHealth}
                        className="text-[12px] font-semibold text-on-primary-fixed-variant hover:underline shrink-0 min-h-[36px] px-2"
                      >
                        Unlink
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={onEnterHomescreen}
                      className="w-full min-h-[52px] px-5 py-3.5 rounded-2xl bg-primary text-on-primary text-[15px] font-semibold shadow-sm hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
                    >
                      <span>Enter StepVault Homescreen</span>
                      <span className="material-symbols-outlined text-[20px]">arrow_forward</span>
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

                <div className="text-[12px] text-on-surface-variant flex items-center gap-2 pt-1">
                  <span className="material-symbols-outlined text-[17px] text-primary shrink-0">
                    lock
                  </span>
                  <span>Read-only step count access · Automatic 24h post-game sync protection</span>
                </div>
              </div>
            )}

            {/* Subtle Secondary Escape Hatch */}
            <div className="pt-2 border-t border-outline-variant/25 flex items-center justify-between gap-3 text-[12px] text-on-surface-variant">
              <span>{step === 1 ? 'Step 1 unlocks Google Health sync' : 'Ready for homescreen'}</span>
              <button
                type="button"
                onClick={onEnterHomescreen}
                className="font-semibold text-primary hover:underline min-h-[36px] px-1"
              >
                Explore homescreen first
              </button>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CadenceDay,
  HealthSyncState,
  SessionNonceBinding,
  SignedStepAttestation,
  StellarNetwork,
  WalletState,
} from '../types/stepvault';
import {
  pollSessionHandoffStatus,
  requestSessionNonce,
  signStepAttestation,
  submitMobileHandoffSteps,
} from '../lib/funnelApi';
import {
  FitbitStepSyncResult,
  parseHealthExportFile,
} from '../lib/fitbitHealth';
import { getGoogleHealthAccessToken } from '../lib/googleHealth';
import { FunnelStepperHeader } from './FunnelStepperHeader';

interface FunnelSyncViewProps {
  wallet: WalletState;
  health: HealthSyncState;
  dailySteps: number;
  dailyStepGoal: number;
  weeklyCadence: CadenceDay[];
  sessionNonce: SessionNonceBinding | null;
  signedAttestation: SignedStepAttestation | null;
  hasActiveVault: boolean;
  mobileHandoffParams: { nonce: string; wallet: string } | null;
  onSelectNetwork: (network: StellarNetwork) => void;
  onSessionBound: (binding: SessionNonceBinding) => void;
  onAttestationSigned: (attestation: SignedStepAttestation) => void;
  onReceiveHandoffSteps: (todaySteps: number, buckets: CadenceDay[]) => void;
  onConnectGoogleFit: () => Promise<void>;
  onConnectFitbit: () => Promise<void>;
  onSyncHealthNow: () => Promise<void>;
  onDisconnectHealth: () => Promise<void>;
  onImportHealthExport: (result: FitbitStepSyncResult) => void;
  onBackToGate: () => void;
  onContinueToHome: () => void;
  onResumeActiveVault: () => void;
}

export const FunnelSyncView: React.FC<FunnelSyncViewProps> = ({
  wallet,
  health,
  dailySteps,
  dailyStepGoal,
  weeklyCadence,
  sessionNonce,
  signedAttestation,
  hasActiveVault,
  mobileHandoffParams,
  onSelectNetwork,
  onSessionBound,
  onAttestationSigned,
  onReceiveHandoffSteps,
  onConnectGoogleFit,
  onConnectFitbit,
  onSyncHealthNow,
  onDisconnectHealth,
  onImportHealthExport,
  onBackToGate,
  onContinueToHome,
  onResumeActiveVault,
}) => {
  const [bindingLoading, setBindingLoading] = useState(false);
  const [bindingError, setBindingError] = useState<string | null>(null);
  const [signingAttestation, setSigningAttestation] = useState(false);
  const [attestationError, setAttestationError] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [showQrPanel, setShowQrPanel] = useState(false);
  const [handoffState, setHandoffState] = useState<'idle' | 'polling' | 'received'>('idle');
  const [mobileSent, setMobileSent] = useState(false);
  const [mobileSubmitting, setMobileSubmitting] = useState(false);

  const handleUploadExportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAttestationError(null);
    setExportStatus(null);
    try {
      const content = await file.text();
      const parsed = parseHealthExportFile(content, file.name);
      onImportHealthExport(parsed);
      setExportStatus(
        `Loaded ${parsed.todaySteps.toLocaleString()} steps today from ${file.name}`
      );
      if (sessionNonce) {
        await buildSignedAttestation(
          sessionNonce,
          parsed.todaySteps,
          parsed.weeklyCadence,
          'android_health_connect'
        );
      }
    } catch (err) {
      setAttestationError(
        err instanceof Error ? err.message : 'Unable to parse Health Connect export file.'
      );
    }
  };

  // Bind short-lived session nonce on backend once wallet is present
  const ensureSessionNonce = async (forceRefresh = false): Promise<SessionNonceBinding | null> => {
    if (!wallet.connected || !wallet.fullAddress) return null;
    if (
      !forceRefresh &&
      sessionNonce &&
      sessionNonce.walletAddress === wallet.fullAddress &&
      sessionNonce.network === wallet.network &&
      sessionNonce.expiresAt > Date.now() + 30_000
    ) {
      return sessionNonce;
    }

    setBindingLoading(true);
    setBindingError(null);
    try {
      const bound = await requestSessionNonce({
        walletAddress: wallet.fullAddress,
        signerType: wallet.signerType,
        network: wallet.network,
      });
      onSessionBound(bound);
      return bound;
    } catch (err) {
      setBindingError(err instanceof Error ? err.message : 'Unable to bind wallet session.');
      return null;
    } finally {
      setBindingLoading(false);
    }
  };

  useEffect(() => {
    if (!mobileHandoffParams && wallet.connected && wallet.fullAddress) {
      void ensureSessionNonce();
    }
  }, [wallet.connected, wallet.fullAddress, wallet.network]);

  // Generate QR code image data URL whenever handoffUrl is available
  useEffect(() => {
    if (!sessionNonce?.handoffUrl) {
      setQrDataUrl(null);
      return;
    }
    let active = true;
    void QRCode.toDataURL(sessionNonce.handoffUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#003c2a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [sessionNonce?.handoffUrl]);

  // Desktop polling loop while QR handoff panel is open and waiting
  useEffect(() => {
    if (!showQrPanel || !sessionNonce || !wallet.fullAddress || handoffState === 'received') {
      return;
    }
    setHandoffState('polling');
    const timer = window.setInterval(() => {
      void pollSessionHandoffStatus(sessionNonce.nonce, wallet.fullAddress)
        .then(async (status) => {
          if (status.handoffStatus === 'received' && status.handoffData) {
            setHandoffState('received');
            const convertedBuckets: CadenceDay[] = status.handoffData.dailyBuckets.map((b, i) => ({
              day: b.date.slice(0, 3) || `D${i + 1}`,
              date: b.date,
              steps: b.steps,
              cadenceSpm: b.cadenceSpm || 110,
              distanceKm: Number((b.steps * 0.00076).toFixed(1)),
              attested: b.steps > 0,
            }));
            onReceiveHandoffSteps(status.handoffData.todaySteps, convertedBuckets);
            await buildSignedAttestation(
              sessionNonce,
              status.handoffData.todaySteps,
              convertedBuckets,
              status.handoffData.source
            );
          }
        })
        .catch(() => {
          // Keep polling quietly until nonce expires or user refreshes
        });
    }, 2500);
    return () => window.clearInterval(timer);
  }, [showQrPanel, sessionNonce?.nonce, wallet.fullAddress, handoffState]);

  const buildSignedAttestation = async (
    bound: SessionNonceBinding,
    stepsToday: number,
    buckets: CadenceDay[],
    source: 'fitbit_oauth' | 'android_health_connect' | 'google_fit_oauth'
  ) => {
    setSigningAttestation(true);
    setAttestationError(null);
    try {
      const signed = await signStepAttestation({
        nonce: bound.nonce,
        walletAddress: bound.walletAddress,
        network: bound.network,
        vaultId: 'vault-five-day-friend',
        dailyStepTarget: dailyStepGoal,
        source,
        dailyBuckets: buckets.map((b, idx) => ({
          dayIndex: idx,
          date: b.date,
          day: b.day,
          steps: b.steps,
          cadenceSpm: b.cadenceSpm,
        })),
        todaySteps: stepsToday,
        googleAccessToken:
          source === 'google_fit_oauth' ? getGoogleHealthAccessToken() : undefined,
      });
      onAttestationSigned(signed);
    } catch (err) {
      setAttestationError(
        err instanceof Error ? err.message : 'Unable to sign step attestation payload.'
      );
    } finally {
      setSigningAttestation(false);
    }
  };

  // Automatically request signed attestation whenever Google Fit, Fitbit, or Export sync completes cleanly
  useEffect(() => {
    if (
      !mobileHandoffParams &&
      health.connected &&
      !health.error &&
      sessionNonce &&
      !signingAttestation &&
      !attestationError &&
      (!signedAttestation ||
        signedAttestation.nonce !== sessionNonce.nonce ||
        signedAttestation.steps !== dailySteps)
    ) {
      const resolvedSource =
        health.activeSource === 'fitbit'
          ? 'fitbit_oauth'
          : health.activeSource === 'export'
            ? 'android_health_connect'
            : 'google_fit_oauth';
      void buildSignedAttestation(sessionNonce, dailySteps, weeklyCadence, resolvedSource);
    }
  }, [
    health.connected,
    health.error,
    health.activeSource,
    sessionNonce?.nonce,
    dailySteps,
    signedAttestation?.nonce,
    signedAttestation?.steps,
  ]);

  const handlePrimaryGoogleFitSync = () => {
    const hasValidNonce =
      sessionNonce &&
      sessionNonce.walletAddress === wallet.fullAddress &&
      sessionNonce.network === wallet.network &&
      sessionNonce.expiresAt > Date.now() + 30_000;

    if (!hasValidNonce) {
      void ensureSessionNonce();
    }

    // Must trigger popup synchronously inside click event so browser does not block it
    if (health.connected && health.activeSource === 'google_fit' && getGoogleHealthAccessToken()) {
      void onSyncHealthNow();
    } else {
      void onConnectGoogleFit();
    }
  };

  const handleSecondaryFitbitSync = () => {
    const hasValidNonce =
      sessionNonce &&
      sessionNonce.walletAddress === wallet.fullAddress &&
      sessionNonce.network === wallet.network &&
      sessionNonce.expiresAt > Date.now() + 30_000;

    if (!hasValidNonce) {
      void ensureSessionNonce();
    }

    if (health.connected && health.activeSource === 'fitbit' && !health.needsTokenRefresh) {
      void onSyncHealthNow();
    } else {
      void onConnectFitbit();
    }
  };

  const handleSendMobileHandoff = async () => {
    if (!mobileHandoffParams) return;
    setMobileSubmitting(true);
    setBindingError(null);
    try {
      await submitMobileHandoffSteps({
        nonce: mobileHandoffParams.nonce,
        walletAddress: mobileHandoffParams.wallet,
        todaySteps: dailySteps,
        dailyBuckets: weeklyCadence.map((b, idx) => ({
          dayIndex: idx,
          date: b.date,
          steps: b.steps,
          cadenceSpm: b.cadenceSpm,
        })),
        source: 'android_health_connect',
        deviceLabel: 'Android Health Connect Companion',
      });
      setMobileSent(true);
    } catch (err) {
      setBindingError(
        err instanceof Error ? err.message : 'Could not push steps to desktop session.'
      );
    } finally {
      setMobileSubmitting(false);
    }
  };

  // Mobile Companion QR Handoff Sub-view
  if (mobileHandoffParams) {
    return (
      <div className="min-h-[100dvh] w-full bg-surface text-on-surface flex flex-col justify-center px-5 py-8">
        <div className="max-w-md mx-auto w-full bg-surface-container-lowest rounded-[1.75rem] border border-outline-variant/35 p-6 shadow-sm flex flex-col gap-5">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
              Android Health Connect Handoff
            </span>
            <h1 className="font-display text-[22px] font-bold text-on-surface mt-1">
              Sync steps to your desktop session
            </h1>
            <p className="text-[13px] text-on-surface-variant mt-1">
              Bound wallet:{' '}
              <span className="font-mono-num font-semibold text-on-surface">
                {mobileHandoffParams.wallet.slice(0, 6)}...{mobileHandoffParams.wallet.slice(-4)}
              </span>
            </p>
          </div>

          {!health.connected ? (
            <button
              type="button"
              disabled={health.syncing}
              onClick={onConnectGoogleFit}
              className="w-full min-h-[50px] px-4 rounded-xl bg-white border border-outline-variant/70 text-[#1f1f1f] text-[14px] font-semibold flex items-center justify-center gap-2.5"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>{health.syncing ? 'Connecting Google...' : 'Sign in with Google'}</span>
            </button>
          ) : (
            <div className="rounded-xl bg-surface-container-low p-4 text-[13px] tabular-nums">
              <div className="font-semibold text-on-surface">
                Today’s steps: {dailySteps.toLocaleString()}
              </div>
              <div className="text-on-surface-variant mt-0.5">
                {weeklyCadence.length} days verified from {health.userName || health.userEmail || 'Health Connect'}
              </div>
            </div>
          )}

          {mobileSent ? (
            <div className="rounded-xl bg-primary-fixed/45 p-4 text-[13px] font-semibold text-on-primary-fixed">
              Steps sent! Your desktop browser will advance automatically.
            </div>
          ) : (
            <button
              type="button"
              disabled={mobileSubmitting}
              onClick={handleSendMobileHandoff}
              className="w-full min-h-[50px] px-4 rounded-xl bg-primary text-on-primary text-[14px] font-semibold disabled:opacity-60"
            >
              {mobileSubmitting ? 'Sending...' : 'Send Steps to Desktop Session'}
            </button>
          )}

          {bindingError && (
            <div className="rounded-xl bg-error-container text-on-error-container p-3 text-[12px]">
              {bindingError}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] w-full bg-surface text-on-surface flex flex-col">
      <FunnelStepperHeader
        currentRoute="/sync"
        walletConnected={wallet.connected}
        attestationReady={health.connected && !health.error}
        network={wallet.network}
        onSelectNetwork={onSelectNetwork}
        onNavigateFunnel={(route) => {
          if (route === '/') onBackToGate();
          if (route === '/app' && health.connected && !health.error) onContinueToHome();
        }}
        canResumeDashboard={hasActiveVault || (wallet.connected && health.connected && !health.error)}
        onResumeDashboard={onResumeActiveVault}
      />

      <main className="flex-1 w-full max-w-5xl mx-auto px-5 sm:px-8 py-8 sm:py-12 flex flex-col gap-6">
        {/* Session Binding Banner */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="text-[12px] font-medium text-on-surface-variant flex flex-wrap items-center gap-2 tabular-nums">
              <span>Step 2 of 3 · Verify</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num text-on-surface">{wallet.address}</span>
              <span aria-hidden="true">·</span>
              <span>
                {sessionNonce
                  ? `Session nonce ${sessionNonce.nonce.slice(0, 8)}...`
                  : bindingLoading
                    ? 'Binding session nonce...'
                    : 'Session unbound'}
              </span>
            </div>
            <h1 className="font-display text-[28px] sm:text-[34px] leading-[1.15] font-bold tracking-[-0.02em] text-on-surface mt-1">
              Sync &amp; verify your fitness stream
            </h1>
            <p className="text-[14px] sm:text-[15px] text-on-surface-variant mt-1 max-w-2xl">
              Sign in with Google Fit, connect Fitbit, or pair Android Health Connect to unlock your
              StepVault Homescreen where you can create or join live games.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void ensureSessionNonce(true)}
            disabled={bindingLoading}
            className="min-h-[40px] px-4 rounded-xl bg-surface-container-low hover:bg-surface-container text-[13px] font-semibold text-on-surface whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            {bindingLoading ? 'Binding...' : 'Refresh Nonce'}
          </button>
        </div>

        {(bindingError || health.error || attestationError) && (
          <div className="rounded-2xl bg-error-container text-on-error-container px-4 py-3 text-[13px] flex items-start gap-2">
            <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5">error</span>
            <span>{bindingError || health.error || attestationError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Google Fit OAuth + Fitbit + Android Health Connect QR Handoff */}
          <section className="lg:col-span-6 bg-surface-container-lowest rounded-[1.75rem] border border-outline-variant/35 p-6 sm:p-7 shadow-sm flex flex-col gap-5">
            <div>
              <h2 className="font-display text-[19px] font-bold text-on-surface">
                1. Pull verified step telemetry
              </h2>
              <p className="text-[13px] text-on-surface-variant mt-1 leading-relaxed">
                Authorize Google Fit step history with your Google account, connect Fitbit, or hand
                off to Android Health Connect via QR.
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              {/* Official Google Sign-In Button */}
              <button
                type="button"
                disabled={health.syncing}
                onClick={handlePrimaryGoogleFitSync}
                className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-white border border-[#747775]/50 hover:bg-[#f8fafd] text-[#1f1f1f] text-[15px] font-semibold shadow-sm disabled:opacity-60 transition-all flex items-center justify-center gap-3 whitespace-nowrap"
              >
                {health.syncing ? (
                  <span className="material-symbols-outlined text-[20px] text-primary animate-spin">
                    sync
                  </span>
                ) : (
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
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
                )}
                <span>
                  {health.syncing
                    ? 'Connecting...'
                    : health.connected && health.activeSource === 'google_fit'
                      ? `Refresh Google Fit (${health.userEmail || health.userName || 'Verified'})`
                      : 'Sign in with Google'}
                </span>
              </button>

              {/* Secondary Fitbit Connect */}
              <button
                type="button"
                disabled={health.syncing}
                onClick={handleSecondaryFitbitSync}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#002A3A] hover:bg-[#00394E] text-white text-[14px] font-semibold shadow-sm disabled:opacity-60 transition-all flex items-center justify-center gap-2.5 whitespace-nowrap"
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
                <span>
                  {health.connected && health.activeSource === 'fitbit'
                    ? `Refresh Fitbit (${health.userName || 'Connected'})`
                    : 'Or Connect Fitbit'}
                </span>
              </button>

              {health.connected && (
                <div className="flex items-center justify-between gap-2 px-1 text-[12px] text-on-surface-variant">
                  <span className="truncate">
                    Linked:{' '}
                    <strong className="text-on-surface">
                      {health.userName || health.userEmail || 'Health Account'}
                    </strong>
                    {health.userEmail && health.userName ? ` · ${health.userEmail}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => void onDisconnectHealth()}
                    className="font-semibold text-primary hover:underline shrink-0"
                  >
                    Sign out
                  </button>
                </div>
              )}
            </div>

            {exportStatus && (
              <div className="rounded-xl bg-primary-fixed/40 px-3.5 py-2.5 text-[12px] font-semibold text-on-primary-fixed">
                {exportStatus}
              </div>
            )}

            {/* Google Takeout / Health Connect / Fitbit File Upload */}
            <div className="pt-3 border-t border-outline-variant/25 flex items-center justify-between gap-3">
              <div>
                <div className="text-[14px] font-semibold text-on-surface">
                  Health Connect / Takeout Export
                </div>
                <div className="text-[12px] text-on-surface-variant">
                  Import a real `.json` or `.csv` daily step export
                </div>
              </div>
              <label className="min-h-[40px] px-3.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-[12px] font-semibold text-primary whitespace-nowrap shrink-0 inline-flex items-center cursor-pointer">
                <span>Upload File</span>
                <input
                  type="file"
                  accept=".json,.csv,application/json,text/csv"
                  onChange={handleUploadExportFile}
                  className="sr-only"
                />
              </label>
            </div>

            {/* Android Health Connect QR + Deep Link Handoff */}
            <div className="pt-4 border-t border-outline-variant/25 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[14px] font-semibold text-on-surface">
                    Android Health Connect Handoff
                  </div>
                  <div className="text-[12px] text-on-surface-variant">
                    Scan on mobile to read device Health Connect &amp; push to this session
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQrPanel((prev) => !prev)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-[12px] font-semibold text-primary whitespace-nowrap shrink-0"
                >
                  {showQrPanel ? 'Hide QR' : 'Use Phone QR'}
                </button>
              </div>

              {showQrPanel && sessionNonce && (
                <div className="rounded-2xl bg-surface-container-low p-4 flex flex-col sm:flex-row items-center gap-4">
                  <div className="w-36 h-36 rounded-xl bg-white p-2 border border-outline-variant/30 flex items-center justify-center shrink-0">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt="Scan with phone to sync Android Health Connect"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <span className="text-[11px] text-on-surface-variant">Generating QR...</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col gap-2">
                    <div className="text-[12px] font-semibold text-on-surface">
                      {handoffState === 'received'
                        ? 'Mobile Health Connect received'
                        : 'Polling session for mobile sync...'}
                    </div>
                    <p className="text-[12px] text-on-surface-variant leading-snug">
                      Open this link on your Android device or launch Health Connect directly with
                      the bound nonce.
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <a
                        href={sessionNonce.androidDeepLink}
                        className="min-h-[38px] px-3 rounded-lg bg-primary text-on-primary text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <span className="material-symbols-outlined text-[15px]">smartphone</span>
                        <span>Open Health Connect App</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(sessionNonce.handoffUrl).catch(() => {});
                        }}
                        className="min-h-[38px] px-3 rounded-lg bg-surface-container-lowest border border-outline-variant/40 text-[12px] font-semibold text-on-surface whitespace-nowrap"
                      >
                        Copy Mobile Link
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Right: Signed Attestation Preview */}
          <section className="lg:col-span-6 bg-surface-container-lowest rounded-[1.75rem] border border-outline-variant/35 p-6 sm:p-7 shadow-sm flex flex-col gap-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-[19px] font-bold text-on-surface">
                  2. Signed Attestation Preview
                </h2>
                <p className="text-[13px] text-on-surface-variant mt-0.5">
                  Backend-verified payload passed to the Soroban contract
                </p>
              </div>
              {signedAttestation && (
                <button
                  type="button"
                  disabled={signingAttestation || !sessionNonce}
                  onClick={() => {
                    if (sessionNonce) {
                      void buildSignedAttestation(
                        sessionNonce,
                        dailySteps,
                        weeklyCadence,
                        signedAttestation.source
                      );
                    }
                  }}
                  className="min-h-[36px] px-3 rounded-lg bg-surface-container-low hover:bg-surface-container text-[12px] font-semibold text-primary shrink-0"
                >
                  {signingAttestation ? 'Signing...' : 'Re-sign'}
                </button>
              )}
            </div>

            {signingAttestation ? (
              <div className="py-10 text-center text-[13px] text-on-surface-variant">
                Validating anti-cheat cadence &amp; signing attestation payload...
              </div>
            ) : signedAttestation ? (
              <>
                <div className="grid grid-cols-2 gap-3 tabular-nums">
                  <div className="rounded-xl bg-surface-container-low p-3.5">
                    <div className="text-[11px] font-semibold text-on-surface-variant">
                      Verified Today Steps
                    </div>
                    <div className="font-display text-[22px] font-bold text-on-surface mt-0.5">
                      {signedAttestation.steps.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-xl bg-surface-container-low p-3.5">
                    <div className="text-[11px] font-semibold text-on-surface-variant">
                      Challenge Daily Target
                    </div>
                    <div className="font-display text-[22px] font-bold text-primary mt-0.5">
                      {signedAttestation.target.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-xl bg-surface-container-low p-3.5">
                    <div className="text-[11px] font-semibold text-on-surface-variant">
                      Attested Source
                    </div>
                    <div className="text-[13px] font-semibold text-on-surface mt-1">
                      {signedAttestation.source === 'fitbit_oauth'
                        ? 'Fitbit OAuth 2.0'
                        : signedAttestation.source === 'android_health_connect'
                          ? 'Android Health Connect'
                          : 'Google Fit OAuth'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-surface-container-low p-3.5">
                    <div className="text-[11px] font-semibold text-on-surface-variant">
                      Last Synced
                    </div>
                    <div className="text-[13px] font-semibold text-on-surface mt-1">
                      {new Date(signedAttestation.lastSyncedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                </div>

                {/* Canonical Signed Payload Fields */}
                <div className="rounded-xl border border-outline-variant/35 p-4 flex flex-col gap-2 text-[12px] tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-on-surface-variant">Nonce</span>
                    <span className="font-mono-num font-semibold text-on-surface">
                      {signedAttestation.nonce.slice(0, 14)}...
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-on-surface-variant">Deadline (UNIX)</span>
                    <span className="font-mono-num text-on-surface">
                      {signedAttestation.deadline}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-on-surface-variant">Ed25519 Signature</span>
                    <span className="font-mono-num text-primary truncate max-w-[190px]">
                      0x{signedAttestation.signature.slice(0, 18)}...
                    </span>
                  </div>
                  <div className="pt-2 border-t border-outline-variant/25 text-[11px] text-on-surface-variant flex flex-col gap-1">
                    {signedAttestation.checks.map((check) => (
                      <div key={check} className="flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[14px] text-primary">
                          check
                        </span>
                        <span>{check}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onContinueToHome}
                  className="w-full min-h-[52px] px-6 py-3.5 rounded-2xl bg-primary text-on-primary text-[15px] font-semibold shadow-sm hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <span>Enter StepVault Homescreen</span>
                  <span className="material-symbols-outlined text-[20px]">arrow_forward</span>
                </button>
              </>
            ) : health.connected && !health.error ? (
              <div className="rounded-xl bg-surface-container-low p-6 text-center flex flex-col items-center gap-4">
                <span className="material-symbols-outlined text-[32px] text-primary">
                  check_circle
                </span>
                <div className="text-[15px] font-semibold text-on-surface">
                  Fitness stream connected ({dailySteps.toLocaleString()} steps today)
                </div>
                <button
                  type="button"
                  onClick={onContinueToHome}
                  className="w-full min-h-[52px] px-6 py-3.5 rounded-2xl bg-primary text-on-primary text-[15px] font-semibold shadow-sm hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <span>Enter StepVault Homescreen</span>
                  <span className="material-symbols-outlined text-[20px]">arrow_forward</span>
                </button>
              </div>
            ) : (
              <div className="rounded-xl bg-surface-container-low p-6 text-center flex flex-col items-center gap-2">
                <span className="material-symbols-outlined text-[28px] text-on-surface-variant">
                  verified_user
                </span>
                <div className="text-[14px] font-semibold text-on-surface">
                  Waiting for verified step sync
                </div>
                <p className="text-[12px] text-on-surface-variant max-w-xs">
                  Sign in with Google Fit, connect Fitbit, or scan the Android Health Connect QR to
                  enter the Homescreen and create or join a game.
                </p>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};

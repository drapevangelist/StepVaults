import React from 'react';
import { FunnelRoute, StellarNetwork } from '../types/stepvault';
import { StepVaultLogo } from './StepVaultLogo';

interface FunnelStepperHeaderProps {
  currentRoute: Exclude<FunnelRoute, '/app'>;
  walletConnected: boolean;
  attestationReady: boolean;
  network: StellarNetwork;
  onSelectNetwork: (network: StellarNetwork) => void;
  onNavigateFunnel: (route: Exclude<FunnelRoute, '/app'>) => void;
  onResumeDashboard?: () => void;
  canResumeDashboard?: boolean;
}

export const FunnelStepperHeader: React.FC<FunnelStepperHeaderProps> = ({
  currentRoute,
  walletConnected,
  attestationReady,
  network,
  onSelectNetwork,
  onNavigateFunnel,
  onResumeDashboard,
  canResumeDashboard = false,
}) => {
  const steps: Array<{
    route: Exclude<FunnelRoute, '/app'>;
    num: number;
    label: string;
    done: boolean;
    enabled: boolean;
  }> = [
    {
      route: '/',
      num: 1,
      label: 'Wallet',
      done: walletConnected,
      enabled: true,
    },
    {
      route: '/sync',
      num: 2,
      label: 'Health',
      done: attestationReady,
      enabled: walletConnected,
    },
    {
      route: '/stake',
      num: 3,
      label: 'Vault',
      done: false,
      enabled: walletConnected && attestationReady,
    },
  ];

  return (
    <header className="w-full border-b border-outline-variant/25 bg-surface/95 backdrop-blur-md sticky top-0 z-30">
      <div className="max-w-5xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigateFunnel('/')}
          className="flex items-center gap-2 shrink-0 min-h-[44px] focus-visible:outline-2 focus-visible:outline-primary rounded-lg"
        >
          <StepVaultLogo className="w-7 h-7 shrink-0" />
          <span className="font-display text-[18px] font-bold tracking-[-0.015em] text-primary whitespace-nowrap">
            StepVault
          </span>
        </button>

        {/* Zone 2: Slim 1. Wallet -> 2. Health -> 3. Vault Stepper */}
        <nav
          aria-label="Onboarding steps"
          className="flex items-center gap-2 sm:gap-4 overflow-x-auto no-scrollbar"
        >
          {steps.map((st, idx) => {
            const isActive = currentRoute === st.route;
            return (
              <React.Fragment key={st.route}>
                <button
                  type="button"
                  disabled={!st.enabled}
                  onClick={() => {
                    if (st.enabled) onNavigateFunnel(st.route);
                  }}
                  className={`flex items-center gap-1.5 min-h-[40px] px-1.5 rounded-lg text-[13px] whitespace-nowrap shrink-0 transition-colors disabled:opacity-40 ${
                    isActive
                      ? 'font-bold text-primary'
                      : st.done
                        ? 'font-semibold text-on-surface hover:text-primary'
                        : 'font-medium text-on-surface-variant'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                      isActive || st.done
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-container-high text-on-surface-variant'
                    }`}
                  >
                    {st.done && !isActive ? '✓' : st.num}
                  </span>
                  <span>{st.label}</span>
                </button>
                {idx < steps.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="text-on-surface-variant/45 text-[12px] shrink-0 select-none"
                  >
                    →
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </nav>

        {/* Zone 3: Network Selector + Optional Resume Link */}
        <div className="flex items-center gap-2 shrink-0">
          {canResumeDashboard && onResumeDashboard && (
            <button
              type="button"
              onClick={onResumeDashboard}
              className="hidden md:inline-flex items-center min-h-[36px] px-2.5 text-[12px] font-semibold text-primary hover:underline whitespace-nowrap shrink-0"
            >
              Resume vault
            </button>
          )}
          <div
            role="group"
            aria-label="Stellar Network"
            className="inline-flex items-center p-0.5 rounded-lg bg-surface-container-low border border-outline-variant/35 shrink-0"
          >
            {(['Stellar Mainnet', 'Stellar Testnet'] as const).map((net) => {
              const selected = network === net;
              const shortLabel = net === 'Stellar Mainnet' ? 'Mainnet' : 'Testnet';
              return (
                <button
                  key={net}
                  type="button"
                  onClick={() => onSelectNetwork(net)}
                  className={`px-2.5 py-1 rounded-md text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors min-h-[30px] ${
                    selected
                      ? 'bg-surface-container-lowest text-primary shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </header>
  );
};

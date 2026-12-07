import React from 'react';
import { LegalTopic } from '../types/stepvault';
import { StepVaultLogo } from './StepVaultLogo';

interface FooterProps {
  onOpenLegal: (topic: LegalTopic) => void;
}

export const Footer: React.FC<FooterProps> = ({ onOpenLegal }) => {
  return (
    <footer className="w-full bg-surface-container-low py-10 mt-auto">
      <div className="w-full max-w-[1280px] mx-auto px-5 md:px-8 lg:px-12 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 flex-wrap justify-center md:justify-start">
          <StepVaultLogo className="w-6 h-6 opacity-80" />
          <span className="font-display text-[16px] leading-[24px] font-semibold text-tertiary">
            StepVault
          </span>
          <span className="text-[13px] leading-[18px] text-on-surface-variant ml-1">
            © 2026 StepVault Inc. Clean Vitality.
          </span>
        </div>

        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => onOpenLegal('privacy')}
            className="text-[12px] leading-[16px] font-semibold tracking-[0.02em] text-on-surface-variant hover:text-primary transition-colors whitespace-nowrap"
          >
            Privacy Rituals
          </button>
          <button
            type="button"
            onClick={() => onOpenLegal('terms')}
            className="text-[12px] leading-[16px] font-semibold tracking-[0.02em] text-on-surface-variant hover:text-primary transition-colors whitespace-nowrap"
          >
            Terms of Vitality
          </button>
          <button
            type="button"
            onClick={() => onOpenLegal('support')}
            className="text-[12px] leading-[16px] font-semibold tracking-[0.02em] text-on-surface-variant hover:text-primary transition-colors whitespace-nowrap"
          >
            Support
          </button>
        </div>
      </div>
    </footer>
  );
};

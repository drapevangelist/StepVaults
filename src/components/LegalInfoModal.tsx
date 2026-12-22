import React, { useState } from 'react';
import { LegalTopic } from '../types/stepvault';

interface LegalInfoModalProps {
  topic: LegalTopic | null;
  onClose: () => void;
}

export const LegalInfoModal: React.FC<LegalInfoModalProps> = ({ topic, onClose }) => {
  const [supportSent, setSupportSent] = useState(false);
  const [message, setMessage] = useState('');

  if (!topic) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-on-surface/25 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg bg-surface-container-lowest rounded-[2rem] shadow-xl p-6 sm:p-8 flex flex-col gap-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-primary-fixed text-on-primary-fixed flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]">
                {topic === 'privacy'
                  ? 'shield_lock'
                  : topic === 'terms'
                    ? 'gavel'
                    : 'support_agent'}
              </span>
            </div>
            <div>
              <h2 className="font-display text-[20px] font-semibold text-on-surface">
                {topic === 'privacy'
                  ? 'Privacy Rituals'
                  : topic === 'terms'
                    ? 'Terms of Vitality'
                    : 'Athlete & Protocol Support'}
              </h2>
              <p className="text-[13px] text-on-surface-variant">
                StepVault Zero-Knowledge Step Verification
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full bg-surface-container-low hover:bg-surface-container flex items-center justify-center text-on-surface-variant"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {topic === 'privacy' && (
          <div className="space-y-3 text-[14px] leading-relaxed text-on-surface-variant">
            <p>
              StepVault reads only aggregated daily step counts and cadence variance ranges from
              your authorized Google Health stream.
            </p>
            <p>
              GPS tracks, heart-rate waveforms, and sleep schedules never leave your device. Our
              biometric oracle signs a zero-knowledge cadence proof submitted to the Soroban vault
              contract.
            </p>
          </div>
        )}

        {topic === 'terms' && (
          <div className="space-y-3 text-[14px] leading-relaxed text-on-surface-variant">
            <p>
              Milestone Vaults hold participant USDC and XLM stakes on Stellar Mainnet during the
              challenge window, plus a 24-hour post-game Google Health sync buffer.
            </p>
            <p>
              Each deposit is divided equally by the challenge duration. Missed days forfeit 1
              daily slice—90% is shared among full-streak finishers and 10% routes to the creator
              development wallet—while completed days return to the player.
            </p>
          </div>
        )}

        {topic === 'support' && (
          <div className="space-y-4">
            {supportSent ? (
              <div className="bg-primary-fixed/40 text-on-primary-fixed rounded-2xl p-4 flex items-center gap-3">
                <span className="material-symbols-outlined text-primary">check_circle</span>
                <p className="text-[14px] font-medium">
                  Support ticket logged. Our protocol team responds within 4 hours.
                </p>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!message.trim()) return;
                  setSupportSent(true);
                  setMessage('');
                }}
                className="flex flex-col gap-3"
              >
                <label className="text-[13px] font-semibold text-on-surface">
                  Describe your wallet or health stream question
                </label>
                <textarea
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="e.g., Need help verifying my Freighter SEP-10 session or Google Health step sync..."
                  className="w-full rounded-2xl bg-surface-container-low p-3.5 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:outline-2 focus:outline-primary"
                  required
                />
                <button
                  type="submit"
                  className="self-end px-5 py-2.5 rounded-full bg-primary text-on-primary text-[14px] font-semibold hover:opacity-95 transition-opacity"
                >
                  Send Support Request
                </button>
              </form>
            )}
          </div>
        )}

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={() => {
              setSupportSent(false);
              onClose();
            }}
            className="px-5 py-2 rounded-full bg-surface-container-low hover:bg-surface-container text-[14px] font-semibold text-on-surface"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

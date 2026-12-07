import React, { useState, useRef, useEffect } from 'react';
import { HealthSyncState, NavView, NotificationItem, WalletState } from '../types/stepvault';
import { AVATARS } from '../data/initialData';
import { StepVaultLogo } from './StepVaultLogo';

interface HeaderProps {
  activeView: NavView;
  onNavigate: (view: NavView) => void;
  onSyncOrLinkHealth: () => void;
  onOpenWalletModal: () => void;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  onSelectNotification: (id: string) => void;
  wallet: WalletState;
  health: HealthSyncState;
}

const NAV_ITEMS: { id: NavView; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'milestone-vaults', label: 'Milestone Vaults' },
  { id: 'leaderboard', label: 'Leaderboard' },
  { id: 'activity-insights', label: 'Activity & Insights' },
];

export const Header: React.FC<HeaderProps> = ({
  activeView,
  onNavigate,
  onSyncOrLinkHealth,
  onOpenWalletModal,
  notifications,
  onMarkAllRead,
  onSelectNotification,
  wallet,
  health,
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  return (
    <header className="fixed top-0 w-full z-40 bg-surface/90 backdrop-blur-md shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
      <div className="h-20 w-full px-5 md:px-8 lg:px-12 flex items-center justify-between gap-4">
        {/* Left: Brand & Navigation */}
        <div className="flex items-center gap-6 min-w-0">
          <button
            type="button"
            onClick={() => {
              onNavigate('dashboard');
              setMobileMenuOpen(false);
            }}
            className="flex items-center gap-2.5 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary rounded-lg"
          >
            <StepVaultLogo className="w-8 h-8 shrink-0" />
            <span className="font-display text-[20px] leading-[28px] font-semibold tracking-[-0.01em] text-primary whitespace-nowrap">
              StepVault
            </span>
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-1 p-1 rounded-full bg-surface-container-low"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`px-4 py-1.5 rounded-full text-[14px] leading-[20px] font-semibold tracking-[0.01em] whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-primary ${
                    isActive
                      ? 'bg-surface-container-high text-primary'
                      : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-3 md:gap-4 shrink-0">
          <button
            type="button"
            onClick={onOpenWalletModal}
            className="hidden xl:inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-surface-container-low hover:bg-surface-container text-on-surface text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors"
            title="Manage Stellar Wallet & Google Health Sync"
          >
            <span className="material-symbols-outlined text-[17px] text-primary">
              account_balance_wallet
            </span>
            <span className={wallet.connected ? 'font-mono-num' : ''}>
              {wallet.connected ? wallet.address : 'Connect Veil'}
            </span>
          </button>

          <button
            type="button"
            onClick={onSyncOrLinkHealth}
            disabled={health.syncing}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[14px] leading-[20px] font-semibold tracking-[0.01em] shadow-sm hover:opacity-90 active:scale-95 transition-all whitespace-nowrap shrink-0 disabled:opacity-65 ${
              health.connected
                ? 'bg-primary text-on-primary'
                : 'bg-secondary-container text-on-secondary'
            }`}
          >
            <span className={`material-symbols-outlined text-[18px] ${health.syncing ? 'animate-spin' : ''}`}>
              {health.connected ? 'sync' : 'monitor_heart'}
            </span>
            <span>
              {health.syncing
                ? 'Syncing...'
                : health.connected
                  ? 'Auto-Synced'
                  : 'Connect Health'}
            </span>
          </button>

          {/* Notifications */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label="Notifications"
              aria-expanded={notifOpen}
              className="relative w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors focus-visible:outline-2 focus-visible:outline-primary"
            >
              <span className="material-symbols-outlined text-[22px]">notifications</span>
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-secondary-container text-on-secondary text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-surface-container-lowest rounded-2xl shadow-xl border border-outline-variant/40 overflow-hidden z-50">
                <div className="px-4 py-3 bg-surface-container-low flex items-center justify-between">
                  <span className="font-display text-[14px] font-semibold text-on-surface">
                    Activity Alerts
                  </span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={onMarkAllRead}
                      className="text-[12px] font-semibold text-primary hover:underline"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="divide-y divide-outline-variant/25 max-h-80 overflow-y-auto">
                  {notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        onSelectNotification(n.id);
                        setNotifOpen(false);
                      }}
                      className={`w-full text-left px-4 py-3 hover:bg-surface-container-low transition-colors flex items-start gap-3 ${
                        !n.read ? 'bg-primary-fixed/15' : ''
                      }`}
                    >
                      <div className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center shrink-0 mt-0.5 text-primary">
                        <span className="material-symbols-outlined text-[18px]">
                          {n.kind === 'attestation'
                            ? 'verified'
                            : n.kind === 'yield'
                              ? 'payments'
                              : 'flag'}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-semibold text-on-surface truncate">
                            {n.title}
                          </span>
                          <span className="text-[11px] text-on-surface-variant shrink-0">
                            {n.timestamp}
                          </span>
                        </div>
                        <p className="text-[12px] text-on-surface-variant mt-0.5 leading-snug">
                          {n.detail}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Profile Avatar */}
          <button
            type="button"
            onClick={() => {
              onNavigate('profile-settings');
              setMobileMenuOpen(false);
            }}
            aria-label="Open profile and settings"
            className={`flex items-center pl-0.5 rounded-full transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
              activeView === 'profile-settings' ? 'ring-2 ring-primary' : ''
            }`}
          >
            <img
              alt={health.userName || 'Athlete profile'}
              src={health.userPhotoUrl || AVATARS.elena}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover ring-2 ring-surface-container-high hover:ring-primary-fixed transition-all"
            />
          </button>

          {/* Mobile menu toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="lg:hidden w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-low"
          >
            <span className="material-symbols-outlined text-[22px]">
              {mobileMenuOpen ? 'close' : 'menu'}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Nav Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-surface-container-lowest border-t border-outline-variant/30 px-5 py-3 shadow-md">
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onNavigate(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full text-left px-4 py-2.5 rounded-xl text-[14px] font-semibold transition-colors ${
                    isActive
                      ? 'bg-primary-fixed/40 text-primary'
                      : 'text-on-surface-variant hover:bg-surface-container-low'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                onOpenWalletModal();
                setMobileMenuOpen(false);
              }}
              className="w-full text-left px-4 py-2.5 rounded-xl text-[14px] font-semibold text-primary hover:bg-surface-container-low flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px]">
                account_balance_wallet
              </span>
              <span>Wallet &amp; Health Sync ({wallet.address})</span>
            </button>
          </div>
        </div>
      )}
    </header>
  );
};

import React from 'react';
import { NavView } from '../types/stepvault';

interface MobileBottomNavProps {
  activeView: NavView;
  onNavigate: (view: NavView) => void;
}

const MOBILE_TABS: { id: NavView; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Home', icon: 'home' },
  { id: 'milestone-vaults', label: 'Vaults', icon: 'savings' },
  { id: 'leaderboard', label: 'Ranks', icon: 'leaderboard' },
  { id: 'activity-insights', label: 'Activity', icon: 'directions_walk' },
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ activeView, onNavigate }) => {
  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 pb-[env(safe-area-inset-bottom)] bg-surface-container-lowest/92 backdrop-blur-md border-t border-outline-variant/40"
    >
      <div className="grid grid-cols-4 h-full max-w-lg mx-auto px-2">
        {MOBILE_TABS.map((tab) => {
          const isActive = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onNavigate(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
                isActive ? 'text-primary' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[22px] ${
                  isActive ? 'material-symbols-filled' : ''
                }`}
              >
                {tab.icon}
              </span>
              <span
                className={`text-[11px] leading-none tracking-tight ${
                  isActive ? 'font-bold' : 'font-medium'
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

import React, { useState } from 'react';
import { LeaderboardEntry } from '../types/stepvault';
import { DEFAULT_USER_AVATAR } from '../data/initialData';

interface LeaderboardViewProps {
  entries: LeaderboardEntry[];
  onOpenCreateChallenge?: () => void;
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  entries,
  onOpenCreateChallenge,
}) => {
  const [search, setSearch] = useState('');

  const filtered = entries
    .filter((entry) => {
      return (
        entry.name.toLowerCase().includes(search.toLowerCase()) ||
        entry.stellarAddress.toLowerCase().includes(search.toLowerCase()) ||
        entry.pool.toLowerCase().includes(search.toLowerCase())
      );
    })
    .sort((a, b) => b.weeklySteps - a.weeklySteps);

  const podium = entries.slice().sort((a, b) => b.weeklySteps - a.weeklySteps).slice(0, 3);

  return (
    <div className="w-full max-w-[1280px] mx-auto px-5 md:px-8 lg:px-12 py-10 flex flex-col gap-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
            Live Verified Rankings
          </span>
          <h1 className="font-display text-[32px] sm:text-[36px] leading-[44px] font-bold tracking-[-0.02em] text-on-surface mt-1">
            Athlete Leaderboard
          </h1>
          <p className="text-[15px] text-on-surface-variant max-w-2xl mt-1">
            Live 7-day and game step counts across verified StepVault walkers and active pools.
          </p>
        </div>

        <div className="relative w-full md:w-72">
          <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2">
            search
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter walker or address..."
            className="w-full pl-10 pr-4 py-2 rounded-full bg-surface-container-lowest border border-outline-variant/50 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:outline-2 focus:outline-primary"
          />
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="bg-surface-container-lowest rounded-[2rem] p-12 text-center flex flex-col items-center gap-3 shadow-sm">
          <span className="material-symbols-outlined text-[36px] text-on-surface-variant">
            leaderboard
          </span>
          <h2 className="font-display text-[18px] font-semibold text-on-surface">
            No ranked walkers yet
          </h2>
          <p className="text-[14px] text-on-surface-variant max-w-md">
            Create or join a live walking game and sync your fitness telemetry to appear on the
            live leaderboard.
          </p>
          {onOpenCreateChallenge && (
            <button
              type="button"
              onClick={onOpenCreateChallenge}
              className="mt-2 px-5 py-2.5 rounded-full bg-primary text-on-primary text-[13px] font-semibold"
            >
              Create a Game
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Top 3 Podium */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {podium.map((athlete, idx) => (
              <div
                key={athlete.id}
                className={`bg-surface-container-lowest rounded-[2rem] p-6 shadow-sm flex flex-col gap-4 ${
                  idx === 0 ? 'ring-1 ring-primary-fixed-dim' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={athlete.avatarUrl || DEFAULT_USER_AVATAR}
                      alt={athlete.name}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-full object-cover ring-2 ring-surface-container-high shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-display text-[16px] font-semibold text-on-surface truncate">
                        {athlete.name}
                      </div>
                      <div className="text-[12px] text-on-surface-variant font-mono-num">
                        {athlete.stellarAddress}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center font-display text-[14px] font-bold shrink-0 ${
                      idx === 0
                        ? 'bg-primary text-on-primary'
                        : idx === 1
                          ? 'bg-primary-fixed text-on-primary-fixed'
                          : 'bg-secondary-fixed text-on-secondary-fixed'
                    }`}
                  >
                    #{idx + 1}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-outline-variant/25 tabular-nums">
                  <div>
                    <div className="text-[11px] font-bold text-on-surface-variant">Steps</div>
                    <div className="text-[15px] font-semibold text-on-surface">
                      {athlete.weeklySteps.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-bold text-on-surface-variant">Cadence</div>
                    <div className="text-[15px] font-semibold text-on-surface">
                      {athlete.avgCadenceSpm} spm
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-bold text-on-surface-variant">Bonus</div>
                    <div className="text-[15px] font-semibold text-secondary">
                      +${athlete.earnedUsdc.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Rankings Table */}
          <div className="bg-surface-container-lowest rounded-[2rem] shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-container-low text-[12px] font-bold text-on-surface-variant">
                    <th className="py-3.5 px-6">Rank</th>
                    <th className="py-3.5 px-4">Walker</th>
                    <th className="py-3.5 px-4">Challenge</th>
                    <th className="py-3.5 px-4 text-right">Steps</th>
                    <th className="py-3.5 px-4 text-right">Avg Cadence</th>
                    <th className="py-3.5 px-4 text-right">Consistency</th>
                    <th className="py-3.5 px-6 text-right">Earned USDC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/25 text-[14px]">
                  {filtered.map((row, idx) => (
                    <tr
                      key={row.id}
                      className={`transition-colors ${
                        row.isCurrentUser
                          ? 'bg-primary-fixed/25 hover:bg-primary-fixed/35'
                          : 'hover:bg-surface-container-low/60'
                      }`}
                    >
                      <td className="py-3.5 px-6 font-display font-semibold tabular-nums text-on-surface">
                        #{idx + 1}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={row.avatarUrl || DEFAULT_USER_AVATAR}
                            alt={row.name}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-full object-cover shrink-0"
                          />
                          <div>
                            <div className="font-semibold text-on-surface">
                              {row.name}
                              {row.isCurrentUser && (
                                <span className="ml-2 text-[12px] font-semibold text-primary">
                                  (You)
                                </span>
                              )}
                            </div>
                            <div className="text-[12px] font-mono-num text-on-surface-variant">
                              {row.stellarAddress} · {row.streakDays}d streak
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-[13px] text-on-surface-variant">{row.pool}</td>
                      <td className="py-3.5 px-4 text-right font-semibold tabular-nums text-on-surface">
                        {row.weeklySteps.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-right tabular-nums text-on-surface-variant">
                        {row.avgCadenceSpm} spm
                      </td>
                      <td className="py-3.5 px-4 text-right tabular-nums text-primary font-medium">
                        {row.cadenceConsistencyPct.toFixed(1)}%
                      </td>
                      <td className="py-3.5 px-6 text-right font-semibold tabular-nums text-secondary">
                        +${row.earnedUsdc.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

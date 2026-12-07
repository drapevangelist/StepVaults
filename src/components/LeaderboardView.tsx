import React, { useState } from 'react';
import { LeaderboardEntry } from '../types/stepvault';

interface LeaderboardViewProps {
  entries: LeaderboardEntry[];
  onInviteAthlete?: (entry: LeaderboardEntry) => string | void;
}

const POOLS: Array<'All Pools' | LeaderboardEntry['pool']> = [
  'All Pools',
  'Botanical March 100K',
  'Global Cadence League',
  'Verified Testnet Pool',
];

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  entries,
  onInviteAthlete,
}) => {
  const [selectedPool, setSelectedPool] = useState<'All Pools' | LeaderboardEntry['pool']>(
    'All Pools'
  );
  const [search, setSearch] = useState('');
  const [invitedIds, setInvitedIds] = useState<Record<string, boolean>>({});
  const [inviteMessage, setInviteMessage] = useState<string | null>(null);

  const filtered = entries
    .filter((entry) => {
      const matchesPool = selectedPool === 'All Pools' || entry.pool === selectedPool;
      const matchesSearch =
        entry.name.toLowerCase().includes(search.toLowerCase()) ||
        entry.stellarAddress.toLowerCase().includes(search.toLowerCase());
      return matchesPool && matchesSearch;
    })
    .sort((a, b) => b.weeklySteps - a.weeklySteps);

  const podium = entries.slice().sort((a, b) => b.weeklySteps - a.weeklySteps).slice(0, 3);

  const handleInvite = (entry: LeaderboardEntry) => {
    const customMsg = onInviteAthlete?.(entry);
    setInvitedIds((prev) => ({ ...prev, [entry.id]: true }));
    setInviteMessage(
      typeof customMsg === 'string' && customMsg
        ? customMsg
        : `Invited ${entry.name} to walk together in your active pool.`
    );
    setTimeout(() => setInviteMessage(null), 4000);
  };

  return (
    <div className="w-full max-w-[1280px] mx-auto px-5 md:px-8 lg:px-12 py-10 flex flex-col gap-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
            Anti-Spoof Verified Rankings · Meet New Walkers
          </span>
          <h1 className="font-display text-[32px] sm:text-[36px] leading-[44px] font-bold tracking-[-0.02em] text-on-surface mt-1">
            Athlete Leaderboard
          </h1>
          <p className="text-[15px] text-on-surface-variant max-w-2xl mt-1">
            7-day attested step volume across active walking pools. Challenge friends or add new
            walking partners to your daily-split pool.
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
            placeholder="Filter athlete or address..."
            className="w-full pl-10 pr-4 py-2 rounded-full bg-surface-container-lowest border border-outline-variant/50 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:outline-2 focus:outline-primary"
          />
        </div>
      </div>

      {inviteMessage && (
        <div className="bg-primary-fixed/60 text-on-primary-fixed rounded-2xl px-5 py-3 flex items-center justify-between gap-3">
          <span className="text-[14px] font-medium">{inviteMessage}</span>
          <button
            type="button"
            onClick={() => setInviteMessage(null)}
            className="text-[12px] font-semibold hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Pool Filter Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-surface-container-low rounded-full w-fit flex-wrap">
        {POOLS.map((pool) => (
          <button
            key={pool}
            type="button"
            onClick={() => setSelectedPool(pool)}
            className={`px-4 py-1.5 rounded-full text-[13px] font-semibold whitespace-nowrap transition-colors ${
              selectedPool === pool
                ? 'bg-surface-container-lowest text-primary shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {pool}
          </button>
        ))}
      </div>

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
                  src={athlete.avatarUrl}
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
                <div className="text-[11px] font-bold text-on-surface-variant">7d Steps</div>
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
                <div className="text-[11px] font-bold text-on-surface-variant">Yield</div>
                <div className="text-[15px] font-semibold text-secondary">
                  +{athlete.earnedUsdc.toFixed(1)}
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
                <th className="py-3.5 px-4">Athlete</th>
                <th className="py-3.5 px-4">Pool</th>
                <th className="py-3.5 px-4 text-right">7-Day Steps</th>
                <th className="py-3.5 px-4 text-right">Avg Cadence</th>
                <th className="py-3.5 px-4 text-right">Consistency</th>
                <th className="py-3.5 px-4 text-right">Earned USDC</th>
                <th className="py-3.5 px-6 text-right">Walk Together</th>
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
                        src={row.avatarUrl}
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
                  <td className="py-3.5 px-4 text-right font-semibold tabular-nums text-secondary">
                    +{row.earnedUsdc.toFixed(2)} USDC
                  </td>
                  <td className="py-3.5 px-6 text-right">
                    {row.isCurrentUser ? (
                      <span className="text-[12px] text-on-surface-variant">Your profile</span>
                    ) : (
                      <button
                        type="button"
                        disabled={!!invitedIds[row.id]}
                        onClick={() => handleInvite(row)}
                        className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap transition-colors ${
                          invitedIds[row.id]
                            ? 'bg-primary-fixed/60 text-on-primary-fixed cursor-default'
                            : 'bg-surface-container-low hover:bg-primary hover:text-on-primary text-primary'
                        }`}
                      >
                        {invitedIds[row.id] ? 'In Pool' : '+ Challenge'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

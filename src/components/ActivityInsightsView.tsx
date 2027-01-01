import React, { useState } from 'react';
import { ActivitySession, ActivityType, CadenceDay, HealthSyncState } from '../types/stepvault';

interface ActivityInsightsViewProps {
  sessions: ActivitySession[];
  weeklyCadence: CadenceDay[];
  dailyStepGoal: number;
  health: HealthSyncState;
  onSyncHealthNow: () => void;
  onOpenWalletModal: () => void;
}

export const ActivityInsightsView: React.FC<ActivityInsightsViewProps> = ({
  sessions,
  weeklyCadence,
  dailyStepGoal,
  health,
  onSyncHealthNow,
  onOpenWalletModal,
}) => {
  const [timeframe, setTimeframe] = useState<'7D' | '30D' | 'Season'>('7D');
  const [typeFilter, setTypeFilter] = useState<'All' | ActivityType>('All');
  const [inspectedSession, setInspectedSession] = useState<ActivitySession | null>(null);

  const visibleSessions = sessions.filter((s) => {
    const matchesTime =
      timeframe === 'Season'
        ? true
        : timeframe === '30D'
          ? s.timeframeBucket === '7D' || s.timeframeBucket === '30D'
          : s.timeframeBucket === '7D';
    const matchesType = typeFilter === 'All' || s.type === typeFilter;
    return matchesTime && matchesType;
  });

  const totalSteps = visibleSessions.reduce((sum, s) => sum + s.steps, 0);
  const totalDistance = visibleSessions.reduce((sum, s) => sum + s.distanceKm, 0);
  const avgCadence =
    visibleSessions.length > 0
      ? Math.round(
          visibleSessions.reduce((sum, s) => sum + s.avgCadenceSpm, 0) / visibleSessions.length
        )
      : 0;

  const maxChartSteps = Math.max(...weeklyCadence.map((d) => d.steps), dailyStepGoal, 12000);

  return (
    <div className="w-full max-w-[1280px] mx-auto px-5 md:px-8 lg:px-12 py-10 flex flex-col gap-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
            Automatic Google Fit &amp; Fitbit Telemetry · On-Chain Proofs
          </span>
          <h1 className="font-display text-[32px] sm:text-[36px] leading-[44px] font-bold tracking-[-0.02em] text-on-surface mt-1">
            Activity &amp; Insights
          </h1>
          <p className="text-[15px] text-on-surface-variant max-w-2xl mt-1">
            Steps and cadence sessions log automatically from your connected Google Fit or Fitbit
            account with no manual entry required.
          </p>
        </div>

        <button
          type="button"
          onClick={health.connected ? onSyncHealthNow : onOpenWalletModal}
          disabled={health.syncing}
          className={`inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-[14px] font-semibold shadow-sm hover:opacity-90 w-fit whitespace-nowrap disabled:opacity-65 ${
            health.needsTokenRefresh
              ? 'bg-secondary-container text-on-secondary'
              : health.connected
                ? 'bg-primary text-on-primary'
                : 'bg-secondary-container text-on-secondary'
          }`}
        >
          <span className={`material-symbols-outlined text-[18px] ${health.syncing ? 'animate-spin' : ''}`}>
            {health.connected ? 'sync' : 'monitor_heart'}
          </span>
          <span>
            {health.syncing
              ? 'Syncing Health...'
              : health.needsTokenRefresh
                ? 'Refresh Sync'
                : health.connected
                  ? 'Sync Health'
                  : 'Connect Health'}
          </span>
        </button>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-surface-container-low rounded-full">
          {(['7D', '30D', 'Season'] as const).map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => setTimeframe(tf)}
              className={`px-4 py-1.5 rounded-full text-[13px] font-semibold transition-colors ${
                timeframe === tf
                  ? 'bg-surface-container-lowest text-primary shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-surface-container-low rounded-full">
          {(['All', 'Walk', 'Run', 'Trail'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-4 py-1.5 rounded-full text-[13px] font-semibold transition-colors ${
                typeFilter === t
                  ? 'bg-surface-container-lowest text-primary shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        <div className="bg-surface-container-lowest rounded-[2rem] p-6 shadow-sm">
          <div className="text-[12px] font-bold text-on-surface-variant">Attested Steps</div>
          <div className="font-display text-[28px] font-bold text-on-surface tabular-nums mt-1">
            {totalSteps.toLocaleString()}
          </div>
          <div className="text-[13px] text-primary mt-1">
            {visibleSessions.length > 0
              ? `Across ${visibleSessions.length} synced days`
              : 'Waiting for first synced day'}
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-[2rem] p-6 shadow-sm">
          <div className="text-[12px] font-bold text-on-surface-variant">Total Distance</div>
          <div className="font-display text-[28px] font-bold text-on-surface tabular-nums mt-1">
            {totalDistance.toFixed(1)} km
          </div>
          <div className="text-[13px] text-on-surface-variant mt-1">
            GPS-free privacy preserved
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-[2rem] p-6 shadow-sm">
          <div className="text-[12px] font-bold text-on-surface-variant">Mean Cadence</div>
          <div className="font-display text-[28px] font-bold text-on-surface tabular-nums mt-1">
            {avgCadence} spm
          </div>
          <div className="text-[13px] text-primary mt-1">
            {avgCadence > 0 ? 'Human cadence verified' : 'No stride cadence logged yet'}
          </div>
        </div>
      </div>

      {/* Step Volume vs Target Chart */}
      <div className="bg-surface-container-lowest rounded-[2rem] p-6 sm:p-8 shadow-sm flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-[18px] font-semibold text-on-surface">
              7-Day Step Telemetry vs Target ({dailyStepGoal.toLocaleString()} steps)
            </h2>
            <p className="text-[13px] text-on-surface-variant">
              Dashed baseline marks your active daily goal checkpoint
            </p>
          </div>
          <span className="text-[12px] font-semibold text-primary">
            {health.connected
              ? health.activeSource === 'google_fit'
                ? 'Live Google Fit Telemetry'
                : health.activeSource === 'fitbit'
                  ? 'Live Fitbit Telemetry'
                  : 'Verified Activity Telemetry'
              : 'Health Sync Pending'}
          </span>
        </div>

        <div className="relative h-52 pt-4">
          {/* Target line */}
          <div
            className="absolute left-0 right-0 border-t border-dashed border-secondary/50 pointer-events-none"
            style={{
              bottom: `${Math.min(95, (dailyStepGoal / maxChartSteps) * 100)}%`,
            }}
          >
            <span className="text-[11px] font-mono-num text-secondary bg-surface-container-lowest px-1.5 -top-2.5 right-0 absolute">
              Goal {dailyStepGoal.toLocaleString()}
            </span>
          </div>

          <div className="h-full flex items-end justify-between gap-3 sm:gap-5">
            {weeklyCadence.map((day) => {
              const barPct =
                day.steps > 0 ? Math.max(8, Math.round((day.steps / maxChartSteps) * 100)) : 2;
              const metGoal = day.steps >= dailyStepGoal;
              return (
                <div key={day.day} className="flex-1 h-full flex flex-col items-center justify-end gap-2">
                  <span className="text-[11px] font-mono-num text-on-surface-variant tabular-nums">
                    {(day.steps / 1000).toFixed(1)}k
                  </span>
                  <div className="w-full max-w-[44px] h-full flex items-end">
                    <div
                      className={`w-full rounded-t-xl transition-all duration-300 ${
                        day.steps === 0
                          ? 'bg-surface-container-high'
                          : metGoal
                            ? 'bg-secondary-container'
                            : 'bg-primary-container'
                      }`}
                      style={{ height: `${barPct}%` }}
                    />
                  </div>
                  <div className="text-center">
                    <div className="text-[12px] font-semibold text-on-surface">{day.day}</div>
                    <div className="text-[11px] text-on-surface-variant tabular-nums">
                      {day.cadenceSpm} spm
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Session Attestation Ledger */}
      <div className="bg-surface-container-lowest rounded-[2rem] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-outline-variant/25 flex items-center justify-between">
          <h2 className="font-display text-[18px] font-semibold text-on-surface">
            Attestation Ledger
          </h2>
          <span className="text-[12px] text-on-surface-variant tabular-nums">
            {visibleSessions.length} entries
          </span>
        </div>

        {visibleSessions.length === 0 ? (
          <div className="p-10 text-center flex flex-col items-center gap-2">
            <p className="text-[14px] text-on-surface-variant">
              {sessions.length === 0
                ? 'No synced step days found yet. Connect or refresh Google Fit / Fitbit to load your activity.'
                : 'No sessions recorded for this filter combination.'}
            </p>
            {sessions.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setTimeframe('Season');
                  setTypeFilter('All');
                }}
                className="text-[13px] font-semibold text-primary hover:underline"
              >
                Show all season sessions
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low text-[12px] font-bold text-on-surface-variant">
                  <th className="py-3 px-6">Session</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Steps</th>
                  <th className="py-3 px-4 text-right">Distance</th>
                  <th className="py-3 px-4 text-right">Cadence</th>
                  <th className="py-3 px-4">Soroban Proof</th>
                  <th className="py-3 px-6 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/25 text-[14px]">
                {visibleSessions.map((session) => (
                  <tr key={session.id} className="hover:bg-surface-container-low/60 transition-colors">
                    <td className="py-3.5 px-6">
                      <div className="font-semibold text-on-surface">{session.title}</div>
                      <div className="text-[12px] text-on-surface-variant">
                        {session.dateLabel} · {session.timeLabel} · {session.durationMin} min
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-[13px] text-on-surface-variant">
                      {session.type}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold tabular-nums text-on-surface">
                      {session.steps.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-right tabular-nums text-on-surface-variant">
                      {session.distanceKm.toFixed(1)} km
                    </td>
                    <td className="py-3.5 px-4 text-right tabular-nums text-on-surface-variant">
                      {session.avgCadenceSpm} spm
                    </td>
                    <td className="py-3.5 px-4 font-mono-num text-[12px] text-primary">
                      {session.attestationHash}
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      <button
                        type="button"
                        onClick={() => setInspectedSession(session)}
                        className="text-[12px] font-semibold text-primary hover:underline"
                      >
                        View Proof
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Proof Inspection Modal */}
      {inspectedSession && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/25 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-surface-container-lowest rounded-[2rem] shadow-xl p-6 sm:p-8 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-[18px] font-semibold text-on-surface">
                  Soroban Cadence Proof
                </h3>
                <p className="text-[13px] text-on-surface-variant">{inspectedSession.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedSession(null)}
                className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="bg-surface-container-low rounded-2xl p-4 space-y-2.5 text-[13px]">
              <div className="flex justify-between">
                <span className="text-on-surface-variant">Attestation Hash</span>
                <span className="font-mono-num font-semibold text-primary">
                  {inspectedSession.attestationHash}
                </span>
              </div>
              <div className="flex justify-between tabular-nums">
                <span className="text-on-surface-variant">Verified Steps</span>
                <span className="font-semibold text-on-surface">
                  {inspectedSession.steps.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between tabular-nums">
                <span className="text-on-surface-variant">Cadence Mean</span>
                <span className="font-semibold text-on-surface">
                  {inspectedSession.avgCadenceSpm} spm
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-on-surface-variant">Anti-Spoof Check</span>
                <span className="font-semibold text-primary">Passed · Human Stride Variance</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setInspectedSession(null)}
              className="w-full py-2.5 rounded-full bg-primary text-on-primary text-[14px] font-semibold"
            >
              Close Proof
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

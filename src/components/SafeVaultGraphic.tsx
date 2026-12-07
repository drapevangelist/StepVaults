import React, { useId } from 'react';
import {
  ChallengeParticipant,
  DayCheckStatus,
  MilestoneVault,
} from '../types/stepvault';

export interface SafeVaultGraphicProps {
  vault: MilestoneVault;
  participant?: ChallengeParticipant | null;
  size?: 'compact' | 'medium' | 'hero';
  interactive?: boolean;
  onDayClick?: (dayIndex: number, nextStatus: DayCheckStatus) => void;
  showLabel?: boolean;
  className?: string;
}

function cycleDayStatus(current: DayCheckStatus): DayCheckStatus {
  if (current === 'completed') return 'missed';
  if (current === 'missed') return 'pending';
  return 'completed';
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return ['M', start.x, start.y, 'A', r, r, 0, largeArcFlag, 0, end.x, end.y].join(' ');
}

export const SafeVaultGraphic: React.FC<SafeVaultGraphicProps> = ({
  vault,
  participant,
  size = 'medium',
  interactive = false,
  onDayClick,
  showLabel = true,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const durationDays = Math.max(1, vault.durationDays);

  const resolvedParticipant =
    participant ?? vault.roster.find((p) => p.isCurrentUser) ?? null;

  const history: DayCheckStatus[] = resolvedParticipant
    ? resolvedParticipant.dailyHistory.slice(0, durationDays)
    : Array(durationDays).fill('pending');

  // Pad if participant history is shorter than durationDays
  while (history.length < durationDays) {
    history.push('pending');
  }

  const daysCompleted = history.filter((d) => d === 'completed').length;
  const daysMissed = history.filter((d) => d === 'missed').length;
  const isGraceSync = vault.status === 'grace_sync';

  // Full Gold Shine triggers when all challenge days are completed with 0 misses
  const isGoldUnlocked = daysMissed === 0 && daysCompleted >= durationDays;
  const isClaimedOpen = Boolean(vault.yieldClaimed && isGoldUnlocked);
  const hasSilverProgress = !isGoldUnlocked && daysCompleted > 0;

  // Dial rotation progresses with completed days
  const handleRotationDeg = Math.round((daysCompleted / durationDays) * 120) + (isGoldUnlocked ? 45 : 0);

  // Dimensions by size preset
  const svgDimensions =
    size === 'compact'
      ? 'w-[96px] h-[80px]'
      : size === 'hero'
        ? 'w-[228px] h-[190px]'
        : 'w-[128px] h-[108px]';

  // Status badge label (paired text so color never carries state alone)
  let statusText = `${daysCompleted}/${durationDays} LOCKED`;
  let statusPillClass = 'bg-surface-container-high text-on-surface-variant';

  if (isClaimedOpen) {
    statusText = 'GOLD CLAIMED · OPEN';
    statusPillClass = 'bg-amber-100 text-amber-950 border border-amber-300/80';
  } else if (isGoldUnlocked && isGraceSync) {
    statusText = `${daysCompleted}/${durationDays} SILVER · 24H SYNC`;
    statusPillClass = 'bg-primary-fixed text-on-primary-fixed border border-primary/20';
  } else if (isGoldUnlocked) {
    statusText = 'GOLD UNLOCKED';
    statusPillClass = 'bg-amber-100 text-amber-950 border border-amber-400/70';
  } else if (daysCompleted > 0 && daysMissed > 0) {
    statusText = `${daysCompleted}/${durationDays} SILVER · ${daysMissed} MISSED`;
    statusPillClass = 'bg-surface-container-high text-on-surface';
  } else if (hasSilverProgress) {
    statusText = `${daysCompleted}/${durationDays} SILVER`;
    statusPillClass = 'bg-slate-200/90 text-slate-900 border border-slate-300';
  } else if (vault.status === 'available') {
    statusText = `0/${durationDays} READY`;
    statusPillClass = 'bg-surface-container-low text-on-surface-variant';
  }

  // Right-edge mechanical locking bolts (up to 10 individual bolts; >10 capped cleanly at 10 bars)
  const boltCount = Math.min(durationDays, 10);
  const boltTrackHeight = 96;
  const boltGap = boltCount > 7 ? 3 : 4.5;
  const boltHeight = Math.max(
    5.5,
    (boltTrackHeight - boltGap * (boltCount - 1)) / boltCount
  );
  const boltStartY = 39;

  const getBoltDayStatus = (boltIndex: number): DayCheckStatus => {
    if (durationDays <= 10) return history[boltIndex] ?? 'pending';
    const startIdx = Math.floor((boltIndex / boltCount) * durationDays);
    const endIdx = Math.floor(((boltIndex + 1) / boltCount) * durationDays);
    const slice = history.slice(startIdx, Math.max(startIdx + 1, endIdx));
    if (slice.includes('missed')) return 'missed';
    if (slice.every((s) => s === 'completed')) return 'completed';
    return 'pending';
  };

  // Segmented radial tumbler ring around central dial (exact 1 segment per day up to 14+)
  const dialCx = 102;
  const dialCy = 87;
  const tumblerRadius = 39;
  const segmentGapDeg = durationDays > 10 ? 3.5 : 6;
  const segmentSpanDeg = 360 / durationDays - segmentGapDeg;

  const chassisFill = isGoldUnlocked
    ? `url(#goldChassis-${uid})`
    : `url(#emeraldChassis-${uid})`;
  const doorFill = isGoldUnlocked
    ? `url(#goldDoor-${uid})`
    : `url(#emeraldDoor-${uid})`;
  const trimStroke = isGoldUnlocked ? '#fef08a' : '#3d6b59';

  return (
    <div className={`inline-flex flex-col items-center gap-2 select-none ${className}`}>
      <div className="relative flex items-center justify-center">
        {/* Soft ambient glow behind a shining gold vault */}
        {isGoldUnlocked && (
          <div
            aria-hidden="true"
            className="absolute inset-2 rounded-full bg-amber-300/35 blur-xl pointer-events-none"
          />
        )}

        <svg
          viewBox="0 0 220 184"
          className={`${svgDimensions} overflow-visible relative z-10`}
          role="img"
          aria-label={`2D Bank Safe for ${vault.title}: ${statusText}`}
        >
          <defs>
            {/* Armored Botanical Steel (Default / Silver progression) */}
            <linearGradient id={`emeraldChassis-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1e4437" />
              <stop offset="55%" stopColor="#0e2a20" />
              <stop offset="100%" stopColor="#071812" />
            </linearGradient>
            <linearGradient id={`emeraldDoor-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#265444" />
              <stop offset="50%" stopColor="#12362a" />
              <stop offset="100%" stopColor="#0a2018" />
            </linearGradient>

            {/* Brushed Metallic Silver (Completed Daily Checkpoints) */}
            <linearGradient id={`silverMetal-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="35%" stopColor="#e2e8f0" />
              <stop offset="70%" stopColor="#94a3b8" />
              <stop offset="100%" stopColor="#cbd5e1" />
            </linearGradient>
            <linearGradient id={`silverDial-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#f8fafc" />
              <stop offset="50%" stopColor="#cbd5e1" />
              <stop offset="100%" stopColor="#64748b" />
            </linearGradient>

            {/* Shining Brushed Gold (Full Competition Complete) */}
            <linearGradient id={`goldChassis-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="38%" stopColor="#eab308" />
              <stop offset="75%" stopColor="#ca8a04" />
              <stop offset="100%" stopColor="#854d0e" />
            </linearGradient>
            <linearGradient id={`goldDoor-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fef9c3" />
              <stop offset="30%" stopColor="#facc15" />
              <stop offset="70%" stopColor="#d97706" />
              <stop offset="100%" stopColor="#a16207" />
            </linearGradient>
            <linearGradient id={`goldSheenGrad-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="50%" stopColor="#ffffff" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>

            {/* Missed / Retracted Bronze-Slate */}
            <linearGradient id={`missedBolt-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fca5a5" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#7f1d1d" stopOpacity="0.7" />
            </linearGradient>

            <clipPath id={`doorClip-${uid}`}>
              <rect x="36" y="26" width="148" height="122" rx="14" />
            </clipPath>
          </defs>

          {/* Ground Contact Shadow */}
          <ellipse
            cx="110"
            cy="170"
            rx="84"
            ry="8"
            fill={isGoldUnlocked ? '#b45309' : '#002116'}
            opacity={isGoldUnlocked ? 0.25 : 0.16}
          />

          {/* Armored Safe Feet */}
          <rect
            x="40"
            y="154"
            width="24"
            height="12"
            rx="4"
            fill={isGoldUnlocked ? '#78350f' : '#071812'}
          />
          <rect
            x="156"
            y="154"
            width="24"
            height="12"
            rx="4"
            fill={isGoldUnlocked ? '#78350f' : '#071812'}
          />

          {/* Outer Vault Cabinet */}
          <rect
            x="24"
            y="14"
            width="172"
            height="146"
            rx="22"
            fill={chassisFill}
            stroke={trimStroke}
            strokeWidth="2"
          />

          {/* Recessed Outer Door Well */}
          <rect
            x="33"
            y="23"
            width="154"
            height="128"
            rx="16"
            fill={isGoldUnlocked ? '#451a03' : '#05120d'}
            opacity="0.85"
          />

          {/* Claimed Open Interior Treasury (Coins visible when claimed) */}
          {isClaimedOpen && (
            <g>
              <rect
                x="38"
                y="28"
                width="144"
                height="118"
                rx="12"
                fill="#072219"
                stroke="#facc15"
                strokeWidth="1.5"
              />
              {/* Interior Steel Shelf */}
              <rect x="44" y="108" width="132" height="6" rx="2" fill="#134e3a" />

              {/* Left Coin Stack */}
              {[0, 1, 2, 3].map((stackIdx) => (
                <g key={`c1-${stackIdx}`} transform={`translate(0, ${-stackIdx * 7})`}>
                  <ellipse cx="78" cy="105" rx="18" ry="6" fill="#b45309" />
                  <ellipse
                    cx="78"
                    cy="102"
                    rx="18"
                    ry="6"
                    fill={`url(#goldDoor-${uid})`}
                    stroke="#fef08a"
                    strokeWidth="0.8"
                  />
                </g>
              ))}

              {/* Center Tall Coin Stack */}
              {[0, 1, 2, 3, 4, 5].map((stackIdx) => (
                <g key={`c2-${stackIdx}`} transform={`translate(0, ${-stackIdx * 7})`}>
                  <ellipse cx="115" cy="105" rx="19" ry="6.5" fill="#92400e" />
                  <ellipse
                    cx="115"
                    cy="102"
                    rx="19"
                    ry="6.5"
                    fill={`url(#goldDoor-${uid})`}
                    stroke="#fef9c3"
                    strokeWidth="0.9"
                  />
                </g>
              ))}

              {/* Right Coin Stack + Asset Emblem */}
              {[0, 1, 2].map((stackIdx) => (
                <g key={`c3-${stackIdx}`} transform={`translate(0, ${-stackIdx * 7})`}>
                  <ellipse cx="151" cy="105" rx="16" ry="5.5" fill="#b45309" />
                  <ellipse
                    cx="151"
                    cy="102"
                    rx="16"
                    ry="5.5"
                    fill={`url(#goldDoor-${uid})`}
                    stroke="#fef08a"
                    strokeWidth="0.8"
                  />
                </g>
              ))}

              {/* Floating Sparkling Star */}
              <path
                d="M115 44 L118 52 L126 55 L118 58 L115 66 L112 58 L104 55 L112 52 Z"
                fill="#fef08a"
              />
              <text
                x="115"
                y="131"
                textAnchor="middle"
                fill="#fde68a"
                fontSize="11"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {vault.stakeAsset} SETTLED
              </text>
            </g>
          )}

          {/* Safe Door Assembly (swings open on left hinge when claimed) */}
          <g
            style={{
              transformOrigin: '36px 87px',
              transform: isClaimedOpen ? 'translateX(-8px) scaleX(0.28)' : 'translateX(0px) scaleX(1)',
              transition: 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {/* Door Slab */}
            <rect
              x="36"
              y="26"
              width="148"
              height="122"
              rx="14"
              fill={doorFill}
              stroke={isGoldUnlocked ? '#fef9c3' : '#4a7a67'}
              strokeWidth="1.5"
            />

            {/* Inner Beveled Door Panel */}
            <rect
              x="44"
              y="34"
              width="126"
              height="106"
              rx="10"
              fill="none"
              stroke={isGoldUnlocked ? '#78350f' : '#091f17'}
              strokeOpacity="0.45"
              strokeWidth="1.5"
            />

            {/* Animated Diagonal Gold Sheen Overlay */}
            {isGoldUnlocked && !isClaimedOpen && (
              <g clipPath={`url(#doorClip-${uid})`} pointerEvents="none">
                <rect
                  x="20"
                  y="16"
                  width="56"
                  height="150"
                  fill={`url(#goldSheenGrad-${uid})`}
                  className="safe-gold-sheen"
                />
              </g>
            )}

            {/* Right-Edge Mechanical Locking Bolts */}
            {Array.from({ length: boltCount }).map((_, idx) => {
              const y = boltStartY + idx * (boltHeight + boltGap);
              const boltStatus = getBoltDayStatus(idx);
              const isBoltSilver = boltStatus === 'completed';
              const isBoltMissed = boltStatus === 'missed';

              const boltFill = isGoldUnlocked
                ? `url(#goldDoor-${uid})`
                : isBoltSilver
                  ? `url(#silverMetal-${uid})`
                  : isBoltMissed
                    ? `url(#missedBolt-${uid})`
                    : '#2b473d';

              const boltOffsetX = isGoldUnlocked || isBoltSilver ? 6 : isBoltMissed ? -3 : 0;

              return (
                <g
                  key={`bolt-${idx}`}
                  style={{
                    transform: `translateX(${boltOffsetX}px)`,
                    transition: 'transform 280ms cubic-bezier(0.34, 1.56, 0.64, 1)',
                  }}
                >
                  {/* Bolt Receiver Notch */}
                  <rect
                    x="170"
                    y={y - 1}
                    width="14"
                    height={boltHeight + 2}
                    rx="2"
                    fill="#04100b"
                    opacity="0.55"
                  />
                  {/* Locking Bolt Cylinder */}
                  <rect
                    x="162"
                    y={y}
                    width="22"
                    height={boltHeight}
                    rx={Math.min(3.5, boltHeight / 2)}
                    fill={boltFill}
                    stroke={
                      isGoldUnlocked
                        ? '#fef08a'
                        : isBoltSilver
                          ? '#ffffff'
                          : isBoltMissed
                            ? '#f87171'
                            : '#43695b'
                    }
                    strokeWidth="0.9"
                  />
                  {/* Specular highlight stripe on silver/gold bolts */}
                  {(isBoltSilver || isGoldUnlocked) && (
                    <rect
                      x="165"
                      y={y + 1.2}
                      width="15"
                      height={Math.max(1.2, boltHeight * 0.25)}
                      rx="1"
                      fill="#ffffff"
                      opacity="0.65"
                    />
                  )}
                </g>
              );
            })}

            {/* 24-Hour Post-Game Grace Sync Ring */}
            {isGraceSync && !isClaimedOpen && (
              <circle
                cx={dialCx}
                cy={dialCy}
                r="45"
                fill="none"
                stroke="#b0f0d3"
                strokeWidth="2.2"
                strokeDasharray="6 5"
                className="safe-sync-spin"
              />
            )}

            {/* Segmented Daily Tumbler Ring around Combination Dial */}
            {Array.from({ length: durationDays }).map((_, idx) => {
              const dayStatus = history[idx] ?? 'pending';
              const startAngle = idx * (360 / durationDays) + segmentGapDeg / 2;
              const endAngle = startAngle + Math.max(4, segmentSpanDeg);
              const arcPath = describeArc(dialCx, dialCy, tumblerRadius, startAngle, endAngle);

              const strokeColor = isGoldUnlocked
                ? '#fef08a'
                : dayStatus === 'completed'
                  ? `url(#silverMetal-${uid})`
                  : dayStatus === 'missed'
                    ? '#fd5835'
                    : 'rgba(255, 255, 255, 0.16)';

              return (
                <path
                  key={`tumbler-${idx}`}
                  d={arcPath}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={dayStatus === 'completed' || isGoldUnlocked ? 6 : 4.5}
                  strokeLinecap="round"
                  className={interactive ? 'cursor-pointer hover:opacity-85' : undefined}
                  onClick={
                    interactive && onDayClick
                      ? (e) => {
                          e.stopPropagation();
                          onDayClick(idx, cycleDayStatus(dayStatus));
                        }
                      : undefined
                  }
                >
                  <title>{`Day ${idx + 1}: ${dayStatus}`}</title>
                </path>
              );
            })}

            {/* Central Combination Dial Plate */}
            <circle
              cx={dialCx}
              cy={dialCy}
              r="30"
              fill={
                isGoldUnlocked
                  ? `url(#goldDoor-${uid})`
                  : hasSilverProgress
                    ? `url(#silverDial-${uid})`
                    : '#17382d'
              }
              stroke={
                isGoldUnlocked
                  ? '#fef9c3'
                  : hasSilverProgress
                    ? '#f8fafc'
                    : '#4b7a68'
              }
              strokeWidth="2"
            />

            {/* Dial Degree Markings */}
            {Array.from({ length: 12 }).map((_, tickIdx) => {
              const angle = tickIdx * 30;
              const outer = polarToCartesian(dialCx, dialCy, 27, angle);
              const inner = polarToCartesian(dialCx, dialCy, 23, angle);
              return (
                <line
                  key={`tick-${tickIdx}`}
                  x1={inner.x}
                  y1={inner.y}
                  x2={outer.x}
                  y2={outer.y}
                  stroke={
                    isGoldUnlocked
                      ? '#78350f'
                      : hasSilverProgress
                        ? '#334155'
                        : '#89c7ac'
                  }
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  opacity="0.7"
                />
              );
            })}

            {/* Rotating 3-Spoke Vault Wheel Handle */}
            <g
              style={{
                transformOrigin: `${dialCx}px ${dialCy}px`,
                transform: `rotate(${handleRotationDeg}deg)`,
                transition: 'transform 450ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              {[0, 120, 240].map((spokeAngle) => {
                const end = polarToCartesian(dialCx, dialCy, 19, spokeAngle);
                return (
                  <g key={`spoke-${spokeAngle}`}>
                    <line
                      x1={dialCx}
                      y1={dialCy}
                      x2={end.x}
                      y2={end.y}
                      stroke={
                        isGoldUnlocked
                          ? '#78350f'
                          : hasSilverProgress
                            ? '#1e293b'
                            : '#95d3b8'
                      }
                      strokeWidth="4.2"
                      strokeLinecap="round"
                    />
                    <circle
                      cx={end.x}
                      cy={end.y}
                      r="3.2"
                      fill={
                        isGoldUnlocked
                          ? '#fef08a'
                          : hasSilverProgress
                            ? '#f8fafc'
                            : '#b0f0d3'
                      }
                    />
                  </g>
                );
              })}

              {/* Center Hub Cap */}
              <circle
                cx={dialCx}
                cy={dialCy}
                r="8.5"
                fill={
                  isGoldUnlocked
                    ? '#fef08a'
                    : hasSilverProgress
                      ? '#f1f5f9'
                      : '#0d513c'
                }
                stroke={
                  isGoldUnlocked
                    ? '#92400e'
                    : hasSilverProgress
                      ? '#475569'
                      : '#b0f0d3'
                }
                strokeWidth="1.8"
              />
            </g>

            {/* Top Vault Nameplate */}
            <rect
              x="76"
              y="32"
              width="52"
              height="9"
              rx="4.5"
              fill={
                isGoldUnlocked
                  ? '#fef08a'
                  : hasSilverProgress
                    ? '#e2e8f0'
                    : '#0c271e'
              }
              opacity="0.9"
            />
            <text
              x="102"
              y="39"
              textAnchor="middle"
              fill={
                isGoldUnlocked
                  ? '#78350f'
                  : hasSilverProgress
                    ? '#0f172a'
                    : '#b0f0d3'
              }
              fontSize="6.5"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              {isGoldUnlocked ? 'GOLD VAULT' : hasSilverProgress ? 'SILVER LOCK' : 'STEPVAULT'}
            </text>
          </g>

          {/* Left Door Hinges (Rendered on top of seam) */}
          <rect
            x="21"
            y="42"
            width="10"
            height="22"
            rx="3.5"
            fill={isGoldUnlocked ? `url(#goldDoor-${uid})` : `url(#silverMetal-${uid})`}
            stroke={isGoldUnlocked ? '#92400e' : '#334155'}
            strokeWidth="1"
          />
          <rect
            x="21"
            y="108"
            width="10"
            height="22"
            rx="3.5"
            fill={isGoldUnlocked ? `url(#goldDoor-${uid})` : `url(#silverMetal-${uid})`}
            stroke={isGoldUnlocked ? '#92400e' : '#334155'}
            strokeWidth="1"
          />
        </svg>
      </div>

      {/* Paired Accessible Status Pill */}
      {showLabel && (
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-mono-num font-bold tracking-[0.04em] whitespace-nowrap ${
            size === 'compact' ? 'text-[10px]' : 'text-[11px]'
          } ${statusPillClass}`}
        >
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{
              backgroundColor: isGoldUnlocked
                ? '#d97706'
                : hasSilverProgress
                  ? '#64748b'
                  : '#707974',
            }}
          />
          <span>{statusText}</span>
        </span>
      )}

      {/* Interactive Day-Tumbler Strip (Hero Showcase only) */}
      {interactive && onDayClick && (
        <div className="flex flex-col items-center gap-1.5 mt-1">
          <div className="flex items-center justify-center gap-1.5 flex-wrap">
            {history.map((dayStatus, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onDayClick(idx, cycleDayStatus(dayStatus))}
                title={`Day ${idx + 1}: ${dayStatus} (click to toggle)`}
                className={`px-2.5 py-1 rounded-full text-[11px] font-mono-num font-bold transition-all border ${
                  isGoldUnlocked
                    ? 'bg-amber-100 text-amber-950 border-amber-400 shadow-xs'
                    : dayStatus === 'completed'
                      ? 'bg-slate-200 text-slate-900 border-slate-400 shadow-xs'
                      : dayStatus === 'missed'
                        ? 'bg-error-container text-on-error-container border-error/30'
                        : 'bg-surface-container-low text-on-surface-variant border-outline-variant/40 hover:bg-surface-container'
                }`}
              >
                D{idx + 1}{' '}
                {dayStatus === 'completed'
                  ? isGoldUnlocked
                    ? '★'
                    : '●'
                  : dayStatus === 'missed'
                    ? '✕'
                    : '○'}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-on-surface-variant text-center">
            Tap any tumbler or day pill to lock silver days — complete all {durationDays} days to
            shine gold
          </span>
        </div>
      )}
    </div>
  );
};

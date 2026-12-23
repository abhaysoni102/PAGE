/**
 * Progress ring. Used for top-level deadlines on Home, where the job is
 * magnitude at a glance for a handful of items — a form that reads faster
 * than a bar when the items sit side by side.
 *
 * The ring carries no colour unless it is behind: on-pace work has nothing
 * to report.
 */
export function Ring({
  value,
  size = 56,
  tone = 'neutral',
  thickness = 4,
}: {
  value: number;
  size?: number;
  tone?: 'neutral' | 'watch' | 'behind';
  thickness?: number;
}) {
  const clamped = Math.min(1, Math.max(0, value));
  const pct = Math.round(clamped * 100);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const stroke =
    tone === 'behind'
      ? 'var(--signal-behind)'
      : tone === 'watch'
        ? 'var(--signal-watch)'
        : 'var(--ink)';

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={`${pct}% complete`}
      style={{ display: 'block', flex: '0 0 auto' }}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="var(--rule)"
        strokeWidth={thickness}
      />
      {clamped > 0 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth={thickness}
          strokeDasharray={`${circumference * clamped} ${circumference}`}
          strokeLinecap="butt"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      )}
      <text
        x="50%"
        y="50%"
        dominantBaseline="central"
        textAnchor="middle"
        fontSize={size <= 44 ? 11 : 13}
        fontWeight={600}
        fill="var(--ink)"
        style={{ fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.03em' }}
      >
        {pct}
      </text>
    </svg>
  );
}

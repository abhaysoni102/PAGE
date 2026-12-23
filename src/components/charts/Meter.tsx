/**
 * A progress bar with a pace marker.
 *
 * The tick shows where the calendar says you should be. The distance between
 * the tick and the end of the fill is the single most useful number in the
 * app, and it is readable at a glance without any text.
 */
export function Meter({
  value,
  pace,
  tone,
  label,
}: {
  /** 0–1 */
  value: number;
  /** 0–1, or null when there is no date to pace against. */
  pace?: number | null;
  tone?: 'neutral' | 'watch' | 'behind';
  label?: string;
}) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  const pacePct = pace === null || pace === undefined ? null : Math.round(pace * 100);

  return (
    <div
      className="meter"
      role="meter"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? `${pct}% complete`}
      title={
        pacePct === null
          ? `${pct}% complete`
          : `${pct}% complete · ${pacePct}% expected by now`
      }
    >
      <div
        className="meter-fill"
        data-tone={tone && tone !== 'neutral' ? tone : undefined}
        style={{ width: `${pct}%` }}
      />
      {pacePct !== null && pacePct > 0 && pacePct < 100 && (
        <div className="meter-pace" style={{ left: `${pacePct}%` }} />
      )}
    </div>
  );
}

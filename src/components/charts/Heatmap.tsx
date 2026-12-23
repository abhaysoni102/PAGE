import { formatDateLong } from '../../core/time';
import type { ISODate } from '../../core/types';

/**
 * Consistency grid — one cell per day, columns are weeks.
 *
 * Sequential magnitude, so a single hue from light to dark. Days with nothing
 * logged take the lightest ramp step rather than a colour of their own, which
 * keeps the eye on the pattern instead of the gaps.
 */

export interface HeatmapDay {
  date: ISODate;
  count: number;
}

const RAMP = ['var(--ramp-0)', 'var(--ramp-1)', 'var(--ramp-2)', 'var(--ramp-3)', 'var(--ramp-4)'];

function step(count: number, max: number): string {
  if (count === 0) return RAMP[0];
  if (max <= 1) return RAMP[4];
  const ratio = count / max;
  if (ratio <= 0.25) return RAMP[1];
  if (ratio <= 0.5) return RAMP[2];
  if (ratio <= 0.75) return RAMP[3];
  return RAMP[4];
}

export function Heatmap({ days, weekStart = 1 }: { days: HeatmapDay[]; weekStart?: 0 | 1 }) {
  if (days.length === 0) return <p className="micro muted">No history yet.</p>;

  const max = Math.max(1, ...days.map((d) => d.count));
  const total = days.reduce((sum, d) => sum + d.count, 0);
  const active = days.filter((d) => d.count > 0).length;

  // Pad the start so the first column begins on the week's first day.
  const firstDay = new Date(days[0].date);
  const offset = (firstDay.getDay() - weekStart + 7) % 7;
  const cells: Array<HeatmapDay | null> = [...Array(offset).fill(null), ...days];

  const columns: Array<Array<HeatmapDay | null>> = [];
  for (let i = 0; i < cells.length; i += 7) columns.push(cells.slice(i, i + 7));

  return (
    <figure style={{ margin: 0 }}>
      <div
        style={{ display: 'flex', gap: 2 }}
        role="img"
        aria-label={`Activity over ${days.length} days: ${total} logged across ${active} days.`}
      >
        {columns.map((column, ci) => (
          <div key={ci} style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0 }}>
            {Array.from({ length: 7 }, (_, ri) => {
              const day = column[ri];
              if (!day) return <div key={ri} style={{ aspectRatio: '1', minHeight: 6 }} />;
              return (
                <div
                  key={day.date}
                  title={`${formatDateLong(day.date)} — ${day.count} logged`}
                  style={{
                    aspectRatio: '1',
                    minHeight: 6,
                    background: step(day.count, max),
                    borderRadius: 1,
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>

      <div
        className="micro muted"
        style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, alignItems: 'center' }}
      >
        <span>{days.length} days</span>
        <span className="inline" style={{ gap: 4 }}>
          less
          {RAMP.map((color) => (
            <span key={color} className="chart-swatch" style={{ background: color }} aria-hidden="true" />
          ))}
          more
        </span>
      </div>
    </figure>
  );
}

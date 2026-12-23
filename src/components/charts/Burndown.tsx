import { useId, useState } from 'react';
import { formatDate } from '../../core/time';
import type { ISODate } from '../../core/types';

/**
 * Burndown: steps remaining against the straight line they would follow if
 * the work were spread evenly across the plan's dates.
 *
 * Two marks, but only one is a data series — the ideal is a dashed reference
 * line, labelled at its end rather than in a legend. A crosshair follows the
 * pointer, which is the expected interaction for any line chart on the web.
 */

export interface BurndownPoint {
  date: ISODate;
  remaining: number;
  ideal: number;
}

const W = 520;
const H = 160;
const PAD = { top: 10, right: 14, bottom: 22, left: 28 };

export function Burndown({ points }: { points: BurndownPoint[] }) {
  const tableId = useId();
  const [active, setActive] = useState<number | null>(null);

  if (points.length < 2) {
    return <p className="micro muted">Add dated steps to see a burndown.</p>;
  }

  const max = Math.max(1, ...points.map((p) => Math.max(p.remaining, p.ideal)));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;

  const x = (i: number) => PAD.left + (i / (points.length - 1)) * innerW;
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;

  const line = (key: 'remaining' | 'ideal') =>
    points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ');

  const onMove = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const relative = ((event.clientX - rect.left) / rect.width) * W;
    const index = Math.round(((relative - PAD.left) / innerW) * (points.length - 1));
    setActive(index >= 0 && index < points.length ? index : null);
  };

  const current = active !== null ? points[active] : null;

  return (
    <figure style={{ margin: 0 }}>
      <svg
        className="chart"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`Burndown. ${points[points.length - 1].remaining} of ${max} steps remaining.`}
        onMouseMove={onMove}
        onMouseLeave={() => setActive(null)}
      >
        {/* Baseline and top rule only — a full grid competes with the data. */}
        <line className="chart-grid" x1={PAD.left} y1={y(0)} x2={W - PAD.right} y2={y(0)} />
        <line
          className="chart-grid"
          x1={PAD.left}
          y1={y(max)}
          x2={W - PAD.right}
          y2={y(max)}
          strokeDasharray="2 3"
        />

        <text className="chart-axis" x={4} y={y(max) + 3}>{max}</text>
        <text className="chart-axis" x={4} y={y(0) + 3}>0</text>

        <path d={line('ideal')} fill="none" stroke="var(--chart-muted)" strokeWidth={1.5} strokeDasharray="3 3" />
        <path d={line('remaining')} fill="none" stroke="var(--chart-1)" strokeWidth={2} strokeLinejoin="round" />

        {current && active !== null && (
          <g>
            <line
              className="chart-grid"
              x1={x(active)}
              y1={PAD.top}
              x2={x(active)}
              y2={y(0)}
              stroke="var(--ink-3)"
            />
            {/* 2px surface ring so the marker reads over the line it sits on. */}
            <circle cx={x(active)} cy={y(current.remaining)} r={5} fill="var(--panel)" />
            <circle cx={x(active)} cy={y(current.remaining)} r={3.5} fill="var(--chart-1)" />
          </g>
        )}

        <text className="chart-axis" x={W - PAD.right} y={H - 6} textAnchor="end">
          ideal
        </text>
      </svg>

      <div className="micro muted" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>{formatDate(points[0].date)}</span>
        <span>
          {current
            ? `${formatDate(current.date)} — ${current.remaining} left, ${Math.round(current.ideal)} if even`
            : 'remaining steps against an even pace'}
        </span>
        <span>{formatDate(points[points.length - 1].date)}</span>
      </div>

      <details>
        <summary className="disclosure">Values</summary>
        <table className="chart-table" id={tableId}>
          <thead>
            <tr><th scope="col">Date</th><th scope="col">Remaining</th></tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.date}>
                <th scope="row" style={{ fontWeight: 400 }}>{formatDate(point.date)}</th>
                <td>{point.remaining}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

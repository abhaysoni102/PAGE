import { useId } from 'react';

/**
 * Outcome breakdown as one segmented bar.
 *
 * Chosen over a pie or donut because the job is comparing parts of a small
 * whole with named categories, which a single bar does without asking anyone
 * to judge angles. Segments are separated by a 2px surface gap, carry direct
 * labels, and are backed by a table — the amber step sits below 3:1 against
 * white, so labels are not optional here.
 */

export interface Segment {
  key: string;
  label: string;
  value: number;
  /** CSS custom property name for the fill. */
  color: string;
}

export function SegmentedBar({
  segments,
  caption,
}: {
  segments: Segment[];
  caption: string;
}) {
  const tableId = useId();
  const total = segments.reduce((sum, s) => sum + s.value, 0);

  if (total === 0) {
    return <p className="micro muted">Nothing logged yet.</p>;
  }

  const shown = segments.filter((s) => s.value > 0);

  return (
    <figure style={{ margin: 0 }}>
      <div
        style={{ display: 'flex', gap: 2, height: 10 }}
        role="img"
        aria-label={`${caption}. ${shown
          .map((s) => `${s.label} ${s.value}`)
          .join(', ')}.`}
      >
        {shown.map((segment) => (
          <div
            key={segment.key}
            title={`${segment.label}: ${segment.value} (${Math.round((segment.value / total) * 100)}%)`}
            style={{
              flexGrow: segment.value,
              flexBasis: 0,
              background: segment.color,
              borderRadius: 1,
              minWidth: 3,
            }}
          />
        ))}
      </div>

      <div className="chart-legend">
        {shown.map((segment) => (
          <span className="chart-key" key={segment.key}>
            <span className="chart-swatch" style={{ background: segment.color }} aria-hidden="true" />
            {segment.label}
            <span className="num strong">{segment.value}</span>
          </span>
        ))}
      </div>

      <details>
        <summary className="disclosure">Values</summary>
        <table className="chart-table" id={tableId}>
          <thead>
            <tr><th scope="col">Outcome</th><th scope="col">Count</th></tr>
          </thead>
          <tbody>
            {segments.map((segment) => (
              <tr key={segment.key}>
                <th scope="row" style={{ fontWeight: 400 }}>{segment.label}</th>
                <td>{segment.value}</td>
              </tr>
            ))}
            <tr><th scope="row">Total</th><td className="strong">{total}</td></tr>
          </tbody>
        </table>
      </details>
    </figure>
  );
}

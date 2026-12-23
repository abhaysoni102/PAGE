import { useId, useState } from 'react';

/**
 * Column chart for a short, ordered series — executions per week.
 *
 * One series, so no legend. Only the end labels and the maximum are written
 * on the axis; a number on every column is noise at this size.
 */

export interface Bar {
  label: string;
  value: number;
}

export function Bars({
  data,
  height = 92,
  caption,
  unit = '',
}: {
  data: Bar[];
  height?: number;
  caption: string;
  unit?: string;
}) {
  const tableId = useId();
  const [hovered, setHovered] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));

  if (data.length === 0) return <p className="micro muted">No data yet.</p>;

  return (
    <figure style={{ margin: 0 }}>
      <div
        style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height }}
        role="img"
        aria-label={`${caption}. Peak ${max}${unit ? ` ${unit}` : ''}.`}
      >
        {data.map((bar, index) => {
          const ratio = bar.value / max;
          return (
            <div
              key={`${bar.label}-${index}`}
              onMouseEnter={() => setHovered(index)}
              onMouseLeave={() => setHovered(null)}
              title={`${bar.label}: ${bar.value}${unit ? ` ${unit}` : ''}`}
              style={{
                flex: 1,
                height: '100%',
                display: 'flex',
                alignItems: 'flex-end',
                minWidth: 0,
                cursor: 'default',
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: `${Math.max(ratio * 100, bar.value > 0 ? 3 : 0)}%`,
                  minHeight: bar.value > 0 ? 3 : 2,
                  background:
                    hovered === index
                      ? 'var(--ink)'
                      : bar.value > 0
                        ? 'var(--chart-1)'
                        : 'var(--rule)',
                  borderRadius: '2px 2px 0 0',
                }}
              />
            </div>
          );
        })}
      </div>

      <div
        className="micro muted"
        style={{ display: 'flex', justifyContent: 'space-between', marginTop: 5 }}
      >
        <span>{data[0]?.label}</span>
        <span>
          {hovered !== null
            ? `${data[hovered].label}: ${data[hovered].value}${unit ? ` ${unit}` : ''}`
            : `peak ${max}`}
        </span>
        <span>{data[data.length - 1]?.label}</span>
      </div>

      <details>
        <summary className="disclosure">Values</summary>
        <table className="chart-table" id={tableId}>
          <thead>
            <tr><th scope="col">Period</th><th scope="col">Count</th></tr>
          </thead>
          <tbody>
            {data.map((bar, index) => (
              <tr key={`${bar.label}-row-${index}`}>
                <th scope="row" style={{ fontWeight: 400 }}>{bar.label}</th>
                <td>{bar.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

import type { ReactNode } from 'react';
import { ENTITY_LABEL, type EntityKind } from '../core/types';

export type Tone = 'neutral' | 'watch' | 'behind' | 'action' | 'done';

export function Chip({
  children,
  tone = 'neutral',
  title,
}: {
  children: ReactNode;
  tone?: Tone;
  title?: string;
}) {
  return (
    <span className="chip" data-tone={tone === 'neutral' ? undefined : tone} title={title}>
      {children}
    </span>
  );
}

export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-title">{title}</div>
      <p>{children}</p>
      {action}
    </div>
  );
}

export function Panel({
  title,
  meta,
  children,
  actions,
}: {
  title?: string;
  meta?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="panel">
      {title && (
        <div className="panel-head">
          <h3 className="panel-title">{title}</h3>
          {actions ?? (meta && <span className="panel-meta">{meta}</span>)}
        </div>
      )}
      <div className="panel-pad">{children}</div>
    </section>
  );
}

export function Section({
  title,
  note,
  children,
  actions,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="section">
      <div className="section-head">
        <h2 className="section-title">{title}</h2>
        {actions ?? (note && <span className="section-note">{note}</span>)}
      </div>
      {children}
    </section>
  );
}

/** Short label naming what kind of record something is, for mixed lists. */
export function KindTag({ kind }: { kind: EntityKind }) {
  return <Chip tone="neutral">{ENTITY_LABEL[kind]}</Chip>;
}

export function Instrument({
  value,
  label,
  note,
  tone,
}: {
  value: ReactNode;
  label: string;
  note?: string;
  tone?: 'watch' | 'behind';
}) {
  return (
    <div className="instrument" data-tone={tone}>
      <span className="instrument-value num">{value}</span>
      <span className="instrument-label">{label}</span>
      {note && <span className="instrument-note">{note}</span>}
    </div>
  );
}

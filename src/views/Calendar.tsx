import { useMemo, useState } from 'react';
import { useStore } from '../state/StoreContext';
import { navigate } from '../state/router';
import {
  addDays, formatDateLong, monthDays, monthLabel, parseISODate, startOfMonth, today,
} from '../core/time';
import type { ISODate } from '../core/types';
import { deadlineRisk, dueOn, isClosed } from '../domain/deadlines';
import { openStepsDue } from '../domain/plans';
import { countExportable, DEFAULT_ICS_OPTIONS, downloadCalendar, type IcsOptions } from '../integrations/ics';
import { Panel, Section } from '../components/Primitives';
import { useToast } from '../components/Toasts';

/**
 * Calendar.
 *
 * The month grid is for seeing clustering — three deadlines in one week is a
 * planning problem you cannot see in a sorted list. The export is the reminder
 * mechanism: once these dates are in the calendar you already check, that app
 * does the notifying, on a device you are actually holding.
 */
export function CalendarView() {
  const { db } = useStore();
  const toast = useToast();
  const [anchor, setAnchor] = useState<ISODate>(() => startOfMonth(today()));
  const [options, setOptions] = useState<IcsOptions>(DEFAULT_ICS_OPTIONS);

  const weekStart = db.settings.weekStart;
  const days = useMemo(() => monthDays(anchor, weekStart), [anchor, weekStart]);
  const monthIndex = parseISODate(anchor).getMonth();

  const stepsByDay = useMemo(() => {
    const map = new Map<ISODate, string[]>();
    for (const { plan, step } of openStepsDue(db, 3650)) {
      if (!step.due) continue;
      const list = map.get(step.due) ?? [];
      list.push(`${step.title} — ${plan.title}`);
      map.set(step.due, list);
    }
    return map;
  }, [db]);

  const weekdayNames = useMemo(() => {
    const base = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return [...base.slice(weekStart), ...base.slice(0, weekStart)];
  }, [weekStart]);

  const exportable = countExportable(db, options);

  return (
    <div className="view">
      <header className="view-head">
        <div className="view-head-text">
          <h1>Calendar</h1>
          <p className="view-sub">
            Where the dates land, and how to get them into the calendar that already has
            your attention.
          </p>
        </div>
        <div className="view-actions">
          <button className="btn" onClick={() => setAnchor(startOfMonth(today()))}>Today</button>
          <button
            className="btn"
            aria-label="Previous month"
            onClick={() => setAnchor(startOfMonth(addDays(anchor, -1)))}
          >
            ←
          </button>
          <button
            className="btn"
            aria-label="Next month"
            onClick={() => setAnchor(startOfMonth(addDays(anchor, 32)))}
          >
            →
          </button>
        </div>
      </header>

      <Section title={monthLabel(anchor)}>
        <div className="cal">
          <div className="cal-head">
            {weekdayNames.map((name) => (
              <div className="cal-weekday" key={name}>{name}</div>
            ))}
          </div>
          <div className="cal-grid">
            {days.map((date) => {
              const deadlines = dueOn(db, date);
              const steps = stepsByDay.get(date) ?? [];
              const outside = parseISODate(date).getMonth() !== monthIndex;
              const count = deadlines.length + steps.length;
              return (
                <button
                  className="cal-cell"
                  key={date}
                  data-outside={outside}
                  data-today={date === today()}
                  title={`${formatDateLong(date)}${count ? ` — ${count} item${count === 1 ? '' : 's'}` : ''}`}
                  onClick={() => deadlines[0] && navigate('deadlines', deadlines[0].id)}
                >
                  <span className="cal-daynum">{parseISODate(date).getDate()}</span>
                  {deadlines.slice(0, 3).map((deadline) => {
                    const risk = deadlineRisk(db, deadline);
                    const tone = isClosed(deadline)
                      ? 'done'
                      : risk.level === 'critical' || risk.level === 'risk'
                        ? 'behind'
                        : risk.level === 'watch'
                          ? 'watch'
                          : undefined;
                    return (
                      <span className="cal-pip" key={deadline.id} data-tone={tone}>
                        {deadline.title || 'Untitled'}
                      </span>
                    );
                  })}
                  {steps.slice(0, 2).map((label) => (
                    <span className="cal-pip" key={label} style={{ opacity: 0.8 }}>{label}</span>
                  ))}
                  {count > 5 && <span className="micro muted">+{count - 5} more</span>}
                </button>
              );
            })}
          </div>
        </div>
      </Section>

      <div className="panel-grid">
        <Panel title="Send to your calendar" meta={`${exportable} dated item${exportable === 1 ? '' : 's'}`}>
          <p className="small muted" style={{ marginBottom: 'var(--gap)' }}>
            Downloads a standard <code>.ics</code> file. Import it into Google Calendar,
            Outlook, Apple Calendar or anything else, and let that app do the reminding —
            it is already on your phone, and this costs nothing.
          </p>

          <label className="checkbox" style={{ marginBottom: 8 }}>
            <input
              type="checkbox"
              checked={options.includePlanSteps}
              onChange={(event) =>
                setOptions({ ...options, includePlanSteps: event.target.checked })
              }
            />
            <span className="small">Include dated steps from active plans</span>
          </label>

          <label className="checkbox" style={{ marginBottom: 'var(--gap)' }}>
            <input
              type="checkbox"
              checked={options.alarmDaysBefore > 0}
              onChange={(event) =>
                setOptions({ ...options, alarmDaysBefore: event.target.checked ? 1 : 0 })
              }
            />
            <span className="small">Set a reminder one day before each deadline</span>
          </label>

          <button
            className="btn"
            data-variant="primary"
            disabled={exportable === 0}
            onClick={() => {
              downloadCalendar(db, options);
              toast.push('Calendar file downloaded. Import it into your calendar app.');
            }}
          >
            Download .ics
          </button>

          <p className="field-hint" style={{ marginTop: 'var(--gap)' }}>
            Re-importing replaces the previous entries rather than duplicating them, so you
            can export again whenever the dates change.
          </p>
        </Panel>

        <Panel title="Why not email by default">
          <p className="small muted">
            PAGE is a set of static files with no server behind it, which is what keeps your
            data on this machine. The flip side is that nothing can send you mail while the
            app is closed.
          </p>
          <p className="small muted" style={{ marginTop: 'var(--gap)' }}>
            The calendar export solves the same problem better: your calendar already runs in
            the background, already notifies you, and needs no account or key. If you do want
            mail, Settings has an opt-in digest, and the README describes a scheduled
            workflow for a genuinely automated one.
          </p>
        </Panel>
      </div>
    </div>
  );
}

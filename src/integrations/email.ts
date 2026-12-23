import { today } from '../core/time';
import type { Database, EmailDigestSettings } from '../core/types';
import { atRisk, dueWithin, overdue } from '../domain/deadlines';
import { nextSteps } from '../domain/plans';

/**
 * Optional email digest, via EmailJS.
 *
 * An honest note on what this can and cannot be. PAGE is a static site: there
 * is no server to run a scheduler, so nothing can email you while the app is
 * closed. This sends a digest when you open PAGE, at most once per
 * `minIntervalHours`. For genuinely scheduled mail, either subscribe your
 * calendar to the .ics export and let the calendar app remind you, or run the
 * digest workflow described in the README from GitHub Actions.
 *
 * The keys below are yours and are stored only in this browser. EmailJS's
 * public key is designed to be exposed in client code; it is not a secret.
 * Off by default.
 */

const ENDPOINT = 'https://api.emailjs.com/api/v1.0/email/send';

export interface DigestContent {
  subject: string;
  body: string;
  itemCount: number;
}

export function buildDigest(db: Database): DigestContent {
  const late = overdue(db);
  const soon = dueWithin(db, db.settings.horizonDays);
  const risks = atRisk(db).filter((r) => r.risk.level === 'critical' || r.risk.level === 'risk');
  const steps = nextSteps(db, 5);

  const sections: string[] = [];

  if (late.length > 0) {
    sections.push(
      `PAST DUE (${late.length})\n` +
        late.map((d) => `  · ${d.title} — was due ${d.due}`).join('\n'),
    );
  }
  if (soon.length > 0) {
    sections.push(
      `DUE WITHIN ${db.settings.horizonDays} DAYS (${soon.length})\n` +
        soon.map((d) => `  · ${d.title} — ${d.due}`).join('\n'),
    );
  }
  if (risks.length > 0) {
    sections.push(
      `BEHIND PACE (${risks.length})\n` +
        risks
          .map(({ deadline, risk }) => `  · ${deadline.title} — ${risk.reason}`)
          .join('\n'),
    );
  }
  if (steps.length > 0) {
    sections.push(
      `NEXT STEPS\n` + steps.map(({ plan, step }) => `  · ${step.title} (${plan.title})`).join('\n'),
    );
  }

  const itemCount = late.length + soon.length + risks.length;
  const subject =
    late.length > 0
      ? `PAGE — ${late.length} past due`
      : itemCount > 0
        ? `PAGE — ${itemCount} to watch`
        : 'PAGE — all clear';

  const body =
    sections.length > 0
      ? `${subject}\n\n${sections.join('\n\n')}\n\n— PAGE, ${today()}`
      : `Nothing overdue and nothing behind pace.\n\n— PAGE, ${today()}`;

  return { subject, body, itemCount };
}

export function isConfigured(settings: EmailDigestSettings): boolean {
  return Boolean(
    settings.serviceId.trim() &&
      settings.templateId.trim() &&
      settings.publicKey.trim() &&
      settings.toEmail.trim(),
  );
}

export function isDue(settings: EmailDigestSettings): boolean {
  if (!settings.enabled || !isConfigured(settings)) return false;
  if (!settings.lastSentAt) return true;
  const elapsedHours = (Date.now() - new Date(settings.lastSentAt).getTime()) / 3_600_000;
  return elapsedHours >= settings.minIntervalHours;
}

export interface SendResult {
  ok: boolean;
  message: string;
}

export async function sendDigest(db: Database): Promise<SendResult> {
  const settings = db.settings.emailDigest;
  if (!isConfigured(settings)) {
    return { ok: false, message: 'Email digest is not fully configured.' };
  }

  const digest = buildDigest(db);

  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: settings.serviceId.trim(),
        template_id: settings.templateId.trim(),
        user_id: settings.publicKey.trim(),
        template_params: {
          to_email: settings.toEmail.trim(),
          subject: digest.subject,
          message: digest.body,
          item_count: digest.itemCount,
        },
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      return { ok: false, message: `EmailJS refused the request (${response.status}). ${detail}`.trim() };
    }
    return { ok: true, message: `Digest sent to ${settings.toEmail}.` };
  } catch {
    return { ok: false, message: 'Could not reach EmailJS. Check your connection.' };
  }
}

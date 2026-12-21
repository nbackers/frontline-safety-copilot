/**
 * Entry points.
 *
 * Reports start in different places, so there are several front doors into one record:
 *
 *   mobile-app    Power Apps code app for frontline workers. Signed in; name and site come
 *                 from sign-in and are confirmed, not asked.
 *   kiosk         Shared tablet or a QR code on a site poster, for people with no corporate
 *                 device. The site comes from the QR code; a name is optional.
 *   power-pages   Public form for guests and contractors with no corporate account. No sign-in,
 *                 CAPTCHA required, minimal personal data, rate limited.
 *   teams         The Safety Capture agent in Microsoft Teams, for supervisors and office staff.
 *   m365-copilot  The same agent reached from Microsoft 365 Copilot.
 *
 * Every entry point produces the same report shape. The reporter's words are kept verbatim in
 * `description`; a redacted copy is kept for anything that leaves the record.
 */

import { redactPersonalData } from './redaction.js';

export const CHANNELS = Object.freeze(['mobile-app', 'kiosk', 'power-pages', 'teams', 'm365-copilot']);

const SIGNED_IN = new Set(['mobile-app', 'teams', 'm365-copilot']);

/** The only fields a report may carry, from any entry point. */
export const REPORT_FIELDS = Object.freeze([
  'siteId',
  'location',
  'occurredOn',
  'timeUncertaintyMinutes',
  'eventType',
  'title',
  'description',
  'areaMadeSafe',
  'photoCount',
]);

/** Extra fields the public portal may carry. Anything else is dropped before storage. */
export const PORTAL_EXTRA_FIELDS = Object.freeze(['reporterType', 'organisation', 'contactPreference', 'contact', 'captchaVerified', 'qrSiteId']);

/** Extra fields the shared kiosk may carry. */
export const KIOSK_EXTRA_FIELDS = Object.freeze(['qrSiteId']);

export const PORTAL_REPORTER_TYPES = Object.freeze(['contractor', 'visitor', 'member of the public']);

/** How long optional contact details from the portal are kept, in days. A placeholder: set yours. */
export const CONTACT_RETENTION_DAYS = 90;

const MAX = Object.freeze({ title: 120, description: 4000, location: 120, organisation: 80, contact: 120 });

function text(value, max) {
  return String(value ?? '').replace(/\u0000/g, '').trim().slice(0, max);
}

/**
 * Normalise a submission from any entry point into one report shape.
 *
 * @param {object} raw  What the entry point sent.
 * @param {{ channel: string, signedInUser?: { id: string, displayName?: string, siteId?: string } }} context
 * @returns {{ ok: boolean, report: object|null, droppedFields: string[], issues: string[] }}
 */
export function normaliseSubmission(raw, { channel, signedInUser } = {}) {
  const issues = [];
  const droppedFields = [];
  const fail = (message) => ({ ok: false, report: null, droppedFields, issues: [...issues, message] });

  if (!CHANNELS.includes(channel)) return fail(`Unknown entry point "${channel}".`);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('Submission is empty.');

  const extras = channel === 'power-pages' ? PORTAL_EXTRA_FIELDS : channel === 'kiosk' ? KIOSK_EXTRA_FIELDS : [];
  const allowed = new Set([...REPORT_FIELDS, ...extras]);
  for (const key of Object.keys(raw)) {
    // Field names only. The values of dropped fields are never logged.
    if (!allowed.has(key)) droppedFields.push(key);
  }
  if (droppedFields.length) issues.push(`Dropped fields not collected on this entry point: ${droppedFields.join(', ')}.`);

  const report = {
    channel,
    siteId: text(raw.siteId, 40),
    siteConfirmed: Boolean(raw.siteId),
    location: text(raw.location, MAX.location),
    occurredOn: text(raw.occurredOn, 40),
    timeUncertaintyMinutes: Number.isFinite(raw.timeUncertaintyMinutes) ? raw.timeUncertaintyMinutes : undefined,
    eventType: text(raw.eventType, 40).toLowerCase() || 'unknown',
    title: text(raw.title, MAX.title),
    // The reporter's words, verbatim. Never tidied, never generated.
    description: String(raw.description ?? '').slice(0, MAX.description),
    areaMadeSafe: typeof raw.areaMadeSafe === 'boolean' ? raw.areaMadeSafe : null,
    photoCount: Number.isInteger(raw.photoCount) && raw.photoCount > 0 ? Math.min(raw.photoCount, 5) : 0,
    reporter: null,
    restrictedContact: null,
  };

  if (SIGNED_IN.has(channel)) {
    if (!signedInUser?.id) return fail(`The ${channel} entry point requires a signed-in user.`);
    report.reporter = { type: 'employee', id: signedInUser.id };
    if (!report.siteId && signedInUser.siteId) {
      // Default to the reporter's own site. The app shows it for confirmation rather than asking.
      report.siteId = signedInUser.siteId;
      report.siteConfirmed = false;
    }
  }

  if (channel === 'kiosk') {
    report.siteId = text(raw.qrSiteId, 40) || report.siteId;
    report.siteConfirmed = Boolean(raw.qrSiteId) || report.siteConfirmed;
    report.reporter = { type: 'kiosk', id: null };
  }

  if (channel === 'power-pages') {
    if (raw.captchaVerified !== true) return fail('CAPTCHA was not verified. The submission was not accepted.');
    // A QR code on the site gate poster opens the form with the site filled in.
    report.siteId = text(raw.qrSiteId, 40) || report.siteId;
    report.siteConfirmed = Boolean(raw.qrSiteId) || report.siteConfirmed;
    const reporterType = text(raw.reporterType, 40).toLowerCase();
    report.reporter = {
      type: PORTAL_REPORTER_TYPES.includes(reporterType) ? reporterType : 'member of the public',
      id: null,
      organisation: text(raw.organisation, MAX.organisation) || null,
    };
    const contact = text(raw.contact, MAX.contact);
    if (contact && ['email', 'phone'].includes(raw.contactPreference)) {
      // Kept apart from the account, in a column only the safety team can read, and deleted
      // after the retention period.
      report.restrictedContact = { method: raw.contactPreference, value: contact, retainDays: CONTACT_RETENTION_DAYS };
    } else if (contact) {
      issues.push('Contact details were given without a contact preference and were not stored.');
    }
  }

  if (!report.siteId) return fail('No site. Every report needs a site.');
  if (!report.description.trim() && !report.title && report.photoCount === 0) {
    return fail('Nothing was reported: no words and no photo.');
  }

  const shared = redactPersonalData(report.description);
  report.descriptionForSharing = shared.text;
  report.titleForSharing = redactPersonalData(report.title).text;
  report.containsPersonalData = shared.redacted || report.titleForSharing !== report.title;
  if (report.containsPersonalData) {
    issues.push('Personal data in the free text. Kept verbatim in the record; redacted everywhere else.');
  }

  return { ok: true, report, droppedFields, issues };
}

/**
 * A server-side rate-limit floor for the public portal, in addition to the platform's own.
 *
 * @param {string[]} recentSubmissions  ISO times of recent submissions from the same source.
 * @param {string} now                  ISO time of this submission.
 * @param {{ max?: number, windowMinutes?: number }} [options]
 * @returns {{ allowed: boolean, retryAfterMinutes: number }}
 */
export function checkRateLimit(recentSubmissions, now, { max = 5, windowMinutes = 60 } = {}) {
  const t = Date.parse(now);
  const windowStart = t - windowMinutes * 60000;
  const inWindow = (recentSubmissions ?? [])
    .map((s) => Date.parse(s))
    .filter((s) => Number.isFinite(s) && s > windowStart && s <= t)
    .sort((a, b) => a - b);
  if (inWindow.length < max) return { allowed: true, retryAfterMinutes: 0 };
  const oldestThatCounts = inWindow[inWindow.length - max];
  return { allowed: false, retryAfterMinutes: Math.max(1, Math.ceil((oldestThatCounts + windowMinutes * 60000 - t) / 60000)) };
}

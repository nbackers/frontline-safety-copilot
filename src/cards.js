/**
 * Manager alert card for Microsoft Teams.
 *
 * When the branch is stop, escalate or permit-first, the site manager gets an Adaptive Card
 * in Teams. A card can be forwarded, screenshotted and kept in chat history, so it carries
 * metadata only: site, branch, event type, hazard types, procedure ids, entry point, time,
 * a short title and a link. Never the photo, the photo analysis, the reporter's identity or
 * contact details, or the reporter's own account. The manager opens the event, under their
 * own permissions, for those.
 *
 * Structure is enforced by refusal: a field that is not on the allow-list throws. Content is
 * cleaned: the title has personal data, links and safety assertions removed. Throwing is
 * deliberate for structure, because a card that silently drops a photo field hides the fact
 * that a flow is trying to send one.
 */

import { assertRecipientsAllowed } from './outbound.js';
import { redactPersonalData } from './redaction.js';
import { containsSafetyAssertion } from './safetyGuards.js';

export const ALERT_BRANCHES = Object.freeze(['stop', 'escalate', 'permit-first']);

export const MANAGER_CARD_FIELDS = Object.freeze([
  'eventId',
  'siteName',
  'branch',
  'eventType',
  'hazardTypes',
  'procedureIds',
  'reportedVia',
  'occurredOn',
  'title',
  'eventUrl',
]);

export const EVENT_TYPES = Object.freeze(['injury', 'near miss', 'hazard', 'property damage', 'unknown', 'possible emergency']);

export const CHANNEL_LABELS = Object.freeze({
  'mobile-app': 'Capture app',
  kiosk: 'Site kiosk (QR code)',
  'power-pages': 'Contractor and visitor portal',
  teams: 'Safety Capture agent in Teams',
  'm365-copilot': 'Microsoft 365 Copilot',
});

export const VERBS = Object.freeze({ acknowledge: 'fsc.acknowledge' });

const HEADLINES = Object.freeze({
  stop: 'Possible emergency described',
  escalate: 'Needs a person: no procedure covers what was found',
  'permit-first': 'Permit or isolation required before work starts',
});

const NOTES = Object.freeze({
  stop: 'The reporter was told to call emergency services. No further details were collected from them.',
  escalate: 'A hazard was reported that no procedure covers, or the reading could not be used. A person needs to look.',
  'permit-first': 'Work should not start until the permit or isolation is in place.',
});

const PHOTO_KEYS = /photo|image|picture|attachment|thumbnail|media/i;

export class CardSafetyError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CardSafetyError';
  }
}

/** Should this branch alert the site manager? */
export function shouldAlertManager(branch) {
  return ALERT_BRANCHES.includes(branch);
}

/** Escape Adaptive Card markdown and templating, strip control characters, cap length. */
export function sanitiseCardText(value, maxLength = 120) {
  let s = String(value ?? '')
    .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u2060-\u2064\uFEFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\$\{/g, '$ {')
    .replace(/([\\*_[\]()~`>#|!])/g, '\\$1');
  if (s.length > maxLength) s = `${s.slice(0, maxLength - 1).trimEnd()}\u2026`;
  return s;
}

/** Clean a free-text title for a shared surface: no personal data, links or all-clears. */
export function cleanTitle(title) {
  let t = String(title ?? '').replace(/\b(?:https?:\/\/|data:)\S+/gi, '[link removed]');
  t = redactPersonalData(t).text;
  if (containsSafetyAssertion(t)) t = 'Title withheld: it described the area as safe';
  return t;
}

/** "2026-12-14T07:40:00+11:00" -> "Mon 14 Dec 2026, 07:40", as written, without the host's timezone. */
export function formatWhen(iso) {
  const m = String(iso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return 'Not stated';
  const [, y, mo, d, h, mi] = m;
  const date = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getUTCDay()];
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(mo) - 1];
  return `${day} ${Number(d)} ${month} ${y}, ${h}:${mi}`;
}

function list(values, field) {
  if (values === undefined) return [];
  if (!Array.isArray(values) || values.some((v) => typeof v !== 'string')) {
    throw new CardSafetyError(`${field} must be a list of text values.`);
  }
  return values.slice(0, 6).map((v) => sanitiseCardText(v, 40));
}

/**
 * Build the manager alert card.
 *
 * @param {object} summary  Only MANAGER_CARD_FIELDS.
 * @returns {object} Adaptive Card 1.5 JSON
 */
export function buildManagerAlertCard(summary) {
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
    throw new CardSafetyError('An event summary is required.');
  }

  for (const key of Object.keys(summary)) {
    if (!MANAGER_CARD_FIELDS.includes(key)) {
      throw new CardSafetyError(
        PHOTO_KEYS.test(key)
          ? `Field "${key}" looks like a photo. Photos stay in the event record and never go on the card.`
          : `Field "${key}" is not allowed on the manager alert card.`,
      );
    }
  }

  if (!shouldAlertManager(summary.branch)) {
    throw new CardSafetyError(`Branch "${summary.branch}" does not alert the site manager.`);
  }
  for (const field of ['eventId', 'siteName', 'eventUrl']) {
    if (!String(summary[field] ?? '').trim()) throw new CardSafetyError(`Field "${field}" is required.`);
  }

  const eventType = String(summary.eventType ?? 'unknown').toLowerCase();
  if (!EVENT_TYPES.includes(eventType)) {
    throw new CardSafetyError(`eventType must be one of: ${EVENT_TYPES.join(', ')}.`);
  }
  if (summary.reportedVia !== undefined && !(summary.reportedVia in CHANNEL_LABELS)) {
    throw new CardSafetyError(`reportedVia must be one of: ${Object.keys(CHANNEL_LABELS).join(', ')}.`);
  }

  let eventUrl;
  try {
    eventUrl = new URL(summary.eventUrl);
  } catch {
    throw new CardSafetyError('eventUrl is not a valid URL.');
  }
  if (eventUrl.protocol !== 'https:') throw new CardSafetyError('eventUrl must be https.');

  const eventId = sanitiseCardText(summary.eventId, 40);
  const hazardTypes = list(summary.hazardTypes, 'hazardTypes');
  const procedureIds = list(summary.procedureIds, 'procedureIds');
  const title = sanitiseCardText(cleanTitle(summary.title), 80);
  const urgent = summary.branch !== 'escalate';

  return {
    type: 'AdaptiveCard',
    $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
    version: '1.5',
    body: [
      { type: 'TextBlock', text: 'Contoso safety alert', weight: 'Bolder', size: 'Small', isSubtle: true, wrap: true },
      {
        type: 'TextBlock',
        text: HEADLINES[summary.branch],
        weight: 'Bolder',
        size: 'Large',
        color: urgent ? 'Attention' : 'Warning',
        wrap: true,
      },
      ...(title ? [{ type: 'TextBlock', text: title, wrap: true }] : []),
      {
        type: 'FactSet',
        facts: [
          { title: 'Site', value: sanitiseCardText(summary.siteName, 80) },
          { title: 'Event', value: eventId },
          { title: 'Type', value: eventType },
          { title: 'Hazard types', value: hazardTypes.join(', ') || 'Not classified' },
          { title: 'Procedures', value: procedureIds.join(', ') || 'None matched' },
          { title: 'Reported via', value: CHANNEL_LABELS[summary.reportedVia] ?? 'Not stated' },
          { title: 'When', value: formatWhen(summary.occurredOn) },
        ],
      },
      { type: 'TextBlock', text: NOTES[summary.branch], wrap: true, size: 'Small' },
      {
        type: 'TextBlock',
        text: "Photos and the reporter's details stay in the event record. They are not on this card.",
        isSubtle: true,
        wrap: true,
        size: 'Small',
      },
    ],
    actions: [
      { type: 'Action.Execute', title: 'Acknowledge', verb: VERBS.acknowledge, data: { eventId } },
      { type: 'Action.OpenUrl', title: 'Open event', url: eventUrl.href },
    ],
  };
}

/**
 * Build the alert and check who it goes to. Throws CardSafetyError or OutboundBlockedError.
 *
 * @returns {{ to: string[], card: object }}
 */
export function buildManagerAlert({ summary, recipients, allowedDomains }) {
  const to = assertRecipientsAllowed(recipients, allowedDomains ? { allowedDomains } : undefined);
  return { to, card: buildManagerAlertCard(summary) };
}

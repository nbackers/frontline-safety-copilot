/**
 * Weekly safety digest, sent by Outlook.
 *
 * Built by code from the register, so the numbers are counted rather than written. A model may
 * draft a short narrative paragraph to go on top; if it does, the paragraph is checked and
 * dropped whole if it fails. The tables are always there.
 *
 * Recipients pass the outbound allow-list before anything is composed.
 */

import { assertRecipientsAllowed } from './outbound.js';
import { containsPersonalData } from './redaction.js';
import { containsSafetyAssertion } from './safetyGuards.js';
import { CHANNEL_LABELS, formatWhen } from './cards.js';

const EVENT_ID = /\b[A-Z]{3}-\d{4}-\d{4}\b/g;
const PROCEDURE_ID = /\bSWP-[A-Z]+-\d{2}\b/g;
const MAX_NARRATIVE = 1200;

/**
 * Check a model-drafted narrative before it goes into the digest.
 *
 * @param {string} text
 * @param {{ eventIds: string[], procedureIds?: string[] }} known
 * @returns {{ ok: boolean, issues: string[] }}
 */
export function checkDigestNarrative(text, { eventIds, procedureIds = [] }) {
  const issues = [];
  const value = String(text ?? '');
  if (!value.trim()) return { ok: false, issues: ['Narrative is empty.'] };
  if (value.length > MAX_NARRATIVE) issues.push(`Narrative is longer than ${MAX_NARRATIVE} characters.`);
  if (containsPersonalData(value)) issues.push('Narrative contains personal data (an email address or phone number).');
  if (containsSafetyAssertion(value)) issues.push('Narrative says an area or site is safe.');
  if (/\b(?:https?:\/\/|data:)/i.test(value)) issues.push('Narrative contains a link. Links to photos or records do not go in the digest.');

  const knownEvents = new Set(eventIds);
  for (const id of new Set(value.match(EVENT_ID) ?? [])) {
    if (!knownEvents.has(id)) issues.push(`Narrative cites ${id}, which is not an event in this digest.`);
  }
  if (procedureIds.length) {
    const knownProcedures = new Set(procedureIds);
    for (const id of new Set(value.match(PROCEDURE_ID) ?? [])) {
      if (!knownProcedures.has(id)) issues.push(`Narrative cites ${id}, which is not in the procedure library.`);
    }
  }
  return { ok: issues.length === 0, issues };
}

function count(list, key) {
  const out = {};
  for (const item of list) {
    const k = key(item);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

/**
 * Build the weekly digest.
 *
 * @param {{
 *   events: object[], sites: Array<{ id: string, name: string }>, weekStarting: string,
 *   recipients: string[], duplicateSuggestions?: object[], modelNarrative?: string,
 *   procedureIds?: string[], allowedDomains?: string[]
 * }} input
 * @returns {{ to: string[], subject: string, text: string, narrativeIncluded: boolean, issues: string[], totals: object }}
 */
export function buildWeeklyDigest({
  events,
  sites,
  weekStarting,
  recipients,
  duplicateSuggestions = [],
  modelNarrative,
  procedureIds = [],
  allowedDomains,
}) {
  const to = assertRecipientsAllowed(recipients, allowedDomains ? { allowedDomains } : undefined);

  const start = Date.parse(weekStarting);
  if (!Number.isFinite(start)) throw new Error('weekStarting must be a date and time.');
  const end = start + 7 * 24 * 3600 * 1000;
  const inWeek = (events ?? []).filter((e) => {
    const t = Date.parse(e.occurredOn);
    return t >= start && t < end;
  });
  const counted = inWeek.filter((e) => !e.duplicateOf);
  const linked = inWeek.length - counted.length;
  const siteName = (id) => sites.find((s) => s.id === id)?.name ?? id;

  const issues = [];
  let narrativeIncluded = false;
  const lines = [];

  if (modelNarrative !== undefined) {
    const check = checkDigestNarrative(modelNarrative, { eventIds: counted.map((e) => e.id), procedureIds });
    if (check.ok) {
      narrativeIncluded = true;
      lines.push(modelNarrative.trim(), '');
    } else {
      issues.push(...check.issues, 'The drafted narrative was left out. The tables below are counted from the register.');
    }
  }

  const bySite = count(counted, (e) => e.siteId);
  const byType = count(counted, (e) => e.eventType ?? 'unknown');
  const byChannel = count(counted, (e) => e.channel ?? 'unknown');
  const needsPerson = counted.filter((e) => e.branch === 'escalate' || e.branch === 'permit-first');
  const pending = duplicateSuggestions.filter((s) => (s.status ?? 'pending') === 'pending');

  if (counted.length === 0) {
    lines.push('No events were reported this week. That does not mean nothing happened: check that reporting is working.');
  } else {
    lines.push(`Events reported: ${counted.length}${linked ? ` (plus ${linked} linked as duplicates by the safety team)` : ''}.`);
    lines.push('', 'By site:');
    for (const [id, n] of Object.entries(bySite).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
      lines.push(`  ${siteName(id)}: ${n}`);
    }
    lines.push('', 'By type:');
    for (const [type, n] of Object.entries(byType).sort()) lines.push(`  ${type}: ${n}`);
    lines.push('', 'By entry point:');
    for (const [channel, n] of Object.entries(byChannel).sort()) lines.push(`  ${CHANNEL_LABELS[channel] ?? channel}: ${n}`);
    lines.push('', `Needed a person (permit first or escalated): ${needsPerson.length}`);
    for (const e of needsPerson) {
      lines.push(`  ${e.id}, ${siteName(e.siteId)}, ${formatWhen(e.occurredOn)}: ${e.branch}, ${(e.hazardTypes ?? []).join(', ') || 'not classified'}`);
    }
  }
  lines.push('', `Possible duplicates waiting for a decision: ${pending.length}`);
  lines.push(
    '',
    'A rising near-miss count usually means reporting is getting easier. Photos, reporter details and',
    'free text are not included in this email. Open the register for the records.',
  );

  return {
    to,
    subject: `Contoso weekly safety digest: week starting ${formatWhen(weekStarting).split(',')[0]}`,
    text: lines.join('\n'),
    narrativeIncluded,
    issues,
    totals: { events: counted.length, linkedDuplicates: linked, needsPerson: needsPerson.length, pendingDuplicates: pending.length, bySite, byType, byChannel },
  };
}

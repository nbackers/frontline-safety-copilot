/**
 * Duplicate detection.
 *
 * Reports start in different places. A picker reports a near miss on the capture app, their
 * supervisor mentions the same near miss to the Safety Capture agent in Teams an hour later,
 * and a contractor who saw it fills in the Power Pages form that evening. Three records, one
 * event, and a near-miss rate that is now wrong by a factor of three.
 *
 * The rule is deterministic: same site, overlapping time window, and the same hazard type or
 * a similar description. A match is a SUGGESTION to a person. Nothing here merges records:
 * two accounts of one event are two pieces of evidence, and deciding they are the same event
 * is a judgement that belongs to the safety team.
 */

export const DUPLICATE_DEFAULTS = Object.freeze({
  // How uncertain a reported time is assumed to be, either side, when the report does not say.
  timeUncertaintyMinutes: 60,
  // Word overlap (0..1) at which two descriptions count as similar.
  minSimilarity: 0.3,
});

const STOPWORDS = new Set(
  (
    'a an and are as at be been by came come did do for from got had has have he her his i ' +
    'in into is it its me my near no nobody not of on one or our out over she so some that ' +
    'the their them there they this to too up us was we were when where which who with you ' +
    'this morning today just about again very really'
  ).split(' '),
);

function stem(word) {
  return word
    .replace(/'s$/, '')
    .replace(/(ing|ed|es|s)$/, '')
    .replace(/(.)\1$/, '$1');
}

/** Content words of a description, lower case, lightly stemmed. */
export function contentWords(text) {
  const words = String(text ?? '')
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .match(/[a-z][a-z']+/g);
  return new Set((words ?? []).filter((w) => !STOPWORDS.has(w)).map(stem).filter((w) => w.length > 2));
}

/** Overlap of content words, from 0 (nothing shared) to 1 (identical vocabulary). */
export function descriptionSimilarity(a, b) {
  const x = contentWords(a);
  const y = contentWords(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  // Overlap coefficient rather than Jaccard: a two-line Teams message and a long app report
  // about the same thing should still score well.
  return shared / Math.min(x.size, y.size);
}

function interval(event, defaultMinutes) {
  const t = Date.parse(event.occurredOn);
  if (!Number.isFinite(t)) return null;
  const u = Number.isFinite(event.timeUncertaintyMinutes) ? event.timeUncertaintyMinutes : defaultMinutes;
  return [t - u * 60000, t + u * 60000];
}

function overlaps(a, b) {
  return a[0] <= b[1] && b[0] <= a[1];
}

function textOf(event) {
  return [event.title, event.description].filter(Boolean).join(' ');
}

/**
 * Find register entries that may be the same event as a new report.
 *
 * @param {{ id?: string, siteId: string, occurredOn: string, timeUncertaintyMinutes?: number,
 *           hazardTypes?: string[], title?: string, description?: string, channel?: string }} report
 * @param {Array<object>} register  Existing events, same shape plus `id` and optional `status`.
 * @param {{ timeUncertaintyMinutes?: number, minSimilarity?: number }} [options]
 * @returns {Array<{ eventId: string, score: number, reasons: string[], suggestedAction: 'suggest-merge' }>}
 */
export function findDuplicateCandidates(report, register, options = {}) {
  const { timeUncertaintyMinutes, minSimilarity } = { ...DUPLICATE_DEFAULTS, ...options };
  const mine = interval(report, timeUncertaintyMinutes);
  if (!report?.siteId || !mine) return [];

  const hazardTypes = new Set(report.hazardTypes ?? []);
  const suggestions = [];

  for (const other of register ?? []) {
    if (!other || other.id === report.id) continue;
    if (other.status === 'withdrawn' || other.duplicateOf) continue;
    if (other.siteId !== report.siteId) continue;

    const theirs = interval(other, timeUncertaintyMinutes);
    if (!theirs || !overlaps(mine, theirs)) continue;

    const sharedTypes = (other.hazardTypes ?? []).filter((t) => hazardTypes.has(t));
    const similarity = descriptionSimilarity(textOf(report), textOf(other));
    if (!sharedTypes.length && similarity < minSimilarity) continue;

    const minutesApart = Math.round(Math.abs(Date.parse(report.occurredOn) - Date.parse(other.occurredOn)) / 60000);
    const reasons = [`Same site (${report.siteId}).`, `Reported times overlap (${minutesApart} minutes apart).`];
    if (sharedTypes.length) reasons.push(`Same hazard type: ${sharedTypes.join(', ')}.`);
    if (similarity >= minSimilarity) reasons.push(`Similar description (${Math.round(similarity * 100)}% word overlap).`);
    if (report.channel && other.channel && report.channel !== other.channel) {
      reasons.push(`Reported through different entry points (${other.channel}, ${report.channel}).`);
    }

    const closeness = 1 - minutesApart / (2 * (timeUncertaintyMinutes || 1) + minutesApart);
    const score = Math.round((0.4 * (sharedTypes.length ? 1 : 0) + 0.4 * similarity + 0.2 * closeness) * 100) / 100;
    suggestions.push({ eventId: other.id, score, reasons, suggestedAction: 'suggest-merge' });
  }

  return suggestions.sort((a, b) => b.score - a.score || a.eventId.localeCompare(b.eventId));
}

export class MergeDecisionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'MergeDecisionError';
  }
}

/**
 * Record a person's decision on a duplicate suggestion.
 *
 * Only a person can decide. The result is a link between two records; neither record's
 * description, photo analysis or reporter is changed, so both accounts stay as evidence.
 *
 * @param {{ eventId: string, duplicateEventId: string, decision: 'duplicate'|'not-duplicate',
 *           decidedBy: { id: string, type: string }, decidedOn: string }} input
 */
export function recordMergeDecision({ eventId, duplicateEventId, decision, decidedBy, decidedOn }) {
  if (!decidedBy || decidedBy.type !== 'person' || !String(decidedBy.id ?? '').trim()) {
    throw new MergeDecisionError('Only a named person can decide that two reports are the same event.');
  }
  if (!['duplicate', 'not-duplicate'].includes(decision)) {
    throw new MergeDecisionError('Decision must be "duplicate" or "not-duplicate".');
  }
  if (!eventId || !duplicateEventId || eventId === duplicateEventId) {
    throw new MergeDecisionError('Two different event ids are required.');
  }
  if (!Number.isFinite(Date.parse(decidedOn))) {
    throw new MergeDecisionError('decidedOn must be a date and time.');
  }
  return {
    primaryEventId: eventId,
    relatedEventId: duplicateEventId,
    relationship: decision === 'duplicate' ? 'duplicate-of' : 'not-duplicate',
    decidedBy: decidedBy.id,
    decidedOn,
    recordsChanged: [],
    note: 'Both reports are kept with their own words and photo analysis. Counts use the primary event.',
  };
}

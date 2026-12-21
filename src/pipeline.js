/**
 * One report, end to end, in the order an app or flow runs it.
 *
 *   1. Emergency check on the reporter's words. Before anything else, before any model call,
 *      before the CAPTCHA check, on every entry point.
 *   2. Normalise the submission from whichever entry point it came through.
 *   3. Validate the Hazard Vision Analyst's reading and the Procedure Matcher's matches.
 *   4. Decide the branch with ordered rules.
 *   5. Build the record: the reporter's words and the model's reading in separate fields.
 *   6. Look for possible duplicates and suggest them to a person.
 *   7. For stop, escalate and permit-first, build the site manager's Teams card.
 *
 * The model outputs are inputs to this function. In a deployment they come from the Foundry
 * agents; in the tests and the demo they come from synthetic scenario files.
 */

import {
  detectEmergency,
  EMERGENCY_RESPONSE,
  validateHazardReading,
  validateControlMatches,
  decideWorkflowBranch,
} from './safetyGuards.js';
import { normaliseSubmission } from './intake.js';
import { findDuplicateCandidates } from './duplicates.js';
import { buildManagerAlert, shouldAlertManager } from './cards.js';

export const EVENT_URL_BASE = 'https://safety.contoso.com/events/';

function siteFor(submission, signedInUser) {
  return submission?.qrSiteId || submission?.siteId || signedInUser?.siteId || null;
}

function describeReading(reading) {
  if (!reading.ok) return 'The model reading could not be used.';
  const parts = reading.hazards.map((h) => `${h.description} (${h.type}, ${h.severity}, confidence ${h.confidence})`);
  const found = parts.length ? parts.join('; ') : 'No hazards identified. This is not a finding that the area is safe';
  const gaps = reading.unableToAssess.length ? ` Could not assess: ${reading.unableToAssess.join(', ')}.` : '';
  return `${found}. Image quality: ${reading.imageQuality}.${gaps}`;
}

function alertFor({ summary, site, extraCardFields }) {
  if (!site?.managerEmail) {
    return { status: 'blocked', reason: 'No site manager on record for this site.', to: [], card: null };
  }
  try {
    const { to, card } = buildManagerAlert({ summary: { ...summary, ...extraCardFields }, recipients: [site.managerEmail] });
    return { status: 'ready', reason: null, to, card };
  } catch (err) {
    // The report stands. The alert is held for a person to look at, never sent in a degraded form.
    return { status: 'blocked', reason: err.message, to: [], card: null };
  }
}

/**
 * @param {{
 *   channel: string, submission: object, signedInUser?: object,
 *   modelReading?: string|object, modelControls?: string|object,
 *   procedures: object[], register?: object[], sites?: object[],
 *   eventId: string, now: string, extraCardFields?: object
 * }} input
 */
export function processReport({
  channel,
  submission,
  signedInUser,
  modelReading,
  modelControls,
  procedures,
  register = [],
  sites = [],
  eventId,
  now,
  extraCardFields = {},
}) {
  const words = [submission?.title, submission?.description].filter(Boolean).join('. ');
  const emergency = detectEmergency(words);
  const siteId = siteFor(submission, signedInUser);
  const site = sites.find((s) => s.id === siteId);

  if (emergency.isEmergency) {
    const decision = decideWorkflowBranch({ emergency });
    // Metadata only. No details were collected from the reporter, and none are invented.
    const alert = alertFor({
      site,
      extraCardFields,
      summary: {
        eventId,
        siteName: site?.name ?? siteId ?? 'Unknown site',
        branch: 'stop',
        eventType: 'possible emergency',
        reportedVia: channel,
        occurredOn: now,
        eventUrl: `${EVENT_URL_BASE}${eventId}`,
      },
    });
    return {
      status: 'stopped',
      response: EMERGENCY_RESPONSE,
      modelCalled: false,
      record: null,
      decision,
      emergency,
      duplicateSuggestions: [],
      alert,
      issues: [],
    };
  }

  const intake = normaliseSubmission(submission, { channel, signedInUser });
  if (!intake.ok) {
    return { status: 'rejected', modelCalled: false, record: null, decision: null, alert: null, duplicateSuggestions: [], issues: intake.issues };
  }
  const report = intake.report;

  const reading = validateHazardReading(modelReading);
  const offered = (procedures ?? []).filter((p) => p.hazardTypes.some((t) => reading.hazards.some((h) => h.type === t)));
  const controls =
    reading.hazards.length && modelControls !== undefined
      ? validateControlMatches(modelControls, reading.hazards, offered)
      : undefined;
  const decision = decideWorkflowBranch({ emergency, reading, controls });

  const record = {
    id: eventId,
    channel,
    siteId: report.siteId,
    siteConfirmed: report.siteConfirmed,
    location: report.location,
    occurredOn: report.occurredOn || now,
    timeUncertaintyMinutes: report.timeUncertaintyMinutes,
    eventType: report.eventType,
    title: report.title,
    // The reporter's words, verbatim.
    description: report.description,
    descriptionForSharing: report.descriptionForSharing,
    titleForSharing: report.titleForSharing,
    containsPersonalData: report.containsPersonalData,
    reporter: report.reporter,
    restrictedContact: report.restrictedContact,
    photoCount: report.photoCount,
    // The model's reading, in its own field. Never merged with the description.
    modelReading: describeReading(reading),
    modelReadingSource: report.photoCount > 0 ? 'photo' : 'description',
    modelReadingOn: now,
    hazardTypes: [...new Set(reading.hazards.map((h) => h.type))],
    procedureIds: [...new Set((controls?.matches ?? []).map((m) => m.procedureId))],
    unmatchedHazards: controls ? controls.unmatchedHazards : reading.hazards.map((h) => h.description),
    requiresPersonPresent: reading.requiresPersonPresent,
    branch: decision.branch,
    reasons: decision.reasons,
    status: 'open',
    eventUrl: `${EVENT_URL_BASE}${eventId}`,
  };

  const duplicateSuggestions = findDuplicateCandidates(record, register);

  const alert = shouldAlertManager(decision.branch)
    ? alertFor({
        site,
        extraCardFields,
        summary: {
          eventId,
          siteName: site?.name ?? record.siteId,
          branch: decision.branch,
          eventType: ['injury', 'near miss', 'hazard', 'property damage'].includes(record.eventType) ? record.eventType : 'unknown',
          hazardTypes: record.hazardTypes,
          procedureIds: record.procedureIds,
          reportedVia: channel,
          occurredOn: record.occurredOn,
          title: record.titleForSharing,
          eventUrl: record.eventUrl,
        },
      })
    : null;

  return {
    status: 'recorded',
    modelCalled: true,
    record,
    reading,
    controls,
    decision,
    duplicateSuggestions,
    alert,
    issues: [...intake.issues, ...reading.issues, ...(controls?.issues ?? [])],
  };
}

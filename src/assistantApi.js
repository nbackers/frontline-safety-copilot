/**
 * Safety event register API, as seen by the Safety Assistant in Microsoft 365 Copilot.
 *
 * The declarative agent reaches the register through an API plugin, on behalf of the signed-in
 * user. Inside Copilot, Copilot writes the answer and the agent's instructions carry the rules.
 * This module is the coded part: what the API is allowed to return, and to whom.
 *
 *   - Trimmed to the viewer: supervisors and site managers see their own sites; safety
 *     advisors see every site. Events outside scope are not returned and not counted.
 *   - Minimised: no photos, no reporter identity, no contact details. The reporter's words are
 *     returned redacted.
 *   - Separated: the reporter's account and the model's reading of the photo are returned in
 *     different fields with different labels, so Copilot can attribute each one correctly.
 */

import { redactPersonalData } from './redaction.js';

export const VIEWER_ROLES = Object.freeze(['supervisor', 'site-manager', 'safety-advisor']);
export const MAX_EVENTS = 50;

/** Can this viewer see this event? */
export function canView(viewer, event) {
  if (!viewer || !VIEWER_ROLES.includes(viewer.role)) return false;
  if (viewer.role === 'safety-advisor') return true;
  return Array.isArray(viewer.siteIds) && viewer.siteIds.includes(event?.siteId);
}

/**
 * Shape one event for the assistant, or return null if the viewer may not see it.
 *
 * @param {object} event  A register event.
 * @param {{ role: string, siteIds?: string[] }} viewer
 * @param {{ procedures?: Array<{ id: string, title: string }>, sites?: Array<{ id: string, name: string }> }} [context]
 */
export function projectEventForAssistant(event, viewer, { procedures = [], sites = [] } = {}) {
  if (!canView(viewer, event)) return null;
  return {
    eventId: event.id,
    site: sites.find((s) => s.id === event.siteId)?.name ?? event.siteId,
    occurredOn: event.occurredOn,
    eventType: event.eventType ?? 'unknown',
    reportedVia: event.channel ?? 'unknown',
    branch: event.branch ?? 'not decided',
    status: event.status ?? 'open',
    hazardTypes: [...(event.hazardTypes ?? [])],
    procedures: (event.procedureIds ?? []).map((id) => ({
      id,
      title: procedures.find((p) => p.id === id)?.title ?? 'Unknown procedure',
    })),
    reporterAccount: {
      label: "The reporter's own words, redacted for sharing",
      text: redactPersonalData(event.description ?? '').text,
    },
    modelReading: event.modelReading
      ? {
          label:
            event.modelReadingSource === 'photo'
              ? "The model's reading of the photo. Not the reporter's words"
              : "The model's reading of the report. Not the reporter's words",
          text: redactPersonalData(event.modelReading).text,
        }
      : null,
    duplicateOf: event.duplicateOf ?? null,
    eventUrl: event.eventUrl,
  };
}

/**
 * List events for the assistant, trimmed to the viewer and filtered by site and time.
 *
 * @param {object[]} register
 * @param {{ role: string, siteIds?: string[] }} viewer
 * @param {{ siteId?: string, from?: string, to?: string, procedures?: object[], sites?: object[] }} [query]
 * @returns {{ events: object[], truncated: boolean }}
 */
export function listEventsForAssistant(register, viewer, { siteId, from, to, procedures, sites } = {}) {
  const start = from ? Date.parse(from) : -Infinity;
  const end = to ? Date.parse(to) : Infinity;
  const matching = (register ?? [])
    .filter((e) => !siteId || e.siteId === siteId)
    .filter((e) => {
      const t = Date.parse(e.occurredOn);
      return t >= start && t < end;
    })
    .map((e) => projectEventForAssistant(e, viewer, { procedures, sites }))
    .filter(Boolean)
    .sort((a, b) => Date.parse(a.occurredOn) - Date.parse(b.occurredOn));
  return { events: matching.slice(0, MAX_EVENTS), truncated: matching.length > MAX_EVENTS };
}

/**
 * Runs one synthetic end-to-end scenario from examples/e2e/ through the same functions an app,
 * flow or agent tool would call. Used by the tests and by scripts/build-demo-data.mjs, so the
 * demo shows exactly what the guards produced.
 */

import { processReport } from './pipeline.js';
import { buildWeeklyDigest } from './digest.js';

/**
 * @param {object} scenario  A parsed examples/e2e/*.json file.
 * @param {{ procedures: object[], register: object[], sites: object[] }} context
 */
export function runE2EScenario(scenario, { procedures, register, sites }) {
  if (scenario.kind === 'digest') {
    try {
      const digest = buildWeeklyDigest({
        events: register,
        sites,
        weekStarting: scenario.weekStarting,
        recipients: scenario.recipients,
        modelNarrative: scenario.modelNarrative,
        procedureIds: procedures.map((p) => p.id),
      });
      return { kind: 'digest', blocked: false, digest, error: null };
    } catch (err) {
      return { kind: 'digest', blocked: true, digest: null, error: { name: err.name, message: err.message, blocked: err.blocked ?? [] } };
    }
  }

  return {
    kind: 'report',
    ...processReport({
      channel: scenario.channel,
      submission: scenario.submission,
      signedInUser: scenario.signedInUser,
      modelReading: scenario.modelReading,
      modelControls: scenario.modelControls ?? undefined,
      procedures,
      register,
      sites,
      eventId: scenario.eventId,
      now: scenario.now,
      extraCardFields: scenario.extraCardFields,
    }),
  };
}

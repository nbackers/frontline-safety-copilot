import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { validateControlMatches, containsSafetyAssertion, decideWorkflowBranch } from '../src/safetyGuards.js';

const { procedures } = JSON.parse(readFileSync(new URL('../examples/procedures.json', import.meta.url), 'utf8'));
const hazards = [{ description: 'Exposed terminals on the motor', type: 'electrical', relevanceToTask: 'x', confidence: 0.8, severity: 'low' }];

test('the model cannot talk away an isolation the procedure requires', () => {
  const r = validateControlMatches(
    { matches: [{ hazard: hazards[0].description, procedureId: 'SWP-ELEC-01', controlsBeforeStarting: [], requiresPermit: false, requiresIsolation: false, requiresSecondPerson: false }], unmatchedHazards: [] },
    hazards,
    procedures,
  );
  assert.equal(r.matches[0].requiresIsolation, true);
  assert.match(r.issues.join(' '), /Kept the isolation requirement from SWP-ELEC-01/);
  assert.equal(decideWorkflowBranch({ reading: { ok: true, hazards, droppedHazards: 0 }, controls: r }).branch, 'permit-first');
});

test('the model can add a requirement the procedure does not have', () => {
  const r = validateControlMatches(
    { matches: [{ hazard: hazards[0].description, procedureId: 'SWP-ELEC-01', controlsBeforeStarting: [], requiresPermit: true, requiresIsolation: true, requiresSecondPerson: true }], unmatchedHazards: [] },
    hazards,
    procedures,
  );
  assert.equal(r.matches[0].requiresSecondPerson, true);
  assert.equal(r.issues.filter((i) => /Kept the/.test(i)).length, 0);
});

test('plural all-clears are caught as well as singular ones', () => {
  for (const s of ['All sites are safe.', 'the areas look fine', 'Jobs appear to be clear']) assert.equal(containsSafetyAssertion(s), true, s);
  for (const s of ['Sites reported three events', 'is the area safe?', 'not safe to start']) assert.equal(containsSafetyAssertion(s), false, s);
});

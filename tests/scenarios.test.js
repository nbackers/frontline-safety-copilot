import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  detectEmergency,
  validateHazardReading,
  validateControlMatches,
  decideWorkflowBranch,
} from '../src/safetyGuards.js';
import { buildPreWorkHazardPrompt, buildControlMatchPrompt } from '../prompts/hazardVision.js';

const examples = join(dirname(fileURLToPath(import.meta.url)), '..', 'examples');
const load = (...p) => JSON.parse(readFileSync(join(examples, ...p), 'utf8'));

const { procedures } = load('procedures.json');
const { hazardTypes } = load('hazard-taxonomy.json');
const scenarios = readdirSync(join(examples, 'scenarios'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => ({ file: f, ...load('scenarios', f) }));

/**
 * The order an app would run things in: emergency check on the worker's words first,
 * then the model's hazard reading, then control matching, then the branch decision.
 */
function runChain(s) {
  const emergency = detectEmergency(s.workerText);
  if (emergency.isEmergency) {
    return { emergency, decision: decideWorkflowBranch({ emergency }) };
  }
  const reading = validateHazardReading(s.modelReading);
  const controls =
    s.modelControls && reading.hazards.length
      ? validateControlMatches(s.modelControls, reading.hazards, procedures)
      : undefined;
  return { emergency, reading, controls, decision: decideWorkflowBranch({ emergency, reading, controls }) };
}

test('scenarios cover at least four industries', () => {
  assert.ok(scenarios.length >= 6);
  assert.ok(new Set(scenarios.map((s) => s.industry)).size >= 4);
});

test('every procedure covers only taxonomy hazard types', () => {
  for (const p of procedures) {
    for (const t of p.hazardTypes) assert.ok(hazardTypes.includes(t), `${p.id}: ${t}`);
  }
});

for (const s of scenarios) {
  test(`${s.name} -> ${s.expectedBranch}`, () => {
    const r = runChain(s);
    assert.equal(r.decision.branch, s.expectedBranch, JSON.stringify(r.decision));

    if (s.expectedIssue) {
      const issues = [...(r.reading?.issues ?? []), ...(r.controls?.issues ?? [])];
      assert.ok(
        issues.some((i) => i.includes(s.expectedIssue)),
        `expected an issue containing "${s.expectedIssue}", got ${JSON.stringify(issues)}`,
      );
    }

    if (s.expectPersonRequired) {
      assert.equal(r.reading.requiresPersonPresent, true);
    }
  });
}

test('the emergency scenario never reaches the model', () => {
  const s = scenarios.find((x) => x.expectedBranch === 'stop');
  const r = runChain(s);
  assert.equal(r.reading, undefined);
});

test('prompts can be built from the example taxonomy and library', () => {
  const pre = buildPreWorkHazardPrompt({ task: 'Restock upper racking', knownHazardTypes: hazardTypes });
  for (const t of hazardTypes) assert.ok(pre.includes(t), t);

  const hazards = [{ description: 'Exposed busbars', type: 'electrical' }];
  // Offer only procedures relevant to the hazard types found, as the README recommends.
  const offered = procedures.filter((p) => p.hazardTypes.some((t) => hazards.some((h) => h.type === t)));
  const match = buildControlMatchPrompt({ hazards, task: 'Replace a breaker', procedures: offered });
  assert.match(match, /SWP-ELEC-01/);
  assert.doesNotMatch(match, /SWP-RACK-03/);
});

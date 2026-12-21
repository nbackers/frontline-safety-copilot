import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  findDuplicateCandidates,
  descriptionSimilarity,
  recordMergeDecision,
  MergeDecisionError,
} from '../src/duplicates.js';

const existing = {
  id: 'EVT-1',
  siteId: 'SITE-EAS',
  occurredOn: '2026-12-14T07:40:00+11:00',
  timeUncertaintyMinutes: 15,
  hazardTypes: ['mobile plant'],
  channel: 'mobile-app',
  title: 'Forklift nearly hit picker at bay 6',
  description: 'forklift came round the corner at bay 6 way too fast and nearly got me',
};

const report = {
  id: 'EVT-2',
  siteId: 'SITE-EAS',
  occurredOn: '2026-12-14T08:00:00+11:00',
  timeUncertaintyMinutes: 60,
  hazardTypes: ['mobile plant'],
  channel: 'teams',
  title: 'Near miss at bay 6',
  description: 'One of my pickers nearly got hit by a forklift at the bay 6 corner',
};

test('same site, overlapping time and same hazard type is suggested, never merged', () => {
  const [s] = findDuplicateCandidates(report, [existing]);
  assert.equal(s.eventId, 'EVT-1');
  assert.equal(s.suggestedAction, 'suggest-merge');
  assert.ok(s.reasons.some((r) => /different entry points \(mobile-app, teams\)/.test(r)));
  // The register entry is untouched.
  assert.equal(existing.duplicateOf, undefined);
});

test('a different site is never a duplicate, however similar', () => {
  assert.deepEqual(findDuplicateCandidates({ ...report, siteId: 'SITE-HAR' }, [existing]), []);
});

test('times that do not overlap are not duplicates', () => {
  assert.deepEqual(findDuplicateCandidates({ ...report, occurredOn: '2026-12-14T15:00:00+11:00' }, [existing]), []);
});

test('a similar description counts even when the hazard type differs', () => {
  const s = findDuplicateCandidates({ ...report, hazardTypes: ['vehicle'] }, [existing]);
  assert.equal(s.length, 1);
  assert.ok(s[0].reasons.some((r) => /Similar description/.test(r)));
});

test('same site and time but a different hazard and description is not a duplicate', () => {
  const spill = { ...report, hazardTypes: ['slip or trip'], title: 'Oil on the floor', description: 'oil leak under the charger' };
  assert.deepEqual(findDuplicateCandidates(spill, [existing]), []);
});

test('withdrawn events, linked duplicates and the report itself are skipped', () => {
  const register = [
    { ...existing, status: 'withdrawn' },
    { ...existing, id: 'EVT-3', duplicateOf: 'EVT-1' },
    { ...report },
  ];
  assert.deepEqual(findDuplicateCandidates(report, register), []);
});

test('a report with no site or no time produces no suggestions', () => {
  assert.deepEqual(findDuplicateCandidates({ ...report, siteId: '' }, [existing]), []);
  assert.deepEqual(findDuplicateCandidates({ ...report, occurredOn: 'about 8' }, [existing]), []);
});

test('description similarity ignores filler words and simple word endings', () => {
  assert.ok(descriptionSimilarity('forklift nearly hit the picker', 'Pickers nearly hit by forklifts') > 0.7);
  assert.equal(descriptionSimilarity('spill in aisle 4', 'loose handrail on the ramp'), 0);
  assert.equal(descriptionSimilarity('', 'anything'), 0);
});

test('only a named person can record a merge decision, and no record is changed', () => {
  const base = { eventId: 'EVT-1', duplicateEventId: 'EVT-2', decision: 'duplicate', decidedOn: '2026-12-14T10:00:00+11:00' };
  assert.throws(() => recordMergeDecision({ ...base, decidedBy: { id: 'safety-capture-agent', type: 'agent' } }), MergeDecisionError);
  assert.throws(() => recordMergeDecision({ ...base, decidedBy: { id: '', type: 'person' } }), MergeDecisionError);
  assert.throws(() => recordMergeDecision({ ...base, decidedBy: undefined }), MergeDecisionError);

  const link = recordMergeDecision({ ...base, decidedBy: { id: 'EMP-0007', type: 'person' } });
  assert.equal(link.relationship, 'duplicate-of');
  assert.deepEqual(link.recordsChanged, []);
});

test('a merge decision needs two different events and a valid decision', () => {
  const by = { id: 'EMP-0007', type: 'person' };
  assert.throws(() => recordMergeDecision({ eventId: 'EVT-1', duplicateEventId: 'EVT-1', decision: 'duplicate', decidedBy: by, decidedOn: '2026-12-14T10:00:00Z' }));
  assert.throws(() => recordMergeDecision({ eventId: 'EVT-1', duplicateEventId: 'EVT-2', decision: 'merge-all', decidedBy: by, decidedOn: '2026-12-14T10:00:00Z' }));
  assert.equal(
    recordMergeDecision({ eventId: 'EVT-1', duplicateEventId: 'EVT-2', decision: 'not-duplicate', decidedBy: by, decidedOn: '2026-12-14T10:00:00Z' }).relationship,
    'not-duplicate',
  );
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { buildWeeklyDigest, checkDigestNarrative } from '../src/digest.js';
import { OutboundBlockedError } from '../src/outbound.js';

const load = (p) => JSON.parse(readFileSync(new URL(`../examples/${p}`, import.meta.url), 'utf8'));
const register = load('register.json').events;
const { sites } = load('sites.json');
const weekStarting = '2026-12-07T00:00:00+11:00';

test('digest counts the week from the register, not from a model', () => {
  const d = buildWeeklyDigest({ events: register, sites, weekStarting, recipients: ['safety.team@contoso.com'] });
  assert.equal(d.totals.events, 6);
  assert.equal(d.totals.needsPerson, 2);
  assert.equal(d.narrativeIncluded, false);
  assert.match(d.subject, /week starting Mon 7 Dec 2026/);
  assert.match(d.text, /Harbour Street store: 2/);
});

test('digest carries no free text, photos or reporter details', () => {
  const d = buildWeeklyDigest({ events: register, sites, weekStarting, recipients: ['safety.team@contoso.com'] });
  for (const e of register) {
    if (e.description) assert.ok(!d.text.includes(e.description), e.id);
  }
  assert.doesNotMatch(d.text, /https?:|@/);
});

test('an external recipient blocks the digest before it is composed', () => {
  assert.throws(
    () => buildWeeklyDigest({ events: register, sites, weekStarting, recipients: ['safety.team@contoso.com', 'consultant@fabrikam.com'] }),
    OutboundBlockedError,
  );
});

test('a clean narrative is included above the counted tables', () => {
  const d = buildWeeklyDigest({
    events: register, sites, weekStarting, recipients: ['safety.team@contoso.com'], procedureIds: ['SWP-VEH-05'],
    modelNarrative: 'Two events needed a person this week, including EVT-2026-0399 at Northgate (SWP-VEH-05 did not cover it).',
  });
  assert.equal(d.narrativeIncluded, true);
  assert.ok(d.text.startsWith('Two events needed a person'));
});

test('narrative checks catch personal data, all-clears, links and invented ids', () => {
  const known = { eventIds: ['EVT-2026-0399'], procedureIds: ['SWP-VEH-05'] };
  assert.match(checkDigestNarrative('Ring 0491 570 157.', known).issues.join(), /personal data/);
  assert.match(checkDigestNarrative('All sites are safe this week.', known).issues.join(), /safe/);
  assert.match(checkDigestNarrative('Photo: https://contoso.sharepoint.com/p.jpg', known).issues.join(), /link/);
  assert.match(checkDigestNarrative('See EVT-2026-0999.', known).issues.join(), /EVT-2026-0999/);
  assert.match(checkDigestNarrative('Use SWP-FAKE-99.', known).issues.join(), /SWP-FAKE-99/);
  assert.match(checkDigestNarrative('x'.repeat(1300), known).issues.join(), /longer/);
  assert.equal(checkDigestNarrative('', known).ok, false);
});

test('linked duplicates are not counted twice and pending suggestions are shown', () => {
  const events = [...register, { ...register[0], id: 'EVT-2026-0400', duplicateOf: register[0].id }];
  const d = buildWeeklyDigest({
    events, sites, weekStarting, recipients: ['safety.team@contoso.com'],
    duplicateSuggestions: [{ eventId: 'EVT-2026-0405', status: 'pending' }, { eventId: 'EVT-2026-0404', status: 'decided' }],
  });
  assert.equal(d.totals.events, 6);
  assert.equal(d.totals.linkedDuplicates, 1);
  assert.equal(d.totals.pendingDuplicates, 1);
});

test('an empty week says reporting may be broken, not that nothing happened', () => {
  const d = buildWeeklyDigest({ events: register, sites, weekStarting: '2026-11-02T00:00:00+11:00', recipients: ['safety.team@contoso.com'] });
  assert.match(d.text, /does not mean nothing happened/);
});

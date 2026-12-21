import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

import { runE2EScenario } from '../src/scenarioRunner.js';
import { processReport } from '../src/pipeline.js';

const examples = new URL('../examples/', import.meta.url);
const load = (p) => JSON.parse(readFileSync(new URL(p, examples), 'utf8'));
const { procedures } = load('procedures.json');
const { sites } = load('sites.json');
const registerFile = load('register.json');
const register = registerFile.events;
const registerBefore = JSON.stringify(registerFile);

const dir = new URL('e2e/', examples);
const scenarios = readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => ({ file: f, ...load(`e2e/${f}`) }));

test('there are end-to-end scenarios for every new entry point and outbound guard', () => {
  assert.ok(scenarios.length >= 7);
  const channels = new Set(scenarios.filter((s) => s.kind === 'report').map((s) => s.channel));
  for (const c of ['mobile-app', 'kiosk', 'power-pages', 'teams']) assert.ok(channels.has(c), c);
  assert.ok(scenarios.some((s) => s.kind === 'digest'));
});

for (const s of scenarios) {
  test(`e2e: ${s.name}`, () => {
    const r = runE2EScenario(s, { procedures, register, sites });
    const x = s.expected;

    if (s.kind === 'digest') {
      assert.equal(r.blocked, x.blocked);
      if (x.blocked) {
        assert.equal(r.error.name, 'OutboundBlockedError');
        assert.ok(r.error.blocked.some((b) => b.recipient === x.blockedRecipient));
        return;
      }
      assert.equal(r.digest.narrativeIncluded, x.narrativeIncluded);
      for (const needle of x.issuesInclude ?? []) assert.match(r.digest.issues.join(' | '), new RegExp(needle), needle);
      for (const needle of x.textExcludes ?? []) assert.ok(!r.digest.text.includes(needle), needle);
      if (x.events !== undefined) assert.equal(r.digest.totals.events, x.events);
      return;
    }

    assert.equal(r.status, x.status);
    assert.equal(r.decision.branch, x.branch);
    if ('modelCalled' in x) assert.equal(r.modelCalled, x.modelCalled);
    if ('record' in x) assert.equal(r.record, x.record);

    if (x.descriptionVerbatim) assert.equal(r.record.description, s.submission.description);
    if (x.droppedFields) {
      assert.match(r.issues.join(' '), new RegExp(x.droppedFields.join(', ')));
      for (const f of x.droppedFields) assert.ok(!(f in r.record), f);
    }
    if (x.restrictedContact) assert.equal(r.record.restrictedContact.value, s.submission.contact);
    if (x.reporterType) assert.equal(r.record.reporter.type, x.reporterType);

    if (x.duplicateCandidate) {
      assert.equal(r.duplicateSuggestions[0]?.eventId, x.duplicateCandidate);
      assert.equal(r.duplicateSuggestions[0].suggestedAction, 'suggest-merge');
      assert.ok(r.duplicateSuggestions[0].reasons.some((t) => t.includes(x.duplicateReasonIncludes)));
    }

    if (x.alertStatus === null) {
      assert.equal(r.alert, null);
    } else if (x.alertStatus) {
      assert.equal(r.alert.status, x.alertStatus);
      if (x.alertTo) assert.deepEqual(r.alert.to, x.alertTo);
      if (x.alertReasonIncludes) assert.ok(r.alert.reason.includes(x.alertReasonIncludes), r.alert.reason);
      const cardText = JSON.stringify(r.alert.card ?? {});
      for (const needle of x.cardExcludes ?? []) assert.ok(!cardText.includes(needle), needle);
    }
  });
}

test('no scenario changes the register: duplicates are suggested, not merged', () => {
  for (const s of scenarios) runE2EScenario(s, { procedures, register, sites });
  assert.equal(JSON.stringify(registerFile), registerBefore);
  assert.ok(register.every((e) => !e.duplicateOf));
});

test('the emergency check runs before the CAPTCHA and before the model on every entry point', () => {
  for (const channel of ['mobile-app', 'kiosk', 'power-pages', 'teams', 'm365-copilot']) {
    let modelRead = false;
    const reading = { get hazards() { modelRead = true; return []; } };
    const r = processReport({
      channel,
      submission: { qrSiteId: 'SITE-EAS', description: "he's not breathing, help" },
      signedInUser: undefined,
      modelReading: reading,
      procedures,
      sites,
      eventId: 'EMG-2026-0100',
      now: '2026-12-16T09:00:00+11:00',
    });
    assert.equal(r.status, 'stopped', channel);
    assert.equal(r.modelCalled, false);
    assert.equal(modelRead, false);
    assert.match(r.response, /emergency number/);
    assert.equal(r.record, null);
  }
});

test('the record keeps the reporter words and the model reading apart', () => {
  const s = scenarios.find((x) => x.channel === 'kiosk');
  const r = runE2EScenario(s, { procedures, register, sites });
  assert.equal(r.record.description, s.submission.description);
  assert.equal(r.record.modelReadingSource, 'photo');
  assert.ok(!r.record.modelReading.includes(s.submission.description));
  assert.ok(!r.record.description.includes(s.modelReading.hazards[0].description));
});

test('a rejected submission creates no record and calls no model', () => {
  const r = processReport({
    channel: 'power-pages', submission: { qrSiteId: 'SITE-HAR', description: 'loose rail' },
    procedures, sites, eventId: 'EVT-2026-0500', now: '2026-12-16T09:00:00+11:00',
  });
  assert.equal(r.status, 'rejected');
  assert.equal(r.record, null);
  assert.equal(r.modelCalled, false);
});

test('a site with no manager on record holds the alert instead of sending it anywhere', () => {
  const r = processReport({
    channel: 'kiosk',
    submission: { qrSiteId: 'SITE-UNKNOWN', description: 'smell of gas near the boiler room' },
    modelReading: { hazards: [{ description: 'Possible gas leak', type: 'hazardous substance', relevanceToTask: 'x', confidence: 0.5, severity: 'high' }], imageQuality: 'poor' },
    modelControls: { matches: [], unmatchedHazards: ['Possible gas leak'] },
    procedures, sites, eventId: 'EVT-2026-0501', now: '2026-12-16T09:00:00+11:00',
  });
  assert.equal(r.status, 'recorded');
  assert.equal(r.alert.status, 'blocked');
  assert.match(r.alert.reason, /No site manager/);
});

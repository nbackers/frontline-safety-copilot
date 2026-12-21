import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { listEventsForAssistant, projectEventForAssistant, canView, MAX_EVENTS } from '../src/assistantApi.js';

const load = (p) => JSON.parse(readFileSync(new URL(`../examples/${p}`, import.meta.url), 'utf8'));
const register = load('register.json').events;
const { sites } = load('sites.json');
const { procedures } = load('procedures.json');

const eastsideSupervisor = { role: 'supervisor', siteIds: ['SITE-EAS'] };
const advisor = { role: 'safety-advisor' };

test('"what happened at Eastside this week" returns Eastside events with procedure titles', () => {
  const r = listEventsForAssistant(register, eastsideSupervisor, {
    siteId: 'SITE-EAS', from: '2026-12-14T00:00:00+11:00', to: '2026-12-17T00:00:00+11:00', procedures, sites,
  });
  assert.deepEqual(r.events.map((e) => e.eventId), ['EVT-2026-0412', 'EVT-2026-0413']);
  assert.equal(r.events[0].site, 'Eastside depot');
  assert.ok(r.events.flatMap((e) => e.procedures).every((p) => p.title !== 'Unknown procedure'));
});

test('a supervisor sees only their own sites, and other sites are not counted', () => {
  const r = listEventsForAssistant(register, eastsideSupervisor, { procedures, sites });
  assert.ok(r.events.every((e) => e.site === 'Eastside depot'));
  assert.equal(listEventsForAssistant(register, eastsideSupervisor, { siteId: 'SITE-HAR' }).events.length, 0);
  assert.equal(listEventsForAssistant(register, advisor).events.length, register.length);
});

test('unknown roles and missing viewers see nothing', () => {
  assert.equal(canView({ role: 'contractor' }, register[0]), false);
  assert.equal(canView(null, register[0]), false);
  assert.equal(listEventsForAssistant(register, { role: 'admin' }).events.length, 0);
});

test('no photos, reporter identity or contact details are returned', () => {
  const text = JSON.stringify(listEventsForAssistant(register, advisor, { procedures, sites }));
  assert.doesNotMatch(text, /photoUrl|"reporter"|restrictedContact|EMP-\d{4}/);
  assert.doesNotMatch(text, /0491/);
});

test('reporter words and model reading are separate fields with different labels', () => {
  const e = projectEventForAssistant(register.find((x) => x.id === 'EVT-2026-0412'), advisor, { procedures, sites });
  assert.match(e.reporterAccount.label, /reporter's own words/);
  assert.match(e.modelReading.label, /Not the reporter's words/);
  assert.notEqual(e.reporterAccount.text, e.modelReading.text);
});

test('the reporter account is redacted on the way out', () => {
  const e = projectEventForAssistant({ id: 'EVT-X', siteId: 'SITE-EAS', occurredOn: '2026-12-14T07:00:00+11:00', description: 'call me 0491 570 156' }, advisor);
  assert.equal(e.reporterAccount.text, 'call me [phone removed]');
  assert.equal(e.modelReading, null);
});

test('results are capped and say when they were truncated', () => {
  const many = Array.from({ length: MAX_EVENTS + 5 }, (_, i) => ({ ...register[0], id: `EVT-2026-${String(i).padStart(4, '0')}` }));
  const r = listEventsForAssistant(many, advisor);
  assert.equal(r.events.length, MAX_EVENTS);
  assert.equal(r.truncated, true);
});

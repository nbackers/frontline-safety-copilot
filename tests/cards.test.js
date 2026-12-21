import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildManagerAlertCard,
  buildManagerAlert,
  sanitiseCardText,
  cleanTitle,
  formatWhen,
  shouldAlertManager,
  CardSafetyError,
  MANAGER_CARD_FIELDS,
} from '../src/cards.js';
import { OutboundBlockedError } from '../src/outbound.js';

const summary = {
  eventId: 'EVT-2026-0413',
  siteName: 'Eastside depot',
  branch: 'permit-first',
  eventType: 'hazard',
  hazardTypes: ['falling object'],
  procedureIds: ['SWP-RACK-03'],
  reportedVia: 'kiosk',
  occurredOn: '2026-12-14T15:25:00+11:00',
  title: 'Bent upright on racking aisle 7',
  eventUrl: 'https://safety.contoso.com/events/EVT-2026-0413',
};

const allText = (card) => JSON.stringify(card);

test('alert card is Adaptive Card 1.5 with metadata, Acknowledge and Open event', () => {
  const card = buildManagerAlertCard(summary);
  assert.equal(card.type, 'AdaptiveCard');
  assert.equal(card.version, '1.5');
  const facts = card.body.find((b) => b.type === 'FactSet').facts;
  assert.deepEqual(facts.map((f) => f.title), ['Site', 'Event', 'Type', 'Hazard types', 'Procedures', 'Reported via', 'When']);
  assert.equal(facts.find((f) => f.title === 'When').value, 'Mon 14 Dec 2026, 15:25');
  assert.deepEqual(card.actions.map((a) => a.type), ['Action.Execute', 'Action.OpenUrl']);
  assert.equal(card.actions[0].data.eventId, 'EVT-2026-0413');
});

test('a photo field is refused with a message that says why', () => {
  for (const key of ['photoUrl', 'imageBase64', 'attachments', 'thumbnail']) {
    assert.throws(() => buildManagerAlertCard({ ...summary, [key]: 'x' }), (err) => err instanceof CardSafetyError && /Photos stay in the event record/.test(err.message), key);
  }
});

test('reporter identity, contact, description and model reading are refused', () => {
  for (const key of ['reporterName', 'reporterEmail', 'contact', 'description', 'modelReading', 'restrictedContact']) {
    assert.throws(() => buildManagerAlertCard({ ...summary, [key]: 'x' }), /not allowed on the manager alert card/, key);
  }
});

test('the allowed field list is the documented metadata set', () => {
  assert.deepEqual([...MANAGER_CARD_FIELDS].sort(), ['branch', 'eventId', 'eventType', 'eventUrl', 'hazardTypes', 'occurredOn', 'procedureIds', 'reportedVia', 'siteName', 'title']);
});

test('only stop, escalate and permit-first alert the manager', () => {
  assert.equal(shouldAlertManager('confirm-controls'), false);
  assert.equal(shouldAlertManager('proceed-standard'), false);
  assert.throws(() => buildManagerAlertCard({ ...summary, branch: 'confirm-controls' }), /does not alert/);
  for (const b of ['stop', 'escalate', 'permit-first']) assert.equal(shouldAlertManager(b), true);
});

test('missing ids, unknown values and non-https links are refused', () => {
  assert.throws(() => buildManagerAlertCard({ ...summary, eventId: '' }), /eventId/);
  assert.throws(() => buildManagerAlertCard({ ...summary, eventUrl: 'http://safety.contoso.com/e/1' }), /https/);
  assert.throws(() => buildManagerAlertCard({ ...summary, eventUrl: 'javascript:alert(1)' }), /https/);
  assert.throws(() => buildManagerAlertCard({ ...summary, eventType: 'catastrophe' }), /eventType/);
  assert.throws(() => buildManagerAlertCard({ ...summary, reportedVia: 'fax' }), /reportedVia/);
  assert.throws(() => buildManagerAlertCard({ ...summary, hazardTypes: 'falling object' }), /list/);
});

test('the title is cleaned of phone numbers, links and all-clears', () => {
  assert.doesNotMatch(allText(buildManagerAlertCard({ ...summary, title: 'Loose rail, ring 0491 570 156' })), /0491|570/);
  assert.doesNotMatch(allText(buildManagerAlertCard({ ...summary, title: 'see https://example.com/p.jpg' })), /example\.com/);
  assert.equal(cleanTitle('Fixed now, area is safe'), 'Title withheld: it described the area as safe');
});

test('card text cannot inject markdown, templating or hidden characters', () => {
  const s = sanitiseCardText('[click](https://x.test) ${secret} **bold**\u200B\nnext');
  assert.doesNotMatch(s, /\$\{/);
  assert.match(s, /\\\[click\\\]/);
  assert.doesNotMatch(s, /[\u200B\n]/);
  assert.ok(sanitiseCardText('x'.repeat(500)).length <= 120);
});

test('formatWhen uses the time as written, not the host timezone', () => {
  assert.equal(formatWhen('2026-12-16T23:30:00+11:00'), 'Wed 16 Dec 2026, 23:30');
  assert.equal(formatWhen('yesterday'), 'Not stated');
});

test('buildManagerAlert checks the recipient before building the card', () => {
  const ok = buildManagerAlert({ summary, recipients: ['eastside.manager@contoso.com'] });
  assert.deepEqual(ok.to, ['eastside.manager@contoso.com']);
  assert.throws(() => buildManagerAlert({ summary, recipients: ['manager@fabrikam.com'] }), OutboundBlockedError);
});

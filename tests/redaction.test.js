import { test } from 'node:test';
import assert from 'node:assert/strict';

import { redactPersonalData, containsPersonalData } from '../src/redaction.js';

test('phone numbers in common formats are redacted', () => {
  for (const text of ['ring me on 0491 570 156', 'call +61 491 570 156', 'office (02) 5550 1234', 'mob 0491-570-156', 'ring 0491570156.']) {
    const r = redactPersonalData(text);
    assert.equal(r.found.phone, 1, text);
    assert.doesNotMatch(r.text, /\d{3}/, text);
  }
});

test('email addresses and card-like numbers are redacted', () => {
  const r = redactPersonalData('email picker.eastside@contoso.com, card 4111 1111 1111 1111');
  assert.equal(r.found.email, 1);
  assert.equal(r.found.number, 1);
  assert.doesNotMatch(r.text, /@|4111/);
});

test('event ids, procedure ids, times, dates and measurements are left alone', () => {
  const text = 'EVT-2026-0412 at 07:40 on 2026-12-14T08:05, 16/12/2026, SWP-ELEC-01, level 4 aisle 7, 2 m drop, asset FL-0042';
  const r = redactPersonalData(text);
  assert.equal(r.redacted, false);
  assert.equal(r.text, text);
});

test('the rest of the sentence survives redaction', () => {
  const r = redactPersonalData("I'm the Fabrikam electrician, ring me on 0491 570 156 if you need more");
  assert.equal(r.text, "I'm the Fabrikam electrician, ring me on [phone removed] if you need more");
});

test('containsPersonalData is a yes or no on the same rules', () => {
  assert.equal(containsPersonalData('spill in aisle 4'), false);
  assert.equal(containsPersonalData('call 0491 570 157'), true);
  assert.equal(containsPersonalData(undefined), false);
});

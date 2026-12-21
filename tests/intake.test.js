import { test } from 'node:test';
import assert from 'node:assert/strict';

import { normaliseSubmission, checkRateLimit, CONTACT_RETENTION_DAYS } from '../src/intake.js';

const user = { id: 'EMP-1187', siteId: 'SITE-EAS' };

test('capture app defaults the site from sign-in and asks only for confirmation', () => {
  const r = normaliseSubmission({ description: 'pallet leaning in aisle 3' }, { channel: 'mobile-app', signedInUser: user });
  assert.equal(r.ok, true);
  assert.equal(r.report.siteId, 'SITE-EAS');
  assert.equal(r.report.siteConfirmed, false);
  assert.deepEqual(r.report.reporter, { type: 'employee', id: 'EMP-1187' });
});

test('signed-in entry points refuse a submission without a user', () => {
  for (const channel of ['mobile-app', 'teams', 'm365-copilot']) {
    assert.equal(normaliseSubmission({ siteId: 'SITE-EAS', description: 'x' }, { channel }).ok, false, channel);
  }
});

test('kiosk takes the site from the QR code and records no identity', () => {
  const r = normaliseSubmission({ qrSiteId: 'SITE-NTH', description: 'oil under the charger' }, { channel: 'kiosk' });
  assert.equal(r.report.siteId, 'SITE-NTH');
  assert.equal(r.report.siteConfirmed, true);
  assert.deepEqual(r.report.reporter, { type: 'kiosk', id: null });
});

test('portal refuses a submission without a verified CAPTCHA', () => {
  const r = normaliseSubmission({ qrSiteId: 'SITE-HAR', description: 'loose rail' }, { channel: 'power-pages' });
  assert.equal(r.ok, false);
  assert.match(r.issues.join(' '), /CAPTCHA/);
});

test('portal drops fields it does not collect, by name only', () => {
  const r = normaliseSubmission(
    { qrSiteId: 'SITE-HAR', captchaVerified: true, description: 'loose rail', dateOfBirth: '1990-01-01', homeAddress: '1 Example Street' },
    { channel: 'power-pages' },
  );
  assert.deepEqual(r.droppedFields, ['dateOfBirth', 'homeAddress']);
  assert.doesNotMatch(JSON.stringify(r), /1990-01-01|Example Street/);
});

test('portal contact is kept apart, only with a preference, with a retention period', () => {
  const base = { qrSiteId: 'SITE-HAR', captchaVerified: true, description: 'loose rail', reporterType: 'contractor', organisation: 'Fabrikam' };
  const withPref = normaliseSubmission({ ...base, contactPreference: 'phone', contact: '0491 570 156' }, { channel: 'power-pages' });
  assert.deepEqual(withPref.report.restrictedContact, { method: 'phone', value: '0491 570 156', retainDays: CONTACT_RETENTION_DAYS });
  assert.equal(withPref.report.reporter.type, 'contractor');
  assert.equal(withPref.report.reporter.organisation, 'Fabrikam');

  const noPref = normaliseSubmission({ ...base, contact: '0491 570 156' }, { channel: 'power-pages' });
  assert.equal(noPref.report.restrictedContact, null);
  assert.match(noPref.issues.join(' '), /not stored/);
});

test('an unknown portal reporter type falls back to member of the public', () => {
  const r = normaliseSubmission({ qrSiteId: 'SITE-HAR', captchaVerified: true, description: 'x', reporterType: 'administrator' }, { channel: 'power-pages' });
  assert.equal(r.report.reporter.type, 'member of the public');
});

test('the reporter words stay verbatim; a redacted copy is made for sharing', () => {
  const description = "  handrail moves, ring me on 0491 570 156  ";
  const r = normaliseSubmission({ qrSiteId: 'SITE-HAR', captchaVerified: true, description }, { channel: 'power-pages' });
  assert.equal(r.report.description, description);
  assert.match(r.report.descriptionForSharing, /\[phone removed\]/);
  assert.equal(r.report.containsPersonalData, true);
});

test('a report needs a site and something reported', () => {
  assert.equal(normaliseSubmission({ description: 'x' }, { channel: 'kiosk' }).ok, false);
  assert.equal(normaliseSubmission({ qrSiteId: 'SITE-NTH' }, { channel: 'kiosk' }).ok, false);
  assert.equal(normaliseSubmission({ qrSiteId: 'SITE-NTH', photoCount: 1 }, { channel: 'kiosk' }).ok, true);
  assert.equal(normaliseSubmission({ description: 'x' }, { channel: 'email' }).ok, false);
});

test('rate limit allows a few reports and then asks the source to wait', () => {
  const now = '2026-12-15T17:00:00+11:00';
  const recent = ['16:10', '16:20', '16:30', '16:40', '16:50'].map((t) => `2026-12-15T${t}:00+11:00`);
  assert.equal(checkRateLimit(recent.slice(0, 4), now).allowed, true);
  const r = checkRateLimit(recent, now);
  assert.equal(r.allowed, false);
  assert.equal(r.retryAfterMinutes, 10);
  assert.equal(checkRateLimit(['2026-12-15T15:00:00+11:00'], now, { max: 1 }).allowed, true);
});

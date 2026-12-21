import { test } from 'node:test';
import assert from 'node:assert/strict';

import { checkRecipients, assertRecipientsAllowed, normaliseAddress, OutboundBlockedError } from '../src/outbound.js';

test('contoso.com recipients are allowed and normalised', () => {
  const r = checkRecipients(['Safety.Team@Contoso.com', 'Eastside Manager <eastside.manager@contoso.com>']);
  assert.equal(r.ok, true);
  assert.deepEqual(r.allowed, ['safety.team@contoso.com', 'eastside.manager@contoso.com']);
});

test('an external domain blocks the whole send', () => {
  const r = checkRecipients(['safety.team@contoso.com', 'consultant@fabrikam.com']);
  assert.equal(r.ok, false);
  assert.equal(r.blocked[0].recipient, 'consultant@fabrikam.com');
  assert.throws(() => assertRecipientsAllowed(['safety.team@contoso.com', 'consultant@fabrikam.com']), OutboundBlockedError);
});

test('look-alike and subdomain addresses are blocked', () => {
  for (const address of [
    'a@contoso.com.fabrikam.com',
    'a@evilcontoso.com',
    'a@mail.contoso.com',
    'a@contoso.co',
    'a@contoso.com@fabrikam.com',
    'a@c\u043Entoso.com',
  ]) {
    assert.equal(checkRecipients([address]).ok, false, address);
  }
});

test('display-name tricks and lists in one string are blocked', () => {
  for (const value of [
    '"safety.team@contoso.com" <attacker@fabrikam.com>',
    'safety.team@contoso.com, attacker@fabrikam.com',
    'safety.team@contoso.com;attacker@fabrikam.com',
    'safety team@contoso.com',
  ]) {
    assert.equal(checkRecipients([value]).ok, false, value);
  }
});

test('no recipients is not a successful check', () => {
  assert.equal(checkRecipients([]).ok, false);
  assert.equal(checkRecipients(['', '  ']).ok, false);
  assert.throws(() => assertRecipientsAllowed([]), /No recipients/);
});

test('duplicates are removed and the allow-list can be configured', () => {
  const r = checkRecipients(['a@contoso.com', 'A@contoso.com', 'b@fabrikam.com'], { allowedDomains: ['contoso.com', 'fabrikam.com'] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.allowed, ['a@contoso.com', 'b@fabrikam.com']);
});

test('normaliseAddress rejects anything that is not one plain address', () => {
  assert.equal(normaliseAddress('x@contoso.com'), 'x@contoso.com');
  assert.equal(normaliseAddress('<x@contoso.com>'), 'x@contoso.com');
  assert.equal(normaliseAddress('x@@contoso.com'), null);
  assert.equal(normaliseAddress('x'), null);
  assert.equal(normaliseAddress(null), null);
});

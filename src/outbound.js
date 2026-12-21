/**
 * Outbound allow-list.
 *
 * Every flow or piece of code that emails someone or posts to Teams passes its recipients
 * through here first: the manager alert card, the weekly digest, anything added later.
 *
 * The rule is deliberately blunt. A recipient is allowed only when the domain after the single
 * "@" is exactly one of the allowed domains (contoso.com by default). No subdomains, no
 * look-alikes, no display-name tricks. If any recipient fails, the whole send is blocked:
 * a digest that quietly drops one address is a digest nobody notices went wrong, and a
 * digest that goes to everyone but the external address has still been composed for them.
 */

export const DEFAULT_ALLOWED_DOMAINS = Object.freeze(['contoso.com']);

export class OutboundBlockedError extends Error {
  constructor(message, blocked = []) {
    super(message);
    this.name = 'OutboundBlockedError';
    this.blocked = blocked;
  }
}

const ADDRESS = /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/**
 * Pull the bare address out of "Display Name <user@domain>" and normalise it.
 * Returns null when the value is not a single plain address.
 */
export function normaliseAddress(value) {
  let s = String(value ?? '').trim();
  const angle = s.match(/^[^<>]*<([^<>]+)>$/);
  if (angle) s = angle[1].trim();
  s = s.toLowerCase();
  if (/[\s,;:"'()<>\\[\]]/.test(s)) return null;
  if ((s.match(/@/g) ?? []).length !== 1) return null;
  // Only plain ASCII addresses. A homoglyph domain is not contoso.com, whatever it looks like.
  if (/[^\x21-\x7e]/.test(s)) return null;
  return ADDRESS.test(s) ? s : null;
}

/**
 * Check recipients against the allow-list.
 *
 * @param {string[]|string} recipients
 * @param {{ allowedDomains?: string[] }} [options]
 * @returns {{ ok: boolean, allowed: string[], blocked: Array<{ recipient: string, reason: string }> }}
 */
export function checkRecipients(recipients, { allowedDomains = DEFAULT_ALLOWED_DOMAINS } = {}) {
  const list = Array.isArray(recipients) ? recipients : [recipients];
  const domains = new Set(allowedDomains.map((d) => String(d).toLowerCase().trim()));
  const allowed = [];
  const blocked = [];

  if (list.length === 0 || list.every((r) => !String(r ?? '').trim())) {
    return { ok: false, allowed, blocked: [{ recipient: '', reason: 'No recipients.' }] };
  }

  for (const recipient of list) {
    const address = normaliseAddress(recipient);
    if (!address) {
      blocked.push({ recipient: String(recipient ?? ''), reason: 'Not a single plain email address.' });
      continue;
    }
    const domain = address.split('@')[1];
    if (!domains.has(domain)) {
      blocked.push({ recipient: address, reason: `Domain "${domain}" is not on the allow-list.` });
      continue;
    }
    if (!allowed.includes(address)) allowed.push(address);
  }

  return { ok: blocked.length === 0, allowed, blocked };
}

/**
 * Throw unless every recipient is allowed. Use this immediately before a send.
 *
 * @returns {string[]} The normalised, de-duplicated recipients.
 */
export function assertRecipientsAllowed(recipients, options) {
  const result = checkRecipients(recipients, options);
  if (!result.ok) {
    throw new OutboundBlockedError(
      `Send blocked: ${result.blocked.map((b) => `${b.recipient || '(empty)'} - ${b.reason}`).join('; ')}`,
      result.blocked,
    );
  }
  return result.allowed;
}

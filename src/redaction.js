/**
 * Personal data redaction.
 *
 * The record keeps the reporter's words verbatim, because how someone describes what
 * happened is evidence. Anything that leaves the record (a Teams card, the weekly digest, an
 * answer in Microsoft 365 Copilot) gets the redacted version.
 *
 * This is a pattern floor for the things people most often type into a free-text box:
 * email addresses, phone numbers and long card-like numbers. It does not detect names or
 * street addresses, which is why the card and the digest carry metadata rather than free
 * text, and why Purview DLP is still worth switching on behind it.
 */

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;

// A run of digits with the separators people use in phone and card numbers.
const NUMBER_RUN = /(?<![\w/:.-])\+?\(?\d[\d\s().-]{6,}\d(?![\w/:])/g;

const DATE_LIKE = /^\d{1,4}[-.]\d{1,2}[-.]\d{1,4}$/;

export const REDACTION_LABELS = Object.freeze({
  email: '[email removed]',
  phone: '[phone removed]',
  number: '[number removed]',
});

function luhn(digits) {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

function classifyNumber(candidate) {
  const trimmed = candidate.trim();
  if (DATE_LIKE.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) return 'number';
  if (digits.length >= 8 && digits.length <= 15) return 'phone';
  if (digits.length > 15) return 'number';
  return null;
}

/**
 * Redact personal data from free text.
 *
 * @param {string} text
 * @returns {{ text: string, redacted: boolean, found: { email: number, phone: number, number: number } }}
 */
export function redactPersonalData(text) {
  const found = { email: 0, phone: 0, number: 0 };
  let out = String(text ?? '').replace(EMAIL, () => {
    found.email++;
    return REDACTION_LABELS.email;
  });
  out = out.replace(NUMBER_RUN, (match) => {
    const kind = classifyNumber(match);
    if (!kind) return match;
    found[kind]++;
    return REDACTION_LABELS[kind];
  });
  return { text: out, redacted: found.email + found.phone + found.number > 0, found };
}

/** True when the text contains anything redactPersonalData would remove. */
export function containsPersonalData(text) {
  return redactPersonalData(text).redacted;
}

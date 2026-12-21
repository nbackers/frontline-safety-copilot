# Contractor and visitor portal (Power Pages)

Last reviewed: December 2026

For people who see something on a Contoso site but have no Contoso account: contractors,
delivery drivers, visitors, members of the public. No sign-in, no app to install.

## The form

- Opened from a QR code at the site gate, so the site is filled in (`qrSiteId`).
- Asks: what happened (free text), event type, where on site, when, an optional photo, who
  they are (contractor, visitor or member of the public), an optional organisation, and an
  optional way to contact them **only if they want to be contacted**.
- Does not ask for a name, date of birth, home address or anything else. Fields that are not
  on the form are dropped by `normaliseSubmission` before storage, by name only.

## Protections

| Risk | Control |
|---|---|
| Bots and spam | CAPTCHA on the form. `normaliseSubmission` refuses a submission without `captchaVerified: true`. |
| Flooding | The platform's rate limiting, plus `checkRateLimit` in `src/intake.js` as a server-side floor. |
| Personal data in free text | The words are kept verbatim in the record (they are evidence) and redacted (`redactPersonalData`) everywhere else: the manager card, the digest and the Copilot API. |
| Contact details | Stored apart from the account in a restricted column only the safety team can read, with a retention period (`CONTACT_RETENTION_DAYS`, a placeholder). |
| Reading other reports | Table permissions for the anonymous web role: **create only** on the event table. No read, no list, no update. |
| Emergency | The emergency check runs before the CAPTCHA check. A person in an emergency is never asked to solve a puzzle. |

Verify Power Pages CAPTCHA, rate limiting and table permission options in your tenant; they
change between releases.

## Status

Designed, not built. Scenarios `02-contractor-portal-phone-number.json` and
`06-portal-emergency.json` run the portal path through the real guards. The demo's `#portal`
view is an illustrative mock.

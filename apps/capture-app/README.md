# Capture app (Power Apps code app)

Last reviewed: December 2026

The fastest way in for frontline workers with a company phone or a shared site tablet. The
aim is a report in about three minutes, most of it the worker's own words or a photo.

## Screens

1. **Report.** Site and name already filled from sign-in. Site shown for confirmation, not
   asked (`siteConfirmed: false` until they tap it). Event type as four large buttons: someone
   got hurt, near miss, hazard, damage.
2. **Tell us.** One free-text box and a camera button. No mandatory fields beyond the type.
   A typed or spoken description is kept verbatim.
3. **Check.** A plain-language summary: what they said, what the photo reading noted
   (labelled as the model's reading), and the controls that apply. Then a single "Send" button.
4. **Done.** What happens next, in one line.

The emergency check runs whenever the worker pauses typing, before any model call. If it
fires, the app replaces the form with the emergency message and a call button.

## How it is built

- Power Apps code app (a React and TypeScript single-page app hosted in Power Platform).
  Check the release status of code apps and the supported connectors in your tenant.
- Dataverse for the event table (`dataverse/README.md`), through the generated data client.
- The guards in `src/` run in the app for instant feedback (emergency check, redaction
  preview) and again on the server through the custom connector. The server copy is the one
  that counts.
- The Safety Capture agent can be embedded for people who would rather talk than tap.

## People with no corporate device

Many frontline workers have no company phone or email.

- **Shared kiosk.** A tablet at the site entrance or break room, signed in as a kiosk
  account with access to the create form only. Channel `kiosk`. The site comes from the
  device's configuration; the name is optional.
- **QR code.** A poster at the site opens the form with the site filled in (`qrSiteId`).
  Workers with a corporate account sign in; anyone else goes to the Power Pages form
  (`../portal/README.md`).

Both routes create the same record shape as the app (`normaliseSubmission` in
`src/intake.js`).

## Status

Designed, not built. The demo's `#capture` view is an illustrative mock rendered from the
synthetic fixtures.

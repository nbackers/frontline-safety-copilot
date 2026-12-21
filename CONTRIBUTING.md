# Contributing

This is sample code, and it touches workplace safety. Contributions are welcome, with one standing
caveat: **nothing here should make the tool more confident than the evidence supports.**

## The constraint that matters most

A model reading a photo may **never**:

- conclude a hazard is absent, or that an area is safe
- infer cause, sequence or fault from a still image
- assess a person's competence, behaviour or condition

"No guard is visible in this image" is acceptable. "There is no guard" is not. A confident all-clear
from one camera angle is the most dangerous output this system could produce.

Any pull request that weakens those constraints will be declined.

## Especially useful

- **Accuracy results** against a real hazard taxonomy or procedure library. None of the vision
  behaviour in this repo has been measured.
- **Verification results** from building the agents, app, portal or flows in a test tenant. None of
  them have been run live.
- **Additional hazard categories** and the prompt wording that identifies them reliably.
- **Failure cases.** A photo the prompts read wrongly is more useful than one they read correctly.
- **Regulatory perspective.** If the framing conflicts with a jurisdiction's obligations, say so.
- **Corrections.** If something here is wrong, say so plainly.

## Pull requests

1. One concern per PR. Run `npm test` (Node 20+, no install needed) before opening it.
2. Preserve the safety constraints above, and the separation between the model's reading of a photo
   and the reporter's own account.
3. Do not remove the emergency rule from any capture path, or weaken `detectEmergency`. Adding patterns
   is welcome; removing one needs a stated reason.
4. Never commit real incident data, photographs, site names or personal information. Use synthetic
   examples.
5. If you add a claim about accuracy, say how it was measured.
6. Anything that emails or posts to Teams goes through `checkRecipients` in `src/outbound.js`. Do not
   widen the default allow-list (`@contoso.com`) in sample code, and do not add a send path that
   skips it.
7. The manager alert card carries metadata only. Do not add a photo, the reporter, their contact
   details or their own words to `MANAGER_CARD_FIELDS` or the card template.
8. Duplicates are suggested, never merged. `recordMergeDecision` needs a named person and keeps both
   records. A change that merges automatically will be declined.
9. Shared copies (card, digest, Safety Assistant API) use the redacted text. The record keeps the
   reporter's words verbatim. Keep both halves of that rule.
10. If you change anything in `examples/`, `src/` or `scripts/build-demo-data.mjs`, run
    `npm run demo:data` and commit the regenerated `demo/data.js`. The tests fail if it is stale.
    If a view changes, regenerate the screenshots with `scripts/screenshots.ps1` (Windows, Edge).
11. Use fictional organisations only (Contoso, Fabrikam, Litware and the other Microsoft fictitious
    names), role titles for people, `@contoso.com` addresses, and placeholders such as `${{NAME}}`
    for anything tenant-specific. No secrets, ids or real URLs.

## A note on scope

This repo does not certify anything as safe, replace a competent person, or detect every hazard.
Contributions should keep it that way, and keep saying so.

## Code of conduct

Be constructive and assume good faith.

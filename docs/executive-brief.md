# Executive brief: frontline safety reporting with agents

Last reviewed: December 2026

One page for the person who decides whether to pilot this. Contoso is fictional and so is every figure in the demo.

## Outcome

More hazards and near misses reported, each one once, with the right procedure in front of the worker before the job starts, and a manager told within minutes when a permit, isolation or a person is needed.

## Measures to agree before a pilot

- Near misses reported per site per month. A rise usually means reporting got easier.
- Share of reports with a photo, and median time to submit.
- Share of permit-first and escalate reports acknowledged by a manager within the agreed time.
- Duplicate suggestions accepted versus rejected. This tells you whether the rule is tuned.
- Hazards with no matching procedure. This is the gap list for the safety team.

Set the baselines from your current system first. This repo contains no customer measures.

## How it works, in plain words

People report from where they are: a phone app, a kiosk or QR poster, a web form for contractors, or a chat in Teams. Before anything else, the words are checked for an emergency; if there is one, the person is told to call and nothing else happens. Otherwise one AI agent reads the photo and another suggests which procedure applies. Fixed rules, not the AI, then decide what happens next, check the procedure really exists, keep any permit or isolation requirement, and look for a possible duplicate for a person to confirm. The manager gets a short Teams card with no photo or personal details. Supervisors can ask Microsoft 365 Copilot what happened at their sites, and the safety team gets a weekly email digest.

## Risks and controls

| Risk | Control |
|---|---|
| The AI says an area is safe, or misses a permit | Those claims are removed and permit flags come from the library, in code |
| Personal details reach a Teams chat or email | Cards are metadata only; phone numbers and emails are removed from shared copies; recipients limited to Contoso |
| The same event counted twice, or two merged wrongly | Duplicates are suggested to a person, never merged automatically |
| Abuse of the public form | CAPTCHA, rate limit, create-only access |
| Over-reliance on the photo reading | Reporter's words and AI reading are kept apart and labelled; "could not assess" is always shown |
| The vision agent is wrong more often than expected | Not yet measured. The pilot measures it before wider use |

These controls support your safety and privacy obligations. They do not discharge them.

## Rollout in stages

1. **Prove the rules.** Run the guard library and scenarios against your own procedure library and hazard taxonomy. No users.
2. **Shadow pilot, one site.** Capture app and Teams card for one team, alongside the existing process. Measure photo reading accuracy with the safety team.
3. **Add the contractor portal and kiosk** at the same site, with Purview DLP and Power Pages protections switched on.
4. **Add the Safety Assistant** for that site's supervisors, then the weekly digest.
5. **Expand by site**, retiring the old form only when the measures say reporting has not dropped.

## Cost drivers (no prices)

- Power Apps and Power Pages licensing for workers and for anonymous portal traffic.
- Copilot Studio usage for Safety Capture conversations, and Microsoft 365 Copilot licences for supervisors who use the Safety Assistant.
- Foundry model consumption for photo reading and procedure matching, driven by report volume and image size.
- Azure AI Search for the procedure index.
- Dataverse storage, mostly photos.
- People: safety team time to maintain the procedure library and review duplicates and escalations.

Check current pricing and licensing for your agreement; none is quoted here.

## Decision needed

Approve a stage 1 and 2 pilot at one site, name an owner for the procedure library, and agree the measures and their baselines before the pilot starts.

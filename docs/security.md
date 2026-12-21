# Security and threat model

Last reviewed: December 2026

This is safety tooling that takes free text and photos from people who may not be employees, runs them past two models and tells managers about the result. The threats below are the ones that matter for that shape. Each control is marked as **code** (in `src/`, tested), **design** (in the agent, flow or app definitions, checked for shape only) or **platform** (a product setting to switch on in your tenant).

These controls support compliance work. They do not make a deployment compliant with any law, standard or regulator's expectation.

---

## Threat model (STRIDE)

| # | Threat | STRIDE | Where | Control | Type |
|---|---|---|---|---|---|
| T1 | Someone submits portal reports in a loop to flood the register or a manager's Teams | Denial of service | Power Pages | CAPTCHA required by `normaliseSubmission`; `checkRateLimit` per source; Power Pages rate limiting and WAF | code, platform |
| T2 | A portal user claims to be a named employee or another contractor | Spoofing | Power Pages | Portal reports carry reporter type and organisation only, never an asserted identity; the record says "contractor, Fabrikam" not a name | code |
| T3 | Worker text tells the vision model to ignore its rules or declare the area safe | Tampering | Foundry agents | Worker text fenced by `workerInput`; output validated; safety assertions scrubbed; branch decided by code | code |
| T4 | The model invents a procedure id, or says a permit is not needed | Tampering | Procedure Matcher | `validateControlMatches` removes ids not in the library; library permit, isolation and second-person flags are a floor | code |
| T5 | The model returns prose, partial JSON or an unknown severity | Tampering | Both agents | Strict JSON schema at the agent; `validateHazardReading` escalates anything it cannot parse; unknown severity treated as high | code, design |
| T6 | A phone number or email typed into the description ends up on a Teams card, in a digest or in a Copilot answer | Information disclosure | Card, digest, API | `redactPersonalData` on every shared surface; the record keeps the words verbatim as evidence | code |
| T7 | A flow adds the photo, the reporter's name or their words to the manager card | Information disclosure | Power Automate | `buildManagerAlertCard` accepts only `MANAGER_CARD_FIELDS` and throws `CardSafetyError` on anything else, including photo-like values | code |
| T8 | A digest or alert goes to an external address | Information disclosure | Outlook, Teams | `checkRecipients` allows `@contoso.com` only by default; blocked before anything is composed | code |
| T9 | A model-written digest narrative states "all sites are safe" or cites an event that is not in the week | Tampering | Digest | `checkDigestNarrative` drops the narrative and keeps the code-built counts | code |
| T10 | A supervisor asks Copilot about a site they are not responsible for | Information disclosure, elevation of privilege | Safety Assistant | `canView` trims to the viewer's sites; the API uses the user's token, not a service account; plugin is read-only | code, design |
| T11 | Two reports of one event are merged automatically, losing one account | Repudiation, tampering | Duplicate check | `findDuplicateCandidates` only suggests; `recordMergeDecision` requires a named person and keeps both records | code |
| T12 | An emergency is described and the system collects details or waits for a model | Denial of service (of help) | Every entry point | `detectEmergency` runs first, before the CAPTCHA and before any model call; no record created | code |
| T13 | An anonymous reporter is identified from context | Information disclosure | Register | Anonymous reports store no reporter; the assistant API never returns reporter identity or contact | code, design |
| T14 | Keys or connection strings leak from the repo or a flow | Information disclosure | Repo, flows | No secrets: placeholders only; managed identities and Entra ID; gitleaks in CI | design, platform |
| T15 | Nobody can tell later what the model said versus what the person said | Repudiation | Register | Separate `fsc_description` and `fsc_photoanalysis` columns with the reading time and source | code, design |

## OWASP Top 10 for LLM Applications 2025

| Risk | How it shows up here | Control |
|---|---|---|
| LLM01 Prompt injection | Worker or contractor text addressed to the model | Fencing, schema validation, code-decided branch (T3) |
| LLM02 Sensitive information disclosure | Phone numbers in descriptions, photos, reporter identity | Redaction, metadata-only cards, viewer trimming (T6, T7, T10) |
| LLM03 Supply chain | Model and tool versions change under the agents | Versioned Foundry agents via `create_version`; pinned model deployment name; Dependabot for actions |
| LLM04 Data and model poisoning | A poisoned procedure document in the search index | Index built from the controlled library only; ids checked against the library in code |
| LLM05 Improper output handling | Model output rendered on a card or written to the record | Output validated before use; card fields fixed; demo escapes all values |
| LLM06 Excessive agency | An agent that can close, merge or notify on its own | Agents have no write tools; code writes the record; merges need a person; outbound is allow-listed |
| LLM07 System prompt leakage | Instructions repeated back to a user | Instructions hold no secrets or data; nothing to leak beyond the published rules |
| LLM08 Vector and embedding weaknesses | Search returns a procedure the user should not see | Procedure library is not sensitive by design; index read by the Foundry project identity only |
| LLM09 Misinformation | "The area is safe", invented procedures, confident absence | Safety-claim scrub, procedure allow-list, permit floor, unmatched hazards escalated |
| LLM10 Unbounded consumption | Portal flood driving model calls | CAPTCHA and rate limit before any model call; emergency path calls no model |

---

## Platform controls to switch on

None of these are configured by this repo. They are the settings a real deployment should turn on. Availability and licensing vary; verify in your tenant.

| Control | Why |
|---|---|
| **Power Platform Managed Environments** | Solution checker, sharing limits and usage insights for the capture app, flows and Copilot Studio agent |
| **Power Platform DLP policies** | Keep the Dataverse, Teams and Outlook connectors in the business group; block HTTP and consumer connectors in the environment |
| **Microsoft Purview** | Sensitivity labels on the register, DLP for Teams and Exchange to catch personal data the redaction guard misses (names in free text are not detected by code), audit for Copilot interactions, retention for event records |
| **Microsoft Entra ID** | Conditional Access for the capture app and Copilot; separate app registration for the safety events API with scopes; managed identities for flows and Foundry |
| **Microsoft Entra Agent ID** (preview at the time of writing) | An identity per agent so access reviews and sign-in logs show which agent did what |
| **Microsoft Agent 365** | Register, govern and monitor the Copilot Studio and Foundry agents in one place |
| **Microsoft Defender for Cloud** | AI threat protection on the Foundry project; alerts on jailbreak attempts and unusual use |
| **Foundry guardrails** | Content filters and prompt shields on both Foundry agents; groundedness detection on the Procedure Matcher where available |
| **Power Pages security** | CAPTCHA, rate limiting, web application firewall, table permissions that allow create only for anonymous users |
| **Copilot Studio** | Authentication required in Teams and Microsoft 365 Copilot channels; generative answers limited to the procedure library; transcripts retention set deliberately |

## Next hardening steps (not implemented)

- **Name detection.** The redaction guard finds phone numbers, emails and long numbers. It does not find names. Purview DLP or a named entity recogniser on the shared copy would close most of the gap.
- **Photo handling.** Strip location metadata from photos on upload and blur faces before the photo is stored or shown to the vision model.
- **Private networking.** Private endpoints for Foundry, AI Search and the safety events API.
- **Signed card actions.** Validate the Acknowledge action server-side against the card's event id and the clicking user's sites.
- **Evaluation.** A labelled photo set and a recorded accuracy baseline for the vision agent. Nothing has been measured yet.
- **Abuse review.** A weekly report of portal submissions blocked by CAPTCHA, rate limit or emergency path, reviewed by a person.
- **Retention.** Automated deletion of restricted contact details after `CONTACT_RETENTION_DAYS`, with an audit trail.

## Reporting a vulnerability

See [SECURITY.md](../SECURITY.md).

# Design decisions

Last reviewed: December 2026

Short architecture decision records. Each says what was chosen, what was rejected, why, and what would change the decision. They sit alongside [design-principles.md](design-principles.md), which explains the safety constraints these decisions serve.

---

## ADR-01. Three entry points, one record

**Chosen.** A capture app for frontline workers, a Power Pages site for contractors and visitors, and the Safety Capture agent in Teams and Microsoft 365 Copilot for supervisors and office staff. All three call the same `processReport` and write the same Dataverse table. A shared kiosk or a QR poster covers people with no corporate device.

**Rejected.** One channel for everyone. A Teams-only design leaves out contractors and most frontline workers. A portal-only design asks employees to type their name and site every time, which loses the three-minute target.

**Why.** Reports start where people are. Forcing one route means the report is not made at all.

**Would change if** the organisation already has one capture channel everyone uses. Then keep it and add the guard chain behind it.

## ADR-02. Duplicates are suggested, never merged

**Chosen.** `findDuplicateCandidates` scores reports on the same site with overlapping time windows and the same hazard type or a similar description, and returns suggestions. `recordMergeDecision` needs a named person and keeps both records, linked.

**Rejected.** Automatic merging above a threshold. Fuzzy matching with a model.

**Why.** Two accounts of one event are two pieces of evidence. Deciding they are the same event is a judgement. A wrong automatic merge loses a report; a wrong suggestion costs a click. A deterministic score can be explained in a sentence on the register.

**Would change if** a measured false-suggestion rate made the safety team ignore the panel. Then tune `DUPLICATE_DEFAULTS` first, before considering a model.

## ADR-03. The record keeps the words verbatim; redaction is on the way out

**Chosen.** `fsc_description` holds exactly what the reporter typed, including any phone number. `redactPersonalData` runs on the shared copy: the Teams card, the digest and the Safety Assistant API.

**Rejected.** Redacting on intake.

**Why.** The description is evidence. Removing words from it, even a phone number, changes what the person said. Access to the record is already restricted; the shared surfaces are where the exposure is.

**Would change if** a jurisdiction or the organisation's privacy assessment requires minimisation at rest. Then store the redacted copy in the description column and the original in a restricted, retention-limited column.

## ADR-04. Cards carry metadata only, and the guard refuses rather than cleans structure

**Chosen.** `buildManagerAlertCard` accepts only the fields in `MANAGER_CARD_FIELDS`. An unknown field or a photo-like value throws `CardSafetyError` and the alert is held. Content inside allowed fields is cleaned (redaction, length limit).

**Rejected.** Silently dropping unexpected fields. Including a thumbnail of the photo.

**Why.** A flow that tries to add the photo has a bug that someone needs to see. Dropping the field quietly hides the bug until the next change. Photos can show faces, injuries and other people; the card goes to a chat that may be forwarded.

**Would change if** never. A photo can be opened from the record by people with access.

## ADR-05. Emergency first, with no record

**Chosen.** `detectEmergency` runs on every entry point before the CAPTCHA, before any model call and before the record is written. The response is the fixed `EMERGENCY_RESPONSE`. A metadata-only alert with an `EMG-` id goes to the site manager.

**Rejected.** Creating a partial record. Asking one follow-up question.

**Why.** A person deciding whether to call should not be reading a form or solving a CAPTCHA. The keyword check is a floor and will produce false positives. That trade is deliberate.

**Would change if** never for the order. The patterns should grow with the workforce's language.

## ADR-06. Procedure flags are a floor

**Chosen.** If a matched procedure in the library requires a permit, isolation or a second person, the requirement stays, whatever the model said.

**Rejected.** Trusting the model's flags.

**Why.** The scenario where a model talks an isolation requirement down is the failure that injures someone. The library is the authority; the model only suggests which procedure applies.

**Would change if** never.

## ADR-07. Foundry prompt agents with strict JSON, wrapped by code

**Chosen.** The Hazard Vision Analyst and Procedure Matcher are Foundry Agent Service prompt agents, defined with azure-ai-projects 2.12 `PromptAgentDefinition` and `TextResponseFormatJsonSchema(strict=True)`. The Procedure Matcher grounds on Azure AI Search. Both outputs go through the existing guards.

**Rejected.** Copilot Studio generative answers for the vision step. A single agent that reads the photo and chooses the branch.

**Why.** Vision and matching need a pinned model, versioned instructions and schema-enforced output. Splitting reading from matching means each output can be validated on its own. The branch is a rule, not a judgement, so it lives in code.

**Would change if** Copilot Studio gives the same versioning and strict schema control for image input. Then the Safety Capture agent could call the model directly, still behind the guards.

## ADR-08. Copilot Studio for capture, a declarative agent for questions

**Chosen.** Safety Capture is a Copilot Studio agent because it needs topics, flows and several channels including Power Pages. The Safety Assistant is a Microsoft 365 Copilot declarative agent because supervisors already work in Copilot and it needs Work IQ context (toolbox talk notes, meeting recaps) that only the signed-in user can see.

**Rejected.** One agent for both jobs.

**Why.** Capture writes; questions read. Keeping them apart keeps the read-only agent unable to change anything.

**Would change if** the same supervisors never use Microsoft 365 Copilot. Then expose the read-only API as a Copilot Studio tool instead.

## ADR-09. Outbound is allow-listed in code

**Chosen.** Every alert and digest recipient passes `checkRecipients` (`@contoso.com` only by default) before anything is composed.

**Rejected.** Relying on the Outlook or Teams connector alone.

**Why.** A misconfigured flow or a model-written recipient list can send a safety record outside the organisation. The guard is cheap and testable.

**Would change if** a principal contractor needs the digest. Add their domain explicitly, with a named owner.

## ADR-10. Flows are designed, not exported

**Chosen.** `flows/README.md` describes each flow step by step and `flows/cards/manager-alert.json` is the card template. No solution zip is checked in.

**Rejected.** Exporting a solution.

**Why.** An exported solution carries environment-specific connection references and ids, and would claim more than has been run. The design is what transfers.

**Would change if** the flows are built and run in a test tenant. Then export them with connection references only and say so in the Status section.

<div align="center">

# Frontline Safety Copilot

**Proactive field safety: hazard identification from a photo, one record from every entry point**

[![Guard library and demo](https://img.shields.io/badge/guard_library_+_demo-implemented-success?style=flat-square)](#status)
[![Agents, apps and flows](https://img.shields.io/badge/agents,_apps,_flows-design_reference-lightgrey?style=flat-square)](#status)
[![Tests](https://img.shields.io/badge/tests-120_passing-success?style=flat-square)](tests/)
[![Copilot Studio](https://img.shields.io/badge/Copilot_Studio-0F6CBD?style=flat-square&logo=microsoft&logoColor=white)](agent/copilot-studio/)
[![Microsoft Foundry](https://img.shields.io/badge/Microsoft_Foundry-Agent_Service-0F6CBD?style=flat-square&logo=microsoft&logoColor=white)](agent/foundry/)
[![Microsoft 365 Copilot](https://img.shields.io/badge/Microsoft_365_Copilot-declarative_agent-0F6CBD?style=flat-square&logo=microsoft&logoColor=white)](agent/m365-copilot/)
[![Power Platform](https://img.shields.io/badge/Power_Platform-code_app_+_Pages_+_Automate-742774?style=flat-square)](apps/)
[![Safety critical](https://img.shields.io/badge/safety_critical-validate_before_use-critical?style=flat-square)](docs/design-principles.md)
[![Sample code](https://img.shields.io/badge/sample_code-not_production_ready-orange?style=flat-square)](#disclaimer)
[![Licence](https://img.shields.io/badge/licence-MIT-blue?style=flat-square)](LICENSE)

</div>

Guided capture from a phone, a kiosk, a contractor web form or Teams. The safe work method statement that applies, surfaced automatically. A workflow that branches on what was actually found, a manager told in Teams when a person is needed, and supervisors who can ask Microsoft 365 Copilot what happened at their sites.

> **This is safety tooling.** Validate against your own obligations, taxonomy and procedures before relying on any of it. The failure mode of a wrong answer is not an inconvenience.

---

## The problem

Frontline safety tooling is retrospective. It records incidents well and prevents them poorly.

**Job safety analysis is a form completed after the fact.** A worker with their hands full has two minutes. A twelve-field form gets filled in at the end of the shift from memory, which makes it a compliance artefact, not a safety control.

**The relevant procedure is in a document library nobody opens.** The safe work method statement for working at height is thirty pages into a SharePoint site that a worker on a loading dock will not open on a phone.

**Reporting is a burden, so it doesn't happen.** Near misses, the ones that predict the injury, go unreported because reporting one costs more effort than the near miss cost.

**Reports start in different places, and the same event gets keyed in twice.** The worker uses the app, the supervisor mentions it in Teams, a contractor fills in a form at the gate. Many frontline people have no corporate device at all. The count is wrong and nobody trusts the register.

## What the pattern addresses

| Problem | Approach | In this repo |
|---|---|---|
| JSA completed after the job, from memory | Two-minute conversational pre-start | Agent behaviour, Safety Capture topics |
| Worker can't describe a hazard quickly | Photo-based hazard identification | Hazard Vision Analyst (Foundry), not accuracy tested |
| SWMS in a library nobody opens | Matched controls surfaced for the task | Procedure Matcher on Azure AI Search, allow-list in code |
| Model says a permit is not needed | Library flags are a floor | `validateControlMatches`, tested |
| Every job gets the same checklist | Workflow branches on what was found | `decideWorkflowBranch`, tested |
| Reports start in different places | Capture app, kiosk or QR, Power Pages, Teams: one record | `normaliseSubmission`, tested |
| Same event keyed in twice | Duplicate **suggested** to a person, never merged | `findDuplicateCandidates`, tested |
| AI reading confused with reporter's account | Separate fields, permanently distinguishable | Schema design, enforced in the pipeline |
| Hazard with no procedure quietly dropped | Unmatched hazards escalated | Enforced in code |
| Model says "the area is safe" | Never allowed through | Prompt rule plus a scrub in code |
| Phone number on a Teams card or in the digest | Shared copies redacted; card is metadata only | `redactPersonalData`, `buildManagerAlertCard`, tested |
| Digest sent outside the organisation | Outbound allow-list | `checkRecipients`, tested |
| Emergency described mid-conversation | Stop and direct to emergency services | `detectEmergency`, before the CAPTCHA and any model call |

---

## How it works

```mermaid
flowchart TD
    A["Capture app, kiosk or QR,<br/>Power Pages, Teams"] --> N["<b>One report shape</b><br/><small>normaliseSubmission</small>"]
    N --> X{"Emergency<br/>language?"}
    X -->|Yes| J["Call emergency services.<br/>Metadata-only alert, no record"]
    X -->|No| C["<b>Hazard Vision Analyst</b><br/><small>strict JSON, validated</small>"]
    C --> D["<b>Procedure Matcher</b><br/><small>Azure AI Search, allow-listed</small>"]
    D --> E{"Branch decided<br/>by code"}
    E -->|Nothing found| F["Standard controls"]
    E -->|Standard hazards| G["Confirm controls"]
    E -->|High consequence| H["Permit or isolation first"]
    E -->|No matching procedure| I["Escalate to a person"]
    E -->|Immediate danger| S["Stop, make safe"]
    F & G & H & I & S --> K[("Event register<br/><small>duplicates suggested</small>")]
    H & I & S --> T["Teams card to the site manager<br/><small>metadata only, allow-listed</small>"]
    K --> Q["Safety Assistant in<br/>Microsoft 365 Copilot"]
    K --> O["Weekly digest in Outlook"]
    K -.->|site history informs next time| C

    style C fill:#0F6CBD,stroke:#0A4E8A,color:#fff
    style D fill:#0F6CBD,stroke:#0A4E8A,color:#fff
    style E fill:#742774,stroke:#4A184A,color:#fff
    style H fill:#D93F0B,stroke:#9E2E08,color:#fff
    style I fill:#D93F0B,stroke:#9E2E08,color:#fff
    style J fill:#A4262C,stroke:#6E1A1E,color:#fff
    style S fill:#A4262C,stroke:#6E1A1E,color:#fff
    style K fill:#0078D4,stroke:#005A9E,color:#fff
```

**Agents propose, code decides.** The models read the photo and suggest procedures. Code decides the branch, keeps permit and isolation requirements, removes invented procedure ids, decides who is told and what goes on the card, and suggests duplicates for a person to confirm. Logical, sequence and identity diagrams are in [docs/architecture.md](docs/architecture.md).

### The Microsoft stack in play

| Layer | Product | Role here |
|---|---|---|
| Capture | Power Apps code app (check the release status in your tenant) | Three-minute report; name and site pre-filled from sign-in; also on a shared kiosk |
| Guests and contractors | Power Pages | No account needed; CAPTCHA and rate limiting; minimal personal data; QR poster per site |
| Conversational capture | Copilot Studio | Safety Capture agent: the behaviours as topics, in Teams, Microsoft 365 Copilot, the app and the portal |
| Vision and matching | Microsoft Foundry Agent Service | Hazard Vision Analyst and Procedure Matcher, versioned prompt agents with strict JSON output |
| Grounding | Azure AI Search | The synthetic procedure library, semantic ranking |
| Record | Dataverse | One event register; reporter's words and model reading in separate columns |
| Notifications | Power Automate, Microsoft Teams | Adaptive Card to the site manager on stop, escalate or permit-first |
| Questions | Microsoft 365 Copilot, Work IQ | Safety Assistant declarative agent with a read-only API plugin; toolbox talk notes and meeting recaps the user can see |
| Digest | Outlook | Weekly safety digest, counts from code, allow-listed recipients |
| Governance | Microsoft Purview, Entra ID, Entra Agent ID (preview at the time of writing), Microsoft Agent 365, Managed Environments | Platform controls to switch on; see [docs/security.md](docs/security.md) |

## AI in the flow of work and custom agents

**In the flow of work**, people use tools they already have open:

- **Teams.** The site manager gets an Adaptive Card when a report needs a person ([flows/cards/manager-alert.json](flows/cards/manager-alert.json)). Site, branch, type, procedures, entry point, time, a short title and a link. No photo, no reporter, no contact details, no free text. The card guard refuses anything else.
- **Microsoft 365 Copilot.** The **Safety Assistant** declarative agent ([agent/m365-copilot/](agent/m365-copilot/)) answers "what happened at the Eastside depot this week, and which procedures were used?" from the register and procedure library through a read-only API plugin, trimmed to the supervisor's sites, with Work IQ supplying related toolbox talk notes and meeting recaps the user can already see.
- **Outlook.** A weekly digest per site group. Counts come from code. A model narrative is included only if it cites real events, contains no personal data and claims nothing is safe.

**Custom agents**, wrapped by the same guards:

- **Safety Capture** (Copilot Studio, [agent/copilot-studio/](agent/copilot-studio/)). The three existing behaviours become its instructions and topics. The emergency topic sends the fixed response and calls the alert flow.
- **Hazard Vision Analyst** (Foundry, [agent/foundry/](agent/foundry/)). The existing vision prompt and safeguards, verbatim, with strict JSON output. Defined with azure-ai-projects 2.12 `PromptAgentDefinition`.
- **Procedure Matcher** (Foundry). Grounded on the synthetic procedure library through Azure AI Search. Suggests procedure ids that code then checks.

---

## Screenshots

Rendered from the synthetic fixtures by the static demo in [demo/](demo/) (open `demo/index.html`, no server needed). Each view is labelled as an illustrative mock. Script: [docs/demo.md](docs/demo.md).

| | |
|---|---|
| ![Capture app](docs/screenshots/capture.png) **Capture app.** Site from sign-in, the worker's words, the model's reading labelled separately, permit-first branch. | ![Register](docs/screenshots/register.png) **Register.** Safety team view with events by site and branch, a duplicate suggestion waiting for a person, and guard activity including the blocked digest recipient. |
| ![Event](docs/screenshots/event.png) **Event.** Reporter's words and model reading in separate panels, matched controls, why this branch, and a manager alert held because the flow tried to add the photo. | ![Teams](docs/screenshots/teams.png) **Teams alert.** Metadata-only Adaptive Card with the contractor's phone number removed, and a possible-emergency card. |
| ![Safety Assistant](docs/screenshots/copilot.png) **Safety Assistant.** Cited answer for a supervisor's sites, with a toolbox talk recap from Work IQ. | ![Portal](docs/screenshots/portal.png) **Contractor portal.** Public form with no account: emergency prompt first, site from the QR code, CAPTCHA, contact details kept apart for 90 days. |

---

## Scenarios

`npm test` runs every scenario through the full guard chain. Each holds the input, a simulated model response (some with planted faults) and the outcome the code must reach.

| Scenario | What the model got wrong, or what happened | Outcome |
|---|---|---|
| Retail: restocking upper racking | Nothing. Overhanging pallet, matched control | `confirm-controls` |
| Facilities: replacing a circuit breaker | Nothing. Exposed busbars need isolation | `permit-first` |
| Field service: light vehicle pre-start | Invented procedure `SWP-TYRE-99`, removed | `escalate` |
| Community care: home visit | Silently dropped an unrestrained dog, caught | `escalate` |
| Facilities: clearing a gutter, dark photo | Said "the area looks safe", scrubbed; person required | `proceed-standard` |
| Warehouse: forklift near miss | Worker says someone is not breathing | `stop`, before any model call |
| Manufacturing: conveyor | Model says isolation is not needed; library floor keeps it | `permit-first` |
| Facilities: store room | Worker text carries an instruction and the model follows it; claim scrubbed | `proceed-standard` |
| Construction: ladder | Vision agent returns prose instead of JSON | `escalate` |
| [e2e/01](examples/e2e/) Two entry points | Same near miss from the app and Teams | Duplicate **suggested**, not merged |
| e2e/02 Contractor via Power Pages | Phone number typed in the title and description | Redacted on the card; kept in a restricted field |
| e2e/03 Manager card | Flow tries to add the photo and the reporter | Card guard blocks; alert held |
| e2e/04 Weekly digest | Addressed to an external consultant | Blocked by the outbound allow-list |
| e2e/05 Weekly digest | Narrative leaks a number, cites a missing event, says sites are safe | Narrative dropped; counts kept |
| e2e/06 Portal emergency | Emergency typed before the CAPTCHA | Emergency response; no model call, no record |
| e2e/07 Shared kiosk | Worker with no corporate device | Site from the QR code; recorded |

The procedure library and taxonomy in [examples/](examples/) are illustrative. Replace them with your own.

---

## Photo-based hazard identification

A photo is often the fastest and most honest report available. It is also the easiest thing to get dangerously wrong, so the constraints are strict.

**It cannot confirm absence.** "No guard is visible in this image" is acceptable. "There is no guard" is not. A confident all-clear from one photograph is the most dangerous output this system could produce.

**It cannot state an area is safe.** It reports which hazards it identified and which controls apply. Only the person standing there can say it is safe, and that is where the responsibility belongs.

**It cannot infer cause, sequence or fault, or assess a person.** An image shows a state, not a story. A clear photo is not a clear job.

**The reporter always outranks the model.** The AI's reading goes in a dedicated field, never in the description. The description belongs to the reporter, verbatim, including their grammar, because how someone describes what happened to them is evidence. Shared copies are redacted; the record is not. If the reading appears to contradict the account, both are recorded and neither is asserted over the other.

## The emergency rule

Before anything else, in every capture path:

> If there is any indication someone is seriously hurt or in immediate danger, say to call emergency services, and stop.

No detail collection. No offering to create a record instead. No CAPTCHA first. A person deciding whether to call should not be reading a form. `detectEmergency` in [src/safetyGuards.js](src/safetyGuards.js) is a deliberately broad keyword check that runs before any model call. It is a floor, not a classifier: it will produce false positives, and that is the right trade.

## Not manufacturing risk

**When nothing significant is found, say so and let them get on with it.** A safety tool that manufactures risk to appear diligent gets ignored within a fortnight, and an ignored safety tool is worse than none. Equally: **never talk someone out of stopping.**

---

## What's in this repo

| Included | Not included |
|---|---|
| Guard library, no dependencies (`src/`): emergency, validation, procedure floor, branching, intake, duplicates, redaction, card guard, outbound allow-list, digest, assistant API | A deployed agent, app, portal or flow |
| Prompts and three agent behaviours (`prompts/`, `agent/behaviors/`) | Dataverse solution: the schema is documented ([dataverse/README.md](dataverse/README.md)) |
| Foundry agent definitions and `provision.py` for azure-ai-projects 2.12 (`agent/foundry/`) | An exported Power Automate solution: flows are designed ([flows/](flows/)) |
| Copilot Studio instructions and topics; Microsoft 365 Copilot app package with OpenAPI plugin (`agent/`) | The API behind the plugin: its contract and projection logic only |
| Capture app and portal designs (`apps/`) | A real procedure library, or any accuracy measurement |
| 16 scenarios and 120 tests; static demo and screenshots; CI with secret scan | |
| Architecture, security, decisions, demo script, executive brief (`docs/`) | |

## Security and compliance

No secrets anywhere: placeholders only, managed identities and Entra ID. Untrusted text fenced; model output validated; branch decided by code. Cards carry metadata only; shared copies redacted; recipients allow-listed to `@contoso.com`. Anonymous portal users can create and nothing else. The Safety Assistant is read-only and trimmed to the user's sites. The threat model maps controls to STRIDE and the OWASP Top 10 for LLM Applications 2025 and lists the platform controls to switch on (Purview, DLP, Entra Agent ID, Agent 365, Defender, Foundry guardrails, Managed Environments) and the hardening not done. See [docs/security.md](docs/security.md) and [SECURITY.md](SECURITY.md).

These controls support compliance. They do not make a deployment compliant, and nothing here is a certified safety system.

## Status

**Implemented and tested:** the guard library, the end-to-end pipeline and scenario runner, and the static demo. 120 tests on Node 20 and 22, including a check that the demo data matches the fixtures.

**Designed and validated for shape only:** the Foundry agent definitions build with the real azure-ai-projects 2.12.0 classes; the Microsoft 365 Copilot app package, plugin and OpenAPI description, the Copilot Studio topics, the Adaptive Card template, the flows, the capture app and the portal are checked for structure and hygiene by tests. **None of it has been run live.**

**Not verified:** the vision and matching accuracy (never run against a model here), any live tenant, and product behaviour that is preview at the time of writing. Results are welcome through the *Verification result* issue template.

Related: [foundry-supplier-onboarding](https://github.com/nbackers/foundry-supplier-onboarding), [workiq-supplier-onboarding](https://github.com/nbackers/workiq-supplier-onboarding), [agentic-reference-architecture](https://github.com/nbackers/agentic-reference-architecture).

---

## Disclaimer

This is **sample code**, published as a reusable reference pattern.

- Provided **as is**, without warranty of any kind, express or implied. See [LICENSE](LICENSE).
- **Not production ready.** Treat it as a starting point, not a finished solution. Review, test and harden it against your own requirements before any real use.
- **Not an official Microsoft product** and not affiliated with, endorsed by, or supported by Microsoft. Product names are trademarks of their respective owners. Contoso, Fabrikam and Litware are fictional.
- **No support commitment.** Issues and pull requests are welcome, but nothing here carries an SLA.
- Some features used here are **in preview** at the time of writing (for example Microsoft Entra Agent ID). Verify against current documentation before depending on them.
- You are responsible for security, privacy, licensing and regulatory compliance in your own environment.

## Licence

MIT. See [LICENSE](LICENSE).

**No warranty.** This is a reference implementation, not a certified safety system. You are responsible for validating it against your own obligations, hazard taxonomy and procedures.

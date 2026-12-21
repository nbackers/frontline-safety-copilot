# Safety Capture (Copilot Studio custom agent)

Last reviewed: December 2026

The conversational front door. The three existing behaviours become its topics, the guards
in `src/` wrap every model step, and the same agent is published to every place a report
starts.

## Topics

| Topic | Source | Triggers |
|---|---|---|
| Possible emergency | `topics/emergency.yaml` | Hurt, unconscious, not breathing, trapped, fire. Runs before everything else. |
| Report a safety event | `../behaviors/report-safety-event.md` | Report, near miss, spill, hazard, someone was hurt, a photo of something unsafe. |
| Job safety analysis | `../behaviors/job-safety-analysis.md` | About to start a job, check this area, what do I need before I start. |
| Vehicle pre-start | `../behaviors/vehicle-pre-start.md` | Pre-start, vehicle check, forklift check, defect. |

Agent-wide rules are in `agent-instructions.md`. Use generative orchestration, with the topic
descriptions from each behaviour's front matter.

## Tools the topics call

All tools are Power Automate flows or a custom connector in front of a small API that runs the
code in `src/`. The model steps are the Foundry agents in `../foundry/`.

| Tool | Runs | Guard |
|---|---|---|
| Check report | `processReport` in `src/pipeline.js` | Emergency check before the model, then reading and control validation, branch, duplicate suggestions. |
| Read photo | Hazard Vision Analyst (Foundry) | `validateHazardReading`, safety assertion scrub. |
| Match procedures | Procedure Matcher (Foundry, Azure AI Search) | `validateControlMatches`, procedure flags as a floor. |
| Create event | Dataverse connector, after an explicit yes | Description verbatim, model reading in its own column. |
| Alert site manager | Manager alert flow (`../../flows/`) | `buildManagerAlert`: metadata-only card, outbound allow-list. |

## Channels

| Channel | Who | Sign-in |
|---|---|---|
| Microsoft Teams | Supervisors, office staff, frontline workers with Teams | Microsoft Entra ID, single sign-on |
| Microsoft 365 Copilot | The same people, from Copilot Chat | Microsoft Entra ID |
| Capture app embed | Frontline workers in the Power Apps code app | Microsoft Entra ID through the app |
| Power Pages | Contractors and visitors with no corporate account | None. The portal form is the primary path; the embedded agent is optional and anonymous |

For the Power Pages channel, turn off any tool that reads or lists records. An anonymous
session can create a report and nothing else. Turn on CAPTCHA on the form and verify the
platform's rate limiting. Check how authentication options for each channel work in your
tenant, as they change.

## Status

Designed and validated for shape only. The topic YAML is checked by `tests/agents.test.js`
(the emergency message matches `EMERGENCY_RESPONSE` in code). Not imported into or run in a
live Copilot Studio environment for this repo. `${{EMERGENCY_ALERT_FLOW_ID}}` is a
placeholder for your flow.

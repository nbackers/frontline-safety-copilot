# Architecture

Last reviewed: December 2026

How the pieces fit: three entry points into one event record, a deterministic guard chain around two Foundry agents, and the flow-of-work surfaces that read from the record afterwards. Product names are as at December 2026. Anything marked preview was preview at the time of writing; verify in your tenant.

The rule throughout is **agents propose, code decides**. The models read photos and suggest procedures. Code in `src/` decides the branch, who gets told, what goes on a card and whether two reports are the same event.

---

## Logical view

```mermaid
flowchart LR
    subgraph Entry["Entry points"]
        A["Capture app<br/>(Power Apps code app)<br/>frontline workers"]
        K["Shared kiosk or QR poster<br/>no corporate device"]
        P["Power Pages site<br/>contractors and visitors"]
        T["Safety Capture agent<br/>(Copilot Studio)<br/>Teams and Microsoft 365 Copilot"]
    end

    subgraph Core["Deterministic core (src/)"]
        I["normaliseSubmission<br/>channel rules, minimisation"]
        E["detectEmergency<br/>before any model call"]
        G["validateHazardReading<br/>validateControlMatches"]
        B["decideWorkflowBranch"]
        D["findDuplicateCandidates<br/>suggest only"]
        R["redactPersonalData"]
        O["checkRecipients<br/>outbound allow-list"]
        C["buildManagerAlert<br/>metadata-only card"]
    end

    subgraph Agents["Foundry Agent Service"]
        V["Hazard Vision Analyst<br/>strict JSON"]
        M["Procedure Matcher<br/>strict JSON"]
        S[("Azure AI Search<br/>procedure library")]
    end

    DV[("Dataverse<br/>event register")]

    subgraph Work["Flow of work"]
        TC["Teams Adaptive Card<br/>site manager"]
        CP["Safety Assistant<br/>declarative agent in<br/>Microsoft 365 Copilot"]
        OL["Outlook weekly digest"]
        WQ["Work IQ<br/>toolbox talk notes, recaps"]
    end

    A --> I
    K --> I
    P --> I
    T --> I
    I --> E
    E -->|"not an emergency"| V
    V --> G
    G --> M
    M --> S
    M --> G
    G --> B
    B --> DV
    I --> D
    D --> DV
    E -->|"emergency"| C
    B -->|"stop, escalate, permit-first"| R
    R --> C
    C --> O
    O --> TC
    DV --> CP
    WQ --> CP
    DV --> R
    R --> OL
    O --> OL
```

| Component | Product | What it does here |
|---|---|---|
| Capture app | Power Apps code app (check the release status in your tenant) | A three-minute report. Name and site come from sign-in. Photo plus one free-text box |
| Kiosk and QR route | Same code app on a shared device, or the Power Pages form from a QR poster | For people without a corporate device. Site comes from the QR code, not from the person |
| Contractor portal | Power Pages | No account needed. CAPTCHA and rate limiting. Asks only what is needed to act |
| Safety Capture | Copilot Studio agent | The existing behaviours as instructions and topics. Channels: Teams, Microsoft 365 Copilot, capture app embed, Power Pages |
| Hazard Vision Analyst | Foundry Agent Service prompt agent | The vision prompt from `prompts/hazardVision.js`, strict JSON output |
| Procedure Matcher | Foundry Agent Service prompt agent with Azure AI Search | Suggests procedure ids from the synthetic library. Code removes any id not in the library |
| Event register | Dataverse | One record per report. Reporter's words and model reading in separate columns |
| Manager alert | Power Automate and Teams | Adaptive Card built by `buildManagerAlert`. Metadata only |
| Safety Assistant | Microsoft 365 Copilot declarative agent with an API plugin | Answers supervisors from the register and the procedure library, trimmed to their sites |
| Weekly digest | Power Automate and Outlook | Counts from code; any model narrative must pass `checkDigestNarrative` or is dropped |

---

## Sequence: a report from the capture app

```mermaid
sequenceDiagram
    autonumber
    actor W as Worker
    participant App as Capture app
    participant Core as Guard code
    participant V as Hazard Vision Analyst
    participant M as Procedure Matcher
    participant DV as Dataverse
    participant F as Power Automate
    actor SM as Site manager

    W->>App: Photo and a sentence, site from sign-in
    App->>Core: normaliseSubmission(channel mobile-app)
    Core->>Core: detectEmergency on the worker's words
    alt Emergency language
        Core-->>App: Call your local emergency number now
        Core->>F: Metadata-only alert, no record
        F->>SM: Teams card, possible emergency
    else Not an emergency
        Core->>V: Photo plus fenced worker text
        V-->>Core: JSON hazard reading
        Core->>Core: validateHazardReading, scrub safety claims
        Core->>M: Hazards plus the procedure library
        M-->>Core: JSON control matches
        Core->>Core: validateControlMatches, library flags are a floor
        Core->>Core: decideWorkflowBranch
        Core->>Core: findDuplicateCandidates on the register
        Core->>DV: Event record with words and reading kept apart
        Core-->>App: Branch and the controls to confirm
        opt Branch is stop, escalate or permit-first
            Core->>Core: redact, buildManagerAlert, checkRecipients
            Core->>F: Card JSON for the site manager
            F->>SM: Teams Adaptive Card, metadata only
        end
    end
```

The same chain runs for the kiosk, the portal and the Safety Capture agent. Only `normaliseSubmission` differs by channel: the portal drops fields it does not need, keeps any contact detail in a restricted field and requires a verified CAPTCHA; the signed-in channels take the reporter and site from the token, not from the form.

## Sequence: a supervisor asks the Safety Assistant

```mermaid
sequenceDiagram
    autonumber
    actor S as Supervisor
    participant CP as Microsoft 365 Copilot
    participant API as Safety events API
    participant Core as assistantApi.js
    participant DV as Dataverse
    participant WQ as Work IQ

    S->>CP: What happened at the Eastside depot this week
    CP->>API: listSafetyEvents(site, from, to) with the user's token
    API->>Core: listEventsForAssistant(viewer from the token)
    Core->>DV: Events for the viewer's sites only
    Core-->>API: Redacted words and model reading, labelled, no photos
    API-->>CP: Event list with ids
    CP->>WQ: Related toolbox talk notes and meeting recaps
    WQ-->>CP: Only items this user can already open
    CP-->>S: Cited answer, events needing a person listed
```

The plugin is read-only. It has no operation that changes a record, so a prompt injected into a report cannot ask Copilot to close or merge anything.

---

## Identity and trust

```mermaid
flowchart TB
    subgraph Untrusted["Untrusted input"]
        U1["Worker free text"]
        U2["Photos"]
        U3["Anonymous portal submissions"]
        U4["Model output"]
    end

    subgraph Signed["Signed-in users, Entra ID"]
        W["Frontline worker<br/>own reports"]
        SV["Supervisor and site manager<br/>own sites"]
        SA["Safety advisor<br/>all sites"]
    end

    subgraph Workloads["Workload identities, no keys"]
        PP["Power Pages site identity<br/>create report only"]
        FL["Flow connection identity<br/>Dataverse and Teams"]
        FA["Foundry project managed identity<br/>Search reader"]
        API["Safety events API managed identity<br/>Dataverse read"]
    end

    U1 --> G["Guard code: fencing, validation,<br/>redaction, allow-list"]
    U2 --> G
    U3 --> G
    U4 --> G
    G --> DV[("Dataverse")]
    W --> DV
    SV --> DV
    SA --> DV
    PP --> DV
    FL --> DV
    API --> DV
    FA --> S[("Azure AI Search")]
```

| Boundary | Control |
|---|---|
| Worker text into a prompt | Fenced by `workerInput` in `prompts/hazardVision.js`. The fence cannot be closed from inside |
| Model output into the record | Schema validation, procedure allow-list, library flags as a floor, safety-claim scrub |
| Anonymous portal users | Create only. No read of any record. CAPTCHA and rate limit before the record is written |
| Record into a card, digest or Copilot answer | Redaction of phone numbers, emails and long numbers. Card fields fixed by `MANAGER_CARD_FIELDS` |
| Anything outbound | `checkRecipients`: `@contoso.com` only by default |
| Supervisor queries | `canView` trims to the viewer's sites. Safety advisors see all |
| Agents | Each agent gets a Microsoft Entra Agent ID (preview at the time of writing) and is registered in Microsoft Agent 365 (verify availability in your tenant) |

## What is built and what is designed

The guard library, the scenario runner, the demo and the agent definitions are in this repo and tested. The Power Apps code app, the Power Pages site, the Power Automate flows, the Copilot Studio agent and the API behind the plugin are designed here and their definitions checked for shape. None of it has been run against a live tenant. See the Status section of the [README](../README.md).

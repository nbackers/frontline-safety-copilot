# Demo script

Last reviewed: December 2026

A 7 to 10 minute walk-through that moves between the custom apps and the flow of work. Everything on screen comes from the guard code running on the synthetic fixtures. Nothing is live and every view says so.

## Set up

```bash
npm test                 # 120 tests, Node 20 or later, nothing to install
npm run demo:data        # rebuild demo/data.js from examples/ (optional, it is checked in)
```

Open `demo/index.html` in a browser. It works from `file://`. Views are selected by URL hash: `#capture`, `#register`, `#event`, `#teams`, `#copilot`, `#portal`. To refresh the screenshots on Windows: `powershell -File scripts/screenshots.ps1`.

---

## 1. The problem (1 minute, no screen)

Reports start in different places. A worker uses the app, their supervisor mentions it in Teams, a contractor fills in a form at the gate. The same near miss is keyed in twice and nobody trusts the count. Meanwhile the procedure that applies is thirty pages into a library nobody opens on a phone.

## 2. Capture app (2 minutes, `#capture`)

- Site and name come from sign-in. The worker confirms, not types.
- One sentence and a photo: "cover is off the level 2 switchboard and you can see the copper bars. taped it off".
- Point at the yellow box: **what the photo reading noted** is labelled as the model's reading, not the worker's words.
- The banner says permit or isolation first. Say why: SWP-ELEC-01 requires isolation in the library, and that flag is a floor. The model cannot talk it down (scenario `conveyor-isolation-talked-down` shows it trying).
- Right panel: the steps the guards took, in order, starting with the emergency check before any model call.

## 3. Event record (1 minute, `#event`)

- Two panels. Reporter's words, verbatim. Model reading, with its source and image quality.
- "Could not assess" is shown. The model never says something is absent.
- Site manager alert **held**: the flow tried to add the photo. The card guard refused rather than dropping it quietly, so the bug is visible.

## 4. Teams alert (1 minute, `#teams`)

- Switch to the flow of work. The site manager at Harbour Street gets an Adaptive Card for a contractor's report.
- Metadata only: site, branch, type, procedures, entry point, time, a short title and a link.
- The contractor typed their phone number into the title. The card says `[phone removed]`. The record still has it, in a restricted column, for 90 days.
- Second card: a possible emergency from the portal. No details were collected. The reporter was told to call.

## 5. Contractor portal (1 minute, `#portal`)

- No account. CAPTCHA. Reporter type and organisation, not a name.
- Right panel shows what was dropped before storage (field names only), what was kept, and the shared copy with the number removed.

## 6. Register and duplicates (1.5 minutes, `#register`)

- The safety team view. Six events this week, by entry point.
- EVT-2026-0414 from Teams may be the same near miss as EVT-2026-0412 from the app. The reasons are listed: same site, 20 minutes apart, same hazard type, similar words, different entry points.
- **Nothing is merged automatically.** A person chooses. Both records are kept either way.
- Weekly digest: counts come from code. The model's narrative was dropped because it said a site was safe and cited an event that was not in the week. A draft to a Fabrikam address was blocked by the outbound allow-list.

## 7. Safety Assistant in Microsoft 365 Copilot (1.5 minutes, `#copilot`)

- A supervisor asks: "What happened at the Eastside depot this week, and which procedures were used?"
- Four events, each with the reporter's words and the model's reading kept apart, and the procedures matched.
- The duplicate suggestion shows up here as "may be related; the safety team decides".
- The toolbox talk recap comes from Work IQ: a meeting this supervisor attended. Nobody else's content is used.
- The API is read-only and trimmed to the supervisor's sites.

## 8. Close (30 seconds)

Agents propose, code decides. The guard library, the scenarios and this demo are tested. The apps, the portal, the flows and the agents are designed and checked for shape, not run live. Next step in a real tenant: a pilot at one site with the platform controls in [security.md](security.md) switched on.

---

## Questions to expect

| Question | Answer |
|---|---|
| Does the model decide the risk? | No. `decideWorkflowBranch` decides from validated output and the procedure library |
| What if the photo is dark? | Image quality is recorded, a person on site is required, and nothing is reported as safe |
| Can a contractor see other reports? | No. Anonymous portal users can create a report and nothing else |
| What about names typed in the description? | Not detected by code. Cards are metadata only, and Purview DLP is the platform control |
| How accurate is the vision agent? | Not measured. That is the first thing a pilot should do |

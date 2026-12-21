# Safety Assistant (Microsoft 365 Copilot declarative agent)

Last reviewed: December 2026

For supervisors, site managers and safety advisors who already live in Teams and Outlook. They
ask "what happened at the Eastside depot this week, and which procedures were used?" and get
a cited answer without opening another app.

| File | What it is |
|---|---|
| `manifest.json` | App manifest 1.19 with one declarative agent. |
| `declarativeAgent.json` | Declarative agent schema 1.5. Capabilities: Meetings, TeamsMessages, OneDriveAndSharePoint. |
| `instructions.md` | The rules: emergency first, never safe, reporter's words and model reading kept apart, cite everything, read only. |
| `ai-plugin.json` | API plugin 2.2, three read-only functions, OAuth through the plugin vault. |
| `openapi.yaml` | The register and procedure API. `src/assistantApi.js` is the coded projection it returns. |

## Grounding

- **Register and procedures** through the API plugin, on behalf of the signed-in user. The API
  trims results to the user's sites and strips photos, reporter identity and contact details
  (`listEventsForAssistant` in `src/assistantApi.js`, with tests).
- **Work IQ**: the Meetings, TeamsMessages and OneDriveAndSharePoint capabilities ground the
  agent in toolbox-talk notes, meeting recaps and messages the user can already open. Nothing
  is shared beyond the asker. Capability names and how they map to Work IQ change; verify in
  your tenant.

## Placeholders

`${{TEAMS_APP_ID}}`, `${{OAUTH_REFERENCE_ID}}`, `${{OPENAPI_SERVER_URL}}`, `${{SAFETY_API_SCOPE}}`
and `${{TENANT_ID}}` are filled by the Microsoft 365 Agents Toolkit from your environment
file. Add `color.png` and `outline.png` icons before packaging.

## Status

Designed and validated for shape only (`tests/agents.test.js`). Not deployed or run live for
this repo. The API is described, not hosted: `src/assistantApi.js` is the projection logic a
host would call.

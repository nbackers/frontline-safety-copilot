# Foundry agents

Last reviewed: December 2026

Two prompt agents for the model steps. Neither decides anything. Code runs before them (the
emergency check) and after them (validation and the branch decision).

| Agent | Instructions | Output | Tools |
|---|---|---|---|
| Hazard Vision Analyst | `hazard-vision-analyst.md`, containing `VISION_SAFEGUARDS` from `prompts/hazardVision.js` word for word | `schemas/hazard-reading.json`, strict JSON schema | None |
| Procedure Matcher | `procedure-matcher.md` | `schemas/control-matches.json`, strict JSON schema | Azure AI Search over the procedure library (`contoso-safe-work-procedures`) |

Both run at temperature 0, matching `MODEL_SETTINGS` in `prompts/hazardVision.js`.

## Provision

```powershell
python -m venv .venv
.venv\Scripts\pip install azure-ai-projects==2.12.0 azure-identity
python agent\foundry\provision.py --specs-only      # standard library only
.venv\Scripts\python agent\foundry\provision.py --dry-run
$env:FOUNDRY_PROJECT_ENDPOINT = "<FOUNDRY_PROJECT_ENDPOINT>"
$env:FOUNDRY_MODEL_DEPLOYMENT = "<FOUNDRY_MODEL_DEPLOYMENT>"
$env:SEARCH_CONNECTION_ID = "<SEARCH_CONNECTION_ID>"
.venv\Scripts\python agent\foundry\provision.py
```

`provision.py` builds `PromptAgentDefinition` objects with `TextResponseFormatJsonSchema`
(strict) and `AzureAISearchTool` / `AISearchIndexResource`, then calls
`project.agents.create_version`. `read_photo` shows the call a flow makes:
`responses.create` with an `agent_reference`, a fenced `input_text` and an `input_image`.

The `--dry-run` was checked against azure-ai-projects 2.12.0: both definitions build with the
real classes and serialise with `strict: true`. Nothing was created in a live project. Model
choice, vision support and tool availability vary by region; verify in your tenant.

## Index the procedure library

Load `examples/procedures.json` (synthetic) or your own procedures into an Azure AI Search
index named `contoso-safe-work-procedures` with `id`, `title`, `hazardTypes`, `summary` and
the three requirement flags as fields. The flags in the index are informational for the
model. The flags that count are the ones `validateControlMatches` reads from the library.

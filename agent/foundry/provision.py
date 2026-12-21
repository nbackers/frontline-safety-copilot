"""Create the two Foundry prompt agents from agent/foundry/ (instructions, tools, strict response schemas).

    python agent/foundry/provision.py --specs-only   plain specs, standard library only, no SDK, no network
    python agent/foundry/provision.py --dry-run      build every definition with the real azure-ai-projects classes, call nothing
    python agent/foundry/provision.py                create a new version of each agent in the Foundry project

Needs azure-ai-projects 2.12 and azure-identity for --dry-run and a real run. Each run creates new agent
versions; nothing is overwritten. Pin the versions that pass your evaluation and call those.

The agents are wrapped by the deterministic guards in src/. The calling flow runs detectEmergency on the
reporter's words BEFORE it calls the Hazard Vision Analyst, and validates every response afterwards.
Nothing here was run against a live project for this repo. Verify tool and model availability in your tenant.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any

FOLDER = Path(__file__).resolve().parent
NAME_PREFIX = "contoso-safety"


def load_config(folder: Path = FOLDER) -> dict[str, Any]:
    return json.loads((folder / "agents.json").read_text(encoding="utf-8"))


def load_schema(name: str, folder: Path = FOLDER) -> dict[str, Any]:
    return json.loads((folder / "schemas" / f"{name}.json").read_text(encoding="utf-8"))


def build_specs(env: dict[str, str] | None = None, folder: Path = FOLDER) -> list[dict[str, Any]]:
    """Plain-dict agent specs with no SDK import. Unset environment values become <PLACEHOLDER>s."""
    env = dict(os.environ if env is None else env)
    cfg = load_config(folder)
    model = env.get(cfg["model_env"]) or f"<{cfg['model_env']}>"
    specs = []
    for key, agent in cfg["agents"].items():
        tools = []
        for tool_key in agent["tools"]:
            tool = cfg["tools"][tool_key]
            resolved = {k: v for k, v in tool.items() if not k.endswith("_env")}
            for k, v in tool.items():
                if k.endswith("_env"):
                    resolved[k[: -len("_env")]] = env.get(v) or f"<{v}>"
            tools.append(dict(resolved, key=tool_key))
        specs.append({
            "key": key,
            "name": f"{env.get('AGENT_NAME_PREFIX') or NAME_PREFIX}-{key}",
            "description": agent["description"],
            "model": model,
            "instructions": (folder / agent["instructions"]).read_text(encoding="utf-8").strip(),
            "temperature": agent.get("temperature"),
            "schema_name": agent["schema"],
            "schema": load_schema(agent["schema"], folder),
            "tools": tools,
            "rai_policy": env.get(cfg["rai_policy_env"]) or None,
        })
    return specs


def to_definition(spec: dict[str, Any]):
    """Convert a spec into azure-ai-projects 2.x model objects."""
    from azure.ai.projects import models as m  # noqa: PLC0415 - optional dependency

    tools = []
    for t in spec["tools"]:
        if t["type"] != "azure_ai_search":
            raise ValueError(f"unknown tool type {t['type']}")
        tools.append(m.AzureAISearchTool(azure_ai_search=m.AzureAISearchToolResource(indexes=[
            m.AISearchIndexResource(
                project_connection_id=t["project_connection"],
                index_name=t["index_name"],
                query_type=t["query_type"],
                top_k=t["top_k"],
            ),
        ])))
    kwargs: dict[str, Any] = {
        "model": spec["model"],
        "instructions": spec["instructions"],
        "tools": tools or None,
        "text": m.PromptAgentDefinitionTextOptions(format=m.TextResponseFormatJsonSchema(
            name=spec["schema_name"].replace("-", "_"), schema=spec["schema"], strict=True,
        )),
    }
    if spec["temperature"] is not None:
        kwargs["temperature"] = spec["temperature"]
    if spec["rai_policy"]:
        kwargs["rai_config"] = m.RaiConfig(rai_policy_name=spec["rai_policy"])
    return m.PromptAgentDefinition(**kwargs)


def provision(dry_run: bool) -> list[dict[str, str]]:
    specs = build_specs()
    definitions = [(s, to_definition(s)) for s in specs]
    if dry_run:
        for s, d in definitions:
            print(json.dumps({"name": s["name"], "definition": d.as_dict()}, indent=2)[:3000])
        return [{"name": s["name"], "version": "dry-run"} for s, _ in definitions]

    from azure.ai.projects import AIProjectClient  # noqa: PLC0415
    from azure.identity import DefaultAzureCredential  # noqa: PLC0415

    created = []
    with DefaultAzureCredential() as cred, AIProjectClient(endpoint=os.environ["FOUNDRY_PROJECT_ENDPOINT"], credential=cred) as project:
        for s, d in definitions:
            v = project.agents.create_version(
                agent_name=s["name"], definition=d, description=s["description"],
                metadata={"solution": "contoso-frontline-safety", "schema": s["schema_name"]},
            )
            created.append({"name": s["name"], "version": str(v.version)})
            print(f"{s['name']}: version {v.version}")
    return created


def read_photo(project, agent_name: str, agent_version: str, photo_data_url: str, worker_input: str) -> str:
    """How a flow calls the Hazard Vision Analyst. Run detectEmergency on the words first; validate the result after.

    `worker_input` must already be fenced with workerInput() from prompts/hazardVision.js.
    """
    openai = project.get_openai_client()
    response = openai.responses.create(
        input=[{
            "role": "user",
            "content": [
                {"type": "input_text", "text": worker_input},
                {"type": "input_image", "image_url": photo_data_url},
            ],
        }],
        extra_body={"agent_reference": {"name": agent_name, "version": agent_version, "type": "agent_reference"}},
    )
    return response.output_text


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--specs-only", action="store_true", help="print plain specs, no SDK needed")
    mode.add_argument("--dry-run", action="store_true", help="build SDK definitions, call nothing")
    args = parser.parse_args(argv)
    if args.specs_only:
        for s in build_specs():
            print(json.dumps({k: s[k] for k in ("name", "model", "schema_name", "tools", "temperature")}, indent=2))
        return 0
    provision(dry_run=args.dry_run)
    return 0


if __name__ == "__main__":
    sys.exit(main())

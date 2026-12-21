import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { VISION_SAFEGUARDS, MODEL_SETTINGS } from '../prompts/hazardVision.js';
import { EMERGENCY_RESPONSE } from '../src/safetyGuards.js';
import { MANAGER_CARD_FIELDS, VERBS } from '../src/cards.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (...p) => readFileSync(join(root, ...p), 'utf8');
const json = (...p) => JSON.parse(read(...p));

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (['.git', '.venv', 'node_modules', 'screenshots'].includes(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(js|mjs|json|md|yaml|yml|py|html|css|ps1|txt)$/.test(name)) out.push(full);
  }
  return out;
}

function checkStrict(schema, path = '$') {
  if (schema.type === 'object') {
    assert.equal(schema.additionalProperties, false, `${path} must set additionalProperties false`);
    assert.deepEqual([...schema.required].sort(), Object.keys(schema.properties).sort(), `${path} must require every property`);
    for (const [k, v] of Object.entries(schema.properties)) checkStrict(v, `${path}.${k}`);
  }
  if (schema.type === 'array') checkStrict(schema.items, `${path}[]`);
}

test('Foundry agents: definitions, instructions and strict schemas line up with the code', () => {
  const cfg = json('agent', 'foundry', 'agents.json');
  assert.deepEqual(Object.keys(cfg.agents), ['hazard-vision-analyst', 'procedure-matcher']);
  for (const a of Object.values(cfg.agents)) {
    assert.ok(existsSync(join(root, 'agent', 'foundry', a.instructions)), a.instructions);
    assert.equal(a.temperature, MODEL_SETTINGS.temperature);
    checkStrict(json('agent', 'foundry', 'schemas', `${a.schema}.json`));
    for (const t of a.tools) assert.ok(cfg.tools[t], t);
  }
  assert.equal(cfg.tools.procedure_search.type, 'azure_ai_search');
});

test('Hazard Vision Analyst instructions contain VISION_SAFEGUARDS word for word', () => {
  const md = read('agent', 'foundry', 'hazard-vision-analyst.md').replace(/\r\n/g, '\n');
  assert.ok(md.includes(VISION_SAFEGUARDS), 'VISION_SAFEGUARDS must appear verbatim');
});

test('hazard reading schema uses exactly the hazard taxonomy', () => {
  const { hazardTypes } = json('examples', 'hazard-taxonomy.json');
  const schema = json('agent', 'foundry', 'schemas', 'hazard-reading.json');
  assert.deepEqual(schema.properties.hazards.items.properties.type.enum, hazardTypes);
  assert.deepEqual(schema.properties.imageQuality.enum, ['clear', 'partial', 'poor']);
});

test('Safety Assistant package: manifest, declarative agent, plugin and OpenAPI agree', () => {
  const dir = ['agent', 'm365-copilot', 'appPackage'];
  const manifest = json(...dir, 'manifest.json');
  assert.equal(manifest.manifestVersion, '1.19');
  assert.equal(manifest.id, '${{TEAMS_APP_ID}}');
  const da = json(...dir, manifest.copilotAgents.declarativeAgents[0].file);
  assert.equal(da.version, 'v1.5');
  assert.equal(da.name, 'Safety Assistant');
  assert.deepEqual(da.capabilities.map((c) => c.name).sort(), ['Meetings', 'OneDriveAndSharePoint', 'TeamsMessages']);
  assert.ok(da.conversation_starters.length <= 6);
  assert.ok(da.conversation_starters.some((s) => /Eastside depot this week/.test(s.text)));

  const plugin = json(...dir, da.actions[0].file);
  assert.equal(plugin.schema_version, 'v2.2');
  const openapi = read(...dir, plugin.runtimes[0].spec.url);
  const operations = [...openapi.matchAll(/operationId:\s*(\w+)/g)].map((m) => m[1]).sort();
  assert.deepEqual(plugin.functions.map((f) => f.name).sort(), operations);
  assert.deepEqual([...plugin.runtimes[0].run_for_functions].sort(), operations);
  assert.doesNotMatch(openapi, /^\s+(post|put|patch|delete):/m, 'the register API is read only');
});

test('every agent carries the same emergency message as the code', () => {
  assert.ok(read('agent', 'm365-copilot', 'appPackage', 'instructions.md').includes(EMERGENCY_RESPONSE));
  assert.ok(read('agent', 'copilot-studio', 'agent-instructions.md').includes(EMERGENCY_RESPONSE));
  assert.ok(read('agent', 'copilot-studio', 'topics', 'emergency.yaml').includes(`activity: ${EMERGENCY_RESPONSE}`));
  for (const f of readdirSync(join(root, 'agent', 'behaviors'))) {
    if (/emergency rule/i.test(read('agent', 'behaviors', f))) {
      // The vehicle check adds "Move away from the vehicle" in front; the core message is the same.
      assert.match(read('agent', 'behaviors', f), /call your local emergency number now\. Come back to me when everyone is safe\./i, f);
    }
  }
});

test('Copilot Studio topics map every existing behaviour', () => {
  const readme = read('agent', 'copilot-studio', 'README.md');
  for (const f of readdirSync(join(root, 'agent', 'behaviors'))) assert.ok(readme.includes(`behaviors/${f}`), f);
  for (const channel of ['Microsoft Teams', 'Capture app embed', 'Power Pages']) assert.ok(readme.includes(channel), channel);
});

test('manager alert card template binds only metadata fields', () => {
  const template = read('flows', 'cards', 'manager-alert.json');
  const card = JSON.parse(template);
  assert.equal(card.version, '1.5');
  const bound = new Set([...template.matchAll(/\$\{(\w+)/g)].map((m) => m[1]));
  const allowed = new Set([...MANAGER_CARD_FIELDS, 'headline', 'headlineColor', 'note']);
  for (const name of bound) assert.ok(allowed.has(name), `template binds ${name}`);
  assert.doesNotMatch(template, /\$\{(photo|image|reporter|contact|description|modelReading)/i);
  assert.equal(card.actions[0].verb, VERBS.acknowledge);
});

test('no GUIDs, keys or connection strings anywhere in the repo', () => {
  const guid = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
  const secret = new RegExp(
    ['Account' + 'Key=', 'SharedAccess' + 'Signature=', '-----BEGIN [A-Z ]*PRIVATE ' + 'KEY', '\\bsk-[A-Za-z0-9]{20,}', 'api[_-]?key["\']?\\s*[:=]\\s*["\'][^"\'<$]{8,}'].join('|'),
    'i',
  );
  for (const file of walk(root)) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, guid, relative(root, file));
    assert.doesNotMatch(text, secret, relative(root, file));
  }
});

test('agent, flow, app and fixture email addresses are all fictional contoso.com', () => {
  const files = [
    ...walk(join(root, 'agent')),
    ...walk(join(root, 'flows')),
    ...walk(join(root, 'apps')),
    join(root, 'examples', 'sites.json'),
    join(root, 'examples', 'register.json'),
  ];
  for (const file of files) {
    for (const [address] of readFileSync(file, 'utf8').matchAll(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g)) {
      assert.match(address, /@contoso\.com$/, `${relative(root, file)}: ${address}`);
    }
  }
});

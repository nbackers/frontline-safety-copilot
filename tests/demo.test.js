import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildDemoData, renderDemoData } from '../scripts/build-demo-data.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (...p) => readFileSync(join(root, ...p), 'utf8').replace(/\r\n/g, '\n');
const VIEWS = ['capture', 'register', 'event', 'teams', 'copilot', 'portal'];

test('demo/data.js is up to date with the fixtures (run npm run demo:data)', () => {
  assert.equal(read('demo', 'data.js'), renderDemoData().replace(/\r\n/g, '\n'));
});

test('demo renders all six views and labels every view as an illustrative mock', () => {
  const app = read('demo', 'app.js');
  const html = read('demo', 'index.html');
  assert.match(app, /Illustrative mock rendered from synthetic fixtures - not a product screenshot/);
  for (const view of VIEWS) {
    assert.ok(app.includes(`${view}:`) || app.includes(`'${view}'`), `app.js handles #${view}`);
    assert.ok(html.includes(`#${view}`), `index.html links to #${view}`);
  }
});

test('demo app escapes values before writing HTML', () => {
  const app = read('demo', 'app.js');
  assert.match(app, /function esc\(/);
  assert.doesNotMatch(app, /eval\(|new Function\(/);
});

test('every demo view has a screenshot in docs/screenshots', () => {
  for (const view of VIEWS) assert.ok(existsSync(join(root, 'docs', 'screenshots', `${view}.png`)), `${view}.png`);
});

test('demo data shows the duplicate as a suggestion and the external digest as blocked', () => {
  const data = buildDemoData();
  assert.ok(data.suggestions.length >= 1);
  for (const s of data.suggestions) assert.notEqual(s.autoMerged, true);
  assert.ok(data.digest.blockedExternal);
  assert.equal(data.digest.narrativeIncluded, false);
  assert.ok(data.teams.blocked.reason.length > 0);
});

test('demo data carries no photo URLs or reporter contact details on shared surfaces', () => {
  const data = buildDemoData();
  const shared = JSON.stringify({ teams: data.teams, copilot: data.copilot, digest: data.digest.text });
  assert.doesNotMatch(shared, /0491 ?570 ?15\d/);
  assert.doesNotMatch(shared, /"photoUrl"\s*:/);
});

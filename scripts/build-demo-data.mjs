/**
 * Builds demo/data.js from the synthetic fixtures by running the real guards and pipeline.
 * Nothing in the demo is typed by hand: if a guard changes, the demo changes.
 *
 *   npm run demo:data
 *
 * Deterministic on purpose (no clock, no randomness) so tests/demo.test.js can check that the
 * committed demo/data.js is current.
 */

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

import { runE2EScenario } from '../src/scenarioRunner.js';
import { listEventsForAssistant } from '../src/assistantApi.js';
import { buildWeeklyDigest } from '../src/digest.js';
import { CHANNEL_LABELS, formatWhen } from '../src/cards.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const load = (...p) => JSON.parse(readFileSync(join(root, ...p), 'utf8'));

const TODAY = '2026-12-16';
const THIS_WEEK = { from: '2026-12-14T00:00:00+11:00', to: '2026-12-17T00:00:00+11:00' };

export function buildDemoData() {
  const { procedures } = load('examples', 'procedures.json');
  const { sites, digestRecipients } = load('examples', 'sites.json');
  const register = load('examples', 'register.json').events;

  const scenarios = readdirSync(join(root, 'examples', 'e2e'))
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => ({ file: f, ...load('examples', 'e2e', f) }));

  const results = Object.fromEntries(
    scenarios.map((s) => [s.file.replace(/\.json$/, ''), { scenario: s, result: runE2EScenario(s, { procedures, register, sites }) }]),
  );

  // The register as the safety team sees it on the demo's "today": the fixture register plus
  // every report the scenarios recorded. Duplicates are suggested, never merged.
  const recorded = Object.values(results)
    .filter(({ result }) => result.kind === 'report' && result.status === 'recorded')
    .map(({ result }) => result.record);
  const demoRegister = [...register, ...recorded].sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));

  const suggestions = Object.values(results).flatMap(({ result }) =>
    (result.duplicateSuggestions ?? []).map((s) => ({ newEventId: result.record.id, ...s, status: 'pending' })),
  );

  const emergencies = Object.values(results)
    .filter(({ result }) => result.status === 'stopped')
    .map(({ scenario, result }) => ({
      id: scenario.eventId,
      channel: scenario.channel,
      siteId: scenario.submission.qrSiteId ?? scenario.signedInUser?.siteId,
      at: scenario.now,
      alertStatus: result.alert.status,
      modelCalled: result.modelCalled,
    }));

  const supervisor = { role: 'supervisor', siteIds: ['SITE-EAS'] };
  const eastside = listEventsForAssistant(demoRegister, supervisor, { siteId: 'SITE-EAS', ...THIS_WEEK, procedures, sites });

  const digest = buildWeeklyDigest({
    events: demoRegister,
    sites,
    weekStarting: '2026-12-07T00:00:00+11:00',
    recipients: digestRecipients,
    modelNarrative: results['05-digest-draft-leak'].scenario.modelNarrative,
    procedureIds: procedures.map((p) => p.id),
  });

  const thisWeek = demoRegister.filter((e) => e.occurredOn >= THIS_WEEK.from && e.occurredOn < THIS_WEEK.to);
  const count = (list, key) => list.reduce((acc, e) => ({ ...acc, [key(e)]: (acc[key(e)] ?? 0) + 1 }), {});

  return {
    generatedFrom: 'examples/ via scripts/build-demo-data.mjs',
    today: TODAY,
    sites,
    procedures,
    channelLabels: CHANNEL_LABELS,
    register: demoRegister.map((e) => ({
      id: e.id,
      siteId: e.siteId,
      occurredOn: e.occurredOn,
      when: formatWhen(e.occurredOn),
      channel: e.channel,
      eventType: e.eventType,
      title: e.titleForSharing ?? e.title,
      branch: e.branch,
      hazardTypes: e.hazardTypes,
      procedureIds: e.procedureIds,
      status: e.status ?? 'open',
    })),
    dashboard: {
      period: '14 to 16 Dec 2026',
      total: thisWeek.length,
      bySite: count(thisWeek, (e) => e.siteId),
      byBranch: count(thisWeek, (e) => e.branch),
      byChannel: count(thisWeek, (e) => e.channel),
      pendingDuplicates: suggestions.length,
      emergencies: emergencies.length,
    },
    suggestions,
    emergencies,
    capture: {
      scenario: results['03-manager-card-with-photo'].scenario,
      result: results['03-manager-card-with-photo'].result,
    },
    event: results['03-manager-card-with-photo'].result,
    teams: {
      ready: results['02-contractor-portal-phone-number'].result.alert,
      readyEventId: 'EVT-2026-0415',
      blocked: { eventId: 'EVT-2026-0416', reason: results['03-manager-card-with-photo'].result.alert.reason },
      emergency: results['06-portal-emergency'].result.alert,
    },
    copilot: {
      question: 'What happened at the Eastside depot this week, and which procedures were used?',
      viewer: 'Supervisor, Eastside depot',
      events: eastside.events,
      workIqNote: {
        source: 'Toolbox talk recap, Eastside depot, Mon 14 Dec 2026 (Teams meeting)',
        text: 'Bay 6 corner raised. Spotter at the corner until the convex mirror is fitted. Facilities to quote for the mirror.',
        illustrative: true,
      },
    },
    portal: {
      scenario: results['02-contractor-portal-phone-number'].scenario,
      result: results['02-contractor-portal-phone-number'].result,
    },
    digest: {
      subject: digest.subject,
      to: digest.to,
      narrativeIncluded: digest.narrativeIncluded,
      issues: digest.issues,
      text: digest.text,
      blockedExternal: results['04-digest-external-recipient'].result.error,
    },
  };
}

export function renderDemoData() {
  return `// Generated by scripts/build-demo-data.mjs from the synthetic fixtures. Do not edit by hand.\nwindow.FSC_DEMO = ${JSON.stringify(buildDemoData(), null, 1)};\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(join(root, 'demo', 'data.js'), renderDemoData(), 'utf8');
  console.log('Wrote demo/data.js');
}

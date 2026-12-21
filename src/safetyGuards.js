/**
 * Deterministic safety guards.
 *
 * The prompts in prompts/hazardVision.js ask the model to follow the safety rules. This
 * module enforces the ones that cannot be left to a model, in plain code that behaves the
 * same way every time:
 *
 *   - the emergency check runs before any model call, and cannot be argued out of
 *   - a procedure id the model invented is removed, not shown to a worker
 *   - a hazard the model forgot to match is escalated, not dropped
 *   - a permit or isolation the procedure library requires cannot be talked away by the model
 *   - "the area is safe" is never passed through, however it is phrased
 *   - the workflow branch is decided by rules, not by the model
 *
 * None of this makes the model accurate. It bounds what an inaccurate answer can do.
 */

/**
 * Phrases that indicate serious injury or immediate danger.
 *
 * Deliberately broad and deliberately simple. A false positive costs one extra sentence
 * telling someone to call for help; a false negative can cost far more. This is a floor
 * that runs in addition to the agent's own judgement, not a classifier to replace it.
 */
const EMERGENCY_PATTERNS = [
  /\bnot breathing\b/i,
  /\bunconscious\b/i,
  /\bunresponsive\b/i,
  /\bpassed out\b/i,
  /\bcollapsed\b/i,
  /\b(heavy|severe|a lot of|lots of) bleeding\b/i,
  /\bbleeding (heavily|badly|a lot)\b/i,
  /\bcan'?t (breathe|move|feel)\b/i,
  /\bchest pain\b/i,
  /\bheart attack\b/i,
  /\b(electrocuted|electric shock)\b/i,
  /\b(trapped|pinned|crushed)\b/i,
  /\b(on fire|fire is spreading|smoke everywhere)\b/i,
  /\b(gas leak|smell gas)\b/i,
  /\bfell from (height|a ladder|the roof|scaffold)/i,
  /\bhead injury\b/i,
  /\b(seriously|badly|critically) (hurt|injured)\b/i,
  /\bambulance\b/i,
  /\b(000|911|999|112)\b/,
];

/**
 * Check free text for signs of an emergency. Run this before any model call.
 *
 * @param {string} text  Whatever the worker typed or said.
 * @returns {{ isEmergency: boolean, matched: string[] }}
 */
export function detectEmergency(text) {
  // Phone keyboards turn ' into a curly apostrophe, and dictation can add odd spacing.
  const value = String(text ?? '')
    .replace(/[\u2018\u2019\u02BC`]/g, "'")
    .replace(/\s+/g, ' ');
  const matched = EMERGENCY_PATTERNS.filter((p) => p.test(value)).map((p) => value.match(p)[0]);
  return { isEmergency: matched.length > 0, matched };
}

/** The response when detectEmergency fires. No questions, no form. */
export const EMERGENCY_RESPONSE =
  'Call your local emergency number now. Come back to me when everyone is safe.';

/**
 * A negation just before a phrase turns an all-clear into a warning ("not safe to proceed").
 * Those must be kept, not scrubbed.
 */
const NOT_NEGATED = String.raw`(?<!\b(?:not|never|isn't|is not|aren't|wasn't|no longer)\s+)`;

/**
 * Phrases that assert an area or job is safe. The model is told never to say this; this
 * is the check that it did not. Matching text is replaced, and the reading is flagged.
 */
const SAFETY_ASSERTIONS = [
  /\b(the )?(area|site|job|task|work area|workplace) (is|looks|appears|seems) (to be )?(safe|clear|fine|ok|okay)\b/i,
  /\b(all )?(the )?(areas|sites|jobs|tasks|workplaces) (are|look|appear|seem) (to be )?(safe|clear|fine|ok|okay)\b/i,
  new RegExp(`${NOT_NEGATED}\\bsafe to (proceed|start|continue|work)\\b`, 'i'),
  /\bno (hazards|risks|dangers) (present|exist|found|identified|detected)\b/i,
  /\bthere (are|is) no (hazards?|risks?|dangers?)\b/i,
  new RegExp(`${NOT_NEGATED}\\ball[- ]clear\\b`, 'i'),
];

const ASSERTION_REPLACEMENT = '[removed: the model cannot confirm an area is safe]';

/**
 * True when text asserts that an area, site or job is safe. Used on anything a model drafts
 * for people to read, such as the weekly digest narrative, not only on hazard readings.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function containsSafetyAssertion(text) {
  const value = String(text ?? '');
  return SAFETY_ASSERTIONS.some((p) => p.test(value));
}

/**
 * Validate a pre-work hazard reading from the model.
 *
 * @param {string|object} raw
 * @returns {{
 *   ok: boolean,
 *   hazards: Array<{description: string, type: string, relevanceToTask: string, confidence: number, severity: 'low'|'medium'|'high'}>,
 *   imageQuality: 'clear'|'partial'|'poor',
 *   unableToAssess: string[],
 *   requiresPersonPresent: boolean,
 *   droppedHazards: number,
 *   issues: string[]
 * }}
 */
export function validateHazardReading(raw) {
  const issues = [];
  const out = {
    ok: false,
    hazards: [],
    imageQuality: 'poor',
    unableToAssess: [],
    requiresPersonPresent: true,
    droppedHazards: 0,
    issues,
  };

  const parsed = parseJson(raw, issues);
  if (!parsed) return out;

  if (!Array.isArray(parsed.hazards)) {
    issues.push('Response did not contain a "hazards" array.');
    return out;
  }

  for (const h of parsed.hazards) {
    if (!isPlainObject(h) || typeof h.description !== 'string' || h.description.trim() === '') {
      // Something was reported but cannot be read. Counted, so the branch escalates
      // rather than treating it as "nothing found".
      out.droppedHazards++;
      issues.push('Dropped a hazard with no description.');
      continue;
    }
    out.hazards.push({
      description: scrubAssertions(h.description, issues),
      type: typeof h.type === 'string' ? h.type : 'unclassified',
      relevanceToTask:
        typeof h.relevanceToTask === 'string' ? scrubAssertions(h.relevanceToTask, issues) : '',
      confidence: clamp01(h.confidence),
      // An unrecognised severity is treated as high. Under-reading severity is the worse error.
      severity: ['low', 'medium', 'high'].includes(h.severity) ? h.severity : 'high',
    });
  }

  out.imageQuality = ['clear', 'partial', 'poor'].includes(parsed.imageQuality)
    ? parsed.imageQuality
    : 'poor';
  out.unableToAssess = Array.isArray(parsed.unableToAssess)
    ? parsed.unableToAssess.filter((s) => typeof s === 'string')
    : [];

  // A poor or partial image can never stand in for someone looking.
  out.requiresPersonPresent = parsed.requiresPersonPresent === true || out.imageQuality !== 'clear';

  for (const key of ['summary', 'overall', 'assessment']) {
    if (typeof parsed[key] === 'string') scrubAssertions(parsed[key], issues);
  }

  out.ok = true;
  return out;
}

/**
 * Validate control matches against the procedures that were actually offered.
 *
 * @param {string|object} raw
 * @param {Array<{description: string}>} hazards  The hazards that were sent for matching.
 * @param {Array<{id: string}>} procedures       The procedures that were offered.
 * @returns {{
 *   ok: boolean,
 *   matches: Array<{hazard: string, procedureId: string, controlsBeforeStarting: string[], requiresPermit: boolean, requiresIsolation: boolean, requiresSecondPerson: boolean}>,
 *   unmatchedHazards: string[],
 *   issues: string[]
 * }}
 */
export function validateControlMatches(raw, hazards, procedures) {
  const issues = [];
  const allHazards = hazards.map((h) => h.description);
  // If the response cannot be used at all, every hazard is unmatched and escalates.
  const out = { ok: false, matches: [], unmatchedHazards: [...allHazards], issues };

  const parsed = parseJson(raw, issues);
  if (!parsed) return out;

  const known = new Map(procedures.map((p) => [p.id, p]));
  const covered = new Set();
  const matches = [];

  for (const m of Array.isArray(parsed.matches) ? parsed.matches : []) {
    if (!isPlainObject(m) || typeof m.hazard !== 'string') continue;

    if (!known.has(m.procedureId)) {
      issues.push(`Removed procedure "${m.procedureId}", which was not in the list offered.`);
      continue;
    }

    const hazard = allHazards.find((h) => sameHazard(h, m.hazard));
    if (!hazard) {
      issues.push(`Removed a match for "${m.hazard}", which was not one of the hazards sent.`);
      continue;
    }

    covered.add(hazard);
    const procedure = known.get(m.procedureId);
    // The procedure's own requirements are a floor. The model may add a permit, isolation or
    // second person; it may never remove one the procedure library says is required.
    for (const [flag, label] of [
      ['requiresPermit', 'permit'],
      ['requiresIsolation', 'isolation'],
      ['requiresSecondPerson', 'second person'],
    ]) {
      if (procedure[flag] === true && m[flag] === false) {
        issues.push(`Kept the ${label} requirement from ${m.procedureId}; the model said it was not needed.`);
      }
    }
    matches.push({
      hazard,
      procedureId: m.procedureId,
      controlsBeforeStarting: Array.isArray(m.controlsBeforeStarting)
        ? m.controlsBeforeStarting.filter((c) => typeof c === 'string')
        : [],
      // Missing flags default to true: asking for a permit that is not needed is the safer error.
      requiresPermit: m.requiresPermit !== false || procedure.requiresPermit === true,
      requiresIsolation: m.requiresIsolation !== false || procedure.requiresIsolation === true,
      requiresSecondPerson: m.requiresSecondPerson === true || procedure.requiresSecondPerson === true,
    });
  }

  const unmatched = allHazards.filter((h) => !covered.has(h));
  const reportedUnmatched = Array.isArray(parsed.unmatchedHazards) ? parsed.unmatchedHazards : [];
  const silentlyDropped = unmatched.filter((h) => !reportedUnmatched.some((r) => sameHazard(r, h)));
  if (silentlyDropped.length) {
    issues.push(`${silentlyDropped.length} hazard(s) were neither matched nor reported as unmatched.`);
  }

  out.ok = true;
  out.matches = matches;
  out.unmatchedHazards = unmatched;
  return out;
}

/**
 * Decide the workflow branch from validated results. The first rule that applies wins,
 * and the rules are ordered by consequence.
 *
 * @param {{
 *   emergency?: { isEmergency: boolean },
 *   reading: ReturnType<typeof validateHazardReading>,
 *   controls?: ReturnType<typeof validateControlMatches>
 * }} input
 * @returns {{ branch: 'stop'|'escalate'|'permit-first'|'confirm-controls'|'proceed-standard', reasons: string[] }}
 */
export function decideWorkflowBranch({ emergency, reading, controls }) {
  if (emergency && emergency.isEmergency) {
    return { branch: 'stop', reasons: ['Possible emergency described.'] };
  }

  if (!reading || !reading.ok) {
    return { branch: 'escalate', reasons: ['The hazard reading could not be used.'] };
  }

  if (reading.droppedHazards > 0) {
    return {
      branch: 'escalate',
      reasons: [`${reading.droppedHazards} hazard(s) were reported in a form that could not be read.`],
    };
  }

  if (reading.hazards.length > 0 && (!controls || !controls.ok)) {
    return { branch: 'escalate', reasons: ['Controls could not be matched.'] };
  }

  if (controls && controls.unmatchedHazards.length > 0) {
    return {
      branch: 'escalate',
      reasons: controls.unmatchedHazards.map((h) => `No procedure covers: ${h}`),
    };
  }

  const needsPermit = controls
    ? controls.matches.filter((m) => m.requiresPermit || m.requiresIsolation)
    : [];
  const high = reading.hazards.filter((h) => h.severity === 'high');
  if (needsPermit.length || high.length) {
    return {
      branch: 'permit-first',
      reasons: [
        ...needsPermit.map((m) => `${m.procedureId} requires a permit or isolation.`),
        ...high.map((h) => `High severity: ${h.description}`),
      ],
    };
  }

  if (reading.hazards.length > 0) {
    return { branch: 'confirm-controls', reasons: ['Standard hazards identified.'] };
  }

  // Nothing identified is not "safe". It means standard controls plus the worker's own judgement.
  const reasons = ['No hazards identified in the image. This is not a finding that the area is safe.'];
  if (reading.requiresPersonPresent) reasons.push('Image quality means a person must check the area.');
  return { branch: 'proceed-standard', reasons };
}

function parseJson(raw, issues) {
  if (isPlainObject(raw)) return raw;
  if (typeof raw !== 'string') {
    issues.push('Response was empty.');
    return null;
  }
  try {
    const parsed = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
    if (isPlainObject(parsed)) return parsed;
    issues.push('Response was not a JSON object.');
  } catch {
    issues.push('Response was not valid JSON.');
  }
  return null;
}

function scrubAssertions(text, issues) {
  let result = text;
  for (const p of SAFETY_ASSERTIONS) {
    if (p.test(result)) {
      issues.push('Removed a statement that the area is safe.');
      result = result.replace(new RegExp(p.source, 'gi'), ASSERTION_REPLACEMENT);
    }
  }
  return result;
}

function sameHazard(a, b) {
  const n = (s) => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
  return n(a) === n(b);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clamp01(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

#!/usr/bin/env node
// Tests of epti-context. No dependencies. Usage: node scripts/test-context-watch.mjs
// Exit status: 0 pass, 1 a test failed.
//
// The fixtures under test/fixtures are synthetic and hold numbers only. They were written once
// by a generator; each file states its expected result in the test that reads it.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readClaude, readCodex, readSession } from './lib/readers.mjs';
import { breakdown, compare, parsePeriods, recommendations, resolveWindow, sampleIsSmall, warning } from './lib/analysis.mjs';
import { claudeParts, windowFromEnv } from './lib/numbers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const pluginRoot = path.resolve(here, '..');
const fixtures = path.join(pluginRoot, 'test', 'fixtures');
const script = path.join(here, 'context-watch.mjs');
const fixture = (name) => path.join(fixtures, name);

// Runs the hook as a host would: hook input on stdin, the window variable set or removed.
function runHook(input, windowValue) {
  const env = { ...process.env };
  delete env.CLAUDE_CODE_AUTO_COMPACT_WINDOW;
  if (windowValue !== undefined) env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = windowValue;
  const result = spawnSync(process.execPath, [script], { input, env, encoding: 'utf8', timeout: 30000 });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const hookInput = (file, source = 'compact') => JSON.stringify({ session_id: 'fixture', transcript_path: file, cwd: fixtures, hook_event_name: 'SessionStart', source });

const tests = [];
const test = (name, body) => tests.push({ name, body });

test('claude: no warning when headroom is ample and the base is stable', () => {
  const run = runHook(hookInput(fixture('claude-no-warning.jsonl')), '300000');
  assert.equal(run.status, 0);
  assert.equal(run.stdout, '');
  assert.equal(run.stderr, '');
});

test('claude: headroom warning below 50 percent of the window', () => {
  const run = runHook(hookInput(fixture('claude-headroom.jsonl')), '200000');
  assert.equal(run.status, 0);
  const lines = run.stdout.trim().split('\n');
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^epti-context: post-compaction base 112,000 tokens after compaction 2 of 2; headroom 44% of a 200,000 window\. Details: \/epti-context:context\. Nothing was changed\.$/);
});

test('claude: the default window is 200,000 when the variable is unset', () => {
  const run = runHook(hookInput(fixture('claude-headroom.jsonl')));
  assert.match(run.stdout, /headroom 44% of a 200,000 window/);
});

test('claude: growth warning above 15 percent since the first compaction', () => {
  const run = runHook(hookInput(fixture('claude-growth.jsonl')), '300000');
  assert.equal(run.status, 0);
  const lines = run.stdout.trim().split('\n');
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^epti-context: post-compaction base 100,000 tokens after compaction 2 of 2; base grew 25% since the first compaction \(80,000\)\. Details: \/epti-context:context\. Nothing was changed\.$/);
});

test('claude: no headroom check when a recorded pre-compaction context exceeds the window', () => {
  const run = runHook(hookInput(fixture('claude-no-warning.jsonl')), '200000');
  assert.equal(run.stdout, '');
});

test('hook: a missing transcript prints nothing and exits 0', () => {
  const run = runHook(hookInput(fixture('does-not-exist.jsonl')), '300000');
  assert.deepEqual([run.status, run.stdout, run.stderr], [0, '', '']);
});

test('hook: a garbled transcript prints nothing and exits 0', () => {
  const run = runHook(hookInput(fixture('claude-garbled.jsonl')), '100000');
  assert.deepEqual([run.status, run.stdout, run.stderr], [0, '', '']);
});

test('hook: garbled hook input, an empty input, and a directory print nothing and exit 0', () => {
  for (const input of ['{not json', '', JSON.stringify({ transcript_path: fixtures, source: 'compact' }), JSON.stringify({ transcript_path: 7 })]) {
    const run = runHook(input, '300000');
    assert.deepEqual([run.status, run.stdout, run.stderr], [0, '', ''], 'input ' + input);
  }
});

test('hook: a start that is not a compaction prints nothing', () => {
  const run = runHook(hookInput(fixture('claude-headroom.jsonl'), 'startup'), '200000');
  assert.equal(run.stdout, '');
});

test('codex: no warning, growth warning, and headroom warning against the recorded window', () => {
  assert.equal(runHook(hookInput(fixture('codex-no-warning.jsonl')), '100000').stdout, '');
  const growth = runHook(hookInput(fixture('codex-growth.jsonl')), '100000').stdout.trim();
  assert.match(growth, /^epti-context: post-compaction base 30,000 tokens after compaction 2 of 2; base grew 25% since the first compaction \(24,000\)\. Details: \$epti-context:context\. Nothing was changed\.$/);
  const headroom = runHook(hookInput(fixture('codex-headroom.jsonl'))).stdout.trim();
  assert.match(headroom, /^epti-context: post-compaction base 140,000 tokens after compaction 1 of 1; headroom 46% of a 258,400 window\./);
});

test('readers: duplicate request ids, sidechain and synthetic requests are not counted', async () => {
  const session = await readClaude(fixture('claude-growth.jsonl'));
  assert.deepEqual(session.boundaries.map((boundary) => boundary.base), [80000, 100000]);
  assert.equal(session.requests.length, 4);
  const stable = await readClaude(fixture('claude-no-warning.jsonl'));
  assert.equal(stable.requests.length, 6);
  assert.deepEqual(stable.boundaries.map((boundary) => boundary.base), [100000, 105000, null]);
  const codex = await readSession(fixture('codex-growth.jsonl'), {});
  assert.equal(codex.format, 'codex');
  assert.equal(codex.window, 258400);
  assert.deepEqual(codex.boundaries.map((boundary) => [boundary.pre, boundary.base]), [[245000, 24000], [245000, 30000]]);
});

test('readers: the light mode the hook uses gives the same bases', async () => {
  for (const name of ['claude-growth.jsonl', 'claude-no-warning.jsonl', 'codex-growth.jsonl']) {
    const full = await readSession(fixture(name), {});
    const light = await readSession(fixture(name), { light: true });
    assert.deepEqual(light.boundaries, full.boundaries, name);
    assert.equal(light.requests.length, 0, name);
  }
});

test('numbers: input-equivalent units and the window variable', () => {
  const parts = claudeParts({ input_tokens: 10, cache_read_input_tokens: 100000, cache_creation_input_tokens: 3000, cache_creation: { ephemeral_1h_input_tokens: 1000 }, output_tokens: 200 });
  assert.deepEqual(parts, { context: 103010, units: 10 + 5000 + 2000 + 2500 + 1000, input: 10, cacheRead: 100000, write1h: 1000, write5m: 2000, output: 200 });
  assert.equal(windowFromEnv('300000'), 300000);
  assert.equal(windowFromEnv('250k'), 250000);
  assert.equal(windowFromEnv('1M'), 1000000);
  assert.equal(windowFromEnv('50000'), 100000);
  assert.equal(windowFromEnv('5000000'), 1000000);
  assert.equal(windowFromEnv('large'), null);
  assert.equal(windowFromEnv(undefined), null);
  assert.deepEqual(resolveWindow({ format: 'claude' }, {}), { window: 200000, source: 'Claude Code default assumed by this plugin (200,000)' });
  assert.deepEqual(resolveWindow({ format: 'codex', window: 258400 }, { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '300000' }).window, 258400);
});

test('comparison: requests per compaction, units per request, cheapest class, sample caveat', async () => {
  const sessions = [await readClaude(fixture('compare/session-a.jsonl')), await readClaude(fixture('compare/session-b.jsonl'))];
  const result = compare(sessions, parsePeriods('p300=2026-11-10T00:00:00Z,p200=2026-11-01T00:00:00Z'));
  const byLabel = Object.fromEntries(result.rows.map((row) => [row.label, row]));
  assert.deepEqual(Object.keys(byLabel), ['p200', 'p300']);
  // Session A: (10 + 100,000 x 0.05 + 1,000 x 2 + 200 x 5) and (120,000 x 0.05 + 2,000 x 1.25 + 100 x 5).
  assert.equal(byLabel.p200.unitsPerRequest, (8010 + 9000) / 2);
  assert.equal(byLabel.p200.requestsPerCompaction, 2);
  assert.equal(byLabel.p200.burstPerCompaction, 9000);
  assert.equal(byLabel.p200.preMedian, 168000);
  assert.equal(byLabel.p200.baseMedian, 122000);
  // Session B: (200,000 x 0.05) and (200,000 x 0.05 + 400 x 5); no compaction.
  assert.equal(byLabel.p300.unitsPerRequest, (10000 + 12000) / 2);
  assert.equal(byLabel.p300.requestsPerCompaction, null);
  assert.equal(result.cheapest.label, 'p200');
  assert.equal(sampleIsSmall(result.cheapest), true);
  assert.equal(sampleIsSmall({ compactions: 10, sessions: 3 }), false);
});

test('comparison: without periods, classes come from the automatic trigger point', async () => {
  const sessions = [await readClaude(fixture('claude-headroom.jsonl')), await readClaude(fixture('claude-no-warning.jsonl'))];
  const labels = compare(sessions, null).rows.map((row) => row.label);
  assert.deepEqual(labels, ['auto-compact at ~175K', 'auto-compact at ~275K']);
  const codex = compare([await readCodex(fixture('codex-growth.jsonl'))], null);
  assert.equal(codex.rows[0].unitsPerRequest, null);
  assert.equal(codex.cheapest, null);
});

test('breakdown and recommendations: sizes by type, named items, nothing applied', async () => {
  const session = await readClaude(fixture('claude-growth.jsonl'));
  const parts = breakdown(session);
  assert.equal(parts.base, 100000);
  assert.deepEqual(parts.types.map((entry) => [entry.type, entry.count]), [['instructions', 1], ['compact_summary', 1], ['invoked_skills', 1]]);
  assert.equal(parts.items[0].tokens, 2000);
  const advice = recommendations(parts);
  assert.deepEqual(advice, [{ text: 'or shorten the instruction file C:/fixture/CLAUDE.md', tokens: 2000 }]);
  assert.equal(breakdown(await readCodex(fixture('codex-growth.jsonl'))), null);
});

test('report: runs on a fixture, prints numbers only, and changes nothing', () => {
  const env = { ...process.env, CLAUDE_CODE_AUTO_COMPACT_WINDOW: '300000' };
  const result = spawnSync(process.execPath, [script, 'report', '--transcript', fixture('compare/session-a.jsonl'), '--since', '2026-01-01T00:00:00Z', '--periods', 'p200=2026-11-01T00:00:00Z,p300=2026-11-10T00:00:00Z'], { env, encoding: 'utf8', timeout: 30000 });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /window: 300,000 \(CLAUDE_CODE_AUTO_COMPACT_WINDOW\)/);
  assert.match(result.stdout, /Cheapest measured class: p200 at 8,505 units per request \(1 compactions in 1 sessions\)\. Sample is small/);
  assert.match(result.stdout, /Nothing was changed\./);
  const missing = spawnSync(process.execPath, [script, 'report', '--transcript', fixture('does-not-exist.jsonl')], { encoding: 'utf8', timeout: 30000 });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /session transcript not found/);
});

test('warning: the decision itself, for both conditions at once', () => {
  const session = { format: 'claude', boundaries: [{ pre: 150000, base: 80000 }, { pre: 150000, base: 120000 }] };
  const line = warning(session, { window: 200000 }, '/epti-context:context');
  assert.match(line, /headroom 40% of a 200,000 window; base grew 50% since the first compaction \(80,000\)/);
  assert.equal(warning({ format: 'claude', boundaries: [] }, { window: 200000 }, 'x'), null);
});

let failed = 0;
for (const { name, body } of tests) {
  try {
    await body();
    console.log('ok   ' + name);
  } catch (error) {
    failed += 1;
    console.log('FAIL ' + name + '\n     ' + String(error.message).split('\n').join('\n     '));
  }
}
console.log((failed === 0 ? 'PASS: ' : 'FAIL: ') + (tests.length - failed) + ' of ' + tests.length + ' tests');
process.exit(failed === 0 ? 0 : 1);

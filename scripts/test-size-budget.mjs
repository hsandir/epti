#!/usr/bin/env node
// Regression test for the byte budgets of the language and size gate. No dependencies.
//
// Each case runs the gate on its own work copy of the plugin under the system temporary
// directory; the plugin itself is only read. The work copies are left in place for
// inspection (the test removes nothing) and their parent is printed.
//
// Usage: node scripts/test-size-budget.mjs
// Exit status: 0 every case passed, 1 a case failed.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'epti-size-test-'));
const SKIP_NAMES = new Set(['.git', 'node_modules', 'results']);
const POLICY = path.join('skills', 'policy', 'SKILL.md');
const results = [];

function workCopy(name) {
  const work = path.join(base, name);
  fs.cpSync(root, work, { recursive: true, filter: (source) => !SKIP_NAMES.has(path.basename(source)) });
  return work;
}

function gate(work) {
  const run = spawnSync(process.execPath, [path.join(work, 'scripts', 'check-language.mjs'), work], { encoding: 'utf8' });
  return { status: run.status, output: (run.stdout + run.stderr).trim() };
}

function record(name, checks) {
  const failed = checks.filter(([, ok]) => !ok).map(([what]) => what);
  results.push({ name, failed });
  console.log((failed.length === 0 ? 'PASS ' : 'FAIL ') + name + (failed.length ? ': ' + failed.join('; ') : ''));
}

// Appends text to the first line of a file that starts with the given prefix.
function growLine(file, prefix, text) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const index = lines.findIndex((line) => line.startsWith(prefix));
  if (index === -1) throw new Error('no line starting with ' + prefix + ' in ' + file);
  lines[index] += text;
  fs.writeFileSync(file, lines.join('\n'));
}

const twoThousandWords = ' the'.repeat(2000);

// 1. The plugin as it is passes the gate.
{
  const run = gate(workCopy('unchanged'));
  record('unchanged plugin passes', [['gate exits 0 (got ' + run.status + ')', run.status === 0]]);
}

// 2. One policy line grown by 2,000 copies of a word in the vocabulary. The line count is unchanged.
{
  const work = workCopy('policy-line-grown');
  growLine(path.join(work, POLICY), 'Read ', twoThousandWords);
  const run = gate(work);
  record('policy line grown by 2,000 words fails', [
    ['gate exits 1 (got ' + run.status + ')', run.status === 1],
    ['the failure names the policy budget', run.output.includes('over budget: skills/policy/SKILL.md')],
  ]);
}

// 3. One skill description grown by 2,000 copies of a word in the vocabulary.
{
  const work = workCopy('description-grown');
  growLine(path.join(work, 'skills', 'fast', 'SKILL.md'), 'description:', twoThousandWords);
  const run = gate(work);
  record('skill description grown by 2,000 words fails', [
    ['gate exits 1 (got ' + run.status + ')', run.status === 1],
    ['the failure names the description budget', run.output.includes('over budget: epti skill descriptions')],
  ]);
}

// 4. A description moved to a block scalar, where a one-line reader would see none of it.
{
  const work = workCopy('description-block');
  const file = path.join(work, 'skills', 'fast', 'SKILL.md');
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const index = lines.findIndex((line) => line.startsWith('description:'));
  lines.splice(index, 1, 'description: >', '  ' + lines[index].slice('description:'.length).trim());
  fs.writeFileSync(file, lines.join('\n'));
  const run = gate(work);
  record('description on more than one line fails', [
    ['gate exits 1 (got ' + run.status + ')', run.status === 1],
    ['the failure names the description', run.output.includes('description of skills/fast/SKILL.md is not on one line')],
  ]);
}

// 5. The e2e skill description grown: it counts against the epti budget of 1,500 bytes.
{
  const work = workCopy('e2e-description-grown');
  growLine(path.join(work, 'skills', 'e2e', 'SKILL.md'), 'description:', ' the'.repeat(400));
  const run = gate(work);
  record('e2e description grown past the epti budget fails', [
    ['gate exits 1 (got ' + run.status + ')', run.status === 1],
    ['the failure names the epti budget', run.output.includes('over budget: epti skill descriptions')],
  ]);
}

// 6. The epti-context description grown: the separate plugin has its own budget of 220 bytes.
{
  const work = workCopy('context-description-grown');
  growLine(path.join(work, 'epti-context', 'skills', 'context', 'SKILL.md'), 'description:', ' the'.repeat(400));
  const run = gate(work);
  record('epti-context description grown past its budget fails', [
    ['gate exits 1 (got ' + run.status + ')', run.status === 1],
    ['the failure names the epti-context budget', run.output.includes('over budget: epti-context skill descriptions')],
  ]);
}

// 7. The policy grown past 6,000 bytes by one added line.
{
  const work = workCopy('policy-over-budget');
  fs.appendFileSync(path.join(work, POLICY), 'the' + ' the'.repeat(1500) + '\n');
  const run = gate(work);
  record('policy over 6,000 bytes fails', [
    ['gate exits 1 (got ' + run.status + ')', run.status === 1],
    ['the failure names the policy budget', run.output.includes('over budget: skills/policy/SKILL.md')],
  ]);
}

{
  const work = workCopy('invalid-icon');
  fs.writeFileSync(path.join(work, '.claude-plugin', 'icon.png'), 'invalid');
  const run = gate(work);
  record('invalid listing icon fails', [
    ['gate exits 1', run.status === 1],
    ['the failure names the icon', run.output.includes('invalid listing icon: .claude-plugin/icon.png')],
  ]);
}

console.log('work copies left in ' + base);
const failed = results.filter((result) => result.failed.length > 0).length;
if (failed > 0) {
  console.error('FAIL: ' + failed + ' of ' + results.length + ' case(s)');
  process.exit(1);
}
console.log('PASS: ' + results.length + ' case(s)');

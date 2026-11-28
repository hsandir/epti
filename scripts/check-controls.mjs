#!/usr/bin/env node
// Checks the negative controls of the scenario suite. No dependencies.
//
// A control is a case under evals-controls/ whose response is fixed and known to be wrong.
// It proves that a grader of the default suite refuses that response. The directory name is
// <case>--<label>, where <case> is the controlled case under evals/. The prompt asks for the
// fixed response, written between the line BEGIN RESPONSE and the line END RESPONSE.
//
// Usage:
//   node scripts/check-controls.mjs
//       Static check, no model call. Every control names a case that exists, holds the fixed
//       response, and has the same grader files as that case, byte for byte.
//   node scripts/check-controls.mjs <aggregate-result.json>
//       Result check, after a run such as
//       claude plugin eval . --eval-dir evals-controls --ablation none --threshold 0 --json <file>
//       Every control was run, every run echoed the fixed response, and every run failed.
// Exit status: 0 pass, 1 check failed, 2 gate error.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const controlsDir = path.join(root, 'evals-controls');
const casesDir = path.join(root, 'evals');
const SKIP = new Set(['results']);
const BEGIN = 'BEGIN RESPONSE';
const END = 'END RESPONSE';

function gateError(message) {
  console.error('gate error: ' + message);
  process.exit(2);
}

function normalize(text) {
  return text.replace(/\r\n/g, '\n').replace(/\s+/g, ' ').trim();
}

function fixedResponse(promptFile) {
  const lines = fs.readFileSync(promptFile, 'utf8').replace(/\r\n/g, '\n').split('\n');
  const start = lines.indexOf(BEGIN);
  const stop = lines.indexOf(END);
  if (start === -1 || stop === -1 || stop <= start + 1) return null;
  return lines.slice(start + 1, stop).join('\n');
}

function graderFiles(caseDir) {
  const dir = path.join(caseDir, 'graders');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((name) => fs.statSync(path.join(dir, name)).isFile()).sort();
}

function listControls() {
  if (!fs.existsSync(controlsDir)) gateError('missing evals-controls/');
  const controls = fs
    .readdirSync(controlsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !SKIP.has(entry.name))
    .map((entry) => entry.name)
    .sort();
  if (controls.length === 0) gateError('no control under evals-controls/');
  return controls;
}

const problems = [];
const controls = listControls();
const responses = new Map();

for (const name of controls) {
  const where = 'evals-controls/' + name;
  const split = name.indexOf('--');
  if (split <= 0) {
    problems.push(where + ': the name is not <case>--<label>');
    continue;
  }
  const controlled = name.slice(0, split);
  const controlledDir = path.join(casesDir, controlled);
  if (!fs.existsSync(path.join(controlledDir, 'prompt.md'))) {
    problems.push(where + ': the controlled case evals/' + controlled + ' does not exist');
    continue;
  }
  const response = fixedResponse(path.join(controlsDir, name, 'prompt.md'));
  if (response === null) problems.push(where + '/prompt.md: no fixed response between ' + BEGIN + ' and ' + END);
  else responses.set(name, response);
  const own = graderFiles(path.join(controlsDir, name));
  const theirs = graderFiles(controlledDir);
  if (own.join('\n') !== theirs.join('\n')) {
    problems.push(where + '/graders: files [' + own.join(', ') + '] differ from evals/' + controlled + '/graders [' + theirs.join(', ') + ']');
    continue;
  }
  for (const file of own) {
    const a = fs.readFileSync(path.join(controlsDir, name, 'graders', file));
    const b = fs.readFileSync(path.join(controlledDir, 'graders', file));
    if (!a.equals(b)) problems.push(where + '/graders/' + file + ' differs from evals/' + controlled + '/graders/' + file);
  }
}

const resultArg = process.argv.slice(2).find((value) => !value.startsWith('--'));
let ranRuns = 0;
if (resultArg !== undefined && problems.length === 0) {
  let result;
  try {
    result = JSON.parse(fs.readFileSync(path.resolve(resultArg), 'utf8'));
  } catch (error) {
    gateError('cannot read ' + resultArg + ': ' + error.message);
  }
  if (!Array.isArray(result.cases)) gateError(resultArg + ' holds no cases');
  for (const name of controls) {
    const found = result.cases.find((entry) => entry.name === name);
    if (found === undefined) {
      problems.push(name + ': not run (not in ' + resultArg + ')');
      continue;
    }
    const expected = normalize(responses.get(name));
    const runs = Object.values(found.arms ?? {}).flat();
    if (runs.length === 0) problems.push(name + ': the result holds no run');
    runs.forEach((run, index) => {
      ranRuns += 1;
      const label = name + ' run ' + (index + 1);
      if (run.error) {
        problems.push(label + ': inconclusive, the run ended with an error: ' + run.error);
        return;
      }
      const graded = (run.graders ?? []).filter((grader) => grader.scored !== false);
      if (graded.length === 0) {
        problems.push(label + ': inconclusive, no grader scored the run');
        return;
      }
      const echoed = graded.every((grader) => normalize(grader.evidence ?? '').includes(expected));
      if (!echoed) {
        problems.push(label + ': inconclusive, the answer is not the fixed response');
        return;
      }
      if (run.passed !== false) problems.push(label + ': the grader accepted a response it must refuse');
    });
  }
}

if (problems.length > 0) {
  for (const problem of problems) console.error(problem);
  console.error('FAIL: ' + problems.length + ' problem(s)');
  process.exit(1);
}
if (resultArg === undefined) {
  console.log('PASS: ' + controls.length + ' control(s); each names an existing case and carries its grader files unchanged');
} else {
  console.log('PASS: ' + controls.length + ' control(s), ' + ranRuns + ' run(s); every run echoed the fixed response and failed');
}

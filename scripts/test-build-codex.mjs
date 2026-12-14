#!/usr/bin/env node
// Regression test for the Codex build: the normal build converges, it never reaches outside its
// output directories, and it maps each host difference as build-codex.mjs documents. No dependencies.
//
// Each case runs on its own work copy of scripts/, skills/, codex/ and epti-context/ under the system
// temporary directory; the plugin itself is only read. The work copies are left in place
// for inspection (the test removes nothing) and their parent is printed.
//
// Usage: node scripts/test-build-codex.mjs
// Exit status: 0 every case passed, 1 a case failed.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'epti-build-test-'));
const results = [];

function workCopy(name) {
  const work = path.join(base, name);
  for (const part of ['scripts', 'skills', 'codex', 'epti-context']) {
    fs.cpSync(path.join(root, part), path.join(work, part), { recursive: true });
  }
  return work;
}

function build(work, ...args) {
  const run = spawnSync(process.execPath, [path.join(work, 'scripts', 'build-codex.mjs'), ...args], { encoding: 'utf8' });
  return { status: run.status, output: (run.stdout + run.stderr).trim() };
}

function record(name, checks) {
  const failed = checks.filter(([, ok]) => !ok).map(([what]) => what);
  results.push({ name, failed });
  console.log((failed.length === 0 ? 'PASS ' : 'FAIL ') + name + (failed.length ? ': ' + failed.join('; ') : ''));
}

function listAll(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { recursive: true }).map(String).sort();
}

// 1. A generated file that the source no longer produces is removed by the normal build.
{
  const work = workCopy('retired-file');
  const probe = path.join(work, 'codex', 'skills', 'audit', 'references', 'retired-probe.md');
  fs.writeFileSync(probe, 'retired probe\n');
  const before = build(work, '--check');
  const made = build(work);
  const after = build(work, '--check');
  record('retired generated file is removed', [
    ['check before the build exits 1 (got ' + before.status + ')', before.status === 1],
    ['build exits 0 (got ' + made.status + ')', made.status === 0],
    ['check after the build exits 0 (got ' + after.status + ')', after.status === 0],
    ['the retired file is gone', !fs.existsSync(probe)],
  ]);
}

// 2. A renamed source file: the old generated name goes, the new one is written.
{
  const work = workCopy('renamed-file');
  const sourceRefs = path.join(work, 'skills', 'audit', 'references');
  const outputRefs = path.join(work, 'codex', 'skills', 'audit', 'references');
  fs.renameSync(path.join(sourceRefs, 'rt.md'), path.join(sourceRefs, 'rt-renamed.md'));
  const made = build(work);
  const after = build(work, '--check');
  record('renamed source file is rebuilt under its new name only', [
    ['build exits 0 (got ' + made.status + ')', made.status === 0],
    ['check after the build exits 0 (got ' + after.status + ')', after.status === 0],
    ['the old generated name is gone', !fs.existsSync(path.join(outputRefs, 'rt.md'))],
    ['the new generated name exists', fs.existsSync(path.join(outputRefs, 'rt-renamed.md'))],
  ]);
}

// 3. A renamed source directory: the old generated directory is removed once empty.
{
  const work = workCopy('renamed-directory');
  fs.renameSync(path.join(work, 'skills', 'status'), path.join(work, 'skills', 'state'));
  const made = build(work);
  const after = build(work, '--check');
  record('renamed source directory leaves no empty generated directory', [
    ['build exits 0 (got ' + made.status + ')', made.status === 0],
    ['check after the build exits 0 (got ' + after.status + ')', after.status === 0],
    ['the old generated directory is gone', !fs.existsSync(path.join(work, 'codex', 'skills', 'status'))],
    ['the new generated file exists', fs.existsSync(path.join(work, 'codex', 'skills', 'state', 'SKILL.md'))],
  ]);
}

// 4. codex/skills is a link to a directory elsewhere: the build refuses and touches nothing there.
{
  const work = workCopy('linked-output');
  const outside = path.join(base, 'linked-output-elsewhere');
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'keep.md'), 'not generated\n');
  const skills = path.join(work, 'codex', 'skills');
  fs.renameSync(skills, path.join(work, 'codex', 'skills-moved'));
  fs.symlinkSync(outside, skills, 'junction');
  const outsideBefore = listAll(outside);
  const made = build(work);
  record('linked codex/skills is refused', [
    ['build exits 2 (got ' + made.status + ')', made.status === 2],
    ['the directory elsewhere is unchanged', listAll(outside).join('\n') === outsideBefore.join('\n')],
    ['the file elsewhere is intact', fs.readFileSync(path.join(outside, 'keep.md'), 'utf8') === 'not generated\n'],
  ]);
}

// 5. A link inside codex/skills: the build refuses before it writes or removes anything.
{
  const work = workCopy('link-inside-output');
  const outside = path.join(base, 'link-inside-output-elsewhere');
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'keep.md'), 'not generated\n');
  fs.symlinkSync(outside, path.join(work, 'codex', 'skills', 'audit', 'linked'), 'junction');
  const probe = path.join(work, 'codex', 'skills', 'audit', 'references', 'retired-probe.md');
  fs.writeFileSync(probe, 'retired probe\n');
  const made = build(work);
  record('link inside codex/skills is refused', [
    ['build exits 2 (got ' + made.status + ')', made.status === 2],
    ['the file elsewhere is intact', fs.readFileSync(path.join(outside, 'keep.md'), 'utf8') === 'not generated\n'],
    ['nothing was removed before the refusal', fs.existsSync(probe)],
  ]);
}

// 6. The e2e_gate setting: the Codex copy states the fixed value auto and why, and keeps no setting token.
{
  const work = workCopy('e2e-gate-mapping');
  const made = build(work);
  const e2e = fs.readFileSync(path.join(work, 'codex', 'skills', 'e2e', 'SKILL.md'), 'utf8');
  const policy = fs.readFileSync(path.join(work, 'codex', 'skills', 'policy', 'SKILL.md'), 'utf8');
  const note = 'This host offers no plugin settings, so the configured E2E gate is always `auto`.';
  record('e2e_gate maps to auto in the Codex copy', [
    ['build exits 0 (got ' + made.status + ')', made.status === 0],
    ['the e2e skill states the gate note', e2e.includes(note)],
    ['the policy states the gate note', policy.includes(note)],
    ['no setting token is left', !/user_config/.test(e2e + policy)],
    ['the e2e entry point uses the Codex prefix', policy.includes('$epti:e2e') && !policy.includes('/epti:e2e')],
  ]);
}

// Host settings are available at invocation, before a reference file is read.
{
  const work = workCopy('entry-settings');
  const made = build(work);
  const checks = [['build exits 0', made.status === 0]];
  for (const [skill, keys] of Object.entries({
    policy:['default_profile','e2e_gate'], audit:['default_profile'], status:['default_profile','e2e_gate'], e2e:['e2e_gate'],
  })) {
    const entry = fs.readFileSync(path.join(work,'skills',skill,'SKILL.md'),'utf8');
    const workflow = fs.readFileSync(path.join(work,'skills',skill,'references','workflow.md'),'utf8');
    const codex = fs.readFileSync(path.join(work,'codex','skills',skill,'SKILL.md'),'utf8');
    for (const key of keys) checks.push([skill+' entry carries '+key, entry.includes('${user_config.'+key+'}')]);
    checks.push([skill+' references use the entry settings', !workflow.includes('user_config.')]);
    checks.push([skill+' Codex entry has the fixed default', codex.includes('`auto`') && !codex.includes('user_config.')]);
  }
  record('host settings are bound in skill entries',checks);
}

// 7. The epti-context skill: the report runs with --host codex from a path inside the plugin.
{
  const work = workCopy('epti-context-build');
  const made = build(work);
  const after = build(work, '--check');
  const skill = fs.readFileSync(path.join(work, 'epti-context', 'codex', 'skills', 'context', 'SKILL.md'), 'utf8');
  record('epti-context skill is built for Codex', [
    ['build exits 0 (got ' + made.status + ')', made.status === 0],
    ['check after the build exits 0 (got ' + after.status + ')', after.status === 0],
    ['the command reads the session from the host', skill.includes('report --host codex\n') && !skill.includes('--view model') && skill.includes('../../../runtime/context-watch.mjs')],
    ['the selection and path instructions are present', skill.includes('Expand the script to an absolute path from this skill directory') && /all (?:Markdown )?tables/.test(skill) && skill.includes('local handoff') && skill.includes('--transcript FILE')],
    ['no Claude token is left', !/CLAUDE_|\$\{|\/epti-context:/.test(skill)],
  ]);
}

console.log('work copies left in ' + base);
const failed = results.filter((result) => result.failed.length > 0).length;
if (failed > 0) {
  console.error('FAIL: ' + failed + ' of ' + results.length + ' case(s)');
  process.exit(1);
}
console.log('PASS: ' + results.length + ' case(s)');

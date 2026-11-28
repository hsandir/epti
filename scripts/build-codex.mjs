#!/usr/bin/env node
// Builds the Codex copy of the skills of each plugin in this folder from its one source tree.
//
//   Plugin        Source                  Output (read by the Codex package)
//   epti          skills/                 codex/skills/               (.codex-plugin/plugin.json)
//   epti-context  epti-context/skills/    epti-context/codex/skills/  (epti-context/.codex-plugin/plugin.json)
//
// The two hosts differ in three ways that reach the skill text:
//   1. Claude substitutes ${CLAUDE_SKILL_DIR}, ${CLAUDE_PLUGIN_ROOT} and ${CLAUDE_SESSION_ID};
//      Codex substitutes nothing, so the Codex copy uses paths relative to the directory that holds
//      each SKILL.md, and leaves the session to the script (see SESSION_NOTE).
//   2. Claude has the plugin settings default_profile (${user_config.default_profile}) and e2e_gate
//      (${user_config.e2e_gate}); Codex has none, so the Codex copy states the fixed default auto
//      for each and says why.
//   3. Claude starts a plugin skill with /epti:name or /epti-context:name; Codex starts it with
//      $epti:name or $epti-context:name.
// Every other byte is copied unchanged. A host token left in the output fails the build.
//
// The build converges: after writing, it removes every file under each output directory that the
// source no longer produces (a retired or renamed source file), then every directory left empty
// there. Every file under an output directory is generated output of this script and nothing
// else, so removing a stale one there rewrites the script's own output; it deletes no one's work.
// It never removes anything outside the output directories. It refuses, before it writes or
// removes anything, when a directory on the way from the plugin root to an output directory is a
// link or does not resolve to its place under the plugin root, and when an output directory holds
// an entry that is not a plain file or directory.
//
// Usage:
//   node scripts/build-codex.mjs          write each output directory and remove its stale files
//   node scripts/build-codex.mjs --check  exit 1 when an output directory differs from a fresh build
// Exit status: 0 pass, 1 check failed or build error, 2 refused.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checkOnly = process.argv.includes('--check');

const PATH_NOTE = 'Paths in this skill are relative to the directory that holds this SKILL.md.';
const PROFILE_NOTE = 'This host offers no plugin settings, so the configured default profile is always `auto`.';
const E2E_NOTE = 'This host offers no plugin settings, so the configured E2E gate is always `auto`.';
const SESSION_NOTE = 'The script selects the exact CODEX_THREAD_ID in the current project, or its only candidate when no thread id is set. Use --transcript to resolve ambiguity.';

// Each entry: [text in the source, text in the Codex copy, note placed under the top heading].
const SHARED_REPLACEMENTS = [
  ['${CLAUDE_SKILL_DIR}/', '', PATH_NOTE],
  ['`${user_config.default_profile}`', '`auto`', PROFILE_NOTE],
  ['`${user_config.e2e_gate}`', '`auto`', E2E_NOTE],
  ['/epti-context:', '$epti-context:', null],
  ['/epti:', '$epti:', null],
];

const TARGETS = [
  {
    name: 'epti',
    source: 'skills',
    output: 'codex/skills',
    replacements: [
      ['${CLAUDE_PLUGIN_ROOT}/skills/policy/SKILL.md', '../policy/SKILL.md', PATH_NOTE],
      ['${CLAUDE_PLUGIN_ROOT}/.claude-plugin/plugin.json', '../../../.codex-plugin/plugin.json', PATH_NOTE],
      ...SHARED_REPLACEMENTS,
    ],
  },
  {
    name: 'epti-context',
    source: 'epti-context/skills',
    output: 'epti-context/codex/skills',
    replacements: [
      [' --session ${CLAUDE_SESSION_ID}', ' --host codex', SESSION_NOTE],
      ['${CLAUDE_PLUGIN_ROOT}/scripts/', '../../../scripts/', PATH_NOTE],
      ['${CLAUDE_PLUGIN_ROOT}/.claude-plugin/plugin.json', '../../../.codex-plugin/plugin.json', PATH_NOTE],
      ...SHARED_REPLACEMENTS,
    ],
  },
];

const LEFTOVER = [/\$\{/, /CLAUDE_/, /user_config/, /\/epti:/, /\/epti-context:/];

function listFiles(directory, found = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) listFiles(full, found);
    else found.push(full);
  }
  return found;
}

function convert(text, replacements) {
  let result = text;
  const notes = [];
  for (const [from, to, note] of replacements) {
    if (!result.includes(from)) continue;
    if (note !== null && !notes.includes(note)) notes.push(note);
    result = result.split(from).join(to);
  }
  if (notes.length > 0) {
    const lines = result.split('\n');
    const heading = lines.findIndex((line) => line.startsWith('# '));
    if (heading === -1) throw new Error('no top heading to place the host notes under');
    lines.splice(heading + 1, 0, '', ...notes);
    result = lines.join('\n');
  }
  return result;
}

function build(target) {
  const sourceDir = path.join(root, target.source);
  if (!fs.existsSync(sourceDir)) throw new Error('missing source directory ' + target.source);
  const files = new Map();
  for (const full of listFiles(sourceDir)) {
    const relative = path.relative(sourceDir, full).split(path.sep).join('/');
    const text = convert(fs.readFileSync(full, 'utf8'), target.replacements);
    for (const pattern of LEFTOVER) {
      if (pattern.test(text)) throw new Error('host token left in ' + target.output + '/' + relative + ': ' + pattern);
    }
    files.set(relative, text);
  }
  return files;
}

function refuse(message) {
  console.error('refused: ' + message + '; nothing was written or removed');
  process.exit(2);
}

function relativeName(target, full) {
  return target.output + '/' + path.relative(path.join(root, target.output), full).split(path.sep).join('/');
}

// Every directory from the plugin root down to the output directory must be a real directory at
// its expected place, never a link.
function checkOutputLocation(target) {
  const realRoot = fs.realpathSync.native(root);
  const parts = target.output.split('/');
  for (let depth = 1; depth <= parts.length; depth += 1) {
    const name = parts.slice(0, depth).join('/');
    const directory = path.join(root, ...parts.slice(0, depth));
    const stat = fs.lstatSync(directory, { throwIfNoEntry: false });
    if (stat === undefined) continue;
    if (stat.isSymbolicLink() || !stat.isDirectory()) refuse(name + ' is not a plain directory');
    const wanted = path.join(realRoot, ...parts.slice(0, depth));
    if (path.relative(wanted, fs.realpathSync.native(directory)) !== '') refuse(name + ' does not resolve to ' + wanted);
  }
}

// Lists an output directory. Refuses on any entry that is not a plain file or directory.
function listOutput(target) {
  const outputDir = path.join(root, target.output);
  const files = [];
  const directories = [];
  if (!fs.existsSync(outputDir)) return { files, directories };
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        directories.push(full);
        walk(full);
      } else if (entry.isFile()) files.push(full);
      else refuse(relativeName(target, full) + ' is not a plain file or directory');
    }
  };
  walk(outputDir);
  return { files, directories };
}

function insideOutput(target, full) {
  const relative = path.relative(path.join(root, target.output), full);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

let built;
try {
  built = TARGETS.map((target) => ({ target, expected: build(target) }));
} catch (error) {
  console.error('build error: ' + error.message);
  process.exit(1);
}
for (const { target } of built) checkOutputLocation(target);
const plans = built.map((entry) => ({ ...entry, present: listOutput(entry.target) }));

if (checkOnly) {
  const problems = [];
  for (const { target, expected, present } of plans) {
    const outputDir = path.join(root, target.output);
    const actual = present.files.map((full) => path.relative(outputDir, full).split(path.sep).join('/'));
    for (const relative of actual) {
      if (!expected.has(relative)) problems.push('extra: ' + target.output + '/' + relative);
    }
    for (const [relative, text] of expected) {
      const file = path.join(outputDir, relative);
      if (!fs.existsSync(file)) problems.push('missing: ' + target.output + '/' + relative);
      else if (fs.readFileSync(file, 'utf8') !== text) problems.push('stale: ' + target.output + '/' + relative);
    }
  }
  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    console.error('FAIL: run node scripts/build-codex.mjs');
    process.exit(1);
  }
  console.log('PASS: ' + plans.map(({ target, expected }) => target.output + ' matches a fresh build (' + expected.size + ' files)').join('; '));
} else {
  const summary = [];
  for (const { target, expected, present } of plans) {
    const outputDir = path.join(root, target.output);
    for (const [relative, text] of expected) {
      const file = path.join(outputDir, relative);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    }
    let removed = 0;
    for (const full of present.files) {
      const relative = path.relative(outputDir, full).split(path.sep).join('/');
      if (expected.has(relative)) continue;
      if (!insideOutput(target, full)) refuse(full + ' is outside ' + target.output);
      fs.unlinkSync(full);
      removed += 1;
      console.log('removed stale generated file ' + relativeName(target, full));
    }
    const deepestFirst = [...present.directories].sort((a, b) => b.split(path.sep).length - a.split(path.sep).length);
    for (const directory of deepestFirst) {
      if (!insideOutput(target, directory) || fs.readdirSync(directory).length > 0) continue;
      fs.rmdirSync(directory);
      console.log('removed empty directory ' + relativeName(target, directory));
    }
    summary.push(target.output + ' (' + expected.size + ' files, ' + removed + ' stale removed)');
  }
  console.log('built ' + summary.join('; '));
}

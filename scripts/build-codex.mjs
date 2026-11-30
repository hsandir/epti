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
      ['${CLAUDE_PLUGIN_ROOT}/runtime/', '../../../runtime/', PATH_NOTE],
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
      ['Expand the script to its absolute plugin path.', 'Expand the script to an absolute path from this skill directory.', null],
      ['--host claude', '--host codex', null],
      ['${CLAUDE_PLUGIN_ROOT}/runtime/', '../../../runtime/', null],
      ['${CLAUDE_PLUGIN_ROOT}/scripts/', '../../../scripts/', PATH_NOTE],
      ['${CLAUDE_PLUGIN_ROOT}/.claude-plugin/plugin.json', '../../../.codex-plugin/plugin.json', PATH_NOTE],
      ...SHARED_REPLACEMENTS,
    ],
  },
];

import { createHash } from 'node:crypto';

const LEFTOVER = [/\$\{/, /CLAUDE_/, /user_config/, /\/epti:/, /\/epti-context:/];

function listFiles(directory, found = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) listFiles(full, found);
    else if (entry.isFile()) found.push(full);
    else refuse('unexpected source file type: '+full);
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
  throw Object.assign(new Error(message), { exitCode: 2 });
}

const transaction = path.join(root, '.epti-codex-transaction');
const hash = data => createHash('sha256').update(data).digest('hex');
const stat = file => fs.lstatSync(file, {throwIfNoEntry:false});

function plainDirectory(directory) {
  let parent = root;
  for (const component of path.relative(root, directory).split(path.sep)) {
    parent = path.join(parent, component);
    const entry = stat(parent);
    if (entry && (!entry.isDirectory() || path.relative(fs.realpathSync.native(parent),
        path.join(fs.realpathSync.native(root),path.relative(root,parent))) !== '')) refuse('unsafe directory: '+parent);
  }
}

function inventory(directory) {
  plainDirectory(directory);
  if (!stat(directory)) return null;
  const tree = new Map();
  function walk(dir) {
    for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
      const file = path.join(dir,entry.name);
      const name = path.relative(directory,file).split(path.sep).join('/');
      if (entry.isDirectory()) {
        tree.set(name,'directory');
        walk(file);
      } else if (entry.isFile()) tree.set(name,hash(fs.readFileSync(file)));
      else refuse('unexpected file type: '+file);
    }
  }
  walk(directory);
  return tree;
}

function fingerprint(tree) {
  if (tree === null) return null;
  return hash(JSON.stringify([...tree].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0)));
}

function plan(target) {
  plainDirectory(path.join(root,target.source));
  const files = build(target);
  const expected = new Map();
  for (const [file,text] of files) {
    expected.set(file, hash(text));
    let dir = path.posix.dirname(file);
    while (dir !== '.') {
      expected.set(dir,'directory');
      dir = path.posix.dirname(dir);
    }
  }
  const current = inventory(path.join(root,target.output));
  const problems = [];
  if (!current) problems.push('missing: '+target.output);
  for (const [name,type] of expected) {
    const found = current?.get(name);
    if (found === type) continue;
    const reason = !found ? 'missing' : type === 'directory' || found === 'directory' ? 'GENERATED_TYPE_MISMATCH' : 'stale';
    problems.push(reason+': '+target.output+'/'+name);
  }
  for (const name of current?.keys() ?? []) if (!expected.has(name)) problems.push('extra: '+target.output+'/'+name);
  return {target, files, expected, problems, previous:fingerprint(current), next:fingerprint(expected)};
}

function metadata(file) {
  const entry = stat(file);
  if (!entry?.isFile() || entry.size > 4096) refuse('invalid generation metadata: '+file);
  return JSON.parse(fs.readFileSync(file,'utf8'));
}

function liveOwner(pid) {
  if (!Number.isSafeInteger(pid) || pid < 1) refuse('invalid generation owner');
  try { process.kill(pid,0); return true; }
  catch (error) { if (error.code === 'ESRCH') return false; throw error; }
}

function publish(resuming) {
  plainDirectory(transaction);
  const journal = metadata(path.join(transaction,'generation.json'));
  if (journal.tool !== 'epti-codex-skills-v1' || journal.outputs?.length !== TARGETS.length) refuse('unknown build generation');
  const names = fs.readdirSync(transaction);
  const leases = names.filter(n => /^owner-[1-9][0-9]*\.json$/.test(n)).length;
  const owned = new Set(['generation.json']);
  let owner = journal.pid;
  for (let i=1;i<=leases;i++) {
    const lease = 'owner-'+i+'.json';
    owner = metadata(path.join(transaction,lease));
    owned.add(lease);
  }
  if (resuming && liveOwner(owner)) refuse('another build owns the generation');
  const states = TARGETS.map(({output},i) => {
    const previous = path.join(transaction,'old-'+i);
    const staged = path.join(transaction,'new-'+i);
    owned.add('old-'+i); owned.add('new-'+i);
    const manifest = journal.outputs[i];
    if (manifest.output !== output || !/^[0-9a-f]{64}$/.test(manifest.next) ||
        manifest.previous !== null && !/^[0-9a-f]{64}$/.test(manifest.previous)) refuse('invalid output manifest');
    const dest = path.join(root,output);
    const old = fingerprint(inventory(previous));
    const candidate = fingerprint(inventory(staged));
    const current = fingerprint(inventory(dest));
    // Three crash boundaries: before moving the old tree, between renames, or after publication.
    const ready = candidate === manifest.next && old === null && current === manifest.previous;
    const moved = candidate === manifest.next && old === manifest.previous && current === null;
    const done = candidate === null && old === manifest.previous && current === manifest.next;
    if (!ready && !moved && !done) refuse('unrecognized or modified generation for '+output);
    return {previous,staged,dest,backup:ready && current !== null,install:!done,manifest};
  });
  if (names.some(name=>!owned.has(name))) refuse('unowned entry in build transaction');
  if (resuming) {
    const lease = 'owner-'+(leases+1)+'.json';
    fs.writeFileSync(path.join(transaction,lease),JSON.stringify(process.pid),{flag:'wx'});
    owned.add(lease);
  }
  for (const s of states) {
    fs.mkdirSync(path.dirname(s.dest),{recursive:true});
    if (s.backup) fs.renameSync(s.dest,s.previous);
    if (s.install) fs.renameSync(s.staged,s.dest);
  }
  if (fs.readdirSync(transaction).some(name=>!owned.has(name))) refuse('unowned entry in build transaction');
  for (const s of states) {
    if (fingerprint(inventory(s.dest)) !== s.manifest.next ||
        fingerprint(inventory(s.previous)) !== s.manifest.previous) refuse('generation verification failed');
  }
  // Detach the verified journal and backups before cleanup so an interrupted cleanup cannot mix generations.
  const cleanup = fs.mkdtempSync(path.join(root,'.epti-codex-clean-'));
  fs.renameSync(transaction,path.join(cleanup,'verified'));
  fs.rmSync(cleanup,{recursive:true});
}

function run() {
  if (stat(transaction)) {
    if (checkOnly) throw new Error('INCOMPLETE_GENERATION');
    publish(true);
  }
  const plans = TARGETS.map(plan);
  const problems = plans.flatMap(p=>p.problems);
  if (checkOnly) {
    if (stat(transaction)) throw new Error('INCOMPLETE_GENERATION');
    if (problems.length) throw new Error(problems.join('\n'));
    console.log('PASS: Codex skills match a fresh build');
    return;
  }
  if (problems.length) {
    const stage = fs.mkdtempSync(path.join(root,'.epti-codex-stage-'));
    const owned = new Map();
    try {
      for (const [index,p] of plans.entries()) {
        const name = 'new-'+index;
        owned.set(name,'directory');
        for (const [relative,type] of p.expected) owned.set(name+'/'+relative,type);
        const dir = path.join(stage,name);
        fs.mkdirSync(dir);
        for (const [name,text] of p.files) {
          const file = path.join(dir,name);
          fs.mkdirSync(path.dirname(file),{recursive:true});
          fs.writeFileSync(file,text,{flag:'wx'});
        }
        if (fingerprint(inventory(dir)) !== p.next) throw new Error('invalid staged generation');
      }
      const outputs = plans.map(p=>({output:p.target.output,previous:p.previous,next:p.next}));
      const manifest = JSON.stringify({tool:'epti-codex-skills-v1',pid:process.pid,outputs});
      owned.set('generation.json',hash(manifest));
      fs.writeFileSync(path.join(stage,'generation.json'),manifest,{flag:'wx'});
      if (stat(transaction)) refuse('another build owns the generation');
      fs.renameSync(stage,transaction);
    } finally {
      if (stat(stage)) {
        const actual = inventory(stage);
        if ([...actual].some(([name,type])=>owned.get(name)!==type)) refuse('unowned entry in private staging directory');
        fs.rmSync(stage,{recursive:true});
      }
    }
    publish(false);
  }
  console.log('built '+plans.map(p=>p.target.output+' ('+p.files.size+' files)').join('; '));
}

try { run(); }
catch (error) { console.error('build error: '+error.message); process.exitCode=error.exitCode ?? 1; }

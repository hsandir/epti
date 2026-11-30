// EPTI language and size gate. No dependencies.
// Usage: node scripts/check-language.mjs [plugin-root] [--list-words]
// Exit status: 0 pass, 1 check failed, 2 gate error.
//
// Check 1: plugin text is ASCII; listing icons have a square PNG header.
// Check 2: every word is in the reviewed closed vocabulary (scripts/vocabulary.txt).
// Check 3: no word is on the blocked word list. The list is stored as truncated
//          hashes (scripts/blocklist.sha256.txt), so the plugin holds no blocked text.
// Size:    the policy skill and the entry-point skills stay within their line limits, and the
//          text every session loads stays within two byte budgets (see BYTE BUDGETS below).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const listWords = args.includes('--list-words');
const rootArg = args.find((value) => !value.startsWith('--'));
const root = path.resolve(rootArg ?? path.join(here, '..'));

const VOCABULARY = 'scripts/vocabulary.txt';
const BLOCKLIST = 'scripts/blocklist.sha256.txt';
const ICON_FILES = new Set([
  '.claude-plugin/icon.png', 'epti-context/.claude-plugin/icon.png',
  'packages/epti-context-claude/.claude-plugin/icon.png', 'packages/epti-claude/.claude-plugin/icon.png',
  'assets/epti-icon.png', 'epti-context/assets/epti-context-icon.png',
]);
const DATA_FILES = new Set([VOCABULARY, BLOCKLIST]);
const SKIP_NAMES = new Set(['.git', 'node_modules']);
const SKIP_PATHS = new Set(['evals/results', 'evals-runtime/results', 'evals-controls/results']);
const HASH_LENGTH = 16;
const LINE_LIMITS = new Map([
  ['skills/policy/SKILL.md', 80],
  ['skills/fast/SKILL.md', 60],
  ['skills/standard/SKILL.md', 60],
  ['skills/deep/SKILL.md', 60],
  ['skills/audit/SKILL.md', 60],
  ['skills/status/SKILL.md', 60],
  ['skills/e2e/SKILL.md', 60],
  ['epti-context/skills/context/SKILL.md', 60],
]);
// BYTE BUDGETS. A line limit cannot see a line that grows: 2,000 more words on one existing
// policy line passed every gate in 0.3.0. These budgets bound the text that every session loads.
// Measured on 2026-11-26 for 0.3.1: the policy skill file was 7,210 bytes, and the description
// fields of the six skills totaled 1,368 bytes.
// Measured on 2026-11-28 for 0.4.0: the policy was cut to 5,454 bytes with every rule kept, so its
// budget falls to 6,000 (10.0 percent over 5,454). The seven epti descriptions, the new e2e skill
// included, total 1,469 bytes and stay within 1,500 (2.1 percent over). The one description of the
// separate plugin epti-context is 198 bytes; its own budget is 220 (11.1 percent over). Each plugin
// is loaded on its own, so each has its own description budget. Raise a budget only by a reviewed
// change that records the new measured size here.
const POLICY_FILE = 'skills/policy/SKILL.md';
const POLICY_BYTE_BUDGET = 6000;
const DESCRIPTION_BUDGETS = [
  { plugin: 'epti', pattern: /^skills\/[^/]+\/SKILL\.md$/, budget: 1500 },
  { plugin: 'epti-context', pattern: /^epti-context\/skills\/[^/]+\/SKILL\.md$/, budget: 220 },
];
const CAMEL = /(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/;

function gateError(message) {
  console.error('gate error: ' + message);
  process.exit(2);
}

function walk(directory, found) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    const relative = path.relative(root, full).split(path.sep).join('/');
    if (SKIP_NAMES.has(entry.name) || SKIP_PATHS.has(relative)) continue;
    if (entry.isDirectory()) {
      walk(full, found);
    } else if (entry.isFile()) {
      found.push(relative);
    }
  }
  return found;
}

function wordsOf(line) {
  const found = [];
  for (const match of line.matchAll(/[A-Za-z]+/g)) {
    for (const part of match[0].split(CAMEL)) {
      if (part.length >= 2) found.push({ word: part.toLowerCase(), column: match.index + 1 });
    }
  }
  return found;
}

function hashOf(word) {
  return crypto.createHash('sha256').update(word).digest('hex').slice(0, HASH_LENGTH);
}

function readList(relative) {
  const full = path.join(root, relative);
  if (!fs.existsSync(full)) gateError('missing ' + relative);
  return fs.readFileSync(full, 'latin1').split('\n').map((value) => value.trim()).filter(Boolean);
}

let files;
try {
  files = walk(root, []).sort();
} catch (error) {
  gateError('cannot read ' + root + ': ' + error.message);
}
if (files.length === 0) gateError('no files under ' + root);

const problems = [];
const firstSeen = new Map();

for (const relative of files) {
  const data = fs.readFileSync(path.join(root, relative));
  if (ICON_FILES.has(relative)) {
    const width = data.length >= 24 ? data.readUInt32BE(16) : 0;
    if (data.length >= 256 * 1024 || data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
        data.subarray(12, 16).toString() !== 'IHDR' || width < 512 || width > 2048 ||
        data.readUInt32BE(20) !== width) problems.push('invalid listing icon: ' + relative);
    continue;
  }
  const text = data.toString('latin1');
  const lines = text.split('\n');
  let nonAsciiLines = 0;
  lines.forEach((line, index) => {
    if (/[^\x00-\x7F]/.test(line)) {
      nonAsciiLines += 1;
      if (nonAsciiLines <= 3) problems.push('non-ASCII byte at ' + relative + ':' + (index + 1));
    }
  });
  if (nonAsciiLines > 3) problems.push('non-ASCII bytes on ' + (nonAsciiLines - 3) + ' more lines of ' + relative);
  if (DATA_FILES.has(relative)) continue;
  lines.forEach((line, index) => {
    const manifestData = relative.endsWith('/package-generation.json') || relative.endsWith('/context-generation.json') || relative.endsWith('/footprint.v1.json') ||
      relative === 'test/fixtures/contracts/decision.json' || relative === 'evals-controls/manifest.json' || relative === 'packaging/context-tokens.v1.json' || relative === 'scripts/measure-context-footprint.py';
    const checkedLine = manifestData ? line.replace(/"[a-f0-9]{64}"/g, match => ' '.repeat(match.length)) : line;
    for (const { word, column } of wordsOf(checkedLine)) {
      if (!firstSeen.has(word)) firstSeen.set(word, relative + ':' + (index + 1) + ':' + column);
    }
  });
}

if (listWords) {
  console.log([...firstSeen.keys()].sort().join('\n'));
  process.exit(0);
}

const vocabulary = new Set(readList(VOCABULARY));
const blocklist = new Set(readList(BLOCKLIST));
if (vocabulary.size === 0) gateError(VOCABULARY + ' is empty');
if (blocklist.size === 0) gateError(BLOCKLIST + ' is empty');
for (const entry of blocklist) {
  if (!/^[0-9a-f]+$/.test(entry) || entry.length !== HASH_LENGTH) gateError('malformed entry in ' + BLOCKLIST);
}

for (const word of vocabulary) {
  if (!/^[a-z]{2,}$/.test(word)) problems.push('vocabulary entry is not a lowercase word: ' + word);
  else if (blocklist.has(hashOf(word))) problems.push('a vocabulary entry is on the blocked word list (entry not shown)');
}

for (const [word, where] of firstSeen) {
  if (blocklist.has(hashOf(word))) problems.push('word on the blocked word list, first at ' + where + ' (word not shown)');
  else if (!vocabulary.has(word)) problems.push('unknown word "' + word + '", first at ' + where);
}

for (const [relative, limit] of LINE_LIMITS) {
  const full = path.join(root, relative);
  if (!fs.existsSync(full)) {
    problems.push('missing file: ' + relative);
    continue;
  }
  const count = fs.readFileSync(full, 'latin1').replace(/\n$/, '').split('\n').length;
  if (count > limit) problems.push('too long: ' + relative + ' has ' + count + ' lines, limit ' + limit);
}

// The description field of a skill, which the host loads into every session. It must be one
// line, so that the budget sees all of it.
function descriptionOf(relative) {
  const lines = fs.readFileSync(path.join(root, relative), 'latin1').replace(/\r\n/g, '\n').split('\n');
  const close = lines.indexOf('---', 1);
  if (lines[0] !== '---' || close === -1) return { problem: 'no frontmatter in ' + relative };
  const index = lines.findIndex((line, at) => at > 0 && at < close && line.startsWith('description:'));
  if (index === -1) return { problem: 'no description in ' + relative };
  const value = lines[index].slice('description:'.length).trim();
  if (value === '' || value.startsWith('|') || value.startsWith('>') || /^\s/.test(lines[index + 1] ?? '')) {
    return { problem: 'description of ' + relative + ' is not on one line' };
  }
  return { bytes: Buffer.byteLength(value, 'latin1') };
}

const policyPath = path.join(root, POLICY_FILE);
const policyBytes = fs.existsSync(policyPath) ? fs.statSync(policyPath).size : 0;
if (policyBytes > POLICY_BYTE_BUDGET) {
  problems.push('over budget: ' + POLICY_FILE + ' has ' + policyBytes + ' bytes, budget ' + POLICY_BYTE_BUDGET);
}

const descriptionTotals = [];
for (const { plugin, pattern, budget } of DESCRIPTION_BUDGETS) {
  const skillFiles = files.filter((relative) => pattern.test(relative));
  let bytes = 0;
  for (const relative of skillFiles) {
    const found = descriptionOf(relative);
    if (found.problem) problems.push(found.problem);
    else bytes += found.bytes;
  }
  if (bytes > budget) {
    problems.push('over budget: ' + plugin + ' skill descriptions have ' + bytes + ' bytes in ' + skillFiles.length + ' skills, budget ' + budget);
  }
  descriptionTotals.push(plugin + ' ' + bytes + ' of ' + budget);
}

const unused = [...vocabulary].filter((word) => !firstSeen.has(word));
if (unused.length > 0) console.log('note: ' + unused.length + ' vocabulary entries are not used by any file');

if (problems.length > 0) {
  for (const problem of problems) console.error(problem);
  console.error('FAIL: ' + problems.length + ' problem(s)');
  process.exit(1);
}
console.log('PASS: ' + files.length + ' files, ' + firstSeen.size + ' distinct words; ASCII text, closed vocabulary, blocked word list, size limits; policy ' + policyBytes + ' of ' + POLICY_BYTE_BUDGET + ' bytes, descriptions ' + descriptionTotals.join(', ') + ' bytes');

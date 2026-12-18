import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { assessMandatoryScope } from './decision.mjs';
import { fields, requireValue, hash, digest, readBounded } from '../shared/strict-json.mjs';

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const sha = /^[a-f0-9]{64}$/;
const label = /^[A-Za-z][A-Za-z0-9_.-]{0,79}$/;
const match = (regex, value) => typeof value === 'string' && regex.test(value);
export const validId = value => match(uuid, value);

export function projectBinding(directory, { allowLinkedGit = false } = {}) {
  const root = fs.realpathSync.native(directory);
  const stat = fs.statSync(root, { bigint: true });
  requireValue(stat.isDirectory() && stat.ino > 0n && stat.birthtimeNs > 0n, 'PROJECT_UNAVAILABLE');
  const git = fs.lstatSync(path.join(root,'.git'), {bigint:true,throwIfNoEntry:false});
  const identity = [root, String(stat.dev), String(stat.ino), String(stat.birthtimeNs)];
  if (git) {
    requireValue(git.isDirectory() || git.isFile() || (allowLinkedGit && git.isSymbolicLink()), 'PROJECT_UNAVAILABLE');
    identity.push(String(git.dev), String(git.ino), String(git.birthtimeNs));
    if (git.isSymbolicLink()) identity.push('link',fs.readlinkSync(path.join(root,'.git')));
    if (git.isFile()) identity.push(hash(readBounded(path.join(root,'.git'),8192)));
  }
  return { root, anchor: digest(identity) };
}

export function contract(input) {
  fields(input, ['schemaVersion', 'inventory', 'assertions']);
  requireValue(input.schemaVersion === 1 && ['closed', 'partial', 'unknown'].includes(input.inventory));
  requireValue(Array.isArray(input.assertions) && input.assertions.length <= 64);
  const seen = new Set();
  for (const row of input.assertions) {
    fields(row, ['key', 'file', 'sha256'], ['kind']);
    requireValue(row.kind === undefined || ['file_sha256','test_assertion'].includes(row.kind));
    requireValue(match(label, row.key) && !seen.has(row.key) && match(sha, row.sha256));
    requireValue(typeof row.file === 'string' && row.file.length <= 240 &&
      row.file.split('/').every(part => /^[a-zA-Z0-9_][a-zA-Z0-9_. -]*$/.test(part) &&
        !/[. ]$/.test(part) && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part)));
    seen.add(row.key);
  }
  return input;
}

export function openTask(input, binding, accepted) {
  return { schemaVersion: 1, id: randomUUID(), anchor: binding.anchor, revision: 0,
    accepted: accepted === true, contract: contract(input), receipts: [], scopeId:randomUUID(),
    contractRevision:1, claimIds:input.assertions.map(() => randomUUID()) };
}

export function validateTask(task, binding) {
  fields(task, ['schemaVersion', 'id', 'anchor', 'revision', 'accepted', 'contract', 'receipts','scopeId','claimIds','contractRevision'], ['imports','recipes','projectId']);
  if (task.projectId !== undefined) requireValue(validId(task.projectId));
  if (task.recipes !== undefined) requireValue(Array.isArray(task.recipes) && task.recipes.length <= 64);
  if (task.imports !== undefined) requireValue(Array.isArray(task.imports) && task.imports.length <= 64);
  requireValue(task.schemaVersion === 1 && validId(task.id) && Number.isSafeInteger(task.revision) && task.revision >= 0 &&
    typeof task.accepted === 'boolean' && Array.isArray(task.receipts) && task.receipts.length <= 64);
  requireValue(task.anchor === binding.anchor, 'PROJECT_MISMATCH');
  contract(task.contract);
  requireValue(validId(task.scopeId) && Number.isSafeInteger(task.contractRevision) && task.contractRevision >= 1 &&
    Array.isArray(task.claimIds) && task.claimIds.length === task.contract.assertions.length &&
    task.claimIds.every(validId) && new Set(task.claimIds).size === task.claimIds.length);
  const seen = new Set();
  for (const r of task.receipts) {
    fields(r, ['id','key','definition','observed','at']);
    requireValue(validId(r.id) && !seen.has(r.key) && task.contract.assertions.some(row => row.key === r.key) &&
      match(sha, r.definition) && match(sha, r.observed) && typeof r.at === 'string' &&
      Number.isFinite(Date.parse(r.at)) && new Date(r.at).toISOString() === r.at);
    seen.add(r.key);
  }
  return task;
}

// This registered adapter can observe only the bytes of an explicitly named regular file.
function subjectBytes(binding, row, reference = false) {
  requireValue(typeof row.file === 'string' && row.file.length <= 240 && row.file.split('/').every(
    part => (reference ? part && !/[<>:"\\|?*\x00-\x1f]/.test(part) : /^[a-zA-Z0-9_][a-zA-Z0-9_. -]*$/.test(part)) && !/[. ]$/.test(part) &&
      !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part)), 'SOURCE_SCOPE_MISMATCH');
  const file = path.resolve(binding.root, row.file);
  requireValue(path.relative(binding.root, file).split(path.sep).join('/') === row.file, 'SOURCE_SCOPE_MISMATCH');
  let current = binding.root;
  let identity;
  for (const part of row.file.split('/')) {
    current = path.join(current, part);
    identity = fs.lstatSync(current,{bigint:true});
    requireValue(!identity.isSymbolicLink(), 'SOURCE_SCOPE_MISMATCH');
  }
  requireValue(fs.realpathSync.native(file) === file, 'SOURCE_SCOPE_MISMATCH');
  requireValue(identity.isFile() && identity.ino > 0n, 'SOURCE_SCOPE_MISMATCH');
  return readBounded(file, 8 * 1024 * 1024, identity);
}

export function inspectSubject(binding, row) {
  return hash(subjectBytes(binding,row));
}

export function verifyReferences(binding, input, expectedLine) {
  fields(input,['file','sha256','lines']);
  requireValue(match(sha,input.sha256) && Array.isArray(input.lines) && input.lines.length > 0 &&
    input.lines.length <= 1024 && input.lines.every(n=>Number.isSafeInteger(n) && n>0));
  const bytes=subjectBytes(binding,input,true);
  requireValue(hash(bytes)===input.sha256,'SOURCE_CHANGED');
  let text;
  try { text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes); }
  catch { requireValue(false,'REFERENCE_UNAVAILABLE'); }
  requireValue(!text.includes('\0'),'REFERENCE_UNAVAILABLE');
  let count=0;
  const endings=/\r\n|[\r\n]/g;
  while (endings.test(text)) count++;
  if (text.length && !/[\r\n]$/.test(text)) count++;
  requireValue(input.lines.every(n=>n<=count),'REFERENCE_UNAVAILABLE');
  if (expectedLine !== undefined) {
    requireValue(input.lines.length === 1);
    let start = 0;
    for (let line = 1; line < input.lines[0]; line++) {
      endings.exec(text);
      start = endings.lastIndex;
    }
    const end = endings.exec(text)?.index ?? text.length;
    requireValue(text.slice(start, end) === expectedLine, 'REFERENCE_UNAVAILABLE');
  }
  return {file:input.file,sha256:input.sha256,lines:input.lines};
}

export function captureFile(task, binding, key, selectedFile) {
  validateTask(task, binding);
  const row = task.contract.assertions.find(item => item.key === key);
  requireValue(task.accepted && row && row.kind !== 'test_assertion' && row.file === selectedFile, 'PERMISSION_DENIED');
  const observed = inspectSubject(binding, row);
  const receipt = { id: randomUUID(), key, definition: digest(row), observed, at: new Date().toISOString() };
  return { ...task, receipts: [...task.receipts.filter(item => item.key !== key), receipt] };
}

export function evaluateTask(task, binding, trustedState, gate = 'local') {
  validateTask(task, binding);
  const evidenceIds = [];
  const gaps = new Set();
  const claims = task.contract.assertions.map(row => {
    let observation = 'missing';
    const receipt = task.receipts.find(r => r.key === row.key);
    if (trustedState && row.kind !== 'test_assertion' && receipt && receipt.definition === digest(row)) {
      try {
        if (inspectSubject(binding, row) === receipt.observed) {
          observation = receipt.observed === row.sha256 ? 'support' : 'refute';
          evidenceIds.push(receipt.id);
        } else gaps.add('SUBJECT_CHANGED');
      } catch { gaps.add('SOURCE_UNAVAILABLE'); }
    }
    return { applicability: 'applicable', observations: [observation] };
  });
  const authority = trustedState && task.accepted && gate === 'local' ? 'known' : 'unknown';
  const result = assessMandatoryScope({ authority, claims, inventory: task.contract.inventory, contractGaps: [...gaps] });
  return { ...result, assurance: authority === 'known' ? 'local_contract' : 'unestablished',
    taskId: task.id, revision: task.revision, contractDigest: digest(task.contract), evidenceIds: evidenceIds.sort() };
}

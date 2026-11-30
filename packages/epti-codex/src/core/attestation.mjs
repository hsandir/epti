import fs from 'node:fs';
import path from 'node:path';
import { createPublicKey, verify } from 'node:crypto';
import { canonical, digest, fields, readBounded, requireValue, strictJSON } from '../shared/strict-json.mjs';
import { verifyRegisteredRecipe } from './prepare.mjs';
import { stateBase } from './state.mjs';
import { validId, inspectSubject } from './local-contract.mjs';
import { assessMandatoryScope } from './decision.mjs';

const fingerprint = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const kinds = ['verified_ci','browser_observed','human_observation'];

function utc(value) {
  requireValue(typeof value === 'string' && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value);
  return Date.parse(value);
}

function checkAttestation(value) {
  fields(value,['schemaVersion','id','taskId','projectAnchor','contractDigest','policyRef','issuer','origin',
    'assertion','subjectDigest','environmentDigest','inputsDigest','reporterDigest','outcome','observedAt','expiresAt','signature']);
  requireValue(value.schemaVersion === 1 && validId(value.id) && validId(value.taskId) &&
    [value.projectAnchor,value.contractDigest,value.environmentDigest,value.inputsDigest,value.reporterDigest,
      value.subjectDigest,value.policyRef].every(fingerprint));
  requireValue(kinds.includes(value.origin) && ['passed_assertion','failed_assertion'].includes(value.outcome) &&
    [value.assertion,value.issuer].every(key => typeof key === 'string' && /^[a-zA-Z][a-zA-Z0-9_.-]{0,79}$/.test(key)) &&
    typeof value.signature === 'string' && /^[A-Za-z0-9+/]{86}==$/.test(value.signature));
  requireValue(utc(value.observedAt) < utc(value.expiresAt));
  return value;
}

export function signedInputs(task) {
  return { taskId:task.id, projectAnchor:task.anchor, contractDigest:digest(task.contract) };
}

// The caller selects an already enrolled policy by digest. No key, directory,
// authority statement or network location is taken from the imported receipt.
function loadPolicy(ref, binding, task) {
  requireValue(fingerprint(ref),'AUTHORITY_UNESTABLISHED');
  const base = stateBase();
  requireValue(base && path.isAbsolute(base),'AUTHORITY_UNESTABLISHED');
  const dir = path.join(base,'EPTI','authorities');
  const file = path.join(dir,ref + '.json');
  requireValue(fs.realpathSync.native(file) === file, 'AUTHORITY_UNESTABLISHED');
  const relative = path.relative(binding.root,file);
  requireValue(relative.startsWith('..' + path.sep) || path.isAbsolute(relative), 'AUTHORITY_UNESTABLISHED');
  const policy = strictJSON(readBounded(file,16384));
  fields(policy,['schemaVersion','issuer','publicKey','origin','projectAnchor','contractDigest','environmentDigest',
    'inputsDigest','reporterDigest','expiresAt']);
  requireValue(digest(policy) === ref && policy.schemaVersion === 1 && policy.projectAnchor === task.anchor &&
    policy.contractDigest === digest(task.contract) && kinds.includes(policy.origin) &&
    [policy.environmentDigest,policy.inputsDigest,policy.reporterDigest].every(fingerprint) &&
    utc(policy.expiresAt) > Date.now(),'AUTHORITY_UNESTABLISHED');
  return policy;
}

function verifyReceipt(value,policy,ref,task,binding) {
  checkAttestation(value);
  const row = task.contract.assertions.find(item => item.key === value.assertion);
  const now = Date.now();
  requireValue(value.policyRef === ref && value.taskId === task.id && value.projectAnchor === binding.anchor &&
    value.contractDigest === policy.contractDigest && value.origin === policy.origin && value.issuer === policy.issuer &&
    value.reporterDigest === policy.reporterDigest && value.inputsDigest === policy.inputsDigest &&
    value.environmentDigest === policy.environmentDigest && row && utc(value.observedAt) <= now &&
    now < utc(value.expiresAt) && utc(value.expiresAt) <= utc(policy.expiresAt),'RECEIPT_UNAVAILABLE');
  const {signature,...signed} = value;
  const key = createPublicKey(policy.publicKey);
  requireValue(key.asymmetricKeyType === 'ed25519' && verify(null,Buffer.from(canonical(signed)),key,Buffer.from(signature,'base64')),
    'RECEIPT_UNAVAILABLE');
  requireValue(inspectSubject(binding,row) === value.subjectDigest,'SUBJECT_CHANGED');
  // The registered assertion is byte identity. A signed result cannot change its meaning.
  if (row.kind === 'test_assertion') {
    requireValue(value.subjectDigest === row.sha256, 'SUBJECT_CHANGED');
    if (value.origin === 'verified_ci') verifyRegisteredRecipe(binding,task,value);
  }
  else requireValue((value.subjectDigest === row.sha256) === (value.outcome === 'passed_assertion'), 'RECEIPT_UNAVAILABLE');
  return row;
}

export function importReceipt(task, binding, ref, value) {
  const policy = loadPolicy(ref,binding,task);
  verifyReceipt(value,policy,ref,task,binding);
  const imports = task.imports ?? [];
  const previous = imports.find(item => item.id === value.id);
  if (previous) {
    requireValue(digest(previous) === digest(value),'RECEIPT_UNAVAILABLE');
    return task;
  }
  requireValue(imports.length < 64,'LIMIT_EXCEEDED');
  return {...task,imports:[...imports,value]};
}

export function evaluateExternal(task,binding,ref) {
  const evidenceIds = [];
  let policy;
  try { policy = loadPolicy(ref,binding,task); } catch { /* Unknown authority cannot support a gate. */ }
  const observations = new Map();
  if (policy) for (const value of task.imports ?? []) {
    try {
      const row = verifyReceipt(value,policy,ref,task,binding);
      const found = observations.get(row.key) ?? new Set();
      found.add(value.outcome === 'passed_assertion' ? 'support' : 'refute');
      observations.set(row.key,found);
      evidenceIds.push(value.id);
    } catch { /* Expired, stale or foreign observations give no credit. */ }
  }
  const claims = task.contract.assertions.map(row => {
    const found = observations.get(row.key);
    return {applicability:'applicable',observations:[!found ? 'missing' : found.size === 2 ? 'conflict' : [...found][0]]};
  });
  const result = assessMandatoryScope({authority:policy ? 'known':'unknown',claims,
    inventory:task.contract.inventory,contractGaps:policy ? [] : ['AUTHORITY_UNESTABLISHED']});
  return {...result, ...signedInputs(task), revision:task.revision, assurance:policy ? 'pinned_policy':'unestablished',
    evidenceIds:evidenceIds.sort()};
}

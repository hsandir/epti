import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { modelResponse } from '../src/core/views.mjs';
import { prepareRecipe, registerRecipe } from '../src/core/prepare.mjs';
import { decisionPayload } from '../src/core/report.mjs';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { digest, fields, MAX_BYTES, readBounded, requireValue, strictJSON } from '../src/shared/strict-json.mjs';
import { contract, projectBinding, openTask, validateTask, captureFile, evaluateTask, verifyReferences } from '../src/core/local-contract.mjs';
import { evaluateExternal, importReceipt, signedInputs } from '../src/core/attestation.mjs';
import { readTask, saveTask, inspectState } from '../src/core/state.mjs';
import { loadRules, rulePage, reviewUnits, selectRules } from '../src/core/rules.mjs';

import { checkParity } from '../src/core/parity.mjs';

const verbs = {
  parity: ['input'],
  references: ['input'], record: ['task','input','expected-revision','accept-local'], state: ['task','dry-run'], history: ['task'], import: ['task','input','gate-policy','expected-revision'], status: [], doctor: [], prepare: ['input','task'], rules: ['input','cursor','rule'],
  task: ['input','accept-local','state'], capture: ['task','input','recipe','source','state','expected-revision','evaluate','accept-local'],
  evaluate: ['input','state','task','require-supported','gate-mode','gate-policy'],
  handoff: ['task'], resume: ['input'], detail: ['task'],
};
const flags = new Set(['json','accept-local','evaluate','require-supported','dry-run']);
const root = new URL('../', import.meta.url);

async function loadInput(name) {
  requireValue(name);
  if (name !== '-') return strictJSON(readBounded(name));
  const chunks = [];
  let total = 0;
  for await (const chunk of process.stdin) {
    total += chunk.length;
    requireValue(total <= MAX_BYTES, 'LIMIT_EXCEEDED');
    chunks.push(chunk);
  }
  return strictJSON(Buffer.concat(chunks));
}

function capabilities() {
  return { authority: 'explicit_local_contract', registeredAdapters: ['file_sha256'],
    hostExecutionGrant: 'unqualified', ciAttestation: 'pinned_ed25519', browserAdapter: 'unqualified' };
}

let requestedView;
async function main() {
  const [verb, ...args] = process.argv.slice(2);
  if (verb === 'state') requireValue(args.shift() === 'migrate');
  requireValue(Object.hasOwn(verbs, verb));
  const names = [...verbs[verb], 'project', 'json', 'view'];
  const options = Object.fromEntries(names.map(name => [name, { type: flags.has(name) ? 'boolean' : 'string' }]));
  const { values: v } = parseArgs({args, options, allowPositionals:false});
  requireValue(!v.view || ['model','full'].includes(v.view));
  requestedView = v.view;
  requireValue(!v.state || ['memory','disk'].includes(v.state));
  requireValue(!v['gate-mode'] || ['local','external'].includes(v['gate-mode']));
  const binding = projectBinding(v.project || process.cwd(), {
    allowLinkedGit: ['status','doctor','rules','references','parity'].includes(verb),
  });
  const memory = v.state === 'memory';
  if (verb === 'status' || verb === 'doctor') {
    const hostManifest = ['.codex-plugin/plugin.json','.claude-plugin/plugin.json'].map(p => new URL(p, root)).find(p => fs.existsSync(p));
    const manifest = strictJSON(readBounded(fileURLToPath(hostManifest)));
    return { version: manifest.version, node: process.versions.node, capabilities: capabilities(), stateWrite: false };
  }
  if (verb === 'parity') {
    const result = checkParity(binding, await loadInput(v.input));
    if (result.sectionFour === 'PREMATURE') process.exitCode = 3;
    return result;
  }
  if (verb === 'references') return verifyReferences(binding,await loadInput(v.input));
  if (verb === 'rules') {
    const input = v.input ? await loadInput(v.input) : {};
    fields(input, [], ['facts','mandatory','profile']);
    const catalog = loadRules(new URL('skills/audit/references/', root));
    const units = selectRules(catalog, input);
    if (v.rule) {
      const unit = units.find(item => item.id === v.rule);
      requireValue(unit && !v.cursor);
      return { assurance:'advisory', unit };
    }
    return rulePage(reviewUnits(units,input.profile ?? 'standard'), { ...input, projectAnchor:binding.anchor }, v.cursor);
  }
  if (verb === 'prepare') {
    const input = await loadInput(v.input);
    if (v.task) return prepareRecipe(binding,readTask(binding,v.task),input);
    fields(input, ['schemaVersion','request'], ['intent','profile']);
    requireValue(input.schemaVersion === 1 && typeof input.request === 'string' && input.request.trim().length > 0);
    requireValue(!input.intent || ['engineering','audit','e2e','status','decision','handoff'].includes(input.intent));
    requireValue(!input.profile || ['auto','fast','standard','deep'].includes(input.profile));
    return { kind:'proposal', requestDigest:digest(input.request), intent:input.intent ?? 'engineering',
      profile:input.profile ?? 'auto', assurance:'advisory', capabilities:capabilities(), next:'Define the required assertions.' };
  }
  if (verb === 'task') {
    const task = openTask(await loadInput(v.input), binding, v['accept-local']);
    if (memory) return { kind:'draft_carrier', contract:task.contract, anchor:binding.anchor };
    const saved = saveTask(binding, task, 0);
    return { taskId:saved.id, revision:saved.revision, assurance:saved.accepted ? 'local_contract' : 'draft' };
  }
  if (verb === 'state') {
    requireValue(v['dry-run'] && v.task);
    return inspectState(binding,v.task);
  }
  if (verb === 'history') {
    const task = readTask(binding,v.task,true);
    return { taskId:task.id,revision:task.revision,contractDigest:digest(task.contract),validity:'historical' };
  }
  if (verb === 'record') {
    const current = readTask(binding,v.task);
    const proposal = await loadInput(v.input);
    if (proposal.kind === 'check_recipe') {
      fields(proposal,['kind','selection']);
      requireValue(!v['accept-local'] && /^(0|[1-9]\d*)$/.test(v['expected-revision']) &&
        Number(v['expected-revision']) === current.revision,'STATE_CONFLICT');
      const saved = saveTask(binding,registerRecipe(binding,current,proposal.selection),current.revision);
      return {taskId:saved.id,revision:saved.revision,registered:proposal.selection.key,executed:false};
    }
    fields(proposal,['kind','contract']);
    requireValue(proposal.kind === 'task_contract' && v['accept-local'],'PERMISSION_DENIED');
    requireValue(/^(0|[1-9]\d*)$/.test(v['expected-revision']) && Number(v['expected-revision']) === current.revision,'STATE_CONFLICT');
    const nextContract = contract(proposal.contract);
    const claimIds = nextContract.assertions.map(row => {
      const old = current.contract.assertions.findIndex(item => item.key === row.key);
      return old < 0 ? randomUUID() : current.claimIds[old];
    });
    const updated = { ...current,contract:nextContract,claimIds,contractRevision:current.contractRevision+1,
      accepted:true,receipts:[],imports:[],recipes:[] };
    const saved = saveTask(binding,updated,current.revision);
    return { taskId:saved.id,revision:saved.revision,contractDigest:digest(saved.contract) };
  }
  if (verb === 'import') {
    const task = readTask(binding,v.task);
    requireValue(/^(0|[1-9]\d*)$/.test(v['expected-revision']) && Number(v['expected-revision']) === task.revision,'STATE_CONFLICT');
    const next = importReceipt(task,binding,v['gate-policy'],await loadInput(v.input));
    const saved = next === task ? task : saveTask(binding,next,task.revision);
    return { taskId:saved.id,revision:saved.revision };
  }
  if (verb === 'resume') {
    const ref = await loadInput(v.input);
    fields(ref,['kind','taskId','revision','anchor','contractDigest']);
    requireValue(ref.kind === 'locator' && ref.anchor === binding.anchor, 'PROJECT_MISMATCH');
    let task;
    try { task = readTask(binding,ref.taskId); }
    catch (error) {
      if (!['STATE_CORRUPT','INVALID_INPUT','ENOENT'].includes(error.code)) throw error;
      const previous = readTask(binding,ref.taskId,true);
      return { taskId:previous.id,revision:previous.revision,verdict:'inconclusive',assurance:'unestablished',
        validity:'recovered_stale',gaps:['STATE_CORRUPT','CURRENT_MANDATE_UNKNOWN'],evidenceIds:[] };
    }
    requireValue(ref.revision === task.revision && ref.contractDigest === digest(task.contract), 'STATE_CONFLICT');
    return evaluateTask(task,binding,true);
  }
  if (verb === 'handoff' || verb === 'detail') {
    const task = readTask(binding,v.task);
    if (verb === 'detail') return { ...signedInputs(task), revision:task.revision, assertionKeys:task.contract.assertions.map(a => a.key),
      receipts:task.receipts.map(r => ({ id:r.id, key:r.key, at:r.at })) };
    return { kind:'locator', taskId:task.id, revision:task.revision, anchor:binding.anchor, contractDigest:digest(task.contract) };
  }
  requireValue(Boolean(v.task) !== Boolean(v.input) && Boolean(v.input) === memory);
  let task;
  if (memory) {
    const input = await loadInput(v.input);
    fields(input,['kind','contract','anchor']);
    requireValue(input.kind === 'draft_carrier' && input.anchor === binding.anchor, 'PROJECT_MISMATCH');
    task = openTask(contract(input.contract),binding,verb === 'capture' && v['accept-local']);
  } else task = readTask(binding,v.task);
  if (verb === 'capture') {
    requireValue(v.recipe && v.source);
    if (!memory) requireValue(!v['accept-local'] && /^(0|[1-9]\d*)$/.test(v['expected-revision']) &&
      Number(v['expected-revision']) === task.revision, 'STATE_CONFLICT');
    task = captureFile(task,binding,v.recipe,v.source);
    if (!memory) task = saveTask(binding,task,task.revision);
    if (!v.evaluate) return { taskId:task.id, revision:task.revision, receipt:task.receipts.at(-1).id, persisted:!memory };
  }
  const external = v['gate-policy'] !== undefined || v['gate-mode'] === 'external' ||
    (v['require-supported'] && v['gate-mode'] !== 'local');
  const result = external && !memory ? evaluateExternal(task,binding,v['gate-policy']) :
    evaluateTask(task,binding,!memory || verb === 'capture',external ? 'external' : 'local');
  if (v['require-supported']) process.exitCode = { supported:0, not_supported:2, inconclusive:3 }[result.verdict];
  if (v.view === 'full') return { ...result, payload:decisionPayload(task,result,new Date().toISOString(),
    external && /^[a-f0-9]{64}$/.test(v['gate-policy']) ? v['gate-policy'] : digest({ assurance:result.assurance,contract:task.contract })) };
  return result;
}

try {
  const result = await main();
  console.log(JSON.stringify(requestedView === 'model' ? modelResponse(process.argv[2],result) : result));
} catch (error) {
  const codes = { INVALID_INPUT:64, CURSOR_INVALID:64, LIMIT_EXCEEDED:64, CATALOG_INVALID:64,
    CONTRACT_CHANGED:69, RECIPE_UNREGISTERED:69, RECEIPT_UNAVAILABLE:69, AUTHORITY_UNESTABLISHED:69, SUBJECT_CHANGED:69, CAPABILITY_UNAVAILABLE:69, PERMISSION_DENIED:69, PROJECT_UNAVAILABLE:69, PROJECT_MISMATCH:69,
    REFERENCE_UNAVAILABLE:69, SOURCE_SCOPE_MISMATCH:69, STATE_LIMIT:73, STATE_UNAVAILABLE:73, STATE_CORRUPT:73, STATE_CONFLICT:75,
    SOURCE_CHANGED:75, ENOENT:69, EACCES:69, EPERM:69, EISDIR:64, ENOTDIR:64 };
  const code = error.code?.startsWith('ERR_PARSE_ARGS') ? 'INVALID_INPUT' : Object.hasOwn(codes,error.code) ? error.code : 'INTERNAL_ERROR';
  console.error(JSON.stringify({ code }));
  process.exitCode = codes[code] ?? 70;
}

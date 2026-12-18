import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { canonical } from '../../src/shared/strict-json.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { strictJSON, digest, hash } from '../../src/shared/strict-json.mjs';
import { loadRules, selectRules, reviewUnits, rulePage } from '../../src/core/rules.mjs';

const root = new URL('../../', import.meta.url);
const sources = new URL('skills/audit/references/', root);
const sample = { schemaVersion:1, inventory:'closed', assertions:[{key:'artifact',file:'artifact.txt',sha256:hash('expected')}] };

function fixture(t, host) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'epti-runtime-'));
  const project = path.join(tmp,'workspace');
  const state = path.join(tmp,'state');
  fs.mkdirSync(project);
  t.after(() => fs.rmSync(tmp,{recursive:true,force:true}));
  const installed = process.env['EPTI_TEST_' + host.toUpperCase() + '_ROOT'];
  const script = installed ? path.join(installed,'runtime/epti.mjs') : fileURLToPath(new URL('packages/epti-' + host + '/runtime/epti.mjs',root));
  function run(args, data, expected = 0) {
    const result = spawnSync(process.execPath,[script,...args],{cwd:project,encoding:'utf8',
      env:{...process.env,LOCALAPPDATA:state,XDG_STATE_HOME:state}, input:data && JSON.stringify(data)});
    assert.equal(result.status,expected,result.stderr + result.stdout);
    return JSON.parse(result.stdout || result.stderr);
  }
  return {run,project,state,script};
}

for (const host of ['codex','claude']) {
  test(host + ' installed package workflow, stale evidence, handoff and gates', t => {
    const {run,project,state} = fixture(t,host);
    assert.equal(run(['doctor']).stateWrite,false);
    assert.ok(!fs.existsSync(state));
    fs.writeFileSync(path.join(project,'artifact.txt'),'expected');
    const task = run(['task','--input','-','--accept-local'],sample);
    const select = ['--task',task.taskId];
    assert.equal(run(['evaluate',...select]).verdict,'inconclusive');
    assert.equal(run(['capture',...select,'--recipe','artifact','--source','other','--expected-revision','1'],null,69).code,'PERMISSION_DENIED');
    const captured = run(['capture',...select,'--recipe','artifact','--source','artifact.txt','--expected-revision','1','--evaluate']);
    assert.equal(captured.verdict,'supported');
    assert.equal(run(['evaluate',...select,'--require-supported','--gate-mode','local']).verdict,'supported');
    assert.equal(run(['evaluate',...select,'--require-supported'],null,3).verdict,'inconclusive');
    assert.equal(run(['resume','--input','-'],run(['handoff',...select])).verdict,'supported');
    const model = run(['evaluate',...select,'--view','model']);
    assert.equal(model.control.decision.verdict,'supported');
    assert.ok(Buffer.byteLength(JSON.stringify(model)) < 4096);
    assert.equal(run(['evaluate',...select,'--view','full']).payload.verdict,'supported');
    const locator = run(['handoff',...select]);
    assert.equal(run(['history',...select]).revision,1);
    assert.equal(run(['state','migrate',...select,'--dry-run']).writeRequired,false);
    fs.writeFileSync(path.join(project,'artifact.txt'),'different');
    assert.equal(run(['evaluate',...select]).verdict,'inconclusive');
    assert.equal(run(['capture',...select,'--recipe','artifact','--source','artifact.txt','--expected-revision','1'],null,75).code,'STATE_CONFLICT');
    assert.equal(run(['capture',...select,'--recipe','artifact','--source','artifact.txt','--expected-revision','2','--evaluate']).verdict,'not_supported');
    assert.equal(run(['evaluate',...select,'--require-supported','--gate-mode','local'],null,2).verdict,'not_supported');
    const head = path.join(state,'EPTI','projects',locator.anchor,'tasks',task.taskId,'head.json');
    fs.writeFileSync(head,'{}');
    const recovered = run(['resume','--input','-'],locator);
    assert.equal(recovered.validity,'recovered_stale');
    assert.equal(recovered.verdict,'inconclusive');
    assert.deepEqual(recovered.evidenceIds,[]);
  });

  test(host + ' no-write carrier needs a fresh local observation', t => {
    const {run,project,state} = fixture(t,host);
    const carrier = run(['task','--state','memory','--input','-'],sample);
    const input = ['--state','memory','--input','-'];
    assert.equal(run(['evaluate',...input],carrier).verdict,'inconclusive');
    assert.equal(run(['evaluate',...input],{...carrier,accepted:true},64).code,'INVALID_INPUT');
    fs.writeFileSync(path.join(project,'artifact.txt'),'expected');
    assert.equal(run(['capture',...input,'--recipe','artifact','--source','artifact.txt','--accept-local','--evaluate'],carrier).verdict,'supported');
    assert.ok(!fs.existsSync(state));
    fs.renameSync(project,project + '-old');
    fs.mkdirSync(project);
    assert.equal(run(['evaluate',...input],carrier,69).code,'PROJECT_MISMATCH');
  });
}

test('a linked Git directory permits local review and keeps task state closed', t => {
  const {run,project,state} = fixture(t,'codex');
  const metadata = path.join(path.dirname(project),'metadata');
  fs.mkdirSync(metadata);
  fs.symlinkSync(metadata,path.join(project,'.git'),'junction');
  fs.writeFileSync(path.join(project,'review.txt'),'one');
  assert.equal(run(['status']).stateWrite,false);
  assert.equal(run(['rules','--rule','PERF-02']).unit.id,'PERF-02');
  assert.deepEqual(run(['references','--input','-'],{file:'review.txt',sha256:hash('one'),lines:[1]}).lines,[1]);
  assert.equal(run(['task','--input','-','--accept-local'],sample,69).code,'PROJECT_UNAVAILABLE');
  assert.ok(!fs.existsSync(state));
});

test('audit references bind requested line numbers to the inspected file bytes', t => {
  const {run,project} = fixture(t,'codex');
  const file='review.txt', body=['first','second',''].join('\r\n');
  fs.writeFileSync(path.join(project,file),body);
  const input={file,sha256:hash(body),lines:[1,2]};
  const command=['references','--input','-'];
  assert.deepEqual(run(command,input).lines,[1,2]);
  assert.equal(run(command,{...input,lines:[3]},69).code,'REFERENCE_UNAVAILABLE');
  assert.equal(run(command,{...input,file:'../review.txt'},69).code,'SOURCE_SCOPE_MISMATCH');
  fs.appendFileSync(path.join(project,file),'third');
  assert.equal(run(command,input,75).code,'SOURCE_CHANGED');
});

test('each rule retains its meaning under positive, negative and unknown facts', () => {
  const catalog = loadRules(sources);
  assert.equal(catalog.length,119);
  for (const rule of catalog) {
    for (const [value, expected] of [[true,'applicable'],[false,'not_applicable'],[null,'unknown']]) {
      const facts = Object.fromEntries(rule.requires.map(key => [key,value]));
      const found = selectRules([rule],{facts})[0];
      assert.equal(found.applicability,expected,rule.id);
      const original = fs.readFileSync(new URL(rule.domain.toLowerCase() + '.md',sources),'utf8').replaceAll('\r\n','\n');
      assert.ok(found.body.length > 30 && original.includes(found.body),rule.id);
      assert.equal(selectRules([rule],{facts,mandatory:[rule.id],profile:'fast'})[0].applicability,'applicable');
    }
  }
  const opts = {facts:{'delivery.retry_possible':true,'effect.persistent':true}};
  const selected = selectRules(catalog, opts);
  assert.equal(selected.find(rule => rule.id === 'JOB-05').applicability,'applicable');
  const ids = [];
  let cursor = null;
  do {
    const page = rulePage(selected,opts,cursor);
    ids.push(...page.units.map(unit => unit.id));
    cursor = page.nextCursor;
    if (cursor) assert.throws(() => rulePage(selected,{},cursor),{code:'CURSOR_INVALID'});
  } while (cursor);
  assert.deepEqual(ids,selected.map(unit => unit.id));
});

test('strict JSON rejects duplicate keys, excessive nesting and unsafe scalar values', () => {
  for (const text of ['{"x":0,"\\u0078":1}','"\\udfff"','1e999','9007199254740992','['.repeat(65)+']'.repeat(65)]) {
    assert.throws(() => strictJSON(text));
  }
  assert.equal(digest(strictJSON('{"b":2,"a":1}')),digest({a:1,b:2}));
});

test('externally pinned policy, signed results, conflicting observations and revocation', t => {
  const {run,project,state} = fixture(t,'codex');
  const c = structuredClone(sample);
  c.assertions[0].kind = 'test_assertion';
  fs.writeFileSync(path.join(project,'artifact.txt'),'expected');
  const task = run(['task','--input','-'],c);
  const args = ['--task',task.taskId];
  const info = run(['detail',...args]);
  const selection = {key:'artifact',testFile:'artifact.test.mjs',testName:'accepted behavior'};
  fs.writeFileSync(path.join(project,selection.testFile),
    "import test from 'node:test'; import assert from 'node:assert/strict'; test('accepted behavior', () => assert.equal(2, 3));");
  const plan = run(['prepare',...args,'--input','-'],selection);
  const recorded = run(['record',...args,'--input','-','--expected-revision','1'],{kind:'check_recipe',selection});
  assert.equal(recorded.executed,false);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const actual = spawnSync(plan.executable,plan.argv,{cwd:project,encoding:'utf8',env});
  assert.equal(actual.status,1);
  assert.match(actual.stdout,/not ok 1 - accepted behavior/);
  const {publicKey, privateKey} = generateKeyPairSync('ed25519');
  const expiresAt = new Date(Date.now()+120000).toISOString();
  const policy = {schemaVersion:1,issuer:'fixture',origin:'verified_ci',projectAnchor:info.projectAnchor,
    contractDigest:info.contractDigest,inputsDigest:plan.inputsDigest,environmentDigest:plan.environmentDigest,
    reporterDigest:plan.reporterDigest,expiresAt,publicKey:publicKey.export({type:'spki',format:'pem'})};
  const pin = digest(policy);
  const folder = path.join(state,'EPTI','authorities');
  fs.mkdirSync(folder,{recursive:true});
  const file = path.join(folder,pin+'.json');
  fs.writeFileSync(file,JSON.stringify(policy));
  const gate = ['evaluate',...args,'--require-supported','--gate-policy',pin];
  const make = outcome => {
    const signed = {schemaVersion:1,id:randomUUID(),taskId:task.taskId,projectAnchor:info.projectAnchor,
      contractDigest:info.contractDigest,policyRef:pin,origin:policy.origin,issuer:policy.issuer,
      assertion:'artifact',subjectDigest:hash('expected'),inputsDigest:policy.inputsDigest,
      environmentDigest:policy.environmentDigest,reporterDigest:policy.reporterDigest,
      outcome,observedAt:new Date().toISOString(),expiresAt};
    return {...signed,signature:sign(null,Buffer.from(canonical(signed)),privateKey).toString('base64')};
  };
  const ingest = rev => ['import',...args,'--input','-','--gate-policy',pin,'--expected-revision',String(rev)];
  assert.equal(run(gate,null,3).verdict,'inconclusive');
  const positive = make('passed_assertion');
  const negative = make('failed_assertion');
  assert.equal(run(ingest(2),{...negative,outcome:'passed_assertion'},69).code,'RECEIPT_UNAVAILABLE');
  assert.equal(run(ingest(2),negative).revision,3);
  assert.equal(run(gate,null,2).verdict,'not_supported');
  assert.equal(run(ingest(3),negative).revision,3);
  assert.equal(run(ingest(3),positive).revision,4);
  assert.ok(run(gate,null,3).gaps.includes('QUALIFIED_CONFLICT'));
  fs.appendFileSync(path.join(project,selection.testFile),'\n// Changed test.');
  assert.deepEqual(run(gate,null,3).evidenceIds,[]);
  fs.unlinkSync(file);
  assert.equal(run(gate,null,3).assurance,'unestablished');
});


test('concurrent captures commit exactly one revision', async t => {
  const {run,project,state,script} = fixture(t,'codex');
  fs.writeFileSync(path.join(project,'artifact.txt'),'expected');
  const task = run(['task','--input','-','--accept-local'],sample);
  const args = [script,'capture','--task',task.taskId,'--recipe','artifact','--source','artifact.txt','--expected-revision','1','--evaluate'];
  function capture() {
    const child = spawn(process.execPath,args,{cwd:project,stdio:'ignore',env:{...process.env,LOCALAPPDATA:state,XDG_STATE_HOME:state}});
    return new Promise((resolve,reject) => {
      child.once('error',reject);
      child.once('close',resolve);
    });
  }
  const pin = run(['handoff','--task',task.taskId]);
  const lock = path.join(state,'EPTI','projects',pin.anchor,'write.lock');
  fs.writeFileSync(lock,JSON.stringify({pid:process.pid,nonce:randomUUID()}));
  assert.equal(await capture(),75);
  assert.ok(fs.existsSync(lock));
  fs.writeFileSync(lock,JSON.stringify({pid:2147483647,nonce:randomUUID()}));
  const results = await Promise.all([capture(),capture()]);
  assert.deepEqual(results.sort((a,b) => a-b),[0,75]);
  const decision = run(['evaluate','--task',task.taskId]);
  assert.equal(decision.verdict,'supported');
  assert.equal(decision.evidenceIds.length,1);
  assert.equal(run(['detail','--task',task.taskId]).revision,2);
  const locator = run(['handoff','--task',task.taskId]);
  const full = path.join(state,'EPTI','projects',locator.anchor,'history.bin');
  const fd = fs.openSync(full,'wx');
  try { fs.ftruncateSync(fd,20 * 1024 * 1024); } finally { fs.closeSync(fd); }
  assert.equal(run(['capture',...args.slice(2,-2),'2','--evaluate'],null,73).code,'STATE_LIMIT');
  assert.equal(run(['resume','--input','-'],locator).verdict,'supported');
});

test('reviewing changed code against an unchanged contract keeps traceability and retry checks',()=>{
  const catalog=loadRules(sources);
  const facts={'specification.changed':false,'implementation.changed':true,'delivery.retry_possible':true,'effect.persistent':false};
  for(const profile of ['fast','standard','deep']){
    const units=selectRules(catalog,{facts,profile});
    for(const id of ['SCC-03','JOB-05']) assert.equal(units.find(u=>u.id===id).applicability,'applicable');
    const delivered=reviewUnits(units,profile);
    const byId=id=>delivered.find(u=>u.id===id);
    assert.ok(byId('SCC-03').body);
    assert.equal(Boolean(byId('SCC-01').body),profile!=='fast');
    assert.equal(Boolean(byId('UX-01').body),profile==='deep');
  }
});

test('Claude package registers a bounded engineering policy reminder on session changes', () => {
  const hookFile=new URL('packages/epti-claude/hooks/hooks.json',root);
  const config=JSON.parse(fs.readFileSync(hookFile,'utf8'));
  const [entry]=config.hooks.SessionStart;
  const matcher=new RegExp(entry.matcher);
  for (const event of ['startup','resume','clear','compact']) assert.ok(matcher.test(event));
  assert.equal(entry.hooks.length,1);
  const hook=entry.hooks[0];
  assert.equal(hook.type,'command');
  assert.match(hook.command,/^echo "[a-zA-Z0-9 :/.,-]+"$/);
  assert.match(hook.command,/engineering.*epti:policy/);
  assert.ok(Buffer.byteLength(hook.command)<=220);
  assert.ok(!fs.existsSync(new URL('packages/epti-codex/hooks/hooks.json',root)));
});

test('QUAL-06 delivers the section four evidence requirements for a proposed deletion on both hosts', () => {
  for (const host of ['claude', 'codex']) {
    const directory = new URL('packages/epti-' + host + '/skills/audit/references/', root);
    const catalog = loadRules(directory);
    for (const profile of ['fast', 'standard', 'deep']) {
      const selected = selectRules(catalog, {facts: {'behavior.removed': true}, profile});
      const rule = reviewUnits(selected, profile).find(unit => unit.id === 'QUAL-06');
      assert.equal(rule.applicability, 'applicable');
      const section = rule.body.split('  4. ')[1].split('  5. ')[0];
      const replacement = section.split('REPLACED:')[1]?.split('RETIRED:')[0] ?? '';
      const retirement = section.split('RETIRED:')[1]?.split('Unfinished:')[0] ?? '';
      assert.match(replacement, /replacement code path and cited evidence of production use/);
      assert.match(replacement, /contract parity for each consumer/);
      assert.match(retirement, /owner, decision date and source/);
      assert.match(retirement, /no remaining callers or external consumers/);
      assert.match(retirement, /data removal plan.*retention.*holds/s);
      assert.match(retirement, /no stored data.*evidence/);
      assert.match(retirement, /missing.*PREMATURE/s);
      assert.match(section, /Unfinished:.*PREMATURE.*PROGRAM-STATUS.*deletion list/s);
      assert.match(section, /partial replacement.*PREMATURE/i);
      assert.match(rule.body, /all seven sections passed/);
      assert.match(rule.body, /SAFE block must cite.*REPLACED or RETIRED/s);
      assert.doesNotMatch(rule.body, /including retirement without replacement/);
    }
  }
});

test('a removal proposal, uncovered enum or required hook selects the full rule in every profile', () => {
  const catalog = loadRules(sources);
  const cases = [
    ['QUAL-06', {'code.removal': true, 'behavior.removed': false}],
    ['QUAL-06', {'removal.proposed': true, 'behavior.removed': false, 'code.removal': false}],
    ['SCC-02', {'enum.defined': true, 'enum.used': false}],
    ['QUAL-04', {'coverage.gap': true, 'behavior.removed': false}],
    ['GOV-05', {'hooks.required': true, 'hooks.configured': false}]
  ];
  for (const profile of ['fast', 'standard', 'deep']) {
    for (const [id, facts] of cases) {
      const rows = reviewUnits(selectRules(catalog, {facts, profile}), profile);
      const rule = rows.find(row => row.id === id);
      assert.equal(rule?.applicability, 'applicable', profile + ' ' + id);
      assert.ok(rule.body);
    }
    const row = selectRules(catalog, {facts: {'hooks.configured': false}, profile})
      .find(rule => rule.id === 'GOV-05');
    assert.equal(row.applicability, 'unknown');
  }
});

test('QUAL-06 rejects a reachable replacement with unobserved or lost state', t => {
  for (const host of ['claude','codex']) {
    const {run,project} = fixture(t,host);
    const report = ['baseline: recording','change tab: stopped',''].join('\n');
    fs.writeFileSync(path.join(project,'run.log'),report);
    const evidence = {file:'run.log',sha256:hash(report),lines:[1]};
    const requirements = [
      {key:'baseline',kind:'baseline',expected:'recording'},
      {key:'change tab',kind:'transition',expected:'recording'}
    ];
    const observations = [{key:'baseline',observed:'recording',basis:'run',evidence}];
    const args = ['parity','--input','-'];
    const check = (code=3) => run(args,{requirements,observations},code).sectionFour;
    assert.equal(check(),'PREMATURE');
    observations.push({key:'change tab',observed:'stopped',basis:'run',evidence:{...evidence,lines:[2]}});
    assert.equal(check(),'PREMATURE');
    observations[1].observed='recording';
    observations[1].basis='trace';
    assert.equal(check(),'PREMATURE');
    observations[1].basis='run';
    assert.equal(check(),'PREMATURE'); // The cited line still reports a stopped recorder.
    fs.writeFileSync(path.join(project,'run.log'),['baseline: recording','change tab: recording',''].join('\n'));
    assert.equal(check(),'PREMATURE');
    for (const obs of observations) obs.evidence.sha256=hash(fs.readFileSync(path.join(project,'run.log')));
    assert.equal(check(0),'REVIEW_REQUIRED');
    observations.pop(); requirements.pop();
    assert.equal(check(),'PREMATURE');
  }
});

// Exercise the shipped runtime in a disposable project using only the fixed sources in the selected Git revision.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonical, digest, hash } from '../src/shared/strict-json.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
assert.ok(!process.env.GITHUB_SHA || process.env.GITHUB_SHA===revision);
const output=process.argv[2];
assert.ok(output && process.argv.length===3,'Select a new output file');
const tmp=fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()),'epti-ci-'));
const project=path.join(tmp,'project'), state=path.join(tmp,'state');
const env={...process.env,LOCALAPPDATA:state,XDG_STATE_HOME:state,HOME:tmp};
delete env.NODE_OPTIONS;
delete env.NODE_TEST_CONTEXT;
const cli=path.join(root,'packages/epti-codex/runtime/epti.mjs');
function run(args,input) {
  return JSON.parse(execFileSync(process.execPath,[cli,...args],{cwd:project,env,input:JSON.stringify(input),encoding:'utf8'}));
}
try {
  const file='src/core/decision.mjs', testFile='test/core/decision-table.test.mjs';
  for (const name of [file,testFile]) {
    const target=path.join(project,name);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,execFileSync('git',['show',revision+':'+name],{cwd:root}));
  }
  const sha256=hash(fs.readFileSync(path.join(project,file)));
  const key='decision', testName='accepted obligations met';
  const contract={schemaVersion:1,inventory:'closed',assertions:[{kind:'test_assertion',key,file,sha256}]};
  const task=run(['task','--input','-'],contract);
  const args=['--task',task.taskId];
  const info=run(['detail',...args]);
  const selection={key,testFile,testName};
  const plan=run(['prepare',...args,'--input','-'],selection);
  const registration=run(['record',...args,'--input','-','--expected-revision',String(task.revision)],{kind:'check_recipe',selection});
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const expiresAt=new Date(Date.now()+3600000).toISOString();
  const {reporterDigest,environmentDigest,inputsDigest}=plan;
  const binding={projectAnchor:info.projectAnchor,contractDigest:info.contractDigest,issuer:'package-ci',
    origin:'verified_ci',reporterDigest,environmentDigest,inputsDigest,expiresAt};
  const policy={schemaVersion:1,...binding,publicKey:publicKey.export({type:'spki',format:'pem'})};
  const ref=digest(policy);
  const stateBase=process.platform==='darwin' ? path.join(tmp,'Library','Application Support') : state;
  const folder=path.join(stateBase,'EPTI','authorities');
  fs.mkdirSync(folder,{recursive:true,mode:0o700});
  fs.writeFileSync(path.join(folder,ref+'.json'),JSON.stringify(policy),{flag:'wx',mode:0o600});
  const check=spawnSync(plan.executable,plan.argv,{cwd:project,env,encoding:'utf8',timeout:30000});
  if (check.error) throw check.error;
  const lines=check.stdout.split(/\r?\n/);
  const passed=check.status===0;
  for (const line of ['1..1','# tests 1','# cancelled 0','# skipped 0','# todo 0',
    '# pass '+Number(passed),'# fail '+Number(!passed),(passed?'ok':'not ok')+' 1 - '+testName]) {
    assert.ok(lines.includes(line),'Missing named test evidence: '+line);
  }
  assert.ok(passed || check.status===1);
  const signed={schemaVersion:1,...binding,id:randomUUID(),taskId:task.taskId,assertion:key,policyRef:ref,
    subjectDigest:sha256,observedAt:new Date().toISOString(),outcome:passed?'passed_assertion':'failed_assertion'};
  const receipt={...signed,signature:sign(null,Buffer.from(canonical(signed)),privateKey).toString('base64')};
  const imported=run(['import',...args,'--expected-revision',String(registration.revision),'--gate-policy',ref,'--input','-'],receipt);
  const decision=run(['evaluate',...args,'--gate-policy',ref]);
  assert.equal(decision.assurance,'pinned_policy');
  assert.equal(decision.verdict,passed?'supported':'not_supported');
  assert.deepEqual(decision.evidenceIds,[receipt.id]);
  fs.writeFileSync(output,JSON.stringify({revision,testFile,testName,policy,receipt,verdict:decision.verdict,
    taskRevision:imported.revision},null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(testName,decision.verdict,revision);
  if (!passed) process.exitCode=2;
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}

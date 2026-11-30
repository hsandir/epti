import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { hash } from '../../src/shared/strict-json.mjs';

test('control gate binds the observed answer, fixture, graders and unique run', t => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const controls = path.join(root, 'evals-controls');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'epti-control-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const file = path.join(dir, 'observations.json');
  const manifest = JSON.parse(fs.readFileSync(path.join(controls,'manifest.json')));
  const cases = fs.readdirSync(controls, {withFileTypes:true})
    .filter(entry => entry.isDirectory() && entry.name !== 'results')
    .map(({name}) => {
      const prompt = fs.readFileSync(path.join(controls, name, 'prompt.md'));
      const answer = prompt.toString().replaceAll('\r\n','\n').split('BEGIN RESPONSE\n')[1].split('\nEND RESPONSE')[0];
      const pin = manifest[name];
      const graders = fs.readdirSync(path.join(controls, name, 'graders')).map(name => ({name,scored:true,passed:false,digest:pin.graders[name].digest}));
      return {name,arms:{none:[{answer,answerDigest:hash(answer),fixtureDigest:pin.fixtureDigest,runId:pin.runId,caseId:pin.caseId,controlId:name,arm:'none',status:'complete',graders,passed:false}]}};
    });
  function check(mutate, expected) {
    const rows = structuredClone(cases);
    const run = rows[0].arms.none[0];
    mutate(run,rows);
    fs.writeFileSync(file,JSON.stringify({status:'complete',cases:rows}));
    const result = spawnSync(process.execPath,[path.join(root,'scripts/check-controls.mjs'),file],{encoding:'utf8'});
    assert.equal(result.status,expected,result.stdout + result.stderr);
  }
  check(() => {},0);
  for (const mutate of [
    run => {run.answer += '!'; run.answerDigest = hash(run.answer);},
    run => {run.answer += ' '; run.answerDigest = hash(run.answer);},
    run => {run.graders[0].digest = hash('other');},
    run => {run.status = 'partial';},
    run => {run.arm = 'other';},
    run => {run.runId = 'other';},
    run => {run.fixtureDigest = hash('other');},
    run => {run.graders.pop();},
    run => {run.graders[0].scored = false;},
    run => {run.passed = true;},
    (run,rows) => {rows[0].arms.none.push(structuredClone(run));},
  ]) check(mutate,1);
});

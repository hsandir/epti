import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizePilot } from '../../scripts/summarize-pilot.mjs';

function sample(host='codex') {
  const attempt=(id,input)=>({id:host+'-'+id,input,cachedInput:10,output:5,elapsedMs:15});
  return {host,task:'retry',hostVersion:'1',model:'test',criteria:'review-v1',
    revision:'a'.repeat(40),pluginVersion:'dev.9',
    baseline:{correct:false,missedHigh:1,attempts:[attempt('one',30)]},
    epti:{correct:true,missedHigh:0,attempts:[attempt('two',60),attempt('three',40)]}};
}
test('paired pilot includes retries and counts cached input once in each host',()=>{
  const [codex,claude]=summarizePilot({version:1,pairs:[sample(),sample('claude')]});
  for (const row of [codex,claude]) {
    assert.equal(row.baseline.tokens,35);
    assert.equal(row.baseline.tokensPerCorrect,null);
    assert.equal(row.baseline.missedHigh,1);
    assert.equal(row.epti.tokensPerCorrect,110);
    assert.equal(row.epti.elapsedMs,30);
    assert.equal(row.epti.cachedInput,20);
  }
  const failed=sample();
  failed.task='other';
  for (const arm of ['baseline','epti']) for(const a of failed[arm].attempts) a.id+='-other';
  failed.epti.correct=false;
  assert.equal(summarizePilot({version:1,pairs:[sample(),failed]})[0].epti.tokensPerCorrect,220);
});
test('pilot rejects incomplete arms, duplicate observations and missing native counters',()=>{
  for (const edit of [
    p=>{delete p.epti;},p=>{p.epti.attempts=[];},p=>{p.epti.attempts[0].id=p.baseline.attempts[0].id;},
    p=>{p.epti.attempts[0].cachedInput=200;},p=>{p.epti.attempts[0].input=null;},
  ]) {
    const p=sample(); edit(p);
    assert.throws(()=>summarizePilot({version:1,pairs:[p]}),{code:'INVALID_INPUT'});
  }
  assert.throws(()=>summarizePilot({version:1,pairs:[sample(),sample()]}),{code:'INVALID_INPUT'});
});

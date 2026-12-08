import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { readSession } from '../../src/context/readers.mjs';
import { openSelected } from '../../src/context/sources.mjs';
import { renderReport } from '../../src/context/report.mjs';
import { options as parseOptions } from '../../src/context/options.mjs';

async function selected(t,rows) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'epti-live-'));
  t.after(() => fs.rm(dir,{recursive:true,force:true}));
  const file = path.join(dir,'selected.jsonl');
  await fs.writeFile(file,rows.map(row => JSON.stringify(row)).join('\n')+'\n');
  return file;
}
const meta = {type:'session_meta',payload:{id:'main'}};
const boundary = {type:'compacted',payload:{}};
const token = n => ({type:'event_msg',payload:{type:'token_count',info:{
  last_token_usage:{input_tokens:n,output_tokens:3},total_token_usage:{input_tokens:n+30,output_tokens:6}}}});
const large = {type:'response_item',payload:{type:'function_call_output',output:'x'.repeat(2*1024*1024)}};
async function summary(file,...args) {
  const options = parseOptions(['--transcript',file,'--format','json','--view','model',...args]);
  const report = JSON.parse(await renderReport(options));
  return report.records[0].data;
}
test('oversized records do not hide later Codex observations or certify the first request',async t=>{
  const file=await selected(t,[meta,boundary,token(11),large,boundary,token(22)]);
  const data=await summary(file,'--window','100');
  assert.equal(data.last_boundary_number,2);
  assert.equal(data.latest_request_input_tokens,22);
  assert.equal(data.first_observed_followup_usage.input_tokens,22);
  assert.equal(data.first_followup_input.value,null);
  assert.equal(data.full_active_headroom.value,null);
  assert.equal(data.scenario_input_headroom.value,0.78);
  assert.ok(data.coverage_reasons.includes('LINE_LIMIT_EXCEEDED'));
});
test('a trailing gap keeps a historical observation distinct from current usage',async t=>{
  const file=await selected(t,[meta,boundary,token(0),{...large,type:'unknown'}]);
  const data=await summary(file);
  assert.equal(data.latest_request_input_tokens,null);
  assert.equal(data.last_observed_usage.input_tokens,0);
  assert.equal(data.last_observed_usage.output_tokens,3);
  assert.equal(data.last_observed_usage.observation_seq,3);
});
test('known Codex metadata does not invalidate a measured counter',async t=>{
  const file=await selected(t,[meta,token(13),{type:'world_state',payload:{full:true,state:{}}},
    {type:'inter_agent_communication_metadata',payload:{trigger_turn:'a'}}]);
  assert.equal((await readSession(file)).coverage.status,'complete_through_watermark');
  assert.equal((await summary(file)).latest_request_input_tokens,13);
});
test('a verified live prefix accepts append and rejects rewrite plus append',async t=>{
  const file=await selected(t,[meta,token(12)]);
  const source=await openSelected(file);
  try {
    const bytes=await fs.readFile(file);
    const proof={length:bytes.length,hash:createHash('sha256').update(bytes).digest('hex'),budget:bytes.length,deadline:performance.now()+5000};
    await fs.appendFile(file,'{}\n');
    assert.equal(await source.verify(proof),bytes.length);
    const changed=Buffer.from(bytes); changed[1]=32;
    await fs.writeFile(file,Buffer.concat([changed,Buffer.from('{}\n{}\n')]));
    await assert.rejects(source.verify(proof),{code:'SOURCE_SCOPE_MISMATCH'});
  } finally {await source.handle.close();}
});
test('Claude request observations survive an oversized record and recover on the next message',async t=>{
  const message = (id,n) => ({type:'assistant',sessionId:'s',message:{id,usage:{input_tokens:n,output_tokens:2,cache_read_input_tokens:0,cache_creation_input_tokens:0}}});
  const file=await selected(t,[message('a',10),{type:'user',sessionId:'s',message:{content:'x'.repeat(2*1024*1024)}},message('b',30)]);
  assert.equal((await summary(file)).latest_request_input_tokens,30);
});

test('large compact history survives escaped text and nested decoy fields',async t=>{
  const payload={replacement_history:[{type:'message',content:['\u{1f916}'.repeat(300000),{nested:['"type":"compacted"',true,null,-1.25e20]}]}],
    latest_token_usage_record:{usage:{input_tokens:741}}};
  const file=await selected(t,[meta,{payload,type:'compacted'},token(14)]);
  const data=await summary(file);
  assert.deepEqual(data.pre_input_by_compaction,[[1,741]]);
  assert.equal(data.latest_request_input_tokens,14);
  assert.equal(data.composition.status,'unavailable');
  await fs.writeFile(file,JSON.stringify(meta)+'\n'+JSON.stringify({type:'compacted',payload}).slice(0,-2)+'\n'+JSON.stringify(token(18)));
  assert.equal((await summary(file)).last_boundary_number,null);
});
test('large irrelevant output keeps current usage and foreign metadata fails closed',async t=>{
  const file=await selected(t,[meta,token(19),large]);
  assert.equal((await summary(file)).latest_request_input_tokens,19);
  await fs.appendFile(file,JSON.stringify({type:'session_meta',payload:{padding:large.payload.output,id:'foreign'}})+'\n');
  await assert.rejects(readSession(file),{code:'SOURCE_SCOPE_MISMATCH'});
});
test('visible composition is independent of missing token counters and retains each boundary',async t=>{
  const rows=[{type:'session_meta',payload:{id:'main',base_instructions:{text:'text'}}}];
  for (const pre of [0,235]) rows.push({type:'compacted',payload:{latest_token_usage_record:{usage:{input_tokens:pre}},
    replacement_history:[{type:'message',role:'developer',content:[{type:'input_text',text:'<skills_instructions>PRIVATE_NAME'}]},
      {type:'compaction',encrypted_content:'PRIVATE_CONTENT'}]}});
  const file=await selected(t,rows);
  const data=await summary(file);
  assert.equal(data.latest_request_input_tokens,null);
  assert.deepEqual(data.pre_input_by_compaction,[[1,0],[2,235]]);
  assert.equal(data.startup_instruction_bytes,4);
  assert.deepEqual(data.composition.largest,[{type:'skills',bytes:33,estimated_tokens:8.25}]);
  assert.match(data.composition.review,/skill/);
  const options=parseOptions(['--transcript',file,'--format','json','--view','full']);
  const page=await renderReport(options,{recipient:'local_terminal'});
  assert.doesNotMatch(page,/PRIVATE_/);
  assert.deepEqual(JSON.parse(page).records.filter(r=>r.kind==='component' && r.data.phase==='after_compaction').map(r=>r.data.boundary),[1,2]);
});

test('setup parts keep their own sizes and exclude task content and later tool calls',async t=>{
  const message=(role,parts)=>({type:'response_item',payload:{type:'message',role,content:parts.map(text=>({type:'input_text',text}))}});
  const file=await selected(t,[meta,message('developer',['<skills_instructions>list','<tools>schema']),
    message('user',['PRIVATE_TASK']),message('developer',['PRIVATE_LATER']),token(14)]);
  const report=JSON.parse(await renderReport(parseOptions(['--transcript',file,'--format','json']),{recipient:'local_terminal'}));
  const rows=report.records.filter(r=>r.kind==='component').map(r=>r.data);
  assert.deepEqual(rows.map(r=>[r.type,r.bytes]),[['skills',25],['tools',13]]);
  assert.ok(rows.every(r=>r.phase==='startup' && r.review));
  assert.doesNotMatch(JSON.stringify(report),/PRIVATE_/);
});

test('visible interval bytes reset at each boundary and stay distinct from retained input',async t=>{
  const output=n=>({type:'response_item',payload:{type:'function_call_output',output:'x'.repeat(n)}});
  const file=await selected(t,[meta,output(100),boundary,output(32),boundary]);
  const data=await summary(file);
  assert.equal(data.before_compaction.bytes,32);
  assert.equal(data.before_compaction.type,'tool_output');
  assert.match(data.before_compaction.review,/local log before the model receives/);
  assert.match(data.before_compaction.review,/only relevant lines and the log path/);
  assert.equal(data.composition.status,'unavailable');
  const page=JSON.parse(await renderReport(parseOptions(['--transcript',file,'--format','json']),{recipient:'local_terminal'}));
  assert.deepEqual(page.records.filter(r=>r.data?.phase==='before_compaction').map(r=>r.data.bytes),[100,32]);
});

test('oversized tool text contributes decoded UTF-8 bytes without retaining content',async t=>{
  const text=('a'.repeat(65000)+'\\\n\u{1f916}').repeat(18);
  const file=await selected(t,[meta,{type:'response_item',payload:{type:'function_call_output',output:text}},boundary]);
  const raw=(await fs.readFile(file,'utf8')).replaceAll('\u{1f916}','\\ud83e\\udd16');
  await fs.writeFile(file,raw);
  assert.equal((await summary(file)).before_compaction.bytes,Buffer.byteLength(text));
});

test('native tool output arrays count only visible text across the physical line limit',async t=>{
  const part=text=>({type:'input_text',text});
  const out=text=>({type:'response_item',payload:{type:'custom_tool_call_output',output:[part(text),{type:'other',text:'private'},part('123')]}});
  const file=await selected(t,[meta,out('123'),out('x'.repeat(1200000)),boundary]);
  assert.equal((await summary(file)).before_compaction.bytes,1200009);
});

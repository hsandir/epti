import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, appendFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSession } from '../../src/context/readers.mjs';

async function fixture(t, rows) {
  const dir = await mkdtemp(join(tmpdir(), 'epti-reader-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'session.jsonl');
  await writeFile(file, rows.map(row => typeof row === 'string' ? row : JSON.stringify(row)).join('\r\n') + '\r\n');
  return file;
}

const event = (source_seq, event_kind, fields = {}) => ({
  schema_version: '1', host: 'codex', session_id: 'main', stream_id: 'one', timestamp: '2025-01-01T00:00:00Z',
  source_seq, event_kind, ...fields,
});
const open = event(1, 'session_opened', {cwd: 'C:/fixture'});
const boundary = (seq, id) => event(seq, 'compaction_completed', {boundary_id: id, trigger:'auto'});
const start = (seq, id) => event(seq, 'model_request_started', {request_id:id, request_kind:'sampling'});
const end = (seq, id, input) => event(seq, 'model_request_completed', {request_id:id, request_kind:'sampling', usage:{input_tokens:input}});

test('verified sequence fixes the first start, ignores old completions and preserves missing slots', async t => {
  const file = await fixture(t, [open,start(2,'old'),boundary(3,'b'),start(5,'later'),start(4,'first'),
    end(6,'old',600),end(7,'later',100),end(8,'first'),end(8,'first'),boundary(9,'c'),event(10,'session_closed')]);
  const session = await readSession(file);
  assert.equal(session.coverage.watermark_seq,10);
  assert.equal(session.coverage.lifecycle,'closed');
  assert.equal(session.requests.length,3);
  const [a,b] = session.boundaries;
  assert.equal(a.base,null);
  assert.equal(a.baseReason,'USAGE_UNAVAILABLE');
  assert.deepEqual(a.followups.map(x => x.context),[null,100]);
  assert.equal(b.baseReason,'UNAVAILABLE_NO_ELIGIBLE_REQUEST');
});

test('only a complete active interval may be pending and a late unbound completion supplies no base', async t => {
  const file = await fixture(t,[open,boundary(2,'b'),start(3,'a')]);
  assert.equal((await readSession(file)).boundaries[0].baseReason,'PENDING_FIRST_REQUEST');
  await appendFile(file, JSON.stringify(end(5,'a',0))+'\n');
  const partial = await readSession(file);
  assert.equal(partial.boundaries[0].base,null);
  assert.equal(partial.coverage.watermark_seq,3);
  assert.equal(partial.coverage.status,'partial');
  const native = await fixture(t,[{type:'session_meta',payload:{id:'main',cwd:'C:/fixture'}},
    {type:'compacted',payload:{}},{type:'token_usage_record',payload:{thread_id:'main',response_id:'late',usage:{input_tokens:123}}}]);
  assert.equal((await readSession(native)).boundaries[0].baseReason,'REQUEST_BINDING_UNKNOWN');
});

test('structural native decoding tolerates BOM, spacing, wide header and UTF-8, dropping private labels', async t => {
  const file = await fixture(t,['\uFEFF { "entry" : "'+'x'.repeat(132*1024)+'", "subtype" : "compact_boundary", "type" : "system", "compactMetadata":{} }',
    {type:'attachment',attachment:{type:'instructions',files:[{path:'PRIVATE_PATH',content:'\u03bb\u{1f600}'}]}},
    '{"type":"system","subtype":"compact_boundary",','{"junk":"PRIVATE_CONTENT"}']);
  const session = await readSession(file);
  assert.equal(session.format,'claude');
  assert.equal(session.boundaries.length,1);
  assert.deepEqual(session.baseItems.map(x=>[x.type,x.bytes]),[['instructions',6]]);
  assert.equal(session.coverage.status,'partial');
  assert.doesNotMatch(JSON.stringify(session),/PRIVATE_/);
});

test('identity, byte, physical line, deadline and cursor limits fail closed', async t => {
  const file = await fixture(t,[open,boundary(2,'b')]);
  const s = await readSession(file);
  assert.match(s.sourceDigest,/^[0-9a-f]{64}$/);
  await assert.rejects(readSession(file,{sessionId:'other'}),{code:'SOURCE_SCOPE_MISMATCH'});
  await assert.rejects(readSession(file,{project:'C:/elsewhere'}),{code:'SOURCE_SCOPE_MISMATCH'});
  const capped = await readSession(file,{maxBytes:5});
  assert.equal(capped.bytesRead,5);
  assert.equal(capped.coverage.status,'partial');
  const expired = await readSession(file,{deadline:performance.now()-1});
  assert.equal(expired.bytesRead,0);
  assert.equal(expired.coverage.reason,'DEADLINE_EXCEEDED');
  await appendFile(file,'x'.repeat(1024*1024+1)+'\n');
  await assert.rejects(readSession(file,{sourceDigest:s.sourceDigest}),{code:'CURSOR_SOURCE_CHANGED'});
  assert.ok((await readSession(file)).coverage.reasons.includes('LINE_LIMIT_EXCEEDED'));
  await assert.rejects(readSession(join(file,'..')),{code:'SOURCE_SCOPE_MISMATCH'});
  if (process.platform !== 'win32') {
    await symlink(file,file+'.link');
    await assert.rejects(readSession(file+'.link'),{code:'SOURCE_SCOPE_MISMATCH'});
  }
});

test('long boundary history pages with bounded retained state and a verified zero base', async t => {
  const rows=[open,...Array.from({length:1003},(_,i)=>boundary(i+2,'b'+i)),start(1005,'r'),end(1006,'r',0)];
  const file=await fixture(t,rows);
  const first=await readSession(file);
  assert.equal(first.boundaries.length,1000);
  assert.equal(first.boundaryCount,1003);
  const last=await readSession(file,{boundaryOffset:1000,sourceDigest:first.sourceDigest});
  assert.equal(last.boundaries.length,3);
  assert.equal(last.boundaries[2].base,0);
});

test('configuration snapshots never apply a later window or model to earlier observations', async t => {
  const config=(n,w,m)=>event(n,'model_or_window_changed',{model:m,context_limits:{full_context_window_limit_tokens:w}});
  const file=await fixture(t,[open,config(2,258400,'gpt-5'),boundary(3,'b'),start(4,'r'),end(5,'r',140000),
    config(6,500000,'gpt-5.1'),boundary(7,'c'),start(8,'s'),end(9,'s',140000)]);
  const [a,b]=(await readSession(file)).boundaries;
  assert.deepEqual([a.window,b.window],[258400,500000]);
  assert.notEqual(a.windowEpoch,b.windowEpoch);
  assert.notEqual(a.modelEpoch,b.modelEpoch);
});

test('conflicting claims never leave the affected base observed', async t => {
  const file=await fixture(t,[open,boundary(2,'b'),start(3,'r'),end(4,'r',12),end(5,'r',17)]);
  const session=await readSession(file);
  assert.equal(session.boundaries[0].base,null);
  assert.equal(session.boundaries[0].baseStatus,'inconsistent');
});



test('empty physical lines keep native line order and cumulative observations never enter the request ledger', async t => {
  const native=await fixture(t,[{type:'system',subtype:'compact_boundary'},'',
    {type:'assistant',message:{id:'n',usage:{}}}]);
  const s=await readSession(native);
  assert.equal(s.coverage.watermark_seq,3);
  assert.equal(s.coverage.status,'complete_through_watermark');
  const file=await fixture(t,[open,boundary(2,'b'),start(3,'a'),
    {...end(4,'a',999),usage_scope:'cumulative'},end(5,'a',15)]);
  const r=await readSession(file);
  assert.equal(r.requests.length,1);
  assert.equal(r.boundaries[0].base,15);
});

test('an untrusted stream, unsupported version, or exhausted active table cannot complete a pending base', async t => {
  const rows=[open,boundary(2,'b'),...Array.from({length:257},(_,i)=>start(3+i,'r'+i)),end(260,'r0',150)];
  const s=await readSession(await fixture(t,rows));
  assert.equal(s.boundaries[0].base,null);
  assert.ok(s.coverage.reasons.includes('REQUEST_LIMIT_EXCEEDED'));
  for(const redirect of [{stream_id:'different'},{schema_version:'2'}]) {
    const cut=await readSession(await fixture(t,[open,boundary(2,'b'),start(3,'a'),{...end(4,'a',15),...redirect}]));
    assert.equal(cut.boundaries[0].base,null);
    assert.equal(cut.coverage.watermark_seq,3);
  }
});

test('a duplicate does not revive a tainted source sequence or expose identity-bearing labels', async t => {
  const bad={...end(4,'r',200),model:'gpt-5-secret-canary'};
  const file=await fixture(t,[open,boundary(2,'b'),start(3,'r'),bad,{...bad,usage:{input_tokens:300}}]);
  const s=await readSession(file);
  assert.equal(s.boundaries[0].base,null);
  assert.doesNotMatch(JSON.stringify(s),/secret-canary/);
});

test('bursts stay with the initiating boundary, omit late completions and keep at most three measured slots', async t => {
  const rows=[open,boundary(2,'a'),start(3,'r1'),end(4,'r1',310),start(5,'r2'),end(6,'r2',155),start(7,'late'),
    boundary(8,'b'),end(9,'late',777),start(10,'r3'),end(11,'r3',305),
    start(12,'r4'),end(13,'r4'),start(14,'r5'),end(15,'r5',0),start(16,'r6'),end(17,'r6',888)];
  const [a,b]=(await readSession(await fixture(t,rows))).boundaries;
  assert.deepEqual(a.followups.map(r=>r.context),[310,155]);
  assert.deepEqual(b.followups.map(r=>r.context),[305,null,0]);
});

test('a gap resets epoch knowledge and incomplete streams cannot promise future observations', async t => {
  const rows=[open,event(2,'model_or_window_changed',{context_limits:{full_context_window_limit_tokens:200}}),
    boundary(4,'b')];
  const session=await readSession(await fixture(t,rows));
  assert.equal(session.boundaries[0].window,null);
  assert.notEqual(session.boundaries[0].baseStatus,'pending');
});

test('nested usage fields with invalid types are discarded without coercion', async t => {
  const malformed={...end(4,'r'),usage:{input_tokens:'100',output_tokens:3,private:'CANARY'}};
  const file=await fixture(t,[open,boundary(2,'b'),start(3,'r'),malformed]);
  const session=await readSession(file);
  assert.equal(session.boundaries[0].base,null);
  assert.doesNotMatch(JSON.stringify(session),/CANARY/);
});


test('thousands of ordered unique events can resume a boundary page beyond the identifier cache', async t => {
  const rows=[open,...Array.from({length:5200},(_,i)=>boundary(i+2,'boundary-'+i)),start(5202,'r'),end(5203,'r',21)];
  const file=await fixture(t,rows);
  const s=await readSession(file,{boundaryOffset:5000});
  assert.equal(s.boundaryCount,5200);
  assert.equal(s.boundaries.length,200);
  assert.equal(s.boundaries.at(-1).base,21);
});

test('misbound first-completion limit snapshots never supply a qualified pressure measure', async t => {
  const row={...end(4,'r',42),model_epoch_id:'m2',window_epoch_id:'w3',
    context_limits:{model_epoch_id:'m1',window_epoch_id:'w3',observation_seq:4,active_context_tokens:300}};
  const s=await readSession(await fixture(t,[open,boundary(2,'b'),start(3,'r'),row]));
  assert.equal(s.boundaries[0].base,42);
  assert.equal(s.boundaries[0].contextLimits.active_context_tokens,undefined);
  assert.ok(s.coverage.reasons.includes('LIMIT_BINDING_MISMATCH'));
});


test('external event envelope and schema fixtures share the same required identities', async t => {
  const {readFile}=await import('node:fs/promises');
  const schema=JSON.parse(await readFile(new URL('../../schemas/context-event.schema.json',import.meta.url)));
  const fixtures=JSON.parse(await readFile(new URL('./fixtures/context-events.json',import.meta.url)));
  for(const key of ['schema_version','host','session_id','stream_id','event_kind']) assert.ok(schema.required.includes(key));
  for(const row of fixtures.valid) {
    assert.ok(schema.properties.event_kind.enum.includes(row.event_kind));
    const session=await readSession(await fixture(t,[row]));
    assert.equal(session.format,row.host);
  }
  for(const row of fixtures.invalid) {
    const session=await readSession(await fixture(t,[row]));
    assert.equal(session.coverage.status,'partial');
    assert.equal(session.boundaryCount,0);
  }
});

test('source provenance is opaque and partial starts cannot acquire snapshot bindings from later epochs', async t => {
  const fields={model_epoch_id:'model-A',window_epoch_id:'window-A',host_build:'PRIVATE_BUILD',scope_id:'PRIVATE_SCOPE',
    source_kind:'host_event',source_ref:'PRIVATE_SOURCE'};
  const rows=[open,boundary(2,'b'),{...start(3,'r'),...fields},{...end(4,'r',1),...fields}];
  const request=(await readSession(await fixture(t,rows))).requests[0];
  assert.equal(request.provenance.source_kind,'host_event');
  assert.match(request.provenance.source_ref,/^[0-9a-f]{24}$/);
  assert.doesNotMatch(JSON.stringify(request),/PRIVATE_/);
});


test('a request started before a configuration revision never imports the later completion window', async t => {
  const change=(n,w)=>event(n,'model_or_window_changed',{context_limits:{full_context_window_limit_tokens:w}});
  const completion={...end(6,'r',140),context_limits:{observation_seq:6,full_context_window_limit_tokens:999,active_context_tokens:900}};
  const file=await fixture(t,[open,change(2,200),boundary(3,'b'),start(4,'r'),change(5,999),completion]);
  const b=(await readSession(file)).boundaries[0];
  assert.equal(b.base,140);
  assert.equal(b.window,null);
  assert.equal(b.contextLimits.active_context_tokens,undefined);
});

test('scope-unknown native requests and syntactically invalid dates cannot become identified measurements', async t => {
  const file=await fixture(t,[{type:'session_meta',payload:{id:'main',cwd:'C:/fixture'}},
    {type:'token_usage_record',timestamp:'2025-02-30T01:02:03Z',payload:{response_id:'r',usage:{input_tokens:93}}}]);
  const s=await readSession(file);
  assert.equal(s.requests.length,0);
  assert.equal(s.coverage.status,'partial');
  const other=await fixture(t,[open,boundary(2,'b'),start(3,'r'),{...end(4,'r',11),timestamp:'2025-02-30T01:02:03Z'}]);
  assert.equal((await readSession(other)).requests[0].ts,null);
});


test('a changed selected file and a redirected parent directory are rejected', async t => {
  const {openSelected}=await import('../../src/context/sources.mjs');
  const {dirname}=await import('node:path');
  const {mkdir,rename}=await import('node:fs/promises');
  const file=await fixture(t,[open]);
  const dir=dirname(file);
  const target=join(dir,'target');
  await mkdir(target);
  await writeFile(join(target,'sentinel'),'must stay private');
  await symlink(target,join(dir,'jump'),process.platform==='win32'?'junction':'dir');
  await assert.rejects(readSession(join(dir,'jump','sentinel')),{code:'SOURCE_SCOPE_MISMATCH'});
  const source=await openSelected(file);
  try {
    await rename(file,file+'.moved');
    await assert.rejects(source.verify(),{code:'SOURCE_SCOPE_MISMATCH'});
    await writeFile(file,JSON.stringify(open));
    await assert.rejects(source.verify(),{code:'SOURCE_SCOPE_MISMATCH'});
  } finally {await source.handle.close();}
});


test('native Codex token_count snapshots retain separate latest and cumulative ledgers', async t => {
  const sample=(last,total,w)=>({type:'event_msg',timestamp:'2025-01-01T12:01:02Z',payload:{type:'token_count',info:{
    model_context_window:w,last_token_usage:last,total_token_usage:total}}});
  const file=await fixture(t,[{type:'session_meta',payload:{id:'main',cwd:'C:/fixture'}},
    {type:'compacted',payload:{}},sample({input_tokens:200,total_tokens:230},{input_tokens:10000,total_tokens:11000},258400),
    sample({input_tokens:300,cached_input_tokens:200,output_tokens:30,private:'PRIVATE_OBSERVATION'},
      {input_tokens:10300,total_tokens:11330},258400)]);
  const s=await readSession(file);
  assert.equal(s.window,258400);
  assert.equal(s.requestCount,0);
  assert.equal(s.boundaries[0].base,null);
  assert.equal(s.hostUsage.latest_current.seq,4);
  assert.equal(s.hostUsage.latest_current.ts,'2025-01-01T12:01:02.000Z');
  assert.equal(s.hostUsage.latest_current.usage.scope,'latest_current');
  assert.equal(s.hostUsage.latest_current.usage.input_tokens.value,300);
  assert.equal(s.hostUsage.cumulative.usage.scope,'cumulative');
  assert.equal(s.hostUsage.cumulative.usage.reported_total.value,11330);
  assert.doesNotMatch(JSON.stringify(s.hostUsage),/PRIVATE_OBSERVATION/);
});

test('a missing latest snapshot remains distinct from cumulative data and a new model epoch drops historical snapshots', async t => {
  const head={type:'session_meta',payload:{id:'m',cwd:'C:/fixture'}};
  const obs={type:'event_msg',payload:{type:'token_count',info:{total_token_usage:{input_tokens:90}}}};
  const file=await fixture(t,[head,obs]);
  const s=await readSession(file);
  assert.equal(s.hostUsage.latest_current,null);
  assert.equal(s.hostUsage.cumulative.usage.input_tokens.value,90);
  await appendFile(file,JSON.stringify({type:'turn_context',payload:{model:'gpt-5'}})+'\n');
  const next=await readSession(file);
  assert.equal(next.hostUsage.cumulative,null);
});

test('history retains certified first bases across blocks and preserves a missing baseline as unknown', async t => {
  const {history}=await import('../../src/context/analysis.mjs');
  const rows=[open,event(2,'model_or_window_changed',{model:'gpt-5',context_limits:{full_context_window_limit_tokens:300000}}),
    boundary(3,'low'),start(4,'first'),end(5,'first',100)];
  for (let i=0;i<999;i++) rows.push(boundary(i+6,'middle-'+i));
  rows.push(boundary(1005,'high'),start(1006,'next'),end(1007,'next',130));
  const file=await fixture(t,rows);
  const page=await readSession(file,{boundaryOffset:1000});
  assert.equal(page.coverage.status,'partial');
  assert.ok(page.coverage.reasons.includes('BOUNDARY_PAGE'));
  const [r]=history(page);
  assert.deepEqual([r.number,r.base,r.baseStatus,r.growth,r.growthStatus,r.growthReason],
    [1001,130,'observed',.3,'observed',null]);
  assert.notEqual(r.firstComparableBoundaryId,r.id);
  const [missing]=history({...page,priorBaselines:undefined,boundaryOffset:0});
  assert.deepEqual([missing.number,missing.growth,missing.growthReason],[1001,null,'BASELINE_OUTSIDE_PAGE']);
});

test('exhausted prefix capacity never seeds a new growth comparison from the first visible row', async t => {
  const {history}=await import('../../src/context/analysis.mjs');
  const rows=[open];
  let n=2;
  for (let i=0;i<130;i++) {
    rows.push(event(n++,'model_or_window_changed',{model:'gpt-5',context_limits:{full_context_window_limit_tokens:1000+i}}),
      boundary(n++,'b'+i),start(n++,'r'+i),end(n++,'r'+i,10+i));
  }
  rows.push(boundary(n++,'again'),start(n++,'extra'),end(n++,'extra',200));
  const page=await readSession(await fixture(t,rows),{boundaryOffset:130});
  const [row]=history(page);
  assert.equal(row.base,200);
  assert.equal(row.growth,null);
  assert.equal(row.growthReason,'BASELINE_CACHE_LIMIT');
});

test('Claude project reports follow same-session child directories and exclude foreign intervals', async t => {
  const cwd=process.cwd();
  const row=(folder,sessionId='one')=>({type:'system',subtype:'compact_boundary',sessionId,cwd:folder});
  const file=await fixture(t,[row(cwd),row(join(cwd,'child')),row(join(cwd,'..','other')),row(undefined),row(cwd)]);
  const result=await readSession(file,{host:'claude',project:cwd,sessionId:'one'});
  assert.equal(result.boundaryCount,3);
  assert.equal(result.cwd,cwd);
  assert.ok(result.coverage.reasons.includes('PROJECT_SCOPE_GAP'));
  await appendFile(file,JSON.stringify(row(join(cwd,'child'),'two'))+'\n');
  await assert.rejects(readSession(file,{host:'claude',project:cwd,sessionId:'one'}),{code:'SOURCE_SCOPE_MISMATCH'});
});

test('Claude bookkeeping preserves startup, reload measurements and actual tool content', async t => {
  const id='one';
  const record=(type,fields={})=>({type,sessionId:id,...fields});
  const meta=record('data-flow-records',{records:[]});
  const load=record('attachment',{attachment:{type:'instructions',files:[{path:'CLAUDE.md',content:'rules'}]}});
  const result=record('user',{uuid:'result',message:{content:[{type:'tool_result',content:'read'}]}});
  const response=record('assistant',{uuid:'message',message:{id:'answer',usage:{input_tokens:80,cache_creation_input_tokens:0,cache_read_input_tokens:0,output_tokens:3},
    content:[{type:'tool_use',input:{a:1}}]}});
  const boundary=record('system',{subtype:'compact_boundary'});
  const file=await fixture(t,[meta,load,{...boundary,uuid:'first',timestamp:'2026-12-07T12:00:00Z'},meta,
    {...load,uuid:'load',parentUuid:'first',timestamp:'2026-12-07T11:59:59Z'},response,result,result,boundary,
    record('attachment',{attachment:{type:'hook_additional_context',hookEvent:'SessionStart',
      content:['SESSION COMPACTION WARNING: this session has compacted 28 times; see policy']}})]);
  const session=await readSession(file);
  assert.deepEqual(session.coverage.reasons,[]);
  assert.equal(session.boundaries[0].reloadAttachments[0].ts,session.boundaries[0].ts);
  assert.equal(session.lastHookCount,28);
  assert.equal(session.startupFiles['CLAUDE.md'],5);
  assert.equal(session.boundaries[0].fileSizes['CLAUDE.md'],5);
  assert.equal(session.boundaries[0].firstObserved.usage.input_tokens.value,80);
  assert.equal(session.boundaries[0].base,null);
  const before=Object.fromEntries(session.boundaries[1].before.map(x=>[x.type,x.bytes]));
  assert.equal(before.tool_input,7);
  assert.equal(before.tool_output,4);
  await appendFile(file,JSON.stringify(record('unknown-event'))+'\n');
  assert.ok((await readSession(file)).coverage.reasons.includes('SCHEMA_UNSUPPORTED'));
});

test('Claude routing and cost records preserve startup, usage and the observed follow-up', async t => {
  const record = (type, fields = {}) => ({type, sessionId:'one', timestamp:'2026-12-08T12:00:00Z', ...fields});
  const listing = record('attachment', {attachment:{type:'skill_listing', content:'skill list'}});
  const boundary = record('system', {uuid:'b', subtype:'compact_boundary', compactMetadata:{preTokens:49076, postTokens:8954}});
  const usage = record('assistant', {parentUuid:'b', message:{id:'answer', usage:{
    input_tokens:27992, output_tokens:150, cache_read_input_tokens:0, cache_creation_input_tokens:0
  }}});
  const route = record('api-request-route');
  const mode = {type:'permission-mode', permissionMode:'default', sessionId:'one'};
  const cost = record('cost-state', {totalCostUSD:2});
  for (const rows of [
    [listing, boundary, usage], [route, listing, boundary, usage], [listing, boundary, cost, usage],
    [listing, boundary, usage, cost], [route, listing, boundary, route, usage, cost], [mode, listing, boundary, mode, usage, mode]
  ]) {
    const session = await readSession(await fixture(t, rows));
    assert.deepEqual(session.coverage.reasons, []);
    assert.equal(session.startupItems.length, 1);
    assert.equal(session.boundaries[0].post, 8954);
    assert.equal(session.boundaries[0].firstObserved.usage.input_tokens.value, 27992);
    assert.equal(session.boundaries[0].base, null);
    assert.equal(session.latestRequest.usage.input_tokens.value, 27992);
  }
});

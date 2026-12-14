import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readSession } from '../../src/context/readers.mjs';
import { dailySavings, addSession, savingsLines } from '../../src/context/savings.mjs';
import { options } from '../../src/context/options.mjs';
import { renderReport } from '../../src/context/report.mjs';

const cli=fileURLToPath(new URL('../../src/context-watch.mjs',import.meta.url));
const now=Date.parse('2026-12-02T12:00:00Z');
const date=n=>new Date(now+n).toISOString();
const project=process.cwd();
async function folder(t) {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'epti-daily-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  return dir;
}
const save=(file,rows)=>fs.writeFile(file,rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
const metadata=(id,cwd)=>({type:'session_meta',payload:{id,cwd}});
const model={type:'turn_context',payload:{model:'gpt-6.2-sol'}};
function compact(ts,text='<tools>private item',n=100) {
  return {type:'compacted',timestamp:ts,payload:{latest_token_usage_record:{usage:{input_tokens:n}},replacement_history:[
    {type:'message',role:'developer',content:[{type:'input_text',text}]}
  ]}};
}
function counter(ts,input,output,totalInput,totalOutput) {
  return {type:'event_msg',timestamp:ts,payload:{type:'token_count',info:{
    model_context_window:1000,last_token_usage:{input_tokens:input,output_tokens:output},total_token_usage:{input_tokens:totalInput,output_tokens:totalOutput}
  }}};
}
test('daily loads use the previous boundary and count only additional identical copies',async t=>{
  const file=path.join(await folder(t),'daily.jsonl');
  const b=time=>{
    const row=compact(date(time),'<tools>'+'.'.repeat(73));
    const list=row.payload.replacement_history;
    list.push(...Array(3).fill(list[0]));
    return row;
  };
  await save(file,[metadata('s',project),model,b(-86400001),counter(date(-86400000),90,1,90,1),
    b(-4000),counter(date(-3000),90,1,180,2),compact(date(0))]);
  const result=dailySavings(now);addSession(result,await readSession(file));
  const tools=result.groups.get('tools');
  assert.deepEqual([result.boundaries,tools.events,tools.matched,tools.compared,tools.tokens,tools.candidate],[1,1,1,1,80,60]);
  assert.match(savingsLines(result).join('\n'),/30-day projection: about 25.71/);
  const small=compact(date(-4000),'<tools>'+'.'.repeat(73));
  await save(file,[metadata('s',project),model,b(-86400001),counter(date(-86400000),90,1,90,1),small]);
  const improved=dailySavings(now);addSession(improved,await readSession(file));
  assert.equal(improved.groups.get('tools').candidate,0);
  assert.doesNotMatch(savingsLines(improved).join('\n'),/50%|USD|30-day projection: about/);
});
test('unbound zero reset cannot take the first follow-up position; observed zero output is valid',async t=>{
  const file=path.join(await folder(t),'counter.jsonl');
  await save(file,[metadata('s',project),counter(date(-300),7,2,7,2),compact(date(-200)),counter(date(-100),0,0,7,2),
    counter(date(-50),16,0,23,2)]);
  const s=await readSession(file);
  assert.equal(s.boundaries[0].firstObserved.usage.input_tokens.value,16);
  assert.equal(s.latestRequest.usage.output.value,0);
  assert.equal(s.boundaries[0].base,null);
});
const event=(seq,event_kind,more={})=>({schema_version:'1',host:'codex',session_id:'s',stream_id:'stream',source_seq:seq,
  timestamp:date(-1000),event_kind,...more});
test('time exclusions, inconsistent records and model/window changes do not leak measurements',async t=>{
  const file=path.join(await folder(t),'scope.jsonl');
  const first=[event(1,'session_opened',{cwd:project}),event(2,'compaction_completed',{boundary_id:'a'})];
  const start=event(3,'model_request_started',{request_id:'r',request_kind:'sampling',model_epoch_id:'first',window_epoch_id:'a'});
  const finish=event(4,'model_request_completed',{request_id:'r',request_kind:'sampling',timestamp:date(1000),usage:{input_tokens:124,output_tokens:10},
    model_epoch_id:'second',window_epoch_id:'b',context_limits:{host_build:'build',host_profile:'codex.compaction.3abf3101',
      observation_phase:'request_completed',observation_seq:4,counting_method:'native',model_epoch_id:'second',window_epoch_id:'b',
      active_context_tokens:950,full_context_window_limit_tokens:1000}});
  async function page(extra=[]) {
    return JSON.parse(await renderReport(options(['--transcript',file,'--format','json','--view','full',...extra]),{recipient:'local_terminal'}));
  }
  await save(file,[...first,start,finish]);
  const all=await page();
  assert.equal(all.records.find(r=>r.kind==='boundary').full_active_headroom.value,null);
  const dated=await page(['--until',date(0)]);
  assert.equal(dated.records.find(r=>r.kind==='boundary').base_input_tokens.value,null);
  await save(file,[...first,event(3,'attachment_observed',{timestamp:date(1),attachment_kind:'instructions',utf8_bytes:496})]);
  assert.ok(!(await page(['--until',date(0)])).records.some(r=>r.kind==='attachment'));
  await save(file,[...first,start,finish,{...finish,source_seq:5,usage:{input_tokens:10,output_tokens:20}}]);
  assert.equal((await page()).records.find(r=>r.kind==='usage').data.output_tokens,null);
});
for (const host of ['codex','claude']) test(host+' command reads in-project history and limits an explicit selection to one session',async t=>{
  const dir=await folder(t),other=path.join(dir,'foreign');
  const ids=[1,2,3].map(n=>'12345678-1234-1234-1234-'+String(n).padStart(12,'0'));
  const env={...process.env,CODEX_HOME:dir,CLAUDE_CONFIG_DIR:dir,CLAUDE_PROJECT_DIR:dir,CODEX_THREAD_ID:ids[0],CLAUDE_CODE_SESSION_ID:ids[0],CLAUDE_SESSION_ID:ids[0]};
  const files=[];
  let db;
  if (host==='codex') {
    db=new DatabaseSync(path.join(dir,'state_9.sqlite'));
    db.exec('CREATE TABLE threads (id TEXT,rollout_path TEXT,cwd TEXT,updated_at INTEGER,source TEXT)');
  }
  const ts=new Date(Date.now()-60000).toISOString();
  try {
    for (const [i,id] of ids.entries()) {
      const cwd=i===2?other:dir;
      const file=host==='codex'?path.join(dir,'sessions','rollout-X-'+id+'.jsonl'):path.join(dir,'projects',cwd.replace(/[^a-zA-Z0-9]/g,'-'),id+'.jsonl');
      files.push(file);
      await fs.mkdir(path.dirname(file),{recursive:true});
      await save(file,host==='codex'?[metadata(id,cwd),model,compact(ts)]:[
        {type:'system',subtype:'compact_boundary',sessionId:id,cwd,timestamp:ts},
        {type:'attachment',sessionId:id,cwd,timestamp:ts,attachment:{type:'instructions',files:[{content:'private item'}]}}]);
      db?.prepare('INSERT INTO threads VALUES (?,?,?,?,?)').run(id,file,cwd,Math.floor(Date.now()/1000),i===1?null:'cli');
    }
  } finally {db?.close();}
  async function run(args) {
    const text=execFileSync(process.execPath,[cli,'report','--long','--host',host,...args],{cwd:dir,env,encoding:'utf8'});
    const link=text.match(/\[Full Markdown report\]\(<(.+)>\)/)[1];
    t.after(()=>fs.rm(path.dirname(link),{recursive:true,force:true}));
    const full=await fs.readFile(link,'utf8');
    assert.match(full,/## Component detail/);
    for (const body of [text,full]) {
      assert.match(body,/## Startup context[\s\S]*## Before each compaction[\s\S]*## Reduction priorities[\s\S]*## Last 24 hours/);
      assert.doesNotMatch(body,/private item|12345678-/);
    }
    return text;
  }
  assert.match(await run([]),/Read 1 session\(s\); 1 dated compaction/);
  assert.match(await run(['--project-history']),/Read 2 session\(s\); 2 dated compaction/);
  assert.match(await run(['--transcript',files[1]]),/Read 1 session\(s\); 1 dated compaction/);
  assert.match(await run(['--session',ids[1]]),/Scope: selected session/);
  const mismatch=spawnSync(process.execPath,[cli,'report','--host',host,'--session',ids[0],'--transcript',files[1]],{cwd:dir,env,encoding:'utf8'});
  assert.match(mismatch.stderr,/SOURCE_SCOPE_MISMATCH/);
});

test('stable tool identity measures an actual size change separately from the shortening scenario',async t=>{
  const dir=await folder(t),file=path.join(dir,'change.jsonl');
  function tools(time,size) {
    return {type:'compacted',timestamp:date(time),payload:{replacement_history:[{type:'additional_tools',
      tools:[{name:'private-tool-name',description:'x'.repeat(size)}]}]}};
  }
  const result=dailySavings(now);
  // Project discovery may process a newer session first.
  await save(file,[metadata('later',dir),tools(-200,60)]);
  addSession(result,await readSession(file));
  await save(file,[metadata('earlier',dir),tools(-400,100)]);
  addSession(result,await readSession(file));
  const lines=savingsLines(result).join('\n');
  assert.match(lines,/Observed size changes[\s\S]*\| -10 \|/);
  assert.doesNotMatch(lines,/private-tool-name/);
});

test('native response counters corroborate the first post-compaction response only when the change is exact',async t=>{
  const file=path.join(await folder(t),'counter.jsonl');
  const usage=(i,o)=>({input_tokens:i,output_tokens:o,total_tokens:i+o});
  const boundary=compact(date(-200));
  Object.assign(boundary.payload,{compaction_response_id:'comp',latest_token_usage_record:{
    thread_id:'s',response_id:'old',usage:usage(100,5),thread_token_usage:usage(2000,100)}});
  const next={type:'token_usage_record',timestamp:date(-100),payload:{thread_id:'s',response_id:'next',
    usage:usage(50,2),thread_token_usage:usage(2050,102)}};
  const snapshot=counter(date(-99),50,2,2050,102);
  snapshot.payload.info.model_context_window=1000;
  snapshot.payload.info.last_token_usage.total_tokens=52;
  await save(file,[metadata('s',project),model,boundary,next,snapshot]);
  const result=await readSession(file);
  assert.equal(result.boundaries[0].corroboratedFirst.usage.input_tokens.value,50);
  // A response delta does not prove a request start.
  assert.equal(result.boundaries[0].base,null);
  const md=await renderReport(options(['--transcript',file,'--long']));
  const artifact=md.match(/\[Full Markdown report\]\(<(.+)>\)/)[1];
  t.after(()=>fs.rm(path.dirname(artifact),{recursive:true,force:true}));
  assert.match(md,/948 of 1,000 tokens/);
  assert.match(md,/50 \| Response ID and cumulative change/);
  next.payload.thread_token_usage=usage(2051,102);
  await save(file,[metadata('s',project),model,boundary,next,snapshot]);
  assert.ok(!(await readSession(file)).boundaries[0].corroboratedFirst);
});
test('daily stream keeps the preceding anchor after a thousand old boundaries',async t=>{
  const file=path.join(await folder(t),'history.jsonl'), from=now-86400000;
  await save(file,[metadata('s',project),...Array.from({length:1020},(_,i)=>compact(date(-87000000+i))),
    compact(date(-86400000)),compact(date(-100)),compact(date(0))]);
  const s=await readSession(file,{dailyScan:true,dailyFrom:from,dailyUntil:now,light:true});
  assert.deepEqual(s.boundaries.map(b=>b.number),[1021,1022]);
  assert.equal(s.dailyAnchor.number,1020);
  const report=dailySavings(now);addSession(report,s);
  assert.equal(report.boundaries,2);assert.equal(report.groups.get('tools').matched,2);
});
test('a direct or ambiguous unqualified call keeps the external tool group in the scenario',async t=>{
  const file=path.join(await folder(t),'external.jsonl');
  const b=compact(date(-200));
  b.payload.replacement_history=[{type:'additional_tools',tools:[{type:'namespace',name:'mcp__example',tools:[{name:'find'}]}]}];
  for (const [call,expected] of [[null,true],[{name:'find'},false],[{namespace:'mcp__example',name:'other'},false]]) {
    const rows=[metadata('s',project),b];
    if (call) rows.push({type:'response_item',payload:{type:'function_call',...call}});
    await save(file,rows);const report=dailySavings(now);addSession(report,await readSession(file));
    assert.equal(report.groups.get('tools').deferred>0,expected);
  }
});

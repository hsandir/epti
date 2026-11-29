import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { options } from '../../src/context/options.mjs';
import { readSession } from '../../src/context/readers.mjs';
import { renderReport } from '../../src/context/report.mjs';

const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const hash = 'a'.repeat(64);

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(),'bridge-report-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const file = join(dir,'chosen.jsonl');
  const ev = (source_seq, event_kind, props) => ({schema_version:'1',host:'codex',session_id:'session',
    stream_id:'main',source_seq,event_kind,...props});
  await writeFile(file, [ev(1,'session_opened',{cwd:dir}), ev(2,'compaction_completed',{boundary_id:'boundary'})]
    .map(row=>JSON.stringify(row)).join('\n')+'\n');
  const source = await readSession(file);
  const selection = {projectId:id(1),host:'codex',sessionId:'session',contextEpoch:'after-second-compaction',
    boundaryId:source.boundaries[0].id,boundarySeq:2,sourceDigest:source.sourceDigest,
    taskId:id(2),taskRevision:3,scopeRef:{scopeId:id(3),revision:5}};
  const allowlist = ['obligationId','receiptRefs','availability','validity','freshness'];
  const issuedAt = new Date(Date.now()-60000).toISOString();
  const expiresAt = new Date(Date.now()+60000).toISOString();
  const visible = Array.from({length:16},(_,i)=>id(i+10));
  const grant = {active:true,grantRef:'grant',recipient:'model_visible_tool',projectId:id(1),taskId:id(2),
    revision:3,scopeRef:selection.scopeRef,selection:structuredClone(selection),allowlist,issuedAt,expiresAt,
    policyDigest:hash,authorityRef:'authority',obligationIds:visible,receiptRefs:[]};
  const snapshot = {schemaVersion:1,projectId:id(1),taskId:id(2),taskRevision:3,scopeRef:selection.scopeRef,
    selection:structuredClone(selection),policyDigest:hash,authorityRef:'authority',issuedAt,expiresAt,
    origin:'local',inventoryComplete:true,obligations:visible.map(obligationId=>({obligationId,
      accepted:true,open:true,receiptRefs:[],availability:'available',validity:'valid',freshness:'stale',body:'PRIVATE'}))};
  const trace=[];
  const host = {recipient:'model_visible_tool',project:dir, projectId:id(1),sessionId:'session',
    selection,grantRef:'grant',allowlist,resolveGrant() {trace.push('resolve');return grant;},
    readSnapshot() {trace.push('open');return snapshot;}};
  const p=options(['--transcript',file,'--format','json','--continuity',id(2)]);
  return {p,host,grant,snapshot,selection,trace,file};
}

test('selected-boundary report resolves the exact active revisions and pages complete redacted obligations', async t => {
  const {p,host,trace}=await setup(t);
  const ids=[];
  let text;
  let pages=0;
  do {
    pages++;
    text=await renderReport(p,host);
    const page=JSON.parse(text);
    assert.ok(Buffer.byteLength(text)<=4096);
    assert.equal(page.continuity.status,'available');
    assert.deepEqual(page.continuity.scope_ref,{scope_id:id(3),revision:5});
    assert.equal(page.continuity.task_revision,3);
    assert.doesNotMatch(text,/PRIVATE/);
    for (const row of page.records.filter(r=>r.kind==='obligation')) {
      ids.push(row.data.obligation_id);
      assert.equal(row.data.freshness,'stale');
    }
    p.cursor=page.next_cursor;
  } while (p.cursor);
  assert.deepEqual(ids,Array.from({length:16},(_,i)=>id(i+10)));
  assert.ok(pages>1);
  assert.ok(trace.includes('open'));
});

test('the standalone CLI cannot mint a host grant from a selected transcript or projection', async t => {
  const f=await setup(t);
  const cli=fileURLToPath(new URL('../../epti-context/scripts/context-watch.mjs',import.meta.url));
  const run=spawnSync(process.execPath,[cli,'report','--transcript',f.file,'--view','model','--format','json',
    '--continuity',id(2),'--scope',id(3),'--scope-revision','5','--task-revision','3','--projection','-'],
    {encoding:'utf8',input:JSON.stringify({...f.snapshot,grant:f.grant}),timeout:5000});
  assert.equal(run.status,0,run.stderr);
  const page=JSON.parse(run.stdout);
  assert.equal(page.scope_status,'bound');
  assert.equal(page.continuity.status,'unavailable');
  assert.ok(page.records.every(row=>row.kind!=='obligation'));
});

test('denied recipients, stale sources, foreign scope and missing host preserve independent measurements', async t => {
  for (const change of [
    f=>{f.host.recipient='unknown';}, f=>{f.selection.boundarySeq++;},
    f=>{f.selection.contextEpoch='foreign';}, f=>{f.selection.sourceDigest='foreign';},
    f=>{f.p.scope=id(88);}, f=>{f.p.taskRevision=7;}, f=>{delete f.host.resolveGrant;},
  ]) {
    const f=await setup(t);
    change(f);
    const page=JSON.parse(await renderReport(f.p,f.host));
    assert.equal(page.continuity.status,'unavailable');
    assert.ok(page.records.some(r=>r.kind==='boundary'));
    assert.ok(!f.trace.includes('open'));
  }
});

test('an imported projection stays declared and revoked output is removed after final serialization', async t => {
  const f=await setup(t);
  f.p.projection='-';
  f.host.stdin=Readable.from([Buffer.from(JSON.stringify(f.snapshot))],{objectMode:false});
  const imported=JSON.parse(await renderReport(f.p,f.host));
  assert.equal(imported.continuity.origin,'declared/unverified');
  assert.ok(imported.records.some(r=>r.kind==='obligation' && r.data.freshness==='unknown'));
  assert.ok(!f.trace.includes('open'));
  delete f.p.projection;
  let count=0;
  f.host.resolveGrant=()=>++count===3?null:f.grant;
  const revoked=JSON.parse(await renderReport(f.p,f.host));
  assert.equal(revoked.continuity.status,'unavailable');
  assert.ok(revoked.records.every(r=>r.kind!=='obligation'));
  assert.ok(revoked.records.some(r=>r.kind==='boundary'));
});

test('an unpageable obligation does not prevent independent measurements or produce a dead cursor', async t => {
  const f=await setup(t);
  f.grant.receiptRefs=Array.from({length:48},(_,i)=>({id:id(1000+i),revision:1,digest:hash}));
  f.snapshot.obligations=[{...f.snapshot.obligations[0],receiptRefs:f.grant.receiptRefs}];
  const page=JSON.parse(await renderReport(f.p,f.host));
  assert.equal(page.continuity.status,'available');
  assert.deepEqual(page.continuity.truncation,{truncated:true,included_count:0,total_count:1,paged:true});
  assert.equal(page.next_cursor,null);
  assert.ok(page.records.some(r=>r.kind==='boundary'));
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { median, resolveCodexLimit, resolveCodexWindow, effectiveBuffer } from '../../src/context/numbers.mjs';
import { analyzeLimits, history, warning, compare, parsePeriods, breakdown } from '../../src/context/analysis.mjs';
import { normalizeUsage } from '../../src/context/usage.mjs';
import { footprint } from '../../src/context/footprint.mjs';

const snapshot = {
  host_profile: 'codex.compaction.3abf3101', host_build: 'fixture',
  counting_method: 'codex-history', observation_phase: 'request_completed', observation_seq: 4,
  model_epoch_id: 'm1', window_epoch_id: 'w1', host_window_id: 'hw1', baseline_revision: 'p1',
  threshold_scope: 'body_after_prefix', active_context_tokens: 140000, prefill_input_tokens: 100000,
  auto_compact_scope_limit_tokens: 100000, full_context_window_limit_tokens: 300000,
  effective_fallback_buffer_tokens: 0, post_turn_compact_threshold_percent: 0
};

test('source-pinned threshold arithmetic, three-valued limits and independent margins', () => {
  const names = { A:'active_context_tokens', P:'prefill_input_tokens', L:'auto_compact_scope_limit_tokens',
    W:'full_context_window_limit_tokens', B:'effective_fallback_buffer_tokens', q:'post_turn_compact_threshold_percent',
    scope:'threshold_scope' };
  const outputs = ['auto_compact_scope_tokens','scope_threshold_remaining','buffered_scope_remaining',
    'full_active_headroom','input_base_headroom','base_window_remaining_tokens','token_limit_reached','turn_end_threshold_reached'];
  const cases = [
    [{scope:'total'}, {0:140000,1:-.4,6:true}],
    [{}, {0:40000,1:.6,5:60000,6:false}],
    [{P:20000}, {0:120000,1:-.2,6:true}],
    [{P:50000}, {0:90000,1:.1,6:false}],
    [{P:{value:100000,status:'observed',window_epoch_id:'w0'}}, {0:null,1:null,6:null}],
    [{A:205000,B:10000}, {0:105000,1:-.05,5:0,6:false}],
    [{A:210000,B:10000}, {0:110000,2:0,6:true}],
    [{A:258400,P:230000,W:258400,B:50000}, {0:28400,3:0,5:0,6:true}],
    [{A:260000,P:230000,W:258400,B:50000}, {3:-1600/258400,6:true}],
    [{P:null}, {0:null,1:null,5:null,6:null}],
    [{A:260000,P:null,W:258400}, {0:null,6:true}],
    [{scope:'unknown'}, {0:null,1:null,6:null}],
    [{A:205000,B:null}, {1:-.05,2:null,6:null}],
    [{A:null,W:258400}, {0:null,3:null,4:118400/258400,6:null}],
    [{A:150000,W:200000}, {0:50000,1:.5,3:.25,4:.3}],
    [{A:80000}, {0:-20000,1:1.2,5:120000,6:false}],
    [{A:120000,W:200000,q:50}, {6:false,7:true}],
    [{A:120000,W:200000,q:0}, {6:false,7:false}],
    [{A:210000,W:200000,L:null}, {1:null,6:true}],
    [{W:null}, {1:.6,3:null,5:null,6:null}],
    [{scope:'total',P:null,L:220000,W:258400}, {0:140000,1:80000/220000,5:80000,6:false}]
  ];
  for (const [changes,expected] of cases) {
    const input = { ...snapshot };
    for (const [key,value] of Object.entries(changes)) input[names[key]] = value;
    const out = analyzeLimits('codex',input,140000);
    for (const [index,value] of Object.entries(expected)) assert.equal(out[outputs[index]].value,value,JSON.stringify(changes));
  }
});

test('resolved model limits, effective buffer and invalid raw controls', () => {
  assert.equal(resolveCodexWindow(272000,95),258400);
  for (const [c,m,e,scope,expected] of [
    [272000,null,null,'total',244800],[272000,300000,300000,'total',244800],
    [272000,300000,300000,'body_after_prefix',300000],[272000,null,null,'body_after_prefix',244800],
    [null,null,null,'total',null]]) assert.equal(resolveCodexLimit(c,m,e,scope),expected);
  for (const [present,active,buffer,result] of [[false,null,null,0],[true,false,10000,0],
    [true,true,10000,10000],[null,null,null,null]]) assert.equal(effectiveBuffer(present,active,buffer),result);
  for (const v of [-1,Infinity,1.5,Number.MAX_SAFE_INTEGER+1]) {
    assert.equal(analyzeLimits('codex',{...snapshot,active_context_tokens:v}).active_context_tokens.status,'inconsistent');
  }
  assert.equal(analyzeLimits('codex',{...snapshot,auto_compact_scope_limit_tokens:0}).auto_compact_scope_limit_tokens.status,'inconsistent');
  assert.equal(analyzeLimits('codex',{...snapshot,post_turn_compact_threshold_percent:101}).post_turn_compact_threshold_percent.status,'inconsistent');
  assert.equal(analyzeLimits('claude',snapshot).auto_compact_scope_tokens.value,null);
  const claude = {...snapshot,host_profile:'claude.qualified.v1',threshold_scope:'claude_documented',auto_compact_scope_tokens:30000};
  assert.equal(analyzeLimits('claude',claude).scope_threshold_remaining.value,.7);
  assert.equal(analyzeLimits('claude',claude).token_limit_reached.value,null);
});

test('median includes zero, excludes missing values, and is permutation invariant', () => {
  assert.equal(median([120000,null,80000]),100000);
  assert.equal(median([80000,120000]),100000);
  assert.equal(median([0,null,10]),5);
  assert.equal(median([null]),null);
});

const tariff = {provider:'anthropic',model:'claude-opus-4-6',tier:'standard',date:'2026-11-28'};
const claudeRaw = {input_tokens:0,cache_read_input_tokens:1000,cache_creation_input_tokens:0,output_tokens:0};
test('additive and inclusive usage and tariff qualifications retain unknowns', () => {
  for (const [model,units] of [['claude-fable-5-2',25],['claude-opus-5-5',50],['claude-opus-4-6',100]]) {
    const got = normalizeUsage('claude',claudeRaw,{...tariff,model});
    assert.equal(got.input_tokens.value,1000);
    assert.equal(got.units.value,units);
  }
  for (const changed of [{provider:null},{model:'claude-opus-4-6-19990101'},{tier:'batch'},{date:'2025-01-01'}]) {
    assert.equal(normalizeUsage('claude',claudeRaw,{...tariff,...changed}).units.value,null);
  }
  const raw = {...claudeRaw,cache_read_input_tokens:0,cache_creation_input_tokens:100};
  assert.equal(normalizeUsage('claude',raw,tariff).units.value,null);
  assert.equal(normalizeUsage('claude',{...raw,cache_creation:{ephemeral_5m_input_tokens:70,ephemeral_1h_input_tokens:30}},tariff).units.value,147.5);
  assert.equal(normalizeUsage('claude',{...raw,input_tokens:null},tariff).input_tokens.value,null);
  const inclusive = {input_tokens:1000,cached_input_tokens:600,cache_write_input_tokens:100,output_tokens:50,reasoning_output_tokens:20};
  let got = normalizeUsage('codex',inclusive);
  assert.deepEqual([got.input_tokens.value,got.uncached_input.value,got.output.value,got.reasoning_output.value],[1000,300,50,20]);
  assert.equal(normalizeUsage('codex',{...inclusive,cache_write_input_tokens:undefined}).uncached_input.value,null);
  assert.equal(normalizeUsage('codex',{...inclusive,cached_input_tokens:1100}).uncached_input.status,'inconsistent');
  assert.equal(normalizeUsage('codex',inclusive,{scope:'cumulative'}).scope,'cumulative');

});


const stamp1 = '2026-11-28T01:00:00Z', stamp2 = '2026-11-28T02:00:00Z';
const request = (start,end,units,ts=stamp2) => ({id:'r'+start,startedSeq:start,seq:end,units,ts,model:tariff.model,
  provider:tariff.provider,tier:tariff.tier,input:0,cacheRead:0,cacheWrite:0,context:100,output:10,
  modelEpoch:1,windowEpoch:1,usage:{scope:'per_request',method:'claude-additive.v1',tariff_key:'qualified',
    input_tokens:{value:100,status:'observed'}}});
const boundary = (seq,ts,requests) => ({id:'b'+seq,seq,ts,trigger:'auto',base:requests[0]?.context ?? null,
  baseStatus:requests.length ? 'observed' : 'unavailable',followups:requests,firstRequestId:requests[0]?.id,
  modelEpoch:1,windowEpoch:1,window:200000});
const sessionFor = (boundaries,requests) => ({format:'claude',boundaries,requests,
  coverage:{status:'complete_through_watermark',lifecycle:'closed'}});
test('burst cohorts use origin and sequence with tied timestamps, missing slots and partial tails', () => {
  const r1 = request(2,3,310), sameTime = request(4,5,155), priorStart = request(6,9,800), r2 = request(8,10,305);
  const a = boundary(1,stamp1,[r1]), b = boundary(7,stamp2,[priorStart,r2]);
  const periods = parsePeriods('first=2026-11-28T00:00:00Z,second='+stamp2);
  const s = sessionFor([a,b],[r1,sameTime,priorStart,r2]);
  const bursts = () => compare([s],periods).rows.map(r => r.burstPerCompaction);
  assert.deepEqual(bursts(),[310,305]);
  a.followups.push(sameTime);
  assert.deepEqual(bursts(),[465,305]);
  const missing = request(11,12,null), fourth = request(15,16,1000);
  b.followups = [r2,missing,request(13,14,20),fourth];
  let result = compare([s],periods).rows[1];
  assert.equal(result.burstPerCompaction,null);
  assert.deepEqual(result.samples.burstUnits,{known:2,missing:1});
  b.followups = [];
  result = compare([s],periods).rows[1];
  assert.equal(result.observedBursts,0);
  assert.equal(result.burstCounts.zero,1);
  s.coverage.lifecycle='active';
  assert.equal(compare([s],periods).rows[1].burstCounts.pending,1);
  s.coverage.lifecycle='closed';
  b.followups=[r2]; b.trigger='manual';
  assert.equal(compare([s]).rows.find(r=>r.label==='manual').burstPerCompaction,305);
  assert.equal(compare([s],periods,{since:Date.parse(stamp2)}).excluded.boundaries,1);
});

test('cross-model unit aggregation, private identifiers and truncated coverage', () => {
  const r1=request(2,3,0),r2=request(4,5,1);
  r2.model='claude-opus-private-canary'; r2.tier='private-canary';r2.provider='private-canary';
  r2.usage.tariff_key='different';
  const s=sessionFor([boundary(1,stamp1,[r1,r2])],[r1,r2]);
  assert.equal(compare([s]).rows[0].unitsPerRequest,null);
  assert.equal(compare([s]).rows[0].burstPerCompaction,null);
  assert.doesNotMatch(JSON.stringify(compare([s])),/private-canary/);
  s.boundaries[0].burstIncomplete=true;
  r2.usage.tariff_key='qualified';
  assert.equal(compare([s]).rows[0].burstPerCompaction,null);
});

test('input-only windows stay bound to epochs; scenario and growth have independent eligibility', () => {
  const r1=request(2,3,10),r2=request(5,6,20);
  const b1=boundary(1,stamp1,[r1]),b2=boundary(4,stamp2,[r2]);
  b1.base=b2.base=140000;
  b1.window=258400; b2.window=500000; b2.windowEpoch=r2.windowEpoch=2;
  const s=sessionFor([b1,b2],[r1,r2]);
  let rows=history(s,{scenarioWindow:100000});
  assert.deepEqual(rows.map(b=>b.limits.input_base_headroom.value),[118400/258400,.72]);
  assert.deepEqual(rows.map(b=>b.limits.full_active_headroom.value),[null,null]);
  assert.equal(rows[0].scenario_input_base_headroom,-.4);
  assert.equal(warning(s),null);
  b1.base=100; b2.base=150;
  b2.window=b1.window;b2.windowEpoch=r2.windowEpoch=1;
  assert.equal(history(s)[1].growth,.5);
  b1.base=0;
  assert.equal(history(s)[1].growth,null);
  const codex=sessionFor([b1],[r1]);codex.format='codex';
  b1.contextLimits={...snapshot,observation_seq:r1.seq,active_context_tokens:260000};
  assert.equal(warning(codex).low_full_headroom,true);
  b1.contextLimits.observation_phase='pre_compaction';
  assert.equal(warning(codex),null);
  b1.contextLimits.observation_phase='request_completed';
  r1.contextLimits={host_profile:'codex.compaction.3abf3101',window_epoch_id:'w2'};
  assert.equal(history(codex)[0].limits.prefill_input_tokens.value,null);
});

test('package inventory, bound exclusive spans, shared/unidentified residual and measurement bytes', () => {
  const manifest={version:'1',entries:[{sourceRef:'asset1',component:'context.skill',bytes:11,tokens:4,encoding:'o200k_base',version:'test'}]};
  const r=request(2,3,0);
  const s=sessionFor([], [r]);
  const span={id:'event1',component:'context.skill',sourceRef:'asset1',stage:'delivered',qualified:true,requestId:r.id,
    spanStart:5,spanEnd:15,countingMethod:r.usage.method,shared:false};
  s.deliveries=[span,{...span},{...span,id:'other',component:'private plugin'},{...span,id:'shared',spanStart:15,spanEnd:25,shared:true}];
  const rows=footprint(s,manifest,{measurementBytes:75,recipient:'model_visible_tool'}).rows;
  assert.deepEqual(Object.fromEntries(rows.map(row=>[row.metric,row.value])),{package_bytes:11,package_tokens:4,
    source_occurrences:2,request_input:100,identified_input:10,unattributed_input:90,measurement_overhead:75});
  assert.doesNotMatch(JSON.stringify(rows),/private plugin/);
  s.requests.push({...r,id:'r4',usage:{...r.usage,input_tokens:{status:'unavailable',value:null}}});
  assert.equal(footprint(s,manifest).rows.find(row=>row.metric==='request_input').status,'partial');
  s.baseItems=[{type:'instructions',bytes:11,name:'private path'}];
  assert.deepEqual(breakdown(s).types,[{type:'instructions',bytes:11,count:1,tokens:2.75,method:'bytes/4',status:'estimated'}]);
});


test('Claude statusline snapshots separate current/latest usage and the main-session cache aggregate', () => {
  const snapshot={context_window:{total_input_tokens:10000,total_output_tokens:5,current_usage:null},
    prompt_cache:{requests:10,misses:1,cache_write_tokens:500,miss_recache_tokens:100,details:'PRIVATE'}};
  const result=normalizeUsage('claude',snapshot,{profile:'claude.statusline.v1'});
  assert.equal(result.scope,'latest_current');
  assert.equal(result.input_tokens.value,null);
  assert.equal(result.latest_reported_input.value,10000);
  assert.equal(result.main_conversation_cache.requests.value,10);
  assert.equal(result.units.value,null);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
  assert.deepEqual(compare([sessionFor([], [{usage:result}])]).rows,[]);
});


test('bound direct scope counters agree with derived counters and preserve estimated baselines', () => {
  let result=analyzeLimits('codex',{...snapshot,active_context_tokens:null,auto_compact_scope_tokens:40000});
  assert.equal(result.scope_threshold_remaining.value,.6);
  result=analyzeLimits('codex',{...snapshot,auto_compact_scope_tokens:30000});
  assert.equal(result.scope_threshold_remaining.status,'inconsistent');
  result=analyzeLimits('codex',{...snapshot,prefill_input_tokens:{value:100000,status:'estimated'}});
  assert.equal(result.scope_threshold_remaining.status,'estimated');
  assert.equal(result.full_active_headroom.status,'observed');
});


test('shipped encoder variants retain their own counts and one shared byte measurement', () => {
  const inventory={version:'1',entries:[{component:'context.skill.body',bytes:100,sourceRef:'asset',
    version:'tiktoken-0.12.0',counts:{o200k_base:20,cl100k_base:25}}]};
  const rows=footprint(sessionFor([],[]),inventory).rows.filter(r=>r.coverage==='shipped');
  assert.deepEqual(rows.map(r=>[r.metric,r.value,r.encoding]),[
    ['package_bytes',100,null],['package_tokens',20,'o200k_base'],['package_tokens',25,'cl100k_base']]);
});

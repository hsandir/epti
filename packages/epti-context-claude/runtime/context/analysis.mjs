import { createHash } from 'node:crypto';
import tariff from './data/tariffs.v1.json' with { type: 'json' };
import { count, derive, estimateTokens, field, GROWTH_WARN_ABOVE, HEADROOM_WARN_BELOW,
  mean, median, sumCounts, unavailable, validCount } from './numbers.mjs';

const BINDINGS = ['host_profile','host_build','counting_method','observation_phase','observation_seq',
  'model_epoch_id','window_epoch_id','host_window_id','baseline_revision'];
const PROFILES = {codex:'codex.compaction.3abf3101',claude:'claude.qualified.v1'};

function observation(snapshot,key,validate=count) {
  const raw = snapshot[key];
  if (raw == null || typeof raw !== 'object') return validate(raw);
  if (BINDINGS.some(k => Object.hasOwn(raw,k) && raw[k] !== snapshot[k])) return field(null,'inconsistent','BINDING_MISMATCH');
  const knownStatus = ['observed','estimated','partial','pending','inconsistent','unavailable'].includes(raw.status);
  if (!knownStatus) return unavailable('OBSERVATION_STATUS_UNKNOWN');
  if (!['observed','estimated'].includes(raw.status)) return field(null,raw.status,raw.reason ?? 'OBSERVATION_INCOMPLETE');
  const checked = validate(raw.value);
  return checked.value == null ? checked : field(checked.value,raw.status,raw.reason ?? null);
}

const positive = v => count(v,1);
const margin = (limit,used) => derive([limit,used],(l,u) => Number(BigInt(l)-BigInt(u))/l);
const reached = (limit,used) => derive([limit,used],(l,u) => u >= l);


function either(left,right) {
  const certain = [left,right].find(f => f.value === true && f.status === 'observed');
  if (certain) return certain;
  const possible = [left,right].find(f => f.value === true);
  return possible ?? derive([left,right],(a,b) => a || b);
}

// All scalars in an atomic snapshot inherit its binding. Independently tagged fields must agree.
export function analyzeLimits(host,snapshot={},base=null) {
  const binding = Object.fromEntries(BINDINGS.map(key => [key,snapshot[key] ?? null]));
  const bound = PROFILES[host] && snapshot.host_profile === PROFILES[host] &&
    ['host_build','counting_method','model_epoch_id','window_epoch_id'].every(key => snapshot[key] != null && snapshot[key] !== '') &&
    ['request_started','request_completed','model_request_completed','pre_compaction','post_compaction','turn_end'].includes(snapshot.observation_phase) &&
    validCount(snapshot.observation_seq);
  const missingProfile = unavailable('LIMIT_PROFILE_UNQUALIFIED');
  const A = observation(snapshot,'active_context_tokens');
  const P = observation(snapshot,'prefill_input_tokens');
  const W = observation(snapshot,'full_context_window_limit_tokens',positive);
  const L = observation(snapshot,'auto_compact_scope_limit_tokens',positive);
  const B = observation(snapshot,'effective_fallback_buffer_tokens');
  const q = observation(snapshot,'post_turn_compact_threshold_percent',v => count(v,0,100));
  const scope = observation(snapshot,'threshold_scope',v => ['total','body_after_prefix','claude_documented'].includes(v) ? field(v) : unavailable('SCOPE_UNKNOWN'));
  const I = observation({...snapshot,base_input_tokens:base},'base_input_tokens');
  let U = missingProfile;
  if (bound && host === 'codex') {
    if (scope.value === 'total') U = derive([scope,A],(_scope,active) => active);
    else if (scope.value === 'body_after_prefix') {
      U = snapshot.host_window_id != null && snapshot.baseline_revision != null ?
        derive([scope,A,P],(_scope,active,prefix) => active-prefix) : unavailable('BASELINE_UNBOUND');
    } else U = unavailable('SCOPE_UNKNOWN');
    const body = scope.value === 'body_after_prefix' && snapshot.host_window_id != null && snapshot.baseline_revision != null;
    if ((body || scope.value === 'total') && snapshot.auto_compact_scope_tokens != null) {
      const direct = observation(snapshot,'auto_compact_scope_tokens',v => body && Number.isSafeInteger(v) ? field(v) : count(v));
      if (direct.status === 'inconsistent' || U.status === 'inconsistent') U = field(null,'inconsistent','SCOPE_COUNTER_CONFLICT');
      else if (direct.value != null && U.value != null && direct.value !== U.value) U = field(null,'inconsistent','SCOPE_COUNTER_CONFLICT');
      else if (direct.value != null) U = direct;
    }
  } else if (bound && host === 'claude' && scope.value === 'claude_documented') {
    U = observation(snapshot,'auto_compact_scope_tokens');
  }
  const buffered = bound && host === 'codex' ? derive([L,B],sumCounts) : missingProfile;
  const full = bound ? reached(W,A) : missingProfile;
  const force = bound && host === 'codex' ? either(full,reached(buffered,U)) : missingProfile;
  let turn = missingProfile;
  if (bound && host === 'codex') {
    if (q.value === 0) turn = field(false,q.status);
    else if (q.value != null) {
      const ratioReached = derive([A,W,q],(a,w,p) => BigInt(a)*100n >= BigInt(w)*BigInt(p));
      turn = either(force,ratioReached);
    } else turn = q;
  }
  const baseRemaining = bound && host === 'codex' ? derive([L,U,W,A],(l,u,w,a) => {
    const remaining = BigInt(l) - BigInt(u);
    const fullRemaining = BigInt(Math.max(0,w-a));
    return Number(remaining < 0n ? 0n : remaining < fullRemaining ? remaining : fullRemaining);
  }) : missingProfile;
  return {...binding,source_ref:validCount(snapshot.observation_seq) ? 'observation-'+snapshot.observation_seq : null,
    threshold_scope:scope,base_input_tokens:I,active_context_tokens:A,prefill_input_tokens:P,
    full_context_window_limit_tokens:W,auto_compact_scope_limit_tokens:L,effective_fallback_buffer_tokens:B,
    post_turn_compact_threshold_percent:q,auto_compact_scope_tokens:U,input_base_headroom:margin(W,I),
    full_active_headroom:bound ? margin(W,A) : missingProfile,scope_threshold_remaining:margin(L,U),
    buffered_scope_remaining:margin(buffered,U),full_limit_reached:full,token_limit_reached:force,
    turn_end_threshold_reached:turn,base_window_remaining_tokens:baseRemaining};
}

function comparableKey(session,b,first,limits) {
  if (!validCount(b.base) || b.baseStatus !== 'observed') return null;
  const model = first?.model ?? b.model;
  const method = first?.usage?.method ?? b.countingMethod ?? limits.counting_method;
  const epoch = first?.modelEpoch ?? b.modelEpoch;
  if (!model || !method || epoch == null || b.windowEpoch == null) return null;
  return JSON.stringify([session.format,model,first?.provider ?? b.provider,method,epoch,
    limits.threshold_scope.value,limits.auto_compact_scope_limit_tokens.value,limits.effective_fallback_buffer_tokens.value,
    limits.full_context_window_limit_tokens.value,limits.post_turn_compact_threshold_percent.value,
    // Without a qualified resolved setting, stay inside one comparison epoch.
    !limits.host_profile || !limits.threshold_scope.value || limits.auto_compact_scope_limit_tokens.value == null ||
      limits.full_context_window_limit_tokens.value == null || limits.effective_fallback_buffer_tokens.value == null ||
      limits.post_turn_compact_threshold_percent.value == null ? b.windowEpoch : null]);
}

function boundaryMeasurement(session,b) {
  const first = b.followups?.find(r => r.id === b.firstRequestId);
  const hasRequestLimits = first?.contextLimits && Object.keys(first.contextLimits).length;
  // The bound request carries a separate completion snapshot when the host exposes one.
  const snap = {...(hasRequestLimits ? first.contextLimits : b.contextLimits)};
  if (snap.full_context_window_limit_tokens == null && b.window != null && (!first || first.windowEpoch === b.windowEpoch)) {
    snap.full_context_window_limit_tokens = b.window;
  }
  const input = {value:b.base,status:b.baseStatus ?? (validCount(b.base) ? 'observed' : 'unavailable'),reason:b.baseReason};
  const limits = analyzeLimits(session.format,snap,input);
  return {limits,key:comparableKey(session,b,first,limits)};
}

// Only the comparison key, first value and local reference cross the page boundary.
export function baselineRecord(session,b) {
  if (b.baseStatus !== 'observed') return null;
  const {key} = boundaryMeasurement(session,b);
  return key ? {key,id:b.id,base:b.base} : null;
}

export function history(session,{scenarioWindow=null}={}) {
  if (scenarioWindow != null && !validCount(scenarioWindow,1)) throw new RangeError('INVALID_SCENARIO_WINDOW');
  const skipped = Math.max(session.boundaryOffset ?? 0,(session.boundaries[0]?.number ?? 1)-1);
  const prefix = session.priorBaselines?.offset === skipped ? session.priorBaselines : null;
  const firstByScope = new Map((prefix?.entries ?? []).map(r => [r.key,r]));
  const uncertain = session.coverage?.status === 'inconsistent' || session.coverage?.reasons?.some(
    reason => !['BOUNDARY_PAGE','REQUEST_SAMPLE_LIMIT'].includes(reason));
  return session.boundaries.map((b,index) => {
    const {limits,key} = boundaryMeasurement(session,b);
    let growthReason = null;
    if (!key) growthReason = 'BASELINE_UNCOMPARABLE';
    else if (uncertain) growthReason = 'BASELINE_OBSERVATION_INCOMPLETE';
    else if (!firstByScope.has(key)) {
      if (skipped && !prefix) growthReason = 'BASELINE_OUTSIDE_PAGE';
      else if (prefix?.reason) growthReason = prefix.reason;
      else firstByScope.set(key,b);
    }
    const initial = growthReason ? null : firstByScope.get(key);
    if (initial?.base === 0) growthReason = 'ZERO_BASELINE';
    const base = limits.base_input_tokens.value;
    return {number:b.number ?? (session.boundaryOffset ?? 0)+index+1,id:b.id,ts:b.ts ?? null,trigger:b.trigger,pre:b.pre ?? null,post:b.post ?? null,
      firstObserved:b.firstObserved,base,baseStatus:limits.base_input_tokens.status,baseReason:limits.base_input_tokens.reason,
      modelEpoch:b.modelEpoch ?? null,windowEpoch:b.windowEpoch ?? null,firstRequestId:b.firstRequestId ?? null,
      firstComparableBoundaryId:initial?.id ?? null,growthStatus:growthReason ? 'unavailable' : 'observed',growthReason,
      growth:base!=null && initial?.base > 0 ? (base-initial.base)/initial.base : null,
      limits,scenario_input_base_headroom:scenarioWindow != null && base != null ? (scenarioWindow-base)/scenarioWindow : null};
  });
}

export function warning(session) {
  const row = history(session).at(-1);
  if (!row?.firstRequestId || row.baseStatus !== 'observed') return null;
  const full = row.limits.full_active_headroom;
  const first = session.boundaries.at(-1)?.followups?.find(r => r.id === row.firstRequestId);
  const boundCompletion = first && first.seq === row.limits.observation_seq &&
    ['request_completed','model_request_completed'].includes(row.limits.observation_phase);
  const low = boundCompletion && full.status === 'observed' && full.value < HEADROOM_WARN_BELOW;
  const growth = row.growth != null && row.growth > GROWTH_WARN_ABOVE;
  return low || growth ? {boundary_id:row.id,request_id:row.firstRequestId,low_full_headroom:!!low,base_growth:growth} : null;
}

export function parsePeriods(text) {
  if (!text) return null;
  const periods = text.split(',').map(part => {
    const split = part.indexOf('=');
    const label = part.slice(0,split);
    const date = part.slice(split+1);
    if (split < 1 || !/^[A-Za-z0-9._-]{1,48}$/.test(label) || !/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(date) ||
        !Number.isFinite(Date.parse(date))) throw new TypeError('INVALID_PERIOD');
    return {label,from:Date.parse(date)};
  }).sort((a,b) => a.from-b.from);
  if (new Set(periods.map(p => p.label)).size !== periods.length || new Set(periods.map(p => p.from)).size !== periods.length) throw new TypeError('AMBIGUOUS_PERIOD');
  return periods;
}

function cohort(boundary) {
  if (!boundary) return 'unclassified';
  return ['auto','manual','idle'].includes(boundary.trigger) ? boundary.trigger : 'unknown';
}

const publicLabels = {
  model:new Set([...tariff.rates.flatMap(r => r.models),'gpt-5','gpt-5.1','gpt-5.2','o3','o4-mini']),
  provider:new Set(['anthropic','openai','azure']),tier:new Set(['standard','priority','batch','flex','default']),
};
function publicLabel(key,label) {
  if (label == null) return null;
  if (publicLabels[key].has(label)) return label;
  return key+'-'+createHash('sha256').update(String(label)).digest('hex').slice(0,12);
}

function sample(values,total) {
  return {known:values.length,missing:total-values.length};
}

function identities(requests) {
  const ids = new Set(requests.map(r => r.usage?.tariff_key ?? null));
  return ids.size === 1 && !ids.has(null);
}

function inRange(ts,since,until) {
  if (since === -Infinity && until === Infinity) return true;
  const time = typeof ts === 'number' ? ts : Date.parse(ts);
  return Number.isFinite(time) && time >= since && time <= until;
}

function periodAt(periods,ts) {
  const time = typeof ts === 'number' ? ts : Date.parse(ts);
  return periods.findLast(p => p.from <= time)?.label ?? null;
}

export function compare(sessions,periods=null,{since=-Infinity,until=Infinity}={}) {
  const groups = new Map();
  const excluded = {requests:0,boundaries:0};
  function group(label,session) {
    if (!groups.has(label)) groups.set(label,{sessions:new Set(),requests:[],boundaries:[],bursts:[],coverage:new Set(),settings:new Set()});
    const g = groups.get(label);
    g.sessions.add(session);
    g.coverage.add(session.coverage?.status ?? 'unavailable');
    return g;
  }
  for (const session of sessions) {
    const owners = new Map();
    const closed = session.coverage?.lifecycle === 'closed' || session.closed === true;
    session.boundaries.forEach((b,i) => {
      const bs = b.followups ?? [];
      const label = periods ? periodAt(periods,b.ts) : cohort(b);
      for (const request of bs) owners.set(request.id,cohort(b));
      if (!label || !inRange(b.ts,since,until)) { excluded.boundaries++; return; }
      const g = group(label,session);
      g.boundaries.push(b);
      const setting = b.contextLimits?.auto_compact_scope_limit_tokens;
      const settingValue = typeof setting === 'object' ? setting?.value : setting;
      if (validCount(settingValue,1)) g.settings.add(settingValue);
      const next = session.boundaries[i+1];
      const startOrder = r => r.linkedFirst && r.id === b.firstRequestId && r.startedSeq == null ? b.seq : r.startedSeq;
      const followers = bs.filter(r => (validCount(r.startedSeq) && r.startedSeq > b.seq ||
          r.linkedFirst && r.id === b.firstRequestId && r.startedSeq == null) &&
        (r.seq == null || (r.seq >= startOrder(r) && (!next || r.seq < next.seq))));
      const ordered = followers.sort((a,b) => startOrder(a)-startOrder(b)).slice(0,3);
      // An unresolved start consumes its position, but contributes no completed observation.
      g.bursts.push({ordered,closed:!!next || closed || ordered.length === 3,
        incomplete:b.burstIncomplete || b.bindingIncomplete || b.baseStatus === 'partial' || b.baseStatus === 'inconsistent' ||
          ordered.some(r => !inRange(r.ts,since,until))});
    });
    for (const r of session.requests) {
      if (r.usage?.scope && r.usage.scope !== 'per_request') continue;
      const label = periods ? periodAt(periods,r.ts) : owners.get(r.id) ?? 'unclassified';
      if (!label || !inRange(r.ts,since,until)) { excluded.requests++; continue; }
      group(label,session).requests.push(r);
    }
  }
  const rows = [...groups].map(([label,g]) => {
    const req = g.requests, boundaries = g.boundaries;
    const known = (rows,key) => rows.map(r => r[key]).filter(v => typeof v === 'number' && Number.isFinite(v));
    const pre = known(boundaries,'pre');
    const base = known(boundaries.filter(b => b.baseStatus === 'observed' &&
      inRange(b.followups?.find(r=>r.id===b.firstRequestId)?.ts,since,until)),'base');
    const context = known(req,'context'), units = known(req,'units');
    const burstSamples = g.bursts.filter(b => b.ordered.length > 0);
    const burstReq = burstSamples.flatMap(b => b.ordered);
    const burstValues = known(burstReq,'units');
    const allPriced = burstSamples.length && burstSamples.every(b => b.closed && !b.incomplete) &&
      burstReq.every(r => r.seq != null) && burstValues.length === burstReq.length && identities(burstReq);
    const partKeys = {input:'input',cacheRead:'cacheRead',write:'cacheWrite',output:'output'};
    const parts = {}, partSamples = {};
    for (const [key,prop] of Object.entries(partKeys)) {
      const values = known(req,prop);
      parts[key] = values.length === req.length && req.length ? values.reduce((s,n) => s == null ? null : sumCounts(s,n),0) : null;
      partSamples[key] = sample(values,req.length);
    }
    const unique = key => [...new Set(req.map(r => publicLabel(key,r[key])))];
    const incomplete = [...g.coverage].some(s => !['observed','complete','complete_through_watermark'].includes(s));
    return {label,sessions:g.sessions.size,requests:req.length,compactions:boundaries.length,
      requestsPerCompaction:boundaries.length ? req.length/boundaries.length : null,coverage:[...g.coverage],
      preMedian:median(pre),baseMedian:median(base),contextMean:mean(context),
      statisticScope:incomplete ? 'retained_subset' : 'selected_samples',
      unitsPerRequest:req.length && units.length === req.length && identities(req) ? mean(units) : null,
      burstPerCompaction:allPriced ? burstValues.reduce((s,n) => s+n,0)/burstSamples.length : null,
      observedBursts:burstSamples.length,
      burstCounts:{zero:g.bursts.filter(b => !b.ordered.length && b.closed).length,
        one:burstSamples.filter(b => b.closed && b.ordered.length===1).length,two:burstSamples.filter(b => b.closed && b.ordered.length===2).length,
        three:burstSamples.filter(b => b.closed && b.ordered.length===3).length,pending:g.bursts.filter(b => !b.closed).length},
      samples:{base:sample(base,boundaries.length),pre:sample(pre,boundaries.length),context:sample(context,req.length),
        units:sample(units,req.length),burstUnits:sample(burstValues,burstReq.length),parts:partSamples},
      models:unique('model'),providers:unique('provider'),tiers:unique('tier'),measuredThresholds:[...g.settings],parts};
  });
  return {rows:rows.sort((a,b) => a.label.localeCompare(b.label,'en',{numeric:true})),interpretation:'observational',
    excluded,periods:periods ?? [],from:Number.isFinite(since)?since:null,until:Number.isFinite(until)?until:null};
}

export function breakdown(session) {
  if (!Array.isArray(session.baseItems)) return null;
  const byType = new Map();
  for (const item of session.baseItems) {
    if (!validCount(item.bytes)) continue;
    const type = ['instructions','invoked_skills','file','compact_file_reference','skill_listing','agent_listing_delta',
      'deferred_tools_delta','mcp_instructions_delta','compact_summary','hook','hook_success','hook_additional_context'].includes(item.type) ? item.type : 'other';
    const row = byType.get(type) ?? {type,count:0,bytes:0};
    row.count += validCount(item.count,1) ? item.count : 1;
    if (row.bytes != null) row.bytes = sumCounts(row.bytes,item.bytes);
    byType.set(type,row);
  }
  return {types:[...byType.values()].map(row => ({...row,tokens:estimateTokens(row.bytes),method:'bytes/4',status:'estimated'}))
    .sort((a,b) => b.bytes-a.bytes),coverage:'observed_attachments'};
}

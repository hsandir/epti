import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { failure, selectSources } from './options.mjs';
import { readSession } from './readers.mjs';
import { history, compare, parsePeriods, breakdown } from './analysis.mjs';
import { composition, reviewFor } from './composition.mjs';
import { footprint } from './footprint.mjs';
import { markdownReport } from './markdown.mjs';
import { readContinuity } from './continuity.mjs';

const MAX_READ = 128 * 1024 * 1024;
const WINDOW = 1000;

function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('base64url');
}

function cursor(text) {
  if (!text) return { block:0, offset:0 };
  try {
    if (!/^[A-Za-z0-9_-]{1,192}$/.test(text)) throw new Error();
    const c = JSON.parse(Buffer.from(text,'base64url'));
    if (typeof c.key !== 'string' || !Number.isSafeInteger(c.block) || c.block < 0 ||
        c.block > MAX_READ || !Number.isSafeInteger(c.offset) || c.offset < 0) throw new Error();
    return c;
  } catch { throw failure('INVALID_INPUT'); }
}

function inRange(ts, p) {
  if (p.since === -Infinity && p.until === Infinity) return true;
  const instant = Date.parse(ts);
  return Number.isFinite(instant) && instant >= p.since && instant <= p.until;
}

function field(value,status,reason) {
  return {value:value ?? null,status:status ?? (value == null ? 'unavailable' : 'observed'),reason:reason ?? null};
}

function observedUsage(sample,p) {
  if (!sample?.usage || !inRange(sample.ts,p)) return null;
  return {input_tokens:sample.usage.input_tokens.value,output_tokens:sample.usage.output.value,
    observation_seq:sample.seq,time:sample.ts,usage_scope:sample.usage.scope};
}

function boundaryRow(row, session, limit, p) {
  const measured = row.limits ?? {};
  const entry = {
    kind:'boundary',source:session,number:row.number,time:row.ts ?? null,trigger:row.trigger,
    pre_input_tokens:row.pre,summary_tokens:row.post,
    base_input_tokens:field(row.base, row.baseStatus,row.baseReason),
    input_base_headroom:measured.input_base_headroom,
    full_active_headroom:measured.full_active_headroom,
    growth:row.growth,growth_reason:row.growthReason ?? null,
  };
  if (row.firstObserved?.usage) entry.first_observed_followup_usage=observedUsage(row.firstObserved,p);
  if (limit === 'full') {
    entry.context_limits = measured;
    entry.boundary_ref = row.id;
    entry.first_request_ref = row.firstRequestId;
    entry.model_epoch = row.modelEpoch;
    entry.window_epoch = row.windowEpoch;
    entry.first_comparable_boundary_ref = row.firstComparableBoundaryId;
  }
  else {
    entry.scope_threshold_remaining = measured.scope_threshold_remaining;
    entry.buffered_scope_remaining = measured.buffered_scope_remaining;
  }
  if (p.scenarioWindow !== null) {
    entry.scenario_window = p.scenarioWindow;
    entry.scenario_input_base_headroom = row.scenario_input_base_headroom;
  }
  return entry;
}

function encodeCursor(key, block, offset) {
  return Buffer.from(JSON.stringify({key,block,offset})).toString('base64url');
}

function metricText(metric) {
  if (metric == null) return 'unknown';
  if (typeof metric !== 'object') return String(metric);
  return metric.value == null ? metric.reason ?? metric.status : String(metric.value);
}

function textPage(page) {
  const s = page.source;
  const lines = [
    'EPTI Context | ' + page.scope_status + ' | ' + s.selected_count + ' selected | ' + page.output_destination,
    'Coverage ' + s.coverage + ' | ' + s.boundary_count + ' compactions | ' + page.automation.reason,
  ];
  for (const row of page.records) {
    if (row.kind === 'boundary') {
      lines.push('Source ' + row.source + ' / compaction ' + row.number + ' (' + row.trigger + ') | pre input ' +
        metricText(row.pre_input_tokens) + ' | summary ' + metricText(row.summary_tokens) +
        ' | first input ' + metricText(row.base_input_tokens) + ' | full active headroom ' + metricText(row.full_active_headroom));
      if (row.scenario_window) lines.push('Scenario window ' + row.scenario_window + ' | input headroom ' + metricText(row.scenario_input_base_headroom));
      lines.push('Input headroom ' + metricText(row.input_base_headroom) + ' | growth ' + metricText(row.growth) +
        ' | scope threshold remaining ' + metricText(row.scope_threshold_remaining ?? row.context_limits?.scope_threshold_remaining));
    } else if (row.kind === 'usage') {
      lines.push('Measured input ' + metricText(row.data.input_tokens) + ' tokens (' + row.data.input_samples + ' samples), output ' +
        metricText(row.data.output_tokens) + ' tokens (' + row.data.output_samples + ' samples)');
    } else if (row.kind === 'attachment') {
      lines.push(row.data.type + ' | ' + row.data.bytes + ' bytes | about ' + row.data.estimated_tokens + ' tokens');
    } else if (row.kind === 'pricing') {
      lines.push('Tariff ' + (row.data.tariff ?? 'unavailable') + ' | priced requests ' + row.data.priced_samples + '/' + row.data.request_samples +
        ' | input-equivalent units ' + metricText(row.data.input_equivalent_units));
    } else lines.push(row.kind + ' ' + JSON.stringify(row.data));
  }
  if (page.continuity) lines.push('Continuity ' + JSON.stringify(page.continuity));
  if (page.next_cursor) lines.push('More records: use the same selection with --cursor ' + page.next_cursor);
  if (page.measurement_overhead_bytes !== undefined) lines.push('Report output '+page.measurement_overhead_bytes+' bytes');
  lines.push(page.next_check);
  return lines.join('\n') + '\n';
}

function serialize(page, p) {
  return p.format === 'json' ? JSON.stringify(page) + '\n' : textPage(page);
}

async function manifest() {
  try { return JSON.parse(await readFile(new URL('../footprint.v1.json',import.meta.url),'utf8')); }
  catch { return null; }
}

export async function renderReport(p, host = {}, deadline = performance.now() + 29_000) {
  const files = await selectSources(p, host);
  const c = cursor(p.cursor);
  const sessions = [];
  const identities = new Set();
  let bytesLeft = MAX_READ - (p.projection ? 16 * 1024 : 0);
  for (const file of files) {
    if (performance.now() >= deadline || !bytesLeft) break;
    const session = await readSession(file,{
      deadline, measureLoad:p.format==='markdown', maxBytes:bytesLeft, boundaryOffset:c.block,
      since:p.since, until:p.until, host:p.host, sessionId:p.session ?? (!p.compare ? host.sessionId : undefined), project:host.indexedProject ?? p.project ?? host.project ?? (p.compare ? sessions[0]?.cwd : undefined),
    });
    const identity = session.rootId ? [session.format,session.rootId] : [session.sourceDigest];
    const id = digest(identity);
    if (identities.has(id)) throw failure('SESSION_AMBIGUOUS');
    identities.add(id);
    if (p.compare && (!session.cwd || !session.rootId || session.subagent)) throw failure('SOURCE_SCOPE_MISMATCH');
    sessions.push(session);
    bytesLeft -= session.bytesRead;
  }
  if (!sessions.length) throw failure('DEADLINE_EXCEEDED');
  const first = sessions[0];
  const bound = sessions.every(s => s.rootId && s.cwd && !s.subagent);
  if (p.compare && (!bound || sessions.some(s => path.relative(first.cwd,s.cwd) !== ''))) throw failure('SOURCE_SCOPE_MISMATCH');

  if (p.format==='markdown') {
    return markdownReport(first,files[0],{measureLoad:true,host:p.host,sessionId:p.session??host.sessionId,project:host.indexedProject??p.project??host.project},deadline,bytesLeft,
      p.projectHistory && !p.files.length && !p.session ? host.selectRecent : null,(host.now??Date.now)(),p.long,p.retention);
  }
  const recipient = host.recipient ?? 'unknown';
  const local = ['local_terminal','local_user_ui'].includes(recipient);
  const view = local && p.view !== 'model' ? 'full' : 'model';
  const limit = view === 'model' ? 4096 : p.format === 'json' ? 1024 * 1024 : 16 * 1024;
  let key = digest([files,sessions.map(s => s.sourceDigest),{...p,cursor:undefined},recipient,host.sessionId,host.project]);
  if (!p.continuity && c.key && key !== c.key) throw failure('CURSOR_SOURCE_CHANGED');
  const page = {
    schema_version:'1',scope_status:bound ? 'bound' : 'unbound_local_file',
    source:{kind:'selected_file',selected_count:files.length,read_count:sessions.length,
      coverage:sessions.length === files.length && sessions.every(s => ['observed','complete','complete_through_watermark'].includes(s.coverage.status)) ? 'observed' : 'partial',
      boundary_count:sessions.reduce((n,s) => n+s.boundaryCount,0)},
    automation:{status:'unqualified',reason:'PRE_REQUEST_CALLBACK'},output_destination:recipient,
    records:[],next_cursor:null,next_check:'Use report --transcript FILE for an updated observation.',
  };
  if (Number.isFinite(p.since) || Number.isFinite(p.until)) page.source.event_interval = {
    since:Number.isFinite(p.since) ? new Date(p.since).toISOString() : null,
    until:Number.isFinite(p.until) ? new Date(p.until).toISOString() : null,
  };
  let continuityAuthorized;
  const records = [];
  const moreBlocks = sessions.some(s => s.boundaryCount > c.block + WINDOW);
  const compactSummary = view === 'model' && !p.compare && !p.footprint && !p.continuity && c.block === 0;
  function startupItems(s) {
    const items=(s.startupItems??[]).filter(item=>inRange(item.ts,p));
    if (s.startup && inRange(s.startup.ts,p)) items.unshift({type:'base_instructions',bytes:s.startup.bytes});
    return items;
  }
  if (compactSummary) {
    const partialHistory = first.boundaryCount > first.boundaries.length;
    const h = !partialHistory ? history(first,{scenarioWindow:p.scenarioWindow}).filter(row => inRange(row.ts,p)).at(-1) : null;
    const latest = observedUsage(first.latestRequest,p);
    const historical = observedUsage(first.lastObserved,p);
    const firstCounter = observedUsage(h?.firstObserved,p);
    const selectedBoundaries=first.boundaries.filter(b=>inRange(b.ts,p));
    const last=selectedBoundaries.at(-1);
    const parts=composition(last);
    const setup=startupItems(first).sort((a,b)=>b.bytes-a.bytes);
    const startup=first.startup && inRange(first.startup.ts,p) ? first.startup.bytes : null;
    records.push({kind:'summary',data:{
      source:1,coverage_reasons:first.coverage.reasons,observed_window_tokens:first.window,
      latest_request_input_tokens:latest?.input_tokens ?? null,
      latest_request_output_tokens:latest?.output_tokens ?? null,
      ...(!latest && historical ? {last_observed_usage:historical} : {}),
      ...(firstCounter ? {first_observed_followup_usage:firstCounter} : {}),
      ...(first.snapshotGrew ? {snapshot_grew:true} : {}),
      ...(p.scenarioWindow && latest?.input_tokens!=null ? {scenario_input_headroom:{
        value:(p.scenarioWindow-latest.input_tokens)/p.scenarioWindow,window_tokens:p.scenarioWindow,
        basis:'request_input_tokens',status:'estimated'}} : {}),
      last_boundary_number:h ? (first.boundaries[h.number-1]?.number ?? h.number) : null,
      ...(selectedBoundaries.length ? {pre_input_by_compaction:selectedBoundaries.slice(-6).map(b=>[b.number,b.pre])} : {}),
      ...(startup!=null ? {startup_instruction_bytes:startup} : {}),
      ...(setup.length ? {startup_visible_items:setup.length,startup_largest:setup[0].type,
        startup_largest_bytes:setup[0].bytes,startup_review:reviewFor(setup[0].type)} : {}),
      ...(last?.before?.length && p.since===-Infinity && p.until===Infinity ? {before_compaction:{
        basis:'visible_interval_bytes',type:last.before[0].type,bytes:last.before[0].bytes,
        review:reviewFor(last.before[0].type)}} : {}),
      composition:parts.groups.length ? {phase:'after_compaction',boundary:last.number,method:'visible_bytes/4',
        largest:parts.groups.slice(0,3).map(r=>({type:r.type,bytes:r.bytes,estimated_tokens:r.bytes/4})),
        review:parts.advice?.review,details:'See paged component records.'} :
        {status:'unavailable',reason:'NO_VISIBLE_COMPONENT_SIZES'},
      first_followup_input:field(h?.base,h?.baseStatus,h?.baseReason ?? (h ? null : partialHistory ? 'BOUNDARY_PAGE' : 'NO_BOUNDARY_OBSERVED')),
      full_active_headroom:h?.limits.full_active_headroom ?? field(null,'unavailable','ACTIVE_CONTEXT_UNKNOWN'),
      growth:h?.growth ?? null,
    }});
  }
  if (c.block === 0 && p.footprint) {
    const inventory = await manifest();
    for (const s of sessions) {
      for (const data of footprint({...s,requests:s.requests.filter(r => inRange(r.ts,p))},inventory,{recipient}).rows) records.push({kind:'footprint',data});
    }
  }
  let periods = null;
  try { periods = parsePeriods(p.periods); } catch { throw failure('INVALID_INPUT'); }
  for (const [index,s] of sessions.entries()) {
    for (const row of history(s,{scenarioWindow:p.scenarioWindow})) {
      if (inRange(row.ts,p)) records.push(boundaryRow({...row,number:s.boundaries[row.number-1]?.number ?? row.number},index+1,view,p));
    }
    if (!c.block) {
      for (const [j,item] of startupItems(s).entries()) {
        if (item.bytes/4>=p.floor) records.push({kind:'component',data:{source:index+1,phase:'startup',item:j+1,
          type:item.type,bytes:item.bytes,estimated_tokens:item.bytes/4,method:'bytes/4',review:reviewFor(item.type)}});
      }
    }
    for (const b of s.boundaries.filter(b=>inRange(b.ts,p))) {
      if (p.since===-Infinity && p.until===Infinity) for (const item of b.before??[]) {
        if (item.bytes/4>=p.floor) records.push({kind:'component',data:{source:index+1,boundary:b.number,phase:'before_compaction',
          basis:'visible_interval_bytes',...item,estimated_tokens:item.bytes/4,method:'bytes/4',review:reviewFor(item.type)}});
      }
      const parts=composition(b);
      if (!parts.groups.length && !b.retained) continue;
      records.push({kind:'composition',data:{source:index+1,boundary:b.number,phase:'after_compaction',
        visible_retained_items:b.retained?.visible??null,opaque_retained_items:b.retained?.opaque??null,
        retained_items_listed:b.retained?.items.length??null,review:parts.advice}});
      for (const item of [...(b.retained?.items??[]),...(b.attachments??[])]) {
        if (item.bytes/4>=p.floor) records.push({kind:'component',data:{source:index+1,boundary:b.number,
          phase:'after_compaction',review:reviewFor(item.type),basis:item.item?'retained_history':'attachment',...item,estimated_tokens:item.bytes/4,method:'bytes/4'}});
      }
    }
    if (c.block === 0) {
      records.push({kind:'source',data:{number:index+1,host:s.format,coverage:s.coverage.status,
        reasons:s.coverage.reasons,watermark_seq:s.coverage.watermark_seq,lifecycle:s.coverage.lifecycle,
        bytes_read:s.bytesRead,request_samples:s.requests.length,observed_window_tokens:s.window ?? null}});
      if (!s.latestRequest && s.lastObserved) {
        const last=observedUsage(s.lastObserved,p);
        if (last) records.push({kind:'host_usage',data:{source:index+1,scope:'last_observed',...last}});
      }
      if (!s.hostUsage.cumulative && s.lastCumulative && inRange(s.lastCumulative.ts,p)) {
        records.push({kind:'host_usage',data:{source:index+1,scope:'last_observed_cumulative',...observedUsage(s.lastCumulative,p)}});
      }
      const selectedRequests = s.requests.filter(r => inRange(r.ts,p));
      const input = selectedRequests.map(r => r.context).filter(Number.isSafeInteger);
      const output = selectedRequests.map(r => r.output).filter(Number.isSafeInteger);
      const total = values => {
        const sum = values.reduce((n,v) => n + v,0);
        return values.length && Number.isSafeInteger(sum) ? sum : null;
      };
      const usageRow={kind:'usage',data:{source:index+1,unit:'tokens',scope:'selected_request_samples',
        samples:selectedRequests.length,input_samples:input.length,output_samples:output.length,
        input_tokens:total(input),output_tokens:total(output)}};
      if (p.footprint) records.splice(index,0,usageRow);
      else records.push(usageRow);
      const usageKeys = ['uncached_input','cache_read_input','cache_write_input','cache_write_5m','cache_write_1h','output','reasoning_output'];
      for (const kind of ['latest_current','cumulative']) {
        const native = s.hostUsage?.[kind];
        if (native && (p.since === -Infinity && p.until === Infinity || inRange(native.ts,p))) records.push({kind:'host_usage',data:{
          source:index+1,scope:kind,observation_seq:native.seq,model_epoch:native.modelEpoch,window_epoch:native.windowEpoch,
          input_tokens:native.usage.input_tokens,output:native.usage.output,cache_read_input:native.usage.cache_read_input,
          reported_total:native.usage.reported_total}});
      }
      const components = Object.fromEntries(usageKeys.map(key => {
        const values = selectedRequests.map(r => r.usage?.[key]?.value).filter(Number.isSafeInteger);
        return [key,{value:total(values),samples:values.length}];
      }));
      const tariffs = new Set(selectedRequests.map(r => r.usage?.tariff_key));
      const priced = selectedRequests.filter(r => Number.isFinite(r.units));
      records.push({kind:'pricing',data:{source:index+1,components,priced_samples:priced.length,request_samples:selectedRequests.length,
        tariff:tariffs.size === 1 ? [...tariffs][0] ?? null : null,
        input_equivalent_units:tariffs.size === 1 && priced.length && priced.length === selectedRequests.length ?
          priced.reduce((sum,r) => sum+r.units,0) : null}});
      const withinTime = p.since === -Infinity && p.until === Infinity || s.boundaries.at(-1)?.number === s.boundaryCount && inRange(s.boundaries.at(-1)?.ts,p);
      const parts = withinTime ? breakdown(s) : null;
      for (const item of parts?.types ?? []) {
        if (item.tokens >= p.floor) records.push({kind:'attachment',data:{type:item.type,count:item.count,bytes:item.bytes,estimated_tokens:item.tokens,method:'bytes_divided_by_four'}});
      }
    }
  }
  if (c.block === 0 && p.compare) {
    const comparison = compare(sessions,periods,{since:p.since,until:p.until});
    for (const data of comparison.rows) {
      const index = periods?.findIndex(period => period.label === data.label) ?? -1;
      records.push({kind:'comparison',data:{...data,label:!local && index >= 0 ? 'period-'+(index+1) : data.label}});
    }
    records.push({kind:'interpretation',data:{excluded:comparison.excluded,from:comparison.from,until:comparison.until,
      note:'Selected observations only. Workload and model mix can differ.'}});
  }
  if (p.continuity) {
    const selected = host.selection;
    const boundary = first.boundaries.at(-1);
    // The trusted host binds its context epoch to this exact boundary in the selected source.
    // A window-settings revision from the transcript cannot supply the context epoch.
    const matches = bound && sessions.length === 1 && host.project && path.relative(host.project,first.cwd) === '' &&
      selected?.projectId === host.projectId && selected?.host === first.format && selected?.sessionId === first.rootId &&
      selected.sourceDigest === first.sourceDigest && boundary && boundary.number === first.boundaryCount &&
      selected.boundaryId === boundary.id && selected.boundarySeq === boundary.seq &&
      typeof selected.contextEpoch === 'string' && selected.contextEpoch.length > 0 &&
      first.coverage.status === 'complete_through_watermark' && first.coverage.watermark_seq >= boundary.seq;
    page.continuity = {status:'unavailable',reason:'SOURCE_SCOPE_MISMATCH'};
    if (matches) {
      const binding = digest([host.project,host.projectId,host.selection,host.grantRef,host.allowlist,host.recipient]);
      const active = selected.taskId === p.continuity ? selected : {};
      const selectScope = p.scope ?? active.scopeRef?.scopeId;
      const request = {projectId:host.projectId, taskId:p.continuity, revision:p.taskRevision ?? active.taskRevision,
        scopeRef:{scopeId:selectScope,revision:p.scopeRevision ?? (selectScope === active.scopeRef?.scopeId ? active.scopeRef?.revision : undefined)},
        projection:p.projection, grantRef:host.grantRef, allowlist:host.allowlist,
        deadline:(host.now ?? Date.now)()+Math.floor(deadline-performance.now())};
      const adapter = Object.create(host);
      let authorizedGrant;
      if (typeof host.resolveGrant === 'function') {
        adapter.resolveGrant = async (...args) => {
          const grant = await host.resolveGrant(...args);
          if (grant) authorizedGrant = digest(grant);
          return grant;
        };
      }
      page.continuity = await readContinuity(request, adapter);
      key = digest([key,binding,authorizedGrant,page.continuity]);
      if (page.continuity.status === 'available') {
        const receiptExpiry = Date.parse(page.continuity.expires_at);
        continuityAuthorized = async () => {
          const remaining = Math.floor(deadline-performance.now());
          if (remaining <= 0) return false;
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), remaining);
          try {
            const {signal} = controller;
            const expired = new Promise(done => signal.addEventListener('abort', () => done(null), {once:true}));
            const grant = await Promise.race([expired, host.resolveGrant(request.grantRef,
              {recipient:host.recipient,selection:host.selection,signal})]);
            const now = (host.now ?? Date.now)();
            return Boolean(grant && performance.now() < deadline && now < receiptExpiry && now < Date.parse(grant.expiresAt) &&
              authorizedGrant === digest(grant) && binding === digest([host.project,host.projectId,host.selection,host.grantRef,host.allowlist,host.recipient]));
          } catch { return false; } finally { clearTimeout(timer); controller.abort(); }
        };
        const items = page.continuity.obligations;
        delete page.continuity.obligations;
        const counts = page.continuity.truncation;
        counts.paged = true;
        for (const item of items) {
          const row = {kind:'obligation',data:item};
          // An individual obligation must fit on an empty page together with the cursor reservation.
          if (Buffer.byteLength(serialize({...page,records:[row]},p)) + 191 <= limit) records.push(row);
          else { counts.truncated = true; counts.included_count--; }
        }
      }
    }
    if (c.key && c.key !== key) throw failure('CURSOR_SOURCE_CHANGED');
  }
  if (c.offset > records.length || c.block > 0 && sessions.every(s => s.boundaryCount <= c.block)) throw failure('CURSOR_SOURCE_CHANGED');
  const nextBlock = moreBlocks ? encodeCursor(key,c.block+WINDOW,0) : null;
  // Each candidate adds one complete record. A fixed cursor reservation keeps packing linear.
  const recordBytes = row => p.format === 'json' ? Buffer.byteLength(JSON.stringify(row))+1 :
    Buffer.byteLength(textPage({...page,records:[row],next_cursor:null}))-Buffer.byteLength(textPage({...page,records:[],next_cursor:null}));
  let used = Buffer.byteLength(serialize(page,p)) + 190;
  let offset = c.offset;
  while (offset < records.length) {
    const add = recordBytes(records[offset]);
    if (compactSummary && c.offset === 0 && offset === 1) { page.next_cursor=encodeCursor(key,c.block,1); break; }
    if (used + add > limit) {
      if (!page.records.length) throw failure('REPORT_UNAVAILABLE');
      page.next_cursor = encodeCursor(key,c.block,offset);
      break;
    }
    page.records.push(records[offset]);
    used += add;
    offset++;
  }
  if (offset === records.length) page.next_cursor = nextBlock;
  // The byte count includes its own digits and the final newline.
  if (p.footprint) {
    page.measurement_overhead_bytes = 0;
    let measuredBytes;
    do {
      measuredBytes = Buffer.byteLength(serialize(page,p));
      page.measurement_overhead_bytes = measuredBytes;
      for (const row of page.records) if (row.kind === 'footprint' && row.data.metric === 'measurement_overhead') {
        Object.assign(row.data,{value:measuredBytes,status:'observed',occurrences:1});
      }
    } while (measuredBytes !== Buffer.byteLength(serialize(page,p)));
  }
  const text = serialize(page,p);
  if (Buffer.byteLength(text) > limit) throw failure('REPORT_UNAVAILABLE');
  if (continuityAuthorized && !await continuityAuthorized()) {
    page.continuity = {status:'unavailable',reason:'GRANT_UNAVAILABLE'};
    page.records = page.records.filter(row => row.kind !== 'obligation');
    if (records[offset]?.kind === 'obligation') page.next_cursor = nextBlock;
    return serialize(page,p);
  }
  return text;
}

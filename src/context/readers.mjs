import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { isAbsolute, relative, sep, parse as pathParts } from 'node:path';
import { openSelected, sourceError } from './sources.mjs';
import { projectLargeRow } from './large-row.mjs';
import { retainedItems, intervalParts, contentId, fileLabel, mergeFileSizes } from './composition.mjs';
import { requestPart, requestTracker } from './request-load.mjs';
import { baselineRecord } from './analysis.mjs';
import { normalizeUsage } from './usage.mjs';

const LINE = 1024 * 1024;
const MAX_READ = 128 * LINE;
const PAGE = 1000;
const ACTIVE = 256;
const IDS = 4096;
const retained = 1000;
const dictionary = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const string = (value, max = 256) => typeof value === 'string' && value.length > 0 && value.length <= max ? value : null;
const digest = value => createHash('sha256').update(value).digest('hex');
const opaque = value => string(value) ? digest(value).slice(0, 24) : null;
const choice = (value, allowed) => allowed.includes(value) ? value : null;
function instant(value) {
  if (!string(value, 40) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.test(value)) return null;
  const date = Date.parse(value);
  const day = Date.parse(value.slice(0,10)+'T00:00:00Z');
  return Number.isFinite(date) && Number.isFinite(day) && new Date(day).toISOString().slice(0,10)===value.slice(0,10)
    ? new Date(date).toISOString() : null;
}
const hosts = ['claude', 'codex'];
const kinds = ['session_opened','model_or_window_changed','compaction_completed','model_request_started',
  'model_request_completed','attachment_observed','coverage_gap','session_closed'];
const labels = ['agent_listing_delta','deferred_tools_delta','mcp_instructions_delta','instructions','invoked_skills','compact_summary','file','compact_file_reference','skill_listing',
  'hook_success','hook_additional_context'];
const modelLabel = value => string(value,64) && /^(?:claude-(?:opus|sonnet|haiku|fable|mythos)(?:-\d+)+|gpt-[0-9]+(?:\.\d+)?(?:-(?:mini|nano|astra|sol|terra|luna|codex|pro|chat|latest|\d{2,4}))*|o[134](?:-(?:mini|pro|\d{2,4}))*)$/.test(value) ? value : null;
const numFields = ['full_context_window_limit_tokens','active_context_tokens','prefill_input_tokens',
  'auto_compact_scope_tokens','auto_compact_scope_limit_tokens','effective_fallback_buffer_tokens','post_turn_compact_threshold_percent'];
const axes = ['host_build','model_epoch_id','window_epoch_id','host_window_id','baseline_revision'];
function bindings(source) {
  const out = {};
  for (const key of axes) if (key in source) out[key] = opaque(source[key]);
  if ('host_profile' in source) out.host_profile = choice(source.host_profile,['codex.compaction.3abf3101','claude.qualified.v1']);
  if ('counting_method' in source) out.counting_method = opaque(source.counting_method);
  if ('observation_phase' in source) out.observation_phase = choice(source.observation_phase,['request_completed','turn_end','pre_compaction','post_compaction','request_started','model_request_completed']);
  if ('observation_seq' in source) out.observation_seq = integer(source.observation_seq);
  return out;
}
function limits(source) {
  if (!dictionary(source)) return null;
  const out = bindings(source);
  for (const key of [...numFields,'threshold_scope']) {
    if (!(key in source)) continue;
    const field = source[key];
    const parse = v => key === 'threshold_scope' ? choice(v,['total','body_after_prefix','claude_documented']) :
      typeof v === 'number' ? v : null;
    if (!dictionary(field)) out[key] = parse(field);
    else out[key] = { ...bindings(field), value:parse(field.value),
      status:choice(field.status,['observed','estimated','pending','partial','unavailable','inconsistent']) ?? 'unavailable' };
  }
  return out;
}
function instructionFiles(entry) {
  const files={};
  const items=entry.type==='instructions' && Array.isArray(entry.files) ? entry.files :
    entry.type==='nested_memory' ? [entry.content] :
    entry.type==='file' && entry.content?.type==='text' ? [entry.content.file] : [];
  for (const item of items) {
    const name=fileLabel(item?.path??item?.filePath);
    if (name && typeof item?.content==='string') files[name]=(files[name]??0)+Buffer.byteLength(item.content);
  }
  return files;
}
function attachment(entry) {
  if (entry.type==='nested_memory' && typeof entry.content?.content==='string') {
    return {type:'instructions',bytes:Buffer.byteLength(entry.content.content),contentId:contentId(entry.content.content)};
  }
  const type = choice(entry.type,labels);
  if (!type) return null;
  const items = type === 'instructions' ? entry.files : type === 'invoked_skills' ? entry.skills : null;
  if (Array.isArray(items)) {
    if (!items.every(item => typeof item?.content === 'string')) return null;
    return {type,contentId:contentId(JSON.stringify(items.map(item=>item.content))),count:items.length,bytes:items.reduce((n,item)=>n+Buffer.byteLength(item.content),0)};
  }
  if (type === 'instructions' || type === 'invoked_skills') return null;
  return {type,contentId:contentId(JSON.stringify(entry)),bytes:Buffer.byteLength(JSON.stringify(entry))};
}
const countFields = ['input_tokens','output_tokens','cached_input_tokens','cache_write_input_tokens',
  'cache_read_input_tokens','cache_creation_input_tokens','reasoning_output_tokens','total_tokens',
  'inputTokens','outputTokens','cachedInputTokens','cacheReadInputTokens','cacheWriteInputTokens','totalTokens','reasoningOutputTokens'];
function counters(usage) {
  if (!dictionary(usage)) return {};
  const out = {};
  for (const key of countFields) if (key in usage) out[key] = typeof usage[key] === 'number' ? usage[key] : null;
  if (dictionary(usage.cache_creation)) {
    out.cache_creation = {};
    for (const key of ['ephemeral_1h_input_tokens','ephemeral_5m_input_tokens'])
      if (key in usage.cache_creation) out.cache_creation[key] = typeof usage.cache_creation[key] === 'number' ? usage.cache_creation[key] : null;
  }
  return out;
}
// These Claude transcript entries describe the session or copies of API payloads.
const claudeMetadata=new Set(['custom-title','agent-name','mode','session-owner','derived-from','atis-latch',
  'data-flow-records','api-request','api-request-shape','api-request-blob','api-request-route','cost-state','permission-mode','tools-used','file-history-delta']);
function claudeToolParts(row) {
  if (!Array.isArray(row.message?.content)) return [];
  const parts=[];
  for (const block of row.message.content) {
    if (row.type==='assistant' && block?.type==='tool_use' && dictionary(block.input)) {
      parts.push({type:'tool_input',bytes:Buffer.byteLength(JSON.stringify(block.input))});
    }
    if (row.type==='user' && block?.type==='tool_result') {
      const chunks=typeof block.content==='string' ? [block.content] : Array.isArray(block.content) ?
        block.content.filter(c=>c?.type==='text' && typeof c.text==='string').map(c=>c.text) : [];
      if (chunks.length) parts.push({type:'tool_output',bytes:chunks.reduce((n,c)=>n+Buffer.byteLength(c),0)});
    }
  }
  return parts;
}
function normalize(row,startup=false) {
  if (!dictionary(row)) return {kind:'coverage_gap',reason:'SCHEMA_UNSUPPORTED'};
  const p = dictionary(row.payload) ? row.payload : {};
  const e = { ts:instant(row.timestamp), seq:integer(row.source_seq ?? row.ordinal), id:opaque(row.event_id),
    kind:'coverage_gap',reason:'SCHEMA_UNSUPPORTED' };
  if ('source_seq' in row && e.seq === null || 'ordinal' in row && e.seq === null) return e;
  if ('event_kind' in row) {
    if (row.schema_version !== '1' || !hosts.includes(row.host) || !kinds.includes(row.event_kind) ||
        !string(row.session_id) || !string(row.stream_id)) return e;
    if (row.event_kind.startsWith('model_request_') && (!string(row.request_id) ||
        !['sampling','compaction','helper','agent','synthetic','unknown'].includes(row.request_kind))) return e;
    if (row.event_kind==='attachment_observed' && (!labels.includes(row.attachment_kind) || integer(row.utf8_bytes)===null)) return e;
    const provenance={schema_version:'1',host_build:opaque(row.host_build),scope_id:opaque(row.scope_id),
      stream_id:opaque(row.stream_id),source_kind:choice(row.source_kind,['host_event','selected_transcript','host_handle']),
      source_ref:opaque(row.source_ref)};
    return {...e, provenance, host:row.host, normalized:true, sid:row.session_id, stream:opaque(row.stream_id), scope:opaque(row.scope_id),
      cwd:string(row.cwd,4096), kind:row.event_kind, reason:'OBSERVATION_INCOMPLETE',
      request:opaque(row.request_id), requestKind:choice(row.request_kind,['sampling','compaction','helper','agent','synthetic','unknown']),
      boundary:opaque(row.boundary_id), started:integer(row.request_started_seq), position:integer(row.followup_position),
      model:modelLabel(row.model), modelId:opaque(row.model), provider:choice(row.provider,['openai','anthropic','azure']),
      providerId:opaque(row.provider), tier:choice(row.tier,['standard','priority','batch','flex','default']),
      method:opaque(row.counting_method), modelEpoch:opaque(row.model_epoch_id), windowEpoch:opaque(row.window_epoch_id),
      usage:counters(row.usage), usageScope:row.usage_scope===undefined?'per_request':choice(row.usage_scope,['per_request','cumulative','latest_current']), limits:limits(row.context_limits), trigger:choice(row.trigger,['auto','manual','idle']) ?? 'unknown',
      pre:integer(row.pre_input_tokens), post:integer(row.summary_tokens), item:choice(row.attachment_kind,labels) && integer(row.utf8_bytes)!==null ?
        {type:row.attachment_kind,bytes:row.utf8_bytes}:null,
      subagent:row.is_subagent === true };
  }
  if (['world_state','inter_agent_communication_metadata'].includes(row.type) && dictionary(row.payload))
    return {...e,host:'codex',kind:'ignore'};
  if (['session_meta','compacted','token_usage_record','event_msg','turn_context','response_item'].includes(row.type)) {
    if (!dictionary(row.payload)) return e;
    e.host='codex';
    if (row.type === 'session_meta') return {...e,kind:'metadata',startup:typeof p.base_instructions?.text==='string' ? Buffer.byteLength(p.base_instructions.text) : null,sid:string(p.id),cwd:string(p.cwd,4096),
      forked:Boolean(p.forked_from_id),subagent:p.source==='subagent' || dictionary(p.source) && 'subagent' in p.source};
    if (row.type==='response_item') {
      const setup=startup && (p.type==='additional_tools' || p.type==='message' && (p.role==='developer' ||
        p.role==='user' && typeof p.content?.[0]?.text==='string' && /^# (?:AGENTS(?:\.override)?|CLAUDE(?:\.local)?|CODEX|MEMORY)\.md instructions for /i.test(p.content[0].text)));
      const items=setup?retainedItems([p],false):null;
      const call=['custom_tool_call','function_call','mcp_tool_call'].includes(p.type);
      return {...e,call:call && (string(p.namespace)??string(p.name)),unboundCall:call && !string(p.namespace) && !string(p.name),
        kind:setup?'startup_items':'startup_end',files:items?.files,items:items?.items,parts:items?.groups??intervalParts(p)};
    }
    if (row.type === 'compacted') {
      const prior=p.latest_token_usage_record;
      return {...e,kind:'compaction_completed',retained:retainedItems(p.replacement_history),pre:integer(prior?.usage?.input_tokens),
        checkpoint:prior && {thread:string(prior.thread_id),previous:opaque(prior.response_id),compact:opaque(p.compaction_response_id),
          total:counters(prior.thread_token_usage)}};
    }
    if (row.type === 'token_usage_record') return {...e,kind:'model_request_completed',thread:string(p.thread_id),
      request:opaque(p.response_id),threadTotal:counters(p.thread_token_usage),usage:counters(p.usage),model:modelLabel(p.model),modelId:opaque(p.model),requestKind:'unknown'};
    if (row.type === 'event_msg' && p.type === 'token_count' && dictionary(p.info)) {
      const info=p.info;
      return {...e,kind:'host_usage',thread:string(p.thread_id),
        limits:'model_context_window' in info?limits({full_context_window_limit_tokens:info.model_context_window}):null,
        latest:dictionary(info.last_token_usage)?counters(info.last_token_usage):null,
        total:dictionary(info.total_token_usage)?counters(info.total_token_usage):null};
    }
    if (row.type === 'turn_context') return {...e,kind:'model_or_window_changed',model:modelLabel(p.model),modelId:opaque(p.model)};
    return {...e,kind:'ignore'};
  }
  if (claudeMetadata.has(row.type)) return {...e,host:'claude',kind:row.isSidechain===true?'sidechain':'ignore',sid:string(row.sessionId)};
  if (['system','assistant','attachment','user','progress','summary','file-history-snapshot','queue-operation','last-prompt'].includes(row.type)) {
    Object.assign(e,{host:'claude',sid:string(row.sessionId),cwd:string(row.cwd,4096),id:opaque(row.uuid),parent:opaque(row.parentUuid)});
    if (row.isSidechain === true) return {...e,kind:'sidechain'};
    if (row.type === 'system' && row.subtype === 'compact_boundary') {
      const m=row.compactMetadata;
      if (m != null && !dictionary(m)) return e;
      return {...e,kind:'compaction_completed',boundary:opaque(row.uuid),trigger:choice(m?.trigger,['auto','manual','idle']) ?? 'unknown',
        pre:integer(m?.preTokens),post:integer(m?.postTokens)};
    }
    if (row.type === 'attachment' && dictionary(row.attachment)) {
      const a=row.attachment;
      const warning=a.type==='hook_additional_context' && a.hookEvent==='SessionStart' && Array.isArray(a.content) ?
        a.content.find(v=>typeof v==='string' && /^SESSION COMPACTION (?:WARNING|LIMIT REACHED): this session has compacted \d{1,8} times\b/.test(v)) : null;
      return {...e,kind:'attachment_observed',item:attachment(a),files:instructionFiles(a),
        hookCount:warning ? Number(warning.match(/compacted (\d+) times/)[1]) : null};
    }
    if (row.type === 'user' && row.isCompactSummary === true) {
      const content=row.message?.content;
      return {...e,kind:'attachment_observed',item:typeof content==='string' || Array.isArray(content) ?
        {type:'compact_summary',bytes:Buffer.byteLength(typeof content==='string'?content:JSON.stringify(content))}:null};
    }
    if (row.type==='user' || row.type==='assistant') e.toolParts=claudeToolParts(row);
    if (row.type === 'assistant' && dictionary(row.message)) {
      const m=row.message;
      if (typeof m.model === 'string' && m.model.includes('synthetic')) return {...e,kind:'ignore'};
      return {...e,kind:'model_request_completed',request:opaque(m.id),usage:counters(m.usage),model:modelLabel(m.model),
        modelId:opaque(m.model),requestKind:'unknown'};
    }
    if (row.type==='assistant' || row.type==='attachment') return e;
    return {...e,kind:'ignore'};
  }
  return e;
}


function emptySession(offset) {
  return {format:null,rootId:null,cwd:null,subagent:false,window:null,hostUsage:{latest_current:null,cumulative:null},lastObserved:null,lastCumulative:null,latestRequest:null,requests:[],requestCount:0,
    boundaries:[],boundaryCount:0,boundaryOffset:offset,baseItems:[],sourceDigest:null,bytesRead:0,
    coverage:{status:'complete_through_watermark',reason:null,reasons:[],watermark_seq:null,lifecycle:'unknown',sequence:null}};
}
function reducer(s, options) {
  const cv=s.coverage;
  const tracker=options.measureLoad ? requestTracker() : null;
  const active=new Map(), seen=new Map(), pending=new Map();
  const sequenceHistory=new Map();
  const baselines=new Map();
  let baselineLimit=false;
  function retainPriorBase() {
    if (!current || current.number>s.boundaryOffset || current.baseStatus!=='observed') return;
    const record=baselineRecord(s,current);
    if (!record || baselines.has(record.key)) return;
    if (baselines.size===128) baselineLimit=true;
    else baselines.set(record.key,record);
  }
  // Evicted identity hashes can only suppress an ambiguous observation, never create a count.
  const retired=new Uint8Array(256*1024);
  function retiredIdentity(key,insert) {
    const hash=createHash('sha256').update(key).digest();
    let possiblySeen=true;
    for (let i=0;i<4;i++) {
      const bit=hash.readUInt32LE(4*i)%(retired.length*8), mask=1<<(bit%8);
      if (!(retired[bit>>>3]&mask)) possiblySeen=false;
      if (insert) retired[bit>>>3]|=mask;
    }
    return possiblySeen;
  }
  const {since=-Infinity,until=Infinity}=options;
  const inRange=ts=>since===-Infinity && until===Infinity || Date.parse(ts)>=since && Date.parse(ts)<=until;
  let interval=new Map();
  let outsideProject=false;
  let starting=true, current=null, first=null, collecting=false, stream=null, scope=null, previous=null, continuous=true;
  let modelRevision=0, windowRevision=0, config={}, modelBinding=null, windowBinding=null;

  function note(reason,status='partial') {
    if (!cv.reasons.includes(reason)) cv.reasons.push(reason);
    cv.reason ??= reason;
    if (cv.status!=='inconsistent') cv.status=status;
  }
  function invalidate(b,reason,status='partial') {
    if (!b) return;
    b.base=null; b.baseReason=reason; b.baseStatus=status; b.followups=[]; b.bindingIncomplete=true;
  }
  function observe(sample) {
    s.latestRequest=null;
    if (!sample?.usage || sample.usage.input_tokens.value==null && sample.usage.output.value==null) return;
    s.latestRequest=s.lastObserved=sample;
    if (current && inRange(sample.ts) && sample.seq>current.seq && !current.bindingIncomplete && !current.counterGap && !current.firstObserved) {
      current.firstObserved=sample;
    }
  }
  function gap(reason) {
    tracker?.reset();
    starting=false; note(reason); continuous=false; active.clear(); collecting=false;
    if (current) current.counterGap=true;
    config={};modelBinding=windowBinding=s.window=null;
    s.hostUsage={latest_current:null,cumulative:null}; s.latestRequest=null;
    if (current) {
      if (current.baseStatus!=='observed') invalidate(current,reason);
      else current.burstIncomplete=true;
    }
  }
  function conflict(prior) {
    if (prior?.boundary) prior.boundary.corroboratedFirst=null;
    if (current) current.corroboratedFirst=null;
    note('CONFLICTING_RECORD','inconsistent');
    invalidate(prior?.boundary,'CONFLICTING_RECORD','inconsistent');
    invalidate(current,'CONFLICTING_RECORD','inconsistent');
    if (prior?.request) {
      const r=prior.request;
      if (!r.inconsistent) s.requestCount--;
      for (const key of ['context','units','input','cacheRead','cacheWrite','write1h','write5m','output','usage']) r[key]=null;
      r.inconsistent=true;
      if (s.lastObserved===r) s.lastObserved=null;
      if (s.latestRequest===r) s.latestRequest=null;
    }
  }
  function remember(key, signature, boundary=current, request=null) {
    if (!key) return true;
    const old=seen.get(key);
    if (old) {
      if (signature!==old.signature) conflict(old);
      return false;
    }
    if (seen.size>=IDS) {
      if (retiredIdentity(key,false)) {
        gap('IDENTITY_HISTORY_PARTIAL');
        for (const b of s.boundaries) if (key==='b'+b.id || key.slice(1)===b.firstRequestId ||
            b.followups.some(r=>r.id===key.slice(1))) invalidate(b,'IDENTITY_HISTORY_PARTIAL');
        return false;
      }
      const oldest=seen.keys().next().value;
      retiredIdentity(oldest,true);seen.delete(oldest);
    }
    seen.set(key,{signature,boundary:boundary && boundary.number>s.boundaryOffset && boundary.number<=s.boundaryOffset+PAGE?boundary:null,request});
    return true;
  }
  function update(e) {
    const old=config;
    const changesModel = (e.modelId != null && old.modelId !== e.modelId) ||
      (e.providerId != null && old.providerId !== e.providerId) || (e.method != null && old.method !== e.method) ||
      (e.modelEpoch != null && old.modelEpoch !== e.modelEpoch);
    if (changesModel) {
      s.hostUsage={latest_current:null,cumulative:null}; s.latestRequest=null;
      modelRevision++; config={model:e.model??null,modelId:e.modelId??null,provider:e.provider??null,
        providerId:e.providerId??null,method:e.method??null,modelEpoch:e.modelEpoch??null};
      modelBinding=modelRevision; windowRevision++; windowBinding=null;
    }
    const limits=e.limits;
    if (limits || e.windowEpoch) {
      const w=limits?.full_context_window_limit_tokens;
      const newWindow=integer(dictionary(w) && ['observed','estimated'].includes(w.status) ? w.value : w);
      const windowKey=JSON.stringify([e.windowEpoch ?? limits?.window_epoch_id ?? null,limits?.host_window_id,
        limits?.baseline_revision,...['full_context_window_limit_tokens','threshold_scope','auto_compact_scope_limit_tokens',
          'effective_fallback_buffer_tokens','post_turn_compact_threshold_percent'].map(k=>limits?.[k])]);
      if (windowKey!==config.windowKey) {
        s.hostUsage={latest_current:null,cumulative:null}; s.latestRequest=null;
        windowRevision++; config.windowKey=windowKey; config.window=newWindow>0 ? newWindow : null;
        windowBinding=windowRevision;
        config.windowTag=e.windowEpoch??limits?.window_epoch_id??null;
      }
    }
    if(e.tier) config.tier=e.tier;
    s.window=config.window??null;
  }
  function finish(closed) {
    if (!current || current.bindingIncomplete || current.baseStatus==='inconsistent') return;
    if (!closed && cv.lifecycle!=='closed' && [...active.values()].some(r=>r.seq>current.seq &&
        (current.followups.length<3 || r.seq<current.followups.at(-1).followupOrder))) current.burstIncomplete=true;
    if (current.firstRequestId && first?.complete) return;
    if (closed || cv.lifecycle==='closed') {
      current.baseStatus='unavailable'; current.baseReason='UNAVAILABLE_NO_ELIGIBLE_REQUEST';
    } else if (cv.lifecycle==='active' && continuous) {
      current.baseStatus='pending'; current.baseReason='PENDING_FIRST_REQUEST';
    }
  }
  function candidate(id,started) {
    if (!current || current.bindingIncomplete || started<=current.seq) return;
    if (!first || started<first.seq) {
      first={id,seq:started,complete:false};
      current.firstRequestId=id; current.base=null; current.baseStatus='unavailable'; current.baseReason='REQUEST_BINDING_UNKNOWN';
    }
  }
  function sameProject(expected,actual) {
    if (!isAbsolute(actual)) return false;
    if (relative(expected,actual)==='') return true;
    if (pathParts(expected).root.toLowerCase()!==pathParts(actual).root.toLowerCase()) return false;
    try {return relative(realpathSync.native(expected),realpathSync.native(actual))==='';}
    catch {return false;}
  }
  function apply(e,seq) {
    if (e.host && e.kind!=='sidechain') {
      if (options.host && options.host!==e.host || s.format && s.format!==e.host) throw sourceError('SOURCE_SCOPE_MISMATCH');
      s.format=e.host;
      if (e.sid) {
        if (s.rootId && s.rootId!==e.sid || options.sessionId && options.sessionId!==e.sid) throw sourceError('SOURCE_SCOPE_MISMATCH');
        s.rootId=e.sid;
      }
      if (e.cwd && e.sid && s.cwd && e.host==='claude' && !e.normalized) {
        const part=relative(s.cwd,e.cwd);
        if (!isAbsolute(e.cwd) || part==='..' || part.startsWith('..'+sep) || isAbsolute(part)) {
          if (!outsideProject) {
            gap('PROJECT_SCOPE_GAP');
            current=null; first=null; interval.clear(); s.baseItems=[];
          }
          outsideProject=true;
          return;
        }
        outsideProject=false;
      } else if (e.cwd) {
        if (s.cwd ? relative(s.cwd,e.cwd)!=='' : options.project && !sameProject(options.project,e.cwd)) throw sourceError('SOURCE_SCOPE_MISMATCH');
        s.cwd=e.cwd;
      }
      if (e.forked) s.forked=true;
      if (e.subagent) throw sourceError('SOURCE_SCOPE_MISMATCH');
    }
    if (e.kind==='sidechain' || outsideProject) return;
    if (tracker && e.loadPart) {
      const snapshot=tracker.accept(e.loadPart);
      if (snapshot && current) current.requestLoad ??= snapshot;
      else if (snapshot && !s.boundaryCount) s.startupRequest ??= snapshot;
    }
    if (e.kind==='model_request_completed' && !e.normalized && e.host==='codex') {
      if (!e.thread || !s.rootId) {gap('SOURCE_BINDING_UNKNOWN');return;}
      if (e.thread!==s.rootId) return;
    }
    if (e.normalized) {
      if (e.limits && ((e.limits.observation_seq!=null && e.limits.observation_seq!==seq) ||
          (e.modelEpoch && e.limits.model_epoch_id && e.limits.model_epoch_id!==e.modelEpoch) ||
          (e.windowEpoch && e.limits.window_epoch_id && e.limits.window_epoch_id!==e.windowEpoch))) {
        note('LIMIT_BINDING_MISMATCH');
        e.limits=null;
      }
      if (stream && stream!==e.stream || scope && e.scope && scope!==e.scope) { gap('SOURCE_BINDING_UNKNOWN'); return; }
      stream=e.stream; scope??=e.scope;
    }
    if (e.kind==='coverage_gap') {gap(e.reason); return;}
    const linkedReload=collecting && current && e.host==='claude' && e.parent && e.parent===current.reloadTail;
    if (collecting && current && e.host==='claude' && e.id) current.reloadTail=linkedReload ? e.id : null;
    if (e.hookCount!=null && inRange(e.ts)) s.lastHookCount=e.hookCount;
    if (e.toolParts?.length && inRange(e.ts) && (!e.id || remember('tool'+e.id,digest(JSON.stringify(e.toolParts))))) {
      for (const item of e.toolParts) interval.set(item.type,(interval.get(item.type)??0)+item.bytes);
    }
    if (current && e.call) {
      if (current.toolCalls.size<1024) current.toolCalls.add(contentId(e.call));else current.unboundCall=true;
    }
    if (current && e.unboundCall) current.unboundCall=true;
    if (e.kind==='metadata' && e.startup!=null) s.startup={bytes:e.startup,ts:e.ts};
    for (const item of inRange(e.ts) ? e.parts??(e.item?[e.item]:[]) : []) {
      interval.set(item.type,(interval.get(item.type)??0)+item.bytes);
    }
    const startupAttachment=starting && e.kind==='attachment_observed';
    if (starting && ['startup_items','attachment_observed'].includes(e.kind)) {
      if (e.files && e.kind==='startup_items') mergeFileSizes(s.startupFiles??={},e.files);
      const items=e.items??(e.item?[e.item]:[]);
      s.startupItems??=[];
      for (const item of items) {
        if (s.startupItems.length>=128) {note('STARTUP_ITEM_LIMIT');break;}
        s.startupItems.push({type:item.type,bytes:item.bytes,ts:e.ts});
      }
    }
    if (['startup_end','host_usage','compaction_completed','model_request_started','model_request_completed'].includes(e.kind)) starting=false;
    if (e.kind==='startup_items' || e.kind==='startup_end') return;
    if (e.kind==='ignore' || e.kind==='metadata') return;
    if (cv.lifecycle==='closed') {gap('OBSERVATION_INCOMPLETE');return;}
    const {ts,seq:ignoredSeq,id:ignoredId,toolParts:ignoredParts,parent:ignoredParent,...meaning}=e;
    const signature=digest(JSON.stringify(meaning));
    if (e.id && !remember('e'+e.id,signature)) return;
    if (e.kind==='session_opened') {cv.lifecycle='active';return;}
    if (e.kind==='session_closed') {cv.lifecycle='closed';finish(true);return;}
    if (e.kind==='model_or_window_changed') {update(e);return;}
    if (e.kind==='host_usage') {
      if (!s.rootId) {gap('SOURCE_BINDING_UNKNOWN');return;}
      if (e.thread && e.thread!==s.rootId) return;
      update(e);
      for (const [scope,raw] of [['latest_current',e.latest],['cumulative',e.total]]) {
        s.hostUsage[scope]=raw?{seq,ts,model:config.model,modelEpoch:modelBinding,windowEpoch:windowBinding,windowTokens:config.window,
          usage:normalizeUsage('codex',raw,{scope})}:null;
      }
      // Codex can emit an all-zero usage snapshot immediately after compaction without a request.
      // Compare cumulative counters before accepting this unbound snapshot as a follow-up.
      const priorTotal=s.lastCumulative?.usage;
      const total=s.hostUsage.cumulative?.usage;
      const reset=current && !current.firstObserved && priorTotal && total &&
        e.latest?.input_tokens===0 && e.latest?.output_tokens===0 &&
        priorTotal.input_tokens.value!=null && priorTotal.output.value!=null &&
        priorTotal.input_tokens.value===total.input_tokens.value && priorTotal.output.value===total.output.value;
      if (reset) s.hostUsage.latest_current=null;
      observe(s.hostUsage.latest_current);
      if (s.hostUsage.cumulative) s.lastCumulative=s.hostUsage.cumulative;
      return;
    }
    if (e.kind==='compaction_completed') {
      if (e.boundary && !remember('b'+e.boundary,signature,null)) return;
      s.latestRequest=null;
      finish(true);
      retainPriorBase();
      update(e);
      const number=++s.boundaryCount;
      current={number,provenance:e.provenance??null,id:e.boundary??'boundary-'+seq,seq,ts,trigger:e.trigger??'unknown',pre:e.pre??null,post:e.post??null,
        base:null,baseStatus:'unavailable',baseReason:'REQUEST_BINDING_UNKNOWN',firstRequestId:null,followups:[],
        model:config.model??null,provider:config.provider??null,countingMethod:config.method??null,
        modelEpoch:modelBinding,windowEpoch:windowBinding,window:config.window??null,contextLimits:{}};
      let keep=number>s.boundaryOffset && number<=s.boundaryOffset+PAGE;
      if (options.dailyScan) {
        const time=Date.parse(ts);
        keep=time>=options.dailyFrom && time<options.dailyUntil;
        if (!Number.isFinite(time)) s.dailyUndated=(s.dailyUndated??0)+1;
        if (time<options.dailyFrom && (!s.dailyAnchor || time>=Date.parse(s.dailyAnchor.ts))) s.dailyAnchor=current;
        if (keep && s.boundaries.length>=PAGE) {keep=false;s.dailyOverflow=(s.dailyOverflow??0)+1;}
      }
      if (keep) {
        s.boundaries.push(current);
        if (e.boundary) seen.get('b'+e.boundary).boundary=current;
      }
      first=null; collecting=true; s.baseItems=[];
      current.before=[...interval].map(([type,bytes])=>({type,bytes})).sort((a,b)=>b.bytes-a.bytes);
      interval=new Map();
      current.attachments=s.baseItems;
      current.reloadAttachments=[];
      current.reloadTail=e.boundary;
      current.retained=e.retained;
      current.fileSizes={...e.retained?.files};
      current.boundaryModel=config.model;
      current.boundaryWindow=windowBinding;
      current.toolCalls=new Set();
      current.checkpoint=e.checkpoint;
      return;
    }
    if (e.kind==='attachment_observed') {
      if (!inRange(ts)) return;
      if (startupAttachment) mergeFileSizes(s.startupFiles??={},e.files);
      if (!collecting) return;
      mergeFileSizes(current.fileSizes??={},e.files);
      if (!e.item) return;
      const {contentId:identity,...item}=e.item;
      if (current.reloadAttachments.length<128) current.reloadAttachments.push({...item,identity,
        ts:linkedReload && Date.parse(ts)<Date.parse(current.ts) ? current.ts : ts});
      else note('RELOAD_ITEM_LIMIT');
      const existing=s.baseItems.find(x=>x.type===e.item.type);
      if (existing) {existing.bytes+=e.item.bytes; existing.count=(existing.count??1)+(e.item.count??1);}
      else s.baseItems.push(item);
      return;
    }
    if (['compaction','helper','agent','synthetic'].includes(e.requestKind)) return;
    if (e.kind==='model_request_started') {
      if (!e.request || e.requestKind!=='sampling') {gap('REQUEST_BINDING_UNKNOWN');return;}
      if (!remember('s'+e.request,signature)) return;
      if (active.size>=ACTIVE) {gap('REQUEST_LIMIT_EXCEEDED');return;}
      update(e);
      active.set(e.request,{seq,model:config.model,provider:config.provider,tier:config.tier,method:config.method,
        modelEpoch:modelBinding,windowEpoch:windowBinding,modelTag:config.modelEpoch,windowTag:config.windowTag,modelId:config.modelId,providerId:config.providerId,window:config.window});
      candidate(e.request,seq); collecting=false;
      return;
    }
    if (e.kind!=='model_request_completed') return;
    if (e.normalized && e.usageScope !== 'per_request') {
      if (!e.usageScope) gap('SCHEMA_UNSUPPORTED');
      return;
    }
    if (!e.request) {gap('REQUEST_BINDING_UNKNOWN');return;}
    if (!remember('r'+e.request,signature)) return;
    const start=active.get(e.request);
    active.delete(e.request);
    const differs=(a,b)=>a!=null && b!=null && a!==b;
    const moved=start && (start.modelEpoch!==modelBinding || start.windowEpoch!==windowBinding ||
      differs(start.modelTag,e.modelEpoch??e.limits?.model_epoch_id) || differs(start.windowTag,e.windowEpoch??e.limits?.window_epoch_id) ||
      differs(start.modelId,e.modelId) || differs(start.providerId,e.providerId) || differs(start.method,e.method));
    if (moved) {
      update(e);
      e.limits=null;
      note('LIMIT_BINDING_MISMATCH');
    } else update(e);
    const model=e.model??start?.model??config.model??null, provider=e.provider??start?.provider??config.provider??null;
    const tier=e.tier??start?.tier??config.tier??null;
    const usage=normalizeUsage(s.format,e.usage,{model,provider,tier,date:ts});
    const linked=Boolean(e.requestKind==='sampling' && current && e.boundary && e.boundary===current.id && e.position===1);
    const started=start?.seq ?? (e.requestKind==='sampling' && e.started<seq ? e.started : null);
    const r={provenance:e.provenance??null,id:e.request,seq,linkedFirst:linked,startedSeq:started??null,ts,model,provider,tier,requestKind:e.requestKind??'unknown',usage,
      context:usage.input_tokens.value,input:usage.uncached_input.value,cacheRead:usage.cache_read_input.value,cacheWrite:usage.cache_write_input.value,
      write1h:usage.cache_write_1h.value,write5m:usage.cache_write_5m.value,output:usage.output.value,units:usage.units.value,
      modelEpoch:start?.modelEpoch??modelBinding,windowEpoch:start?.windowEpoch??windowBinding,contextLimits:e.limits??{}};
    r.windowTokens=moved ? null : config.window;
    if (current?.checkpoint && e.threadTotal) {
      const cp=current.checkpoint;
      current.checkpoint=null;
      const required=['input_tokens','output_tokens','total_tokens'];
      const fields=[...new Set([...required,...Object.keys(cp.total),...Object.keys(e.threadTotal),...Object.keys(e.usage)])];
      if (!current.counterGap && !current.bindingIncomplete && inRange(ts) && e.thread===cp.thread && cp.thread===s.rootId &&
          cp.previous && cp.compact && cp.previous!==r.id && cp.compact!==r.id && e.usage.total_tokens>0 &&
          e.usage.total_tokens===e.usage.input_tokens+e.usage.output_tokens &&
          fields.every(k=>integer(e.threadTotal[k])!=null && integer(cp.total[k])!=null && integer(e.usage[k])!=null &&
            e.threadTotal[k]-cp.total[k]===e.usage[k])) current.corroboratedFirst=r;
    }
    observe(r);
    s.requestCount++;
    if (!options.light && s.requests.length<retained) s.requests.push(r);
    else if (!options.light) note('REQUEST_SAMPLE_LIMIT');
    seen.get('r'+e.request).request=r;
    if (e.id && seen.has('e'+e.id)) seen.get('e'+e.id).request=r;
    const checkpoint=sequenceHistory.get(seq);
    if (checkpoint) checkpoint.request=r;
    if (!current || current.bindingIncomplete) return;
    if (start && e.started!=null && start.seq!==e.started) {conflict();return;}
    if (started==null && !linked) {
      if (current.baseStatus!=='observed') invalidate(current,'REQUEST_BINDING_UNKNOWN','unavailable');
      else current.burstIncomplete=true;
      collecting=false;
      return;
    }
    if (started!=null && started<=current.seq) return;
    if (!inRange(ts)) {
      if (first?.id===e.request || linked) {
        if (first) first.complete=true;
        current.base=null;current.baseStatus='unavailable';current.baseReason='OUTSIDE_INTERVAL';
      }
      current.burstIncomplete=true;
      return;
    }
    const order=linked && started==null ? current.seq+0.5 : started;
    candidate(e.request,order);
    r.followupOrder=order;
    current.followups.push(r);
    current.followups.sort((a,b)=>a.followupOrder-b.followupOrder);
    if (current.followups.length>3) current.followups.pop();
    if (first?.id!==e.request) return;
    first.complete=true; collecting=false;
    current.base=r.context; current.baseStatus=usage.input_tokens.status;
    current.baseReason=r.context==null?'USAGE_UNAVAILABLE':null;
    current.model=model;current.provider=provider;current.countingMethod=start?.method??config.method??usage.method;
    current.modelEpoch=r.modelEpoch;current.windowEpoch=r.windowEpoch;
    current.window=moved || start && start.windowEpoch!=null && start.windowEpoch!==windowBinding?null:config.window??null;
    current.contextLimits=e.limits??{};
  }
  function advance(e,n) {
    if (cv.sequence==='source_seq' && previous!=null && n!==previous+1) gap('SOURCE_SEQUENCE_GAP');
    previous=n;
    apply(e,n);
    const checkpoint=sequenceHistory.get(n);
    if (checkpoint && current && current.number>s.boundaryOffset && current.number<=s.boundaryOffset+PAGE) checkpoint.boundary=current;
    if (continuous) cv.watermark_seq=n;
  }
  function release() {
    if (!pending.size) return;
    const n=Math.min(...pending.keys());
    const e=pending.get(n);pending.delete(n);
    advance(e,n);
    while (pending.has(previous+1)) {
      const next=previous+1, ready=pending.get(next);
      pending.delete(next);advance(ready,next);
    }
  }
  function feed(e,line) {
    const sequence=e.seq==null?'line':'source_seq';
    if (cv.sequence && cv.sequence!==sequence) {
      while (pending.size) release();
      gap('SOURCE_SEQUENCE_MIXED'); previous=null;
    }
    cv.sequence=sequence;
    if (sequence==='line') {advance(e,line);return;}
    const sig=digest(JSON.stringify(e));
    const exact=sequenceHistory.get(e.seq);
    if (exact || previous!=null && e.seq<=previous) {
      if (!exact || exact.signature!==sig) {
        gap('SOURCE_SEQUENCE_CONFLICT');conflict(exact);
        if (e.request) conflict(seen.get('r'+e.request));
        if (pending.has(e.seq)) pending.set(e.seq,{kind:'coverage_gap',reason:'SOURCE_SEQUENCE_CONFLICT'});
      }
      return;
    }
    if (sequenceHistory.size===IDS) sequenceHistory.delete(sequenceHistory.keys().next().value);
    sequenceHistory.set(e.seq,{signature:sig});
    pending.set(e.seq,e);
    if (e.seq===previous+1 || previous===null && e.seq===0 || pending.size>=ACTIVE) release();
  }
  return {feed, get starting() {return starting;}, large(row,line) {
    const event=normalize(row);
    if (claudeMetadata.has(row?.type)) {feed(event,line);return;}
    if (row?.type==='response_item' && dictionary(row.payload)) {
      event.kind='ignore';starting=false;
      const bytes=integer(row.payload.output?.utf8_bytes);
      if (bytes!=null && ['function_call_output','custom_tool_call_output'].includes(row.payload.type)) {
        event.parts=[{type:'tool_output',bytes}];
      }
      const input=row.payload.type==='custom_tool_call'?row.payload.input:row.payload.type==='function_call'?row.payload.arguments:null;
      if (integer(input?.utf8_bytes)!=null) event.parts=[{type:'tool_input',bytes:input.utf8_bytes}];
    }
    if (row && ['session_meta','response_item','compacted','system','world_state','inter_agent_communication_metadata'].includes(row.type) &&
        ['metadata','ignore','compaction_completed','sidechain'].includes(event.kind)) {
      note('LINE_LIMIT_EXCEEDED');
      feed(event,line);
      return;
    }
    if (event.host) apply({...event,kind:event.kind==='sidechain'?'sidechain':'metadata'},line);

    while (pending.size) release();
    s.unclassifiedLargeRow=true;
    gap('LINE_LIMIT_EXCEEDED');
    previous=null;
  }, finish(reason) {
    while (pending.size) release();
    if (reason) gap(reason);
    if (!s.format && !reason) gap('SCHEMA_UNSUPPORTED');
    finish(false);
    s.requests=s.requests.filter(r=>!r.inconsistent);
    if (s.boundaryOffset) {
      retainPriorBase();
      s.priorBaselines={offset:s.boundaryOffset,entries:[...baselines.values()],reason:baselineLimit?'BASELINE_CACHE_LIMIT':null};
    }
    if (s.dailyOverflow || !options.dailyScan && (s.boundaryCount>PAGE || s.boundaryOffset)) note('BOUNDARY_PAGE');
    if (options.sessionId && options.sessionId!==s.rootId || options.host && s.format && options.host!==s.format ||
        options.project && !s.cwd) throw sourceError('SOURCE_SCOPE_MISMATCH');
  }};
}


export async function readSession(file, options = {}) {
  const cap=options.maxBytes ?? MAX_READ;
  const offset=options.boundaryOffset ?? 0;
  const deadline=options.deadline ?? performance.now()+29000;
  if (integer(cap)===null || cap>(options.dailyScan ? 1024*1024*1024 : MAX_READ) || integer(offset)===null || !Number.isFinite(deadline) ||
      options.host!=null && !hosts.includes(options.host)) throw sourceError('INVALID_INPUT');
  const s=emptySession(offset);
  const state=reducer(s,options);
  if (performance.now()>=deadline) {
    s.coverage={...s.coverage,status:'partial',reason:'DEADLINE_EXCEEDED',reasons:['DEADLINE_EXCEEDED']};
    return s;
  }
  const source=await openSelected(file,options.sourceDigest);
  s.sourceDigest=source.digest;
  const buffer=Buffer.allocUnsafe(64*1024);
  const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  const prefix=createHash('sha256');
  let fragments=[], length=0, number=0, stop=null, eof=false, oversized=null;
  const expires=()=>performance.now()>=deadline;
  function emit() {
    number++;
    const bytes=fragments.length===1?fragments[0]:Buffer.concat(fragments,length);
    fragments=[];length=0;
    let text;
    try {
      text=decoder.decode(bytes);
      if(number===1 && text[0]==='\uFEFF') text=text.slice(1);
      if (/^[ \t\r]*$/.test(text)) return;
      const row=JSON.parse(text);
      const event=normalize(row,state.starting);
      if (options.measureLoad && event.host==='claude' && event.kind==='ignore' && claudeMetadata.has(row.type)) {
        try {event.loadPart=requestPart(row);}
        catch(error) {if (!(error instanceof RangeError)) throw error;}
      }
      state.feed(event,number);
    } catch(error) {
      if (!(error instanceof SyntaxError) && !(error instanceof RangeError) && error.code!=='ERR_ENCODING_INVALID_ENCODED_DATA') throw error;
      state.feed({kind:'coverage_gap',reason:'OBSERVATION_INCOMPLETE'},number);
    }
  }
  try {
    while (!stop && !eof) {
      if (expires()) {stop='DEADLINE_EXCEEDED';break;}
      if (BigInt(s.bytesRead)>=source.size) {eof=true;break;}
      if (s.bytesRead>=cap) {stop='BYTE_LIMIT_EXCEEDED';break;}
      const size=Math.min(buffer.length,cap-s.bytesRead,Number(source.size-BigInt(s.bytesRead)));
      const {bytesRead}=await source.handle.read(buffer,0,size,null);
      if (!bytesRead) {stop='OBSERVATION_INCOMPLETE';break;}
      prefix.update(buffer.subarray(0,bytesRead));
      s.bytesRead+=bytesRead;
      let begin=0;
      while (begin<bytesRead) {
        if (expires()) {stop='DEADLINE_EXCEEDED';break;}
        let end=buffer.subarray(begin,bytesRead).indexOf(10);
        const newline=end!==-1;
        end=newline?begin+end:bytesRead;
        if (!oversized && length+end-begin>LINE) {
          oversized=projectLargeRow();
          for (const fragment of fragments) oversized.write(fragment);
          fragments=[]; length=0;
        }
        if (oversized) {
          oversized.write(buffer.subarray(begin,end));
          if (newline) { state.large(oversized.finish(),++number); oversized=null; }
          begin=end+1;
          continue;
        }
        if (end>begin) {
          const piece=buffer.subarray(begin,end);
          fragments.push(newline?piece:Buffer.from(piece));length+=piece.length;
        }
        if (newline) emit();
        begin=end+1;
      }
    }
    const rechecked=await source.verify({length:s.bytesRead,hash:prefix.digest('hex'),budget:cap-s.bytesRead,deadline});
    s.bytesRead+=rechecked;
    if (rechecked) {
      s.snapshotGrew=true;
      if ((length || oversized) && !stop) stop='OBSERVATION_INCOMPLETE';
    }
    if (oversized && eof && !stop) state.large(oversized.finish(),++number);
    if (eof && length && !stop) emit();
    state.finish(stop??(expires()?'DEADLINE_EXCEEDED':null));
    return s;
  } catch (error) {
    error.bytesRead=s.bytesRead;
    throw error;
  } finally {
    await source.handle.close();
  }
}
export const readClaude=(file,options)=>readSession(file,{...options,host:'claude'});
export const readCodex=(file,options)=>readSession(file,{...options,host:'codex'});
export const detectFormat=async file=>(await readSession(file)).format;
export async function readCodexMeta(file) {
  const s=await readCodex(file,{light:true});
  return s.rootId?{id:s.rootId,cwd:s.cwd,subagent:s.subagent}:null;
}

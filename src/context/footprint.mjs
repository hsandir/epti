import { validCount, sumCounts } from './numbers.mjs';

function row(metric,component,value,unit,method,coverage,extra={}) {
  return {metric,component,value,unit,method,coverage,sourceRef:null,encoding:null,version:null,occurrences:0,
    limitations:[],status:value == null ? 'unavailable' : 'observed',...extra};
}

// Only adapter-qualified deliveries matching this package inventory can identify an EPTI occurrence.
function boundDeliveries(session,entries) {
  const bySource = new Map(entries.map(e => [e.sourceRef,e]));
  const seen = new Map(), conflicts = new Set();
  for (const d of session.deliveries ?? []) {
    const source = bySource.get(d.sourceRef);
    if (!source || d.component !== source.component || !d.id || d.qualified !== true ||
        !['delivered','retained_observed'].includes(d.stage)) continue;
    const fingerprint = JSON.stringify([d.component,d.sourceRef,d.requestId,d.stage,d.bytes,d.spanStart,d.spanEnd,d.countingMethod,d.shared]);
    if (seen.has(d.id)) {
      if (seen.get(d.id).fingerprint !== fingerprint) conflicts.add(d.id);
    } else seen.set(d.id,{fingerprint,d});
  }
  return [...seen].filter(([id]) => !conflicts.has(id)).map(([,entry]) => entry.d);
}

// Count each unshared source span once per request. Residual and shared material stay unattributed.
function attributable(request,spans) {
  const total = request.usage.input_tokens.value;
  const byStart = spans.filter(d => d.stage === 'delivered' && d.countingMethod === request.usage.method &&
    validCount(d.spanStart) && validCount(d.spanEnd) && d.spanEnd <= total && d.spanStart < d.spanEnd)
    .sort((a,b) => a.spanStart-b.spanStart);
  let count = 0;
  // Overlapping spans may refer to shared content. Only isolated exclusive ranges are attributable.
  for (let i=0; i<byStart.length;) {
    const d = byStart[i++];
    let end = d.spanEnd, overlap = false;
    while (i<byStart.length && byStart[i].spanStart < end) {
      end = Math.max(end,byStart[i++].spanEnd);
      overlap = true;
    }
    if (!overlap && d.shared === false) count += end-d.spanStart;
  }
  return count;
}

export function footprint(session,manifest={}, {measurementBytes=null,recipient='unknown'}={}) {
  const entries = Array.isArray(manifest?.entries) ? manifest.entries : [];
  const rows = [];
  for (const e of entries) {
    const meta = {sourceRef:e.sourceRef,version:e.version ?? manifest.version ?? null,occurrences:1,
      limitations:['SHIPPED_CONTENT_ONLY']};
    rows.push(row('package_bytes',e.component,validCount(e.bytes) ? e.bytes : null,'bytes','manifest','shipped',meta));
    const counts = e.counts ?? (e.encoding ? {[e.encoding]:e.tokens} : {});
    for (const [encoding,tokens] of Object.entries(counts)) {
      if (validCount(tokens) && ['o200k_base','cl100k_base'].includes(encoding) && e.version) {
        rows.push(row('package_tokens',e.component,tokens,'tokens','pinned_tokenizer','shipped',{...meta,encoding}));
      }
    }
  }
  const deliveries = boundDeliveries(session,entries);
  const byRequest = new Map(), occurrences = new Map();
  for (const d of deliveries) {
    if (!byRequest.has(d.requestId)) byRequest.set(d.requestId,[]);
    byRequest.get(d.requestId).push(d);
    const key = JSON.stringify([d.sourceRef,d.stage]);
    const current = occurrences.get(key) ?? {sourceRef:d.sourceRef,component:d.component,stage:d.stage,occurrences:0};
    current.occurrences++;
    occurrences.set(key,current);
  }
  for (const occurrence of occurrences.values()) {
    rows.push(row('source_occurrences',occurrence.component,occurrence.occurrences,'occurrences','bound_event',occurrence.stage,
      {sourceRef:occurrence.sourceRef,occurrences:occurrence.occurrences,limitations:['VISIBLE_EVENTS_ONLY']}));
  }
  const requests = (session.requests ?? []).filter(r => r.usage?.scope === 'per_request');
  const known = requests.filter(r => r.usage.input_tokens?.status === 'observed' && validCount(r.usage.input_tokens.value));
  const covered = session.coverage?.status === 'complete_through_watermark' && known.length === requests.length;
  let total = 0, assigned = 0;
  for (const r of known) {
    if (total != null) total = sumCounts(total,r.usage.input_tokens.value);
    if (assigned != null) assigned = sumCounts(assigned,attributable(r,byRequest.get(r.id) ?? []));
  }
  const available = known.length > 0 && total != null && assigned != null;
  const meta = {occurrences:known.length,sourceRef:session.sourceRef ?? null,missing:requests.length-known.length,
    status:available ? covered ? 'observed' : 'partial' : 'unavailable',limitations:['VISIBLE_REQUESTS_ONLY','OBSERVATIONAL']};
  const coverage = covered ? 'through_watermark' : 'observed_subset';
  rows.push(row('request_input','host',available ? total : null,'tokens','host_usage',coverage,meta));
  rows.push(row('identified_input','epti',available && deliveries.length && assigned > 0 ? assigned : null,'tokens','bound_exclusive_span',coverage,
    {...meta,status:available && assigned > 0 ? 'partial' : 'unavailable',limitations:['DIRECT_EXCLUSIVE_SPANS_ONLY']}));
  rows.push(row('unattributed_input','unattributed',available ? total-assigned : null,'tokens','observed_residual',coverage,
    {...meta,limitations:['INCLUDES_SHARED_AND_OPAQUE_INPUT','NO_COMPONENT_ALLOCATION']}));
  rows.push(row('measurement_overhead','context_report',validCount(measurementBytes) ? measurementBytes : null,
    'bytes','serialized_output',recipient,{occurrences:validCount(measurementBytes) ? 1 : 0,limitations:['OUTPUT_BYTES_ONLY']}));
  return {schema_version:2,rows,interpretation:'observational'};
}

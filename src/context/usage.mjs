import tariff from './data/tariffs.v1.json' with { type: 'json' };
import { count, derive, field, sumCounts, unavailable } from './numbers.mjs';

function sourceField(raw, ...names) {
  const present = names.filter(key => Object.hasOwn(raw,key));
  if (!present.length) return unavailable('COUNTER_MISSING');
  if (present.some(key => raw[key] !== raw[present[0]])) return field(null,'inconsistent','CONFLICTING_COUNTERS');
  return count(raw[present[0]]);
}

function rateFor({provider, model, tier, date}) {
  if (provider !== tariff.provider || tier !== tariff.tier || typeof date !== 'string') return null;
  if (!/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d))?$/.test(date)) return null;
  const time = Date.parse(date);
  if (!(time >= Date.parse(tariff.effective_from) && time < Date.parse(tariff.effective_until))) return null;
  return tariff.rates.find(row => row.models.includes(model)) ?? null;
}

function standardizedUnits(parts, rate) {
  if (!rate) return unavailable('TARIFF_NOT_MATCHED');
  if (parts.cache_write_input.status === 'inconsistent') return parts.cache_write_input;
  return derive([parts.uncached_input,parts.cache_read_input,parts.cache_write_5m,parts.cache_write_1h,parts.output],
    (input,read,short,long,output) => {
      const scaled = BigInt(input)*BigInt(tariff.denominator) + BigInt(read)*BigInt(rate.cache_read)
        + BigInt(short)*BigInt(tariff.write_5m) + BigInt(long)*BigInt(tariff.write_1h) + BigInt(output)*BigInt(tariff.output);
      return scaled <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(scaled)/tariff.denominator : null;
    });
}

function ttlCounts(raw, write) {
  const short = sourceField(raw,'ephemeral_5m_input_tokens');
  const long = sourceField(raw,'ephemeral_1h_input_tokens');
  if (short.status === 'inconsistent' || long.status === 'inconsistent' ||
      (write.value != null && ((short.value ?? 0) + (long.value ?? 0) > write.value ||
      (short.value != null && long.value != null && short.value + long.value !== write.value)))) {
    const conflict = field(null,'inconsistent','CACHE_WRITE_SPLIT_CONFLICT');
    return [conflict,conflict];
  }
  if (write.value == null) {
    // A TTL split alone does not establish whether the aggregate is complete.
    return [unavailable('CACHE_WRITE_TOTAL_UNKNOWN'),unavailable('CACHE_WRITE_TOTAL_UNKNOWN')];
  }
  const unknown = unavailable('CACHE_WRITE_TTL_UNKNOWN');
  const missing = write.value === (short.value ?? 0) + (long.value ?? 0) ? field(0) : unknown;
  return [short.value == null ? missing : short, long.value == null ? missing : long];
}

// Scope labels travel with the observation. A current snapshot or cumulative counter is never a request ledger.
export function normalizeUsage(host, raw, qualifiers = {}) {
  raw ??= {};
  if (host === 'claude' && qualifiers.profile === 'claude.statusline.v1') return statuslineUsage(raw);
  const method = host === 'claude' ? 'claude-additive.v1' : host === 'codex' ? 'codex-inclusive.v1' : null;
  const scope = qualifiers.scope ?? 'per_request';
  if (!['per_request','cumulative','latest_current'].includes(scope)) throw new TypeError('UNKNOWN_USAGE_SCOPE');
  const parts = {method, scope};
  if (!method) {
    for (const name of ['input_tokens','uncached_input','cache_read_input','cache_write_input','cache_write_5m','cache_write_1h','output','reasoning_output','units','reported_total']) {
      parts[name] = unavailable('UNSUPPORTED_USAGE_PROFILE');
    }
    return {...parts,tariff_key:null,tariff_version:null};
  }
  const claude = host === 'claude';
  const input = sourceField(raw,'input_tokens','inputTokens');
  parts.cache_read_input = claude ? sourceField(raw,'cache_read_input_tokens') : sourceField(raw,'cached_input_tokens','cachedInputTokens','cacheReadInputTokens');
  parts.cache_write_input = claude ? sourceField(raw,'cache_creation_input_tokens') : sourceField(raw,'cache_write_input_tokens','cacheWriteInputTokens');
  parts.output = sourceField(raw,'output_tokens','outputTokens');
  parts.reasoning_output = sourceField(raw,'reasoning_output_tokens','reasoningOutputTokens');
  parts.reported_total = sourceField(raw,'total_tokens','totalTokens');
  parts.raw = {input,cache_read:parts.cache_read_input,cache_write:parts.cache_write_input,output:parts.output,
    reasoning:parts.reasoning_output,total:parts.reported_total,
    write_5m:sourceField(raw.cache_creation ?? {},'ephemeral_5m_input_tokens'),
    write_1h:sourceField(raw.cache_creation ?? {},'ephemeral_1h_input_tokens')};
  parts.input_tokens = claude ? derive([input,parts.cache_read_input,parts.cache_write_input],sumCounts) : input;
  parts.uncached_input = claude ? input : derive([input,parts.cache_read_input,parts.cache_write_input],(n,read,write) => n-read-write);
  if (!claude && parts.input_tokens.value != null && (
      parts.cache_read_input.value > input.value || parts.cache_write_input.value > input.value || parts.uncached_input.value < 0)) {
    parts.uncached_input = field(null,'inconsistent','CACHE_SUBSETS_EXCEED_INPUT');
  }
  if (parts.output.value != null && parts.reasoning_output.value > parts.output.value) {
    parts.reasoning_output = field(null,'inconsistent','REASONING_EXCEEDS_OUTPUT');
  }
  if (parts.reported_total.value != null && parts.input_tokens.value != null && parts.output.value != null &&
      sumCounts(parts.input_tokens.value,parts.output.value) !== parts.reported_total.value) {
    parts.reported_total = field(null,'inconsistent','TOTAL_CONFLICT');
  }
  [parts.cache_write_5m,parts.cache_write_1h] = ttlCounts(raw.cache_creation ?? {},parts.cache_write_input);
  const rate = claude && scope === 'per_request' ? rateFor(qualifiers) : null;
  parts.units = standardizedUnits(parts,rate);
  if (rate && (parts.reported_total.status === 'inconsistent' || parts.reasoning_output.status === 'inconsistent')) {
    parts.units = field(null,'inconsistent','CONFLICTING_COUNTERS');
  }
  parts.tariff_key = rate ? [tariff.provider,qualifiers.model,tariff.tier,tariff.version].join('/') : null;
  parts.tariff_version = rate ? tariff.version : null;
  parts.tariff_source = rate ? tariff.source : null;
  return parts;
}

function statuslineUsage(snapshot) {
  const current = snapshot.context_window ?? {};
  const usage = normalizeUsage('claude',current.current_usage ?? {},{scope:'latest_current'});
  usage.profile = 'claude.statusline.v1';
  usage.latest_reported_input = sourceField(current,'total_input_tokens');
  usage.latest_reported_output = sourceField(current,'total_output_tokens');
  const cache = snapshot.prompt_cache ?? {};
  usage.main_conversation_cache = {scope:'main_conversation_aggregate',
    requests:sourceField(cache,'requests'),misses:sourceField(cache,'misses'),
    cache_write_tokens:sourceField(cache,'cache_write_tokens'),miss_recache_tokens:sourceField(cache,'miss_recache_tokens')};
  return usage;
}

export function claudeParts(usage, model, qualifiers = {}) {
  const parts = normalizeUsage('claude',usage,{...qualifiers,model});
  return {context:parts.input_tokens.value,units:parts.units.value,input:parts.uncached_input.value,
    cacheRead:parts.cache_read_input.value,write1h:parts.cache_write_1h.value,write5m:parts.cache_write_5m.value,output:parts.output.value};
}

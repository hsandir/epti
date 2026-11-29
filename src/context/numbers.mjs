export const HEADROOM_WARN_BELOW = 0.5;
export const GROWTH_WARN_ABOVE = 0.15;

export function validCount(value, min = 0) {
  return Number.isSafeInteger(value) && value >= min;
}

export function num(value) {
  return validCount(value) ? value : null;
}

export function field(value, status = 'observed', reason = null) {
  return { value, status, reason };
}

export function unavailable(reason) {
  return field(null, 'unavailable', reason);
}

export function count(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (value == null) return unavailable('COUNTER_MISSING');
  return validCount(value, min) && value <= max ? field(value) : field(null, 'inconsistent', 'INVALID_INTEGER');
}

// Derivations retain uncertainty from every operand, including host estimates.
export function derive(fields, fn, reason = 'OPERAND_MISSING') {
  const bad = fields.find(f => f.status === 'inconsistent');
  if (bad) return field(null, 'inconsistent', bad.reason);
  const absent = fields.find(f => f.value == null || !['observed','estimated'].includes(f.status));
  if (absent) return unavailable(absent.reason ?? reason);
  const value = fn(...fields.map(f => f.value));
  if (value == null || (typeof value === 'number' && !Number.isFinite(value))) return field(null,'inconsistent','ARITHMETIC_RANGE');
  return field(value, fields.some(f => f.status === 'estimated') ? 'estimated' : 'observed');
}

export function sumCounts(...values) {
  const sum = values.reduce((total,value) => total + BigInt(value), 0n);
  return sum <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(sum) : null;
}

export function median(values) {
  const sorted = values.filter(v => typeof v === 'number' && Number.isFinite(v)).sort((a,b) => a-b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : sorted[mid-1]/2 + sorted[mid]/2;
}

export function mean(values) {
  const present = values.filter(v => typeof v === 'number' && Number.isFinite(v));
  return present.length ? present.reduce((s,x) => s + x/present.length, 0) : null;
}

function optionalCount(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (value != null && !(validCount(value,min) && value <= max)) throw new RangeError('INVALID_INTEGER');
}

export function resolveCodexWindow(capacity, effectivePercent) {
  optionalCount(capacity,1);
  optionalCount(effectivePercent,1,100);
  return capacity == null || effectivePercent == null ? null : Number(BigInt(capacity) * BigInt(effectivePercent) / 100n) || null;
}

export function resolveCodexLimit(capacity, modelLimit, explicitLimit, scope) {
  for (const value of [capacity, modelLimit, explicitLimit]) optionalCount(value,1);
  if (!['total','body_after_prefix'].includes(scope)) return null;
  if (scope === 'body_after_prefix' && explicitLimit != null) return explicitLimit;
  if (capacity == null) return modelLimit ?? null;
  const ordinaryLimit = Number(BigInt(capacity) * 9n / 10n);
  return Math.min(modelLimit ?? ordinaryLimit, ordinaryLimit) || null;
}

export function effectiveBuffer(configPresent, promptActive, configuredTokens) {
  if (configPresent === false || promptActive === false) return 0;
  if (configPresent !== true || promptActive !== true) return null;
  optionalCount(configuredTokens,1);
  return configuredTokens ?? null;
}

export function windowFromEnv(raw) {
  if (typeof raw !== 'string') return null;
  const match = /^\s*(\d+(?:\.\d+)?)\s*([km]?)\s*$/i.exec(raw);
  if (!match) return null;
  const factor = {k:1000,m:1000000,'':1}[match[2].toLowerCase()];
  const n = Number(match[1]) * factor;
  return validCount(n,1) ? Math.min(1000000,Math.max(100000,n)) : null;
}

export const estimateTokens = bytes => validCount(bytes) ? bytes / 4 : null;
export const thousands = value => Number.isFinite(value) ? Math.round(value).toLocaleString('en-US') : 'unavailable';
export const percent = value => Number.isFinite(value) ? Math.round(value * 100) + '%' : 'unavailable';

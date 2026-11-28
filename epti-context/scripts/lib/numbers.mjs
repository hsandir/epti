// Shared arithmetic of epti-context. No dependencies. Numbers only.

// Input-equivalent units: one uncached input token is 1 unit. The weights are the ones the
// owner's measurements used (Claude Code pricing ratios): cache read 0.05, cache write with a
// one-hour lifetime 2, cache write with a five-minute lifetime 1.25, output 5, input 1.
export const WEIGHTS = Object.freeze({ input: 1, cacheRead: 0.05, write1h: 2, write5m: 1.25, output: 5 });

// The warning conditions of the hook. A line is printed only when one of them holds.
export const HEADROOM_WARN_BELOW = 0.5;
export const GROWTH_WARN_ABOVE = 0.15;

// The window used when CLAUDE_CODE_AUTO_COMPACT_WINDOW is not set on Claude Code: 200,000 tokens,
// the standard context window. Models that run with a 1M window by default compact near 967K;
// set the variable for them, or the headroom line can appear early.
export const CLAUDE_DEFAULT_WINDOW = 200000;

export function num(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
}

export function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

export function mean(values) {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

// Units of one Claude request from its usage numbers. Every cache write that is not a one-hour
// write is counted as a five-minute write, as in the reference measurement.
export function claudeParts(usage) {
  const input = num(usage.input_tokens);
  const cacheRead = num(usage.cache_read_input_tokens);
  const written = num(usage.cache_creation_input_tokens);
  const write1h = Math.min(written, num(usage.cache_creation?.ephemeral_1h_input_tokens));
  const write5m = written - write1h;
  const output = num(usage.output_tokens);
  const context = input + cacheRead + written;
  const units = WEIGHTS.input * input + WEIGHTS.cacheRead * cacheRead + WEIGHTS.write1h * write1h + WEIGHTS.write5m * write5m + WEIGHTS.output * output;
  return { context, units, input, cacheRead, write1h, write5m, output };
}

// Reads CLAUDE_CODE_AUTO_COMPACT_WINDOW as Claude Code documents it: a token count, or a number
// with a k or M suffix; below 100,000 it counts as 100,000, above 1,000,000 as 1,000,000; any other
// text is ignored. Returns null when the value is unset or ignored.
export function windowFromEnv(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const match = /^\s*(\d+(?:\.\d+)?)\s*(k|m)?\s*$/i.exec(raw);
  if (!match) return null;
  const factor = match[2] === undefined ? 1 : match[2].toLowerCase() === 'k' ? 1000 : 1000000;
  const value = Math.round(Number(match[1]) * factor);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.min(1000000, Math.max(100000, value));
}

export function thousands(value) {
  return Math.round(value).toLocaleString('en-US');
}

export function percent(fraction) {
  return Math.round(fraction * 100) + '%';
}

export function estimateTokens(bytes) {
  return Math.round(bytes / 4);
}

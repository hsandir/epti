// Shared arithmetic of epti-context. No dependencies. Numbers only.

// Standard input-equivalent rates for the model IDs in Claude Platform pricing on 2026-11-28.
// Unknown models retain their token counts without a price estimate.
const CACHE_READ = new Map([
  ...['fable-5-2', 'mythos-5-2', 'fable-5-1', 'mythos-5-1'].map(id => [id, 0.025]),
  ...['opus-5-5', 'sonnet-5-5'].map(id => [id, 0.05]),
  ...['fable-5', 'mythos-5', 'opus-5', 'opus-4-8', 'opus-4-7', 'opus-4-6', 'opus-4-5',
    'opus-4-1', 'opus-4', 'sonnet-5', 'sonnet-4-6', 'sonnet-4-5', 'sonnet-4', 'haiku-4-5'].map(id => [id, 0.1]),
]);

// The warning conditions of the hook. A line is printed only when one of them holds.
export const HEADROOM_WARN_BELOW = 0.5;
export const GROWTH_WARN_ABOVE = 0.15;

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
export function claudeParts(usage, model) {
  const input = num(usage.input_tokens);
  const cacheRead = num(usage.cache_read_input_tokens);
  const written = num(usage.cache_creation_input_tokens);
  const write1h = Math.min(written, num(usage.cache_creation?.ephemeral_1h_input_tokens));
  const write5m = written - write1h;
  const output = num(usage.output_tokens);
  const context = input + cacheRead + written;
  const rate = typeof model === 'string' && model.startsWith('claude-')
    ? CACHE_READ.get(model.slice(7).replace(/-\d{8}$/, '')) : undefined;
  const units = rate === undefined ? null : input + rate * cacheRead + 2 * write1h + 1.25 * write5m + 5 * output;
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

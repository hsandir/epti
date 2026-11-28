// Analysis of epti-context: compaction history, the hook warning, the threshold comparison across
// sessions, and the base breakdown. No dependencies. Input is the numbers-only session model of
// readers.mjs.

import { CLAUDE_DEFAULT_WINDOW, GROWTH_WARN_ABOVE, HEADROOM_WARN_BELOW, estimateTokens, median, windowFromEnv } from './numbers.mjs';

// The window and where it came from. Claude Code: CLAUDE_CODE_AUTO_COMPACT_WINDOW when set and
// usable, else the default of numbers.mjs. Codex: the model_context_window the rollout records;
// the Claude variable does not apply there. An explicit value (report option --window) wins.
export function resolveWindow(session, env, explicit = null) {
  if (typeof explicit === 'number' && explicit > 0) return { window: explicit, source: 'option --window' };
  if (session.format === 'codex') {
    return session.window ? { window: session.window, source: 'model_context_window in the rollout' } : { window: null, source: 'not recorded in the rollout' };
  }
  const fromEnv = windowFromEnv(env.CLAUDE_CODE_AUTO_COMPACT_WINDOW);
  if (fromEnv !== null) return { window: fromEnv, source: 'CLAUDE_CODE_AUTO_COMPACT_WINDOW' };
  return { window: CLAUDE_DEFAULT_WINDOW, source: 'Claude Code default assumed by this plugin (200,000)' };
}

// Boundaries with a measured base (the context of the first request after the boundary). The
// newest boundary has no base while the hook runs, because its first request has not been sent.
export function measured(session) {
  return session.boundaries.filter((boundary) => boundary.base !== null && boundary.base > 0);
}

// The hook decision. Returns the one line to print, or null.
export function warning(session, windowInfo, command) {
  const bases = measured(session);
  if (bases.length === 0) return null;
  const latest = bases[bases.length - 1];
  const first = bases[0];
  const window = windowInfo.window;
  // A recorded pre-compaction context above the window shows the window is not the real one.
  const plausible = window !== null && session.boundaries.every((boundary) => boundary.pre <= window);
  const headroom = plausible ? (window - latest.base) / window : null;
  const growth = bases.length >= 2 && first.base > 0 ? (latest.base - first.base) / first.base : null;
  const reasons = [];
  if (headroom !== null && headroom < HEADROOM_WARN_BELOW) {
    reasons.push('headroom ' + Math.round(headroom * 100) + '% of a ' + window.toLocaleString('en-US') + ' window');
  }
  if (growth !== null && growth > GROWTH_WARN_ABOVE) {
    reasons.push('base grew ' + Math.round(growth * 100) + '% since the first compaction (' + first.base.toLocaleString('en-US') + ')');
  }
  if (reasons.length === 0) return null;
  const index = session.boundaries.indexOf(latest) + 1;
  return 'epti-context: post-compaction base ' + latest.base.toLocaleString('en-US') + ' tokens after compaction ' + index + ' of ' + session.boundaries.length + '; ' + reasons.join('; ') + '. Details: ' + command + '. Nothing was changed.';
}

// Compaction history rows for the report.
export function history(session, windowInfo) {
  const bases = measured(session);
  const first = bases[0];
  return session.boundaries.map((boundary, index) => ({
    number: index + 1,
    ts: boundary.ts,
    trigger: boundary.trigger,
    pre: boundary.pre,
    post: boundary.post,
    base: boundary.base,
    headroom: boundary.base !== null && windowInfo.window ? (windowInfo.window - boundary.base) / windowInfo.window : null,
    growth: boundary.base !== null && first && first.base > 0 ? (boundary.base - first.base) / first.base : null,
  }));
}

// Automatic compactions of one window fire within about 10K tokens of each other (measured on the
// owner's sessions: 163K to 181K at one window), so the trigger point is rounded to 25K.
const BUCKET = 25000;

function bucketLabel(pre) {
  return 'auto-compact at ~' + (Math.round(pre / BUCKET) * BUCKET) / 1000 + 'K';
}

// Periods given by the user: [{ label, from }], sorted by start. A request belongs to the last
// period that started at or before it.
export function parsePeriods(text) {
  if (!text) return null;
  const periods = text.split(',').map((part) => {
    const at = part.indexOf('=');
    if (at <= 0) throw new Error('a period is label=ISO-time, got ' + part);
    const from = Date.parse(part.slice(at + 1));
    if (!Number.isFinite(from)) throw new Error('not a time: ' + part.slice(at + 1));
    return { label: part.slice(0, at), from };
  });
  return periods.sort((a, b) => a.from - b.from);
}

function periodOf(periods, ts) {
  const time = Date.parse(ts);
  if (!Number.isFinite(time)) return null;
  let found = null;
  for (const period of periods) if (period.from <= time) found = period.label;
  return found;
}

// Classes for one session without user periods: each segment between boundaries takes the
// trigger point of the automatic compaction that closes it; a segment closed by a manual
// compaction, and the open tail, take the class of the nearest automatic compaction in the same
// session. Returns { requestClass[], boundaryClass[] }.
function classesBySegment(session) {
  const autoIndex = session.boundaries.map((boundary, index) => (boundary.trigger !== 'manual' && boundary.pre > 0 ? index : -1)).filter((index) => index >= 0);
  const nearestAuto = (index) => {
    if (autoIndex.length === 0) return 'no automatic compaction';
    let best = autoIndex[0];
    for (const candidate of autoIndex) if (Math.abs(candidate - index) < Math.abs(best - index)) best = candidate;
    return bucketLabel(session.boundaries[best].pre);
  };
  const boundaryClass = session.boundaries.map((boundary, index) => (autoIndex.includes(index) ? bucketLabel(boundary.pre) : nearestAuto(index)));
  const times = session.boundaries.map((boundary) => Date.parse(boundary.ts));
  const requestClass = session.requests.map((request) => {
    const time = Date.parse(request.ts);
    const closing = times.findIndex((boundaryTime) => boundaryTime >= time);
    return closing === -1 ? nearestAuto(session.boundaries.length - 1) : boundaryClass[closing];
  });
  return { requestClass, boundaryClass };
}

const BURST = 3;

function blank() {
  return { sessions: new Set(), requests: 0, compactions: 0, units: 0, unitsKnown: true, context: 0, pre: [], bases: [], parts: { input: 0, cacheRead: 0, write: 0, output: 0 }, burst: 0 };
}

// Threshold comparison across the sessions of one project. Units are null on a host without
// weights (Codex): cost per request is then reported as inconclusive.
export function compare(sessions, periods) {
  const classes = new Map();
  const get = (label) => {
    if (!classes.has(label)) classes.set(label, blank());
    return classes.get(label);
  };
  for (const session of sessions) {
    const segment = periods ? null : classesBySegment(session);
    const requestClass = (index) => (periods ? periodOf(periods, session.requests[index].ts) : segment.requestClass[index]);
    const boundaryClass = (index) => (periods ? periodOf(periods, session.boundaries[index].ts) : segment.boundaryClass[index]);
    session.boundaries.forEach((boundary, index) => {
      const label = boundaryClass(index);
      if (label === null) return;
      const entry = get(label);
      entry.compactions += 1;
      entry.sessions.add(session.file);
      if (boundary.pre > 0) entry.pre.push(boundary.pre);
      if (boundary.base !== null) entry.bases.push(boundary.base);
    });
    const times = session.boundaries.map((boundary) => Date.parse(boundary.ts));
    let burstLeft = 0;
    let nextBoundary = 0;
    session.requests.forEach((request, index) => {
      const time = Date.parse(request.ts);
      while (nextBoundary < times.length && times[nextBoundary] <= time) {
        nextBoundary += 1;
        burstLeft = BURST;
      }
      const label = requestClass(index);
      if (label === null) return;
      const entry = get(label);
      entry.sessions.add(session.file);
      entry.requests += 1;
      entry.context += request.context;
      entry.parts.input += request.input;
      entry.parts.cacheRead += request.cacheRead;
      entry.parts.write += request.write1h + request.write5m;
      entry.parts.output += request.output;
      if (request.units === null) entry.unitsKnown = false;
      else entry.units += request.units;
      if (burstLeft > 0) {
        if (request.units !== null) entry.burst += request.units;
        burstLeft -= 1;
      }
    });
  }
  const rows = [...classes.entries()].map(([label, entry]) => ({
    label,
    sessions: entry.sessions.size,
    requests: entry.requests,
    compactions: entry.compactions,
    requestsPerCompaction: entry.compactions > 0 ? entry.requests / entry.compactions : null,
    contextMean: entry.requests > 0 ? entry.context / entry.requests : null,
    preMedian: median(entry.pre),
    baseMedian: median(entry.bases),
    unitsPerRequest: entry.unitsKnown && entry.requests > 0 ? entry.units / entry.requests : null,
    burstPerCompaction: entry.unitsKnown && entry.compactions > 0 ? entry.burst / entry.compactions : null,
    parts: entry.parts,
  }));
  rows.sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }));
  const priced = rows.filter((row) => row.unitsPerRequest !== null && row.requests > 0);
  const cheapest = priced.length > 0 ? priced.reduce((best, row) => (row.unitsPerRequest < best.unitsPerRequest ? row : best)) : null;
  return { rows, cheapest };
}

// The sample is small when the cheapest class rests on fewer than 10 compactions or fewer than
// 3 sessions; the report then calls the choice inconclusive.
export function sampleIsSmall(row) {
  return row.compactions < 10 || row.sessions < 3;
}

// Base breakdown after the last boundary: rows by type, and the largest named items.
export function breakdown(session) {
  if (!Array.isArray(session.baseItems)) return null;
  const byType = new Map();
  for (const item of session.baseItems) {
    const entry = byType.get(item.type) ?? { type: item.type, count: 0, bytes: 0 };
    entry.count += 1;
    entry.bytes += item.bytes;
    byType.set(item.type, entry);
  }
  const types = [...byType.values()].map((entry) => ({ ...entry, tokens: estimateTokens(entry.bytes) })).sort((a, b) => b.bytes - a.bytes);
  const items = session.baseItems.filter((item) => item.name).map((item) => ({ ...item, tokens: estimateTokens(item.bytes) })).sort((a, b) => b.bytes - a.bytes);
  const attributed = types.reduce((sum, entry) => sum + entry.tokens, 0);
  const bases = measured(session);
  const lastBoundary = session.boundaries[session.boundaries.length - 1];
  const base = lastBoundary && lastBoundary.base !== null ? lastBoundary.base : null;
  return { types, items, attributed, base, measuredCount: bases.length };
}

const ADVICE = {
  skill_listing: (item) => 'plugins or skills not used in this project (skill listing' + (item.name ? ', ' + item.name : '') + ')',
  deferred_tools_delta: () => 'MCP servers or tools not needed in this project (tool listing)',
  mcp_instructions_delta: () => 'MCP servers not needed in this project (server instructions)',
  agent_listing_delta: () => 'agent definitions not used in this project (agent listing)',
  instructions: (item) => 'or shorten the instruction file ' + item.name,
  invoked_skills: (item) => 'the skill ' + item.name + ' when it is not needed again; a started skill is attached again after each compaction',
  file: (item) => 'the reread of ' + item.name + ' after compaction, if it is not needed',
  compact_summary: () => 'nothing here: this is the compaction summary itself',
};

// Recommendations "turn off X ~ N tokens" from the breakdown. Items under the floor are left out.
export function recommendations(parts, floor = 1000) {
  if (!parts) return [];
  const list = [];
  const named = new Set(['instructions', 'invoked_skills', 'file']);
  for (const item of parts.items) {
    if (!named.has(item.type) || item.tokens < floor) continue;
    list.push({ text: ADVICE[item.type](item), tokens: item.tokens });
  }
  for (const entry of parts.types) {
    if (named.has(entry.type) || entry.tokens < floor || entry.type === 'compact_summary') continue;
    const advice = ADVICE[entry.type];
    const sample = parts.items.find((item) => item.type === entry.type) ?? { name: null };
    const text = advice ? advice(sample) : (entry.type.startsWith('hook_') ? 'hooks that add context after compaction (' + entry.type + ')' : 'the source of attachment type ' + entry.type);
    list.push({ text, tokens: entry.tokens });
  }
  return list.sort((a, b) => b.tokens - a.tokens);
}

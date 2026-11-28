// Transcript readers of epti-context. No dependencies.
//
// Both readers stream a session file line by line and keep numbers only: entry types, time
// stamps, request ids, token counts, and the byte size of an attachment. A line is parsed only
// when a cheap text test says it can carry one of those numbers. No message text is kept,
// returned, or printed.
//
// Claude Code transcript (<config dir>/projects/<project>/<session>.jsonl):
//   compaction boundary   {"type":"system","subtype":"compact_boundary","compactMetadata":{trigger, preTokens, postTokens}}
//   request               {"type":"assistant","message":{"id", "model", "usage":{...}}}, one id may span several lines
//   attachment            {"type":"attachment","attachment":{"type", ...}}
// Codex rollout (<codex home>/sessions/<year>/<month>/<day>/rollout-*.jsonl):
//   session               {"type":"session_meta","payload":{"id", "cwd", "source"}}
//   compaction boundary   {"type":"compacted","payload":{"latest_token_usage_record":{"usage":{"input_tokens"}}}}
//   request               {"type":"token_usage_record","payload":{"thread_id", "response_id", "usage":{...}}}
//   window                {"type":"event_msg","payload":{"type":"token_count","info":{"model_context_window"}}}

import fs from 'node:fs';
import readline from 'node:readline';
import { claudeParts, num } from './numbers.mjs';

export class TimeBudgetExceeded extends Error {}

function parse(line) {
  try {
    const value = JSON.parse(line);
    return value !== null && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

async function firstLine(file) {
  const stream = fs.createReadStream(file, { encoding: 'utf8' });
  const lines = readline.createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of lines) if (line.trim()) return line;
    return '';
  } finally {
    lines.close();
    stream.destroy();
  }
}

// 'codex' when the file starts with a rollout entry, else 'claude'.
export async function detectFormat(file) {
  const head = parse(await firstLine(file));
  return head?.payload && typeof head.timestamp === 'string' && typeof head.type === 'string' ? 'codex' : 'claude';
}

function sizeOf(value) {
  return Buffer.byteLength(typeof value === 'string' ? value : JSON.stringify(value ?? null), 'utf8');
}

// Splits one attachment into rows of type, name, and byte size. Names are file paths, skill
// names, and hook names; text content is measured, never kept.
function attachmentRows(attachment) {
  const type = typeof attachment.type === 'string' ? attachment.type : 'unknown';
  if (type === 'instructions' && Array.isArray(attachment.files)) {
    return attachment.files.map((file) => ({ type, name: String(file?.path ?? ''), bytes: sizeOf(file?.content ?? '') }));
  }
  if (type === 'invoked_skills' && Array.isArray(attachment.skills)) {
    return attachment.skills.map((skill) => ({ type, name: String(skill?.name ?? ''), bytes: sizeOf(skill?.content ?? '') }));
  }
  let name = null;
  if (type === 'file' || type === 'compact_file_reference') name = String(attachment.displayPath ?? attachment.filename ?? '');
  else if (type.startsWith('hook_')) name = String(attachment.hookName ?? '');
  else if (type === 'skill_listing' && typeof attachment.skillCount === 'number') name = attachment.skillCount + ' skills';
  return [{ type, name, bytes: sizeOf(attachment) }];
}

// light: keep only what the hook needs (boundaries and the first request after each one).
// deadline: a time in milliseconds after which reading stops with TimeBudgetExceeded.
export async function readClaude(file, { light = false, deadline = Infinity } = {}) {
  const session = { format: 'claude', file, window: null, boundaries: [], requests: [], baseItems: [] };
  const seen = new Set();
  let pending = null;
  let collecting = false;
  let count = 0;
  const lines = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of lines) {
    count += 1;
    if (count % 2000 === 0 && Date.now() > deadline) {
      lines.close();
      throw new TimeBudgetExceeded('time budget exceeded');
    }
    if (line.includes('"compact_boundary"')) {
      const entry = parse(line);
      if (!entry || entry.type !== 'system' || entry.subtype !== 'compact_boundary' || entry.isSidechain === true) continue;
      const meta = entry.compactMetadata ?? {};
      pending = { ts: String(entry.timestamp ?? ''), trigger: typeof meta.trigger === 'string' ? meta.trigger : 'unknown', pre: num(meta.preTokens), post: num(meta.postTokens), base: null };
      session.boundaries.push(pending);
      collecting = !light;
      if (collecting) session.baseItems = [];
      continue;
    }
    if (collecting && line.includes('"type":"attachment"')) {
      const entry = parse(line);
      if (entry && entry.type === 'attachment' && entry.isSidechain !== true && entry.attachment && typeof entry.attachment === 'object') {
        session.baseItems.push(...attachmentRows(entry.attachment));
      }
      continue;
    }
    if (collecting && line.includes('"isCompactSummary":true')) {
      const entry = parse(line);
      if (entry && entry.type === 'user' && entry.isCompactSummary === true) {
        session.baseItems.push({ type: 'compact_summary', name: null, bytes: sizeOf(entry.message?.content ?? '') });
      }
      continue;
    }
    if (!line.includes('"usage"') || !line.includes('"assistant"')) continue;
    if (light && pending === null) continue;
    const entry = parse(line);
    if (!entry || entry.type !== 'assistant' || entry.isSidechain === true) continue;
    const message = entry.message;
    if (!message || typeof message !== 'object' || !message.usage || typeof message.usage !== 'object') continue;
    if (String(message.model ?? '').includes('synthetic')) continue;
    const id = String(message.id ?? 'line-' + count);
    if (seen.has(id)) continue;
    seen.add(id);
    const parts = claudeParts(message.usage, message.model);
    if (pending !== null) {
      pending.base = parts.context;
      pending = null;
      collecting = false;
    }
    if (!light) session.requests.push({ ts: String(entry.timestamp ?? ''), model: message.model, ...parts });
  }
  return session;
}

const CODEX_TYPE = /^\{"timestamp":"[^"]*",(?:"ordinal":\d+,)?"type":"([a-z_]+)"/;

export async function readCodex(file, { light = false, deadline = Infinity } = {}) {
  const session = { format: 'codex', file, window: null, boundaries: [], requests: [], baseItems: null, rootId: null, cwd: null, subagent: false };
  const seen = new Set();
  let pending = null;
  let count = 0;
  const lines = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of lines) {
    count += 1;
    if (count % 2000 === 0 && Date.now() > deadline) {
      lines.close();
      throw new TimeBudgetExceeded('time budget exceeded');
    }
    const type = CODEX_TYPE.exec(line.slice(0, 200))?.[1] ?? parse(line)?.type;
    if (type === 'session_meta') {
      if (session.rootId !== null) continue;
      const entry = parse(line);
      const payload = entry?.payload;
      if (!payload || typeof payload !== 'object') continue;
      session.rootId = typeof payload.id === 'string' ? payload.id : null;
      session.cwd = typeof payload.cwd === 'string' ? payload.cwd : null;
      session.subagent = payload.source !== null && typeof payload.source === 'object' && 'subagent' in payload.source;
    } else if (type === 'compacted') {
      const entry = parse(line);
      const record = entry?.payload?.latest_token_usage_record;
      pending = { ts: String(entry?.timestamp ?? ''), trigger: 'unknown', pre: num(record?.usage?.input_tokens), post: 0, base: null };
      session.boundaries.push(pending);
    } else if (type === 'token_usage_record') {
      if (light && pending === null) continue;
      const entry = parse(line);
      const payload = entry?.payload;
      if (!payload || typeof payload !== 'object' || !payload.usage || typeof payload.usage !== 'object') continue;
      if (session.rootId !== null && payload.thread_id !== session.rootId) continue;
      const id = String(payload.response_id ?? 'line-' + count);
      if (seen.has(id)) continue;
      seen.add(id);
      const usage = payload.usage;
      const context = num(usage.input_tokens);
      const cacheRead = Math.min(context, num(usage.cached_input_tokens));
      const request = { ts: String(entry.timestamp ?? ''), context, units: null, input: context - cacheRead, cacheRead, write1h: 0, write5m: num(usage.cache_write_input_tokens), output: num(usage.output_tokens) };
      if (pending !== null) {
        pending.base = context;
        pending = null;
      }
      if (!light) session.requests.push(request);
    } else if (type === 'event_msg' && line.includes('"model_context_window"')) {
      if (light && session.window !== null) continue;
      const entry = parse(line);
      const value = entry?.payload?.info?.model_context_window;
      if (typeof value === 'number' && value > 0) session.window = value;
    }
  }
  return session;
}

// The session entry of a rollout, from its first line only: id, working directory, and whether
// it is a subagent rollout. Null when the first line is not a session entry.
export async function readCodexMeta(file) {
  const entry = parse(await firstLine(file));
  const payload = entry?.type === 'session_meta' ? entry.payload : null;
  if (!payload || typeof payload !== 'object') return null;
  return {
    id: typeof payload.id === 'string' ? payload.id : null,
    cwd: typeof payload.cwd === 'string' ? payload.cwd : null,
    subagent: payload.source !== null && typeof payload.source === 'object' && 'subagent' in payload.source,
  };
}

export async function readSession(file, options) {
  return (await detectFormat(file)) === 'codex' ? readCodex(file, options) : readClaude(file, options);
}

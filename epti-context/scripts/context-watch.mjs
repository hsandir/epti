#!/usr/bin/env node
// epti-context: passive context watch. No dependencies. Reads numbers only, writes nothing,
// sends nothing anywhere, and changes no setting.
//
// Hook mode (no arguments; both hosts run it on SessionStart with source "compact"):
//   reads the hook input on stdin, takes transcript_path, and prints one line only when the
//   post-compaction base leaves less than 50 percent headroom of the window, or grew more than
//   15 percent since the first compaction of the session. Otherwise, and on any error, a missing
//   or garbled transcript, or a run over its time budget, it prints nothing. Exit status is
//   always 0; it never blocks.
//
// Report mode (the context skill):
//   node context-watch.mjs report [--session <id> | --transcript <file> | --host codex]
//                                 [--since <ISO time>] [--periods <label>=<ISO time>,...]
//                                 [--window <tokens>] [--floor <tokens>]
//   prints the compaction history of the session, the threshold comparison across the sessions
//   of the same project, the base breakdown after the last boundary, and recommendations.
//   It applies none of them.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readSession, readClaude, readCodex, readCodexMeta, detectFormat } from './lib/readers.mjs';
import { breakdown, compare, history, parsePeriods, recommendations, resolveWindow, sampleIsSmall, warning } from './lib/analysis.mjs';
import { percent, thousands } from './lib/numbers.mjs';

const HOOK_TIME_BUDGET_MS = 20000;
const DAY_MS = 86400000;
const DEFAULT_SINCE_DAYS = 14;

function commandFor(format) {
  return format === 'codex' ? '$epti-context:context' : '/epti-context:context';
}

async function readStdin() {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

async function hook() {
  try {
    const input = JSON.parse(await readStdin());
    if (!input || typeof input !== 'object') return;
    if (typeof input.source === 'string' && input.source !== 'compact') return;
    const file = input.transcript_path;
    if (typeof file !== 'string' || file === '' || !fs.existsSync(file) || !fs.statSync(file).isFile()) return;
    const session = await readSession(file, { light: true, deadline: Date.now() + HOOK_TIME_BUDGET_MS });
    const line = warning(session, resolveWindow(session, process.env), commandFor(session.format));
    if (line !== null) process.stdout.write(line + '\n');
  } catch {
    // Passive by design: any failure prints nothing.
  }
}

function option(args, name) {
  const index = args.indexOf(name);
  return index !== -1 && index + 1 < args.length ? args[index + 1] : null;
}

function listJsonl(directory, recursive) {
  if (!fs.existsSync(directory)) return [];
  const found = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory() && recursive) found.push(...listJsonl(full, true));
    else if (entry.isFile() && entry.name.endsWith('.jsonl')) found.push(full);
  }
  return found;
}

function claudeConfigDir() {
  return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
}

function codexSessionsDir() {
  return path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'sessions');
}

function findClaudeSession(id) {
  const projects = path.join(claudeConfigDir(), 'projects');
  if (!fs.existsSync(projects)) return null;
  for (const entry of fs.readdirSync(projects, { withFileTypes: true })) {
    const candidate = path.join(projects, entry.name, id + '.jsonl');
    if (entry.isDirectory() && fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function sameDirectory(a, b) {
  if (!a || !b) return false;
  const left = path.resolve(a);
  const right = path.resolve(b);
  return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
}

// Root rollouts of the current working directory, newest first.
async function codexRollouts(cwd, sinceMs) {
  const rows = [];
  for (const file of listJsonl(codexSessionsDir(), true)) {
    const stat = fs.statSync(file);
    if (stat.mtimeMs < sinceMs) continue;
    const meta = await readCodexMeta(file);
    if (meta && !meta.subagent && sameDirectory(meta.cwd, cwd)) rows.push({ file, mtime: stat.mtimeMs, id: meta.id });
  }
  return rows.sort((a, b) => b.mtime - a.mtime);
}

function table(headers, rows) {
  const widths = headers.map((header, index) => Math.max(header.length, ...rows.map((row) => String(row[index]).length)));
  const line = (cells) => '| ' + cells.map((cell, index) => String(cell).padEnd(widths[index])).join(' | ') + ' |';
  return [line(headers), '| ' + widths.map((width) => '-'.repeat(width)).join(' | ') + ' |', ...rows.map(line)].join('\n');
}

const dash = (value, format = thousands) => (value === null || value === undefined ? '-' : format(value));

async function report(args) {
  const sinceText = option(args, '--since');
  const sinceMs = sinceText ? Date.parse(sinceText) : Date.now() - DEFAULT_SINCE_DAYS * DAY_MS;
  if (!Number.isFinite(sinceMs)) throw new Error('not a time: ' + sinceText);
  const periods = parsePeriods(option(args, '--periods'));
  const windowOption = option(args, '--window') ? Number(option(args, '--window')) : null;
  const floor = option(args, '--floor') ? Number(option(args, '--floor')) : 1000;

  let file = option(args, '--transcript');
  const sessionId = option(args, '--session');
  let codexPeers = null;
  if (!file && sessionId && !sessionId.includes('CLAUDE_SESSION_ID')) file = findClaudeSession(sessionId);
  if (!file && option(args, '--host') === 'codex') {
    codexPeers = await codexRollouts(process.cwd(), sinceMs);
    const thread = process.env.CODEX_THREAD_ID;
    const own = thread ? codexPeers.find((row) => row.id === thread || path.basename(row.file).includes(thread)) : null;
    file = (own ?? codexPeers[0])?.file ?? null;
  }
  if (!file || !fs.existsSync(file)) throw new Error('session transcript not found; pass --transcript <file>');

  const format = await detectFormat(file);
  const session = format === 'codex' ? await readCodex(file) : await readClaude(file);
  const windowInfo = resolveWindow(session, process.env, windowOption);
  const out = [];
  out.push('EPTI context report | host: ' + (format === 'codex' ? 'Codex' : 'Claude Code') + ' | window: ' + dash(windowInfo.window) + ' (' + windowInfo.source + ')');
  out.push('Numbers only: no message text was read into this report, nothing was sent anywhere, and no setting was changed.');

  out.push('', '1. Compaction history of this session');
  const rows = history(session, windowInfo);
  if (rows.length === 0) out.push('No compaction in this session.');
  else {
    out.push(table(['#', 'time', 'trigger', 'pre', 'post', 'base', 'headroom', 'growth'], rows.map((row) => [row.number, row.ts, row.trigger, dash(row.pre), row.post ? thousands(row.post) : '-', dash(row.base), dash(row.headroom, percent), dash(row.growth, percent)])));
    out.push('base = context of the first request after the boundary; "-" = not sent yet. post = the compaction summary size the host records, not the base.');
  }

  out.push('', '2. Threshold comparison across sessions of this project');
  let peers;
  if (format === 'codex') {
    peers = codexPeers ?? (await codexRollouts(session.cwd ?? process.cwd(), sinceMs));
    peers = peers.map((row) => row.file);
  } else {
    peers = listJsonl(path.dirname(file), false).filter((peer) => fs.statSync(peer).mtimeMs >= sinceMs);
  }
  if (!peers.some((peer) => sameDirectory(peer, file))) peers.push(file);
  const sessions = [];
  for (const peer of peers) sessions.push(sameDirectory(peer, file) ? session : format === 'codex' ? await readCodex(peer) : await readClaude(peer));
  const comparison = compare(sessions, periods);
  out.push('Sessions read: ' + sessions.length + ', since ' + new Date(sinceMs).toISOString() + '. Classes: ' + (periods ? 'the periods given with --periods' : 'the trigger point of the automatic compactions (pass --periods to label by configured window)') + '.');
  if (comparison.rows.length === 0) out.push('No request in range.');
  else {
    out.push(table(['class', 'sessions', 'requests', 'compactions', 'req/compaction', 'context mean', 'pre median', 'base median', 'units/request', 'burst units/compaction'], comparison.rows.map((row) => [row.label, row.sessions, row.requests, row.compactions, dash(row.requestsPerCompaction, (v) => v.toFixed(1)), dash(row.contextMean), dash(row.preMedian), dash(row.baseMedian), dash(row.unitsPerRequest), dash(row.burstPerCompaction)])));
    if (format !== 'codex') out.push('Units are input-equivalent tokens: input 1, cache read 0.05, cache write 1h 2, cache write 5m 1.25, output 5. Burst = the first 3 requests after a compaction.');
    if (format === 'codex') out.push('Cost per request: inconclusive on this host; no input-equivalent weights are defined for Codex, so none are invented.');
    else if (comparison.cheapest) {
      const best = comparison.cheapest;
      out.push('Cheapest measured class: ' + best.label + ' at ' + thousands(best.unitsPerRequest) + ' units per request (' + best.compactions + ' compactions in ' + best.sessions + ' sessions).' + (sampleIsSmall(best) ? ' Sample is small (under 10 compactions or under 3 sessions): inconclusive.' : ''));
    }
  }

  out.push('', '3. Base after the last boundary');
  const parts = breakdown(session);
  if (parts === null) out.push('inconclusive on this host: the rollout records no attachment sizes, and the script reads no message text.');
  else if (session.boundaries.length === 0) out.push('No boundary in this session.');
  else {
    out.push('Measured base: ' + dash(parts.base) + ' tokens. Attachments: ~' + thousands(parts.attributed) + ' tokens (size in bytes / 4, an estimate); the rest is the system prompt, tool definitions, and kept messages.');
    out.push(table(['attachment type', 'count', 'bytes', '~tokens'], parts.types.map((entry) => [entry.type, entry.count, thousands(entry.bytes), thousands(entry.tokens)])));
    if (parts.items.length > 0) out.push('Largest named items:', table(['type', 'name', '~tokens'], parts.items.slice(0, 10).map((item) => [item.type, item.name, thousands(item.tokens)])));
  }

  out.push('', '4. Recommendations (none applied)');
  const advice = recommendations(parts, floor);
  if (advice.length === 0) out.push('None over ' + thousands(floor) + ' tokens.');
  for (const item of advice) out.push('- turn off ' + item.text + ' ~ ' + thousands(item.tokens) + ' tokens');
  if (comparison.cheapest && format !== 'codex') out.push('- auto-compact window: the cheapest measured class is ' + comparison.cheapest.label + (sampleIsSmall(comparison.cheapest) ? ' (small sample, inconclusive)' : ''));
  out.push('Nothing was changed. Apply any of these yourself.');
  process.stdout.write(out.join('\n') + '\n');
}

const args = process.argv.slice(2);
if (args[0] === 'report') {
  report(args.slice(1)).catch((error) => {
    console.error('epti-context report: ' + error.message);
    process.exit(1);
  });
} else {
  hook().finally(() => process.exit(0));
}

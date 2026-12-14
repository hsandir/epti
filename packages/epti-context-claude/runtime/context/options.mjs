import path from 'node:path';
import { parseArgs } from 'node:util';

export function failure(code) {
  return Object.assign(new Error(code), { code });
}

function invalid() { throw failure('INVALID_INPUT'); }

function integer(text, min) {
  if (text === undefined) return null;
  if (!/^\d+$/.test(text)) invalid();
  const value = Number(text);
  if (!Number.isSafeInteger(value) || value < min) invalid();
  return value;
}

function time(text) {
  if (text === undefined) return null;
  if (!/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d))?$/.test(text)) invalid();
  const day = Date.parse(text.slice(0,10)+'T00:00:00Z');
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0,10) !== text.slice(0,10)) invalid();
  const value = Date.parse(text);
  if (!Number.isFinite(value)) invalid();
  return value;
}

export function options(argv, env=process.env) {
  const strings = ['host','session','project','since','until','periods','window','floor','format','view','cursor','continuity','scope','scope-revision','task-revision','projection','footprint'];
  const definitions = Object.fromEntries(strings.map(key => [key, { type:'string' }]));
  definitions.transcript = { type:'string', multiple:true };
  definitions['project-history'] = { type:'boolean' };
  definitions.long = { type:'boolean' };
  definitions.compare = { type:'boolean' };
  let parsed;
  try { parsed = parseArgs({ args:argv, options:definitions, tokens:true }); }
  catch { invalid(); }
  const seen = new Set();
  for (const token of parsed.tokens) {
    if (token.kind !== 'option' || token.value === '' || token.name !== 'transcript' && seen.has(token.name)) invalid();
    seen.add(token.name);
  }
  const p = parsed.values;
  const files = (p.transcript ?? []).map(file => path.resolve(file));
  if (files.length > 32 || !p.compare && files.length > 1 || p.periods && !p.compare) invalid();
  if (new Set(files.map(file => process.platform === 'win32' ? file.toLowerCase() : file)).size !== files.length) throw failure('SESSION_AMBIGUOUS');
  if (p.compare && p.session || p.compare && p.continuity || p.project && p.compare && files.length) invalid();
  if (p.host && !['claude','codex'].includes(p.host) || p.format && !['text','json','markdown'].includes(p.format) ||
      p.view && !['model','full'].includes(p.view) || p.footprint && p.footprint !== 'epti') invalid();
  if (!p.continuity && [p.scope,p['scope-revision'],p['task-revision'],p.projection].some(Boolean)) invalid();
  const specialized=['compare','continuity','footprint','window','floor','since','until','periods','cursor'].some(key=>seen.has(key));
  if (p.format==='markdown' && specialized || p.long && (specialized || p.view || p.format && p.format!=='markdown')) invalid();
  const scope=env.EPTI_CONTEXT_HISTORY;
  if (scope!==undefined && !['active','session','project'].includes(scope)) invalid();
  if (scope==='active' && (files.length || p.session || p.project || p.compare || p['project-history'])) invalid();
  if ((scope==='session' && (p['project-history'] || p.compare && !files.length)) ||
      (p['project-history'] && (specialized || p.view || files.length || p.session || p.format && p.format!=='markdown'))) invalid();
  const retention=integer(env.EPTI_CONTEXT_REPORT_DAYS,0) ?? 7;
  if (retention>365) invalid();
  const projectHistory=Boolean(p['project-history'] || scope==='project');
  const since = time(p.since) ?? -Infinity, until = time(p.until) ?? Infinity;
  if (since > until || p.periods && p.periods.length > 2048) invalid();
  return { files, projectHistory, retention, long:p.long ?? false, host:p.host, session:p.session, project:p.project && path.resolve(p.project), compare:p.compare ?? false,
    since,until,periods:p.periods,scenarioWindow:integer(p.window,1),floor:integer(p.floor,0) ?? 0,
    format:p.format ?? (specialized || p.view ? 'text' : 'markdown'), view:p.view, cursor:p.cursor, footprint:p.footprint, continuity:p.continuity,
    scope:p.scope,scopeRevision:integer(p['scope-revision'],1),taskRevision:integer(p['task-revision'],1),projection:p.projection };
}

export async function selectSources(p, host = {}) {
  if (p.session && host.sessionId && host.sessionId !== p.session) throw failure('SOURCE_SCOPE_MISMATCH');
  if (p.files.length) return p.files;
  const files = p.compare && p.project
    ? await host.selectProject?.(p.project)
    : await host.selectSession?.(p.session ?? host.sessionId);
  if (!Array.isArray(files) || !files.length) throw failure('SESSION_UNAVAILABLE');
  if (!p.compare && files.length !== 1) throw failure('SESSION_AMBIGUOUS');
  if (files.length > 32 || !files.every(file => typeof file === 'string' && path.isAbsolute(file))) invalid();
  return files;
}

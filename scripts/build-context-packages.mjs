#!/usr/bin/env node
// Build the independent Context artifacts and the compatibility runtime from one source.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const checking = process.argv.slice(2).join(' ') === '--check';
if (process.argv.length > (checking ? 3 : 2)) throw new Error('Use --check or no arguments');
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const json = value => Buffer.from(JSON.stringify(value,null,2) + '\n');
const lf = data => Buffer.from(data.toString('utf8').replace(/\r\n/g,'\n'));
const read = name => {
  const data = fs.readFileSync(path.join(root,name));
  return name.endsWith('.png') ? data : lf(data);
};
const stageName = 'context-generation.json';

function walk(dir, prefix='') {
  const result = new Map();
  if (!fs.lstatSync(dir).isDirectory()) throw new Error('Expected a plain directory');
  for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
    const file = path.join(dir,entry.name), name = prefix + entry.name;
    if (entry.isDirectory()) for (const [key,value] of walk(file,name+'/')) result.set(key,value);
    else if (entry.isFile()) result.set(name,fs.readFileSync(file));
    else throw new Error('Expected a regular package file');
  }
  return result;
}

const shared = new Map([['context-watch.mjs',read('src/context-watch.mjs')],['core/bridge.mjs',read('src/core/bridge.mjs')]]);
for (const [file,bytes] of walk(path.join(root,'src/context'))) {
  if (!file.endsWith('.mjs') && file !== 'data/tariffs.v1.json') throw new Error('Unexpected Context source: '+file);
  shared.set('context/'+file,lf(bytes));
}

function footprint(skill,host) {
  const measured = JSON.parse(read('packaging/context-tokens.v1.json'));
  const budget = JSON.parse(read('packaging/context-budgets.v1.json'));
  const front = /^---\r?\n(?:[^\r\n]+\r?\n)+?---\r?\n(?:\r?\n)*/.exec(skill)?.[0];
  if (!front) throw new Error('Invalid Context skill frontmatter');
  const description = front.match(/^description: ([^\r\n]+)$/m)[1];
  const entries = [['description',description],['body',skill.slice(front.length)]].map(([part,value]) => {
    const record = measured.hosts[host][part];
    const bytes = Buffer.byteLength(value), sourceRef = hash(value);
    if (record.bytes !== bytes || record.sha256 !== sourceRef ||
        part === 'body' && record.refTok > budget.context_body.hard) throw new Error('Refresh the Context token inventory for '+host);
    return {component:'context.skill.'+part,sourceRef,bytes,version:'tiktoken-'+measured.tokenizer.version,counts:record.counts};
  });
  return json({version:'1',tokenizer:measured.tokenizer,entries});
}

const plans = new Map();
for (const host of ['claude','codex']) {
  const profile = JSON.parse(read('packaging/profiles/context-'+host+'.json'));
  if (profile.output !== 'packages/epti-context-'+host || profile.discovery !== '.'+host+'-plugin/plugin.json') throw new Error('Invalid Context package profile');
  let skill = read(profile.skillSource).toString('utf8');
  if (host === 'codex') skill = skill.replaceAll('../../../runtime/', '../../runtime/');
  const manifest = JSON.parse(read('epti-context/'+profile.discovery));
  if (host === 'codex') manifest.skills='./skills/';
  const runtime = new Map(shared);
  runtime.set('footprint.v1.json',footprint(skill,host));
  if (host === 'claude') plans.set('epti-context/runtime',runtime);
  const files = new Map([...runtime].map(([name,data]) => ['runtime/'+name,data]));
  files.set(profile.discovery,json(manifest));
  files.set(profile.hooks,read('epti-context/'+profile.hooks));
  files.set('skills/context/SKILL.md',Buffer.from(skill));
  files.set('scripts/context-watch.mjs',read('epti-context/scripts/context-watch.mjs'));
  for (const file of ['LICENSE','PRIVACY.md','README.md']) files.set(file,read(file === 'LICENSE' ? file : 'epti-context/'+file));
  if (host === 'claude') files.set('.claude-plugin/icon.png',read('epti-context/.claude-plugin/icon.png'));
  for (const file of ['context-report','context-event','footprint-report']) {
    files.set('schemas/'+file+'.schema.json',read('schemas/'+file+'.schema.json'));
  }
  plans.set(profile.output,files);
}

function same(a,b) {
  return a.size === b.size && [...a].every(([name,value]) => b.get(name)?.equals(value));
}

function plainPath(target) {
  const relative = path.relative(root,target);
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Output escapes root');
  let current = root;
  for (const piece of relative.split(path.sep)) {
    current = path.join(current,piece);
    const stat = fs.lstatSync(current,{throwIfNoEntry:false});
    if (stat && (!stat.isDirectory() || fs.realpathSync.native(current).toLowerCase() !== current.toLowerCase())) throw new Error('Unsafe output directory');
  }
}

function managed(dir,name) {
  plainPath(dir);
  const actual = walk(dir);
  const marker = actual.get(stageName);
  if (!marker) throw new Error('Existing directory is not a generated Context package: '+name);
  const saved = JSON.parse(marker);
  actual.delete(stageName);
  if (saved.output !== name || !Array.isArray(saved.files) || saved.files.length !== actual.size ||
      !saved.files.every(([file,digest]) => actual.has(file) && hash(actual.get(file)) === digest)) throw new Error('Existing package was modified: '+name);
}

function writeTree(dir,files) {
  for (const [name,data] of files) {
    const file = path.join(dir,name);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,data,{flag:'wx'});
  }
}

for (const [output,files] of plans) {
  files.set(stageName,json({version:1,output,files:[...files].map(([name,data]) => [name,hash(data)]).sort(([a],[b]) => a<b?-1:a>b?1:0)}));
  const dir = path.join(root,output), backup = dir+'.previous';
  plainPath(dir);
  plainPath(backup);
  if (checking) {
    if (fs.existsSync(backup) || !fs.existsSync(dir)) throw new Error('Incomplete Context output: '+output);
    const actual = walk(dir);
    const changed = [...new Set([...files.keys(),...actual.keys()])].filter(name => !files.has(name) || !actual.get(name)?.equals(files.get(name)));
    if (changed.length) throw new Error('Stale Context output: '+output+' '+changed.join(', '));
    continue;
  }
  if (fs.existsSync(backup)) {
    managed(backup,output);
    if (!fs.existsSync(dir)) fs.renameSync(backup,dir);
    else { managed(dir,output); fs.rmSync(backup,{recursive:true}); }
  }
  if (fs.existsSync(dir)) {
    if (same(files,walk(dir))) continue;
    managed(dir,output);
  }
  fs.mkdirSync(path.dirname(dir),{recursive:true});
  const stage = fs.mkdtempSync(dir+'.stage-');
  try {
    writeTree(stage,files);
    if (!same(files,walk(stage))) throw new Error('Incomplete staging tree');
    if (fs.existsSync(dir)) fs.renameSync(dir,backup);
    fs.renameSync(stage,dir);
    if (fs.existsSync(backup)) { managed(backup,output); fs.rmSync(backup,{recursive:true}); }
  } finally {
    if (fs.existsSync(stage)) { plainPath(stage); fs.rmSync(stage,{recursive:true}); }
  }
}
console.log((checking?'Verified':'Built')+' Context runtime and two host packages.');

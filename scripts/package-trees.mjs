import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const json = value => Buffer.from(JSON.stringify(value,null,2) + '\n');
export function walk(dir, prefix='') {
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

// Sync clients can briefly retain a directory handle after a Windows rename.
function renameDirectory(from, to) {
  for (let attempt = 0; ; attempt++) {
    try { fs.renameSync(from,to); return; }
    catch (error) {
      if (process.platform !== 'win32' || attempt >= 5 || !['EPERM','EBUSY','EACCES'].includes(error.code)) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,25 * (attempt + 1));
    }
  }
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

function managed(dir,name,stageName) {
  plainPath(dir);
  const actual = walk(dir);
  const marker = actual.get(stageName);
  if (!marker) throw new Error('Existing directory is not a generated Context package: '+name);
  const saved = JSON.parse(marker);
  actual.delete(stageName);
  if (saved.output !== name || !Array.isArray(saved.files) || saved.files.length !== actual.size ||
      new Set(saved.files.map(row => row[0])).size !== actual.size || !saved.files.every(([file,digest]) => actual.has(file) && hash(actual.get(file)) === digest)) throw new Error('Existing package was modified: '+name);
}

function writeTree(dir,files) {
  for (const [name,data] of files) {
    const file = path.join(dir,name);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,data,{flag:'wx'});
  }
}

export function publish(plans, checking, stageName) {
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
      managed(backup,output,stageName);
      if (!fs.existsSync(dir)) renameDirectory(backup,dir);
      else { managed(dir,output,stageName); fs.rmSync(backup,{recursive:true}); }
    }
    if (fs.existsSync(dir)) {
      if (same(files,walk(dir))) continue;
      managed(dir,output,stageName);
    }
    fs.mkdirSync(path.dirname(dir),{recursive:true});
    const stage = fs.mkdtempSync(dir+'.stage-');
    try {
      writeTree(stage,files);
      if (!same(files,walk(stage))) throw new Error('Incomplete staging tree');
      if (fs.existsSync(dir)) renameDirectory(dir,backup);
      try { renameDirectory(stage,dir); }
      catch (error) {
        if (fs.existsSync(backup) && !fs.existsSync(dir)) renameDirectory(backup,dir);
        throw error;
      }
      if (fs.existsSync(backup)) { managed(backup,output,stageName); fs.rmSync(backup,{recursive:true}); }
    } finally {
      if (fs.existsSync(stage)) { plainPath(stage); fs.rmSync(stage,{recursive:true}); }
    }
  }
}

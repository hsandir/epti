import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { digest, fields, readBounded, requireValue, strictJSON } from '../shared/strict-json.mjs';
import { validId, validateTask } from './local-contract.mjs';

export function stateBase() {
  if (process.platform === 'win32') return process.env.LOCALAPPDATA;
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support');
  return process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state');
}

function projectPath(binding) {
  const base = stateBase();
  requireValue(base && path.isAbsolute(base) && /^[a-f0-9]{64}$/.test(binding.anchor),'STATE_UNAVAILABLE');
  const dir = path.resolve(base,'EPTI','projects',binding.anchor);
  const relative = path.relative(binding.root, dir);
  requireValue(relative.startsWith('..' + path.sep) || path.isAbsolute(relative),'STATE_UNAVAILABLE');
  return dir;
}

function location(binding, id, create) {
  requireValue(id === null || validId(id), 'INVALID_INPUT');
  const project = projectPath(binding);
  const target = id === null ? project : path.join(project,'tasks',id);
  let dir = path.parse(target).root;
  for (const part of target.slice(dir.length).split(path.sep)) {
    dir = path.join(dir, part);
    if (create && !fs.existsSync(dir)) {
      try { fs.mkdirSync(dir, { mode: 0o700 }); } catch (error) { if (error.code !== 'EEXIST') throw error; }
    }
    const stat = fs.lstatSync(dir);
    requireValue(stat.isDirectory() && !stat.isSymbolicLink(), 'STATE_UNAVAILABLE');
    if (dir === target && typeof process.getuid === 'function') {
      requireValue(stat.uid === process.getuid() && (stat.mode & 0o077) === 0, 'STATE_UNAVAILABLE');
    }
  }
  return dir;
}

function readRecord(file) {
  const st = fs.lstatSync(file);
  requireValue(st.isFile() && !st.isSymbolicLink(), 'STATE_CORRUPT');
  try { return strictJSON(readBounded(file)); } catch { requireValue(false,'STATE_CORRUPT'); }
}

function instance(binding, create) {
  const dir = location(binding,null,create);
  const file = path.join(dir,'binding.json');
  if (create && !fs.existsSync(file)) {
    const tmp = path.join(dir,randomUUID() + '.tmp');
    writeFile(tmp,{bindingVersion:1,projectId:randomUUID(),anchor:binding.anchor});
    try { fs.linkSync(tmp,file); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    finally { fs.unlinkSync(tmp); }
  }
  const value = readRecord(file);
  fields(value,['bindingVersion','projectId','anchor']);
  requireValue(value.bindingVersion === 1 && value.anchor === binding.anchor && validId(value.projectId),'STATE_CORRUPT');
  return value;
}

export function readTask(binding, id, previous = false) {
  const identity = instance(binding,false);
  const dir = location(binding, id, false);
  const head = readRecord(path.join(dir, previous ? 'head.prev.json' : 'head.json'));
  fields(head, ['revision', 'digest']);
  requireValue(typeof head.digest === 'string' && /^[a-f0-9]{64}$/.test(head.digest), 'STATE_CORRUPT');
  const task = readRecord(path.join(dir, head.digest + '.json'));
  requireValue(digest(task) === head.digest && task.id === id && task.projectId === identity.projectId && task.revision === head.revision, 'STATE_CORRUPT');
  return validateTask(task, binding);
}

function writeFile(file, value) {
  const fd = fs.openSync(file, 'wx', 0o600);
  try { fs.writeFileSync(fd, JSON.stringify(value) + '\n'); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
}

// Refuse new writes at the project limit while preserving every active obligation.
function checkProjectBudget(project, reserve) {
  const limit = 20 * 1024 * 1024;
  let bytes = reserve;
  let entries = 0;
  const pending = [project];
  while (pending.length) {
    const dir = pending.pop();
    const iterator = fs.opendirSync(dir);
    try {
      let entry;
      while ((entry = iterator.readSync()) !== null) {
        requireValue(++entries <= 32768, 'STATE_LIMIT');
        const file = path.join(dir,entry.name);
        if (entry.isDirectory()) pending.push(file);
        else {
          requireValue(entry.isFile(), 'STATE_UNAVAILABLE');
          // A waiting writer can remove its temporary lock candidate during this scan.
          bytes += fs.lstatSync(file,{throwIfNoEntry:false})?.size ?? 0;
          requireValue(bytes <= limit, 'STATE_LIMIT');
        }
      }
    } finally { iterator.closeSync(); }
  }
}

// Old and new writers share write.lock. Serialize only recovery so two retries cannot remove a new writer's lock.
function acquireLock(project) {
  const lock=path.join(project,'write.lock');
  const candidate=path.join(project,randomUUID()+'.tmp');
  writeFile(candidate,{pid:process.pid,nonce:randomUUID()});
  const claim=()=>fs.linkSync(candidate,lock);
  try {
    try { claim(); return lock; }
    catch (error) { if (error.code!=='EEXIST') throw error; }

    const guardPath=path.join(project,'recovery.sqlite');
    const stat=fs.lstatSync(guardPath,{throwIfNoEntry:false});
    requireValue(!stat || stat.isFile() && !stat.isSymbolicLink(),'STATE_UNAVAILABLE');
    const {DatabaseSync}=process.getBuiltinModule('node:sqlite');
    const guard=new DatabaseSync(guardPath);
    try {
      guard.exec('BEGIN IMMEDIATE');
      if (fs.lstatSync(lock,{throwIfNoEntry:false})) {
        const owner=readRecord(lock);
        requireValue(Number.isInteger(owner.pid) && owner.pid>0 && owner.pid<=2147483647 &&
          typeof owner.nonce==='string' && owner.nonce.length>0,'STATE_CONFLICT');
        let dead=false;
        try { process.kill(owner.pid,0); }
        catch (error) { dead=error.code==='ESRCH'; }
        requireValue(dead,'STATE_CONFLICT');
        // A legacy writer may have released the file between the first read and the process check.
        const same=readRecord(lock);
        requireValue(same.pid===owner.pid && same.nonce===owner.nonce,'STATE_CONFLICT');
        fs.unlinkSync(lock);
      }
      claim();
    } catch (error) {
      if (error.errcode===5 || error.code==='EEXIST' || error.code==='ENOENT') requireValue(false,'STATE_CONFLICT');
      throw error;
    } finally { guard.close(); }
    return lock;
  } finally { fs.unlinkSync(candidate); }
}

export function saveTask(binding, task, expected) {
  validateTask(task, binding);
  requireValue(Number.isSafeInteger(expected) && expected >= 0 && task.revision === expected, 'STATE_CONFLICT');
  const identity = instance(binding,true);
  const project = location(binding,null,false);
  const lock = acquireLock(project);
  try {
    const next = { ...task, projectId:identity.projectId, revision: expected + 1 };
    const size = Buffer.byteLength(JSON.stringify(next)) + 1;
    requireValue(size <= 256 * 1024, 'STATE_LIMIT');
    checkProjectBudget(project,size + 1024);
    const dir = location(binding,task.id,true);
    requireValue(fs.readdirSync(dir).length < 256, 'STATE_LIMIT');
    const headPath = path.join(dir, 'head.json');
    const previous = fs.lstatSync(headPath, {throwIfNoEntry:false}) ? readTask(binding, task.id) : null;
    requireValue((previous?.revision ?? 0) === expected, 'STATE_CONFLICT');
    const key = digest(next);
    const record = path.join(dir, key + '.json');
    if (fs.existsSync(record)) requireValue(digest(readRecord(record)) === key, 'STATE_CORRUPT');
    else writeFile(record, next);
    const tmp = path.join(dir, randomUUID() + '.tmp');
    if (previous) {
      writeFile(tmp, { revision: previous.revision, digest: digest(previous) });
      fs.renameSync(tmp, path.join(dir, 'head.prev.json'));
    }
    writeFile(tmp, { revision: next.revision, digest: key });
    fs.renameSync(tmp, headPath);
    return next;
  } finally { fs.unlinkSync(lock); }
}

export function inspectState(binding, id) {
  const task = readTask(binding,id);
  return { schemaVersion:task.schemaVersion, taskId:id, revision:task.revision,
    migration:'current', writeRequired:false, snapshotDigest:digest(task) };
}

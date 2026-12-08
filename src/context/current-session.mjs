import path from 'node:path';
import { homedir } from 'node:os';
import { readdir, realpath, opendir, lstat } from 'node:fs/promises';

const uuid=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const clean=file=>process.platform==='win32' && file.startsWith('\\\\?\\') ? file.slice(4) : file;

async function threadIndex(root,required) {
  const {DatabaseSync}=await import('node:sqlite');
  const files=(await readdir(root)).map(name=>({name,version:/^state_(\d+)\.sqlite$/.exec(name)?.[1]}))
    .filter(f=>f.version).sort((a,b)=>Number(b.version)-Number(a.version));
  for (const {name} of files) {
    let db;
    try {
      const target=path.join(root,name);
      if (path.relative(target,await realpath(target))!=='') continue;
      db=new DatabaseSync(target,{readOnly:true});
      const columns=db.prepare('pragma table_info(threads)').all().map(row=>row.name);
      if (required.every(k=>columns.includes(k))) return db;
    } catch {}
    db?.close();
  }
}
function codexPath(root,id,saved) {
  if (!uuid.test(id) || typeof saved!=='string') return;
  const file=clean(saved), relative=path.relative(path.join(root,'sessions'),file);
  if (path.isAbsolute(file) && !relative.startsWith('..') && !path.isAbsolute(relative) &&
      path.basename(file).endsWith('-'+id+'.jsonl')) return file;
}

export async function currentSession(host,id,project,bindProject) {
  if (!uuid.test(id??'')) return;
  try {
    if (host==='claude') {
      const root=process.env.CLAUDE_CONFIG_DIR || path.join(homedir(),'.claude');
      const cwd=project || process.env.CLAUDE_PROJECT_DIR || process.cwd();
      for (const dir of new Set([cwd,await realpath(cwd)])) {
        const file=path.join(root,'projects',dir.replace(/[^a-zA-Z0-9]/g,'-'),id+'.jsonl');
        try {await realpath(file);return [file];} catch {}
      }
    }
    if (host==='codex') {
      const root=process.env.CODEX_HOME || path.join(homedir(),'.codex');
      const db=await threadIndex(root,['id','rollout_path']);
      if (!db) return;
      try {
        const hasProject=bindProject && db.prepare('pragma table_info(threads)').all().some(column=>column.name==='cwd');
        const row=db.prepare('SELECT rollout_path'+(hasProject?',cwd':'')+' FROM threads WHERE id = ?').get(id);
        if (hasProject && row?.cwd) {
          const indexed=clean(row.cwd);
          if (path.relative(await realpath(project),await realpath(indexed))!=='') return;
          bindProject(indexed);
        }
        const file=codexPath(root,id,row?.rollout_path);
        if (file) return [file];
      } finally {db.close();}
    }
  } catch {return;}
}

export async function recentSessions(host,project,since,deadline) {
  const files=[];
  const limit=32;
  let partial=false;
  try {
    if (host==='codex') {
      const root=process.env.CODEX_HOME || path.join(homedir(),'.codex');
      const db=await threadIndex(root,['id','rollout_path','cwd','updated_at']);
      if (!db) return {files,partial:true};
      try {
        // The index chooses candidates. The reader rechecks session and project identity and event times.
        const projects=[project,await realpath(project)];
        if (process.platform==='win32') projects.push(...projects.map(p=>path.toNamespacedPath(p)));
        const hasSource=db.prepare('pragma table_info(threads)').all().some(col=>col.name==='source');
        const excludeChildren=hasSource ? " AND (source IS NULL OR source NOT LIKE '%subagent%') " : '';
        const rows=db.prepare('SELECT id,rollout_path,cwd FROM threads WHERE cwd IN ('+projects.map(()=>'?').join(',')+
          ') AND updated_at >= ?'+excludeChildren+' ORDER BY updated_at DESC,id LIMIT ?').all(...projects,Math.floor(since/1000),limit+1);
        for (const r of rows.slice(0,limit)) {
          const file=codexPath(root,r.id,r.rollout_path);
          if (file) files.push({file,id:r.id,project:clean(r.cwd)}); else partial=true;
        }
        partial ||= rows.length>limit;
      } finally {db.close();}
    } else if (host==='claude') {
      const root=process.env.CLAUDE_CONFIG_DIR || path.join(homedir(),'.claude');
      const folder=path.join(root,'projects',project.replace(/[^a-zA-Z0-9]/g,'-'));
      if (path.relative(folder,await realpath(folder))!=='') return {files,partial:true};
      let checked=0;
      for await (const entry of await opendir(folder)) {
        if (++checked>2048 || performance.now()>=deadline) {partial=true;break;}
        const id=entry.name.slice(0,-6);
        if (!entry.isFile() || !entry.name.endsWith('.jsonl') || !uuid.test(id)) continue;
        const file=path.join(folder,entry.name);
        if ((await lstat(file)).mtimeMs<since) continue;
        if (files.length===limit) {partial=true;break;}
        files.push({file,id});
      }
    } else partial=true;
  } catch {partial=true;}
  // Complete small sessions first when a long transcript would exhaust the shared budget.
  const sized=[];
  for (const entry of files) {
    try {sized.push({...entry,size:(await lstat(entry.file)).size});} catch {partial=true;}
  }
  return {files:sized.sort((a,b)=>a.size-b.size),partial};
}

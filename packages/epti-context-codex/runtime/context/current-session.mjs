import path from 'node:path';
import { homedir } from 'node:os';
import { realpath } from 'node:fs/promises';

// Only the current host identity can select an implicit source. Never enumerate an archive.
export async function currentSession(host,id) {
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id??'')) return;
  try {
    if (host==='claude' && id===process.env.CLAUDE_SESSION_ID) {
      const root=process.env.CLAUDE_CONFIG_DIR || path.join(homedir(),'.claude');
      const cwd=process.env.CLAUDE_PROJECT_DIR || process.cwd();
      for (const dir of new Set([cwd,await realpath(cwd)])) {
        const file=path.join(root,'projects',dir.replace(/[^a-zA-Z0-9]/g,'-'),id+'.jsonl');
        try {await realpath(file);return [file];} catch {}
      }
    }
    if (host==='codex' && id===process.env.CODEX_THREAD_ID) {
      const root=process.env.CODEX_HOME || path.join(homedir(),'.codex');
      const {DatabaseSync}=await import('node:sqlite');
      const db=new DatabaseSync(path.join(root,'state_5.sqlite'),{readOnly:true});
      try {
        const saved=db.prepare('SELECT rollout_path FROM threads WHERE id = ?').get(id)?.rollout_path;
        if (typeof saved!=='string') return;
        const file=process.platform==='win32' && /^\\\\\?\\[A-Za-z]:\\/.test(saved) ? saved.slice(4) : saved;
        const relative=path.relative(path.join(root,'sessions'),file);
        if (path.isAbsolute(file) && !relative.startsWith('..') && !path.isAbsolute(relative) &&
            path.basename(file).endsWith('-'+id+'.jsonl')) return [file];
      } finally {db.close();}
    }
  } catch {return;}
}

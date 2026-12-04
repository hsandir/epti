import path from 'node:path';
import { realpath } from 'node:fs/promises';
import { workerData, parentPort } from 'node:worker_threads';
import { currentSession, recentSessions } from './current-session.mjs';
import { options } from './options.mjs';
import { renderReport } from './report.mjs';

try {
  const p = options(workerData.argv);
  const claudeSessionId=process.env.CLAUDE_CODE_SESSION_ID??process.env.CLAUDE_SESSION_ID;
  if (!p.files.length && !p.host && !p.compare && process.env.CODEX_THREAD_ID && !claudeSessionId) p.host='codex';
  if (!p.files.length && !p.host && !p.compare && claudeSessionId && !process.env.CODEX_THREAD_ID) p.host='claude';
  const host = {
    async selectRecent(format,project,since,deadline) {
      try {
        const cwd=p.project??(format==='claude' && process.env.CLAUDE_PROJECT_DIR || process.cwd());
        if (path.relative(await realpath(cwd),await realpath(project))==='') return recentSessions(format,project,since,deadline);
      } catch {}
      return {files:[],partial:true,unavailable:true};
    },
    project:p.project ?? (p.session && !p.files.length ? process.cwd() : undefined),
    selectSession:id=>currentSession(p.host,id,host.project,p.session ? project=>{host.indexedProject=project;} : undefined),
    recipient:p.view === 'model' ? 'model_visible_tool' : workerData.terminal ? 'local_terminal' : 'unknown',
    sessionId:p.files.length || p.session ? undefined : p.host === 'codex' ? process.env.CODEX_THREAD_ID : p.host === 'claude' ? claudeSessionId : undefined,
  };
  const text = await renderReport(p, host, workerData.end - performance.timeOrigin - 1000);
  parentPort.postMessage({text,status:0});
} catch (err) {
  const codes = {
    INVALID_INPUT:64, SOURCE_SCOPE_MISMATCH:64, SESSION_AMBIGUOUS:64, CURSOR_SOURCE_CHANGED:64,
    SESSION_UNAVAILABLE:69, SOURCE_UNAVAILABLE:69, SCHEMA_UNSUPPORTED:69, DEADLINE_EXCEEDED:75,
    REPORT_UNAVAILABLE:69, OBSERVATION_INCOMPLETE:69, BYTE_LIMIT_EXCEEDED:69,
  };
  const code = Object.hasOwn(codes,err?.code) ? err.code : 'REPORT_UNAVAILABLE';
  const help = code === 'SESSION_UNAVAILABLE' || code === 'SOURCE_UNAVAILABLE' ? ' Select one readable file with report --transcript FILE.' : '';
  parentPort.postMessage({text:code + help + '\n',status:codes[code]});
}

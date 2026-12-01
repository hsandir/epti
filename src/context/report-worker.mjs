import { workerData, parentPort } from 'node:worker_threads';
import { currentSession } from './current-session.mjs';
import { options } from './options.mjs';
import { renderReport } from './report.mjs';

try {
  const p = options(workerData.argv);
  if (!p.files.length && !p.host && !p.compare && process.env.CODEX_THREAD_ID && !process.env.CLAUDE_SESSION_ID) p.host='codex';
  if (!p.files.length && !p.host && !p.compare && process.env.CLAUDE_SESSION_ID && !process.env.CODEX_THREAD_ID) p.host='claude';
  const host = {
    selectSession:id=>currentSession(p.host,id),
    recipient:p.view === 'model' ? 'model_visible_tool' : workerData.terminal ? 'local_terminal' : 'unknown',
    sessionId:p.host === 'codex' ? process.env.CODEX_THREAD_ID : p.host === 'claude' ? process.env.CLAUDE_SESSION_ID : undefined,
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

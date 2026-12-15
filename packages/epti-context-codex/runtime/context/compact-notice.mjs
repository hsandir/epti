// A Claude terminal notice. Read one bounded tail and return only host counters.
import path from 'node:path';
import { realpath } from 'node:fs/promises';
import { currentSession } from './current-session.mjs';
import { normalizeUsage } from './usage.mjs';
import { openSelected } from './sources.mjs';

const tailLimit=1024*1024;
const label=n=>Number.isSafeInteger(n) && n>=0 ? n.toLocaleString('en-US')+' tokens' : null;

async function lastBoundary(event) {
  const cwd=await realpath(event.cwd);
  if (path.relative(cwd,await realpath(process.cwd()))!=='') return;
  const files=await currentSession('claude',event.session_id,process.env.CLAUDE_PROJECT_DIR || cwd);
  if (!files || path.relative(files[0],event.transcript_path)!=='') return;
  const source=await openSelected(files[0]);
  try {
    const size=Number(source.size);
    if (!Number.isSafeInteger(size)) return;
    const length=Math.min(size,tailLimit), offset=size-length;
    const buffer=Buffer.alloc(length);
    let used=0;
    while (used<length) {
      const read=await source.handle.read(buffer,used,length-used,offset+used);
      if (!read.bytesRead) return;
      used+=read.bytesRead;
    }
    await source.verify();
    const lines=buffer.toString('utf8').split('\n');
    if (offset) lines.shift();
    for (let i=lines.length-1;i>=0;i--) {
      if (!lines[i].includes('"compact_boundary"') && !lines[i].includes('"assistant"')) continue;
      const row=JSON.parse(lines[i]);
      if (row?.isSidechain) continue;
      const boundary=row?.type==='system' && row.subtype==='compact_boundary';
      const assistant=row?.type==='assistant' && row.message?.role==='assistant' && row.message.model!=='<synthetic>';
      if (!boundary && !assistant) continue;
      if (row.sessionId!==event.session_id || typeof row.cwd!=='string' || path.relative(row.cwd,cwd)!=='') return;
      const when=Date.parse(row.timestamp), age=Date.now()-when;
      if (!Number.isFinite(age) || age<0) return;
      if (assistant) {
        const usage=normalizeUsage('claude',row.message.usage);
        if (usage.reported_total.status==='inconsistent') return;
        const input=label(usage.input_tokens.value), uncached=label(usage.uncached_input.value), output=label(usage.output.value);
        const fields=[input ? 'input '+input : uncached && 'uncached input '+uncached,output && 'output '+output].filter(Boolean);
        if (fields.length) return 'Last recorded assistant request at '+new Date(when).toISOString()+': '+fields.join(', ')+'. Current boundary counts pending.';
        return;
      }
      if (age>120000) return;
      const pre=label(row.compactMetadata?.preTokens), post=label(row.compactMetadata?.postTokens);
      if (pre || post) return 'Latest recorded boundary at '+new Date(when).toISOString()+
        ': before '+(pre??'count unavailable')+', post-compaction '+(post??'count pending or absent')+'.';
      return;
    }
  } finally { await source.handle.close(); }
}

async function main() {
  if (process.env.EPTI_CONTEXT_COMPACT_NOTICE==='off') return;
  const chunks=[];
  let size=0;
  for await (const chunk of process.stdin) {
    size+=chunk.length;
    if (size>64*1024) return;
    chunks.push(chunk);
  }
  const event=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (event?.hook_event_name!=='SessionStart' || event.source!=='compact' || event.agent_id ||
      !event.session_id || typeof event.cwd!=='string' || !path.isAbsolute(event.cwd) ||
      typeof event.transcript_path!=='string' || !path.isAbsolute(event.transcript_path)) return;
  const hostId=process.env.CLAUDE_CODE_SESSION_ID ?? process.env.CLAUDE_SESSION_ID;
  if (hostId && hostId!==event.session_id) return;
  const detail=await lastBoundary(event).catch(()=>null);
  const message='EPTI-Context: Claude compacted this session. '+
    (detail ?? 'No recent matching boundary counters were available in the local snapshot.');
  process.stdout.write(JSON.stringify({systemMessage:message})+'\n');
}
// A missing or malformed hook input must never interrupt the user's session.
await main().catch(()=>{});

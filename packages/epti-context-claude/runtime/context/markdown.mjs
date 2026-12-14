import { open, rm } from 'node:fs/promises';
import { reportDirectory } from './report-storage.mjs';
import path from 'node:path';
import { readDailySavings } from './daily-reader.mjs';
import { savingsLines } from './savings.mjs';
import { analyzeLimits, history } from './analysis.mjs';
import { reportCarry } from './report-carry.mjs';
import { reviewFor } from './composition.mjs';
import { readSession } from './readers.mjs';

const value = n => n==null ? 'unknown' : n.toLocaleString('en-US',{maximumFractionDigits:2});
const row = cells => '| '+cells.join(' | ')+' |';
const table = cells => [row(cells),row(cells.map(()=>'---'))];
const label = type => type.replaceAll('_',' ');
const unknown = 'No visible measurements.';
const startupHeader = table(['Startup component','Visible bytes','Estimated tokens','What to review']);
const boundaryHeader = table(['Compaction','Input before (tokens)','Recorded at compaction (tokens)','Tool output (bytes)','Tool input (bytes)','Follow-up input (tokens)','Evidence for first request','Estimated room after follow-up (tokens)']);
const detailHeader = table(['Phase','Compaction','Item / part','Component','Visible bytes','Estimated tokens','What to review']);

function capacity(sample,host) {
  if (sample?.contextLimits && Object.keys(sample.contextLimits).length) {
    const limits=analyzeLimits(host,sample.contextLimits);
    const full=limits.full_context_window_limit_tokens.value, active=limits.active_context_tokens.value;
    if (limits.full_active_headroom.status==='observed' && full>=active) {
      return {window:full,remaining:full-active,basis:'measured active context',measured:true};
    }
  }
  const window=sample?.windowTokens,usage=sample?.usage;
  if (!(window>0) || !usage || usage.reported_total.status==='inconsistent') return null;
  const used=usage.reported_total.value??usage.input_tokens.value;
  if (used==null || used>window) return null;
  return {window,remaining:window-used,basis:usage.reported_total.value==null?'input':'input plus output'};
}
function add(totals,type,bytes) {
  totals.set(type,(totals.get(type)??0)+bytes);
}
function detail(phase,b,item,ref='') {
  return row([phase,b,ref,label(item.type),value(item.bytes),value(item.bytes/4),reviewFor(item.type)??'']);
}

const loadAdvice = {
  'tool definitions':'Review enabled tool groups and defer those the task does not use.',
  'system instructions':'Shorten repeated instructions you control. Keep required rules.',
  'message text':'Review carried messages for repeated background. Keep decisions and open work in a short summary.',
  'tool calls':'Review carried calls for large or repeated arguments. Reference files and ranges in future calls.',
  'tool results':'Keep required results with their calls. Save long output locally and return selected lines before the model receives it.',
  'other message blocks':'Keep host-managed blocks intact. Review carried text and tool results first.',
  'instructions and memory':'Move repeated examples to referenced files. Keep required instructions in place.',
  'skills':'Load skill examples on demand and shorten repeated descriptions.',
  'hooks':'Shorten repeated context from hooks you control.',
  'other setup':'Review optional setup loaded by the host.',
};
function setupSizes(items) {
  const sizes={};
  for (const item of items) {
    const group = ({
      base_instructions:'system instructions',developer:'system instructions',tools:'tool definitions',
      instructions:'instructions and memory',nested_memory:'instructions and memory',tool_input:'tool calls',tool_output:'tool results',
      history:'message text',compact_summary:'message text',skill_listing:'skills',invoked_skills:'skills',skills:'skills',
      agent_listing_delta:'tool definitions',deferred_tools_delta:'tool definitions',mcp_instructions_delta:'tool definitions',
      hook:'hooks',hook_success:'hooks',hook_additional_context:'hooks',
    })[item.type] ?? 'other setup';
    sizes[group]=(sizes[group]??0)+item.bytes;
  }
  return sizes;
}
const messageGroups = new Set(['message text','tool calls','tool results','other message blocks']);
function loadCell(key, sizes, snapshot, fallback) {
  const bytes=sizes[key];
  const message=messageGroups.has(key);
  if (bytes!=null) {
    const estimate=bytes>0 && bytes<2 ? '<1' : value(Math.round(bytes/4));
    return message && snapshot?.messageGap ? estimate+' visible' : estimate;
  }
  if (!snapshot) return fallback;
  if (message) return snapshot.messageGap ?? '0';
  if (key==='tool definitions' || key==='system instructions') return 'Request field unavailable';
  return 'No separate measurement';
}
function loadSummary(session,setup,last,coverage) {
  const initial=session.startupRequest, follow=last?.requestLoad;
  const start=initial?.sizes ?? setupSizes(setup);
  const after=follow?.sizes ?? setupSizes(last?.retained?.groups ?? last?.attachments ?? []);
  const keys=[...new Set([...Object.keys(start),...Object.keys(after)])];
  keys.sort((a,b)=>Math.max(start[b]??0,after[b]??0)-Math.max(start[a]??0,after[a]??0));
  const result=['## Context load summary','',
    ...table(['Component','Startup (estimated tokens)',last?'After compaction '+last.number+' (estimated tokens)':'After compaction (estimated tokens)','What to reduce'])];
  const startReason=setup.length ? 'Absent from visible setup' : 'No startup record';
  const afterReason=!last ? 'No compaction' : last.retained ? 'Absent from visible history' : 'No reload measurement';
  for (const key of keys) result.push(row([key,loadCell(key,start,initial,startReason),
    loadCell(key,after,follow,afterReason),loadAdvice[key]]));
  const fileBytes=files=>files && Object.keys(files).length
    ? Math.round(Object.values(files).reduce((sum,n)=>sum+n,0)/4) : null;
  const startFiles=fileBytes(session.startupFiles), afterFiles=fileBytes(last?.fileSizes);
  if (startFiles!=null || afterFiles!=null) {
    result.push(row(['Named instruction files (overlap)',startFiles==null?'No named file record':value(startFiles),afterFiles==null?(last?'No named file record':'No compaction'):value(afterFiles),
      'Review repeated project and memory file sections. These visible bytes may already be counted above.']));
  }
  if (!keys.length && startFiles==null && afterFiles==null) result.push(row(['No visible measurements',startReason,afterReason,'Check the source and coverage.']));
  const source=snapshot=>snapshot ? (snapshot.partial?'partial request record':'request record') : 'visible setup records';
  result.push('','Estimated tokens use visible bytes / 4. Startup: '+source(initial)+'.'+
    (last?' After compaction: '+(last.retained && !follow?'visible retained history':source(follow))+'.':' No compaction observed.')+
    (coverage.size?' Coverage: partial.':''));
  const input=last?.corroboratedFirst?.usage?.input_tokens?.value ?? last?.firstObserved?.usage?.input_tokens?.value;
  if (input!=null) result.push('First observed follow-up input: '+value(input)+' host tokens.');
  if (initial?.partial || follow?.partial) result.push('Partial request sizes include only identified blocks.');
  if (follow?.repeated) result.push('Previously seen message entries in this request: '+value(follow.repeated)+'. A carried call does not establish a new tool execution.');
  if (keys.some(key=>['tool definitions','tool calls','tool results','message text'].includes(key))) {
    result.push('I can review optional tools and carried messages for a smaller setup.');
  }
  return result;
}

export async function markdownReport(first,file,selection,deadline,remainingBytes,projectIndex,now=Date.now(),long=false,days=7) {
  const directory=await reportDirectory(days);
  const target=directory && path.join(directory,'report.md');
  let handle;
  try {
    handle=target && await open(target,'wx',0o600);
    const write=lines=>handle?.writeFile(lines.join('\n')+'\n');
    const coverage=new Set(first.coverage.reasons.filter(r=>r!=='BOUNDARY_PAGE'));
    const latest=first.latestRequest?.usage;
    const summary=['# EPTI-Context report','',
      'Latest request: '+value(latest?.input_tokens.value)+' input tokens and '+value(latest?.output.value)+' output tokens.',
      'Observed compactions: '+value(first.boundaryCount)+'. Source: '+(first.rootId && first.cwd ? 'project bound' : 'unbound local file')+'.'];
    if (first.lastHookCount!=null) summary.push('Last SessionStart hook count in the selected transcript: '+value(first.lastHookCount)+
      '. The compaction table counts only observed boundary records in this transcript.');
    const room=capacity(first.latestRequest,first.format);
    if (room) summary.push((room.measured?'Measured':'Estimated')+' remaining context at latest usage: '+value(room.remaining)+' of '+value(room.window)+
      ' tokens ('+value(100*room.remaining/room.window)+'% free, based on '+room.basis+').');
    else summary.push('Remaining context unavailable: a matching usage and window snapshot is missing.');
    if (!latest && first.lastObserved?.usage) {
      const old=first.lastObserved.usage;
      summary.push('Last observed usage (historical): '+value(old.input_tokens.value)+' input and '+value(old.output.value)+' output tokens.');
    }
    const setup=[...(first.startupItems??[])];
    if (first.startup) setup.unshift({type:'base_instructions',bytes:first.startup.bytes});
    const totals=new Map();
    for (const item of setup) add(totals,item.type,item.bytes);
    summary.push('','## Startup context','',...startupHeader);
    for (const [type,bytes] of [...totals].sort((a,b)=>b[1]-a[1])) {
      summary.push(row([label(type),value(bytes),value(bytes/4),reviewFor(type)??'']));
    }
    if (!setup.length) summary.push('',unknown);
    summary.push('','## Before each compaction','',...boundaryHeader);
    await write(summary);
    // Small chat preview. The file contains every boundary and component the reader could measure.
    const preview=[...summary], interval=new Map(), fileLoads=new Map();
    const detailFile=directory && path.join(directory,'components.tmp');
    const details=detailFile && await open(detailFile,'wx',0o600);
    const carry=reportCarry();
    let observed=0, headroom=null, last=null;
    try {
      const append=lines=>details?.writeFile(lines.join('\n')+'\n');
      await append(['','## Component detail','',...detailHeader]);
      await append(setup.map((item,i)=>detail('Startup','',item,i+1)));
      let session=first;
      while (true) {
        const rows=history(session);
        for (const [i,b] of session.boundaries.entries()) {
          last=b;
          carry.observe(b);
          const before=new Map((b.before??[]).map(item=>[item.type,item.bytes]));
          const exact=b.baseStatus==='observed' && b.base!=null;
          const confirmed=b.corroboratedFirst?.usage ? b.corroboratedFirst : null;
          const sample=(exact?b.followups.find(r=>r.id===b.firstRequestId):null)??confirmed??b.firstObserved;
          const sizeAtBoundary=value(b.post)+(b.post!=null && b.provenance ? ' (summary)' : '');
          const line=row([b.number,value(b.pre),sizeAtBoundary,value(before.get('tool_output')),value(before.get('tool_input')),
            value(exact?b.base:sample?.usage?.input_tokens.value),
            exact?'Bound request':confirmed?'Response ID and cumulative change':sample?.usage?'First observed counter only':'No request evidence',value(capacity(sample,session.format)?.remaining)]);
          if (observed<8) preview.push(line);
          await write([line]);
          const items=[];
          for (const [name,bytes] of Object.entries(b.fileSizes??{})) {
            const load=fileLoads.get(name)??{boundaries:0,bytes:0};
            load.boundaries++;load.bytes+=bytes;fileLoads.set(name,load);
            items.push(row(['Named instruction file',b.number,'',name,value(bytes),value(bytes/4),'Included in component totals.']));
          }
          for (const [group,bytes] of Object.entries(b.requestLoad?.sizes??{})) {
            items.push(row(['First recorded request',b.number,'',group,value(bytes),value(bytes/4),loadAdvice[group]]));
          }
          for (const item of b.before??[]) {
            add(interval,item.type,item.bytes);
            items.push(detail('Before',b.number,item));
          }
          for (const item of b.retained?.items??[]) items.push(detail('Retained',b.number,item,item.item+' / '+item.part));
          for (const item of b.attachments??[]) items.push(detail('Attachment',b.number,item));
          if (b.retained?.opaque) items.push(row(['Retained',b.number,'','opaque parts ('+b.retained.opaque+')','unknown','unknown','']));
          if (b.retained && b.retained.visible>b.retained.items.length) coverage.add('RETAINED_ITEM_LIMIT');
          await append(items);
          observed++;
          headroom=rows[i].limits.full_active_headroom;
        }
        if (observed>=first.boundaryCount) break;
        if (!session.boundaries.length || remainingBytes<first.bytesRead || performance.now()>=deadline) {
          coverage.add('HISTORY_INCOMPLETE');break;
        }
        try {
          session=await readSession(file,{...selection,sourceDigest:first.sourceDigest,boundaryOffset:observed,maxBytes:remainingBytes,deadline});
        } catch(error) {
          if (error.code!=='CURSOR_SOURCE_CHANGED') throw error;
          coverage.add('CURSOR_SOURCE_CHANGED');break;
        }
        remainingBytes-=session.bytesRead;
        for (const reason of session.coverage.reasons) if (reason!=='BOUNDARY_PAGE') coverage.add(reason);
      }
    } finally {await details?.close();}
    if (!observed) preview.push('','No compaction observed.');
    if (observed>8) preview.push('','Showing eight boundaries here. See the report for all '+observed+'.');
    const advice=[...interval].sort((a,b)=>b[1]-a[1]).find(([type,bytes])=>bytes>0 && reviewFor(type));
    const notes=['','## Reduction priorities','',advice ?
      'Largest visible category across the measured intervals: '+label(advice[0])+' ('+value(advice[1])+' bytes). '+reviewFor(advice[0]) :
      'Interval evidence is unavailable. Use the startup table for review candidates.',
      '','Token estimates use visible UTF-8 bytes divided by four. Interval bytes can include material already dropped. Savings require a comparable measurement.',
      ...(headroom?.value!=null ? ['Measured full active headroom at the last listed boundary: '+value(headroom.value*100)+'%.'] : []),
      'Coverage: '+(coverage.size?'partial ('+[...coverage].join(', ')+')':'observed')+'. Boundaries listed: '+observed+' of '+first.boundaryCount+' observed in the selected transcript.'];
    if (!observed) await write(['','No compaction observed.']);
    const named=new Set([...Object.keys(first.startupFiles??{}),...fileLoads.keys()]);
    notes.push('','## Instruction and memory files','','File attribution uses labelled instruction content. Codex retained blocks include their host wrapper. Claude attachments measure the visible file content. A retained copy does not establish a disk read.');
    if (named.size) {
      notes.push('',...table(['File name','Startup bytes seen','Compactions with evidence / observed','Post-compaction bytes seen','Estimated post-compaction tokens']));
      for (const name of [...named].sort()) {
        const load=fileLoads.get(name);
        notes.push(row([name,value(first.startupFiles?.[name]),(load?.boundaries??0)+' / '+observed,value(load?.bytes),value(load && load.bytes/4)]));
      }
    } else notes.push('No named instruction-file content observed. Hidden host input cannot be attributed.');
    notes.push('Files with the same base name are grouped. Counts describe visible records only; bytes are already included in the component tables.');
    notes.push(...carry.lines(first.boundaryCount));
    const daily=await readDailySavings(first,file,selection,projectIndex,now,deadline);
    notes.push(...savingsLines(daily));
    const compact=loadSummary(first,setup,last,coverage);
    await write([...notes,'',...compact]);
    const output=long?[...preview,...notes,'',...compact]:compact;
    if (!target) return [...output,'','Report file storage disabled.'].join('\n')+'\n';
    const input=await open(detailFile,'r');
    try {for await (const chunk of input.createReadStream({autoClose:false})) await handle.writeFile(chunk);} finally {await input.close();}
    await rm(detailFile);
    await handle.close();handle=null;
    const link=target.replaceAll('\\','/').replaceAll('<','%3C').replaceAll('>','%3E');
    return [...output,'','[Full Markdown report](<'+link+'>)',''].join('\n');
  } catch(error) {
    await handle?.close();
    if (directory) await rm(directory,{recursive:true,force:true});
    throw error;
  }
}

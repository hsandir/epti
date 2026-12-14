import { readSession } from './readers.mjs';
import { dailySavings, addSession } from './savings.mjs';

// Shared by all additional file reads for the daily report, including verified live appends.
const dailyBudget=1024*1024*1024;
export async function readDailySavings(first,file,selection,projectIndex,now,deadline) {
  const daily=dailySavings(now);
  let left=dailyBudget;
  function partial(reason) {
    daily.partial=true;
    daily.reasons.add(reason);
  }
  async function scan(candidate,scope) {
    if (left<=0 || performance.now()>=deadline-500) {partial('PROJECT_READ_BUDGET');return null;}
    try {
      const s=await readSession(candidate,{...scope,measureLoad:false,light:true,dailyScan:true,dailyFrom:daily.from,dailyUntil:daily.until,
        deadline:deadline-500,maxBytes:left});
      left-=s.bytesRead;
      return s;
    } catch (error) {
      left-=error.bytesRead??left;
      partial('PROJECT_SOURCE_UNAVAILABLE');
      return null;
    }
  }
  let selected=first;
  if (first.coverage.reasons.includes('BYTE_LIMIT_EXCEEDED') || first.boundaryCount>first.boundaries.length) {
    selected=await scan(file,{...selection,sessionId:first.rootId??selection.sessionId})??first;
  }
  if (selected.forked && projectIndex) partial('FORKED_SESSION');else addSession(daily,selected);
  if (!projectIndex || !first.rootId || !first.cwd) return daily;
  const found=await projectIndex(first.format,first.cwd,daily.from,deadline);
  daily.scope=found.unavailable?'selected session (project index unavailable)':'current project';
  if (found.partial) partial('PROJECT_INDEX_PARTIAL');
  const visited=new Set([first.rootId]);
  for (const {file:candidate,id,project} of found.files) {
    if (visited.has(id)) continue;
    visited.add(id);
    const s=await scan(candidate,{host:first.format,project:project??first.cwd,sessionId:id});
    if (!s) continue;
    if (s.forked) partial('FORKED_SESSION');else addSession(daily,s);
  }
  return daily;
}

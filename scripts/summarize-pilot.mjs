// Summarize completed pairs of reviewed tasks. All work stays local.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fields, readBounded, requireValue, strictJSON } from '../src/shared/strict-json.mjs';

const label=value=>typeof value==='string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value);
const count=value=>Number.isSafeInteger(value) && value>=0;
const arms=['baseline','epti'];
function plus(left,right) {
  requireValue(count(left+right));
  return left+right;
}
function total() {
  return {tasks:0,correct:0,attempts:0,input:0,cachedInput:0,output:0,elapsedMs:0,missedHigh:0};
}
export function summarizePilot(data) {
  fields(data,['version','pairs']);
  requireValue(data.version===1 && Array.isArray(data.pairs) && data.pairs.length>0);
  const groups=new Map(), pairs=new Set(), attempts=new Set();
  for(const pair of data.pairs) {
    fields(pair,['task','host','hostVersion','model','revision','criteria','pluginVersion',...arms]);
    requireValue(['codex','claude'].includes(pair.host) && typeof pair.revision==='string' && /^[0-9a-f]{40}$/.test(pair.revision) &&
      [pair.task,pair.hostVersion,pair.model,pair.criteria,pair.pluginVersion].every(label));
    const groupKey=JSON.stringify([pair.host,pair.hostVersion,pair.model,pair.pluginVersion]);
    const pairKey=JSON.stringify([groupKey,pair.task,pair.revision,pair.criteria]);
    requireValue(!pairs.has(pairKey)); pairs.add(pairKey);
    const group=groups.get(groupKey) ?? {host:pair.host,hostVersion:pair.hostVersion,model:pair.model,
      pluginVersion:pair.pluginVersion,baseline:total(),epti:total()};
    groups.set(groupKey,group);
    for(const arm of arms) {
      const result=pair[arm], sums=group[arm];
      fields(result,['correct','missedHigh','attempts']);
      requireValue(typeof result.correct==='boolean' && count(result.missedHigh) &&
        Array.isArray(result.attempts) && result.attempts.length>0);
      sums.tasks++; sums.correct+=Number(result.correct); sums.missedHigh=plus(sums.missedHigh,result.missedHigh);
      for(const attempt of result.attempts) {
        fields(attempt,['id','input','cachedInput','output','elapsedMs']);
        requireValue(label(attempt.id) && !attempts.has(attempt.id));
        attempts.add(attempt.id);
        for(const key of ['input','cachedInput','output','elapsedMs']) {
          requireValue(count(attempt[key])); sums[key]=plus(sums[key],attempt[key]);
        }
        requireValue(attempt.cachedInput<=attempt.input);
        sums.attempts++;
      }
    }
  }
  for(const group of groups.values()) for(const arm of arms) {
    const sums=group[arm];
    sums.tokens=plus(sums.input,sums.output);
    sums.tokensPerCorrect=sums.correct ? sums.tokens/sums.correct : null;
  }
  return [...groups.values()];
}
if (process.argv[1] && import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    requireValue(process.argv.length===3);
    console.log(JSON.stringify(summarizePilot(strictJSON(readBounded(process.argv[2]))),null,2));
  } catch {
    console.error('Expected a complete paired pilot file. See docs/v2-acceptance.md.');
    process.exitCode=64;
  }
}

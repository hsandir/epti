// Keep only byte counts and bounded local references. Request contents never enter a report.
import { inspectReportText, mergeReportSample, reportSample, reportText } from './report-carry.mjs';
const validKey = key => typeof key === 'string' && /^[0-9a-f]{64}$/.test(key);
const bytes = value => Buffer.byteLength(JSON.stringify(value));
const groups = new Map([['tool_use','tool calls'],['tool_result','tool results'],['text','message text']]);

export function requestPart(row) {
  if (row.type === 'api-request-shape' && validKey(row.shapeHash) && row.shape) {
    const sizes = {};
    if (Array.isArray(row.shape.tools)) sizes['tool definitions'] = bytes(row.shape.tools);
    if (Array.isArray(row.shape.system) || typeof row.shape.system === 'string') sizes['system instructions'] = bytes(row.shape.system);
    return {kind:'shape',key:row.shapeHash,sizes};
  }
  if (row.type === 'api-request-blob' && validKey(row.hash) && row.message) {
    const content = row.message.content;
    if (!Array.isArray(content) && typeof content !== 'string') return;
    const sizes = {};
    const sample=reportSample();
    sample.partial=typeof row.message.role!=='string';
    for (const block of Array.isArray(content) ? content : [content]) {
      if (row.message.role==='user') inspectReportText(sample,typeof block==='string' ? block : block?.type==='text' ? block.text : null);
      const group = typeof block === 'string' ? 'message text' : groups.get(block?.type) ?? 'other message blocks';
      sizes[group] = (sizes[group] ?? 0) + bytes(block);
    }
    return {kind:'message',key:row.hash,sizes,[reportText]:sample};
  }
  if (row.type === 'api-request' && row.querySource === 'repl_main_thread') {
    const tail = Array.isArray(row.tail) && row.tail.length <= 2048 && row.tail.every(validKey) ? row.tail : null;
    return {kind:'request',shape:row.shapeHash,tail,keep:row.keep};
  }
}

export function requestTracker() {
  const shapes = new Map(), messages = new Map(), seen = new Set();
  function store(map,key,item,limit) {
    if (map.size >= limit && !map.has(key)) map.delete(map.keys().next().value);
    map.set(key,item);
  }
  return {
    reset() { shapes.clear(); messages.clear(); seen.clear(); },
    accept(part) {
      if (part.kind !== 'request') {
        store(part.kind === 'shape' ? shapes : messages,part.key,part,part.kind === 'shape' ? 64 : 4096);
        return;
      }
      const shape = shapes.get(part.shape);
      const sizes = {...shape?.sizes};
      const sample=reportSample();
      let messageGap = null;
      if (!part.tail) messageGap = 'Message list unavailable';
      else if (part.keep !== 0) messageGap = 'Earlier messages omitted';
      let repeated = 0, resolved=0;
      for (const key of part.tail ?? []) {
        const message = messages.get(key);
        if (!message) { messageGap ??= 'Message reference unavailable'; continue; }
        resolved++;
        mergeReportSample(sample,message[reportText]);
        if (seen.has(key)) repeated++;
        for (const [group,count] of Object.entries(message.sizes)) sizes[group] = (sizes[group] ?? 0) + count;
      }
      for (const key of part.tail ?? []) {
        if (seen.size >= 4096 && !seen.has(key)) seen.delete(seen.values().next().value);
        seen.add(key);
      }
      sample.partial ||= messageGap!==null;
      return {sizes,...(resolved || (part.tail && !messageGap) ? {[reportText]:sample} : {}),partial:!shape || messageGap!==null,repeated,messageGap};
    }
  };
}

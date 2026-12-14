// Byte counts describe visible source text at a named phase. Opaque host input has no allocation.
import { inspectReportText, reportSample, reportText } from './report-carry.mjs';
import { createHash } from 'node:crypto';

export const fingerprint=Symbol('local content identity');
export const optionalTools=Symbol('local tool names');
export const sourceKey=Symbol('local component identity');
export const contentId=text=>createHash('sha256').update(text).digest('base64url');
const cap = 128;
const namedFiles=['AGENTS.md','AGENTS.override.md','CLAUDE.md','CLAUDE.local.md','CODEX.md','MEMORY.md'];
export function fileLabel(path) {
  if (typeof path!=='string') return;
  const name=path.split(/[\\/]/).at(-1).toLowerCase();
  return namedFiles.find(label=>label.toLowerCase()===name);
}
function headerLabel(text) {
  const header=/^# ([\w.]+) instructions for [^\r\n]+\r?\n+(?=\s*<INSTRUCTIONS>)/i.exec(text);
  return header && fileLabel(header[1]);
}
export function mergeFileSizes(target,source) {
  for (const [name,bytes] of Object.entries(source??{})) target[name]=(target[name]??0)+bytes;
}
const hints = {
  base_instructions: 'Review repeated setup text where the host allows changes.',
  skills: 'Shorten repeated skill descriptions and load examples on demand.',
  instructions: 'Move repeated examples to referenced files. Keep required instructions in place.',
  tools: 'Review unused tool definitions and defer optional tools.',
  tool_input: 'Pass selected files or ranges when a tool can read them directly.',
  tool_output: 'Save long command output and errors to a local log before the model receives them. Return only relevant lines and the log path. Preserve the command exit status.',
  history: 'Replace repeated background with a short reference when preparing future tasks.',
  developer: 'Review repeated developer text that you control.',
  file: 'Load only the sections needed for the task.',
  compact_summary: 'Review repeated details in summaries you control.',
  hook: 'Trim repeated context emitted by hooks you control.',
};
const family = {
  skill_listing:'skills',invoked_skills:'skills',agent_listing_delta:'tools',
  deferred_tools_delta:'tools',mcp_instructions_delta:'tools',compact_file_reference:'file',
  hook_success:'hook',hook_additional_context:'hook',
};

export function retainedItems(history,identify=true) {
  if (!Array.isArray(history)) return null;
  const items=[],files={};
  const sample=identify ? reportSample() : null;
  const groups=new Map();
  let opaque=0, visible=0;
  function add(type,text,item,part,key,tool) {
    const bytes=Buffer.byteLength(text);
    visible++;
    groups.set(type,(groups.get(type)??0)+bytes);
    if (items.length<cap) {
      const entry={item,part,type,bytes};
      if (identify && ['instructions','skills','tools'].includes(type)) Object.defineProperty(entry,fingerprint,{value:contentId(text)});
      if (identify && key) Object.defineProperty(entry,sourceKey,{value:contentId(key)});
      if (identify && tool?.type==='namespace' && typeof tool.name==='string' && tool.name.startsWith('mcp__') && Array.isArray(tool.tools) &&
          tool.tools.length>0 && tool.tools.length<=256 && tool.tools.every(t=>typeof t?.name==='string')) {
        Object.defineProperty(entry,optionalTools,{value:[contentId(tool.name),...tool.tools.flatMap(t=>
          [contentId(t.name),contentId(tool.name+'__'+t.name),contentId(tool.name+'.'+t.name)])]});
      }
      items.push(entry);
    }
  }
  for (const [index,entry] of history.entries()) {
    const item=index+1;
    if (entry?.type==='additional_tools' && Array.isArray(entry.tools)) {
      entry.tools.forEach((tool,i)=>add('tools',JSON.stringify(tool),item,i+1,
        typeof tool?.name==='string' && tool.name ? JSON.stringify([tool.namespace??null,tool.name]) : null,tool));
    } else if (entry?.type==='message' && Array.isArray(entry.content)) {
      for (const [i,part] of entry.content.entries()) {
        if (!['input_text','output_text','text'].includes(part?.type) || typeof part.text!=='string') {opaque++;continue;}
        let type=entry.role==='developer' ? 'developer' : 'history';
        if (entry.role==='developer' && part.text.startsWith('<skills_instructions>')) type='skills';
        if (entry.role==='developer' && part.text.startsWith('<tools>')) type='tools';
        if (entry.role==='user' && part.text.startsWith('# AGENTS.md instructions for ')) type='instructions';
        if (entry.role==='user' && part.text.startsWith('<environment_context>')) type='environment';
        const name=entry.role==='user' && headerLabel(part.text);
        if (name) {type='instructions';files[name]=(files[name]??0)+Buffer.byteLength(part.text);}
        const key=type==='instructions' && part.text.includes('\n') ? part.text.split('\n',1)[0].trimEnd() : null;
        if (sample && type==='history' && entry.role==='user') inspectReportText(sample,part.text);
        add(type,part.text,item,i+1,key);
      }
    } else if (entry?.type==='function_call' && typeof entry.arguments==='string') {
      add('tool_input',entry.arguments,item,1);
    } else if (entry?.type==='custom_tool_call' && typeof entry.input==='string') {
      add('tool_input',entry.input,item,1);
    } else if (['function_call_output','custom_tool_call_output'].includes(entry?.type)) {
      if (typeof entry.output==='string') add('tool_output',entry.output,item,1);
      else if (Array.isArray(entry.output)) {
        for (const [i,part] of entry.output.entries()) {
          if (['text','input_text','output_text'].includes(part?.type) && typeof part.text==='string') add('tool_output',part.text,item,i+1);
          else opaque++;
        }
      } else opaque++;
    } else {opaque++;}
  }
  if (sample) sample.partial ||= opaque>0;
  return {...(sample?{[reportText]:sample}:{}),items,...(Object.keys(files).length?{files}:{}),groups:[...groups].map(([type,bytes])=>({type,bytes})),visible,opaque};
}

export function reviewFor(type) {
  return hints[family[type]??type]??null;
}

export function composition(boundary) {
  const retained=boundary?.retained;
  const groups=[...(retained?.groups??[]),...(boundary?.attachments??[])].sort((a,b)=>b.bytes-a.bytes);
  const largest=groups.find(row=>row.bytes>0 && hints[family[row.type]??row.type]);
  return {groups,advice:largest ? {type:largest.type,review:hints[family[largest.type]??largest.type]} : null};
}

export function intervalParts(entry) {
  if (['function_call_output','custom_tool_call_output'].includes(entry.type)) {
    if (typeof entry.output==='string') return [{type:'tool_output',bytes:Buffer.byteLength(entry.output)}];
    if (Array.isArray(entry.output)) {
      const parts=entry.output.filter(p=>['text','input_text','output_text'].includes(p?.type) && typeof p.text==='string');
      if (parts.length) return [{type:'tool_output',bytes:parts.reduce((n,p)=>n+Buffer.byteLength(p.text),0)}];
    }
  }
  const input=entry.type==='custom_tool_call'?entry.input:entry.type==='function_call'?entry.arguments:null;
  if (typeof input==='string') return [{type:'tool_input',bytes:Buffer.byteLength(input)}];
  return retainedItems([entry],false).groups;
}

// Byte counts describe visible source text at a named phase. Opaque host input has no allocation.
const cap = 128;
const hints = {
  base_instructions: 'Review repeated setup text where the host allows changes.',
  skills: 'Shorten repeated skill descriptions and load examples on demand.',
  instructions: 'Move repeated examples to referenced files. Keep required instructions in place.',
  tools: 'Review unused tool definitions and defer optional tools.',
  tool_input: 'Pass selected files or ranges when a tool can read them directly.',
  tool_output: 'Return only relevant output lines. Keep complete logs in a local file.',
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

export function retainedItems(history) {
  if (!Array.isArray(history)) return null;
  const items=[];
  const groups=new Map();
  let opaque=0, visible=0;
  function add(type,bytes,item,part) {
    visible++;
    groups.set(type,(groups.get(type)??0)+bytes);
    if (items.length<cap) items.push({item,part,type,bytes});
  }
  for (const [index,entry] of history.entries()) {
    const item=index+1;
    if (entry?.type==='additional_tools' && Array.isArray(entry.tools)) {
      entry.tools.forEach((tool,i)=>add('tools',Buffer.byteLength(JSON.stringify(tool)),item,i+1));
    } else if (entry?.type==='message' && Array.isArray(entry.content)) {
      for (const [i,part] of entry.content.entries()) {
        if (!['input_text','output_text','text'].includes(part?.type) || typeof part.text!=='string') {opaque++;continue;}
        let type=entry.role==='developer' ? 'developer' : 'history';
        if (entry.role==='developer' && part.text.startsWith('<skills_instructions>')) type='skills';
        if (entry.role==='developer' && part.text.startsWith('<tools>')) type='tools';
        if (entry.role==='user' && part.text.startsWith('# AGENTS.md instructions for ')) type='instructions';
        if (entry.role==='user' && part.text.startsWith('<environment_context>')) type='environment';
        add(type,Buffer.byteLength(part.text),item,i+1);
      }
    } else {opaque++;}
  }
  return {items,groups:[...groups].map(([type,bytes])=>({type,bytes})),visible,opaque};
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
  return retainedItems([entry]).groups;
}

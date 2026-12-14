import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const root=fileURLToPath(new URL('../../',import.meta.url));
const id='12345678-1234-1234-1234-123456789abc';

for (const host of ['codex','claude']) {
  test(host+' skill command preserves the current-session tables and detailed file',t=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'context-invoke-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const env={...process.env,CODEX_HOME:dir,CLAUDE_CONFIG_DIR:dir,CLAUDE_PROJECT_DIR:dir,CODEX_THREAD_ID:id,CLAUDE_SESSION_ID:'wrong',CLAUDE_CODE_SESSION_ID:id};
    const plugin=path.join(root,'packages','epti-context-'+host);
    const skillDir=path.join(plugin,'skills','context');
    const skill=fs.readFileSync(path.join(skillDir,'SKILL.md'),'utf8');
    const command=skill.match(/node "([^"]+)" (report --host \w+)/);
    assert.match(skill,/user's language/);
    const script=path.resolve(skillDir,command[1].replace('$'+'{CLAUDE_PLUGIN_ROOT}',plugin));
    const args=[script,...command[2].split(' ')];
    const rows=[];
    let file;
    if (host==='codex') {
      file=path.join(dir,'sessions','rollout-test-'+id+'.jsonl');
      const db=new DatabaseSync(path.join(dir,'state_5.sqlite'));
      db.exec('create table threads (id text primary key, rollout_path text)');
      db.prepare('insert into threads values (?,?)').run(id,file);
      db.close();
      rows.push({type:'session_meta',payload:{id,cwd:dir,base_instructions:{text:'private prompt'}}});
      rows.push({type:'response_item',payload:{type:'function_call_output',output:'test'}});
      rows.push({type:'compacted',payload:{latest_token_usage_record:{usage:{input_tokens:0}}}});
    } else {
      file=path.join(dir,'projects',dir.replace(/[^a-zA-Z0-9]/g,'-'),id+'.jsonl');
      rows.push({type:'system',sessionId:id,cwd:dir,subtype:'compact_boundary',compactMetadata:{preTokens:0,postTokens:8954}});
    }
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
    const output=execFileSync(process.execPath,args,{cwd:dir,env,encoding:'utf8'});
    const artifact=output.match(/\[Full Markdown report\]\(<(.+)>\)/)[1];
    t.after(()=>fs.rmSync(path.dirname(artifact),{recursive:true,force:true}));
    const full=fs.readFileSync(artifact,'utf8');
    assert.equal((output.match(/^\| ---/gm)??[]).length,1);
    assert.match(output,/Estimated tokens/);
    const long=execFileSync(process.execPath,[...args,'--long'],{cwd:dir,env,encoding:'utf8'});
    const longFile=long.match(/\[Full Markdown report\]\(<(.+)>\)/)[1];
    t.after(()=>fs.rmSync(path.dirname(longFile),{recursive:true,force:true}));
    for (const body of [long,full]) {
      assert.match(body,/## Startup context[\s\S]*## Before each compaction[\s\S]*## Reduction priorities/);
      assert.match(body,/\| 1 \| 0 \|/);
      assert.doesNotMatch(body,/private prompt|rollout-test|12345678-1234|--cursor/);
    }
    if (host==='claude') {
      for (const body of [long,full]) assert.match(body,/\| 8,954 \|/);
    }
    assert.match(full,/## Component detail/);
    if (host==='codex') assert.match(full,/\| Before \| 1 \|.*tool output \| 4 \| 1 \|/);
    fs.writeFileSync(file,JSON.stringify(host==='codex'?{type:'session_meta',payload:{id:'foreign'}}:{type:'system',sessionId:'foreign'})+'\n');
    const mismatch=spawnSync(process.execPath,args,{cwd:dir,env,encoding:'utf8'});
    assert.notEqual(mismatch.status,0);
    assert.match(mismatch.stderr,/SOURCE_SCOPE_MISMATCH/);
  });
}

test('full Markdown includes boundaries beyond the model preview and reader page',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'context-history-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'selected.jsonl');
  fs.writeFileSync(file,'{"type":"compacted","payload":{}}\n'.repeat(1002));
  const result=execFileSync(process.execPath,[path.join(root,'src/context-watch.mjs'),'report','--long','--transcript',file],{encoding:'utf8'});
  const artifact=result.match(/\[Full Markdown report\]\(<(.+)>\)/)[1];
  t.after(()=>fs.rmSync(path.dirname(artifact),{recursive:true,force:true}));
  assert.match(result,/Showing eight boundaries/);
  assert.doesNotMatch(result,/\| 9 \| unknown/);
  const full=fs.readFileSync(artifact,'utf8');
  assert.match(full,/\| 1002 \| unknown/);
  assert.match(full,/Boundaries listed: 1002 of 1002/);
});

test('named instruction report counts visible post-compaction content without printing paths or counting references',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'context-files-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'selected.jsonl');
  const boundary={type:'system',subtype:'compact_boundary'};
  const instructions={type:'attachment',attachment:{type:'instructions',files:[
    {path:'/private/CLAUDE.md',content:'text'},{path:'C:\\private\\claude.md',content:'ok'},
    {path:'/private/MEMORY.md',content:'\u03bb'},{path:'/private/other.md',content:'private note'}]}};
  const reference={type:'attachment',attachment:{type:'compact_file_reference',filename:'/private/MEMORY.md'}};
  const nested={type:'attachment',attachment:{type:'nested_memory',content:{path:'/private/CLAUDE.md',content:'ok'}}};
  const restored={type:'attachment',attachment:{type:'file',content:{type:'text',file:{filePath:'/private/CODEX.md',content:'1234'}}}};
  const end={type:'assistant',message:{id:'done',usage:{input_tokens:12,output_tokens:1}}};
  const text='# AGENTS.md instructions for /private/project\n\n<INSTRUCTIONS>\n123\n</INSTRUCTIONS>';
  const codex={type:'compacted',payload:{replacement_history:[
    {type:'message',role:'user',content:[{type:'input_text',text}]},
    {type:'message',role:'user',content:[{type:'input_text',text:'I saw a MEMORY.md file'}]}]}};
  for(const [rows,checks] of [
    [[instructions,boundary,instructions,end,boundary,nested,reference,restored],[/CLAUDE\.md \| 6 \| 2 \/ 2 \| 8 \| 2/,/MEMORY\.md \| 2 \| 1 \/ 2 \| 2 \| 0.5/,/CODEX\.md \| unknown \| 1 \/ 2 \| 4 \| 1/]],
    [[codex,codex],[/AGENTS\.md \| unknown \| 2 \/ 2/]]
  ]){
    fs.writeFileSync(file,rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
    const output=execFileSync(process.execPath,[path.join(root,'src/context-watch.mjs'),'report','--long','--transcript',file],{encoding:'utf8'});
    const artifact=output.match(/\[Full Markdown report\]\(<(.+)>\)/)[1];
    t.after(()=>fs.rmSync(path.dirname(artifact),{recursive:true,force:true}));
    for(const body of [output,fs.readFileSync(artifact,'utf8')]){
      for(const check of checks)assert.match(body,check);
      assert.doesNotMatch(body,/private note|private\/project|other\.md/);
    }
  }
});

test('short report measures referenced request blocks, counts repeats and keeps content private',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'context-request-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'selected.jsonl');
  const key='a'.repeat(64), shape='b'.repeat(64), missing='c'.repeat(64);
  const secret='PRIVATE_PROMPT_CONTENT';
  const call={type:'tool_use',input:{value:secret}};
  const result={type:'tool_result',content:'x'.repeat(180)};
  const tools=[{name:'PRIVATE_TOOL',description:'x'.repeat(400)}];
  const request={type:'api-request',querySource:'repl_main_thread',shapeHash:shape,tail:[key],keep:0};
  const boundary={type:'system',subtype:'compact_boundary'};
  const rows=[{type:'api-request-shape',shapeHash:shape,shape:{tools,system:['private']}},
    {type:'api-request-blob',hash:key,message:{role:'user',content:[call,result]}},request,boundary,
    {...request,isSidechain:true,tail:[missing]}, {...request,querySource:'other',tail:[missing]},
    {...request,keep:1,tail:[key,missing]}];
  fs.writeFileSync(file,rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
  const text=execFileSync(process.execPath,[path.join(root,'src/context-watch.mjs'),'report','--transcript',file],{encoding:'utf8'});
  const artifact=text.match(/\[Full Markdown report\]\(<(.+)>\)/)[1];
  t.after(()=>fs.rmSync(path.dirname(artifact),{recursive:true,force:true}));
  assert.equal((text.match(/^\| ---/gm)??[]).length,1);
  for (const [group,obj] of [['tool definitions',tools],['tool calls',call],['tool results',result]]) {
    const n=Math.round(Buffer.byteLength(JSON.stringify(obj))/4);
    const detail=group==='tool definitions' ? '' : ' visible';
    assert.ok(text.includes('| '+group+' | '+n+' | '+n+detail+' |'));
  }
  assert.match(text,/partial request record/);
  assert.match(text,/Previously seen message entries in this request: 1/);
  for (const report of [text,fs.readFileSync(artifact,'utf8')]) assert.doesNotMatch(report,/PRIVATE_|a{64}/);
});

test('Codex short view distinguishes retained calls and results from another execution',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'context-retained-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'selected.jsonl');
  const records=[{type:'session_meta',payload:{id:'one',cwd:dir}},
    {type:'compacted',payload:{replacement_history:[{type:'function_call',arguments:'x'.repeat(80)},
      {type:'function_call_output',output:[{type:'output_text',text:'x'.repeat(400)}]}]}}];
  fs.writeFileSync(file,records.map(r=>JSON.stringify(r)).join('\n')+'\n');
  const text=execFileSync(process.execPath,[path.join(root,'src/context-watch.mjs'),'report','--transcript',file],{encoding:'utf8'});
  const artifact=text.match(/\[Full Markdown report\]\(<(.+)>\)/)[1];
  t.after(()=>fs.rmSync(path.dirname(artifact),{recursive:true,force:true}));
  assert.match(text,/tool calls \| No startup record \| 20/);
  assert.match(text,/tool results \| No startup record \| 100/);
  assert.doesNotMatch(text,/Previously seen message entries/);
});

test('short report distinguishes absent message blocks from incomplete references and missing phases', t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'context-missing-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'selected.jsonl');
  const shapeHash='c'.repeat(64), textKey='a'.repeat(64), toolKey='b'.repeat(64);
  const shape={type:'api-request-shape',shapeHash,shape:{tools:[],system:[]}};
  const blob=(hash,content)=>({type:'api-request-blob',hash,message:{content}});
  const request=(tail,keep=0)=>({type:'api-request',querySource:'repl_main_thread',shapeHash,tail,keep});
  const boundary={type:'system',subtype:'compact_boundary'};
  const base=[shape,blob(textKey,[{type:'text',text:'example'}]),blob(toolKey,[{type:'tool_use',input:{}}])];
  function run(rows) {
    fs.writeFileSync(file,rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
    const text=execFileSync(process.execPath,[path.join(root,'src/context-watch.mjs'),'report','--transcript',file],{encoding:'utf8'});
    const artifact=text.match(/\[Full Markdown report\]\(<(.+)>\)/)[1];
    t.after(()=>fs.rmSync(path.dirname(artifact),{recursive:true,force:true}));
    assert.doesNotMatch(text,/\| unknown \|/);
    return text;
  }
  for (const [first,expected] of [
    [request([textKey]),'0'], [request([textKey],1),'Earlier messages omitted'],
    [request([textKey,'d'.repeat(64)]),'Message reference unavailable'],
    [request(null),'Message list unavailable'],
    [{...request([textKey]),shapeHash:'e'.repeat(64)},'0'],
  ]) {
    const text=run([...base,first,boundary,request([toolKey])]);
    assert.ok(text.includes('| tool calls | '+expected+' |'),text);
  }
  assert.match(run([...base,request([textKey])]),/No compaction/);
});

test('long report measures exact report text across distinct compactions on both hosts',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'context-carry-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'selected.jsonl');
  const text='Engineering audit report\nFindings\n'+'PRIVATE_REPORT_BODY '.repeat(240);
  const ordinary='Routine conversation '.repeat(400);
  const entry=(role,value)=>({type:'message',role,content:[{type:'input_text',text:value}]});
  const retained=[entry('user',text),entry('user',text),entry('assistant',text+'x'),entry('user',ordinary)];
  const codex={type:'compacted',payload:{replacement_history:retained}};
  const boundary={type:'system',subtype:'compact_boundary'};
  const hash='a'.repeat(64);
  const blob={type:'api-request-blob',hash,message:{role:'user',content:[{type:'text',text}]}};
  const request={type:'api-request',querySource:'repl_main_thread',tail:[hash,hash],keep:0};
  function check(rows,expected,advice) {
    fs.writeFileSync(file,rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
    const output=execFileSync(process.execPath,[path.join(root,'src/context-watch.mjs'),'report','--long','--transcript',file],{encoding:'utf8'});
    const artifact=output.match(/\[Full Markdown report\]\(<(.+)>\)/)[1];
    t.after(()=>fs.rmSync(path.dirname(artifact),{recursive:true,force:true}));
    for(const report of [output,fs.readFileSync(artifact,'utf8')]){
      assert.ok(report.includes('## Repeated reports and submissions'));
      assert.ok(report.includes(expected),expected);
      assert.equal(report.includes('Start a fresh session with the handoff'),advice);
      assert.doesNotMatch(report,/PRIVATE_REPORT_BODY|a{64}/);
    }
  }
  const count=Buffer.byteLength(text).toLocaleString('en-US');
  check([codex],'Repeat appearances: 0.',false);
  const repeatedBytes=Buffer.byteLength(text)+Buffer.byteLength(ordinary);
  check([codex,codex],'Repeated visible bytes: '+repeatedBytes.toLocaleString('en-US')+'.',true);
  check([codex,codex],'Likely document bytes within repeats: '+count+'.',true);
  for(const plain of [new Intl.DateTimeFormat('tr',{dateStyle:'full'}).format(0),'Please discuss the audit report tomorrow.']){
    const message=plain+'\n'+ordinary;
    const sample={type:'compacted',payload:{replacement_history:[entry('user',message)]}};
    check([sample,sample],'Repeated visible bytes: '+Buffer.byteLength(message).toLocaleString('en-US')+'.',true);
    check([sample,sample],'Likely document bytes within repeats: 0.',true);
  }
  const edited={type:'compacted',payload:{replacement_history:[entry('user',text+'!')]}};
  check([codex,edited],'Repeat appearances: 0.',true);
  check([codex,edited],'trailing punctuation or spacing edits: '+Buffer.byteLength(text.trimEnd()).toLocaleString('en-US')+'.',true);
  check([blob,boundary,request,request,boundary,request],'Repeated visible bytes: '+count+'.',true);
  check([boundary,boundary],'Comparable evidence requires two visible snapshots.',false);
  check([boundary,request,boundary,request],'Visible snapshots: 0 of 2',false);
  const small=text.slice(0,800);
  const one={type:'compacted',payload:{replacement_history:[entry('user',small)]}};
  check([one,one],'Repeated visible bytes: 800.',false);
  const document='1. A\n2. B\n| A | B |\n| --- | --- |\n'+'x'.repeat(2500);
  const structured={type:'compacted',payload:{replacement_history:[entry('user',document)]}};
  check([structured,structured],'Distinct repeated blocks: 1.',false);
});

test('managed history scope and report storage apply before opening selected files',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'context-policy-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'session.jsonl');
  fs.writeFileSync(file,'{"type":"compacted","payload":{}}\n');
  const args=[path.join(root,'src/context-watch.mjs'),'report','--transcript',file];
  const env={...process.env,TEMP:dir,TMP:dir,TMPDIR:dir,EPTI_CONTEXT_REPORT_DAYS:'0'};
  const run=extra=>spawnSync(process.execPath,args,{cwd:dir,encoding:'utf8',env:{...env,...extra}});
  const short=run({});
  assert.equal(short.status,0,short.stderr);
  assert.match(short.stdout,/Report file storage disabled/);
  assert.deepEqual(fs.readdirSync(dir),['session.jsonl']);
  assert.equal(run({EPTI_CONTEXT_HISTORY:'active'}).status,64);
  assert.equal(run({EPTI_CONTEXT_REPORT_DAYS:'-1'}).status,64);
  const saved=run({EPTI_CONTEXT_REPORT_DAYS:'1'});
  const report=saved.stdout.match(/\[Full Markdown report\]\(<(.+)>\)/)[1];
  fs.utimesSync(report,new Date(0),new Date(0));
  const again=run({EPTI_CONTEXT_REPORT_DAYS:'1'});
  assert.equal(again.status,0,again.stderr);
  assert.ok(!fs.existsSync(report));
});

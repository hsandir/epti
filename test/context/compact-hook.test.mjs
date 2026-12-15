import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const plugin=fileURLToPath(new URL('../../packages/epti-context-claude/',import.meta.url));
test('installed Claude hook reports only a recent boundary from the active session',t=>{
  const temp=fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()),'context-hook-'));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const cwd=path.join(temp,'work');
  fs.mkdirSync(cwd);
  const id='12345678-1234-1234-1234-000000000001';
  const file=path.join(temp,'projects',cwd.replace(/[^a-zA-Z0-9]/g,'-'),id+'.jsonl');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const config=JSON.parse(fs.readFileSync(path.join(plugin,'hooks/hooks.json'),'utf8'));
  assert.deepEqual(Object.keys(config.hooks),['SessionStart']);
  const [entry]=config.hooks.SessionStart;
  assert.equal(entry.matcher,'compact');
  const script=entry.hooks[0].command.match(/^node "\$\{CLAUDE_PLUGIN_ROOT\}\/([^"]+)"$/)[1];
  const event={hook_event_name:'SessionStart',source:'compact',cwd,session_id:id,transcript_path:file};
  const boundary={type:'system',subtype:'compact_boundary',sessionId:id,cwd,timestamp:new Date().toISOString(),
    compactMetadata:{preTokens:42000,postTokens:0},content:'PRIVATE'};
  function run(payload, rows, extra={}) {
    fs.writeFileSync(file,rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
    const result=spawnSync(process.execPath,[path.join(plugin,script)],{cwd,env:{...process.env,CLAUDE_CONFIG_DIR:temp,
      CLAUDE_PROJECT_DIR:cwd,CLAUDE_CODE_SESSION_ID:id,...extra},input:JSON.stringify(payload),encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    assert.doesNotMatch(result.stdout,/PRIVATE|12345678/);
    return result.stdout && JSON.parse(result.stdout).systemMessage;
  }
  assert.match(run(event,[{data:'x'.repeat(2*1024*1024)},boundary]),/42,000.*0 tokens/);
  assert.match(run(event,[{...boundary,compactMetadata:{preTokens:123}}]),/123.*post.*pending/i);
  assert.doesNotMatch(run(event,[{...boundary,timestamp:'2020-01-01T00:00:00Z'}]),/42,000/);
  assert.doesNotMatch(run(event,[{...boundary,sessionId:'foreign'}]),/42,000/);
  const assistant={type:'assistant',sessionId:id,cwd,timestamp:new Date().toISOString(),message:{
    role:'assistant',model:'claude-sonnet-4-6',usage:{input_tokens:100,cache_read_input_tokens:50,cache_creation_input_tokens:10,output_tokens:9}}};
  assert.match(run(event,[boundary,assistant]),/Last recorded assistant request.*input 160 tokens, output 9 tokens.*boundary counts pending/);
  assert.equal(run({...event,source:'startup'},[boundary]),'');
  assert.equal(run({...event,agent_id:'child'},[boundary]),'');
  assert.equal(run(event,[boundary],{EPTI_CONTEXT_COMPACT_NOTICE:'off'}),'');
});

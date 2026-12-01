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
  test(host+' skill command selects only the current session and returns both tables and a detailed file',t=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'context-invoke-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const env={...process.env,CODEX_HOME:dir,CLAUDE_CONFIG_DIR:dir,CLAUDE_PROJECT_DIR:dir,CODEX_THREAD_ID:id,CLAUDE_SESSION_ID:id};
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
      rows.push({type:'system',sessionId:id,cwd:dir,subtype:'compact_boundary',compactMetadata:{preTokens:0}});
    }
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
    const output=execFileSync(process.execPath,args,{cwd:dir,env,encoding:'utf8'});
    const artifact=output.match(/\[Full Markdown report\]\(<(.+)>\)/)[1];
    t.after(()=>fs.rmSync(path.dirname(artifact),{recursive:true,force:true}));
    const full=fs.readFileSync(artifact,'utf8');
    for (const body of [output,full]) {
      assert.match(body,/## Startup context[\s\S]*## Before each compaction[\s\S]*## Reduction priorities/);
      assert.match(body,/\| 1 \| 0 \|/);
      assert.doesNotMatch(body,/private prompt|rollout-test|12345678-1234|--cursor/);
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
  const result=execFileSync(process.execPath,[path.join(root,'src/context-watch.mjs'),'report','--transcript',file],{encoding:'utf8'});
  const artifact=result.match(/\[Full Markdown report\]\(<(.+)>\)/)[1];
  t.after(()=>fs.rmSync(path.dirname(artifact),{recursive:true,force:true}));
  assert.match(result,/Showing eight boundaries/);
  assert.doesNotMatch(result,/\| 9 \| unknown/);
  const full=fs.readFileSync(artifact,'utf8');
  assert.match(full,/\| 1002 \| unknown/);
  assert.match(full,/Boundaries listed: 1002 of 1002/);
});

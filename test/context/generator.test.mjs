import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../scripts/build-codex.mjs', import.meta.url));
function setup(t) {
  const dir = fs.mkdtempSync(path.join(tmpdir(),'generator-'));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const write=(name,bytes) => {
    const file=path.join(dir,name);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,bytes);
  };
  write('scripts/build-codex.mjs',fs.readFileSync(script));
  write('skills/topic/SKILL.md','# Topic\n');
  write('epti-context/skills/context/SKILL.md','# Context\n');
  function build(args=[],inject) {
    return spawnSync(process.execPath,[...(inject?['--require',path.join(dir,'inject.cjs')]:[]),
      path.join(dir,'scripts/build-codex.mjs'),...args],{cwd:dir,encoding:'utf8'});
  }
  assert.equal(build().status,0);
  return {dir,write,build,at:name=>path.join(dir,name)};
}

test('check is read-only and reports both type transitions before writing either generated tree', t=>{
  const {write,build,at}=setup(t);
  fs.rmSync(at('skills/topic'),{recursive:true}); write('skills/topic','# Now a file\n');
  const old='epti-context/skills/context/SKILL.md';
  fs.unlinkSync(at(old)); write(old+'/chapter.md','# Now a directory\n');
  const before=build(['--check']);
  assert.equal(before.status,1);
  assert.match(before.stderr,/GENERATED_TYPE_MISMATCH.*codex\/skills\/topic/);
  assert.match(before.stderr,/GENERATED_TYPE_MISMATCH.*epti-context\/codex\/skills\/context\/SKILL.md/);
  assert.doesNotMatch(before.stderr,/EISDIR|ENOTDIR/);
  assert.ok(fs.statSync(at('codex/skills/topic')).isDirectory());
  assert.ok(fs.statSync(at('epti-context/codex/skills/context/SKILL.md')).isFile());
  write('codex/keep','outside');
  assert.equal(build().status,0);
  assert.equal(build(['--check']).status,0);
  assert.equal(fs.readFileSync(at('codex/keep'),'utf8'),'outside');
});

test('an interrupted publication cannot pass check and the next builder verifies and finishes the generation',t=>{
  const {at,write,build}=setup(t);
  write('skills/topic/SKILL.md','# New topic\n');
  write('epti-context/skills/context/SKILL.md','# New context\n');
  write('inject.cjs',`const fs=require('node:fs'), path=require('node:path');
    const move=fs.renameSync;
    fs.renameSync=(a,b)=>{const r=move(a,b); if(a===path.resolve('epti-context/codex/skills')) process.exit(83); return r;};`);
  assert.equal(build([],true).status,83);
  assert.equal(build(['--check']).status,1);
  assert.equal(build().status,0);
  assert.equal(build(['--check']).status,0);
  assert.equal(fs.readFileSync(at('epti-context/codex/skills/context/SKILL.md'),'utf8'),'# New context\n');
});

test('foreign entries in interrupted staging are preserved', t=>{
  const {at,write,build}=setup(t);
  write('skills/topic/SKILL.md','# New topic\n');
  write('inject.cjs',`const fs=require('node:fs'),path=require('node:path');const move=fs.renameSync;
    fs.renameSync=(a,b)=>{ const r=move(a,b); if(a===path.resolve('codex/skills')) process.exit(83); return r; };`);
  assert.equal(build([],true).status,83);
  write('.epti-codex-transaction/keep','not generated');
  assert.notEqual(build().status,0);
  assert.equal(fs.readFileSync(at('.epti-codex-transaction/keep'),'utf8'),'not generated');
  assert.equal(fs.existsSync(at('codex/skills')),false);
});

test('a link in the second source refuses the first target before either generation is staged',t=>{
  const {at,write,build}=setup(t);
  write('skills/topic/SKILL.md','# Pending change\n');
  write('elsewhere/keep','private');
  fs.symlinkSync(at('elsewhere'),at('epti-context/skills/context/linked'),'junction');
  assert.equal(build().status,2);
  assert.equal(fs.readFileSync(at('codex/skills/topic/SKILL.md'),'utf8'),'# Topic\n');
  assert.equal(fs.readFileSync(at('elsewhere/keep'),'utf8'),'private');
});

test('a second builder cannot recover or replace a live generation',async t=>{
  const {at,write,build,dir}=setup(t);
  write('skills/topic/SKILL.md','# Concurrent change\n');
  write('inject.cjs',`const fs=require('node:fs'),path=require('node:path');const move=fs.renameSync;
    fs.renameSync=(a,b)=>{if(a===path.resolve('codex/skills')){
      process.stdout.write('held\\n');
      const end=Date.now()+5000;
      while(!fs.existsSync('resume') && Date.now()<end) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10);
    } return move(a,b);};`);
  const first=spawn(process.execPath,['--require',at('inject.cjs'),at('scripts/build-codex.mjs')],{cwd:dir,stdio:['ignore','pipe','pipe']});
  const exited=once(first,'close');
  await once(first.stdout,'data');
  try {
    assert.equal(build(['--check']).status,1);
    assert.equal(build().status,2);
  } finally { write('resume','1'); }
  assert.equal((await exited)[0],0);
  assert.equal(build(['--check']).status,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../',import.meta.url));
const fixture = path.join(root,'epti-context/test/fixtures/codex-headroom.jsonl');
test('each Context package runs from its own installation with a separate working directory', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'context-package-'));
  t.after(() => fs.rmSync(tmp,{recursive:true,force:true}));
  for (const host of ['codex','claude']) {
    const target = path.join(tmp,'package '+host+' \u0130');
    fs.cpSync(path.join(root,'packages','epti-context-'+host),target,{recursive:true});
    const manifest = JSON.parse(fs.readFileSync(path.join(target,'.'+host+'-plugin','plugin.json')));
    assert.equal(manifest.name,'epti-context');
    const other = host === 'codex' ? 'claude' : 'codex';
    assert.ok(!fs.existsSync(path.join(target,'.'+other+'-plugin')));
    const dir = path.join(target,'skills/context');
    const skill = fs.readFileSync(path.join(dir,'SKILL.md'),'utf8');
    const script = host === 'codex' ? path.resolve(dir,skill.match(/node "([^"]+context-watch\.mjs)"/)[1]) :
      path.join(target,'runtime/context-watch.mjs');
    assert.equal(path.relative(target,script),path.join('runtime','context-watch.mjs'));
    const result = execFileSync(process.execPath,[script,'report','--transcript',fixture,'--view','model','--format','json','--footprint','epti'],{cwd:tmp,encoding:'utf8'});
    const page = JSON.parse(result);
    assert.equal(page.source.boundary_count,1);
    assert.equal(page.measurement_overhead_bytes,Buffer.byteLength(result));
    assert.ok(page.records.some(row=>row.kind==='usage' && row.data.input_tokens>0));
    const passive = spawnSync(process.execPath,[script],{cwd:tmp, input:'not a grant',encoding:'utf8',timeout:2000});
    assert.equal(passive.status,0);
    assert.equal(passive.stdout+passive.stderr,'');
  }
});

test('generated source, schemas and both independent installs match the current inputs', () => {
  execFileSync(process.execPath,[path.join(root,'scripts/build-context-packages.mjs'),'--check']);
});

test('Context build recovers its previous generation and preserves unowned files', t => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(),'context-build-'));
  t.after(() => fs.rmSync(work,{recursive:true,force:true}));
  for (const entry of ['epti-context','src','packaging','schemas','LICENSE']) {
    fs.cpSync(path.join(root,entry),path.join(work,entry),{recursive:true});
  }
  fs.mkdirSync(path.join(work,'scripts'));
  const builder = path.join(work,'scripts/build-context-packages.mjs');
  fs.copyFileSync(path.join(root,'scripts/build-context-packages.mjs'),builder);
  fs.copyFileSync(path.join(root,'scripts/package-trees.mjs'),path.join(work,'scripts/package-trees.mjs'));
  const build = (...args) => spawnSync(process.execPath,[builder,...args],{encoding:'utf8'});
  assert.equal(build().status,0);
  const artifact = path.join(work,'packages/epti-context-codex');
  const generation = fs.readFileSync(path.join(artifact,'context-generation.json'));
  fs.renameSync(artifact,artifact+'.previous');
  assert.notEqual(build('--check').status,0);
  assert.equal(build().status,0);
  assert.deepEqual(fs.readFileSync(path.join(artifact,'context-generation.json')),generation);
  const sentinel = path.join(artifact,'note.txt');
  fs.writeFileSync(sentinel,'user data');
  assert.notEqual(build('--check').status,0);
  assert.notEqual(build().status,0);
  assert.equal(fs.readFileSync(sentinel,'utf8'),'user data');
});

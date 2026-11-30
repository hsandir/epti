// Local fixture probe. Include startup in child wall time and record native peak RSS.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { assessMandatoryScope } from '../src/core/decision.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'epti-probe-'));
const report = {node:process.versions.node,platform:process.platform,release:os.release(),
  logicalCPUs:os.cpus().length,memoryBytes:os.totalmem(),cache:'uncontrolled',samples:{}};
const count = 30;
function measure(name, run) {
  const samples = [];
  for (let i = 0; i < count; i++) {
    const start = performance.now();
    const peakKiB = run();
    samples.push({ms:performance.now()-start,peakKiB});
  }
  const times = samples.map(sample => sample.ms).sort((a,b) => a-b);
  report.samples[name] = {p50Ms:times[Math.ceil(count*0.5)-1],p95Ms:times[Math.ceil(count*0.95)-1],
    peakKiB:Math.max(...samples.map(sample => sample.peakKiB)),samples};
}
try {
  const probe = path.join(tmp,'observe.cjs');
  fs.writeFileSync(probe,"if (require('node:worker_threads').isMainThread) process.on('exit', () => require('node:fs').writeSync(3,String(process.resourceUsage().maxRSS)));");
  function child(args, check) {
    const result = spawnSync(process.execPath,['--require',probe,...args],{
      cwd:tmp,input:'',encoding:'utf8',timeout:30000,stdio:['pipe','pipe','pipe','pipe'],
    });
    assert.equal(result.status,0,result.stderr);
    check(result.stdout);
    const peak = Number(result.output[3]);
    assert.ok(Number.isSafeInteger(peak) && peak > 0 && peak * 1024 <= os.totalmem());
    return peak;
  }
  const claims = Array.from({length:100},() => ({applicability:'applicable',observations:Array(10).fill('support')}));
  measure('pureQualifiedObservations',() => {
    assert.equal(assessMandatoryScope({authority:'known',inventory:'closed',claims,contractGaps:[]}).verdict,'supported');
    return process.resourceUsage().maxRSS;
  });
  for (const host of ['codex','claude']) {
    const context = path.join(root,'packages','epti-context-'+host,'runtime/context-watch.mjs');
    measure(host+'Passive',() => child([context],out => assert.equal(out,'')));
    const args = [context,'report','--transcript',path.join(root,'epti-context/test/fixtures/codex-headroom.jsonl'),'--view','model','--format','json'];
    measure(host+'Explicit',() => child(args,out => assert.equal(JSON.parse(out).source.boundary_count,1)));
  }
  console.log(JSON.stringify(report));
} finally { fs.rmSync(tmp,{recursive:true,force:true}); }

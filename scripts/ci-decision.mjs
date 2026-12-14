// Evaluate this checkout's fixed package checks. A CI exit code applies only to that run.
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { assessMandatoryScope } from '../src/core/decision.mjs';

const cwd=fileURLToPath(new URL('../',import.meta.url));
// Test fixtures bind to a canonical path. Windows can supply a short TEMP alias.
const temp=realpathSync.native(process.env.RUNNER_TEMP || tmpdir());
const env={...process.env,TEMP:temp,TMP:temp,TMPDIR:temp};
const checks=[
  ['codex skills','scripts/build-codex.mjs','--check'],
  ['main packages','scripts/build-main-packages.mjs','--check'],
  ['context packages','scripts/build-context-packages.mjs','--check'],
  ['controls','scripts/check-controls.mjs'],
  ['regressions','--test','test/core/*.test.mjs','test/context/*.test.mjs'],
];
const claims=[];
for (const [name,...args] of checks) {
  const run=spawnSync(process.execPath,args,{cwd,env,stdio:'inherit',timeout:180000});
  const observation=run.status===0 ? 'support' : run.status===null ? 'missing' : 'refute';
  console.log(name,observation);
  claims.push({applicability:'applicable',observations:[observation]});
}
const result=assessMandatoryScope({authority:'known',inventory:'closed',claims,contractGaps:[]});
console.log(JSON.stringify({scope:'package checks',revision:process.env.GITHUB_SHA??null,...result}));
process.exitCode=result.verdict==='supported' ? 0 : result.verdict==='not_supported' ? 2 : 3;

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { publish, walk } from './package-trees.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const checking = process.argv.length === 3 && process.argv[2] === '--check';
if (!checking && process.argv.length !== 2) throw new Error('Use --check or no arguments');
const read = name => fs.readFileSync(path.join(root,name));
const lf = bytes => Buffer.from(bytes.toString('utf8').replaceAll('\r\n','\n'));
const plans = new Map();
for (const host of ['claude','codex']) {
  const dir = '.' + host + '-plugin';
  const manifest = JSON.parse(read(dir + '/plugin.json'));
  const files = new Map();
  if (host === 'codex') manifest.skills = './skills/';
  else {
    files.set(dir + '/icon.png', read(dir + '/icon.png'));
    for (const name of ['hooks/hooks.json','hooks/policy-edit.mjs']) files.set(name,lf(read(name)));
  }
  files.set(dir + '/plugin.json', Buffer.from(JSON.stringify(manifest,null,2) + '\n'));
  for (const name of ['LICENSE','PRIVACY.md']) files.set(name,lf(read(name)));
  files.set('README.md',lf(read('packaging/main-README.md')));
  for (const name of ['runtime/epti.mjs','src/shared/strict-json.mjs','src/core/rules.mjs',
    'src/core/decision.mjs','src/core/report.mjs','src/core/views.mjs','src/core/prepare.mjs','src/core/local-contract.mjs','src/core/parity.mjs','src/core/attestation.mjs','src/core/state.mjs',
    'schemas/decision-payload.schema.json','schemas/decision.schema.json']) files.set(name,lf(read(name)));
  const source = host === 'codex' ? 'codex/skills' : 'skills';
  for (const [name, bytes] of walk(path.join(root,source))) {
    let text = lf(bytes).toString();
    if (host === 'codex') text = text.replaceAll('../../../runtime/', '../../runtime/')
      .replaceAll('../../../.codex-plugin/', '../../.codex-plugin/');
    files.set('skills/' + name, Buffer.from(text));
  }
  plans.set('packages/epti-' + host,files);
}
publish(plans,checking,'package-generation.json');
console.log((checking ? 'Verified' : 'Built') + ' both main EPTI packages.');

import fs from 'node:fs';
import path from 'node:path';
import { digest, fields, hash, readBounded, requireValue } from '../shared/strict-json.mjs';
import { inspectSubject } from './local-contract.mjs';

// Discovery reads only explicitly selected files. This module never evaluates
// a manifest script or imports a test from the project being reviewed.
export function prepareRecipe(binding, task, selection) {
  fields(selection,['key','testFile','testName'],['inputs']);
  requireValue(typeof selection.testName === 'string' && /^[\w .:-]{1,100}$/.test(selection.testName));
  requireValue(typeof selection.testFile === 'string' && /\.test\.(?:mjs|cjs|js)$/.test(selection.testFile));
  const inputs = selection.inputs ?? [];
  requireValue(Array.isArray(inputs) && inputs.length <= 24 && new Set(inputs).size === inputs.length);
  const row = task.contract.assertions.find(item => item.key === selection.key && item.kind === 'test_assertion');
  requireValue(row,'INVALID_INPUT');
  const files = [...new Set([row.file,selection.testFile,...inputs])].sort();
  const dependencies = files.map(file => ({file,digest:inspectSubject(binding,{file})}));
  const nodePath = fs.realpathSync.native(process.execPath);
  const reporterDigest = hash(readBounded(nodePath,256 * 1024 * 1024));
  const argv = ['--test','--test-reporter=tap','--test-name-pattern','^' + selection.testName.replaceAll('.','\\.') + '$',
    path.join(binding.root,selection.testFile)];
  return { selection:{...selection,inputs}, inputsDigest:digest({argv,dependencies,assertion:row.key}),subjectDigest:row.sha256,
    reporterDigest, environmentDigest:digest([process.platform,process.arch,process.versions.node]),
    executable:nodePath,argv, effects:['read_project','spawn_child','unqualified_test_effects'], authorization:'execution_grant_required' };
}

export function registerRecipe(binding,task,selection) {
  const plan = prepareRecipe(binding,task,selection);
  const recipes = (task.recipes ?? []).filter(item => item.selection.key !== selection.key);
  const { selection:source, inputsDigest, reporterDigest, environmentDigest } = plan;
  return {...task, recipes:[...recipes,{selection:source,inputsDigest,reporterDigest,environmentDigest}],
    imports:(task.imports ?? []).filter(item => item.assertion !== selection.key)};
}

export function verifyRegisteredRecipe(binding,task,receipt) {
  const recipe = (task.recipes ?? []).find(item => item.selection.key === receipt.assertion);
  requireValue(recipe,'RECIPE_UNREGISTERED');
  const plan = prepareRecipe(binding,task,recipe.selection);
  for (const key of ['inputsDigest','reporterDigest','environmentDigest']) {
    requireValue(recipe[key] === plan[key] && receipt[key] === plan[key],'CONTRACT_CHANGED');
  }
}

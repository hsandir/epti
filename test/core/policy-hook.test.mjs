import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const plugin = fileURLToPath(new URL('../../packages/epti-claude/', import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(plugin, 'hooks/hooks.json'))).hooks;

test('Claude requires an observed policy or profile before native edits in each main session', t => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'epti-policy-test-'));
  t.after(() => fs.rmSync(data, { recursive: true, force: true }));
  function fire(event, name, fields = {}, env = {}) {
    const entry = config[event]?.find(e => new RegExp(e.matcher ?? '').test(name));
    assert.ok(entry, event + ' should match ' + name);
    const hook = entry.hooks[0];
    const run = spawnSync(process.execPath, [hook.args[0].replace('${CLAUDE_PLUGIN_ROOT}', plugin)], {
      env: { ...process.env, EPTI_POLICY_EDIT_CHECK: '', CLAUDE_PLUGIN_DATA: data, ...env }, encoding: 'utf8',
      input: JSON.stringify({ session_id: 'session-one', hook_event_name: event, tool_name: name, ...fields })
    });
    assert.equal(run.status, 0, run.stderr);
    return run.stdout.trim() ? JSON.parse(run.stdout) : {};
  }
  const edit = fields => fire('PreToolUse', 'Edit', fields);
  const deny = output => assert.equal(output.hookSpecificOutput?.permissionDecision, 'deny');
  const skill = (name, fields) => fire('PostToolUse', 'Skill', { tool_input: { skill: name }, ...fields });
  deny(edit());
  skill('epti:audit');
  skill('epti:policy', {agent_id:'sub'});
  deny(edit());
  skill('epti:policy');
  assert.deepEqual(edit(), {});
  deny(edit({session_id:'another-session'}));
  fire('SessionEnd', '', {});
  deny(edit());
  fire('UserPromptExpansion', 'epti:fast', {command_name:'epti:fast', command_source:'plugin', expansion_type:'slash_command'});
  assert.deepEqual(fire('PreToolUse', 'NotebookEdit'), {});
  assert.deepEqual(edit({session_id:'another-session', agent_id:'sub'}), {});
  assert.deepEqual(fire('PreToolUse', 'Write', {session_id:'another-session'}, {EPTI_POLICY_EDIT_CHECK:'off'}), {});
  assert.ok(!config.PreToolUse.some(e => new RegExp(e.matcher).test('Read')));
});

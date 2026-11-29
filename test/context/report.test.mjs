import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const script = path.join(root, 'epti-context/scripts/context-watch.mjs');
const fixtures = path.join(root, 'epti-context/test/fixtures');
const chosen = path.join(fixtures, 'claude-growth.jsonl');
function run(args, options = {}) {
  const env = { ...process.env };
  delete env.CLAUDE_SESSION_ID;
  delete env.CODEX_THREAD_ID;
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 5000, env, ...options });
}
function page(args) {
  const result = run(['report', '--format', 'json', ...args]);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('selected report preserves measured counts and the privacy boundary', () => {
  const value = page(['--transcript', chosen, '--view', 'model']);
  assert.equal(value.scope_status, 'unbound_local_file');
  assert.equal(value.output_destination, 'model_visible_tool');
  assert.equal(value.automation.status, 'unqualified');
  assert.equal(value.source.selected_count, 1);
  assert.equal(value.source.boundary_count, 2);
  assert.equal(value.records[0].kind,'summary');
  assert.equal(value.records[0].data.last_boundary_number,2);
  const next = page(['--transcript',chosen,'--view','model','--cursor',value.next_cursor]);
  assert.ok(next.records.some(row => row.kind === 'boundary'));
  assert.doesNotMatch(JSON.stringify(value), /fixture|CLAUDE\.md|invoked_skills.*content/i);
  assert.ok(Buffer.byteLength(JSON.stringify(value)) < 4096);
});

test('unqualified hook never opens a transcript or waits for stdin', () => {
  const result = run([], {input: JSON.stringify({source:'compact',transcript_path: chosen})});
  assert.deepEqual([result.status,result.stdout,result.stderr],[0,'','']);
});

test('missing session, invalid options and unauthorized comparisons are explicit', () => {
  for (const [args, code] of [
    [[], 'SESSION_UNAVAILABLE'],
    [['--transcript',chosen,'--window','Infinity'],'INVALID_INPUT'],
    [['--transcript',chosen,'--transcript',chosen],'INVALID_INPUT'],
    [['--transcript',chosen,'--periods','x=2026-01-01'],'INVALID_INPUT'],
    [['--transcript',chosen,'--compare','--transcript',chosen],'SESSION_AMBIGUOUS'],
    [['--transcript',chosen,'--host','codex'],'SOURCE_SCOPE_MISMATCH'],
  ]) {
    const result = run(['report',...args]);
    assert.notEqual(result.status, 0, args.join(' '));
    assert.match(result.stderr,new RegExp(code));
    assert.ok(!result.stderr.includes(chosen));
  }
});

test('footprint and unavailable continuity keep the selected session report usable', () => {
  const value = page(['--transcript', chosen, '--footprint','epti','--continuity','task','--projection','-']);
  assert.equal(value.continuity.status,'unavailable');
  assert.ok(value.records.some(row => row.kind === 'footprint'));
  assert.equal(value.source.selected_count,1);
});

test('small pages resume at the next boundary and refuse changed source', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'context-page-'));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const file = path.join(dir,'selected.jsonl');
  const line = JSON.stringify({type:'system',subtype:'compact_boundary',timestamp:'2026-11-10T00:00:00Z',compactMetadata:{trigger:'auto',preTokens:300}});
  fs.writeFileSync(file,(line+'\n').repeat(42));
  const args = ['--transcript',file,'--view','model'];
  const first = page(args);
  assert.ok(first.next_cursor);
  const second = page([...args,'--cursor',first.next_cursor]);
  assert.notEqual(first.records[0].number,second.records[0].number);
  fs.appendFileSync(file,line+'\n');
  const stale = run(['report',...args,'--cursor',first.next_cursor]);
  assert.match(stale.stderr,/CURSOR_SOURCE_CHANGED/);
});

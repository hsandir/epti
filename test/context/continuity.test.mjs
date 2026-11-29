import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { readProjection } from '../../src/core/bridge.mjs';
import { readContinuity } from '../../src/context/continuity.mjs';

const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const digest = 'a'.repeat(64);
const ref = n => ({ id: id(n), revision: 2, digest });
const start = Date.UTC(2026, 0, 1);
const iso = offset => new Date(start + offset).toISOString();
const fields = ['obligationId', 'receiptRefs', 'availability', 'validity', 'freshness', 'evaluatedAt', 'reason'];

function fixture(count = 1) {
  const request = { projectId: id(1), taskId: id(2), revision: 4,
    scopeRef: { scopeId: id(3), revision: 7 }, grantRef: 'grant-1', allowlist: fields, deadline: start + 2000 };
  const selection = { projectId: id(1), host: 'codex', sessionId: 's1', contextEpoch: 'e2', boundaryId: 'b3' };
  const obligationIds = Array.from({ length: count }, (_, i) => id(100 + i));
  const grant = { ...request, recipient: 'local_user_ui', selection, active: true,
    issuedAt: iso(-100), expiresAt: iso(3000), policyDigest: digest, authorityRef: 'authority-1',
    obligationIds, receiptRefs: [ref(50)] };
  const snapshot = { schemaVersion: 1, projectId: request.projectId, taskId: request.taskId,
    taskRevision: request.revision, scopeRef: request.scopeRef, selection, policyDigest: digest,
    authorityRef: grant.authorityRef, issuedAt: iso(-10), expiresAt: iso(2500), origin: 'local',
    inventoryComplete: true, obligations: obligationIds.map(obligationId => ({
      obligationId, accepted: true, open: true, receiptRefs: [ref(50), ref(51)], availability: 'available',
      validity: 'valid', freshness: 'stale', evaluatedAt: iso(-20), reason: 'EVIDENCE_STALE',
      command: 'PRIVATE BODY', transcript: 'PRIVATE BODY' })) };
  const trace = [];
  const host = { recipient: 'local_user_ui', selection, now: () => start,
    resolveGrant: () => { trace.push('resolve'); return grant; },
    readSnapshot: () => { trace.push('snapshot'); return snapshot; } };
  return { request, grant, snapshot, host, trace };
}

test('recipient, task, scope, selection, active interval, and field intersection gate every open', async () => {
  for (const change of [
    f => { delete f.host.resolveGrant; }, f => { f.host.recipient = 'model_visible_tool'; },
    f => { f.grant.recipient = f.host.recipient = 'unknown'; },
    f => { f.grant.active = false; }, f => { f.grant.expiresAt = iso(0); },
    f => { f.grant.issuedAt = iso(60000); }, f => { f.request.deadline = start; },
    f => { f.request.scopeRef = { ...f.request.scopeRef, revision: 3 }; }, f => { delete f.request.scopeRef; },
    f => { f.host.selection = { ...f.host.selection, contextEpoch: 'older' }; },
    f => { f.host.selection = { ...f.host.selection, sessionId: 'other' }; },
    f => { f.host.selection = { ...f.host.selection, boundaryId: 'other' }; },
    f => { f.request.revision++; }, f => { f.request.projectId = id(4); }, f => { f.request.taskId = id(4); },
    f => { f.request.grantRef = 'foreign'; }, f => { f.request.allowlist = ['transcript']; },
  ]) {
    const f = fixture();
    change(f);
    for (const projection of [undefined, '-', '/never/open']) {
      const result = await readContinuity({ ...f.request, projection }, {
        ...f.host, get stdin() { f.trace.push('stdin'); assert.fail('unauthorized stdin access'); },
        fs: { lstat: () => { f.trace.push('file'); } },
      });
      assert.equal(result.status, 'unavailable');
      assert.deepEqual(f.trace.filter(x => x !== 'resolve'), []);
    }
  }
});

test('local snapshot yields separate evidence states and only exact permitted receipt refs', async () => {
  const { request, grant, host, trace } = fixture();
  request.allowlist = [...fields, 'command', 'transcript'];
  const core = await readProjection(request, host);
  assert.equal(core.status, 'available');
  assert.deepEqual(core.projection.scopeRef, request.scopeRef);
  assert.deepEqual(core.projection.obligations[0].receiptRefs, grant.receiptRefs);
  const report = await readContinuity(request, host);
  assert.equal(report.task_revision, 4);
  assert.deepEqual(report.scope_ref, { scope_id: id(3), revision: 7 });
  assert.deepEqual(report.obligations[0], { obligation_id: id(100), receipt_refs: [ref(50)],
    availability: 'available', validity: 'valid', freshness: 'stale', evaluated_at: iso(-20), reason: 'EVIDENCE_STALE' });
  assert.ok(!JSON.stringify(report).includes('PRIVATE'));
  assert.ok(trace.indexOf('resolve') < trace.indexOf('snapshot'));
  grant.allowlist = ['freshness'];
  assert.deepEqual((await readContinuity(request, host)).obligations, [{ freshness: 'stale' }]);
});

test('snapshot mismatches, expired source, malformed refs and incompatible schema fail closed', async () => {
  for (const change of [
    s => { s.scopeRef = { ...s.scopeRef, scopeId: id(9) }; }, s => { s.taskRevision++; },
    s => { s.authorityRef = 'foreign'; }, s => { s.policyDigest = 'e'.repeat(64); },
    s => { s.selection = { ...s.selection, host: 'other' }; }, s => { s.expiresAt = iso(-1); },
    s => { s.issuedAt = iso(60000); }, s => { s.schemaVersion = 2; },
    s => { s.obligations[0].receiptRefs = ['short-alias']; },
  ]) {
    const { request, host, snapshot } = fixture();
    change(snapshot);
    assert.equal((await readProjection(request, host)).status, 'unavailable');
  }
});

test('a changed selected file is rejected before the first content read and the descriptor is closed', async () => {
  const { request, host, trace } = fixture();
  const status = ino => ({ ino, dev: 1n, nlink: 1n, size: 100n, mtimeNs: 3n, ctimeNs: 4n, isFile: () => true });
  host.fs = {
    realpath: async path => path, lstat: async () => status(1n),
    open: async () => ({ stat: async () => status(2n), read: () => trace.push('read'), close: () => trace.push('close') }),
  };
  assert.equal((await readContinuity({ ...request, projection: 'selected' }, host)).status, 'unavailable');
  assert.ok(!trace.includes('read'));
  assert.ok(trace.includes('close'));
});

test('revoking the grant after opening a file or while waiting for stdin prevents the next byte read', async () => {
  const { request, host, grant, trace } = fixture();
  const stat = { ino: 1n, dev: 1n, nlink: 1n, size: 3n, mtimeNs: 0n, ctimeNs: 0n, isFile: () => true };
  host.fs = {
    realpath: async path => path, lstat: async () => stat,
    open: async () => {
      grant.active = false;
      return { stat: async () => stat, read: () => trace.push('file-read'), close: () => trace.push('close') };
    },
  };
  const file = await readContinuity({ ...request, projection: 'selected' }, host);
  assert.equal(file.reason, 'GRANT_UNAVAILABLE');
  assert.deepEqual(trace.filter(x => x !== 'resolve'), ['close']);
  grant.active = true;
  const stdin = new Readable({ read() { grant.active = false; this.push(Buffer.from('abc')); this.push(null); } });
  const stream = await readContinuity({ ...request, projection: '-' }, { ...host, stdin });
  assert.equal(stream.reason, 'GRANT_UNAVAILABLE');
  assert.equal(stdin.readableLength, 3);
  stdin.destroy();
});

test('a stalled resolver and a silent stdin return by deadline without a later protected read', async () => {
  const { request, host, trace, grant } = fixture();
  request.deadline = start + 30;
  let resume;
  const waiting = readProjection(request, { ...host, resolveGrant: () => new Promise(done => { resume = done; }) });
  assert.equal((await waiting).reason, 'DEADLINE_EXCEEDED');
  resume(grant);
  await new Promise(done => setImmediate(done));
  assert.ok(!trace.includes('snapshot'));
  const stdin = new Readable({ read() {} });
  const silent = await readContinuity({ ...request, projection: '-' }, { ...host, stdin });
  assert.equal(silent.reason, 'DEADLINE_EXCEEDED');
  assert.equal(stdin.listenerCount('readable'), 0);
  stdin.destroy();
});

test('byte cap trims whole obligations without pretending the accepted inventory is closed', async () => {
  const { request, host, grant, snapshot } = fixture(5);
  grant.receiptRefs = Array.from({ length: 45 }, (_, i) => ref(400 + i));
  for (const item of snapshot.obligations) item.receiptRefs = grant.receiptRefs;
  const report = await readContinuity(request, host);
  assert.equal(report.status, 'available');
  assert.equal(report.truncation.truncated, true);
  assert.equal(report.truncation.total_count, 5);
  assert.ok(report.truncation.included_count > 0 && report.truncation.included_count < 5);
  assert.ok(Buffer.byteLength(JSON.stringify(report)) <= 16384);
});

test('scope of a pinned digest includes the trusted local snapshot bytes', async () => {
  const { request, host, grant, snapshot } = fixture();
  const bytes = Buffer.from(JSON.stringify(snapshot));
  grant.snapshotDigest = createHash('sha256').update(bytes).digest('hex');
  host.readSnapshot = () => bytes;
  assert.equal((await readProjection(request, host)).status, 'available');
  host.readSnapshot = () => Buffer.concat([bytes, Buffer.from(' ')]);
  assert.equal((await readProjection(request, host)).reason, 'SNAPSHOT_INTEGRITY');
});

test('delivery rechecks authorization and the deadline after snapshot acquisition', async () => {
  for (const mode of ['revoke', 'expire', 'deadline', 'withdraw-field', 'change-binding']) {
    const { request, grant, host, snapshot } = fixture();
    host.readSnapshot = () => {
      if (mode === 'revoke') grant.active = false;
      if (mode === 'expire') grant.expiresAt = iso(0);
      if (mode === 'deadline') host.now = () => request.deadline;
      if (mode === 'withdraw-field') grant.allowlist = ['availability'];
      if (mode === 'change-binding') host.selection = { ...host.selection, sessionId: 'changed' };
      return snapshot;
    };
    assert.equal((await readProjection(request, host)).status, 'unavailable');
  }
});

test('closed, unaccepted and unauthorized IDs never contribute to counts, truncation is explicit', async () => {
  const { request, host, grant, snapshot } = fixture(23);
  snapshot.obligations[0].accepted = false;
  snapshot.obligations[1].open = false;
  grant.obligationIds = grant.obligationIds.slice(1, -2);
  const report = await readContinuity(request, host);
  assert.deepEqual(report.truncation, { truncated: true, included_count: 16, total_count: 19 });
  assert.equal(report.obligations[0].obligation_id, id(102));
  assert.ok(Buffer.byteLength(JSON.stringify(report)) <= 16384);
  snapshot.inventoryComplete = false;
  assert.equal((await readContinuity(request, host)).truncation.total_count, null);
});

test('file and stdin have identical binding, integrity, origin and input size checks', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'continuity-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'input.json');
  for (const mode of ['valid', 'foreign', 'oversize', 'badDigest']) {
    const { request, grant, host, snapshot, trace } = fixture();
    if (mode === 'foreign') snapshot.taskId = id(4);
    snapshot.origin = 'verified_external';
    snapshot.obligations[0].freshness = 'current';
    const data = JSON.stringify(snapshot) + (mode === 'oversize' ? ' '.repeat(16384) : '');
    grant.snapshotDigest = mode === 'badDigest' ? digest : createHash('sha256').update(data).digest('hex');
    await writeFile(path, data);
    const file = await readContinuity({ ...request, projection: path }, host);
    const stdin = await readContinuity({ ...request, projection: '-' }, { ...host, stdin: Readable.from([Buffer.from(data)], { objectMode: false }) });
    assert.deepEqual(file, stdin);
    assert.ok(!trace.includes('snapshot'));
    if (mode !== 'valid') { assert.equal(file.status, 'unavailable'); continue; }
    assert.equal(file.origin, 'declared/unverified');
    assert.equal(file.obligations[0].validity, 'unknown');
    assert.equal(file.obligations[0].freshness, 'unknown');
  }
});

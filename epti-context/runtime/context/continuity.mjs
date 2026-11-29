import * as fs from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve, relative } from 'node:path';
import { BridgeError, PROJECTION_BYTES, readProjection } from '../core/bridge.mjs';

function check(condition, reason = 'SOURCE_UNAVAILABLE') {
  if (!condition) throw new BridgeError(reason);
}
function sameFile(a, b) {
  return a.isFile() && b.isFile() && a.ino !== 0n && a.dev === b.dev && a.ino === b.ino &&
    a.nlink === 1n && b.nlink === 1n && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
}
async function fileBytes(path, io, authorize) {
  check(typeof path === 'string' && path.length > 0);
  const selected = resolve(path);
  async function inspect() {
    await authorize();
    check(relative(selected, await io.realpath(selected)) === '');
    await authorize();
    return io.lstat(selected, { bigint: true });
  }
  const initial = await inspect();
  check(initial.isFile() && initial.nlink === 1n);
  check(initial.size <= BigInt(PROJECTION_BYTES), 'PROJECTION_TOO_LARGE');
  await authorize();
  const fd = await io.open(selected, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    await authorize();
    const opened = await fd.stat({ bigint: true });
    check(sameFile(initial, opened) && sameFile(opened, await inspect()));
    const buf = Buffer.alloc(Number(opened.size));
    let pos = 0;
    while (pos < buf.length) {
      await authorize();
      const { bytesRead } = await fd.read(buf, pos, buf.length - pos, pos);
      check(bytesRead > 0);
      pos += bytesRead;
    }
    await authorize();
    check(sameFile(opened, await fd.stat({ bigint: true })) && sameFile(opened, await inspect()));
    return buf;
  } finally {
    await fd.close();
  }
}

function waitReadable(stream, signal) {
  return new Promise((done, fail) => {
    function clean() {
      for (const event of ['readable', 'end', 'close']) stream.off(event, ready);
      stream.off('error', error);
      signal.removeEventListener('abort', aborted);
    }
    function ready() { clean(); done(); }
    function error(err) { clean(); fail(err); }
    function aborted() { error(new BridgeError('DEADLINE_EXCEEDED')); }
    for (const event of ['readable', 'end', 'close']) stream.once(event, ready);
    stream.once('error', error);
    signal.addEventListener('abort', aborted, { once: true });
    if (signal.aborted) aborted();
  });
}
async function stdinBytes(stream, authorize, signal) {
  check(stream && !stream.readableObjectMode && !stream.readableEncoding);
  const chunks = [];
  let size = 0;
  while (!stream.readableEnded) {
    await authorize();
    if (stream.readableEnded) break;
    check(!stream.destroyed);
    if (stream.readableLength === 0) {
      await waitReadable(stream, signal);
      continue;
    }
    check(stream.readableLength <= PROJECTION_BYTES - size, 'PROJECTION_TOO_LARGE');
    const chunk = stream.read(stream.readableLength);
    check(Buffer.isBuffer(chunk));
    chunks.push(chunk);
    size += chunk.length;
  }
  return Buffer.concat(chunks, size);
}

const reportFields = { obligationId: 'obligation_id', receiptRefs: 'receipt_refs', availability: 'availability',
  validity: 'validity', freshness: 'freshness', evaluatedAt: 'evaluated_at', reason: 'reason' };

// The request can select a carrier but only the host argument can supply authority.
export async function readContinuity(request, host = {}) {
  const adapter = Object.create(host);
  adapter.readCarrier = (source, { authorize, signal }) => source === '-'
    ? stdinBytes(host.stdin ?? process.stdin, authorize, signal)
    : fileBytes(source, host.fs ?? fs, authorize);
  const result = await readProjection(request, adapter);
  if (result.status !== 'available') return result;
  const p = result.projection;
  const report = { status: 'available', project_id: p.projectId, task_id: p.taskId, task_revision: p.taskRevision,
    scope_ref: { scope_id: p.scopeRef.scopeId, revision: p.scopeRef.revision }, policy_digest: p.policyDigest,
    authority_ref: p.authorityRef, origin: p.origin, issued_at: p.issuedAt, expires_at: p.expiresAt,
    obligations: p.obligations.map(item => Object.fromEntries(Object.entries(reportFields)
      .filter(([key]) => Object.hasOwn(item, key)).map(([key, name]) => [name, item[key]]))),
    truncation: { truncated: p.truncation.truncated, included_count: p.truncation.includedCount,
      total_count: p.truncation.totalCount } };
  while (Buffer.byteLength(JSON.stringify(report)) > PROJECTION_BYTES) {
    report.obligations.pop();
    report.truncation.included_count = report.obligations.length;
    report.truncation.truncated = true;
  }
  return report;
}

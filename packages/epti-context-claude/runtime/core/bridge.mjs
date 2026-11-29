import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

export const PROJECTION_BYTES = 16 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const sha256 = /^[0-9a-f]{64}$/;
const handle = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;
const fields = ['obligationId', 'receiptRefs', 'availability', 'validity', 'freshness', 'evaluatedAt', 'reason'];
const evidence = {
  availability: ['available', 'unavailable', 'unknown'],
  validity: ['valid', 'changed', 'unknown'],
  freshness: ['current', 'stale', 'unknown'],
};
const reasons = ['EVIDENCE_AVAILABLE', 'EVIDENCE_UNAVAILABLE', 'EVIDENCE_STALE', 'EVIDENCE_CHANGED',
  'EVIDENCE_CURRENT', 'EVIDENCE_UNKNOWN', 'ORIGIN_UNVERIFIED'];
const selectionKeys = ['projectId', 'host', 'sessionId', 'contextEpoch', 'boundaryId'];
const matches = (value, regex) => typeof value === 'string' && regex.test(value);
const revision = value => Number.isSafeInteger(value) && value >= 0;
function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)) return NaN;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 19) === value.slice(0, 19) ? ms : NaN;
}
const live = (record, now) => timestamp(record.issuedAt) <= now && now < timestamp(record.expiresAt);
const sameSelection = (a, b) => selectionKeys.every(k => matches(a?.[k], handle) && a[k] === b?.[k]);
const sameScope = (a, b) => matches(a?.scopeId, uuid) && revision(a.revision) &&
  a.scopeId === b?.scopeId && a.revision === b.revision;
const exactRef = r => r && Object.keys(r).length === 3 && matches(r.id, uuid) && revision(r.revision) && matches(r.digest, sha256);
const refKey = r => [r.id, r.revision, r.digest].join('@');
const unavailable = reason => ({ status: 'unavailable', reason });
function requireThat(condition, reason = 'SNAPSHOT_INVALID') {
  if (!condition) throw new BridgeError(reason);
}
export class BridgeError extends Error {}

function permissions(request, grant, host, now) {
  requireThat(grant?.active === true && live(grant, now) && grant.grantRef === request.grantRef &&
    ['local_terminal', 'local_user_ui', 'model_visible_tool'].includes(host.recipient) && grant.recipient === host.recipient &&
    grant.projectId === request.projectId && grant.taskId === request.taskId && grant.revision === request.revision &&
    sameScope(request.scopeRef, grant.scopeRef) && sameSelection(host.selection, grant.selection) &&
    host.selection.projectId === request.projectId && matches(grant.policyDigest, sha256) &&
    matches(grant.authorityRef, handle) && Array.isArray(grant.allowlist) && Array.isArray(grant.obligationIds) &&
    grant.obligationIds.every(id => matches(id, uuid)) && Array.isArray(grant.receiptRefs) &&
    grant.receiptRefs.every(exactRef) && (grant.snapshotDigest === undefined || matches(grant.snapshotDigest, sha256)),
    'GRANT_UNAVAILABLE');
  const allowed = fields.filter(f => request.allowlist.includes(f) && grant.allowlist.includes(f));
  requireThat(allowed.length, 'FIELDS_UNAUTHORIZED');
  // Copy the resolved permissions so a mutable resolver cannot change the first authorization retroactively.
  return { allowed, ids: new Set(grant.obligationIds), refs: new Set(grant.receiptRefs.map(refKey)),
    policyDigest: grant.policyDigest, authorityRef: grant.authorityRef, snapshotDigest: grant.snapshotDigest,
    selection: Object.fromEntries(selectionKeys.map(k => [k, grant.selection[k]])), recipient: grant.recipient,
    issuedAt: grant.issuedAt, expiresAt: grant.expiresAt };
}

function redactItem(item, access, origin, now) {
  const output = {};
  for (const field of access.allowed) {
    if (field === 'obligationId') output.obligationId = item.obligationId;
    else if (field === 'receiptRefs') {
      requireThat(Array.isArray(item.receiptRefs) && item.receiptRefs.every(exactRef));
      output.receiptRefs = item.receiptRefs.filter(r => access.refs.has(refKey(r)))
        .map(({ id, revision, digest }) => ({ id, revision, digest }));
    } else if (field === 'evaluatedAt') {
      requireThat(item.evaluatedAt === null || timestamp(item.evaluatedAt) <= now);
      output.evaluatedAt = origin === 'declared/unverified' ? null : item.evaluatedAt;
    } else if (field === 'reason') {
      output.reason = origin === 'declared/unverified' ? 'ORIGIN_UNVERIFIED' :
        reasons.includes(item.reason) ? item.reason : 'EVIDENCE_UNKNOWN';
    } else {
      requireThat(evidence[field].includes(item[field]));
      output[field] = origin === 'declared/unverified' ? 'unknown' : item[field];
    }
  }
  return output;
}

function project(snapshot, request, access, imported, now) {
  requireThat(snapshot?.schemaVersion === 1 && snapshot.projectId === request.projectId &&
    snapshot.taskId === request.taskId && snapshot.taskRevision === request.revision &&
    sameScope(request.scopeRef, snapshot.scopeRef) && sameSelection(access.selection, snapshot.selection) &&
    snapshot.policyDigest === access.policyDigest && snapshot.authorityRef === access.authorityRef &&
    live(snapshot, now) && ['local', 'verified_external', 'declared/unverified'].includes(snapshot.origin) &&
    Array.isArray(snapshot.obligations) && typeof snapshot.inventoryComplete === 'boolean');
  const origin = imported ? 'declared/unverified' : snapshot.origin;
  const result = { projectId: snapshot.projectId, taskId: snapshot.taskId, taskRevision: snapshot.taskRevision,
    scopeRef: { scopeId: snapshot.scopeRef.scopeId, revision: snapshot.scopeRef.revision },
    policyDigest: snapshot.policyDigest, authorityRef: snapshot.authorityRef, issuedAt: snapshot.issuedAt,
    expiresAt: snapshot.expiresAt, origin, obligations: [], truncation: {} };
  const seen = new Set();
  for (const item of snapshot.obligations) {
    if (!item || item.accepted !== true || item.open !== true || !access.ids.has(item.obligationId)) continue;
    requireThat(!seen.has(item.obligationId));
    seen.add(item.obligationId);
    if (seen.size <= 16) result.obligations.push(redactItem(item, access, origin, now));
  }
  const totalCount = snapshot.inventoryComplete ? seen.size : null;
  do {
    const includedCount = result.obligations.length;
    result.truncation = { truncated: totalCount !== includedCount, includedCount, totalCount };
    if (Buffer.byteLength(JSON.stringify(result)) <= PROJECTION_BYTES) return result;
    result.obligations.pop();
  } while (true);
}

// The host supplies capabilities separately from the request. readSnapshot returns one atomic view
// whose origin was established by the core. Bytes from either carrier always remain unverified.
export async function readProjection(input, host = {}) {
  if (!input) return unavailable('CONTINUITY_OFF');
  if (typeof host.resolveGrant !== 'function') return unavailable('GRANT_UNAVAILABLE');
  const controller = new AbortController();
  let timer;
  let until = Infinity;
  const wallStart = (host.now ?? Date.now)();
  const monoStart = performance.now();
  const now = () => Math.max((host.now ?? Date.now)(), wallStart + performance.now() - monoStart);
  function arm(deadline) {
    requireThat(Number.isFinite(now()) && now() < deadline && !controller.signal.aborted, 'DEADLINE_EXCEEDED');
    if (deadline >= until) return;
    until = deadline;
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), Math.min(deadline - now(), 2 ** 31 - 1));
  }
  try {
    const request = structuredClone(input);
    requireThat(matches(request.projectId, uuid) && matches(request.taskId, uuid) && revision(request.revision) &&
      sameScope(request.scopeRef, request.scopeRef) && matches(request.grantRef, handle) &&
      Array.isArray(request.allowlist) && Number.isSafeInteger(request.deadline), 'REQUEST_INVALID');
    arm(request.deadline);
    const { signal } = controller;
    const expired = new Promise((_, reject) =>
      signal.addEventListener('abort', () => reject(new BridgeError('DEADLINE_EXCEEDED')), { once: true }));
    let access;
    async function authorize() {
      arm(until);
      const grant = await host.resolveGrant(request.grantRef, { recipient: host.recipient, selection: host.selection, signal });
      arm(until);
      const current = permissions(request, grant, host, now());
      requireThat(!access || isDeepStrictEqual(access, current), 'GRANT_CHANGED');
      access = current;
      arm(timestamp(access.expiresAt));
    }
    async function read() {
      await authorize();
      const imported = request.projection !== undefined;
      let snapshot;
      if (imported) {
        requireThat(typeof host.readCarrier === 'function', 'SOURCE_UNAVAILABLE');
        snapshot = await host.readCarrier(request.projection, { authorize, signal });
        requireThat(Buffer.isBuffer(snapshot) && snapshot.length <= PROJECTION_BYTES, 'PROJECTION_TOO_LARGE');
      } else {
        requireThat(typeof host.readSnapshot === 'function', 'SOURCE_UNAVAILABLE');
        snapshot = await host.readSnapshot(structuredClone(request), { signal, authorize });
      }
      if (access.snapshotDigest) {
        requireThat(Buffer.isBuffer(snapshot) && createHash('sha256').update(snapshot).digest('hex') === access.snapshotDigest,
          'SNAPSHOT_INTEGRITY');
      }
      if (Buffer.isBuffer(snapshot)) snapshot = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(snapshot));
      const result = project(snapshot, request, access, imported, now());
      await authorize();
      requireThat(live(result, now()), 'SNAPSHOT_EXPIRED');
      return { status: 'available', projection: result };
    }
    return await Promise.race([expired, read()]);
  } catch (error) {
    return unavailable(error instanceof BridgeError ? error.message : 'SOURCE_UNAVAILABLE');
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

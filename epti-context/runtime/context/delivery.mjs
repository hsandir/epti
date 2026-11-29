import { history, warning } from './analysis.mjs';

const ids = ['host','build','projectId','scopeId','sessionId','contextEpoch','boundaryId','requestId',
  'sourceRef','channelId','recipient','grantRef'];
const epochs = ['modelEpoch','windowEpoch'];
const bindingKeys = [...ids, ...epochs, 'completionSeq'];
const fields = ['full_active_headroom','base_growth'];
const byteLimit = 16 * 1024 * 1024;
const ref = value => typeof value === 'string' && value.length > 0 && value.length <= 256;
const count = value => Number.isSafeInteger(value) && value >= 0;
const same = (a,b) => bindingKeys.every(key => a[key] === b?.[key]);
const result = status => ({ status });

function qualified(profile, binding) {
  return profile?.callback === 'model_request_completed' && profile.host === binding.host && profile.build === binding.build &&
    profile.nonBlocking === true && profile.cancelSafe === true && profile.hostSessionAtomicClaims === true &&
    (binding.recipient === 'local_user_ui' && profile.modelIsolated === true ||
     binding.recipient === 'model_context' && profile.modelSharingAllowed === true);
}

function notice(observation, binding, allowed) {
  const s = observation?.session;
  if (!same(binding, observation?.binding) || s?.format !== binding.host || s.rootId !== binding.sessionId ||
      s.sourceDigest !== binding.sourceRef || s.subagent || s.coverage?.lifecycle !== 'active' ||
      s.coverage.status !== 'complete_through_watermark' || !count(s.coverage.watermark_seq) ||
      s.coverage.watermark_seq < binding.completionSeq || !count(s.bytesRead) || s.bytesRead > byteLimit ||
      !Array.isArray(s.boundaries) || s.boundaries.length !== s.boundaryCount || s.boundaries.length > 1000) return null;
  const boundary = s.boundaries.at(-1);
  if (boundary?.id !== binding.boundaryId || boundary.firstRequestId !== binding.requestId) return null;
  const request = boundary.followups?.find(r => r.id === binding.requestId);
  if (!request || request.requestKind !== 'sampling' || request.seq !== binding.completionSeq ||
      request.modelEpoch !== binding.modelEpoch || request.windowEpoch !== binding.windowEpoch ||
      boundary.modelEpoch !== binding.modelEpoch || boundary.windowEpoch !== binding.windowEpoch ||
      !count(boundary.seq) || request.seq <= boundary.seq) return null;
  // The reader uses a half-step only for the explicit first-followup link without a start sequence.
  if (request.startedSeq == null ? request.followupOrder !== boundary.seq + 0.5 :
    !count(request.startedSeq) || request.startedSeq <= boundary.seq || request.startedSeq >= request.seq) return null;
  const flags = warning(s);
  if (!flags) return null;
  const row = history(s).at(-1);
  const packet = { destination: binding.recipient };
  if (flags.low_full_headroom && allowed.includes('full_active_headroom') &&
      row.limits.host_build === binding.build) packet.full_active_headroom = row.limits.full_active_headroom.value;
  if (flags.base_growth && allowed.includes('base_growth')) packet.base_growth = row.growth;
  return Object.keys(packet).length > 1 ? Object.freeze(packet) : null;
}

// Only a host adapter supplies these capabilities. current and resolveGrant are synchronous so the
// qualified channel can call canPublish at the point of publication, including after an async wait.
// claimOnce must retain this key across callbacks/restarts while redelivery is possible. It never
// releases an ambiguous claim. No process-local map, stdout fallback or retry can substitute for it.
export async function deliverWarning(host = {}, options = {}) {
  const start = performance.now();
  const deadline = Math.min(start + 2000, options.deadline ?? Infinity);
  if (!Number.isFinite(deadline) || deadline <= start || options.signal?.aborted) return result('suppressed');
  if (!host.profile || typeof host.current !== 'function' || typeof host.resolveGrant !== 'function' ||
      typeof host.observe !== 'function' || typeof host.claimOnce !== 'function') return result('unqualified');
  const controller = new AbortController();
  const signal = controller.signal;
  const stop = () => controller.abort();
  options.signal?.addEventListener('abort', stop, { once:true });
  const timer = setTimeout(stop, Math.ceil(deadline - start));
  const expired = new Promise(done => signal.addEventListener('abort', () => done(false), { once:true }));
  let attempted = false;
  async function run() {
    const live = host.current();
    if (!ids.every(k => ref(live?.[k])) || !epochs.every(k => ref(live[k]) || count(live[k])) ||
        !count(live.completionSeq)) return result('unqualified');
    const binding = Object.freeze(Object.fromEntries(bindingKeys.map(k => [k, live[k]])));
    if (!qualified(host.profile, binding)) return result('unqualified');
    let allowed;
    const canPublish = () => {
      if (signal.aborted || performance.now() >= deadline || !same(binding, host.current()) ||
          !qualified(host.profile, binding)) return false;
      const grant = host.resolveGrant(binding.grantRef);
      const now = Date.now();
      if (!same(binding, grant) || grant.active !== true || !Number.isSafeInteger(grant.issuedAt) ||
          !Number.isSafeInteger(grant.expiresAt) || grant.issuedAt > now || grant.expiresAt <= now ||
          binding.recipient === 'model_context' && grant.modelConsent !== true || !Array.isArray(grant.allowlist)) return false;
      const present = fields.filter(field => grant.allowlist.includes(field));
      if (!allowed) allowed = present;
      return allowed.length > 0 && allowed.every(field => present.includes(field));
    };
    if (!canPublish()) return result('suppressed');
    const gate = {signal, deadline, canPublish};
    const observation = await host.observe(binding, {...gate, maxBytes:byteLimit, maxRecordBytes:1024*1024, maxSources:1});
    if (!canPublish()) return result('suppressed');
    const packet = notice(observation, binding, allowed);
    if (!packet || !canPublish()) return result('suppressed');
    // A channel change cannot mint another copy of a warning for the same boundary.
    const key = JSON.stringify([binding.projectId,binding.scopeId,binding.sessionId,binding.contextEpoch,binding.boundaryId]);
    const claim = await host.claimOnce(key, binding.channelId, gate);
    if (claim?.status === 'duplicate') return result('duplicate');
    if (claim?.status !== 'claimed' || typeof claim.publish !== 'function') return result('unqualified');
    if (!canPublish()) return result('suppressed');
    attempted = true;
    const ack = await claim.publish(packet, gate);
    if (ack === 'cancelled') return result('suppressed');
    return result(ack === 'delivered' && !signal.aborted && performance.now() < deadline ? 'delivered' : 'uncertain');
  }
  try {
    const completed = await Promise.race([expired, run()]);
    return completed || result(attempted ? 'uncertain' : 'suppressed');
  } catch {
    return result(attempted ? 'uncertain' : 'unqualified');
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', stop);
    stop();
  }
}

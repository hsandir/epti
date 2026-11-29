import test from 'node:test';
import assert from 'node:assert/strict';
import { deliverWarning } from '../../src/context/delivery.mjs';

function fixture() {
  const binding = { host:'codex', build:'fixture', projectId:'p', scopeId:'scope', sessionId:'s',
    contextEpoch:'e1', boundaryId:'bound-1', requestId:'request-1', completionSeq:4,
    sourceRef:'source-1', modelEpoch:1, windowEpoch:2, channelId:'channel', recipient:'local_user_ui', grantRef:'grant-1' };
  const profile = { host:'codex',build:'fixture',callback:'model_request_completed',nonBlocking:true,
    cancelSafe:true,hostSessionAtomicClaims:true,modelIsolated:true,modelSharingAllowed:true };
  const grant = { ...binding,active:true,issuedAt:Date.now()-2000,expiresAt:Date.now()+10000,
    modelConsent:false,allowlist:['full_active_headroom','base_growth'] };
  const limits = {host_build:'fixture',host_profile:'codex.compaction.3abf3101',observation_seq:4,
    observation_phase:'request_completed',model_epoch_id:'m1',window_epoch_id:'w2',counting_method:'tokens',
    active_context_tokens:800,full_context_window_limit_tokens:1000};
  const first = {id:'request-1',seq:4,startedSeq:3,model:'m',modelEpoch:1,windowEpoch:2,requestKind:'sampling',contextLimits:limits};
  const boundary = { id:'bound-1',seq:2,firstRequestId:first.id,followups:[first],base:600,
    baseStatus:'observed',countingMethod:'tokens',modelEpoch:1,windowEpoch:2 };
  const session = {format:'codex',rootId:'s',sourceDigest:'source-1',coverage:{status:'complete_through_watermark',
    watermark_seq:4,lifecycle:'active'},boundaries:[boundary],boundaryCount:1,bytesRead:400};
  const claimed = new Set(), packets = [], trace = [];
  const host = {profile,current:()=>binding,resolveGrant:()=>grant,
    observe:async () => { trace.push('observe'); return {binding:{...binding},session}; },
    claimOnce:async (key, channel) => {
      trace.push('claim');
      if (claimed.has(key)) return {status:'duplicate'};
      claimed.add(key);
      return {status:'claimed',publish(packet, {canPublish}) {
        if (!canPublish()) return 'cancelled';
        packets.push({channel,packet});
        return 'delivered';
      }};
    },
  };
  return { binding, profile, grant, host, boundary, limits, first, session, packets, trace, claimed };
}

test('qualified instances with one host registry publish one numeric warning across concurrent calls and channels', async () => {
  const {host,packets,binding,grant} = fixture();
  const results = await Promise.all(Array.from({length:16},()=>deliverWarning({...host})));
  assert.equal(results.filter(x => x.status === 'delivered').length, 1);
  assert.deepEqual(packets,[{channel:'channel',packet:{destination:'local_user_ui',full_active_headroom:0.2}}]);
  grant.recipient=binding.recipient='model_context';
  grant.channelId=binding.channelId='second';
  grant.modelConsent=true;
  assert.equal((await deliverWarning({...host})).status,'duplicate');
  assert.equal(packets.length,1);
});

test('qualification, actual grant, model consent and timing are mandatory before observing data', async () => {
  for (const mutate of [
    f=>{f.profile.callback='SessionStart';}, f=>{f.profile.hostSessionAtomicClaims=false;},
    f=>{f.profile.nonBlocking=false;},f=>{f.profile.cancelSafe=false;},f=>{f.profile.build='other';},
    f=>{f.profile.modelIsolated=false;},f=>{f.binding.recipient='unknown';},f=>{f.grant.active=false;},
    f=>{f.grant.expiresAt=0;},f=>{f.grant.issuedAt=Date.now()+10000;},
    f=>{f.grant.channelId='different';},f=>{f.grant.requestId='other';},f=>{f.grant.projectId='other';},
    f=>{f.grant.scopeId='other';},f=>{f.grant.recipient=f.binding.recipient='model_context';f.host.modelSharing=true;},
    f=>{f.grant.recipient=f.binding.recipient='model_context';f.grant.modelConsent=true;f.profile.modelSharingAllowed=false;},
    f=>{f.grant.allowlist=['command'];},
  ]) {
    const f=fixture();
    mutate(f);
    assert.notEqual((await deliverWarning(f.host)).status,'delivered');
    assert.deepEqual(f.trace,[]);
  }
  assert.equal((await deliverWarning()).status,'unqualified');
});

test('only the first bound completion can trigger observed active headroom or comparable base growth', async () => {
  for (const change of [
    f=>{delete f.limits.active_context_tokens;}, f=>{f.limits.observation_phase='request_started';},
    f=>{f.session.sourceDigest='foreign';},f=>{f.session.coverage.status='partial';},f=>{f.session.coverage.lifecycle='closed';},
    f=>{f.first.seq++;},f=>{f.first.startedSeq=1;},f=>{f.first.requestKind='helper';},
    f=>{f.boundary.id='other';},f=>{f.boundary.firstRequestId='missing';},f=>{f.session.bytesRead=17*1024*1024;},
  ]) {
    const f=fixture(); change(f);
    await deliverWarning(f.host);
    assert.deepEqual(f.packets,[]);
  }
  const f=fixture();
  delete f.limits.active_context_tokens;
  f.session.boundaries.unshift({...f.boundary,id:'previous',base:400});
  f.session.boundaryCount++;
  f.binding.recipient=f.grant.recipient='model_context';
  f.grant.modelConsent=true;
  assert.equal((await deliverWarning(f.host)).status,'delivered');
  assert.deepEqual(f.packets[0].packet,{destination:'model_context',base_growth:0.5});
});

test('revocation after reservation, missing registry and ambiguous delivery suppress all retries', async () => {
  const f=fixture(), claim=f.host.claimOnce;
  f.host.claimOnce=async (...args) => {const result=await claim(...args); f.grant.active=false; return result;};
  await deliverWarning(f.host);
  assert.deepEqual(f.packets,[]);
  f.grant.active=true;
  f.host.claimOnce=claim;
  assert.equal((await deliverWarning(f.host)).status,'duplicate');
  const missed=fixture();
  missed.host.claimOnce=async()=>({status:'unknown'});
  assert.equal((await deliverWarning(missed.host)).status,'unqualified');
  const late=fixture(); const reserve=late.host.claimOnce;
  let delayed;
  late.host.claimOnce=async (...args)=>{
    const receipt=await reserve(...args);
    if (receipt.status!=='claimed') return receipt;
    return {...receipt,publish:(packet,gate)=>new Promise(done=>{delayed=()=>done(receipt.publish(packet,gate));})};
  };
  const result=await deliverWarning(late.host,{deadline:performance.now()+40});
  assert.equal(result.status,'uncertain');
  delayed();
  assert.deepEqual(late.packets,[]);
  assert.equal((await deliverWarning(late.host)).status,'duplicate');
});

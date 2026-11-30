import { digest, requireValue } from '../shared/strict-json.mjs';

// The writer assigns scope and claim identities. Evaluation only projects them.
export function decisionPayload(task, result, evaluatedAt, policyDigest) {
  requireValue(typeof evaluatedAt === 'string' && Number.isFinite(Date.parse(evaluatedAt)) &&
    new Date(evaluatedAt).toISOString() === evaluatedAt);
  const claimRevisionSet = task.contract.assertions.map((row,index) => ({
    id:task.claimIds[index], revision:task.contractRevision, digest:digest(row),
  })).sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return {
    scopeRef:{scopeId:task.scopeId,revision:task.contractRevision}, claimRevisionSet, coverageRevisionSet:[],
    policyDigest, factRevisionSet:[], evidenceIds:[...result.evidenceIds].sort(), evaluatedAt,
    verdict:result.verdict, reasons:result.verdict === 'not_supported' ? ['ASSERTION_REFUTED'] :
      result.verdict === 'supported' ? ['REQUIRED_ASSERTIONS_SUPPORTED'] : [...result.gaps],
    gaps:[...result.gaps], nextCheck:null,
  };
}

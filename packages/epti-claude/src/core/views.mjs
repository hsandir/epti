import { digest, requireValue } from '../shared/strict-json.mjs';

const bytes = value => Buffer.byteLength(JSON.stringify(value));
const operations = {prepare:'prepare',evaluate:'decision',capture:'decision',resume:'resume',rules:'detail',
  detail:'detail',handoff:'detail',task:'prepare',record:'prepare'};

// Keep all critical codes in the control. Large data has exactly one payload.
export function modelResponse(verb, result) {
  const locator = result.kind === 'locator';
  const carrier = result.kind === 'draft_carrier';
  const rules = result.kind === 'rule_page' || Boolean(result.unit);
  const assessment = typeof result.verdict === 'string';
  const control = {
    viewVersion:1,kind:operations[verb] ?? 'diagnostic',snapshotRef:digest(result),
    scopeRef:result.taskId ? {taskId:result.taskId,revision:result.revision} : null,
    assurance:result.assurance ?? 'advisory',
    decision:assessment ? {verdict:result.verdict,validity:result.validity ?? 'current_observation'} : null,
    criticalSummary:result.gaps ?? [], coverage:{display:'complete',remaining:result.remaining ?? 0},
    continuation:result.nextCursor ? {cursor:result.nextCursor,operation:verb} : null,
    budgetStatus:'token_count_unavailable',contextVisibility:'unknown',
  };
  const response = {responseVersion:1,control};
  if (assessment) {
    control.coverage.evidenceCount = result.evidenceIds.length;
  } else {
    const kind = locator ? 'locator' : carrier ? 'carrier' : rules ? 'semantic_packet' : 'detail';
    response.payload = {kind,data:result};
    requireValue(bytes(response.payload) <= 16 * 1024,'LIMIT_EXCEEDED');
  }
  requireValue(bytes(control) <= 4096 && bytes(response) + 1 <= 20 * 1024,'LIMIT_EXCEEDED');
  return response;
}

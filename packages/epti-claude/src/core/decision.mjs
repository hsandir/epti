// Pure aggregation after the caller resolves authority, mandate and evidence.
// These internal inputs are not a wire format, an execution grant or a public gate.
const applications = ['applicable', 'unknown', 'not_applicable'];
const classes = ['support', 'refute', 'conflict', 'missing'];

function requireInput(condition) {
  if (!condition) throw Object.assign(new TypeError('Invalid decision input'), { code: 'INVALID_INPUT' });
}

function exactFields(value, fields) {
  requireInput(value !== null && typeof value === 'object' && !Array.isArray(value) &&
    fields.length === Object.keys(value).length && fields.every(key => Object.hasOwn(value, key)));
}

// One required assertion under a single subject, input, environment and observation condition.
export function assessAssertion(applicability, observation) {
  requireInput(applications.includes(applicability) && classes.includes(observation));
  if (applicability === 'not_applicable') return { assessment: 'not_evaluated', observation, gaps: [] };

  const gaps = [];
  if (applicability === 'unknown') gaps.push('APPLICABILITY_UNKNOWN');
  if (observation === 'conflict') gaps.push('QUALIFIED_CONFLICT');
  if (observation === 'missing') gaps.push('EVIDENCE_UNAVAILABLE');
  const assessment = gaps.length ? 'inconclusive' : observation === 'refute' ? 'refuted' : 'supported';
  return { assessment, observation, gaps };
}

// Keep individual findings even when another assertion determines the claim.
export function assessClaim(claim) {
  exactFields(claim, ['applicability', 'observations']);
  const { applicability, observations } = claim;
  requireInput(applications.includes(applicability) && Array.isArray(observations));
  const assertions = Array.from(observations, observation => assessAssertion(applicability, observation));
  const gaps = new Set(assertions.flatMap(result => result.gaps));
  if (applicability === 'unknown') gaps.add('APPLICABILITY_UNKNOWN');
  if (applicability !== 'not_applicable' && !assertions.length) gaps.add('EMPTY_REQUIRED_ASSERTIONS');

  let assessment = 'inconclusive';
  if (applicability === 'not_applicable') assessment = 'not_evaluated';
  else if (assertions.some(result => result.assessment === 'refuted')) assessment = 'refuted';
  else if (!gaps.size) assessment = 'supported';
  return { applicability, assessment, assertions, gaps: [...gaps].sort() };
}

// A claim contributes one qualified observation class per required assertion.
// Read every claim even after a refutation so other gaps remain visible.
export function assessMandatoryScope(input) {
  exactFields(input, ['authority', 'inventory', 'claims', 'contractGaps']);
  const { authority, inventory, claims, contractGaps } = input;
  requireInput(['known', 'unknown'].includes(authority) && ['closed', 'partial', 'unknown'].includes(inventory));
  requireInput(Array.isArray(claims) && Array.isArray(contractGaps));
  const gaps = new Set();
  for (const gap of contractGaps) {
    requireInput(typeof gap === 'string' && gap.length > 0);
    gaps.add(gap);
  }
  if (authority === 'unknown') gaps.add('AUTHORITY_UNKNOWN');
  if (inventory !== 'closed') gaps.add('INVENTORY_INCOMPLETE');
  let applicableAssertions = 0;
  let refuted = false;
  for (const claim of claims) {
    const result = assessClaim(claim);
    if (result.applicability === 'applicable') applicableAssertions += result.assertions.length;
    if (result.assessment === 'refuted') refuted = true;
    for (const gap of result.gaps) gaps.add(gap);
  }
  if (!applicableAssertions) gaps.add('EMPTY_REQUIRED_SET');
  let verdict = 'inconclusive';
  if (authority === 'known' && refuted) verdict = 'not_supported';
  else if (!gaps.size) verdict = 'supported';
  return { verdict, gaps: [...gaps].sort() };
}

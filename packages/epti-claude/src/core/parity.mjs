import { fields, requireValue } from '../shared/strict-json.mjs';
import { verifyReferences } from './local-contract.mjs';

function label(value) {
  return typeof value === 'string' && value.length <= 256 && value.trim().length > 0 && !/[\r\n]/.test(value);
}

// Check the recorded comparisons. The reviewer owns the contract inventory and run provenance.
export function checkParity(binding, input) {
  fields(input, ['requirements', 'observations']);
  const {requirements, observations} = input;
  for (const rows of [requirements, observations]) requireValue(Array.isArray(rows) && rows.length <= 64);

  const expected = new Map();
  const kinds = new Set();
  const gaps = new Set();
  for (const row of requirements) {
    fields(row, ['key', 'kind', 'expected']);
    requireValue(label(row.key) && !row.key.includes(':') && !expected.has(row.key) && label(row.expected));
    requireValue(['baseline', 'transition'].includes(row.kind));
    expected.set(row.key, row.expected);
    kinds.add(row.kind);
  }
  if (!kinds.has('baseline')) gaps.add('BASELINE_MISSING');
  if (!kinds.has('transition')) gaps.add('TRANSITION_MISSING');

  const seen = new Set();
  for (const row of observations) {
    fields(row, ['key', 'observed', 'basis', 'evidence']);
    requireValue(expected.has(row.key) && !seen.has(row.key) && label(row.observed));
    requireValue(['run', 'trace'].includes(row.basis));
    seen.add(row.key);
    if (row.observed !== expected.get(row.key)) gaps.add('OUTCOME_MISMATCH');
    if (row.basis !== 'run') gaps.add('RUN_MISSING');
    try {
      verifyReferences(binding, row.evidence, row.key + ': ' + row.observed);
    } catch {
      gaps.add('OBSERVATION_UNVERIFIED');
    }
  }
  if (seen.size !== expected.size) gaps.add('OBSERVATION_MISSING');
  return {sectionFour: gaps.size ? 'PREMATURE' : 'REVIEW_REQUIRED', assurance:'advisory', gaps:[...gaps]};
}

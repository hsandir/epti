import test from 'node:test';
import assert from 'node:assert/strict';
import { assessAssertion, assessClaim, assessMandatoryScope } from '../../src/core/decision.mjs';

const table = {
  applicable: ['supported', 'refuted', 'inconclusive', 'inconclusive'],
  unknown: ['inconclusive', 'inconclusive', 'inconclusive', 'inconclusive'],
  not_applicable: ['not_evaluated', 'not_evaluated', 'not_evaluated', 'not_evaluated'],
};
const observations = ['support', 'refute', 'conflict', 'missing'];
for (const [applicability, expected] of Object.entries(table)) {
  for (const [index, observation] of observations.entries()) {
    test(applicability + ' with ' + observation, () => {
      const result = assessAssertion(applicability, observation);
      assert.equal(result.assessment, expected[index]);
      assert.equal(result.observation, observation);
      assert.equal(result.gaps.includes('APPLICABILITY_UNKNOWN'), applicability === 'unknown');
      assert.equal(result.gaps.includes('QUALIFIED_CONFLICT'),
        observation === 'conflict' && applicability !== 'not_applicable');
    });
  }
}

const claim = (applicability, ...observations) => ({ applicability, observations });
const pass = claim('applicable', 'support');
const fail = claim('applicable', 'refute');
const conditional = claim('unknown', 'refute');
const excluded = claim('not_applicable', 'refute');
const empty = claim('applicable');
const scope = (claims, options = {}) => ({
  authority: 'known', inventory: 'closed', contractGaps: [], claims, ...options,
});

for (const [label, claims, options, expected] of [
  ['accepted obligations met', [pass, excluded], {}, 'supported'],
  ['empty scope', [], {}, 'inconclusive'],
  ['only exclusions', [excluded], {}, 'inconclusive'],
  ['empty assertions', [pass, empty], {}, 'inconclusive'],
  ['conditional negative', [pass, conditional], {}, 'inconclusive'],
  ['independent negative', [fail, conditional, empty], {}, 'not_supported'],
  ['negative with open inventory', [fail], { inventory: 'partial' }, 'not_supported'],
  ['unknown authority with negative', [fail], { authority: 'unknown' }, 'inconclusive'],
  ['negative with contract gap', [fail], { contractGaps: ['MISSING_BINDING'] }, 'not_supported'],
  ['contract gap', [pass], { contractGaps: ['MISSING_BINDING'] }, 'inconclusive'],
  ['unknown inventory', [pass], { inventory: 'unknown' }, 'inconclusive'],
  ['conflict and independent negative', [claim('applicable', 'conflict', 'refute')], {}, 'not_supported'],
]) {
  test(label, () => {
    const result = assessMandatoryScope(scope(claims, options));
    assert.equal(result.verdict, expected);
    assert.deepEqual(assessMandatoryScope(scope([...claims].reverse(), options)), result);
  });
}

test('all pairs are order independent under both authority and inventory states', () => {
  const cells = Object.keys(table).flatMap(app => observations.map(obs => claim(app, obs)));
  for (const left of cells) for (const right of cells) {
    for (const authority of ['known', 'unknown']) for (const inventory of ['closed', 'partial']) {
      const options = { authority, inventory };
      assert.deepEqual(assessMandatoryScope(scope([left, right], options)),
        assessMandatoryScope(scope([right, left], options)));
    }
  }
});

test('retain open questions alongside a definite negative or unresolved authority', () => {
  const inputs = [fail, claim('unknown', 'conflict'), empty];
  const result = assessMandatoryScope(scope(inputs, { authority: 'unknown' }));
  assert.deepEqual(result.gaps, ['APPLICABILITY_UNKNOWN', 'AUTHORITY_UNKNOWN',
    'EMPTY_REQUIRED_ASSERTIONS', 'QUALIFIED_CONFLICT']);
  assert.equal(assessAssertion('unknown', 'refute').observation, 'refute');
});

test('invalid data is an input error even after a decisive negative', () => {
  for (const input of [
    scope([fail, claim('applicable', 'exit_zero')]), scope([claim('waived', 'support')]),
    scope([pass], { authority: true }), scope([pass], { inventory: true }),
    scope([pass], { contractGaps: 'gap' }), scope([pass], { approved: true }),
    scope([{ applicability: 'applicable', observations: 'support' }]),
  ]) assert.throws(() => assessMandatoryScope(input), { code: 'INVALID_INPUT' });
});

test('retain individual observations alongside the claim assessment', () => {
  const result = assessClaim(claim('applicable', 'refute', 'conflict', 'missing'));
  assert.equal(result.assessment, 'refuted');
  assert.deepEqual(result.assertions.map(row => row.observation), ['refute', 'conflict', 'missing']);
  assert.deepEqual(result.gaps, ['EVIDENCE_UNAVAILABLE', 'QUALIFIED_CONFLICT']);
  assert.equal(assessClaim(claim('unknown', 'refute')).assessment, 'inconclusive');
  assert.equal(assessClaim(excluded).assessment, 'not_evaluated');
  assert.equal(assessClaim(empty).assessment, 'inconclusive');
});

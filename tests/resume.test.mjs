import assert from 'node:assert/strict';
import test from 'node:test';
import { applyAnswers, compare, parse, worksheet } from '../src/core.mjs';
import { isCount, planResume } from '../src/resume.mjs';

const scope = 'a'.repeat(64);
const reply = (counts) => ({ schema: 'relay/1', scope, counts });

test('a saved zero is a count and a blank stays blank', () => {
  const current = Object.freeze([null, null, '3.0', null]);
  const file = reply(Object.freeze(['0', null, '003.000000', '42.0625']));
  const plan = planResume(current, scope, file);
  assert.deepEqual(plan, {
    answers: ['0', null, '3.0', '42.0625'],
    added: 2,
    matched: 1,
  });
  assert.equal(planResume(plan.answers, scope, file).added, 0);
  assert.deepEqual(current, [null, null, '3.0', null]);
});

test('rejects a different worksheet, wrong length, empty return or invalid entry as a whole', () => {
  const current = [null, null];
  for (const bad of [
    null,
    {},
    [],
    { ...reply(['2', '3']), scope: 'b'.repeat(64) },
    { ...reply(['2', '3']), schema: 'relay/2' },
    reply('12'),
    reply(['1']),
    reply(['1', '2', '3']),
    reply([null, null]),
    ...[
      '1.0000000',
      '1e3',
      '-1',
      '1,000',
      ' 2',
      '',
      false,
      0,
      [],
      {},
      '4\n',
      '1000000000000000000',
    ].map((v) => reply(['42', v])),
  ]) {
    assert.throws(() => planResume(current, scope, bad));
    assert.deepEqual(current, [null, null]);
  }
  assert.throws(() => planResume(['bad', null], scope, reply([null, '1'])), /invalid/i);
});

test('a disagreement in the last millionth never silently replaces an existing answer', () => {
  const saved = '999999999999999999.999999';
  assert.equal(isCount(saved), true);
  const entered = [null, '999999999999999999.999998'];
  assert.throws(() => planResume(entered, scope, reply(['0', saved])), /task 2/i);
  assert.deepEqual(entered, [null, '999999999999999999.999998']);
  const plan = planResume([null, '00001.00'], scope, reply([saved, '1']));
  assert.deepEqual(plan.answers, [saved, '00001.00']);
});

test('a resumed count keeps the original task order and passes the existing reviewer', () => {
  const inputs = ['B,1\nA,2\nC,0', 'C,5\nB,0\nA,6'].map((data) => parse('SKU,Quantity\n' + data));
  const byItem = { key: 'SKU', value: 'Quantity', site: '' };
  const comparison = compare(inputs, [byItem, byItem]);
  const packet = worksheet(comparison, scope);
  assert.deepEqual(
    packet.tasks.map(([id]) => id),
    ['A', 'B', 'C'],
  );
  const { answers } = planResume(['06.0', null, null], packet.scope, reply([null, '0', '4.25']));
  assert.equal(applyAnswers(comparison, scope, reply(answers)), 3);
  assert.deepEqual(
    comparison.records.map((r) => [r.item, r.count]),
    [
      ['B', '0'],
      ['A', '6'],
      ['C', '4.25'],
    ],
  );
});

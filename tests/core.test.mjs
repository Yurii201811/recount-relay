import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parse,
  units,
  decimal,
  compare,
  worksheet,
  applyAnswers,
  report,
  digest,
} from '../src/core.mjs';

const keys = { key: 'SKU', site: 'Location', value: 'Quantity' };
const two = [keys, keys];
const demo = () =>
  compare(
    ['before', 'after'].map((file) => parse(readFileSync('examples/' + file + '.csv', 'utf8'))),
    two,
  );
const make = (a, b, sum = false) =>
  compare(
    [a, b].map((s) => parse('SKU,Location,Quantity\n' + s)),
    two,
    sum,
  );
const reply = (counts) => ({ schema: 'relay/1', scope: 'demo', counts });
test('handles the header BOM, quoted delimiters, double quotes, Unicode and multiline fields', () => {
  assert.deepEqual(parse('\uFEFF"A;B";Qty\r\n"ä""\n值";0\r\n\r\n'), {
    headers: ['A;B', 'Qty'],
    rows: [['ä"\n值', '0']],
  });
  assert.deepEqual(parse('Name\tN\r001\t12').rows, [['001', '12']]);
  assert.deepEqual(parse('id,n\n"x,y",\n').rows, [['x,y', '']]);
});
test('skips empty leading lines before a TSV or semicolon header', () => {
  for (const separator of ['\t', ';', ',']) {
    for (const newline of ['\n', '\r', '\r\n']) {
      const source =
        '\uFEFF' +
        newline.repeat(2) +
        'ID' +
        separator +
        'Quantity' +
        newline +
        '011' +
        separator +
        '1';
      assert.deepEqual(parse(source), { headers: ['ID', 'Quantity'], rows: [['011', '1']] });
    }
  }
});

test('uses consistent record widths when header punctuation is misleading', () => {
  assert.deepEqual(parse('Item, variant\tQuantity\n011\t1'), {
    headers: ['Item, variant', 'Quantity'],
    rows: [['011', '1']],
  });
  assert.deepEqual(parse('Item, code, label;Quantity\nA;2\nB;3').headers, [
    'Item, code, label',
    'Quantity',
  ]);
  assert.deepEqual(parse('Item; variant,Quantity\nB,2').headers, ['Item; variant', 'Quantity']);
  assert.deepEqual(parse('ID, name\tQuantity\n"one, two"\t12\nY\t42').rows, [
    ['one, two', '12'],
    ['Y', '42'],
  ]);
  assert.deepEqual(parse('"Item,\nvariant"\tQuantity\nA\t0').headers, [
    'Item,\nvariant',
    'Quantity',
  ]);
  assert.deepEqual(parse('Item, variant\tQuantity\nA, red\t1\nB\t2').rows, [
    ['A, red', '1'],
    ['B', '2'],
  ]);
});

test('quoted field edges disambiguate consistently punctuated data', () => {
  for (const [input, expected] of [
    ['"SKU",Description; size,Qty\n001,Hat; M,2', ['001', 'Hat; M', '2']],
    ['SKU,Description; size,Qty\n001,Hat; M,"2"', ['001', 'Hat; M', '2']],
    ['SKU;Description, size;Qty\n"0""01";Hat, M;2', ['0"01', 'Hat, M', '2']],
    ['SKU\tDescription, size\tQty\n"001"\tHat, M\t2', ['001', 'Hat, M', '2']],
  ])
    assert.deepEqual(parse(input).rows, [expected]);
});

test('refuses ambiguous separators and still validates records after sampling', () => {
  assert.throws(() => parse('A,B;C\n1,2;3'), /Ambiguous separators/);
  assert.throws(() => parse('A,B;C\nX;2\nY,4'), /Inconsistent columns/);
  assert.throws(
    () => parse('Name, variant\tQuantity\n' + 'A\t1\n'.repeat(12) + 'B\t1\t2'),
    /Record 14/,
  );
  assert.deepEqual(parse('"A,B";C\n"1,2";3').rows, [['1,2', '3']]);
});

test('malformed input is rejected instead of shifting columns', () => {
  for (const bad of [
    '',
    'A,A\n1,2',
    'a,\n2,3',
    'a,b\n1',
    'a,b\n1,"2"3',
    'a,b\nx",1',
    'a,b\n"unclosed,2',
    'a,b\n1,2,3',
    'a,\0b',
  ]) {
    assert.throws(() => parse(bad), Error);
  }
});
test('fixed-point counts include negatives and fractions without floating-point drift', () => {
  assert.equal(decimal(units('0.1') + units('0.20')), '0.3');
  assert.equal(decimal(units('-12.003040')), '-12.00304');
  assert.equal(decimal(units('123456789123456789.000010')), '123456789123456789.00001');
  for (const value of ['', '1,3', '1e5', '3.1234567', 'NaN', '1 000', '-'])
    assert.equal(units(value), null);
});
test('aligns different field names using explicit mappings and preserves leading zeros', () => {
  const a = parse('SKU,Location,Quantity\n001,A,2\n1,A,8');
  const b = parse('on_hand;id;bin\n8;1;A\n4;001;A');
  const right = { key: 'id', site: 'bin', value: 'on_hand' };
  assert.equal(compare([a, b], [keys, right]).records[0].delta, '2');
  assert.throws(() => compare([a, b], [keys, { ...right, site: '' }]), /both files/);
  assert.throws(() => compare([a, b], [keys, { ...right, value: 'id' }]), /distinct/);
});
test('sample detects canceling changes and lists source records without guessing a transfer', () => {
  const result = demo();
  assert.deepEqual(result.summary, {
    changed: 4,
    added: 1,
    missing: 1,
    review: 1,
    same: 9,
    offsets: 1,
    sums: 0,
  });
  assert.deepEqual(
    result.records.filter((r) => r.offset).map((r) => r.delta),
    ['-6', '6'],
  );
  assert.deepEqual(result.records[0].source, [[2], [4]]);
  assert.deepEqual(result.records.find((r) => r.issue).source, [[9, 10], [9]]);
});
test('a zero count is present and an unmatched ID has no assumed delta', () => {
  const r = make('x,A,0\ny,A,12', 'y,A,0\nz,A,0');
  assert.deepEqual(
    r.records.map((x) => [x.status, x.after, x.delta]),
    [
      ['missing', null, null],
      ['changed', '0', '-12'],
      ['added', '0', null],
    ],
  );
});
test('incomplete or repeated locations never produce a misleading net-zero result', () => {
  assert.equal(make('x,A,1\nx,B,0\nx,C,0', 'x,A,0\nx,B,1').summary.offsets, 0);
  assert.equal(make('x,A,1\nx,B,0\nx,C,0', 'x,A,0\nx,B,1\nx,C,NA').summary.offsets, 0);
  assert.equal(make('x,A,0.3\nx,B,0.1', 'x,A,0.1\nx,B,0.3').summary.offsets, 1);
});
test('duplicate quantities are summed only when explicitly selected', () => {
  const a = '001,X,0.1\n001,X,0.2\n002,X,7',
    b = '001,X,0.3\n002,X,6\n003,X,1';
  assert.equal(make(a, b).summary.review, 1);
  const result = make(a, b, true);
  assert.equal(result.summary.sums, 1);
  assert.deepEqual(
    result.records.map((r) => r.status),
    ['same', 'changed', 'added'],
  );
  assert.equal(make('a,A,1\na,A,bad', 'a,A,1', true).summary.review, 1);
});
test('blank IDs, empty locations and invalid quantities are excluded from worksheets', () => {
  const r = make(',A,2\nx,,4\nz,C,', 'z,C,4');
  assert.equal(r.summary.review, 3);
  assert.deepEqual(worksheet(r, 'scope').tasks, []);
});
test('worksheet contains only the scope and eligible identifier pairs sorted by location', () => {
  const r = make('x,C,423\ny,B,120\nz,A,11', 'x,C,123\ny,B,120\nk,D,410');
  assert.deepEqual(worksheet(r, 'id'), {
    scope: 'id',
    tasks: [
      ['z', 'A'],
      ['x', 'C'],
      ['k', 'D'],
    ],
  });
});
test('merges partial replies, accepts zero and repeated returns, rejects conflicts atomically', () => {
  const r = make('x,A,3\ny,B,2\nz,C,4', 'x,A,4\ny,B,1\nz,C,0');
  assert.equal(applyAnswers(r, 'demo', reply([null, '2', null])), 1);
  assert.throws(() => applyAnswers(r, 'demo', reply(['4', '1', '0'])), /Conflicting/);
  assert.equal(r.records[0].count, undefined);
  const answers = reply(['4', '2.0', '0']);
  assert.equal(applyAnswers(r, 'demo', answers), 3);
  assert.equal(applyAnswers(r, 'demo', answers), 3);
  assert.deepEqual(
    r.records.map((x) => x.outcome),
    ['Agrees with after', 'Agrees with before', 'Agrees with after'],
  );
});
test('rejects stale, incomplete, or nonsensical answer sets before changing any record', () => {
  const r = make('x,A,2', 'x,A,1');
  for (const invalid of [
    null,
    {},
    reply([]),
    reply([null]),
    reply([false]),
    reply(['xx']),
    reply(['-1']),
    { ...reply(['1']), scope: 'other' },
  ]) {
    assert.throws(() => applyAnswers(r, 'demo', invalid));
    assert.equal(r.records[0].count, undefined);
  }
});
test('reports quote CSV cells, protect formula-like text, include record references and decimal signs', () => {
  const r = make('"=A,1",A,2', '"=A,1",A,1');
  const [row] = parse(report(r.records)).rows;
  assert.equal(row[0], "'=A,1");
  assert.equal(row[5], '-1');
  assert.equal(row[7], '2');
});
test('scope input hashes use the exact file bytes', async () => {
  const enc = new TextEncoder();
  assert.notEqual(await digest(enc.encode('a')), await digest(enc.encode('A')));
  assert.equal((await digest(enc.encode('a'))).length, 64);
});
test('matches two 100,000-row exports in opposite orders and locates one change', () => {
  const list = Array.from({ length: 100000 }, (_, i) => i + ',Z,4');
  const before = list.join('\n');
  list[99999] = '99999,Z,6';
  const result = make(before, list.reverse().join('\n'));
  assert.equal(result.summary.same, 99999);
  assert.equal(result.summary.changed, 1);
  assert.equal(result.records[99999].after, '6');
});

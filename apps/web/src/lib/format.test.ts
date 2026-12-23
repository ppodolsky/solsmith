import { describe, expect, it } from 'vitest';
import { fileBase } from './file';
import { parseNum } from './format';
import { sameJson } from './same';

describe('parseNum', () => {
  it.each([
    ['5858', 5858],
    ['5,858', 5858],
    ['12,345,678.5', 12345678.5],
    ['5 858', 5858],
    ['5\u00a0858,5', 5858.5],
    ['5858.5', 5858.5],
    ['5858,5', 5858.5],
    ['5858 mm', 5858],
    ['−2.5', -2.5],
    ['.5', 0.5],
    ['5.', 5],
  ])('English: %s → %d', (text, v) => expect(parseNum(text, '.')).toBe(v));

  it.each([
    ['5,858', 5.858],
    ['5\u202f858,5', 5858.5],
    ['5858 мм', 5858],
    ['1.234.567,5', 1234567.5],
    ['5.5', 5.5],
  ])('Russian: %s → %d', (text, v) => expect(parseNum(text, ',')).toBe(v));

  it.each(['', '-', 'abc', '58x58', '5858 m', '1,2,3', '5..5', '1e3', 'Infinity'])('rejects %s', (text) => {
    expect(parseNum(text, '.')).toBeNull();
    expect(parseNum(text, ',')).toBeNull();
  });
});

it('file names keep every language and lose only what file systems forbid', () => {
  expect(fileBase('Дом у озера', 'x')).toBe('Дом-у-озера');
  expect(fileBase('a/b: "c"?', 'x')).toBe('a-b-c');
  expect(fileBase('..', 'pile-field')).toBe('pile-field');
});

it('sameJson ignores key order and undefined', () => {
  expect(sameJson({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2, d: undefined }], a: 1 })).toBe(true);
  expect(sameJson({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
  expect(sameJson({ a: null }, {})).toBe(false);
});

import { describe, expect, it } from 'vitest';
import { FOOT, INCH, inches } from '@buildkit/geometry/units';
import { sizeOf, type Material } from './materials';
import { PRESETS } from './presets';
import { cutMark, feetInches, feetInchesTyped, markText, parseFeetInches, thicknessText } from './units';

/** 7, 16 → 7/16; whole numbers of inches and feet in front. */
function written(all: number, parts: number): string {
  const [feet, rest] = [Math.floor(all / (12 * parts)), all % (12 * parts)];
  const [whole, over] = [Math.floor(rest / parts), rest % parts];
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const by = gcd(over, parts);
  const inch = [whole || (!over && !feet) ? `${whole}` : '', over ? `${over / by}/${parts / by}` : ''].filter(Boolean).join(' ');
  return [feet ? `${feet}'` : '', inch && `${inch}"`].filter(Boolean).join(' ');
}

describe('a field in feet and inches', () => {
  it('shows what was typed: every 1/64 of an inch', () => {
    for (const parts of [2, 16, 64])
      for (let n = 0; n < 60 * 12 * parts; n += parts === 64 ? 7 : 1) {
        const text = written(n, parts);
        expect(feetInchesTyped(parseFeetInches(text)!)).toBe(text);
      }
  });

  it('shows what was typed: decimals, minus, mil', () => {
    for (const text of ['0.35"', '1\' 0.1"', '14.35"', '3.3"', '-2\' 6 1/2"', '0.006"'])
      expect(feetInchesTyped(parseFeetInches(text)!)).toBe(text.replace(/^14\.35"$/, '1\' 2.35"'));
    expect(parseFeetInches('6 mil')).toBe(inches(0.006));
  });

  it('means the same after any number of times', () => {
    for (let mm = 0.1; mm < 9000; mm = mm * 1.07 + 0.3) {
      const once = parseFeetInches(feetInchesTyped(mm))!;
      expect(Math.abs(once - mm)).toBeLessThanOrEqual(INCH / 32 + 1e-6);
      expect(parseFeetInches(feetInchesTyped(once))).toBe(once);
    }
  });
});

describe('a length in feet and inches', () => {
  it('is read as on a tape, and is never 11 16/16 or minus nothing', () => {
    expect([1219.1999, -0.2, 304.7, 2438, 15 / 32, 19 / 32].map((v, i) => feetInches(i < 4 ? v : inches(v)))).toEqual([
      "4'",
      '0"',
      "1'",
      "8'",
      '15/32"',
      '19/32"',
    ]);
  });

  it('of what is thin is in mil', () => {
    expect([0.4, 0.15, 0.5].map((v) => thicknessText(v, 'ftin'))).toEqual(['16 mil', '6 mil', '20 mil']);
    expect([0.4, 0.15, 12, 11.1125].map((v) => thicknessText(v, 'mm'))).toEqual(['0.4', '0.15', '12', '11.1']);
  });

  it('to cut at is the next mark, but a hair is no mark', () => {
    expect([2000, 2000.005, 2000.2].map((v) => cutMark(v, 'mm'))).toEqual([2000, 2000, 2001]);
    expect([8 * FOOT, 3 * FOOT + 0.03, 3 * FOOT + 0.5].map((v) => feetInches(cutMark(v, 'ftin')))).toEqual(["8'", "3'", `3' 1/16"`]);
    expect(cutMark(16 * FOOT, 'ftin')).toBe(16 * FOOT);
  });

  it('reads a mark as finely as it was made', () => {
    expect([1204, 1204.5, 1204.33].map((v) => markText(v, 'mm'))).toEqual(['1204', '1204.5', '1204.3']);
    expect([30, 30 + 3 / 32, 30 + 5 / 64].map((v) => markText(v * INCH, 'ftin'))).toEqual([`2' 6"`, `2' 6 3/32"`, `2' 6 5/64"`]);
  });
});

describe('sizes of goods', () => {
  const of = (id: string) => [...PRESETS.us.materials, ...PRESETS.ca.materials].find((m) => m.id === id)!;

  it('read as on the shelf', () => {
    expect(sizeOf(of('na-2x6'), 'ftin')).toBe('2×6');
    expect(sizeOf(of('na-2x6'), 'mm')).toBe('2×6 (38×140)');
    expect(sizeOf(of('na-osb-716'), 'ftin')).toBe(`8' × 4' × 7/16"`);
    expect(sizeOf(of('na-osb-1932'), 'ftin')).toBe(`8' × 4' × 19/32"`);
  });

  it('of North America are exact: whole 64ths of an inch, except pipes, films and steel', () => {
    const isExact = (mm: number) => Math.abs(((mm / INCH) * 64) % 1) < 1e-6 || Math.abs((((mm / INCH) * 64) % 1) - 1) < 1e-6;
    const sizes = (m: Material): readonly number[] =>
      m.kind === 'stick' && !m.profile && !m.pile ? [m.width, m.height, ...m.stock] : m.kind === 'sheet' && m.stuff !== 'steel' ? [m.length, m.width, m.thickness] : []; // prettier-ignore
    for (const m of PRESETS.us.materials.filter((x) => /^(na|us)-/.test(x.id)))
      for (const v of sizes(m)) expect(isExact(v), `${m.id}: ${v} mm`).toBe(true);
  });
});

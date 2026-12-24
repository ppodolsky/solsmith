import { describe, expect, it } from 'vitest';
import type { StickMaterial } from '../materials/materials';
import { findMaterial } from '../materials/presets';
import { flipsOf, type Slants } from '../sawing/flips';
import { layOut, packStock, type Piece } from './packing';

const pieces = (...lengths: number[]): Piece[] => lengths.map((length, i) => ({ id: `p${String(i).padStart(3, '0')}`, length }));
const bought = (p: ReturnType<typeof packStock>) => p.bins.reduce((s, b) => s + b.stock, 0);
const check = (p: ReturnType<typeof packStock>, n: number, kerf: number) => {
  expect(p.bins.reduce((s, b) => s + b.pieces.length, 0) + p.oversize.length).toBe(n);
  for (const b of p.bins) {
    const used = b.pieces.reduce((s, q) => s + q.length, 0) + (b.pieces.length - 1) * kerf;
    expect(b.used).toBeCloseTo(used);
    expect(used).toBeLessThanOrEqual(b.stock + 1e-6);
  }
};

describe('packStock', () => {
  it('counts the saw cut: two 3000 fit 6000 without kerf, not with it', () => {
    expect(packStock(pieces(3000, 3000), [6000], 0).bins).toHaveLength(1);
    expect(packStock(pieces(3000, 3000), [6000], 4).bins).toHaveLength(2);
  });

  it('needs one cut less than pieces: 3 × 1330 + 2 × 5 = 4000', () => {
    const p = packStock(pieces(1330, 1330, 1330), [4000], 5);
    expect(p.bins).toHaveLength(1);
    expect(p.bins[0]!.used).toBe(4000);
  });

  it('takes the shortest stock that does it: 2900 alone comes from 3000, not 6000', () => {
    expect(packStock(pieces(2900), [3000, 4000, 6000], 4).bins.map((b) => b.stock)).toEqual([3000]);
  });

  it('mixes lengths where first-fit wastes: 3500+2400, 3500+2400 from two 6 m sticks', () => {
    const p = packStock(pieces(3500, 3500, 2400, 2400), [6000], 4);
    expect(p.bins).toHaveLength(2);
  });

  it('finds the exact fill best-fit-decreasing misses', () => {
    // BFD puts 5+3 and 4+3+2 … ; the perfect answer is 10 = 5+3+2 and 10 = 4+3+3
    const p = packStock(pieces(5000, 4000, 3000, 3000, 3000, 2000), [10_000], 0);
    expect(bought(p)).toBe(20_000);
    check(p, 6, 0);
  });

  it('sets aside what no stock is long enough for', () => {
    const p = packStock(pieces(6500, 2000), [3000, 6000], 4);
    expect(p.oversize.map((x) => x.length)).toEqual([6500]);
    expect(bought(p)).toBe(3000);
  });

  it('handles nothing, and stays quick and valid on a big job', () => {
    expect(packStock([], [6000], 4)).toEqual({ bins: [], oversize: [] });
    const many = pieces(...Array.from({ length: 600 }, (_, i) => 300 + ((i * 7919) % 5200)));
    const t = performance.now();
    const p = packStock(many, [3000, 4000, 6000], 4);
    expect(performance.now() - t).toBeLessThan(2000);
    check(p, 600, 4);
    const net = many.reduce((s, x) => s + x.length, 0);
    expect(bought(p) / net).toBeLessThan(1.06);
  });
});

describe('slanted ends', () => {
  const T30 = Math.tan(Math.PI / 6);
  const FLIPS = flipsOf(findMaterial('ru-50x200') as StickMaterial);
  const wood = { high: 200, flips: FLIPS };
  const slanted = (n: number, length: number, slants: Slants) =>
    Array.from({ length: n }, (_, i): Piece => ({ id: `s${i}`, length, slants }));

  it('two rafters at 30° lie into each other: 200 · tan 30° = 115.5 less, and a cut of 4 / cos 30° = 4.6', () => {
    const both = slanted(2, 3050, [T30, T30]);
    // tip to tip they are 6104 with the cut, on the stick 6100 − 115.47 + 4.62 = 5989.15
    expect(packStock(both, [6000, 7000], 4).bins.map((b) => b.stock)).toEqual([7000]);
    const [bin, ...more] = packStock(both, [6000, 7000], 4, wood).bins;
    expect(more).toEqual([]);
    expect(bin!.stock).toBe(6000);
    expect(bin!.used).toBeCloseTo(5989.15, 2);
  });

  it('flips braces over so that they lie into each other, and one with a square end starts with it', () => {
    // long edge below, 100 tan 45° shorter above at both ends
    const brace = { high: 100, flips: FLIPS };
    const p = layOut(slanted(3, 1000, [1, -1]), 0, brace);
    expect(p.used).toBeCloseTo(3000 - 2 * 100, 6);
    expect(p.flips.map((t) => t.up)).toEqual([false, true, false]);
    const half = layOut(slanted(2, 1000, [0, -1]), 0, brace);
    expect(half.used).toBeCloseTo(2000 - 100, 6);
    expect(half.flips.map((t) => t.along)).toEqual([false, true]);
  });

  it('never buys more than without them, and all it says fits', () => {
    let seed = 5;
    const next = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
    let won = 0;
    for (let n = 0; n < 150; n++) {
      const angles = [0, 0, 10, 30, 45].map((d) => Math.tan((d * Math.PI) / 180));
      const some = () => angles[Math.floor(next() * angles.length)]! * (next() < 0.5 ? -1 : 1) + 0;
      const shapes = Array.from({ length: 4 }, () => ({ length: Math.round(600 + next() * 3400), slants: [some(), some()] as Slants }));
      const list = Array.from({ length: 5 + Math.floor(next() * 25) }, (_, i): Piece => ({
        id: `p${i}`,
        ...shapes[Math.floor(next() * 4)]!,
      }));
      const [plain, close] = [packStock(list, [3000, 4000, 6000], 4), packStock(list, [3000, 4000, 6000], 4, wood)];
      expect(bought(close)).toBeLessThanOrEqual(bought(plain));
      won += bought(plain) - bought(close);
      expect(close.bins.flatMap((b) => b.pieces.map((p) => p.id)).sort()).toEqual(list.map((p) => p.id).sort());
      for (const b of close.bins) expect(b.used).toBeLessThanOrEqual(b.stock + 1e-6);
    }
    expect(won).toBeGreaterThan(0);
  });

  it('is quick on many', () => {
    const many = Array.from({ length: 300 }, (_, i): Piece => ({ id: `p${i}`, length: 700 + ((i * 7919) % 4200), slants: i % 3 ? [T30, i % 2 ? T30 : -T30] : [0, 0] })); // prettier-ignore
    const t = performance.now();
    packStock(many, [3000, 4000, 6000], 4, wood);
    expect(performance.now() - t).toBeLessThan(2000);
  });
});

describe('a crooked end that is taken off', () => {
  const wood = { high: 200, flips: [], trim: 10 };
  it('costs a stick only where there was no room for it, and leaves a piece as long as its stick alone', () => {
    expect(packStock(pieces(2998, 2998), [6000], 4).bins).toHaveLength(1);
    expect(packStock(pieces(2998, 2998), [6000], 4, wood).bins).toHaveLength(2);
    expect(packStock(pieces(2900, 2900), [6000], 4, wood).bins).toMatchObject([{ stock: 6000, used: 5804 }]);
    expect(packStock(pieces(6000, 3000), [3000, 6000], 4, wood).bins.map((b) => b.stock)).toEqual([6000, 3000]);
    expect(packStock(pieces(6100), [6000], 4, wood).oversize).toHaveLength(1);
  });
});

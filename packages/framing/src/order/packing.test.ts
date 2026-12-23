import { describe, expect, it } from 'vitest';
import { packStock, type Piece } from './packing';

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

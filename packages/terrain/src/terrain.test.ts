import { describe, expect, it } from 'vitest';
import {
  balancedLevel,
  contourInterval,
  earthwork,
  extentOf,
  groundUnder,
  landMesh,
  landSize,
  levelAt,
  levelRange,
  levelsUnder,
  makeLand,
  naturalGround,
  shifted,
  type Survey,
} from './index';

/** A slope of 1 in 10 to the east and 1 in 20 to the north on 20 × 10 m, in metres, far from the origin. */
const slope = (x: number, y: number) => 134.5 + x / 10 + y / 20;
const [E0, N0] = [512_300, 6_184_200];
const plot = (step = 1): Survey => {
  const p: number[] = [];
  for (let x = 0; x <= 20; x += step) for (let y = 0; y <= 10; y += step) p.push(E0 + x, N0 + y, slope(x, y));
  return { points: Float64Array.from(p), triangles: null };
};
const land = makeLand(plot(), { name: 'Plot', unit: 1000 });

describe('a level place on the land', () => {
  const pad = { min: { x: -3000, y: -2000 }, max: { x: 3000, y: 2000 }, level: 0, bank: 2 };
  const ground = groundUnder({ ...land, pad });

  it('is flat, with banks down to the ground there was', () => {
    expect([ground(0, 0), ground(-3000, 2000)]).toEqual([0, 0]);
    expect(naturalGround(land)(-3000, -2000)).toBeCloseTo(-400, 0);
    expect(ground(-3200, -2000)).toBeCloseTo(-100); // 1 down for 2 out
    expect(ground(-8000, 0)).toBeCloseTo(-800, 0);
  });

  it('is drawn', () => {
    const { positions } = landMesh({ ...land, pad });
    let inside = 0;
    for (let i = 0; i < positions.length; i += 3)
      if (Math.abs(positions[i]!) < 2900 && Math.abs(positions[i + 1]!) < 1900) {
        inside++;
        expect(positions[i + 2]).toBeCloseTo(0);
      }
    expect(inside).toBeGreaterThan(100);
  });

  it('knows the levels under it', () => {
    const { highest, lowest, average } = levelsUnder(naturalGround(land), pad);
    expect([highest, lowest, average].map(Math.round)).toEqual([400, -400, 0]);
  });
});

describe('land', () => {
  it('is moved and turned under a building that stays', () => {
    const [house, spot] = [{ x: 4000, y: 1000 }, { x: -2000, y: 500 }]; // prettier-ignore
    const there = levelAt(land, spot)!;
    for (const turn of [0, 30, -120]) expect(levelAt(shifted(land, house, spot, turn), house)).toBeCloseTo(there, 3);
  });

  it('keeps the size, the levels and the shape of a survey', () => {
    expect(landSize(land)).toEqual({ x: 20_000, y: 10_000 });
    expect(land.step).toBe(200);
    const { min, max } = levelRange(land);
    expect([min, max]).toEqual([134_500, 137_000]);
    // the middle of the plot is the origin of the project, at level 0
    expect(levelAt(land, { x: 0, y: 0 })).toBeCloseTo(0);
    expect(levelAt(land, { x: 3170, y: -1410 })).toBeCloseTo(317 - 70.5, 0);
  });

  it('lies as it is put: moved, turned, at another level', () => {
    const put = { ...land, at: { x: 5000, y: 5000 }, turn: 90, zero: 135_000 };
    // turned a quarter anticlockwise, what was east is north
    expect(levelAt(put, { x: 0, y: 2000 })).toBeCloseTo((slope(7, 5) - 135) * 1000, 0);
    expect(levelAt(put, { x: -2000, y: 0 })).toBeCloseTo((slope(5, 7) - 135) * 1000, 0);
  });

  it('ends where the survey ends, but the ground under a project does not', () => {
    expect(levelAt(land, { x: 10_100, y: 0 })).toBeNull();
    expect(groundUnder(land)(14_000, 0)).toBeCloseTo(1000, 0);
  });

  it('takes sparse points and a million of them', () => {
    const corners = makeLand(
      { points: Float64Array.of(0, 0, 10, 20, 0, 12, 20, 10, 12.5, 0, 10, 10.5), triangles: null },
      { name: '', unit: 1000 },
    );
    expect(levelAt({ ...corners, zero: 0 }, { x: 0, y: 0 })! / 1000).toBeCloseTo(11.25, 1);
    const n = 300_000;
    const cloud = new Float64Array(n * 3);
    // evenly scattered without a random generator
    for (let i = 0; i < n; i++) {
      const [x, y] = [((i * 0.754877666) % 1) * 20, ((i * 0.569840291) % 1) * 10];
      cloud.set([x, y, slope(x, y)], i * 3);
    }
    const scan = makeLand({ points: cloud, triangles: null }, { name: '', unit: 1000 });
    const zero = scan.zero;
    expect(levelAt(scan, { x: 5000, y: 2000 })! + zero).toBeCloseTo((slope(15, 7) + 0) * 1000, -2);
  });

  it('is not stretched by a point that no triangle uses', () => {
    const { points } = plot(10);
    const all = Float64Array.from([...points, 9e6, 9e6, 0]);
    const triangles = Uint32Array.of(0, 1, 2, 1, 2, 3, 2, 3, 4, 3, 4, 5);
    expect(landSize(makeLand({ points: all, triangles }, { name: '', unit: 1000 }))).toEqual({ x: 20_000, y: 10_000 });
  });

  it('goes on past its gaps as at the nearest measured spot', () => {
    const gap = { ...land, levels: land.levels.map((z, k) => (k % land.columns > 50 ? null : z)) };
    const at = (x: number, l = land) => naturalGround(l)(x, 0);
    expect(at(2000, gap)).toBeCloseTo(at(0), 0);
    expect(at(-1000, gap)).toBeCloseTo(at(-1000), 5);
  });

  it('refuses what is no surface', () => {
    const of =
      (...p: number[]) =>
      () =>
        makeLand({ points: Float64Array.from(p), triangles: null }, { name: '', unit: 1000 });
    expect(of(0, 0, 1, 1, 1, 1)).toThrow('fewPoints');
    expect(of(0, 0, 1, 1, 0, 1, 2, 0, 1)).toThrow('line');
    expect(of(0, 0, 1, 1, 1, 1, 2, 2, 1)).toThrow('line');
    expect(of(0, 0, 1, 90_000, 0, 1, 0, 90_000, 1)).toThrow('huge');
  });

  it('draws its triangles and lines of equal level', () => {
    const mesh = landMesh(land, contourInterval(land));
    expect(mesh.triangles.length / 3).toBe((land.columns - 1) * (land.rows - 1) * 2);
    expect(contourInterval(land)).toBe(250);
    expect(mesh.contours.length % 6).toBe(0);
    // every line keeps its level, a whole number of intervals as surveyed
    for (let i = 2; i < mesh.contours.length; i += 3) {
      const level = (mesh.contours[i]! + land.zero) / 250;
      expect(Math.abs(level - Math.round(level))).toBeLessThan(1e-6);
    }
  });
});

describe('earthwork', () => {
  const flat = () => 0;
  const pad = { min: { x: -2000, y: -1000 }, max: { x: 2000, y: 1000 } };
  const around = (m: number, lowest = 0, highest = 0) => ({ min: { x: -m, y: -m }, max: { x: m, y: m }, lowest, highest });

  it('is a box with straight sides, and a frustum with banks', () => {
    const straight = earthwork(flat, { ...pad, level: -1000, bank: 0 }, around(50_000));
    expect(straight.cut).toBeCloseTo(8, 5);
    expect(straight.fill).toBe(0);
    // 4 × 2 m at the bottom, banks 1 : 1 with round corners: 8 + 12 / 2 + π / 3
    const banked = earthwork(flat, { ...pad, level: -1000, bank: 1 }, around(50_000));
    expect(banked.cut).toBeCloseTo(8 + 6 + Math.PI / 3, 0);
    expect(banked.area).toBeCloseTo(8 + 12 + Math.PI, 0);
    expect(earthwork(flat, { ...pad, level: 1000, bank: 1 }, around(50_000)).fill).toBeCloseTo(banked.cut, 5);
  });

  it('reaches a steep hill a little away from the place, and ends with the survey', () => {
    // level for 3 m, then a wall of earth 20 m high
    const hill = (x: number) => (x > 5000 ? 20_000 : 0);
    const place = { ...pad, level: 0, bank: 1 };
    const { cut } = earthwork(hill, place, around(100_000, 0, 20_000));
    expect(cut).toBeGreaterThan(17 * 2 * 8); // over its two metres alone more than half of 17 × 17 m
    expect(earthwork(hill, place, around(4000, 0, 20_000)).cut).toBe(0);
  });

  it('is worked out at once, whatever level is typed', () => {
    const pad = { min: { x: -3000, y: -2000 }, max: { x: 3000, y: 2000 }, bank: 2 };
    const holes = { ...land, levels: land.levels.map((z, k) => (k % 7 ? z : null)) };
    const start = performance.now();
    for (const level of [1, 13_000, -134_500, 9_000_000]) earthwork(naturalGround(holes), { ...pad, level }, extentOf(holes));
    expect(performance.now() - start).toBeLessThan(1000);
    const [there, around] = [extentOf(land), extentOf({ ...land, turn: 90 })];
    expect([there.max.x - there.min.x, around.max.x - around.min.x].map(Math.round)).toEqual([20_000, 10_000]);
  });

  it('finds the level that needs no lorry', () => {
    const hill = (x: number) => x / 5;
    const level = balancedLevel(hill, { ...pad, bank: 0 }, around(50_000, -10_000, 10_000));
    expect(Math.abs(level)).toBeLessThan(3);
    const { cut, fill } = earthwork(hill, { ...pad, bank: 0, level }, around(50_000, -10_000, 10_000));
    expect(cut).toBeGreaterThan(0.5);
    expect(cut / fill).toBeCloseTo(1, 1);
  });
});

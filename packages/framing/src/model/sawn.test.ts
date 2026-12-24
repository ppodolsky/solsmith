import { describe, expect, it } from 'vitest';
import type { Flat } from '@buildkit/geometry';
import { vec } from '@buildkit/geometry/vec3';
import type { Cutout } from '../joints/cutout';
import { findMaterial } from '../materials/presets';
import { boundsOf, memberLength, memberSolid } from './geometry';
import type { Member } from './model';
import { openEdges, solidVolume } from './solid';
import type { StickMaterial } from '../materials/materials';

const board = findMaterial('ru-50x200') as StickMaterial;
const stick = (more: Partial<Member> = {}): Member => ({
  id: 'a', kind: 'member', role: 'rafter', material: board.id, start: vec(0, 0, 0), end: vec(1000, 0, 0), roll: 0, cutStart: 0, cutEnd: 0, ...more,
}); // prettier-ignore
const cut = (face: Cutout['face'], outline: readonly Flat[]): Cutout => ({ kind: 'notch', face, outline });
const box = (face: Cutout['face'], a: number, b: number, c: number, d: number) => cut(face, [[a, c], [b, c], [b, d], [a, d]]); // prettier-ignore
const sound = (m: Member, asked: readonly Cutout[]) => {
  const s = memberSolid(m, board, asked);
  expect(openEdges(s)).toBe(0);
  return solidVolume(s);
};

describe('the body of a stick with pieces sawn out', () => {
  // 1000 × 200 × 50 = 10 000 cm³
  it('is less by what is sawn out, on either face, in the middle of an edge and at an end', () => {
    expect(sound(stick(), [box('wide', 400, 500, -100, -60)])).toBeCloseTo(10e6 - 100 * 40 * 50, 0);
    expect(sound(stick(), [box('wide', -10, 100, 60, 120)])).toBeCloseTo(10e6 - 100 * 40 * 50, 0);
    expect(sound(stick(), [box('narrow', 900, 1000, 0, 25)])).toBeCloseTo(10e6 - 100 * 25 * 200, 0);
    expect(sound(stick(), [cut('wide', [[300, -100], [400, -100], [350, -50]])])).toBeCloseTo(10e6 - 2500 * 50, 0); // prettier-ignore
  });

  it('counts what both faces take away once', () => {
    // 100 long: 40 of 200 through all 50, and 25 of 50 through all 200
    expect(sound(stick(), [box('wide', 400, 500, -100, -60), box('narrow', 400, 500, 0, 25)])).toBeCloseTo(
      10e6 - 100 * (40 * 50 + 25 * 200 - 40 * 25),
      0,
    );
    // they only touch each other along the stick
    expect(sound(stick(), [box('wide', 400, 500, -100, -60), box('narrow', 500, 600, 0, 25)])).toBeCloseTo(10e6 - 100 * (2000 + 5000), 0);
  });

  it('keeps its slanted ends', () => {
    const m = stick({ cutStart: 30, cutEnd: -20 });
    const whole = boundsOf(memberSolid(m, board).positions)!;
    const v = sound(m, [box('narrow', 300, 400, -25, 0), box('wide', 600, 700, 50, 100)]);
    expect(v).toBeCloseTo(10e6 - 100 * 25 * 200 - 100 * 50 * 50, 0);
    const now = boundsOf(memberSolid(m, board, [box('narrow', 300, 400, -25, 0)]).positions)!;
    for (const k of ['x', 'y', 'z'] as const) expect([now.min[k], now.max[k]]).toEqual([expect.closeTo(whole.min[k], 6), expect.closeTo(whole.max[k], 6)]); // prettier-ignore
    // a notch at a slanted end leaves no sliver at its tip
    const notched = memberSolid({ ...m, notches: [{ from: 0, to: 100, deep: 60 }] }, board);
    expect(openEdges(notched)).toBe(0);
    expect(boundsOf(notched.positions.filter((p) => p.z > 45))!.min.x).toBeCloseTo(100, 6);
  });

  it('is closed whatever is sawn out', () => {
    let seed = 11;
    const next = (a: number, b: number) => a + ((b - a) * (seed = (seed * 16_807) % 2_147_483_647)) / 2_147_483_647;
    for (let n = 0; n < 200; n++) {
      const m = stick({ cutStart: next(-50, 50), cutEnd: next(-50, 50), end: vec(next(500, 1500), next(0, 900), next(0, 900)), roll: next(0, 360) }); // prettier-ignore
      const asked = Array.from({ length: 4 }, (_, i) => {
        const [half, x] = [i % 2 ? 25 : 100, next(-50, memberLength(m))];
        return box(i % 2 ? 'narrow' : 'wide', x, x + next(10, 200), next(-1.2, 0.5) * half, next(0.6, 1.2) * half * (n % 3 ? 1 : 0.7));
      });
      const s = memberSolid(m, board, asked);
      expect(openEdges(s), String(n)).toBe(0);
      expect(solidVolume(s)).toBeGreaterThan(0);
    }
  });

  it('stays whole when nothing would be left, and pipes are not sawn into', () => {
    expect(solidVolume(memberSolid(stick(), board, [box('wide', -10, 1010, -110, 110)]))).toBeCloseTo(10e6, 0);
    const tube = findMaterial('ru-tube-100x100x4') as StickMaterial;
    expect(memberSolid(stick(), tube, [box('wide', 0, 100, 0, 100)])).toEqual(memberSolid(stick(), tube));
  });
});

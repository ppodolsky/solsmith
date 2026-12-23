import { describe, expect, it } from 'vitest';
import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import { cutLength, itemSolid, memberCorners, memberFrame, memberVolume, panelArea, panelExtent, panelSolid, rollFor } from './geometry';
import { solidVolume } from './solid';
import { findMaterial } from '../materials/presets';
import type { StickMaterial } from '../materials/materials';
import type { Member, Panel } from './model';

const board = findMaterial('ru-50x200') as StickMaterial;
const member = (start: Vec3, end: Vec3, extra: Partial<Member> = {}): Member => ({
  id: 'm',
  kind: 'member',
  role: 'stick',
  material: board.id,
  start,
  end,
  roll: 0,
  cutStart: 0,
  cutEnd: 0,
  ...extra,
});
const close = (a: Vec3, b: Vec3) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
  expect(a.z).toBeCloseTo(b.z, 6);
};
/** Every edge is used once in each direction: the solid is closed and consistently turned. */
const isClosed = (triangles: readonly number[]): boolean => {
  const edges = new Map<string, number>();
  for (let i = 0; i < triangles.length; i += 3)
    for (const [a, b] of [
      [0, 1],
      [1, 2],
      [2, 0],
    ] as const) {
      const [p, q] = [triangles[i + a]!, triangles[i + b]!];
      const key = p < q ? `${p}-${q}` : `${q}-${p}`;
      edges.set(key, (edges.get(key) ?? 0) + (p < q ? 1 : 1000));
    }
  return [...edges.values()].every((v) => v === 1001);
};

describe('members', () => {
  it('stands a level stick on its narrow side', () => {
    const f = memberFrame(member(vec(0, 0, 0), vec(1000, 0, 0)));
    close(f.up, vec(0, 0, 1));
    const zs = memberCorners(member(vec(0, 0, 0), vec(1000, 0, 0)), board).map((p) => p.z);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(200);
  });

  it('finds the roll that turns the larger side to a direction', () => {
    const [a, b] = [vec(0, 0, 0), vec(1000, 0, 0)];
    close(memberFrame(member(a, b, { roll: rollFor(vec(1, 0, 0), vec(0, 1, 0)) })).up, vec(0, 1, 0));
    close(memberFrame(member(a, vec(0, 0, 9), { roll: rollFor(vec(0, 0, 1), vec(1, 0, 0)) })).up, vec(1, 0, 0));
  });

  it('measures a square-cut stick: 50×200×3000 is 0.03 m³', () => {
    const m = member(vec(0, 0, 0), vec(0, 3000, 0));
    expect(cutLength(m, board)).toBe(3000);
    expect(memberVolume(m, board)).toBe(30_000_000);
  });

  it('lengthens a plumb-cut rafter: 4000 along the centre at 30° needs 4000 + 200·tan 30° = 4115.47', () => {
    const p = Math.PI / 6;
    const m = member(vec(0, 0, 0), vec(0, 4000 * Math.cos(p), 4000 * Math.sin(p)), { cutStart: 30, cutEnd: 30 });
    expect(cutLength(m, board)).toBeCloseTo(4115.47, 2);
    // both end faces are vertical: all four corners share one y
    const c = memberCorners(m, board);
    for (const q of c.slice(0, 4)) expect(q.y).toBeCloseTo(0, 6);
    for (const q of c.slice(4)) expect(q.y).toBeCloseTo(4000 * Math.cos(p), 6);
    // the slant does not change the volume
    const solid = itemSolid(m, findMaterial)!;
    expect(isClosed(solid.triangles)).toBe(true);
    expect(solidVolume(solid)).toBeCloseTo(50 * 200 * 4000, 0);
  });

  it('makes plumb cuts on a rafter running down as well', () => {
    const p = Math.PI / 6;
    const m = member(vec(0, 0, 0), vec(0, 4000 * Math.cos(p), -4000 * Math.sin(p)), { cutStart: -30, cutEnd: -30 });
    for (const q of memberCorners(m, board).slice(0, 4)) expect(q.y).toBeCloseTo(0, 6);
  });
});

describe('panels', () => {
  const wall: Panel = {
    id: 'p',
    kind: 'panel',
    role: 'sheathing',
    material: 'ru-osb-12',
    points: [vec(0, 0, 0), vec(4000, 0, 0), vec(4000, 0, 2500), vec(0, 0, 2500)],
    holes: [[vec(1000, 0, 1000), vec(2000, 0, 1000), vec(2000, 0, 2000), vec(1000, 0, 2000)]],
  };

  it('takes the holes off: 4 × 2.5 − 1 × 1 = 9 m²', () => {
    expect(panelArea(wall)).toBeCloseTo(9e6);
  });

  it('becomes a closed plate of area × thickness, outwards', () => {
    const s = panelSolid(wall, 12);
    expect(isClosed(s.triangles)).toBe(true);
    expect(solidVolume(s)).toBeCloseTo(9e6 * 12, 0);
    expect(Math.min(...s.positions.map((p) => p.y))).toBeCloseTo(-12);
  });

  it('measures a sloping panel along the slope: 3 across, 4 out and 3 up is 5 long', () => {
    const e = panelExtent({ points: [vec(0, 0, 0), vec(3000, 0, 0), vec(3000, 4000, 3000), vec(0, 4000, 3000)] });
    expect(e.across).toBeCloseTo(3000);
    expect(e.along).toBeCloseTo(5000);
  });

  it('closes a box too', () => {
    const s = itemSolid({ id: 'b', kind: 'box', name: '', origin: vec(1, 2, 3), size: vec(10, 20, 30) }, findMaterial)!;
    expect(isClosed(s.triangles)).toBe(true);
    expect(solidVolume(s)).toBeCloseTo(6000);
  });
});

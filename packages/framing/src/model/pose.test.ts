import { dist, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { describe, expect, it } from 'vitest';
import type { StickMaterial } from '../materials/materials';
import { findMaterial } from '../materials/presets';
import { areaVector, itemSolid } from './geometry';
import type { Item, Member, Panel, Turn } from './model';
import { after, facingAbout, ownWay, posed, posedItem, posedPlan, undone, type Pose } from './pose';

const TURNS: readonly Turn[] = [0, 1, 2, 3];
const POSES: readonly Pose[] = [false, true].flatMap((mirror) => TURNS.map((turn) => ({ mirror, turn, by: vec(1200, -340, 50) })));
const POINTS = [vec(0, 0, 0), vec(100, 20, -5), vec(-7, 300, 12)];
const near = (a: Vec3, b: Vec3) => expect(dist(a, b)).toBeLessThan(1e-6);

describe('poses', () => {
  it('one after another are one again, and each can be undone', () => {
    for (const a of POSES)
      for (const p of POINTS) {
        near(posed(undone(a), posed(a, p)), p);
        for (const b of POSES) near(posed(after(a, b), p), posed(a, posed(b, p)));
      }
  });

  it('leave the point alone that they are about', () => {
    const at = vec(500, 700, 0);
    for (const p of POSES) near(posed(facingAbout(at, p), at), at);
  });

  it('take a plan along, and what bears it stays in its own axes', () => {
    const bears = { middle: 2000, piles: { bay: 2000, rows: 3 } } as const;
    const plan = { origin: vec(0, 0, 100), length: 6000, width: 4000, top: 2800, ...bears };
    const turned = { origin: vec(-4000, 0, 110), length: 4000, width: 6000, top: 2810, ...bears };
    expect(posedPlan({ mirror: false, turn: 1, by: vec(0, 0, 10) }, plan)).toEqual(turned);
  });

  it('say which way of its own a direction of the drawing is', () => {
    const back = vec(0, 1, 0);
    near(ownWay({ mirror: true, turn: 0 }, back), vec(0, -1, 0));
    // turned anticlockwise its right side looks to the back
    near(ownWay({ mirror: false, turn: 1 }, back), vec(1, 0, 0));
  });
});

describe('a thing in a pose', () => {
  const profiled = (id: string, profile: NonNullable<StickMaterial['profile']>): StickMaterial => ({
    ...(findMaterial('ru-50x150') as StickMaterial),
    id,
    profile,
  });
  const own = [profiled('angle', { shape: 'angle', wall: 5 }), profiled('channel', { shape: 'channel', web: 5, flange: 8 })];
  const find = (id: string) => own.find((m) => m.id === id) ?? findMaterial(id);
  const stick = (material: string, end: Vec3, roll = 0): Member => ({
    ...{ id: 'a', kind: 'member', role: 'stick', material, start: vec(100, 200, 300), end, roll, cutStart: 10, cutEnd: 25 },
  });
  const [level, sloping, upright] = [vec(3100, 200, 300), vec(100, 2200, 1300), vec(100, 200, 2700)];
  const THINGS: Readonly<Record<string, Item>> = {
    'a level board': stick('ru-50x150', level),
    'a rolled board on a slope': stick('ru-50x150', sloping, 30),
    'a post': stick('ru-50x150', upright, 20),
    'an angle': stick('angle', level),
    'an angle on a slope': stick('angle', sloping, 90),
    'an upright channel': stick('channel', upright),
    'a clamp': { id: 'a', kind: 'part', part: 'corner-clamp', at: vec(100, 200, 300), turn: 1 },
    'a box': { id: 'a', kind: 'box', name: 'Shed', origin: vec(10, 20, 30), size: vec(3000, 2000, 2200) },
  };
  /** Every corner of what is drawn, whatever the order. */
  const corners = (points: readonly Vec3[]) => [...new Set(points.map((p) => [p.x, p.y, p.z].map((v) => (Math.round(v * 100) + 0) / 100).join(' ')))].sort(); // prettier-ignore

  it.each(Object.entries(THINGS))('takes all of its shape along: %s', (_, thing) => {
    for (const pose of POSES) {
      const now = corners(itemSolid(posedItem(thing, pose, find), find)!.positions);
      expect(now, JSON.stringify(pose)).toEqual(corners(itemSolid(thing, find)!.positions.map((p) => posed(pose, p))));
    }
  });

  it('keeps a surface facing out, and its first edge', () => {
    const wall: Panel = {
      ...{ id: 'p', kind: 'panel', role: 'sheathing', material: 'ru-osb-9', holes: [] },
      points: [vec(0, 0, 0), vec(3000, 0, 0), vec(3000, 0, 2500), vec(0, 0, 2500)],
    };
    for (const pose of POSES) {
      const now = posedItem(wall, pose, find) as Panel;
      const out = areaVector(wall.points);
      near(areaVector(now.points), posed({ ...pose, by: vec(0, 0, 0) }, out));
      const edge = [wall.points[0]!, wall.points[1]!].map((p) => posed(pose, p));
      expect(corners(now.points.slice(0, 2))).toEqual(corners(edge));
    }
  });
});

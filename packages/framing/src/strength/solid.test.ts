import { runScript } from '@buildkit/script/run';
import { describe, expect, it } from 'vitest';
import { emptyModel } from '../model/model';
import { findMaterial, PRESETS } from '../materials/presets';
import { BUILDING } from '../script';
import { judge } from './safety';
import type { Verdict } from './types';

const roofOn = (house: string): Verdict => {
  const { model } = runScript(
    `site({ code: "ru", snow: 1.8, wind: 0.23, soil: "firm", place: "Москва" }); house({ warm: true, ${house}, length: 9000, width: 7000, name: "H" }); roof({ on: "H", shape: "gable", pitch: 35 })`,
    { name: '', model: emptyModel('ru') },
    BUILDING,
    { step: 1 },
  ).state;
  return judge(model, model.site!, (id) => findMaterial(id), PRESETS.ru.materials).find((x) => x.v)!.v!;
};

describe('a roof on walls without studs', () => {
  it('goes down through blocks to the strip', () => {
    const v = roofOn('wall: "masonry"');
    expect(v.state).toBe('go');
    const wall = v.parts.find((p) => p.kind === 'wall')!;
    expect(wall).toMatchObject({ material: 'ru-aac-400-375', count: 4 });
    const pressed = wall.checks.find((c) => c.kind === 'compression')!;
    // snow and roof about 2.5 kPa over 3.8 m, half as much again, and 3 m of blocks: some 25 kN per m on 375 mm
    expect(pressed.value).toBeGreaterThan(0.04);
    expect(pressed.value).toBeLessThan(0.15);
    expect(v.needs.some((n) => n.kind === 'strip')).toBe(true);
  });

  it('goes down through timbers, and says how close their dowels are', () => {
    const v = roofOn('wall: "timber"');
    expect(v.state).toBe('go');
    expect(v.parts.find((p) => p.kind === 'wall')!.checks.map((c) => c.kind)).toEqual(['crushing']);
    const dowels = v.needs.find((n) => n.kind === 'dowels')!;
    expect(dowels.size).toBeGreaterThanOrEqual(300);
    expect(dowels.size).toBeLessThanOrEqual(1500);
  });

  it('is not held by a wall too thin for its height', () => {
    const [thick, thin] = [375, 200].map((t) => roofOn(`wall: "masonry", block: "ru-aac-400-${t}", thick: ${t}, foot: "swedish"`).parts.find((p) => p.kind === 'wall')!.use); // prettier-ignore
    expect(thin!).toBeGreaterThan(1.5 * thick!);
  });
});

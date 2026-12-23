import { describe, expect, it } from 'vitest';
import { PRESETS } from '../presets';
import type { StickMaterial } from '../materials';
import { shapeOf } from './shape';

const stick = (patch: Partial<StickMaterial>): StickMaterial => ({
  kind: 'stick',
  id: 'x',
  label: { en: '', ru: '' },
  basis: 'custom',
  width: 50,
  height: 200,
  stock: [],
  ...patch,
});

describe('shapes', () => {
  it('knows a plank on edge and lying', () => {
    const edge = shapeOf(stick({}));
    expect(edge.area).toBeCloseTo(10_000);
    expect(edge.W).toBeCloseTo((50 * 200 ** 2) / 6);
    expect(edge.I).toBeCloseTo((50 * 200 ** 3) / 12);
    expect(shapeOf(stick({}), true).W).toBeCloseTo((200 * 50 ** 2) / 6);
    expect(edge.rMin).toBeCloseTo(50 / Math.sqrt(12));
  });
  it('knows a square tube and a pipe', () => {
    const tube = shapeOf(stick({ width: 80, height: 80, substance: 'steel', profile: { shape: 'tube', wall: 4 } }));
    expect(tube.I).toBeCloseTo((80 ** 4 - 72 ** 4) / 12, -1);
    const pipe = shapeOf(stick({ width: 108, height: 108, substance: 'steel', profile: { shape: 'pipe', wall: 4 } }));
    const exact = (Math.PI * (108 ** 4 - 100 ** 4)) / 64;
    expect(Math.abs(pipe.I / exact - 1)).toBeLessThan(0.03);
  });
  it('has sane numbers for every section on sale', () => {
    for (const p of Object.values(PRESETS))
      for (const m of p.materials) if (m.kind === 'stick') for (const v of Object.values(shapeOf(m))) expect(v).toBeGreaterThan(0);
  });

  it('takes the weakest axis of an angle, which runs across its corner', () => {
    const angle = PRESETS.ru.materials.find((m): m is StickMaterial => m.id === 'ru-angle-50x5')!;
    // EN 10056-1, 50 × 50 × 5: i = 15.1 mm over a side, 9.7 mm at the least
    expect(shapeOf(angle).r).toBeCloseTo(15.2, 0);
    expect(shapeOf(angle).rMin).toBeGreaterThan(9.3);
    expect(shapeOf(angle).rMin).toBeLessThan(10.1);
  });
});

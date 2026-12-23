import { describe, expect, it } from 'vitest';
import { rusted, sectionArea, shapeOf, type Section } from './section';

const stick = (patch: Partial<Section>): Section => ({ width: 50, height: 200, ...patch });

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
    const tube = shapeOf(stick({ width: 80, height: 80, profile: { shape: 'tube', wall: 4 } }));
    expect(tube.I).toBeCloseTo((80 ** 4 - 72 ** 4) / 12, -1);
    const pipe = shapeOf(stick({ width: 108, height: 108, profile: { shape: 'pipe', wall: 4 } }));
    const exact = (Math.PI * (108 ** 4 - 100 ** 4)) / 64;
    expect(Math.abs(pipe.I / exact - 1)).toBeLessThan(0.03);
  });
  it('has the same area by its outline and by its formula', () => {
    for (const profile of [
      undefined,
      { shape: 'tube', wall: 5 },
      { shape: 'angle', wall: 5 },
      { shape: 'channel', web: 5, flange: 8 },
      { shape: 'beam', web: 5, flange: 8 },
    ] as const)
      // prettier-ignore
      expect(shapeOf(stick({ width: 80, height: 120, profile })).area).toBeCloseTo(sectionArea(stick({ width: 80, height: 120, profile })));
  });
  it('gets thinner with rust, but only what is hollow', () => {
    const pipe = stick({ width: 108, height: 108, profile: { shape: 'pipe', wall: 4 } });
    expect(rusted(pipe)).toMatchObject({ width: 106, profile: { wall: 3 } });
    expect(rusted(stick({}))).toEqual(stick({}));
  });

  it('takes the weakest axis of an angle, which runs across its corner', () => {
    const angle = stick({ width: 50, height: 50, profile: { shape: 'angle', wall: 5 } });
    // EN 10056-1, 50 × 50 × 5: i = 15.1 mm over a side, 9.7 mm at the least
    expect(shapeOf(angle).r).toBeCloseTo(15.2, 0);
    expect(shapeOf(angle).rMin).toBeGreaterThan(9.3);
    expect(shapeOf(angle).rMin).toBeLessThan(10.1);
  });
});

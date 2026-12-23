import { describe, expect, it } from 'vitest';
import { CODE_IDS, frostDepth, frostPlaces, neverThaws, RU_TOWNS } from './index';

const depth = (code: Parameters<typeof frostDepth>[0], id: string) => frostDepth(code, id, 'firm')!.depth;

describe('depth of frost', () => {
  it('knows hundreds of places, each once', () => {
    const counts = CODE_IDS.map((c) => {
      const ids = frostPlaces(c).map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
      return ids.length;
    });
    expect(counts.every((n) => n > 50)).toBe(true);
    // every town of the Russian list is known, never thaws, or has no station within 80 km
    const towns = RU_TOWNS.map(([t]) => t).filter((t) => !frostDepth('ru', t, 'firm') && !neverThaws('ru', t));
    expect(towns.length).toBeLessThan(20);
  });

  it('follows SP 22 in Russia', () => {
    expect(depth('ru', 'Москва')).toBeCloseTo(1.1 * 0.23 * Math.sqrt(22), 5);
    expect(frostDepth('ru', 'Москва', 'sand')!.depth).toBeGreaterThan(depth('ru', 'Москва'));
    expect(frostDepth('ru', 'Энгельс', 'firm')).toMatchObject({ station: 'Саратов', km: 10 });
    expect(frostDepth('ru', 'Якутск', 'firm')).toBeNull();
    expect(frostDepth('ru', undefined, 'firm')).toBeNull();
  });

  it('takes the rule of the place, else the deeper of what is said and what the cold makes', () => {
    expect(frostDepth('us', 'Milwaukee, WI', 'firm')).toMatchObject({ by: 'rule', depth: 48 * 0.0254 });
    expect(frostDepth('us', 'Boston, MA', 'firm')).toMatchObject({ by: 'list', depth: 48 * 0.0254 });
    expect(frostDepth('us', 'Spokane, WA', 'firm')!.depth).toBeGreaterThan(0.6);
    // 0.508 (712 / 200)^0.486 m is 37 in, a little over the 36 in of the list
    expect(depth('us', 'Denver, CO') / 0.0254).toBeCloseTo(37, 0);
    expect(depth('us', 'Phoenix, AZ')).toBe(0);
  });

  it('comes close to what is usual in Canada and Europe', () => {
    expect(depth('ca', 'Toronto, ON')).toBeGreaterThan(1);
    expect(depth('ca', 'Toronto, ON')).toBeLessThan(1.6);
    expect(depth('ca', 'Winnipeg, MB')).toBeGreaterThan(2);
    expect(frostDepth('eu', 'Ainaži, Latvia', 'sand')!.depth).toBeCloseTo(1.2 * 1.16, 5);
    expect(depth('eu', 'Oslo, Norway')).toBeGreaterThan(1.2);
  });

  it('says where the ground may never thaw', () => {
    expect(neverThaws('ru', 'Якутск')).toBe(true);
    expect(neverThaws('ca', 'Yellowknife, NT')).toBe(true);
    expect(neverThaws('us', 'Fairbanks, AK')).toBe(true);
    expect(neverThaws('us', 'Boston, MA')).toBe(false);
    expect(neverThaws('us', undefined)).toBe(false);
  });
});

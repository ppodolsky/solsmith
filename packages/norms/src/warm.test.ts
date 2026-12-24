import { describe, expect, it } from 'vitest';
import { U_US } from '@buildkit/geometry/units';
import { CODE_IDS, DOCS, airWants, degreeDays, heatWants, insidePressure, isTooWarmForFilm, recoveryWant, skinMargin, skinsOf, sunWant, usualInside, WARM_PARTS, weatherAt, weatherPlaces, type CodeId, type WarmHouse } from './index'; // prettier-ignore

const at = (code: CodeId, place: string) => weatherAt(code, place)!;
const frame: WarmHouse = { wall: 'frame', inside: 20, hasRecovery: false, heatsFloor: false };

describe('how well surfaces have to hold heat', () => {
  it('goes by degree-days in Russia', () => {
    const w = at('ru', 'Москва');
    const days = degreeDays(w, 20);
    expect(days).toBeGreaterThan(4000);
    expect(days).toBeLessThan(5000);
    const want = heatWants('ru', w, frame);
    expect(want.wall!.r).toBeCloseTo(0.00035 * days + 1.4, 6);
    expect(want.roof!.r).toBeCloseTo(0.0005 * days + 2.2, 6);
    expect(want.window!.r).toBeGreaterThan(0.63);
    expect(want.window!.r).toBeLessThan(0.73);
    // a warmer house loses more over the season
    expect(heatWants('ru', w, { ...frame, inside: 22 }).wall!.r).toBeGreaterThan(want.wall!.r);
  });

  it('goes by the country in Europe, and says when it has none', () => {
    expect(1 / heatWants('eu', at('eu', 'Lahti, Finland'), frame).wall!.r).toBeCloseTo(0.17, 9);
    expect(1 / heatWants('eu', at('eu', 'Lahti, Finland'), { ...frame, wall: 'timber' }).wall!.r).toBeCloseTo(0.4, 9);
    expect(1 / heatWants('eu', at('eu', 'Rīga, Latvia'), frame).slab!.r).toBeCloseTo(0.2, 9);
    expect(heatWants('eu', at('eu', 'Oslo, Norway'), frame).wall).toMatchObject({ borrowed: true, ref: { doc: 'geg' } });
  });

  it('goes by zones in America', () => {
    const cold = heatWants('us', at('us', 'Minneapolis, MN'), frame);
    expect(1 / cold.wall!.r).toBeCloseTo(0.045 * U_US, 6);
    expect(1 / heatWants('us', at('us', 'Minneapolis, MN'), { ...frame, wall: 'masonry' }).wall!.r).toBeCloseTo(0.06 * U_US, 6);
    expect(cold.slab).toMatchObject({ ground: false });
    expect(heatWants('us', at('us', 'Miami, FL'), frame).slab).toBeNull();
    const plain = heatWants('ca', at('ca', 'Winnipeg, MB'), frame);
    expect(plain.wall!.r).toBe(3.08);
    expect(heatWants('ca', at('ca', 'Winnipeg, MB'), { ...frame, hasRecovery: true }).wall!.r).toBe(2.97);
    expect(heatWants('ca', at('ca', 'Winnipeg, MB'), { ...frame, heatsFloor: true }).slab!.r).toBe(2.84);
  });

  it.each(CODE_IDS)('is known for every place: %s', (code) => {
    for (const place of weatherPlaces(code)) {
      const want = heatWants(code, at(code, place), frame);
      for (const part of WARM_PARTS) {
        const w = want[part];
        if (part !== 'slab') expect(w, `${place} ${part}`).not.toBeNull();
        if (!w) continue;
        expect(w.r, `${place} ${part}`).toBeGreaterThan(0.2);
        expect(w.r, `${place} ${part}`).toBeLessThan(13);
        expect(DOCS[w.ref.doc].use).not.toBe('none');
      }
    }
  });
});

describe('air', () => {
  const rooms = { area: 100, volume: 270, people: 4, bedrooms: 3, baths: 1, toilets: 1, balanced: false };
  it('is counted as each code does', () => {
    expect(airWants('ru', null, rooms).always).toBe(120);
    expect(airWants('ru', null, { ...rooms, people: 1 }).always).toBeCloseTo(0.35 * 270, 9);
    expect(airWants('ru', null, { ...rooms, people: 8 }).always).toBe(300);
    expect(airWants('us', null, rooms).always).toBeCloseTo((0.0508 * 100 + 3.54 * 4) * 3.6, 9);
    expect(airWants('us', null, { ...rooms, balanced: true }).always).toBeCloseTo((0.0508 * 100 + 3.54 * 4) * 3.6 * 0.7, 9);
    expect(airWants('ca', null, rooms).always).toBeCloseTo(22 * 3.6, 9);
    expect(airWants('eu', at('eu', 'Oslo, Norway'), rooms).always).toBeCloseTo(0.42 * 100 * 3.6, 9);
    expect(airWants('eu', at('eu', 'Zone II, Germany'), rooms).always).toBeCloseTo(-20 + 115 + 11, 9);
    expect(airWants('eu', at('eu', 'Lahti, Finland'), rooms).always).toBeCloseTo(126, 9);
  });
  it('has to give heat back in the coldest places of America', () => {
    expect(recoveryWant('us', at('us', 'Minneapolis, MN'))).toMatchObject({ isDue: true, least: 0.65 });
    expect(recoveryWant('us', at('us', 'Miami, FL'))?.isDue).toBe(false);
    expect(recoveryWant('ru', at('ru', 'Москва'))).toBeNull();
  });
});

describe('damp', () => {
  it('has more vapour inside than out, and never more than air can hold', () => {
    for (const code of CODE_IDS)
      for (const t of [-30, -10, 0, 10, 25]) {
        const p = insidePressure(code, 20, { t, pressure: 100 }, null);
        expect(p).toBeGreaterThanOrEqual(100);
        expect(p).toBeLessThan(2338);
      }
    expect(insidePressure('eu', 20, { t: -5, pressure: 300 }, 0.4)).toBeCloseTo(0.4 * 2337, -1);
  });
  it('shows on a poor wall and not on a good one', () => {
    const cold = { inside: 20, design: -23, month: -7, pressure: 1100 };
    expect(skinMargin('ru', 'wall', 3, cold).spare).toBeGreaterThan(0);
    expect(skinMargin('ru', 'wall', 1, cold).spare).toBeLessThan(0);
    expect(skinMargin('eu', 'wall', 4, cold).spare).toBeGreaterThan(0);
    expect(skinMargin('eu', 'wall', 0.4, cold).spare).toBeLessThan(0);
  });
  it('keeps polyethylene out of walls in the south', () => {
    expect(isTooWarmForFilm('us', at('us', 'Miami, FL'))).toBe(true);
    expect(isTooWarmForFilm('us', at('us', 'Minneapolis, MN'))).toBe(false);
    expect(isTooWarmForFilm('ru', at('ru', 'Москва'))).toBe(false);
  });
  it('behind a vented gap the air is still', () => {
    expect(skinsOf('eu', 'wall', true).outside).toBe(0.13);
    expect(skinsOf('ru', 'wall', false)).toEqual({ inside: 1 / 8.7, outside: 1 / 23 });
  });
});

describe('sun and warmth of rooms', () => {
  it('are asked for by latitude', () => {
    expect(sunWant('ru', 60)).toMatchObject({ hours: 2.5, dawn: 1.5 });
    expect(sunWant('ru', 55.8)).toMatchObject({ hours: 2, dawn: 1, days: [112, 234] });
    expect(sunWant('ru', 45)).toMatchObject({ hours: 1.5 });
    expect(sunWant('eu', 52.5)).toMatchObject({ hours: 1.5, low: expect.closeTo(11, 0) });
    expect(sunWant('us', 45)).toBeNull();
  });
  it('are 21 °C where winters are hard in Russia', () => {
    expect(usualInside('ru', at('ru', 'Москва'))).toBe(20);
    expect(usualInside('ru', at('ru', 'Якутск'))).toBe(21);
    expect(usualInside('ca', null)).toBe(22);
  });
});

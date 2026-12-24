import { describe, expect, it } from 'vitest';
import { atticWant, crawlWant, facadeWant, holeIn, hoodsApart, landOf, overRidge, roofGapWant, weatherAt } from './index';

const CM2 = 1e4;

describe('openings of closed spaces', () => {
  it('under a floor of 80 m²', () => {
    // SP 54: 1/400, none under 0.05 m²; IRC: 1/150; NBC: 0.1 m² for 50; Germany: 10 to 20 cm² for each
    expect(crawlWant('ru', 80)).toMatchObject({ free: 0.2, each: 0.05 });
    expect(crawlWant('us', 75).free).toBeCloseTo(0.5, 9);
    expect(crawlWant('ca', 50).free).toBeCloseTo(0.1, 9);
    expect(crawlWant('eu', 80).free).toBeCloseTo(0.16, 9);
  });
  it('of an attic of 90 m²', () => {
    expect(atticWant('ru', null, 90, 30).free).toBeCloseTo(0.3, 9);
    // balanced, a warm zone takes half of what a cold one does
    const [cold, warm] = ['Minneapolis, MN', 'Atlanta, GA'].map((p) => atticWant('us', weatherAt('us', p), 90, 30).free);
    expect(cold).toBeCloseTo(0.6, 9);
    expect(warm).toBeCloseTo(0.3, 9);
    expect(atticWant('ca', null, 90, 30)).toMatchObject({ ends: 0.25 });
    expect(atticWant('ca', null, 90, 5).free).toBeCloseTo(0.6, 9);
  });
  it('of the gap of a roof', () => {
    const ru = roofGapWant('ru', null, 4, 30);
    expect([ru.gap, ru.low! * CM2, ru.top! * CM2]).toEqual([50, 200, 100]);
    // the worked example of the roofers' sheet: 11.42 m of slope takes 228.4 cm² for a metre of eaves
    const run = 11.42 * Math.cos(Math.PI / 6);
    expect(roofGapWant('eu', null, run, 30).low! * CM2).toBeCloseTo(228.4, 1);
    // and 24.32 m² of slopes 121.6 cm² at the ridge
    expect(roofGapWant('eu', null, 12.16 * Math.cos(Math.PI / 6), 30).top! * CM2).toBeCloseTo(121.6, 1);
    expect(roofGapWant('eu', null, 3, 30).low! * CM2).toBeCloseTo(200, 9);
  });
  it('behind cladding, where a number was found', () => {
    expect(facadeWant('ru')?.gap).toBe(40);
    expect(facadeWant('eu')).toMatchObject({ gap: 20 });
    expect(facadeWant('us')).toBeNull();
  });
  it('of ducts: over the roof, apart, and through sticks', () => {
    // SP 7: 0.5 m over a ridge nearer than 1.5 m, level with it up to 3 m, then 10° down
    expect([overRidge(500), overRidge(2000)]).toEqual([500, 0]);
    expect(overRidge(4000)).toBeCloseTo(-705, 0);
    expect(hoodsApart('us').least).toBe(3048);
    // a joist 250 mm deep takes 83 mm at most, a stud of 150 mm 60
    expect([holeIn('joist', 80, 250), holeIn('joist', 100, 250), holeIn('stud', 60, 150), holeIn('stud', 110, 150)]).toEqual(['ok', 'tooBig', 'ok', 'tooBig']); // prettier-ignore
    expect(holeIn('other', 10, 500)).toBe('never');
  });
  it('knows the land', () => {
    expect([landOf('ru', 'C'), landOf('eu', 'II'), landOf('us', undefined)]).toEqual(['town', 'open', 'rough']);
  });
});

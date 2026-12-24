import { describe, expect, it } from 'vitest';
import { saturation } from '@buildkit/physics';
import { CODE_IDS, frostPlaces, weatherAt, weatherPlaces, yearOf } from './index';

describe('weather', () => {
  it.each(CODE_IDS)('is known for every place that frost is known for: %s', (code) => {
    expect(frostPlaces(code).filter((p) => !weatherAt(code, p.id))).toEqual([]);
    expect(weatherAt(code, 'Atlantis')).toBeNull();
    expect(weatherAt(code, undefined)).toBeNull();
  });

  it.each(CODE_IDS)('is possible: %s', (code) => {
    for (const id of weatherPlaces(code)) {
      const w = weatherAt(code, id)!;
      const { mean, swing } = yearOf(w);
      expect([w.monthly.length, w.vapour.length, w.sun.length], id).toEqual([12, 12, 12]);
      expect([w.lat, w.lon, w.design, ...w.monthly, ...w.vapour, ...w.sun].every(Number.isFinite), id).toBe(true);
      expect(w.design, id).toBeLessThan(Math.min(...w.monthly) + 1);
      expect(swing, id).toBeGreaterThan(1);
      expect(mean, id).toBeGreaterThan(-20);
      // air holds no more than it can; over a month that warms and cools its mean may seem to
      w.vapour.forEach((p, m) => expect(p, `${id} ${m}`).toBeLessThan(saturation(w.monthly[m]!) * 1.35 + 40));
      // more sun in June than in December
      expect(w.sun[5]!, id).toBeGreaterThan(w.sun[11]!);
    }
  });

  it.each(CODE_IDS)('has wind for every month: %s', (code) => {
    for (const id of weatherPlaces(code)) {
      const { wind } = weatherAt(code, id)!;
      expect(wind.length, id).toBe(12);
      expect(
        wind.every((v) => v >= 0.5 && v < 16),
        id,
      ).toBe(true);
    }
  });

  it('has the values of the tables', () => {
    expect(weatherAt('ru', 'Москва')!.wind).toEqual([1.7, 1.7, 1.7, 1.7, 1.4, 1.3, 1.2, 1.1, 1.2, 1.5, 1.7, 1.7]);
    expect(weatherAt('ru', 'Москва')).toMatchObject({ design: -23, season: { days: expect.any(Number) } });
    expect(weatherAt('us', 'Minneapolis, MN')?.zone).toMatch(/^6/);
    expect(weatherAt('ru', 'Ангарск')?.station).toEqual({ name: 'Иркутск', km: 39 });
  });
});

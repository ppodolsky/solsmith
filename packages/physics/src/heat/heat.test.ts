import { describe, expect, it } from 'vitest';
import {
  airHeat,
  carbonDioxide,
  ductLoss,
  exchange,
  fanPower,
  fieldResponse,
  insideVapour,
  pumpYears,
  surfaceSwing,
  waterHeat,
  airLambda,
  boreLength,
  boreResistance,
  coldestGround,
  dampness,
  daylight,
  dewPoint,
  e1,
  groundTemperature,
  heating,
  pumpFactor,
  resistance,
  saturation,
  slabSwing,
  slabU,
  stackFlow,
  sunAt,
  sunOn,
  temperatures,
  type Climate,
  type Layer,
} from '.';

const WALL = { inside: 0.13, outside: 0.04 };
const gypsum: Layer = { thickness: 12.5, lambda: 0.25, sd: 0.1 };
const wool: Layer = { thickness: 150, lambda: 0.04, sd: 0.15 };
const osb: Layer = { thickness: 12, lambda: 0.13, sd: 2 };
const foil: Layer = { thickness: 0.2, lambda: 0.33, sd: 100 };

describe('heat through a wall', () => {
  it('adds the layers up', () => {
    const r = resistance([gypsum, wool, osb], WALL);
    expect(r.total).toBeCloseTo(0.17 + 0.05 + 3.75 + 0.0923, 3);
    expect(r.bridged).toBeCloseTo(0, 6);
  });
  it('takes the mean of the two limits where studs cross the wool', () => {
    // the timber frame of the BR 443 example: 90 mm wool with 15 % timber behind brick
    const { total } = resistance(
      [
        { thickness: 12.5, lambda: 0.25, sd: 0 },
        { thickness: 90, lambda: 0.038, sd: 0, studs: { of: 'stud', share: 0.15, lambda: 0.13 } },
      ],
      WALL,
    );
    const [a, b] = [0.22 + 0.09 / 0.038, 0.22 + 0.09 / 0.13];
    const upper = 1 / (0.85 / a + 0.15 / b);
    const lower = 0.22 + 0.09 / (0.85 * 0.038 + 0.15 * 0.13);
    expect(total).toBeCloseTo((upper + lower) / 2, 6);
  });
  it('is coldest where it should be, and reaches both sides', () => {
    const t = temperatures([gypsum, wool, osb], WALL, 20, -20);
    expect(t).toHaveLength(4);
    expect(t[0]!).toBeLessThan(20);
    expect(t[0]!).toBeGreaterThan(18);
    expect(t[3]!).toBeGreaterThan(-20);
    expect([...t].sort((a, b) => b - a)).toEqual(t);
  });
  it('knows that air resists more to heat going down', () => {
    expect(0.05 / airLambda(50, 'down')).toBeCloseTo(0.21, 6);
    expect(0.05 / airLambda(50, 'up')).toBeCloseTo(0.16, 6);
    expect(0.02 / airLambda(20, 'side')).toBeCloseTo(0.175, 6);
  });
});

describe('vapour', () => {
  it('knows what air can hold', () => {
    expect(saturation(20)).toBeCloseTo(2337, -1);
    expect(saturation(-10)).toBeCloseTo(260, -1);
    for (const t of [-15, 0.5, 9.3, 20]) expect(dewPoint(saturation(t))).toBeCloseTo(t, 6);
  });
  const month = (t: number, rh: number, inside = 0.5): Climate => ({
    inside: { t: 20, pressure: inside * saturation(20) },
    outside: { t, pressure: rh * saturation(t) },
  });
  const outside = [-10, -9, -3, 5, 12, 16, 18, 16, 11, 5, -2, -7];
  const year = outside.map((t) => month(t, 0.8));
  it('stays dry behind a vapour barrier, and gets wet at the cold board without one', () => {
    expect(dampness([gypsum, foil, wool, osb], WALL, year)).toBeNull();
    const wet = dampness([gypsum, wool, osb], WALL, year)!;
    expect(wet.layer).toBe(1);
    expect(wet.at).toBeCloseTo(162.5, 0);
    expect(wet.most).toBeGreaterThan(0.5);
    expect(wet.months).toContain(0);
    const airy = dampness([gypsum, wool, osb], WALL, outside.map((t) => month(t, 0.8, 0.4)))!; // prettier-ignore
    expect(airy.left).toBe(0); // dries over the summer
    expect(airy.months).not.toContain(7);
  });
  it('never dries when the outside is sealed as well', () => {
    const wet = dampness([gypsum, wool, { ...osb, sd: 60 }], WALL, year)!;
    expect(wet.left).toBeGreaterThan(0);
  });
  it('counts one month as Glaser does by hand', () => {
    const c = month(-10, 0.8);
    const layers = [gypsum, wool, osb];
    const t = temperatures(layers, WALL, 20, -10)[2]!;
    const [p1, p2, s] = [c.inside.pressure, c.outside.pressure, saturation(t)];
    const kg = 2e-10 * ((p1 - s) / 0.25 - (s - p2) / 2) * 365.25 * 2 * 3600;
    const { most } = dampness(layers, WALL, [c])!;
    expect(most).toBeCloseTo(kg, 1);
  });
});

describe('ground', () => {
  it('gives the U of a slab as the standard does', () => {
    // 10 × 8 m, no insulation: B′ = 4.44 m
    // the seasons reach a warm slab less than a bare one
    const bare = { area: 80, edge: 36, wall: 0.3, r: 0 };
    expect(slabSwing({ ...bare, r: 5 })).toBeLessThan(slabSwing(bare) / 2);
    expect(slabSwing({ ...bare, r: 3 })).toBeLessThan(80 * slabU({ ...bare, r: 3 }));
    const plain = slabU({ area: 80, edge: 36, wall: 0.3, r: 0 });
    expect(plain).toBeCloseTo(((2 * 2) / (Math.PI * 4.444 + 0.72)) * Math.log((Math.PI * 4.444) / 0.72 + 1), 3);
    const warm = slabU({ area: 80, edge: 36, wall: 0.3, r: 5 });
    expect(warm).toBeCloseTo(2 / (0.457 * 4.444 + 0.3 + 2 * 5.21), 3);
    const skirt = { r: 1.4, run: 1, thickness: 0.05, way: 'flat' } as const;
    expect(slabU({ area: 80, edge: 36, wall: 0.3, r: 1, skirt })).toBeLessThan(slabU({ area: 80, edge: 36, wall: 0.3, r: 1 }));
  });
  it('is as warm deep down as the year is, and lags behind at a metre', () => {
    expect(groundTemperature(6, 14, 15, 0, 2, 2e6)).toBeCloseTo(6, 1);
    expect(groundTemperature(6, 14, 0, 0, 2, 2e6)).toBeCloseTo(-8, 6);
    expect(coldestGround(6, 14, 1.5, 2, 2e6)).toBeGreaterThan(-5);
  });
});

describe('air', () => {
  it('takes heat with it', () => {
    expect(airHeat(100)).toBeCloseTo(33.5, 1);
    expect(airHeat(100, 0.8)).toBeCloseTo(6.7, 1);
  });
  it('goes up a duct by itself when it is colder outside', () => {
    expect(stackFlow(150, 5, 20, 5)).toBeGreaterThan(50);
    expect(stackFlow(150, 5, 20, 5)).toBeLessThan(150);
    expect(stackFlow(150, 5, 20, 25)).toBe(0);
  });
});

describe('sun', () => {
  it('is where almanacs have it', () => {
    expect(sunAt(55.75, 172, 12).altitude).toBeCloseTo(57.7, 0);
    expect(sunAt(55.75, 172, 12).azimuth).toBeCloseTo(180, 3);
    expect(sunAt(55.75, 355, 12).altitude).toBeCloseTo(10.8, 0);
    expect(sunAt(55.75, 81, 6.5).azimuth).toBeLessThan(110);
    expect(sunAt(-33.9, 172, 12).azimuth % 360).toBeCloseTo(0, 3);
  });
  it('is up for half a day at the equinox, and all day beyond the circle', () => {
    const [rise, set] = daylight(55.75, 81)!;
    expect(set - rise).toBeCloseTo(12, 0);
    expect(daylight(70, 172)).toBeNull();
  });
  it('gives a south wall more than level ground in winter, and less in summer', () => {
    expect(sunOn(55.75, 0, 20, 31, 90, 180)).toBeGreaterThan(20);
    expect(sunOn(55.75, 5, 165, 30, 90, 180)).toBeLessThan(120);
    expect(sunOn(55.75, 0, 20, 31, 90, 0)).toBeLessThan(15);
    expect(sunOn(55.75, 5, 165, 30, 0, 0)).toBeCloseTo(165, 6);
  });
});

describe('a year of heating', () => {
  it('uses the sun only as far as there is something to heat', () => {
    const house = { loss: 100, capacity: 20_000, inside: 20 };
    const cold = { outside: -10, days: 31, gains: 0 };
    const [bare, sunny, summer] = heating(house, [cold, { ...cold, gains: 300 }, { outside: 19, days: 30, gains: 500 }]);
    expect(bare).toBeCloseTo((100 * 30 * 31 * 24) / 1000, 6);
    expect(sunny).toBeCloseTo(bare! - 300, 0);
    expect(summer).toBeCloseTo(0, 0);
  });
});

describe('boreholes', () => {
  it('has the exponential integral right', () => {
    expect(e1(0.1)).toBeCloseTo(1.8229, 3);
    expect(e1(1)).toBeCloseTo(0.2194, 3);
    expect(e1(2)).toBeCloseTo(0.0489, 3);
  });
  const g = { lambda: 2.2, capacity: 2.3e6 };
  const resistance = boreResistance(0.14, { d: 0.04, wall: 0.0037 }, 1.5);
  it('takes about as much out of a metre as drillers reckon with', () => {
    expect(resistance).toBeGreaterThan(0.06);
    expect(resistance).toBeLessThan(0.16);
    const pull = { year: 2000, month: 3800, peak: 6000 };
    const metres = boreLength(g, { hole: 0.14, resistance, holes: 1, apart: 8 }, pull, 9, -3.5);
    expect(6000 / metres).toBeGreaterThan(30);
    expect(6000 / metres).toBeLessThan(80);
  });
  it('wants more metres when holes stand close, and none will do in frozen ground', () => {
    const pull = { year: 2000, month: 3800, peak: 6000 };
    const metres = (holes: number, apart: number) => boreLength(g, { hole: 0.14, resistance, holes, apart }, pull, 9, -1.5);
    expect(metres(4, 5)).toBeGreaterThan(metres(4, 10));
    expect(metres(4, 10)).toBeGreaterThan(metres(1, 10));
    expect(boreLength(g, { hole: 0.14, resistance, holes: 1, apart: 8 }, pull, -2, -1.5)).toBe(Infinity);
  });
  it('gives more heat for a kWh into a floor than into radiators', () => {
    expect(pumpFactor(0, 35)).toBeGreaterThan(3);
    expect(pumpFactor(0, 35)).toBeLessThan(5);
    expect(pumpFactor(0, 55)).toBeLessThan(pumpFactor(0, 35));
  });
});

describe('a recuperator', () => {
  it('warms what comes in with what goes out', () => {
    const x = exchange(150, 0.8, 20, -5, -5);
    expect(x.supply).toBeCloseTo(15, 6);
    expect(x.exhaust).toBeCloseTo(0, 6);
    expect(x.preheat).toBe(0);
    expect(x.back).toBeCloseTo(airHeat(150) * 20, 6);
  });
  it('wants a heater before it in hard frost, and no more than that', () => {
    const x = exchange(150, 0.8, 20, -30, -5);
    expect(x.supply).toBeCloseTo(15, 6);
    expect(x.preheat).toBeCloseTo(airHeat(150) * 25, 6);
    // one that passes moisture on goes without for longer
    expect(exchange(150, 0.8, 20, -30, -20).preheat).toBeCloseTo(airHeat(150) * 10, 6);
  });
  it('keeps moisture in when it is made for that', () => {
    const [plain, wet] = [0, 0.6].map((b) => insideVapour(200, 0.4, 120, 20, b));
    expect(plain! / saturation(20)).toBeCloseTo(0.28, 1);
    expect(wet).toBeGreaterThan(plain!);
  });
  it('knows how stale the air gets and what the fans take', () => {
    expect(carbonDioxide(4, 120)).toBeCloseTo(1020, 0);
    const pa = ductLoss(150, 160, 20);
    expect(pa).toBeGreaterThan(5);
    expect(pa).toBeLessThan(60);
    expect(fanPower(150, 100)).toBeCloseTo(10.4, 1);
  });
});

describe('a heat pump over the years', () => {
  const place = { ground: { lambda: 2.2, capacity: 2.3e6 }, mean: 5, swing: 14 };
  const rooms = [1800, 1500, 1200, 600, 150, 0, 0, 0, 150, 600, 1100, 1600];
  const want = { rooms, flow: rooms.map(() => 35), water: waterHeat(160, 8, 55), hot: 55 };
  const holes = (count: number, deep: number) =>
    pumpYears({ kind: 'holes', holes: count, deep, apart: 8, hole: 0.14, resistance: 0.12 }, place, want, 20);
  it('needs about 270 kWh a month for the hot water of four', () => {
    expect(want.water).toBeGreaterThan(250);
    expect(want.water).toBeLessThan(300);
  });
  it('gives three to four times its electricity, and less as the ground cools', () => {
    const { first, last } = holes(1, 120);
    expect(first.whole).toBeGreaterThan(3);
    expect(first.whole).toBeLessThan(5);
    expect(last.whole).toBeLessThan(first.whole);
    expect(Math.min(...last.liquid)).toBeLessThan(Math.min(...first.liquid));
  });
  it('is colder on fewer metres', () => {
    expect(Math.min(...holes(1, 60).last.liquid)).toBeLessThan(Math.min(...holes(1, 120).last.liquid));
  });
  it('works from a field as well, coldest late in winter', () => {
    const { last } = pumpYears({ kind: 'field', pipe: 500, depth: 1.5, step: 1, d: 0.04 }, place, want, 3);
    expect(last.liquid.indexOf(Math.min(...last.liquid))).toBeLessThan(4);
    expect(last.whole).toBeGreaterThan(2.5);
    const after = (step: number, years: number) => fieldResponse(place.ground, 0.04, 1.5, step, years * 365.25 * 86_400);
    expect(after(0.5, 1)).toBeGreaterThan(after(1, 1));
    // it comes to what is in the book for pipes in a row under a surface that keeps its temperature
    const steady = Math.log((2 / (Math.PI * 0.04)) * Math.sinh(3 * Math.PI)) / (2 * Math.PI * 2.2);
    expect(after(1, 1 / 12)).toBeLessThan(0.75 * steady);
    expect(after(1, 100) / steady).toBeCloseTo(1, 1);
  });
  it('keeps the ground at zero where it is known to freeze to', () => {
    const swing = surfaceSwing(6.9, 14, 1.3, place.ground);
    expect(swing).toBeLessThan(14);
    expect(coldestGround(6.9, swing, 1.3, place.ground.lambda, place.ground.capacity)).toBeCloseTo(0, 6);
    expect(surfaceSwing(6.9, 14, null, place.ground)).toBe(14);
  });
  it('takes as much out of a field as VDI 4640 lets it', () => {
    // Germany, a house of 8 kW: 20 to 30 W/m² of moist clay in 1800 h
    const share = [0.19, 0.16, 0.14, 0.08, 0.03, 0, 0, 0, 0.02, 0.08, 0.13, 0.17];
    const [peak, hours] = [8, 1800];
    const demand = { rooms: share.map((s) => s * peak * hours), flow: share.map(() => 35), water: 0, hot: 55 };
    const clay = { ground: { lambda: 1.5, capacity: 3e6 }, mean: 9, swing: 9, frost: 0.8 };
    const coldest = (watts: number) => {
      const area = (peak * 1000 * 0.75) / watts;
      const { last } = pumpYears({ kind: 'field', pipe: area / 0.7, depth: 1.4, step: 0.7, d: 0.032 }, clay, demand, 3);
      return Math.min(...last.liquid);
    };
    expect(coldest(20)).toBeGreaterThan(-3.5);
    expect(coldest(45)).toBeLessThan(-3.5);
  });
});

describe('against published numbers', () => {
  it('a heat pump does what the data sheet of one says (NIBE S1255)', () => {
    const sheet = [
      [0, 35, 3.98],
      [0, 55, 2.91],
      [0, 65, 2.47],
      [10, 65, 2.99],
    ] as const;
    for (const [from, to, cop] of sheet) expect(pumpFactor(from, to) / cop).toBeCloseTo(1, 1);
  });

  it('a borehole gives as many W/m as MCS 022 says, or a little less', () => {
    const table = [
      // conductivity of the ground, hours a year, its °C, W/m
      [2.5, 1800, 6, 25],
      [2.5, 1800, 10, 39],
      [2.5, 1800, 15, 56],
      [2.5, 2400, 10, 35],
      [1.5, 1800, 10, 29],
      [3.5, 1800, 10, 47],
      [3.5, 1800, 15, 68],
    ] as const;
    const resistance = boreResistance(0.13, { d: 0.032, wall: 0.0029 }, 1.5);
    for (const [lambda, hours, t, watts] of table) {
      const pull = { year: hours / 8766, month: (2.2 * hours) / 8766, peak: 1 };
      const metres = boreLength({ lambda, capacity: 2.2e6 }, { hole: 0.13, resistance, holes: 1, apart: 6 }, pull, t, -1.5);
      expect(1 / metres / watts, `${lambda} ${hours} ${t}`).toBeGreaterThan(0.88);
      expect(1 / metres / watts, `${lambda} ${hours} ${t}`).toBeLessThan(1.03);
    }
  });
});

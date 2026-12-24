import { describe, expect, it } from 'vitest';
import {
  airedOneSide,
  airflows,
  densityOf,
  ductDrop,
  flowThrough,
  frictionOf,
  roofPressure,
  tiltShare,
  wallPressure,
  windAt,
  windPush,
  type AirLink,
  type AirPlace,
} from '.';

/** Worked numbers of Walton, NISTIR 89-4072, unless a name says otherwise. He takes 9.80 m/s² for gravity. */
const hole = (area: number) => ({ kind: 'hole', area, share: 0.6 }) as const;
const net = (places: readonly AirPlace[], links: readonly AirLink[]) => {
  const s = airflows(places, links);
  expect(s.converged).toBe(true);
  return { ...s, of: (id: string) => s.links.find((l) => l.id === id)! };
};

describe('one link', () => {
  it('has air as dense as in the books', () => {
    expect(densityOf(20)).toBeCloseTo(1.20415, 4);
  });
  it('loses as much along a duct as the friction chart says', () => {
    // 250 mm at 0.9 Pa/m: 4.0 m/s, and 630 mm at 4 Pa/m: 16 m/s
    const kg = (d: number, perMetre: number) =>
      flowThrough({ kind: 'duct', d, length: 1, local: 0, rough: 0.15 }, perMetre, { t: 20 }, { t: 20 }).there;
    expect(kg(0.25, 0.9)).toBeCloseTo(0.245, 2);
    expect(kg(0.63, 4) / 6.19).toBeCloseTo(1, 1);
  });
  it('agrees with a maker of ducts: Lindab, 400 l/s', () => {
    // 3.3 Pa/m in 250 mm and 8.0 in 200 mm, read there from a chart: within 15 %
    expect(Math.abs(ductDrop(1440, 250, 1) / 3.3 - 1)).toBeLessThan(0.15);
    expect(Math.abs(ductDrop(1440, 200, 1) / 8 - 1)).toBeLessThan(0.15);
  });
  it('is slow and even at first, where friction is 64/Re', () => {
    const speed = 0.05;
    const re = (1.20415 * speed * 0.1) / 1.81088e-5;
    expect(frictionOf(speed, 0.1)).toBeCloseTo(64 / re, 3);
  });
  it('lets warm air out and cold air in through a doorway at once', () => {
    // 0.8 × 2 m, 18 and 22 °C, share 0.78, no fan: 0.2591 kg/s each way, neutral at half its height
    const door = { kind: 'opening', width: 0.8, height: 2, share: 0.78 } as const;
    const s = net(
      [{ id: 'cold', t: 18, pressure: 0 }, { id: 'warm', t: 22 }], // prettier-ignore
      [{ id: 'door', from: 'cold', to: 'warm', at: 0, by: door }],
    );
    expect(s.of('door').there).toBeCloseTo(0.2591, 3);
    expect(s.of('door').back).toBeCloseTo(0.2591, 3);
  });
  it('has a fan that gives no more than its curve', () => {
    const fan = { most: 100, free: 0.05 };
    const duct = { kind: 'duct', d: 0.125, length: 0.01, local: 0, fan } as const;
    const { there } = flowThrough(duct, 0, { t: 20 }, { t: 20 });
    expect(there / densityOf(20)).toBeCloseTo(0.05, 3);
    // against as much as it can make nothing moves
    expect(flowThrough(duct, -100, { t: 20 }, { t: 20 }).there).toBeCloseTo(0, 5);
    const half = flowThrough(duct, -75, { t: 20 }, { t: 20 }).there / densityOf(20);
    expect(half).toBeCloseTo(0.025, 3); // a parabola: a quarter of the pressure left at half the flow
  });
});

describe('a network', () => {
  it.each([
    [1, 0.00903321],
    [0.1, 0.00285655],
    [0.01, 0.000903321],
  ])('of two holes in a line at %f Pa', (pressure, flow) => {
    const s = net(
      [{ id: 'a', t: 20, pressure }, { id: 'b', t: 20 }, { id: 'c', t: 20, pressure: 0 }], // prettier-ignore
      [{ id: '1', from: 'a', to: 'b', at: 0, by: hole(0.01) }, { id: '2', from: 'b', to: 'c', at: 0, by: hole(0.04) }], // prettier-ignore
    );
    expect(s.of('1').there / flow).toBeCloseTo(1, 4);
    expect(s.of('2').there / flow).toBeCloseTo(1, 4);
  });
  it('of a warm shaft 10 m high', () => {
    const s = net(
      [{ id: 'out', t: 0, pressure: 0 }, { id: 'in', t: 20 }], // prettier-ignore
      [{ id: 'low', from: 'out', to: 'in', at: 0, by: hole(0.01) }, { id: 'high', from: 'in', to: 'out', at: 10, by: hole(0.01) }], // prettier-ignore
    );
    expect(s.of('low').there / 0.019692).toBeCloseTo(1, 2);
    expect(s.of('low').pressure).toBeCloseTo(4.168, 1);
    expect(s.of('high').pressure).toBeCloseTo(4.473, 1);
  });
  it('of a house with wind through it: two walls at Cp ±2 in 5 m/s', () => {
    const push = windPush(5, 20) * 2;
    const s = net(
      [{ id: 'front', t: 20, pressure: push }, { id: 'back', t: 20, pressure: -push }, { id: 'in', t: 20 }], // prettier-ignore
      [{ id: '1', from: 'front', to: 'in', at: 0, by: hole(0.01) }, { id: '2', from: 'in', to: 'back', at: 0, by: hole(0.01) }], // prettier-ignore
    );
    // by hand: 0.6 · 0.01 · √(2 · ρ · 30.1 Pa)
    expect(s.of('1').there).toBeCloseTo(0.6 * 0.01 * Math.sqrt(2 * densityOf(20) * push), 6);
  });
  it('of the atrium of the AIVC: each of three storeys gets the five changes its opening was sized for', () => {
    // slices of the atrium at 27 to 30 °C, 25 outside, share 0.61: 0.525 kg/s for a storey, 1.575 out at the top
    const by = (area: number) => ({ kind: 'hole', area, share: 0.61 }) as const;
    const s = net(
      [{ id: 'out', t: 25, pressure: 0 }, ...[27, 28, 29, 30].map((t, i) => ({ id: `s${i}`, t }))],
      [
        ...[1.85, 5.1, 8.35].map((at, i): AirLink => ({
          id: `in${i}`,
          from: 'out',
          to: `s${i}`,
          at,
          by: by([0.5645, 0.6809, 1.1193][i]!),
        })),
        ...[3.25, 6.5, 9.75].map((at, i): AirLink => ({ id: `up${i}`, from: `s${i}`, to: `s${i + 1}`, at, by: by(1000) })),
        { id: 'top', from: 's3', to: 'out', at: 11.5, by: by(3.2244) },
      ],
    );
    [0, 1, 2].forEach((i) => expect(Math.abs(s.of(`in${i}`).there / 0.525 - 1)).toBeLessThan(0.03));
    expect(Math.abs(s.of('top').there / 1.575 - 1)).toBeLessThan(0.03);
  });
  it('comes to an end whatever it is given', () => {
    // a repeatable jumble of links over fourteen powers of ten
    let seed = 7;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 60; n++) {
      const rooms = Array.from({ length: 1 + Math.floor(next() * 9) }, (_, i) => ({ id: `r${i}`, t: -30 + 70 * next() }));
      const outs = Array.from({ length: 3 }, (_, i) => ({ id: `o${i}`, t: -30, pressure: 200 * next() - 100 }));
      const all = [...rooms, ...outs];
      const kinds = [
        () => ({ kind: 'crack', flow: 10 ** (-7 * next()) }) as const,
        () => ({ kind: 'hole', area: 10 ** (-6 * next()) }) as const,
        () => ({ kind: 'opening', width: next(), height: 0.2 + 2 * next() }) as const,
        () => ({ kind: 'duct', d: 0.1, length: 10 * next(), local: 3, fan: { most: 200 * next(), free: 0.1 } }) as const,
        () => ({ kind: 'steady', flow: 0.05 * next() }) as const,
      ];
      const links = [
        ...rooms.map((r, i): AirLink => ({ id: `t${i}`, from: r.id, to: i ? `r${i - 1}` : 'o0', at: 0, by: kinds[0]!() })),
        ...Array.from({ length: 12 }, (_, i): AirLink => {
          const [a, b] = [0, 0].map(() => all[Math.floor(next() * all.length)]!.id) as [string, string];
          return { id: `l${i}`, from: a, to: b, at: 5 * next(), end: 8 * next(), by: kinds[Math.floor(next() * kinds.length)]!() };
        }),
      ];
      expect(airflows(all, links)).toMatchObject({ converged: true });
    }
  });
  it('says so when there is no answer: a fan into a sealed room', () => {
    const s = airflows(
      [{ id: 'out', t: 20, pressure: 0 }, { id: 'in', t: 20 }], // prettier-ignore
      [{ id: 'fan', from: 'out', to: 'in', at: 0, by: { kind: 'steady', flow: 0.1 } }],
    );
    expect(s.converged).toBe(false);
  });
});

describe('wind', () => {
  it('presses on the wall it blows at and pulls at the others', () => {
    expect(wallPressure(0, 1)).toBeCloseTo(0.6, 2);
    // the measured averages of a square house: AIVC TN 44, table 3.5
    expect(wallPressure(90, 1)).toBeLessThan(-0.3);
    expect(wallPressure(180, 1)).toBeLessThan(-0.2);
    expect(wallPressure(-45, 2)).toBeCloseTo(wallPressure(315, 2), 9);
    expect([5, 20, 45].map((p) => roofPressure(p, 'open'))).toEqual([-0.7, -0.6, -0.2]);
  });
  it('is slower near the ground and among houses', () => {
    expect(windAt(4, 10, 'open')).toBeCloseTo(4, 9);
    expect(windAt(4, 3, 'open')).toBeCloseTo(4 * 0.3 ** 0.14, 9);
    // the usual numbers for a town: a third or so at the height of a house
    expect(windAt(4, 5, 'town') / 4).toBeCloseTo(0.36, 2);
  });
  it('airs a room through one window as EN 15242 has it', () => {
    // 1 m², 1 m high, 2 m/s, 10 K: 1800 · √(0.01 + 0.004 + 0.035)
    expect(airedOneSide(1, 1, 2, 10)).toBeCloseTo(1800 * Math.sqrt(0.049), 6);
    expect(tiltShare(10)).toBeCloseTo(0.17, 9);
    expect(tiltShare(12.5)).toBeCloseTo(0.21, 9);
  });
});

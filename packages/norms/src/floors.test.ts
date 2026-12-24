import { inches } from '@buildkit/geometry/units';
import { describe, expect, it } from 'vitest';
import { combinationsOf, firmSpan, shakes, TIMBER, type FloorUse, type Springy } from './index';

const joist = (patch: Partial<Springy>): Springy => ({ span: 4000, apart: 400, width: 38, height: 235, e: 9500, boards: 15.5, use: 'home', dead: 0.5, live: 1.9, ...patch }); // prettier-ignore

describe('floors that spring', () => {
  it('Canada: agrees with the span tables of the code', () => {
    // NBC table 9.23.4.2.-A as printed in the building by-law of Vancouver, 2019: S-P-F No. 1 and No. 2, with strapping, m
    const table = [
      [184, 3.54, 3.36, 3.2],
      [235, 4.17, 3.96, 3.77],
      [286, 4.75, 4.52, 4.3],
    ] as const;
    for (const [height, ...spans] of table)
      [300, 400, 600].forEach((apart, i) => expect(firmSpan(joist({ height, apart })) / 1000).toBeCloseTo(spans[i]!, 1.9));
    // shallow ones: K may not be more than what gives 3 m; Select Structural 38 × 140 every 300 is over that
    expect(firmSpan(joist({ height: 140, apart: 300, e: 10_500 })) / 1000).toBeCloseTo(3.05, 1.9);
  });

  it('Eurocode with the British annex: agrees with a worked comparison', () => {
    // COST Action FP0702, chapter 3, tables 11 to 13: own weight 50 kg/m²; its boards and ceiling bend across
    // the joists like 26.2 mm of ours: (EI)B = 2987.5 N·m² per m = 2000 × 26.17³ × 1000 / 12
    const dead = (50 * 9.81) / 1000;
    const one = shakes('eu', joist({ span: 3000, apart: 450, width: 47, height: 147, e: 11_000, boards: 26.17, dead }))!; // prettier-ignore
    expect(one.is).toBeCloseTo(1.63, 2);
    expect(one.value).toBe(1.8);
    const two = shakes('eu', joist({ span: 5000, apart: 400, width: 75, height: 220, e: 11_000, boards: 0, dead }))!;
    expect(two.value).toBeCloseTo(1.41, 2);
    // heavy and long: 6 m of 200 × 200 with 306 kg/m² swings slower than 8 Hz, π / (2 × 36) × √(EI / m)
    const slow = shakes('eu', joist({ span: 6000, apart: 600, width: 200, height: 200, e: 11_000, boards: 22, dead: 3 }))!;
    expect(slow.unit).toBe('Hz');
    expect(slow.is).toBeCloseTo((Math.PI / 72) * Math.sqrt((11_000 * 200 * 200 ** 3) / 12 / 1e6 / 0.6 / (3000 / 9.81)), 5);
  });

  it('Russia: by formula Д.1, by hand', () => {
    // 50 × 200 every 600 over 3 m, 0.5 kPa of own weight: p 0.25, p1 0.35 × 1.5 = 0.525, b = 125 √(0.8 / (0.25 × 0.6 × 3)) = 166.7
    const s = shakes('ru', joist({ span: 3000, apart: 600, width: 50, height: 200, e: 9000, live: 1.5 }))!;
    expect(s.value).toBeCloseTo((1000 * 9.81 * 1.275) / (30 * 2.25 * (166.67 * 0.25 + 1.025)), 2); // 4.34 mm
    expect(s.is).toBeCloseTo((5 * 1.275 * 0.6 * 3000 ** 4) / (384 * 9000 * 3.3333e7), 2); // 2.69 mm
  });

  it('nobody walks in attics, and the American code has no such rule', () => {
    expect(shakes('us', joist({}))).toBeNull();
    expect(shakes('ru', joist({ use: 'attic' }))).toBeNull();
  });
});

describe('loads of floors and roofs together', () => {
  const none = { steel: 0, wood: 1, other: 0 };
  const worst = (code: 'ru' | 'eu' | 'us' | 'ca', live: number, snow: number, wind: number, use: FloorUse = 'home') =>
    Math.max(...combinationsOf(code).strength.map((c) => c.dead(none) + c.live(use) * live + c.snow * snow + c.wind * wind));

  it('add up by the factors of each code', () => {
    expect(worst('ru', 1, 1, 1)).toBeCloseTo(1.1 + 1.4 + 0.9 * 1.4 + 0.7 * 1.3, 9); // snow, wind, people under 2 kPa
    expect(worst('ru', 1, 0, 0, 'office')).toBeCloseTo(1.1 + 1.2, 9);
    expect(worst('eu', 1, 1, 1)).toBeCloseTo(1.35 + 1.5 * (1 + 0.7 + 0.7), 9); // wind leads
    expect(worst('us', 1, 1, 0)).toBeCloseTo(1.2 + 1.6 + 0.3, 9);
    expect(worst('us', 0, 1, 1)).toBeCloseTo(1.2 + 1 + 0.5, 9);
    expect(worst('ca', 1, 1, 1)).toBeCloseTo(1.25 + 1.5 + 1, 9); // only one goes with the principal one
  });

  it('a joist holds just the span that the American table gives it', () => {
    // IRC table R502.3.1(2): spruce-pine-fir #2, 40 psf of people and 10 psf of its own, spans in feet and inches, 16 in apart
    const table = [
      [5.5, 9, 4],
      [7.25, 12, 3],
      [9.25, 15, 5],
      [11.25, 17, 10],
    ] as const;
    const PSF = 0.04788;
    for (const [deep, feet, rest] of table) {
      const [width, height, span] = [inches(1.5), inches(deep), inches(12 * feet + rest)];
      const s = { width, height, shared: true };
      const [strong] = combinationsOf('us').strength;
      const q = (strong!.dead({ steel: 0, wood: 10 * PSF, other: 0 }) + strong!.live('home') * 40 * PSF) * 0.4064;
      const bends = (q * span ** 2 * 6) / 8 / width / height ** 2 / TIMBER.us.resist(s, 'spf', 0.2, 'live')!.bending.value;
      const [people] = combinationsOf('us').serving;
      const sags = ((5 * 40 * PSF * 0.4064 * span ** 3 * 12) / 384 / TIMBER.us.e(s, 'spf') / width / height ** 3) * people!.limit(span, ['home']); // prettier-ignore
      // the table is made with allowable stresses, 50 psf against Fb; strength design asks 76 psf / (2.54 × 0.85 × 0.8 Fb) = 44 psf / Fb
      expect(Math.max((bends * 50) / 44, sags)).toBeCloseTo(1, 1);
    }
  });
});

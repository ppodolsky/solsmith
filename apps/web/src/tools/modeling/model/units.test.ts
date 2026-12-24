import { afterEach, describe, expect, it } from 'vitest';
import { FT, FT2, INCH, PSF } from '@buildkit/geometry/units';
import i18n from '@/i18n';
import { units as names } from '@/i18n/locales/en/units';
import { fmt, parseNum, typedText } from '@/lib/format';
import { QUANTITIES, unitsIn, type Units } from './units';

const [mm, feet] = (['mm', 'ftin'] as const).map((u) => unitsIn(u, (w) => names[w])) as [Units, Units];
const BOTH = [mm, feet] as const;
afterEach(async () => void (await i18n.changeLanguage('en')));

/** What people type: round numbers and all kinds of decimals. */
const TYPED = [
  ...Array.from({ length: 300 }, (_, i) => i),
  ...Array.from({ length: 200 }, (_, i) => i / 10),
  ...Array.from({ length: 200 }, (_, i) => (i * 37) / 100),
  ...[0.0625, 12.345, 0.004, 1500, 25_000, 99_999.5],
];

describe('a field', () => {
  it.each(['en', 'ru'] as const)('shows what was typed in it, for every quantity (%s)', async (language) => {
    await i18n.changeLanguage(language);
    for (const u of BOTH)
      for (const q of QUANTITIES) {
        const { shown, si, digits } = u.field(q);
        for (const n of q === 'temp' ? [...TYPED, ...TYPED.map((v) => -v)] : TYPED) {
          const text = typedText(n, 9);
          expect(typedText(shown(si(parseNum(text)!)), digits), `${q}, ${u.units}`).toBe(text);
        }
      }
  });

  it('means the same however often it is opened', () => {
    for (const u of BOTH)
      for (const q of QUANTITIES) {
        const { shown, si, digits } = u.field(q);
        for (const v of [0.123456789, 3.3, 47.11, 1234.5678]) {
          const once = typedText(shown(v), digits);
          expect(typedText(shown(si(parseNum(once)!)), digits)).toBe(once);
        }
      }
  });

  it('rounds a large number too: 398.7237532808 ft is nothing anybody typed', () => {
    const { shown, digits } = feet.field('survey');
    expect(typedText(shown(121.531), digits)).toBe('398.72');
    const cargo = feet.field('cargo');
    expect(typedText(cargo.shown(30.48), cargo.digits)).toBe('67197');
  });

  it('rounds what was never typed in its unit', () => {
    const { shown, digits } = feet.field('pressure');
    expect(typedText(shown(1.5), digits)).toBe('31.3');
    expect(typedText(shown(30 * PSF), digits)).toBe('30');
  });
});

describe('what is shown', () => {
  it('is the same thing in the units of either', () => {
    const say = (f: (u: Units) => string) => BOTH.map(f);
    expect(say((u) => u.pressure(1.5))).toEqual(['1.5 kPa', '31.3 psf']);
    expect(say((u) => u.speed(51.4))).toEqual(['51.4 m/s', '115 mph']);
    expect(say((u) => u.temp(-40))).toEqual(['−40 °C', '−40 °F']);
    expect(say((u) => u.temp(21))).toEqual(['21 °C', '70 °F']);
    expect(say((u) => u.area(100))).toEqual(['100 m²', '1,076 ft²']);
    expect(say((u) => u.mass(100))).toEqual(['100 kg', '220 lb']);
    expect(say((u) => u.resistance(3.35))).toEqual(['R 3.4', 'R-19']);
    expect(say((u) => u.flow(100))).toEqual(['100 m³/h', '59 cfm']);
    expect(say((u) => u.level(1.2))).toEqual(['1.2 m', '3.94 ft']);
    expect(say((u) => u.len(2438.4))).toEqual(['2,438 mm', "8'"]);
    expect(say((u) => u.long(6000))).toEqual(['6 m', `19' 8 1/4"`]);
    expect(say((u) => u.about(150))).toEqual(['150 mm', '6"']);
    expect(say((u) => u.thick(0.4))).toEqual(['0.4 mm', '16 mil']);
  });

  it('is never minus nothing, nor nothing when there is something', () => {
    for (const u of BOTH)
      for (const q of QUANTITIES) {
        if (q !== 'temp') expect(u[q](-1e-9), q).toMatch(/^0 /);
        if (q !== 'temp') expect(u[q](0.5), q).not.toMatch(/^0 /);
      }
    expect(fmt(-0.01, 1)).toBe('0');
    expect([mm.temp(-0.01), mm.len(-0.2), feet.len(-0.2)]).toEqual(['0 °C', '0 mm', '0"']);
  });

  it('has no noise of the arithmetic in it', () => {
    for (const u of BOTH)
      for (const q of QUANTITIES) for (const v of [0.1 + 0.2, 1219.1999999, 99.9999999]) expect(u[q](v)).not.toMatch(/\d\.\d{4}/);
  });

  it('is a sum rounded once, not a sum of rounded parts', () => {
    const parts = Array.from({ length: 10 }, () => 0.34 * FT2);
    const whole = parts.reduce((s, v) => s + v, 0);
    expect([feet.area(parts[0]!), feet.area(whole)]).toEqual(['0.3 ft²', '3.4 ft²']);
  });

  it('names the unit once for two read together', () => {
    expect(mm.pair('level', 40, 30)).toEqual(['40', '30 m']);
    expect(feet.pair('level', 40, 30)).toEqual(['131.23', '98.43 ft']);
    expect(mm.pair('power', 500, 1500)).toEqual(['500 W', '1.5 kW']);
  });

  it('of a rule of thumb is a round number in either', () => {
    for (const v of [15, 50, 100, 150, 300, 600, 1000]) {
      const [text] = feet.about(v).split(' (');
      expect(text, String(v)).not.toMatch(/\/(8|16|32)/);
    }
    expect([feet.atLeast(300), feet.atMost(300), mm.atLeast(296)]).toEqual(["1'", '11"', '300 mm']);
    expect(feet.atLeast(INCH * 6)).toBe('6"');
    expect(feet.level(10 * FT)).toBe('10 ft');
  });
});

import { describe, expect, it } from 'vitest';
import { STEP_KINDS } from '@buildkit/framing';
import i18n from '@/i18n';
import { STRINGS } from '../strings';
import { factWords, linesOf } from './words';
import type { Units } from '../model/derived';

const UNITS = {
  units: 'mm' as const,
  len: (v: number) => `${v} mm`,
  bare: String,
  volume: (v: number) => `${v} m³`,
  bulk: String,
  area: (v: number) => `${v} m²`,
  long: String,
  mass: String,
  liquid: String,
  name: (m: { id: string }) => m.id,
} satisfies Units;
const ALL = {
  spacing: 600, count: 4, diagonal: 7211, top: 0, least: 2500, most: 2500, pitch: 10, cut: 3, fill: 2, edges: 150, middle: 300,
  perArea: 7, nail: 50, spliced: 2, brackets: 4, braceOver: 610, slack: 10, sag: 20, lap: 150,
  ends: 200, layer: 150, cover: 40, thick: 200, metres: 1480, deep: 66200, bar: 6, hours: 24, row: 4, bears: 200, settles: 160,
  area: 14, coats: 2, apart: 24, dry: 24, cold: 5, wet: 0.2, primed: 1, sealed: 2, yard: 5, boards: 4, sun: 3, shade: 7 }; // prettier-ignore

describe('the words of the guide', () => {
  it.each(['en', 'ru'] as const)('say every line of every step with its sizes: %s', (lng) => {
    for (const kind of STEP_KINDS) {
      const lines = linesOf({ kind, facts: ALL }, false);
      // no text that is never said, and none missing
      expect([kind, ...lines]).toEqual([kind, ...Object.keys(STRINGS[lng].assembly.do[kind])]);
      for (const line of lines) {
        const text = i18n.t(`assembly:do.${kind}.${line}` as never, { lng, replace: factWords(ALL, UNITS) }) as string;
        expect(text).not.toMatch(/\{\{|undefined|^do\./);
      }
    }
  });

  it('leave out what is not known', () => {
    expect(linesOf({ kind: 'rafters', facts: {} }, true)).toEqual(['pattern']);
    expect(linesOf({ kind: 'walls', facts: {} }, true)).toEqual(['raise']);
    expect(factWords({ cold: 5, wet: 0.2 }, UNITS)).toEqual({ cold: '5 °C', wet: '20 %' });
    expect(factWords({ least: 2000, most: 2500 }, UNITS).range).toBe('2000–2500 mm');
  });
});

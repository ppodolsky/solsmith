import { PSF, PSI } from '@buildkit/geometry/units';
import { IBC2024, NDS2018 } from '../library';
import type { RowUs, SpeciesUs } from '../library/nds2018';
import { n } from '../math';
import { dampFactor, saying } from './damp';
import type { Section, TimberCode } from './types';

const GRADES = NDS2018.grades.value;

interface Values {
  readonly row: RowUs;
  readonly cb: number;
  readonly cc: number;
  readonly table: string;
  readonly light: boolean;
}
/** Values and size factors for a section, whichever side stands up. */
function valuesOf({ width, height }: Section, grade: string): Values | null {
  const s = grade in GRADES ? GRADES[grade as SpeciesUs] : undefined;
  const [thin, deep] = [Math.min(width, height), Math.max(width, height)];
  if (!s || thin < 37) return null;
  if (thin >= 114) {
    const { from, power } = NDS2018.deepTimber.value;
    const row = deep - thin > 52 ? s.beam : s.post;
    return { row, cb: height > from ? (from / height) ** power : 1, cc: 1, table: 'T 4D', light: false };
  }
  const size = NDS2018.size.value.find(([to]) => deep <= to)!;
  if (typeof s.lumber[0] === 'number') {
    const row = s.lumber as RowUs;
    return { row, cb: thin > 80 ? size[2] : size[1], cc: size[3], table: 'T 4A', light: true };
  }
  const found = (s.lumber as readonly (readonly [number, RowUs])[]).find(([to]) => deep <= to);
  return found ? { row: found[1], cb: 1, cc: 1, table: 'T 4B', light: true } : null;
}

const doc = 'nds2018';
export const us: TimberCode = {
  grades: Object.entries(GRADES).map(([id, s]) => ({ id, name: s.name })),
  resist(s, grade, deadShare, lasts = 'snow', air = 'inside') {
    const v = valuesOf(s, grade);
    if (!v) return null;
    const [fb, fv, fc, , eMin] = v.row;
    const { bending, shear, column, stiffness } = NDS2018.toStrength.value;
    const time = Math.min(NDS2018.lasting.value[lasts], NDS2018.lasting.value.dead / Math.max(deadShare, 0.01));
    const cr = s.shared && v.light ? NDS2018.shared.value : 1;
    const damp = (of: 'bending' | 'shear' | 'along' | 'stiffness', psi?: number) => dampFactor('us', air, of, s, psi, grade);
    const [wetB, wetV, wetC, wetE] = [damp('bending', fb * v.cb), damp('shear'), damp('along', fc * v.cc), damp('stiffness')];
    const size = (c: number) => (c === 1 ? '' : ` × ${n(c)}`);
    return {
      bending: {
        value: PSI * fb * bending[0] * bending[1] * time * v.cb * cr * wetB,
        how: `${n(fb)} × ${bending[0]} × ${bending[1]} × ${n(time)}${size(v.cb)}${size(cr)}${size(wetB)} psi`,
        ref: { doc, clause: `${v.table}, T 4.3.1` },
        ...saying(air, wetB),
      },
      shear: {
        value: PSI * fv * shear[0] * shear[1] * time * wetV,
        how: `${n(fv)} × ${shear[0]} × ${shear[1]} × ${n(time)}${size(wetV)} psi`,
        ref: { doc, clause: `${v.table}, T 4.3.1` },
        ...saying(air, wetV),
      },
      compression(length, side) {
        const { c, euler: k, limit } = NDS2018.column.value;
        const star = fc * column[0] * column[1] * time * v.cc * wetC;
        const euler = (k * eMin * wetE * stiffness[0] * stiffness[1]) / (length / side) ** 2;
        const a = (1 + euler / star) / (2 * c);
        const cp = length / side > limit ? 0 : a - Math.sqrt(a ** 2 - euler / star / c);
        return {
          value: PSI * star * cp,
          how: `${n(fc)} × ${column[0]} × ${column[1]} × ${n(time)}${size(v.cc)}${size(wetC)} × ${n(cp)} psi`,
          ref: { doc, clause: `${v.table}, 3.7.1, T 4.3.1` },
          ...saying(air, wetC),
        };
      },
    };
  },
  e: (s, grade, air = 'inside') => (valuesOf(s, grade)?.row[3] ?? 0) * PSI * dampFactor('us', air, 'stiffness', s),
  sag(s, grade, q, air = 'inside') {
    const e = us.e(s, grade, air);
    const note = saying(air, dampFactor('us', air, 'stiffness', s));
    const { snow: underSnow, all, ofSnow } = IBC2024.sag.value;
    const ref = { doc: 'ibc2024', clause: IBC2024.sag.clause } as const;
    // snow of ASCE 7-22 is at strength level (footnote j)
    const snow = ofSnow * q.snow;
    return [
      { load: snow, e, limit: () => underSnow, how: `${ofSnow} × ${n(q.snow / PSF, 1)} psf`, ref, ...note },
      { load: q.dead + snow, e, limit: () => all, how: `${n(q.dead / PSF, 1)} + ${ofSnow} × ${n(q.snow / PSF, 1)} psf`, ref, ...note },
    ];
  },
};

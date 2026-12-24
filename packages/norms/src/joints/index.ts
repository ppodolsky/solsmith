import { INCH, LBF, PSI } from '@buildkit/geometry/units';
import { DCA6, EN1995, EN338, NDS2018, O86, SP64 } from '../library';
import { n } from '../math';
import { dampFactor, lastingOf, saying, type Air } from '../timber/damp';
import type { Allowed, CodeId, Ref } from '../types';

/** What joints of softwood bear when wind or snow is on. Screws: with a wide head, thread in the lower stick. */

const known = <T extends object>(of: T, grade: string): T[keyof T] | undefined => (grade in of ? of[grade as keyof T] : undefined);

/** MPa where one stick lies across another, by how damp it is there. */
export function crushing(code: CodeId, grade: string, air: Air = 'inside'): Allowed {
  const wet = dampFactor(code, air, 'across', { width: 0, height: 0 });
  const [times, note] = [wet === 1 ? '' : ` × ${wet}`, saying(air, wet)];
  switch (code) {
    case 'ru': {
      const [across, m] = [SP64.across.value, SP64.lasting.value.snow];
      return {
        value: across * m * wet,
        how: `${across} × ${m}${times}`,
        ref: { doc: 'sp64', clause: `T 3 (4а), T 4${wet === 1 ? '' : ', T 9'}` },
        ...note,
      };
    }
    case 'eu': {
      const [v, kmod, gamma] = [known(EN338.grades.value, grade)?.across ?? 0, lastingOf(air).snow, EN1995.gamma.value];
      const said = saying(air, kmod, EN1995.lasting.value.snow);
      return { value: (v * kmod) / gamma, how: `${v} × ${kmod} / ${gamma}`, ref: { doc: 'en1995', clause: '6.1.5' }, ...said };
    }
    case 'us': {
      const [v, [kf, phi]] = [known(NDS2018.across.value, grade) ?? 0, NDS2018.toStrength.value.across];
      return {
        value: PSI * v * kf * phi * wet,
        how: `${v} × ${kf} × ${phi}${times} psi`,
        ref: { doc: 'nds2018', clause: '3.10.2, T 4.3.1' },
        ...note,
      };
    }
    case 'ca': {
      const [v, phi] = [known(O86.across.value, grade) ?? 0, O86.phi.value.along];
      return { value: phi * v * wet, how: `${phi} × ${v}${times}`, ref: { doc: 'o86', clause: '6.5.7' }, ...note };
    }
  }
}

/** Ø and thread in the lower stick, mm; the head as wide as makers of such screws have it. */
export interface Screw {
  readonly d: number;
  readonly deep: number;
  readonly head: number;
}
/** For rafters and beams, and for battens. */
export const SCREWS = { frame: { d: 8, deep: 80, head: 22 }, batten: { d: 5, deep: 40, head: 10 } } as const;

/** Its thread pulled out of the wood, kN. */
function threadHolds(code: CodeId, grade: string, { d, deep }: Screw): Allowed {
  switch (code) {
    case 'ru': {
      const [r, m] = [SP64.screw.value, SP64.lasting.value.wind];
      return {
        value: (r * m * Math.PI * d * deep) / 1000,
        how: `${r} × ${m} × π × ${d} × ${deep} / 1000`,
        ref: { doc: 'sp64', clause: '8.31, T 4' },
      };
    }
    case 'eu': {
      const s = EN1995.screw.value;
      const [kmod, gamma] = [EN1995.lasting.value.wind, EN1995.gamma.value];
      const f = s.a * d ** s.d * deep ** s.deep * s.density ** s.power * Math.min(1, d / s.thin);
      return {
        value: (f * d * deep * kmod) / gamma / 1000,
        how: `${n(f)} × ${d} × ${deep} × ${kmod} / ${gamma} / 1000`,
        ref: { doc: 'en1995', clause: EN1995.screw.clause },
      };
    }
    case 'us': {
      const g = known(NDS2018.gravity.value, grade) ?? NDS2018.gravity.value.spf;
      const [w, [kf, phi]] = [NDS2018.screw.value, NDS2018.toStrength.value.joints];
      return {
        value: (w * g ** 2 * (d / INCH) * (deep / INCH) * kf * phi * LBF) / 1000,
        how: `${w} × ${g}² × ${n(d / INCH)} × ${n(deep / INCH)} × ${kf} × ${phi} lb`,
        ref: { doc: 'nds2018', clause: NDS2018.screw.clause },
      };
    }
    case 'ca': {
      const g = known(O86.gravity.value, grade) ?? O86.gravity.value.spf;
      const [s, phi] = [O86.screw.value, O86.phi.value.joints];
      return {
        value: (phi * s.a * d ** s.d * g ** s.g * deep) / 1000,
        how: `${phi} × ${s.a} × ${d}^${s.d} × ${g}^${s.g} × ${deep} / 1000`,
        ref: { doc: 'o86', clause: O86.screw.clause },
      };
    }
  }
}

/** kN one screw holds against being pulled out, or its head being pulled through. */
export function screwHolds(code: CodeId, grade: string, screw: Screw): Allowed {
  const [f, kmod, gamma] = [EN1995.head.value, EN1995.lasting.value.wind, EN1995.gamma.value];
  const through = (f * screw.head ** 2 * kmod) / gamma / 1000;
  const out = threadHolds(code, grade, screw);
  return through < out.value
    ? { value: through, how: `${f} × ${screw.head}² × ${kmod} / ${gamma} / 1000`, ref: { doc: 'en1995', clause: EN1995.head.clause } }
    : out;
}

/** What a bolt is, mm, and whether it presses both sticks along their grain; else one of them across it. */
export interface Bolted {
  readonly d?: 10 | 12;
  readonly isAlong?: boolean;
}
/**
 * kN a bolt, M12 when nothing is said, passes between two sticks side by side. By SP 64, table 18,
 * for every code: it is on the low side of what the others give.
 */
export function boltPasses(thinner: number, thicker: number, { d: mm = 12, isAlong = false }: Bolted = {}): Allowed {
  const t = SP64.bolts.value;
  const m = SP64.lasting.value.snow;
  const [a, c] = [Math.min(thinner, thicker) / 10, Math.max(thinner, thicker) / 10];
  const [d, grain] = [mm / 10, isAlong ? 1 : t.acrossGrain];
  const bend = Math.min(t.bend * d ** 2 + t.wood * Math.min(a, t.ofThicker * c) ** 2, t.most * d ** 2);
  const crush = Math.min(t.crush * c * d, t.crush * a * d);
  const least = Math.min(bend, crush);
  return {
    value: m * grain * least,
    how: [m, ...(isAlong ? [] : [grain]), n(least)].join(' × '),
    ref: { doc: 'sp64', clause: '8.13, 8.14, T 18' },
  };
}

/**
 * mm that bolts keep, the stricter of SP 64 and EN 1995: from each other `along` the grain, and from the
 * end of a stick; from each other `across` it; from an edge they are `pressed` towards, and from a `free` one.
 */
export function boltSpacing(d: number) {
  const [{ along, edge }, { across, loadedEdge }] = [SP64.boltSpacing.value, EN1995.boltSpacing.value];
  return { along: along * d, across: across * d, pressed: loadedEdge * d, free: edge * d };
}
/** Whether a code lets bolts alone carry a beam at the side of a post; where it does not, the clause. */
export const besidePost = (code: CodeId): Ref | null => (code === 'us' ? { doc: 'dca6', clause: DCA6.besidePost.clause } : null);

/** Ø of the oak dowels that hold timbers of a wall on each other, mm. */
export const DOWEL = 25;
/** kN that one of them holds against timbers `thick` mm wide sliding along the wall: SP 516, Д.6, counts nothing else. */
export function dowelHolds(thick: number): Allowed {
  const t = SP64.dowel.value;
  const m = SP64.lasting.value.snow;
  const [d, c] = [DOWEL / 10, thick / 10];
  const bend = Math.min(t.bend * d ** 2 + t.wood * (t.ofThicker * c) ** 2, t.most * d ** 2);
  const least = Math.min(bend, t.crush * c * d);
  return { value: m * least, how: `${m} × ${n(least)}`, ref: { doc: 'sp516', clause: 'Д.6' } };
}

export * from './schedule';
export * from './connectors';
export * from './notch';

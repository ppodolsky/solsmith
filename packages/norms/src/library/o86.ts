import { entry } from './entry';

export type SpeciesCa = 'spf' | 'dfl' | 'hf';
/** MPa: fb, fv, fc, E, E05. */
export type RowCa = readonly [bending: number, shear: number, along: number, e: number, e05: number];
export interface TimberCa {
  readonly name: string;
  /** 38 to 89 mm thick: No. 1 and No. 2 are the same. */
  readonly lumber: RowCa;
  /** 114 mm and thicker, No. 2: posts and timbers, then beams and stringers. */
  readonly post: RowCa;
  readonly beam: RowCa;
}

/**
 * CSA O86. Bending, shear and E of heavy timbers are worked back from the beam tables of the Wood
 * Design Manual 2017 (errata of February 2020, p. 66); their fc and E05 have no source confirmed.
 */
export const O86 = {
  grades: entry<Record<SpeciesCa, TimberCa>>('6.3', 'fb, fv, fc, E, E05, MPa', {
    spf: {
      name: 'S-P-F No. 2',
      lumber: [11.8, 1.5, 11.5, 9500, 6500],
      post: [4.2, 1.2, 5.4, 6500, 4500],
      beam: [6.3, 1.2, 5.4, 6500, 4500],
    },
    dfl: {
      name: 'D.Fir-L No. 2',
      lumber: [10, 1.9, 14, 11_000, 7000],
      post: [6, 1.5, 7.5, 9500, 6000],
      beam: [9, 1.5, 7.2, 9500, 6000],
    },
    hf: {
      name: 'Hem-Fir No. 2',
      lumber: [12, 1.6, 14.9, 10_000, 7000],
      post: [4.5, 1.2, 6.7, 8000, 5500],
      beam: [6.7, 1.2, 6.4, 8000, 5500],
    },
  }),
  size: entry('6.4.5', 'Kz of bending and shear by depth in mm: 38–64 mm thick, 89 mm, 114 mm and thicker', [
    [92, 1.7, 1.7, 1.3],
    [117, 1.5, 1.6, 1.3],
    [143, 1.4, 1.5, 1.3],
    [192, 1.2, 1.3, 1.3],
    [242, 1.1, 1.2, 1.2],
    [293, 1, 1.1, 1.1],
    [344, 0.9, 1, 1],
    [Infinity, 0.8, 0.9, 0.9],
  ]),
  phi: entry('6.5', 'φ: bending and shear, compression, joints', { bending: 0.9, along: 0.8, joints: 0.6 }),
  lasting: entry('5.3.2', 'KD: under snow, people and things kept, own weight alone; wind with any of them is taken no better', {
    snow: 1,
    live: 1,
    stored: 1,
    dead: 0.65,
    wind: 1,
  }),
  damp: entry(
    'T 6.4.2, bending as worked examples quote it, the rest from memory',
    'KS in wet service: bending, shear, along and across the grain, E; up to 89 mm thick, and thicker',
    {
      thin: { bending: 0.84, shear: 0.96, along: 0.69, across: 0.67, stiffness: 0.94 },
      thick: { bending: 1, shear: 1, along: 0.91, across: 0.67, stiffness: 1 },
    },
  ),
  shared: entry('6.4.4', 'KH of three or more alike next to each other', 1.1),
  column: entry('6.5.6', 'KZc = a (d L)^b, at most; KC with 35 E05; the most slender post', {
    a: 6.3,
    b: -0.13,
    most: 1.3,
    e: 35,
    limit: 50,
  }),
  across: entry<Record<SpeciesCa, number>>('6.3', 'fcp, MPa', { spf: 5.3, dfl: 7, hf: 4.6 }),
  gravity: entry<Record<SpeciesCa, number>>('A.12', 'G: weight of the wood against water', { spf: 0.42, dfl: 0.5, hf: 0.43 }),
  screw: entry('12.11', 'yw = a d^b G^c, N per mm of thread', { a: 59, d: 0.82, g: 1.77 }),
};

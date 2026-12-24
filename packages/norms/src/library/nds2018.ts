import { entry } from './entry';

export type SpeciesUs = 'spf' | 'dfl' | 'hf' | 'sp';
/** psi: Fb, Fv, Fc, E, Emin. */
export type RowUs = readonly [bending: number, shear: number, along: number, e: number, eMin: number];
export interface TimberUs {
  readonly name: string;
  /** Table 4A: 2" to 4" thick; by depth in mm in table 4B, where the size factor is already in. */
  readonly lumber: RowUs | readonly (readonly [depth: number, row: RowUs])[];
  /** Table 4D: 5" and thicker, posts and timbers, then beams and stringers. */
  readonly post: RowUs;
  readonly beam: RowUs;
}
const PINE: RowUs = [850, 165, 525, 1_200_000, 440_000];

/** NDS 2018 and its Supplement: No. 2 sawn lumber. */
export const NDS2018 = {
  grades: entry<Record<SpeciesUs, TimberUs>>('T 4A, T 4B, T 4D', 'Fb, Fv, Fc, E, Emin, psi', {
    spf: {
      name: 'Spruce-Pine-Fir No. 2',
      lumber: [875, 135, 1150, 1_400_000, 510_000],
      post: [500, 125, 500, 1_000_000, 370_000],
      beam: [600, 125, 425, 1_000_000, 370_000],
    },
    dfl: {
      name: 'Douglas Fir-Larch No. 2',
      lumber: [900, 180, 1350, 1_600_000, 580_000],
      post: [750, 170, 700, 1_300_000, 470_000],
      beam: [875, 170, 600, 1_300_000, 470_000],
    },
    hf: {
      name: 'Hem-Fir No. 2',
      lumber: [850, 150, 1300, 1_300_000, 470_000],
      post: [575, 140, 575, 1_100_000, 400_000],
      beam: [675, 140, 500, 1_100_000, 400_000],
    },
    sp: {
      name: 'Southern Pine No. 2',
      lumber: [
        [92, [1100, 175, 1450, 1_400_000, 510_000]],
        [143, [1000, 175, 1400, 1_400_000, 510_000]],
        [190, [925, 175, 1350, 1_400_000, 510_000]],
        [240, [800, 175, 1300, 1_400_000, 510_000]],
        [290, [750, 175, 1250, 1_400_000, 510_000]],
      ],
      post: PINE,
      beam: PINE,
    },
  }),
  /** Read off the pages of the Supplement of 2015, which these tables did not change after. */
  damp: entry('T 4A, T 4B', 'CM of 2" to 4" stock over 19 % damp: Fb and Fc, not when no more than so many psi; Fv, E', {
    bending: { by: 0.85, over: 1150 },
    along: { by: 0.8, over: 750 },
    shear: 0.97,
    across: 0.67,
    stiffness: 0.9,
  }),
  dampTimber: entry('T 4D', 'CM of 5" and thicker, but of Southern Pine, whose values are for damp wood: Fc; the rest stays', 0.91),
  size: entry('T 4A', 'CF by depth in mm: Fb of 2" and 3" stock, of 4" stock, and Fc', [
    [92, 1.5, 1.5, 1.15],
    [117, 1.4, 1.4, 1.1],
    [143, 1.3, 1.3, 1.1],
    [190, 1.2, 1.3, 1.05],
    [240, 1.1, 1.2, 1],
    [290, 1, 1.1, 1],
    [Infinity, 0.9, 1, 0.9],
  ]),
  deepTimber: entry('4.3.6.2', 'CF of timbers deeper than this, mm: (depth / own depth)^(1/9)', { from: 305, power: 1 / 9 }),
  shared: entry('4.3.9', 'Cr of three or more alike next to each other', 1.15),
  toStrength: entry('T 4.3.1', 'KF · φ from allowable stress to strength', {
    bending: [2.54, 0.85],
    shear: [2.88, 0.75],
    column: [2.4, 0.9],
    across: [1.67, 0.9],
    stiffness: [1.76, 0.85],
    joints: [3.32, 0.65],
  }),
  lasting: entry('appendix N', 'λ: under snow, people, things kept, own weight alone, and wind', {
    snow: 0.8,
    live: 0.8,
    stored: 0.7,
    dead: 0.6,
    wind: 1,
  }),
  column: entry('3.7.1', 'c of sawn lumber, the factor of FcE, and the most slender post', { c: 0.8, euler: 0.822, limit: 50 }),
  across: entry<Record<SpeciesUs, number>>('T 4A', 'Fc⊥, psi', { spf: 425, dfl: 625, hf: 405, sp: 565 }),
  gravity: entry<Record<SpeciesUs, number>>('T 12.3.3A', 'G: weight of the wood against water', {
    spf: 0.42,
    dfl: 0.5,
    hf: 0.43,
    sp: 0.55,
  }),
  screw: entry('12.2.2', 'W = a G² D, lb per inch of thread', 2850),
};

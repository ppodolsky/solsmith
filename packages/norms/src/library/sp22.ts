import type { GroundWater, KnownSoil, SoilId } from '@buildkit/physics';
import { entry, type Line } from './entry';

/** SP 22.13330.2016 with amendments 1–5. Soils are matched to the kinds of `SOILS`, by the weaker half of each. */
export const SP22 = {
  strength: entry<Record<KnownSoil, Readonly<Record<GroundWater, { c: number; phi: number }>>>>(
    'T А.1, T А.2',
    'cohesion, kPa, and friction, °, as in nature: gravel and coarse sand e 0.65; fine sand e 0.75; sandy loam and loam e 0.75, soft loam e 0.85. Clays by I_L: up to 0.25 dry, 0.5 otherwise, 0.75 soft. Water near by does not soften a loam that a thumb barely dents: being full of water it is the denser for it (e up to 0.65, which the table gives more)',
    {
      gravel: { dry: { c: 0, phi: 38 }, usual: { c: 0, phi: 38 }, wet: { c: 0, phi: 38 } },
      sand: { dry: { c: 0, phi: 28 }, usual: { c: 0, phi: 28 }, wet: { c: 0, phi: 28 } },
      sandyLoam: { dry: { c: 13, phi: 24 }, usual: { c: 11, phi: 21 }, wet: { c: 11, phi: 21 } },
      firm: { dry: { c: 25, phi: 23 }, usual: { c: 23, phi: 21 }, wet: { c: 23, phi: 21 } },
      soft: { dry: { c: 16, phi: 16 }, usual: { c: 16, phi: 16 }, wet: { c: 16, phi: 16 } },
    },
  ),
  strengthFactor: entry('5.3.20', 'what the strength is divided by against giving way: cohesion, friction of sand, friction of the rest', {
    c: 1.5,
    sand: 1.1,
    other: 1.15,
  }),
  footing: entry<Record<KnownSoil, number>>('T Б.2, T Б.3', 'R0 under a footing on wet soil, kPa', {
    gravel: 500,
    sand: 200,
    sandyLoam: 150,
    firm: 180,
    soft: 100,
  }),
  narrowFooting: entry('(Б.1)', 'what is left of R0 under a narrow footing just under the surface', { sandy: 0.44, other: 0.47 }),
  frostBySoil: entry<Record<SoilId, number>>('5.5.3', 'd0: metres of frost per root of the frost index', {
    gravel: 0.3,
    sand: 0.28,
    sandyLoam: 0.28,
    firm: 0.23,
    soft: 0.23,
    bad: 0.28,
  }),
  frostUnheated: entry('5.5.4', 'kh of a building that is not heated', 1.1),
  frostLimit: entry('5.5.3', 'deepest frost the formula is for, m', 2.5),
  heave: entry<{ wet: Line; moist: Line; damp: Line }>('T 6.12', 'frost pulling at what stands in it, kPa, by its depth in m', {
    wet: [
      [1.5, 110],
      [2.5, 90],
      [3, 70],
    ],
    moist: [
      [1.5, 90],
      [2.5, 70],
      [3, 55],
    ],
    damp: [
      [1.5, 70],
      [2.5, 55],
      [3, 40],
    ],
  }),
  heaveLine: entry<Record<KnownSoil, Readonly<Record<GroundWater, 'wet' | 'moist' | 'damp'>>>>(
    'own estimate, after VSN 29-85, T 3',
    'which of those lines: VSN tells dry from wet ground by whether it lies high, on the level or in a hollow, and that is matched to them here; soft clay is wet wherever it is',
    {
      gravel: { dry: 'damp', usual: 'moist', wet: 'wet' },
      sand: { dry: 'damp', usual: 'moist', wet: 'wet' },
      sandyLoam: { dry: 'damp', usual: 'moist', wet: 'wet' },
      firm: { dry: 'damp', usual: 'moist', wet: 'wet' },
      soft: { dry: 'wet', usual: 'wet', wet: 'wet' },
    },
  ),
  heaveStrength: entry(
    'own estimate, after 5.3.20',
    'what the strength is divided by against frost: 1, as for movements. Frost lifts a pile by millimetres a winter, nothing gives way at once; screw piles left without a load for a winter hardly moved (Noskov 2011, Chance)',
    1,
  ),
  heaveNever: entry<readonly KnownSoil[]>('T 5.3', 'soils that do not mind the frost where the water is more than 2 m below it', [
    'gravel',
    'sand',
  ]),
  heaveFactor: entry('6.8.6', 'of that: on a steel shaft, and for simple buildings', { steel: 0.8, simple: 0.9 }),
  heaveHolds: entry('(6.35)', 'what the grip of the soil is divided by against it', 1.1),
};

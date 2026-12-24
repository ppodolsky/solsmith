import type { GroundWater, KnownSoil } from '@buildkit/physics';
import { entry } from './entry';

/** SP 24.13330: screw piles. Read in the 2011 edition; see `DOCS.sp24`. */
export const SP24 = {
  bearing: entry('T 7.10', 'friction, °, α1, α2', [
    [13, 7.8, 2.8],
    [15, 8.4, 3.3],
    [16, 9.4, 3.8],
    [18, 10.1, 4.5],
    [20, 12.1, 5.5],
    [22, 15, 7],
    [24, 18, 9.2],
    [26, 23.1, 12.3],
    [28, 29.5, 16.5],
    [30, 38, 22.5],
    [32, 48.4, 31],
    [34, 64.9, 44.4],
  ]),
  work: entry<Record<KnownSoil, { pressed: number; both: number }>>(
    'T 7.9',
    'γc of a pile that is pressed; now pressed, now pulled. Sands under water, sandy loam plastic',
    {
      gravel: { pressed: 0.6, both: 0.3 },
      sand: { pressed: 0.6, both: 0.3 },
      sandyLoam: { pressed: 0.7, both: 0.4 },
      firm: { pressed: 0.8, both: 0.7 },
      soft: { pressed: 0.8, both: 0.6 },
    },
  ),
  workPulled: entry<Record<KnownSoil, Readonly<Record<GroundWater, number>>>>('T 7.9', 'γc of a pile that is pulled all the time', {
    gravel: { dry: 0.7, usual: 0.6, wet: 0.5 },
    sand: { dry: 0.7, usual: 0.6, wet: 0.5 },
    sandyLoam: { dry: 0.6, usual: 0.6, wet: 0.6 },
    firm: { dry: 0.7, usual: 0.7, wet: 0.7 },
    soft: { dry: 0.7, usual: 0.7, wet: 0.7 },
  }),
  shaft: entry('T 7.3', 'on the shaft, kPa: depth in m, coarse sand (I_L 0.2), fine sand (0.3), I_L 0.5, I_L 0.7', [
    [0, 0, 0, 0, 0],
    [1, 35, 23, 12, 4],
    [2, 42, 30, 17, 7],
    [3, 48, 35, 20, 8],
    [4, 53, 38, 22, 9],
    [5, 56, 40, 24, 10],
    [6, 58, 42, 25, 10],
    [8, 62, 44, 26, 10],
    [10, 65, 46, 27, 10],
  ]),
  shaftColumn: entry<Record<KnownSoil, Readonly<Record<GroundWater, number>>>>(
    'T 7.3',
    'which of those columns a soil takes, by the same I_L as its strength in SP 22; wet sandy loam runs',
    {
      gravel: { dry: 0, usual: 0, wet: 0 },
      sand: { dry: 1, usual: 1, wet: 1 },
      sandyLoam: { dry: 1, usual: 2, wet: 3 },
      firm: { dry: 1, usual: 2, wet: 2 },
      soft: { dry: 3, usual: 3, wet: 3 },
    },
  ),
  pressedFactor: entry('7.1.11', 'what a pressed pile is divided by', 1.4),
  pulledFactor: entry('7.1.11', 'what a pulled pile is divided by: with more piles than this, so much', [
    [20, 1.4],
    [10, 1.55],
    [5, 1.65],
    [0, 1.75],
  ]),
  leastDepth: entry('7.2.10', 'least depth of the blade in its diameters: in sand, and in clay', { sandy: 6, other: 5 }),
  apart: entry(
    '8.13',
    'from one pile to the next at least, in widths of the wider: IBC 1810.2.5 asks for more reckoning below the same',
    3,
  ),
  largest: entry('7.2.10', 'widest blade and deepest pile the formula is for, m', { blade: 1.2, depth: 10 }),
};

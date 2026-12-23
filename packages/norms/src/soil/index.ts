import { RU_FROST } from '../codes/ru-frost';
import { interpolate, n, PSF, RAD, rowAt } from '../math';
import type { CodeId, Ref } from '../types';

/**
 * What soil bears, by a kind anybody can tell with a spade. Every kind stands for the weaker half of
 * what is called so, and the ground water is taken to reach the surface: both can only be better.
 */
export const SOILS = ['gravel', 'sand', 'sandyLoam', 'firm', 'soft', 'bad'] as const;
/** `bad`: peat, mud, fill: codes give no values for them. */
export type SoilId = (typeof SOILS)[number];
type Known = Exclude<SoilId, 'bad'>;

/** A force somebody may put on a thing, kN. */
export interface Bears {
  readonly value: number;
  /** The formula with its numbers. */
  readonly how: string;
  readonly ref: Ref;
}

/** A pile with one blade. Metres. */
export interface ScrewPile {
  readonly blade: number;
  readonly shaft: number;
  /** From the surface down to the blade. */
  readonly depth: number;
  /** How many piles share the load: codes trust few piles less when they are pulled. */
  readonly count: number;
  /** Whether wind can pull it. */
  readonly pulled: boolean;
  /** How deep the soil freezes; the soil above does not hold a pile that frost pulls. */
  readonly frozen?: number;
}
interface Bearing {
  readonly down: Bears;
  readonly up: Bears;
  /** Against frost pulling it out of the soil that has not frozen. */
  readonly grip: Bears;
}

const UNDER_WATER = 10; // kN/m³ a soil weighs in water

/** How deep a blade has to be, in its own diameters: SP 24.13330, 7.2.10, note 2. */
export const leastDepth = (soil: Known, blade: number): number => (soil === 'gravel' || soil === 'sand' ? 6 : 5) * blade;

// ---- Russia

/**
 * SP 22.13330.2016, tables А.1 and А.2: cohesion, kPa, and friction, degrees, as in nature. Gravel
 * and coarse sand e 0.65; fine sand e 0.75; sandy loam plastic, e 0.75; loam `firm` I_L up to 0.5 and
 * e 0.75, `soft` I_L up to 0.75 and e 0.85: clay of the same feel bears more.
 */
const STRENGTH: Readonly<Record<Known, { c: number; phi: number; sandy: boolean }>> = {
  gravel: { c: 0, phi: 38, sandy: true },
  sand: { c: 0, phi: 28, sandy: true },
  sandyLoam: { c: 11, phi: 21, sandy: false },
  firm: { c: 23, phi: 21, sandy: false },
  soft: { c: 16, phi: 16, sandy: false },
};
/** SP 24.13330, table 7.10: friction, α1, α2. */
const ALPHA = [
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
] as const;
/** Table 7.9: pressed; now pressed, now pulled. Sands under water, sandy loam plastic. */
const WORK: Readonly<Record<Known, readonly [number, number]>> = {
  gravel: [0.6, 0.3],
  sand: [0.6, 0.3],
  sandyLoam: [0.7, 0.4],
  firm: [0.8, 0.7],
  soft: [0.8, 0.6],
};
/** Pulled all the time. */
const STEADY: Readonly<Record<Known, number>> = { gravel: 0.5, sand: 0.5, sandyLoam: 0.6, firm: 0.7, soft: 0.7 };
/** Table 7.3: on the shaft at a depth, kPa: coarse sand (I_L 0.2), fine sand (0.3), I_L 0.5, I_L 0.7. */
const SHAFT = [
  [0, 0, 0, 0, 0],
  [1, 35, 23, 12, 4],
  [2, 42, 30, 17, 7],
  [3, 48, 35, 20, 8],
  [4, 53, 38, 22, 9],
  [5, 56, 40, 24, 10],
  [6, 58, 42, 25, 10],
  [8, 62, 44, 26, 10],
  [10, 65, 46, 27, 10],
] as const;
const COLUMN: Readonly<Record<Known, number>> = { gravel: 0, sand: 1, sandyLoam: 3, firm: 2, soft: 3 };
/** 7.1.11: how far a table is trusted when pulling, by the number of piles. */
const pullFactor = (count: number) => (count > 20 ? 1.4 : count > 10 ? 1.55 : count > 5 ? 1.65 : 1.75);

function russian(soil: Known, p: ScrewPile): Bearing {
  const s = STRENGTH[soil];
  const c = s.c / 1.5; // SP 22.13330.2016, 5.3.20
  const [a1, a2] = rowAt(ALPHA, s.phi / (s.sandy ? 1.1 : 1.15)) as [number, number];
  const pressure = a1 * c + a2 * UNDER_WATER * p.depth;
  const long = Math.max(0, p.depth - p.blade);
  // the middle of each of ten layers
  const rubFrom = (top: number) => {
    const part = Math.max(0, long - top);
    const f = Array.from({ length: 10 }, (_, i) => rowAt(SHAFT, top + (part * (i + 0.5)) / 10)[COLUMN[soil]]!).reduce((a, b) => a + b) / 10;
    return Math.PI * p.shaft * f * part;
  };
  const all = (Math.PI * p.blade ** 2) / 4;
  const [pressed, both] = WORK[soil];
  const bears = (work: number, area: number, trust: number, rub = rubFrom(0)): Bears => ({
    value: (work * (pressure * area + rub)) / trust,
    how: `${work} × ((${n(a1)} × ${n(c)} + ${n(a2)} × ${UNDER_WATER} × ${n(p.depth)}) × ${n(area, 4)} + ${n(rub)}) / ${trust}`,
    ref: { doc: 'sp24', clause: '7.2.10, T 7.9, T 7.10' },
  });
  const ring = all - (Math.PI * p.shaft ** 2) / 4;
  return {
    down: bears(p.pulled ? both : pressed, all, 1.4),
    up: bears(both, ring, pullFactor(p.count)),
    // SP 22.13330.2016, (6.35): the full strength over 1.1
    grip: bears(STEADY[soil], ring, 1.1, rubFrom(p.frozen ?? 0)),
  };
}

// ---- the rest: the soil under (or over) the blade alone

/** Friction of sands, degrees; strength of clays without drainage, kPa, at the lower end of what a thumb tells. */
const FEEL: Readonly<Record<Known, { phi: number } | { cu: number }>> = {
  gravel: { phi: 34 },
  sand: { phi: 28 },
  sandyLoam: { phi: 26 },
  firm: { cu: 50 },
  soft: { cu: 12 },
};
/** Of a blade in sand: 0.6 of Terzaghi's value, as makers of helical piles do. */
export function bladeFactor(phi: number): number {
  const p = phi * RAD;
  const a = Math.exp((0.75 * Math.PI - p / 2) * Math.tan(p));
  return (0.6 * a ** 2) / (2 * Math.cos(Math.PI / 4 + p / 2) ** 2);
}
/** Part of the full strength that may be used, pressed and pulled. */
const SHARE: Readonly<Record<Exclude<CodeId, 'ru'>, { down: number; up: number; ref: Ref }>> = {
  us: { down: 0.5, up: 0.5, ref: { doc: 'ibc2024', clause: '1810.3.3.1.9' } },
  ca: { down: 0.4, up: 0.3, ref: { doc: 'nbc2020', clause: '4.2.4.1' } },
  eu: { down: 0.5, up: 0.4, ref: { doc: 'en1997', clause: '7.6.2.3, 7.6.3.3' } },
};

function blade(code: Exclude<CodeId, 'ru'>, soil: Known, p: ScrewPile): Bearing {
  const s = FEEL[soil];
  const [what, pressure] =
    'cu' in s
      ? [`9 × ${s.cu}`, 9 * s.cu]
      : [`${n(bladeFactor(s.phi))} × ${UNDER_WATER} × ${n(p.depth)}`, bladeFactor(s.phi) * UNDER_WATER * p.depth];
  const { ref, ...share } = SHARE[code];
  const all = (Math.PI * p.blade ** 2) / 4;
  const bears = (part: number, area: number): Bears => ({ value: part * pressure * area, how: `${part} × ${what} × ${n(area, 4)}`, ref });
  const up = bears(share.up, all - (Math.PI * p.shaft ** 2) / 4);
  // frost pulls for a season, so the usual half is kept in hand, not more
  return {
    down: bears(share.down, all),
    up,
    grip: { ...up, value: (0.5 * up.value) / share.up, how: up.how.replace(`${share.up}`, '0.5') },
  };
}

/** What a screw pile bears in a soil, design values; null where only a load test can tell. */
export function screwPile(code: CodeId, soil: SoilId, p: ScrewPile): Bearing | null {
  if (soil === 'bad' || p.blade > 1.2 || p.depth > 10 || p.depth <= 0) return null;
  return code === 'ru' ? russian(soil, p) : blade(code, soil, p);
}

/**
 * kPa under a small footing. Russia: SP 22.13330.2016, tables Б.2 and Б.3, wet, brought by formula
 * (Б.1) to a narrow footing just under the surface. Where a code has no value, this one is used.
 */
const RU_FOOTING = {
  ref: { doc: 'sp22', clause: 'T Б.2, T Б.3, (Б.1)' },
  kPa: { gravel: 500 * 0.44, sand: 200 * 0.44, sandyLoam: 150 * 0.47, firm: 180 * 0.47, soft: 100 * 0.47 } as Partial<
    Record<Known, number>
  >,
} as const;
const FOOTING: Readonly<Partial<Record<CodeId, { ref: Ref; kPa: Readonly<Partial<Record<Known, number>>> }>>> = {
  us: {
    ref: { doc: 'ibc2024', clause: 'T 1806.2' },
    kPa: { gravel: 3000 * PSF, sand: 2000 * PSF, sandyLoam: 1500 * PSF, firm: 1500 * PSF },
  },
  ca: { ref: { doc: 'nbc2020', clause: 'T 9.4.4.1' }, kPa: { gravel: 75, sand: 50, sandyLoam: 50, firm: 75, soft: 40 } },
};

/** What the soil bears under a small footing, kPa; null for peat and fill. */
export function underFooting(code: CodeId, soil: SoilId): { kPa: number; ref: Ref } | null {
  if (soil === 'bad') return null;
  const own = FOOTING[code]?.kPa[soil];
  return own ? { kPa: own, ref: FOOTING[code]!.ref } : { kPa: RU_FOOTING.kPa[soil]!, ref: RU_FOOTING.ref };
}

// ---- frost

/** SP 22.13330.2016, 5.5.3: metres per root of the frost index. */
const FROST: Readonly<Record<SoilId, number>> = { gravel: 0.3, sand: 0.28, sandyLoam: 0.28, firm: 0.23, soft: 0.23, bad: 0.28 };
/** How deep the soil freezes under something not heated, m, in a town of the Russian list; null when the code wants more than a formula. */
export function frostDepth(town: string | undefined, soil: SoilId): number | null {
  const index = town === undefined ? undefined : RU_FROST.get(town);
  if (index === undefined) return null;
  const usual = FROST[soil] * Math.sqrt(index);
  return usual > 2.5 ? null : 1.1 * usual;
}

/** SP 22.13330.2016, table 6.12: kPa along what stands in freezing soil, by the depth of frost: wet, and less so. */
const HEAVE = {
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
} as const;
/** Frost lifting a steel pile by its shaft, kN: 0.8 for steel, 0.9 for simple buildings; none in gravel. */
export function heave(soil: Exclude<SoilId, 'bad'>, shaft: number, frozen: number): Bears {
  const k = soil === 'gravel' || frozen <= 0 ? 0 : interpolate(HEAVE[soil === 'soft' || soil === 'sandyLoam' ? 'wet' : 'moist'], frozen);
  return {
    value: k * 0.8 * 0.9 * Math.PI * shaft * frozen,
    how: `${n(k)} × 0.8 × 0.9 × π × ${n(shaft, 3)} × ${n(frozen)}`,
    ref: { doc: 'sp22', clause: '(6.35), T 6.12' },
  };
}

// ---- from the side

/**
 * kN that push the head of a long pile over, `arm` m above the ground, when its shaft bends at `moment`
 * kN·m; Broms 1964. The soil presses back with 9 cu below 1.5 shafts in clay, with 3 Kp γ z in sand.
 */
export function sidePush(soil: Known, shaft: number, arm: number, moment: number): number {
  const s = FEEL[soil];
  const bends = (H: number) => {
    if ('cu' in s) return H * (arm + 1.5 * shaft + (0.5 * H) / (9 * s.cu * shaft));
    const kp = Math.tan(Math.PI / 4 + (s.phi * RAD) / 2) ** 2;
    return H * (arm + (2 / 3) * Math.sqrt(H / (1.5 * kp * UNDER_WATER * shaft)));
  };
  let [low, high] = [0, 1000];
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (bends(mid) < moment) low = mid;
    else high = mid;
  }
  return low;
}

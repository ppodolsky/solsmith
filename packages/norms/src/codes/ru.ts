import { interpolate, maxBy, n, onPlan, RAD, rowAt, total, unevenLine } from '../math';
import type { Code, Design, FloorUse, Load, NoteCode, Site, Surface } from '../types';
import { canopyCoefficients } from './eu';
import { gableEnd, leeward, windward } from '../zones';

/** SP 20.13330.2016 with amendments 1–5. Values the source shows as pictures: 0.9 (7.3) and ψ 1, 0.9 (6.4). */
const doc = 'sp20' as const;

export const RU_SNOW = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4]; // table 10.1
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
const RU_WIND = [
  ['Ia', 0.17],
  ['I', 0.23],
  ['II', 0.3],
  ['III', 0.38],
  ['IV', 0.48],
  ['V', 0.6],
  ['VI', 0.73],
  ['VII', 0.85],
] as const; // table 11.1

type Terrain = 'A' | 'B' | 'C';
const K: Record<Terrain, readonly (readonly [number, number])[]> = {
  A: [
    [5, 0.75],
    [10, 1],
    [20, 1.25],
    [40, 1.5],
  ],
  B: [
    [5, 0.5],
    [10, 0.65],
    [20, 0.85],
    [40, 1.1],
  ],
  C: [
    [5, 0.4],
    [10, 0.4],
    [20, 0.55],
    [40, 0.8],
  ],
};
const ZETA: Record<Terrain, readonly (readonly [number, number])[]> = {
  A: [
    [5, 0.85],
    [10, 0.76],
    [20, 0.69],
    [40, 0.62],
  ],
  B: [
    [5, 1.22],
    [10, 1.06],
    [20, 0.92],
    [40, 0.8],
  ],
  C: [
    [5, 1.78],
    [10, 1.78],
    [20, 1.5],
    [40, 1.26],
  ],
};

/** Table 11.6: ρ down, χ across. */
const CHI = [5, 10, 20, 40, 80, 160, 350];
const NU = [
  [0.1, 0.95, 0.92, 0.88, 0.83, 0.76, 0.67, 0.56],
  [5, 0.89, 0.87, 0.84, 0.8, 0.73, 0.65, 0.54],
  [10, 0.85, 0.84, 0.81, 0.77, 0.71, 0.64, 0.53],
  [20, 0.8, 0.78, 0.76, 0.73, 0.68, 0.61, 0.51],
  [40, 0.72, 0.72, 0.7, 0.67, 0.63, 0.57, 0.48],
  [80, 0.63, 0.63, 0.61, 0.59, 0.56, 0.51, 0.44],
  [160, 0.53, 0.53, 0.52, 0.5, 0.47, 0.44, 0.38],
];
export const correlation = (rho: number, chi: number): number => {
  const row = rowAt(NU, rho);
  return interpolate(
    CHI.map((c, i) => [c, row[i]!] as const),
    chi,
  );
};

/** Closed roofs: tables В.3а (wind across the ridge, most suction and most pressure) and В.3б (along it). */
const ACROSS_UP = [
  [0, -1.8, -1.3, -0.7, -0.5, -0.5],
  [15, -0.9, -0.8, -0.3, -0.4, -1],
  [30, -0.5, -0.5, -0.2, -0.4, -0.5],
  [45, 0, 0, 0, -0.2, -0.3],
];
const ACROSS_DOWN = [
  [0, 0, 0, 0],
  [15, 0.2, 0.2, 0.2],
  [30, 0.7, 0.7, 0.4],
  [45, 0.7, 0.7, 0.6],
  [60, 0.7, 0.7, 0.7],
  [75, 0.8, 0.8, 0.8],
];
const ALONG = [
  [0, -1.8, -1.3, -0.7],
  [15, -1.3, -1.3, -0.6],
  [30, -1.1, -1.4, -0.8],
  [45, -1.1, -1.4, -0.9],
  [60, -1.1, -1.2, -0.8],
];
/** Closed building with small openings (В.1.9). */
const INSIDE = 0.2;

/** Open roofs, table В.4: quarters of the depth from the windward edge, or its two ends for one slope. */
const CANOPY = {
  gable: [
    [10, 0.5, -1.3, -1.1, 0],
    [20, 1.1, 0, 0, -0.4],
    [30, 2.1, 0.9, 0.6, 0],
  ],
  valley: [
    [10, 0, -1.1, -1.5, 0],
    [20, 1.5, 0.5, 0, 0],
    [30, 2, 0.8, 0.4, 0.4],
  ],
  down: [
    [10, 1.4, 0.4],
    [20, 1.8, 0.5],
    [30, 2.2, 0.6],
  ],
  up: [
    [10, 1.3, 0.2],
    [20, 1.4, 0.3],
    [30, 1.6, 0.4],
  ],
};

const FENCE = [
  [0.3, 2.1],
  [2, 1.8],
  [4, 1.4],
  [Infinity, 1.2],
] as const; // table В.1: up to so many heights from the end

/** Tables 8.3, 8.2.7; a balcony by the strip along its railing. */
const LIVE: Record<FloorUse, number> = { home: 1.5, office: 2, crowd: 4, balcony: 4, attic: 0.7 };
const liveFactor = (q: number) => (q < 2 ? 1.3 : 1.2);

/** Table Б.1. */
const mu = (slope: number) => Math.min(1, Math.max(0, (60 - slope) / 30));

const SNOW = 1.4; // 10.12
const WIND = 1.4; // 11.4
const SECOND = 0.9; // the second short-term load, 6.4

function report(s: Surface, site: Site): ReturnType<Code['report']> {
  const loads: Load[] = [];
  const designs: Design[] = [];
  const notes: NoteCode[] = [];
  let uneven = 1;
  const { steel, wood, other } = s.weight;
  const cos = Math.cos(s.slope * RAD);
  const flat = s.subject === 'roof' || s.subject === 'canopy' || s.subject === 'floor';
  const dead = flat ? onPlan(s.weight, s.slope) : total(s.weight);
  const parts = `${n(steel)} + ${n(wood)} + ${n(other)}`;
  /** Safety factors of table 7.1; layers put on at the site get the largest. */
  const heavy = (1.05 * steel + 1.1 * wood + 1.3 * other) / (flat ? cos : 1);
  loads.push({
    kind: 'dead',
    value: dead,
    how: flat && s.slope > 1 ? `(${parts}) / cos ${n(s.slope, 1)}°` : parts,
    ref: { doc, clause: 'T 7.1' },
  });

  if (s.subject === 'floor') {
    const q = LIVE[s.use];
    loads.push({ kind: 'live', value: q, how: n(q), ref: { doc, clause: '8.2.1, T 8.3' } });
    const f = liveFactor(q);
    designs.push({ kind: 'down', value: heavy + f * q, how: `${n(heavy)} + ${f} × ${n(q)}`, ref: { doc, clause: '(6.1), 8.2.7' } });
    return { loads, designs, uneven, notes };
  }

  const terrain = (site.terrain in K ? site.terrain : 'A') as Terrain;
  const k = interpolate(K[terrain], s.top);
  const zeta = interpolate(ZETA[terrain], s.top);
  /** Main wind load with its pulsation (11.2, 11.5) over a surface ρ × χ. */
  const main = (c: number, rho: number, chi: number) => site.wind! * k * c * (1 + zeta * correlation(rho, chi));
  const howMain = (c: number, rho: number, chi: number) =>
    `${n(site.wind!)} × ${n(k)} × ${n(c)} × (1 + ${n(zeta)} × ${n(correlation(rho, chi))})`;
  /** Peak load on up to 2 m² (11.10). */
  const peak = (c: number) => site.wind! * k * (1 + zeta) * c;
  const howPeak = (c: number) => `${n(site.wind!)} × ${n(k)} × (1 + ${n(zeta)}) × ${n(c)}`;
  const wind = (kind: 'windDown' | 'windUp' | 'edge', c: number, rho: number, chi: number, clause: string) => {
    if (site.wind == null || Math.abs(c) < 0.005) return 0;
    const value = kind === 'edge' ? peak(c) : main(c, rho, chi);
    loads.push({ kind, value, how: kind === 'edge' ? howPeak(c) : howMain(c, rho, chi), ref: { doc, clause } });
    return value;
  };
  const alone = (kind: 'down' | 'up' | 'edge', value: number) =>
    value && designs.push({ kind, value: WIND * value, how: `${WIND} × ${n(value)}`, ref: { doc, clause: '11.4' } });

  if (s.subject === 'wall') {
    alone('down', wind('windDown', 0.8 + INSIDE, s.length, s.top, 'T В.2, (11.2), (11.5)'));
    alone('up', wind('windUp', -0.8 - INSIDE, 0.4 * s.length, s.top, 'T В.2, (11.2), (11.5)'));
    alone('edge', wind('edge', -2.2, 1, 1, 'T В.12, (11.10)'));
    return { loads, designs, uneven, notes };
  }
  if (s.subject === 'fence') {
    // mean over the length, wind towards one end: zones A 0.3h, B to 2h, C to 4h, then D
    let mean = 0;
    let from = 0;
    for (const [to, c] of FENCE) {
      const end = Math.min(s.length, to * s.top);
      mean += (c * Math.max(0, end - from)) / s.length;
      from = Math.max(from, end);
    }
    alone('down', wind('windDown', mean, s.length, s.top, 'T В.1, (11.2), (11.5)'));
    alone('edge', wind('edge', -2.1, 1, 1, 'T В.1, (11.10)'));
    return { loads, designs, uneven, notes };
  }

  // roofs and canopies
  loads.push({ kind: 'live', value: 0.7, how: '0.7', ref: { doc, clause: 'T 8.3 (9в)' } });
  let snow = 0;
  if (site.snow != null) {
    const m = mu(s.slope);
    snow = m * site.snow;
    loads.push({ kind: 'snow', value: snow, how: `1 × 1 × ${n(m)} × ${n(site.snow)}`, ref: { doc, clause: '(10.1), T Б.1' } });
    if (s.shape === 'gable' && s.slope >= 15 && s.slope <= 40) {
      const drift = 1.25 * snow;
      loads.push({ kind: 'drift', value: drift, how: `1.25 × ${n(snow)}`, ref: { doc, clause: 'Б.1' } });
      snow = drift;
    }
  }

  let down = 0;
  let up = 0;
  if (s.subject === 'canopy') {
    if (s.slope > 30) notes.push('steepCanopy');
    if (s.blocked) notes.push('blocked');
    let [press, pull, tip] = [0, 0, 0];
    if (s.shape === 'mono') {
      const [d1, d2] = rowAt(CANOPY.down, s.slope) as [number, number];
      const [u1, u2] = rowAt(CANOPY.up, s.slope) as [number, number];
      [press, pull, tip] = [(d1 + d2) / 2, -(u1 + u2) / 2, -u1];
      uneven = Math.max(unevenLine(d1, d2), unevenLine(u1, u2));
    } else {
      const q = rowAt(CANOPY[s.shape], s.slope) as [number, number, number, number];
      const slopes = [(q[0] + q[1]) / 2, (q[2] + q[3]) / 2];
      // along the ridge the roof is level to the wind: note 4 of the table, schemes III and IV at 10°
      const [d, u] = [CANOPY.down[0]!, CANOPY.up[0]!];
      press = Math.max((d[1]! + d[2]!) / 2, ...slopes);
      pull = Math.min(-(u[1]! + u[2]!) / 2, ...slopes);
      tip = Math.min(-u[1]!, ...q);
    }
    down = wind('windDown', press, s.length, s.depth, 'T В.4, (11.2), (11.5)');
    // the table is for roofs open underneath; the Eurocode also has one for a blocked wind
    const eu = s.blocked ? canopyCoefficients(s) : null;
    if (eu && eu.up < pull) uneven = Math.max(uneven, eu.uneven);
    const borrowed = (own: number, other: number | undefined) =>
      other !== undefined && other < own
        ? ([other, 'EN 1991-1-4, T 7.6–7.8; (11.2), (11.5)'] as const)
        : ([own, 'T В.4, (11.2), (11.5)'] as const);
    const [c, clause] = borrowed(pull, eu?.up);
    up = wind('windUp', c, s.length, s.depth, clause);
    const edge = wind('edge', Math.min(tip, eu?.edge ?? 0), 1, 1, 'T В.4, (11.10)');
    alone('edge', edge);
  } else {
    if (s.shape === 'valley') notes.push('valley');
    if (s.shape === 'mono' && s.slope >= 5) notes.push('monoRoof');
    const run = s.shape === 'mono' ? s.depth : s.depth / 2;
    const [F, G, H, I, J] = rowAt(ACROSS_UP, s.slope) as [number, number, number, number, number];
    const [f, g, h] = rowAt(ACROSS_DOWN, s.slope) as [number, number, number];
    const [a, b, c] = rowAt(ALONG, s.slope) as [number, number, number];
    const pull = Math.min(
      windward({ F, G, H }, s.length, run, s.top),
      leeward({ I, J }, s.length, run, s.top),
      gableEnd({ F: a, G: b, H: c }),
    );
    const press = windward({ F: f, G: g, H: h }, s.length, run, s.top);
    down = press > 0.005 ? wind('windDown', press + INSIDE, s.length, s.depth, 'T В.3а, (11.2), (11.5)') : 0;
    up = wind('windUp', pull - INSIDE, s.length, s.depth, 'T В.3а, T В.3б, (11.2), (11.5)');
    // corner of a flat roof; no peak values are given for slopes
    alone('edge', wind('edge', -3.4, 1, 1, 'T В.12, (11.10)'));
  }

  if (site.snow != null && site.wind != null) {
    const g = n(heavy);
    const cases = [
      {
        value: heavy + SNOW * snow + SECOND * WIND * down,
        how: `${g} + ${SNOW} × ${n(snow)}${down ? ` + ${SECOND} × ${WIND} × ${n(down)}` : ''}`,
      },
      { value: heavy + WIND * down + SECOND * SNOW * snow, how: `${g} + ${WIND} × ${n(down)} + ${SECOND} × ${SNOW} × ${n(snow)}` },
      { value: heavy + 1.3 * 0.7, how: `${g} + 1.3 × 0.7` },
    ];
    designs.push({ kind: 'down', ...maxBy(cases, (c) => c.value), ref: { doc, clause: '(6.1), 6.4, T 7.1, 10.12' } });
  }
  if (site.wind != null)
    designs.push({
      kind: 'up',
      value: Math.min(0, 0.9 * dead + WIND * up),
      how: `0.9 × ${n(dead)} − ${WIND} × ${n(-up)}`,
      ref: { doc, clause: '7.3, 11.4' },
    });
  return { loads, designs, uneven, notes };
}

export const ru: Code = {
  id: 'ru',
  docs: ['sp20', 'sp64', 'sp16', 'sp22', 'sp24', 'sp131', 'fz384'],
  site: {
    snow: { unit: 'kPa', symbol: 'Sg', max: 12, districts: RU_SNOW.map((value, i) => ({ name: ROMAN[i]!, value })) },
    wind: { unit: 'kPa', symbol: 'w0', max: 2, districts: RU_WIND.map(([name, value]) => ({ name, value })) },
    terrains: ['A', 'B', 'C'],
  },
  report,
};

import { interpolate, maxBy, n, onPlan, PSF, rowAt, total } from '../math';
import type { Code, Design, FloorUse, Load, NoteCode, Site, Surface } from '../types';

/**
 * IBC 2024 with ASCE 7-22: snow and wind from the hazard maps are at strength level, so both enter
 * the combinations with a factor of 1. The standard itself is sold; see `DOCS` for where each number
 * was read. Published calculation sheets
 * confirm the pitched open roof and the single slope at 0, 15 and 30°; its rows at 7.5 and 22.5° are
 * unconfirmed, though they lie close to a line between those.
 */
type Exposure = 'B' | 'C' | 'D';
/** Table 26.10-1, by height in feet. */
const KZ: Record<Exposure, readonly (readonly [number, number])[]> = {
  B: [
    [15, 0.57],
    [20, 0.62],
    [25, 0.66],
    [30, 0.7],
    [40, 0.74],
    [50, 0.79],
    [60, 0.83],
  ],
  C: [
    [15, 0.85],
    [20, 0.9],
    [25, 0.94],
    [30, 0.98],
    [40, 1.04],
    [50, 1.09],
    [60, 1.13],
  ],
  D: [
    [15, 1.03],
    [20, 1.08],
    [25, 1.12],
    [30, 1.16],
    [40, 1.22],
    [50, 1.27],
    [60, 1.31],
  ],
};
const FT = 0.3048;
const KD = 0.85;
const GUST = 0.85;
const INSIDE = 0.18;
/** Least wind on walls and open roofs, psf (27.1.5). */
const LEAST = 16;

/** Velocity pressure (26.10-1), psf. */
export const velocityPressure = (mph: number, exposure: string, height: number): number =>
  0.00256 * interpolate(KZ[exposure as Exposure] ?? KZ.D, height / FT) * mph * mph;

/** Windward roof slope by angle for h/L ≤ 0.25, 0.5 and ≥ 1: most suction, most pressure (27.3-1). */
const ROOF_UP = [
  [10, -0.7, -0.9, -1.3],
  [15, -0.5, -0.7, -1],
  [20, -0.3, -0.4, -0.7],
  [25, -0.2, -0.3, -0.5],
  [30, -0.2, -0.2, -0.3],
  [35, 0, -0.2, -0.2],
  [45, 0, 0, 0],
];
const ROOF_DOWN = [
  [10, 0, 0, 0],
  [15, 0, 0, 0],
  [20, 0.2, 0, 0],
  [25, 0.3, 0.2, 0],
  [30, 0.3, 0.2, 0.2],
  [35, 0.4, 0.3, 0.2],
  [45, 0.4, 0.4, 0.3],
  [60, 0.6, 0.6, 0.6],
];
const LEE = [
  [10, -0.3, -0.5, -0.7],
  [15, -0.5, -0.5, -0.6],
  [20, -0.6, -0.6, -0.6],
];

/** Net coefficients of the windward and the leeward half: cases A and B, wind from the low and from the high side. */
type Halves = readonly [slope: number, ...cases: readonly (readonly [number, number])[]];
const MONO_OPEN: readonly Halves[] = [
  [0, [1.2, 0.3], [-1.1, -0.1]],
  [7.5, [-0.6, -1], [-1.4, 0], [0.9, 1.5], [1.6, 0.3]],
  [15, [-0.9, -1.3], [-1.9, 0], [1.3, 1.6], [1.8, 0.6]],
  [22.5, [-1.5, -1.6], [-2.4, -0.3], [1.7, 1.8], [2.2, 0.7]],
  [30, [-1.8, -1.8], [-2.5, -0.5], [2.1, 2.1], [2.6, 1]],
]; // 27.3-4, clear flow
const MONO_BLOCKED: readonly Halves[] = [
  [0, [-0.5, -1.2], [-1.1, -0.6]],
  [7.5, [-1, -1.5], [-1.7, -0.8], [-0.2, -1.2], [0.8, -0.3]],
  [15, [-1.1, -1.5], [-2.1, -0.6], [0.4, -1.1], [1.2, -0.3]],
  [22.5, [-1.5, -1.7], [-2.3, -0.9], [0.5, -1], [1.3, 0]],
  [30, [-1.5, -1.8], [-2.3, -1.1], [0.6, -1], [1.6, 0.1]],
];
const DUO_OPEN: readonly Halves[] = [
  [7.5, [1.1, -0.3], [0.2, -1.2]],
  [15, [1.1, -0.4], [0.1, -1.1]],
  [22.5, [1.1, 0.1], [-0.1, -0.8]],
  [30, [1.3, 0.3], [-0.1, -0.9]],
  [37.5, [1.3, 0.6], [-0.2, -0.6]],
  [45, [1.1, 0.9], [-0.3, -0.5]],
]; // 27.3-5
const DUO_BLOCKED: readonly Halves[] = [
  [7.5, [-1.6, -1], [-0.9, -1.7]],
  [15, [-1.2, -1], [-0.6, -1.6]],
  [22.5, [-1.2, -1.2], [-0.8, -1.7]],
  [30, [-0.7, -0.7], [-0.2, -1.1]],
  [37.5, [-0.6, -0.6], [-0.3, -0.9]],
  [45, [-0.5, -0.5], [-0.3, -0.7]],
];

/** Free-standing walls on the ground by length over height: cases A and B, and C at the windward end, times 0.8. */
const FENCE = [
  [1, 1.45],
  [2, 1.4],
  [4, 1.35],
  [10, 1.3],
] as const; // 29.3-1
const FENCE_END = [
  [2, 2.25],
  [3, 2.6],
  [4, 2.9],
  [5, 3.1],
  [6, 3.3],
  [7, 3.4],
  [8, 3.55],
  [9, 3.65],
  [10, 3.75],
  [13, 4],
  [45, 4.3],
] as const;

const LIVE: Record<FloorUse, number> = { home: 40, office: 50, crowd: 100, balcony: 60, attic: 20 }; // 1607.1
const ROOF_LIVE = 20;

function halves(s: Surface): { down: number; up: number; uneven: number } {
  const tables = (s.shape === 'mono' || s.slope < 7.5 ? [MONO_OPEN, MONO_BLOCKED] : [DUO_OPEN, DUO_BLOCKED]).slice(0, s.blocked ? 2 : 1);
  let [down, up, uneven] = [0, 0, 1];
  const share = ([w, l]: readonly [number, number]) =>
    w * l < 0 ? 1.5 : Math.max(1, (3 * Math.max(Math.abs(w), Math.abs(l)) + Math.min(Math.abs(w), Math.abs(l))) / (2 * Math.abs(w + l)));
  for (const table of tables) {
    // below 7.5° the level roof's values hold for a whole slope
    const count = s.slope < 7.5 ? 2 : table.at(-1)!.length - 1;
    for (let i = 1; i <= count; i++) {
      const at = (half: 0 | 1) =>
        s.slope < 7.5
          ? (table[0]![i] as readonly [number, number])[half]
          : interpolate(
              table.filter((r) => r.length > i).map((r) => [r[0], (r[i] as readonly [number, number])[half]] as const),
              s.slope,
            );
      const pair = [at(0), at(1)] as const;
      const means = s.shape === 'mono' || s.slope < 7.5 ? [(pair[0] + pair[1]) / 2] : pair;
      down = Math.max(down, ...means);
      up = Math.min(up, ...means);
      if (s.shape === 'mono' && Math.abs(means[0]!) > 0.3) uneven = Math.max(uneven, share(pair));
    }
  }
  // wind along the eaves, 27.3-7
  return { down: Math.max(down, s.blocked ? 0.5 : 0.8), up: Math.min(up, s.blocked ? -1.2 : -0.8), uneven };
}

function report(s: Surface, site: Site): ReturnType<Code['report']> {
  const loads: Load[] = [];
  const designs: Design[] = [];
  const notes: NoteCode[] = ['strength'];
  let uneven = 1;
  const flat = s.subject === 'roof' || s.subject === 'canopy' || s.subject === 'floor';
  const dead = flat ? onPlan(s.weight, s.slope) : total(s.weight);
  const psf = (v: number) => n(v / PSF, 1);
  loads.push({ kind: 'dead', value: dead, how: `${psf(dead)} psf`, ref: { doc: 'ibc2024', clause: '1606' } });

  if (s.subject === 'floor') {
    const q = LIVE[s.use] * PSF;
    loads.push({ kind: 'live', value: q, how: `${LIVE[s.use]} psf`, ref: { doc: 'ibc2024', clause: 'T 1607.1' } });
    const cases = [
      { value: 1.2 * dead + 1.6 * q, how: `1.2 × ${psf(dead)} + 1.6 × ${LIVE[s.use]} psf` },
      { value: 1.4 * dead, how: `1.4 × ${psf(dead)} psf` },
    ];
    designs.push({ kind: 'down', ...maxBy(cases, (c) => c.value), ref: { doc: 'asce7-22', clause: '2.3.1' } });
    return { loads, designs, uneven, notes: [] };
  }

  const height = s.subject === 'roof' || s.subject === 'canopy' ? s.mid : s.top;
  const q = site.wind == null ? 0 : velocityPressure(site.wind, site.terrain, height);
  /** `c` holds the gust factor; walls and open roofs never get less than 16 psf. */
  const wind = (kind: 'windDown' | 'windUp' | 'edge', c: number, clause: string, how: string, least = 0) => {
    if (site.wind == null || Math.abs(c) < 0.005) return 0;
    const p = q * KD * c;
    const value = Math.abs(p) < least ? Math.sign(c) * least : p;
    loads.push({
      kind,
      value: value * PSF,
      how: value === p ? `${n(q, 1)} × ${KD} × ${how} psf` : `min ${least} psf`,
      ref: { doc: 'asce7-22', clause: `T 26.10-1, ${clause}` },
    });
    return value * PSF;
  };
  const alone = (kind: Design['kind'], value: number) =>
    value && designs.push({ kind, value, how: `1.0 × ${psf(value)} psf`, ref: { doc: 'asce7-22', clause: '2.3.1' } });

  if (s.subject === 'wall') {
    alone('down', wind('windDown', GUST * 0.8 + INSIDE, 'F 27.3-1', `(${GUST} × 0.8 + ${INSIDE})`, LEAST));
    alone('up', wind('windUp', -GUST * 0.7 - INSIDE, 'F 27.3-1', `(−${GUST} × 0.7 − ${INSIDE})`, LEAST));
    return { loads, designs, uneven, notes: [...notes, 'noEdge'] };
  }
  if (s.subject === 'fence') {
    const ratio = s.length / s.top;
    const c = interpolate(FENCE, ratio);
    alone('down', wind('windDown', GUST * c, 'F 29.3-1', `${GUST} × ${n(c)}`, LEAST));
    if (ratio >= 2) {
      const end = 0.8 * interpolate(FENCE_END, ratio);
      alone('edge', wind('edge', -GUST * end, 'F 29.3-1', `${GUST} × −${n(end)}`));
    }
    return { loads, designs, uneven, notes };
  }

  loads.push({ kind: 'live', value: ROOF_LIVE * PSF, how: `${ROOF_LIVE} psf`, ref: { doc: 'ibc2024', clause: 'T 1607.1' } });
  let snow = 0;
  if (site.snow != null) {
    // unheated: Ct = 1.2, and nothing says that snow slides off: Cs = 1 up to 45° (7.4)
    const cs = Math.min(1, Math.max(0, (70 - s.slope) / 25));
    const ps = 0.7 * 1 * 1.2 * cs * site.snow;
    const least = s.slope < 15 ? Math.min(30, site.snow) : 0;
    const v = Math.max(ps, least);
    loads.push({
      kind: 'snow',
      value: v * PSF,
      how: v === ps ? `0.7 × 1 × 1.2 × ${n(cs)} × ${n(site.snow)} psf` : `min(30, ${n(site.snow)}) psf`,
      ref: { doc: 'asce7-22', clause: v === ps ? '(7.3-1), (7.4-1)' : '7.3.3' },
    });
    snow = v * PSF;
    if (s.shape === 'gable' && s.slope >= 2.38 && s.slope <= 30.2) {
      if (s.depth / 2 > 20 * FT) notes.push('wideGable');
      loads.push({ kind: 'drift', value: site.snow * PSF, how: `1 × ${n(site.snow)} psf`, ref: { doc: 'asce7-22', clause: '7.6.1' } });
      snow = Math.max(snow, site.snow * PSF);
    }
  }

  let down = 0;
  let up = 0;
  notes.push('noEdge');
  if (s.subject === 'canopy') {
    if (s.slope > (s.shape === 'mono' ? 30 : 45)) notes.push('steepCanopy');
    const c = halves(s);
    uneven = c.uneven;
    const clause = `${s.shape === 'mono' || s.slope < 7.5 ? 'F 27.3-4' : 'F 27.3-5'}, F 27.3-7`;
    down = wind('windDown', GUST * c.down, clause, `${GUST} × ${n(c.down)}`, LEAST);
    up = wind('windUp', GUST * c.up, clause, `${GUST} × ${n(c.up)}`, LEAST);
  } else {
    if (s.shape === 'valley') notes.push('valley');
    const by = (row: readonly number[], ratio: number) =>
      interpolate(
        [
          [0.25, row[0]!],
          [0.5, row[1]!],
          [1, row[2]!],
        ],
        ratio,
      );
    const across = s.mid / s.depth;
    const along = -interpolate(
      [
        [0.5, 0.9],
        [1, 1.3],
      ],
      s.mid / Math.min(s.length, s.depth),
    );
    const steep = s.slope >= 10;
    const pull = Math.min(along, ...(steep ? [by(rowAt(ROOF_UP, s.slope), across), by(rowAt(LEE, s.slope), across)] : []));
    const press = steep ? by(rowAt(ROOF_DOWN, s.slope), across) : 0;
    down = press > 0.005 ? wind('windDown', GUST * press + INSIDE, 'F 27.3-1', `(${GUST} × ${n(press)} + ${INSIDE})`) : 0;
    up = wind('windUp', GUST * pull - INSIDE, 'F 27.3-1', `(${GUST} × ${n(pull)} − ${INSIDE})`);
  }

  if (site.snow != null && site.wind != null) {
    const g = `1.2 × ${psf(dead)}`;
    const live = ROOF_LIVE * PSF;
    const cases = [
      { value: 1.2 * dead + snow + 0.5 * down, how: `${g} + ${psf(snow)}${down ? ` + 0.5 × ${psf(down)}` : ''} psf` },
      { value: 1.2 * dead + 1.6 * live + 0.5 * down, how: `${g} + 1.6 × ${ROOF_LIVE}${down ? ` + 0.5 × ${psf(down)}` : ''} psf` },
      {
        value: 1.2 * dead + down + Math.max(0.5 * live, 0.3 * snow),
        how: `${g} + ${psf(down)} + ${psf(Math.max(0.5 * live, 0.3 * snow))} psf`,
      },
    ];
    designs.push({ kind: 'down', ...maxBy(cases, (c) => c.value), ref: { doc: 'asce7-22', clause: '2.3.1' } });
  }
  if (site.wind != null)
    designs.push({
      kind: 'up',
      value: Math.min(0, 0.9 * dead + up),
      how: `0.9 × ${psf(dead)} − ${psf(-up)} psf`,
      ref: { doc: 'asce7-22', clause: '2.3.1' },
    });
  return { loads, designs, uneven, notes };
}

export const us: Code = {
  id: 'us',
  docs: ['ibc2024', 'asce7-22', 'nds2018', 'aisc360', 'sdpws'],
  site: {
    snow: { unit: 'psf', symbol: 'pg', max: 500 },
    wind: { unit: 'mph', symbol: 'V', max: 250 },
    terrains: ['D', 'C', 'B'],
  },
  report,
};

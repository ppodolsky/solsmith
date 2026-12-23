import { maxBy, n, onPlan, rowAt, total } from '../math';
import type { Code, Design, FloorUse, Load, NoteCode, Site, Surface } from '../types';
import { gableEnd, leeward, windward } from '../zones';

/** EN 1990 and EN 1991, first generation, with the recommended values. */
type TerrainName = '0' | 'I' | 'II' | 'III' | 'IV';
/** Table 4.1: roughness length and least height, m. */
const TERRAIN: Record<TerrainName, readonly [z0: number, zmin: number]> = {
  '0': [0.003, 1],
  I: [0.01, 1],
  II: [0.05, 2],
  III: [0.3, 5],
  IV: [1, 10],
};

/** Peak velocity pressure (4.8), kPa. */
export function peakPressure(vb: number, terrain: string, height: number): number {
  const [z0, zmin] = TERRAIN[terrain as TerrainName] ?? TERRAIN['0'];
  const ln = Math.log(Math.max(height, zmin) / z0);
  const kr = 0.19 * (z0 / 0.05) ** 0.07;
  const vm = kr * ln * vb;
  return ((1 + 7 / ln) * 0.5 * 1.25 * vm * vm) / 1000;
}

// Roofs: F, G, H and what follows, c_pe,10; the last column is c_pe,1 of F, for fasteners.
const FLAT = { F: -1.8, G: -1.2, H: -0.7, F1: -2.5 }; // 7.2, sharp eaves
const MONO_LOW = [
  [5, -1.7, -1.2, -0.6, -2.5],
  [15, -0.9, -0.8, -0.3, -2],
  [30, -0.5, -0.5, -0.2, -1.5],
  [45, 0, 0, 0, 0],
]; // 7.3a, 0°
const MONO_HIGH = [
  [5, -2.3, -1.3, -0.8, -2.5],
  [15, -2.5, -1.3, -0.9, -2.8],
  [30, -1.1, -0.8, -0.8, -2.3],
  [45, -0.6, -0.5, -0.7, -1.3],
  [60, -0.5, -0.5, -0.5, -1],
]; // 7.3a, 180°
const DUO_LEE = [
  [5, -0.6, -0.6],
  [15, -0.4, -1],
  [30, -0.4, -0.5],
  [45, -0.2, -0.3],
]; // 7.4a: I, J
const DOWN = [
  [5, 0, 0, 0],
  [15, 0.2, 0.2, 0.2],
  [30, 0.7, 0.7, 0.4],
  [45, 0.7, 0.7, 0.6],
  [60, 0.7, 0.7, 0.7],
  [75, 0.8, 0.8, 0.8],
]; // 7.3a, 7.4a
const ALONG = [
  [5, -1.6, -1.3, -0.7, -2.2],
  [15, -1.3, -1.3, -0.6, -2],
  [30, -1.1, -1.4, -0.8, -1.5],
  [45, -1.1, -1.4, -0.9, -1.5],
  [60, -1.1, -1.2, -0.8, -1.5],
]; // 7.4b
const ALONG_MONO = [
  [5, -2.1, -1.8, -0.6, -2.6],
  [15, -2.4, -1.9, -0.8, -2.9],
  [30, -2.1, -1.5, -1, -2.9],
  [45, -1.5, -1.4, -1, -2.4],
  [60, -1.2, -1.2, -1, -2],
]; // 7.3b, the worse of F up and F low

// Open roofs: whole roof down, up when open below, up when blocked; then the worst zone of each. 7.6, 7.7
const CANOPY_MONO = [
  [0, 0.2, -0.5, -1.3, 1.8, -1.4, -2.2],
  [5, 0.4, -0.7, -1.4, 2.1, -1.8, -2.5],
  [10, 0.5, -0.9, -1.4, 2.4, -2.1, -2.7],
  [15, 0.7, -1.1, -1.4, 2.7, -2.5, -3],
  [20, 0.8, -1.3, -1.4, 2.9, -2.9, -3],
  [25, 1, -1.6, -1.4, 3.1, -3.2, -2.8],
  [30, 1.2, -1.8, -1.4, 3.2, -3.8, -2.7],
];
const CANOPY_DUO = [
  [-20, 0.7, -0.7, -1.3, 1.7, -1.6, -2.4],
  [-15, 0.5, -0.6, -1.4, 1.5, -1.6, -2.7],
  [-10, 0.4, -0.6, -1.4, 1.4, -1.5, -2.7],
  [-5, 0.3, -0.5, -1.3, 1.5, -1.6, -2.4],
  [5, 0.3, -0.6, -1.3, 1.8, -1.4, -2],
  [10, 0.4, -0.7, -1.3, 1.8, -1.5, -2],
  [15, 0.4, -0.8, -1.3, 1.9, -1.8, -2.2],
  [20, 0.6, -0.9, -1.3, 1.9, -2, -2.2],
  [25, 0.7, -1, -1.3, 1.9, -2, -2],
  [30, 0.9, -1, -1.3, 1.9, -2, -2],
];
const FENCE = [
  [3, 2.3, 1.4, 1.2, 1.2],
  [5, 2.9, 1.8, 1.4, 1.2],
  [10, 3.4, 2.1, 1.7, 1.2],
]; // 7.9, solid, no return corners

/** Open roofs and fences, also for codes that give no table of their own. */
export function canopyCoefficients(s: Pick<Surface, 'shape' | 'slope' | 'blocked'>): {
  down: number;
  up: number;
  edge: number;
  uneven: number;
} {
  const row = s.shape === 'mono' ? rowAt(CANOPY_MONO, s.slope) : rowAt(CANOPY_DUO, s.shape === 'gable' ? s.slope : -s.slope);
  const [down, open, blocked, , edgeOpen, edgeBlocked] = row as [number, number, number, number, number, number];
  return {
    down,
    up: s.blocked ? Math.min(open, blocked) : open,
    edge: s.blocked ? Math.min(edgeOpen, edgeBlocked) : edgeOpen,
    // the resultant on one slope stands a quarter of the depth from its edge (figure 7.16)
    uneven: s.shape === 'mono' ? 1.5 : 1,
  };
}
export function fenceCoefficients(length: number, height: number): { mean: number; end: number } {
  const [A, B, C, D] = rowAt(FENCE, length / height) as [number, number, number, number];
  let [sum, from] = [0, 0];
  for (const [to, c] of [
    [0.3, A],
    [2, B],
    [4, C],
    [Infinity, D],
  ] as const) {
    const end = Math.min(length, to * height);
    sum += c * Math.max(0, end - from);
    from = Math.max(from, end);
  }
  return { mean: sum / length, end: A };
}

const LIVE: Record<FloorUse, number> = { home: 2, office: 3, crowd: 5, balcony: 2.5, attic: 2 }; // 6.2: A, B, C3 and C5, balconies, A
const ROOF_LIVE = 0.4; // 6.10

const G = 1.35;
const Q = 1.5;
const PSI_SNOW = 0.7; // 0.5 below 1000 m outside the Nordic countries: the larger one is safe everywhere
const PSI_WIND = 0.6;

function report(s: Surface, site: Site): ReturnType<Code['report']> {
  const loads: Load[] = [];
  const designs: Design[] = [];
  const notes: NoteCode[] = [];
  let uneven = 1;
  const flat = s.subject === 'roof' || s.subject === 'canopy' || s.subject === 'floor';
  const dead = flat ? onPlan(s.weight, s.slope) : total(s.weight);
  loads.push({ kind: 'dead', value: dead, how: n(dead), ref: { doc: 'en1991-1-1', clause: '5.2' } });

  if (s.subject === 'floor') {
    const q = LIVE[s.use];
    loads.push({ kind: 'live', value: q, how: n(q), ref: { doc: 'en1991-1-1', clause: 'T 6.2' } });
    designs.push({
      kind: 'down',
      value: G * dead + Q * q,
      how: `${G} × ${n(dead)} + ${Q} × ${n(q)}`,
      ref: { doc: 'en1990', clause: '(6.10)' },
    });
    return { loads, designs, uneven, notes };
  }

  const qp = site.wind == null ? 0 : peakPressure(site.wind, site.terrain, s.top);
  const wind = (kind: 'windDown' | 'windUp' | 'edge', c: number, clause: string) => {
    if (site.wind == null || Math.abs(c) < 0.005) return 0;
    const value = qp * c;
    loads.push({ kind, value, how: `${n(qp)} × ${n(c)}`, ref: { doc: 'en1991-1-4', clause } });
    return value;
  };
  const alone = (kind: Design['kind'], value: number) =>
    value && designs.push({ kind, value: Q * value, how: `${Q} × ${n(value)}`, ref: { doc: 'en1990', clause: '(6.10)' } });

  if (s.subject === 'wall') {
    // outside and inside pressure together: 7.2.9 gives +0.2 and −0.3 when the openings are not known
    alone('down', wind('windDown', 0.8 + 0.3, '(4.8), T 7.1, 7.2.9'));
    alone('up', wind('windUp', -0.8 - 0.2, '(4.8), T 7.1, 7.2.9'));
    alone('edge', wind('edge', -1.4 - 0.2, '(4.8), T 7.1, 7.2.9'));
    return { loads, designs, uneven, notes };
  }
  if (s.subject === 'fence') {
    const c = fenceCoefficients(s.length, s.top);
    alone('down', wind('windDown', c.mean, '(4.8), T 7.9'));
    alone('edge', wind('edge', -c.end, '(4.8), T 7.9'));
    return { loads, designs, uneven, notes };
  }

  loads.push({ kind: 'live', value: ROOF_LIVE, how: n(ROOF_LIVE), ref: { doc: 'en1991-1-1', clause: 'T 6.10' } });
  let snow = 0;
  if (site.snow != null) {
    const mu = 0.8 * Math.min(1, Math.max(0, (60 - s.slope) / 30));
    snow = mu * site.snow;
    loads.push({
      kind: 'snow',
      value: snow,
      how: `${n(mu)} × 1 × 1 × ${n(site.snow)}`,
      ref: { doc: 'en1991-1-3', clause: '(5.1), T 5.2' },
    });
  }

  let down = 0;
  let up = 0;
  if (s.subject === 'canopy') {
    if (s.slope > (s.shape === 'valley' ? 20 : 30)) notes.push('steepCanopy');
    const c = canopyCoefficients(s);
    uneven = c.uneven;
    const clause = `(4.8), T ${s.shape === 'mono' ? '7.6' : '7.7'}`;
    down = wind('windDown', c.down, clause);
    up = wind('windUp', c.up, clause);
    alone('edge', wind('edge', c.edge, clause));
  } else {
    if (s.shape === 'valley') notes.push('valley');
    const run = s.shape === 'mono' ? s.depth : s.depth / 2;
    let [pull, press, tip, clause] = [0, 0, 0, ''];
    if (s.slope < 5) {
      const c = windward(FLAT, s.length, s.depth, s.top);
      [pull, press, tip, clause] = [Math.min(c, gableEnd(FLAT)), 0.2, FLAT.F1, 'T 7.2'];
    } else {
      const strip = (t: readonly (readonly number[])[]) => {
        const [F, G2, H, F1] = rowAt(t, s.slope) as [number, number, number, number];
        return { F, G: G2, H, F1 };
      };
      const across = s.shape === 'mono' ? [strip(MONO_LOW), strip(MONO_HIGH)] : [strip(MONO_LOW)];
      const along = strip(s.shape === 'mono' ? ALONG_MONO : ALONG);
      const [I, J] = rowAt(DUO_LEE, s.slope) as [number, number];
      const means = across.map((z) => windward(z, s.length, run, s.top));
      if (s.shape !== 'mono') means.push(leeward({ I, J }, s.length, run, s.top));
      const [f, g, h] = rowAt(DOWN, s.slope) as [number, number, number];
      pull = Math.min(gableEnd(along), ...means);
      press = windward({ F: f, G: g, H: h }, s.length, run, s.top);
      tip = Math.min(along.F1, ...across.map((z) => z.F1));
      clause = s.shape === 'mono' ? 'T 7.3a, T 7.3b' : 'T 7.4a, T 7.4b';
    }
    down = press > 0.005 ? wind('windDown', press + 0.3, `(4.8), ${clause}, 7.2.9`) : 0;
    up = wind('windUp', pull - 0.2, `(4.8), ${clause}, 7.2.9`);
    alone('edge', wind('edge', tip - 0.2, `(4.8), ${clause}, 7.2.9`));
  }

  if (site.snow != null && site.wind != null) {
    const g = `${G} × ${n(dead)}`;
    const cases = [
      {
        value: G * dead + Q * snow + Q * PSI_WIND * down,
        how: `${g} + ${Q} × ${n(snow)}${down ? ` + ${Q} × ${PSI_WIND} × ${n(down)}` : ''}`,
      },
      { value: G * dead + Q * down + Q * PSI_SNOW * snow, how: `${g} + ${Q} × ${n(down)} + ${Q} × ${PSI_SNOW} × ${n(snow)}` },
      { value: G * dead + Q * ROOF_LIVE, how: `${g} + ${Q} × ${ROOF_LIVE}` },
    ];
    designs.push({ kind: 'down', ...maxBy(cases, (c) => c.value), ref: { doc: 'en1990', clause: '(6.10), T A1.1' } });
  }
  if (site.wind != null)
    designs.push({
      kind: 'up',
      value: Math.min(0, 0.9 * dead + Q * up),
      how: `0.9 × ${n(dead)} − ${Q} × ${n(-up)}`,
      ref: { doc: 'en1990', clause: '(6.10), T A1.2(A)' },
    });
  return { loads, designs, uneven, notes };
}

export const eu: Code = {
  id: 'eu',
  docs: ['en1990', 'en1991-1-1', 'en1991-1-3', 'en1991-1-4', 'en1995', 'en338', 'en1993', 'en1997'],
  site: {
    snow: { unit: 'kPa', symbol: 'sk', max: 25 },
    wind: { unit: 'm/s', symbol: 'vb', max: 70 },
    terrains: ['0', 'I', 'II', 'III', 'IV'],
  },
  report,
};

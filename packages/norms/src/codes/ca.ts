import { interpolate, maxBy, n, onPlan, rowAt, total } from '../math';
import type { Code, Design, FloorUse, Load, NoteCode, Site, Surface } from '../types';
import { canopyCoefficients, fenceCoefficients } from './eu';

/** NBC 2020, division B, for buildings of normal importance (Is = Iw = 1). */
const doc = 'nbc2020' as const;

/** 4.1.7.3.(5): open or rough country; never below the value at 6 m. */
export const exposure = (terrain: string, height: number): number => {
  const h = Math.max(6, height);
  return terrain === 'rough' ? Math.max(0.7, 0.7 * (h / 12) ** 0.3) : Math.max(0.9, (h / 10) ** 0.2);
};

/** Surfaces 1 to 4 of table 4.1.7.6 by slope, wind across the ridge, and their end zones. */
const ACROSS = [
  [5, 0.75, -1.3, -0.7, -2],
  [20, 1, -1.3, -0.9, -2],
  [30, 1.05, 0.4, -0.8, -1],
  [45, 1.05, 0.4, -0.8, -1],
  [90, 1.05, 1.05, -0.7, -0.9],
];
const INSIDE = { push: 2 * 0.3, pull: 2 * 0.45 }; // Cgi 2 with the middle row of 4.1.7.7

const LIVE: Record<FloorUse, number> = { home: 1.9, office: 4.8, crowd: 4.8, balcony: 4.8, attic: 1.4 }; // 4.1.5.3
const ROOF_LIVE = 1;
const GUST = 2; // 4.1.7.3.(8)(a)

function report(s: Surface, site: Site): ReturnType<Code['report']> {
  const loads: Load[] = [];
  const designs: Design[] = [];
  const notes: NoteCode[] = [];
  let uneven = 1;
  const flat = s.subject === 'roof' || s.subject === 'canopy' || s.subject === 'floor';
  const dead = flat ? onPlan(s.weight, s.slope) : total(s.weight);
  loads.push({ kind: 'dead', value: dead, how: n(dead), ref: { doc, clause: '4.1.4.1' } });

  if (s.subject === 'floor') {
    const q = LIVE[s.use];
    loads.push({ kind: 'live', value: q, how: n(q), ref: { doc, clause: 'T 4.1.5.3' } });
    const cases = [
      { value: 1.25 * dead + 1.5 * q, how: `1.25 × ${n(dead)} + 1.5 × ${q}` },
      { value: 1.4 * dead, how: `1.4 × ${n(dead)}` },
    ];
    designs.push({ kind: 'down', ...maxBy(cases, (c) => c.value), ref: { doc, clause: '4.1.3.2' } });
    return { loads, designs, uneven, notes };
  }

  const ce = exposure(site.terrain, s.subject === 'fence' ? s.top / 2 : s.mid);
  const wind = (kind: 'windDown' | 'windUp' | 'edge', c: number, how: string, clause: string) => {
    if (site.wind == null || Math.abs(c) < 0.005) return 0;
    const value = site.wind * ce * c;
    loads.push({ kind, value, how: `1 × ${n(site.wind)} × ${n(ce)} × ${how}`, ref: { doc, clause: `4.1.7.3, ${clause}` } });
    return value;
  };
  const alone = (kind: Design['kind'], value: number) =>
    value && designs.push({ kind, value: 1.4 * value, how: `1.4 × ${n(value)}`, ref: { doc, clause: '4.1.3.2' } });

  if (s.subject === 'wall') {
    alone('down', wind('windDown', 1.15 + INSIDE.pull, `(1.15 + ${INSIDE.pull})`, 'T 4.1.7.6, T 4.1.7.7'));
    alone('up', wind('windUp', -0.9 - INSIDE.push, `(−0.9 − ${INSIDE.push})`, 'T 4.1.7.6, T 4.1.7.7'));
    return { loads, designs, uneven, notes: ['noEdge'] };
  }
  if (s.subject === 'fence') {
    const c = fenceCoefficients(s.length, s.top);
    alone('down', wind('windDown', GUST * c.mean, `${GUST} × ${n(c.mean)}`, 'EN 1991-1-4 T 7.9'));
    alone('edge', wind('edge', -GUST * c.end, `${GUST} × −${n(c.end)}`, 'EN 1991-1-4 T 7.9'));
    return { loads, designs, uneven, notes: ['borrowed'] };
  }

  loads.push({ kind: 'live', value: ROOF_LIVE, how: '1', ref: { doc, clause: 'T 4.1.5.3' } });
  let snow = 0;
  if (site.snow != null) {
    // a roof that drifts can bury is loaded like the ground
    const deep = 1 + site.snow / Math.min(4, 0.43 * site.snow + 2.2);
    const cb = s.mid < deep ? 1 : 0.8;
    const cs = Math.min(1, Math.max(0, (70 - s.slope) / 40));
    const on = (ca: number) => site.snow! * cb * cs * ca;
    const rain = (ca: number) => Math.min(site.rain ?? 0, on(ca));
    const show = (ca: number) => `1 × (${n(site.snow!)} × ${cb} × 1 × ${n(cs)} × ${n(ca)} + ${n(rain(ca))})`;
    snow = on(1) + rain(1);
    loads.push({ kind: 'snow', value: snow, how: show(1), ref: { doc, clause: '4.1.6.2' } });
    if (s.shape === 'gable' && s.slope > 15) {
      const ca = Math.min(1.25, 0.25 + s.slope / 20);
      const drift = on(ca) + rain(ca);
      loads.push({ kind: 'drift', value: drift, how: show(ca), ref: { doc, clause: '4.1.6.9' } });
      snow = Math.max(snow, drift);
    }
  }

  let down = 0;
  let up = 0;
  if (s.subject === 'canopy') {
    notes.push('borrowed');
    if (s.slope > (s.shape === 'valley' ? 20 : 30)) notes.push('steepCanopy');
    const c = canopyCoefficients(s);
    uneven = c.uneven;
    const clause = `EN 1991-1-4 T ${s.shape === 'mono' ? '7.6' : '7.7'}`;
    down = wind('windDown', GUST * c.down, `${GUST} × ${n(c.down)}`, clause);
    up = wind('windUp', GUST * c.up, `${GUST} × ${n(c.up)}`, clause);
    alone('edge', wind('edge', GUST * c.edge, `${GUST} × ${n(c.edge)}`, clause));
  } else {
    if (s.shape === 'valley') notes.push('valley');
    const [, c2, , end] = rowAt(ACROSS, s.slope) as [number, number, number, number];
    const press = Math.max(
      0,
      interpolate(
        [
          [20, 0],
          [30, 0.4],
          [90, 1.05],
        ],
        s.slope,
      ),
      c2,
    );
    down = press > 0.005 ? wind('windDown', press + INSIDE.pull, `(${n(press)} + ${INSIDE.pull})`, 'T 4.1.7.6, T 4.1.7.7') : 0;
    // wind along the ridge pulls with −1.3 at any slope, −2 in the end zone
    up = wind('windUp', -1.3 - INSIDE.push, `(−1.3 − ${INSIDE.push})`, 'T 4.1.7.6, T 4.1.7.7');
    alone('edge', wind('edge', Math.min(end, -2) - INSIDE.push, `(−2 − ${INSIDE.push})`, 'T 4.1.7.6, T 4.1.7.7'));
  }

  if (site.snow != null && site.wind != null) {
    const g = `1.25 × ${n(dead)}`;
    const cases = [
      { value: 1.25 * dead + 1.5 * snow + 0.4 * down, how: `${g} + 1.5 × ${n(snow)}${down ? ` + 0.4 × ${n(down)}` : ''}` },
      { value: 1.25 * dead + 1.4 * down + 0.5 * snow, how: `${g} + 1.4 × ${n(down)} + 0.5 × ${n(snow)}` },
      { value: 1.25 * dead + 1.5 * ROOF_LIVE + 0.4 * down, how: `${g} + 1.5 × 1${down ? ` + 0.4 × ${n(down)}` : ''}` },
    ];
    designs.push({ kind: 'down', ...maxBy(cases, (c) => c.value), ref: { doc, clause: '4.1.3.2' } });
  }
  if (site.wind != null)
    designs.push({
      kind: 'up',
      value: Math.min(0, 0.9 * dead + 1.4 * up),
      how: `0.9 × ${n(dead)} − 1.4 × ${n(-up)}`,
      ref: { doc, clause: '4.1.3.2' },
    });
  return { loads, designs, uneven, notes };
}

export const ca: Code = {
  id: 'ca',
  docs: ['nbc2020', 'o86', 's16'],
  site: {
    snow: { unit: 'kPa', symbol: 'Ss', max: 20 },
    rain: { unit: 'kPa', symbol: 'Sr', max: 2 },
    wind: { unit: 'kPa', symbol: 'q1/50', max: 2 },
    terrains: ['open', 'rough'],
  },
  report,
};

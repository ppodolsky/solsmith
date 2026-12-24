import { heavier, snowOnTerrace } from '../terrace';
import { EN1990, EN1991_1_1, EN1991_1_3, EN1991_1_4 } from '../library';
import { maxBy, n, onPlan, rowAt, total } from '../math';
import type { Code, Design, Load, NoteCode, Site, Surface } from '../types';
import { gableEnd, leeward, windward } from '../zones';

/** Loads by EN 1990 and EN 1991, first generation, with the recommended values. */
const W = EN1991_1_4;
type Terrain = keyof typeof W.terrain.value;

/** Peak velocity pressure (4.8), kPa. */
export function peakPressure(vb: number, terrain: string, height: number): number {
  const [z0, zmin] = terrain in W.terrain.value ? W.terrain.value[terrain as Terrain] : W.terrain.value['0'];
  const ln = Math.log(Math.max(height, zmin) / z0);
  const p = W.profile.value;
  const kr = p.kr * (z0 / W.terrain.value.II[0]) ** p.power;
  const vm = kr * ln * vb;
  return ((1 + p.gusts / ln) * 0.5 * p.air * vm * vm) / 1000;
}

/** Open roofs and fences, also for codes that give no table of their own. */
export function canopyCoefficients(s: Pick<Surface, 'shape' | 'slope' | 'blocked'>): {
  down: number;
  up: number;
  edge: number;
  uneven: number;
} {
  const row = s.shape === 'mono' ? rowAt(W.canopyMono.value, s.slope) : rowAt(W.canopyDuo.value, s.shape === 'gable' ? s.slope : -s.slope);
  const [down, open, blocked, , edgeOpen, edgeBlocked] = row as [number, number, number, number, number, number];
  return {
    down,
    up: s.blocked ? Math.min(open, blocked) : open,
    edge: s.blocked ? Math.min(edgeOpen, edgeBlocked) : edgeOpen,
    uneven: W.canopyUneven.value[s.shape === 'mono' ? 'mono' : 'duo'],
  };
}
export function fenceCoefficients(length: number, height: number): { mean: number; end: number } {
  const zones = rowAt(W.fence.value, length / height);
  let [sum, from] = [0, 0];
  W.fenceZones.value.forEach((to, i) => {
    const end = Math.min(length, to * height);
    sum += zones[i]! * Math.max(0, end - from);
    from = Math.max(from, end);
  });
  return { mean: sum / length, end: zones[0]! };
}

const ROOF_LIVE = EN1991_1_1.roof.value;
const G = EN1990.permanent.value;
const Q = EN1990.variable.value;
const HOLDS = EN1990.holds.value;
const SECOND = EN1990.second.value;
const INSIDE = W.inside.value;

function report(s: Surface, site: Site): ReturnType<Code['report']> {
  const loads: Load[] = [];
  const designs: Design[] = [];
  const notes: NoteCode[] = [];
  let uneven = 1;
  const flat = s.subject === 'roof' || s.subject === 'canopy' || s.subject === 'floor';
  const dead = flat ? onPlan(s.weight, s.slope) : total(s.weight);
  loads.push({ kind: 'dead', value: dead, how: n(dead), ref: { doc: 'en1991-1-1', clause: '5.2' } });

  if (s.subject === 'floor') {
    const q = EN1991_1_1.floors.value[s.use];
    loads.push({ kind: 'live', value: q, how: n(q), ref: { doc: 'en1991-1-1', clause: 'T 6.2' } });
    designs.push({
      kind: 'down',
      value: G * dead + Q * q,
      how: `${G} × ${n(dead)} + ${Q} × ${n(q)}`,
      ref: { doc: 'en1990', clause: '(6.10)' },
    });
    if (s.use === 'terrace' && site.snow != null) {
      const snow = snowOnTerrace('eu', site.snow, 0);
      loads.push({ kind: 'snow', ...snow });
      designs[0] = heavier(designs[0]!, { value: G * dead + Q * snow.value, how: `${G} × ${n(dead)} + ${Q} × ${n(snow.value)}` });
    }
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
    alone('down', wind('windDown', W.wall.value.push + INSIDE.pull, '(4.8), T 7.1, 7.2.9'));
    alone('up', wind('windUp', W.wall.value.pull - INSIDE.push, '(4.8), T 7.1, 7.2.9'));
    alone('edge', wind('edge', W.wall.value.edge - INSIDE.push, '(4.8), T 7.1, 7.2.9'));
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
    const shape = EN1991_1_3.shape.value;
    const mu = shape.mu * Math.min(1, Math.max(0, (shape.none - s.slope) / (shape.none - shape.all)));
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
  if (s.shape === 'valley') notes.push('valley');
  if (s.subject === 'canopy') {
    if (s.slope > (s.shape === 'valley' ? 20 : 30)) notes.push('steepCanopy');
    const c = canopyCoefficients(s);
    uneven = c.uneven;
    const clause = `(4.8), T ${s.shape === 'mono' ? '7.6' : '7.7'}`;
    down = wind('windDown', c.down, clause);
    up = wind('windUp', c.up, clause);
    alone('edge', wind('edge', c.edge, clause));
  } else {
    const run = s.shape === 'mono' ? s.depth : s.depth / 2;
    let [pull, press, tip, clause] = [0, 0, 0, ''];
    if (s.slope < 5) {
      const level = W.flat.value;
      const c = windward(level, s.length, s.depth, s.top);
      [pull, press, tip, clause] = [Math.min(c, gableEnd(level)), level.down, level.F1, 'T 7.2'];
    } else {
      const strip = (t: readonly (readonly number[])[]) => {
        const [F, G2, H, F1] = rowAt(t, s.slope) as [number, number, number, number];
        return { F, G: G2, H, F1 };
      };
      const across = s.shape === 'mono' ? [strip(W.monoLow.value), strip(W.monoHigh.value)] : [strip(W.monoLow.value)];
      const along = strip((s.shape === 'mono' ? W.alongMono : W.along).value);
      const [I, J] = rowAt(W.leeward.value, s.slope) as [number, number];
      const means = across.map((z) => windward(z, s.length, run, s.top));
      if (s.shape !== 'mono') means.push(leeward({ I, J }, s.length, run, s.top));
      const [f, g, h] = rowAt(W.roofDown.value, s.slope) as [number, number, number];
      pull = Math.min(gableEnd(along), ...means);
      press = windward({ F: f, G: g, H: h }, s.length, run, s.top);
      tip = Math.min(along.F1, ...across.map((z) => z.F1));
      clause = s.shape === 'mono' ? 'T 7.3a, T 7.3b' : 'T 7.4a, T 7.4b';
    }
    down = press > 0.005 ? wind('windDown', press + INSIDE.pull, `(4.8), ${clause}, 7.2.9`) : 0;
    up = wind('windUp', pull - INSIDE.push, `(4.8), ${clause}, 7.2.9`);
    alone('edge', wind('edge', tip - INSIDE.push, `(4.8), ${clause}, 7.2.9`));
  }

  if (site.snow != null && site.wind != null) {
    const g = `${G} × ${n(dead)}`;
    const cases = [
      {
        value: G * dead + Q * snow + Q * SECOND.wind * down,
        how: `${g} + ${Q} × ${n(snow)}${down ? ` + ${Q} × ${SECOND.wind} × ${n(down)}` : ''}`,
      },
      { value: G * dead + Q * down + Q * SECOND.snow * snow, how: `${g} + ${Q} × ${n(down)} + ${Q} × ${SECOND.snow} × ${n(snow)}` },
      { value: G * dead + Q * ROOF_LIVE, how: `${g} + ${Q} × ${ROOF_LIVE}` },
    ];
    designs.push({ kind: 'down', ...maxBy(cases, (c) => c.value), ref: { doc: 'en1990', clause: '(6.10), T A1.1' } });
  }
  if (site.wind != null)
    designs.push({
      kind: 'up',
      value: Math.min(0, HOLDS * dead + Q * up),
      how: `${HOLDS} × ${n(dead)} − ${Q} × ${n(-up)}`,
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

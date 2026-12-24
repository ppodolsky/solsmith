import { heavier, snowOnTerrace } from '../terrace';
import { NBC2020 } from '../library';
import { interpolate, maxBy, n, onPlan, rowAt, total } from '../math';
import type { Code, Design, Load, NoteCode, Site, Surface } from '../types';
import { canopyCoefficients, fenceCoefficients } from './eu';

/** NBC 2020, division B, for buildings of normal importance (Is = Iw = 1). */
const doc = 'nbc2020' as const;

const ROOF_LIVE = NBC2020.roof.value;
const GUST = NBC2020.gust.value;
const INSIDE = NBC2020.inside.value;
const ALONG = NBC2020.alongRidge.value;
const F = NBC2020.combine.value;

/** Ce in open or rough country. */
export const exposure = (terrain: string, height: number): number => {
  const { from, ...of } = NBC2020.exposure.value;
  const { over, power, factor, least } = terrain === 'rough' ? of.rough : of.open;
  return Math.max(least, factor * (Math.max(from, height) / over) ** power);
};

function report(s: Surface, site: Site): ReturnType<Code['report']> {
  const loads: Load[] = [];
  const designs: Design[] = [];
  const notes: NoteCode[] = [];
  let uneven = 1;
  const flat = s.subject === 'roof' || s.subject === 'canopy' || s.subject === 'floor';
  const dead = flat ? onPlan(s.weight, s.slope) : total(s.weight);
  loads.push({ kind: 'dead', value: dead, how: n(dead), ref: { doc, clause: '4.1.4.1' } });

  if (s.subject === 'floor') {
    const q = NBC2020.floors.value[s.use];
    loads.push({ kind: 'live', value: q, how: n(q), ref: { doc, clause: 'T 4.1.5.3' } });
    const cases = [
      { value: F.dead * dead + F.live * q, how: `${F.dead} × ${n(dead)} + ${F.live} × ${q}` },
      { value: F.deadAlone * dead, how: `${F.deadAlone} × ${n(dead)}` },
    ];
    designs.push({ kind: 'down', ...maxBy(cases, (c) => c.value), ref: { doc, clause: '4.1.3.2' } });
    if (s.use === 'terrace' && site.snow != null) {
      const snow = snowOnTerrace('ca', site.snow, site.rain ?? 0);
      loads.push({ kind: 'snow', ...snow });
      designs[0] = heavier(designs[0]!, {
        value: F.dead * dead + F.live * snow.value,
        how: `${F.dead} × ${n(dead)} + ${F.live} × ${n(snow.value)}`,
      });
    }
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
    value && designs.push({ kind, value: F.wind * value, how: `${F.wind} × ${n(value)}`, ref: { doc, clause: '4.1.3.2' } });

  if (s.subject === 'wall') {
    const { push, pull } = NBC2020.wall.value;
    alone('down', wind('windDown', push + INSIDE.pull, `(${push} + ${INSIDE.pull})`, 'T 4.1.7.6, T 4.1.7.7'));
    alone('up', wind('windUp', pull - INSIDE.push, `(${n(pull)} − ${INSIDE.push})`, 'T 4.1.7.6, T 4.1.7.7'));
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
    const [basic, slides, drifts] = [NBC2020.snowBasic.value, NBC2020.snowSlides.value, NBC2020.snowDrift.value];
    // a roof that drifts can bury is loaded like the ground
    const deep = 1 + site.snow / Math.min(basic.density.most, basic.density.grows * site.snow + basic.density.from);
    const cb = s.mid < deep ? basic.buried : basic.cb;
    const cs = Math.min(1, Math.max(0, (slides.none - s.slope) / (slides.none - slides.all)));
    const on = (ca: number) => site.snow! * cb * cs * ca;
    const rain = (ca: number) => Math.min(site.rain ?? 0, on(ca));
    const show = (ca: number) => `1 × (${n(site.snow!)} × ${cb} × 1 × ${n(cs)} × ${n(ca)} + ${n(rain(ca))})`;
    snow = on(1) + rain(1);
    loads.push({ kind: 'snow', value: snow, how: show(1), ref: { doc, clause: '4.1.6.2' } });
    if (s.shape === 'gable' && s.slope > drifts.from) {
      const ca = Math.min(drifts.most, drifts.base + s.slope / drifts.per);
      const drift = on(ca) + rain(ca);
      loads.push({ kind: 'drift', value: drift, how: show(ca), ref: { doc, clause: '4.1.6.9' } });
      snow = Math.max(snow, drift);
    }
  }

  let down = 0;
  let up = 0;
  if (s.shape === 'valley') notes.push('valley');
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
    const [, c2, , end] = rowAt(NBC2020.across.value, s.slope) as [number, number, number, number];
    const press = Math.max(0, interpolate(NBC2020.pressed.value, s.slope), c2);
    down = press > 0.005 ? wind('windDown', press + INSIDE.pull, `(${n(press)} + ${INSIDE.pull})`, 'T 4.1.7.6, T 4.1.7.7') : 0;
    up = wind('windUp', ALONG.all - INSIDE.push, `(${n(ALONG.all)} − ${INSIDE.push})`, 'T 4.1.7.6, T 4.1.7.7');
    alone('edge', wind('edge', Math.min(end, ALONG.end) - INSIDE.push, `(${n(ALONG.end)} − ${INSIDE.push})`, 'T 4.1.7.6, T 4.1.7.7'));
  }

  if (site.snow != null && site.wind != null) {
    const g = `${F.dead} × ${n(dead)}`;
    const less = (v: number) => (v ? ` + ${F.windSecond} × ${n(v)}` : '');
    const cases = [
      { value: F.dead * dead + F.live * snow + F.windSecond * down, how: `${g} + ${F.live} × ${n(snow)}${less(down)}` },
      { value: F.dead * dead + F.wind * down + F.snowSecond * snow, how: `${g} + ${F.wind} × ${n(down)} + ${F.snowSecond} × ${n(snow)}` },
      { value: F.dead * dead + F.live * ROOF_LIVE + F.windSecond * down, how: `${g} + ${F.live} × ${ROOF_LIVE}${less(down)}` },
    ];
    designs.push({ kind: 'down', ...maxBy(cases, (c) => c.value), ref: { doc, clause: '4.1.3.2' } });
  }
  if (site.wind != null)
    designs.push({
      kind: 'up',
      value: Math.min(0, F.holds * dead + F.wind * up),
      how: `${F.holds} × ${n(dead)} − ${F.wind} × ${n(-up)}`,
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

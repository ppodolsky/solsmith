import { RAD } from '@buildkit/physics';
import { heavier, snowOnTerrace } from '../terrace';
import { SP20 } from '../library';
import { interpolate, maxBy, n, onPlan, rowAt, total, unevenLine } from '../math';
import type { Code, Design, District, Load, NoteCode, Site, Surface } from '../types';
import { canopyCoefficients } from './eu';
import { gableEnd, leeward, windward } from '../zones';

/** Loads by SP 20.13330.2016. */
const doc = 'sp20' as const;

/** ν by table 11.6: ρ down, χ across. */
export const correlation = (rho: number, chi: number): number => {
  const { rows, chi: columns } = SP20.correlation.value;
  const row = rowAt(rows, rho);
  return interpolate(
    columns.map((c, i) => [c, row[i]!] as const),
    chi,
  );
};

const mu = (slope: number) => {
  const { none, all } = SP20.snowMelts.value;
  return Math.min(1, Math.max(0, (none - slope) / (none - all)));
};

const WEIGHT = SP20.weightFactor.value;
const HOLDS = SP20.weightHolds.value;
const SNOW = SP20.snowFactor.value;
const WIND = SP20.windFactor.value;
const SECOND = SP20.second.value;
const INSIDE = SP20.inside.value;
const ROOF_LIVE = SP20.roofLive.value;
const LIVE = SP20.floorFactor.value;
type Terrain = keyof typeof SP20.windByHeight.value;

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
  const heavy = (WEIGHT.steel * steel + WEIGHT.wood * wood + WEIGHT.other * other) / (flat ? cos : 1);
  loads.push({
    kind: 'dead',
    value: dead,
    how: flat && s.slope > 1 ? `(${parts}) / cos ${n(s.slope, 1)}°` : parts,
    ref: { doc, clause: 'T 7.1' },
  });

  if (s.subject === 'floor') {
    const q = SP20.floors.value[s.use];
    loads.push({ kind: 'live', value: q, how: n(q), ref: { doc, clause: '8.2.1, T 8.3' } });
    const f = q < 2 ? LIVE.light : LIVE.heavy;
    designs.push({ kind: 'down', value: heavy + f * q, how: `${n(heavy)} + ${f} × ${n(q)}`, ref: { doc, clause: '(6.1), 8.2.7' } });
    if (s.use === 'terrace' && site.snow != null) {
      const snow = snowOnTerrace('ru', site.snow, 0);
      loads.push({ kind: 'snow', ...snow });
      designs[0] = heavier(designs[0]!, { value: heavy + SNOW * snow.value, how: `${n(heavy)} + ${SNOW} × ${n(snow.value)}` });
    }
    return { loads, designs, uneven, notes };
  }

  const terrain = (site.terrain in SP20.windByHeight.value ? site.terrain : 'A') as Terrain;
  const k = interpolate(SP20.windByHeight.value[terrain], s.top);
  const zeta = interpolate(SP20.gusts.value[terrain], s.top);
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
    alone('down', wind('windDown', SP20.wall.value.push + INSIDE, s.length, s.top, 'T В.2, (11.2), (11.5)'));
    alone('up', wind('windUp', SP20.wall.value.pull - INSIDE, 0.4 * s.length, s.top, 'T В.2, (11.2), (11.5)'));
    alone('edge', wind('edge', SP20.wallEdge.value, 1, 1, 'T В.12, (11.10)'));
    return { loads, designs, uneven, notes };
  }
  if (s.subject === 'fence') {
    // mean over the length, wind towards one end: zones A 0.3h, B to 2h, C to 4h, then D
    let mean = 0;
    let from = 0;
    for (const [to, c] of SP20.fence.value) {
      const end = Math.min(s.length, to * s.top);
      mean += (c * Math.max(0, end - from)) / s.length;
      from = Math.max(from, end);
    }
    alone('down', wind('windDown', mean, s.length, s.top, 'T В.1, (11.2), (11.5)'));
    alone('edge', wind('edge', -SP20.fence.value[0][1], 1, 1, 'T В.1, (11.10)'));
    return { loads, designs, uneven, notes };
  }

  // roofs and canopies
  loads.push({ kind: 'live', value: ROOF_LIVE, how: n(ROOF_LIVE), ref: { doc, clause: SP20.roofLive.clause } });
  let snow = 0;
  if (site.snow != null) {
    const m = mu(s.slope);
    snow = m * site.snow;
    loads.push({ kind: 'snow', value: snow, how: `1 × 1 × ${n(m)} × ${n(site.snow)}`, ref: { doc, clause: '(10.1), T Б.1' } });
    const drifts = SP20.drift.value;
    if (s.shape === 'gable' && s.slope >= drifts.from && s.slope <= drifts.to) {
      const drift = drifts.mu * snow;
      loads.push({ kind: 'drift', value: drift, how: `${drifts.mu} × ${n(snow)}`, ref: { doc, clause: 'Б.1' } });
      snow = drift;
    }
  }

  let down = 0;
  let up = 0;
  if (s.shape === 'valley') notes.push('valley');
  if (s.subject === 'canopy') {
    const open = SP20.openRoofs.value;
    if (s.slope > 30) notes.push('steepCanopy');
    if (s.blocked) notes.push('blocked');
    let [press, pull, tip] = [0, 0, 0];
    if (s.shape === 'mono') {
      const [d1, d2] = rowAt(open.down, s.slope) as [number, number];
      const [u1, u2] = rowAt(open.up, s.slope) as [number, number];
      [press, pull, tip] = [(d1 + d2) / 2, -(u1 + u2) / 2, -u1];
      uneven = Math.max(unevenLine(d1, d2), unevenLine(u1, u2));
    } else {
      const q = rowAt(open[s.shape], s.slope) as [number, number, number, number];
      const slopes = [(q[0] + q[1]) / 2, (q[2] + q[3]) / 2];
      // along the ridge the roof is level to the wind: note 4 of the table, schemes III and IV at 10°
      const [d, u] = [open.down[0]!, open.up[0]!];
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
    if (s.shape === 'mono' && s.slope >= 5) notes.push('monoRoof');
    const run = s.shape === 'mono' ? s.depth : s.depth / 2;
    const [F, G, H, I, J] = rowAt(SP20.roofAcrossUp.value, s.slope) as [number, number, number, number, number];
    const [f, g, h] = rowAt(SP20.roofAcrossDown.value, s.slope) as [number, number, number];
    const [a, b, c] = rowAt(SP20.roofAlong.value, s.slope) as [number, number, number];
    const pull = Math.min(
      windward({ F, G, H }, s.length, run, s.top),
      leeward({ I, J }, s.length, run, s.top),
      gableEnd({ F: a, G: b, H: c }),
    );
    const press = windward({ F: f, G: g, H: h }, s.length, run, s.top);
    down = press > 0.005 ? wind('windDown', press + INSIDE, s.length, s.depth, 'T В.3а, (11.2), (11.5)') : 0;
    up = wind('windUp', pull - INSIDE, s.length, s.depth, 'T В.3а, T В.3б, (11.2), (11.5)');
    // corner of a flat roof; no peak values are given for slopes
    alone('edge', wind('edge', SP20.roofCorner.value, 1, 1, 'T В.12, (11.10)'));
  }

  if (site.snow != null && site.wind != null) {
    const g = n(heavy);
    const cases = [
      {
        value: heavy + SNOW * snow + SECOND * WIND * down,
        how: `${g} + ${SNOW} × ${n(snow)}${down ? ` + ${SECOND} × ${WIND} × ${n(down)}` : ''}`,
      },
      { value: heavy + WIND * down + SECOND * SNOW * snow, how: `${g} + ${WIND} × ${n(down)} + ${SECOND} × ${SNOW} × ${n(snow)}` },
      { value: heavy + LIVE.light * ROOF_LIVE, how: `${g} + ${LIVE.light} × ${ROOF_LIVE}` },
    ];
    designs.push({ kind: 'down', ...maxBy(cases, (c) => c.value), ref: { doc, clause: '(6.1), 6.4, T 7.1, 10.12' } });
  }
  if (site.wind != null)
    designs.push({
      kind: 'up',
      value: Math.min(0, HOLDS * dead + WIND * up),
      how: `${HOLDS} × ${n(dead)} − ${WIND} × ${n(-up)}`,
      ref: { doc, clause: '7.3, 11.4' },
    });
  return { loads, designs, uneven, notes };
}

const districts = (of: readonly (readonly [string, number])[]): District[] => of.map(([name, value]) => ({ name, value }));

export const ru: Code = {
  id: 'ru',
  docs: ['sp20', 'sp64', 'sp16', 'sp22', 'sp24', 'sp131', 'fz384'],
  site: {
    snow: { unit: 'kPa', symbol: 'Sg', max: 12, districts: districts(SP20.snowDistricts.value) },
    wind: { unit: 'kPa', symbol: 'w0', max: 2, districts: districts(SP20.windDistricts.value) },
    terrains: ['A', 'B', 'C'],
  },
  report,
};

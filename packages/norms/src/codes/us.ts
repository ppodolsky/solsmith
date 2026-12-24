import { FT, MPH, PSF } from '@buildkit/geometry/units';
import { heavier, snowOnTerrace } from '../terrace';
import { ASCE7, IBC2024 } from '../library';
import { interpolate, maxBy, n, onPlan, rowAt, total } from '../math';
import type { Code, Design, Load, NoteCode, Site, Surface } from '../types';

/**
 * Loads by IBC 2024 with ASCE 7-22: snow and wind from the hazard maps are at strength level, so both
 * enter the combinations with a factor of 1.
 */
type Exposure = keyof typeof ASCE7.byHeight.value;
const KD = ASCE7.direction.value;
const GUST = ASCE7.gust.value;
const INSIDE = ASCE7.inside.value;
const LEAST = ASCE7.least.value;
const ROOF_LIVE = IBC2024.roof.value;
const F = ASCE7.combine.value;

/** Velocity pressure (26.10-1) of wind of so many m/s, kPa. */
export const velocityPressure = (speed: number, exposure: string, height: number): number =>
  ASCE7.pressure.value *
  PSF *
  interpolate(ASCE7.byHeight.value[exposure in ASCE7.byHeight.value ? (exposure as Exposure) : 'D'], height / FT) *
  (speed / MPH) ** 2;

/** As the tables and formulas of ASCE 7 are written, so that they can be checked against them. */
const psf = (v: number) => n(v / PSF, 1);

function halves(s: Surface): { down: number; up: number; uneven: number } {
  const tables = (s.shape === 'mono' || s.slope < 7.5 ? [ASCE7.monoOpen, ASCE7.monoBlocked] : [ASCE7.duoOpen, ASCE7.duoBlocked]).slice(
    0,
    s.blocked ? 2 : 1,
  );
  let [down, up, uneven] = [0, 0, 1];
  const share = ([w, l]: readonly [number, number]) =>
    w * l < 0 ? 1.5 : Math.max(1, (3 * Math.max(Math.abs(w), Math.abs(l)) + Math.min(Math.abs(w), Math.abs(l))) / (2 * Math.abs(w + l)));
  for (const { value: table } of tables) {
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
      if (s.shape === 'mono' && Math.abs(means[0]) > 0.3) uneven = Math.max(uneven, share(pair));
    }
  }
  const along = ASCE7.openAlong.value[s.blocked ? 'blocked' : 'clear'];
  return { down: Math.max(down, along.down), up: Math.min(up, along.up), uneven };
}

function report(s: Surface, site: Site): ReturnType<Code['report']> {
  const loads: Load[] = [];
  const designs: Design[] = [];
  const notes: NoteCode[] = ['strength'];
  let uneven = 1;
  const flat = s.subject === 'roof' || s.subject === 'canopy' || s.subject === 'floor';
  const dead = flat ? onPlan(s.weight, s.slope) : total(s.weight);
  loads.push({ kind: 'dead', value: dead, how: `${psf(dead)} psf`, ref: { doc: 'ibc2024', clause: '1606' } });

  if (s.subject === 'floor') {
    const people = IBC2024.floors.value[s.use];
    const q = people * PSF;
    loads.push({ kind: 'live', value: q, how: `${people} psf`, ref: { doc: 'ibc2024', clause: 'T 1607.1' } });
    const cases = [
      { value: F.dead * dead + F.live * q, how: `${F.dead} × ${psf(dead)} + ${F.live} × ${people} psf` },
      { value: F.deadAlone * dead, how: `${F.deadAlone} × ${psf(dead)} psf` },
    ];
    designs.push({ kind: 'down', ...maxBy(cases, (c) => c.value), ref: { doc: 'asce7-22', clause: '2.3.1' } });
    if (s.use === 'terrace' && site.snow != null) {
      const snow = snowOnTerrace('us', site.snow, 0);
      loads.push({ kind: 'snow', ...snow });
      designs[0] = heavier(designs[0]!, { value: F.dead * dead + snow.value, how: `${F.dead} × ${psf(dead)} + 1 × ${snow.how}` });
    }
    return { loads, designs, uneven, notes: [] };
  }

  const height = s.subject === 'roof' || s.subject === 'canopy' ? s.mid : s.top;
  const q = site.wind == null ? 0 : velocityPressure(site.wind, site.terrain, height);
  /** `c` holds the gust factor; walls and open roofs never get less than 16 psf. */
  const wind = (kind: 'windDown' | 'windUp' | 'edge', c: number, clause: string, how: string, least = 0) => {
    if (site.wind == null || Math.abs(c) < 0.005) return 0;
    const p = q * KD * c;
    const value = Math.abs(p) < least * PSF ? Math.sign(c) * least * PSF : p;
    loads.push({
      kind,
      value,
      how: value === p ? `${psf(q)} × ${KD} × ${how} psf` : `min ${least} psf`,
      ref: { doc: 'asce7-22', clause: `T 26.10-1, ${clause}` },
    });
    return value;
  };
  const alone = (kind: Design['kind'], value: number) =>
    value && designs.push({ kind, value, how: `1.0 × ${psf(value)} psf`, ref: { doc: 'asce7-22', clause: '2.3.1' } });

  if (s.subject === 'wall') {
    const { push, pull } = ASCE7.wall.value;
    alone('down', wind('windDown', GUST * push + INSIDE, 'F 27.3-1', `(${GUST} × ${push} + ${INSIDE})`, LEAST));
    alone('up', wind('windUp', GUST * pull - INSIDE, 'F 27.3-1', `(−${GUST} × ${-pull} − ${INSIDE})`, LEAST));
    return { loads, designs, uneven, notes: [...notes, 'noEdge'] };
  }
  if (s.subject === 'fence') {
    const ratio = s.length / s.top;
    const c = interpolate(ASCE7.fence.value, ratio);
    alone('down', wind('windDown', GUST * c, 'F 29.3-1', `${GUST} × ${n(c)}`, LEAST));
    if (ratio >= 2) {
      const end = ASCE7.fenceEnd.value.ground * interpolate(ASCE7.fenceEnd.value.rows, ratio);
      alone('edge', wind('edge', -GUST * end, 'F 29.3-1', `${GUST} × −${n(end)}`));
    }
    return { loads, designs, uneven, notes };
  }

  loads.push({ kind: 'live', value: ROOF_LIVE * PSF, how: `${ROOF_LIVE} psf`, ref: { doc: 'ibc2024', clause: 'T 1607.1' } });
  let snow = 0;
  if (site.snow != null) {
    const [f, slides, low, drifts] = [ASCE7.snow.value, ASCE7.snowSlides.value, ASCE7.snowLeast.value, ASCE7.snowDrift.value];
    const ground = site.snow / PSF;
    const cs = Math.min(1, Math.max(0, (slides.none - s.slope) / (slides.none - slides.all)));
    const ps = f.flat * f.exposure * f.cold * cs * ground;
    const least = s.slope < low.slope ? Math.min(low.most, ground) : 0;
    const v = Math.max(ps, least);
    loads.push({
      kind: 'snow',
      value: v * PSF,
      how: v === ps ? `${f.flat} × ${f.exposure} × ${f.cold} × ${n(cs)} × ${n(ground)} psf` : `min(${low.most}, ${n(ground)}) psf`,
      ref: { doc: 'asce7-22', clause: v === ps ? '(7.3-1), (7.4-1)' : '7.3.3' },
    });
    snow = v * PSF;
    if (s.shape === 'gable' && s.slope >= drifts.from && s.slope <= drifts.to) {
      if (s.depth / 2 > drifts.wide * FT) notes.push('wideGable');
      loads.push({ kind: 'drift', value: site.snow, how: `1 × ${n(ground)} psf`, ref: { doc: 'asce7-22', clause: '7.6.1' } });
      snow = Math.max(snow, site.snow);
    }
  }

  let down = 0;
  let up = 0;
  notes.push('noEdge');
  if (s.shape === 'valley') notes.push('valley');
  if (s.subject === 'canopy') {
    if (s.slope > (s.shape === 'mono' ? 30 : 45)) notes.push('steepCanopy');
    const c = halves(s);
    uneven = c.uneven;
    const clause = `${s.shape === 'mono' || s.slope < 7.5 ? 'F 27.3-4' : 'F 27.3-5'}, F 27.3-7`;
    down = wind('windDown', GUST * c.down, clause, `${GUST} × ${n(c.down)}`, LEAST);
    up = wind('windUp', GUST * c.up, clause, `${GUST} × ${n(c.up)}`, LEAST);
  } else {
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
    const along = -interpolate(ASCE7.roofAlong.value, s.mid / Math.min(s.length, s.depth));
    const steep = s.slope >= 10;
    const pull = Math.min(
      along,
      ...(steep ? [by(rowAt(ASCE7.roofUp.value, s.slope), across), by(rowAt(ASCE7.roofLee.value, s.slope), across)] : []),
    );
    const press = steep ? by(rowAt(ASCE7.roofDown.value, s.slope), across) : 0;
    down = press > 0.005 ? wind('windDown', GUST * press + INSIDE, 'F 27.3-1', `(${GUST} × ${n(press)} + ${INSIDE})`) : 0;
    up = wind('windUp', GUST * pull - INSIDE, 'F 27.3-1', `(${GUST} × ${n(pull)} − ${INSIDE})`);
  }

  if (site.snow != null && site.wind != null) {
    const g = `${F.dead} × ${psf(dead)}`;
    const live = ROOF_LIVE * PSF;
    const less = (v: number) => (v ? ` + ${F.second} × ${psf(v)}` : '');
    const second = Math.max(F.second * live, F.snowSecond * snow);
    const cases = [
      { value: F.dead * dead + snow + F.second * down, how: `${g} + ${psf(snow)}${less(down)} psf` },
      { value: F.dead * dead + F.live * live + F.second * down, how: `${g} + ${F.live} × ${ROOF_LIVE}${less(down)} psf` },
      {
        value: F.dead * dead + down + second,
        how: `${g} + ${psf(down)} + ${psf(second)} psf`,
      },
    ];
    designs.push({ kind: 'down', ...maxBy(cases, (c) => c.value), ref: { doc: 'asce7-22', clause: '2.3.1' } });
  }
  if (site.wind != null)
    designs.push({
      kind: 'up',
      value: Math.min(0, F.holds * dead + up),
      how: `${F.holds} × ${psf(dead)} − ${psf(-up)} psf`,
      ref: { doc: 'asce7-22', clause: '2.3.1' },
    });
  return { loads, designs, uneven, notes };
}

export const us: Code = {
  id: 'us',
  docs: ['ibc2024', 'asce7-22', 'nds2018', 'aisc360', 'sdpws'],
  site: {
    snow: { unit: 'kPa', symbol: 'pg', max: 24 },
    wind: { unit: 'm/s', symbol: 'V', max: 112 },
    terrains: ['D', 'C', 'B'],
  },
  report,
};

import { add, dot, scale, unit, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { sunWant, type CodeId, type SunWant, type Weather } from '@buildkit/norms';
import { daylight, middleDay, sunAt, sunOn, type SunAt } from '@buildkit/physics';
import { areaVector } from '../model/geometry';
import type { FramingModel, Item, Panel } from '../model/model';
import type { Unit } from './envelope';
import { DAYS } from './months';
import { unitHeat } from './units';

/** Direct sun through a window, with what stands in its way: eaves, walls, neighbours that are in the model. */
export interface Sunlight {
  readonly unit: string;
  /** ° from north through east the window looks to. */
  readonly looks: number;
  /** kWh through it, month by month. */
  readonly gains: readonly number[];
  /** Hours on the day the code asks about, or on 21 March; and the longest piece without a break. */
  readonly hours: number;
  readonly longest: number;
  /** From, to: hours of that day, by the sun. */
  readonly spells: readonly (readonly [number, number])[];
}

const DEG = Math.PI / 180;
const SPRING = 80;
const MINUTES = 5;
/** Breaks this short do not count, h (GOST R 57795, 5.6). */
const BLINK = 10 / 60;

/** Towards the sun in the drawing, whose far side is `north` degrees off north. */
export function wayTo(s: SunAt, north: number): Vec3 {
  const a = (s.azimuth + north) * DEG;
  const up = s.altitude * DEG;
  return vec(Math.sin(a) * Math.cos(up), Math.cos(a) * Math.cos(up), Math.sin(up));
}

interface Shade {
  stops: (from: Vec3, way: Vec3) => boolean;
}
/** Of a flat ring with holes: does a ray meet it? */
function panelShade(p: Panel): Shade | null {
  const n = unit(areaVector(p.points));
  if (!n) return null;
  const at = p.points[0]!;
  const d = dot(n, at);
  // drop the axis it looks along most
  const [a, b] = (
    Math.abs(n.x) > Math.abs(n.y) && Math.abs(n.x) > Math.abs(n.z) ? ['y', 'z'] : Math.abs(n.y) > Math.abs(n.z) ? ['x', 'z'] : ['x', 'y']
  ) as ['x' | 'y' | 'z', 'x' | 'y' | 'z'];
  const has = (ring: readonly Vec3[], q: Vec3): boolean => {
    let odd = false;
    for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
      const [s, t] = [ring[i]!, ring[k]!];
      if (s[b] > q[b] !== t[b] > q[b] && q[a] < ((t[a] - s[a]) * (q[b] - s[b])) / (t[b] - s[b]) + s[a]) odd = !odd;
    }
    return odd;
  };
  return {
    stops(from, way) {
      const across = dot(n, way);
      if (Math.abs(across) < 1e-6) return false;
      const t = (d - dot(n, from)) / across;
      if (t < 1) return false;
      const q = add(from, scale(way, t));
      return has(p.points, q) && !p.holes.some((h) => has(h, q));
    },
  };
}
function boxShade(lo: Vec3, size: Vec3): Shade {
  return {
    stops(from, way) {
      let [near, far] = [1, Infinity];
      for (const k of ['x', 'y', 'z'] as const) {
        if (Math.abs(way[k]) < 1e-9) {
          if (from[k] < lo[k] || from[k] > lo[k] + size[k]) return false;
          continue;
        }
        const [p, q] = [(lo[k] - from[k]) / way[k], (lo[k] + size[k] - from[k]) / way[k]];
        near = Math.max(near, Math.min(p, q));
        far = Math.min(far, Math.max(p, q));
      }
      return near < far;
    },
  };
}
const shadesOf = (items: readonly Item[]): Shade[] =>
  items.flatMap((i): Shade[] => {
    if (i.kind === 'box') return [boxShade(i.origin, i.size)];
    if (i.kind !== 'panel' || i.role === 'window' || i.role === 'door' || i.role === 'slab' || i.role === 'cushion') return [];
    const s = panelShade(i);
    return s ? [s] : [];
  });

/** Sun in the windows of a house; `north` as in `HeatPlan`. */
export function sunlight(
  model: Pick<FramingModel, 'items'>,
  units: readonly Unit[],
  code: CodeId,
  w: Weather,
  north: number,
): { readonly windows: readonly Sunlight[]; readonly want: SunWant | null; readonly day: number } {
  const shades = shadesOf(model.items);
  const want = sunWant(code, w.lat);
  const day = want?.days[0] ?? SPRING;
  const windows = units
    .filter((u) => u.kind === 'window')
    .map((u): Sunlight => {
      const panel = model.items.find((i): i is Panel => i.id === u.id && i.kind === 'panel')!;
      const out = unit(areaVector(panel.points))!;
      const mid = scale(panel.points.reduce((s, p) => add(s, p), vec(0, 0, 0)), 1 / panel.points.length); // prettier-ignore
      const from = add(mid, scale(out, u.material.thickness + 5));
      const looks = (u.looks - north + 720) % 360;
      const shines = (d: number, hour: number, low: number): number => {
        const s = sunAt(w.lat, d, hour);
        if (s.altitude <= low) return 0;
        const way = wayTo(s, north);
        const straight = dot(way, out);
        return straight > 0.02 && !shades.some((x) => x.stops(from, way)) ? straight : 0;
      };
      // of the light that would come straight in over a day, how much does
      const gains = w.sun.map((flat, m) => {
        const d = middleDay(m);
        let [open, whole] = [0, 0];
        for (let h = 0.25; h < 24; h += 0.5) {
          const s = sunAt(w.lat, d, h);
          if (s.altitude <= 0) continue;
          const straight = Math.max(0, dot(wayTo(s, north), out));
          whole += straight;
          if (straight) open += shines(d, h, 0) ? straight : 0;
        }
        return sunOn(w.lat, m, flat, DAYS[m]!, 90, looks, whole ? open / whole : 1) * unitHeat(u).g * u.area;
      });
      const spells = spellsOf(day, want, w.lat, (h) => shines(day, h, want?.low ?? 0) > 0);
      return {
        unit: u.id,
        looks,
        gains,
        spells,
        hours: spells.reduce((s, [a, b]) => s + b - a, 0),
        longest: Math.max(0, ...spells.map(([a, b]) => b - a)),
      };
    });
  return { windows, want, day };
}

function spellsOf(day: number, want: SunWant | null, lat: number, shines: (hour: number) => boolean): [number, number][] {
  const [rise, set] = daylight(lat, day) ?? [0, 24];
  const [from, to] = [rise + (want?.dawn ?? 0), set - (want?.dawn ?? 0)];
  const step = MINUTES / 60;
  const out: [number, number][] = [];
  for (let h = from + step / 2; h < to; h += step) {
    if (!shines(h)) continue;
    const last = out.at(-1);
    if (last && h - step / 2 - last[1] <= BLINK) last[1] = h + step / 2;
    else out.push([h - step / 2, h + step / 2]);
  }
  return out;
}

/** kWh/m² that level ground and upright walls get, nothing in the way: `side` looks east or west. */
export const SKY_FACES = ['flat', 'south', 'side', 'north'] as const;
export type SkyFace = (typeof SKY_FACES)[number];
export interface Sky {
  /** ° the sun stands over the horizon at noon on the longest and on the shortest day. */
  readonly noon: { readonly summer: number; readonly winter: number };
  readonly months: readonly Readonly<Record<SkyFace, number>>[];
}
const [LONGEST, SHORTEST] = [172, 355];
/** What the sun gives at the latitude of a place, under its own clouds. */
export function skyOf(w: Pick<Weather, 'lat' | 'sun'>): Sky {
  const wall = (m: number, looks: number) => sunOn(w.lat, m, w.sun[m]!, DAYS[m]!, 90, looks);
  return {
    noon: { summer: sunAt(w.lat, LONGEST, 12).altitude, winter: sunAt(w.lat, SHORTEST, 12).altitude },
    months: w.sun.map((flat, m) => ({ flat, south: wall(m, 180), side: wall(m, 90), north: wall(m, 0) })),
  };
}

/** Whether one window at least has the sun the code asks for. */
export function hasSun(w: Sunlight, want: SunWant): boolean {
  if (w.longest >= want.hours - 1e-6) return true;
  return !!want.broken && w.hours >= want.hours + want.broken.more - 1e-6 && w.longest >= want.broken.piece - 1e-6;
}

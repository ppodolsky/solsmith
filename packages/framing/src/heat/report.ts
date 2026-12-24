import {
  heatWants,
  insideIn,
  insidePressure,
  isTooWarmForFilm,
  PRACTICE,
  skinMargin,
  skinsOf,
  usualInside,
  weatherAt,
  yearOf,
  type CodeId,
  type HeatWant,
  frostDepth,
  type Ref,
  type SunWant,
  type Weather,
} from '@buildkit/norms';
import {
  dampness,
  airHeat,
  dewPoint,
  glassInside,
  GROUND_HEAT,
  heating,
  resistance,
  resistanceOf,
  saturation,
  slabSwing,
  slabU,
  SOILS,
  temperatures,
  type Climate,
  type Damp,
} from '@buildkit/physics';
import { usualCode } from '../materials/presets';
import { stuffOf, type Material, type StickMaterial } from '../materials/materials';
import { DEFAULT_HEAT, type FramingModel, type Group, type HeatPlan } from '../model/model';
import type { LoopSpec } from '../generate/loop';
import { coatsThickness } from '../generate/coats';
import type { HouseSpec } from '../generate/walls';
import { drivesOf } from '../air/system';
import { airingOf, type Airing } from './airing';
import { envelopeOf, housesOf, type Envelope, type Face, type HouseGroup, type Unit } from './envelope';
import { groundHeat, groundOfSoil, type GroundHeat, type PumpHouse } from './ground';
import { lambdaOf, pieOf, type Pie } from './layers';
import { DAYS, HEATED } from './months';
import { hasSun, skyOf, sunlight, type Sky, type Sunlight } from './sunlight';
import { seamOf, unitHeat } from './units';

/** How a house keeps its heat: worked out from what is in the model, by the code of the place. */
export type DampState = 'dry' | 'dries' | 'wet';

export interface WarmFace {
  readonly face: Face;
  readonly pie: Pie;
  /** m²·K/W with the air at both sides, and with the ground under a slab. */
  readonly r: number;
  readonly u: number;
  /** Of its layers alone. */
  readonly bare: number;
  readonly want: HeatWant | null;
  readonly holds: boolean;
  /** Share of the resistance that sticks take away. */
  readonly bridged: number;
  /** Null under a slab: the ground is no outside air. */
  readonly damp: { readonly state: DampState; readonly most: Damp | null } | null;
  /** K the inner skin is warmer than it has to be; under 0 it sweats. */
  readonly skin: { readonly spare: number; readonly ref: Ref } | null;
  /** In the coldest month, from the inner skin outwards: mm, °C, and °C at which its vapour would turn to water. */
  readonly curve: readonly { readonly at: number; readonly t: number; readonly dew: number }[];
  /** A film as tight as polyethylene on the room side, where summers are damp. */
  readonly wrongFilm: boolean;
  /** W on the coldest day. */
  readonly loss: number;
}
export interface WarmUnit {
  readonly unit: Unit;
  /** Of this one, by its size; the code goes by what is declared for the usual size. */
  readonly u: number;
  /** °C of the middle of the glass on the coldest day, and whether the air of the rooms mists it over. */
  readonly glass: { readonly u: number; readonly inside: number; readonly mists: boolean } | null;
  /** kWh over the months with heating. */
  readonly winter: { readonly sun: number; readonly lost: number };
  readonly want: HeatWant | null;
  readonly holds: boolean;
  readonly loss: number;
  readonly sun: Sunlight | null;
}
export interface HeatMonth {
  /** kWh: lost, given by the sun and by who lives there, and what the heating has to give. */
  readonly lost: number;
  readonly sun: number;
  readonly own: number;
  readonly heating: number;
}
export interface HeatReport {
  readonly house: string;
  readonly name: string;
  readonly code: CodeId;
  readonly weather: Weather;
  readonly plan: HeatPlan;
  readonly inside: number;
  readonly envelope: Envelope;
  readonly faces: readonly WarmFace[];
  readonly units: readonly WarmUnit[];
  readonly air: Airing;
  readonly sun: { readonly want: SunWant | null; readonly ok: boolean | null; readonly day: number; readonly sky: Sky };
  /** W on the coldest day: all of it, through surfaces, windows and doors, and with air. */
  readonly peak: number;
  readonly peaks: { readonly surfaces: number; readonly units: number; readonly air: number };
  /** How deep the ground freezes, m. */
  readonly frost: number | null;
  readonly months: readonly HeatMonth[];
  /** kWh a year, and for every m² of floor. */
  readonly year: number;
  readonly perMetre: number;
  /** What the ground gives, when there are pipes in it. */
  readonly ground: GroundHeat | null;
  /** kWh of electricity a year: for the air, and with the heat pump when there is one. */
  readonly electricity: { readonly air: number; readonly pump: number | null };
  readonly verdict: 'ok' | 'bad' | 'open';
}
/** Why there is nothing to say. */
export type NoHeat = 'noHouse' | 'noPlace';

type Find = (id: string) => Material | undefined;
type World = Pick<FramingModel, 'items' | 'groups' | 'preset' | 'site' | 'heat'>;

export const heatPlanOf = (model: Pick<FramingModel, 'heat'>): HeatPlan => model.heat ?? DEFAULT_HEAT;
export const codeOf = (model: Pick<FramingModel, 'site' | 'preset'>): CodeId => model.site?.code ?? usualCode(model.preset);
export const weatherOf = (model: Pick<FramingModel, 'site' | 'preset'>): Weather | null => weatherAt(codeOf(model), model.site?.place);
export const loopOf = (model: Pick<FramingModel, 'groups'>): (Group & { readonly made: NonNullable<Group['made']> }) | null =>
  model.groups.find((g): g is Group & { made: NonNullable<Group['made']> } => g.made?.by === 'loop') ?? null;

export function heatOf(model: World, find: Find, house?: string): HeatReport | NoHeat {
  const houses = housesOf(model);
  const group = house === undefined ? houses[0] : houses.find((h) => h.id === house);
  if (!group) return 'noHouse';
  const w = weatherOf(model);
  if (!w) return 'noPlace';
  return reportOf(model, group, w, find);
}

function reportOf(model: World, group: HouseGroup, w: Weather, find: Find): HeatReport {
  const code = codeOf(model);
  const plan = heatPlanOf(model);
  const inside = plan.inside ?? usualInside(code, w);
  const envelope = envelopeOf(model, group, find);
  const { spec } = envelope;
  const year = yearOf(w);
  const heatsFloor = !!spec.base?.pipe;
  const wants = heatWants(code, w, { wall: spec.wall ?? 'frame', inside, hasRecovery: plan.air === 'recuperator', heatsFloor });

  const climate = w.monthly.map((t, m): Climate => {
    const pressure = Math.min(w.vapour[m]!, saturation(t));
    const room = insideIn(code, inside, t);
    return { outside: { t, pressure }, inside: { t: room, pressure: insidePressure(code, room, { t, pressure }, plan.humidity ?? null) } }; // prettier-ignore
  });
  const coldest = w.monthly.indexOf(Math.min(...w.monthly));

  const faces = envelope.faces.map((face): WarmFace => {
    const pie = pieOf(face, code, find);
    const skins = skinsOf(code, face.kind, pie.isVented);
    const { layers } = pie;
    const own = resistance(layers, skins);
    const want = wants[face.kind];
    if (face.kind === 'slab') {
      const bare = own.total - skins.inside - skins.outside;
      const u = slabU(slabOf(envelope, bare, code, find), GROUND_HEAT.lambda.value);
      const warmer = heatsFloor ? PRACTICE.warmFloor.value : 0;
      return {
        face,
        pie,
        r: want?.ground === false ? bare : 1 / u,
        u,
        bare,
        want,
        holds: !want || (want.ground ? 1 / u : bare) >= want.r * CLOSE,
        bridged: own.bridged,
        damp: null,
        skin: null,
        curve: [],
        wrongFilm: false,
        loss: u * face.area * PRACTICE.groundPeak.value * (inside + warmer - year.mean),
      };
    }
    const u = 1 / own.total;
    const flat = layers.map(({ thickness, lambda, sd }) => ({ thickness, lambda, sd }));
    const most = dampness(flat, skins, climate);
    const month = climate[coldest]!;
    return {
      face,
      pie,
      r: own.total,
      u,
      bare: own.total - skins.inside - skins.outside,
      want,
      holds: !want || own.total >= want.r * CLOSE,
      bridged: own.bridged,
      damp: { state: stateOf(most), most },
      skin: skinMargin(code, face.kind, own.total, {
        inside: month.inside.t,
        design: w.design,
        month: month.outside.t,
        pressure: month.inside.pressure,
      }),
      curve: curveOf(flat, skins, month),
      wrongFilm: isTooWarmForFilm(code, w) && hasTightFilm(pie, find),
      loss: u * face.area * (inside - w.design),
    };
  });

  const light = sunlight(model, envelope.units, code, w, plan.north);
  const units = envelope.units.map((unit): WarmUnit => {
    const { u, glassU } = unitHeat(unit);
    const want = wants[unit.kind];
    const sun = light.windows.find((x) => x.unit === unit.id) ?? null;
    const through = u * unit.area + PRACTICE.seam.value * seamOf(unit);
    const cold = w.monthly.flatMap((t, m) => (t < HEATED ? [{ lost: (through * (inside - t) * DAYS[m]! * 24) / 1000, sun: sun?.gains[m] ?? 0 }] : [])); // prettier-ignore
    const pane = glassU === undefined ? null : glassInside(glassU, inside, w.design);
    return {
      unit,
      u,
      glass:
        pane === null
          ? null
          : { u: glassU!, inside: pane, mists: pane < dewPoint((plan.humidity ?? PRACTICE.steam.value) * saturation(inside)) },
      want,
      holds: !want || 1 / unit.material.u >= want.r * CLOSE,
      loss: through * (inside - w.design),
      winter: { sun: cold.reduce((s, x) => s + x.sun, 0), lost: cold.reduce((s, x) => s + x.lost, 0) },
      sun,
    };
  });

  // as warm air rises in a duct from the middle of the rooms to over the roof
  const rise = (spec.height / 2 + ROOF) / 1000;
  const air = airingOf(code, w, plan, {
    floor: envelope.floor,
    volume: envelope.volume,
    inside,
    rise,
    drive: drivesOf(model, group.id, find)[0],
  });
  const surfaces = faces.reduce((s, f) => s + f.loss, 0);
  const openings = units.reduce((s, x) => s + x.loss, 0) + envelope.open * HOLE * (inside - w.design);
  const peak = surfaces + openings + air.peak;

  // the air is as warm as the month; the ground as the year, and at the edge it follows the air a month later
  const onGround = faces.find((f) => f.face.kind === 'slab');
  const slab = onGround ? onGround.u * onGround.face.area : 0;
  const swing = onGround ? slabSwing(slabOf(envelope, onGround.bare, code, find)) / slab : 0;
  const under = (m: number) => year.mean - swing * year.swing * Math.cos((2 * Math.PI * (m - coldest - 1)) / 12);
  const open = faces.filter((f) => f.face.kind !== 'slab').reduce((s, f) => s + f.u * f.face.area, 0)
    + units.reduce((s, x) => s + x.u * x.unit.area + PRACTICE.seam.value * seamOf(x.unit), 0) + envelope.open * HOLE + air.perKelvin; // prettier-ignore
  const loss = open + slab;
  const floorDrop = heatsFloor ? PRACTICE.warmFloor.value : 0;
  const own = PRACTICE.gains.value * envelope.floor * 24;
  const asked = w.monthly.map((t, m) => {
    const sun = units.reduce((s, x) => s + (x.sun?.gains[m] ?? 0), 0);
    // heating in the floor works as hard as it is cold
    const drop = floorDrop * Math.min(1, Math.max(0, (inside - t) / (inside - year.mean + year.swing)));
    return {
      outside: (open * t + airHeat(air.always, air.back) * air.warmed[m]! + slab * (under(m) - drop)) / loss,
      days: DAYS[m]!,
      sun,
      own: (own * DAYS[m]!) / 1000,
    };
  });
  const capacity = PRACTICE.holds.value[holdsOf(spec)] * envelope.floor;
  const heat = heating({ loss, capacity, inside }, asked.map((m) => ({ outside: m.outside, days: m.days, gains: m.sun + m.own }))); // prettier-ignore
  const months = asked.map((m, i): HeatMonth => ({
    lost: Math.max(0, (loss * (inside - m.outside) * m.days * 24) / 1000),
    sun: m.sun,
    own: m.own,
    heating: heat[i]!,
  }));
  const total = heat.reduce((s, q) => s + q, 0);
  const report: Omit<HeatReport, 'verdict' | 'ground' | 'electricity'> = {
    house: group.id,
    name: group.name,
    code,
    weather: w,
    plan,
    inside,
    envelope,
    faces,
    units,
    air,
    sun: {
      want: light.want,
      ok: light.want ? light.windows.some((x) => hasSun(x, light.want!)) : null,
      day: light.day,
      sky: skyOf(w),
    },
    peak,
    peaks: { surfaces, units: openings, air: air.peak },
    frost: frostOf(model),
    months,
    year: total,
    perMetre: total / envelope.floor,
  };
  const loop = loopOf(model);
  const pipe = loop && find(String(loop.made.with.pipe));
  const ground =
    loop && pipe?.kind === 'stick'
      ? groundHeat(loop.made.with as unknown as LoopSpec, pipe, groundOfSoil(model.site?.soil), pumpHouse(report), plan)
      : null;
  const fine =
    faces.every((f) => f.holds && f.damp?.state !== 'wet' && (f.skin?.spare ?? 0) >= 0 && !f.wrongFilm) &&
    units.every((x) => x.holds) &&
    (ground?.ok ?? true);
  const kWh = (all: readonly number[]) => all.reduce((s, e) => s + e, 0);
  const electricity = { air: kWh(air.electricity), pump: ground && kWh(ground.last.electricity) };
  return { ...report, ground, electricity, verdict: envelope.missing.length ? 'open' : fine ? 'ok' : 'bad' };
}

/** What rounding of boards to shop sizes may take away. */
const CLOSE = 0.995;
/** W/(m²·K) of a hole with nothing in it, as if a single pane were there. */
const HOLE = 5.7;
/** mm from the top of the walls to that of a duct. */
const ROOF = 2500;
const NOTHING = 0.001; // kg/m²

const stateOf = (d: Damp | null): DampState =>
  !d || d.most < NOTHING ? 'dry' : d.left > NOTHING || d.most > PRACTICE.wetMost.value ? 'wet' : 'dries';

const holdsOf = (s: HouseSpec): 'light' | 'medium' | 'heavy' =>
  s.wall === 'masonry' ? 'heavy' : s.wall === 'timber' || s.base ? 'medium' : 'light';

/** What a heat pump has to know of a house. */
export const pumpHouse = (r: Pick<HeatReport, 'peak' | 'months' | 'inside' | 'weather' | 'frost'>): PumpHouse => ({
  peak: r.peak,
  rooms: r.months.map((m) => m.heating),
  inside: r.inside,
  design: r.weather.design,
  frost: r.frost,
  monthly: r.weather.monthly,
  ...yearOf(r.weather),
});

const hasTightFilm = (pie: Pie, find: Find): boolean => {
  const main = pie.layers.findIndex((l) => l.role === 'insulation');
  return pie.layers.some((l, i) => l.material !== null && (main === -1 || i < main) && stuffOf(find(l.material)!) === 'vapourBarrier');
};

function slabOf(e: Envelope, r: number, code: CodeId, find: Find): Parameters<typeof slabU>[0] {
  const { base } = e.spec;
  const plain = { area: (e.spec.length * e.spec.width) / 1e6, edge: e.edge, wall: wallThickness(e, find) / 1000, r };
  const board = base?.skirt ? find(base.skirt) : undefined;
  if (!base || board?.kind !== 'slab') return plain;
  return {
    ...plain,
    skirt: { r: resistanceOf({ thickness: board.thickness, lambda: lambdaOf(board, code) }), run: base.skirtWidth / 1000, thickness: board.thickness / 1000, way: 'flat' }, // prettier-ignore
  };
}
const wallThickness = (e: Envelope, find: Find): number => {
  const wall = e.faces.find((f) => f.kind === 'wall');
  return wall ? wall.slices.reduce((s, l) => s + l.thickness, 0) : 200 + coatsThickness(e.spec.outside ?? [], find);
};

const STEP = 0.2; // m²·K/W between points of the curve
function curveOf(
  layers: readonly { thickness: number; lambda: number; sd: number }[],
  skins: { inside: number; outside: number },
  c: Climate,
): WarmFace['curve'] {
  const ts = temperatures(layers, skins, c.inside.t, c.outside.t);
  const whole = layers.reduce((s, l) => s + l.sd, 0) || 1;
  let [at, sd] = [0, 0];
  const point = (t: number) => ({ at, t, dew: dewPoint(c.inside.pressure + ((c.outside.pressure - c.inside.pressure) * sd) / whole) });
  const out = [point(ts[0]!)];
  layers.forEach((l, i) => {
    const n = Math.max(1, Math.ceil(resistanceOf(l) / STEP));
    for (let k = 1; k <= n; k++) {
      at += l.thickness / n;
      sd += l.sd / n;
      out.push(point(ts[i]! + ((ts[i + 1]! - ts[i]!) * k) / n));
    }
  });
  return out;
}

/** How deep the ground freezes, m; in the soil where that is deepest until somebody says which it is. */
export function frostOf({ site }: Pick<FramingModel, 'site'>): number | null {
  if (!site) return null;
  if (site.frost != null) return site.frost;
  const all = SOILS.flatMap((soil) => frostDepth(site.code, site.place, soil)?.depth ?? []);
  const own = site.soil && site.soil !== 'gravel' ? frostDepth(site.code, site.place, site.soil)?.depth : undefined;
  return own ?? (all.length ? Math.max(...all) : null);
}
export type LoopPipe = Pick<StickMaterial, 'width' | 'profile'>;

import { ScriptError, type Json, type Query } from '@buildkit/script';
import { fitLoop, groundOfSoil, heatOf, heatPlanOf, loopOf, plainLayers, pumpHouse, SKY_FACES, type HeatReport } from '../heat';
import { RECUPERATORS } from '@buildkit/norms';
import { usualLoop } from '../generate/pies';
import { LOOP_KINDS } from '../generate/loop';
import { readHeat } from '../file/file';
import { AIR_WAYS, type FramingModel } from '../model/model';
import { checked, finder, oneOf, optionsOf } from './read';
import { change, type Project, type Verbs } from './state';

/** What is said and asked about warmth. */

const PLAN = [
  'inside',
  'humidity',
  'people',
  'bedrooms',
  'baths',
  'toilets',
  'air',
  'recuperator',
  'back',
  'power',
  'leak',
  'north',
  'flow',
] as const;

export const WARMTH = {
  warmth: {
    says: 'who lives in the house and how it is aired and heated: `inside` °C, `humidity` 0–1, `recuperator` its kind (membrane and wheel give moisture back too), `back` the share of heat it gives back and `power` Wh of electricity for a m³ of air when its data sheet says them, `leak` changes of air an hour at 50 Pa, `north` ° clockwise from the far side, `flow` °C of the heating water on the coldest day. null for `inside`, `humidity`, `back` or `power`: as is usual',
    takes: `{ inside?, humidity?, people?, bedrooms?, baths?, toilets?, air?: ${AIR_WAYS.map((a) => `"${a}"`).join(' | ')}, recuperator?: ${RECUPERATORS.map((k) => `"${k}"`).join(' | ')}, back?, power?, leak?, north?, flow? }`,
    example: 'warmth({ people: 4, air: "recuperator", recuperator: "counter", north: 30 })',
    run: (p, [given]) => {
      const o = optionsOf(given, PLAN);
      if (o.air !== undefined) oneOf(o.air, AIR_WAYS, 'air');
      if (o.recuperator !== undefined) oneOf(o.recuperator, RECUPERATORS, 'recuperator');
      // what one data sheet says is not true of another machine
      const sheet = o.recuperator === undefined ? {} : { back: null, power: null };
      const next = Object.fromEntries(Object.entries({ ...heatPlanOf(p.model), ...sheet, ...o }).filter(([, v]) => v !== null));
      return change(p, { heat: checked(() => readHeat(next)) });
    },
  },
} as const satisfies Verbs;

type Ask = Query<Project>;
const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

const said = (r: HeatReport) => ({
  house: r.name,
  state: r.verdict,
  place: r.weather.place,
  inside: r.inside,
  outside: r.weather.design,
  peak: {
    kW: round(r.peak / 1000),
    surfaces: Math.round(r.peaks.surfaces),
    openings: Math.round(r.peaks.units),
    air: Math.round(r.peaks.air),
  },
  year: { kWh: Math.round(r.year), perMetre: Math.round(r.perMetre), months: r.months.map((m) => Math.round(m.heating)) },
  surfaces: r.faces.map((f) => ({
    id: f.face.id,
    kind: f.face.kind,
    area: round(f.face.area, 1),
    u: round(f.u, 3),
    r: round(f.r),
    needs: f.want && round(f.want.r),
    holds: f.holds,
    damp: f.damp?.state ?? null,
    layers: plainLayers(f.pie.layers).map((l) => ({ material: l.material ?? 'air', thickness: round(l.thickness, 1) })),
  })),
  openings: r.units.map((x) => ({
    id: x.unit.id,
    kind: x.unit.kind,
    wall: x.unit.side,
    u: round(x.u),
    declared: x.unit.material.u,
    glassInside: x.glass && round(x.glass.inside, 1),
    winter: { sun: Math.round(x.winter.sun), lost: Math.round(x.winter.lost) },
    holds: x.holds,
    sunHours: x.sun && round(x.sun.hours, 1),
  })),
  air: {
    perHour: Math.round(r.air.always),
    atMost: Math.round(r.air.boost),
    changes: round(r.air.changes),
    ducts: r.air.outlets.map((o) => ({ room: o.room, way: o.way, count: o.count, flow: Math.round(o.flow), duct: o.duct })),
    trunk: r.air.trunk,
    preheat: Math.round(r.air.preheat),
    fans: Math.round(r.air.fans),
    humidity: round(r.air.humidity),
    winter: r.air.winter && {
      givesBack: Math.round(r.air.winter.gives),
      electricity: Math.round(r.air.winter.fans + r.air.winter.heater),
      efficiency: round(r.air.winter.net),
    },
    electricity: Math.round(r.air.electricity.reduce((s, e) => s + e, 0)),
  },
  sun: {
    needs: r.sun.want?.hours ?? null,
    holds: r.sun.ok,
    latitude: r.weather.lat,
    perMetre: Object.fromEntries(SKY_FACES.map((k) => [k, r.sun.sky.months.map((m) => Math.round(m[k]))])),
  },
  ground: r.ground && {
    holds: r.ground.ok,
    metres: Math.round(r.ground.metres),
    kW: round(r.ground.power / 1000),
    coldest: round(r.ground.coldest, 1),
    factor: { first: round(r.ground.first.whole), last: round(r.ground.last.whole) },
    electricity: Math.round(r.ground.last.electricity.reduce((s, e) => s + e, 0)),
  },
  missing: r.envelope.missing,
});

export function reportFor(model: FramingModel, name: Json | undefined): HeatReport {
  const group = name === undefined ? undefined : model.groups.find((g) => g.id === name || g.name === name);
  const r = heatOf(model, finder(model), name === undefined ? undefined : (group?.id ?? ''));
  if (r === 'noPlace') throw new ScriptError('say where it stands first: site({ code, place })');
  if (r === 'noHouse') throw new ScriptError('there is no such house: house({ warm: true }) adds one');
  return r;
}

export const WARMTH_QUERIES = {
  heat: {
    says: 'how a house keeps its heat: kW on the coldest day, kWh a year, each surface with its layers, what it needs and whether it is dry, windows with hours of sun, air and ducts, and the heat pump on the ground loop. `area` in m², `r` in m²·K/W, `u` in W/(m²·K), `thickness` and ducts in mm, air in m³/h, parts of the peak in W. `state` is "ok", "bad", or "open" when something is missing',
    takes: 'house?',
    example: 'heat("House").surfaces.filter((s) => !s.holds)',
    answer: ({ model }, [name]) => JSON.parse(JSON.stringify(said(reportFor(model, name)))) as Json,
  },
  loops: {
    says: 'what a ground loop for the house could be, of holes and as a field: { kind, metres, holes, deep, length, width, factor, holds }, sizes in mm; the one that is there comes with heat()',
    takes: '',
    example: 'loops()',
    answer: ({ model }) => {
      const r = reportFor(model, undefined);
      const find = finder(model);
      const pipe = find((loopOf(model)?.made.with.pipe as string | undefined) ?? usualLoop(model).pipe);
      if (pipe?.kind !== 'stick') return [];
      return LOOP_KINDS.map((kind) => {
        const g = fitLoop(kind, pipe, groundOfSoil(model.site?.soil), pumpHouse(r), r.plan);
        const { holes, deep, length, width } = g.loop;
        return {
          kind,
          metres: Math.round(g.metres),
          ...(kind === 'holes' ? { holes, deep } : { length, width }),
          factor: round(g.last.whole),
          holds: g.ok,
        };
      });
    },
  },
} satisfies Record<string, Ask>;

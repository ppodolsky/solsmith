import { ScriptError, type Json, type Query } from '@buildkit/script';
import { fitLoop, groundOfSoil, heatOf, heatPlanOf, loopOf, plainLayers, pumpHouse, type HeatReport } from '../heat';
import { usualLoop } from '../generate/pies';
import { LOOP_KINDS } from '../generate/loop';
import { readHeat } from '../file/file';
import { AIR_WAYS, type FramingModel } from '../model/model';
import { checked, finder, oneOf, optionsOf } from './read';
import { change, type Project, type Verbs } from './state';

/** What is said and asked about warmth. */

const PLAN = ['inside', 'humidity', 'people', 'bedrooms', 'baths', 'toilets', 'air', 'back', 'moist', 'leak', 'north', 'flow'] as const;

export const WARMTH = {
  warmth: {
    says: 'who lives in the house and how it is aired and heated: `inside` °C, `humidity` 0–1, `back` the share of heat a recuperator gives back, `moist` whether it passes moisture on, `leak` changes of air an hour at 50 Pa, `north` ° clockwise from the far side, `flow` °C of the heating water on the coldest day. null for `inside` or `humidity`: as the code has it',
    takes: `{ inside?, humidity?, people?, bedrooms?, baths?, toilets?, air?: ${AIR_WAYS.map((a) => `"${a}"`).join(' | ')}, back?, moist?, leak?, north?, flow? }`,
    example: 'warmth({ people: 4, air: "recuperator", back: 0.85, north: 30 })',
    run: (p, [given]) => {
      const o = optionsOf(given, PLAN);
      if (o.air !== undefined) oneOf(o.air, AIR_WAYS, 'air');
      const next = Object.fromEntries(Object.entries({ ...heatPlanOf(p.model), ...o }).filter(([, v]) => v !== null));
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
    u: x.u,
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
  },
  sun: { needs: r.sun.want?.hours ?? null, holds: r.sun.ok },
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

function reportFor(model: FramingModel, name: Json | undefined): HeatReport {
  const group = name === undefined ? undefined : model.groups.find((g) => g.id === name || g.name === name);
  const r = heatOf(model, finder(model), name === undefined ? undefined : (group?.id ?? ''));
  if (r === 'noPlace') throw new ScriptError('say where it stands first: site({ code, place })');
  if (r === 'noHouse') throw new ScriptError('there is no such house: house({ warm: true }) adds one');
  return r;
}

export const WARMTH_QUERIES = {
  heat: {
    says: 'how a house keeps its heat: kW on the coldest day, kWh a year, each surface with its layers, what it needs and whether it is dry, windows with hours of sun, air and ducts, and the heat pump on the ground loop. `state` is "ok", "bad", or "open" when something is missing',
    takes: 'house?',
    example: 'heat("House").surfaces.filter((s) => !s.holds)',
    answer: ({ model }, [name]) => JSON.parse(JSON.stringify(said(reportFor(model, name)))) as Json,
  },
  loops: {
    says: 'what a ground loop for the house could be, of holes and as a field: { kind, metres, holes, deep, length, width, factor, holds }; the one that is there comes with heat()',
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

import { DoneWith, ScriptError, type Json, type Query } from '@buildkit/script';
import {
  airedBases,
  airReportOf,
  ductGroupOf,
  flowsOn,
  openingsAt,
  usualDucts,
  WINDOWS,
  type AirReport,
  type Flows,
  type Situation,
} from '../air';
import type { Base } from '../generate/bases';
import { DUCT_ROUTES, type DuctSpec } from '../generate/ducts';
import { spaceOf, type Space } from '../generate/space';
import { codeOf } from '../heat/report';
import type { FramingModel, Group } from '../model/model';
import { CHOICES, chosen, TAKES } from './choices';
import { ductSpecOf } from './duct-choice';
import { airedAs, underFloor } from './laying';
import { buildDucts, withChanges, type MadeGroup } from './made';
import { checked, finder, numberOf, oneOf, optionsOf, textOf } from './read';
import type { Project, Verbs } from './state';

/** Ducts, vents and the air in them, as scripts say and ask it. */

function airedBase(model: FramingModel, name: Json | undefined): Base {
  const bases = airedBases(model);
  const found = name === undefined ? bases[0] : bases.find((b) => b.key === name || b.name === name);
  if (found) return found;
  throw new ScriptError(`what can be aired: ${bases.map((b) => `"${b.name}"`).join(', ') || 'a house or a container, and there is none'}`);
}
const DUCTS = 'Ducts';
const idOn = (key: string) => `ducts-${key}`;
const specOf = (g: Group | undefined): DuctSpec | null => (g?.made ? ductSpecOf(g.made.with) : null);

export const DUCTING = {
  ducts: {
    says: 'lays ducts and vents in a house, in place of those that are there: `natural` ones that go up over the roof with inlets in the walls, `fans` that pull air out while inlets let it in, or a `recuperator` with ducts both ways. What is left out is proposed: rooms by what warmth() says of the house, along both sides of it, since no partitions are drawn; Ø by how fast air may go. In a container it is grilles, low on one side and high on the other. `on`: id or name of a house or a container. x, y of outlets and `along` from the front left corner of the house, mm; `flow` in m³/h',
    takes: `{ on?, ${TAKES.ducts}, name? }`,
    example: 'ducts({ on: "House", kind: "recuperator" })',
    run: (p, [given]) => {
      const { on, name, ...said } = optionsOf(given, [...CHOICES.ducts.names, 'on', 'name']);
      const base = airedBase(p.model, on);
      const model = airedAs(p.model, base.key, said.kind);
      const route = said.route === undefined ? undefined : oneOf(said.route, DUCT_ROUTES, 'route');
      const start = checked(() => usualDucts(model, base, finder(model), { ...(route && { route }) }));
      const old = specOf(ductGroupOf(model, base.key));
      const usual = { ...start, vents: [...start.vents, ...(old ? underFloor(old) : [])] };
      const id = idOn(base.key);
      const built = buildDucts(model, base, chosen(model, 'ducts', { ...usual }, said), { id, name: textOf(name, 'name', DUCTS) });
      return new DoneWith<Project>({ ...p, model: built.model }, { id, notes: built.notes.map((n) => ({ ...n })) });
    },
  },
  crawlVents: {
    says: 'puts the grilles in the walls under a floor that airflow() misses there, on both long sides; `count` of them',
    takes: 'house?',
    example: 'crawlVents("House")',
    run: (p, [name]) => {
      const { model } = p;
      const base = airedBase(model, name);
      const crawl = airReportOf(model, finder(model), base.key)?.closed.find((c) => c.kind === 'crawl');
      if (!crawl?.add.length) return new DoneWith(p, { id: null, count: 0 });
      const old = specOf(ductGroupOf(model, base.key));
      const start: DuctSpec = old ?? { kind: 'natural', route: 'ceiling', end: 'left', outlets: [], vents: [] };
      const vents = [...start.vents.filter((v) => v.up >= 0), ...crawl.add];
      const id = idOn(base.key);
      const group = ductGroupOf(model, base.key);
      const built = buildDucts(model, base, { ...start, vents }, { id, name: group?.name ?? 'Vents' });
      return new DoneWith<Project>({ ...p, model: built.model }, { id, count: crawl.add.length });
    },
  },
} as const satisfies Verbs;

// ---- what it is like

const round = (v: number, d = 0) => Math.round(v * 10 ** d) / 10 ** d;
const saidFlows = (f: Flows) => ({
  day: f.day,
  outside: round(f.outside, 1),
  inside: round(f.inside, 1),
  wind: round(f.wind, 1),
  from: f.from,
  windows: f.windows,
  fresh: round(f.fresh),
  changes: round(f.changes, 2),
  pressure: round(f.pressure, 1),
  solved: f.converged,
  through: f.passages.map((x) => ({ id: x.id, by: x.by, in: round(x.in, 1), out: round(x.out, 1) })),
});
function saidDucts({ ducts }: AirReport) {
  if (!ducts) return null;
  return {
    metres: round(ducts.metres, 1),
    fans: ducts.drives.map((d) => ({
      way: d.way,
      flow: round(d.flow),
      pressure: round(d.pressure),
      watts: round(d.watts),
      duct: round(d.d, 1),
      outlets: d.outlets.map((o) => ({ id: o.id, flow: round(o.flow), duct: round(o.d, 1), loss: round(o.loss), damper: round(o.damper) })),
    })),
    risers: ducts.risers.map((r) => ({ id: r.id, duct: round(r.d, 1), length: round(r.length, 1) })),
  };
}
const said = (r: AirReport) => ({
  on: r.name,
  ok: r.isBox ? null : r.ok,
  has: round(r.has),
  needs: r.want && round(r.need),
  refs: r.want?.refs ?? [],
  atMost: r.want && round(r.boost),
  aired: r.drawn,
  days: r.days.map(saidFlows),
  ducts: saidDucts(r),
  holes: r.holes.map(({ id, stick = null, through, d, state }) => ({ id, stick, through, d, state })),
  closed: r.closed.map((c) => ({
    space: c.kind,
    state: c.state,
    ...(c.kind === 'crawl' && { has: round(c.has, 2), needs: round(c.want.free, 2), grilles: c.grille }),
    ...(c.kind === 'attic' && { needs: round(c.want.free, 2), slot: Math.ceil(c.slot) }),
    ...((c.kind === 'roof' || c.kind === 'facade') && { gap: round(c.gap), needs: c.want.gap }),
    refs: c.want.refs,
  })),
  faults: r.faults.map((f) => ({ ...f, is: round(f.is, 1) })),
});

const ASKED = ['outside', 'inside', 'wind', 'from', 'windows'] as const;
/** One day of somebody's own. */
function dayOf(model: FramingModel, base: Base, given: Json, r: AirReport): Flows {
  const o = optionsOf(given, ASKED);
  const [calm] = r.days;
  const day: Situation = {
    day: 'calm',
    outside: numberOf(o.outside, 'outside', calm!.outside),
    inside: numberOf(o.inside, 'inside', calm!.inside),
    wind: Math.max(0, numberOf(o.wind, 'wind', 0)),
    windows: o.windows === undefined ? 'closed' : oneOf(o.windows, WINDOWS, 'windows'),
  };
  const site = { code: codeOf(model), ...(model.site && { terrain: model.site.terrain }) };
  const from = o.from === undefined ? undefined : numberOf(o.from, 'from');
  return flowsOn(openingsAt(model, base, finder(model)).openings, day, site, r.need, from);
}

export const DUCT_QUERIES = {
  airflow: {
    says: `where air goes in a house or a container and whether it is enough: \`has\` and \`needs\` m³/h all day (what airs by itself is judged on a calm day at 5 °C), \`days\` with all that goes in and out through windows, vents, ducts and leaks, the wind from where it airs least, and at a corner of a container; \`ducts\` with Pa and W of the fans; \`holes\` that ducts need in walls and sticks; \`closed\` spaces that have to dry, m² or mm; \`faults\`. The rooms are one space, as no partitions are drawn. With a day of your own { outside?, inside?, wind?: m/s 10 m over a field, from?: ° clockwise from the far side, windows?: ${WINDOWS.map((w) => `"${w}"`).join(' | ')} } only that`,
    takes: 'house?, day?',
    example: 'airflow("House", { wind: 5, windows: "open" }).fresh',
    answer: ({ model }, [name, day]) => {
      const base = airedBase(model, name ?? undefined);
      const r = airReportOf(model, finder(model), base.key)!;
      return JSON.parse(JSON.stringify(day == null ? said(r) : saidFlows(dayOf(model, base, day, r)))) as Json;
    },
  },
} satisfies Record<string, Query<Project>>;

// ---- when the house changes

/** What a house and its roof were made with, but for where they stand. */
function shapeOf(model: FramingModel, key: string): string {
  const by = model.groups.filter((g) => g.id === key || (g.made?.by === 'roof' && g.made.with.on === key));
  return JSON.stringify(
    by.map(({ made }) => {
      const { origin: _, place: __, ...rest } = made?.with ?? {};
      return rest;
    }),
  );
}
/** For telling whether two are the same, but for grilles under the floor and where they stand. */
function plain(spec: DuctSpec): string {
  const { place: _, ...rest } = ductSpecOf({ ...spec });
  return JSON.stringify({ ...rest, vents: rest.vents.filter((v) => v.up >= 0) });
}

/** The same outlets in a house of another size: each as far along its rooms as it was. */
function stretched(spec: DuctSpec, from: Space, to: Space): DuctSpec {
  const in2 = (v: number, was: number, now: number) =>
    Math.round(to.wall + ((v - from.wall) / (was - 2 * from.wall)) * (now - 2 * to.wall));
  const x = (v: number) => in2(v, from.length, to.length);
  const y = (v: number) => in2(v, from.width, to.width);
  return {
    ...spec,
    route: to.attic === null ? 'ceiling' : spec.route,
    outlets: spec.outlets.map((o) => ({ ...o, x: x(o.x), y: y(o.y) })),
    vents: spec.vents.map((v) => ({ ...v, along: (v.side === 'front' || v.side === 'back' ? x : y)(v.along) })),
  };
}

/**
 * Ducts laid anew where the house or the roof over it was made again: as proposed for it when they
 * were as proposed before, and otherwise where they were along it. What cannot be laid stays.
 */
export function relaid(before: FramingModel, now: FramingModel): FramingModel {
  const ducts = now.groups.filter((g): g is MadeGroup => g.made?.by === 'ducts');
  if (!ducts.length || before.groups === now.groups) return now;
  return ducts.reduce((model, group) => {
    const key = String(group.made.with.on);
    const old = before.groups.find((g) => g.id === group.id)?.made;
    if (JSON.stringify(old) !== JSON.stringify(group.made) || shapeOf(before, key) === shapeOf(model, key)) return model;
    const [was, is] = [before, model].map((m) => airedBases(m).find((b) => b.key === key));
    if (!was || !is) return model;
    try {
      const spec = ductSpecOf(group.made.with);
      const usual = (m: FramingModel, b: Base, route: DuctSpec['route']) =>
        checked(() => usualDucts(m, b, finder(m), { kind: spec.kind, route }));
      const isUsual = plain(spec) === plain(usual(before, was, spec.route));
      const moved = stretched(spec, spaceOf(before, was, finder(before)), spaceOf(model, is, finder(model)));
      const next = isUsual ? usual(model, is, moved.route) : moved;
      const vents = isUsual ? [...next.vents, ...underFloor(moved)] : next.vents;
      const choice = { ...next, vents, ...(spec.place && { place: spec.place }) };
      return withChanges(buildDucts(model, is, choice, group), before).model;
    } catch (e) {
      if (e instanceof ScriptError) return model;
      throw e;
    }
  }, now);
}

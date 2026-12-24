import { add, dist, dot, lerp, scale, sub, unit, type Vec3 } from '@buildkit/geometry/vec3';
import { ductDrop, FANS, FITTINGS, speedIn } from '@buildkit/physics';
import { FAN, UNIT } from '../materials/duct-parts';
import type { Material } from '../materials/materials';
import type { FramingModel, Item, Member, Part } from '../model/model';
import { quarter } from '../materials/parts';

/**
 * What ducts do, read from the drawing whoever drew it: ducts whose ends meet are one set, the air of
 * every valve is followed to the fan or the roof, and what it loses on the way is added up.
 */
type Find = (id: string) => Material | undefined;

/** A valve in a room, and the way of its air. */
export interface Outlet {
  readonly id: string;
  readonly at: Vec3;
  readonly way: 'in' | 'out';
  /** m³/h it is set to. */
  readonly flow: number;
  readonly d: number;
  /** Pa from it to the street, the valve open and everything on the way counted; and what its valve has to take off so that others get theirs. */
  readonly loss: number;
  readonly damper: number;
}
/** Ducts a fan pulls or pushes air through. */
export interface Drive {
  readonly way: 'in' | 'out';
  readonly outlets: readonly Outlet[];
  readonly flow: number;
  /** Pa the fan has to make for the longest way. */
  readonly pressure: number;
  /** W with an electric motor of its size. */
  readonly watts: number;
  readonly d: number;
}
/** A duct that air rises in by itself, from a room to over the roof. */
export interface Riser {
  readonly id: string;
  readonly low: Vec3;
  readonly high: Vec3;
  readonly d: number;
  readonly flow: number;
  /** m, and the sum of what its bends and ends take. */
  readonly length: number;
  readonly local: number;
}
export interface Ducts {
  readonly drives: readonly Drive[];
  readonly risers: readonly Riser[];
  /** Where air is taken in and blown out. */
  readonly intake: Vec3 | null;
  readonly exhaust: Vec3 | null;
  readonly hasUnit: boolean;
  /** m of duct in all, and m/s where it is fastest: in a main duct and in one to a room. */
  readonly metres: number;
  readonly fastest: { readonly main: number; readonly branch: number };
  /** Ducts and valves that lead nowhere. */
  readonly loose: readonly string[];
}

const NEAR = 15; // mm between ends that are one
interface Edge {
  readonly id: string;
  readonly a: number;
  readonly b: number;
  readonly d: number;
  readonly length: number;
}
const isValve = (p: Part) => p.part === 'valve-in' || p.part === 'valve-out';
const isMouth = (p: Part) => p.part === 'air-intake' || p.part === 'air-exhaust' || p.part === 'duct-cowl';

class Net {
  readonly at: Vec3[] = [];
  readonly edges: Edge[] = [];
  constructor(ducts: readonly (readonly [Member, number])[], parts: readonly Part[]) {
    // a duct that others end on is as many as they make of it
    const ends = [...ducts.flatMap(([m]) => [m.start, m.end]), ...parts.map((p) => p.at)];
    for (const [m, d] of ducts) {
      const length = dist(m.start, m.end);
      const way = unit(sub(m.end, m.start));
      if (!way) continue;
      const on = ends.flatMap((p) => {
        const t = dot(sub(p, m.start), way);
        return t > NEAR && t < length - NEAR && dist(p, add(m.start, scale(way, t))) < NEAR ? [t] : [];
      });
      const cuts = [0, ...on.sort((a, b) => a - b).filter((t, i, all) => !i || t - all[i - 1]! > NEAR), length];
      cuts.slice(1).forEach((t, i) => {
        const [p, q] = [cuts[i]!, t].map((v) => this.node(lerp(m.start, m.end, v / length))) as [number, number];
        this.edges.push({ id: m.id, a: p, b: q, d, length: (t - cuts[i]!) / 1000 });
      });
    }
  }
  node(p: Vec3, near = NEAR): number {
    const i = this.at.findIndex((q) => dist(p, q) < near);
    return i >= 0 ? i : this.at.push(p) - 1;
  }
  find(p: Vec3): number {
    return this.at.findIndex((q) => dist(p, q) < NEAR);
  }
  from(n: number): readonly Edge[] {
    return this.edges.filter((e) => e.a === n || e.b === n);
  }
  /** All that hangs together with a place. */
  reach(n: number): ReadonlySet<number> {
    const seen = new Set([n]);
    for (const i of seen) for (const e of this.from(i)) seen.add(e.a === i ? e.b : e.a);
    return seen;
  }
  /** The way from a place to another, edge by edge, each with where it leads. */
  way(from: number, to: number): readonly (Edge & { readonly to: number })[] {
    const came = new Map<number, Edge & { readonly to: number }>();
    const seen = new Set([from]);
    for (const i of seen)
      for (const e of this.from(i)) {
        const next = e.a === i ? e.b : e.a;
        if (seen.has(next)) continue;
        seen.add(next);
        came.set(next, { ...e, to: next });
      }
    const out: (Edge & { readonly to: number })[] = [];
    for (let i = to; i !== from;) {
      const e = came.get(i);
      if (!e) return [];
      out.unshift(e);
      i = e.a === i ? e.b : e.a;
    }
    return out;
  }
}

/** Places of a set where it goes into the unit. */
function portsOf(net: Net, unitPart: Part): readonly number[] {
  return net.at.flatMap((p, i) => {
    const q = quarter(sub(p, unitPart.at), ((4 - unitPart.turn) % 4) as Part['turn']);
    const isAt = Math.abs(q.x) < UNIT.across / 2 + NEAR && Math.abs(q.y) < UNIT.along / 2 + NEAR && Math.abs(q.z) < UNIT.high / 2 + NEAR;
    return isAt ? [i] : [];
  });
}

export function ductsOf(items: readonly Item[], find: Find): Ducts | null {
  const ducts = items.flatMap((i): (readonly [Member, number])[] => {
    const m = i.kind === 'member' && i.role === 'duct' ? find(i.material) : undefined;
    return i.kind === 'member' && m?.kind === 'stick' ? [[i, m.width]] : [];
  });
  const parts = items.filter(
    (i): i is Part => i.kind === 'part' && (isValve(i) || isMouth(i) || i.part === 'duct-fan' || i.part === 'air-unit'),
  );
  if (!ducts.length) return null;
  const net = new Net(ducts, parts);
  const fan = parts.find((p) => p.part === 'duct-fan' && net.at.some((q) => dist(q, p.at) < FAN.along));
  const box = parts.find((p) => p.part === 'air-unit');
  const ports = box ? portsOf(net, box) : [];
  const mouths = parts.filter(isMouth).flatMap((p) => (net.find(p.at) >= 0 ? [{ p, n: net.find(p.at) }] : []));
  const valves = parts.filter(isValve).flatMap((p) => (net.find(p.at) >= 0 ? [{ p, n: net.find(p.at) }] : []));

  const loose = new Set(parts.filter((p) => (isValve(p) || isMouth(p)) && net.find(p.at) < 0).map((p) => p.id));
  const drives: Drive[] = [];
  const risers: Riser[] = [];
  const fastest = { main: 0, branch: 0 };
  let [intake, exhaust]: [Vec3 | null, Vec3 | null] = [null, null];
  const seen = new Set<number>();
  for (const { n } of valves) {
    if (seen.has(n)) continue;
    const all = net.reach(n);
    all.forEach((i) => seen.add(i));
    const own = valves.filter((v) => all.has(v.n));
    const mouth = mouths.find((m) => all.has(m.n));
    const port = ports.find((i) => all.has(i));
    const hasFan = !!fan && net.at.some((q, i) => all.has(i) && dist(q, fan.at) < FAN.along);
    const way = own[0]!.p.part === 'valve-in' ? 'in' : 'out';
    if (port !== undefined) {
      // through the unit, and on to the street by the duct that has the hood for it
      const hood = mouths.find((m) => (m.p.part === 'air-intake') === (way === 'in') && !all.has(m.n));
      const beyond = hood && ports.find((i) => net.reach(hood.n).has(i));
      if (!hood || beyond === undefined) continue;
      if (way === 'in') intake = hood.p.at;
      else exhaust = hood.p.at;
      drives.push(driveOf(net, own, port, { way, rest: net.way(beyond, hood.n), mouth: hood.p.part }, fastest));
    } else if (mouth && hasFan) {
      exhaust = mouth.p.at;
      drives.push(driveOf(net, own, mouth.n, { way, rest: [], mouth: mouth.p.part }, fastest));
    } else if (mouth?.p.part === 'duct-cowl' && own.length === 1) {
      const path = net.way(n, mouth.n);
      const { p } = own[0]!;
      const [low, high] = [p.at, mouth.p.at];
      const d = Math.min(...path.map((e) => e.d));
      const local = FITTINGS.grille.value + FITTINGS.cowl.value + turnsIn(net, path) * FITTINGS.bend.value;
      risers.push({ id: p.id, low, high, d, flow: p.flow ?? 0, length: path.reduce((s, e) => s + e.length, 0), local });
    } else own.forEach((v) => loose.add(v.p.id));
  }
  const reached = new Set([...seen, ...mouths.flatMap((m) => [...net.reach(m.n)].filter(() => ports.some((i) => net.reach(m.n).has(i))))]);
  net.edges.forEach((e) => !reached.has(e.a) && loose.add(e.id));
  return {
    drives,
    risers,
    intake,
    exhaust,
    hasUnit: !!box,
    metres: net.edges.reduce((s, e) => s + e.length, 0),
    fastest,
    loose: [...loose],
  };
}

/** What fans do in the ducts made for a house. */
export function drivesOf(model: Pick<FramingModel, 'items' | 'groups'>, key: string, find: Find): readonly Drive[] {
  const group = model.groups.find((g) => g.made?.by === 'ducts' && g.made.with.on === key);
  return group ? (ductsOf(model.items.filter((i) => i.group === group.id), find)?.drives ?? []) : []; // prettier-ignore
}

type Step = Edge & { readonly to: number };
const headingOf = (net: Net, e: Step): Vec3 => unit(sub(net.at[e.to]!, net.at[e.to === e.a ? e.b : e.a]!))!;
const turnsIn = (net: Net, path: readonly Step[]): number =>
  path.slice(1).filter((e, i) => dot(headingOf(net, path[i]!), headingOf(net, e)) < 0.7).length;
/** Pa of ½ρv². */
const push = (flow: number, d: number): number => ductDrop(flow, d, 0, 1);

/** Every valve by its way to `root`; `rest` is what all of it goes through after that. */
function driveOf(
  net: Net,
  valves: readonly { readonly p: Part; readonly n: number }[],
  root: number,
  { way, rest, mouth }: { readonly way: 'in' | 'out'; readonly rest: readonly Step[]; readonly mouth: Part['part'] },
  fastest: { main: number; branch: number },
): Drive {
  const paths = valves.map(({ p, n }) => ({ p, path: net.way(n, root), flow: p.flow ?? 0 }));
  const flows = new Map<string, number>();
  const keyOf = (e: Edge) => `${e.a}/${e.b}`;
  for (const { path, flow } of paths) for (const e of path) flows.set(keyOf(e), (flows.get(keyOf(e)) ?? 0) + flow);
  const all = paths.reduce((s, x) => s + x.flow, 0);
  rest.forEach((e) => flows.set(keyOf(e), all));
  const flowIn = (e: Edge) => flows.get(keyOf(e)) ?? 0;
  const along = (path: readonly Step[]) =>
    path.reduce((sum, e, i) => {
      const own = ductDrop(flowIn(e), e.d, e.length);
      const next = path[i + 1];
      if (!next) return sum + own;
      const isTurn = dot(headingOf(net, e), headingOf(net, next)) < 0.7;
      const isTee = net.from(e.to).length > 2;
      const [on, by] = [push(flowIn(next), next.d), FITTINGS];
      const lost = isTee ? (isTurn ? by.branch : by.main).value * on : isTurn ? by.bend.value * on : e.d === next.d ? 0 : by.reducer.value * push(flowIn(next), Math.min(e.d, next.d)); // prettier-ignore
      return sum + own + lost;
    }, 0);
  const last = rest.at(-1) ?? paths[0]?.path.at(-1);
  const end = last ? FITTINGS[mouth === 'duct-cowl' ? 'cowl' : 'hood'].value * push(all, last.d) : 0;
  const common = along(rest) + end;
  const ends = paths.map(({ p, path, flow }) => {
    const d = p.d ?? path[0]?.d ?? 100;
    return { id: p.id, at: p.at, way, flow, d, loss: along(path) + FITTINGS.valve.value * push(flow, d) + common };
  });
  const pressure = Math.max(0, ...ends.map((o) => o.loss));
  for (const e of [...paths.flatMap((x) => x.path), ...rest]) {
    const isMain = paths.filter((x) => x.path.some((q) => keyOf(q) === keyOf(e))).length !== 1;
    const kind = isMain ? 'main' : 'branch';
    fastest[kind] = Math.max(fastest[kind], speedIn(flowIn(e), e.d));
  }
  const d = last?.d ?? 100;
  return { way, outlets: ends.map((o) => ({ ...o, damper: pressure - o.loss })), flow: all, pressure, watts: wattsOf(all, pressure, d), d };
}

/** W of a fan in a duct of so many mm that moves so many m³/h against so many Pa. */
export function wattsOf(flow: number, pressure: number, d: number): number {
  const rows = FANS.share.value;
  const share = [...rows].reverse().find(([size]) => d >= size - 1)?.[1] ?? rows[0][1];
  return (flow / 3600) * (pressure / share);
}
/** W it takes at another flow: what ducts take grows with the square of it. */
export const runsAt = ({ flow, pressure, d }: Drive, now: number): number => (flow > 0 ? wattsOf(now, pressure * (now / flow) ** 2, d) : 0);

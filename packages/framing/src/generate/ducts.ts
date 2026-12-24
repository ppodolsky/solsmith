import { ductSpeed, hoodsApart, overRidge, type CodeId } from '@buildkit/norms';
import { add, vec, ZERO, type Vec3 } from '@buildkit/geometry/vec3';
import { INCH } from '@buildkit/geometry/units';
import { ductFor } from '@buildkit/physics';
import type { Material, StickMaterial } from '../materials/materials';
import { DUCTS } from '../materials/presets/shell';
import { UNIT } from '../materials/duct-parts';
import type { AirWay, Turn } from '../model/model';
import { passes } from '../model/pass';
import { Builder, SpecError, type Generated } from './builder';
import { putAt, type PlacedAs } from './place';
import { BEARING, type Space } from './space';
import type { WallSide } from './walls';

/**
 * Ducts and vents of a house or a container, laid out plainly: main ducts along the middle under the
 * ceiling or in the attic, branches square to them, a unit at one end. Ducts that air rises in by
 * itself go straight up from a room to over the roof. Places are in the axes of the house.
 */
export const DUCT_ROOMS = ['kitchen', 'bath', 'toilet', 'bedroom', 'living'] as const;
export type DuctRoom = (typeof DUCT_ROOMS)[number];

/** Where air comes into a room or leaves it. */
export interface DuctOutlet {
  readonly room: DuctRoom;
  readonly way: 'in' | 'out';
  readonly x: number;
  readonly y: number;
  /** m³/h. */
  readonly flow: number;
  /** Ø when it is not by its flow. */
  readonly d?: number;
}
/** A hole through an outer wall: an inlet with a damper, or a grille when it has a height. */
export interface WallVent {
  readonly side: WallSide;
  /** Along X or Y of the house, and over its floor, to the middle, mm. */
  readonly along: number;
  readonly up: number;
  readonly d: number;
  readonly d2?: number;
}
export const DUCT_ROUTES = ['ceiling', 'attic'] as const;
export type DuctRoute = (typeof DUCT_ROUTES)[number];
export interface DuctSpec {
  readonly kind: AirWay;
  readonly route: DuctRoute;
  /** At which end the unit is. */
  readonly end: 'left' | 'right';
  readonly outlets: readonly DuctOutlet[];
  readonly vents: readonly WallVent[];
  readonly place?: PlacedAs;
}

/** What it goes by in a country: Ø that are sold, and mm between the hoods for fresh air and for used. */
export interface DuctRules {
  readonly sizes: readonly number[];
  readonly apart: number;
}
export const ductRules = (code: CodeId): DuctRules => ({
  sizes: code === 'us' || code === 'ca' ? DUCTS.inches : DUCTS.metric,
  apart: hoodsApart(code).least,
});

type Find = (id: string) => Material | undefined;
const SAME = 0.98; // of a Ø: 4 % faster is not heard
const CLEAR = 20; // mm between a duct and the ceiling
const SPACE = 60; // mm between two ducts side by side
const STEP = 250; // mm between two tees at least
const SHORTEST = 300; // mm of a branch
const OVER = 500; // mm of a duct over the roof it goes through, at least

/** The narrowest duct that is sold and keeps so much air quiet, mm. */
export function ductSize(sold: readonly number[], flow: number, speed: number): number {
  const d = ductFor(flow, speed);
  return sold.find((x) => x >= d * SAME) ?? sold.at(-1)!;
}
/** The usual duct of a Ø. */
export const ductMaterial = (d: number): string => (DUCTS.metric.some((x) => x === d) ? `x-duct-${d}` : `na-duct-${Math.round(d / INCH)}`);

/** The first of those that go through the least. */
function pick<T>(options: readonly T[], hits: (o: T) => number): T {
  let best = options[0] as T;
  let least = Infinity;
  for (const o of options) {
    const n = hits(o);
    if (n < least) [best, least] = [o, n];
    if (!n) break;
  }
  return best;
}
/** 0, a step more, a step less, two more … */
const around = (most: number, step = 50): number[] =>
  Array.from({ length: 2 * Math.floor(most / step) + 1 }, (_, i) => (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step + 0);

export function generateDucts(s: DuctSpec, space: Space, rules: DuctRules, find: Find, group: string, name: string): Generated {
  const laid = new Laying(s, space, rules, find, group);
  if (s.kind === 'natural') laid.risers();
  else laid.trunks();
  laid.vents();
  return putAt(laid.b.done({ name }), ZERO, space.pose, find);
}

/** One set of ducts: fresh air, or used. */
interface Lot {
  readonly outlets: readonly (DuctOutlet & { readonly t: number; readonly d: number })[];
  /** Of the main duct after the unit. */
  d: number;
  readonly branch: number;
}

class Laying {
  readonly b: Builder;
  private readonly bearing: Space['items'];
  /** Level at which fresh air is taken in. */
  private intake = 0;
  constructor(
    private readonly s: DuctSpec,
    private readonly space: Space,
    private readonly rules: DuctRules,
    private readonly find: Find,
    group: string,
  ) {
    this.b = new Builder(group);
    this.bearing = space.items.filter((i) => (i.kind === 'member' ? BEARING.includes(i.role) : i.kind === 'panel' && (i.role === 'window' || i.role === 'door'))); // prettier-ignore
    const { wall, length, width } = space;
    const isIn = (o: DuctOutlet) => o.x > wall && o.x < length - wall && o.y > wall && o.y < width - wall && o.flow > 0;
    if (!s.outlets.every(isIn)) throw new SpecError('ductsOutside');
    if (s.route === 'attic' && s.kind !== 'natural' && space.attic === null) throw new SpecError('noAttic');
  }

  private hits(a: Vec3, b: Vec3, r: number): number {
    return this.bearing.filter((i) => passes(i, a, b, r, this.find)).length;
  }
  private duct(a: Vec3, b: Vec3, d: number): void {
    const m = this.find(ductMaterial(d));
    if (m?.kind !== 'stick') throw new SpecError('needsStick');
    if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > 1) this.b.stick('duct', m satisfies StickMaterial, a, b);
  }

  // ---- by itself

  risers(): void {
    const { space, s } = this;
    for (const o of s.outlets.filter((x) => x.way === 'out')) {
      const d = o.d ?? ductSize(this.rules.sizes, o.flow, 1);
      const spots = around(300).flatMap((dx) => around(300).map((dy) => ({ x: o.x + dx, y: o.y + dy })));
      const near = [...spots].sort((a, b) => Math.hypot(a.x - o.x, a.y - o.y) - Math.hypot(b.x - o.x, b.y - o.y));
      const topOf = (y: number, x: number) => Math.max(space.roofAt(x, y) + OVER, space.ridge + overRidge(Math.abs(y - space.width / 2)));
      const at = pick(near, ({ x, y }) => this.hits(vec(x, y, space.lid), vec(x, y, topOf(y, x)), d / 2));
      const [low, high] = [vec(at.x, at.y, space.lid), vec(at.x, at.y, topOf(at.y, at.x))];
      this.duct(low, high, d);
      this.b.put({ part: 'valve-out', at: low, turn: 0, d, flow: o.flow, down: true });
      this.b.put({ part: 'duct-cowl', at: high, turn: 0, d });
    }
  }

  // ---- through a unit or a fan

  /** Along the house from the end where the unit is. */
  private x(t: number): number {
    return this.s.end === 'left' ? t : this.space.length - t;
  }
  private lot(way: 'in' | 'out'): Lot | null {
    const outlets = this.s.outlets
      .filter((o) => o.way === way)
      .map((o) => ({ ...o, t: this.x(o.x), d: o.d ?? ductSize(this.rules.sizes, o.flow, ductSpeed.branch) }))
      .sort((a, b) => a.t - b.t);
    if (!outlets.length) return null;
    const branch = Math.max(...outlets.map((o) => o.d));
    const all = outlets.reduce((sum, o) => sum + o.flow, 0);
    return { outlets, branch, d: Math.max(branch, ductSize(this.rules.sizes, all, ductSpeed.trunk)) };
  }

  trunks(): void {
    const { space, s } = this;
    const used = this.lot('out');
    const fresh = s.kind === 'recuperator' ? this.lot('in') : null;
    if (!used || (s.kind === 'recuperator' && !fresh)) throw new SpecError('ductsNone');
    const { lines, z, side } = this.lines(used, fresh);

    const unit = fresh ? UNIT.along : 300;
    const [edge, at] = this.leaves(used, lines.used, z.used, side, !!fresh);
    const centre = {
      t: edge + unit / 2,
      y: fresh ? (lines.used + lines.fresh) / 2 : lines.used,
      z: fresh ? (z.used + z.fresh) / 2 : z.used,
    };
    const turn: Turn = s.end === 'left' ? 3 : 1;
    const spot = vec(this.x(centre.t), centre.y, centre.z);
    const total = (l: Lot) => l.outlets.reduce((sum, o) => sum + o.flow, 0);
    if (fresh) this.b.put({ part: 'air-unit', at: spot, turn, flow: total(fresh) });
    else this.b.put({ part: 'duct-fan', at: spot, turn, d: used.d, flow: total(used) });
    this.blowsOut(used, lines.used, z.used, side, edge, at);
    const start = edge + unit;
    this.run(used, lines.used, z.used, fresh ? start : centre.t);
    if (!fresh) return;
    const hood = vec(this.x(-space.out), lines.fresh, z.fresh);
    this.duct(vec(this.x(edge), lines.fresh, z.fresh), hood, fresh.d);
    this.b.put({ part: 'air-intake', at: hood, turn: s.end === 'left' ? 1 : 3, d: fresh.d });
    this.run(fresh, lines.fresh, z.fresh, start);
  }

  /** Where main ducts lie: across the house and over its floor, where they go through the least. */
  private lines(used: Lot, fresh: Lot | null) {
    const { space, s } = this;
    const middle = space.width / 2;
    const meanY = (l: Lot | null) => (l ? l.outlets.reduce((sum, o) => sum + o.y, 0) / l.outlets.length : middle);
    // used air is gathered on the side where most of it comes from
    const side = meanY(used) >= meanY(fresh) ? 1 : -1;
    const gap = fresh ? (used.d + fresh.d) / 2 + SPACE : 0;
    const at = (c: number) => ({ used: c + (side * gap) / 2, fresh: c - (side * gap) / 2 });
    const z = this.levels(used, fresh, side, at(middle));
    this.intake = z.fresh;
    const rooms = Math.max(0, space.width / 2 - space.wall - 900);
    const far = Math.max(...[...used.outlets, ...(fresh?.outlets ?? [])].map((o) => o.t));
    const through = (y: number, level: number, d: number) =>
      this.hits(vec(this.x(-space.out), y, level), vec(this.x(far), y, level), d / 2);
    const isUp = !!fresh && s.route === 'attic';
    const shift = pick(around(rooms), (c) => {
      const y = at(middle + c);
      const main = through(y.used, z.used, used.d) + (fresh ? through(y.fresh, z.fresh, fresh.d) : 0);
      return main + (isUp ? Math.min(...this.ups(used).map((t) => this.upHits(used, t, y.used, z.used))) : 0);
    });
    return { lines: at(middle + shift), z, side };
  }
  /** One main duct over the other only where branches of one have to cross the other. */
  private levels(used: Lot, fresh: Lot | null, side: number, y: { readonly used: number; readonly fresh: number }) {
    const { attic, lid } = this.space;
    const crosses =
      !!fresh && (fresh.outlets.some((o) => side * (o.y - y.used) > 0) || used.outlets.some((o) => side * (o.y - y.fresh) < 0));
    const apart = crosses ? Math.max(fresh.branch + used.d, used.branch + fresh.d) / 2 + 10 : 0;
    const big = Math.max(used.d, fresh?.d ?? 0) / 2;
    if (this.s.route === 'attic') return { used: (attic ?? lid) + CLEAR + big, fresh: (attic ?? lid) + CLEAR + big + apart };
    return { fresh: lid - CLEAR - big, used: lid - CLEAR - big - apart };
  }

  /** Where the unit begins, and where what it blows out turns off: that goes to another side than where air is taken in. */
  private leaves(used: Lot, y: number, z: number, side: number, isBoth: boolean): readonly [number, number] {
    const { space, s } = this;
    const { wall, width } = space;
    const near = wall + used.d / 2 + CLEAR;
    if (!isBoth) return [wall + 300, 0];
    if (s.route === 'attic') {
      const at = pick(this.ups(used), (t) => this.upHits(used, t, y, z));
      return [at + used.d / 2 + 100, at];
    }
    const to = side > 0 ? width + space.out : -space.out;
    const at = pick(Array.from({ length: 13 }, (_, i) => near + i * 50), (t) => this.hits(vec(this.x(t), y, z), vec(this.x(t), to, z), used.d / 2)); // prettier-ignore
    return [at + used.d / 2 + 100, at];
  }
  /** Where a duct could go up over the roof, and what is wrong there: what it goes through, and fresh air taken in beside it. */
  private ups(used: Lot): readonly number[] {
    return Array.from({ length: 61 }, (_, i) => this.space.wall + used.d / 2 + 150 + i * 50);
  }
  private upHits(used: Lot, t: number, y: number, z: number): number {
    const x = this.x(t);
    const top = this.space.roofAt(x, y) + OVER;
    const isClose = Math.hypot(t + this.space.out, top - this.intake) < this.rules.apart;
    return this.hits(vec(x, y, z), vec(x, y, top), used.d / 2) + (isClose ? 1 : 0);
  }
  private blowsOut(used: Lot, y: number, z: number, side: number, edge: number, at: number): void {
    const { space, s } = this;
    const { d } = used;
    if (s.kind === 'fans') {
      const hood = vec(this.x(-space.out), y, z);
      this.duct(vec(this.x(edge + 150), y, z), hood, d);
      this.b.put({ part: 'air-exhaust', at: hood, turn: s.end === 'left' ? 1 : 3, d });
      return;
    }
    const corner = vec(this.x(at), y, z);
    this.duct(vec(this.x(edge), y, z), corner, d);
    this.b.put({ part: 'duct-bend', at: corner, turn: 0, d });
    if (s.route === 'attic') {
      const top = vec(corner.x, corner.y, space.roofAt(corner.x, corner.y) + OVER);
      this.duct(corner, top, d);
      this.b.put({ part: 'duct-cowl', at: top, turn: 0, d });
      return;
    }
    const hood = vec(corner.x, side > 0 ? space.width + space.out : -space.out, z);
    this.duct(corner, hood, d);
    this.b.put({ part: 'air-exhaust', at: hood, turn: side > 0 ? 0 : 2, d });
  }

  /** A main duct from the unit on, narrower after every branch that leaves less air in it. */
  private run(lot: Lot, y: number, z: number, start: number): void {
    const { space } = this;
    let last = start + STEP / 2;
    const nodes = lot.outlets.map((o) => {
      const to = Math.abs(o.y - y) < SHORTEST ? y + (o.y < y ? -SHORTEST : SHORTEST) : o.y;
      const most = space.length - space.wall - o.d;
      const from = Math.max(last, o.t);
      // down through a ceiling a way has to be found between its joists and the ties of the roof
      const spots = around(this.s.route === 'attic' ? 800 : 300).map((dt) => Math.min(most, Math.max(last, from + dt)));
      const t = pick(spots, (v) => {
        const at = (y2: number, z2: number) => vec(this.x(v), y2, z2);
        const down = this.s.route === 'attic' ? this.hits(at(to, z), at(to, space.lid), o.d / 2) : 0;
        return this.hits(at(y, z), at(to, z), o.d / 2) + down;
      });
      last = t + STEP;
      return { o, t, to };
    });
    const left = nodes.map((_, i) => nodes.slice(i).reduce((sum, n) => sum + n.o.flow, 0));
    // the last branch goes on from the main duct, and nothing before it is narrower
    const ds = left.map((flow, i) => (i === nodes.length - 1 ? nodes[i]!.o.d : ductSize(this.rules.sizes, flow, ductSpeed.trunk)));
    for (let i = ds.length - 2; i >= 0; i--) ds[i] = Math.max(ds[i]!, ds[i + 1]!, nodes[i]!.o.d);
    ds[0] = lot.d = Math.max(ds[0]!, lot.d);
    let from = start;
    nodes.forEach(({ o, t, to }, i) => {
      const [d, before] = [ds[i]!, i ? ds[i - 1]! : ds[0]!];
      let a = from;
      if (d !== before) {
        const change = Math.min(from + 200, (from + t) / 2);
        this.duct(vec(this.x(from), y, z), vec(this.x(change), y, z), before);
        this.b.put({ part: 'duct-reducer', at: vec(this.x(change), y, z), turn: 0, d: before, d2: d });
        a = change;
      }
      const node = vec(this.x(t), y, z);
      this.duct(vec(this.x(a), y, z), node, d);
      const isLast = i === nodes.length - 1;
      this.b.put({ part: isLast ? 'duct-bend' : 'duct-tee', at: node, turn: 0, d, ...(!isLast && { d2: o.d }) });
      this.branch(o, node, to);
      from = t;
    });
  }
  private branch(o: Lot['outlets'][number], node: Vec3, to: number): void {
    const part = o.way === 'in' ? 'valve-in' : 'valve-out';
    if (this.s.route === 'ceiling') {
      const end = vec(node.x, to, node.z);
      this.duct(node, end, o.d);
      this.b.put({ part, at: end, turn: to > node.y ? 0 : 2, d: o.d, flow: o.flow });
      return;
    }
    const down = (y: number) => vec(node.x, y, this.space.lid);
    const y = to + pick(around(300), (dy) => this.hits(vec(node.x, to + dy, node.z), down(to + dy), o.d / 2));
    const corner = vec(node.x, y, node.z);
    this.duct(node, corner, o.d);
    this.b.put({ part: 'duct-bend', at: corner, turn: 0, d: o.d });
    this.duct(corner, down(y), o.d);
    this.b.put({ part, at: down(y), turn: 0, d: o.d, flow: o.flow, down: true });
  }

  // ---- through walls

  vents(): void {
    const { space, s } = this;
    for (const v of s.vents) {
      const isLong = v.side === 'front' || v.side === 'back';
      const run = isLong ? space.length : space.width;
      const deep = isLong ? space.width : space.length;
      const isLow = v.side === 'front' || v.side === 'left';
      const [inner, outer] = [isLow ? space.wall : deep - space.wall, isLow ? -space.out : deep + space.out];
      const z = space.floor + v.up;
      const point = (along: number, across: number) => (isLong ? vec(along, across, z) : vec(across, along, z));
      const r = v.d / 2 + CLEAR;
      const edge = space.wall + r;
      if (!(run > 2 * edge && v.up + space.floor + v.d / 2 < space.lid)) throw new SpecError('ductsOutside');
      const sides = [ZERO, ...[r, -r].flatMap((k) => [isLong ? vec(k, 0, 0) : vec(0, k, 0), vec(0, 0, k)])];
      const spots = around(1500).map((dx) => Math.min(run - edge, Math.max(edge, v.along + dx)));
      const along = pick(spots, (x) =>
        sides.reduce((n, by) => n + this.hits(add(point(x, inner), by), add(point(x, outer), by), by === ZERO ? r : 1), 0),
      );
      const facesOut: Turn = v.side === 'front' ? 2 : v.side === 'back' ? 0 : v.side === 'left' ? 1 : 3;
      if (v.d2) this.b.put({ part: 'grille', at: point(along, outer), turn: facesOut, d: v.d, d2: v.d2 });
      else this.b.put({ part: 'wall-vent', at: point(along, inner), turn: ((facesOut + 2) % 4) as Turn, d: v.d, length: space.wall + space.out }); // prettier-ignore
    }
  }
}

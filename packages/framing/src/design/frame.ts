import { Contacts, type Bar, type Post, type Rest } from '@buildkit/physics';
import { add, dot, lerp, RAD, scale, sub, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { SpecError } from '../generate/builder';
import type { StickMaterial } from '../materials/materials';
import { areaVector, boundsOf, isUpright, memberCorners, memberFrame, type Bounds } from '../model/geometry';
import type { FramingModel, Member, Panel } from '../model/model';
import { bodiesOf, sticksOf, type Stick } from '../strength/bodies';
import type { Find } from './measure';

/**
 * Sticks of any drawing in other sizes, put so that everything still meets: an upright keeps its
 * middle, everything else its upper face, for what lies on it stays where it is; and what carries it
 * goes up or down with its underside. Posts get longer or shorter for that; containers, piles and
 * walls do not, so what lies on those keeps its height.
 */

/** Sides of a stick that have to stay as they are, for something is fastened to them. */
interface Kept {
  readonly width: boolean;
  readonly height: boolean;
}
type Body = Bar | Post;
const isBar = (x: Body): x is Bar => 'run' in x;

const EVEN = 0.5; // mm: what differs by less is as high
const SAME_LINE = 100; // mm
const REACH = 60; // mm from a stick to a sheet on it, with what is thin between them
const HARDWARE = 150; // mm from a stick to a clamp or a bolt that holds it
/** An upright so near to the side of a beam is fastened to it; it may also cut into it by as much as `CUT`. */
const GAP = 10; // mm
const CUT = 60; // mm

export class Frame {
  private readonly sticks: ReadonlyMap<string, Stick>;
  private readonly contacts: Contacts;
  /** What lies or stands on each stick, by ids. */
  private readonly above = new Map<string, Body[]>();
  /** What ends at the side of others, and hangs there. */
  private readonly carriesAtSide = new Set<string>();
  private readonly panels: readonly { readonly normal: Vec3; readonly at: Vec3; readonly bounds: Bounds }[];
  private readonly spots: readonly Vec3[];
  private readonly touched = new Map<string, Touched>();
  private readonly fixed = new Map<string, boolean>();

  constructor(model: FramingModel, find: Find) {
    const all = bodiesOf(model, find, { strips: new Set() });
    this.sticks = new Map(sticksOf(model, find).map((s) => [s.m.id, s]));
    // a load goes by what a stick is called, but anything may lie on anything
    const bars = all.bars.map((b): Bar => (b.role === 'plate' || b.role === 'wall' ? b : { ...b, role: 'bearer' }));
    this.contacts = new Contacts({ ...all, bars });
    this.panels = model.items.filter((i): i is Panel => i.kind === 'panel').flatMap((p) => sheetOf(p) ?? []);
    this.spots = model.items.flatMap((i) => (i.kind === 'part' ? [i.at] : []));
    const lies = (x: Body, on: Body) => this.above.set(on.id, [...(this.above.get(on.id) ?? []), x]);
    for (const b of bars)
      for (const { rest, hung } of this.contacts.below(b)) {
        if (hung && rest.on === 'bar') this.carriesAtSide.add(rest.bar.id);
        else for (const o of this.bearersOf(rest)) lies(b, o);
      }
    for (const p of all.posts) for (const o of this.bearersOf(this.contacts.foot(p))) lies(p, o);
  }

  stick(id: string): Stick | undefined {
    return this.sticks.get(id);
  }
  /** Whether it lies on its larger side. */
  isTurned(id: string): boolean {
    return !!this.contacts.bar(id)?.turned;
  }
  /** One of several boards side by side. */
  isPly(id: string): boolean {
    const b = this.contacts.bar(id);
    return !!b && this.contacts.beside(b).length > 1;
  }
  slopeOf(id: string): number {
    return this.contacts.bar(id)?.slope ?? 0;
  }
  /** The line in space that a level stick goes along, the same for all pieces of one beam. */
  lineOf(id: string): string {
    const b = this.contacts.bar(id);
    if (!b) return '';
    const { at, dir } = b;
    const by = dir.x < -EVEN / 100 || (Math.abs(dir.x) < EVEN / 100 && dir.y < 0) ? -1 : 1;
    const place = [Math.atan2(dir.y * by, dir.x * by) / RAD / 5, (at.x * dir.y - at.y * dir.x) * by / SAME_LINE, at.z / SAME_LINE]; // prettier-ignore
    return place.map((v) => Math.round(v)).join();
  }
  /** The widest gap between the things a stick lies on, mm. */
  spanOf(id: string): number {
    const b = this.contacts.bar(id);
    const at = b ? this.contacts.below(b).map((c) => c.t / b.cos) : [];
    return Math.max(0, ...at.slice(1).map((t, i) => t - at[i]!));
  }

  /** Sticks and all that carries them, down to the ground. */
  withCarriers(ids: readonly string[]): ReadonlySet<string> {
    const all = new Set(ids);
    for (const id of all) {
      const x = this.contacts.stick(id);
      if (x) for (const o of this.carriersOf(x)) all.add(o.id);
    }
    return all;
  }

  /** Which of its sides cannot change. */
  kept(id: string): Kept {
    const [stick, x] = [this.sticks.get(id), this.contacts.stick(id)];
    if (!stick || !x) return { width: true, height: true };
    const { across, upright, isHeld, against } = this.touches(stick);
    if (!isBar(x)) return { width: across || isHeld, height: upright || isHeld };
    const low = upright || isHeld || !this.canRise(x);
    const wide = across || this.isPly(id) || against.length > 1;
    return x.turned ? { width: low, height: wide } : { width: wide, height: low };
  }

  /** The sticks with other materials, and all that has to move with them. Throws `SpecError` for what would no longer meet. */
  refitted(materials: ReadonlyMap<string, StickMaterial>, among: ReadonlySet<string> = this.withCarriers([...materials.keys()])): Member[] {
    const shifts = new Map<string, number>();
    const other = (id: string) => {
      const mat = materials.get(id);
      return mat && mat.id !== this.sticks.get(id)?.mat.id ? mat : undefined;
    };
    /** How far up a stick has to go, for what lies on it. */
    const shiftOf = (x: Body): number => {
      const known = shifts.get(x.id);
      if (known !== undefined) return known;
      shifts.set(x.id, 0); // two that carry each other stay
      const rises = (this.above.get(x.id) ?? []).map(riseOf);
      const [first = 0] = rises;
      if (rises.some((r) => Math.abs(r - first) > EVEN)) throw new SpecError('uneven');
      const shift = Math.abs(first) > EVEN ? first : 0;
      if (shift && !this.canMove(x)) throw new SpecError('uneven');
      shifts.set(x.id, shift);
      return shift;
    };
    /** How far its underside goes up. */
    const riseOf = (x: Body): number => {
      if (!isBar(x)) return 0;
      const mat = other(x.id);
      const rise = shiftOf(x) + (mat ? (x.height - (x.turned ? mat.width : mat.height)) / x.cos : 0);
      if (Math.abs(rise) > EVEN && !this.canRise(x)) throw new SpecError('uneven');
      return rise;
    };
    return [...among].flatMap((id) => {
      const [x, stick] = [this.contacts.stick(id), this.sticks.get(id)];
      if (!x || !stick) return [];
      riseOf(x);
      return [this.placed(stick, x, shiftOf(x), other(id))];
    });
  }

  private placed({ m, mat }: Stick, x: Body, shift: number, next: StickMaterial | undefined): Member {
    const up = (p: Vec3) => (shift ? add(p, vec(0, 0, shift)) : p);
    if (!isBar(x)) {
      const isEndUp = m.end.z > m.start.z;
      return { ...m, ...(next && { material: next.id }), start: isEndUp ? m.start : up(m.start), end: isEndUp ? up(m.end) : m.end };
    }
    const now = { ...m, start: up(m.start), end: up(m.end) };
    if (!next) return now;
    const f = memberFrame(m);
    const [axis, side] = x.turned ? [f.side, f.up] : [f.up, f.side];
    const [high, wide] = x.turned ? [next.width, next.height] : [next.height, next.width];
    const lift = ((x.height - high) / 2) * Math.sign(axis.z || 1);
    const [beside] = wide === x.width ? [] : this.touches({ m, mat }).against;
    const aside = beside === undefined ? 0 : beside - Math.sign(beside) * (wide / 2);
    // the ends of its upper face stay where they are, however they are cut
    const move = (p: Vec3, cut: number) => {
      const along = x.turned ? 0 : Math.tan(cut * RAD);
      return add(add(p, scale(add(axis, scale(f.dir, along)), lift)), scale(side, aside));
    };
    // a square one has no larger side, so nobody has seen that it was laid down
    const isSquare = Math.abs(mat.width - mat.height) < 1 && !m.cutStart && !m.cutEnd;
    return {
      ...now,
      material: next.id,
      start: move(now.start, m.cutStart),
      end: move(now.end, m.cutEnd),
      ...(x.turned && isSquare && { roll: 0 }),
    };
  }

  private bearersOf(rest: Rest | null): readonly Body[] {
    if (rest?.on === 'post') return [rest.post];
    return rest?.on === 'bar' ? this.contacts.plies(rest.bar, rest.s) : [];
  }
  private carriersOf(x: Body): readonly Body[] {
    if (!isBar(x)) return this.bearersOf(this.contacts.foot(x));
    return this.contacts.below(x).flatMap((c) => (c.hung ? [] : this.bearersOf(c.rest)));
  }
  /** Whether what is under a stick can follow its underside. */
  private canRise(x: Bar): boolean {
    const known = this.fixed.get(x.id);
    if (known !== undefined) return known;
    this.fixed.set(x.id, false);
    const can =
      this.contacts.bed(x) === null &&
      this.contacts.below(x).every((c) => c.hung || (c.rest.on === 'bar' ? this.bearersOf(c.rest).every((o) => this.canMove(o)) : c.rest.on === 'post' && this.canMove(c.rest.post))); // prettier-ignore
    this.fixed.set(x.id, can);
    return can;
  }
  /** Whether nothing but what lies on it and what it lies on would notice when it goes up or down. */
  private canMove(x: Body): boolean {
    const stick = this.sticks.get(x.id);
    if (!stick || this.carriesAtSide.has(x.id)) return false;
    const { across, upright, isHeld, isHeadHeld, isUnderSheet } = this.touches(stick);
    if (across || upright || isUnderSheet) return false;
    return isBar(x) ? !isHeld && this.canRise(x) : !isHeadHeld;
  }

  /** What is fastened to the sides of a stick, seen from where things are. */
  private touches({ m, mat }: Stick): Touched {
    const known = this.touched.get(m.id);
    if (known) return known;
    const f = memberFrame(m);
    const isPost = isUpright(m);
    const middle = lerp(m.start, m.end, 0.5);
    const isTurned = !isPost && Math.abs(f.up.z) < Math.abs(f.side.z);
    // `upright`: along the larger side of an upright, and the vertical one of everything else
    const [axis, side] = isTurned ? [f.side, f.up] : [f.up, f.side];
    const [high, wide] = isTurned ? [mat.width, mat.height] : [mat.height, mat.width];
    const top = scale(axis, isPost ? 1 : Math.sign(axis.z || 1));
    const box = boundsOf(memberCorners(m, mat))!;
    let [across, upright, isUnderSheet] = [false, false, false];
    for (const p of this.panels) {
      if (!meets(box, p.bounds, REACH)) continue;
      /** How far off the sheet is that way, mm. */
      const offBy = (way: Vec3) => dot(sub(p.at, middle), p.normal) / dot(way, p.normal);
      if (Math.abs(dot(p.normal, side)) > PARALLEL && Math.abs(offBy(side)) < wide / 2 + REACH) across = true;
      if (Math.abs(dot(p.normal, top)) > PARALLEL) {
        const d = offBy(top);
        if (isPost ? Math.abs(d) < high / 2 + REACH : d > -high / 2 - REACH && d < high / 2 - 2) upright = true;
        else if (!isPost && d < high / 2 + REACH) isUnderSheet = true;
      }
      // a wall that ends right under a beam
      if (!isPost && Math.abs(p.normal.z) < 1 - PARALLEL && Math.abs(p.bounds.max.z - box.min.z) < REACH / 2) upright = true;
    }
    const near = { min: sub(box.min, ALL_ROUND), max: add(box.max, ALL_ROUND) };
    const spots = this.spots.filter((p) => (['x', 'y', 'z'] as const).every((k) => p[k] > near.min[k] && p[k] < near.max[k]));
    const held = { isHeld: spots.length > 0, isHeadHeld: spots.some((p) => p.z > box.max.z - HARDWARE) };
    const found = { across, upright, isUnderSheet, ...held, against: isPost ? [] : this.uprightsBeside(m, box, middle, side, wide) };
    this.touched.set(m.id, found);
    return found;
  }
  /** Sides of a beam that uprights are fastened to: how far from its middle, one for each side. */
  private uprightsBeside(m: Member, box: Bounds, middle: Vec3, side: Vec3, wide: number): readonly number[] {
    const found = new Map<number, number>();
    for (const o of this.sticks.values()) {
      if (o.m.id === m.id || !isUpright(o.m)) continue;
      const corners = memberCorners(o.m, o.mat);
      const b = boundsOf(corners)!;
      // one that ends under the beam or starts on it is not beside it
      if (Math.min(b.max.z, box.max.z) - Math.max(b.min.z, box.min.z) < CUT || !meets(box, b, GAP)) continue;
      const offs = corners.map((c) => dot(sub(c, middle), side));
      const by = Math.sign(Math.min(...offs) + Math.max(...offs));
      const face = by * Math.min(...offs.map((d) => d * by));
      if (by && Math.abs(face) > wide / 2 - CUT && Math.abs(face) < wide / 2 + GAP) found.set(by, face);
    }
    return [...found.values()];
  }
}

interface Touched {
  /** A sheet on its smaller sides, or beside a beam. */
  readonly across: boolean;
  /** A sheet on its larger sides; under a beam, or between beams. */
  readonly upright: boolean;
  readonly isUnderSheet: boolean;
  /** Held by hardware. */
  readonly isHeld: boolean;
  /** The same near its upper end, so that this cannot go down. */
  readonly isHeadHeld: boolean;
  readonly against: readonly number[];
}
const PARALLEL = 0.95;
const ALL_ROUND = vec(HARDWARE, HARDWARE, HARDWARE);

const meets = (a: Bounds, b: Bounds, by: number) =>
  (['x', 'y', 'z'] as const).every((k) => a.min[k] < b.max[k] + by && a.max[k] > b.min[k] - by);

function sheetOf(p: Panel) {
  const [n, bounds] = [areaVector(p.points), boundsOf(p.points)];
  const long = Math.hypot(n.x, n.y, n.z);
  return bounds && long ? { normal: scale(n, 1 / long), at: p.points[0]!, bounds } : null;
}

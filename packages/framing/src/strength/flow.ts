import { isUpright, memberLength } from '../geometry';
import { substanceOf, type StickMaterial } from '../materials';
import type { FramingModel, Member } from '../model';
import type { Regulated } from '../regulated';
import { itemMass } from '../weight';
import { HIGHEST_TIE, RAIL } from './assumed';
import { solveBeam, type BeamResult } from './beam';
import { axis, barOf, FLAT, locate, over, SIDE, under, within, type Bar, type Find, type Frame, type Post, type Rest } from './bearing';
import type { Doubt, PartKind } from './types';

/** A roof with what presses on every m² of its plan, kPa; below zero it lifts. */
export interface Pressed {
  readonly r: Regulated;
  readonly q: number;
}

/** A stick on the way of the load, with what the load does to it. N and mm. */
export interface Loaded {
  readonly kind: PartKind;
  readonly m: Member;
  readonly mat: StickMaterial;
  /** Lies on its side. */
  readonly turned: boolean;
  /** One of three or more alike. */
  readonly shared: boolean;
  readonly beam: BeamResult | null;
  /** Along it; below zero it is pulled. */
  readonly push: number;
  readonly cos: number;
  readonly length: number;
  /** Only bent by wind on a wall: how it sags is not checked. */
  readonly stiff?: boolean;
  /** N per mm² where it lies on something, or something stands on it. */
  readonly pressed: number;
  /** The roofs it carries, by their ids. */
  readonly roofs: ReadonlySet<string>;
}

/** Two sticks that meet, and what the upper one brings, N; below zero it is lifted off. */
export interface Meeting {
  readonly kind: 'rafter' | 'beam' | 'post';
  readonly upper: string;
  readonly lower: string;
  readonly on: Exclude<Rest['on'], 'peak'>;
  readonly force: number;
}

/** Where the load leaves the sticks. */
export interface End {
  readonly id: string;
  readonly on: 'pile' | 'box' | 'wall' | 'ground';
  readonly force: number;
  readonly roofs: ReadonlySet<string>;
}

/** What two rafters that lean on each other pull at their tie with, N, and the sides of both, mm. */
export interface Thrust {
  readonly rafter: string;
  readonly tie: string | null;
  readonly force: number;
  readonly thinner: number;
  readonly thicker: number;
}

export interface Flow {
  readonly sticks: readonly Loaded[];
  readonly meetings: readonly Meeting[];
  readonly ends: readonly End[];
  readonly thrusts: readonly Thrust[];
  /** kg of the posts on every pile. */
  readonly standing: ReadonlyMap<string, number>;
  /** Between battens along the slope, the widest, mm; 0 when there are none. */
  readonly battenStep: number;
  readonly doubts: readonly { readonly code: Doubt; readonly id: string }[];
}

type Part = Pick<FramingModel, 'items'>;

/** Sticks of a model that are not upright, by role. */
export function barsOf(model: Part, find: Find, fits: (m: Member) => boolean): Bar[] {
  return model.items.flatMap((i) => {
    const mat = i.kind === 'member' && !isUpright(i) && memberLength(i) > 1 && fits(i) ? find(i.material) : undefined;
    return i.kind === 'member' && mat?.kind === 'stick' ? [barOf(i, mat)] : [];
  });
}

interface Row {
  readonly bar: Bar;
  /** Where it crosses rafters. */
  readonly line: readonly number[];
  /** Off the origin, square to it. */
  readonly off: number;
}

/** Battens with the rafters each of them lies on. */
function battenRows(battens: readonly Bar[], rafters: readonly Bar[]): Row[] {
  return battens
    .map((bar): Row => {
      const crossed = rafters.flatMap((o) => {
        const cross = bar.dir.x * o.dir.y - bar.dir.y * o.dir.x;
        if (Math.abs(cross) < 0.1) return [];
        const [x, y] = [o.at.x - bar.at.x, o.at.y - bar.at.y];
        const t = (x * o.dir.y - y * o.dir.x) / cross;
        const s = (x * bar.dir.y - y * bar.dir.x) / cross;
        const gap = under(bar, t) - over(o, s);
        return within(t, bar, SIDE) && within(s, o, SIDE) && gap > -30 && gap < 120 ? [Math.min(bar.run, Math.max(0, t))] : [];
      });
      const line = [...crossed].sort((a, b) => a - b).reduce<number[]>((l, t) => (l.length && t - l.at(-1)! < 80 ? l : [...l, t]), []);
      return { bar, line, off: bar.at.x * -bar.dir.y + bar.at.y * bar.dir.x };
    })
    .filter((x) => x.line.length > 1);
}

/** Half the way to the rows on both sides, in plan; 0 for a row on its own. */
function stripOf(row: Row, rows: readonly Row[]): number {
  const { bar, off } = row;
  const gaps = rows
    .filter((o) => Math.abs(o.bar.dir.x * bar.dir.y - o.bar.dir.y * bar.dir.x) < 0.05)
    .map((o) => (o.bar.dir.x * bar.dir.x + o.bar.dir.y * bar.dir.y > 0 ? 1 : -1) * o.off - off);
  const next = (sign: 1 | -1) => Math.min(...gaps.filter((g) => g * sign > 20).map(Math.abs));
  const [a, b] = [next(1), next(-1)].map((g) => (g < 1000 ? g : 0)) as [number, number];
  return (a + b) / (a && b ? 2 : 1);
}

/**
 * Follows the load of some roofs down through whatever touches. Everything here is in proportion to
 * the load and adds up over the roofs, so it is solved once for every way the load can act.
 * `grain`: mm of the grain past a support that help to bear, by the code.
 */
export function follow(frame: Frame, model: Part, find: Find, roofs: readonly Pressed[], grain = 0): Flow {
  const members = new Map(model.items.flatMap((i) => (i.kind === 'member' ? [[i.id, i] as const] : [])));
  const doubts: { code: Doubt; id: string }[] = [];
  const doubt = (code: Doubt, id: string) => doubts.push({ code, id });
  const meetings: Meeting[] = [];
  const thrusts: Thrust[] = [];
  const standing = new Map<string, number>();
  const sticks: (Omit<Loaded, 'pressed'> & { b: Bar | null })[] = [];

  /** What has come to a bar or a post so far, and of which roofs. */
  const onBars = new Map<Bar, { points: { at: number; force: number }[]; roofs: Set<string> }>();
  const onPosts = new Map<Post, { force: number; roofs: Set<string> }>();
  const ends = new Map<string, { on: End['on']; force: number; roofs: Set<string> }>();
  const pass = (rest: Rest, force: number, from: ReadonlySet<string>) => {
    const join = (roofs: Set<string>) => from.forEach((r) => roofs.add(r));
    if (rest.on === 'bar') {
      const got = onBars.get(rest.bar) ?? { points: [], roofs: new Set() };
      got.points.push({ at: rest.s, force });
      join(got.roofs);
      onBars.set(rest.bar, got);
    } else if (rest.on === 'post') {
      const got = onPosts.get(rest.post) ?? { force: 0, roofs: new Set() };
      got.force += force;
      join(got.roofs);
      onPosts.set(rest.post, got);
    } else if (rest.on !== 'peak' && rest.on !== 'sheet') {
      const got = ends.get(rest.id) ?? { on: rest.on, force: 0, roofs: new Set() };
      got.force += force;
      join(got.roofs);
      ends.set(rest.id, got);
    }
  };

  const pressed = new Map<string, number>();
  const press = (id: string, value: number) => pressed.set(id, Math.max(pressed.get(id) ?? 0, value));
  /** What a stick `width` wide presses on under it; the lower one of two is only told when it is the softer. */
  const bearing = (upper: Member, mat: StickMaterial, width: number, rest: Rest, force: number) => {
    if (rest.on === 'peak' || rest.on === 'ground' || rest.on === 'sheet') return;
    const below = rest.on === 'bar' ? rest.bar.m : rest.on === 'post' ? rest.post.m : members.get(rest.id);
    const lower = below && find(below.material);
    const other =
      rest.on === 'bar'
        ? rest.bar.width
        : rest.on === 'post'
          ? rest.post.mat.width
          : rest.on === 'box'
            ? RAIL.width
            : (below?.cap ?? (lower?.kind === 'stick' ? Math.max(lower.width, lower.height) : Infinity));
    const value = force / Math.min((width + grain) * other, (other + grain) * width);
    press(upper.id, value);
    if (rest.on === 'bar' && substanceOf(mat) === 'steel') press(rest.bar.m.id, value);
  };
  const meet = (kind: Meeting['kind'], upper: Member, rest: Rest, force: number) => {
    if (rest.on === 'peak') return;
    const lower = rest.on === 'bar' ? rest.bar.m.id : rest.on === 'post' ? rest.post.m.id : rest.id;
    meetings.push({ kind, upper: upper.id, lower, on: rest.on, force });
  };
  const bent = (kind: PartKind, b: Bar, beam: BeamResult, roofsOn: ReadonlySet<string>, shared = false, push = 0) =>
    sticks.push({ kind, b, m: b.m, mat: b.mat, turned: b.width !== b.mat.width, shared, beam, push, cos: b.cos, length: memberLength(b.m), roofs: roofsOn }); // prettier-ignore

  let battenStep = 0;
  const battens = barsOf(model, find, (m) => m.role === 'batten');
  const ties = barsOf(model, find, (m) => Math.abs(m.start.z - m.end.z) < 50);
  for (const { r, q } of roofs) {
    const own = new Set([r.id]);
    const rafters = r.bearers.flatMap(({ id, width }) => {
      const m = members.get(id)!;
      const mat = find(m.material);
      return mat?.kind === 'stick' && !isUpright(m) ? [{ bar: barOf(m, mat), width }] : [];
    });
    if (!rafters.length) doubt('bearers', '');

    // battens over the rafters: a row takes the strip up to the next one
    const rows = battenRows(battens, rafters.map((x) => x.bar)); // prettier-ignore
    for (const row of rows) {
      const step = stripOf(row, rows);
      const beam = step ? solveBeam(row.bar.run, row.line, { even: (step / 1000) * q, points: [] }) : null;
      if (!beam) continue;
      battenStep = Math.max(battenStep, step / row.bar.cos);
      bent('batten', row.bar, beam, own);
    }

    const shared = rafters.length >= 3 && (r.spacing ?? Infinity) <= 610;
    for (const { bar, width } of rafters) {
      const even = (width / 1000) * q;
      const bed = frame.bed(bar);
      if (bed) {
        if (bed === 'stacked') doubt('stacked', bar.m.id);
        else {
          pass(bed, even * bar.run, own);
          meet('rafter', bar.m, bed, even * bar.run);
        }
        continue;
      }
      const rests = [...frame.below(bar)];
      const top = { x: bar.at.x + bar.dir.x * bar.run, y: bar.at.y + bar.dir.y * bar.run };
      const mate = rafters.some(({ bar: o }) => {
        const far = { x: o.at.x + o.dir.x * o.run, y: o.at.y + o.dir.y * o.run };
        return o !== bar && o.dir.x * bar.dir.x + o.dir.y * bar.dir.y < -0.99 && Math.hypot(far.x - top.x, far.y - top.y) < 200;
      });
      const leans = mate && bar.slope > FLAT && rests.length > 0 && bar.run - rests.at(-1)!.t > 200;
      if (leans) rests.push({ t: bar.run, rest: { on: 'peak' } });
      let beam = solveBeam(bar.run, rests.map((c) => c.t), { even, points: [] }); // prettier-ignore
      if (!beam) {
        doubt('loose', bar.m.id);
        continue;
      }
      // two rafters against each other: the ridge only passes a push, all the weight goes down at the lower end
      const lift = leans ? beam.reactions.at(-1)! : 0;
      let push = 0;
      if (leans) {
        const foot = rests[0]!.t;
        const [low, peak] = [axis(bar, foot), axis(bar, bar.run)];
        const across = ties.filter((x) => {
          const [a, b] = [locate(x, bar.at), locate(x, top)];
          const along = Math.abs(x.dir.x * bar.dir.x + x.dir.y * bar.dir.y) > 0.99;
          return along && a.off < 200 && b.off < 200 && within(b.t, x, 0) && axis(x, 0) < peak;
        });
        const tie = across.length ? across.reduce((a, b) => (axis(b, 0) < axis(a, 0) ? b : a)) : null;
        const raised = tie ? Math.max(0, (axis(tie, 0) - low) / (peak - low)) : 0;
        if (!tie) doubt('spread', bar.m.id);
        else if (raised > HIGHEST_TIE) doubt('highTie', bar.m.id);
        // moments about the ridge: the higher the tie, the harder it is pulled, and the more it bends the rafter
        const thrust = (lift * (bar.run - foot)) / Math.max((peak - low) / 10, peak - (tie ? axis(tie, 0) : low));
        push = thrust * bar.cos + even * bar.run * bar.slope * bar.cos;
        const more = Math.abs(lift) * raised * (bar.run - foot);
        const grows = beam.moment > 0 ? 1 + more / beam.moment : 1;
        beam = { ...beam, moment: beam.moment + more, spans: beam.spans.map((s) => ({ ...s, bend: s.bend * grows })) };
        const sides = [bar.width, tie?.width ?? bar.width];
        thrusts.push({ rafter: bar.m.id, tie: tie?.m.id ?? null, force: thrust, thinner: Math.min(...sides), thicker: Math.max(...sides) });
      }
      rests.forEach((c, i) => {
        const force = beam!.reactions[i]! + (i === 0 ? lift : 0);
        pass(c.rest, force, own);
        meet('rafter', bar.m, c.rest, force);
        bearing(bar.m, bar.mat, bar.width, c.rest, force);
      });
      bent('rafter', bar, beam, own, shared, push);
    }
  }

  // every bar and post after all that rest on it
  const done = new Set<Bar | Post>();
  const waiting = () => [...onBars.keys(), ...onPosts.keys()].filter((x) => !done.has(x));
  const waits = (x: Bar | Post): boolean =>
    waiting().some((o) => {
      if (o === x) return false;
      const next = 'run' in o ? frame.below(o).map((c) => c.rest) : [frame.foot(o)];
      return next.some((n) => n && ((n.on === 'bar' && n.bar === x) || (n.on === 'post' && n.post === x)));
    });
  for (let left = waiting(); left.length; left = waiting()) {
    const x = left.find((o) => !waits(o)) ?? left[0]!;
    done.add(x);
    if ('run' in x) {
      const { points, roofs: from } = onBars.get(x)!;
      const bed = frame.bed(x);
      if (bed) {
        if (bed === 'stacked') doubt('stacked', x.m.id);
        else {
          points.forEach((p) => pass(bed, p.force, from));
          meet('beam', x.m, bed, points.reduce((s, p) => s + p.force, 0)); // prettier-ignore
        }
        continue;
      }
      const rests = frame.below(x);
      const beam = solveBeam(x.run, rests.map((c) => c.t), { even: 0, points }); // prettier-ignore
      if (!beam) {
        doubt('loose', x.m.id);
        continue;
      }
      rests.forEach((c, i) => {
        pass(c.rest, beam.reactions[i]!, from);
        meet('beam', x.m, c.rest, beam.reactions[i]!);
        bearing(x.m, x.mat, x.width, c.rest, beam.reactions[i]!);
      });
      bent('beam', x, beam, from);
    } else {
      const { force, roofs: from } = onPosts.get(x)!;
      const rest = frame.foot(x);
      if (!rest) doubt('floats', x.m.id);
      else if (rest.on === 'sheet') doubt('roofSheet', x.m.id);
      else {
        pass(rest, force, from);
        meet('post', x.m, rest, force);
      }
      if (rest?.on === 'pile') standing.set(rest.id, (standing.get(rest.id) ?? 0) + Object.values(itemMass(x.m, find)).reduce((a, b) => a + b, 0)); // prettier-ignore
      if (rest?.on === 'bar') bearing(x.m, x.mat, Math.min(x.mat.width, x.mat.height), rest, force);
      sticks.push({ kind: 'post', b: null, m: x.m, mat: x.mat, turned: false, shared: false, beam: null, push: force, cos: 1, length: memberLength(x.m), roofs: from }); // prettier-ignore
    }
  }

  return {
    sticks: sticks.map(({ b: _, ...x }) => ({ ...x, pressed: pressed.get(x.m.id) ?? 0 })),
    meetings,
    ends: [...ends].map(([id, e]) => ({ id, ...e })),
    thrusts,
    standing,
    battenStep,
    doubts,
  };
}

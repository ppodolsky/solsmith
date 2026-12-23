import {
  footingSide,
  gradeOf,
  leastDepth,
  screwPile,
  TIMBER,
  type Allowed,
  type Ref,
  type Report,
  type Sag,
  type Section,
} from '@buildkit/norms';
import { solveBeam, type BeamResult } from './beam';
import { bladeBelow, memberFrame, memberLength } from './geometry';
import { isWood, type Material, type StickMaterial } from './materials';
import type { Box, FramingModel, LoadSite, Member } from './model';
import type { Regulated } from './regulated';
import type { Vec3 } from './vec3';
import { itemMass } from './weight';

/**
 * Whether a roof holds: the load goes from the rafters down through whatever they touch to posts,
 * piles, walls or a container, and every stick on the way is checked under the code of the site,
 * then the soil around screw piles. What cannot be judged from a model (clamps, joints, bracing) is
 * listed with the force it has to take, never passed over.
 */
export interface Verdict {
  /** `go`: all that was checked holds. `no`: something does not. `unclear`: not everything could be checked. */
  readonly state: 'go' | 'no' | 'unclear';
  readonly parts: readonly PartVerdict[];
  readonly doubts: readonly { readonly code: Doubt; readonly ids: readonly string[] }[];
  readonly asks: readonly Ask[];
  /** Screw piles or footings could be checked if the soil were known. */
  readonly wantsSoil: boolean;
}

export type PartKind = 'rafter' | 'beam' | 'post' | 'pile';
/** Of a pile: `soil` presses back on it, `pull` holds it down, `depth` of the blade. */
export type CheckKind = 'bending' | 'shear' | 'sag' | 'compression' | 'soil' | 'pull' | 'depth';

export interface Check {
  readonly kind: CheckKind;
  /** Of what is allowed: 1 is the limit. */
  readonly use: number;
  /** MPa; for `sag` the part of the span it goes down by: 200 for 1/200; kN on a pile, mm for `depth`. */
  readonly value: number;
  readonly allowed: number;
  readonly how: string;
  readonly ref: Ref;
}

/** All sticks of a kind and a size, by the one worst off. */
export interface PartVerdict {
  readonly kind: PartKind;
  readonly material: string;
  readonly count: number;
  /** The worst one. */
  readonly id: string;
  readonly use: number;
  readonly checks: readonly Check[];
  /** Its longest span, the free height of a post, or how deep the blade of a pile is, mm. */
  readonly span: number;
  /** When it fails: the smallest stick of the catalogue that would do under the same forces; null when none would. */
  readonly better?: string | null;
  /** When it fails: rafters no further apart than this, or supports of a beam, mm. */
  readonly closer?: number;
  /** When a pile fails: how long `better` has to be, and this one, mm, and how many would do instead of `count`. */
  readonly betterLength?: number;
  readonly longer?: number;
  readonly more?: number;
}

/**
 * `spread`: rafters lean on each other and nothing ties them, so they push the walls apart (this is
 * a no). The rest leave the verdict open. `loose`: rests on fewer than two things. `material`: not
 * timber, or a section or grade the code's tables do not have. `floats`: a post with nothing under
 * it. `soil`: peat or fill, which no table has. `stacked`: lies along another beam. `highTie`: ties sit too high to be reckoned with here.
 */
export type Doubt = 'spread' | 'bearers' | 'loose' | 'material' | 'floats' | 'soil' | 'stacked' | 'highTie';

/**
 * What is left to others, with the force on the worst one, kN. To choose by its strength: `shaft` of
 * a pile whose soil holds, a `footing`, `tie`, `joint`, `skin`; `frost` has to stay above the blades.
 * For an engineer: the rest; `pile` and `ground` when nothing here can tell.
 */
export interface Ask {
  readonly kind: 'pile' | 'ground' | 'box' | 'wall' | 'sway' | 'shaft' | 'frost' | 'footing' | 'tie' | 'joint' | 'skin';
  readonly count: number;
  readonly down: number;
  readonly up: number;
  /** Side of a square footing, or the depth of the blades, mm. */
  readonly size?: number;
}

type Find = (id: string) => Material | undefined;

const NO_BEARING: readonly Member['role'][] = ['batten', 'counterBatten', 'fascia', 'insulation', 'tie', 'rafter'];
const TOUCH = { over: 60, under: 30 } as const; // mm a stick may cut into, or hang over, what it lies on
const SIDE = 20; // mm
const FLAT = 0.02;

/** A stick that is not upright, seen from above: from `at` along `dir`. */
interface Bar {
  readonly m: Member;
  readonly mat: StickMaterial;
  readonly at: Vec3;
  readonly dir: { readonly x: number; readonly y: number };
  readonly run: number;
  /** Rise per mm of run. */
  readonly slope: number;
  readonly cos: number;
  /** Across, and square to it upwards. */
  readonly width: number;
  readonly height: number;
}
interface Post {
  readonly m: Member;
  readonly mat: StickMaterial;
  readonly head: Vec3;
  readonly foot: Vec3;
}

type Rest =
  | { readonly on: 'bar'; readonly bar: Bar; readonly s: number }
  | { readonly on: 'post'; readonly post: Post }
  | { readonly on: 'pile' | 'box' | 'wall' | 'ground'; readonly id: string }
  | { readonly on: 'peak' };
interface Contact {
  readonly t: number;
  readonly rest: Rest;
}

const isUpright = (m: Member): boolean => Math.abs(m.end.z - m.start.z) > 0.98 * memberLength(m);

function barOf(m: Member, mat: StickMaterial): Bar {
  const [a, b] = m.start.z <= m.end.z ? [m.start, m.end] : [m.end, m.start];
  const run = Math.hypot(b.x - a.x, b.y - a.y);
  const f = memberFrame(m);
  const edge = Math.abs(f.up.z) >= Math.abs(f.side.z);
  return {
    m,
    mat,
    at: a,
    dir: { x: (b.x - a.x) / run, y: (b.y - a.y) / run },
    run,
    slope: (b.z - a.z) / run,
    cos: run / memberLength(m),
    width: edge ? mat.width : mat.height,
    height: edge ? mat.height : mat.width,
  };
}
const axis = (b: Bar, t: number) => b.at.z + b.slope * t;
const under = (b: Bar, t: number) => axis(b, t) - b.height / 2 / b.cos;
const over = (b: Bar, t: number) => axis(b, t) + b.height / 2 / b.cos;
/** Along a bar and off its centre line. */
function locate(b: Bar, p: { x: number; y: number }): { t: number; off: number } {
  const [x, y] = [p.x - b.at.x, p.y - b.at.y];
  return { t: x * b.dir.x + y * b.dir.y, off: Math.abs(x * b.dir.y - y * b.dir.x) };
}
const touches = (gap: number) => gap > -TOUCH.over && gap < TOUCH.under;
const within = (t: number, b: Bar, by: number) => t > -by && t < b.run + by;
const clamp = (t: number, b: Bar) => Math.min(b.run, Math.max(0, t));

/** Finds what every stick rests on. */
class Frame {
  private readonly bars: Bar[] = [];
  private readonly posts: Post[] = [];
  private readonly boxes: readonly Box[];

  constructor(model: Pick<FramingModel, 'items'>, find: Find) {
    for (const m of model.items) {
      if (m.kind !== 'member') continue;
      const mat = find(m.material);
      if (mat?.kind !== 'stick' || memberLength(m) < 1) continue;
      if (isUpright(m)) {
        const [head, foot] = m.end.z > m.start.z ? [m.end, m.start] : [m.start, m.end];
        // short uprights are packing and cleats: they are beside the beams, not under them
        if (m.role !== 'stick' || memberLength(m) >= 1000) this.posts.push({ m, mat, head, foot });
      } else if (!NO_BEARING.includes(m.role)) this.bars.push(barOf(m, mat));
    }
    this.boxes = model.items.filter((i): i is Box => i.kind === 'box');
    // a ridge board between rafters carries nothing unless something holds it up
    for (const b of this.bars.filter((x) => x.m.role === 'ridge')) if (this.search(b).length < 2) this.bars.splice(this.bars.indexOf(b), 1);
  }

  /** Lies along what is under it, all the way: `wall` for the plates of a wall, `box` for a container. */
  bed(b: Bar): Rest | 'stacked' | null {
    const ends = [0.1 * b.run, 0.9 * b.run];
    const place = (t: number) => ({ x: b.at.x + b.dir.x * t, y: b.at.y + b.dir.y * t });
    const along = this.bars.filter((o) => o !== b && Math.abs(o.dir.x * b.dir.y - o.dir.y * b.dir.x) < 0.05);
    // the plates of a wall are pieced together, so each end may lie on another one
    const lying = ends.map((t) =>
      along.find((o) => {
        const p = locate(o, place(t));
        return within(p.t, o, SIDE) && p.off < (o.width + b.width) / 2 - 10 && touches(under(b, t) - over(o, p.t));
      }),
    );
    const [lower] = lying;
    if (lower && lying.every(Boolean))
      return lying.every((o) => o!.m.role === 'plate' && (this.isWall(o!) || this.bed(o!) !== null))
        ? { on: 'wall', id: lower.m.id }
        : 'stacked';
    if (Math.abs(b.slope) > FLAT) return null;
    for (const x of this.boxes) {
      if (!touches(under(b, 0) - (x.origin.z + x.size.z))) continue;
      const edge = (p: { x: number; y: number }) =>
        Math.min(...[p.x - x.origin.x, x.origin.x + x.size.x - p.x, p.y - x.origin.y, x.origin.y + x.size.y - p.y]);
      // only the rails and the corner fittings of a container bear; its roof sheet does not
      if (ends.every((t) => edge(place(t)) > -b.width && edge(place(t)) < 200)) return { on: 'box', id: x.id };
    }
    return null;
  }

  /** A plate on studs is the top of a wall. */
  isWall(b: Bar): boolean {
    if (b.m.role !== 'plate') return false;
    return this.posts.some((p) => {
      const { t, off } = locate(b, p.head);
      return p.m.role === 'stud' && off < b.width && within(t, b, SIDE) && touches(under(b, t) - p.head.z);
    });
  }

  private readonly found = new Map<Bar, readonly Contact[]>();
  /** Everything a bar rests on at a point, from its lower end up. */
  below(b: Bar): readonly Contact[] {
    const known = this.found.get(b) ?? this.search(b);
    this.found.set(b, known);
    return known;
  }
  private search(b: Bar): Contact[] {
    const found: Contact[] = [];
    for (const o of this.bars) {
      if (o === b) continue;
      const cross = b.dir.x * o.dir.y - b.dir.y * o.dir.x;
      if (Math.abs(cross) < 0.1) continue;
      const [x, y] = [o.at.x - b.at.x, o.at.y - b.at.y];
      const t = (x * o.dir.y - y * o.dir.x) / cross;
      const s = (x * b.dir.y - y * b.dir.x) / cross;
      if (!within(t, b, o.width / 2 + SIDE) || !within(s, o, b.width / 2 + SIDE)) continue;
      if (touches(under(b, t) - over(o, s)))
        found.push({ t: clamp(t, b), rest: this.isWall(o) ? { on: 'wall', id: o.m.id } : { on: 'bar', bar: o, s: clamp(s, o) } });
    }
    for (const p of this.posts) {
      const { t, off } = locate(b, p.head);
      if (off > b.width / 2 + 30 || !within(t, b, p.mat.width / 2 + SIDE) || !touches(under(b, t) - p.head.z)) continue;
      found.push({ t: clamp(t, b), rest: p.m.role === 'pile' ? { on: 'pile', id: p.m.id } : { on: 'post', post: p } });
    }
    for (const x of this.boxes) {
      const top = x.origin.z + x.size.z;
      for (const [k, from, size] of [
        ['x', x.origin.x, x.size.x],
        ['y', x.origin.y, x.size.y],
      ] as const)
        // prettier-ignore
        for (const line of [from, from + size]) {
          if (Math.abs(b.dir[k]) < 0.1) continue;
          const t = (line - b.at[k]) / b.dir[k];
          const other = k === 'x' ? 'y' : 'x';
          const p = b.at[other] + b.dir[other] * t;
          const inside = p > x.origin[other] - SIDE && p < x.origin[other] + x.size[other] + SIDE;
          if (inside && within(t, b, SIDE) && touches(under(b, t) - top)) found.push({ t: clamp(t, b), rest: { on: 'box', id: x.id } });
        }
    }
    // two things at one place are one support: the first, bars before posts
    const places: Contact[] = [];
    for (const c of found.sort((p, q) => p.t - q.t)) if (!places.length || c.t - places.at(-1)!.t > 80) places.push(c);
    return places;
  }

  /** What a post stands on; null when it hangs in the air. */
  foot(p: Post): Rest | null {
    const pile = this.posts.find(
      (o) => o.m.role === 'pile' && Math.hypot(o.head.x - p.foot.x, o.head.y - p.foot.y) < 200 && Math.abs(o.head.z - p.foot.z) < 100,
    );
    if (pile) return { on: 'pile', id: pile.m.id };
    for (const b of this.bars) {
      const { t, off } = locate(b, p.foot);
      if (off < b.width / 2 + 30 && within(t, b, SIDE) && touches(p.foot.z - over(b, t))) return { on: 'bar', bar: b, s: clamp(t, b) };
    }
    const box = this.boxes.find(
      (x) =>
        touches(p.foot.z - x.origin.z - x.size.z) &&
        p.foot.x > x.origin.x - SIDE &&
        p.foot.x < x.origin.x + x.size.x + SIDE &&
        p.foot.y > x.origin.y - SIDE &&
        p.foot.y < x.origin.y + x.size.y + SIDE,
    );
    if (box) return { on: 'box', id: box.id };
    return p.foot.z < 100 ? { on: 'ground', id: p.m.id } : null;
  }
}

/** A stick on the way of the load, with what 1 kPa on the roof does to it. */
interface Loaded {
  readonly kind: PartKind;
  readonly m: Member;
  readonly mat: StickMaterial;
  readonly section: Section;
  readonly beam: BeamResult | null;
  /** N along it. */
  readonly push: number;
  readonly cos: number;
  readonly length: number;
}

const W = (s: Section) => (s.width * s.height ** 2) / 6;
const I = (s: Section) => (s.width * s.height ** 3) / 12;

/** Judges what carries a roof or a canopy; null for other surfaces and while the site is not known. */
export function verdict(
  r: Regulated,
  report: Report,
  model: Pick<FramingModel, 'items'>,
  site: LoadSite,
  find: Find,
  catalogue: readonly Material[],
): Verdict | null {
  const [down, up] = (['down', 'up'] as const).map((k) => report.designs.find((d) => d.kind === k)?.value);
  if ((r.subject !== 'roof' && r.subject !== 'canopy') || down === undefined || up === undefined) return null;

  const doubts = new Map<Doubt, Set<string>>();
  const doubt = (code: Doubt, id?: string) => doubts.set(code, (doubts.get(code) ?? new Set()).add(id ?? ''));
  const members = new Map(model.items.flatMap((i) => (i.kind === 'member' ? [[i.id, i] as const] : [])));
  const frame = new Frame(model, find);
  const rafters = r.bearers.flatMap(({ id, width }) => {
    const m = members.get(id)!;
    const mat = find(m.material);
    return mat?.kind === 'stick' && !isUpright(m) ? [{ bar: barOf(m, mat), width }] : [];
  });
  if (!rafters.length) return { state: 'unclear', parts: [], doubts: [{ code: 'bearers', ids: [] }], asks: [], wantsSoil: false };
  const shared = rafters.length >= 3 && (r.spacing ?? Infinity) <= 610;

  // ---- what 1 kPa of plan does, from the rafters down
  const loaded: Loaded[] = [];
  const ends = new Map<string, { rest: 'pile' | 'box' | 'wall' | 'ground'; force: number }>();
  const onBars = new Map<Bar, { at: number; force: number }[]>();
  const onPosts = new Map<Post, number>();
  /** kg of the posts on every pile: the weight of the roof has everything else in it. */
  const standing = new Map<string, number>();
  const mass = (m: Member, mat: Material = find(m.material)!) => Object.values(itemMass(m, () => mat)).reduce((a, b) => a + b, 0);
  let [joint, tie] = [0, 0];
  const pass = (rest: Rest, force: number) => {
    if (rest.on === 'bar') onBars.set(rest.bar, [...(onBars.get(rest.bar) ?? []), { at: rest.s, force }]);
    else if (rest.on === 'post') onPosts.set(rest.post, (onPosts.get(rest.post) ?? 0) + force);
    else if (rest.on !== 'peak') ends.set(rest.id, { rest: rest.on, force: (ends.get(rest.id)?.force ?? 0) + force });
  };
  const sectionOf = (b: Bar, alike: boolean): Section => ({ width: b.width, height: b.height, shared: alike });
  const add = (kind: PartKind, b: Bar, beam: BeamResult | null, push: number, alike: boolean) =>
    loaded.push({ kind, m: b.m, mat: b.mat, section: sectionOf(b, alike), beam, push, cos: b.cos, length: memberLength(b.m) });

  const ties = model.items.flatMap((i) => {
    const mat = i.kind === 'member' && !isUpright(i) && Math.abs(i.start.z - i.end.z) < 50 ? find(i.material) : undefined;
    return i.kind === 'member' && mat?.kind === 'stick' ? [barOf(i, mat)] : [];
  });
  for (const { bar, width } of rafters) {
    const even = width / 1000; // N/mm for 1 kPa
    const bed = frame.bed(bar);
    if (bed) {
      if (bed === 'stacked') doubt('stacked', bar.m.id);
      else pass(bed, even * bar.run);
      continue;
    }
    const rests = [...frame.below(bar)];
    const top = { x: bar.at.x + bar.dir.x * bar.run, y: bar.at.y + bar.dir.y * bar.run };
    const mate = rafters.find(({ bar: o }) => {
      const far = { x: o.at.x + o.dir.x * o.run, y: o.at.y + o.dir.y * o.run };
      return o !== bar && o.dir.x * bar.dir.x + o.dir.y * bar.dir.y < -0.99 && Math.hypot(far.x - top.x, far.y - top.y) < 200;
    });
    let push = 0;
    const leans = !!mate && bar.slope > FLAT && rests.length > 0 && bar.run - rests.at(-1)!.t > 200;
    if (leans) rests.push({ t: bar.run, rest: { on: 'peak' } });
    const beam = solveBeam(bar.run, rests.map((c) => c.t), { even, points: [] }); // prettier-ignore
    if (!beam) {
      doubt('loose', bar.m.id);
      continue;
    }
    if (leans) {
      // two rafters against each other: the ridge only passes a push, all the weight goes down at the lower end
      const lift = beam.reactions.at(-1)!;
      const thrust = lift / bar.slope;
      push = thrust * bar.cos + even * bar.run * bar.slope * bar.cos;
      pass(rests[0]!.rest, lift);
      const low = under(bar, rests[0]!.t);
      const peak = axis(bar, bar.run);
      const own = ties.filter((x) => {
        const [a, b] = [locate(x, bar.at), locate(x, top)];
        const across = Math.abs(x.dir.x * bar.dir.x + x.dir.y * bar.dir.y) > 0.99;
        return across && a.off < 200 && b.off < 200 && within(b.t, x, 0) && axis(x, 0) < peak;
      });
      const height = Math.min(...own.map((x) => axis(x, 0))) - low;
      if (!own.length) doubt('spread', bar.m.id);
      else if (height > (peak - low) / 3) doubt('highTie', bar.m.id);
      tie = Math.max(tie, thrust);
    }
    rests.forEach((c, i) => {
      if (c.rest.on === 'peak') return;
      pass(c.rest, beam.reactions[i]!);
      joint = Math.max(joint, beam.reactions[i]!);
    });
    add('rafter', bar, beam, push, shared);
  }

  // every bar and post after all that rest on it
  const done = new Set<Bar | Post>();
  const waits = (x: Bar | Post): boolean =>
    [...onBars.keys(), ...onPosts.keys()].some((o) => {
      if (o === x || done.has(o)) return false;
      const next = 'run' in o ? frame.below(o).map((c) => c.rest) : [frame.foot(o)];
      return next.some((n) => n && ((n.on === 'bar' && n.bar === x) || (n.on === 'post' && n.post === x)));
    });
  for (;;) {
    const left = [...onBars.keys(), ...onPosts.keys()].filter((x) => !done.has(x));
    if (!left.length) break;
    const x = left.find((o) => !waits(o)) ?? left[0]!;
    done.add(x);
    if ('run' in x) {
      const points = onBars.get(x)!;
      const bed = frame.bed(x);
      if (bed) {
        if (bed === 'stacked') doubt('stacked', x.m.id);
        else points.forEach((p) => pass(bed, p.force)); // prettier-ignore
        continue;
      }
      const rests = frame.below(x);
      const beam = solveBeam(x.run, rests.map((c) => c.t), { even: 0, points }); // prettier-ignore
      if (!beam) {
        doubt('loose', x.m.id);
        continue;
      }
      rests.forEach((c, i) => pass(c.rest, beam.reactions[i]!));
      add('beam', x, beam, 0, false);
    } else {
      const force = onPosts.get(x)!;
      const rest = frame.foot(x);
      if (rest) pass(rest, force);
      else doubt('floats', x.m.id);
      if (rest?.on === 'pile') standing.set(rest.id, (standing.get(rest.id) ?? 0) + mass(x.m));
      const { width, height } = x.mat;
      const length = memberLength(x.m);
      loaded.push({ kind: 'post', m: x.m, mat: x.mat, section: { width, height, shared: false }, beam: null, push: force, cos: 1, length });
    }
  }

  // ---- against what the code allows
  const load = (kind: Report['loads'][number]['kind']) => Math.abs(report.loads.find((l) => l.kind === kind)?.value ?? 0);
  // the windward edge gets more of the wind than an even share; 1.5 is as high as its factor goes
  const windy = 1 + (report.uneven - 1) * Math.min(1, (1.5 * load('windDown')) / down);
  const most = Math.max(down * windy, -up * report.uneven);
  const code = TIMBER[site.code];
  const grade = gradeOf(site.code, site.timber);
  const q = { dead: load('dead'), snow: Math.max(load('snow'), load('drift')) };
  const deadShare = Math.min(1, (1.4 * q.dead) / down);

  const checksOf = (x: Loaded, s: Section): Check[] | null => {
    const can = code.resist(s, grade, deadShare);
    if (!can) return null;
    const out: Check[] = [];
    const stress = (kind: CheckKind, value: number, a: Allowed, also = 0) =>
      out.push({ kind, use: value / a.value + also, value, allowed: a.value, how: a.how, ref: a.ref });
    const area = s.width * s.height;
    if (!x.beam) {
      const side = Math.min(s.width, s.height);
      stress('compression', (x.push * most) / area, can.compression(x.length, side));
      return out;
    }
    const span = Math.max(...x.beam.spans.map((p) => p.span));
    const squeeze = x.push ? (x.push * most) / area / can.compression(span / x.cos, s.height).value : 0;
    stress('bending', (x.beam.moment * most) / W(s), can.bending, squeeze);
    stress('shear', (1.5 * x.beam.shear * x.cos * most) / area, can.shear);
    const sags = code.sag(s, grade, q).flatMap((c: Sag) =>
      x.beam!.spans.map((p): Check => {
        // square to a sloped stick the load is cos² of itself, on a length 1/cos longer
        const part = (p.bend * c.load) / (c.e * I(s)) / x.cos / p.span;
        const limit = c.limit(p.span / x.cos);
        return { kind: 'sag', use: part * limit, value: 1 / part, allowed: limit, how: c.how, ref: c.ref };
      }),
    );
    if (sags.length) out.push(sags.reduce((a, b) => (b.use > a.use ? b : a)));
    return out;
  };
  const worstOf = (checks: readonly Check[]) => Math.max(...checks.map((c) => c.use));

  const groups = new Map<string, { x: Loaded; checks: Check[]; count: number }>();
  for (const x of loaded) {
    const checks = isWood(x.mat) && !x.mat.profile ? checksOf(x, x.section) : null;
    if (!checks) {
      doubt('material', x.m.id);
      continue;
    }
    const key = `${x.kind} ${x.m.material}`;
    const old = groups.get(key);
    if (!old || worstOf(checks) > worstOf(old.checks)) groups.set(key, { x, checks, count: (old?.count ?? 0) + 1 });
    else old.count++;
  }
  const better = (x: Loaded): string | null => {
    const fits = catalogue
      .filter((m): m is StickMaterial => m.kind === 'stick' && isWood(m) && !m.pile && !m.profile && m.width >= 38)
      // a tall thin beam falls over; rafters are held by what lies on them
      .filter((m) => (x.kind === 'rafter' ? m.height >= x.section.height : m.height <= 3.5 * m.width))
      .sort((a, b) => a.width * a.height - b.width * b.height);
    const ok = fits.find((m) => {
      const checks = checksOf(x, { ...x.section, width: m.width, height: m.height });
      return checks && worstOf(checks) <= 1;
    });
    return ok?.id ?? null;
  };
  /** Halving the strip of a rafter halves everything; bending goes with the square of a span, sag with its cube. */
  const closer = (x: Loaded, checks: readonly Check[], span: number): { closer?: number } => {
    if (x.kind === 'rafter') return r.spacing ? { closer: r.spacing / worstOf(checks) } : {};
    if (x.kind === 'post') return {};
    const power: Partial<Record<CheckKind, number>> = { bending: 1 / 2, sag: 1 / 3 };
    return { closer: span / Math.max(1, ...checks.map((c) => c.use ** (power[c.kind] ?? 1))) };
  };
  const order: readonly PartKind[] = ['rafter', 'beam', 'post'];
  const parts = [...groups.values()]
    .map(({ x, checks, count }): PartVerdict => {
      const use = worstOf(checks);
      const span = x.beam ? Math.max(...x.beam.spans.map((p) => p.length)) / x.cos : x.length;
      return {
        kind: x.kind,
        material: x.m.material,
        count,
        id: x.m.id,
        use,
        checks,
        span,
        ...(use > 1 ? { better: better(x), ...closer(x, checks, span) } : {}),
      };
    })
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.use - a.use);

  // ---- piles in the soil
  const kN = (perKPa: number) => ({ down: (perKPa * most) / 1000, up: (perKPa * -up * report.uneven) / 1000 });
  const { soil } = site;
  const piles = [...ends].flatMap(([id, e]) => {
    const m = members.get(id);
    const mat = m && find(m.material);
    return e.rest === 'pile' && mat?.kind === 'stick' ? [{ m: m!, mat, ...kN(e.force) }] : [];
  });
  type Pile = (typeof piles)[number];
  /** Of a pile as it is, or `longer` by so many mm, or of another size. */
  const inSoil = ({ m, mat: own, down, up }: Pile, mat = own, longer = 0): { depth: number; checks: Check[] } | null => {
    const below = bladeBelow(m, mat);
    if (!soil || soil === 'bad' || below === null) return null;
    const depth = below + longer - Math.max(m.start.z, m.end.z);
    const blade = mat.pile!.helix!.diameter;
    const weight = ((mass(m, mat) * (1 + longer / memberLength(m)) + (standing.get(m.id) ?? 0)) * 9.81) / 1000;
    const pull = up - 0.9 * weight;
    const pile = { blade: blade / 1000, shaft: mat.width / 1000, depth: depth / 1000, count: piles.length, pulled: pull > 0 };
    const can = screwPile(site.code, soil, pile);
    if (!can) return null;
    const least = leastDepth(soil, blade);
    const against = (kind: CheckKind, value: number, c: typeof can.down): Check => ({ kind, use: value / c.value, value, allowed: c.value, how: c.how, ref: c.ref }); // prettier-ignore
    return {
      depth,
      checks: [
        against('soil', down + 1.1 * weight, can.down),
        ...(pull > 0 ? [against('pull', pull, can.up)] : []),
        { kind: 'depth', use: least / depth, value: depth, allowed: least, how: '', ref: { doc: 'sp24', clause: '7.2.10' } },
      ],
    };
  };
  const judged = piles.flatMap((p) => {
    const now = inSoil(p);
    return now ? [{ p, ...now, use: worstOf(now.checks) }] : [];
  });
  for (const material of new Set(judged.map((j) => j.p.m.material))) {
    const alike = judged.filter((j) => j.p.m.material === material);
    const { p, checks, depth, use } = alike.reduce((a, b) => (b.use > a.use ? b : a));
    const holds = (mat: StickMaterial, longer: number) => {
      const then = inSoil(p, mat, longer);
      return !!then && worstOf(then.checks) <= 1;
    };
    const wider = catalogue
      .filter((m): m is StickMaterial => m.kind === 'stick' && (m.pile?.helix?.diameter ?? 0) > p.mat.pile!.helix!.diameter)
      .sort((a, b) => a.pile!.helix!.diameter - b.pile!.helix!.diameter || a.width - b.width);
    const length = memberLength(p.m);
    /** The shortest one that holds; much longer ones ask for a machine. */
    const enough = (mat: StickMaterial) => [length, ...mat.stock].find((l) => l >= length && l <= length + 3000 && holds(mat, l - length));
    const longer = enough(p.mat);
    const better = wider.find((m) => enough(m));
    const strength = Math.max(...checks.filter((c) => c.kind !== 'depth').map((c) => c.use));
    parts.push({
      kind: 'pile',
      material,
      count: alike.length,
      id: p.m.id,
      use,
      checks,
      span: depth,
      ...(use > 1
        ? {
            better: better?.id ?? null,
            ...(better ? { betterLength: enough(better) } : {}),
            ...(longer ? { longer } : {}),
            ...(strength > 1 && strength === use ? { more: Math.ceil(alike.length * strength) } : {}),
          }
        : {}),
    });
  }
  const open = piles.filter((p) => !judged.some((j) => j.p === p));
  if (soil === 'bad' && piles.length) doubt('soil');

  // ---- what is left to others
  const asks: Ask[] = [];
  const worst = (list: readonly { down: number; up: number }[]) => list.reduce((a, b) => (b.down > a.down ? b : a));
  if (open.length) asks.push({ kind: 'pile', count: open.length, down: worst(open).down, up: worst(open).up });
  if (judged.length) {
    const { down, up } = worst(judged.map((j) => j.p));
    asks.push({ kind: 'shaft', count: judged.length, down, up });
    asks.push({ kind: 'frost', count: judged.length, down: 0, up: 0, size: Math.min(...judged.map((j) => j.depth)) });
  }
  for (const kind of ['ground', 'box', 'wall'] as const) {
    const forces = [...ends.values()].filter((e) => e.rest === kind).map((e) => e.force);
    const footing = kind === 'ground' && forces.length && soil ? footingSide(site.code, soil, kN(Math.max(...forces)).down) : null;
    if (footing) asks.push({ kind: 'footing', count: forces.length, ...kN(Math.max(...forces)), size: Math.ceil(footing.side * 20) * 50 });
    else if (forces.length)
      asks.push({ kind, count: forces.length, ...kN(kind === 'wall' ? forces.reduce((a, b) => a + b) : Math.max(...forces)) });
  }
  if (tie) asks.push({ kind: 'tie', count: 0, ...kN(tie) });
  if (joint) asks.push({ kind: 'joint', count: 0, ...kN(joint) });
  if (onPosts.size) asks.push({ kind: 'sway', count: 0, down: 0, up: 0 });
  asks.push({ kind: 'skin', count: 0, down, up: -(report.designs.find((d) => d.kind === 'edge')?.value ?? up) });

  const failed = parts.some((p) => p.use > 1) || doubts.has('spread');
  return {
    state: failed ? 'no' : doubts.size ? 'unclear' : 'go',
    parts,
    doubts: [...doubts].map(([c, ids]) => ({ code: c, ids: [...ids].filter(Boolean) })),
    asks,
    wantsSoil: !soil && (piles.some((p) => p.mat.pile?.helix) || [...ends.values()].some((e) => e.rest === 'ground')),
  };
}

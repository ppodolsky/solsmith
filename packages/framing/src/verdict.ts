import {
  boltPasses,
  crushing,
  frostDepth,
  gradeOf,
  screwHolds,
  SCREWS,
  steel,
  TIMBER,
  underFooting,
  type Allowed,
  type CodeId,
  type Ref,
  type Report,
  type Sag,
} from '@buildkit/norms';
import { solveBeam, type BeamResult } from './beam';
import {
  barOf,
  FLAT,
  Frame,
  isUpright,
  locate,
  over,
  SIDE,
  axis,
  under,
  within,
  type Bar,
  type Find,
  type Post,
  type Rest,
} from './bearing';
import { memberLength } from './geometry';
import { containerKind } from './iso-container';
import { isWood, substanceOf, type Material, type StickMaterial } from './materials';
import type { Box, FramingModel, LoadSite, Member } from './model';
import { checkPile, type PileLoad } from './pile-check';
import type { Regulated } from './regulated';
import { shapeOf } from './shape';
import { itemMass } from './weight';

/**
 * Whether a roof holds: the load goes from the battens and rafters down through whatever they touch
 * to posts, piles, walls or a container, and all of it is checked under the code of the site, down
 * to the soil and its frost. Joints and footings are not in the model, so what they need is worked
 * out instead. The little that cannot be is listed with the force it has to take, never passed over.
 */
export interface Verdict {
  /** `go`: all that was checked holds. `no`: something does not. `unclear`: not everything could be checked. */
  readonly state: 'go' | 'no' | 'unclear';
  readonly parts: readonly PartVerdict[];
  readonly doubts: readonly { readonly code: Doubt; readonly ids: readonly string[] }[];
  readonly needs: readonly Need[];
  readonly asks: readonly Ask[];
  /** What the site has to tell before the rest can be checked. */
  readonly wants: readonly ('soil' | 'frost')[];
}

export type PartKind = 'batten' | 'rafter' | 'beam' | 'post' | 'stud' | 'wall' | 'pile' | 'box';
/**
 * `crushing`: where a stick lies on another. Of a pile: `soil` presses back on it, `pull` holds it
 * down against wind and `heave` against frost, `depth` and `frost` say how deep the blade has to be,
 * `shaft`, `blade` and `side` are its own steel. Of a container: a `corner` post, its `wall`, `sway`.
 * `rack`: wind pushes the walls of a house over in their own plane.
 */
export type CheckKind =
  | 'bending'
  | 'shear'
  | 'sag'
  | 'compression'
  | 'crushing'
  | 'soil'
  | 'pull'
  | 'depth'
  | 'frost'
  | 'heave'
  | 'shaft'
  | 'blade'
  | 'side'
  | 'corner'
  | 'wall'
  | 'sway'
  | 'rack';

export interface Check {
  readonly kind: CheckKind;
  /** Of what is allowed: 1 is the limit. */
  readonly use: number;
  /** MPa of a stick; for `sag` the part of the span it goes down by: 200 for 1/200; mm of depths; else kN, for `wall` and `rack` per m. */
  readonly value: number;
  readonly allowed: number;
  readonly how: string;
  readonly ref: Ref;
}

/** All parts of a kind and a size, by the one worst off. */
export interface PartVerdict {
  readonly kind: PartKind;
  /** Empty for a container and for walls as a whole. */
  readonly material: string;
  readonly count: number;
  /** The worst one. */
  readonly id: string;
  readonly use: number;
  readonly checks: readonly Check[];
  /** Its longest span, the free height of a post, or how deep the blade of a pile is, mm. */
  readonly span: number;
  /** When it fails: the smallest one of the catalogue that would do under the same forces; null when none would. */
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
 * a no). The rest leave the verdict open. `loose`: rests on fewer than two things. `material`: a
 * section or grade the code's tables do not have. `floats`: a post with nothing under it. `soil`:
 * peat or fill, which no table has. `stacked`: lies along another beam. `highTie`: ties sit too high
 * to be reckoned with here.
 */
export type Doubt = 'spread' | 'bearers' | 'loose' | 'material' | 'floats' | 'soil' | 'stacked' | 'highTie';

/**
 * What the model does not show and what it has to be, for the worst place; forces in kN, for `sheet`
 * in kPa. `screws`: rafters to beams; `battens` to rafters; `straps`: beams to posts; `clamps` of a
 * container; `ties` to rafters; `braces` between posts; square `footing` under posts and `corner` of a
 * container; `strip` under walls; `sheet`: roofing.
 */
export interface Need {
  readonly kind: 'screws' | 'battens' | 'straps' | 'clamps' | 'ties' | 'braces' | 'footing' | 'corner' | 'strip' | 'sheet';
  readonly down: number;
  readonly up: number;
  /** Screws or bolts in each place, clamps in all. */
  readonly pieces?: number;
  /** Side of a footing, width of a strip, or how far apart sheets are held, mm. */
  readonly size?: number;
  /** How deep a footing goes, mm; left out when frost is not known. */
  readonly deep?: number;
}

/** What only an engineer can confirm, with the force on the worst one, kN. */
export interface Ask {
  readonly kind: 'pile' | 'ground' | 'box' | 'wall' | 'sway';
  readonly count: number;
  readonly down: number;
  readonly up: number;
}

/** A stick on the way of the load, with what 1 kPa on the roof does to it. */
interface Loaded {
  readonly kind: PartKind;
  readonly m: Member;
  readonly mat: StickMaterial;
  /** Lies on its side. */
  readonly turned: boolean;
  /** One of three or more alike. */
  readonly shared: boolean;
  readonly beam: BeamResult | null;
  /** N along it. */
  readonly push: number;
  readonly cos: number;
  readonly length: number;
  /** Only bent by wind on a wall: how it sags is not checked. */
  readonly stiff?: boolean;
}

/** ISO 1496-1: 848 kN on a corner post in the stacking test, 150 kN on a frame from the side; 1.8 and 1.5 are kept in hand. */
const CORNER = 848 / 1.8;
const RACK = 150 / 1.5;
/** kN per m its side wall bears as a column: steel 1.6 mm, folds 36 mm deep, 2.4 m high; EN 1993-1-1, 6.3.1, curve c, fy 235. */
const BOX_WALL = 80;
/** Its rating, ISO 668, t. */
export const FULL_CONTAINER = 30.48;
/** What a code makes of the wind of its map when designing; the American map has it already. */
const WIND: Readonly<Record<CodeId, number>> = { ru: 1.4, eu: 1.5, us: 1, ca: 1.4 };
/** kN per m a wall sheathed with 9 mm boards or thicker takes along itself: 240 lb per ft, 0.92 for spruce; nails every 150 mm. That is for wind without its factor. */
const SHEATHED = (240 * 0.92 * 14.5939) / 1000;
const BOTH_WALLS = 1.3; // pushed on one side and pulled on the other, against the worse of the two
const RAIL = 60; // mm, its top side rail
const WALL_WEIGHT = 2; // kN per m of a timber wall one storey high
const UNEVEN = 1.5; // between the studs of a wall, the corners of a container, or piles pushed from the side
const HALF = Math.SQRT1_2; // two braces at 45° take a push

const most = <T>(list: readonly T[], of: (t: T) => number): T => list.reduce((a, b) => (of(b) > of(a) ? b : a));
const worstOf = (checks: readonly Check[]) => Math.max(...checks.map((c) => c.use));
const roundUp = (mm: number, step = 50) => Math.ceil(mm / step - 1e-6) * step;

/** Judges what carries a roof or a canopy; null for other surfaces and while the site is not known. */
export function verdict(
  r: Regulated,
  report: Report,
  model: Pick<FramingModel, 'items'>,
  site: LoadSite,
  find: Find,
  catalogue: readonly Material[],
  /** Wind on the walls of the building, kPa, safety factors included. */
  wallWind = 0,
): Verdict | null {
  const margin = 1 + (site.margin ?? 0);
  const [down, up, edge] = (['down', 'up', 'edge'] as const).map((k) => {
    const value = report.designs.find((d) => d.kind === k)?.value;
    return value === undefined ? undefined : value * margin;
  });
  if ((r.subject !== 'roof' && r.subject !== 'canopy') || down === undefined || up === undefined) return null;

  const doubts = new Map<Doubt, Set<string>>();
  const doubt = (code: Doubt, id?: string) => doubts.set(code, (doubts.get(code) ?? new Set()).add(id ?? ''));
  const members = new Map(model.items.flatMap((i) => (i.kind === 'member' ? [[i.id, i] as const] : [])));
  const bars = (role: Member['role']): Bar[] =>
    [...members.values()].flatMap((m) => {
      const mat = m.role === role && !isUpright(m) && memberLength(m) > 1 ? find(m.material) : undefined;
      return mat?.kind === 'stick' ? [barOf(m, mat)] : [];
    });
  const frame = new Frame(model, find);
  const rafters = r.bearers.flatMap(({ id, width }) => {
    const m = members.get(id)!;
    const mat = find(m.material);
    return mat?.kind === 'stick' && !isUpright(m) ? [{ bar: barOf(m, mat), width }] : [];
  });
  if (!rafters.length) return { state: 'unclear', parts: [], doubts: [{ code: 'bearers', ids: [] }], needs: [], asks: [], wants: [] };
  const shared = rafters.length >= 3 && (r.spacing ?? Infinity) <= 610;

  // ---- what 1 kPa of plan does, from the battens down
  const loaded: Loaded[] = [];
  const ends = new Map<string, { rest: 'pile' | 'box' | 'wall' | 'ground'; force: number }>();
  const onBars = new Map<Bar, { at: number; force: number }[]>();
  const onPosts = new Map<Post, number>();
  /** kg of the posts on every pile: the weight of the roof has everything else in it. */
  const standing = new Map<string, number>();
  /** N per mm² where the end of a stick lies on something, by the upper stick. */
  const pressed = new Map<string, number>();
  const thrusts: { force: number; thinner: number; thicker: number }[] = [];
  let [joint, strap] = [0, 0];

  const pass = (rest: Rest, force: number) => {
    if (rest.on === 'bar') onBars.set(rest.bar, [...(onBars.get(rest.bar) ?? []), { at: rest.s, force }]);
    else if (rest.on === 'post') onPosts.set(rest.post, (onPosts.get(rest.post) ?? 0) + force);
    else if (rest.on !== 'peak') ends.set(rest.id, { rest: rest.on, force: (ends.get(rest.id)?.force ?? 0) + force });
  };
  /** Side of what a stick lies on, across it. */
  const widthOf = (rest: Rest): number => {
    if (rest.on === 'bar') return rest.bar.width;
    if (rest.on === 'post') return rest.post.mat.width;
    const m = rest.on === 'peak' ? undefined : members.get(rest.id);
    const mat = m && find(m.material);
    return rest.on === 'box' ? RAIL : (m?.cap ?? (mat?.kind === 'stick' ? Math.max(mat.width, mat.height) : Infinity));
  };
  const press = (id: string, width: number, rest: Rest, force: number) => {
    const other = widthOf(rest);
    // the Eurocode lets 30 mm of the grain past a support help
    const area = site.code === 'eu' ? Math.min((width + 30) * other, (other + 30) * width) : width * other;
    pressed.set(id, Math.max(pressed.get(id) ?? 0, force / area));
  };
  const add = (kind: PartKind, b: Bar, beam: BeamResult | null, push: number, alike: boolean, stiff = false) =>
    loaded.push({
      kind,
      m: b.m,
      mat: b.mat,
      turned: b.width !== b.mat.width,
      shared: alike,
      beam,
      push,
      cos: b.cos,
      length: memberLength(b.m),
      stiff,
    });

  // battens over the rafters: a row takes the strip up to the next one
  const rows = bars('batten')
    .map((bar) => {
      const crossed = rafters.flatMap(({ bar: o }) => {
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
  let battenStep = 0;
  for (const { bar, line, off } of rows) {
    const gaps = rows
      .filter((o) => Math.abs(o.bar.dir.x * bar.dir.y - o.bar.dir.y * bar.dir.x) < 0.05)
      .map((o) => (o.bar.dir.x * bar.dir.x + o.bar.dir.y * bar.dir.y > 0 ? 1 : -1) * o.off - off);
    const next = (sign: 1 | -1) => Math.min(...gaps.filter((g) => g * sign > 20).map(Math.abs));
    const [a, b] = [next(1), next(-1)].map((g) => (g < 1000 ? g : 0)) as [number, number];
    const step = (a + b) / (a && b ? 2 : 1);
    if (!step) continue;
    battenStep = Math.max(battenStep, step / bar.cos);
    add('batten', bar, solveBeam(bar.run, line, { even: step / 1000, points: [] }), 0, false);
  }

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
      const sides = [bar.width, own[0]?.width ?? bar.width];
      thrusts.push({ force: thrust, thinner: Math.min(...sides), thicker: Math.max(...sides) });
    }
    rests.forEach((c, i) => {
      if (c.rest.on === 'peak') return;
      const force = beam.reactions[i]!;
      pass(c.rest, force);
      press(bar.m.id, bar.width, c.rest, leans && i === 0 ? force + beam.reactions.at(-1)! : force);
      joint = Math.max(joint, force);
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
      rests.forEach((c, i) => {
        pass(c.rest, beam.reactions[i]!);
        press(x.m.id, x.width, c.rest, beam.reactions[i]!);
        if (c.rest.on === 'post' || c.rest.on === 'pile') strap = Math.max(strap, beam.reactions[i]!);
      });
      add('beam', x, beam, 0, false);
    } else {
      const force = onPosts.get(x)!;
      const rest = frame.foot(x);
      if (rest) pass(rest, force);
      else doubt('floats', x.m.id);
      if (rest?.on === 'pile')
        standing.set(rest.id, (standing.get(rest.id) ?? 0) + Object.values(itemMass(x.m, find)).reduce((a, b) => a + b, 0));
      if (rest?.on === 'bar') press(x.m.id, Math.min(x.mat.width, x.mat.height), rest, force);
      loaded.push({
        kind: 'post',
        m: x.m,
        mat: x.mat,
        turned: false,
        shared: false,
        beam: null,
        push: force,
        cos: 1,
        length: memberLength(x.m),
      });
    }
  }

  // ---- how much of it there is
  const load = (kind: Report['loads'][number]['kind']) => Math.abs(report.loads.find((l) => l.kind === kind)?.value ?? 0);
  // the windward edge gets more of the wind than an even share; 1.5 is as high as its factor goes
  const windy = 1 + (report.uneven - 1) * Math.min(1, (1.5 * margin * load('windDown')) / down);
  const press1 = Math.max(down * windy, -up * report.uneven);
  const kN = (perKPa: number) => ({ down: (perKPa * press1) / 1000, up: (perKPa * -up * report.uneven) / 1000 });
  /** kN the wind pushes the roof sideways: what of its pull is level, and a little for rubbing along it. */
  const sideways =
    (WIND[site.code] *
      margin *
      Math.max(load('windDown'), load('windUp')) *
      r.plan *
      (Math.sin((r.surface.slope * Math.PI) / 180) + 0.04)) /
    Math.cos((r.surface.slope * Math.PI) / 180);

  // ---- walls: every stud with its share of the roof and of the wind
  const restsOf = (kind: 'box' | 'wall' | 'ground' | 'pile') =>
    [...ends].filter(([, e]) => e.rest === kind).map(([id, e]) => ({ id, force: e.force }));
  const plates = restsOf('wall').flatMap(({ id, force }) => {
    const m = members.get(id);
    const mat = m && find(m.material);
    return mat?.kind === 'stick' ? [{ bar: barOf(m!, mat), force }] : [];
  });
  const clad = model.items.some((i) => i.kind === 'panel' && i.role === 'sheathing');
  const wallLoad = plates.reduce((s, p) => s + p.force, 0);
  const wallRun = plates.reduce((s, p) => s + p.bar.run, 0);
  if (plates.length) {
    const near = (x: number, y: number, z: number) =>
      plates.some(({ bar }) => {
        const { t, off } = locate(bar, { x, y });
        return off < bar.width && within(t, bar, bar.width) && z < axis(bar, 0) && z > axis(bar, 0) - 300;
      });
    const studs = [...members.values()].flatMap((m) => {
      const mat = m.role === 'stud' && isUpright(m) && memberLength(m) >= 1500 ? find(m.material) : undefined;
      const head = m.end.z > m.start.z ? m.end : m.start;
      return mat?.kind === 'stick' && near(head.x, head.y, head.z) ? [{ m, mat }] : [];
    });
    for (const { m, mat } of studs) {
      const length = memberLength(m);
      const beam = solveBeam(length, [0, length], { even: (wallWind * margin * wallRun) / studs.length / 1000 / press1, points: [] });
      const push = (wallLoad / studs.length) * UNEVEN;
      // sheets keep a stud from bending along the wall
      if (clad)
        loaded.push({ kind: 'stud', m, mat, turned: mat.width > mat.height, shared: true, beam, push, cos: 1, length, stiff: true });
      else loaded.push({ kind: 'stud', m, mat, turned: mat.width > mat.height, shared: true, beam: null, push, cos: 1, length });
    }
    // over an opening the header carries what the plate above it brings
    const headers = bars('header');
    for (const b of headers) {
      const plies = headers.filter((o) => Math.abs(o.dir.x * b.dir.x + o.dir.y * b.dir.y) > 0.99 && locate(o, b.at).off < 200 && Math.abs(locate(o, b.at).t) < 200 && Math.abs(axis(o, 0) - axis(b, 0)) < 50); // prettier-ignore
      const beam = solveBeam(b.run, [0, b.run], { even: (wallLoad / wallRun) / plies.length, points: [] }); // prettier-ignore
      add('beam', b, beam, 0, false);
    }
  }

  // ---- against what the code allows
  const code = TIMBER[site.code];
  const grade = gradeOf(site.code, site.timber);
  const metal = steel(site.code);
  const q = { dead: load('dead') * margin, snow: Math.max(load('snow'), load('drift')) * margin };
  const deadShare = Math.min(1, (1.4 * q.dead) / down);
  const crush = crushing(site.code, grade);

  const checksOf = (x: Loaded, mat = x.mat): Check[] | null => {
    const wood = isWood(mat) && !mat.profile;
    if (!wood && substanceOf(mat) !== 'steel') return null;
    const [width, height] = x.turned ? [mat.height, mat.width] : [mat.width, mat.height];
    const s = { width, height, shared: x.shared };
    const timber = wood ? code.resist(s, grade, deadShare) : null;
    if (wood && !timber) return null;
    const can = timber ?? metal;
    const shape = shapeOf(mat, x.turned);
    const out: Check[] = [];
    const stress = (kind: CheckKind, value: number, a: Allowed, also = 0) =>
      out.push({ kind, use: value / a.value + also, value, allowed: a.value, how: a.how, ref: a.ref });
    const column = (length: number, any: boolean) =>
      timber
        ? timber.compression(length, any ? Math.min(width, height) : height)
        : metal.compression(length / (any ? shape.rMin : shape.r));
    const flat = pressed.get(x.m.id);
    if (flat && wood) stress('crushing', (flat * press1 * x.mat.width) / mat.width, crush);
    if (!x.beam) {
      stress('compression', (x.push * press1) / shape.area, column(x.length, true));
      return out;
    }
    const span = Math.max(...x.beam.spans.map((p) => p.span));
    const squeeze = x.push ? (x.push * press1) / shape.area / column(span / x.cos, false).value : 0;
    stress('bending', (x.beam.moment * press1) / shape.W, can.bending, squeeze);
    stress('shear', (x.beam.shear * x.cos * press1) / (wood ? shape.area / 1.5 : shape.web), can.shear);
    const sags = (x.stiff ? [] : code.sag(s, grade, q)).flatMap((c: Sag) =>
      x.beam!.spans.map((p): Check => {
        // square to a sloped stick the load is cos² of itself, on a length 1/cos longer
        const part = (p.bend * c.load) / ((wood ? c.e : metal.e) * shape.I) / x.cos / p.span;
        const limit = c.limit(p.span / x.cos);
        return { kind: 'sag', use: part * limit, value: 1 / part, allowed: limit, how: c.how, ref: c.ref };
      }),
    );
    if (sags.length) out.push(most(sags, (c) => c.use));
    return out;
  };

  const groups = new Map<string, { x: Loaded; checks: Check[]; count: number }>();
  let boards = false;
  for (const x of loaded) {
    const checks = checksOf(x);
    if (!checks) {
      // thin boards are not in the tables of every code: roofing makers give the spans of theirs
      if (x.kind === 'batten') boards = true;
      else doubt('material', x.m.id);
      continue;
    }
    const key = `${x.kind} ${x.m.material}`;
    const old = groups.get(key);
    if (!old || worstOf(checks) > worstOf(old.checks)) groups.set(key, { x, checks, count: (old?.count ?? 0) + 1 });
    else old.count++;
  }
  const better = (x: Loaded): string | null => {
    const fits = catalogue
      .filter(
        (m): m is StickMaterial =>
          m.kind === 'stick' && !m.pile && substanceOf(m) === substanceOf(x.mat) && m.profile?.shape === x.mat.profile?.shape,
      )
      // a tall thin beam falls over; rafters are held by what lies on them
      .filter((m) => {
        if (!isWood(m)) return true;
        if (x.kind === 'batten') return m.width <= 100 && m.height <= 100;
        return m.width >= 38 && (x.kind === 'rafter' || x.kind === 'stud' ? m.height >= x.mat.height : m.height <= 3.5 * m.width);
      })
      .sort((a, b) => a.width * a.height - b.width * b.height);
    return fits.find((m) => {
      const checks = checksOf(x, m);
      return checks && worstOf(checks) <= 1;
    })?.id ?? null; // prettier-ignore
  };
  /** Halving the strip of a rafter halves everything; bending goes with the square of a span, sag with its cube. */
  const closer = (x: Loaded, checks: readonly Check[], span: number): { closer?: number } => {
    if (x.kind === 'rafter') return r.spacing ? { closer: r.spacing / worstOf(checks) } : {};
    if (x.kind !== 'beam') return {};
    const power: Partial<Record<CheckKind, number>> = { bending: 1 / 2, sag: 1 / 3 };
    return { closer: span / Math.max(1, ...checks.map((c) => c.use ** (power[c.kind] ?? 1))) };
  };
  const parts = [...groups.values()].map(({ x, checks, count }): PartVerdict => {
    const use = worstOf(checks);
    const span = x.beam && x.kind !== 'stud' ? Math.max(...x.beam.spans.map((p) => p.length)) / x.cos : x.length;
    const advice = use > 1 ? { better: better(x), ...closer(x, checks, span) } : {};
    return { kind: x.kind, material: x.m.material, count, id: x.m.id, use, checks, span, ...advice };
  });

  // ---- piles in the soil
  const { soil } = site;
  const known = soil && soil !== 'bad' ? soil : null;
  const frost = known === 'gravel' ? 0 : (site.frost ?? (site.code === 'ru' && soil ? frostDepth(site.place, soil) : null));
  const boxes = restsOf('box').flatMap(({ id, force }) => {
    const box = model.items.find((i): i is Box => i.kind === 'box' && i.id === id)!;
    return containerKind(box) ? [{ box, force }] : [];
  });
  const stands = !restsOf('box').length && !plates.length; // on nothing but its posts
  const piles = restsOf('pile').flatMap(({ id, force }): PileLoad[] => {
    const m = members.get(id)!;
    const mat = find(m.material);
    const weight = ((standing.get(id) ?? 0) * 9.81) / 1000;
    return mat?.kind === 'stick' ? [{ m, mat, ...kN(force), weight, rests: (0.9 * load('dead') * force) / 1000 }] : [];
  });
  const side = stands && piles.length ? (sideways / (piles.length + restsOf('ground').length)) * (piles.length > 1 ? UNEVEN : 1) : 0;
  const ground = known && checkPile(piles, { code: site.code, soil: known, frost, side, margin }, catalogue);
  parts.push(...(ground?.parts ?? []));
  const open = piles.filter((p) => !ground?.checked.has(p.m.id));
  if (soil === 'bad' && piles.length) doubt('soil');

  // ---- walls of a house against wind from the side: those along it hold half of what blows on the others
  if (plates.length && clad) {
    const all = bars('plate');
    const top = Math.max(...all.map((b) => axis(b, 0)));
    const upper = all.filter((b) => axis(b, 0) > top - 20);
    const headers = bars('header');
    const factor = site.code === 'us' ? 1.6 : WIND[site.code];
    const holds = SHEATHED * factor;
    const checks = (['x', 'y'] as const).flatMap((k): Check[] => {
      const other = k === 'x' ? 'y' : 'x';
      const alongIt = (b: Bar) => Math.abs(b.dir[k]) > 0.99;
      const across = Math.max(...upper.map((b) => b.at[other] + Math.max(0, b.dir[other] * b.run))) - Math.min(...upper.map((b) => b.at[other] + Math.min(0, b.dir[other] * b.run))); // prettier-ignore
      const walls = upper.filter(alongIt).reduce((s, b) => s + b.run, 0);
      const holes = headers.filter(alongIt).filter((h, i, l) => l.findIndex((o) => locate(o, h.at).off < 200 && Math.abs(locate(o, h.at).t) < 200) === i).reduce((s, b) => s + b.run, 0); // prettier-ignore
      const run = (walls - holes) / 1000;
      if (run <= 0) return [];
      const force = (sideways + (BOTH_WALLS * wallWind * margin * across * (top / 2)) / 1e6) / run;
      return [
        {
          kind: 'rack',
          use: force / holds,
          value: force,
          allowed: holds,
          how: `240 × 0.92 × ${factor} lb/ft`,
          ref: { doc: 'sdpws', clause: 'T 4.3A' },
        },
      ];
    });
    if (checks.length) {
      const worst = most(checks, (c) => c.use);
      parts.push({ kind: 'wall', material: '', count: 1, id: plates[0]!.bar.m.id, use: worst.use, checks: [worst], span: 0 });
    }
  }

  // ---- a container under it, by the tests every one of them has passed
  for (const { box, force } of boxes) {
    const full = (site.cargo ?? FULL_CONTAINER) * 9.81;
    const length = Math.max(box.size.x, box.size.y) / 1000;
    const all = kN(force).down;
    const of = (kind: CheckKind, value: number, allowed: number, how: string, clause: string): Check => ({ kind, use: value / allowed, value, allowed, how, ref: { doc: 'iso1496', clause } }); // prettier-ignore
    const checks = [
      of('corner', (full + all) / 4 + (all / 4) * (UNEVEN - 1), CORNER, '848 / 1.8', '6.2'),
      { ...of('wall', all / length, BOX_WALL, '', ''), how: '1.6 × 50', ref: { doc: 'en1993', clause: '6.3.1' } as const },
      of('sway', sideways, RACK, '150 / 1.5', '6.10, 6.11'),
    ];
    parts.push({ kind: 'box', material: '', count: 1, id: box.id, use: worstOf(checks), checks, span: 0 });
  }

  // ---- what the model does not show, worked out
  const needs: Need[] = [];
  const pieces = (force: number, each: number, least: number) => Math.max(least, Math.ceil(force / each - 1e-9));
  const bolt = (a: number, b: number) => boltPasses(a, b).value;
  if (joint) {
    const f = kN(joint);
    needs.push({ kind: 'screws', ...f, pieces: pieces(f.up, screwHolds(site.code, grade, SCREWS.frame).value, 2) });
  }
  if (strap && up < 0) needs.push({ kind: 'straps', ...kN(strap), pieces: pieces(kN(strap).up, 2 * bolt(100, 100), 1) });
  if (thrusts.length) {
    const t = most(thrusts, (x) => x.force);
    needs.push({ kind: 'ties', down: kN(t.force).down, up: 0, pieces: pieces(kN(t.force).down, bolt(t.thinner, t.thicker), 2) });
  }
  if (rows.length && edge && r.spacing) {
    const lift = (-edge * battenStep * r.spacing) / 1e6;
    needs.push({ kind: 'battens', down: 0, up: lift, pieces: pieces(lift, screwHolds(site.code, grade, SCREWS.batten).value, 1) });
  }
  const clamps = model.items.filter((i) => i.kind === 'part' && i.part === 'corner-clamp').length;
  if (boxes.length && clamps) {
    const f = kN(boxes.reduce((s, b) => s + b.force, 0));
    needs.push({ kind: 'clamps', down: (sideways / clamps) * UNEVEN, up: (Math.max(0, f.up) / clamps) * UNEVEN, pieces: clamps });
  }
  if (stands && onPosts.size) {
    const each = sideways * HALF;
    needs.push({ kind: 'braces', down: each, up: 0, pieces: pieces(each, bolt(45, 100), 1) });
  }
  const bears = known && underFooting(site.code, known);
  const deep = frost === null ? {} : { deep: frost * 1000 };
  const square = (force: number) => roundUp(Math.sqrt(force / bears!.kPa) * 1000);
  const feet = restsOf('ground');
  if (bears && feet.length) {
    const f = kN(Math.max(...feet.map((e) => e.force)));
    needs.push({ kind: 'footing', ...f, size: Math.max(200, square(f.down)), ...deep });
  }
  if (bears && plates.length) {
    const f = kN(wallLoad / (wallRun / 1000));
    const line = f.down * UNEVEN + WALL_WEIGHT * 1.1 * margin;
    needs.push({ kind: 'strip', down: line, up: Math.max(0, f.up), size: Math.max(200, roundUp((line / bears.kPa) * 1000)), ...deep });
  }
  if (bears && boxes.length) {
    const f = most(boxes, (b) => b.force);
    const corner = ((site.cargo ?? FULL_CONTAINER) * 9.81 * 1.2 * margin + kN(f.force).down * UNEVEN) / 4;
    needs.push({ kind: 'corner', down: corner, up: 0, size: square(corner), ...deep });
  }
  needs.push({ kind: 'sheet', down, up: -(edge ?? up), ...(battenStep && !boards ? { size: battenStep } : {}) });

  // ---- what only others can tell
  const asks: Ask[] = [];
  const ask = (kind: Ask['kind'], list: readonly { down: number; up: number }[]) => {
    if (list.length) asks.push({ kind, count: list.length, ...most(list, (f) => f.down) });
  };
  ask('pile', open.map(({ down: d, up: u }) => ({ down: d, up: u }))); // prettier-ignore
  if (!bears) {
    ask('ground', feet.map((e) => kN(e.force))); // prettier-ignore
    if (wallLoad) asks.push({ kind: 'wall', count: 1, ...kN(wallLoad) });
  }
  const others = restsOf('box').filter((e) => !bears || !boxes.some((b) => b.box.id === e.id));
  ask('box', others.map((e) => kN(e.force))); // prettier-ignore
  if (plates.length && !parts.some((p) => p.kind === 'wall')) asks.push({ kind: 'sway', count: 1, down: sideways, up: 0 });

  const screwed = piles.some((p) => p.mat.pile?.helix);
  const inSoil = screwed || feet.length > 0 || plates.length > 0 || boxes.length > 0;
  const wants = !inSoil || soil === 'bad' ? [] : !soil ? (['soil'] as const) : frost === null ? (['frost'] as const) : [];
  const order: readonly PartKind[] = ['batten', 'rafter', 'beam', 'post', 'stud', 'wall', 'box', 'pile'];
  parts.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.use - a.use);
  const failed = parts.some((p) => p.use > 1) || doubts.has('spread');
  return {
    state: failed ? 'no' : doubts.size ? 'unclear' : 'go',
    parts,
    doubts: [...doubts].map(([c, ids]) => ({ code: c, ids: [...ids].filter(Boolean) })),
    needs,
    asks,
    wants,
  };
}

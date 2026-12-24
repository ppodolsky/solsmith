import { solveBeam, type BeamResult } from '../mechanics';
import { axis, crossing, isAlong, locate, over, under, within, type Bar, type Post } from './bodies';
import { FLAT, isNextTo, known, SIDE, type Contact, type Contacts, type Rest } from './contacts';

/** What presses on the sticks right under a surface. */
export interface Pressed {
  readonly id: string;
  /** On every m² of its plan, kPa; below zero it lifts. */
  readonly q: number;
  /** The sticks under it, and how wide a strip of it each of them carries, mm. */
  readonly bearers: readonly { readonly id: string; readonly width: number }[];
  /** Between them, mm; null when there are none. */
  readonly spacing: number | null;
  /** Its sticks also bear what stands on them: walls and posts on the joists of a floor. */
  readonly walkedOn?: boolean;
}

/** Something that presses on a bar at one place, N; `from`: which surfaces it is from. */
export interface Put {
  readonly id: string;
  readonly at: number;
  readonly force: number;
  readonly from: ReadonlySet<string>;
}

/** A stick on the way of the load, with what the load does to it. N and mm. */
export interface Loaded {
  readonly kind: 'batten' | 'rafter' | 'beam' | 'post' | 'stud';
  readonly id: string;
  /** Lies on its side. */
  readonly turned: boolean;
  /** One of three or more alike. */
  readonly shared: boolean;
  readonly beam: BeamResult | null;
  /** Of a post: how what hangs on its sides bends it over, N mm. */
  readonly aside?: number;
  /** Along it; below zero it is pulled. */
  readonly push: number;
  readonly cos: number;
  readonly length: number;
  /** N per mm² where it lies on something, or something stands on it. */
  readonly pressed: number;
  /** The surfaces it carries, by their ids. */
  readonly from: ReadonlySet<string>;
}

/** Two sticks that meet, and what the upper one brings, N; below zero it is lifted off. */
export interface Meeting {
  readonly kind: 'rafter' | 'beam' | 'post';
  readonly upper: string;
  readonly lower: string;
  readonly on: Exclude<Rest['on'], 'peak'>;
  readonly force: number;
  /** The upper one ends at the side of the lower one. */
  readonly hung?: boolean;
}

/** Where the load leaves the sticks. */
export interface End {
  readonly id: string;
  readonly on: 'pile' | 'box' | 'wall' | 'ground' | 'strip' | 'slab';
  readonly force: number;
  readonly from: ReadonlySet<string>;
}

/** What two rafters that lean on each other pull at their tie with, N, and the sides of both, mm. */
export interface Thrust {
  readonly rafter: string;
  readonly tie: string | null;
  readonly force: number;
  readonly thinner: number;
  readonly thicker: number;
}

/**
 * Where a load cannot be followed. `bearers`: nothing is under the surface. `stacked`: a stick lies
 * along another. `loose`: it rests on fewer than two things. `spread`: rafters lean on each other and nothing
 * ties them, so they push apart what they stand on. `highTie`: ties sit too high to be reckoned
 * with here. `floats`: a post with nothing under it. `roofSheet`: it stands on a block away from its rails.
 */
export type Unclear = 'bearers' | 'stacked' | 'loose' | 'spread' | 'highTie' | 'floats' | 'roofSheet';

export interface Flow {
  readonly sticks: readonly Loaded[];
  readonly meetings: readonly Meeting[];
  readonly ends: readonly End[];
  readonly thrusts: readonly Thrust[];
  /** kg of the posts on every pile. */
  readonly standing: ReadonlyMap<string, number>;
  /** Between battens along the slope, the widest, mm; 0 when there are none. */
  readonly battenStep: number;
  readonly unclear: readonly { readonly code: Unclear; readonly id: string }[];
}

/** Ties above this part of the height of the rafters bend them more than this reckons with. */
const HIGHEST_TIE = 1 / 3;
/** How far a tie goes on past the ridge at least, mm. */
const TIE_PAST = 100;
/** How far short of a rafter a tie may end and still be fastened to it, mm. */
const FOOT = 300;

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
        const at = crossing(bar, o);
        if (!at) return [];
        const { t, s } = at;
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
    .filter((o) => isAlong(o.bar, bar))
    .map((o) => (o.bar.dir.x * bar.dir.x + o.bar.dir.y * bar.dir.y > 0 ? 1 : -1) * o.off - off);
  const next = (sign: 1 | -1) => Math.min(...gaps.filter((g) => g * sign > 20).map(Math.abs));
  const [a, b] = [next(1), next(-1)].map((g) => (g < 1000 ? g : 0)) as [number, number];
  return (a + b) / (a && b ? 2 : 1);
}

/**
 * Follows the load of some surfaces down through whatever touches. Everything here is in proportion
 * to the load and adds up over the surfaces, so it is solved once for every way the load can act.
 * `grain`: mm of the grain past a support that help wood to bear. `puts`: what comes from walls.
 */
export function follow(contacts: Contacts, surfaces: readonly Pressed[], grain = 0, puts: readonly Put[] = []): Flow {
  const down = new WayDown(contacts, grain);
  puts.forEach((p) => down.put(p));
  surfaces.forEach((s) => down.surface(s));
  return down.toTheGround();
}

/** The rows of battens on every surface and the strip each carries: the same for every way the load acts. */
type Rows = readonly { readonly row: Row; readonly step: number }[];
const rowsOf = new WeakMap<Contacts, Map<string, Rows>>();

/** What has come to something so far, and from which surfaces. */
interface Come {
  /** Of what hangs on the sides of a post: how it bends it over, N mm. */
  aside: { x: number; y: number };
  readonly points: { at: number; force: number }[];
  /** All along a bar, N/mm. */
  even: number;
  readonly from: Set<string>;
}
const forceOf = ({ points }: Pick<Come, 'points'>) => points.reduce((s, p) => s + p.force, 0);
const endOf = (b: Bar) => ({ x: b.at.x + b.dir.x * b.run, y: b.at.y + b.dir.y * b.run });

class WayDown {
  private readonly battens: readonly Bar[];
  private readonly ties: readonly Bar[];
  private readonly sticks: Omit<Loaded, 'pressed'>[] = [];
  private readonly meetings: Meeting[] = [];
  private readonly thrusts: Thrust[] = [];
  private readonly unclear: { code: Unclear; id: string }[] = [];
  private readonly standing = new Map<string, number>();
  private readonly pressed = new Map<string, number>();
  private readonly onSticks = new Map<Bar | Post, Come>();
  private readonly ends = new Map<string, Come & { readonly on: End['on'] }>();
  private battenStep = 0;

  constructor(
    private readonly contacts: Contacts,
    private readonly grain: number,
  ) {
    const { bars } = contacts.bodies;
    this.battens = bars.filter((b) => b.role === 'batten');
    this.ties = bars.filter((b) => Math.abs(b.slope * b.run) < 50);
  }

  /** From a surface into its battens and rafters, and on to what those rest on. */
  surface({ id, q, bearers, spacing, walkedOn }: Pressed): void {
    const from = new Set([id]);
    const rafters = bearers.flatMap((b) => {
      const bar = this.contacts.bar(b.id);
      return bar ? [{ bar, width: b.width }] : [];
    });
    if (!rafters.length) this.doubt('bearers');
    if (walkedOn) {
      for (const { bar, width } of rafters) {
        const come = this.comeTo({ on: 'bar', bar, s: 0 });
        come.even += (width / 1000) * q;
        come.from.add(id);
      }
      return;
    }
    const bars = rafters.map((r) => r.bar);
    this.intoBattens(id, bars, q, from);
    const shared = rafters.length >= 3 && (spacing ?? Infinity) <= 610;
    for (const { bar, width } of rafters) this.intoRafter(bar, (width / 1000) * q, bars, shared, from);
  }

  put({ id, at, force, from }: Put): void {
    const bar = this.contacts.bar(id);
    if (bar) this.pass({ on: 'bar', bar, s: at }, [{ at, force }], from);
  }

  /** Every bar and post after all that rest on it. */
  toTheGround(): Flow {
    /** How many of those still waiting rest on each. */
    const above = new Map<Bar | Post, number>();
    const waiting = new Set<Bar | Post>();
    const met = new Set<Bar | Post>();
    const count = (x: Bar | Post, by: number) => this.contacts.under(x).forEach((o) => above.set(o, (above.get(o) ?? 0) + by));
    for (;;) {
      for (const x of this.onSticks.keys())
        if (!met.has(x)) {
          met.add(x);
          waiting.add(x);
          count(x, 1);
        }
      const [first] = waiting;
      if (!first) break;
      let x = first;
      // things that hold each other up in a circle: any of them, or there would be no end
      for (const o of waiting)
        if (!above.get(o)) {
          x = o;
          break;
        }
      waiting.delete(x);
      count(x, -1);
      if ('run' in x) this.throughBar(x, this.onSticks.get(x)!);
      else this.throughPost(x, this.onSticks.get(x)!);
    }
    const { meetings, thrusts, standing, battenStep, unclear } = this;
    return {
      sticks: this.sticks.map((x) => ({ ...x, pressed: this.pressed.get(x.id) ?? 0 })),
      ends: [...this.ends].map(([id, e]) => ({ id, on: e.on, force: forceOf(e), from: e.from })),
      ...{ meetings, thrusts, standing, battenStep, unclear },
    };
  }

  // ---- one kind of stick after another

  /** A row of battens takes the strip up to the next one. */
  private intoBattens(surface: string, rafters: readonly Bar[], q: number, from: ReadonlySet<string>): void {
    const all = known(rowsOf, this.contacts, () => new Map<string, Rows>());
    const rows = known(all, surface, () => {
      const found = battenRows(this.battens, rafters);
      return found.map((row) => ({ row, step: stripOf(row, found) }));
    });
    for (const { row, step } of rows) {
      const beam = step ? solveBeam(row.bar.run, row.line, { even: (step / 1000) * q, points: [] }) : null;
      if (!beam) continue;
      this.battenStep = Math.max(this.battenStep, step / row.bar.cos);
      this.bends('batten', row.bar, beam, from);
    }
  }

  private intoRafter(bar: Bar, even: number, all: readonly Bar[], shared: boolean, from: ReadonlySet<string>): void {
    if (this.isBedded('rafter', bar, { points: [{ at: 0, force: even * bar.run }], even: 0, aside: { x: 0, y: 0 }, from: new Set(from) }))
      return;
    const rests = [...this.contacts.below(bar)];
    const leans = bar.slope > FLAT && rests.length > 0 && bar.run - rests.at(-1)!.t > 200 && hasMate(bar, all);
    if (leans) rests.push({ t: bar.run, rest: { on: 'peak' } });
    const places = rests.map((c) => c.t);
    const beam = solveBeam(bar.run, places, { even, points: [] });
    if (!beam) {
      this.doubt('loose', bar);
      return;
    }
    if (!leans) {
      this.hands('rafter', bar, rests, beam.reactions, from);
      this.bends('rafter', bar, beam, from, shared);
      return;
    }
    // the ridge only passes a push, all the weight goes down at the lower end
    const lift = beam.reactions.at(-1)!;
    const thrust = this.thrust(bar, places[0]!, lift);
    const more = Math.abs(lift) * thrust.raised * (bar.run - places[0]!);
    const grows = beam.moment > 0 ? 1 + more / beam.moment : 1;
    const bent = { ...beam, moment: beam.moment + more, spans: beam.spans.map((s) => ({ ...s, bend: s.bend * grows })) };
    this.hands('rafter', bar, rests, beam.reactions.map((r, i) => (i ? r : r + lift)), from); // prettier-ignore
    this.bends('rafter', bar, bent, from, shared, thrust.force * bar.cos + even * bar.run * bar.slope * bar.cos);
  }

  /** Of a rafter that leans on another: what pulls at the tie between them, by moments about the ridge. The higher the tie, the harder. */
  private thrust(bar: Bar, foot: number, lift: number): { readonly force: number; readonly raised: number } {
    const [low, peak, top] = [axis(bar, foot), axis(bar, bar.run), endOf(bar)];
    const across = this.ties.filter((x) => {
      const [a, b] = [locate(x, bar.at), locate(x, top)];
      const along = Math.abs(x.dir.x * bar.dir.x + x.dir.y * bar.dir.y) > 0.99;
      // half of a tie that ends under the ridge pulls at nothing: it has to be joined to the other one
      return along && a.off < 200 && b.off < 200 && within(b.t, x, -TIE_PAST) && axis(x, 0) < peak && this.holdsFoot(bar, x);
    });
    const tie = across.length ? across.reduce((a, b) => (axis(b, 0) < axis(a, 0) ? b : a)) : null;
    const raised = tie ? Math.max(0, (axis(tie, 0) - low) / (peak - low)) : 0;
    if (!tie) this.doubt('spread', bar);
    else if (raised > HIGHEST_TIE) this.doubt('highTie', bar);
    const force = (lift * (bar.run - foot)) / Math.max((peak - low) / 10, peak - (tie ? axis(tie, 0) : low));
    const sides = [bar.width, tie?.width ?? bar.width];
    this.thrusts.push({ rafter: bar.id, tie: tie?.id ?? null, force, thinner: Math.min(...sides), thicker: Math.max(...sides) });
    return { force, raised };
  }

  /** Whether a tie goes out as far as the rafter it holds, by itself or with those it is joined to side by side. */
  private holdsFoot(bar: Bar, tie: Bar): boolean {
    const [low, peak] = [axis(bar, 0), axis(bar, bar.run)];
    const s = Math.max(0, (bar.run * (axis(tie, 0) - low)) / (peak - low));
    const at = { x: bar.at.x + bar.dir.x * s, y: bar.at.y + bar.dir.y * s };
    return [tie, ...this.ties.filter((o) => isNextTo(o, tie))].some((x) => within(locate(x, at).t, x, FOOT));
  }

  private throughBar(bar: Bar, come: Come): void {
    if (this.isBedded('beam', bar, come)) return;
    const rests = this.contacts.below(bar);
    const beam = solveBeam(bar.run, rests.map((c) => c.t), { even: come.even, points: come.points }); // prettier-ignore
    if (!beam) {
      this.doubt('loose', bar);
      return;
    }
    this.hands('beam', bar, rests, beam.reactions, come.from);
    this.bends('beam', bar, beam, come.from);
  }

  private throughPost(post: Post, come: Come): void {
    const [rest, force] = [this.contacts.foot(post), forceOf(come)];
    if (!rest) this.doubt('floats', post);
    else if (rest.on === 'sheet') this.doubt('roofSheet', post);
    else {
      this.pass(rest, [{ at: 0, force }], come.from);
      this.meet('post', post, rest, force);
    }
    if (rest?.on === 'pile') this.standing.set(rest.id, (this.standing.get(rest.id) ?? 0) + post.kg);
    if (rest?.on === 'bar') this.press(post, Math.min(post.width, post.depth), rest, force);
    const aside = Math.hypot(come.aside.x, come.aside.y);
    this.sticks.push({ kind: 'post', id: post.id, turned: false, shared: false, beam: null, push: force, ...(aside > 1 && { aside }), cos: 1, length: post.length, from: come.from }); // prettier-ignore
  }

  // ---- what they all do

  private doubt(code: Unclear, stick?: Bar | Post): void {
    this.unclear.push({ code, id: stick?.id ?? '' });
  }

  /** What lies on something all along does not bend: its load goes straight through. */
  private isBedded(kind: Meeting['kind'], bar: Bar, come: Come): boolean {
    const bed = this.contacts.bed(bar);
    if (!bed) return false;
    if (bed === 'stacked') this.doubt('stacked', bar);
    else {
      const points = come.even ? [...come.points, { at: bar.run / 2, force: come.even * bar.run }] : come.points;
      this.pass(bed, points, come.from);
      this.meet(kind, bar, bed, forceOf({ points }));
    }
    return true;
  }

  /** A bar gives to each of its supports what that one bears. */
  private hands(kind: Meeting['kind'], bar: Bar, rests: readonly Contact[], forces: readonly number[], from: ReadonlySet<string>): void {
    rests.forEach(({ t, rest, hung }, i) => {
      this.pass(rest, [{ at: 0, force: forces[i]! }], from);
      if (hung && rest.on === 'post') {
        const { aside } = this.comeTo(rest);
        aside.x += forces[i]! * (bar.at.x + bar.dir.x * t - rest.post.head.x);
        aside.y += forces[i]! * (bar.at.y + bar.dir.y * t - rest.post.head.y);
      }
      this.meet(kind, bar, rest, forces[i]!, hung);
      if (!hung) this.press(bar, bar.width, rest, forces[i]!);
    });
  }

  private pass(rest: Rest, points: Come['points'], from: ReadonlySet<string>): void {
    if (rest.on === 'peak' || rest.on === 'sheet') return;
    const comes = rest.on === 'bar' ? this.pliesOf(rest) : [{ rest, s: 0 }];
    for (const { rest: one, s } of comes) {
      const come = this.comeTo(one);
      for (const { at, force } of points) come.points.push(one.on === 'bar' ? { at: s, force: force / comes.length } : { at, force });
      from.forEach((f) => come.from.add(f));
    }
  }
  /** Bars side by side share what comes to one of them; `s`: the same place along each. */
  private pliesOf({ bar, s }: Extract<Rest, { on: 'bar' }>) {
    const place = { x: bar.at.x + bar.dir.x * s, y: bar.at.y + bar.dir.y * s };
    return this.contacts.plies(bar, s).map((o) => {
      const at = o === bar ? s : Math.min(o.run, Math.max(0, locate(o, place).t));
      return { rest: { on: 'bar', bar: o, s: at } as const, s: at };
    });
  }
  private comeTo(rest: Exclude<Rest, { on: 'peak' | 'sheet' }>): Come {
    const nothing = (): Come => ({ points: [], even: 0, aside: { x: 0, y: 0 }, from: new Set() });
    if ('id' in rest) {
      const got = this.ends.get(rest.id) ?? { on: rest.on, ...nothing() };
      this.ends.set(rest.id, got);
      return got;
    }
    const stick = rest.on === 'bar' ? rest.bar : rest.post;
    const got = this.onSticks.get(stick) ?? nothing();
    this.onSticks.set(stick, got);
    return got;
  }

  private meet(kind: Meeting['kind'], upper: Bar | Post, rest: Rest, force: number, hung?: boolean): void {
    if (rest.on === 'peak') return;
    const lower = rest.on === 'bar' ? rest.bar.id : rest.on === 'post' ? rest.post.id : rest.id;
    this.meetings.push({ kind, upper: upper.id, lower, on: rest.on, force, ...(hung && { hung }) });
  }

  /** What a stick `width` wide presses on under it; the lower one of two is only told when it is the softer. */
  private press(upper: Bar | Post, width: number, rest: Rest, force: number): void {
    const other = this.seatOn(rest);
    if (other === null) return;
    const { grain, pressed } = this;
    const value = force / Math.min((width + grain) * other, (other + grain) * width);
    const softer = [upper.id, ...(rest.on === 'bar' && upper.substance === 'steel' ? [rest.bar.id] : [])];
    for (const id of softer) pressed.set(id, Math.max(pressed.get(id) ?? 0, value));
  }
  /** How wide what lies there is held, mm; null where it does not press into anything. */
  private seatOn(rest: Rest): number | null {
    switch (rest.on) {
      case 'bar':
        return this.contacts.plies(rest.bar, rest.s).reduce((s, b) => s + b.width, 0);
      case 'post':
        return rest.post.width;
      case 'box':
        return this.contacts.bodies.blocks.find((b) => b.id === rest.id)!.rail.width;
      case 'pile':
      case 'wall': {
        const lower = this.contacts.stick(rest.id);
        return !lower ? Infinity : 'seat' in lower ? lower.seat : Math.max(lower.width, lower.height);
      }
      default:
        return null;
    }
  }

  private bends(kind: Loaded['kind'], bar: Bar, beam: BeamResult, from: ReadonlySet<string>, shared = false, push = 0): void {
    this.sticks.push({ kind, id: bar.id, turned: bar.turned, shared, beam, push, cos: bar.cos, length: bar.length, from });
  }
}

/** Whether another rafter comes up against its top from the other side. */
function hasMate(bar: Bar, all: readonly Bar[]): boolean {
  const top = endOf(bar);
  return all.some((o) => {
    const far = endOf(o);
    return o !== bar && o.dir.x * bar.dir.x + o.dir.y * bar.dir.y < -0.99 && Math.hypot(far.x - top.x, far.y - top.y) < 200;
  });
}

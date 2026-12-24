import { EPS, meets, tidied, type Hole } from './holes';
import { without, type Run } from './layout';
import { LIP, rowsIn } from './stands';

export type { Hole } from './holes';

/**
 * Frames a level field round whatever stands in it. Everything here is flat: `u` runs along the
 * boards and the beams, `v` along the joists, both from a corner of the field, mm. What stands there
 * is a hole and nothing more. A small one between two joists is left to the boards. Joists that meet a
 * larger one are cut and hang on a header across them, between joists that go past it; where a header
 * cannot be, or would be too long, they get a beam of their own. Beams step aside, or stop at both
 * sides. So every piece has two things to rest on, however many holes there are and wherever.
 */
export interface FrameSpec {
  readonly length: number;
  readonly width: number;
  /** What stands in the way of joists, and of beams under them. */
  readonly holes: readonly Hole[];
  readonly under: readonly Hole[];
  /** Where no pile can go: beams along it step aside, others go over it. */
  readonly ground?: readonly Hole[];
  /** Thickness of a joist, and how far apart they are at most. */
  readonly joist: number;
  readonly spacing: number;
  /** How many go past the sides of an opening, side by side. */
  readonly trimmers: number;
  /** Width of a beam, and how many of them there are at least. */
  readonly beam: number;
  readonly rows: number;
  /** Joists end between beams of the same height, and do not lie on them. */
  readonly isLevel: boolean;
  /** From the edge to the middle of the outer beams; joists that lie on them stick out that far. */
  readonly inset: number;
  /** From a hole to the middle of a beam beside it at least, so that there is room for piles. */
  readonly foot: number;
  /** Thickness of the board across the ends of joists; 0 for none. */
  readonly rim: number;
  /** Where boards are joined: joists are double there. */
  readonly joints: readonly number[];
  /** Posts that are there already: beams lie against them. */
  readonly props?: readonly Prop[];
  /** The shortest beam that gets two piles, where those may not be as close as usual. */
  readonly shortest?: number;
}

/** A stick that lies: its middle line is at `at`, square to that it runs from … to. */
export interface Line extends Run {
  readonly at: number;
  /** Where along it posts are that it hangs on: it lies against them, or ends at them. */
  readonly props?: readonly number[];
}
/** A post that beams and joists may hang on, from corner to corner. */
export interface Prop extends Omit<Hole, 'ids'> {
  readonly id: string;
}
export interface Frame {
  readonly joists: readonly Line[];
  readonly headers: readonly Line[];
  readonly beams: readonly Line[];
  /** Where there is no frame, and boards cannot go on without one. */
  readonly holes: readonly Hole[];
  /** Holes that the boards alone go round. */
  readonly small: readonly Hole[];
  /** Middles of the joists that boards may be joined on. */
  readonly joints: readonly number[];
  /** Ids of what leaves a piece of the frame without two things to rest on; none, as a rule. */
  readonly loose: readonly string[];
}

/** Sizes that people keep to, mm. */
export const AROUND = {
  /** Boards stick out past the last joist no further. */
  over: 100,
  /** Joists stick out past a beam no further. */
  free: 600,
  /** A piece on two beams of its own is at least so long. */
  alone: 800,
  /** A longer header bends too much: a beam goes there. */
  header: 1800,
  /** A beam steps aside no further. */
  aside: 300,
  /** A longer stretch of a beam that no pile can go under is too long. */
  dug: 1000,
  /** The shortest beam that gets two piles. */
  beam: 700,
  /** One put in beside a hole goes under more joists, if it can, so that its piles are not too close. */
  own: 1000,
  /** From one beam to another that is there only because posts are. */
  extra: 600,
  /** Shorter ends of joists between beams of their height are left off. */
  stub: 100,
  /** Room beside holes over what they need, tried one after the other. */
  more: [0, 40, 80, 130, 200],
} as const;

/** Where joists go: at both ends, past the holes, under joined boards, and evenly between those. */
function rowsOf(s: FrameSpec, framed: readonly Hole[]): { rows: number[]; joints: number[] } {
  const { length: L, joist: w, spacing, trimmers } = s;
  const fixed = [w / 2, L - w / 2];
  const add = (at: number) => {
    if (fixed.every((f) => Math.abs(f - at) >= w - EPS)) fixed.push(at);
  };
  for (const h of framed)
    for (let k = 0; k < trimmers; k++) {
      if (h.u0 > EPS) add(h.u0 - w / 2 - k * w);
      if (h.u1 < L - EPS) add(h.u1 + w / 2 + k * w);
    }
  const joints: number[] = [];
  for (const want of s.joints) {
    // clear of everything that has its place already
    const isFree = (at: number) => fixed.every((f) => Math.abs(f - at) >= 1.5 * w - EPS);
    const at = Array.from({ length: 41 }, (_, i) => want + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 20).find(isFree) ?? want;
    joints.push(at);
    fixed.push(at - w / 2, at + w / 2);
  }
  fixed.sort((a, b) => a - b);
  const rows = fixed.flatMap((at, i): number[] => {
    const next = fixed[i + 1];
    if (next === undefined) return [at];
    // inside an opening they are as far apart as elsewhere: what is left of them there holds the boards beside it
    const n = Math.max(1, Math.ceil((next - at) / spacing - 1e-6));
    return Array.from({ length: n }, (_, k) => at + ((next - at) * k) / n);
  });
  return { rows, joints };
}

/** Holes that joists have to be cut for, and those that they happen to go past. */
function sorted(s: FrameSpec, holes: readonly Hole[]): { framed: Hole[]; small: Hole[] } {
  const framed = new Set<Hole>();
  for (;;) {
    const { rows } = rowsOf(s, [...framed]);
    const hit = holes.find((h) => {
      if (framed.has(h)) return false;
      const [w, reach] = [s.joist / 2, AROUND.over + s.joist / 2];
      const before = rows.filter((r) => r + w <= h.u0 + EPS).at(-1);
      const after = rows.find((r) => r - w >= h.u1 - EPS);
      return (
        before === undefined ||
        after === undefined ||
        h.u0 - before > reach ||
        after - h.u1 > reach ||
        rows.some((r) => meets(r - w, r + w, h.u0, h.u1))
      );
    });
    if (!hit) return { framed: [...framed], small: holes.filter((h) => !framed.has(h)) };
    framed.add(hit);
  }
}

/** A piece of a joist with what is at its ends: the edge of the field, a header, or a hole that nothing is across. */
interface Piece extends Line {
  readonly ends: readonly [End, End];
}
type End = 'edge' | 'header' | 'post' | Hole;

export function frameAround(s: FrameSpec): Frame {
  let first: Frame | undefined;
  // where a piece is left with one thing to rest on, a little more room beside the holes lets it have two
  for (const more of AROUND.more) {
    const frame = framedWith(s, more);
    if (!frame.loose.length) return frame;
    first ??= frame;
  }
  return first!;
}
function framedWith(s: FrameSpec, more: number): Frame {
  const isInside = (h: Hole) => h.u1 > 0 && h.u0 < s.length && h.v1 > 0 && h.v0 < s.width;
  let holes = tidied(s.holes.filter(isInside).map((h) => ({ ...h, u0: h.u0 - more, u1: h.u1 + more, v0: h.v0 - more, v1: h.v1 + more })), s); // prettier-ignore
  for (;;) {
    const cut = cutRound(s, holes);
    const wider = withoutScraps(s, cut, holes);
    if (!wider) return carried(s, cut);
    holes = tidied(wider, s);
  }
}

const isCut = (s: FrameSpec, row: number, h: Hole) => meets(row - s.joist / 2, row + s.joist / 2, h.u0, h.u1);

/** Joists as they are cut for holes, with headers across the ends. */
interface Cut {
  readonly framed: readonly Hole[];
  readonly small: readonly Hole[];
  readonly rows: readonly number[];
  readonly joints: readonly number[];
  readonly headers: readonly Line[];
  readonly pieces: readonly Piece[];
  /** Holes with joists on both sides, and not too wide: headers go across. */
  readonly headed: ReadonlySet<Hole>;
}
function cutRound(s: FrameSpec, holes: readonly Hole[]): Cut {
  const { length: L, width: W, joist: w, rim, trimmers } = s;
  const { framed, small } = sorted(s, holes);
  const { rows, joints } = rowsOf(s, framed);
  const headed = new Set(
    framed.filter((h) => h.u0 > EPS && h.u1 < L - EPS && h.u1 - h.u0 <= AROUND.header && rows.some((r) => isCut(s, r, h))),
  );
  const thick = w * trimmers;
  const side = Array.from({ length: trimmers }, (_, k) => k * w + w / 2);
  const headers = [...headed].flatMap((h): Line[] =>
    [...(h.v0 > EPS ? side.map((d) => h.v0 - d) : []), ...(h.v1 < W - EPS ? side.map((d) => h.v1 + d) : [])].map((at) => ({
      at,
      from: h.u0,
      to: h.u1,
    })),
  );
  const pieces = rows.flatMap((at): Piece[] => {
    const cuts = framed.filter((h) => isCut(s, at, h));
    const runs = without([{ from: rim, to: W - rim }], cuts.map((h) => ({ from: h.v0, to: h.v1 }))); // prettier-ignore
    return runs.map(({ from, to }): Piece => {
      const [before, after] = [cuts.find((h) => Math.abs(h.v1 - from) < EPS), cuts.find((h) => Math.abs(h.v0 - to) < EPS)];
      const endAt = (h: Hole | undefined): End => (!h ? 'edge' : headed.has(h) ? 'header' : h);
      const ends = [endAt(before), endAt(after)] as const;
      const piece = { at, from: ends[0] === 'header' ? from + thick : from, to: ends[1] === 'header' ? to - thick : to, ends };
      return s.props ? toPosts(s, piece) : piece;
    });
  });
  return { framed, small, rows, joints, headers, pieces, headed };
}

/** Whether a stick `wide` across at `v` ends at a post with most of its width. */
const isFaced = (v: number, wide: number, p0: number, p1: number) => Math.min(v + wide / 2, p1) - Math.max(v - wide / 2, p0) > 0.6 * wide;
const touch = (a: number, b: number) => Math.abs(a - b) < 1;
/** From where a joist is cut for a post to that post at most, mm. */
const NEAR_POST = 260;
/** A joist that is cut for a post goes on up to it and hangs there, if nothing else is between them. */
function toPosts({ props = [], holes, joist: w }: FrameSpec, piece: Piece): Piece {
  const { at, from, to, ends } = piece;
  const faced = props.filter((p) => isFaced(at, w, p.u0, p.u1));
  const isFree = (v0: number, v1: number) =>
    !holes.some((h) => !h.ids.every((id) => props.some((p) => p.id === id)) && meets(h.v0, h.v1, v0, v1) && meets(h.u0, h.u1, at - w / 2, at + w / 2)); // prettier-ignore
  const before = typeof ends[0] === 'string' ? undefined : faced.find((p) => p.v1 <= from + EPS && from - p.v1 < NEAR_POST && isFree(p.v1, from)); // prettier-ignore
  const after = typeof ends[1] === 'string' ? undefined : faced.find((p) => p.v0 >= to - EPS && p.v0 - to < NEAR_POST && isFree(to, p.v0));
  return { at, from: before?.v1 ?? from, to: after?.v0 ?? to, ends: [before ? 'post' : ends[0], after ? 'post' : ends[1]] };
}
const isHung = (e: End) => e === 'header' || e === 'post';

/** The holes with a strip beside one of them that is too short to be carried made a part of it; null when there is none. */
function withoutScraps(s: FrameSpec, { framed, headed, pieces }: Cut, holes: readonly Hole[]): Hole[] | null {
  const { width: W, rim, joist, trimmers, beam, inset, isLevel } = s;
  const thick = joist * trimmers;
  for (const p of pieces) {
    // next to a header there has to be room for a beam under it, otherwise for two
    const isAlone = !p.ends.some(isHung);
    const least = isAlone ? AROUND.alone : isLevel ? 2 * beam : inset + beam / 2 + 50;
    if (p.to - p.from >= least) continue;
    const isBeside = (h: Hole) => Math.abs(h.v0 - thick - p.to) < EPS || Math.abs(h.v1 + thick - p.from) < EPS;
    const hole =
      p.ends.find((e): e is Hole => typeof e !== 'string') ?? framed.find((h) => headed.has(h) && isCut(s, p.at, h) && isBeside(h));
    if (!hole) continue;
    const isBefore = p.to <= hole.v0 + EPS;
    const taken = isBefore ? { v0: p.from <= rim + EPS ? 0 : p.from } : { v1: p.to >= W - rim - EPS ? W : p.to };
    return holes.map((h) => (h === hole ? { ...h, ...taken } : h));
  }
  return null;
}

/** Beams under the pieces of joists, and what of the frame is still loose after that. */
function carried(s: FrameSpec, cut: Cut): Frame {
  const { framed, small, joints, headers, pieces } = cut;
  const { joist: w, beam: bw, isLevel } = s;
  const low = belowBeams(s, cut);
  const along = beamsAlong(s, low);
  const beams = [...along, ...ownBeams(s, cut, low, along)];
  const joists = pieces.flatMap(({ at, from, to }): Line[] => {
    if (!isLevel) return [{ at, from, to }];
    // they end at the sides of beams of the same height
    const crossed = beams
      .filter((b) => meets(b.from, b.to, at - w / 2, at + w / 2))
      .map((b) => ({ from: b.at - bw / 2, to: b.at + bw / 2 }));
    return without([{ from, to }], crossed, AROUND.stub).map((r) => ({ at, ...r }));
  });
  const near = (l: Run) => [...framed, ...low].filter((h) => meets(h.u0 - w, h.u1 + w, l.from, l.to)).flatMap((h) => h.ids);
  const loose = looseIn(s, joists, headers, beams).flatMap((l) => {
    const ids = near(l);
    return ids.length ? ids : ['']; // nothing is near: the sizes do not go together
  });
  return { joists, headers, beams, holes: framed, small, joints, loose: [...new Set(loose)] };
}

/** Where beams cannot be: what stands there and, when they are as high as the joists, the headers and what those hang on. */
function belowBeams(s: FrameSpec, { headed }: Cut): Hole[] {
  const thick = s.joist * s.trimmers;
  const crossed = s.isLevel ? [...headed] : [];
  return [
    ...tidied(
      [...s.under, ...crossed.map((h) => ({ ...h, v0: h.v0 - thick - AROUND.stub, v1: h.v1 + thick + AROUND.stub }))],
      { ...s, trimmers: 0 },
      { u: 0, v: 0 },
    ),
    ...crossed.flatMap((h) => [h.v0 - thick, h.v1].map((v0) => ({ ...h, u0: h.u0 - thick, u1: h.u1 + thick, v0, v1: v0 + thick }))),
  ];
}
const inWay = (holes: readonly Hole[], v: number, wide: number) => holes.filter((h) => meets(v - wide / 2, v + wide / 2, h.v0, h.v1));

/** The lines of beams all along the field, each aside of what is in its way, or up to it on both sides. */
function beamsAlong(s: FrameSpec, low: readonly Hole[]): Line[] {
  const { length: L, width: W, beam: bw, rows, inset, isLevel } = s;
  const deep = (s.ground ?? []).filter((h) => Math.min(h.u1, L) - Math.max(h.u0, 0) > AROUND.dug);
  const dug = (v: number) => deep.filter((h) => v > h.v0 + EPS && v < h.v1 - EPS);
  const least = Math.max(AROUND.beam, s.shortest ?? 0);
  const beams: Line[] = [];
  const along = (v: number, props?: readonly number[]) => {
    // two that stepped aside to the same place are one
    const taken = beams.filter((b) => Math.abs(b.at - v) < bw + SIDE_BY_SIDE);
    const runs = without([{ from: 0, to: L }], inWay(low, v, bw).map((h) => ({ from: h.u0, to: h.u1 })), least); // prettier-ignore
    for (const r of without(runs, taken, least)) {
      const beside = props?.filter((u) => u > r.from && u < r.to) ?? [];
      const met = (s.props ?? []).filter((p) => isFaced(v, bw, p.v0, p.v1));
      const ends = [...met.flatMap((p) => (touch(p.u1, r.from) ? [r.from] : [])), ...met.flatMap((p) => (touch(p.u0, r.to) ? [r.to] : []))]; // prettier-ignore
      const on = [...beside, ...ends].sort((a, b) => a - b);
      beams.push({ ...r, at: v, ...(on.length && { props: on }) });
    }
  };
  const held = onPosts(s, low);
  const apart = (W - inset - inset) / Math.max(1, rows - 1);
  for (let i = 0; i < rows; i++) {
    const at = inset + apart * i;
    const isOuter = i === 0 || i === rows - 1;
    const post = held.find((h) => !h.isTaken && h.at.some((v) => suits(s, v, at, isOuter)));
    if (post) {
      post.isTaken = true;
      along(nearest(post.at.filter((v) => suits(s, v, at, isOuter)), at), post.props); // prettier-ignore
      continue;
    }
    const reach = isOuter && isLevel ? 0 : AROUND.aside;
    const isIn = (v: number) => v >= bw / 2 && v <= W - bw / 2 && (!isOuter || Math.min(v, W - v) <= AROUND.free);
    const aside = [...inWay(low, at, bw).flatMap((h) => [h.v0 - bw / 2, h.v1 + bw / 2]), ...dug(at).flatMap((h) => [h.v0, h.v1])]
      .filter((v) => Math.abs(v - at) <= reach && isIn(v) && !inWay(low, v, bw).length && !dug(v).length)
      .sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0];
    along(aside ?? at);
  }
  // posts between two lines carry one more: it costs no pile
  for (const h of held)
    if (!h.isTaken) {
      const v = h.at.find((at) => beams.every((b) => Math.abs(b.at - at) > AROUND.extra));
      if (v !== undefined) along(v, h.props);
    }
  return beams;
}
/** Where a beam can lie against every row of posts, on either side of it. */
function onPosts({ width: W, beam: bw, props = [] }: FrameSpec, low: readonly Hole[]) {
  return rowsIn(props).map(({ v0, v1, at }) => ({
    at: [v0 - bw / 2, v1 + bw / 2].filter((v) => v >= bw / 2 && v <= W - bw / 2 && !inWay(low, v, bw).length),
    props: at,
    isTaken: false,
  }));
}
/** Whether a beam that is wanted at `at` can go against posts at `v` in place of that. */
function suits({ width: W, isLevel, foot }: FrameSpec, v: number, at: number, isOuter: boolean): boolean {
  const off = Math.min(v, W - v);
  if (Math.abs(v - at) > AROUND.free) return false;
  return !isOuter || off <= (isLevel ? foot + LIP + 1 : AROUND.free);
}
const nearest = (list: readonly number[], to: number) => list.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a));
const SIDE_BY_SIDE = 20; // mm between two beams that are one after all

/** Short beams of their own under pieces of joists that rest on fewer than two things. */
function ownBeams(s: FrameSpec, { pieces, rows }: Cut, low: readonly Hole[], beams: readonly Line[]): Line[] {
  const { length: L, joist: w, beam: bw } = s;
  const lines = new Map<number, number[]>();
  for (const p of pieces)
    for (const at of wantedUnder(s, p, beams)) {
      const key = [...lines.keys()].find((k) => Math.abs(k - at) < 2) ?? at;
      lines.set(key, [...(lines.get(key) ?? []), p.at]);
    }
  const own: Line[] = [];
  for (const [at, under] of lines) {
    const taken = [...beams, ...own].filter((b) => Math.abs(b.at - at) < bw + SIDE_BY_SIDE);
    const free = without([{ from: 0, to: L }], [...inWay(low, at, bw).map((h) => ({ from: h.u0, to: h.u1 })), ...taken]);
    for (const run of free) {
      const mine = rows.flatMap((r, i) => (under.includes(r) && r > run.from && r < run.to ? [i] : []));
      for (const group of inRow(mine)) {
        let [from, to] = [rows[group[0]!]! - w / 2, rows[group.at(-1)!]! + w / 2];
        const short = Math.max(AROUND.own, s.shortest ?? 0) - (to - from);
        if (short > 0) {
          const back = Math.min(short, from - run.from);
          from -= back;
          to = Math.min(run.to, to + short - back);
        }
        own.push({ at, from, to });
      }
    }
  }
  return own;
}
/** Where a piece of a joist wants one more beam, so that both of its ends are held and it has two things to rest on. */
function wantedUnder({ joist: w, beam: bw, isLevel, foot, inset, rim }: FrameSpec, p: Piece, beams: readonly Line[]): number[] {
  const bears = (b: Line) => b.from <= p.at - w / 2 + 5 && b.to >= p.at + w / 2 - 5;
  const under = beams.filter((b) => bears(b) && b.at > p.from + 10 && b.at < p.to - 10).map((b) => b.at);
  const long = p.to - p.from;
  const near = Math.min(isLevel ? foot : Math.max(foot, inset), Math.max(bw / 2, long / 4));
  const reach = isLevel ? foot + 1 : AROUND.free;
  const isHeld = (end: 0 | 1) =>
    isHung(p.ends[end]) || under.some((v) => (end ? p.to - v : v - p.from) <= reach + (p.ends[end] === 'edge' ? rim : 0));
  const wants = [...(isHeld(0) ? [] : [p.from + near]), ...(isHeld(1) ? [] : [p.to - near])];
  const held = new Set([...under, ...wants].map(Math.round)).size + p.ends.filter(isHung).length;
  if (held < 2) wants.push(under.length && under[0]! - p.from > long / 2 ? p.from + near : p.to - near);
  return wants;
}

/** Where along the field something rests on fewer than two things, or is where something else is. */
function looseIn(
  { joist: w, beam: bw, isLevel, props = [] }: FrameSpec,
  joists: readonly Line[],
  headers: readonly Line[],
  beams: readonly Line[],
): Run[] {
  const over = (l: Run, at: number, wide: number) => l.from <= at - wide / 2 + 5 && l.to >= at + wide / 2 - 5;
  const own = joists.filter((j, i) => {
    if (joists.some((o, k) => k > i && Math.abs(o.at - j.at) < w - 1 && meets(o.from, o.to, j.from, j.to))) return true;
    const ends = (l: Line, wide: number) => touch(l.at + wide / 2, j.from) || touch(l.at - wide / 2, j.to);
    const on = beams.filter((b) => over(b, j.at, w) && (isLevel ? ends(b, bw) : b.at > j.from && b.at < j.to));
    const posts = props.filter((p) => isFaced(j.at, w, p.u0, p.u1) && (touch(p.v1, j.from) || touch(p.v0, j.to))).length;
    return posts + new Set(on.map((b) => Math.round(b.at))).size + headers.filter((h) => over(h, j.at, w) && ends(h, w)).length < 2;
  });
  const hung = headers.filter((h) => {
    const holds = (at: number, side: 1 | -1) => joists.some((j) => touch(j.at + (side * w) / 2, at) && over(j, h.at, w));
    // two side by side are one
    return !holds(h.from, 1) || !holds(h.to, -1);
  });
  return [...own.map((j) => ({ from: j.at, to: j.at + 1 })), ...hung];
}

/** Numbers that follow each other, together. */
const inRow = (list: readonly number[]): number[][] =>
  list.reduce<number[][]>((all, i) => {
    if (all.at(-1)?.at(-1) === i - 1) all.at(-1)!.push(i);
    else all.push([i]);
    return all;
  }, []);

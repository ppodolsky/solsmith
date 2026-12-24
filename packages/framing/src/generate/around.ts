import { without, type Run } from './layout';

/**
 * Frames a level field round whatever stands in it. Everything here is flat: `u` runs along the
 * boards and the beams, `v` along the joists, both from a corner of the field, mm. What stands there
 * is a hole and nothing more. A small one between two joists is left to the boards. Joists that meet a
 * larger one are cut and hang on a header across them, between joists that go past it; where a header
 * cannot be, or would be too long, they get a beam of their own. Beams step aside, or stop at both
 * sides. So every piece has two things to rest on, however many holes there are and wherever.
 */
export interface Hole {
  readonly u0: number;
  readonly u1: number;
  readonly v0: number;
  readonly v1: number;
  /** Ids of what is in it. */
  readonly ids: readonly string[];
}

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
}

/** A stick that lies: its middle line is at `at`, square to that it runs from … to. */
export interface Line extends Run {
  readonly at: number;
}
export interface Joist extends Line {
  /** Goes past an opening. */
  readonly isTrimmer: boolean;
}
export interface Frame {
  readonly joists: readonly Joist[];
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
  /** Strips along an edge that are narrower are left out: across the joists, and along them. */
  strip: { u: 200, v: 300 },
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
  /** Shorter ends of joists between beams of their height are left off. */
  stub: 100,
  /** Room beside holes over what they need, tried one after the other. */
  more: [0, 40, 80, 130, 200],
} as const;

const EPS = 0.5;
const meets = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 - EPS && a1 > b0 + EPS;

/** Holes with room for a frame between them, cut to the field, and out to its edge where only a sliver would be left. */
function tidied(
  holes: readonly Hole[],
  { length: L, width: W, joist, trimmers }: FrameSpec,
  strip: { u: number; v: number } = AROUND.strip,
): Hole[] {
  const room = 2 * joist * trimmers + 60;
  let now: Mutable[] = holes.map((h) => ({ ...h }));
  for (;;) {
    now = now
      .map((h) => ({
        ...h,
        u0: h.u0 < strip.u ? 0 : h.u0,
        u1: L - h.u1 < strip.u ? L : h.u1,
        v0: h.v0 < strip.v ? 0 : h.v0,
        v1: W - h.v1 < strip.v ? W : h.v1,
      }))
      .filter((h) => h.u1 > h.u0 && h.v1 > h.v0);
    const pair = now.flatMap((a, i) => {
      const k = now.findIndex(
        (b, n) => n > i && meets(a.u0 - room, a.u1 + room, b.u0, b.u1) && meets(a.v0 - room, a.v1 + room, b.v0, b.v1),
      );
      return k < 0 ? [] : [[i, k] as const];
    })[0];
    if (!pair) {
      const same = trimmers ? aligned(now, joist, trimmers) : now;
      if (same === now) return now;
      now = same;
      continue;
    }
    const [a, b] = [now[pair[0]]!, now[pair[1]]!];
    const one = {
      u0: Math.min(a.u0, b.u0),
      u1: Math.max(a.u1, b.u1),
      v0: Math.min(a.v0, b.v0),
      v1: Math.max(a.v1, b.v1),
      ids: [...new Set([...a.ids, ...b.ids])],
    };
    now = [...now.filter((_, i) => i !== pair[0] && i !== pair[1]), one];
  }
}

/**
 * Joists past two openings would share space when the sides of those are nearly in line: one of the
 * openings is made a little wider then, so that they are the same joists, or lie side by side.
 */
function aligned(holes: Mutable[], w: number, trimmers: number): Mutable[] {
  // 1 for sides from which joists lie to the right
  const sides = holes.flatMap((h, i) => [{ i, at: h.u0, way: -1 } as const, { i, at: h.u1, way: 1 } as const]);
  for (const a of sides)
    for (const b of sides) {
      if (a.i >= b.i) continue;
      const off = Math.abs(b.at - a.at);
      if (a.way === b.way) {
        const over = off % w;
        if (off < EPS || off >= trimmers * w || over < EPS || w - over < EPS) continue;
        const [move, to] = (a.at - b.at) * a.way > 0 ? [b, a.at] : [a, b.at];
        return holes.map((h, i) => (i === move.i ? { ...h, [a.way < 0 ? 'u0' : 'u1']: to } : h));
      }
      const [left, right] = a.way > 0 ? [a, b] : [b, a];
      const gap = right.at - left.at;
      const over = gap % w;
      if (gap < EPS || gap >= 2 * trimmers * w || over < EPS || w - over < EPS) continue;
      return holes.map((h, i) => (i === left.i ? { ...h, u1: h.u1 + over } : h));
    }
  return holes;
}
type Mutable = { -readonly [K in keyof Hole]: Hole[K] };

interface Row {
  readonly at: number;
  readonly isTrimmer: boolean;
}

/** Where joists go: at both ends, past the holes, under joined boards, and evenly between those. */
function rowsOf(s: FrameSpec, framed: readonly Hole[]): { rows: Row[]; joints: number[] } {
  const { length: L, joist: w, spacing, trimmers } = s;
  const fixed: Row[] = [w / 2, L - w / 2].map((at) => ({ at, isTrimmer: false }));
  const add = (at: number, isTrimmer: boolean) => {
    const near = fixed.findIndex((f) => Math.abs(f.at - at) < w - EPS);
    if (near < 0) fixed.push({ at, isTrimmer });
    else if (isTrimmer) fixed[near] = { at: fixed[near]!.at, isTrimmer };
  };
  for (const h of framed)
    for (let k = 0; k < trimmers; k++) {
      if (h.u0 > EPS) add(h.u0 - w / 2 - k * w, true);
      if (h.u1 < L - EPS) add(h.u1 + w / 2 + k * w, true);
    }
  const joints: number[] = [];
  for (const want of s.joints) {
    // clear of everything that has its place already
    const isFree = (at: number) => fixed.every((f) => Math.abs(f.at - at) >= 1.5 * w - EPS);
    const at = Array.from({ length: 41 }, (_, i) => want + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 20).find(isFree) ?? want;
    joints.push(at);
    for (const side of [-1, 1]) fixed.push({ at: at + (side * w) / 2, isTrimmer: false });
  }
  fixed.sort((a, b) => a.at - b.at);
  const rows = fixed.flatMap((f, i): Row[] => {
    const next = fixed[i + 1];
    if (!next) return [f];
    const n = Math.ceil((next.at - f.at) / spacing - 1e-6);
    // inside an opening they are as far apart as elsewhere: what is left of them there holds the boards beside it
    return [
      f,
      ...Array.from({ length: Math.max(0, n - 1) }, (_, k): Row => ({ at: f.at + ((next.at - f.at) * (k + 1)) / n, isTrimmer: false })),
    ];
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
      const before = rows.filter((r) => r.at + w <= h.u0 + EPS).at(-1);
      const after = rows.find((r) => r.at - w >= h.u1 - EPS);
      return (
        !before || !after || h.u0 - before.at > reach || after.at - h.u1 > reach || rows.some((r) => meets(r.at - w, r.at + w, h.u0, h.u1))
      );
    });
    if (!hit) return { framed: [...framed], small: holes.filter((h) => !framed.has(h)) };
    framed.add(hit);
  }
}

/** A piece of a joist with what is at its ends: the edge of the field, a header, or a hole that nothing is across. */
interface Piece extends Run {
  readonly row: Row;
  readonly ends: readonly [End, End];
}
type End = 'edge' | 'header' | Hole;

export function frameAround(s: FrameSpec): Frame {
  let first: Frame | undefined;
  // where a piece is left with one thing to rest on, a little more room beside the holes lets it have two
  for (const more of AROUND.more) {
    const frame = framed(s, more);
    if (!frame.loose.length) return frame;
    first ??= frame;
  }
  return first!;
}
function framed(s: FrameSpec, more: number): Frame {
  const isInside = (h: Hole) => h.u1 > 0 && h.u0 < s.length && h.v1 > 0 && h.v0 < s.width;
  let holes = tidied(s.holes.filter(isInside).map((h) => ({ ...h, u0: h.u0 - more, u1: h.u1 + more, v0: h.v0 - more, v1: h.v1 + more })), s); // prettier-ignore
  for (;;) {
    const got = tried(s, holes);
    if (!('wider' in got)) return got;
    // a strip beside a hole that nothing could carry goes as well
    holes = tidied(got.wider, s);
  }
}

function tried(s: FrameSpec, holes: readonly Hole[]): Frame | { readonly wider: readonly Hole[] } {
  const { length: L, width: W, joist: w, beam: bw, isLevel, rim, trimmers } = s;
  const { framed, small } = sorted(s, holes);
  const { rows, joints } = rowsOf(s, framed);
  const thick = w * trimmers;

  // ---- headers: on the sides of a hole where joists are cut
  const isCut = (r: Row, h: Hole) => meets(r.at - w / 2, r.at + w / 2, h.u0, h.u1);
  const hasHeader = (h: Hole) => h.u0 > EPS && h.u1 < L - EPS && h.u1 - h.u0 <= AROUND.header && rows.some((r) => isCut(r, h));
  const headers: Line[] = framed.flatMap((h) => {
    if (!hasHeader(h)) return [];
    const lines = Array.from({ length: trimmers }, (_, k) => k * w + w / 2);
    return [...(h.v0 > EPS ? lines.map((d) => h.v0 - d) : []), ...(h.v1 < W - EPS ? lines.map((d) => h.v1 + d) : [])].map((at) => ({
      at,
      from: h.u0,
      to: h.u1,
    }));
  });

  // ---- pieces of joists
  const pieces = rows.flatMap((row): Piece[] => {
    const cuts = framed.filter((h) => isCut(row, h));
    const runs = without([{ from: rim, to: W - rim }], cuts.map((h) => ({ from: h.v0, to: h.v1 }))); // prettier-ignore
    return runs.map((r): Piece => {
      const at = (v: number, k: 'v0' | 'v1') => cuts.find((h) => Math.abs(h[k] - v) < EPS);
      const [before, after] = [at(r.from, 'v1'), at(r.to, 'v0')];
      const [a, b] = [before && hasHeader(before), after && hasHeader(after)];
      return {
        row,
        from: a ? r.from + thick : r.from,
        to: b ? r.to - thick : r.to,
        ends: [before ? (a ? 'header' : before) : 'edge', after ? (b ? 'header' : after) : 'edge'],
      };
    });
  });
  const wide = (p: Piece): Hole | undefined => {
    const [a, b] = p.ends;
    const alone = p.ends.every((e) => e !== 'header');
    const hole = [a, b].find((e): e is Hole => typeof e !== 'string');
    // next to a header there has to be room for a beam under it, otherwise for two
    const least = alone ? AROUND.alone : isLevel ? 2 * bw : s.inset + bw / 2 + 50;
    if (p.to - p.from >= least) return undefined;
    return (
      hole ??
      framed.find((h) => hasHeader(h) && isCut(p.row, h) && (Math.abs(h.v0 - thick - p.to) < EPS || Math.abs(h.v1 + thick - p.from) < EPS))
    );
  };
  for (const p of pieces) {
    const hole = wide(p);
    if (!hole) continue;
    const isBefore = p.to <= hole.v0 + EPS;
    return { wider: holes.map((h) => (h === hole ? { ...h, ...(isBefore ? { v0: p.from <= rim + EPS ? 0 : p.from } : { v1: p.to >= W - rim - EPS ? W : p.to }) } : h)) }; // prettier-ignore
  }

  // ---- beams all along, aside of holes or up to them
  // of one height with the joists they meet headers as well
  const crossed = framed.filter((h) => isLevel && hasHeader(h));
  const low = [
    ...tidied(
      [...s.under, ...crossed.map((h) => ({ ...h, v0: h.v0 - thick - AROUND.stub, v1: h.v1 + thick + AROUND.stub }))],
      { ...s, trimmers: 0 },
      { u: 0, v: 0 },
    ),
    // joists that headers hang on are whole there
    ...crossed.flatMap((h) => [h.v0 - thick, h.v1].map((v0) => ({ ...h, u0: h.u0 - thick, u1: h.u1 + thick, v0, v1: v0 + thick }))),
  ];
  const deep = (s.ground ?? []).filter((h) => Math.min(h.u1, L) - Math.max(h.u0, 0) > AROUND.dug);
  const beams: Line[] = [];
  const [first, last] = [s.inset, W - s.inset];
  const most = (last - first) / Math.max(1, s.rows - 1);
  for (let i = 0; i < s.rows; i++) {
    const at = first + most * i;
    const isOuter = i === 0 || i === s.rows - 1;
    const hits = (v: number) => low.filter((h) => meets(v - bw / 2, v + bw / 2, h.v0, h.v1));
    const reach = isOuter && isLevel ? 0 : AROUND.aside;
    const isIn = (v: number) => v >= bw / 2 && v <= W - bw / 2 && (!isOuter || Math.min(v, W - v) <= AROUND.free);
    const dug = (v: number) => deep.filter((h) => v > h.v0 + EPS && v < h.v1 - EPS);
    const aside = [...hits(at).flatMap((h) => [h.v0 - bw / 2, h.v1 + bw / 2]), ...dug(at).flatMap((h) => [h.v0, h.v1])]
      .filter((v) => Math.abs(v - at) <= reach && isIn(v) && !hits(v).length && !dug(v).length)
      .sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0];
    const v = aside ?? at;
    const runs = without([{ from: 0, to: L }], hits(v).map((h) => ({ from: h.u0, to: h.u1 })), AROUND.beam); // prettier-ignore
    // two that stepped aside to the same place are one
    beams.push(
      ...without(
        runs,
        beams.filter((b) => Math.abs(b.at - v) < bw + 20),
        AROUND.beam,
      ).map((r) => ({ ...r, at: v })),
    );
  }

  // ---- beams of their own for what is still loose
  const bears = (b: Line, p: Piece) => b.from <= p.row.at - w / 2 + 5 && b.to >= p.row.at + w / 2 - 5;
  const wants: { readonly at: number; readonly row: Row }[] = [];
  for (const p of pieces) {
    const under = beams.filter((b) => bears(b, p) && b.at > p.from + 10 && b.at < p.to - 10).map((b) => b.at);
    const long = p.to - p.from;
    const near = Math.min(isLevel ? s.foot : Math.max(s.foot, s.inset), Math.max(bw / 2, long / 4));
    const reach = isLevel ? s.foot + 1 : AROUND.free;
    const isHeld = (end: 0 | 1) =>
      p.ends[end] === 'header' || under.some((v) => (end ? p.to - v : v - p.from) <= reach + (p.ends[end] === 'edge' ? rim : 0));
    const own = [...(isHeld(0) ? [] : [p.from + near]), ...(isHeld(1) ? [] : [p.to - near])];
    const held = new Set([...under, ...own].map(Math.round)).size + p.ends.filter((e) => e === 'header').length;
    if (held < 2) own.push(under.length && under[0]! - p.from > long / 2 ? p.from + near : p.to - near);
    wants.push(...own.map((at) => ({ at, row: p.row })));
  }
  const lines = new Map<number, Row[]>();
  for (const { at, row } of wants) {
    const key = [...lines.keys()].find((k) => Math.abs(k - at) < 2) ?? at;
    lines.set(key, [...(lines.get(key) ?? []), row]);
  }
  for (const [at, own] of lines) {
    const hits = low.filter((h) => meets(at - bw / 2, at + bw / 2, h.v0, h.v1));
    const taken = beams.filter((b) => Math.abs(b.at - at) < bw + 20);
    const free = without([{ from: 0, to: L }], [...hits.map((h) => ({ from: h.u0, to: h.u1 })), ...taken]);
    for (const run of free) {
      const mine = rows.flatMap((r, i) => (own.includes(r) && r.at > run.from && r.at < run.to ? [i] : []));
      for (const group of inRow(mine)) {
        let [from, to] = [rows[group[0]!]!.at - w / 2, rows[group.at(-1)!]!.at + w / 2];
        const short = AROUND.own - (to - from);
        if (short > 0) {
          const back = Math.min(short, from - run.from);
          from -= back;
          to = Math.min(run.to, to + short - back);
        }
        beams.push({ at, from, to });
      }
    }
  }

  // ---- joists between beams of the same height
  const joists = pieces.flatMap(({ row, from, to }): Joist[] => {
    if (!isLevel) return [{ ...row, from, to }];
    const cut = beams
      .filter((b) => meets(b.from, b.to, row.at - w / 2, row.at + w / 2))
      .map((b) => ({ from: b.at - bw / 2, to: b.at + bw / 2 }));
    return without([{ from, to }], cut, AROUND.stub).map((r) => ({ ...row, ...r }));
  });
  const near = (from: number, to: number) => [...framed, ...low].filter((h) => meets(h.u0 - w, h.u1 + w, from, to)).flatMap((h) => h.ids);
  const loose = looseIn(s, joists, headers, beams).flatMap((l) => {
    const ids = near(l.from, l.to);
    return ids.length ? ids : ['']; // nothing is near: the sizes do not go together
  });
  return { joists, headers, beams, holes: framed, small, joints, loose: [...new Set(loose)] };
}

/** Where along the field something rests on fewer than two things, or is where something else is. */
function looseIn(
  { joist: w, beam: bw, isLevel }: FrameSpec,
  joists: readonly Joist[],
  headers: readonly Line[],
  beams: readonly Line[],
): Run[] {
  const touch = (a: number, b: number) => Math.abs(a - b) < 1;
  const over = (l: Run, at: number, wide: number) => l.from <= at - wide / 2 + 5 && l.to >= at + wide / 2 - 5;
  const own = joists.filter((j, i) => {
    if (joists.some((o, k) => k > i && Math.abs(o.at - j.at) < w - 1 && meets(o.from, o.to, j.from, j.to))) return true;
    const ends = (l: Line, wide: number) => touch(l.at + wide / 2, j.from) || touch(l.at - wide / 2, j.to);
    const on = beams.filter((b) => over(b, j.at, w) && (isLevel ? ends(b, bw) : b.at > j.from && b.at < j.to));
    return new Set(on.map((b) => Math.round(b.at))).size + headers.filter((h) => over(h, j.at, w) && ends(h, w)).length < 2;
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

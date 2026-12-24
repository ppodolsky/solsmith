import type { Flat } from '@buildkit/geometry';
import { without, type Run } from './layout';

/** A rectangle of a plan along its axes, mm. */
export interface Rect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}
export const rectOf = (points: readonly Flat[]): Rect => {
  const [x, y] = [points.map((p) => p[0]), points.map((p) => p[1])];
  return { x0: Math.min(...x), y0: Math.min(...y), x1: Math.max(...x), y1: Math.max(...y) };
};

/** Whether two of them share more than an edge. */
export const overlap = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** Sides of something, seen from its front. */
export const SIDES = ['front', 'right', 'back', 'left'] as const;
export type Side = (typeof SIDES)[number];

/** A part of a level surface that is framed by itself: its boards run `along`, and are laid from its `low` or its `high` edge. */
export interface Field {
  readonly rect: Rect;
  readonly along: 'x' | 'y';
  readonly from: 'low' | 'high';
}

/** The two ends of a surface that goes along some sides in a row, anticlockwise from above; null when it has none, or more than two. */
export function endsOf(sides: readonly Side[]): readonly [first: Side, last: Side] | null {
  const next = (s: Side, by: 1 | 3) => SIDES[(SIDES.indexOf(s) + by) % 4]!;
  const [firsts, lasts] = ([3, 1] as const).map((by) => sides.filter((s) => !sides.includes(next(s, by)))) as [Side[], Side[]];
  return firsts.length === 1 ? [firsts[0]!, lasts[0]!] : null;
}
/** Which edge of the first side is where it all begins; the end of the last one is across from that. */
const BEGINS = { front: 'x0', right: 'y0', back: 'x1', left: 'y1' } as const satisfies Record<Side, keyof Rect>;
const ACROSS = { x0: 'x1', y0: 'y1', x1: 'x0', y1: 'y0' } as const satisfies Record<keyof Rect, keyof Rect>;

export interface AroundIt {
  /** Of it on every side, and from the thing. */
  readonly wide: number;
  readonly gap: number;
  /** Between two parts. */
  readonly joint: number;
  /** Something shorter than this leaves no part of its own at its sides: it stands in one surface then. */
  readonly least?: number;
  /** How far short of the corner of the thing it begins and ends, see `endsOf`; below zero it goes past that. */
  readonly short?: readonly [first: number, last: number];
}

/** The surface round something, on the sides that are asked for, with the corners where two of them meet. Boards run along the thing. */
export function fieldsAround(thing: Rect, sides: readonly Side[], { wide, gap, joint, least = 0, short = [0, 0] }: AroundIt): Field[] {
  const has = (s: Side) => sides.includes(s);
  const inner = { x0: thing.x0 - gap, y0: thing.y0 - gap, x1: thing.x1 + gap, y1: thing.y1 + gap };
  // front and back go round the corners, left and right fit between them
  const [x0, x1] = [has('left') ? inner.x0 - wide : thing.x0, has('right') ? inner.x1 + wide : thing.x1];
  const [y0, y1] = [has('front') ? inner.y0 + joint : thing.y0, has('back') ? inner.y1 - joint : thing.y1];
  const at: Readonly<Record<Side, Field>> = {
    front: { rect: { x0, x1, y0: inner.y0 - wide, y1: inner.y0 }, along: 'x', from: 'high' },
    back: { rect: { x0, x1, y0: inner.y1, y1: inner.y1 + wide }, along: 'x', from: 'low' },
    left: { rect: { x0: inner.x0 - wide, x1: inner.x0, y0, y1 }, along: 'y', from: 'high' },
    right: { rect: { x0: inner.x1, x1: inner.x1 + wide, y0, y1 }, along: 'y', from: 'low' },
  };
  const ends = endsOf(sides);
  const cut = (s: Side): Field => {
    const rect = { ...at[s].rect };
    ends?.forEach((end, i) => {
      const edge = i ? ACROSS[BEGINS[s]] : BEGINS[s];
      if (end === s) rect[edge] += (edge.endsWith('0') ? 1 : -1) * short[i]!;
    });
    return { ...at[s], rect };
  };
  const fields = SIDES.filter(has).map(cut);
  if (!fields.some(({ rect: r }) => Math.min(r.x1 - r.x0, r.y1 - r.y0) < least) || Math.min(wide, x1 - x0) < least) return fields;
  const all = rectOf(fields.flatMap(({ rect: r }): Flat[] => [[r.x0, r.y0], [r.x1, r.y1]])); // prettier-ignore
  return [{ rect: all, along: all.x1 - all.x0 >= all.y1 - all.y0 ? 'x' : 'y', from: 'low' }];
}

/** Whether every edge of an outline runs along one of the axes, one after another. */
export const isSquare = (ring: readonly Flat[]): boolean =>
  ring.length > 3 &&
  ring.every(([x, y], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length]!;
    return Math.abs(x - x2) < 1 !== Math.abs(y - y2) < 1;
  });

/** Runs of a line across an outline with square corners. */
function across(ring: readonly Flat[], at: number, k: 0 | 1): Run[] {
  const o = k === 0 ? 1 : 0;
  const cuts = ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    return a[k] > at !== b[k] > at ? [a[o]] : [];
  });
  const sorted = cuts.sort((a, b) => a - b);
  return sorted.flatMap((from, i) => (i % 2 ? [] : [{ from, to: sorted[i + 1]! }]));
}

/**
 * An outline with square corners as rectangles, `joint` apart: cut one way or the other, whichever
 * makes fewer of them, and with boards along the longer side of each.
 */
export function fieldsOf(ring: readonly Flat[], joint: number): Field[] {
  const cut = (k: 0 | 1): Rect[] => {
    const lines = [...new Set(ring.map((p) => Math.round(p[k])))].sort((a, b) => a - b);
    const rows: { from: number; to: number; run: Run }[] = [];
    lines.slice(1).forEach((to, i) => {
      const from = lines[i]!;
      for (const run of across(ring, (from + to) / 2, k)) {
        const last = rows.find((r) => r.to === from && Math.abs(r.run.from - run.from) < 1 && Math.abs(r.run.to - run.to) < 1);
        if (last) last.to = to;
        else rows.push({ from, to, run });
      }
    });
    const most = lines.at(-1)!;
    const isNext = (to: number, run: Run) => rows.some((r) => r.from === to && r.run.from < run.to && r.run.to > run.from);
    return rows.map(({ from, to, run }) => {
      const end = to < most && isNext(to, run) ? to - joint : to;
      return k ? { x0: run.from, x1: run.to, y0: from, y1: end } : { x0: from, x1: end, y0: run.from, y1: run.to };
    });
  };
  const [byX, byY] = [cut(0), cut(1)];
  const rects = byX.length < byY.length ? byX : byY;
  return rects.map((rect): Field => {
    const along = rect.x1 - rect.x0 >= rect.y1 - rect.y0 ? 'x' : 'y';
    // whole boards leave a little of its width over: that goes to a side where nothing goes on
    const [a, c, low, high] = along === 'x' ? (['x0', 'x1', 'y0', 'y1'] as const) : (['y0', 'y1', 'x0', 'x1'] as const);
    const goesOn = (at: number, k: 'x0' | 'y0' | 'x1' | 'y1') =>
      rects.some((o) => o !== rect && Math.abs(o[k] - at) < 2 * joint && o[a] < rect[c] && o[c] > rect[a]);
    return { rect, along, from: goesOn(rect[high], low) && !goesOn(rect[low], high) ? 'high' : 'low' };
  });
}

/** One edge of a surface: from left to right as seen from outside is against `dir`. */
export interface Edge {
  readonly from: Flat;
  /** Along it, with the surface on the left. */
  readonly dir: Flat;
  readonly length: number;
  /** What it does at its start and at its end: turns round the surface, into it, or stops at something. */
  readonly ends: readonly [Corner, Corner];
}
export type Corner = 'out' | 'in' | 'stop';

/** mm between fields that belong together, square to their edge, and along it. */
const SAME = { across: 160, along: 5 };

/** The outer edges of some fields, in one piece where they go on from one to the next; `blocked`: what stands next to them. */
export function edgesOf(rects: readonly Rect[], blocked: readonly Rect[]): Edge[] {
  interface Line {
    readonly dir: Flat;
    /** Off 0, square to it. */
    readonly at: number;
    readonly from: number;
    readonly to: number;
  }
  const lines: Line[] = [];
  const others = (r: Rect) => [
    ...rects.flatMap((o) => (o === r ? [] : [{ o, across: SAME.across, along: SAME.along }])),
    ...blocked.map((o) => ({ o, across: 0, along: 0 })),
  ];
  for (const r of rects) {
    // anticlockwise, so the surface is on the left
    const four = [
      { dir: [1, 0], at: r.y0, from: r.x0, to: r.x1 },
      { dir: [0, 1], at: r.x1, from: r.y0, to: r.y1 },
      { dir: [-1, 0], at: r.y1, from: -r.x1, to: -r.x0 },
      { dir: [0, -1], at: r.x0, from: -r.y1, to: -r.y0 },
    ] as const;
    for (const { dir, at, from, to } of four) {
      const k = dir[0] ? 'x' : 'y';
      const sign = dir[0] || dir[1];
      // just outside of it
      const beside = at + (k === 'x' ? -sign : sign);
      const cuts = others(r).flatMap(({ o, across: wide, along }): Run[] => {
        const [a, b, c, d] =
          k === 'x' ? [o.y0 - wide, o.y1 + wide, o.x0 - along, o.x1 + along] : [o.x0 - wide, o.x1 + wide, o.y0 - along, o.y1 + along];
        return beside > a && beside < b ? [sign > 0 ? { from: c, to: d } : { from: -d, to: -c }] : [];
      });
      for (const run of without([{ from, to }], cuts, 70)) {
        // it may be what was missing between two others
        const next = lines.filter(
          (l) =>
            l.dir[0] === dir[0] &&
            l.dir[1] === dir[1] &&
            Math.abs(l.at - at) < 30 &&
            run.from < l.to + SAME.across &&
            run.to > l.from - SAME.across,
        );
        for (const l of next) lines.splice(lines.indexOf(l), 1);
        const all = [...next, run];
        lines.push({ dir, at: next[0]?.at ?? at, from: Math.min(...all.map((l) => l.from)), to: Math.max(...all.map((l) => l.to)) });
      }
    }
  }
  const point = (l: Line, t: number): Flat => (l.dir[0] ? [t * l.dir[0], l.at] : [l.at, t * l.dir[1]]);
  const reach = 1.5 * SAME.across;
  const meets = (p: Flat, q: Flat) => Math.hypot(p[0] - q[0], p[1] - q[1]) < reach;
  const turn = (a: Line, b: Line) => a.dir[0] * b.dir[1] - a.dir[1] * b.dir[0];
  const corner = (l: Line, end: 0 | 1): Corner => {
    const p = point(l, end ? l.to : l.from);
    for (const o of lines) {
      const by = end ? turn(l, o) : turn(o, l);
      if (o === l || !by || !meets(p, point(o, end ? o.from : o.to))) continue;
      return by > 0 ? 'out' : 'in';
    }
    return 'stop';
  };
  return lines.map((l) => ({ from: point(l, l.from), dir: l.dir, length: l.to - l.from, ends: [corner(l, 0), corner(l, 1)] }));
}

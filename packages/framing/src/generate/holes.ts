/**
 * What stands in a field that is to be framed, as rectangles along its axes, mm: `u` along the boards
 * and the beams, `v` along the joists.
 */
export interface Hole {
  readonly u0: number;
  readonly u1: number;
  readonly v0: number;
  readonly v1: number;
  /** Ids of what is in it. */
  readonly ids: readonly string[];
  /** A post that the frame hangs on: a joist fits in beside it, however near to an edge it is. */
  readonly isPost?: boolean;
}

/** mm: numbers so near are the same. */
export const EPS = 0.5;
export const meets = (a0: number, a1: number, b0: number, b1: number): boolean => a0 < b1 - EPS && a1 > b0 + EPS;

/** The field, and the joists that go past the holes in it. */
interface Around {
  readonly length: number;
  readonly width: number;
  readonly joist: number;
  readonly trimmers: number;
}
/** Strips along an edge that are narrower are left out: across the joists, and along them. */
const STRIP = { u: 200, v: 300 };

/** Holes with room for a frame between them, cut to the field, and out to its edge where only a sliver would be left. */
export function tidied(
  holes: readonly Hole[],
  { length: L, width: W, joist, trimmers }: Around,
  strip: { u: number; v: number } = STRIP,
): Hole[] {
  const room = 2 * joist * trimmers + 60;
  const stripAt = (h: Hole) => (h.isPost ? { u: Math.min(strip.u, joist), v: 0 } : strip);
  let now: Mutable[] = holes.map((h) => ({ ...h }));
  for (;;) {
    now = now
      .map((h) => ({
        ...h,
        u0: h.u0 < stripAt(h).u ? 0 : h.u0,
        u1: L - h.u1 < stripAt(h).u ? L : h.u1,
        v0: h.v0 < stripAt(h).v ? 0 : h.v0,
        v1: W - h.v1 < stripAt(h).v ? W : h.v1,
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
      ...(a.isPost && b.isPost && { isPost: true }),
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

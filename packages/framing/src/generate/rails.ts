import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import type { Material, StickMaterial } from '../materials/materials';
import { SpecError, type Builder } from './builder';
import { splitRun, without, type Run } from './layout';
import type { Edge, Rect } from './region';

/** A rail along the edge of a deck: posts outside of it, two rails on their inside, thin posts between, and a board flat on top. */
export interface RailSizes {
  /** Over the boards, mm. */
  readonly height: number;
  /** Nothing wider goes through it, mm. */
  readonly opening: number;
  /** Edges that lie no higher over the ground need none, mm. */
  readonly from: number;
  readonly post: string;
  /** Of the rails and of what stands between them. */
  readonly bar: string;
  readonly cap: string;
}

/** The edges of a deck and what is round it, in its own axes with its top at 0. */
export interface Beside {
  readonly edges: readonly Edge[];
  readonly ground: (x: number, y: number) => number;
  /** Underside of what the edge is made of. */
  readonly low: number;
  readonly isFree: (r: Rect) => boolean;
}
/** A gap in the rail for stairs. */
export interface Doorway extends Run {
  readonly edge: Edge;
}

/** mm between the posts of a rail at most, and from the boards to the lower rail. */
export const RAIL = { posts: 1500, up: 80 } as const;

const isStick = (m: Material | undefined): StickMaterial => {
  if (m?.kind !== 'stick') throw new SpecError('needsStick');
  return m;
};
/** A point beside an edge: along it, out from it, and its level. */
export const beside =
  ({ from, dir }: Edge) =>
  (along: number, out: number, z: number): Vec3 =>
    vec(from[0] + dir[0] * along + dir[1] * out, from[1] + dir[1] * along - dir[0] * out, z);
export const outOf = ({ dir }: Edge): Vec3 => vec(dir[1], -dir[0], 0);
/** The most that somebody can fall over an edge, mm. */
export function dropAt(e: Edge, ground: Beside['ground']): number {
  const at = beside(e);
  return Math.max(
    ...[0, 0.25, 0.5, 0.75, 1].map((t) => {
      const p = at(e.length * t, 300, 0);
      return -ground(p.x, p.y);
    }),
  );
}

export function buildRails(
  b: Builder,
  { edges, ground, low }: Beside,
  s: RailSizes,
  doorway: Doorway | null,
  find: (id: string) => Material | undefined,
): void {
  const [post, bar, cap] = [s.post, s.bar, s.cap].map((id) => isStick(find(id))) as [StickMaterial, StickMaterial, StickMaterial];
  const pw = post.width;
  // the cap covers the posts and the rail, and lies in the middle of both
  const [middle, half] = [(pw - bar.width) / 2, cap.height / 2];
  const top = s.height - cap.width;
  for (const e of edges) {
    if (e.length < 300 || dropAt(e, ground) <= s.from) continue;
    const at = beside(e);
    const out = outOf(e);
    const along = vec(e.dir[0], e.dir[1], 0);
    const gaps = doorway?.edge === e ? [doorway] : [];
    for (const run of without([{ from: 0, to: e.length }], gaps, 200)) {
      const ends = [run.from > 0 ? 'stop' : e.ends[0], run.to < e.length ? 'stop' : e.ends[1]] as const;
      // in a corner into the deck the posts of both edges want the same place
      const [first, last] = ends.map((c) => (c === 'in' ? 1.5 * pw : pw / 2)) as [number, number];
      const [p0, p1] = [run.from + first, run.to - last];
      if (p1 - p0 < pw) continue;
      const n = Math.max(1, Math.ceil((p1 - p0) / RAIL.posts - 1e-6));
      const posts = Array.from({ length: n + 1 }, (_, i) => p0 + ((p1 - p0) * i) / n);
      for (const x of posts) b.stick('rail', post, at(x, pw / 2, low), at(x, pw / 2, top), { up: along });

      const lie = (m: StickMaterial, from: number, to: number, o: number, z: number, up?: Vec3) => {
        for (const r of splitRun(from, to, posts, Math.max(...m.stock)).runs)
          b.stick('rail', m, at(r.from, o, z), at(r.to, o, z), up ? { up } : {});
      };
      // of two that meet round a corner one goes on and the other ends at it
      const start = ends[0] === 'out' ? bar.width : 0;
      for (const z of [RAIL.up + bar.height / 2, top - bar.height / 2]) lie(bar, run.from + start, run.to, -bar.width / 2, z);
      const [before, after] = [
        ends[0] === 'out' ? half - middle : ends[0] === 'in' ? middle + half : 0,
        ends[1] === 'out' ? middle + half : ends[1] === 'in' ? half - middle : 0,
      ];
      lie(cap, run.from + before, run.to + after, middle, s.height - cap.width / 2, out);

      for (const [i, x] of posts.slice(1).entries()) {
        const [from, to] = [posts[i]! + pw / 2, x - pw / 2];
        const count = Math.max(0, Math.ceil((to - from - s.opening) / (bar.width + s.opening) - 1e-6));
        const gap = (to - from - count * bar.width) / (count + 1);
        for (let k = 0; k < count; k++) {
          const u = from + gap * (k + 1) + bar.width * (k + 0.5);
          b.stick('rail', bar, at(u, bar.height / 2, RAIL.up), at(u, bar.height / 2, top), { up: out });
        }
      }
    }
  }
}

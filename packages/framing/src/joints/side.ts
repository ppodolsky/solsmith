import { besidePost, boltPasses, boltSpacing, crushing, ratedFor, type CodeId, type Ref } from '@buildkit/norms';
import { add, scale, vec, type Vec3 } from '@buildkit/geometry/vec3';
import type { Material } from '../materials/materials';
import type { On } from './connect';
import type { Fixing, JointSpec } from './fixing';
import type { Placed, PlacedPlate } from './place';
import { blockIn, reach, thickness, type Block, type Joint } from './touch';

/**
 * A beam that goes past the side of a post and hangs on it. Bolts go through all its boards and the
 * post: they press the beam across its grain and the post along its own, so they stand in two rows at
 * least, as near to the edges of the beam as they may, and then nothing splits it (SP 64, 8.15). Where a
 * code does not let bolts carry it alone, or there is no room for enough of them, it bears on a block of wood
 * bolted to the post under it.
 */
type Find = (id: string) => Material | undefined;
type Size = 10 | 12;
/** The usual one first. By the inch only 1/2" stands for M12: 3/8" is thinner than M10. */
const sizesIn = (code: CodeId): readonly Size[] => (ratedFor(code) === 'allowable' ? [12] : [12, 10]);
const LEAST_ROWS = 2;
const MOST_ROWS = 4;
/** Bolts that keep a beam on its block: as many as on a post cap. */
export const KEEPING = 2;
const TENS = 10; // mm: a block is sawn to a round length
const UP = vec(0, 0, 1);

interface Beside {
  readonly beam: Block;
  readonly post: Block;
  /** All boards of the beam, the post through, and its face that the beam lies against; mm. */
  readonly thick: number;
  readonly deep: number;
  readonly wide: number;
  readonly high: number;
  /** Of the post below the beam, mm. */
  readonly under: number;
  /** Along the beam, and the way from it into the post. */
  readonly along: Vec3;
  readonly into: Vec3;
  /** On the face of the post, in the middle of the beam. */
  readonly at: Vec3;
}
function besideOf(j: Joint, find: Find): Beside | null {
  const [beam, post] = [j.first, j.second].map((m) => blockIn(j, m, find));
  if (!beam || !post) return null;
  const high = 2 * reach(beam, UP);
  const [along] = beam.axes;
  return {
    beam,
    post,
    thick: thickness(beam, j.dir),
    deep: thickness(post, j.dir),
    wide: thickness(post, along),
    high,
    under: beam.mid.z - high / 2 - (post.mid.z - post.half[0]),
    along,
    into: j.dir,
    at: vec(j.at.x, j.at.y, beam.mid.z),
  };
}

/** Where bolts may go: across the post, from and to, and how many rows, columns. */
interface Room {
  readonly from: number;
  readonly to: number;
  readonly rows: number;
  readonly columns: number;
}
const fit = (long: number, step: number) => (long < -0.5 ? 0 : Math.floor((long + 0.5) / step) + 1);

/** For bolts through the beam: clear of its ends too. */
function roomInBeam({ wide, high }: Beside, ends: Joint['ends'], d: number): Room {
  const keep = boltSpacing(d);
  const [back, on] = ends ?? [Infinity, Infinity];
  const [from, to] = [Math.max(-wide / 2 + keep.free, keep.along - back), Math.min(wide / 2 - keep.free, on - keep.along)];
  return { from, to, rows: Math.min(MOST_ROWS, fit(high - 2 * keep.pressed, keep.along)), columns: fit(to - from, keep.across) };
}
/** For bolts through the block, in which the ends count as another bolt. */
function roomInBlock({ wide, under }: Beside, d: number): Room {
  const keep = boltSpacing(d);
  const half = wide / 2 - keep.free;
  return { from: -half, to: half, rows: Math.min(MOST_ROWS, Math.floor(under / keep.along) - 1), columns: fit(2 * half, keep.across) };
}
const roomFor = ({ rows, columns }: Room) => (rows < LEAST_ROWS ? 0 : rows * columns);

const rowsOf = (count: number, { columns }: Room) => Math.max(LEAST_ROWS, Math.ceil(count / Math.max(1, columns)));
/** Length of the block that has room for so many bolts, mm. */
const longFor = (count: number, room: Room, d: number) => Math.ceil(((rowsOf(count, room) + 1) * boltSpacing(d).along) / TENS) * TENS;

type Way = 'bolts' | 'block';
const roomOf = (b: Beside, j: Joint, by: Way, d: number) => (by === 'bolts' ? roomInBeam(b, j.ends, d) : roomInBlock(b, d));

/** The block under a beam: as thick as the beam, as wide as the post; mm. */
export interface BearingBlock {
  readonly thick: number;
  readonly wide: number;
  readonly long: number;
}
export function blockSize(j: Joint, f: Fixing, find: Find): BearingBlock | null {
  const b = f.by === 'block' ? besideOf(j, find) : null;
  return b && { thick: b.thick, wide: b.wide, long: longFor(f.count, roomInBlock(b, f.d), f.d) };
}

/** What such a joint holds with all its bolts, kN; null where nobody may count on them. */
export function besideHolds(j: Joint, f: Fixing, { code, grade, find }: On): { readonly value: number; readonly ref: Ref } | null {
  const b = besideOf(j, find);
  if (!b || (f.by !== 'bolts' && f.by !== 'block')) return null;
  const room = roomFor(roomOf(b, j, f.by, f.d));
  if (f.count < LEAST_ROWS || f.count > room || (f.by === 'bolts' && besidePost(code))) return null;
  const one = boltPasses(b.thick, b.deep, { d: f.d as Size, isAlong: f.by === 'block' });
  const bolts = { value: f.count * one.value, ref: one.ref };
  if (f.by === 'bolts') return bolts;
  const press = crushing(code, grade, 'rain');
  const top = { value: (press.value * b.thick * b.wide) / 1000, ref: press.ref };
  return top.value < bolts.value ? top : bolts;
}

const NUT = 20; // mm of a bolt past the wood: washers and the nut
/** How a beam is held to the side of a post: as asked, else by bolts alone where they may be counted on and hold, else on a block. */
export function besideFixing(
  j: Joint,
  wish: JointSpec,
  force: number | null,
  on: On,
): { readonly fixing: Fixing; readonly ref: Ref | null } {
  const b = besideOf(j, on.find)!;
  const length = Math.ceil((b.thick + b.deep + NUT) / 10) * 10;
  const tried = (by: Way) => {
    const sizes = sizesIn(on.code).filter((d, _, all) => d === wish.d || !all.some((x) => x === wish.d));
    const all = sizes.map((d): { fixing: Fixing; holds: number } => {
      const room = roomOf(b, j, by, d);
      const most = Math.max(LEAST_ROWS, roomFor(room));
      const one = besideHolds(j, { by, d, length, count: LEAST_ROWS }, on);
      const needed = Math.ceil((LEAST_ROWS * (force ?? 0)) / (one?.value ?? Infinity) - 1e-9);
      // the same in every row
      const even = room.columns > 1 ? 2 * Math.ceil(needed / 2) : needed;
      const fixing: Fixing = { by, d, length: wish.length ?? length, count: Math.min(most, wish.count ?? Math.max(LEAST_ROWS, even)) };
      return { fixing, holds: besideHolds(j, fixing, on)?.value ?? -1 };
    });
    const isEnough = (x: (typeof all)[number]) => x.holds >= (force ?? 0) * 0.999;
    return all.find(isEnough) ?? all.reduce((p, q) => (q.holds > p.holds ? q : p));
  };
  const ref = besidePost(on.code);
  if (wish.by === 'bolts' || wish.by === 'block') return { fixing: tried(wish.by).fixing, ref };
  const [bolts, block] = [tried('bolts'), tried('block')];
  const isEnough = bolts.holds >= (force ?? 0) * 0.999;
  return { fixing: (isEnough || bolts.holds >= block.holds ? bolts : block).fixing, ref };
}

/** Bolts from the outside of the beam, in even rows. */
export function besidePlaced(
  j: Joint,
  f: Fixing,
  find: Find,
): { readonly fasteners: readonly Placed[]; readonly plates: readonly PlacedPlate[] } {
  const b = besideOf(j, find);
  if (!b) return { fasteners: [], plates: [] };
  const keep = boltSpacing(f.d);
  const spread = (n: number, from: number, to: number) =>
    Array.from({ length: n }, (_, i) => (n < 2 ? (from + to) / 2 : from + ((to - from) * i) / (n - 1)));
  const bolts = (count: number, room: Room, low: number, high: number): Placed[] => {
    const rows = Math.min(count, rowsOf(count, room));
    // where there is no room they stand in the middle, and the joint is not counted on
    const [from, to] = room.columns ? [room.from, room.to] : [0, 0];
    return spread(rows, high, low).flatMap((z, i) => {
      const here = Math.floor(count / rows) + (i < count % rows ? 1 : 0);
      return spread(here, from, to).map((x) => {
        const start = add(add(b.at, scale(b.along, x)), add(scale(UP, z), scale(b.into, -b.thick - 8)));
        return { from: start, to: add(start, scale(b.into, f.length)), d: f.d };
      });
    });
  };
  const inside = Math.max(b.high / 2 - keep.pressed, b.high / 6);
  const beam = (count: number) => bolts(count, roomInBeam(b, j.ends, f.d), -inside, inside);
  const block = blockSize(j, f, find);
  if (!block) return { fasteners: beam(f.count), plates: [] };
  const top = -b.high / 2;
  const mid = add(add(b.at, scale(UP, top - block.long / 2)), scale(b.into, -b.thick / 2));
  return {
    fasteners: [...beam(KEEPING), ...bolts(f.count, roomInBlock(b, f.d), top - block.long + keep.along, top - keep.along)],
    plates: [{ mid, up: scale(UP, block.long / 2), across: scale(b.along, block.wide / 2), out: scale(b.into, b.thick / 2), isWood: true }],
  };
}

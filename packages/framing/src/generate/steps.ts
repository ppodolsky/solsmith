import { RAD } from '@buildkit/physics';
import type { Material, StickMaterial } from '../materials/materials';
import { SpecError, type Builder } from './builder';
import { beside, dropAt, outOf, type Beside, type Doorway } from './rails';
import { rectOf, type Edge, type Side } from './region';

/** Stairs from the edge of a deck to the ground: boards between two sloped ones. */
export interface StepSizes {
  /** Which way they go down; wherever there is most room when left out. */
  readonly side?: Side;
  /** One of them at most, mm; how deep it is, and how wide all of them are. */
  readonly rise: number;
  readonly going: number;
  readonly width: number;
  readonly stringer: string;
  readonly tread: string;
}

/** Which side of a deck an edge is, as its direction runs anticlockwise. */
export const sideOf = ({ dir }: Edge): Side => (dir[0] ? (dir[0] > 0 ? 'front' : 'back') : dir[1] > 0 ? 'right' : 'left');
/** Boards of a step are so far apart, mm. */
const GAP = 5;
/** Longer treads get one more sloped board under them, mm. */
const TREAD = 600;
/** More of them than this want a handrail. */
export const HANDRAIL = 4;

/** Puts stairs in the middle of the longest free edge; the gap they need in the rail, or null when none are needed. */
export function buildSteps(b: Builder, place: Beside, s: StepSizes, find: (id: string) => Material | undefined): Doorway | null {
  const [stringer, tread] = [find(s.stringer), find(s.tread)] as (StickMaterial | undefined)[];
  if (stringer?.kind !== 'stick' || tread?.kind !== 'stick') throw new SpecError('needsStick');
  const wide = s.width + 2 * Math.max(stringer.width, tread.width);
  const list = place.edges
    .filter((e) => e.length >= wide + 100 && (!s.side || sideOf(e) === s.side) && dropAt(e, place.ground) > s.rise + 1)
    .sort((x, y) => y.length - x.length);
  for (const e of list) {
    // the middle first, then nearer to its ends
    for (const t of [0.5, 0.25, 0.75, 0, 1]) {
      const from = 50 + (e.length - wide - 100) * t;
      const got = flight(place, e, from, wide, s);
      if (!got) continue;
      // near the ground a high board would be all in it: one of the treads on edge does there
      const drop = got.count * got.rise;
      const isLow = stringer.height / Math.cos(Math.atan2(got.rise, s.going)) > drop - 10;
      draw(b, { edge: e, inner: from + (wide - s.width) / 2, ...got }, s, isLow ? tread : stringer, tread);
      if (got.count >= HANDRAIL) b.note({ code: 'handrail' });
      return { edge: e, from, to: from + wide };
    }
  }
  if (place.edges.some((e) => dropAt(e, place.ground) > s.rise + 1)) {
    if (s.side) throw new SpecError('noRoomForSteps');
    b.note({ code: 'noSteps' });
  }
  return null;
}

/** Steps down from an edge, the boards of which begin at `inner` along it. */
interface Flight {
  readonly edge: Edge;
  readonly inner: number;
  readonly count: number;
  readonly rise: number;
}

/** How many steps, and how high each is; null where something is in the way. */
function flight({ ground, isFree }: Beside, e: Edge, from: number, wide: number, s: StepSizes): Pick<Flight, 'count' | 'rise'> | null {
  const at = beside(e);
  let count = 1;
  let drop = 0;
  // the ground may fall away from the deck: more steps go further out
  for (let i = 0; i < 6; i++) {
    const foot = at(from + wide / 2, count * s.going, 0);
    drop = -ground(foot.x, foot.y);
    const next = Math.max(1, Math.ceil(drop / s.rise - 1e-6));
    if (next === count) break;
    count = next;
  }
  if (count < 2) return null;
  const [p, q] = [at(from, 20, 0), at(from + wide, count * s.going, 0)];
  const isClear = isFree(rectOf([[p.x, p.y], [q.x, q.y]])); // prettier-ignore
  return isClear ? { count, rise: drop / count } : null;
}

function draw(b: Builder, { edge, inner, count, rise }: Flight, s: StepSizes, stringer: StickMaterial, tread: StickMaterial): void {
  const at = beside(edge);
  const out = outOf(edge);
  const slope = Math.atan2(rise, s.going);
  const angle = slope / RAD;
  // its upper edge goes through the noses of the steps, its lower end is cut level on the ground
  const down = stringer.height / 2 / Math.cos(slope);
  const end = (s.going * (rise * count - down)) / rise;
  const bays = Math.ceil(s.width / TREAD);
  const each = (s.width - (bays - 1) * stringer.width) / bays;
  const from = (i: number) => inner + i * (each + stringer.width);
  for (let i = 0; i <= bays; i++) {
    const x = from(i) - stringer.width / 2;
    b.stick('step', stringer, at(x, 0, -down), at(x, end, -rise * count), { cutStart: -angle, cutEnd: 90 - angle });
  }
  const boards = Math.max(1, Math.round((s.going + GAP) / (tread.height + GAP)));
  for (let k = 1; k < count; k++)
    for (let j = 0; j < boards; j++) {
      const o = s.going * (k - 1) + tread.height * (j + 0.5) + GAP * j;
      const z = -rise * k - tread.width / 2;
      for (let i = 0; i < bays; i++) b.stick('step', tread, at(from(i), o, z), at(from(i) + each, o, z), { up: out });
    }
}

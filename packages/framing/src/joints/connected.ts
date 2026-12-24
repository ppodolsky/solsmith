import { add, cross, dot, scale, sub, unit, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { connectorOf, type Connector } from '../materials/connectors';
import type { Material } from '../materials/materials';
import { heldIn, type Held } from './connect';
import type { Fixed, Fixing } from './fixing';
import type { Placed, PlacedPlate, Placement } from './place';
import { reach, type Joint } from './touch';

/** Connectors where they go: their sides as flat plates and every nail, drawn with outside sizes only. */

type Find = (id: string) => Material | undefined;
const UP = vec(0, 0, 1);
const FLANGE = 35; // mm: what a hanger has on each side of the joist, with one row of nails in it
const SEAT = 60; // mm: how far a joist goes into its hanger
const RIM = 12; // mm from the edge of a plate to its nails
const HEAD = 3; // mm of a nail over the plate

interface Spot {
  /** The middle of the plate, on the wood; which way it faces, away from the wood, and its two halves. */
  readonly at: Vec3;
  readonly out: Vec3;
  readonly up: Vec3;
  readonly across: Vec3;
}

const plateOf = ({ at, out, up, across }: Spot, steel: number): PlacedPlate => ({
  mid: add(at, scale(out, steel / 2)),
  up,
  across,
  out: scale(out, steel / 2),
});

/** So many nails spread over a plate, in rows across it. */
function nailed({ at, out, up, across }: Spot, count: number, { nails, steel }: Connector): Placed[] {
  const [tall, wide] = [up, across].map((v) => Math.max(0, Math.hypot(v.x, v.y, v.z) - RIM)) as [number, number];
  const [a, b] = [unit(up) ?? UP, unit(across) ?? UP];
  const columns = Math.min(count, Math.max(1, Math.round(Math.sqrt((count * (wide + 1)) / (tall + 1)))));
  const rows = Math.ceil(count / columns);
  const share = (i: number, n: number, half: number) => (n < 2 ? 0 : -half + (2 * half * i) / (n - 1));
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / columns);
    const here = Math.min(columns, count - row * columns);
    const p = add(at, add(scale(a, share(row, rows, tall)), scale(b, share(i % columns, here, wide))));
    return { from: add(p, scale(out, steel + HEAD)), to: sub(p, scale(out, nails.length - steel)), d: nails.d };
  });
}
const built = (c: Connector, parts: readonly (readonly [spot: Spot, nails: number])[]): Placement => ({
  plates: parts.map(([spot]) => plateOf(spot, c.steel)),
  fasteners: parts.flatMap(([spot, count]) => nailed(spot, count, c)),
});
const level = (v: Vec3): Vec3 => unit(vec(v.x, v.y, 0)) ?? vec(1, 0, 0);

/** Round the end of a joist, against the side of its beam. */
function hanger(c: Connector, { held }: Held, at: Vec3): Placement {
  const into = level(scale(held.axes[0], dot(sub(at, held.mid), held.axes[0]) < 0 ? -1 : 1));
  const side = cross(UP, into);
  const under = held.mid.z - reach(held, UP);
  const middle = vec(at.x, at.y, under + c.tall / 2);
  const line = add(middle, scale(side, dot(sub(held.mid, middle), side)));
  const [half, tall] = [reach(held, side), scale(UP, c.tall / 2)];
  const [inJoist, inBeam] = c.nails.count;
  const sides = [1, -1].flatMap((s): [Spot, number][] => [
    [{ at: add(line, add(scale(side, s * half), scale(into, -SEAT / 2))), out: scale(side, s), up: tall, across: scale(into, SEAT / 2) }, inJoist / 2], // prettier-ignore
    [{ at: add(line, scale(side, s * (half + FLANGE / 2))), out: scale(into, -1), up: tall, across: scale(side, FLANGE / 2) }, inBeam / 2],
  ]);
  const seat: Spot = {
    at: add(line, add(scale(into, -SEAT / 2), scale(UP, -c.tall / 2))),
    out: scale(UP, -1),
    up: scale(into, SEAT / 2),
    across: scale(side, half),
  };
  return built(c, [...sides, [seat, 0]]);
}

/** One leg on the side of what is held, the other on what it stands on. */
function angle(c: Connector, count: number, { held, holder }: Held, at: Vec3): Placement {
  const isPost = Math.abs(held.axes[0].z) > 0.9;
  // angles stand at the sides of a rafter, and before and behind a post
  const side = isPost ? level(holder.axes[0]) : level(cross(held.axes[0], UP));
  const along = cross(UP, side);
  const upright = held.mid.z > holder.mid.z ? 1 : -1;
  const face = holder.mid.z + upright * reach(holder, UP);
  const wide = 2 * (isPost ? reach(held, along) : reach(holder, along));
  const slant = count > 1 && !isPost && wide >= 2 * c.wide ? wide / 4 : 0;
  const line = add(at, scale(side, dot(sub(isPost ? held.mid : { ...held.mid, z: at.z }, at), side)));
  const parts = [1, -1].slice(0, count).flatMap((s): [Spot, number][] => {
    const root = vec(line.x + side.x * s * reach(held, side) + along.x * s * slant, line.y + side.y * s * reach(held, side) + along.y * s * slant, face); // prettier-ignore
    const across = scale(along, c.wide / 2);
    return [
      [{ at: add(root, scale(UP, (upright * c.tall) / 2)), out: scale(side, s), up: scale(UP, c.tall / 2), across }, c.nails.count[0]],
      [{ at: add(root, scale(side, (s * c.tall) / 2)), out: scale(UP, upright), up: scale(side, c.tall / 2), across }, c.nails.count[1]],
    ];
  });
  return built(c, parts);
}

/** Up the side of a rafter from the side of its beam; a second one goes across from it. */
function tie(c: Connector, count: number, { held, holder }: Held, at: Vec3): Placement {
  const side = level(cross(held.axes[0], UP));
  const along = cross(UP, side);
  const top = holder.mid.z + reach(holder, UP);
  const [thick, wide] = [reach(held, side), reach(holder, along)];
  const middle = add(at, scale(along, dot(sub(holder.mid, at), along)));
  const line = add(middle, scale(side, dot(sub(held.mid, middle), side)));
  const half = { up: scale(UP, c.tall / 4), wide: c.wide / 2 };
  const parts = [1, -1].slice(0, count).flatMap((s): [Spot, number][] => {
    const corner = add(line, add(scale(side, s * thick), scale(along, s * wide)));
    const [low, high] = [top - c.tall / 4, top + c.tall / 4].map((z) => vec(corner.x, corner.y, z)) as [Vec3, Vec3];
    return [
      [{ at: sub(high, scale(along, s * half.wide)), out: scale(side, s), up: half.up, across: scale(along, half.wide) }, c.nails.count[0]],
      [{ at: add(low, scale(side, s * half.wide)), out: scale(along, s), up: half.up, across: scale(side, half.wide) }, c.nails.count[1]],
    ];
  });
  return built(c, parts);
}

/** Two plates over the sides of a post and the beam on it. */
function cap(c: Connector, { held, holder }: Held, at: Vec3): Placement {
  const [post, beam] = Math.abs(held.axes[0].z) > 0.9 ? [held, holder] : [holder, held];
  const along = level(beam.axes[0]);
  const side = cross(UP, along);
  const middle = add(at, scale(side, dot(sub(beam.mid, at), side)));
  const quarter = c.tall / 4;
  const parts = [1, -1].flatMap((s) =>
    [1, -1].map((z): [Spot, number] => [
      {
        at: add(middle, add(scale(side, s * reach(z > 0 === beam.mid.z > post.mid.z ? beam : post, side)), scale(UP, z * quarter))),
        out: scale(side, s),
        up: scale(UP, quarter),
        across: scale(along, reach(post, along)),
      },
      c.nails.count[0] / 2,
    ]),
  );
  return built(c, parts);
}

/** A U under the foot of a post, with bolts right through. */
function shoe(c: Connector, { held }: Held, at: Vec3): Placement {
  const side = Math.abs(2 * held.half[1] - c.wide) < Math.abs(2 * held.half[2] - c.wide) ? held.axes[1] : held.axes[2];
  const across = scale(cross(UP, side), reach(held, cross(UP, side)) * 0.6);
  const foot = add(at, scale(side, dot(sub(held.mid, at), side)));
  const sides = [1, -1].map((s) =>
    plateOf(
      { at: add(foot, add(scale(side, (s * c.wide) / 2), scale(UP, c.tall / 2))), out: scale(side, s), up: scale(UP, c.tall / 2), across },
      c.steel,
    ),
  );
  const seat = plateOf({ at: foot, out: UP, up: scale(side, c.wide / 2), across }, c.steel);
  const head = c.wide / 2 + c.steel + 8;
  const fasteners = Array.from({ length: c.nails.count[0] }, (_, i): Placed => {
    // seven of their Ø from the end of the post, four from each other
    const p = add(foot, scale(UP, 7 * c.nails.d + i * 4 * c.nails.d));
    return { from: add(p, scale(side, head)), to: add(p, scale(side, head - c.nails.length)), d: c.nails.d };
  });
  return { plates: [...sides, seat], fasteners };
}

export function connectorPlaced(j: Joint, f: Fixing, at: Vec3, find: Find): Placement {
  const [part, sides] = [connectorOf(f.part), heldIn(j, find)];
  if (!part || !sides) return { plates: [], fasteners: [] };
  switch (part.family) {
    case 'hanger':
      return hanger(part, sides, at);
    case 'angle':
      return angle(part, f.count, sides, at);
    case 'tie':
      return tie(part, f.count, sides, at);
    case 'cap':
      return cap(part, sides, at);
    case 'shoe':
      return shoe(part, sides, at);
  }
}

/** Where a connector is seen best from: square to its side. */
export function connectorEye({ joint: j, fixing: f }: Fixed, find: Find): Vec3 {
  const [part, sides] = [connectorOf(f.part), heldIn(j, find)];
  if (!part || !sides) return vec(0, 1, 0);
  const { held, holder } = sides;
  const isPost = Math.abs(held.axes[0].z) > 0.9;
  if (part.family === 'hanger') return cross(UP, level(j.dir));
  if (part.family === 'shoe') return level(held.axes[1]);
  if (part.family === 'angle' || part.family === 'cap') return cross(UP, level((isPost ? holder : held).axes[0]));
  return level(cross(held.axes[0], UP));
}

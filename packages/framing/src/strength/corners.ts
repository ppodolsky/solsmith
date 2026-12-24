import { G } from '@buildkit/physics';
import { firmGroundOf } from '../model/ground';
import { containerKind, FITTING } from '../materials/iso-container';
import type { Box, FramingModel, Member } from '../model/model';
import { EMPTY_CONTAINER, UNEVEN } from './assumed';
import { sticksOf, type Find } from './bodies';
import type { PileLoad } from './piles';
import type { Force } from './types';

/** What a roof brings to a container, kN; nothing when there is none. */
export type OnBox = Force & { readonly rests: number };
const NOTHING: OnBox = { down: 0, up: 0, rests: 0 };
/** From the middle of a corner fitting to a pile that carries it, mm, and from its foot to the head of the pile. */
const [ASIDE, BELOW] = [250, 60];
const TOUCHING = 50; // mm
const high = (m: Member) => (m.start.z > m.end.z ? m.start : m.end);
const low = (m: Member) => (m.start.z > m.end.z ? m.end : m.start);

/**
 * Piles under the corner fittings of a container, which is how it bears, with what those bring: the
 * container with what is in it, and the roof on it. None unless there is one at every corner.
 */
export function cornerPiles(
  model: Pick<FramingModel, 'items' | 'land'>,
  find: Find,
  box: Box,
  { cargo, margin }: { readonly cargo: number; readonly margin: number },
  roof: OnBox = NOTHING,
): readonly PileLoad[] {
  const kind = containerKind(box);
  if (!kind) return [];
  const [alongX, alongY] = kind.turned ? [FITTING.y, FITTING.x] : [FITTING.x, FITTING.y];
  const { origin: o, size: s } = box;
  const sticks = sticksOf(model, find);
  const posts = sticks.flatMap(({ m }) => (m.role === 'post' ? [low(m)] : []));
  // a post beside the container has its own pile, as near to the corner as that
  const carriesPost = (m: Member) =>
    posts.some((p) => Math.hypot(p.x - high(m).x, p.y - high(m).y) < TOUCHING && Math.abs(p.z - high(m).z) < TOUCHING);
  const piles = sticks.filter(({ m }) => m.role === 'pile' && !carriesPost(m));
  const ground = firmGroundOf(model);
  const empty = ((Math.max(s.x, s.y) / 1000) * EMPTY_CONTAINER * G) / 4;
  const down = (cargo * G * 1.2 * margin + roof.down * UNEVEN) / 4;
  const up = Math.max(0, (roof.up * UNEVEN) / 4 - 0.9 * empty);
  const corners = [o.x + alongX, o.x + s.x - alongX].flatMap((x) => [o.y + alongY, o.y + s.y - alongY].map((y) => ({ x, y })));
  const under = corners.flatMap(({ x, y }) => {
    const pile = piles.find(({ m }) => {
      const head = high(m);
      return Math.hypot(head.x - x, head.y - y) <= ASIDE && Math.abs(head.z - o.z) <= BELOW;
    });
    return pile ? [{ ...pile, down, up, rests: 0.9 * empty + roof.rests / 4, weight: 0, ground: ground(x, y) }] : [];
  });
  return under.length === corners.length ? under : [];
}

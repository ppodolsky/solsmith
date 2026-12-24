import { add, dot, scale, sub, unit } from '@buildkit/geometry/vec3';
import { memberLength } from '../model/geometry';
import type { Member } from '../model/model';
import type { Joint } from './touch';

/** What only the joints together tell: which joists have nothing but their fasteners to bear them, and which posts have two beams end to end. */

const NEAR = 300; // mm from the end of a joist to what still bears that end

/** Of a joint where one stick lies on the other, the upper and the lower one. */
function lying({ first, second, dir }: Joint): readonly [upper: Member, lower: Member] | null {
  if (!second || Math.abs(dir.z) < 0.5) return null;
  return dir.z < 0 ? [first, second] : [second, first];
}

/** Boards that lie side by side with each one. */
function twinsOf(joints: readonly Joint[]): ReadonlyMap<string, readonly Member[]> {
  const twins = new Map<string, Member[]>();
  for (const { kind, first, second } of joints)
    if (kind === 'plies' && second)
      for (const [a, b] of [[first, second], [second, first]] as const) twins.set(a.id, [...(twins.get(a.id) ?? []), b]); // prettier-ignore
  return twins;
}

/** Which of the two hangs: the joist that ends there. */
export const hungIn = ({ first, second, slanted }: Joint): Member => (slanted ? first : second!);

/**
 * Joists that end at the side of a beam and lie on nothing there hang on it: `hung`. The board across
 * the ends of joists that lie on beams of their own is only nailed to them, and where nothing is drawn
 * under either of them, a foundation goes round there and bears both.
 */
export function hungOnes(joints: readonly Joint[]): readonly Joint[] {
  const borneAt = new Map<string, Joint['at'][]>();
  const held = new Set<string>();
  for (const j of joints) {
    const pair = lying(j);
    if (pair) borneAt.set(pair[0].id, [...(borneAt.get(pair[0].id) ?? []), j.at]);
    if (j.kind === 'rim') held.add(j.second!.id);
  }
  const twins = twinsOf(joints);
  const borne = (id: string) => borneAt.get(id) ?? [];
  const lies = (id: string) => borne(id).length > 0 || (twins.get(id) ?? []).some((t) => borne(t.id).length > 0);
  return joints.map((j) => {
    const { kind, first, second, dir } = j;
    if (!second || (kind !== 'rim' && kind !== 'joist') || Math.abs(dir.z) > 0.5) return j;
    const isFirst = kind === 'joist';
    const [joist, bearer] = isFirst ? [first, second] : [second, first];
    const way = unit(sub(joist.end, joist.start))!;
    if (Math.abs(dot(way, dir)) < 0.7) return j; // it goes past
    const places = borne(joist.id).map((p) => Math.abs(dot(sub(p, j.at), way)));
    const isBorne = places.some((d) => d < Math.min(NEAR, memberLength(joist) / 2)) || new Set(places.map(Math.round)).size > 1;
    if (isBorne || (!lies(bearer.id) && bearer.role === 'joist' && !held.has(bearer.id))) return j;
    return { ...j, kind: 'hung' };
  });
}

/** Marks beams that meet end to end over a post: what holds a beam there is not a joint of the two. */
export function splicedOnes(joints: readonly Joint[]): readonly Joint[] {
  const key = ({ first, second, dir }: Joint) => {
    const isPost = Math.abs(first.end.z - first.start.z) > 1;
    return `${isPost ? first.id : second!.id} ${isPost === dir.z > 0 ? 'top' : 'foot'}`;
  };
  const count = new Map<string, number>();
  for (const j of joints) if (j.kind === 'beam') count.set(key(j), (count.get(key(j)) ?? 0) + 1);
  return joints.map((j) => (j.kind === 'beam' && count.get(key(j))! > 1 ? { ...j, isSpliced: true } : j));
}

/**
 * A beam that goes past the side of a post is one joint, however many boards it is made of: only the
 * nearest one touches the post, and the same bolts go through all. Two of its boards that meet end to
 * end there are one as well.
 */
export function besideOnes(joints: readonly Joint[]): readonly Joint[] {
  if (!joints.some((j) => j.kind === 'side')) return joints;
  const twins = twinsOf(joints);
  const seen = new Set<string>();
  return joints.flatMap((j) => {
    if (j.kind !== 'side') return [j];
    const [beam, post] = [j.first, j.second!];
    const key = [post.id, ...[j.dir.x, j.dir.y].map((v) => v.toFixed(2)), Math.round(beam.start.z)].join();
    if (seen.has(key)) return [];
    seen.add(key);
    const way = unit(sub(beam.end, beam.start))!;
    const middle = dot(post.start, way);
    const all = new Map([[beam.id, beam]]);
    for (const { id } of all.values()) for (const twin of twins.get(id) ?? []) all.set(twin.id, twin);
    const here = [...all.values()]
      .map((m) => ({
        off: Math.round(dot(m.start, j.dir)),
        ends: [dot(m.start, way), dot(m.end, way)].sort((p, q) => p - q) as [number, number],
      }))
      .filter(({ ends: [from, to] }) => from < middle + ACROSS && to > middle - ACROSS);
    if (!here.length) return [{ ...j, ends: [0, 0] as const }]; // it ends before the middle of the post
    const plies = new Set(here.map((b) => b.off)).size;
    const ends = [Math.min(...here.map((b) => middle - b.ends[0])), Math.min(...here.map((b) => b.ends[1] - middle))] as const;
    return [{ ...j, at: add(j.at, scale(way, middle - dot(j.at, way))), ends, ...(plies > 1 && { plies }) }];
  });
}
const ACROSS = 1; // mm: boards that meet over the middle of a post are both there

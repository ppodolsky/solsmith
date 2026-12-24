import type { Flat } from '@buildkit/geometry';
import { isPileMaterial, widthOfPile, type Material, type StickMaterial } from '../materials/materials';
import { boundsOf, isUpright, itemPoints } from '../model/geometry';
import type { Item, Member } from '../model/model';
import { posed, undone, type Pose } from '../model/pose';
import type { Prop } from './around';
import { boardsIn } from './terrace';
import { overlap, type Field, type Rect } from './region';

/** What stands there already and can carry a deck as well, or is too near for piles of its own. In the axes of the deck, mm. */

/** A post that goes up past a deck: a beam lies against its side and is bolted to it. */
export interface Stand {
  readonly id: string;
  readonly rect: Rect;
  readonly from: number;
  readonly to: number;
}
/** A pile that is in the ground: the middle of its head, and how wide it is where it is widest. */
export interface Driven {
  readonly id: string;
  readonly at: Flat;
  readonly wide: number;
}

type Find = (id: string) => Material | undefined;
/** Thinner ones carry nothing beside what they are there for, and are too thin for a bolt. */
const LEAST = 88;
/** A post goes on over a beam at least so far, or it would be under it. */
export const PAST = 300;

const uprights = (items: readonly Item[]) => items.filter((i): i is Member => i.kind === 'member' && isUpright(i));

export function standsIn(items: readonly Item[], find: Find, pose: Pose): Stand[] {
  const back = undone(pose);
  return uprights(items).flatMap((m): Stand[] => {
    const mat = m.role === 'post' ? find(m.material) : undefined;
    if (mat?.kind !== 'stick' || mat.pile || Math.min(mat.width, mat.height) < LEAST) return [];
    const { min, max } = boundsOf(itemPoints(m, find).map((p) => posed(back, p)))!;
    const [wide, deep] = [max.x - min.x, max.y - min.y];
    // turned by some odd angle it has no side that a beam can lie against
    if (Math.abs(wide * deep - mat.width * mat.height) > 0.02 * wide * deep) return [];
    return [{ id: m.id, rect: { x0: min.x, y0: min.y, x1: max.x, y1: max.y }, from: min.z, to: max.z }];
  });
}
export function drivenIn(items: readonly Item[], find: Find, pose: Pose): Driven[] {
  const back = undone(pose);
  return uprights(items).flatMap((m): Driven[] => {
    const mat = find(m.material);
    if (!isPileMaterial(mat)) return [];
    const p = posed(back, m.start.z > m.end.z ? m.start : m.end);
    return [{ id: m.id, at: [p.x, p.y], wide: widthOfPile(mat) }];
  });
}
/** Posts in one line along the beams of a part. */
export interface PropRow {
  readonly v0: number;
  readonly v1: number;
  readonly at: readonly number[];
}
const IN_LINE = 5; // mm
export function rowsIn(props: readonly Prop[]): PropRow[] {
  const rows: PropRow[] = [];
  for (const p of props) {
    const k = rows.findIndex((r) => Math.abs(r.v0 - p.v0) < IN_LINE && Math.abs(r.v1 - p.v1) < IN_LINE);
    const at = (p.u0 + p.u1) / 2;
    if (k < 0) rows.push({ v0: p.v0, v1: p.v1, at: [at] });
    else rows[k] = { ...rows[k]!, at: [...rows[k]!.at, at].sort((a, b) => a - b) };
  }
  return rows;
}

/** Between the edge of a deck and the outer side of a beam against posts, over what it is elsewhere at most: boards reach over that. */
export const LIP = 30;
/** An edge of a deck gives way to posts there by no more than this. */
const GIVES = 260;
/** Between a post and the joist behind it, mm. */
const CLEAR = 25;

type EdgeOf = keyof Rect;
const ACROSS = { x0: 'x1', y0: 'y1', x1: 'x0', y1: 'y0' } as const satisfies Record<EdgeOf, EdgeOf>;
const sign = (k: EdgeOf) => (k.endsWith('0') ? -1 : 1);
const SAME = 20; // mm between parts of one deck at most

/** What is near a deck: posts that may carry it, and room that has to stay free. */
export interface Near {
  readonly posts: readonly Stand[];
  readonly rooms: readonly Rect[];
}
/** How much of two of them is in both, mm². */
const shared = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

export interface Edged {
  readonly board: StickMaterial;
  /** Width of a beam, and from the edge to its middle as a rule. */
  readonly beam: number;
  readonly foot: number;
  /** Thickness of a joist: one goes across behind posts that a deck goes past. */
  readonly joist: number;
}

/** The edges of a part: along its boards, and the one its last board is at. */
const edgesIn = ({ along, from }: Field) => {
  const [a, c] = along === 'x' ? (['x0', 'y0'] as const) : (['y0', 'x0'] as const);
  return { ends: [a, ACROSS[a]] as const, inner: from === 'low' ? c : ACROSS[c], outer: from === 'low' ? ACROSS[c] : c };
};
/** Whether another part goes on there. */
const goesOn = (fields: readonly Field[], { rect: r }: Field, k: EdgeOf) =>
  fields.some(({ rect: o }) => o !== r && Math.abs(o[ACROSS[k]] - r[k]) < SAME && overlap(grownRect(r, SAME), o));
const grownRect = (r: Rect, by: number): Rect => ({ x0: r.x0 - by, y0: r.y0 - by, x1: r.x1 + by, y1: r.y1 + by });
/** An edge of the deck elsewhere, in all the parts that share it. */
const moved = (fields: readonly Field[], k: EdgeOf, from: number, to: number): Field[] =>
  fields.map((f) => (Math.abs(f.rect[k] - from) < 1 ? { ...f, rect: { ...f.rect, [k]: to } } : f));

/**
 * The deck with edges a little further out or in, so that the beams along them lie against posts there.
 * `along`: beams go the way the boards do now, and the outer one is at the last board. `across`: they go
 * the other way, past the posts, and the ones at both ends of the deck lie against the posts there.
 * Null when it is so already, or no post is near an edge.
 */
export function snugTo({ posts, rooms }: Near, fields: readonly Field[], e: Edged, beams: 'along' | 'across'): Field[] | null {
  let now = [...fields];
  const move = (k: EdgeOf, from: number, to: number | null) => {
    if (to === null || Math.abs(to - from) <= 1) return;
    const next = moved(now, k, from, to);
    // it does not grow into where a door swings
    const inRoom = (all: readonly Field[]) => all.reduce((s, f) => s + rooms.reduce((r, o) => r + shared(f.rect, o), 0), 0);
    if (inRoom(next) <= inRoom(now)) now = next;
  };
  fields.forEach((f) => {
    const { ends, outer } = edgesIn(f);
    if (beams === 'along') {
      move(outer, f.rect[outer], outerAt(f, posts, e));
      return;
    }
    const far = pastPosts(f, posts, outer, CLEAR + e.joist);
    move(outer, f.rect[outer], far);
    const reached = far === null ? f : { ...f, rect: { ...f.rect, [outer]: far } };
    for (const k of ends) if (!goesOn(fields, f, k)) for (const to of endsAt(reached, posts, k, e)) move(k, f.rect[k], to);
  });
  return now.some((f, i) => f !== fields[i]) ? now : null;
}

/** Where the last board has to be for the beam under it to lie against posts, on this side of them or on the other. */
function outerAt(f: Field, posts: readonly Stand[], { board, beam, foot }: Edged): number | null {
  const { ends, inner, outer } = edgesIn(f);
  const { rect: r } = f;
  const out = sign(outer);
  const width = Math.abs(r[outer] - r[inner]);
  const middles = posts
    .filter(({ rect: s }) => s[ends[1]] > r[ends[0]] && s[ends[0]] < r[ends[1]])
    .flatMap(({ rect: s }) => [out * (s[inner] - r[inner]) - beam / 2, out * (s[outer] - r[inner]) + beam / 2]);
  const fits = middles.flatMap((v) =>
    [foot, foot + LIP].flatMap((edge) => {
      const wide = boardsIn(v + edge, board).width;
      return wide >= v + beam / 2 && Math.abs(wide - width) <= GIVES ? [wide] : [];
    }),
  );
  const best = nearest(fits, width);
  return best === null ? null : r[inner] + out * best;
}
/** A little past posts that it nearly reaches. */
function pastPosts(f: Field, posts: readonly Stand[], outer: EdgeOf, by: number): number | null {
  const out = sign(outer);
  const { rect: r } = f;
  const near = posts.filter(({ rect: s }) => overlap(s, { ...r, [outer]: r[outer] + out * GIVES }));
  const short = near.map(({ rect: s }) => out * (s[outer] - r[outer]) + by).filter((v) => v > 0 && v <= GIVES);
  return short.length ? r[outer] + out * Math.max(...short) : null;
}
/** Where the deck may end for the beam there to lie against a post, outside of it or inside, the nearest first. */
function endsAt({ rect: r }: Field, posts: readonly Stand[], k: EdgeOf, { beam, foot }: Edged): number[] {
  const out = sign(k);
  const near = posts.filter(({ rect: s }) => overlap(s, grownAt(r, k, GIVES)));
  const ends = near.flatMap(({ rect: s }) => [s[k] + out * (beam / 2 + foot), s[ACROSS[k]] - out * (beam / 2 - foot)]);
  const off = (v: number) => Math.abs(v - r[k]);
  return ends.filter((v) => off(v) <= GIVES).sort((a, b) => off(a) - off(b));
}
const grownAt = (r: Rect, k: EdgeOf, by: number): Rect => ({ ...r, [k]: r[k] + sign(k) * by });
const nearest = (list: readonly number[], to: number): number | null =>
  list.length ? list.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a)) : null;

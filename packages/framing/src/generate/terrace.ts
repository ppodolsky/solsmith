import type { Flat } from '@buildkit/geometry';
import { vec } from '@buildkit/geometry/vec3';
import { isPad, widthOfPile, type Material, type StickMaterial } from '../materials/materials';
import { boundsOf, itemPoints } from '../model/geometry';
import type { Member, Notch } from '../model/model';
import type { Pose } from '../model/pose';
import { axesOf, type Axes } from './axes';
import { joined, type Framed } from './joined';
import { AROUND, frameAround, type Frame, type Hole, type Line, type Prop } from './around';
import { Builder, SpecError, type Generated } from './builder';
import { drivePile, type PileUnder } from './fixings';
import { pliesOf, splitRun, without, type Run } from './layout';
import { farFrom, grown, inStrip, type Obstacle } from './obstacles';
import { highestStack, isPadOver, layPads, padAside, padAt, padReach, padsApart } from './pads';
import { putAt } from './place';
import { buildRails, type RailSizes } from './rails';
import { edgesOf, overlap, rectOf, type Edge, type Field, type Rect } from './region';
import { restsUnder } from './rests';
import { PAST, type Driven, type Stand } from './stands';
import { buildSteps, type StepSizes } from './steps';

/**
 * A deck of boards on joists, beams and piles. It is given an outline as rectangles, and what stands
 * there as outlines over some heights; it knows no more than that about either. In its own axes the
 * top of the boards is at 0.
 */
export interface TerraceSpec {
  readonly pose: Pose;
  readonly fields: readonly Field[];
  readonly obstacles: readonly Obstacle[];
  readonly decking: string;
  readonly joist: string;
  readonly joistSpacing: number;
  readonly beam: string;
  /** Sticks side by side that make a beam. */
  readonly plies: number;
  /** Lines of beams under each part, and the width that so many are for; the widest one gets more. */
  readonly beams: number;
  readonly wide?: number;
  /** mm between piles along a beam at most. */
  readonly bay: number;
  readonly piles: PileUnder;
  /** Posts that are there already and carry its beams as well. */
  readonly stands?: readonly Stand[];
  /** Piles of others, and between two piles at least, from middle to middle, in widths of the wider one; without that they only do not touch. */
  readonly driven?: readonly Driven[];
  readonly pilesApart?: number;
  /** Joists that go past an opening, and headers across it: one or two side by side. */
  readonly trimmers: number;
  /** `stacked`: joists lie on the beams; `level`: they end between them, for a deck close to the ground. */
  readonly frame: 'stacked' | 'level';
  readonly rail: RailSizes | null;
  readonly steps: StepSizes | null;
  /** Level of the ground in its own axes, so below zero. */
  readonly ground: (x: number, y: number) => number;
}

type Find = (id: string) => Material | undefined;

/** mm. */
export const TERRACE = {
  /** Between the ground and the lowest wood. */
  air: 30,
  /** From what stands there: of the frame, and of boards. */
  clear: 20,
  boards: 10,
  /** From the edge to the middle of the outer beams, where joists lie on them. */
  inset: 300,
  /** A deck no narrower than this has a frame. */
  least: 600,
  most: 60_000,
  /** Left of a board beside a notch at least. */
  left: 40,
  /** Between a pile, as wide as it is anywhere, and what stands or lies beside it. */
  blade: 20,
  /** Boards and gravel no higher than this over the ground: a pile goes through them. */
  soft: 100,
} as const;

/** From the top of the boards down to the heads of the piles, mm. */
export function depthOf(find: Find, s: Pick<TerraceSpec, 'decking' | 'joist' | 'beam' | 'frame'>): number {
  const [board, joist, beam] = [s.decking, s.joist, s.beam].map((id) => stickIn(find, id)) as [StickMaterial, StickMaterial, StickMaterial];
  return board.width + (s.frame === 'level' ? Math.max(joist.height, beam.height) : joist.height + beam.height);
}
function stickIn(find: Find, id: string): StickMaterial {
  const m = find(id);
  if (m?.kind !== 'stick') throw new SpecError('needsStick');
  return m;
}

/** No frame can be there: for something in its way, or because its own sizes do not go together. */
const blockedBy = (id: string | null | undefined): SpecError =>
  id ? new SpecError('terraceBlocked', undefined, id) : new SpecError('terraceLoose');

/** From the middle of a pile to the edge of its blade. */
const bladeOf = (m: StickMaterial) => Math.max(m.width, m.height, m.pile?.helix?.diameter ?? 0) / 2;
/** Whether a post goes past a beam, from under it to well over it. */
const goesPast = (s: Stand, low: number, high: number) => s.from <= low + 1 && s.to >= high + PAST;

/** How wide a deck comes out: whole boards, no wider than asked for. */
export function boardsIn(width: number, board: StickMaterial): { readonly count: number; readonly gap: number; readonly width: number } {
  const [least, most] = board.deck?.gap ?? [5, 5];
  const b = board.height;
  const count = Math.max(1, Math.floor((width + least + 0.5) / (b + least)));
  const gap = count > 1 ? Math.min(most, Math.max(least, (width - count * b) / (count - 1))) : least;
  return { count, gap, width: count * b + (count - 1) * gap };
}
/** A part as wide as its boards make it. */
function fitted(f: Field, board: StickMaterial): Field {
  const { width } = boardsIn(f.along === 'x' ? f.rect.y1 - f.rect.y0 : f.rect.x1 - f.rect.x0, board);
  const { x0, x1, y0, y1 } = f.rect;
  const low = f.from === 'low';
  const rect = f.along === 'x' ? { x0, x1, ...(low ? { y0, y1: y0 + width } : { y0: y1 - width, y1 }) } : { y0, y1, ...(low ? { x0, x1: x0 + width } : { x0: x1 - width, x1 }) }; // prettier-ignore
  return { ...f, rect };
}

/**
 * The same surface with its boards the other way: beams then end at what a deck stands beside, where
 * there is no room for piles along it. Null where whole boards would leave a hole between two parts.
 */
export function turned(fields: readonly Field[], board: StickMaterial): Field[] | null {
  const all = fields.map((f): Field | null => {
    const along = f.along === 'x' ? 'y' : 'x';
    const [low, high, a, c] = along === 'x' ? (['y0', 'y1', 'x0', 'x1'] as const) : (['x0', 'x1', 'y0', 'y1'] as const);
    const goesOn = (at: number, k: keyof Rect) =>
      fields.some(({ rect: o }) => o !== f.rect && Math.abs(o[k] - at) < BESIDE && o[a] < f.rect[c] && o[c] > f.rect[a]);
    const ends = [goesOn(f.rect[low], high), goesOn(f.rect[high], low)];
    const wide = f.rect[high] - f.rect[low];
    if (ends[0] && ends[1] && wide - boardsIn(wide, board).width > BESIDE) return null;
    return { rect: f.rect, along, from: ends[1] && !ends[0] ? 'high' : 'low' };
  });
  return all.some((f) => !f) ? null : (all as Field[]);
}
const BESIDE = 20; // mm between parts of one deck, and between a post and what is fastened to it, at most

/** How many things in its place are too large for boards alone to go round. */
export function openingsIn(s: Omit<TerraceSpec, 'frame'>, find: Find): number {
  const low = -depthOf(find, { ...s, frame: 'stacked' });
  const fields = s.fields.map((f) => f.rect);
  const reach = 3 * AROUND.over;
  return s.obstacles.filter((o) => {
    const r = rectOf(o.ring);
    const isLarge = r.x1 - r.x0 > reach || r.y1 - r.y0 > reach;
    return isLarge && o.to > low && o.from < 0 && fields.some((f) => overlap(r, f));
  }).length;
}

export function generateTerrace(s: TerraceSpec, find: Find, group: string, name: string): Generated {
  return putAt(new Terrace(s, find, group).build(name), vec(0, 0, 0), s.pose, find);
}

/** A part with what stands in it, in its own axes. */
interface Part extends Framed {
  readonly local: readonly Obstacle[];
}

/** Where a pile goes, and where else its beam would lie on it as well. */
interface Spot {
  readonly at: Flat;
  readonly ways: readonly Flat[];
}

class Terrace {
  private readonly b: Builder;
  private readonly board: StickMaterial;
  private readonly joist: StickMaterial;
  private readonly beam: StickMaterial;
  private readonly pile: StickMaterial;
  private readonly heads: Flat[] = [];
  private readonly pads: (Spot & { readonly head: number })[] = [];
  /** It stands on slabs on the ground. */
  private readonly onPads: boolean;
  /** Its piles keep so far from each other that this is what counts at a short beam. */
  private readonly isSpaced: boolean;

  constructor(
    private readonly s: TerraceSpec,
    private readonly find: Find,
    group: string,
  ) {
    this.b = new Builder(group);
    [this.board, this.joist, this.beam] = [s.decking, s.joist, s.beam].map((id) => stickIn(find, id)) as [StickMaterial, StickMaterial, StickMaterial]; // prettier-ignore
    const pile = find(s.piles.material);
    if (pile?.kind !== 'stick' || !pile.pile) throw new SpecError('needsPile');
    this.pile = pile;
    this.onPads = isPad(pile);
    this.isSpaced = this.onPads || !!s.pilesApart;
    if (!(s.plies >= 1 && s.plies <= 4)) throw new SpecError('plies');
    if (!(s.joistSpacing >= 100 && s.bay >= 300) || !(s.beams >= 2 && s.beams <= 40)) throw new SpecError('spacing');
    if (this.board.deck && s.joistSpacing > this.board.deck.reach + 1) throw new SpecError('deckReach', this.board.deck.reach);
  }

  build(name: string): Generated {
    const { s, b, board, find } = this;
    // joists end at the side of beams there, and rest on their whole height
    if (s.frame === 'level' && this.beam.height < this.joist.height - 1) throw new SpecError('beamLow');
    if (!s.fields.length) throw new SpecError('terraceSmall', TERRACE.least);
    const sizes = s.fields.flatMap(({ rect: r }) => [r.x1 - r.x0, r.y1 - r.y0]);
    if (Math.min(...sizes) < TERRACE.least) throw new SpecError('terraceSmall', TERRACE.least);
    if (Math.max(...sizes) > TERRACE.most) throw new SpecError('other');
    const fields = s.fields.map((f) => fitted(f, board));
    this.clearOfGround(fields);
    this.lowEnough(fields);
    this.clearOfRooms(fields);
    const parts = fields.map((f) => this.framePart(axesOf(f)));
    const { low: under, beamTop, beamWidth } = this.levels();
    const inWay = s.obstacles.filter((o) => o.to > under + 1 && o.from < beamTop - 1).map((o) => rectOf(grown(o.ring, TERRACE.clear)));
    const most = s.frame === 'level' ? BESIDE + this.foot() : 1.5 * TERRACE.inset;
    for (const p of this.isSpaced ? joined(parts, { beam: beamWidth, most, inWay }) : parts) this.part(p);

    const edges = this.freeEdges(fields.map((f) => f.rect));
    const low = -depthOf(find, s) + (s.frame === 'stacked' ? this.beam.height : 0);
    const place = { edges, ground: s.ground, low, isFree: (r: Rect) => this.isFree(r, fields) };
    const doorway = s.steps ? buildSteps(b, place, s.steps, find) : null;
    this.layPads();
    if (s.rail) buildRails(b, place, s.rail, doorway, find);
    return b.done({ name });
  }

  /** The frame may not lie on the ground, wherever that is highest under it. */
  private clearOfGround(fields: readonly Field[]): void {
    const least = depthOf(this.find, this.s) + TERRACE.air;
    const high = Math.max(...fields.map(({ rect }) => highest(rect, this.s.ground)));
    if (-high < least - 0.5) throw new SpecError('terraceLow', Math.ceil(least));
  }
  /** A part that would be mostly a hole, so that a door can swing there, is none. */
  private clearOfRooms(fields: readonly Field[]): void {
    for (const { rect: f } of fields)
      for (const o of this.s.obstacles) {
        if (!o.isRoom || o.from > -1 || o.to < -this.board.width) continue;
        const r = rectOf(o.ring);
        const [w, h] = [Math.min(r.x1, f.x1) - Math.max(r.x0, f.x0), Math.min(r.y1, f.y1) - Math.max(r.y0, f.y0)];
        if (w > 0 && h > 0 && w * h > ((f.x1 - f.x0) * (f.y1 - f.y0)) / 2) throw new SpecError('terraceRoom', undefined, o.id);
      }
  }
  /** Whether something can be put beside the deck: nothing stands there, and it is not the deck itself. */
  private isFree(r: Rect, fields: readonly Field[]): boolean {
    const over = this.s.obstacles.filter((o) => o.to > this.s.ground((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2) + 50 && o.from < 1000);
    return ![...fields.map((f) => f.rect), ...over.map((o) => rectOf(o.ring))].some((o) => overlap(o, r));
  }
  /** Edges with nothing beside them that stands higher than the deck. */
  private freeEdges(rects: readonly Rect[]): Edge[] {
    const tall = this.s.obstacles.filter((o) => !o.isRoom && o.to > 300 && o.from < 900);
    return edgesOf(rects, tall.map((o) => rectOf(grown(o.ring, 100)))); // prettier-ignore
  }

  private highest(): number {
    return Math.floor(depthOf(this.find, this.s) + highestStack(this.pile));
  }
  /** On slabs it can be no higher than they go. */
  private lowEnough(fields: readonly Field[]): void {
    if (!this.onPads) return;
    const most = this.highest();
    const low = Math.min(...fields.map(({ rect }) => lowest(rect, this.s.ground)));
    if (-low > most + 0.5) throw new SpecError('terraceHigh', most);
  }

  // ---- one part

  /** Over and under the frame, from the top of the boards, and how wide a beam is. */
  private levels() {
    const { s, joist, beam, board } = this;
    const below = -board.width;
    const joistLow = below - joist.height;
    const beamTop = s.frame === 'level' ? below : joistLow;
    return { below, joistLow, beamTop, low: beamTop - beam.height, beamWidth: beam.width * s.plies };
  }

  /** From the edge of a deck, or from a wall, to the middle of a beam at least. */
  private foot(): number {
    const { pile, s, beam } = this;
    // a slab reaches past the edge, or lies aside of its beam where it cannot
    if (this.onPads) return (beam.width * s.plies) / 2;
    return Math.max((beam.width * s.plies) / 2, s.frame === 'level' ? Math.max(pile.width, pile.height) / 2 : bladeOf(pile));
  }

  /** Where the sticks of a part go, before anything is put there. */
  private framePart(a: Axes): Part {
    const { s, joist, board } = this;
    const { beamTop, joistLow, low, beamWidth } = this.levels();
    const isLevel = s.frame === 'level';
    // a wall may stand right beside the deck, and a pile needs room there
    const foot = this.foot();
    const inset = isLevel ? foot : Math.max(foot, Math.min(TERRACE.inset, a.width / 5));
    const longest = Math.max(...board.stock);
    const spans = a.length <= longest ? 1 : Math.ceil(a.length / Math.max(500, longest - 200));

    const local = s.obstacles.map((o) => ({ ...o, ring: o.ring.map(a.back) }));
    const between = (from: number, to: number) => local.filter((o) => o.to > from + 1 && o.from < to - 1);
    const stands = (s.stands ?? []).filter((x) => goesPast(x, low, beamTop));
    const posts = new Set(stands.map((x) => x.id));
    const own = local.filter((o) => posts.has(o.id)).map((o) => rectOf(o.ring));
    const holeOf = (o: Obstacle): Hole => {
      const [r, real] = [rectOf(o.isRoom ? o.ring : grown(o.ring, TERRACE.clear)), rectOf(o.ring)];
      // a clamp or a bolt behind a post is no wider than that, and nothing comes nearer to it
      const isBehind = own.some((p) => real.y0 >= p.y0 - 1 && real.y1 <= p.y1 + 1 && r.x0 < p.x1 + BESIDE && r.x1 > p.x0 - BESIDE);
      return { u0: r.x0, u1: r.x1, v0: isBehind ? real.y0 : r.y0, v1: isBehind ? real.y1 : r.y1, ids: [o.id], ...(isBehind && { isPost: true }) }; // prettier-ignore
    };
    /** A beam may touch a post: it hangs on that. */
    const beamHole = (o: Obstacle): Hole => {
      if (!posts.has(o.id)) return holeOf(o);
      const r = rectOf(o.ring);
      return { u0: r.x0, u1: r.x1, v0: r.y0, v1: r.y1, ids: [o.id] };
    };
    const { pilesApart } = s;
    const shortest = this.onPads
      ? padsApart(this.pile) + 2 * this.shaft() + 10
      : pilesApart && pilesApart * widthOfPile(this.pile) + Math.max(this.pile.width, this.pile.height) + 10;
    const frame = frameAround({
      length: a.length,
      width: a.width,
      holes: between(joistLow, 0).map(holeOf),
      under: between(low, isLevel ? 0 : beamTop).map(beamHole),
      ground: this.underPiles(low, local),
      ...(stands.length && {
        props: stands.flatMap(({ id, rect: r }): Prop[] => {
          const [p, q] = [a.back([r.x0, r.y0]), a.back([r.x1, r.y1])];
          const [u0, u1, v0, v1] = [Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1])];
          return u1 > 0 && u0 < a.length && v1 > 0 && v0 < a.width ? [{ id, u0, u1, v0, v1 }] : [];
        }),
      }),
      ...(shortest && { shortest }),
      joist: joist.width,
      spacing: s.joistSpacing,
      trimmers: s.trimmers,
      beam: beamWidth,
      rows: s.wide && a.width > s.wide + 1 ? Math.ceil((a.width / s.wide) * (s.beams - 1)) + 1 : s.beams,
      isLevel,
      inset,
      foot,
      rim: isLevel ? 0 : joist.width,
      joints: Array.from({ length: spans - 1 }, (_, i) => (a.length * (i + 1)) / spans),
    });
    if (frame.loose.length) throw blockedBy(frame.loose[0]);

    return { a, frame, local };
  }

  private part({ a, frame, local }: Part): void {
    const { s, joist } = this;
    const isLevel = s.frame === 'level';
    const { below, beamTop, beamWidth } = this.levels();
    this.beamsOn(a, frame, beamTop, beamWidth);
    const mid = below - joist.height / 2;
    for (const j of frame.joists) {
      const under = frame.beams.filter((x) => x.from <= j.at && x.to >= j.at).map((x) => x.at);
      const { runs, floating } = splitRun(j.from, j.to, isLevel ? [] : under.sort((x, y) => x - y).slice(1, -1), Math.max(...joist.stock));
      if (floating) throw new SpecError('longJoist');
      for (const r of runs) this.b.stick('joist', joist, a.at(j.at, r.from, mid), a.at(j.at, r.to, mid));
    }
    for (const h of frame.headers) this.b.stick('joist', joist, a.at(h.from, h.at, mid), a.at(h.to, h.at, mid));
    if (!isLevel) this.rims(a, frame, mid);
    const before = this.b.items.length;
    this.boards(
      a,
      frame,
      local.filter((o) => o.to > below + 1 && o.from < -1),
    );
    // where something takes all of its place there is no deck, and that is said
    if (this.b.items.length === before) throw blockedBy(frame.holes[0]?.ids[0]);
  }

  /** Where the middle of no pile can be, for what stands or lies there. */
  private underPiles(head: number, local: readonly Obstacle[]): Hole[] {
    const tip = this.tip(head);
    if (this.onPads) return this.underPads(head, local);
    return local.flatMap((o) => {
      if (o.isRoom || o.isSoft || o.from >= head - 1 || o.to <= tip) return [];
      const r = rectOf(grown(o.ring, bladeOf(this.pile) + TERRACE.blade + 1));
      return [{ u0: r.x0, u1: r.x1, v0: r.y0, v1: r.y1, ids: [o.id] }];
    });
  }

  private underPads(head: number, local: readonly Obstacle[]): Hole[] {
    const { s, pile, beam } = this;
    const [along, across] = [pile.width / 2 + TERRACE.blade, pile.width / 2 + TERRACE.blade - padAside(pile, beam.width * s.plies)];
    return local.flatMap((o) => {
      if (o.isRoom || o.isSoft || o.from >= head - 1 || o.to <= this.tip(head)) return [];
      const r = rectOf(o.ring);
      return [{ u0: r.x0 - along, u1: r.x1 + along, v0: r.y0 - across, v1: r.y1 + across, ids: [o.id] }];
    });
  }
  /** Where the lower end of what is under a beam can be at the lowest. */
  private tip(head: number): number {
    return head - (this.onPads ? padReach(this.pile) : this.s.piles.length);
  }
  /** From the end of a beam to the middle of a pile at least. */
  private shaft(): number {
    return this.onPads ? this.beam.width : Math.max(this.pile.width, this.pile.height) / 2;
  }

  /** Boards on edge across the ends of the joists: they keep them from falling over. */
  private rims(a: Axes, { holes, small, joists }: Frame, z: number): void {
    const { joist } = this;
    for (const isFar of [false, true]) {
      const open = [...holes, ...small]
        .filter((h) => (isFar ? h.v1 > a.width - joist.width : h.v0 < joist.width))
        .map((h) => ({ from: h.u0, to: h.u1 }));
      const v = isFar ? a.width - joist.width / 2 : joist.width / 2;
      for (const run of without([{ from: 0, to: a.length }], open, 100))
        for (const r of splitRun(
          run.from,
          run.to,
          joists.map((j) => j.at),
          Math.max(...joist.stock),
        ).runs)
          // prettier-ignore
          this.b.stick('fascia', joist, a.at(r.from, v, z), a.at(r.to, v, z));
    }
  }

  private beamsOn(a: Axes, { beams }: Frame, top: number, wide: number): void {
    const { s, beam, b } = this;
    const mid = top - beam.height / 2;
    for (const line of beams) {
      const { own, all, spots } = this.restsOf(a, line, top - beam.height);
      const inner = all.slice(1, -1);
      const pieced = (over: readonly number[]) => pliesOf(line.from, line.to, over, s.plies, Math.max(...beam.stock));
      // no piece on its last pile alone; and its bolts to a post want wood on both sides, where there is a pile to join it on
      const first = pieced(inner.filter((u) => own.includes(u)));
      const { plies, floating } = first.floating ? pieced(inner) : first;
      if (floating) throw new SpecError('longBeam');
      plies.forEach((runs, k) => {
        const v = line.at - wide / 2 + beam.width * (k + 0.5);
        for (const r of runs) b.stick('beam', beam, a.at(r.from, v, mid), a.at(r.to, v, mid));
      });
      for (const spot of spots) {
        if (this.onPads) this.pads.push({ ...spot, head: top - beam.height });
        else drivePile(b, s.piles, this.pile, vec(spot.at[0], spot.at[1], top - beam.height));
      }
    }
  }

  /** What a beam rests on: posts it lies against, and its own piles, evenly, each moved aside where something is in its way. */
  private restsOf(a: Axes, line: Line, head: number) {
    const { s, pile } = this;
    const { pilesApart = 0 } = s;
    const step = this.onPads ? padsApart(pile) : Math.max(2 * bladeOf(pile) + TERRACE.blade, pilesApart * widthOfPile(pile));
    const aside = this.onPads ? padAside(pile, this.beam.width * s.plies) : 0;
    /** Where the pile under a place of the beam goes, or what is in its way there. */
    const spotAt = (u: number): Spot | string => {
      const ways = (aside ? [0, aside, -aside] : [0]).map((by): Flat => {
        const p = a.at(u, line.at + by, 0);
        return [p.x, p.y];
      });
      const hits = ways.map((at) => this.inWay(at, head, step));
      const at = ways.find((_, i) => hits[i] === null);
      return at ? { at, ways } : (hits.find(Boolean) ?? '');
    };
    const who = (u: number): string | null => {
      const spot = spotAt(u);
      return typeof spot === 'string' ? spot : null;
    };
    const rests = restsUnder(line, line.props ?? [], { bay: s.bay, inset: TERRACE.inset, shaft: this.shaft(), step, isSpaced: this.isSpaced, who }); // prettier-ignore
    if ('blocked' in rests) throw blockedBy(rests.blocked);
    const spots = rests.own.map(spotAt).filter((p): p is Spot => typeof p !== 'string');
    this.heads.push(...spots.map((p) => p.at));
    return { ...rests, spots };
  }
  /** What is in the way of a pile there: its id, '' for another one of this deck, null for nothing. */
  private inWay(at: Flat, head: number, step: number, own?: Flat): string | null {
    const { s, pile, onPads } = this;
    const { pilesApart = 0 } = s;
    const wide = widthOfPile(pile);
    const far = (p: Flat, q: Flat) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const isNext = (h: Flat) => (onPads ? Math.max(Math.abs(h[0] - at[0]), Math.abs(h[1] - at[1])) : far(h, at)) < step;
    if (this.heads.some((h) => h !== own && isNext(h))) return '';
    const near = pilesApart ? s.driven?.find((d) => far(d.at, at) < pilesApart * Math.max(wide, d.wide)) : undefined;
    if (near) return near.id;
    const [ground, tip] = [s.ground(at[0], at[1]), this.tip(head)];
    const hit = s.obstacles.find((o) => {
      if (o.isRoom) return false;
      const isThere = o.from < head - 1 && o.to > (o.isSoft ? ground + TERRACE.soft : tip);
      return isThere && (onPads ? isPadOver(pile, at, o) : farFrom(o.ring, at) < bladeOf(pile) + TERRACE.blade);
    });
    return hit ? hit.id : null;
  }

  /** Slabs, each in the middle under its beam, or beside it where the sides of the stairs come down. */
  private layPads(): void {
    const { b, s, pile, pads, heads } = this;
    const steps = b.items.flatMap((i) => (i.kind === 'member' && i.role === 'step' ? [boundsOf(itemPoints(i, this.find))!] : []));
    const isUnderSteps = (at: Flat) =>
      steps.some(({ min, max }) => overlap(padAt(pile, at), { x0: min.x + 1, y0: min.y + 1, x1: max.x - 1, y1: max.y - 1 }));
    for (const { at, ways, head } of pads) {
      const isFree = (p: Flat) => !isUnderSteps(p) && this.inWay(p, head, padsApart(pile), at) === null;
      const to = isUnderSteps(at) ? (ways.find(isFree) ?? at) : at;
      heads[heads.indexOf(at)] = to;
      layPads(b, pile, vec(to[0], to[1], head), { ground: s.ground, find: this.find, most: this.highest() });
    }
  }

  /** Boards side by side, joined over the double joists, cut and notched round what stands there. */
  private boards(a: Axes, frame: Frame, near: readonly Obstacle[]): void {
    const { board, joist } = this;
    const { count, gap } = boardsIn(a.width, board);
    const wide = board.height;
    const rings = near.map((o) => (o.isRoom ? o.ring : grown(o.ring, TERRACE.boards)));
    const joints = frame.joints.map((u): Run => ({ from: u - gap / 2, to: u + gap / 2 }));
    for (let k = 0; k < count; k++) {
      const [v0, v1] = [k * (wide + gap), k * (wide + gap) + wide];
      const cuts: Run[] = [...joints];
      const notches: { from: number; to: number; isHigh: boolean; deep: number }[] = [];
      const reach = new Map(frame.holes.map((h) => [h, { from: h.u1, to: h.u0 }]));
      for (const ring of rings) {
        const r = inStrip(ring, v0, v1);
        if (!r || r.x1 <= 0 || r.x0 >= a.length) continue;
        const hole = frame.holes.find((h) => r.x1 > h.u0 && r.x0 < h.u1 && r.y1 > h.v0 && r.y0 < h.v1);
        if (hole) {
          const at = reach.get(hole)!;
          reach.set(hole, { from: Math.min(at.from, r.x0), to: Math.max(at.to, r.x1) });
        }
        const [below, above] = [r.y0 - v0, v1 - r.y1];
        const isHigh = above < below;
        if (Math.max(below, above) < TERRACE.left) cuts.push({ from: r.x0, to: r.x1 });
        else notches.push({ from: r.x0, to: r.x1, isHigh, deep: isHigh ? v1 - r.y0 : r.y1 - v0 });
      }
      for (const [h, r] of reach) {
        // over a hole a board goes on only where the header or the joists at its side still hold it
        if (v1 <= h.v0 + 1 || v0 >= h.v1 - 1 || h.v0 - v0 >= TERRACE.left || v1 - h.v1 >= TERRACE.left) continue;
        const [from, to] = [Math.min(h.u0 + AROUND.over, r.from), Math.max(h.u1 - AROUND.over, r.to)];
        cuts.push(from < to ? { from: r.from < r.to ? from : h.u0, to: r.from < r.to ? to : h.u1 } : { from: h.u0, to: h.u1 });
      }
      for (const run of without([{ from: 0, to: a.length }], cuts, 100)) {
        const own = notches.filter((n) => n.from < run.to && n.to > run.from);
        const holds = frame.joists.filter(
          (j) => j.at + joist.width / 2 > run.from && j.at - joist.width / 2 < run.to && j.from < v1 && j.to > v0,
        );
        if (new Set(holds.map((j) => Math.round(j.at))).size < 2) continue;
        const m = this.b.stick('decking', board, a.at(run.from, (v0 + v1) / 2, -board.width / 2), a.at(run.to, (v0 + v1) / 2, -board.width / 2), { up: a.v }); // prettier-ignore
        if (own.length) this.notch(m, run, own);
      }
    }
  }
  /** `up` of a board points to where the next one goes. */
  private notch(m: Member, run: Run, own: readonly { from: number; to: number; isHigh: boolean; deep: number }[]): void {
    const notches = own.map((n): Notch => ({
      from: Math.round(Math.max(0, n.from - run.from)),
      to: Math.round(Math.min(run.to, n.to) - run.from),
      deep: Math.round(n.isHigh ? n.deep : -n.deep),
    }));
    const real = apart(notches).filter((n) => n.deep !== 0 && n.to > n.from);
    if (real.length) this.b.replace(m, { ...m, notches: real });
  }
}

/** Notches of one edge that overlap are one, as deep as the deeper. */
function apart(notches: readonly Notch[]): Notch[] {
  const out: Notch[] = [];
  for (const n of [...notches].sort((a, b) => a.from - b.from)) {
    const i = out.findIndex((o) => Math.sign(o.deep) === Math.sign(n.deep) && o.to >= n.from - 5);
    if (i < 0) out.push(n);
    else {
      const o = out[i]!;
      out[i] = { from: o.from, to: Math.max(o.to, n.to), deep: Math.sign(n.deep) * Math.max(Math.abs(o.deep), Math.abs(n.deep)) };
    }
  }
  return out;
}

/** The highest ground under a rectangle. */
export function highest(r: Rect, ground: (x: number, y: number) => number): number {
  return Math.max(...spots(r).map(([x, y]) => ground(x, y)));
}
/** The lowest one. */
export function lowest(r: Rect, ground: (x: number, y: number) => number): number {
  return Math.min(...spots(r).map(([x, y]) => ground(x, y)));
}
const PARTS = [0, 0.25, 0.5, 0.75, 1];
const spots = (r: Rect): Flat[] => PARTS.flatMap((i) => PARTS.map((j): Flat => [r.x0 + (r.x1 - r.x0) * i, r.y0 + (r.y1 - r.y0) * j]));

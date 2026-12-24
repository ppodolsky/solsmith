import { vec } from '@buildkit/geometry/vec3';
import type { Material, PanelMaterial, StickMaterial } from '../materials/materials';
import { SpecError, type Builder } from './builder';
import { besideStrip, grown, levelLayer, type Rect } from './coats';
import { splitRun } from './layout';

/**
 * Foundations with the heat kept in. `swedish`: a slab with thickened edges that floats on
 * insulation all over (in Russia УШП). `finnish`: a strip and a low wall under the walls of the house, and a slab on
 * insulation between them (УФФ).
 */
export const BASE_KINDS = ['swedish', 'finnish'] as const;
export type BaseKind = (typeof BASE_KINDS)[number];

export interface BaseSpec {
  readonly kind: BaseKind;
  /** Top of the slab over the ground, mm. */
  readonly plinth: number;
  readonly concrete: string;
  /** mm of concrete between the ribs. */
  readonly slab: number;
  /** Boards under the slab, and how many on top of each other. */
  readonly foam: string;
  readonly foamLayers: number;
  /** Boards that stand round its edge. */
  readonly edge: string | null;
  /** Boards that lie round the house and keep the frost away from under it, and how far out they go, mm. */
  readonly skirt: string | null;
  readonly skirtWidth: number;
  /** Under the edges of a slab: how wide. */
  readonly ribWidth: number;
  readonly cushion: string;
  /** mm of it, rammed. */
  readonly cushionDepth: number;
  readonly film: string | null;
  readonly textile: string | null;
  /** Bars of the mesh, and of the ribs and strips. */
  readonly mesh: string | null;
  readonly meshStep: number;
  readonly bars: string | null;
  /** Pipes of the heated floor. */
  readonly pipe: string | null;
  readonly pipeStep: number;
  readonly drain: string | null;
  /** The low wall of the Finnish one, its thickness, and the strip under it. */
  readonly stem: string;
  readonly stemWidth: number;
  readonly footingWidth: number;
  readonly footingHeight: number;
  /** Bottom of the strip under the ground, mm. */
  readonly depth: number;
}

type Find = (id: string) => Material | undefined;

const COVER = 40; // mm of concrete round a bar
const SOIL_OFF = 300; // mm of topsoil that is taken away
const UNEDGED = 10; // mm between a slab and the wall round it without a board there
const PIPE_EDGE = 200; // mm from the edge of the slab to the first pipe

/** How far inside the outline the slab begins: a stem wall and a board against the cold stand round it. */
export function slabEdge(s: BaseSpec, find: Find): number {
  const edge = s.edge ? find(s.edge) : undefined;
  return s.kind === 'finnish' ? s.stemWidth + (edge?.kind === 'slab' ? edge.thickness : UNEDGED) : 0;
}

/**
 * Everything under the top of the floor, which is `plinth` over `ground`; the outline is that of the walls.
 * `middle`: how far across it posts stand on the slab, which gets a rib under them.
 */
export function generateBase(b: Builder, s: BaseSpec, find: Find, outline: Rect, ground: number, middle: number | null = null): number {
  const surface = (id: string): PanelMaterial => {
    const m = find(id);
    if (!m || m.kind === 'stick' || m.kind === 'unit') throw new SpecError('needsSurface');
    return m;
  };
  const bar = (id: string | null): StickMaterial | null => {
    const m = id ? find(id) : null;
    if (m !== null && m?.kind !== 'stick') throw new SpecError('needsStick');
    return m;
  };
  const board = (id: string) => {
    const m = surface(id);
    if (m.kind !== 'slab') throw new SpecError('needsSurface');
    return m;
  };
  if (!(s.slab >= 50 && s.slab <= 500 && s.foamLayers >= 1 && s.foamLayers <= 6)) throw new SpecError('slab');
  if (!(s.cushionDepth >= 50 && s.cushionDepth <= 2000 && s.plinth >= 0 && s.plinth <= 2000)) throw new SpecError('slab');

  const top = ground + s.plinth;
  const foam = board(s.foam);
  const edge = s.edge ? board(s.edge) : null;
  const skirt = s.skirt ? board(s.skirt) : null;
  const concrete = surface(s.concrete);
  const cushion = surface(s.cushion);
  const film = s.film ? surface(s.film) : null;
  const out = edge?.thickness ?? 0;
  const under = top - s.slab;

  /** Four boards round a rectangle, `width` out from it. */
  const ring = (r: Rect, width: number): Rect[] => [
    { x0: r.x0 - width, x1: r.x1 + width, y0: r.y0 - width, y1: r.y0 },
    { x0: r.x0 - width, x1: r.x1 + width, y0: r.y1, y1: r.y1 + width },
    { x0: r.x0 - width, x1: r.x0, y0: r.y0, y1: r.y1 },
    { x0: r.x1, x1: r.x1 + width, y0: r.y0, y1: r.y1 },
  ];
  const upright = (r: Rect, thick: number, from: number, to: number, m: PanelMaterial, role: 'insulation' | 'slab' | 'masonry') => {
    for (const x of ring(r, thick)) {
      const isLong = x.x1 - x.x0 > x.y1 - x.y0;
      const [a, c] = isLong ? [vec(x.x0, x.y0, from), vec(x.x1, x.y0, from)] : [vec(x.x1, x.y0, from), vec(x.x1, x.y1, from)];
      // it grows from the face it is drawn on: inwards from the near side, to the left from the right one
      const wall = [a, c, vec(c.x, c.y, to), vec(a.x, a.y, to)].reverse();
      b.panel(role, m.id, wall, [], m.kind === 'slab' ? undefined : thick);
    }
  };
  /** Bars both ways over a rectangle, in stock lengths. */
  const lay = (role: 'rebar' | 'pipe', m: StickMaterial, r: Rect, z: number, step: number, ways: readonly ('x' | 'y')[]) => {
    if (!(step >= 50)) throw new SpecError('spacing');
    for (const way of ways) {
      const [from, to, low, high] = way === 'x' ? [r.x0, r.x1, r.y0, r.y1] : [r.y0, r.y1, r.x0, r.x1];
      const n = Math.max(1, Math.round((high - low) / step));
      const level = way === 'x' ? z : z + m.width;
      for (let i = 0; i <= n; i++) {
        const v = low + ((high - low) * i) / n;
        for (const run of splitRun(from, to, [], Math.max(...m.stock)).runs)
          b.stick(
            role,
            m,
            way === 'x' ? vec(run.from, v, level) : vec(v, run.from, level),
            way === 'x' ? vec(run.to, v, level) : vec(v, run.to, level),
          );
      }
    }
  };
  const inSlab = (r: Rect) => {
    const mesh = bar(s.mesh);
    if (mesh) lay('rebar', mesh, grown(r, -COVER), under + COVER, s.meshStep, ['x', 'y']);
    const pipe = bar(s.pipe);
    const warm = grown(r, -PIPE_EDGE);
    if (pipe && warm.x1 > warm.x0 && warm.y1 > warm.y0)
      lay('pipe', pipe, warm, under + COVER + 2 * (mesh?.width ?? 0) + pipe.width / 2, s.pipeStep, ['x']);
  };
  /** Four bars along each side, `z` between two levels. */
  const cage = (r: Rect, width: number, low: number, high: number) => {
    const m = bar(s.bars);
    if (!m) return;
    const longest = Math.max(...m.stock);
    for (const z of [low + COVER, high - COVER])
      for (const at of [COVER, width - COVER]) {
        const q = grown(r, -at);
        for (const y of [q.y0, q.y1])
          for (const run of splitRun(q.x0, q.x1, [], longest).runs) b.stick('rebar', m, vec(run.from, y, z), vec(run.to, y, z));
        for (const x of [q.x0, q.x1])
          for (const run of splitRun(q.y0, q.y1, [], longest).runs) b.stick('rebar', m, vec(x, run.from, z), vec(x, run.to, z));
      }
  };
  const frostBoards = (from: Rect, z: number) => {
    if (skirt && s.skirtWidth > 0)
      for (const r of ring(from, s.skirtWidth)) levelLayer(b, 'insulation', skirt, r, z - skirt.thickness, 'up');
  };
  const drain = (r: Rect, z: number) => {
    const m = bar(s.drain);
    if (!m) return;
    const corners = [vec(r.x0, r.y0, z), vec(r.x1, r.y0, z), vec(r.x1, r.y1, z), vec(r.x0, r.y1, z)];
    corners.forEach((c, i) => b.stick('pipe', m, c, corners[(i + 1) % 4]!));
  };

  // the upper boards stop at the ribs, the lowest ones go through to the edge
  const ribs = s.foamLayers > 1 ? foam.thickness : 0;
  const strip = middle === null || !ribs ? null : outline.y0 + middle;
  /** What is left of a layer beside the rib along the middle. */
  const beside = (r: Rect) => (strip === null ? [r] : besideStrip(r, strip, s.ribWidth));
  /** The rib under the posts along the middle, and two bars at the bottom and at the top of it. */
  const middleRib = (r: Rect) => {
    if (strip === null) return;
    levelLayer(b, 'slab', concrete, { ...r, y0: strip - s.ribWidth / 2, y1: strip + s.ribWidth / 2 }, under - ribs, 'up', ribs);
    const m = bar(s.bars);
    if (!m) return;
    const off = s.ribWidth / 2 - COVER;
    for (const z of [under - ribs + COVER, top - COVER])
      for (const y of [strip - off, strip + off])
        for (const run of splitRun(r.x0 + COVER, r.x1 - COVER, [], Math.max(...m.stock)).runs) b.stick('rebar', m, vec(run.from, y, z), vec(run.to, y, z)); // prettier-ignore
  };

  if (s.kind === 'swedish') {
    if (ribs && !(s.ribWidth >= 100 && 2 * s.ribWidth < Math.min(outline.x1 - outline.x0, outline.y1 - outline.y0)))
      throw new SpecError('slab');
    const base = under - foam.thickness * s.foamLayers;
    const bed = grown(outline, Math.max(out + 300, skirt ? out + s.skirtWidth : 0));
    const deep = base - s.cushionDepth;
    if (s.textile) levelLayer(b, 'membrane', surface(s.textile), bed, deep, 'up');
    drain(grown(bed, -100), deep + 100);
    levelLayer(b, 'cushion', cushion, bed, deep, 'up', s.cushionDepth);
    for (let i = 0; i < s.foamLayers; i++) {
      const isUpper = i === s.foamLayers - 1 && ribs > 0;
      const r = isUpper ? grown(outline, -s.ribWidth) : i === 0 ? grown(outline, out) : outline;
      for (const part of isUpper ? beside(r) : [r]) levelLayer(b, 'insulation', foam, part, base + i * foam.thickness, 'up');
    }
    if (edge) upright(outline, out, base + foam.thickness, top, edge, 'insulation');
    if (film) for (const r of beside(grown(outline, ribs ? -s.ribWidth : 0))) levelLayer(b, 'membrane', film, r, under, 'up');
    if (ribs) for (const r of ring(grown(outline, -s.ribWidth), s.ribWidth)) levelLayer(b, 'slab', concrete, r, under - ribs, 'up', ribs);
    middleRib(grown(outline, -s.ribWidth));
    cage(outline, s.ribWidth, under - ribs, top);
    levelLayer(b, 'slab', concrete, outline, under, 'up', s.slab);
    inSlab(outline);
    frostBoards(grown(outline, out), base + foam.thickness);
    return top;
  }

  const stem = surface(s.stem);
  if (!(s.stemWidth >= 100 && s.footingWidth >= s.stemWidth && s.footingHeight >= 100)) throw new SpecError('footing');
  const [low, footing] = [ground - s.depth, ground - s.depth + s.footingHeight];
  if (footing > ground || low < ground - 5000) throw new SpecError('footing');
  const spread = (s.footingWidth - s.stemWidth) / 2;
  const [outer, inner] = [grown(outline, spread), grown(outline, -s.stemWidth - spread)];
  if (inner.x1 - inner.x0 < 500 || inner.y1 - inner.y0 < 500) throw new SpecError('footing');
  for (const r of ring(inner, s.footingWidth)) {
    levelLayer(b, 'cushion', cushion, grown(r, 100), low, 'down', 150);
    levelLayer(b, 'slab', concrete, r, low, 'up', s.footingHeight);
  }
  cage(outer, s.footingWidth, low, footing);
  const within = grown(outline, -s.stemWidth);
  upright(within, s.stemWidth, footing, top, stem, stem.kind === 'block' ? 'masonry' : 'slab');
  if (edge) upright(outline, out, footing, top, edge, 'insulation');
  const base = under - foam.thickness * s.foamLayers;
  // a strip of board keeps the slab off the cold wall
  const band = foam.thickness;
  if (edge) upright(grown(within, -out), out, under, top, edge, 'insulation');
  const floor = grown(outline, -slabEdge(s, find));
  const pit = ground - SOIL_OFF;
  if (base - pit > 10) {
    if (s.textile) levelLayer(b, 'membrane', surface(s.textile), within, pit, 'up');
    levelLayer(b, 'cushion', cushion, within, pit, 'up', base - pit);
  }
  for (let i = 0; i < s.foamLayers; i++)
    for (const r of i === s.foamLayers - 1 ? beside(within) : [within]) levelLayer(b, 'insulation', foam, r, base + i * band, 'up');
  if (film) for (const r of beside(within)) levelLayer(b, 'membrane', film, r, under, 'up');
  middleRib(floor);
  levelLayer(b, 'slab', concrete, floor, under, 'up', s.slab);
  inSlab(floor);
  frostBoards(grown(outline, out), ground - 200);
  drain(grown(outer, 200), low + 50);
  return top;
}

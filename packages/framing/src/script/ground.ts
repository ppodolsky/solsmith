import { DoneWith, ScriptError, type Json, type Query } from '@buildkit/script';
import { BANK } from '@buildkit/norms';
import { levelsUnder, naturalGround } from '@buildkit/terrain';
import { readLand } from '../file/file';
import { groundOf } from '../model/ground';
import type { FramingModel } from '../model/model';
import { depthFor, earthworkOf, evenLevel, fitToGround, placeOf, standsOf } from '../model/stands';
import { checked, finder, idsOf, numberOf, oneOf, optionsOf, pointIn, some } from './read';
import type { Project, Verbs } from './state';

/** Verbs and questions about the ground a project stands on. */

const ZEROS = ['highest', 'average', 'lowest'] as const;
const PADS = ['balanced', ...ZEROS] as const;

/** The land there is, or an error. */
function landOf(model: FramingModel) {
  if (!model.land) throw new ScriptError('there is no land yet: it comes from a survey, see land()');
  return model.land;
}
const withLand = (p: Project, land: unknown): Project => ({ ...p, model: { ...p.model, land: checked(() => readLand(land)) } });
const levels = (model: FramingModel) => levelsUnder(naturalGround(landOf(model)), placeOf(model, finder(model)));

export const GROUND = {
  land: {
    says: 'the surveyed ground: a grid of levels in mm, or only what changes of it: `at` is the point of the land under 0, 0 of the project, `turn` degrees, `zero` the surveyed level that is z 0, or "highest", "average" or "lowest" of the ground under the building. null takes it away: level ground again',
    takes: '{ name, step, columns, rows, levels, at: { x, y }, turn, zero } | null',
    example: 'land({ zero: "highest" })',
    run: (p, [given]) => {
      const { land: old, ...rest } = p.model;
      if (given === null) return { ...p, model: rest };
      if (!old && (given as { levels?: unknown } | undefined)?.levels === undefined) landOf(p.model);
      const { zero, ...o } = optionsOf(given, ['name', 'step', 'columns', 'rows', 'levels', 'at', 'turn', 'zero']);
      const next = withLand(p, { ...old, zero: 0, ...o, ...(typeof zero === 'number' ? { zero } : old && { zero: old.zero }) });
      if (typeof zero !== 'string') return next;
      const land = landOf(next.model);
      return withLand(next, { ...land, zero: Math.round(land.zero + levels(next.model)[oneOf(zero, ZEROS, 'zero')]) });
    },
  },
  levelPlace: {
    says: 'digs and fills a level place under the building with `margin` mm round it, or from one corner to another; `level` is its z, "balanced" for as much dug as filled; its banks go `bank` out for 1 up. null undoes it',
    takes: '{ margin?, from?: [x, y], to?: [x, y], level?: z | "balanced" | "highest" | "average" | "lowest", bank? } | null',
    example: 'levelPlace({ margin: 1000, level: "balanced" })',
    run: (p, [given]) => {
      const land = landOf(p.model);
      const { pad: old, ...bare } = land;
      if (given === null) return withLand(p, bare);
      const o = optionsOf(given, ['margin', 'from', 'to', 'level', 'bank']);
      const place =
        o.from !== undefined || o.to !== undefined
          ? corners(pointIn(o.from, 'from'), pointIn(o.to, 'to'))
          : old && o.margin === undefined
            ? { min: old.min, max: old.max }
            : placeOf(p.model, finder(p.model), numberOf(o.margin, 'margin', 1000));
      const pad = { ...place, bank: numberOf(o.bank, 'bank', old?.bank ?? BANK.value.out) };
      const said =
        o.level === undefined ? (old?.level ?? 'balanced') : typeof o.level === 'number' ? o.level : oneOf(o.level, PADS, 'level');
      const level =
        typeof said === 'number'
          ? said
          : said === 'balanced'
            ? evenLevel(land, pad)
            : Math.round(levelsUnder(naturalGround(land), place)[said]);
      return withLand(p, { ...bare, pad: { ...pad, level } });
    },
  },
  fitToGround: {
    says: 'makes piles and posts reach the ground they stand in or on: heads stay, piles go `depth` mm deep, by frost and soil when it is left out, in lengths they are sold in. Gives ids of the piles that are not sold long enough',
    takes: 'what?, { depth }?',
    example: 'fitToGround("all")',
    run: (p, [what = 'all', given]) => {
      const { depth } = optionsOf(given, ['depth']);
      if (depth !== undefined && !(numberOf(depth, 'depth') >= 100)) throw new ScriptError('depth has to be 100 mm or more');
      const ids = idsOf(some(p.model, what));
      const { model, short } = fitToGround(p.model, finder(p.model), (id) => ids.has(id), depth as number | undefined);
      return new DoneWith({ ...p, model }, short);
    },
  },
} as const satisfies Verbs;

const corners = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
  min: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) },
  max: { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) },
});

type Ask = Query<Project>;
const round = (v: number) => Math.round(v * 10) / 10;

export const GROUND_QUERIES = {
  ground: {
    says: 'z of the ground at a place, mm',
    takes: '[x, y]',
    example: 'ground([1000, 0])',
    answer: ({ model }, [at]) => {
      const { x, y } = pointIn(at, 'a place');
      return round(groundOf(model)(x, y));
    },
  },
  earthwork: {
    says: 'what the level place takes: soil to cut and to fill in m³, area with banks in m², its level in mm; null without one',
    takes: '',
    example: 'earthwork()',
    answer: ({ model }): Json => {
      const e = earthworkOf(model);
      return e && { cut: round(e.cut), fill: round(e.fill), area: round(e.area), level: model.land!.pad!.level };
    },
  },
  standing: {
    says: 'piles, and posts that stand on the ground: { id, kind, at, ground, above, depth, needs }, all in mm; `above` is from the ground to the head of a pile or the foot of a post, `needs` how deep a pile has to go here, through any fresh fill',
    takes: '',
    example: 'standing().filter((s) => s.kind === "pile" && s.depth < s.needs)',
    answer: ({ model }): Json => {
      const find = finder(model);
      return standsOf(model, find).map((s) => ({
        id: s.item.id,
        kind: s.kind,
        at: [round(s.at.x), round(s.at.y)],
        ground: round(s.ground),
        above: round(s.above),
        ...(s.kind === 'pile' && { depth: round(s.depth), needs: round(depthFor(model, find(s.item.material)) + s.fill) }),
      }));
    },
  },
} satisfies Record<string, Ask>;

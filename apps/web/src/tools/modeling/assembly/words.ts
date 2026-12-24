import { FT2 } from '@buildkit/geometry/units';
import { type Facts, type Step, type StepKind } from '@buildkit/framing';
import { fmt, years } from '@/lib/format';
import type { Units } from '../model/units';

type Fact = keyof Facts;
/** The lines of every step in the order of work, each with the sizes it cannot be said without. */
const LINES: Readonly<Record<StepKind, Readonly<Record<string, readonly Fact[]>>>> = {
  level: { dig: ['cut', 'fill', 'top'], pack: [], banks: [] },
  setout: { mark: ['count'], square: ['diagonal'] },
  piles: { drive: ['count', 'least', 'most'], tops: ['top'], check: [] },
  box: { place: [], level: [] },
  loop: { drill: ['count', 'deep'], dig: ['metres', 'spacing'], test: ['bar', 'hours'] },
  bed: { strip: [], pour: ['thick', 'layer'] },
  footing: { pour: ['top', 'cover'], square: ['diagonal'] },
  stem: { level: ['top'], holes: [] },
  boards: { lay: [], film: ['lap'] },
  slab: { mesh: ['spacing', 'cover'], pipes: ['bar', 'hours'], pour: ['top'], square: ['diagonal'], cure: [] },
  treat: { yard: ['yard'], coat: ['area', 'coats', 'apart'], ends: ['sealed'], boards: ['boards'], weather: ['cold', 'wet', 'dry'], metal: ['yard'], safe: [] }, // prettier-ignore
  floor: { girder: ['girder'], joists: ['spacing'], hang: ['hung'], sheets: ['edges', 'middle'] },
  walls: { base: [], frame: ['spacing'], twin: ['twin'], raise: [], square: ['diagonal'], sheets: ['edges', 'middle', 'nail'] },
  blocks: { first: [], bars: ['row'], lintels: ['bears'], square: ['diagonal'] },
  timbers: { tape: [], dowels: [], gaps: ['settles'], square: ['diagonal'] },
  ceiling: { posts: ['posts'], settle: ['settles'], joists: ['spacing'], hang: ['hung'] },
  mounts: { place: [], hollow: ['brackets'], level: [] },
  posts: { plumb: [], tops: [], brace: ['braceOver'], ends: [] },
  base: { lay: [], splice: ['spliced'], check: [] },
  beams: { lay: [], splice: ['spliced'], check: [] },
  rafters: { halves: ['halved'], pattern: [], ends: ['spacing'], square: ['pitch', 'slack'] },
  membrane: { roll: ['sag'], lap: ['lap'] },
  counter: { run: [] },
  battens: { go: ['spacing'], join: [] },
  sheathing: { lay: [], nail: ['edges', 'middle'] },
  fascia: { line: [] },
  // the rest is about metal, which has its screws counted
  covering: { lay: [], screw: ['perArea'], walk: ['perArea'], cut: ['perArea'] },
  windows: { place: ['count'], seal: [] },
  outer: { wind: [], gap: [] },
  coatOut: { primer: ['primed'], coat: ['area', 'coats', 'apart'], weather: ['cold', 'wet', 'dry'], again: ['sun', 'shade'] },
  pads: { dig: ['count', 'side', 'thick'], ram: ['layer'], lay: ['slabs'], strip: [], free: [] },
  deckFrame: { beams: [], joists: ['spacing'], hang: ['hung'], splice: ['spliced'], tape: [] },
  decking: { gap: ['gap', 'wall'], clips: ['clips'], first: [], metal: [] },
  stairs: { even: ['rise'], foot: [], ends: [] },
  railing: { posts: [], test: [] },
  vents: { hole: ['count'], seal: [] },
  ducts: { hang: ['metres'], holes: [], tape: [], set: ['fans', 'count'], run: ['count'] },
  insulation: { dry: [], fit: [] },
  vapour: { lap: ['lap', 'ends'], seal: [] },
  lining: { last: [] },
  coatIn: { sand: [], coat: ['area', 'coats', 'apart'], warm: ['cold', 'dry'] },
  other: { place: [] },
};
/** What is not a length, as it is written; the rest is in mm. */
const WRITTEN: Readonly<Partial<Record<Fact, (v: number, u: Units) => string>>> = {
  perArea: (v, u) => perArea(v, u),
  cut: (v, u) => u.bulk(v),
  fill: (v, u) => u.bulk(v),
  bar: (v, u) => u.gauge(v),
  metres: (v, u) => u.run(v),
  deep: (v, u) => u.run(v / 1000),
  area: (v, u) => u.area(Math.ceil(v)),
  cold: (v, u) => u.temp(v),
  sun: years,
  shade: years,
  wet: (v) => `${fmt(v * 100, 0)} %`,
};
const NUMBERS: readonly Fact[] = ['count', 'pitch', 'spliced', 'brackets', 'hours', 'row', 'coats', 'apart', 'dry', 'primed', 'sealed', 'yard', 'boards', 'posts', 'hung', 'girder', 'halved', 'twin', 'clips', 'fans', 'slabs']; // prettier-ignore
/** Rules of thumb. */
const ABOUT: readonly Fact[] = ['edges', 'middle', 'slack', 'sag', 'lap', 'ends', 'layer', 'cover', 'bears', 'settles', 'braceOver'];

/** What to say about a step: names of its lines, whose texts are in `assembly.do`. */
export const linesOf = ({ kind, facts }: Pick<Step, 'kind' | 'facts'>, hasFloor: boolean): string[] =>
  Object.entries(LINES[kind]).flatMap(([line, needs]) =>
    needs.every((n) => facts[n] !== undefined) && !(kind === 'walls' && line === 'base' && hasFloor) ? [line] : [],
  );

/** Pieces on a square metre, or on a hundred square feet. */
const perArea = (n: number, u: Units): string =>
  u.units === 'mm' ? `${fmt(n, 0)} / ${u.area(1)}` : `${fmt(n * 100 * FT2, 0)} / ${u.area(100 * FT2)}`;
function wordOf(name: Fact, v: number, u: Units): string {
  const written = WRITTEN[name];
  if (written) return written(v, u);
  if (NUMBERS.includes(name)) return fmt(v, 1);
  return ABOUT.includes(name) ? u.about(v) : u.len(v);
}
/** The sizes of a step written out in the units of the project. */
export function factWords(facts: Facts, u: Units): Record<string, string> {
  const words: Record<string, string> = {};
  for (const [name, v] of Object.entries(facts) as [Fact, number][]) words[name] = wordOf(name, v, u);
  const { least, most } = facts;
  if (least !== undefined && most !== undefined) words.range = least === most ? u.len(least) : `${u.bare(least)}–${u.len(most)}`;
  return words;
}

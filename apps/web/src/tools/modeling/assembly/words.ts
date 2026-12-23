import { FT2, type Facts, type Step, type StepKind } from '@buildkit/framing';
import { fmt } from '@/lib/format';
import type { Units } from '../model/derived';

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
  floor: { joists: ['spacing'], sheets: ['edges', 'middle'] },
  walls: { base: [], frame: ['spacing'], raise: [], square: ['diagonal'], sheets: ['edges', 'middle'] },
  blocks: { first: [], bars: ['row'], lintels: ['bears'], square: ['diagonal'] },
  timbers: { tape: [], dowels: [], gaps: ['settles'], square: ['diagonal'] },
  ceiling: { joists: ['spacing'] },
  mounts: { place: [], hollow: ['brackets'], level: [] },
  posts: { plumb: [], tops: [], brace: ['braceOver'], ends: [] },
  base: { lay: [], splice: ['spliced'], check: [] },
  beams: { lay: [], splice: ['spliced'], check: [] },
  rafters: { pattern: [], ends: ['spacing'], square: ['pitch', 'slack'] },
  membrane: { roll: ['sag'], lap: ['lap'] },
  counter: { run: [] },
  battens: { go: ['spacing'], join: [] },
  sheathing: { lay: [], nail: ['edges', 'middle'] },
  fascia: { line: [] },
  // the rest is about metal, which has its screws counted
  covering: { lay: [], screw: ['perArea'], walk: ['perArea'], cut: ['perArea'] },
  windows: { place: ['count'], seal: [] },
  outer: { wind: [], gap: [] },
  insulation: { dry: [], fit: [] },
  vapour: { lap: ['lap', 'ends'], seal: [] },
  lining: { last: [] },
  other: { place: [] },
};
const NUMBERS: readonly Fact[] = ['count', 'pitch', 'spliced', 'brackets', 'bar', 'hours', 'row'];
const SOIL: readonly Fact[] = ['cut', 'fill'];

/** What to say about a step: names of its lines, whose texts are in `assembly.do`. */
export const linesOf = ({ kind, facts }: Pick<Step, 'kind' | 'facts'>, hasFloor: boolean): string[] =>
  Object.entries(LINES[kind]).flatMap(([line, needs]) =>
    needs.every((n) => facts[n] !== undefined) && !(kind === 'walls' && line === 'base' && hasFloor) ? [line] : [],
  );

/** Pieces on a square metre, or on a hundred square feet. */
const perArea = (n: number, u: Units): string =>
  u.units === 'mm' ? `${fmt(n, 0)} / ${u.area(1)}` : `${fmt(n * 100 * FT2, 0)} / ${u.area(100 * FT2)}`;
/** The sizes of a step written out in the units of the project. */
export function factWords(facts: Facts, u: Units): Record<string, string> {
  const words: Record<string, string> = {};
  for (const [name, v] of Object.entries(facts) as [Fact, number][])
    words[name] = NUMBERS.includes(name) ? fmt(v, 1) : SOIL.includes(name) ? u.volume(v, 1) : name === 'perArea' ? perArea(v, u) : name === 'metres' ? u.long(v * 1000) : name === 'deep' ? u.long(v) : u.len(v); // prettier-ignore
  const { least, most } = facts;
  if (least !== undefined && most !== undefined) words.range = least === most ? u.len(least) : `${u.bare(least)}–${u.len(most)}`;
  return words;
}

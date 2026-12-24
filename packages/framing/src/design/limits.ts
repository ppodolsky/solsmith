import { FOOT, inches } from '@buildkit/geometry/units';
import { entry } from '@buildkit/physics';
import { isWood, type StickMaterial } from '../materials/materials';
import type { BuiltInId } from '../materials/presets';
import type { LengthUnits } from '../materials/units';

/**
 * What a design keeps to beside strength: habits and rules that no check of forces would find. The
 * search is not to win by what nobody would build.
 */
export const HABITS = {
  reach: entry(
    'BS 5534 by Marley (25); agreement of German roofers with the DGUV (30, 40); 1x4 under metal at 24 in is only usual',
    'mm between rafters at most, by the thickness of the battens: a person has to be able to stand on them',
    [
      [19, 610],
      [25, 600],
      [30, 800],
      [40, 1000],
    ],
  ),
  studs: entry('IRC, T R602.3(5)', 'mm between studs at most', 610),
  fixings: entry('own estimate', 'mm between brackets on a container at most: nobody has tested them for the loads of a roof', 3000),
  posts: entry('own estimate', 'mm between posts, at least and at most', [900, 6000]),
  pile: entry('own estimate', 'mm of a pile at most: longer ones need a bigger machine', 6100),
  slender: entry('own estimate; lists of Russian makers end at 3–4 m for 57–76 mm', 'length of a screw pile by its Ø at most', {
    welded: 50,
    helical: 90,
  }),
} as const;

/** What a stick is there to do, as far as its size goes. */
export type Duty = 'rafter' | 'beam' | 'girder' | 'post' | 'stud' | 'joist' | 'header' | 'batten';

/** Sizes of wood that somebody would build with, beside what its strength asks. */
interface SizeRule {
  /** mm of its smaller and its larger side at least. */
  readonly width: number;
  readonly height: number;
  /** mm of its larger side at most. */
  readonly most?: number;
  /** Its height by its width, at least and at most. */
  readonly tall?: readonly [least: number, most: number];
}
/** Higher than wide, whatever the makers cut off. */
const ON_EDGE = 1.001;
/** One table for everything that chooses sizes: generators and what is drawn by hand. */
export const SIZE_RULES = {
  rafter: entry('own estimate', 'a rafter: thick to be nailed, high to bear a person, on edge', {
    ...{ width: 38, height: 88.9, tall: [ON_EDGE, Infinity] },
  }),
  beam: entry(
    'own estimate for the sides, for rafters to meet on it with a seat of 38 or of a piece each; NDS 2018, 4.4.1.2 (c) and CSA O86, KL = 1, for 5',
    'a beam whose ends are held and rafters lie across it: a taller one falls over',
    { width: 44.9, height: 88.9, tall: [0, 5] },
  ),
  girder: entry('own estimate', 'boards on edge under a ceiling or a floor, which holds them from the side', {
    ...{ width: 38, height: 0, tall: [ON_EDGE, Infinity] },
  }),
  post: entry('IRC, R407.3, for the sides: 4×4 nominal; own estimate for 2', 'a post, which bends about its thin side', {
    ...{ width: 88.9, height: 88.9, tall: [0, 2] },
  }),
  stud: entry('IRC, R602.3.1', 'a stud: 2×4 nominal', { width: 38, height: 88.9, tall: [ON_EDGE, Infinity] }),
  joist: entry('own estimate', 'a joist: thick to be nailed, on edge', { width: 38, height: 0, tall: [ON_EDGE, Infinity] }),
  header: entry('own estimate', 'a board on edge over an opening', { width: 38, height: 0, tall: [ON_EDGE, Infinity] }),
  batten: entry('own estimate', 'a batten: a nail or a screw goes through it into the rafter', {
    width: 0,
    height: 0,
    most: 100,
    tall: [1, Infinity],
  }),
} as const satisfies Readonly<Record<Duty, { readonly value: SizeRule }>>;

/** Whether somebody would take such a stick for that; steel comes in the shapes it is rolled in. */
export function isSizeFor(duty: Duty, m: StickMaterial): boolean {
  const { width, height, most = Infinity, tall }: SizeRule = SIZE_RULES[duty].value;
  if (!isWood(m) && most === Infinity) return true;
  const ratio = m.height / m.width;
  return m.width >= width && m.height >= height && m.height <= most && m.width <= most && (!tall || (ratio >= tall[0] && ratio <= tall[1]));
}

/** mm between rafters or studs that are usual in a country: sheets and insulation are made for them. */
export const STEPS: Readonly<Record<BuiltInId, readonly number[]>> = {
  ru: [400, 500, 600, 700, 800, 900],
  eu: [500, 625, 700, 800, 900],
  uk: [400, 450, 600],
  us: [12, 16, 19.2, 24].map(inches),
  ca: [12, 16, 19.2, 24].map(inches),
  au: [450, 600, 900],
};
/** mm between joists: parts of the step that boards on them are made for. Wool comes for the usual step and is cut in half for the closer one. */
export const JOIST_STEPS: Readonly<Record<BuiltInId, readonly number[]>> = {
  ru: [300, 400, 600],
  eu: [312.5, 417, 625],
  uk: [200, 300, 400, 600],
  us: [12, 16, 24].map(inches),
  ca: [12, 16, 24].map(inches),
  au: [225, 300, 450, 600],
};
/** mm between posts, in numbers a tape shows. */
export const POST_STEPS: Readonly<Record<LengthUnits, readonly number[]>> = {
  mm: [900, 1000, 1200, 1500, 1800, 2000, 2100, 2400, 2700, 3000, 3300, 3600, 4000, 4500, 5000, 5500, 6000],
  ftin: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 19.5].map((f) => f * FOOT),
};

/** Whether battens so thick may lie on rafters so far apart. */
export function spansRafters(batten: StickMaterial, spacing: number): boolean {
  const thick = Math.min(batten.width, batten.height);
  const known = HABITS.reach.value.filter(([t]) => t <= thick + 0.5).at(-1);
  return !!known && spacing <= known[1] + 1;
}

/**
 * Timber sold under a weaker grade than the one the whole project is judged by: it may be drawn, but
 * a search must not find it cheap for that.
 */
const WEAKER = ['uk-cls-38x89', 'uk-cls-38x140', 'au-240x45', 'au-290x45'];
/** Logs and glued timbers with grooves are for walls, and decking is to walk on. */
const FOR_WALLS = /^(x-glulam|x-log|na-log)/;
export const isForFrames = (m: StickMaterial): boolean => !WEAKER.includes(m.id) && !FOR_WALLS.test(m.id) && !m.deck;

/** Whether a pile of its Ø is made so long: a thin shaft twists on its way down. */
export const isPileSoLong = (m: StickMaterial, length: number): boolean =>
  length <= HABITS.pile.value && length <= m.width * HABITS.slender.value[m.source?.startsWith('ICC') ? 'helical' : 'welded'];

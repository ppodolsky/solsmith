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
  post: entry('IRC, R407.3', 'mm of a side of a wooden post at least: 4×4 nominal', 88.9),
  stud: entry('IRC, R602.3.1', 'mm of a stud at least: 2×4 nominal', { width: 38, height: 88.9 }),
  studs: entry('IRC, T R602.3(5)', 'mm between studs at most', 610),
  rafter: entry('own estimate', 'mm of a rafter at least: thick to be nailed, high to bear a person', { width: 38, height: 88.9 }),
  beam: entry('own estimate', 'mm of a beam at least, for rafters to meet on it with a seat of 38 or of a piece each', {
    width: 44.9,
    height: 88.9,
  }),
  tall: entry(
    'NDS 2018, 4.4.1.2 (c); CSA O86, KL = 1',
    'height of a beam by its width at most, when its ends are held and rafters lie across it: a taller one falls over',
    5,
  ),
  fixings: entry('own estimate', 'mm between brackets on a container at most: nobody has tested them for the loads of a roof', 3000),
  posts: entry('own estimate', 'mm between posts, at least and at most', [900, 6000]),
  pile: entry('own estimate', 'mm of a pile at most: longer ones need a bigger machine', 6100),
  slender: entry('own estimate; lists of Russian makers end at 3–4 m for 57–76 mm', 'length of a screw pile by its Ø at most', {
    welded: 50,
    helical: 90,
  }),
} as const;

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
/** Logs and glued timbers with grooves are for walls. */
const FOR_WALLS = /^(x-glulam|x-log|na-log)/;
export const isForFrames = (m: StickMaterial): boolean => !WEAKER.includes(m.id) && !FOR_WALLS.test(m.id);

/** Whether a pile of its Ø is made so long: a thin shaft twists on its way down. */
export const isPileSoLong = (m: StickMaterial, length: number): boolean =>
  length <= HABITS.pile.value && length <= m.width * HABITS.slender.value[m.source?.startsWith('ICC') ? 'helical' : 'welded'];

/** A tall thin beam falls over; rafters and studs are held by what lies on them. */
export const standsUp = (m: StickMaterial): boolean => !isWood(m) || m.height <= HABITS.tall.value * m.width;

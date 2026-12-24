import { roofOn, usualRoof, type RoofBase, type RoofChoice } from '../generate/start';
import { warmRoof } from '../generate/pies';
import { generateRoof } from '../generate/roof';
import { generateHouse, type HouseSpec } from '../generate/walls';
import { isWood } from '../materials/materials';
import { presetOf } from '../materials/presets';
import type { Group, Item, Member } from '../model/model';
import { regionOf } from '../prices';
import { family, nearby, sizes, type OnSite } from './roof';
import { HABITS, STEPS } from './limits';
import type { Plan } from './plan';

/** What a search may decide about a house. Joists are not among it: no verdict tells whether they hold. */
export const HOUSE_FREE = ['stud', 'studSpacing', 'header'] as const;

const [ID, ROOF] = ['house', 'roof'];
/** The roof a house is worked out for until it has its own. */
const USUAL_PITCH = 30; // °

/** The roof that is on a house, or a usual one with two slopes. */
function roofFor(
  { model, find }: OnSite,
  house: string | null,
  isWarm: boolean,
): { readonly choice: RoofChoice; readonly ground?: number } {
  const own = model.groups.find(
    (g): g is Group & { made: NonNullable<Group['made']> } => g.made?.by === 'roof' && g.made.with.on === house,
  );
  if (own) {
    const { ground, ...choice } = own.made.with as unknown as RoofChoice & { readonly ground?: number };
    return { choice, ...(ground != null && { ground }) };
  }
  return { choice: { ...usualRoof(model, find), shape: 'gable', pitch: USUAL_PITCH, ...(isWarm && warmRoof(model)) } };
}

/**
 * What is open about a frame house, under the roof it has. Walls of timbers and of blocks are as
 * thick as their makers and the warmth of the house want them, so nothing about those is open.
 */
export function housePlan(on: OnSite, start: HouseSpec, instead: string | null, without: ReadonlySet<string>): Plan<HouseSpec> | null {
  const { model, find, fixed } = on;
  if ((start.wall ?? 'frame') !== 'frame') return null;
  const open = (field: string) => !fixed.has(field);
  const { defaults } = presetOf(model.preset);
  const roof = roofFor(on, instead, !!start.insulation && !start.ceiling);
  const above = new WeakMap<readonly Item[], readonly Item[]>();
  const own = model.groups.filter((g) => g.made?.by === 'roof' && g.made.with.on === instead).map((g) => g.id);
  const depth = (id: string) => {
    const m = find(id);
    return m?.kind === 'stick' ? m.height : 0;
  };
  const usual = Math.max(start.studSpacing, defaults.studSpacing);
  // insulation is cut for the usual step, boards need their edges on studs, and lining is nailed on them
  const isFilled = !!start.insulation || !!start.sheathing || !!start.inside?.length;
  const steps = STEPS[regionOf(model)].filter((s) => (isFilled ? Math.abs(s - usual) < 1 : s <= HABITS.studs.value));
  const named = (items: readonly Item[], roles: readonly Member['role'][], id: string) =>
    items.filter((i): i is Member => i.kind === 'member' && roles.includes(i.role) && i.material === id);
  /** Plates are cut from the same sticks, or stay as wide as they are. */
  const follows = start.plate === start.stud;
  const studs = family(model, find, start.stud).filter(
    (m) =>
      !isWood(m) ||
      (m.width >= HABITS.stud.value.width &&
        m.height >= HABITS.stud.value.height &&
        m.height > m.width &&
        (follows || Math.abs(m.height - depth(start.plate)) < 1) &&
        // the insulation between them is as thick as they are deep
        (!start.insulation || Math.abs(m.height - depth(start.stud)) < 1)),
  );
  const headers = family(model, find, start.header).filter((m) => !isWood(m) || (m.width >= HABITS.stud.value.width && m.height > m.width));
  return {
    start,
    around: nearby(
      model,
      find,
      { x: start.origin.x, y: start.origin.y, length: start.length, width: start.width },
      new Set([...without, ...own]),
    ),
    steps: open('studSpacing') && steps.length ? [{ field: 'studSpacing', values: steps }] : [],
    parts: [
      ...(open('stud')
        ? [
            {
              field: 'stud',
              shifts: ['studSpacing'],
              own: (items, c) => named(items, ['stud', 'sill', 'plate'], c.stud),
              options: () => sizes<HouseSpec>('stud', studs, { plate: '' }),
            } satisfies Plan<HouseSpec>['parts'][number],
          ]
        : []),
      ...(open('header')
        ? [
            {
              field: 'header',
              own: (items, c) => named(items, ['header'], c.header),
              options: () => sizes<HouseSpec>('header', headers),
            } satisfies Plan<HouseSpec>['parts'][number],
          ]
        : []),
    ],
    build: (c) => {
      const house = generateHouse(c, find, ID, ID);
      const base: RoofBase = { key: ID, name: ID, footprint: house.group.footprint! };
      above.set(house.items, generateRoof(roofOn(base, roof.choice, roof.ground), find, ROOF, ROOF).items);
      return house;
    },
    along: (items) => above.get(items) ?? [],
  };
}

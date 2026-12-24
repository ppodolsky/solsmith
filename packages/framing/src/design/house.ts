import { ZERO } from '@buildkit/geometry/vec3';
import { groupBase, roofOn, usualPiles, usualRoof, type RoofBase, type RoofChoice } from '../generate/start';
import { warmRoof } from '../generate/pies';
import { spread } from '../generate/layout';
import { generatePiles, type PileFieldSpec } from '../generate/piles';
import { generateRoof } from '../generate/roof';
import { generateHouse, type HouseSpec } from '../generate/walls';
import { isWood, type StickMaterial } from '../materials/materials';
import { presetOf } from '../materials/presets';
import type { Group, Item, Member } from '../model/model';
import { poseAt } from '../generate/place';
import { posedPlan } from '../model/pose';
import { regionOf } from '../prices';
import { distinct } from './distinct';
import { family, nearby, sizes, type OnSite } from './roof';
import { HABITS, JOIST_STEPS, POST_STEPS, STEPS } from './limits';
import type { OpenPart, OpenStep, Option, Plan } from './plan';

/** What a search may decide about a house: its frame, its floor on joists, and what bears it along its middle. */
export const HOUSE_FREE = ['stud', 'studSpacing', 'header', 'joist', 'joistSpacing', 'rims', 'girders', 'beam', 'beams', 'post', 'bay', 'nailing'] as const; // prettier-ignore

/** What of it there is to decide about in one house: timbers and blocks have no studs, and a slab has no joists. */
export function houseFree({ wall = 'frame', sheathing, joist, base, middle, bay }: HouseSpec): readonly string[] {
  const isOnJoists = !!joist && !base;
  const has: Record<(typeof HOUSE_FREE)[number], boolean> = {
    ...{ stud: wall === 'frame', studSpacing: wall === 'frame', header: wall === 'frame' },
    ...{ joist: isOnJoists, joistSpacing: isOnJoists, rims: isOnJoists, girders: isOnJoists && !!middle, bay: isOnJoists && !!bay },
    ...{ beam: !!middle, beams: !!middle, post: !!middle },
    nailing: wall === 'frame' && !!sheathing,
  };
  return HOUSE_FREE.filter((f) => has[f]);
}

const [ID, ROOF, PILES] = ['house', 'roof', 'piles'];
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

/** Boards side by side in a rim, a girder or a beam at most: nails go through no more. */
const MOST_PLIES = 4;
const BAYS = [1500, 3000]; // mm between piles, at least and at most, of those `POST_STEPS` has

/**
 * What is open about a house, under the roof it has and over the piles it is made for. Walls of
 * timbers and of blocks are as thick as their makers and the warmth of the house want them, so
 * nothing about those is open.
 */
export function housePlan(on: OnSite, first: HouseSpec, instead: string | null, without: ReadonlySet<string>): Plan<HouseSpec> | null {
  const { model, find, fixed } = on;
  const open = (field: string) => !fixed.has(field);
  const isFramed = (first.wall ?? 'frame') === 'frame';
  const isNailed = isFramed && !!first.sheathing && open('nailing');
  const { nailing: _, ...bare } = first;
  const start: HouseSpec = isNailed ? bare : first;
  const isOnJoists = !!start.joist && !start.base;
  const { defaults } = presetOf(model.preset);
  const roof = roofFor(on, instead, !!start.insulation && !start.ceiling);
  const above = new WeakMap<readonly Item[], readonly Item[]>();
  const own = model.groups.filter((g) => g.made?.by === 'roof' && g.made.with.on === instead).map((g) => g.id);
  const piles = pilesFor(on, start, instead);
  const depth = (id: string) => {
    const m = find(id);
    return m?.kind === 'stick' ? m.height : 0;
  };
  const usual = Math.max(start.studSpacing, defaults.studSpacing);
  // insulation is cut for the usual step, boards need their edges on studs, and lining is nailed on them
  const isFilled = !!start.insulation || !!start.sheathing || !!start.inside?.length;
  const studSteps = STEPS[regionOf(model)].filter((s) => (isFilled ? Math.abs(s - usual) < 1 : s <= HABITS.studs.value));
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
  const floor = isOnJoists ? floorOf(on, start, piles !== null) : null;
  const line = start.middle ? lineOf(on, start) : [];
  const steps = [
    ...(isFramed && open('studSpacing') && studSteps.length ? [{ field: 'studSpacing', values: studSteps } as const] : []),
    ...(floor?.steps ?? []),
  ];
  const wall: OpenPart<HouseSpec>[] = [
    {
      field: 'stud',
      shifts: ['studSpacing'],
      own: (items, c) => named(items, ['stud', 'sill', 'plate'], c.stud),
      options: () => sizes<HouseSpec>('stud', studs, { plate: '' }),
    },
    {
      field: 'header',
      own: (items, c) => named(items, ['header'], c.header),
      options: () => sizes<HouseSpec>('header', headers),
    },
  ];
  const parts = [...(isFramed ? wall : []), ...(floor?.parts ?? []), ...line].filter((p) => open(p.field));
  if (!steps.length && !parts.length && !isNailed) return null;
  return {
    start,
    around: nearby(
      model,
      find,
      posedPlan(poseAt(start.origin, start.place), { origin: ZERO, length: start.length, width: start.width, top: 0 }),
      new Set([...without, ...own, ...(piles?.group ? [piles.group] : [])]),
    ),
    steps,
    parts,
    build: (c) => {
      const house = generateHouse(c, find, ID, ID);
      const base = groupBase({ ...house.group, made: { by: 'house', with: { ...c } } })!;
      const others = [generateRoof(roofOn(base, roof.choice, roof.ground), find, ROOF, ROOF), ...(piles ? [piles.under(base)] : [])];
      above.set(house.items, others.flatMap((g) => g.items)); // prettier-ignore
      return house;
    },
    along: (items) => above.get(items) ?? [],
    ...(isNailed && {
      heeds: (c, items, judged) => {
        const own = new Set(items.map((i) => i.id));
        const closer = judged.flatMap(({ v }) => v?.parts ?? []).find((p) => p.kind === 'wall' && own.has(p.id))?.closer;
        return closer && closer !== c.nailing ? { ...c, nailing: closer } : c;
      },
    }),
    ...(piles && { aside: (items) => (above.get(items) ?? []).filter((i) => i.group === PILES) }),
  };
}

const named = (items: readonly Item[], roles: readonly Member['role'][], id: string | null | undefined) =>
  items.filter((i): i is Member => i.kind === 'member' && roles.includes(i.role) && i.material === id);
const plied = <C>(field: keyof C & string, material: StickMaterial, most: number): Option<C>[] =>
  Array.from({ length: most }, (_, i) => ({ material, plies: i + 1, take: (c: C): C => ({ ...c, [field]: i + 1 }) }));

/** Between the floor and the ceiling. */
const middleOf = ({ origin, height }: HouseSpec) => origin.z + height / 2;

/** Joists of the floor and what they end at. */
function floorOf({ model, find, fixed }: OnSite, start: HouseSpec, isOnPiles: boolean) {
  const region = regionOf(model);
  const fill = start.floorFill ? find(start.floorFill) : undefined;
  const wool = fill?.kind === 'slab' ? fill.thickness : 0;
  const isWhole = (n: number) => Math.abs(n - Math.round(n)) < 0.01;
  const usual = start.joistSpacing;
  const apart = JOIST_STEPS[region].filter((s) => s <= HABITS.studs.value && (!wool || (s < usual + 1 && isWhole(usual / s))));
  const long = start.length;
  const bays = distinct(
    POST_STEPS[presetOf(model.preset).units].filter((s) => s >= BAYS[0]! && s <= BAYS[1]!),
    (s) => spread(long, s)[1],
  );
  const isIn = (i: Member) => i.start.z < middleOf(start);
  const floor = (items: readonly Item[], c: HouseSpec) => named(items, ['joist'], c.joist).filter(isIn);
  const isRim = (i: Member) => Math.abs(i.end.y - i.start.y) < 1;
  const step = <K extends keyof HouseSpec & string>(field: K, values: readonly HouseSpec[K][]): OpenStep<HouseSpec>[] =>
    fixed.has(field) || !values.length ? [] : [{ field, values }];
  const boards = family(model, find, start.joist!).filter(
    (m) => !isWood(m) || (m.width >= HABITS.stud.value.width && m.height > m.width && m.height >= wool),
  );
  const own = find(start.joist!);
  const parts: OpenPart<HouseSpec>[] = [
    {
      field: 'joist',
      shifts: ['joistSpacing'],
      own: (items, c) => floor(items, c).filter((i) => !isRim(i)),
      options: () => sizes<HouseSpec>('joist', boards),
    },
    {
      field: 'rims',
      shifts: ['joistSpacing'],
      plies: (c) => c.rims ?? 1,
      own: (items, c) => floor(items, c).filter(isRim),
      options: (c) => pliesOf(c, 'rims'),
    },
    {
      field: 'girders',
      shifts: ['joistSpacing'],
      plies: (c) => c.girders ?? 1,
      own: (items, c) => named(items, ['beam'], c.joist).filter(isIn),
      options: (c) => (c.middle ? pliesOf(c, 'girders') : []),
    },
  ];
  const pliesOf = (c: HouseSpec, field: 'rims' | 'girders') => {
    const m = find(c.joist ?? '');
    return m?.kind === 'stick' ? plied<HouseSpec>(field, m, MOST_PLIES) : [];
  };
  return {
    steps: own?.kind === 'stick' ? [...step('joistSpacing', apart), ...(isOnPiles ? step('bay', bays) : [])] : [],
    parts: own?.kind === 'stick' ? parts : [],
  };
}

/** The beam along the middle above, and its posts. */
function lineOf({ model, find }: OnSite, start: HouseSpec): OpenPart<HouseSpec>[] {
  const stick = (id: string | undefined) => {
    const m = find(id ?? '');
    return m?.kind === 'stick' ? m : null;
  };
  const least = stick(start.ceiling?.joist)?.height ?? HABITS.beam.value.height;
  const isAbove = (i: Member) => i.start.z > middleOf(start);
  const beam = (items: readonly Item[], c: HouseSpec) => named(items, ['beam'], c.beam).filter(isAbove);
  const wide = (c: HouseSpec) => (c.beams ?? 1) * (stick(c.beam)?.width ?? 0);
  return [
    {
      field: 'beam',
      own: beam,
      options: (c) =>
        sizes<HouseSpec>(
          'beam',
          family(model, find, start.beam ?? '').filter(
            (m) =>
              m.height > m.width &&
              m.width >= HABITS.stud.value.width &&
              m.height >= least - 1 &&
              m.width * (c.beams ?? 1) <= (stick(c.post)?.width ?? 0) + 1,
          ),
        ),
    },
    {
      field: 'beams',
      plies: (c) => c.beams ?? 1,
      own: beam,
      options: (c) => {
        const [m, post] = [stick(c.beam), stick(c.post)];
        return m && post ? plied<HouseSpec>('beams', m, Math.min(MOST_PLIES, Math.floor((post.width + 1) / m.width))) : [];
      },
    },
    {
      field: 'post',
      own: (items, c) => named(items, ['post'], c.post),
      options: (c) =>
        sizes<HouseSpec>(
          'post',
          family(model, find, start.post ?? '').filter(
            (m) => m.width >= HABITS.post.value && m.height >= m.width - 1 && m.height <= 2 * m.width && m.width + 1 >= wide(c),
          ),
        ),
    },
  ];
}

/** The piles a house is made for: its own ones, or usual ones until it has any. Null when it stands on nothing of the kind, or on piles that somebody has set out in another way. */
function pilesFor({ model, find }: OnSite, start: HouseSpec, house: string | null) {
  if (!start.bay || !start.joist || start.base) return null;
  const own = model.groups.find((g) => g.made?.by === 'piles' && g.made.with.under === house);
  const was = own?.made?.with as unknown as PileFieldSpec | undefined;
  const field = (base: RoofBase) => {
    const usual = usualPiles(model, find, base);
    return was ? { ...usual, material: was.material, length: was.length, cap: was.cap } : usual;
  };
  return { group: own?.id, under: (base: RoofBase) => generatePiles(field(base), find, PILES, PILES) };
}

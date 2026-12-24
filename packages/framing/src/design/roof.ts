import { ZERO } from '@buildkit/geometry/vec3';
import { boundsOf, itemPoints } from '../model/geometry';
import { posedPlan } from '../model/pose';
import { offered } from '../model/swap';
import type { Footprint, FramingModel, Item, Member } from '../model/model';
import { SpecError } from '../generate/builder';
import { fixingPlaces, MIN_POST_WIDTH } from '../generate/fixings';
import { generateRoof } from '../generate/roof';
import { standingOn } from '../generate/place';
import { pileDepth, roofOn, takesCap, PILE_CAP, type RoofBase, type RoofChoice } from '../generate/start';
import { isWood, substanceOf, type Material, type StickMaterial } from '../materials/materials';
import { presetOf } from '../materials/presets';
import { regionOf } from '../prices';
import { frostAt } from '../strength';
import { distinct } from './distinct';
import { isForFrames, isPileSoLong, HABITS, POST_STEPS, spansRafters, standsUp, STEPS } from './limits';
import type { Find } from './measure';
import type { OpenPart, OpenStep, Option, Plan } from './plan';

/** A roof as it is chosen, with the level its posts end at when that is not the usual one. */
export type RoofWish = RoofChoice & { readonly ground?: number | null };

/** What a search may decide about a roof; its shape, slope and looks are the user's. */
export const ROOF_FREE = ['rafter', 'rafterSpacing', 'beam', 'post', 'longPost', 'postSpacing', 'batten', 'piles'] as const;
export type RoofFree = (typeof ROOF_FREE)[number];

const ID = 'roof';

export interface OnSite {
  readonly model: FramingModel;
  readonly find: Find;
  /** What the user has said, which stays. */
  readonly fixed: ReadonlySet<string>;
}

/** Sizes on offer of the family that something is of: timber for timber, tubes for a tube. */
export function family(model: FramingModel, find: Find, id: string): readonly StickMaterial[] {
  const now = find(id);
  if (now?.kind !== 'stick') return [];
  const kin = (m: Material): m is StickMaterial =>
    m.kind === 'stick' &&
    !m.pile &&
    !m.coil &&
    substanceOf(m) === substanceOf(now) &&
    m.profile?.shape === now.profile?.shape &&
    (m.id === id || isForFrames(m));
  return offered(model).filter(kin);
}

/** Sizes of a field that is a material and nothing else. */
export const sizes = <C>(field: keyof C & string, among: readonly StickMaterial[], more: Partial<C> = {}): Option<C>[] =>
  among.map((material) => ({ material, take: (c: C): C => ({ ...c, ...follow(c, field, material.id, more), [field]: material.id }) }));
/** Things that are cut from the same sticks go along with them, where the user has not said otherwise. */
const follow = <C>(c: C, field: keyof C, id: string, more: Partial<C>): Partial<C> =>
  Object.fromEntries(Object.keys(more).flatMap((k) => (c[k as keyof C] === c[field] ? [[k, id]] : []))) as Partial<C>;

const named = (items: readonly Item[], roles: readonly Member['role'][], material: string | null): readonly Member[] =>
  items.filter((i): i is Member => i.kind === 'member' && roles.includes(i.role) && i.material === material);

/** Screw piles on offer in the lengths that go under the frost here; none until the ground is known. */
export function pileOptions<C>(
  { model, find }: Pick<OnSite, 'model' | 'find'>,
  now: string,
  above: number,
  take: (c: C, pile: { material: string; length: number; cap: number | null }) => C,
): Option<C>[] {
  const { site } = model;
  const own = find(now);
  const isKnown = !!site?.soil && site.soil !== 'bad' && frostAt(site) !== null;
  if (!isKnown || own?.kind !== 'stick' || !own.pile?.helix) return [];
  return offered(model).flatMap((m) => {
    if (m.kind !== 'stick' || !m.pile?.helix) return [];
    const least = (pileDepth(model, m) ?? 0) + Math.max(0, above);
    const long = m.stock.filter((l) => l >= least - 1 && isPileSoLong(m, l));
    return long.map((length) => ({
      material: m,
      length,
      take: (c: C) => take(c, { material: m.id, length, cap: takesCap(m) ? PILE_CAP[presetOf(model.preset).units] : null }),
    }));
  });
}

/** Whether a side of a sheet comes out in whole steps, so that its edges lie on something. */
const divides = (side: number, step: number) => Math.abs(side / step - Math.round(side / step)) < 0.01;

const NEAR = 3000; // mm: what stands further off has no part in the snow or the wind of a roof
/** The project without what is not near a place, and without an earlier version of the thing itself. */
export function nearby(
  model: FramingModel,
  find: Find,
  { origin: at, length, width }: Pick<Footprint, 'origin' | 'length' | 'width'>,
  without: ReadonlySet<string>,
): FramingModel {
  const isNear = (items: readonly Item[]) => {
    const b = boundsOf(items.flatMap((i) => [...itemPoints(i, find)]));
    return !!b && b.min.x < at.x + length + NEAR && b.max.x > at.x - NEAR && b.min.y < at.y + width + NEAR && b.max.y > at.y - NEAR;
  };
  const by = new Map<string, Item[]>();
  for (const i of model.items) {
    const key = i.group ? `g ${i.group}` : `i ${i.id}`;
    if (i.group && without.has(i.group)) continue;
    const list = by.get(key);
    if (list) list.push(i);
    else by.set(key, [i]);
  }
  return { ...model, items: [...by.values()].filter(isNear).flat() };
}

/** Everything that is open about a roof on something. */
export function roofPlan(on: OnSite, base: RoofBase, start: RoofWish, without: ReadonlySet<string> = new Set()): Plan<RoofWish> {
  const { model, find, fixed } = on;
  const { ground, ...plain } = start;
  const open = (field: string) => !fixed.has(field);
  const { standing } = base;
  const onHouse = !base.isBox;
  /** Clamped to the sides of a container on posts from the ground, which are the beams' only posts then. */
  const isBeside = !!base.clampable && plain.mountBy === 'posts';
  const post: RoofFree = isBeside ? 'longPost' : 'post';
  const region = regionOf(model);
  const { defaults, units } = presetOf(model.preset);
  const families = new Map<string, readonly StickMaterial[]>();
  const alike = (id: string) => {
    const known = families.get(id) ?? family(model, find, id);
    families.set(id, known);
    return known;
  };

  const rafterSteps = (): number[] => {
    const sheet = start.batten ? undefined : find(start.sheathing ?? '');
    const inside = !!start.insulation || !!start.inside?.length;
    return STEPS[region].filter((s) => {
      // insulation is cut for the usual step, and lining is nailed on it
      if (inside) return Math.abs(s - defaults.rafterSpacing) < 1;
      if (sheet?.kind === 'sheet' && !divides(sheet.length, s)) return false;
      // more than the studs under them the plates would have to carry
      return !onHouse || s <= Math.max(start.rafterSpacing, defaults.studSpacing);
    });
  };
  const postSteps = (): number[] => {
    const [least, most] = HABITS.posts.value;
    const fits = POST_STEPS[units].filter((s) => s >= least && s <= (base.clampable ? HABITS.fixings.value : most));
    // the widest that gives as many, the closest first
    return distinct([...fits].reverse(), (s) =>
      base.clampable ? fixingPlaces(standing.length, s, 0).length : Math.ceil((standing.length - 100) / s),
    ).reverse();
  };
  const build = ({ ground: level = ground, ...c }: RoofWish) => generateRoof(roofOn(base, c, level), find, ID, ID);
  const hasPosts = isBeside || !!base.clampable || standsOnPosts();
  const step = <K extends keyof RoofWish & string>(field: K, values: () => readonly RoofWish[K][]): OpenStep<RoofWish>[] => {
    if (!open(field)) return [];
    const list = values();
    return list.length ? [{ field, values: list }] : [];
  };

  const isMountedOnTop = !!base.clampable && plain.mountBy === 'top';
  /** One of the two is cut into the pieces that hold a beam to the clamps. */
  const canClamp = (a: StickMaterial, other: string) => {
    const b = find(other);
    return !isMountedOnTop || a.height >= MIN_POST_WIDTH || (b?.kind === 'stick' && b.height >= MIN_POST_WIDTH);
  };
  const posts = alike(start[post]).filter(
    (m) =>
      (!isWood(m) || (Math.min(m.width, m.height) >= HABITS.post.value && m.height <= 2 * m.width)) &&
      (!isBeside || m.width >= MIN_POST_WIDTH),
  );
  const mayBePosts = open(post) ? posts.map((m) => m.id) : [start[post]];
  const height = (id: string | null) => {
    const m = id ? find(id) : undefined;
    return m?.kind === 'stick' ? m.height : 0;
  };
  const wood = (m: StickMaterial, width: number, high: number) => !isWood(m) || (m.width >= width && m.height >= high);

  const parts: OpenPart<RoofWish>[] = [
    {
      field: 'rafter',
      own: (items, c) => named(items, ['rafter', 'ridge', 'tie'], c.rafter),
      options: (c) =>
        sizes<RoofWish>(
          'rafter',
          alike(start.rafter).filter(
            (m) =>
              wood(m, HABITS.rafter.value.width, HABITS.rafter.value.height) &&
              m.height >= height(insulationIn(c)) &&
              (!isWood(m) || m.height > m.width) &&
              mayBePosts.some((p) => canClamp(m, p)),
          ),
          { ridge: null, tie: null },
        ),
    },
    {
      field: 'beam',
      shifts: ['rafterSpacing'],
      own: (items, c) => named(items, ['beam', 'plate'], c.beam),
      options: (c) =>
        c.beam
          ? sizes<RoofWish>(
              'beam',
              alike(c.beam).filter((m) => standsUp(m) && wood(m, HABITS.beam.value.width, HABITS.beam.value.height)),
            )
          : [],
    },
    {
      field: post,
      shifts: ['rafterSpacing'],
      own: (items, c) => named(items, ['post'], c[post]),
      options: (c) =>
        sizes<RoofWish>(
          post,
          posts.filter((m) => isBeside || canClamp(m, c.rafter)),
        ),
    },
    {
      field: 'batten',
      isByCustom: true,
      own: (items, c) => named(items, ['batten'], c.batten),
      options: (c) =>
        c.batten
          ? sizes<RoofWish>(
              'batten',
              alike(c.batten).filter((m) => m.width <= 100 && m.height <= 100 && m.height >= m.width && spansRafters(m, c.rafterSpacing)),
            )
          : [],
    },
    {
      field: 'piles',
      // the frost lifts piles that have less on them, too
      shifts: ['rafterSpacing', 'postSpacing'],
      own: (items, c) => named(items, ['pile'], c.piles?.material ?? null),
      options: () => (start.piles ? pileOptions<RoofWish>(on, start.piles.material, 0, (c, piles) => ({ ...c, piles })) : []),
    },
  ];
  const plan = { origin: ZERO, length: standing.length, width: standing.width + start.canopySpan, top: 0 };
  return {
    start,
    around: nearby(model, find, posedPlan(standingOn(standing, start.place), plan), without),
    steps: [...step('rafterSpacing', rafterSteps), ...(hasPosts ? step('postSpacing', postSteps) : [])],
    parts: parts.filter((p) => open(p.field)),
    build,
  };

  /** Canopies do, and a slope on walls that are all of one height. */
  function standsOnPosts(): boolean {
    try {
      return build(start).items.some((i) => i.kind === 'member' && i.role === 'post');
    } catch (e) {
      if (e instanceof SpecError) return true;
      throw e;
    }
  }

  function insulationIn(c: RoofWish): string | null {
    return c.insulation;
  }
}

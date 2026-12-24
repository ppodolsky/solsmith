import type { Material } from '../materials/materials';
import type { FramingModel, Group, LoadSite } from '../model/model';
import type { Find } from './bodies';
import { tried, type Judged, type Trial } from './judge';
import { regulated, type Regulated } from './regulated';
import type { PartVerdict, Verdict } from './types';

/** How many times stronger than the code asks: 1 is what it asks, with its own factors in it. */
export const SAFETY = { least: 1, most: 3 } as const;

type Model = Pick<FramingModel, 'items' | 'land'> & Partial<Pick<FramingModel, 'groups'>>;
type Parts = readonly PartVerdict[];
type IsHeld = (p: PartVerdict) => boolean;

/** The margin of safety of the whole project. */
export const safetyOf = (site: Pick<LoadSite, 'margin'> | null | undefined): number => 1 + (site?.margin ?? 0);
/** What a thing is held to: what was asked for it, or for the whole project when that is more. */
export const safetyAsked = (site: LoadSite | null | undefined, own: unknown): number =>
  Math.max(safetyOf(site), typeof own === 'number' ? Math.min(own, SAFETY.most) : SAFETY.least);

/** Things that were asked to be stronger than the whole project. */
export const strongerOnes = ({
  groups,
  site,
}: Pick<FramingModel, 'groups' | 'site'>): { readonly name: string; readonly safety: number }[] =>
  groups.flatMap(({ name, made }) => {
    const safety = safetyAsked(site, made?.with.safety);
    return safety > safetyOf(site) ? [{ name, safety }] : [];
  });
/** Held to the margin of the project alone. */
export function withoutOwnSafety(g: Group): Group {
  if (!g.made || !('safety' in g.made.with)) return g;
  const { safety: _, ...rest } = g.made.with;
  return { ...g, made: { ...g.made, with: rest } };
}

/**
 * The verdicts with everything held to its own margin of safety: a roof that was asked to be stronger
 * is judged under higher loads than the house below it. `isRough`: how far others are from their
 * limits does not matter as long as they are within them. `held`: what single things are held to
 * beside that, by ids.
 */
export function triedSafely(
  model: Model,
  site: LoadSite,
  find: Find,
  catalogue: readonly Material[],
  surfaces: readonly Regulated[] = regulated(model, find),
  isRough = false,
  held: ReadonlyMap<string, number> = new Map(),
): Trial {
  const usual = safetyOf(site);
  const asked = new Map((model.groups ?? []).map((g) => [g.id, safetyAsked(site, g.made?.with.safety)]));
  const of = new Map(model.items.map((i) => [i.id, Math.max(held.get(i.id) ?? 0, (i.group && asked.get(i.group)) || usual)]));
  const levels = [...new Set([usual, ...of.values()])].sort((a, b) => a - b);
  const at = (safety: number) => tried(model, { ...site, margin: safety - 1 }, find, catalogue, surfaces);
  const heldTo =
    (safety: number): IsHeld =>
    ({ id }) =>
      (of.get(id) ?? usual) >= safety;
  const top = levels.at(-1)!;
  const hardest = at(top);
  if (levels.length === 1 || (isRough && partsOf(hardest).every((p) => p.use <= 1 || heldTo(top)(p)))) return hardest;
  return levels.slice(1).reduce((soft, s) => together(soft, s === top ? hardest : at(s), heldTo(s)), at(usual));
}
const partsOf = ({ judged, loose }: Trial): Parts => [...judged.flatMap(({ v }) => v?.parts ?? []), ...loose];

/** Every regulated surface with its loads, and for roofs whether what carries them holds. */
export const judge = (...on: [Model, LoadSite, Find, readonly Material[], (readonly Regulated[])?]): Judged[] => triedSafely(...on).judged;

/** Two trials of the same things as one: from the harder one what is held to it, and the rest from the other. */
function together(soft: Trial, hard: Trial, isHeld: IsHeld): Trial {
  const held = new Set(partsOf(hard).filter(isHeld));
  const isOwn = (id: string) => isHeld({ id } as PartVerdict);
  return {
    judged: soft.judged.map((j, i) => {
      const other = hard.judged[i]?.v;
      return j.v && other?.parts.some((p) => held.has(p)) ? { ...j, v: verdictOf(j.v, other, isHeld) } : j;
    }),
    loose: chosen(soft.loose, hard.loose, isHeld),
    use: (id, ...as) => (isOwn(id) ? hard : soft).use(id, ...as),
    distinct: (ids) => hard.distinct(ids),
  };
}
/** Joints and footings are for the harder one: they bear what comes from it. */
function verdictOf(soft: Verdict, hard: Verdict, isHeld: IsHeld): Verdict {
  const parts = chosen(soft.parts, hard.parts, isHeld);
  const isWeak = parts.some((p) => p.use > 1) || hard.doubts.some((d) => d.code === 'spread');
  return { ...hard, parts, state: isWeak ? 'no' : hard.doubts.length ? 'unclear' : 'go' };
}
/** The worst of a kind may be another one of them under other loads; when either is held to more, that counts. */
function chosen(soft: Parts, hard: Parts, isHeld: IsHeld): Parts {
  return hard.map((h) => {
    const alike = soft.filter((s) => s.kind === h.kind && s.material === h.material);
    const s = alike.find((x) => x.id === h.id) ?? alike[0];
    return !s || isHeld(h) || isHeld(s) ? h : s;
  });
}

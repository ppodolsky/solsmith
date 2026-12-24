import { add, type Vec3 } from '@buildkit/geometry/vec3';
import { madeAt, moveItem, renamedMade } from './edit';
import type { FramingModel, Item, Recipe } from './model';
import { after, moving, type Pose } from './pose';

/** What belongs to something a script made, and where that goes along with what it is made of. */

type Model = Pick<FramingModel, 'items' | 'groups' | 'recipes'>;

/** The pieces there are of it now, with those that were put into its groups since. */
export function piecesOf(model: Pick<FramingModel, 'items'>, { made }: Pick<Recipe, 'made'>): readonly Item[] {
  const own = new Set(made.items.map((i) => i.id));
  const groups = new Set(made.groups.map((g) => g.id));
  return model.items.filter((i) => own.has(i.id) || (i.group !== undefined && groups.has(i.group)));
}

/** Those that all of these pieces belong to, if there is one. */
export function recipeOf(model: Model, ids: readonly string[]): Recipe | undefined {
  const [first] = ids;
  return model.recipes?.find((r) => {
    const own = new Set(piecesOf(model, r).map((i) => i.id));
    return own.has(first ?? '') && ids.every((id) => own.has(id));
  });
}

/** Whether every piece of it is among these. */
export const isWhole = (model: Model, r: Recipe, ids: ReadonlySet<string>): boolean => {
  const own = piecesOf(model, r);
  return own.length > 0 && own.every((i) => ids.has(i.id));
};

/** Whether it was made on one of these, or for one: then it goes where that goes, and has no place of its own. */
export const isMadeOn = ({ answers }: Recipe, keys: ReadonlySet<string>): boolean =>
  Object.values(answers).some((v) => typeof v === 'string' && keys.has(v));

export const poseWith = (r: Recipe, move: Pose): Pose => (r.pose ? after(move, r.pose) : move);

/** A copy of it, moved, for copies of its pieces: `names` says what each piece, group and recipe is called there. */
export function copiedRecipe(r: Recipe, by: Vec3, names: ReadonlyMap<string, string>, renamed: (v: unknown) => unknown = (v) => v): Recipe {
  const nameOf = (id: string) => names.get(id) ?? id;
  const answers = Object.fromEntries(
    Object.entries(r.answers).map(([k, v]) => [k, typeof v === 'string' ? nameOf(String(renamed(v))) : v]),
  );
  const goesAlong = isMadeOn(r, new Set(names.keys()));
  return {
    ...r,
    id: nameOf(r.id),
    answers,
    ...(!goesAlong && { pose: poseWith(r, moving(by)) }),
    made: {
      items: r.made.items.map((i) => {
        const moved = { ...moveItem(i, by), id: nameOf(i.id), group: i.group && names.get(i.group) };
        return 'material' in moved ? { ...moved, material: String(renamed(moved.material)) } : moved;
      }),
      groups: r.made.groups.map(({ id, made }) => {
        const there = made && renamedMade(madeAt({ ...made, with: renamed(made.with) as typeof made.with }, (p) => add(p, by)), names); // prettier-ignore
        return { id: nameOf(id), ...(there && { made: there }) };
      }),
    },
  };
}

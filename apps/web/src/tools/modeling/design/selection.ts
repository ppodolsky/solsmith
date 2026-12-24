import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  partName,
  piecesOf,
  recipeOf,
  type FramingModel,
  type Group,
  type Item,
  type LengthUnits,
  type Recipe,
  type Base,
} from '@buildkit/framing';
import { useMaterialLanguage, useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { useProject } from '@/project/store';

/** What the picked things are called: "Rafter", or how many there are. */
function titleOf(
  t: TFunction<'framing'>,
  { lang, units }: { readonly lang: ReturnType<typeof useMaterialLanguage>; readonly units: LengthUnits },
  items: readonly Item[],
): string {
  const [first] = items;
  if (!first) return '';
  if (items.length > 1) return t('inspect.many', { count: items.length });
  if (first.kind === 'box') return t('role.box', { name: first.name });
  if (first.kind === 'part') return partName(first, lang, units);
  return t(`role.${first.role}`);
}

/** How names of goods are written here. */
const useWriting = () => ({ lang: useMaterialLanguage(), units: useUnits().units });

export function useTitle(items: readonly Item[]): string {
  const { t } = useTranslation('framing');
  return titleOf(t, useWriting(), items);
}

export function useTitleOf(): (items: readonly Item[]) => string {
  const { t } = useTranslation('framing');
  const writing = useWriting();
  return (items) => titleOf(t, writing, items);
}

/** What a container or a house is called where one is chosen. */
export const baseName = (t: TFunction<'framing'>, b: Pick<Base, 'name' | 'isBox'>): string =>
  b.isBox ? t('role.box', { name: b.name }) : b.name;

/** What a group is called; piles and containers of the drawing are one, named by the app. */
export function useGroupName(): (g: Pick<Group, 'name' | 'plan'>) => string {
  const { t } = useTranslation('framing');
  return (g) => (g.plan ? t('inspect.plan') : g.name);
}

/** The roof, house or the like that all of the picked things belong to. */
export function wholeOf(picked: readonly Item[], model: FramingModel): (Group & { readonly ids: readonly string[] }) | undefined {
  const id = picked[0]?.group;
  const group = id && picked.every((i) => i.group === id) ? model.groups.find((g) => g.id === id) : undefined;
  return group && { ...group, ids: model.items.filter((i) => i.group === id).map((i) => i.id) };
}

/** Things of the same purpose and material. */
export function alikeIn(items: readonly Item[], one: Item): string[] {
  return items
    .filter((i) => {
      if (one.kind === 'part')
        return i.kind === 'part' && i.part === one.part && i.length === one.length && i.d === one.d && i.d2 === one.d2;
      if (one.kind === 'box' || i.kind !== one.kind) return false;
      return i.role === one.role && i.material === one.material;
    })
    .map((i) => i.id);
}

/** A step from what was picked up to the whole it belongs to. */
export interface Level {
  readonly kind: 'picked' | 'alike' | 'group' | 'recipe';
  readonly ids: readonly string[];
  readonly group?: Group;
  readonly recipe?: Recipe;
}
const isWithin = (some: readonly string[], all: readonly string[]) => {
  const known = new Set(all);
  return some.every((id) => known.has(id));
};
const isSame = (a: readonly string[], b: readonly string[]) => a.length === b.length && isWithin(a, b);

/** From what was picked to the whole: this one, all like it, the roof it is of, and what that was made with. */
export function levelsOf(model: FramingModel, picked: readonly string[]): readonly Level[] {
  const ids = new Set(picked);
  const items = model.items.filter((i) => ids.has(i.id));
  const [first] = items;
  if (!first) return [];
  const recipe = recipeOf(model, picked);
  const own = wholeOf(items, model);
  // a group that is all a generator made is that
  const group = own && recipe?.made.groups.some((g) => g.id === own.id && !g.made) ? undefined : own;
  const alike = items.length === 1 ? alikeIn(model.items, first) : [];
  const levels: readonly Level[] = [
    { kind: 'picked', ids: items.map((i) => i.id) },
    ...(alike.length > 1 ? [{ kind: 'alike', ids: alike } as const] : []),
    ...(group ? [{ kind: 'group', ids: group.ids, group } as const] : []),
    ...(recipe ? [{ kind: 'recipe', ids: piecesOf(model, recipe).map((i) => i.id), recipe } as const] : []),
  ];
  // the same things come once, by the name that says most
  return levels.filter((l, i) => !levels.slice(i + 1).some((m) => isSame(l.ids, m.ids)));
}

/** What was changed as a whole stays selected as a whole, by the same piece where that is still there. */
export function selectMade(id: string): void {
  const { origin, select } = useEditor.getState();
  const ids = useProject.getState().model.items.flatMap((i) => (i.group === id ? [i.id] : []));
  const by = origin.filter((x) => ids.includes(x));
  select(ids, by.length ? by : ids);
}

/** The steps there are now, and the one that is selected. */
export function useLevels(): { readonly levels: readonly Level[]; readonly now: Level | undefined } {
  const model = useProject((s) => s.model);
  const { selection, origin } = useEditor();
  const from = levelsOf(model, origin);
  const now = from.find((l) => isSame(l.ids, selection));
  if (now) return { levels: from, now };
  const levels = levelsOf(model, selection);
  return { levels, now: levels.find((l) => isSame(l.ids, selection)) };
}
/** The smallest whole that all of these are in, of those that will do. */
export const wholeAround = (levels: readonly Level[], ids: readonly string[], will: (l: Level) => boolean): Level | undefined =>
  levels.find((l) => !!(l.group ?? l.recipe) && will(l) && isWithin(ids, l.ids));

/** What a step is called. */
export function useLevelName(): (l: Level) => string {
  const { t } = useTranslation('framing');
  const model = useProject((s) => s.model);
  const groupName = useGroupName();
  const writing = useWriting();
  return ({ kind, ids, group, recipe }) => {
    if (recipe) return recipe.name;
    if (group) return groupName(group);
    if (kind === 'alike') return t('inspect.alike', { count: ids.length });
    return titleOf(
      t,
      writing,
      model.items.filter((i) => ids.includes(i.id)),
    );
  };
}

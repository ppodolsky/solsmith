import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { partName, type FramingModel, type Group, type Item, type RoofBase } from '@buildkit/framing';
import { useMaterialLanguage, usePreset } from '../model/derived';

/** What the picked things are called: "Rafter", or how many there are. */
export function useTitle(items: readonly Item[]): string {
  const { t } = useTranslation('framing');
  const lang = useMaterialLanguage();
  const { units } = usePreset();
  const [first] = items;
  if (!first) return '';
  if (items.length > 1) return t('inspect.many', { count: items.length });
  if (first.kind === 'box') return t('role.box', { name: first.name });
  if (first.kind === 'part') return partName(first.part, lang, first.length, units);
  return t(`role.${first.role}`);
}

/** What a container or a house is called where one is chosen. */
export const baseName = (t: TFunction<'framing'>, b: Pick<RoofBase, 'name' | 'isBox'>): string =>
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
      if (one.kind === 'part') return i.kind === 'part' && i.part === one.part && i.length === one.length;
      if (one.kind === 'box' || i.kind !== one.kind) return false;
      return i.role === one.role && i.material === one.material;
    })
    .map((i) => i.id);
}

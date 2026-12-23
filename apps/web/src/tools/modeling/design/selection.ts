import { useTranslation } from 'react-i18next';
import { partName, type FramingModel, type Item } from '@buildkit/framing';
import { useMaterialLanguage } from '../model/derived';

/** What the picked things are called: "Rafter", or how many there are. */
export function useTitle(items: readonly Item[]): string {
  const { t } = useTranslation('framing');
  const lang = useMaterialLanguage();
  const [first] = items;
  if (!first) return '';
  if (items.length > 1) return t('inspect.many', { count: items.length });
  if (first.kind === 'box') return t('role.box', { name: first.name });
  if (first.kind === 'part') return partName(first.part, lang, first.length);
  return t(`role.${first.role}`);
}

/** The roof, house or the like that all of the picked things belong to. */
export function wholeOf(
  picked: readonly Item[],
  model: FramingModel,
): { id: string; name: string; made: boolean; ids: string[] } | undefined {
  const id = picked[0]?.group;
  const group = id && picked.every((i) => i.group === id) ? model.groups.find((g) => g.id === id) : undefined;
  return group && { id: group.id, name: group.name, made: !!group.made, ids: model.items.filter((i) => i.group === id).map((i) => i.id) };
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

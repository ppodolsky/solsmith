import { BadgePercent, FlipHorizontal2, FlipVertical2, RotateCw, Scissors, SlidersHorizontal, Trash2, Ungroup } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isPileMaterial, MIRRORS } from '@buildkit/framing';
import type { Action } from '@/components/actions';
import { usePresetDialog } from '@/project/presets/open';
import { doing, findIn, useProject } from '@/project/store';
import { deleteSelection, mirrorSelection, splitInHalf, turnSelection } from '../model/actions';
import { useEditor } from '../model/editor';
import { useLevels, wholeAround, type Level } from './selection';

/** By their looks: lucide names them after the line in the middle. */
const MIRROR_ICONS = { frontBack: FlipHorizontal2, leftRight: FlipVertical2 } as const;

/**
 * What can be done with the selection, the same list in the same order wherever it is offered: change
 * it, make it cheaper, turn it round, take it apart, take it away. What only makes sense for a whole roof goes to
 * the roof that the selected piece is of, and selects it, so that it is seen what it was done to.
 */
export function useItemActions(): readonly Action[] {
  const { t } = useTranslation('framing');
  const model = useProject((s) => s.model);
  const { selection, origin, select, patch } = useEditor();
  const { show } = usePresetDialog();
  const { levels } = useLevels();
  const around = (will: (l: Level) => boolean) => wholeAround(levels, selection, will);
  const onWhole = (whole: Level | undefined, run: () => void) => () => {
    if (whole) select(whole.ids, origin);
    run();
  };
  const made = around((l) => !!l.recipe || !!l.group?.made);
  const group = around((l) => !!l.group);
  const turned = around((l) => !l.group?.plan);
  const ids = new Set(selection);
  const items = model.items.filter((i) => ids.has(i.id));
  const [one] = items.length === 1 ? items : [];
  // the parts of a roof carry each other, so all of it is worked out at once
  const toCheapen = group?.ids ?? selection;
  const hasSticks = model.items.some((i) => i.kind === 'member' && toCheapen.includes(i.id));
  const canSplit = one?.kind === 'member' && !isPileMaterial(findIn(model)(one.material));
  const change = () => {
    if (made?.recipe) show({ do: 'remake', recipe: made.recipe });
    else if (made?.group) patch({ changing: made.group.id });
  };
  return [
    { id: 'change', icon: SlidersHorizontal, label: t('action.change'), isOff: !made, run: onWhole(made, change) },
    {
      id: 'cheaper',
      icon: BadgePercent,
      label: t('action.cheaper'),
      isOff: !hasSticks,
      run: onWhole(group, () => patch({ cheapening: toCheapen })),
    },
    { id: 'turn', icon: RotateCw, label: t('action.turn'), run: turnSelection },
    {
      id: 'mirror',
      icon: FlipHorizontal2,
      label: t('action.mirror'),
      ways: MIRRORS.map((way) => ({
        id: way,
        icon: MIRROR_ICONS[way],
        label: t(`menu.mirror.${way}`),
        run: onWhole(turned, () => mirrorSelection(way)),
      })),
    },
    { id: 'split', icon: Scissors, label: t('action.split'), isOff: !canSplit, run: () => one && splitInHalf(one.id) },
    {
      id: 'ungroup',
      icon: Ungroup,
      label: t('action.ungroup'),
      isOff: !group,
      run: () => group?.group && doing.now('ungroup', group.group.id),
    },
    { id: 'delete', icon: Trash2, label: t('action.delete'), isDestructive: true, run: deleteSelection },
  ];
}

import { BoxSelect, Copy, Layers2, Move3d, RotateCw, Scissors, SquareMousePointer, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isPileMaterial } from '@buildkit/framing';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { deleteSelection, splitInHalf, turnSelection } from '../model/actions';
import { useEditor } from '../model/editor';
import { findIn, useProject } from '@/project/store';
import { alikeIn, useTitle, wholeOf, useGroupName } from './selection';
import { TOOL_KEYS } from './tools';

/** What can be done with a thing, where it was right-clicked (or pressed and held). */
export function ItemMenu({
  id,
  x,
  y,
  onCarry,
  onClose,
}: {
  id: string;
  x: number;
  y: number;
  onCarry: (tool: 'move' | 'copy') => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('framing');
  const groupName = useGroupName();
  const model = useProject((s) => s.model);
  const { selection, select } = useEditor();
  const items = model.items.filter((i) => selection.includes(i.id));
  const title = useTitle(items);
  const one = model.items.find((i) => i.id === id);
  const oneTitle = useTitle(one ? [one] : []);
  if (!one || !items.length) return null;
  const whole = wholeOf(items, model);
  const alike = alikeIn(model.items, one);
  const canSplit = items.length === 1 && one.kind === 'member' && !isPileMaterial(findIn(model)(one.material));
  return (
    <DropdownMenu open onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuTrigger asChild>
        <span className="pointer-events-none fixed size-0" style={{ left: x, top: y }} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        sideOffset={2}
        className="max-w-72 min-w-52 pointer-coarse:[&_[data-slot=dropdown-menu-shortcut]]:hidden pointer-coarse:[&_[role=menuitem]]:py-2.5"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DropdownMenuLabel className="truncate text-xs text-muted-foreground">{title}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => onCarry('copy')}>
          <Copy /> {t('menu.copy')} <DropdownMenuShortcut>{TOOL_KEYS.copy}</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onCarry('move')}>
          <Move3d /> {t('tool.move')} <DropdownMenuShortcut>{TOOL_KEYS.move}</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={turnSelection}>
          <RotateCw /> {t('inspect.turn')}
        </DropdownMenuItem>
        {canSplit && (
          <DropdownMenuItem onSelect={() => splitInHalf(one.id)}>
            <Scissors /> {t('inspect.split')}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        {items.length > 1 && (
          <DropdownMenuItem onSelect={() => select([one.id])}>
            <SquareMousePointer /> <span className="truncate">{t('menu.only', { name: oneTitle })}</span>
          </DropdownMenuItem>
        )}
        {whole && whole.ids.length > items.length && (
          <DropdownMenuItem onSelect={() => select(whole.ids)}>
            <BoxSelect /> <span className="truncate">{t('inspect.whole', { name: groupName(whole) })}</span>
          </DropdownMenuItem>
        )}
        {alike.length > 1 && (
          <DropdownMenuItem onSelect={() => select(alike)}>
            <Layers2 /> {t('inspect.alike', { count: alike.length })}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={deleteSelection}>
          <Trash2 /> {t('menu.delete')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

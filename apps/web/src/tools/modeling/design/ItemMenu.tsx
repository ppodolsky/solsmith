import { ArrowDownToLine, BookmarkPlus, Copy, Fence, Move3d, Triangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { baseAmong } from '@buildkit/framing';
import type { Action } from '@/components/actions';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useEditor } from '../model/editor';
import { kitHere, usePresetDialog } from '@/project/presets/open';
import { useProject } from '@/project/store';
import { useItemActions } from './itemActions';
import { levelsOf, useGroupName, useLevelName, useTitle, wholeOf } from './selection';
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
  const nameOf = useLevelName();
  const model = useProject((s) => s.model);
  const { selection, select } = useEditor();
  const { show } = usePresetDialog();
  const actions = useItemActions();
  const items = model.items.filter((i) => selection.includes(i.id));
  const title = useTitle(items);
  const clicked = model.items.find((i) => i.id === id);
  if (!clicked || !items.length) return null;
  const whole = wholeOf(items, model);
  // on a container or a house, not on the roof over it
  const base =
    clicked.kind === 'box' || model.groups.some((g) => g.id === clicked.group && g.footprint) ? baseAmong(model, selection) : null;
  // from the thing that was clicked, whatever was selected before
  const levels = levelsOf(model, [id]);
  const now = levels.find((l) => l.ids.length === selection.length && l.ids.every((one) => selection.includes(one)));
  const keep = () => {
    const kit = kitHere('3d', true);
    if (kit) show({ do: 'keep', kit, name: whole ? groupName(whole) : '' });
  };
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
        {/* the same as in the panel: what, then what to do with it, what goes away last */}
        {levels.length > 1 ? (
          <DropdownMenuRadioGroup
            value={now?.kind ?? ''}
            onValueChange={(kind) => select(levels.find((l) => l.kind === kind)?.ids ?? selection, [id])}
          >
            {levels.map((l) => (
              <DropdownMenuRadioItem key={l.kind} value={l.kind}>
                <span className="truncate">{nameOf(l)}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        ) : (
          <DropdownMenuLabel className="truncate text-xs text-muted-foreground">{title}</DropdownMenuLabel>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => onCarry('move')}>
          <Move3d /> {t('tool.move')} <DropdownMenuShortcut>{TOOL_KEYS.move}</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onCarry('copy')}>
          <Copy /> {t('menu.copy')} <DropdownMenuShortcut>{TOOL_KEYS.copy}</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {actions
          .filter((a) => !a.isDestructive)
          .flatMap(plain)
          .map(entry)}
        <DropdownMenuSeparator />
        {base && (
          <>
            <DropdownMenuItem onSelect={() => show({ do: 'make', id: 'roof' })}>
              <Triangle /> {t('menu.roof')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => show({ do: 'make', id: 'piles' })}>
              <ArrowDownToLine /> {t('menu.piles')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => show({ do: 'make', id: 'terrace' })}>
              <Fence /> {t('menu.terrace')}
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuItem onSelect={keep}>
          <BookmarkPlus /> {t('menu.keep')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {actions.filter((a) => a.isDestructive).map(entry)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** In a menu every way of doing something is a line of its own. */
const plain = (a: Action): readonly Action[] => a.ways ?? [a];
const entry = ({ id, icon: Icon, label, run, isOff, isDestructive }: Action) => (
  <DropdownMenuItem key={id} disabled={isOff} onSelect={run} {...(isDestructive && { variant: 'destructive' as const })}>
    <Icon /> {label}
  </DropdownMenuItem>
);

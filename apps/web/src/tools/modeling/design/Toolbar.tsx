import { Copy, Eye, Move3d, MousePointer2, PenLine, Redo2, Square, SquareDashedMousePointer, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ViewSwitch } from '@/tools/bridge/ViewSwitch';
import { LAYERS, useEditor, type FrameTool } from '../model/editor';
import { useFraming } from '../model/store';
import { TOOL_KEYS } from './tools';

const ICONS = { select: MousePointer2, stick: PenLine, surface: Square, move: Move3d, copy: Copy } as const;

export function Toolbar() {
  const { t } = useTranslation('framing');
  const { tool, setTool, multi, patch, hidden, toggleLayer, selection } = useEditor();
  const { undo, redo, pastStates, futureStates } = useStore(useFraming.temporal);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ViewSwitch value="3d" />
      <ToggleGroup
        type="single"
        variant="outline"
        value={tool}
        onValueChange={(v) => v && setTool(v as FrameTool)}
        aria-label={t('tool.label')}
      >
        {(Object.keys(ICONS) as FrameTool[]).map((id) => {
          const Icon = ICONS[id];
          const needsSelection = (id === 'move' || id === 'copy') && !selection.length;
          return (
            <Tooltip key={id}>
              <TooltipTrigger asChild>
                <ToggleGroupItem value={id} aria-label={t(`tool.${id}`)} className="px-3" disabled={needsSelection}>
                  <Icon />
                </ToggleGroupItem>
              </TooltipTrigger>
              <TooltipContent>
                {t(`tool.${id}`)} <kbd className="ml-1 font-mono opacity-70">{TOOL_KEYS[id]}</kbd>
              </TooltipContent>
            </Tooltip>
          );
        })}
      </ToggleGroup>
      <Tooltip>
        <TooltipTrigger asChild>
          <Toggle
            variant="outline"
            pressed={multi}
            onPressedChange={(v) => patch({ multi: v })}
            aria-label={t('tool.multi')}
            className="px-3"
          >
            <SquareDashedMousePointer />
          </Toggle>
        </TooltipTrigger>
        <TooltipContent>{t('tool.multiHint')}</TooltipContent>
      </Tooltip>
      <div className="flex">
        <Button variant="ghost" size="icon" onClick={() => undo()} disabled={!pastStates.length} aria-label={t('undo')}>
          <Undo2 />
        </Button>
        <Button variant="ghost" size="icon" onClick={() => redo()} disabled={!futureStates.length} aria-label={t('redo')}>
          <Redo2 />
        </Button>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-9" aria-label={t('layer.label')}>
            <Eye /> <span className="max-sm:sr-only">{t('layer.label')}</span>
            {hidden.length > 0 && <span className="font-mono text-xs text-muted-foreground">−{hidden.length}</span>}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {LAYERS.map((l) => (
            <DropdownMenuCheckboxItem
              key={l}
              checked={!hidden.includes(l)}
              onCheckedChange={() => toggleLayer(l)}
              onSelect={(e) => e.preventDefault()}
            >
              {t(`layer.${l}`)}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

import { Circle, CircleDot, LandPlot, MousePointer2, PenLine, Square, SquareDashedMousePointer, Type, Waypoints } from 'lucide-react';
import { lazy, Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { BackgroundLayer, CadCanvas, isLineTool, SelectionToolbar, useCadEditor, type CadTool } from '@/cad';
import { Switch } from '@/components/ui/switch';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Steady } from '@/components/steady';
import { Workbench } from '@/components/workbench';
import { useCoarsePointer } from '@/lib/pointer';
import { useAssistant } from '@/project/assistant';
import { useProject } from '@/project/store';
import { PresetsCard } from '@/project/presets/PresetsCard';
import { HistoryButtons } from '@/project/HistoryButtons';
import { isTyping, useHistoryKeys } from '@/project/historyKeys';
import { ViewSwitch } from '@/project/ViewSwitch';
import { useBackgroundGeometry, useBackgrounds, useDesign } from '../model/derived';
import { drawing } from '../model/actions';
import { useDrawingOps } from '../model/ops';
import { Inspector } from './Inspector';
import { PileLayer } from './PileLayer';
import { PileList } from './PileList';
import { LandLayer } from './LandLayer';
import { LayersCard } from './LayersCard';

// loaded on their own: they bring the catalogue and its texts along
const PileTypeCard = lazy(() => import('./PileTypeCard').then((m) => ({ default: m.PileTypeCard })));
const HistoryCard = lazy(() => import('@/project/HistoryCard').then((m) => ({ default: m.HistoryCard })));

const selectedIds = () => useCadEditor.getState().selection.map((r) => r.id);

/** Drawing tools; the name is `mode.tools.<id>` in the `design` namespace. */
const TOOLS = [
  { id: 'select', icon: MousePointer2, key: 'V' },
  { id: 'line', icon: PenLine, key: 'L' },
  { id: 'rect', icon: Square, key: 'R' },
  { id: 'circle', icon: Circle, key: 'C' },
  { id: 'text', icon: Type, key: 'T' },
  { id: 'axis', icon: Waypoints, key: 'X' },
  { id: 'point', icon: CircleDot, key: 'O' },
  { id: 'pile', icon: LandPlot, key: 'P' },
] as const satisfies readonly { id: CadTool; icon: typeof LandPlot; key: string }[];

/** Key of the hint under the toolbar for the current tool and selection size. */
function hint(tool: CadTool, n: number, touch: boolean) {
  if (tool === 'pile' || tool === 'point') return touch ? ('mode.hint.placeTouch' as const) : ('mode.hint.place' as const);
  if (tool === 'rect') return 'mode.hint.rect' as const;
  if (tool === 'circle') return 'mode.hint.circle' as const;
  if (tool === 'text') return 'mode.hint.text' as const;
  if (isLineTool(tool)) return touch ? ('mode.hint.lineTouch' as const) : ('mode.hint.line' as const);
  if (n === 0) return touch ? ('mode.hint.selectTouch' as const) : ('mode.hint.select' as const);
  return 'mode.hint.constrain' as const;
}

/** Design mode: the pile plan as a CAD drawing — points, lines, constraints, piles on points. */
export default function DesignMode() {
  const { t } = useTranslation('design');
  const model = useDesign();
  const ops = useDrawingOps();
  const backgrounds = useBackgrounds();
  const { reference, extent } = useBackgroundGeometry();
  const head = useProject((s) => s.design.defaults.head);
  const showConstraints = useProject((s) => s.view.showConstraints);
  const {
    tool,
    setTool,
    selection,
    select,
    constraint,
    selectConstraint,
    message,
    canvas,
    multi,
    setMulti,
    restart,
    setLineStart,
    corner,
    setCorner,
  } = useCadEditor();
  const projectId = useProject((s) => s.id);
  const touch = useCoarsePointer();
  useHistoryKeys();
  useEffect(() => restart(), [projectId, restart]);
  useAssistant(selectedIds);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (isTyping(e)) return;
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        select(model.doc.points.map((p) => ({ kind: 'point' as const, id: p.id })));
      } else if (mod) {
        // that is for the browser
      } else if (e.key === 'Escape') {
        // first Esc drops the line or shape being drawn, the next one returns to Select
        if (corner) setCorner(null);
        else if (useCadEditor.getState().lineStart) setLineStart(null);
        else setTool('select');
        select([]);
        selectConstraint(null);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selection.length) {
          const points = selection.filter((r) => r.kind === 'point').map((r) => r.id);
          ops.remove({
            points,
            lines: selection.filter((r) => r.kind === 'line').map((r) => r.id),
            elements: model.doc.elements.filter((x) => points.includes(x.point)).map((x) => x.id),
          });
          select([]);
        } else if (constraint) {
          ops.remove({ constraints: [constraint] });
          selectConstraint(null);
        }
      } else {
        const next = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
        if (next) setTool(next.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tool, setTool, select, selection, constraint, selectConstraint, setLineStart, corner, setCorner, ops, model.doc]);

  return (
    <Workbench
      className="min-h-[64vh]"
      tools={
        <>
          <div className="flex flex-wrap items-center gap-2">
            <ViewSwitch value="2d" />
            <ToggleGroup
              type="single"
              variant="outline"
              value={tool}
              onValueChange={(id) => id && setTool(id)}
              aria-label={t('mode.drawingTool')}
              className="max-w-full flex-wrap"
            >
              {TOOLS.map((tl) => (
                <Tooltip key={tl.id}>
                  <TooltipTrigger asChild>
                    <ToggleGroupItem value={tl.id} aria-label={t(`mode.tools.${tl.id}`)} className="px-2.5 sm:px-3">
                      <tl.icon />
                    </ToggleGroupItem>
                  </TooltipTrigger>
                  <TooltipContent>
                    {t(`mode.tools.${tl.id}`)} <kbd className="ml-1 font-mono opacity-70">{tl.key}</kbd>
                  </TooltipContent>
                </Tooltip>
              ))}
            </ToggleGroup>
            <Tooltip>
              <TooltipTrigger asChild>
                <Toggle variant="outline" pressed={multi} onPressedChange={setMulti} aria-label={t('mode.multiSelect')} className="px-3">
                  <SquareDashedMousePointer />
                </Toggle>
              </TooltipTrigger>
              <TooltipContent>{t('mode.multiSelectHint')}</TooltipContent>
            </Tooltip>
            <HistoryButtons />
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Switch checked={showConstraints} onCheckedChange={(v) => drawing.setView({ showConstraints: v })} />{' '}
              {t('mode.showConstraints')}
            </label>
          </div>
          <p className="min-h-4 text-xs text-muted-foreground max-sm:min-h-8">{message ?? t(hint(tool, selection.length, touch))}</p>
        </>
      }
      stage={
        <div className="relative h-full">
          <CadCanvas
            label={t('mode.canvas')}
            model={model}
            ops={ops}
            extent={extent}
            fitKey={`${projectId}/${canvas}`}
            showConstraints={showConstraints}
            ghostSize={head}
            background={
              <>
                <LandLayer />
                <BackgroundLayer drawings={backgrounds} />
              </>
            }
            reference={reference}
            elements={<PileLayer />}
          />
          <SelectionToolbar model={model} ops={ops} />
        </div>
      }
      panel={
        <>
          <Steady by={selection} isEmpty={!selection.length}>
            <Inspector ops={ops} />
          </Steady>
          <LayersCard />
          <PresetsCard view="2d" selected={selection.length} />
          <Suspense>
            <PileTypeCard />
          </Suspense>
          <PileList />
          <Suspense>
            <HistoryCard />
          </Suspense>
        </>
      }
    />
  );
}

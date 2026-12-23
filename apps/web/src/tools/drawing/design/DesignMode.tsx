import { Circle, CircleDot, LandPlot, MousePointer2, PenLine, Square, SquareDashedMousePointer, Type, Waypoints } from 'lucide-react';
import { lazy, Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { BackgroundLayer, CadCanvas, isLineTool, SelectionToolbar, useCadEditor, type CadTool } from '@/cad';
import { Switch } from '@/components/ui/switch';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useCoarsePointer } from '@/lib/pointer';
import { ViewSwitch } from '@/tools/bridge/ViewSwitch';
import { useBackgroundGeometry, useBackgrounds, useDesign } from '../model/derived';
import { isTyping, useHistoryKeys } from '../model/history';
import { useDrawingOps } from '../model/ops';
import { useProject } from '../model/store';
import { HistoryButtons } from '../ui/HistoryButtons';
import { Inspector } from './Inspector';
import { PileLayer } from './PileLayer';
import { PileList } from './PileList';
import { LayersCard } from './LayersCard';
import { PresetsCard } from './PresetsCard';

/** Loaded on its own: it brings the materials library along. */
const PileTypeCard = lazy(() => import('./PileTypeCard').then((m) => ({ default: m.PileTypeCard })));

/** Whether the 3D project open on this device names the drawing. */
function mayBeIn3d(sheet: string): boolean {
  try {
    return !!localStorage.getItem('buildkit/framing/v1')?.includes(`"sheet":"${sheet}"`);
  } catch {
    return false;
  }
}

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
  const sketchId = useProject((s) => s.sketch.id);
  const touch = useCoarsePointer();
  useHistoryKeys();
  useEffect(() => restart(), [sketchId, restart]);
  useEffect(() => {
    // the open 3D project may show this drawing: only then is the 3D side loaded
    if (mayBeIn3d(useProject.getState().sketch.id)) void import('@/tools/bridge/sync').then((s) => s.refresh2d());
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (isTyping(e)) return;
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        select(model.doc.points.map((p) => ({ kind: 'point' as const, id: p.id })));
      } else if (mod) return;
      else if (e.key === 'Escape') {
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
    <div className="mx-auto grid h-full max-w-[1600px] grid-cols-1 gap-4 p-3 sm:p-5 lg:grid-cols-[minmax(0,1fr)_400px]">
      <section className="flex min-h-[64vh] flex-col gap-2 lg:min-h-0">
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
          <HistoryButtons className="flex" />
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Switch checked={showConstraints} onCheckedChange={(v) => useProject.getState().setView({ showConstraints: v })} />{' '}
            {t('mode.showConstraints')}
          </label>
          <SelectionToolbar model={model} ops={ops} />
        </div>
        <p className="text-xs text-muted-foreground">{message ?? t(hint(tool, selection.length, touch))}</p>
        <div className="min-h-0 flex-1 rounded-xl border bg-card p-1 shadow-sm">
          <CadCanvas
            label={t('mode.canvas')}
            model={model}
            ops={ops}
            extent={extent}
            fitKey={`${sketchId}/${canvas}`}
            showConstraints={showConstraints}
            ghostSize={head}
            background={<BackgroundLayer drawings={backgrounds} />}
            reference={reference}
            elements={<PileLayer />}
          />
        </div>
      </section>
      <aside className="flex flex-col gap-4 lg:overflow-y-auto lg:pb-4">
        <Inspector ops={ops} />
        <LayersCard />
        <PresetsCard />
        <Suspense>
          <PileTypeCard />
        </Suspense>
        <PileList />
      </aside>
    </div>
  );
}

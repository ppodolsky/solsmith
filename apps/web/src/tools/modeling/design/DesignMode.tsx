import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { anchors, pick, v3, type Snap, type Vec3, withAll, withClamps } from '@buildkit/framing';
import { Steady } from '@/components/steady';
import { Workbench } from '@/components/workbench';
import { useCoarsePointer } from '@/lib/pointer';
import { useAssistant } from '@/project/assistant';
import { HistoryCard } from '@/project/HistoryCard';
import { findIn, useProject } from '@/project/store';
import { isTyping, useHistoryKeys } from '@/project/historyKeys';
import { AXIS_COLOURS, type GuideLine, type Stage, type TapEvent } from '@/stage/Stage';
import { StageView } from '@/stage/StageView';
import { addStick, addSurface, copySelection, deleteSelection, moveSelection } from '../model/actions';
import { useUnits } from '../model/derived';
import { useEditor, type FrameTool } from '../model/editor';
import { NotStructural } from '../ui';
import { PresetsCard } from './PresetsCard';
import { GripLayer } from './Grips';
import { useGrips } from './pulling';
import { Inspector } from './Inspector';
import { CheaperDialog } from './CheaperDialog';
import { MadeDialog } from './MadeDialog';
import { itemLayer, shapesOf } from './scene';
import { SummaryCard } from './SummaryCard';
import { Toolbar } from './Toolbar';
import { ItemMenu } from './ItemMenu';
import { isCarrying, TOOL_KEYS } from './tools';
import { ToolOptions } from './ToolOptions';
import { reachOf, take, useCarry } from './useCarry';

const GRID = { min: { x: -4000, y: -4000 }, max: { x: 12_000, y: 10_000 }, step: 1000 };
const selectedIds = () => useEditor.getState().selection;

/** The model in 3D: draw, generate, select and change; the order list follows by itself. */
export default function DesignMode() {
  const { t } = useTranslation('framing');
  const model = useProject((s) => s.model);
  const { tool, selection, origin, picked, hover, lock, level, hidden, message, changing, cheapening, patch } = useEditor();
  const seen = useProject((s) => s.seen);
  const { preset, customMaterials } = model;
  const find = useMemo(() => findIn({ preset, customMaterials }), [preset, customMaterials]);
  const u = useUnits();
  const touch = useCoarsePointer();

  useHistoryKeys();
  useAssistant(selectedIds);

  // an undo can take selected items away
  useEffect(() => {
    const known = new Set(model.items.map((i) => i.id));
    const there = (ids: readonly string[]) => ids.filter((id) => known.has(id));
    if (selection.some((id) => !known.has(id))) useEditor.getState().select(there(selection), there(origin));
  }, [model.items, selection, origin]);

  const shapes = useMemo(() => shapesOf(model, selection, hidden), [model, selection, hidden]);
  const snaps = useMemo(
    () =>
      anchors(
        model.items.filter((i) => !hidden.includes(itemLayer(i))),
        find,
      ),
    [model.items, hidden, find],
  );
  const grid = useMemo(() => ({ ...GRID, level }), [level]);

  const locate = useCallback(
    (e: TapEvent, stage: Stage): Snap | null => {
      const s = useEditor.getState();
      return pick({
        ray: stage.ray(e.clientX, e.clientY),
        pointer: { x: e.clientX, y: e.clientY },
        project: (p) => stage.project(p),
        radius: e.touch ? 26 : 14,
        anchors: snaps,
        from: s.picked.at(-1) ?? null,
        lock: s.lock,
        surface: roundPoint(stage.surface(e.clientX, e.clientY) ?? undefined),
        level: s.level,
        grid: s.grid,
      });
    },
    [snaps],
  );

  const carrying = useCarry((p) => placePoint(p, t('draw.failed')));

  const onHover = useCallback(
    (e: TapEvent | null, stage: Stage) => {
      const s = useEditor.getState();
      if (s.tool === 'select' || (e && carrying.hover(e, stage))) return;
      // nothing to move yet: there is no point to choose
      const idle = isCarrying(s.tool) && !s.selection.length;
      if (!idle || s.hover) s.patch({ hover: e && !idle ? locate(e, stage) : null });
    },
    [locate, carrying],
  );

  const onTap = useCallback(
    (e: TapEvent, stage: Stage) => {
      if (carrying.tap(e, stage)) return;
      const s = useEditor.getState();
      if (s.tool === 'select') {
        const id = stage.hit(e.clientX, e.clientY, reachOf(e))?.id;
        const add = e.additive || s.multi;
        if (!id) {
          if (!add) s.select([]);
        } else if (!add) s.select([id]);
        else s.select(s.selection.includes(id) ? s.selection.filter((x) => x !== id) : [...s.selection, id]);
        return;
      }
      const snap = locate(e, stage);
      if (isCarrying(s.tool) && !s.picked.length) {
        const id = stage.hit(e.clientX, e.clientY, reachOf(e))?.id;
        const add = e.additive || s.multi;
        // a tap on what is already selected, or by a corner of it, is the point to carry it by
        const isPoint = id ? s.selection.includes(id) && !add : s.selection.length > 0 && snap && snap.kind !== 'grid';
        if (!isPoint) {
          if (id) take(id, add);
          else if (!add) s.select([]);
          return;
        }
      }
      if (!snap) return;
      placePoint(snap.point, t('draw.failed'));
    },
    [locate, carrying, t],
  );

  const [menu, setMenu] = useState<{ id: string; x: number; y: number; point: Vec3; sight: Vec3 } | null>(null);
  const onMenu = useCallback((e: TapEvent, stage: Stage) => {
    const hit = stage.hit(e.clientX, e.clientY, reachOf(e));
    if (!hit) return;
    const s = useEditor.getState();
    s.setTool('select');
    // one part of a roof, not all of it: the menu offers the rest
    if (!s.selection.includes(hit.id)) s.select([hit.id]);
    setMenu({ id: hit.id, x: e.clientX, y: e.clientY, point: hit.point, sight: stage.ray(e.clientX, e.clientY).dir });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      const s = useEditor.getState();
      const key = e.key.toLowerCase();
      if (e.metaKey || e.ctrlKey) {
        if (key === 'a')
          s.select(
            useProject
              .getState()
              .model.items.filter((i) => !s.hidden.includes(itemLayer(i)))
              .map((i) => i.id),
          );
        else if (key === 'c' && s.selection.length && !window.getSelection()?.toString()) s.setTool('copy');
        else return;
        e.preventDefault();
      } else if (e.key === 'Escape') {
        if (s.picked.length || s.lock) s.patch({ picked: [], lock: null, hover: null });
        else if (s.tool !== 'select') s.setTool('select');
        else s.select([]);
      } else if (e.key === 'Delete' || e.key === 'Backspace') deleteSelection();
      else if (e.key === 'Enter' && s.tool === 'surface') closeSurface(t('draw.failed'));
      else if (key === 'x' || key === 'y' || key === 'z') s.patch({ lock: s.lock === key ? null : key });
      else {
        const next = (Object.keys(TOOL_KEYS) as FrameTool[]).find((k) => TOOL_KEYS[k].toLowerCase() === key);
        if (next) s.setTool(next);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [t]);

  const grips = useGrips();
  const last = picked.at(-1);
  const target = hover?.point;
  const guides = useMemo<GuideLine[]>(() => {
    const out: GuideLine[] = picked.slice(1).map((p, i) => ({ from: picked[i]!, to: p, color: '--draw-select' }));
    if (last && target) out.push({ from: last, to: target, color: hover.axis ? AXIS_COLOURS[hover.axis] : '--draw-select' });
    else if (last && lock) {
      // on a phone there is no hover: show which way the locked axis runs
      const reach = v3.scale({ x: Number(lock === 'x'), y: Number(lock === 'y'), z: Number(lock === 'z') }, 3000);
      out.push({ from: last, to: v3.add(last, reach), color: AXIS_COLOURS[lock] });
    }
    return out;
  }, [picked, last, target, hover?.axis, lock]);

  const carry = useMemo(
    () =>
      isCarrying(tool) && last && target
        ? { ids: [...(tool === 'copy' ? withClamps : withAll)(model, new Set(selection))], by: v3.sub(target, last), copy: tool === 'copy' }
        : null,
    [tool, last, target, selection, model],
  );

  // what the tool waits for now
  const step =
    isCarrying(tool) || tool === 'select'
      ? picked.length
        ? 2
        : selection.length
          ? 1
          : 0
      : Math.min(picked.length, tool === 'surface' ? 3 : 1);
  const hint = message ?? t(tool === 'select' && step === 1 && touch ? 'hint.select.hold' : (`hint.${tool}.${step}` as 'hint.select.0'));
  const measured = last && target ? ` · ${u.len(v3.dist(last, target))}` : '';
  const snapName = hover ? ` · ${t(`snap.${hover.kind}`)}` : '';

  return (
    <div className="touch-targets h-full">
      <Workbench
        className="h-[72vh] min-h-[420px]"
        tools={
          <>
            <Toolbar />
            <p className="min-h-4 text-xs text-muted-foreground" aria-live="polite">
              {hint}
              <span className="font-mono">
                {measured}
                {snapName}
              </span>
            </p>
          </>
        }
        stage={
          <div className="relative flex h-full flex-col">
            {/* over the drawing where there is room, so that it does not jump when a tool is chosen */}
            <ToolOptions onCloseSurface={() => closeSurface(t('draw.failed'))} />
            <div className="min-h-0 flex-1">
              <StageView
                label={t('stage.model')}
                shapes={shapes}
                grid={grid}
                guides={grips.guides.length ? grips.guides : guides}
                over={(stage) => <GripLayer stage={stage} grips={grips} />}
                marker={target ?? last ?? null}
                onTap={onTap}
                onHover={onHover}
                onMenu={onMenu}
                onGrab={carrying.onGrab}
                onDrag={carrying.onDrag}
                onDrop={carrying.onDrop}
                carry={carry}
                fitKey={seen}
              />
            </div>
          </div>
        }
        panel={
          <>
            <Steady by={selection} isEmpty={!selection.length}>
              <Inspector />
            </Steady>
            <SummaryCard />
            <PresetsCard />
            <HistoryCard />
            <NotStructural />
          </>
        }
      />
      {changing && <MadeDialog id={changing} onClose={() => patch({ changing: null })} />}
      {cheapening && <CheaperDialog ids={cheapening} onClose={() => patch({ cheapening: null })} />}
      {menu && <ItemMenu {...menu} onCarry={(how) => carrying.hang(how, menu.point, menu.sight)} onClose={() => setMenu(null)} />}
    </div>
  );
}

const roundPoint = (p: Vec3 | undefined): Vec3 | null => (p ? { x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z) } : null);

/** A point picked with a drawing tool: starts the action, or finishes it. */
function placePoint(p: Vec3, failed: string): void {
  const s = useEditor.getState();
  const [from] = s.picked;
  if (s.tool === 'surface') {
    if (s.picked.length >= 3 && v3.dist(p, from!) < 1) {
      closeSurface(failed);
      return;
    }
    s.patch({ picked: [...s.picked, p], message: null });
    return;
  }
  if (!from) {
    s.patch({ picked: [p], message: null });
    return;
  }
  const by = v3.sub(p, from);
  if (v3.length(by) < 1) return;
  if (s.tool === 'stick') {
    addStick(from, p, s.stick);
  } else if (s.tool === 'move') moveSelection(by);
  else copySelection(by, s.copies);
  s.patch({ picked: [], hover: null });
}

function closeSurface(failed: string): void {
  const s = useEditor.getState();
  if (s.picked.length < 3) return;
  const id = addSurface(s.picked, s.surface);
  s.patch({ picked: [], hover: null, message: id ? null : failed });
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { anchors, pick, planLinkOf, v3, type Snap, type Vec3 } from '@buildkit/framing';
import { Workbench } from '@/components/workbench';
import { useCoarsePointer } from '@/lib/pointer';
import { AXIS_COLOURS, type GuideLine, type Stage, type TapEvent } from '@/stage/Stage';
import { StageView } from '@/stage/StageView';
import { addStick, addSurface, COPY, copySelection, deleteSelection, moveSelection } from '../model/actions';
import { useUnits } from '../model/derived';
import { useEditor, type FrameTool } from '../model/editor';
import { findIn, useFraming } from '../model/store';
import { NotStructural } from '../ui';
import { PresetsCard } from './PresetsCard';
import { Inspector } from './Inspector';
import { SizesCard } from './SizesCard';
import { itemLayer, shapesOf } from './scene';
import { SummaryCard } from './SummaryCard';
import { Toolbar } from './Toolbar';
import { ItemMenu } from './ItemMenu';
import { isCarrying, TOOL_KEYS } from './tools';
import { ToolOptions } from './ToolOptions';
import { reachOf, take, useCarry } from './useCarry';

const GRID = { min: { x: -4000, y: -4000 }, max: { x: 12_000, y: 10_000 }, step: 1000 };
const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement;

/** The model in 3D: draw, generate, select and change; the order list follows by itself. */
export default function DesignMode() {
  const { t } = useTranslation('framing');
  const model = useFraming((s) => s.model);
  const { tool, selection, picked, hover, lock, level, hidden, message } = useEditor();
  const { undo, redo } = useStore(useFraming.temporal);
  const { preset, customMaterials } = model;
  const find = useMemo(() => findIn({ preset, customMaterials }), [preset, customMaterials]);
  const u = useUnits();
  const touch = useCoarsePointer();

  // its 2D drawing may have been changed since
  const isLinked = !!planLinkOf(model);
  useEffect(() => {
    if (isLinked) void import('@/tools/bridge/sync').then((s) => s.refresh3d());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the editor opens
  }, []);

  // an undo can take selected items away
  useEffect(() => {
    const known = new Set(model.items.map((i) => i.id));
    if (selection.some((id) => !known.has(id))) useEditor.getState().select(selection.filter((id) => known.has(id)));
  }, [model.items, selection]);

  const shapes = useMemo(() => shapesOf(model, selection, hidden), [model, selection, hidden]);
  const snaps = useMemo(
    () =>
      anchors(
        model.items.filter((i) => !hidden.includes(itemLayer(i))),
        find,
      ),
    [model.items, hidden, find],
  );
  // something large was added or removed: show all of it (a copy was just put where it is seen)
  const fitKey = [...model.groups, ...model.items.filter((i) => i.kind === 'box')]
    .map((g) => g.id)
    .filter((id) => !id.startsWith(COPY))
    .join();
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
        surface: roundPoint(stage.hit(e.clientX, e.clientY)?.point),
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
        if (!isPoint) return id ? take(id, add) : add ? undefined : s.select([]);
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
      if (isTyping(e.target)) return;
      const s = useEditor.getState();
      const key = e.key.toLowerCase();
      if (e.metaKey || e.ctrlKey) {
        if (key === 'z') (e.shiftKey ? redo : undo)();
        else if (key === 'y') redo();
        else if (key === 'a')
          s.select(
            useFraming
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
  }, [undo, redo, t]);

  const last = picked.at(-1);
  const target = hover?.point;
  const guides = useMemo<GuideLine[]>(() => {
    const out: GuideLine[] = picked.slice(1).map((p, i) => ({ from: picked[i]!, to: p, color: '--draw-select' }));
    if (last && target) out.push({ from: last, to: target, color: hover?.axis ? AXIS_COLOURS[hover.axis] : '--draw-select' });
    else if (last && lock) {
      // on a phone there is no hover: show which way the locked axis runs
      const reach = v3.scale({ x: +(lock === 'x'), y: +(lock === 'y'), z: +(lock === 'z') }, 3000);
      out.push({ from: last, to: v3.add(last, reach), color: AXIS_COLOURS[lock] });
    }
    return out;
  }, [picked, last, target, hover?.axis, lock]);

  const carry = useMemo(
    () => (isCarrying(tool) && last && target ? { ids: selection, by: v3.sub(target, last), copy: tool === 'copy' } : null),
    [tool, last, target, selection],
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
                guides={guides}
                marker={target ?? last ?? null}
                onTap={onTap}
                onHover={onHover}
                onMenu={onMenu}
                onGrab={carrying.onGrab}
                onDrag={carrying.onDrag}
                onDrop={carrying.onDrop}
                carry={carry}
                fitKey={fitKey}
              />
            </div>
          </div>
        }
        panel={
          <>
            <Inspector />
            <SummaryCard />
            <PresetsCard />
            <SizesCard />
            <NotStructural />
          </>
        }
      />
      {menu && <ItemMenu {...menu} onCarry={(tool) => carrying.hang(tool, menu.point, menu.sight)} onClose={() => setMenu(null)} />}
    </div>
  );
}

const roundPoint = (p: Vec3 | undefined): Vec3 | null => (p ? { x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z) } : null);

/** A point picked with a drawing tool: starts the action, or finishes it. */
function placePoint(p: Vec3, failed: string): void {
  const s = useEditor.getState();
  const [from] = s.picked;
  if (s.tool === 'surface') {
    if (s.picked.length >= 3 && v3.dist(p, from!) < 1) return closeSurface(failed);
    return s.patch({ picked: [...s.picked, p], message: null });
  }
  if (!from) return s.patch({ picked: [p], message: null });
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

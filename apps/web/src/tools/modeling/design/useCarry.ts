import { useMemo, useRef } from 'react';
import { dragFrom, madeTogether, type Vec3 } from '@buildkit/framing';
import type { Stage, TapEvent } from '@/stage/Stage';
import { useEditor } from '../model/editor';
import { useProject } from '@/project/store';
import { isCarrying } from './tools';

/** How close a tap or a press has to be to a thing, pixels. */
export const reachOf = (e: TapEvent): number => (e.touch ? 14 : 5);

/** Selects a thing with all that was made together with it, or with `add` puts it in or out of the selection. */
export function take(id: string, add: boolean): void {
  const s = useEditor.getState();
  const whole = madeTogether(useProject.getState().model.items, id);
  if (!add) s.select(whole, [id]);
  else if (s.selection.includes(id)) s.select(s.selection.filter((x) => !whole.includes(x)));
  else s.select([...new Set([...s.selection, ...whole])]);
}

interface Held {
  readonly from: Vec3;
  readonly to: ReturnType<typeof dragFrom>;
  /** What to take on the first move; null for something that already hangs on the pointer. */
  pick: { readonly id: string; readonly add: boolean } | null;
  readonly hangs: boolean;
}

/**
 * Moving and copying by hand: a thing is dragged, or hangs on the pointer until the next tap (as
 * chosen in its menu). `place` finishes the move at a point.
 */
export function useCarry(place: (to: Vec3) => void) {
  const held = useRef<Held | null>(null);
  const placing = useRef(place);
  placing.current = place;
  return useMemo(() => {
    const follow = (h: Held, e: TapEvent, stage: Stage) => {
      const s = useEditor.getState();
      const point = h.to(stage.ray(e.clientX, e.clientY), s.lock, s.grid);
      if (point) s.patch({ hover: { point, kind: s.lock ? 'axis' : 'grid', ...(s.lock && { axis: s.lock }) } });
    };
    const drop = () => {
      const { picked, hover } = useEditor.getState();
      if (picked.length && hover) placing.current(hover.point);
      cancel();
    };
    const cancel = () => {
      useEditor.getState().patch({ picked: [], hover: null });
      held.current = null;
    };
    /** What hangs on the pointer, unless it was called off (Esc) or placed by a typed distance. */
    const hanging = () => {
      if (held.current?.hangs && !useEditor.getState().picked.length) held.current = null;
      return held.current?.hangs ? held.current : null;
    };
    return {
      /** Hangs the selection on the pointer by a point of it. */
      hang(tool: 'move' | 'copy', from: Vec3, sight: Vec3) {
        useEditor.getState().setTool(tool);
        useEditor.getState().patch({ picked: [from] });
        held.current = { from, to: dragFrom(from, sight), pick: null, hangs: true };
      },
      /** Whether the pointer was carrying something. */
      hover(e: TapEvent, stage: Stage): boolean {
        const h = hanging();
        if (h) follow(h, e, stage);
        return !!h;
      },
      tap(e: TapEvent, stage: Stage): boolean {
        const h = hanging();
        if (!h) return false;
        follow(h, e, stage);
        drop();
        useEditor.getState().setTool('select');
        return true;
      },
      onGrab: (e: TapEvent, stage: Stage): boolean => {
        const s = useEditor.getState();
        if (hanging() || !isCarrying(s.tool) || s.picked.length) return false;
        const hit = stage.hit(e.clientX, e.clientY, reachOf(e));
        held.current = hit && {
          from: hit.point,
          to: dragFrom(hit.point, stage.ray(e.clientX, e.clientY).dir),
          pick: { id: hit.id, add: e.additive || s.multi },
          hangs: false,
        };
        return !!hit;
      },
      onDrag: (e: TapEvent, stage: Stage): void => {
        const h = held.current;
        if (!h) return;
        if (h.pick) {
          if (!useEditor.getState().selection.includes(h.pick.id)) take(h.pick.id, h.pick.add);
          h.pick = null;
          useEditor.getState().patch({ picked: [h.from] });
        }
        if (useEditor.getState().picked.length) follow(h, e, stage);
      },
      onDrop: (e: TapEvent | null) => (e ? drop() : cancel()),
    };
  }, []);
}

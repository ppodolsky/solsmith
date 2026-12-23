import { useMemo } from 'react';
import type { CadOps } from '@/cad';
import { isPile } from './deps';
import { useProject } from '@/project/store';
import { drawing } from './actions';

/**
 * This tool's answer to what a CAD view asks for: new points from the pile tool carry a pile. Points
 * created from a selection action (midpoint, distance + angle …) continue what they were made from:
 * between piles they get a pile, set out from its neighbours in field work; elsewhere they are bare.
 */
export function useDrawingOps(): CadOps {
  return useMemo(() => {
    const { movePoint, setPointPosition, place, addLine, addRectangle, addCircle, addText, updateElement } = drawing;
    const { addConstraints, updateConstraint, remove } = drawing;
    return {
      movePoint,
      setPointPosition,
      place: (tool, at, infer) => place(tool === 'pile' ? 'pile' : 'point', at, infer),
      addLine,
      addRectangle,
      addCircle,
      addText,
      updateElement,
      addConstraints,
      updateConstraint,
      remove,
      create: (action, ctx) => {
        const { at, constraints } = action.create!(ctx);
        const from = new Set([...ctx.points.map((p) => p.id), ...ctx.lines.flatMap((l) => [l.a, l.b])]);
        const amongPiles = useProject.getState().design.doc.elements.some((e) => isPile(e) && from.has(e.point));
        return place(amongPiles ? 'pile' : 'point', at, constraints, 'derive');
      },
    } satisfies CadOps;
  }, []);
}

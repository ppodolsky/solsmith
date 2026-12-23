import { useMemo } from 'react';
import type { CadOps } from '@/cad';
import { isPile } from './deps';
import { useProject } from './store';

/**
 * This tool's answer to what a CAD view asks for: new points from the pile tool carry a pile. Points
 * created from a selection action (midpoint, distance + angle …) continue what they were made from:
 * between piles they get a pile, set out from its neighbours in field work; elsewhere they are bare.
 */
export function useDrawingOps(): CadOps {
  return useMemo(() => {
    const s = () => useProject.getState();
    return {
      movePoint: (id, to) => s().movePoint(id, to),
      setPointPosition: (id, to) => s().setPointPosition(id, to),
      place: (tool, at, infer) => s().place(tool === 'pile' ? 'pile' : 'point', at, infer),
      addLine: (a, b, construction) => s().addLine(a, b, construction),
      addRectangle: (from, to) => s().addRectangle(from, to),
      addCircle: (centre, r) => s().addCircle(centre, r),
      addText: (at, text, height) => s().addText(at, text, height),
      updateElement: (id, patch) => s().updateElement(id, patch),
      addConstraints: (drafts) => s().addConstraints(drafts),
      updateConstraint: (id, patch) => s().updateConstraint(id, patch),
      remove: (r) => s().remove(r),
      create: (action, ctx) => {
        const { at, constraints } = action.create!(ctx);
        const from = new Set([...ctx.points.map((p) => p.id), ...ctx.lines.flatMap((l) => [l.a, l.b])]);
        const amongPiles = s().design.doc.elements.some((e) => isPile(e) && from.has(e.point));
        return s().place(amongPiles ? 'pile' : 'point', at, constraints, 'derive');
      },
    } satisfies CadOps;
  }, []);
}

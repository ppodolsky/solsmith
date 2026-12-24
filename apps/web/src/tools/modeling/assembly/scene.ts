import { placement, placementSolid, type Fixed, type FramingModel, type Step } from '@buildkit/framing';
import { findIn } from '@/project/store';
import type { Shape } from '@/stage/Stage';
import { seenThrough } from '../air/through';
import { shapesOf } from '../design/scene';

const [BEFORE, THROUGH, ASIDE] = [0.14, 0.35, 0.1];

/** Screws, nails, bolts and straps of some joints as one shape. */
function fixingsShape(joints: readonly Fixed[], model: FramingModel): Shape {
  const find = findIn(model);
  return {
    id: 'fixings',
    source: joints,
    geometry: () => {
      const { positions, triangles } = placementSolid(joints.map((f) => placement(f, find)));
      return { positions: positions.flatMap((p) => [p.x, p.y, p.z]), triangles };
    },
    color: '--mat-fixing',
  };
}

/** The model at a step: what is there already pale, what goes in now in full; with `shown`, these joints seen through the wood. */
export function stepShapes(model: FramingModel, steps: readonly Step[], at: number, shown: readonly Fixed[] | null): Shape[] {
  const step = steps[at]!;
  const now = new Set([...step.ids, ...(step.on ?? [])]);
  const later = new Set(steps.slice(at + 1).flatMap((s) => s.ids));
  // what is inside a house that is closed by then
  if (step.kind === 'ducts' || step.kind === 'vents') return seenThrough(model, []).filter((s) => !later.has(s.id));
  const joined = shown && new Set(shown.flatMap(({ joint: { first, second } }) => [first.id, ...(second ? [second.id] : [])]));
  // a step before anything is there shows what it is for
  const isBefore = steps.slice(0, at + 1).every((s) => !s.ids.length);
  const shapes = shapesOf(model, [], []).flatMap((s): Shape[] => {
    if (s.backdrop) return [s];
    if (joined) return later.has(s.id) ? [] : [{ ...s, opacity: joined.has(s.id) ? THROUGH : ASIDE }];
    if (now.has(s.id)) return [s];
    return later.has(s.id) && !isBefore ? [] : [{ ...s, opacity: BEFORE }];
  });
  const joints = shown ?? step.joints;
  return joints.length ? [...shapes, fixingsShape(joints, model)] : shapes;
}

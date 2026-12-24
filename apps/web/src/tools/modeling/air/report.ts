import { airReportOf, type AirReport, type Flows, type FramingModel } from '@buildkit/framing';
import { findIn, useProject } from '@/project/store';
import { perModel } from '../model/derived';

const reportsOf = perModel((m: FramingModel) => {
  const known = new Map<string | undefined, AirReport | null>();
  return (on: string | undefined) => {
    const old = known.get(on);
    const value = old === undefined ? airReportOf(m, findIn(m), on) : old;
    known.set(on, value);
    return value;
  };
});
/** Where air goes in a house or a container, the first one when none is named; worked out once per change of the model. */
export const useAir = (on?: string): AirReport | null => reportsOf(useProject((s) => s.model))(on);

/** Eight ways wind comes from, clockwise from the far side of the drawing. */
const FROM = ['back', 'backRight', 'right', 'frontRight', 'front', 'frontLeft', 'left', 'backLeft'] as const;
export const windFrom = (degrees: number) => FROM[Math.round((((degrees % 360) + 360) % 360) / 45) % 8]!;

/** Which side of the drawing something looks to. */
export function sideOf({ x, y, z }: { readonly x: number; readonly y: number; readonly z: number }) {
  if (Math.abs(z) > 0.7) return 'up';
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'right' : 'left';
  return y > 0 ? 'back' : 'front';
}

/** Whether open windows are all in one wall, so that air cannot go right through. */
export function isOneSided({ passages }: Flows): boolean {
  const sides = passages.flatMap((p) => (p.by === 'window' ? [sideOf(p.way)] : []));
  return sides.length > 0 && sides.every((s) => s === sides[0]);
}

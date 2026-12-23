import { roundStep } from '@buildkit/cad';
import type { Vec2 } from '@buildkit/geometry';

/** Radius from the centre to the cursor: exact when it is on something, else a round number for the zoom. */
export function snappedRadius(centre: Vec2, at: Vec2, scale: number, exact: boolean): number {
  const r = Math.hypot(at.x - centre.x, at.y - centre.y);
  if (exact) return r;
  const step = roundStep(scale, 6);
  return Math.round(r / step) * step;
}

/** Letter height for a new text, mm: about 14 px at the current zoom, a round number. */
export function textHeightFor(scale: number): number {
  const mm = 14 / scale;
  const unit = 10 ** Math.floor(Math.log10(mm));
  return ([1, 2, 5, 10].find((k) => k * unit >= mm * 0.8) ?? 10) * unit;
}

/** How a line or circle is drawn: helpers dashed, everything else solid. */
export const strokeOf = (o: { construction?: boolean }, on = false) => ({
  stroke: on ? 'var(--draw-select)' : o.construction ? 'var(--draw-param)' : 'var(--draw-ink)',
  strokeWidth: on ? 2.2 : o.construction ? 1 : 1.6,
  strokeDasharray: o.construction ? '8 5' : undefined,
  opacity: o.construction && !on ? 0.75 : 1,
});

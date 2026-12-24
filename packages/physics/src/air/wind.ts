import { FLOW, WIND } from '../matter/air';
import { densityOf } from './links';

/** What wind does to a house: m/s, °, Pa. */

export const LANDS = ['open', 'rough', 'town'] as const;
/** What is around: a field, trees and houses, or a town. */
export type LandKind = (typeof LANDS)[number];

/** Wind at a height over some land, by what a weather station measures 10 m over a field. */
export function windAt(measured: number, height: number, land: LandKind): number {
  const { power, layer, height: mast } = WIND.met.value;
  const own = WIND.land.value[land];
  return measured * (layer / mast) ** power * (Math.max(1, height) / own.layer) ** own.power;
}

/**
 * Pressure on a wall over ½ρv², averaged over all of it. `angle`: ° between where the wind comes from
 * and where the wall looks; `sides`: how wide the wall is over the one beside it.
 */
export function wallPressure(angle: number, sides: number): number {
  const c = WIND.wall.value;
  const a = (Math.min(Math.abs(angle % 360), 360 - Math.abs(angle % 360)) * Math.PI) / 180;
  const g = Math.log(sides);
  const [s, k] = [Math.sin(a / 2), Math.cos(a / 2)];
  const sum = c.base + c.half * s + c.square * Math.sin(a) ** 2 + c.side * Math.sin(2 * a * g) ** 3 + c.cos * k + c.ratio * (g * s) ** 2 + c.cos2 * k * k; // prettier-ignore
  return c.face * Math.log(sum);
}
/** The same at the end of a duct over a roof: always a pull. */
export function roofPressure(pitch: number, land: LandKind): number {
  const r = WIND.roof.value;
  return (pitch < 10 ? r.flat : pitch <= 30 ? r.pitched : r.steep)[LANDS.indexOf(land)]!;
}
/** Pa of wind that is stopped. */
export const windPush = (speed: number, t: number): number => (densityOf(t) * speed * speed) / 2;

/** m³/h of fresh air through a window of `area` m² when no other is open: wind swirls in it, and warm air leaves at its top. */
export function airedOneSide(area: number, height: number, wind: number, apart: number): number {
  const { still, wind: gust, warm } = FLOW.airing.value;
  return (3600 / 2) * area * Math.sqrt(still + gust * wind * wind + warm * height * Math.abs(apart));
}
/** Share of a window hinged at its bottom that is open at an angle, °. */
export function tiltShare(angle: number): number {
  const rows = FLOW.tilted.value;
  const i = Math.max(
    1,
    rows.findIndex(([a]) => a >= angle),
  );
  const [[a, x], [b, y]] = [rows[i - 1]!, rows[i]!];
  return x + ((y - x) * (angle - a)) / (b - a);
}

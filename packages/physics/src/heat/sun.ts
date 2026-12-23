import { RAD } from '../units';
import { SUN } from '../matter/heat';

/** The sun over a place. Angles are degrees; azimuth goes from north through east; hours are solar: at 12 it is highest. */
export interface SunAt {
  readonly altitude: number;
  readonly azimuth: number;
}

/** Of a day of the year, 1 for the first of January. */
export const declination = (day: number): number => SUN.tilt.value * Math.sin((2 * Math.PI * (284 + day)) / 365);

export function sunAt(lat: number, day: number, hour: number): SunAt {
  const [f, d, w] = [lat * RAD, declination(day) * RAD, (hour - 12) * 15 * RAD];
  const up = Math.sin(f) * Math.sin(d) + Math.cos(f) * Math.cos(d) * Math.cos(w);
  const north = Math.cos(f) * Math.sin(d) - Math.sin(f) * Math.cos(d) * Math.cos(w);
  const east = -Math.cos(d) * Math.sin(w);
  return { altitude: Math.asin(Math.min(1, Math.max(-1, up))) / RAD, azimuth: (Math.atan2(east, north) / RAD + 360) % 360 };
}

/** Hours of sunrise and sunset; null where it does not set or does not rise that day. */
export function daylight(lat: number, day: number): readonly [number, number] | null {
  const x = -Math.tan(lat * RAD) * Math.tan(declination(day) * RAD);
  if (Math.abs(x) >= 1) return null;
  const half = Math.acos(x) / RAD / 15;
  return [12 - half, 12 + half];
}

/** The day that stands for a month, 0 for January. */
export const middleDay = (month: number): number => SUN.days.value[month]!;

/** Cosine between the sun and the normal of a surface. `tilt`: 0 for one that faces the sky, 90 for a wall. */
const facing = (s: SunAt, tilt: number, azimuth: number): number =>
  Math.sin(s.altitude * RAD) * Math.cos(tilt * RAD) +
  Math.cos(s.altitude * RAD) * Math.sin(tilt * RAD) * Math.cos((s.azimuth - azimuth) * RAD);

/**
 * Sun on a tilted surface over a month, in the unit of `flat`, which is what level ground gets. What
 * of it comes straight from the sun is told by how clear the sky must have been (Erbs); the rest comes
 * evenly from the sky and, a fifth of it, from the ground (Liu and Jordan). `open`: how much of the
 * direct light nothing stands in the way of.
 */
export function sunOn(lat: number, month: number, flat: number, days: number, tilt: number, azimuth: number, open = 1): number {
  const day = middleDay(month);
  const STEP = 0.1; // h
  let [above, level, beam] = [0, 0, 0];
  for (let h = STEP / 2; h < 24; h += STEP) {
    const s = sunAt(lat, day, h);
    if (s.altitude <= 0) continue;
    const up = Math.sin(s.altitude * RAD);
    above += up;
    level += up;
    beam += Math.max(0, facing(s, tilt, azimuth));
  }
  if (!level || flat <= 0) return 0;
  const full = (SUN.constant.value * (1 + 0.033 * Math.cos((2 * Math.PI * day) / 365)) * above * STEP * days) / 1000; // kWh/m²
  const clear = Math.min(0.8, Math.max(0.1, flat / full));
  const isShort = (daylight(lat, day)?.[1] ?? 18) - 12 <= SUN.diffuse.value.short / 15;
  const [a, b, c, d] = isShort ? SUN.diffuse.value.winter : SUN.diffuse.value.rest;
  const diffuse = flat * Math.min(1, a + b * clear + c * clear ** 2 + d * clear ** 3);
  // a sun that barely rises would seem to pour down on a wall
  const ratio = Math.min(SUN.steepest.value, beam / level);
  const cos = Math.cos(tilt * RAD);
  return (flat - diffuse) * ratio * open + (diffuse * (1 + cos)) / 2 + (flat * SUN.albedo.value * (1 - cos)) / 2;
}

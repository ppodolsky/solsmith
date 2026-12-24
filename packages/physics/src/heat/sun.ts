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
 * of it comes straight from the sun is told by how clear the sky must have been (Erbs), and at what hours
 * by how much air is in its way (Collares-Pereira and Rabl); the rest comes evenly from the sky and, a
 * fifth of it, from the ground (Liu and Jordan). `open`: how much of the direct light nothing stands in the way of.
 */
export function sunOn(lat: number, month: number, flat: number, days: number, tilt: number, azimuth: number, open = 1): number {
  const day = middleDay(month);
  const sets = sunset(lat, day);
  if (sets <= 0 || flat <= 0) return 0;
  const isShort = sets / RAD <= SUN.diffuse.value.short;
  const [a, b, c, d] = isShort ? SUN.diffuse.value.winter : SUN.diffuse.value.rest;
  const clear = Math.min(0.8, Math.max(0.1, flat / overAir(lat, day, days)));
  const share = Math.min(1, a + b * clear + c * clear ** 2 + d * clear ** 3);
  const { base, noon } = SUN.hours.value;
  const late = Math.sin(sets - Math.PI / 3);
  // light of every hour, all of it and what is diffuse, in proportion; what is left is direct
  let [all, direct, beam] = [0, 0, 0];
  for (let h = STEP / 2; h < 24; h += STEP) {
    const s = sunAt(lat, day, h);
    if (s.altitude <= 0) continue;
    const up = Math.sin(s.altitude * RAD);
    const whole = up * (base[0] + base[1] * late + (noon[0] + noon[1] * late) * Math.cos((h - 12) * 15 * RAD));
    all += whole;
    const straight = Math.max(0, whole - share * up);
    direct += straight;
    beam += straight * Math.min(SUN.steepest.value, Math.max(0, facing(s, tilt, azimuth)) / up);
  }
  const cos = Math.cos(tilt * RAD);
  const sky = flat * share;
  return (all && direct ? ((flat - sky) * beam) / direct : 0) * open + (sky * (1 + cos)) / 2 + (flat * SUN.albedo.value * (1 - cos)) / 2;
}

const STEP = 0.1; // h
/** Half of the day as an angle: 0 where the sun does not rise, π where it does not set. */
const sunset = (lat: number, day: number): number =>
  Math.acos(Math.min(1, Math.max(-1, -Math.tan(lat * RAD) * Math.tan(declination(day) * RAD))));
/** kWh/m² that level ground would have if there were no air. */
function overAir(lat: number, day: number, days: number): number {
  let above = 0;
  for (let h = STEP / 2; h < 24; h += STEP) above += Math.max(0, Math.sin(sunAt(lat, day, h).altitude * RAD));
  return (SUN.constant.value * (1 + 0.033 * Math.cos((2 * Math.PI * day) / 365)) * above * STEP * days) / 1000;
}

import { DEGREE_F } from '@buildkit/geometry/units';
import { FREEZING, SOIL, type KnownSoil } from '../matter';
import { RAD } from '../units';

/** Metres, kN and kPa. */

const UNDER_WATER = SOIL.underWater.value;

/** What the weight of the soil beside the blade of a screw pile adds under it in sand, for every kPa of that weight; by Terzaghi. */
export function bladeFactor(phi: number): number {
  const p = phi * RAD;
  const a = Math.exp((0.75 * Math.PI - p / 2) * Math.tan(p));
  return (SOIL.blade.value.nq * a ** 2) / (2 * Math.cos(Math.PI / 4 + p / 2) ** 2);
}

/** What the soil presses back with on a blade so deep before it gives way, kPa, and what that is made of; `weighs`: what is above it, kN/m³. */
export function underBlade(
  soil: KnownSoil,
  depth: number,
  weighs: number = UNDER_WATER,
): { readonly kPa: number; readonly factors: readonly number[] } {
  const s = SOIL.strength.value[soil];
  const factors = 'cu' in s ? [SOIL.blade.value.nc, s.cu] : [bladeFactor(s.phi), weighs, depth];
  return { kPa: factors.reduce((a, b) => a * b), factors };
}

/**
 * kN that push the head of a long pile over, `arm` m above the ground, when its shaft bends at `moment`
 * kN·m; Broms 1964. The soil presses back with 9 cu below 1.5 shafts in clay, with 3 Kp γ z in sand.
 */
export function sidePush(soil: KnownSoil, shaft: number, arm: number, moment: number): number {
  const s = SOIL.strength.value[soil];
  const bends = (H: number) => {
    if ('cu' in s) return H * (arm + 1.5 * shaft + (0.5 * H) / (9 * s.cu * shaft));
    const kp = Math.tan(Math.PI / 4 + (s.phi * RAD) / 2) ** 2;
    return H * (arm + (2 / 3) * Math.sqrt(H / (1.5 * kp * UNDER_WATER * shaft)));
  };
  let [low, high] = [0, 1000];
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (bends(mid) < moment) low = mid;
    else high = mid;
  }
  return low;
}

/**
 * kPa on the blade of a screw pile that bend it off the shaft: yield lines round the shaft and across
 * the ring outside it. `strength` in MPa, `thickness` in mm, the diameters in metres.
 */
export function bladeBends(strength: number, thickness: number, blade: number, shaft: number): number {
  const [R, r] = [blade / 2, shaft / 2];
  const plastic = (strength * thickness ** 2) / 4 / 1000; // kN·m per m
  return (plastic * R) / ((R ** 3 - r ** 3) / 3 - (r * (R ** 2 - r ** 2)) / 2);
}

/** How deep the ground freezes in a winter with an index of so many °C-days, m; null where it may never thaw. */
export function freezesTo(index: number): number | null {
  const cold = index / DEGREE_F; // the curve is in °F-days
  if (cold > FREEZING.never.value) return null;
  const { metres, at, power } = FREEZING.depth.value;
  return index > 0 ? metres * (cold / at) ** power : 0;
}

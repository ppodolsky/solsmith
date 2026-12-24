import { LBF } from '@buildkit/geometry/units';
import { EN1995, LBS, NDS2018 } from '../library';
import { n } from '../math';
import type { Allowed, CodeId, Ref } from '../types';

/** What pulls or presses on a connector: the wind lifts, people and snow press for longer. */
export type Pull = 'wind' | 'floor';

/**
 * What a maker declares for one connector with all its fasteners: a characteristic value, kN, as in
 * Europe, or an allowable load, lb, on firm wood (Douglas fir, southern pine) and on light one.
 */
export type Rating =
  | { readonly by: 'characteristic'; readonly kN: number; readonly short?: boolean; readonly ref: Ref }
  | { readonly by: 'allowable'; readonly firm: number; readonly light: number; readonly ref: Ref };

const FIRM: readonly string[] = ['dfl', 'sp'];
/** Combinations of the NDS for strength ask for no less than this of what presses, as its allowable loads count it. */
const LEAST_FACTOR = 1.2;
/** What is in the allowable load of wood that wind blows on. */
const SHORT_LOAD = 1.6;

/** Of an angle with screws 5 × 40 in place of the 5 × 60 it was tested with: the least of what they lose across and along. */
const shorter = (): number => {
  const { '40': a, '60': b } = LBS.screws.value;
  return Math.min(a.across / b.across, a.out / b.out);
};

/** kN one connector holds, to compare with forces that have the factors of the code in them. */
export function connectorHolds(grade: string, r: Rating, pull: Pull): Allowed {
  if (r.by === 'characteristic') {
    const gamma = EN1995.gamma.value;
    // hangers are under decks as well, where rain gets
    const kmod = pull === 'wind' ? EN1995.lasting.value.wind : EN1995.inRain.value.live;
    const less = r.short ? shorter() : 1;
    return { value: (r.kN * less * kmod) / gamma, how: `${r.kN}${r.short ? ` × ${n(less)}` : ''} × ${kmod} / ${gamma}`, ref: r.ref };
  }
  const lb = FIRM.includes(grade) ? r.firm : r.light;
  if (pull === 'floor') return { value: (lb * LEAST_FACTOR * LBF) / 1000, how: `${lb} × ${LEAST_FACTOR} lb`, ref: r.ref };
  const [kf, phi] = NDS2018.toStrength.value.joints;
  return { value: (((lb * kf * phi) / SHORT_LOAD) * LBF) / 1000, how: `${lb} × ${kf} × ${phi} / ${SHORT_LOAD} lb`, ref: r.ref };
}

/** The makers' tables a code goes with: characteristic values with the Eurocode and SP, allowable loads with the NDS. */
export const ratedFor = (code: CodeId): Rating['by'] => (code === 'us' || code === 'ca' ? 'allowable' : 'characteristic');

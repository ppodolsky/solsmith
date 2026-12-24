import { EN1995, NDS2018, O86, SP64 } from '../library';
import type { Damp, CodeId } from '../types';
import type { Section } from './types';

/**
 * Where a stick stands, for how damp it gets: `inside` a warm house; `sheltered` from rain but as damp
 * as the air outside, in Russia `humid` where that air is; reached by `rain`; touching the `ground`.
 */
export type Air = 'inside' | 'sheltered' | 'humid' | 'rain' | 'ground';
export type Stands = Exclude<Air, 'humid'>;

/** What the code makes of that in a town: SP 64 goes by how humid it is there, and then rain adds nothing. */
export function airIn(code: CodeId, place: string | undefined, stands: Stands): Air {
  const isOutside = stands === 'sheltered' || stands === 'rain';
  return code === 'ru' && isOutside && (SP64.humid.value as readonly string[]).includes(place ?? '') ? 'humid' : stands;
}

/** Whether a code takes wood for damp there. */
export const isDamp = (air: Air): boolean => air === 'rain' || air === 'ground';

export type Property = 'bending' | 'shear' | 'along' | 'across' | 'stiffness';
/** Of its strength or stiffness, what is left of a stick there. The Eurocode has this in its other factors. */
export function dampFactor(code: CodeId, air: Air, of: Property, s: Pick<Section, 'width' | 'height'>, psi = Infinity, grade = ''): number {
  const heavy = Math.min(s.width, s.height) >= 114;
  if (code === 'ru') {
    const { outside, humid, ground } = SP64.damp.value;
    return { inside: 1, sheltered: outside, rain: outside, humid, ground }[air];
  }
  if (!isDamp(air) || code === 'eu') return 1;
  if (code === 'ca') return O86.damp.value[heavy ? 'thick' : 'thin'][of];
  const { across, shear, stiffness, ...stress } = NDS2018.damp.value;
  if (of === 'across') return across;
  if (heavy) return of === 'along' && grade !== 'sp' ? NDS2018.dampTimber.value : 1;
  if (of === 'shear') return shear;
  if (of === 'stiffness') return stiffness;
  return psi > stress[of].over ? stress[of].by : 1;
}

/** kmod by how long a load lasts. */
export const lastingOf = (air: Air) => (isDamp(air) ? EN1995.inRain.value : EN1995.lasting.value);
export const creepOf = (air: Air): number => (isDamp(air) ? EN1995.creepInRain.value : EN1995.creep.value);

/** For the line of a calculation: the number taken, and the one of a dry place when that is another. */
export const saying = (air: Air, is: number, dry = 1): { readonly damp?: Damp } => (is === dry ? {} : { damp: { air, is, dry } });

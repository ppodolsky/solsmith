import { boundsOf, itemPoints, vec, type Item, type LengthUnits } from '@buildkit/framing';
import { find } from '../model/store';

/** Where the next thing goes: to the right of everything drawn, 2 m clear. */
export function freeSpot(items: readonly Item[]) {
  const b = boundsOf(items.flatMap((i) => [...itemPoints(i, find)]));
  return vec(b ? Math.ceil((b.max.x + 2000) / 100) * 100 : 0, 0, 0);
}

/** A starting value in round numbers: as given in millimetres, to the nearest half foot otherwise. */
export const roundFor = (units: LengthUnits) => (mm: number) => (units === 'mm' ? mm : Math.round(mm / 152.4) * 152.4);

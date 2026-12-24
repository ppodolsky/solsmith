import { ScriptError, type Json } from '@buildkit/script';
import { DUCT_ROOMS, DUCT_ROUTES, type DuctOutlet, type DuctSpec, type WallVent } from '../generate/ducts';
import type { PlacedAs } from '../generate/place';
import { SIDES } from '../generate/region';
import { AIR_WAYS } from '../model/model';
import { numberOf, oneOf, optionsOf } from './read';

/** Where air comes in and leaves, as scripts and files say it: both are read as untrusted. */

const MOST = 60; // outlets or vents of a house
const listIn = (v: unknown, what: string): readonly Json[] => {
  if (!Array.isArray(v)) throw new ScriptError(`${what} go in a list`);
  if (v.length > MOST) throw new ScriptError(`${what}: ${MOST} at most`);
  return v as readonly Json[];
};
/** mm or m³/h of a thing that is there. */
function sizeOf(v: Json | undefined, what: string, most: number): number {
  const n = numberOf(v, what);
  if (!(n > 0 && n <= most)) throw new ScriptError(`${what} is more than 0 and ${most} at most`);
  return n;
}

const outletIn = (v: Json): DuctOutlet => {
  const o = optionsOf(v, ['room', 'way', 'x', 'y', 'flow', 'd']);
  const room = oneOf(o.room, DUCT_ROOMS, 'room');
  return {
    room,
    way: o.way === undefined ? (room === 'bedroom' || room === 'living' ? 'in' : 'out') : oneOf(o.way, ['in', 'out'], 'way'),
    x: numberOf(o.x, 'x'),
    y: numberOf(o.y, 'y'),
    flow: sizeOf(o.flow, 'flow', 2000),
    ...(o.d != null && { d: sizeOf(o.d, 'd', 500) }),
  };
};
const ventIn = (v: Json): WallVent => {
  const o = optionsOf(v, ['side', 'along', 'up', 'd', 'd2']);
  return {
    side: oneOf(o.side, SIDES, 'side'),
    along: numberOf(o.along, 'along'),
    up: numberOf(o.up, 'up'),
    d: sizeOf(o.d ?? 125, 'd', 1000),
    ...(o.d2 != null && { d2: sizeOf(o.d2, 'd2', 1000) }),
  };
};

export function ductChoiceIn(k: string, v: Json | undefined): unknown {
  if (k === 'kind') return oneOf(v, AIR_WAYS, 'kind');
  if (k === 'route') return oneOf(v, DUCT_ROUTES, 'route');
  if (k === 'end') return oneOf(v, ['left', 'right'], 'end');
  if (k === 'outlets') return listIn(v, 'outlets').map(outletIn);
  return listIn(v, 'vents').map(ventIn);
}

/** The choice as it was kept, which may have come from anywhere. */
export function ductSpecOf(choice: Readonly<Record<string, unknown>>): DuctSpec {
  const read = (k: string) => ductChoiceIn(k, choice[k] as Json | undefined);
  const keys = ['kind', 'route', 'end', 'outlets', 'vents'] as const;
  const spec = Object.fromEntries(keys.map((k) => [k, read(k)])) as unknown as DuctSpec;
  return { ...spec, ...(choice.place !== undefined && { place: choice.place as PlacedAs }) };
}

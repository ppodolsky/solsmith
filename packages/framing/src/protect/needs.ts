import { AWPA, EN335, IRC_WOOD, NBC_WOOD, SP28, SP64, WPA, type CodeId, type Ref } from '@buildkit/norms';
import { COATINGS, type CoatingId, type UseClass } from '@buildkit/physics';
import type { Localized } from '../materials/materials';
import type { Role } from '../model/model';
import type { Place } from './place';
import { isWetter, type ProtectPlan, type TreatmentId } from './plan';

/** What wood gets under everything else. */
export type BaseId = 'none' | 'antiseptic' | 'fire' | 'pressure' | 'durable' | 'modified';
export interface Need {
  readonly base: BaseId;
  /** What is seen outside and inside; null for bare wood. */
  readonly out: CoatingId | null;
  readonly in: CoatingId | null;
}
/** A piece to choose for. */
export interface Piece {
  readonly role: Role;
  readonly place: Place;
  /** Boards that cover something, and whether they lie level: a floor. */
  readonly boards: boolean;
  readonly level: boolean;
  /** Part of a terrace: what is walked on, which films peel off from, or the frame that nobody sees. */
  readonly deck?: 'top' | 'frame';
  /** Bought as wood that lasts in the rain. */
  readonly lasts?: 'durable' | 'pressure';
}

/** Sticks that carry nothing but what covers a wall or a roof. */
const TRIM: readonly Role[] = ['fascia', 'furring', 'batten', 'counterBatten', 'cladding'];
const ROOF: readonly Role[] = ['rafter', 'ridge', 'tie', 'batten', 'counterBatten', 'sheathing'];
/** What holds itself up in the rain; the rest hides behind trims or is painted again now and then. */
const FRAME: readonly Role[] = ['post', 'beam', 'joist', 'stick', 'sill'];
/** Outside, off the ground or not. */
const isOpen = (use: UseClass): boolean => isWetter(use, '2');

/** What a piece gets when nobody has said anything about it. */
export function usualNeed(code: CodeId, p: Piece, plan: ProtectPlan): Need {
  const base = p.lasts ?? usualBase(code, p, plan);
  const out = p.deck === 'frame' ? null : p.deck && plan.outside !== 'grey' ? 'oil' : OUT[plan.outside];
  return {
    base: plan.fire && ROOF.includes(p.role) && !isOpen(p.place.use) && base !== 'pressure' ? 'fire' : base,
    out: p.place.wet ? out : null,
    in: p.place.areas.in > 0 && (p.boards || p.role === 'course') ? (p.level ? FLOOR : IN)[plan.inside] : null,
  };
}
const OUT = { visible: 'stain', colour: 'paint', grey: null } as const satisfies Record<ProtectPlan['outside'], CoatingId | null>;
const IN = { bare: null, clear: 'varnish', white: 'white' } as const satisfies Record<ProtectPlan['inside'], CoatingId | null>;
const FLOOR = { bare: null, clear: 'floorLacquer', white: 'floorOil' } as const satisfies Record<ProtectPlan['inside'], CoatingId | null>;

function usualBase(code: CodeId, p: Piece, plan: ProtectPlan): BaseId {
  const { use, why } = p.place;
  if (use === '1') return 'none';
  const isTrim = p.boards || TRIM.includes(p.role) || p.role === 'course';
  if (use === '4' && !isTrim) return 'pressure';
  // Russian rules ask for a preservative on the surface wherever wood gets damp
  if (code === 'ru') return 'antiseptic';
  const isAmerican = code === 'us' || code === 'ca';
  const light: BaseId = isAmerican ? 'none' : 'antiseptic';
  // what can be seen and renewed lives by its paint; left bare it needs more
  if (isOpen(use)) return plan.outside !== 'grey' && (isTrim || (use === '3.1' && !FRAME.includes(p.role))) ? light : 'pressure';
  if (p.role !== 'course' && ((why === 'concrete' && !isTrim) || asks(code, p))) return 'pressure';
  return light;
}

/** The clause that wants this piece protected; null when it is only good practice. */
export function asks(code: CodeId, { role, place: { use, why, above }, boards }: Piece): Ref | null {
  const isBearing = !boards && !TRIM.includes(role);
  // a batten beside it only ends there
  const lies = why === 'concrete' && isBearing;
  switch (code) {
    case 'ru':
      if (lies || why === 'masonry') return { doc: 'sp64', clause: SP64.pad.clause };
      return use === '1' || !(isBearing || isOpen(use)) ? null : { doc: 'sp28', clause: SP28.asks.clause };
    case 'eu':
      if (use === '4') return { doc: 'en335', clause: EN335.means.clause };
      return lies ? { doc: 'wpa', clause: 'TW 10' } : null;
    case 'us': {
      const { joist, girder, sill, siding, slab } = IRC_WOOD;
      if (use === '4' || (isOpen(use) && above < AWPA.near.value)) return { doc: 'awpa', clause: AWPA.near.clause };
      if (lies) return { doc: 'ircWood', clause: (above < sill.value ? sill : slab).clause };
      const limit = why === 'crawl' ? (role === 'joist' ? joist : girder) : isOpen(use) ? siding : null;
      return limit && above < limit.value ? { doc: 'ircWood', clause: limit.clause } : null;
    }
    case 'ca':
      if (lies) return above < NBC_WOOD.sill.value ? { doc: 'nbcWood', clause: NBC_WOOD.sill.clause } : null;
      return isBearing && (use === '4' || use === '3.2' || above < NBC_WOOD.near.value)
        ? { doc: 'nbcWood', clause: NBC_WOOD.near.clause }
        : null;
  }
}

/** The same with what was chosen for the piece itself: a finish keeps what is under it, anything else stands alone. */
export function needOf(usual: Need, own: TreatmentId | undefined): Need {
  if (own === undefined) return usual;
  const bare = { out: null, in: null };
  switch (own) {
    case 'none':
    case 'antiseptic':
    case 'fire':
    case 'pressure':
    case 'durable':
    case 'modified':
      return { base: own, ...bare };
    // tar goes right on the wood
    case 'tar':
      return { base: usual.base === 'pressure' ? 'pressure' : 'none', out: own, in: null };
    default:
      return { ...usual, [isForRooms(own) ? 'in' : 'out']: own };
  }
}

/** Made for rooms only. */
export const isForRooms = (id: CoatingId): boolean => COATINGS[id].value.upTo === '1';

/** What to ask for at the yard: the class wood is treated to, by the names used there. */
export function gradeOf(code: CodeId, use: UseClass): Localized {
  const same = (name: string): Localized => ({ en: name, ru: name });
  if (code === 'us') return same(AWPA.names.value[use]);
  if (code === 'ca') return same(NBC_WOOD.names.value[use]);
  if (code === 'ru') return { en: `class ${SP28.names.value[use]} of SP 28`, ru: `класс ${SP28.names.value[use]} по СП 28` };
  const into = WPA.into.value[use];
  return same(`UC${use.split('.')[0]}${into && `, ${into}`}`);
}

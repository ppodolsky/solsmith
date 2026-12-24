import { PSF } from '@buildkit/geometry/units';
import { EN1991_1_1, IRC_DECK, NBC_DECK, PRACTICE, SP20 } from './library';
import type { CodeId, Design, Ref } from './types';

/** What a code wants of a deck under the sky. mm. */
export interface TerraceRules {
  /** Rail along the edge: from what drop on, and how high; a ball that may not pass through it. */
  readonly guard: { readonly from: number; readonly height: number; readonly opening: number; readonly ref: Ref | null };
  /** What a rail bears, before safety factors: all along the top, kN/m, and one push anywhere, kN. */
  readonly push: { readonly line: number; readonly one: number; readonly ref: Ref };
  /** One heavy foot on a board, kN; null where the code has none. */
  readonly spot: { readonly value: number; readonly ref: Ref } | null;
  readonly stairs: { readonly rise: number; readonly going: number; readonly width: number; readonly ref: Ref | null };
}

const USUAL = PRACTICE.deck.value;
/** The rules of a code for a deck whose top is `drop` mm above the ground. */
export function terraceRules(code: CodeId, drop = 0): TerraceRules {
  switch (code) {
    case 'us': {
      const [guard, stairs] = [IRC_DECK.guard, IRC_DECK.stairs];
      return {
        guard: { ...guard.value, ref: { doc: 'ircDeck', clause: guard.clause } },
        push: { line: 0, one: IRC_DECK.push.value / 1000, ref: { doc: 'ircDeck', clause: IRC_DECK.push.clause } },
        spot: { value: IRC_DECK.spot.value / 1000, ref: { doc: 'ircDeck', clause: IRC_DECK.spot.clause } },
        stairs: { ...stairs.value, ref: { doc: 'ircDeck', clause: stairs.clause } },
      };
    }
    case 'ca': {
      const { from, height, upTo, higher, opening } = NBC_DECK.guard.value;
      const { line, one } = NBC_DECK.push.value;
      return {
        guard: { from, opening, height: drop > upTo ? higher : height, ref: { doc: 'nbcDeck', clause: NBC_DECK.guard.clause } },
        push: { line, one: one / 1000, ref: { doc: 'nbcDeck', clause: NBC_DECK.push.clause } },
        spot: null,
        stairs: { ...NBC_DECK.stairs.value, ref: { doc: 'nbcDeck', clause: NBC_DECK.stairs.clause } },
      };
    }
    default: {
      const [doc, own] = code === 'ru' ? (['sp20', SP20] as const) : (['en1991-1-1', EN1991_1_1] as const);
      const { guard, stairs } = USUAL;
      return {
        guard: { ...guard, from: guard.from[code], ref: null },
        push: { line: own.railing.value, one: 0, ref: { doc, clause: own.railing.clause } },
        spot: { value: own.terraceSpot.value, ref: { doc, clause: own.terraceSpot.clause } },
        stairs: { ...stairs, ref: null },
      };
    }
  }
}

/** Snow on a deck under the sky, kPa: that of the ground, as the code reckons it. */
export function snowOnTerrace(
  code: CodeId,
  ground: number,
  rain: number,
): { readonly value: number; readonly how: string; readonly ref: Ref } {
  const show = (v: number) => String(Number(v.toFixed(2)));
  switch (code) {
    case 'ca': {
      const { cb } = NBC_DECK.loads.value;
      return { value: cb * ground + rain, how: `${cb} × ${show(ground)} + ${show(rain)}`, ref: { doc: 'nbcDeck', clause: '9.4.2.2' } };
    }
    case 'us':
      return { value: ground, how: `${show(ground / PSF)} psf`, ref: { doc: 'ircDeck', clause: 'R507' } };
    case 'eu':
      return { value: ground, how: `1 × ${show(ground)}`, ref: { doc: 'en1991-1-3', clause: '4.1' } };
    case 'ru':
      return { value: ground, how: `1 × ${show(ground)}`, ref: { doc: 'sp20', clause: '(10.1), T Б.1' } };
  }
}

/** Snow and people do not come to a terrace together: what weighs more counts. */
export const heavier = (people: Design, snow: Pick<Design, 'value' | 'how'>): Design =>
  snow.value > people.value ? { ...people, ...snow } : people;

/** How far a code lets a deck stand on slabs that only lie on the ground. */
export interface OnGround {
  /** m² of its plan at most. */
  readonly area: number;
  /** mm over the ground at most, of its boards or of the underside of its joists. */
  readonly height: number;
  readonly of: 'boards' | 'joists';
  /** Said only of joists that lie on the blocks themselves, with no beams between. */
  readonly withoutBeams?: true;
  readonly ref: Ref;
}
/** Null where the code here has no such limit. */
export function onGround(code: CodeId): OnGround | null {
  const [us, ca] = [IRC_DECK.onGround, NBC_DECK.onGround];
  switch (code) {
    case 'us':
      return { ...us.value, of: 'boards', withoutBeams: true, ref: { doc: 'ircDeck', clause: us.clause } };
    case 'ca':
      return { ...ca.value, of: 'joists', ref: { doc: 'nbcDeck', clause: ca.clause } };
    default:
      return null;
  }
}

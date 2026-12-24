import { entry, type Entry } from '@buildkit/physics';
import type { Price, PriceUnit } from '../model/model';

/** What something usually costs somewhere, and who says so. */
export interface UsualPrice extends Entry<Price> {
  /** mm: the length or the thickness it is for; prices of others are worked out from it. */
  readonly size?: number;
  /** Month it was seen, and where. */
  readonly seen?: string;
  readonly url?: string;
  /**
   * `page`: the number is on the page. `listing`: from a list of offers or worked out of the price of a
   * pack, and not found again on the page itself. `estimate`: nobody's price, only a likely one.
   */
  readonly by: 'page' | 'listing' | 'estimate';
}

const said =
  (by: 'page' | 'listing') =>
  (who: string, month: string, what: string, value: number, per: PriceUnit, size: number | undefined, url: string): UsualPrice => ({
    ...entry<Price>(who, what, { value, per }),
    by,
    seen: month,
    url,
    ...(size && { size }),
  });
export const seen = said('page');
export const heard = said('listing');
export const guess = (what: string, value: number, per: PriceUnit, size?: number): UsualPrice => ({
  ...entry<Price>('own estimate', what, { value, per }),
  by: 'estimate',
  ...(size && { size }),
});

/** Things that cost the same whatever their maker calls them. */
export type Goods =
  | ('tube' | 'channel' | 'beam' | 'plate' | 'rebar' | 'osb' | 'plywood' | 'gypsum' | 'siding' | 'lining' | 'floor' | 'cover')
  | ('metalTile' | 'shingles' | 'underlay' | 'vapourBarrier' | 'vapourSmart' | 'windproof' | 'bitumen' | 'geotextile')
  | ('wool' | 'woolFirm' | 'eps' | 'epsGrey' | 'xps' | 'pir' | 'hemp' | 'woodWool' | 'woodFibre' | 'foamGlass' | 'cellulose')
  | ('leca' | 'foam' | 'aac' | 'ceramic' | 'brick' | 'claydite' | 'lintel' | 'concrete' | 'gravel' | 'sand' | 'render')
  | ('plaster' | 'screed' | 'window2' | 'window3' | 'windowWood' | 'windowAlu' | 'door' | 'pex' | 'pe32' | 'pe40' | 'drain')
  | ('concretePile' | 'paver' | 'driving' | 'steelPile' | 'cap' | 'screw5' | 'screw8' | 'nail' | 'bolt' | 'strap' | 'clip' | 'roofScrews')
  | ('sheetScrews' | 'staples' | 'hanger' | 'angle' | 'tie' | 'postCap' | 'shoe');

/** What things cost in one of the countries that presets are for, in the currency of its preset. */
export interface RegionPrices {
  /** Timber that has a price of its own, by its id, for one length or several. */
  readonly timber: Readonly<Record<string, readonly UsualPrice[]>>;
  /** Any other sawn timber, by volume, and round logs. */
  readonly wood: UsualPrice;
  readonly log?: UsualPrice;
  /** Glued beams, by volume. */
  readonly glulam?: UsualPrice;
  readonly goods: Readonly<Partial<Record<Goods, readonly UsualPrice[]>>>;
  /** Screw piles by Ø, mm, and the work of screwing one in. `kg`: weight of a metre of what the price is for. */
  readonly piles: readonly {
    readonly d: number;
    readonly kg?: number;
    readonly pile: readonly UsualPrice[];
    readonly work: readonly UsualPrice[];
  }[];
  /** An hour of a carpenter. */
  readonly hour: UsualPrice;
}

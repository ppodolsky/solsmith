import { ASCE7, EN1990, EN1995, IBC2024, NBC2020, SP20 } from './library';
import { interpolate, total } from './math';
import { creepOf, isDamp, saying, type Air } from './timber/damp';
import type { Lasts } from './timber/types';
import type { CodeId, Damp, FloorUse, OwnWeight, Ref } from './types';

/**
 * How loads of floors, roofs and walls that come down on the same things add up. Every load is the one
 * the code states (`Report.loads`), in kPa, and gets the factor it has when they all act together.
 */
export interface Combination {
  /** Own weight with its factor, kPa. */
  dead: (w: OwnWeight) => number;
  live: (use: FloorUse) => number;
  readonly snow: number;
  /** People on a roof, where they weigh more than its snow. */
  readonly repair: number;
  readonly wind: number;
  readonly lasts: Lasts;
  readonly ref: Ref;
}

/** Everyday loads that bend things down, and how far they may go: `limit` is the span over the sag. */
export interface Serving {
  readonly dead: number;
  live: (use: FloorUse) => number;
  readonly snow: number;
  limit: (span: number, uses: readonly FloorUse[]) => number;
  readonly ref: Ref;
  /** Of wood that creeps more for being damp. */
  readonly damp?: Damp;
}

export interface Combinations {
  /** Pressing down. */
  readonly strength: readonly Combination[];
  /** Wind that lifts, with the least of own weight. */
  readonly lifting: { readonly dead: number; readonly wind: number };
  /** Own weight alone against the same with its factor in `strength`: wood tires under it. */
  readonly alone: number;
  readonly serving: readonly Serving[];
}

const isStore = (use: FloorUse) => use === 'attic';
const isCeiling = (use: FloorUse) => use === 'attic' || use === 'loft';
const same = (v: number) => () => v;

/** Every order of the three loads that come and go; the first one leads. */
const ORDERS = [
  ['live', 'snow', 'wind'],
  ['live', 'wind', 'snow'],
  ['snow', 'live', 'wind'],
  ['snow', 'wind', 'live'],
  ['wind', 'live', 'snow'],
  ['wind', 'snow', 'live'],
] as const;

function russian(): Combinations {
  const { steel, wood, other } = SP20.weightFactor.value;
  const { light, heavy } = SP20.floorFactor.value;
  const ref = { doc: 'sp20', clause: '(6.1), 6.4, T 7.1, 8.2.7, 10.12, 11.4' } as const;
  const dead = (w: OwnWeight) => steel * w.steel + wood * w.wood + other * w.other;
  const people = (use: FloorUse) => (SP20.floors.value[use] < 2 ? light : heavy);
  const second = [1, SP20.second.value, SP20.third.value] as const;
  const snow = SP20.snowFactor.value;
  const { live, snow: ofSnow } = SP20.sagFloor.value;
  return {
    strength: [
      ...ORDERS.map((order): Combination => {
        const part = (k: (typeof order)[number]) => second[order.indexOf(k)]!;
        // the table of the code has no row for people and wind together: as for people alone
        return { dead, live: (use) => people(use) * part('live'), snow: snow * part('snow'), repair: light * part('snow'), wind: SP20.windFactor.value * part('wind'), lasts: 'live', ref }; // prettier-ignore
      }),
    ],
    lifting: { dead: SP20.weightHolds.value, wind: SP20.windFactor.value },
    alone: 1,
    serving: [
      {
        dead: 1,
        live: same(live),
        snow: ofSnow,
        limit: (span) => interpolate(SP20.sag.value, span / 1000),
        ref: { doc: 'sp20', clause: SP20.sagFloor.clause },
      },
    ],
  };
}

function european(air: Air): Combinations {
  const [G, Q] = [EN1990.permanent.value, EN1990.variable.value];
  const [SECOND, LIVE, LASTS] = [EN1990.second.value, EN1990.live.value, EN1990.lasts.value];
  const ref = { doc: 'en1990', clause: '(6.10), T A1.1, T A1.2(B)' } as const;
  const dead = (w: OwnWeight) => G * total(w);
  const second = (use: FloorUse) => (isStore(use) ? LIVE.stored : LIVE.people);
  const one = (lead: 'live' | 'snow' | 'wind', wind: number, lasts: Lasts): Combination => ({
    dead,
    live: (use) => Q * (lead === 'live' ? 1 : second(use)),
    snow: Q * (lead === 'snow' ? 1 : SECOND.snow),
    repair: lead === 'snow' ? Q : 0,
    wind: Q * wind,
    lasts,
    ref,
  });
  const { now, end } = EN1995.sag.value;
  const creep = creepOf(air);
  const always = (use: FloorUse) => (isStore(use) ? LASTS.stored : use === 'crowd' ? LASTS.crowd : LASTS.people);
  const sag = { doc: 'en1995', clause: '2.2.3, T 3.2, T 7.2' } as const;
  const serving = (lead: 'live' | 'snow'): Serving[] => {
    const [live, snow] = [(use: FloorUse) => (lead === 'live' ? 1 : second(use)), lead === 'snow' ? 1 : SECOND.snow];
    return [
      { dead: 1, live, snow, limit: same(now), ref: sag },
      {
        dead: 1 + creep,
        live: (use) => live(use) + always(use) * creep,
        snow: snow + LASTS.snow * creep,
        limit: same(end),
        ref: sag,
        ...saying(air, creep, EN1995.creep.value),
      },
    ];
  };
  return {
    // with wind wood bears more, so the same without wind is a case of its own
    strength: [
      one('live', 0, 'live'),
      one('snow', 0, 'snow'),
      one('live', SECOND.wind, 'wind'),
      one('snow', SECOND.wind, 'wind'),
      one('wind', 1, 'wind'),
    ],
    lifting: { dead: EN1990.holds.value, wind: Q },
    alone: 1,
    serving: [...serving('live'), ...serving('snow')],
  };
}

function american(): Combinations {
  const F = ASCE7.combine.value;
  const ref = { doc: 'asce7-22', clause: '2.3.1' } as const;
  const dead = (w: OwnWeight) => F.dead * total(w);
  const second = (use: FloorUse) => (use === 'crowd' ? F.crowdSecond : F.second);
  const both = ASCE7.both.value;
  const { ofSnow } = IBC2024.sag.value;
  const { live, all, ceiling, ceilingAll, creep } = IBC2024.sagFloor.value;
  const sag = { doc: 'ibc2024', clause: IBC2024.sagFloor.clause } as const;
  const allowed = (floor: number, over: number) => (_: number, uses: readonly FloorUse[]) =>
    uses.length && uses.every(isCeiling) ? over : floor;
  const [under, with2] = [allowed(live, ceiling), allowed(all, ceilingAll)];
  return {
    strength: [
      { dead, live: same(F.live), snow: F.snowSecond, repair: F.second, wind: 0, lasts: 'live', ref },
      { dead, live: second, snow: 1, repair: F.live, wind: 0, lasts: 'snow', ref },
      { dead, live: same(0), snow: 1, repair: F.live, wind: F.second, lasts: 'snow', ref },
      { dead, live: second, snow: F.snowSecond, repair: F.second, wind: 1, lasts: 'wind', ref },
    ],
    lifting: { dead: F.holds, wind: 1 },
    alone: F.deadAlone / F.dead,
    serving: [
      { dead: 0, live: same(1), snow: 0, limit: under, ref: sag },
      { dead: creep, live: same(1), snow: 0, limit: with2, ref: sag },
      { dead: creep, live: same(both), snow: both * ofSnow, limit: with2, ref: sag },
      { dead: creep, live: same(0), snow: ofSnow, limit: with2, ref: sag },
    ],
  };
}
function canadian(): Combinations {
  const F = NBC2020.combine.value;
  const ref = { doc: 'nbc2020', clause: '4.1.3.2' } as const;
  const dead = (w: OwnWeight) => F.dead * total(w);
  const of = (live: number, snow: number, wind: number, lasts: Lasts): Combination => ({ dead, live: same(live), snow, repair: snow, wind, lasts, ref }); // prettier-ignore
  const { all, deck } = NBC2020.sagFloor.value;
  const { ofSnow } = NBC2020.sag.value;
  const limit = (_: number, uses: readonly FloorUse[]) =>
    uses.length && uses.every((u) => u === 'balcony' || u === 'terrace') ? deck : all;
  const sag = { doc: 'nbc2020', clause: NBC2020.sagFloor.clause } as const;
  return {
    strength: [
      of(F.live, F.withLive, 0, 'live'),
      of(F.live, 0, F.windSecond, 'live'),
      of(F.withLive, F.live, 0, 'snow'),
      of(0, F.live, F.windSecond, 'snow'),
      of(F.snowSecond, 0, F.wind, 'wind'),
      of(0, F.snowSecond, F.wind, 'wind'),
    ],
    lifting: { dead: F.holds, wind: F.wind },
    alone: F.deadAlone / F.dead,
    serving: [
      { dead: 0, live: same(1), snow: F.snowSecond * ofSnow, limit, ref: sag },
      { dead: 0, live: same(F.snowSecond), snow: ofSnow, limit, ref: sag },
    ],
  };
}

const COMBINATIONS: Readonly<Record<CodeId, Combinations>> = {
  ru: russian(),
  eu: european('inside'),
  us: american(),
  ca: canadian(),
};
/** What stands in the rain or on the ground creeps more under the Eurocode. */
const DAMP = { ...COMBINATIONS, eu: european('rain') };
export const combinationsOf = (code: CodeId, air: Air = 'inside'): Combinations => (isDamp(air) ? DAMP : COMBINATIONS)[code];

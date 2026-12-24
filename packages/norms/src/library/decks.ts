import { entry } from './entry';

/** IRC, chapters 3 and 5: decks of one- and two-family houses, their guards and stairs. mm, and N or N/mm where forces are. */
export const IRC_DECK = {
  people: entry('T R301.5', 'people on a deck, psf; snow of the ground does not act with them', 40),
  guard: entry('R312.1.1, R312.1.2, R312.1.3', 'guards: from a drop of, how high, and a ball that may not pass', {
    from: 762,
    height: 914,
    opening: 102,
  }),
  push: entry('T R301.5', 'one push anywhere at the top of a guard, N', 890),
  spot: entry('T R301.5, note a', 'one load on 4 sq in of a stair tread, N; taken for boards of a deck as well', 1334),
  stairs: entry('R311.7.1, R311.7.5', 'stairs: rise at most, going at least, width at least', { rise: 196, going: 254, width: 914 }),
  boards: entry('T R507.7', 'joists apart at most under boards of wood across them: boards 1¼ in thick, and 2 in', {
    thin: 406,
    thick: 610,
  }),
  onGround: entry(
    'R507.3, exception 2',
    'a deck that stands by itself needs no footings: plan at most, m², and boards over the ground, mm; said of joists that lie on the blocks themselves',
    { area: 18.6, height: 508 },
  ),
} as const;

/** NBC of Canada, part 9: decks of one dwelling, guards and stairs, as printed in the building code of British Columbia. */
export const NBC_DECK = {
  loads: entry('9.4.2.2, 9.4.2.3', 'the snow of a roof or people, whichever is more: Cb of a wide one, and people, kPa', {
    cb: 0.55,
    people: 1.9,
  }),
  guard: entry('9.8.8.1, 9.8.8.3, 9.8.8.5', 'guards: from a drop of, how high up to a drop of, and above that; a ball that may not pass', {
    from: 600,
    height: 900,
    upTo: 1800,
    higher: 1070,
    opening: 100,
  }),
  push: entry('9.8.8.2', 'on the top of a guard of one dwelling: kN/m all along, or one push of so many N', { line: 0.5, one: 1000 }),
  stairs: entry('9.8.2.1, T 9.8.4.1, T 9.8.4.2', 'private stairs: rise at most, going at least, width at least', {
    rise: 200,
    going: 255,
    width: 860,
  }),
  onGround: entry(
    '9.12.2.2.(7)',
    'a deck held to nothing needs no footings below the frost: plan at most, m², and the underside of its joists over the ground, mm',
    {
      area: 55,
      height: 600,
    },
  ),
} as const;

/** How composite decking is laid, by its makers. */
export const DECKING = {
  reach: entry('Terrapol', 'joists apart at most under hollow composite boards across them, mm; Deckson and Technonikol say the same', 400),
  gaps: entry('Terrapol', 'mm between composite boards by the clips, and from a wall', { boards: 5, wall: 20 }),
  larch: entry('T—J', 'mm between boards of larch laid dry', { least: 5, most: 10 }),
} as const;

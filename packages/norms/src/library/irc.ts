import { entry } from './entry';

/** IRC, table R602.3(1): fastening of structural members of houses. Nails as [length in mm, Ø, how many or mm between]. */
export const IRC = {
  joist: entry('T R602.3(1), 24', 'joist to sill, top plate or girder, slanted, 8d: length, Ø, count', [64, 2.9, 3]),
  rim: entry('T R602.3(1), 29', 'joist to band or rim joist, straight in, 10d: length, Ø, count', [76, 3.3, 4]),
  plies: entry(
    'T R602.3(1), built-up girders',
    'boards of a girder, 10d: length, Ø, mm between them, 813 in each of two rows',
    [76, 3.3, 406],
  ),
  stud: entry('T R602.3(1), 18', 'plate to stud, through the plate, 16d: length, Ø, count', [89, 3.4, 2]),
  studSlanted: entry('T R602.3(1), 17', 'stud to bottom plate, slanted, 8d: length, Ø, count', [64, 2.9, 3]),
  studs: entry('T R602.3(1), 7', 'stud to stud, 10d: length, Ø, mm between', [76, 3.3, 610]),
  plates: entry('T R602.3(1), 13', 'top plate to top plate, 10d: length, Ø, mm between', [76, 3.3, 610]),
  sole: entry('T R602.3(1), 15', 'bottom plate to joists or blocking, 16d: length, Ø, mm between', [89, 3.4, 406]),
  header: entry('T R602.3(1), 11', 'header to stud, slanted, 8d: length, Ø, count', [64, 2.9, 4]),
  ridge: entry('T R602.3(1), 6', 'rafter to a ridge board, through the board, 16d: length, Ø, count', [89, 3.4, 3]),
  rafter: entry('T R602.3(1), 5', 'rafter to plate, two slanted on one side and one on the other, 16d box: length, Ø, count', [89, 3.4, 3]),
  sheet: entry('T R602.3(1), 32', 'plywood and OSB roofs, 8d: nail, Ø, mm between them at the edges and elsewhere', {
    nail: 64,
    d: 3.3,
    edges: 152,
    middle: 305,
  }),
  board: entry('T R602.3(1), 20', 'boards up to 6 in wide on every bearing, 8d: nail, Ø, how many, and how many in boards wider than', {
    nail: 64,
    d: 2.9,
    count: 2,
    wide: 191,
    wideCount: 3,
  }),
} as const;

/** IRC, cutting and notching of joists and rafters, as the ICC explains it in its CodeNotes. */
export const IRC_NOTCH = {
  notch: entry('R502.8.1, R802.7.1', 'of the height of a joist or rafter: a notch at its end, elsewhere, and how long it is there', {
    end: 1 / 4,
    inner: 1 / 6,
    long: 1 / 3,
  }),
  tail: entry('R802.7.1.1', 'mm: what is left of a rafter over its support, and the overhang that is for, at most', { left: 89, out: 610 }),
} as const;

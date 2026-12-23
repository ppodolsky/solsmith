import { entry } from './entry';

/** NBC of Canada, part 9 (houses), as printed in the building code of British Columbia. Nails as in `SP31`. */
export const NBC9 = {
  diameter: entry('T 9.23.3.1', 'nails: length and least diameter, mm', [
    [57, 2.87],
    [63, 3.25],
    [76, 3.66],
    [82, 3.66],
    [101, 4.88],
  ]),
  joist: entry('T 9.23.3.4', 'joist to the plate under it, slanted: length, count', [82, 2]),
  rim: entry('T 9.23.3.4', 'joist to the one across its end, straight in: length, count', [82, 5]),
  stud: entry('T 9.23.3.4', 'stud to a plate, each end, through the plate: length, count', [82, 2]),
  studSlanted: entry('T 9.23.3.4', 'stud to a plate, each end, slanted: length, count', [63, 4]),
  studs: entry('T 9.23.3.4', 'studs side by side at openings and corners: length, mm between', [76, 750]),
  plates: entry('T 9.23.3.4', 'two top plates to each other: length, mm between', [76, 600]),
  sole: entry('T 9.23.3.4', 'bottom plate of an outer wall to joists or blocking: length, mm between', [82, 400]),
  header: entry('T 9.23.3.4', 'lintel to studs, each end: length, count', [82, 2]),
  ridge: entry('T 9.23.3.4', 'rafter to the ridge board: length, count', [82, 3]),
  rafter: entry('T 9.23.3.4', 'rafter to plate, slanted: length, count', [82, 3]),
  sheet: entry('T 9.23.3.5.-A', 'plywood and OSB: nail, mm between them at the edges and elsewhere', { nail: 51, edges: 150, middle: 300 }),
  board: entry('T 9.23.3.5.-A', 'boards on every support: nail, how many, and how many in boards wider than', {
    nail: 51,
    count: 2,
    wide: 184,
    wideCount: 3,
  }),
} as const;

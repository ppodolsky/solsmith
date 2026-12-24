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
  plies: entry('9.23.8.3.(7)', 'boards of a built-up beam: length, mm between them, 450 in each of two rows', [89, 225]),
  stud: entry('T 9.23.3.4', 'stud to a plate, each end, through the plate: length, count', [82, 2]),
  studSlanted: entry('T 9.23.3.4', 'stud to a plate, each end, slanted: length, count', [63, 4]),
  studs: entry('T 9.23.3.4', 'studs side by side at openings and corners: length, mm between', [76, 750]),
  plates: entry('T 9.23.3.4', 'two top plates to each other: length, mm between', [76, 600]),
  sole: entry('T 9.23.3.4', 'bottom plate of an outer wall to joists or blocking: length, mm between', [82, 400]),
  header: entry('T 9.23.3.4', 'lintel to studs, each end: length, count', [82, 2]),
  ridge: entry('T 9.23.3.4', 'rafter to the ridge board: length, count', [82, 3]),
  rafter: entry('T 9.23.3.4', 'rafter to plate, slanted: length, count', [82, 3]),
  notch: entry('9.23.5.2', 'on top near a bearing, of the depth; anywhere else the depth has to be larger by the notch', 1 / 3),
  seat: entry('9.23.14.5', 'rafters over their supports', 'shaped to bear evenly'),
  sheet: entry('T 9.23.3.5.-A', 'plywood and OSB: nail, mm between them at the edges and elsewhere', { nail: 51, edges: 150, middle: 300 }),
  board: entry('T 9.23.3.5.-A', 'boards on every support: nail, how many, and how many in boards wider than', {
    nail: 51,
    count: 2,
    wide: 184,
    wideCount: 3,
  }),
  shake: entry(
    'A-9.23.4.2.(2)',
    'ln K = A − B ln(S / S184): mm of 1 kN on one joist; B; A by the boards on it, mm, and the joists apart, mm; K no more than gives',
    {
      sag: 2,
      b: 0.33,
      apart: [300, 400, 600],
      thin: { boards: 15.5, a: [0.3, 0.25, 0.2] },
      thick: { boards: 19, a: [0.36, 0.3, 0.24] },
      least: 3000,
      depth: 184,
    },
  ),
} as const;

import { entry } from './entry';

/** SP 31-105-2002: houses with a timber frame. Nails as [length in mm, how many], or [length, mm between them]. */
export const SP31 = {
  joist: entry('T 6-1', 'joist to the plate or beam under it, slanted: length, count', [80, 2]),
  rim: entry('T 6-1', 'short joist to the one across its end, straight in: length, count', [80, 5]),
  plies: entry('T 6-1', 'double joist: length, mm between', [80, 300]),
  subfloor: entry('T 6-2, OSB taken as plywood', 'joists apart, mm, and the least of plywood on them', [
    [500, 16],
    [600, 18],
  ]),
  stud: entry('T 7-2', 'stud to a plate, each end, through the plate: length, count', [80, 2]),
  studSlanted: entry('T 7-2', 'stud to a plate, each end, slanted: length, count', [60, 4]),
  studs: entry('T 7-2', 'studs side by side at openings and corners: length, mm between', [80, 750]),
  plates: entry('T 7-2', 'two top plates to each other: length, mm between', [80, 600]),
  sole: entry('T 7-2', 'bottom plate of an outer wall to the floor frame: length, mm between', [80, 400]),
  header: entry('T 7-2', 'header of a bearing wall to studs, each end: length, count', [80, 2]),
  ridge: entry('T 8-2', 'rafter to the ridge board, through the board: length, count', [80, 3]),
  rafter: entry('T 8-2', 'rafter to the plate of the outer wall, slanted: length, count', [80, 3]),
  sheet: entry('8.5.5', 'plywood on rafters: nail, mm between them at the edges and elsewhere', { nail: 50, edges: 150, middle: 300 }),
  board: entry('8.5.6', 'boards on every rafter: nail, how many, and how many in boards wider than', {
    nail: 50,
    count: 2,
    wide: 180,
    wideCount: 3,
  }),
} as const;

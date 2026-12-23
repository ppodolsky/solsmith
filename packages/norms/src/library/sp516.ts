import { entry } from './entry';

/** SP 516.1325800.2022 with amendment 1: houses of logs and timbers. */
export const SP516 = {
  settles: entry('5.3.1', 'mm a wall of damp timber may go down for every m of its height', 60),
  pier: entry('5.2.11', 'mm of wall at least between openings', 900),
  closerOnTop: entry('5.2.15', 'dowels between the uppermost timbers: part of the usual way', 0.5),
};

import { entry } from '../entry';

/** STO 36554501-012-2008: shallow foundations of heated houses kept from frost; boards of extruded polystyrene. */
export const STO012 = {
  /** For floors insulated from the ground: °C·h of frost; cm of board upright at the edge; m of boards lying round it, and their cm along walls and at corners. */
  boards: entry('T 1', 'frost index, °C·h; upright, cm; lying: m out, cm along the walls, cm at the corners', [
    [0, 5, 0, 0, 0],
    [20000, 7, 0, 0, 0],
    [30000, 8.4, 0, 0, 0],
    [35000, 9.1, 0.3, 1.8, 2.5],
    [40000, 9.8, 0.6, 3.2, 4.4],
    [45000, 10.5, 0.6, 4.6, 6.4],
    [50000, 11.2, 0.9, 4.9, 6.9],
    [55000, 11.9, 0.9, 6, 8.3],
    [60000, 12.6, 1.2, 6.3, 9.5],
    [65000, 13.3, 1.2, 7.7, 11.6],
    [70000, 14, 1.5, 8.1, 12.1],
    [75000, 14.7, 1.5, 9.8, 14.7],
    [80000, 15.4, 1.8, 10.2, 15.2],
    [85000, 16.1, 1.8, 11.6, 17.3],
    [90000, 16.8, 1.8, 13.3, 20],
  ]),
} as const;

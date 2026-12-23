import { entry } from './entry';

/** EN 1995-1-1 with the recommended values. */
export const EN1995 = {
  gamma: entry('T 2.3', 'γM of sawn timber', 1.3),
  lasting: entry('T 3.1', 'kmod, service class 2: under snow (the longer of its two classes), under own weight alone, and under wind', {
    snow: 0.8,
    dead: 0.6,
    wind: 0.9,
  }),
  creep: entry('T 3.2', 'kdef, service class 2: outdoors under a roof', 0.8),
  cracks: entry('6.1.7 (2)', 'kcr', 0.67),
  depth: entry('3.2 (3)', 'kh of sticks lower than 150 mm', { to: 150, power: 0.2, most: 1.3 }),
  column: entry('6.3.2', 'βc of sawn timber, and the slenderness from which it buckles', { beta: 0.2, from: 0.3 }),
  sag: entry('T 7.2', 'span over the sag allowed: at once, and in the end', { now: 300, end: 250 }),
  screw: entry('8.7.2', 'fax,k = a · d^b · deep^c · ρ^0.8, ρ 310 kg/m³', {
    a: 0.52,
    d: -0.5,
    deep: -0.1,
    density: 310,
    power: 0.8,
    thin: 8,
  }),
  head: entry('8.7.2 (6)', 'a wide head pulled through, MPa, as makers of such screws declare', 10.5),
};

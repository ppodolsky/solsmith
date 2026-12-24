import { entry } from './entry';

/** EN 1995-1-1 with the recommended values. */
export const EN1995 = {
  gamma: entry('T 2.3', 'γM of sawn timber', 1.3),
  lasting: entry(
    'T 3.1',
    'kmod, service class 2: under snow (the longer of its two classes), people, things kept, own weight alone, and wind',
    {
      snow: 0.8,
      live: 0.8,
      stored: 0.7,
      dead: 0.6,
      wind: 0.9,
    },
  ),
  inRain: entry('T 3.1', 'kmod, service class 3: what rain reaches or the ground touches; the same loads', {
    snow: 0.65,
    live: 0.65,
    stored: 0.55,
    dead: 0.5,
    wind: 0.7,
  }),
  creep: entry('T 3.2', 'kdef, service class 2: outdoors under a roof', 0.8),
  creepInRain: entry('T 3.2', 'kdef, service class 3', 2),
  cracks: entry('6.1.7 (2)', 'kcr', 0.67),
  depth: entry('3.2 (3)', 'kh of sticks lower than 150 mm', { to: 150, power: 0.2, most: 1.3 }),
  column: entry('6.3.2', 'βc of sawn timber, and the slenderness from which it buckles', { beta: 0.2, from: 0.3 }),
  sag: entry('T 7.2', 'span over the sag allowed: at once, and in the end', { now: 300, end: 250 }),
  shake: entry('7.3.3 (1)', 'Hz: a floor of a house that shakes slower than this needs an investigation of its own', 8),
  shakeSag: entry(
    'UK and Irish National Annexes to 7.3.3 (2), as printed in COST Action FP0702, chapter 3, table 9',
    'mm that 1 kN may bend a floor: up to a span, and a / l^b beyond; the part of it one joist takes: k − c ln(14 EI / s⁴), at least; shear in solid joists',
    { short: 1.8, to: 4000, a: 16_500, b: 1.1, share: 0.38, ln: 0.08, least: 0.3, shear: 1.05 },
  ),
  screw: entry('8.7.2', 'fax,k = a · d^b · deep^c · ρ^0.8, ρ 310 kg/m³', {
    a: 0.52,
    d: -0.5,
    deep: -0.1,
    density: 310,
    power: 0.8,
    thin: 8,
  }),
  notch: entry('6.5.2', 'kn of solid wood; in the least of: how gently a notch begins; how far from the support, and how much is left', {
    kn: 5,
    slope: 1.1,
    power: 1.5,
    far: 0.8,
  }),
  boltSpacing: entry('T 8.4, 8.5', 'bolts, in their Ø: from each other across the grain, and from the edge they are pressed towards', {
    across: 4,
    loadedEdge: 4,
  }),
  head: entry('8.7.2 (6)', 'a wide head pulled through, MPa, as makers of such screws declare', 10.5),
};

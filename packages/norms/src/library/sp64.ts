import { entry } from './entry';

type Grade = '1' | '2' | '3';
/** SP 64.13330.2017 with amendments 1–4: pine and spruce. */
export const SP64 = {
  strength: entry<Record<Grade, { any: number; mid: number; thick: number; shear: number }>>(
    'T 3',
    'MPa by grade: along the grain in any section, from 110 mm, from 130 mm both ways; shear',
    {
      '2': { any: 19.5, mid: 21, thick: 22.5, shear: 2.4 },
      '1': { any: 21, mid: 22.5, thick: 24, shear: 2.7 },
      '3': { any: 13, mid: 15, thick: 16.5, shear: 2.4 },
    },
  ),
  across: entry('T 3 (4а)', 'across the grain where a stick lies on another, MPa', 4.5),
  lasting: entry('T 4', 'mдл: under snow, under people on floors, mostly under own weight, and with wind', {
    snow: 0.66,
    live: 0.66,
    stored: 0.66,
    dead: 0.53,
    wind: 0.8,
  }),
  damp: entry(
    'T 9, T А.2',
    'mв of strength and stiffness: unheated, under a roof or in the open, where the air is neither dry nor humid (class 3.2); the same in humid parts (4а.3); touching the ground (4б.1)',
    { outside: 0.9, humid: 0.85, ground: 0.75 },
  ),
  humid: entry('SP 50.13330.2012, appendix В, read off its small map', 'towns in the humid zone', [
    'Архангельск',
    'Выборг',
    'Гатчина',
    'Мурманск',
    'Петрозаводск',
    'Петропавловск-Камчатский',
    'Пушкин',
    'Санкт-Петербург',
    'Северодвинск',
    'Южно-Сахалинск',
  ]),
  e: entry('appendix В', 'mean modulus of elasticity, MPa, and what is left of it', { mean: 10_000, left: 0.9 }),
  column: entry('7.3', 'φ = 1 − a (λ / 100)² up to λ 70, then A / λ²', { a: 0.8, limit: 70, A: 3000 }),
  screw: entry('8.31', 'thread pulled out of the wood, MPa', 1.5),
  notch: entry('9.18', 'a notch at a support, in the pulled side: how deep, of the height of the stick', 0.25),
  bolts: entry('T 18', 'one bolt between two sticks, kN and cm: its bending, least of the two; crushing of the wood', {
    bend: 2.2,
    wood: 0.025,
    most: 3.1,
    crush: 0.55,
    ofThicker: 0.6,
    acrossGrain: 0.7,
  }),
  boltSpacing: entry(
    '8.20',
    'bolts, in their Ø: from each other along the grain, which goes for the end of a stick too, and from its edge',
    {
      along: 7,
      edge: 3,
    },
  ),
  dowel: entry('T 18', 'one oak dowel between two timbers, kN and cm: its bending, least of the two; crushing of the wood', {
    bend: 0.55,
    wood: 0.025,
    most: 0.8,
    crush: 0.3,
    ofThicker: 0.6,
  }),
  pad: entry('9.50', 'between wood and concrete or masonry it lies on', 'a layer of waterproofing'),
};

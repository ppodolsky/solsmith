import { entry } from './entry';

/** Constants of heat, vapour, air, the sun and the ground, for `heat`. */

export const AIR_GAP = entry('ISO 6946:2017, T 8', 'still air: thickness, mm; its resistance to heat going up, sideways and down, m²·K/W', [
  [0, 0, 0, 0],
  [5, 0.11, 0.11, 0.11],
  [7, 0.13, 0.13, 0.13],
  [10, 0.15, 0.15, 0.15],
  [15, 0.16, 0.17, 0.17],
  [25, 0.16, 0.18, 0.19],
  [50, 0.16, 0.18, 0.21],
  [100, 0.16, 0.18, 0.22],
  [300, 0.16, 0.18, 0.23],
]);

export const VAPOUR = {
  saturation: entry('ISO 13788:2012, (E.7), (E.8)', 'Pa at 0 °C, and the two numbers of the exponent over water and over ice', {
    base: 610.5,
    water: [17.269, 237.3],
    ice: [21.875, 265.5],
  }),
  air: entry('ISO 13788:2012, 6.1', 'vapour that goes through a metre of still air, kg/(m·s·Pa)', 2e-10),
  /** Nothing holds vapour back less than this. */
  least: entry('ISO 13788:2012, 5.3', 'm of air a gap or a thin sheet counts for', 0.01),
};

export const GROUND_HEAT = {
  lambda: entry('ISO 13370:2017, T 7', 'W/(m·K) of ground nobody knows more about: sand or gravel', 2),
  capacity: entry('ISO 13370:2017, T 7', 'J/(m³·K) of the same', 2e6),
  skin: entry('ISO 13370:2017, 6.4.3', 'resistance of the air over a floor and outside, m²·K/W', { inside: 0.17, outside: 0.04 }),
};

export const AIR = {
  heat: entry('ISO 13789:2017', 'J/(kg·K), and kg/m³ at 20 °C', { capacity: 1005, density: 1.2 }),
  duct: entry('ASHRAE Fundamentals, ch. 21', 'friction of a smooth duct, and what a bend, a grille and a cap lose together', {
    friction: 0.03,
    local: 3.5,
  }),
  fan: entry('usual of small EC fans', 'share of the electricity that ends up in the air', 0.4),
  breath: entry('EN 16798-1', 'carbon dioxide outside, ppm, and what somebody at rest breathes out, l/h', { outside: 420, litres: 18 }),
};

export const COLD = {
  rare: entry('own estimate, tried on the frost hours of EU 1254/2014', 'spreads the coldest days are away from their month', 2.4),
  spread: entry('own estimate', 'K the hours of a month scatter at least and at most', { least: 2, most: 7 }),
};

export const SUN = {
  constant: entry('Duffie and Beckman, 1.2', 'W/m² above the air', 1367),
  tilt: entry('Cooper 1969', '° between the equator and the path of the earth', 23.45),
  days: entry('Klein 1977', 'the day of the year that stands for each month', [17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344]),
  diffuse: entry('Erbs 1982, monthly', 'up to what sunset angle it is winter, °; the share of diffuse light by powers of clearness', {
    short: 81.4,
    winter: [1.391, -3.56, 4.189, -2.137],
    rest: [1.311, -3.022, 3.427, -1.821],
  }),
  hours: entry('Collares-Pereira and Rabl 1979', 'how much more of the light comes at noon, by the length of the day', {
    base: [0.409, 0.5016],
    noon: [0.6609, -0.4767],
  }),
  albedo: entry('Liu and Jordan 1963', 'share of light that ordinary ground gives back', 0.2),
  steepest: entry('own estimate', 'most by which a wall may outdo level ground in direct sun', 6),
};

export const GROUND_LOOP = {
  pipe: entry('ISO 10456:2007, T 3', 'W/(m·K) of polyethylene', 0.42),
  bore: entry('Paul 1996, U-pipe of average spacing', 'shape and power of the resistance of the filling', { shape: 17.44, power: -0.6052 }),
  grout: entry('usual practice', 'W/(m·K) of thermally improved filling', 1.5),
  warmer: entry('VDI 4640-1', 'K by which deep ground is warmer than the air over it, on average', 1),
  pump: entry('NIBE S1255 at B0 and B10, W35 to W65', 'share of the ideal, and K lost at each exchanger', { share: 0.55, across: 4 }),
};

export const AIR_PUMP = {
  curve: entry(
    'Ruhnau et al. 2019, doi 10.1038/s41597-019-0199-y',
    'factor by K between the air and the water: a + b × K + c × K²',
    [6.08, -0.0941, 0.000464],
  ),
  least: entry('the same', 'K the curve begins with', 15),
  real: entry('the same', 'what is left of it in houses', 0.85),
};

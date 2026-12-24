import { FOOT, inches, LB_FT } from '@buildkit/geometry/units';
import type { Profile } from '@buildkit/physics';
import type { Localized, Material, SheetMaterial, StickMaterial } from '../materials';

/**
 * Steel by the metre. Sizes and masses per metre are the tables' own; corner radii and flange
 * tapers are left out of the drawing. The lengths are what merchants usually carry — ask.
 */
type Row = readonly number[];
const M6 = [6000];
const M12 = [6000, 12_000];

const steel = (
  id: string,
  label: Localized,
  [height, width]: readonly [number, number],
  profile: Profile | undefined,
  mass: number,
  source: string,
  stock: readonly number[],
  sized = false,
): StickMaterial => ({
  id,
  kind: 'stick',
  label,
  width,
  height,
  ...(profile ? { profile } : {}),
  substance: 'steel',
  mass,
  stock,
  basis: 'standard',
  source,
  ...(sized ? { sized } : {}),
});

const TUBE = { en: 'Steel tube', ru: 'Труба профильная' };
const PIPE = { en: 'Round steel tube', ru: 'Труба круглая' };
const ANGLE = { en: 'Steel angle', ru: 'Уголок' };
const FLAT = { en: 'Steel flat bar', ru: 'Полоса стальная' };
const DENSE = 0.00785; // kg per metre for every mm² of section

/** Rows of height, width, wall, kg/m. */
const tubes = (rows: readonly Row[], prefix: string, source: string, label = TUBE, stock?: readonly number[]) =>
  rows.map(([h, w, t, kg]) =>
    steel(`${prefix}-tube-${h}x${w}x${t}`, label, [h!, w!], { shape: 'tube', wall: t! }, kg!, source, stock ?? (h! >= 100 ? M12 : M6)),
  );
/** Rows of outside diameter, wall and, where the table is to hand, kg/m; otherwise π·t·(D − t) as those tables are worked out. */
const pipes = (rows: readonly Row[], prefix: string, source: string, stock?: readonly number[]) =>
  rows.map(([d, t, kg]) =>
    steel(
      `${prefix}-pipe-${d}x${t}`,
      PIPE,
      [d!, d!],
      { shape: 'pipe', wall: t! },
      kg ?? Math.PI * t! * (d! - t!) * DENSE,
      source,
      stock ?? (d! >= 100 ? M12 : M6),
    ),
  );
/** Rows of leg, thickness, kg/m. */
const angles = (rows: readonly Row[], prefix: string, source: string, stock?: readonly number[]) =>
  rows.map(([a, t, kg]) =>
    steel(`${prefix}-angle-${a}x${t}`, ANGLE, [a!, a!], { shape: 'angle', wall: t! }, kg!, source, stock ?? (a! >= 63 ? M12 : M6)),
  );
/** Rows of width and thickness; solid sections weigh what their size says. */
const flats = (rows: readonly Row[], prefix: string, source: string, stock: readonly number[] = M6) =>
  rows.map(([b, t]) => steel(`${prefix}-flat-${b}x${t}`, FLAT, [b!, t!], undefined, b! * t! * DENSE, source, stock));

type Shape = readonly [name: string, ...Row];
/** Rows of name, height, flange width, web, flange thickness, kg/m. */
const rolled = (
  shape: 'beam' | 'channel',
  rows: readonly Shape[],
  prefix: string,
  label: Localized,
  source: string,
  stock: readonly number[] = M12,
) =>
  rows.map(([name, h, b, web, flange, kg]) =>
    steel(
      `${prefix}-${name}`,
      { en: `${label.en} ${name}`, ru: `${label.ru} ${name}` },
      [h!, b!],
      { shape, web: web!, flange: flange! },
      kg!,
      source,
      stock,
      true,
    ),
  );

const sheet = (id: string, l: number, w: number, t: number, source?: string): SheetMaterial => ({
  id,
  kind: 'sheet',
  substance: 'steel',
  label: { en: 'Steel sheet', ru: 'Лист стальной' },
  length: l,
  width: w,
  thickness: t,
  ...(source ? { basis: 'standard' as const, source } : { basis: 'typical' as const }),
});

const G30245 = 'GOST 30245-2012';
const RU_BEAM = { en: 'I-beam', ru: 'Двутавр' };
const RU_CHANNEL = { en: 'Channel', ru: 'Швеллер' };

/** Russia. */
export const RU_STEEL: readonly Material[] = [
  ...tubes(
    [
      [40, 40, 2, 2.31],
      [40, 40, 3, 3.3],
      [50, 50, 3, 4.25],
      [60, 60, 3, 5.19],
      [60, 60, 4, 6.71],
      [80, 80, 3, 7.07],
      [80, 80, 4, 9.22],
      [100, 100, 3, 8.96],
      [100, 100, 4, 11.73],
      [100, 100, 5, 14.41],
      [120, 120, 4, 14.25],
      [120, 120, 5, 17.55],
      [140, 140, 4, 16.76],
      [140, 140, 5, 20.69],
      [150, 150, 5, 22.26],
      [150, 150, 6, 26.4],
      [50, 25, 3, 3.07],
      [60, 40, 2, 2.93],
      [60, 40, 3, 4.25],
      [80, 40, 3, 5.19],
      [80, 60, 4, 7.97],
      [100, 50, 3, 6.6],
      [100, 50, 4, 8.59],
      [120, 60, 4, 10.48],
      [120, 80, 4, 11.73],
      [140, 100, 4, 14.25],
      [160, 80, 5, 17.55],
    ],
    'ru',
    G30245,
  ),
  ...pipes(
    [
      [57, 3.5],
      [76, 3.5],
      [89, 3.5],
      [108, 4],
      [114, 4],
      [133, 4],
      [159, 4.5],
    ],
    'ru',
    'GOST 10704-91',
  ),
  ...angles(
    [
      [25, 3, 1.12],
      [32, 4, 1.91],
      [40, 4, 2.42],
      [45, 4, 2.73],
      [50, 5, 3.77],
      [63, 5, 4.81],
      [75, 5, 5.8],
      [90, 7, 9.64],
      [100, 7, 10.79],
      [100, 8, 12.25],
      [125, 8, 15.46],
    ],
    'ru',
    'GOST 8509-93',
  ),
  ...rolled(
    'channel',
    [
      ['5П', 50, 32, 4.4, 7, 4.84],
      ['8П', 80, 40, 4.5, 7.4, 7.05],
      ['10П', 100, 46, 4.5, 7.6, 8.59],
      ['12П', 120, 52, 4.8, 7.8, 10.4],
      ['14П', 140, 58, 4.9, 8.1, 12.3],
      ['16П', 160, 64, 5, 8.4, 14.2],
      ['18П', 180, 70, 5.1, 8.7, 16.3],
      ['20П', 200, 76, 5.2, 9, 18.4],
      ['24П', 240, 90, 5.6, 10, 24],
    ],
    'ru-channel',
    RU_CHANNEL,
    'GOST 8240-97',
  ),
  ...rolled(
    'beam',
    [
      ['10Б1', 100, 55, 4.1, 5.7, 8.1],
      ['12Б1', 117.6, 64, 3.8, 5.1, 8.7],
      ['14Б1', 137.4, 73, 3.8, 5.6, 10.5],
      ['16Б1', 157, 82, 4, 5.9, 12.7],
      ['18Б1', 177, 91, 4.3, 6.5, 15.4],
      ['20Б1', 200, 100, 5.5, 8, 21.3],
      ['25Б1', 248, 124, 5, 8, 25.7],
      ['30Б1', 298, 149, 5.5, 8, 32],
      ['20Ш1', 194, 150, 6, 9, 30.6],
      ['20К1', 196, 199, 6.5, 10, 41.4],
    ],
    'ru-beam',
    RU_BEAM,
    'GOST R 57837-2017',
    [12_000],
  ),
  ...flats(
    [
      [40, 4],
      [50, 5],
      [60, 6],
      [100, 8],
    ],
    'ru',
    'GOST 103-2006',
  ),
  ...[
    [10, 0.617],
    [12, 0.888],
    [16, 1.58],
  ].map(([d, kg]) =>
    steel(`ru-rebar-${d}`, { en: 'Rebar A500C', ru: 'Арматура А500С' }, [d!, d!], { shape: 'round' }, kg!, 'GOST 34028-2016', M12),
  ),
  sheet('ru-steel-3', 2500, 1250, 3, 'GOST 19903-2015'),
  sheet('ru-steel-4', 2500, 1250, 4, 'GOST 19903-2015'),
  sheet('ru-steel-6', 6000, 1500, 6, 'GOST 19903-2015'),
  sheet('ru-steel-10', 6000, 1500, 10, 'GOST 19903-2015'),
];

const EN_TUBE = 'EN 10219-2';
const EN_ROWS: readonly Row[] = [
  [40, 40, 3, 3.3],
  [50, 50, 3, 4.25],
  [60, 60, 3, 5.19],
  [60, 60, 4, 6.71],
  [80, 80, 3, 7.07],
  [80, 80, 4, 9.22],
  [100, 100, 4, 11.73],
  [100, 100, 5, 14.41],
  [120, 120, 5, 17.55],
  [140, 140, 5, 20.69],
  [150, 150, 5, 22.26],
  [150, 150, 6, 26.4],
  [50, 25, 3, 3.07],
  [60, 40, 3, 4.25],
  [80, 40, 3, 5.19],
  [100, 50, 4, 8.59],
  [120, 60, 4, 10.48],
  [120, 80, 4, 11.73],
  [160, 80, 5, 17.55],
];
/** Tubes and thin sections sold alike on the Continent and in Britain. */
const EN_COMMON: readonly Material[] = [
  ...tubes(EN_ROWS, 'en', EN_TUBE),
  ...pipes(
    [
      [48.3, 3.2],
      [60.3, 3.2],
      [76.1, 3.2],
      [88.9, 4],
      [114.3, 5],
      [139.7, 5],
    ],
    'en',
    EN_TUBE,
  ),
  // legs and thicknesses of EN 10056-1; the masses are those GOST 8509 gives for the same sizes
  ...angles(
    [
      [40, 4, 2.42],
      [50, 5, 3.77],
      [100, 8, 12.25],
      [100, 10, 15.1],
    ],
    'en',
    'EN 10056-1',
  ),
  ...flats(
    [
      [40, 5],
      [50, 6],
      [60, 8],
      [100, 10],
    ],
    'en',
    'EN 10058',
  ),
];
const EN_BEAM = { en: 'Beam', ru: 'Балка' };
const EN_CHANNEL = { en: 'Channel', ru: 'Швеллер' };
const EN10365 = 'EN 10365';

export const EU_STEEL: readonly Material[] = [
  ...EN_COMMON,
  ...rolled(
    'beam',
    [
      ['IPE 80', 80, 46, 3.8, 5.2, 6],
      ['IPE 100', 100, 55, 4.1, 5.7, 8.1],
      ['IPE 120', 120, 64, 4.4, 6.3, 10.4],
      ['IPE 140', 140, 73, 4.7, 6.9, 12.9],
      ['IPE 160', 160, 82, 5, 7.4, 15.8],
      ['IPE 180', 180, 91, 5.3, 8, 18.8],
      ['IPE 200', 200, 100, 5.6, 8.5, 22.4],
      ['IPE 240', 240, 120, 6.2, 9.8, 30.7],
      ['HEA 100', 96, 100, 5, 8, 16.7],
      ['HEA 120', 114, 120, 5, 8, 19.9],
      ['HEA 140', 133, 140, 5.5, 8.5, 24.7],
      ['HEA 160', 152, 160, 6, 9, 30.4],
      ['HEA 200', 190, 200, 6.5, 10, 42.3],
    ],
    'eu',
    EN_BEAM,
    EN10365,
  ),
  ...rolled(
    'channel',
    [
      ['UPN 80', 80, 45, 6, 8, 8.6],
      ['UPN 100', 100, 50, 6, 8.5, 10.6],
      ['UPN 120', 120, 55, 7, 9, 13.4],
      ['UPN 140', 140, 60, 7, 10, 16],
      ['UPN 160', 160, 65, 7.5, 10.5, 18.8],
      ['UPN 200', 200, 75, 8.5, 11.5, 25.3],
    ],
    'eu',
    EN_CHANNEL,
    EN10365,
  ),
  sheet('eu-steel-3', 2500, 1250, 3),
  sheet('eu-steel-5', 3000, 1500, 5),
  sheet('eu-steel-10', 3000, 1500, 10),
];

export const UK_STEEL: readonly Material[] = [
  ...EN_COMMON,
  ...rolled(
    'beam',
    [
      ['UB 127×76×13', 127, 76, 4, 7.6, 13],
      ['UB 152×89×16', 152.4, 88.7, 4.5, 7.7, 16],
      ['UB 178×102×19', 177.8, 101.2, 4.8, 7.9, 19],
      ['UB 203×102×23', 203.2, 101.8, 5.4, 9.3, 23.1],
      ['UB 203×133×25', 203.2, 133.2, 5.7, 7.8, 25.1],
      ['UB 254×146×31', 251.4, 146.1, 6, 8.6, 31.1],
      ['UC 152×152×23', 152.4, 152.2, 5.8, 6.8, 23],
      ['UC 203×203×46', 203.2, 203.6, 7.2, 11, 46.1],
    ],
    'uk',
    EN_BEAM,
    EN10365,
  ),
  ...rolled(
    'channel',
    [
      ['PFC 100×50×10', 100, 50, 5, 8.5, 10.2],
      ['PFC 125×65×15', 125, 65, 5.5, 9.5, 14.8],
      ['PFC 150×75×18', 150, 75, 5.5, 10, 17.9],
      ['PFC 180×75×20', 180, 75, 6, 10.5, 20.3],
      ['PFC 200×75×23', 200, 75, 6, 12.5, 23.4],
    ],
    'uk',
    EN_CHANNEL,
    EN10365,
  ),
  sheet('uk-steel-3', 2500, 1250, 3),
  sheet('uk-steel-6', 2500, 1250, 6),
  sheet('uk-steel-10', 2500, 1250, 10),
];

const FT20 = [20 * FOOT];
const FT40 = [20 * FOOT, 40 * FOOT];
const AISC = 'AISC Shapes Database';

const FRACTION: Readonly<Record<number, string>> = { 0.125: '1/8', 0.1875: '3/16', 0.25: '1/4', 0.375: '3/8', 0.5: '1/2' };
/** Rows of height, width, wall in inches, lb/ft. */
const hss = (rows: readonly Row[]) =>
  rows.map(([h, w, t, lb]) => {
    const name = `HSS ${h}×${w}×${FRACTION[t!]}`;
    const wall = { shape: 'tube', wall: inches(t!) } as const;
    const label = { en: `Steel tube ${name}`, ru: `Труба профильная ${name}` };
    return steel(`na-hss-${h}x${w}x${t}`, label, [inches(h!), inches(w!)], wall, lb! * LB_FT, AISC, h! >= 4 ? FT40 : FT20, true);
  });
const usAngle = (rows: readonly Row[]) =>
  rows.map(([a, t, lb]) => {
    const name = `L${a}×${a}×${FRACTION[t!]}`;
    const label = { en: `Steel angle ${name}`, ru: `Уголок ${name}` };
    return steel(
      `na-angle-${a}x${t}`,
      label,
      [inches(a!), inches(a!)],
      { shape: 'angle', wall: inches(t!) },
      lb! * LB_FT,
      AISC,
      FT20,
      true,
    );
  });
const usPipe = (rows: readonly Shape[]) =>
  rows.map(([name, d, t, lb]) =>
    steel(
      `na-pipe-${name.replace(' ', '-').replace('/', '')}`,
      { en: `Steel pipe ${name}" Std. (Sch. 40)`, ru: `Труба стальная ${name}" Std. (Sch. 40)` },
      [inches(d!), inches(d!)],
      { shape: 'pipe', wall: inches(t!) },
      lb! * LB_FT,
      AISC,
      [21 * FOOT],
      true,
    ),
  );
const usRolled = (shape: 'beam' | 'channel', rows: readonly Shape[], label: Localized) =>
  rolled(
    shape,
    rows.map(([name, h, b, web, flange, lb]) => [name, inches(h!), inches(b!), inches(web!), inches(flange!), lb! * LB_FT]),
    'na',
    label,
    AISC,
    FT40,
  );
/** Rows of width, thickness in inches. */
const usFlat = (rows: readonly Row[]) =>
  rows.map(([b, t]) => {
    const label = { en: `Steel flat bar ${b}×${FRACTION[t!]}"`, ru: `Полоса стальная ${b}×${FRACTION[t!]}"` };
    const { source: _, ...m } = steel(
      `na-flat-${b}x${t}`,
      label,
      [inches(b!), inches(t!)],
      undefined,
      inches(b!) * inches(t!) * DENSE,
      '',
      FT20,
      true,
    );
    return { ...m, basis: 'typical' as const };
  });

/** USA and Canada. */
export const NA_STEEL: readonly Material[] = [
  ...hss([
    [2, 2, 0.125, 3.05],
    [2, 2, 0.1875, 4.32],
    [2, 2, 0.25, 5.41],
    [3, 3, 0.125, 4.75],
    [3, 3, 0.1875, 6.87],
    [3, 3, 0.25, 8.81],
    [4, 4, 0.125, 6.46],
    [4, 4, 0.1875, 9.42],
    [4, 4, 0.25, 12.21],
    [5, 5, 0.1875, 11.97],
    [5, 5, 0.25, 15.62],
    [6, 6, 0.1875, 14.53],
    [6, 6, 0.25, 19.02],
    [4, 2, 0.125, 4.75],
    [4, 2, 0.1875, 6.87],
    [6, 4, 0.1875, 11.97],
    [6, 4, 0.25, 15.62],
  ]),
  ...usPipe([
    ['1 1/2', 1.9, 0.145, 2.72],
    ['2', 2.375, 0.154, 3.66],
    ['2 1/2', 2.875, 0.203, 5.8],
    ['3', 3.5, 0.216, 7.58],
    ['4', 4.5, 0.237, 10.8],
    ['6', 6.625, 0.28, 19],
  ]),
  ...usAngle([
    [2, 0.125, 1.65],
    [2, 0.1875, 2.44],
    [2, 0.25, 3.19],
    [3, 0.1875, 3.71],
    [3, 0.25, 4.9],
    [4, 0.25, 6.6],
    [4, 0.375, 9.8],
  ]),
  ...usRolled(
    'channel',
    [
      ['C3×4.1', 3, 1.41, 0.17, 0.273, 4.1],
      ['C4×5.4', 4, 1.58, 0.184, 0.296, 5.4],
      ['C5×6.7', 5, 1.75, 0.19, 0.32, 6.7],
      ['C6×8.2', 6, 1.92, 0.2, 0.343, 8.2],
      ['C8×11.5', 8, 2.26, 0.22, 0.39, 11.5],
      ['C10×15.3', 10, 2.6, 0.24, 0.436, 15.3],
    ],
    { en: 'Channel', ru: 'Швеллер' },
  ),
  ...usRolled(
    'beam',
    [
      ['W6×9', 5.9, 3.94, 0.17, 0.215, 9],
      ['W6×15', 5.99, 5.99, 0.23, 0.26, 15],
      ['W8×10', 7.89, 3.94, 0.17, 0.205, 10],
      ['W8×18', 8.14, 5.25, 0.23, 0.33, 18],
      ['W8×31', 8, 8, 0.285, 0.435, 31],
      ['W10×12', 9.87, 3.96, 0.19, 0.21, 12],
      ['W10×22', 10.2, 5.75, 0.24, 0.36, 22],
      ['W12×14', 11.9, 3.97, 0.2, 0.225, 14],
      ['W12×26', 12.2, 6.49, 0.23, 0.38, 26],
    ],
    { en: 'Beam', ru: 'Балка' },
  ),
  ...usFlat([
    [2, 0.25],
    [3, 0.25],
    [4, 0.375],
  ]),
  sheet('na-steel-18', 8 * FOOT, 4 * FOOT, inches(1 / 8)),
  sheet('na-steel-14', 8 * FOOT, 4 * FOOT, inches(1 / 4)),
  sheet('na-steel-38', 8 * FOOT, 4 * FOOT, inches(3 / 8)),
];

const AS1163 = 'AS/NZS 1163';
const AS3679 = 'AS/NZS 3679.1';
const M8 = [8000];

export const AU_STEEL: readonly Material[] = [
  ...tubes(
    [
      [50, 50, 3, 4.43],
      [65, 65, 3, 5.84],
      [75, 75, 3, 6.78],
      [75, 75, 4, 8.92],
      [89, 89, 3.5, 9.4],
      [89, 89, 5, 13.2],
      [100, 100, 3, 9.14],
      [100, 100, 4, 12.1],
      [100, 100, 5, 14.9],
      [125, 125, 4, 15.2],
      [125, 125, 5, 18.8],
      [150, 150, 5, 22.8],
      [150, 150, 6, 27.1],
      [50, 25, 2.5, 2.75],
      [75, 50, 3, 5.6],
      [100, 50, 3, 6.78],
      [100, 50, 4, 8.92],
      [150, 50, 4, 12.1],
    ],
    'au',
    AS1163,
    TUBE,
    M8,
  ),
  ...pipes(
    [
      [48.3, 3.2, 3.56],
      [60.3, 3.6, 5.03],
      [88.9, 4, 8.38],
      [114.3, 4.5, 12.2],
    ],
    'au',
    AS1163,
    [6500],
  ),
  ...angles(
    [
      [50, 5, 3.68],
      [65, 5, 4.93],
      [75, 6, 6.85],
      [90, 8, 10.6],
      [100, 8, 12.2],
    ],
    'au',
    AS3679,
    [9000],
  ),
  ...rolled(
    'channel',
    [
      ['75 PFC', 75, 40, 3.8, 6.1, 5.92],
      ['100 PFC', 100, 50, 4.2, 6.7, 8.33],
      ['150 PFC', 150, 75, 6, 9.5, 17.7],
      ['200 PFC', 200, 75, 6, 12, 22.9],
    ],
    'au',
    { en: 'Channel', ru: 'Швеллер' },
    AS3679,
    [9000, 12_000],
  ),
  ...flats(
    [
      [40, 5],
      [50, 6],
      [75, 10],
    ],
    'au',
    AS3679,
  ),
  sheet('au-steel-3', 2400, 1200, 3),
  sheet('au-steel-6', 2400, 1200, 6),
  sheet('au-steel-10', 2400, 1200, 10),
];

import { FOOT, FT2, INCH, inches } from '@buildkit/geometry/units';
import { triedWindow, type FrameId, type GlazingId, type SpacerId, type StuffId } from '@buildkit/physics';
import type {
  BlockMaterial,
  BulkMaterial,
  Material,
  RollMaterial,
  SheetMaterial,
  SlabMaterial,
  StickMaterial,
  UnitMaterial,
} from '../materials';
import type { BuiltInId } from './types';

/**
 * What the walls, floors and foundations of a warm house are made of besides their frame: insulation,
 * films, boards, blocks, concrete, windows, pipes. Sizes are usual shop sizes: ask the supplier.
 */
const typical = { basis: 'typical' } as const;

const slab = (
  id: string,
  en: string,
  ru: string,
  stuff: StuffId,
  thickness: number,
  [length, width]: readonly [number, number] = [1200, 600],
): SlabMaterial =>
  // prettier-ignore
  ({ id: `${id}-${thickness}`, kind: 'slab', label: { en, ru }, stuff, length, width, thickness, ...typical });
const slabs = (id: string, en: string, ru: string, stuff: StuffId, sizes: readonly number[], face?: readonly [number, number]) =>
  sizes.map((t) => slab(id, en, ru, stuff, t, face));
const roll = (id: string, en: string, ru: string, stuff: StuffId, area: number, thickness: number): RollMaterial => ({
  id,
  kind: 'roll',
  label: { en, ru },
  stuff,
  area,
  unit: 'roll',
  thickness,
  ...typical,
});
const board = (id: string, en: string, ru: string, stuff: StuffId, length: number, width: number, thickness: number): SheetMaterial => ({
  id,
  kind: 'sheet',
  label: { en, ru },
  stuff,
  length,
  width,
  thickness,
  ...typical,
});
const bulk = (id: string, en: string, ru: string, stuff: StuffId, layers: readonly number[]): BulkMaterial => ({
  id,
  kind: 'bulk',
  label: { en, ru },
  stuff,
  layers,
  ...typical,
});
const block = (
  id: string,
  en: string,
  ru: string,
  stuff: StuffId,
  [length, width, height]: readonly [number, number, number],
  joint: number,
  walls: readonly number[] = [width],
  source?: string,
): BlockMaterial =>
  // prettier-ignore
  ({ id, kind: 'block', label: { en, ru }, stuff, length, width, height, joint, walls, ...(source ? { basis: 'standard', source } : typical) });
const unit = (id: string, opening: 'window' | 'door', en: string, ru: string, u: number, g: number): UnitMaterial => ({
  id,
  kind: 'unit',
  label: { en, ru },
  opening,
  thickness: 70,
  u,
  g,
  ...typical,
});
const window = (id: string, en: string, ru: string, glass: GlazingId, frame: FrameId, spacer: SpacerId): UnitMaterial => {
  const build = { glass, frame, spacer };
  const { u, g } = triedWindow(build);
  return { ...unit(id, 'window', en, ru, Math.round(u * 100) / 100, Math.round(g * 100) / 100), build };
};
const round = (id: string, en: string, ru: string, d: number, stock: readonly number[], more: Partial<StickMaterial>): StickMaterial => ({
  id,
  kind: 'stick',
  label: { en, ru },
  width: d,
  height: d,
  profile: { shape: 'round' },
  stock,
  ...typical,
  ...more,
});
const rebar = (d: number, stock: number) => round(`x-rebar-${d}`, 'Reinforcing bar', 'Арматура', d, [stock], { substance: 'steel' });
const pipe = (id: string, en: string, ru: string, d: number, wall: number, metres: readonly number[]) =>
  round(id, en, ru, d, metres.map((m) => m * 1000), { profile: { shape: 'pipe', wall }, substance: 'plastic', coil: true }); // prettier-ignore
/** What is left of one length goes on in the next. */
const duct = (id: string, d: number, stock: number, wall: number) =>
  round(id, 'Round duct', 'Воздуховод круглый', d, [stock], { profile: { shape: 'pipe', wall }, substance: 'steel', coil: true });
/** Ø of round ducts that are sold, mm. */
export const DUCTS = { metric: [100, 125, 160, 200, 250, 315], inches: [4, 5, 6, 7, 8, 10, 12].map(inches) } as const;

/** Sold much alike everywhere. */
const EVERYWHERE: readonly Material[] = [
  bulk('x-concrete', 'Concrete C20/25', 'Бетон B25', 'concrete', [100, 150, 200]),
  bulk('x-gravel', 'Crushed stone', 'Щебень', 'gravel', [200, 300, 400]),
  bulk('x-sand', 'Sand', 'Песок', 'gravel', [200, 300]),
  bulk('x-cellulose', 'Blown cellulose', 'Эковата', 'cellulose', [150, 200, 300, 400]),
  bulk('x-leca', 'Expanded clay, loose', 'Керамзит', 'leca', [200, 300, 400]),
  bulk('x-foam', 'Closed-cell spray foam', 'Напыляемый ППУ', 'foam', [50, 100, 150]),
  bulk('x-screed', 'Cement screed', 'Стяжка цементная', 'mortar', [50, 70]),
  bulk('x-render', 'Cement render', 'Штукатурка цементная', 'mortar', [10, 20]),
  bulk('x-plaster', 'Lime plaster', 'Штукатурка известковая', 'lime', [10, 15, 20]),
  window('x-window-plain', 'Window, 2 panes, plain glass', 'Окно, 2 стекла, обычные', 'double', 'plastic', 'aluminium'),
  window('x-window-2', 'Window, 2 panes, warm glass', 'Окно, 2 стекла, тёплое', 'doubleWarm', 'plastic', 'aluminium'),
  window('x-window-3', 'Window, 3 panes, warm glass', 'Окно, 3 стекла, тёплое', 'tripleWarm', 'plastic', 'warm'),
  window('x-window-best', 'Window, 3 panes, warmest frame', 'Окно, 3 стекла, самая тёплая рама', 'tripleBest', 'plasticWarm', 'warm'),
  window('x-window-wood', 'Wooden window, 3 panes, warm glass', 'Окно деревянное, 3 стекла, тёплое', 'tripleBest', 'wood', 'warm'),
  window(
    'x-window-alu',
    'Aluminium window, 2 panes, warm glass',
    'Окно алюминиевое, 2 стекла, тёплое',
    'doubleWarm',
    'aluminium',
    'aluminium',
  ),
  unit('x-door', 'door', 'Insulated entrance door', 'Дверь входная утеплённая', 1.3, 0),
  unit('x-door-best', 'door', 'Entrance door for warm houses', 'Дверь входная, тёплая', 0.9, 0),
  pipe('x-pex-16', 'Floor heating pipe PEX', 'Труба тёплого пола PEX', 16, 2, [100, 200, 600]),
  pipe('x-pe-32', 'Ground loop pipe PE', 'Труба геотермальная ПНД', 32, 3, [100, 200, 300, 400]),
  pipe('x-pe-40', 'Ground loop pipe PE', 'Труба геотермальная ПНД', 40, 3.7, [100, 200, 300, 400]),
  pipe('x-drain-110', 'Drainage pipe', 'Труба дренажная', 110, 5, [50]),
  ...DUCTS.metric.map((d) => duct(`x-duct-${d}`, d, 3000, 0.5)),
];

const METRIC: readonly Material[] = [
  ...slabs('x-wool-cross', 'Mineral wool slab', 'Минвата, плита', 'wool', [50]),
  ...slabs('x-facade', 'Facade mineral wool', 'Минвата фасадная', 'woolFirm', [50, 100, 150]),
  ...slabs('x-eps', 'EPS foam board', 'Пенополистирол ППС', 'eps', [50, 100]),
  ...slabs('x-eps-grey', 'EPS with graphite', 'Пенополистирол с графитом', 'epsGrey', [50, 100, 150]),
  ...slabs('x-xps', 'XPS foam board', 'Пенополистирол XPS', 'xps', [50, 100], [1185, 585]),
  ...slabs('x-pir', 'PIR board, foil faced', 'ПИР-плита, фольга', 'pir', [50, 100]),
  ...slabs('x-hemp', 'Hemp or flax mat', 'Льняные маты', 'hemp', [50, 100]),
  ...slabs('x-woodwool', 'Flexible wood fibre', 'Гибкая древесная вата', 'woodWool', [50, 100, 160]),
  ...slabs('x-foamglass', 'Foam glass', 'Пеностекло', 'foamGlass', [50, 100], [600, 450]),
  slab('x-woodfibre', 'Wood fibre board', 'Плита древесноволокнистая', 'woodFibre', 60),
  roll('x-vapour', 'Vapour barrier film 200 µm', 'Пароизоляция 200 мкм', 'vapourBarrier', 75, 0.2),
  roll('x-vapour-smart', 'Smart vapour membrane', 'Пароизоляция переменная', 'vapourSmart', 75, 0.3),
  roll('x-windproof', 'Wind barrier membrane', 'Мембрана ветрозащитная', 'windproof', 75, 0.5),
  roll('x-bitumen', 'Bitumen waterproofing', 'Гидроизоляция рулонная', 'bitumen', 10, 3),
  roll('x-geotextile', 'Geotextile', 'Геотекстиль', 'geotextile', 100, 1),
  board('x-gypsum-12.5', 'Plasterboard', 'Гипсокартон', 'gypsum', 2500, 1200, 12.5),
  board('x-boards-20', 'Board cladding', 'Обшивка доской', 'softwood', 6000, 140, 20),
  board('x-lining-14', 'Tongue and groove lining', 'Вагонка', 'softwood', 3000, 90, 14),
  board('x-floor-28', 'Floor boards', 'Доска пола', 'softwood', 6000, 135, 28),
  round('x-log-200', 'Log, turned', 'Бревно оцилиндрованное', 200, [3000, 4000, 6000], {}),
  round('x-log-240', 'Log, turned', 'Бревно оцилиндрованное', 240, [3000, 4000, 6000], {}),
  { id: 'x-glulam-160x185', kind: 'stick', label: { en: 'Glued wall timber', ru: 'Брус клееный' }, width: 160, height: 185, stock: [6000, 12_000], ...typical }, // prettier-ignore
  { id: 'x-glulam-200x185', kind: 'stick', label: { en: 'Glued wall timber', ru: 'Брус клееный' }, width: 200, height: 185, stock: [6000, 12_000], ...typical }, // prettier-ignore
  block('x-stone', 'Limestone, rubble', 'Бутовый камень, известняк', 'stone', [400, 200, 200], 20, [400, 500, 600]),
  rebar(8, 11_700),
  rebar(12, 11_700),
];

const lintel = (id: string, width: number, height: number, stock: readonly number[], source?: string): StickMaterial => ({
  id,
  kind: 'stick',
  label: { en: 'Concrete lintel', ru: 'Перемычка железобетонная' },
  width,
  height,
  substance: 'concrete',
  stock,
  ...(source ? { basis: 'standard', source } : typical),
});
const METRIC_LINTEL = lintel('x-lintel-100x140', 100, 140, [1200, 1500, 1800, 2100, 2400, 2700, 3000, 3600]);

const aac = (id: string, density: 400 | 500, widths: readonly number[], [length, height]: readonly [number, number] = [625, 250]) =>
  widths.map(
    (w) =>
    block(`${id}-${density}-${w}`, `Aerated concrete D${density}`, `Газобетон D${density}`, density === 400 ? 'aac400' : 'aac500', [length, w, height], 2), // prettier-ignore
  );
const ceramic = (id: string, widths: readonly number[], length: number, height: number) =>
  widths.map((w) => block(`${id}-${w}`, 'Large clay block', 'Керамический блок', 'ceramic', [length, w, height], 8));

const RU: readonly Material[] = [
  ...aac('ru-aac', 400, [200, 250, 300, 375, 400]),
  ...aac('ru-aac', 500, [200, 250, 300, 375, 400]),
  ...ceramic('ru-ceramic', [250, 380, 440, 510], 250, 219),
  block('ru-brick', 'Solid clay brick', 'Кирпич полнотелый', 'brick', [250, 120, 65], 10, [120, 250, 380, 510, 640], 'GOST 530-2012'),
  block('ru-brick-hollow', 'Hollow clay brick', 'Кирпич пустотелый', 'brickHollow', [250, 120, 65], 10, [120, 250, 380, 510, 640], 'GOST 530-2012'), // prettier-ignore
  block('ru-claydite', 'Expanded clay concrete block', 'Керамзитобетонный блок', 'claydite', [390, 190, 188], 10, [190, 390]),
  lintel('ru-lintel-120x140', 120, 140, [1030, 1290, 1550, 1940, 2200, 2460, 2720, 2980], 'GOST 948-2016'),
];
const EU: readonly Material[] = [
  ...aac('eu-aac', 400, [240, 300, 365, 425], [599, 249]),
  ...ceramic('eu-ceramic', [240, 300, 365, 425], 248, 249),
  block('eu-brick', 'Clay brick NF', 'Кирпич NF', 'brick', [240, 115, 71], 10, [115, 240, 365, 490]),
  METRIC_LINTEL,
];
const UK: readonly Material[] = [
  ...aac('uk-aac', 500, [100, 140, 215], [440, 215]),
  block('uk-brick', 'Clay brick', 'Кирпич', 'brick', [215, 102.5, 65], 10, [102.5, 215, 327.5]),
  METRIC_LINTEL,
];
const AU: readonly Material[] = [
  ...aac('au-aac', 500, [200, 250, 300], [600, 200]),
  block('au-brick', 'Clay brick', 'Кирпич', 'brick', [230, 110, 76], 10, [110, 230, 350]),
  METRIC_LINTEL,
];

/** Sold by the size in its name, which is not quite its own. */
const named = <M extends Material>(m: M): M => ({ ...m, sized: true });
const SHEET = [8 * FOOT, 4 * FOOT] as const;
/** What a block of 8 and of 16 inches measures without its joint. */
const [NEAR_8, NEAR_16] = [inches(7.625), inches(15.625)];
const NA: readonly Material[] = [
  ...slabs('na-xps', 'XPS foam board', 'Пенополистирол XPS', 'xps', [1, 2].map(inches), SHEET),
  ...slabs('na-eps', 'EPS foam board', 'Пенополистирол EPS', 'eps', [2, 4].map(inches), SHEET),
  ...slabs('na-polyiso', 'Polyiso board, foil faced', 'ПИР-плита, фольга', 'pir', [1, 2].map(inches), SHEET),
  ...slabs('na-rock', 'Rigid mineral wool', 'Минвата жёсткая', 'woolFirm', [1.5, 2, 3].map(inches), [4 * FOOT, 2 * FOOT]),
  roll('na-poly', 'Polyethylene 6 mil', 'Плёнка полиэтиленовая 6 mil', 'vapourBarrier', 1000 * FT2, inches(0.006)),
  roll('na-smart', 'Smart vapor retarder', 'Пароизоляция переменная', 'vapourSmart', 1000 * FT2, inches(0.012)),
  roll('na-wrap', 'Housewrap', 'Мембрана ветрозащитная', 'windproof', 900 * FT2, inches(0.012)),
  roll('na-dampproof', 'Waterproofing membrane', 'Гидроизоляция рулонная', 'bitumen', 225 * FT2, inches(0.06)),
  roll('na-geotextile', 'Geotextile', 'Геотекстиль', 'geotextile', 1200 * FT2, inches(0.04)),
  named(board('na-drywall', 'Drywall 1/2", 4×8 ft', 'Гипсокартон 1/2", 4×8 футов', 'gypsum', 8 * FOOT, 4 * FOOT, inches(1 / 2))),
  board('na-siding', 'Board siding', 'Обшивка доской', 'softwood', 16 * FOOT, inches(5.5), inches(0.75)),
  board('na-floor', 'Strip flooring', 'Доска пола', 'softwood', 8 * FOOT, inches(3.25), inches(0.75)),
  round('na-log-8', 'Log, milled', 'Бревно оцилиндрованное', inches(8), [8, 12, 16].map((f) => f * FOOT), {}), // prettier-ignore
  round('na-log-10', 'Log, milled', 'Бревно оцилиндрованное', inches(10), [8, 12, 16].map((f) => f * FOOT), {}), // prettier-ignore
  named(block('na-cmu-8', 'Concrete block 8×8×16"', 'Бетонный блок 8×8×16"', 'claydite', [NEAR_16, NEAR_8, NEAR_8], inches(3 / 8))),
  named(
    block('na-cmu-12', 'Concrete block 12×8×16"', 'Бетонный блок 12×8×16"', 'claydite', [NEAR_16, inches(11.625), NEAR_8], inches(3 / 8)),
  ),
  ...aac('na-aac', 500, [8, 10, 12].map(inches), [2 * FOOT, inches(8)]),
  block('na-brick', 'Modular brick', 'Кирпич modular', 'brick', [NEAR_8, inches(3.625), inches(2.25)], inches(3 / 8), [
    inches(3.625),
    NEAR_8,
  ]),
  lintel('na-lintel-8', NEAR_8, NEAR_8, [4, 5, 6, 7, 8, 10].map((f) => f * FOOT)), // prettier-ignore
  ...DUCTS.inches.map((d) => duct(`na-duct-${Math.round(d / INCH)}`, d, 5 * FOOT, inches(0.018))),
  round('na-rebar-3', 'Rebar #3', 'Арматура #3', inches(3 / 8), [20 * FOOT], { substance: 'steel' }),
  round('na-rebar-4', 'Rebar #4', 'Арматура #4', inches(1 / 2), [20 * FOOT], { substance: 'steel' }),
];

const METRIC_ALL = [...EVERYWHERE, ...METRIC];
export const SHELL_MATERIALS: Readonly<Record<BuiltInId, readonly Material[]>> = {
  ru: [...METRIC_ALL, ...RU],
  eu: [...METRIC_ALL, ...EU],
  uk: [...METRIC_ALL, ...UK],
  au: [...METRIC_ALL, ...AU],
  us: [...EVERYWHERE, ...NA],
  ca: [...EVERYWHERE, ...NA],
};

/** What layers begin with. */
export interface ShellDefaults {
  readonly vapour: string;
  /** In its place where summers are damp: lets water out when it is wet. */
  readonly smart: string;
  readonly windproof: string;
  /** Under a slab, and on top of a plinth. */
  readonly film: string;
  readonly damp: string;
  readonly textile: string;
  /** What the room sees, and the street. */
  readonly lining: string;
  readonly cladding: string;
  /** What one walks on. */
  readonly floor: string;
  readonly plaster: string;
  readonly render: string;
  /** Battens of walls and ceilings. */
  readonly furring: string;
  /** Insulation: soft between battens, firm on a wall, and under a slab. */
  readonly soft: string;
  readonly firm: string;
  /** Under rafters and joists, where there is little room; and loose, on top of a ceiling. */
  readonly thin: string;
  readonly loose: string;
  readonly foam: string;
  readonly skirt: string;
  readonly concrete: string;
  readonly cushion: string;
  readonly mesh: string;
  readonly bars: string;
  readonly pipe: string;
  readonly drain: string;
  readonly window: string;
  readonly door: string;
  readonly log: string;
  readonly block: string;
  readonly thick: number;
  readonly lintel: string;
  /** The low wall of a Finnish foundation. */
  readonly stem: string;
  readonly stemWidth: number;
  /** In the ground. */
  readonly loop: string;
}
const METRIC_DEFAULTS = {
  vapour: 'x-vapour',
  smart: 'x-vapour-smart',
  windproof: 'x-windproof',
  film: 'x-vapour',
  damp: 'x-bitumen',
  textile: 'x-geotextile',
  lining: 'x-gypsum-12.5',
  cladding: 'x-boards-20',
  floor: 'x-floor-28',
  plaster: 'x-plaster',
  render: 'x-render',
  soft: 'x-wool-cross-50',
  firm: 'x-facade-100',
  thin: 'x-pir-50',
  loose: 'x-cellulose',
  foam: 'x-eps-100',
  skirt: 'x-xps-50',
  concrete: 'x-concrete',
  cushion: 'x-gravel',
  mesh: 'x-rebar-8',
  bars: 'x-rebar-12',
  pipe: 'x-pex-16',
  drain: 'x-drain-110',
  window: 'x-window-3',
  door: 'x-door',
  lintel: 'x-lintel-100x140',
  loop: 'x-pe-40',
} as const;
const NA_DEFAULTS: ShellDefaults = {
  ...METRIC_DEFAULTS,
  vapour: 'na-poly',
  smart: 'na-smart',
  windproof: 'na-wrap',
  film: 'na-poly',
  damp: 'na-dampproof',
  textile: 'na-geotextile',
  lining: 'na-drywall',
  cladding: 'na-siding',
  floor: 'na-floor',
  furring: 'na-1x4',
  soft: 'na-rock-38.1',
  firm: 'na-rock-50.8',
  thin: 'na-polyiso-50.8',
  foam: 'na-eps-101.6',
  skirt: 'na-xps-50.8',
  mesh: 'na-rebar-3',
  bars: 'na-rebar-4',
  window: 'x-window-2',
  log: 'na-log-10',
  block: 'na-aac-500-304.8',
  thick: inches(12),
  lintel: 'na-lintel-8',
  stem: 'na-cmu-8',
  stemWidth: NEAR_8,
};
export const SHELL_DEFAULTS: Readonly<Record<BuiltInId, ShellDefaults>> = {
  ru: { ...METRIC_DEFAULTS, furring: 'ru-50x50', log: 'ru-200x200', block: 'ru-aac-400-375', thick: 375, lintel: 'ru-lintel-120x140', stem: 'ru-claydite', stemWidth: 390 }, // prettier-ignore
  eu: { ...METRIC_DEFAULTS, furring: 'eu-batten-30x50', log: 'x-glulam-200x185', block: 'eu-aac-400-365', thick: 365, stem: 'eu-ceramic-300', stemWidth: 300 }, // prettier-ignore
  uk: { ...METRIC_DEFAULTS, furring: 'uk-batten-25x50', log: 'x-glulam-200x185', block: 'uk-aac-500-215', thick: 215, stem: 'uk-aac-500-215', stemWidth: 215 }, // prettier-ignore
  au: { ...METRIC_DEFAULTS, furring: 'au-70x35', log: 'x-glulam-200x185', block: 'au-aac-500-200', thick: 200, stem: 'au-aac-500-200', stemWidth: 200 }, // prettier-ignore
  us: NA_DEFAULTS,
  ca: { ...NA_DEFAULTS, window: 'x-window-3' },
};

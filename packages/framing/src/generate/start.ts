import { leastDepth, SP31 } from '@buildkit/norms';
import { CONTAINER_TYPES, type ContainerType } from '@buildkit/pile-field';
import { inches } from '@buildkit/geometry/units';
import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import { boundsOf, itemPoints } from '../model/geometry';
import { groundOf } from '../model/ground';
import { containerKind, FITTING } from '../materials/iso-container';
import { isPileMaterial, isWood, stuffOf, substanceOf, type Material, type SheetMaterial } from '../materials/materials';
import type { Box, Footprint, FramingModel, Item, Made } from '../model/model';
import { presetOf } from '../materials/presets';
import { frostAt } from '../strength';
import type { LengthUnits } from '../materials/units';
import { containerBox, footprintOf, type ContainerHeight } from './container';
import { MIN_POST_WIDTH, type PileUnder } from './fixings';
import { PILE_EDGE, spread } from './layout';
import type { PileFieldSpec } from './piles';
import type { RoofSpec } from './roof';
import type { HouseSpec, Opening } from './walls';

/** What roofs, houses and piles are like until somebody says more: usual sizes of the project's preset. */

type Find = (id: string) => Material | undefined;

/** Where the next thing goes: to the right of everything drawn, 2 m clear. */
export function freeSpot(items: readonly Item[], find: Find): Vec3 {
  const b = boundsOf(items.flatMap((i) => [...itemPoints(i, find)]));
  return vec(b ? Math.ceil((b.max.x + 2000) / 100) * 100 : 0, 0, 0);
}

/** A starting value in round numbers: as given in millimetres, to the nearest half foot otherwise. */
export const roundFor = (units: LengthUnits) => (mm: number) => (units === 'mm' ? mm : Math.round(mm / 152.4) * 152.4);

/** Side of the plate usually welded to the head of a screw pile, mm. */
export const PILE_CAP: Readonly<Record<LengthUnits, number>> = { mm: 250, ftin: inches(10) };

/** The shortest length this pile is made in that is not under `least`. */
export const pileLength = (m: Material | undefined, least: number): number =>
  isPileMaterial(m) ? (m.stock.find((l) => l >= least - 1) ?? m.stock.at(-1)!) : least;

const USUAL_PILE = 2500;
const BELOW_FROST = 200; // mm

/** How deep a pile has to go here, mm: below the frost, and as deep as its blade asks for; null until the soil is known. */
export function pileDepth(model: Pick<FramingModel, 'site'>, m: Material | undefined): number | null {
  const { site } = model;
  if (!site?.soil || site.soil === 'bad' || !isPileMaterial(m)) return null;
  const frost = frostAt(site);
  const blade = m.pile?.helix?.diameter;
  return Math.max(frost === null ? 0 : frost * 1000 + BELOW_FROST, blade ? leastDepth(site.soil, blade) : 0);
}

/** Steel piles get a plate for the post; the others are drawn as they are. */
export const takesCap = (m: Material | undefined): boolean => isPileMaterial(m) && substanceOf(m) === 'steel';

/** A pile under a post, long enough for the frost and the soil here; `above`: how far its head is over the ground, mm. */
export function pileUnder(model: Pick<FramingModel, 'site' | 'preset'>, find: Find, material: string, above = 0): PileUnder {
  const m = find(material);
  const deep = pileDepth(model, m) ?? 0;
  return {
    material,
    length: pileLength(m, Math.max(USUAL_PILE, deep && deep + Math.max(0, above))),
    cap: takesCap(m) ? PILE_CAP[presetOf(model.preset).units] : null,
  };
}

/** A post wide enough for a clamp's plate: the preset's own if it is, else the nearest that is, timber first. */
function longPost(materials: readonly Material[], usual: string): string {
  const fits = materials.filter((m) => m.kind === 'stick' && !m.pile && m.width >= MIN_POST_WIDTH && m.height >= MIN_POST_WIDTH);
  const square = fits.filter((m) => m.kind === 'stick' && (isWood(m) || m.profile?.shape === 'tube') && m.width === m.height);
  return (fits.find((m) => m.id === usual) ?? square.find(isWood) ?? square[0] ?? fits[0])?.id ?? usual;
}

/** What is chosen about a roof; what it stands on, and how it fits there, comes from `roofOn`. */
export type RoofChoice = Omit<RoofSpec, 'base' | 'ground' | 'mount'> & {
  /** How a roof is held to a container, and the posts beside it. */
  readonly mountBy: 'posts' | 'top';
  readonly longPost: string;
};

export function usualRoof(model: Pick<FramingModel, 'preset' | 'site'>, find: Find): RoofChoice {
  const { defaults: d, units, materials } = presetOf(model.preset);
  const round = roundFor(units);
  return {
    shape: 'canopy',
    pitch: 10,
    raise: 0,
    fall: 'back',
    canopySpan: 2438, // equal to the span over the container
    inset: null,
    eaves: round(300),
    sides: round(300),
    right: null,
    rafter: d.rafter,
    rafterSpacing: d.rafterSpacing,
    rafterRun: 'continuous',
    beam: d.beam,
    post: d.post,
    postSpacing: round(2100),
    mountBy: 'top',
    longPost: longPost(materials, d.post),
    piles: pileUnder(model, find, d.pile),
    ridge: d.rafter,
    tie: d.rafter,
    counterBatten: d.counterBatten,
    batten: d.batten,
    battenSpacing: d.battenSpacing,
    sheathing: null,
    membrane: d.membrane,
    insulation: null,
    fascia: d.fascia,
    covering: d.covering,
  };
}

/** Something a roof can go on. */
export interface RoofBase {
  /** Id of the container or of the group. */
  readonly key: string;
  readonly name: string;
  readonly footprint: Footprint;
  readonly isBox?: boolean;
  /** An ISO container along X: its corner fittings take clamps. */
  readonly clampable?: boolean;
}

const boxBase = (b: Box): RoofBase => ({
  key: b.id,
  name: b.name,
  isBox: true,
  footprint: footprintOf(b),
  clampable: containerKind(b)?.turned === false,
});

/** What of a model can carry a roof; things of one name are numbered. */
export function roofBases(model: Pick<FramingModel, 'items' | 'groups'>): RoofBase[] {
  const count = new Map<string, number>();
  const boxes = model.items.flatMap((i): RoofBase[] => {
    if (i.kind !== 'box') return [];
    const n = (count.get(i.name) ?? 0) + 1;
    count.set(i.name, n);
    return [{ ...boxBase(i), name: n > 1 ? `${i.name} (${n})` : i.name }];
  });
  return [...boxes, ...model.groups.flatMap((g) => (g.footprint ? [{ key: g.id, name: g.name, footprint: g.footprint }] : []))];
}

/** The one container or house that picked things are, or belong to, or stand on as its roof; null when it is not clear. */
export function baseAmong(model: Pick<FramingModel, 'items' | 'groups'>, picked: readonly string[]): RoofBase | null {
  const ids = new Set(picked);
  const groups = new Set(model.items.flatMap((i) => (ids.has(i.id) && i.group ? [i.group] : [])));
  const under = model.groups.flatMap((g) => (groups.has(g.id) && g.made?.by === 'roof' ? [g.made.with.on] : []));
  const found = roofBases(model).filter((b) => ids.has(b.key) || groups.has(b.key) || under.includes(b.key));
  return found.length === 1 ? found[0]! : null;
}

/** What a new roof goes on when nobody says: what is picked, else the only thing that has none yet; null when it has to be asked. */
export function nextBase(model: Pick<FramingModel, 'items' | 'groups'>, picked: readonly string[]): RoofBase | null {
  const all = roofBases(model);
  const bare = all.filter((b) => !model.groups.some((g) => g.made?.by === 'roof' && g.made.with.on === b.key));
  return baseAmong(model, picked) ?? (all.length === 1 ? all[0]! : bare.length === 1 ? bare[0]! : null);
}

/** What new piles go under when nobody says: what is picked, else the only container that is off the ground with nothing under it. */
export function nextToCarry(model: Pick<FramingModel, 'items' | 'groups' | 'land'>, picked: readonly string[]): RoofBase | null {
  const ground = groundOf(model);
  const heads = model.items.flatMap((i) => (i.kind === 'member' && i.role === 'pile' ? [i.start.z > i.end.z ? i.start : i.end] : []));
  const inAir = roofBases(model).filter(({ isBox, footprint: { origin: o, length, width } }) => {
    const isOver = (p: Vec3) => p.x > o.x && p.x < o.x + length && p.y > o.y && p.y < o.y + width;
    return isBox && o.z > ground(o.x, o.y) + 1 && !heads.some(isOver);
  });
  return baseAmong(model, picked) ?? (inAir.length === 1 ? inAir[0]! : null);
}

/** Containers that could be added to carry a roof. */
export const newBases = (at: Vec3): (RoofBase & { readonly type: ContainerType; readonly height: ContainerHeight })[] =>
  CONTAINER_TYPES.flatMap((type) =>
    (['standard', 'high'] as const).map((height) => ({
      ...boxBase(containerBox(`new:${type}-${height}`, type, height, at)),
      type,
      height,
    })),
  );

/** What a roof goes on, by its key, name or one of `newBases`, with the model it is in: a new container is put in first. */
export function baseFor(
  model: FramingModel,
  find: Find,
  on: string,
  id: () => string,
): { readonly model: FramingModel; readonly base: RoofBase } | null {
  const there = roofBases(model).find((b) => b.key === on || b.name === on);
  if (there) return { model, base: there };
  const spot = freeSpot(model.items, find);
  const fresh = newBases(spot).find((b) => b.key === on);
  if (!fresh) return null;
  const box = containerBox(id(), fresh.type, fresh.height, spot);
  return { model: { ...model, items: [...model.items, box] }, base: boxBase(box) };
}

/** The roof as chosen, on something; `ground`: where its posts end, the usual place when left out. */
export function roofOn(base: RoofBase, choice: RoofChoice, ground?: number | null): RoofSpec {
  const { mountBy: by, longPost: long, ...plain } = choice;
  const bottom = base.footprint.origin.z;
  const beside = !!base.clampable && by === 'posts';
  return {
    ...plain,
    base: base.footprint,
    // a container set up on piles stands above the ground
    ground: ground ?? (base.clampable ? Math.min(0, bottom) : bottom),
    ...(base.clampable ? { mount: { by, bottom }, beam: choice.beam ?? long } : {}),
    ...(beside ? { post: long } : {}),
  };
}

export type HouseChoice = Omit<HouseSpec, 'origin'>;

export function usualHouse(model: Pick<FramingModel, 'preset'>): HouseChoice {
  const { defaults: d, units } = presetOf(model.preset);
  const round = roundFor(units);
  const opening = (o: Opening): Opening => ({
    ...o,
    offset: round(o.offset),
    width: round(o.width),
    height: round(o.height),
    sill: round(o.sill),
  });
  return {
    length: round(6000),
    width: round(4000),
    height: round(2700),
    stud: d.stud,
    studSpacing: d.studSpacing,
    plate: d.plate,
    topPlates: 2,
    header: d.header,
    openings: [
      opening({ id: 'door', wall: 'front', kind: 'door', offset: 1000, width: 1000, height: 2100, sill: 0 }),
      opening({ id: 'window', wall: 'front', kind: 'window', offset: 3300, width: 1500, height: 1200, sill: 900 }),
    ],
    sheathing: d.sheathing,
    insulation: d.insulation,
    joist: null,
    joistSpacing: d.joistSpacing,
    subfloor: null,
  };
}

/** What bears a house between its corners, where it is asked for: boards side by side over piles, and the line along its middle. */
export type HouseLines = Required<Pick<HouseSpec, 'middle' | 'beam' | 'beams' | 'post' | 'girders' | 'bay' | 'rims'>>;
/** The usual one: a beam as high as the joists that end at it, and no wider than its posts. How many boards hold is for the verdict to say. */
export function usualLines(model: Pick<FramingModel, 'preset'>, find: Find): HouseLines {
  const { defaults: d, units } = presetOf(model.preset);
  const wide = (id: string) => {
    const m = find(id);
    return m?.kind === 'stick' ? m.width : 0;
  };
  const beams = Math.max(1, Math.min(3, Math.floor((wide(d.post) + 1) / wide(d.joist))));
  return { middle: true, beam: d.joist, beams, post: d.post, girders: 3, bay: roundFor(units)(2000), rims: 2 };
}

/** Boards that lie right on joists: the thinnest of the usual kind that does not give way between them, or the thickest there is. */
export function floorBoards(model: Pick<FramingModel, 'preset'>, find: Find, spacing = 600): string {
  const { defaults: d, materials } = presetOf(model.preset);
  const usual = find(d.sheathing);
  const sheets = materials
    .filter((m): m is SheetMaterial => m.kind === 'sheet' && !!usual && stuffOf(m) === stuffOf(usual))
    .sort((a, b) => a.thickness - b.thickness);
  const least = SP31.subfloor.value.find(([apart]) => spacing <= apart)?.[1] ?? Infinity;
  return (sheets.find((m) => m.thickness >= least) ?? sheets.at(-1))?.id ?? d.sheathing;
}

/** A house with the line along its middle asked for: what it is made of, and boards on its joists that people can walk on. */
export const withLines = (model: Pick<FramingModel, 'preset'>, find: Find, house: Pick<HouseChoice, 'subfloor' | 'joistSpacing'>) => ({
  ...usualLines(model, find),
  ...(house.subfloor && { subfloor: floorBoards(model, find, house.joistSpacing) }),
});

/** Three by two piles, their heads a little over the ground; or under something: at its corners and evenly between them. */
export function usualPiles(
  model: Pick<FramingModel, 'items' | 'preset' | 'site' | 'land'>,
  find: Find,
  under: RoofBase | null = null,
): PileFieldSpec {
  const { defaults, units } = presetOf(model.preset);
  const round = roundFor(units);
  const ground = groundOf(model);
  if (under) {
    const { origin: o, length, width } = under.footprint;
    // a container bears at its corner fittings, a house at its edges
    const [x, y] = [under.clampable ? FITTING.x : PILE_EDGE, under.clampable ? FITTING.y : PILE_EDGE];
    const { piles } = under.footprint;
    const [stepX, columns] = spread(length - 2 * x, piles?.bay ?? PILE_STEP);
    const [stepY, rows] = piles ? [(width - 2 * y) / (piles.rows - 1), piles.rows] : spread(width - 2 * y, PILE_STEP);
    const above = Math.max(0, o.z - ground(o.x, o.y));
    return { ...pileUnder(model, find, defaults.pile, above), columns, rows, stepX, stepY, origin: vec(o.x + x, o.y + y, o.z) };
  }
  const spot = freeSpot(model.items, find);
  const above = round(300);
  return {
    ...pileUnder(model, find, defaults.pile, above),
    columns: 3,
    rows: 2,
    stepX: round(2000),
    stepY: round(2000),
    origin: { ...spot, z: above + Math.round(ground(spot.x, spot.y)) },
  };
}
/** The furthest that piles stand apart, mm. */
const PILE_STEP = 3000;

/** What makes a single slope lie the other way about, a canopy on the other side; null for what has no other side. */
export function otherSide({ by, with: w }: Made): Pick<Partial<RoofChoice>, 'canopySide' | 'fall'> | null {
  if (by !== 'roof' || w.shape === 'gable') return null;
  if (w.shape === 'mono') return { fall: w.fall === 'front' ? 'back' : 'front' };
  return { canopySide: w.canopySide === 'front' ? 'back' : 'front' };
}

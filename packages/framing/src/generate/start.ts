import { leastDepth, SP24, SP31 } from '@buildkit/norms';
import { inches } from '@buildkit/geometry/units';
import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import { boundsOf, itemPoints } from '../model/geometry';
import { after, moving } from '../model/pose';
import { groundOf } from '../model/ground';
import { FITTING } from '../materials/iso-container';
import { isPileMaterial, isWood, stuffOf, substanceOf, widthOfPile, type Material, type SheetMaterial } from '../materials/materials';
import type { FramingModel, Item } from '../model/model';
import { presetOf } from '../materials/presets';
import { frostAt } from '../strength';
import type { LengthUnits } from '../materials/units';
import type { Base } from './bases';
import { MIN_POST_WIDTH, type PileUnder, type Taken } from './fixings';
import { PILE_EDGE, spread } from './layout';
import type { PileFieldSpec } from './piles';
import { choicesAt, standingOn, type PlacedAs } from './place';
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
  const blade = m.pile.helix?.diameter;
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
export type RoofChoice = Omit<RoofSpec, 'base' | 'pose' | 'ground' | 'mount' | 'taken'> & {
  /** Where on the base, when not in its middle as it is made. */
  readonly place?: PlacedAs;
  /** How a roof is held to a container, and the posts beside it. */
  readonly mountBy: 'posts' | 'top';
  readonly longPost: string;
  /** From other piles to those of its posts at least, in widths of the wider one; as near as they come when left out. */
  readonly pilesApart?: number;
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
    pilesApart: SP24.apart.value,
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

/** The piles beside which posts along a container would stand, along its length; none of the group `own`. */
export function takenBeside({ items }: Pick<FramingModel, 'items'>, find: Find, base: Base, choice: RoofChoice, own: string): Taken | null {
  if (!base.clampable || choice.mountBy !== 'posts' || !choice.piles || !choice.pilesApart) return null;
  const { origin: o, length, width } = base.footprint;
  const wide = (id: string) => {
    const m = find(id);
    return m?.kind === 'stick' ? widthOfPile(m) : 0;
  };
  const isTurned = base.standing.pose.turn % 2 === 1;
  const under = items.flatMap((i) => {
    if (i.kind !== 'member' || i.role !== 'pile' || i.group === own) return [];
    const { x, y } = i.start;
    return x > o.x && x < o.x + length && y > o.y && y < o.y + width ? [{ at: isTurned ? y - o.y : x - o.x, wide: wide(i.material) }] : [];
  });
  if (!under.length) return null;
  return { at: under.map((p) => p.at), gap: choice.pilesApart * Math.max(wide(choice.piles.material), ...under.map((p) => p.wide)) };
}

/** The roof as chosen, on something; `ground`: where its posts end, the usual place when left out. */
export function roofOn(base: Base, choice: RoofChoice, ground?: number | null, taken: Taken | null = null): RoofSpec {
  const { mountBy: by, longPost: long, pilesApart: _, place, ...plain } = choice;
  const { footprint, standing } = base;
  const { length, width, pose } = standing;
  const bottom = footprint.origin.z;
  const beside = !!base.clampable && by === 'posts';
  return {
    ...plain,
    base: { ...footprint, origin: pose.by, length, width },
    pose: standingOn(standing, place),
    // a container set up on piles stands above the ground
    ground: ground ?? (base.clampable ? Math.min(0, bottom) : bottom),
    ...(base.clampable ? { mount: { by, bottom }, beam: choice.beam ?? long } : {}),
    ...(beside ? { post: long } : {}),
    ...(taken && { taken }),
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
  under: Base | null = null,
): PileFieldSpec {
  const { defaults, units } = presetOf(model.preset);
  const round = roundFor(units);
  const ground = groundOf(model);
  if (under) {
    const { origin: o } = under.footprint;
    const { pose, length, width } = under.standing;
    // a container bears at its corner fittings, a house at its edges
    const [x, y] = [under.clampable ? FITTING.x : PILE_EDGE, under.clampable ? FITTING.y : PILE_EDGE];
    const { piles } = under.footprint;
    const [stepX, columns] = spread(length - 2 * x, piles?.bay ?? PILE_STEP);
    const [stepY, rows] = piles ? [(width - 2 * y) / (piles.rows - 1), piles.rows] : spread(width - 2 * y, PILE_STEP);
    const above = Math.max(0, o.z - ground(o.x, o.y));
    return {
      ...pileUnder(model, find, defaults.pile, above),
      columns,
      rows,
      stepX,
      stepY,
      ...choicesAt(after(pose, moving(vec(x, y, 0)))),
    };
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

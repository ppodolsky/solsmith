import { frostBoards, isHotAndDamp, isTooWarmForFilm, weatherAt, type CodeId, type Weather } from '@buildkit/norms';
import { stuffOf, type Material, type SlabMaterial } from '../materials/materials';
import { presetOf, usualCode, type ShellDefaults } from '../materials/presets';
import type { FramingModel } from '../model/model';
import type { BaseKind, BaseSpec } from './base';
import type { Coat } from './coats';
import type { LoopKind, LoopSpec } from './loop';
import { roundFor, usualHouse, type HouseChoice } from './start';
import type { WallKind } from './walls';

/** The layers of a warm house until somebody says otherwise: what goes where, and how thick by the code of the place. */

type Find = (id: string) => Material | undefined;
type Where = Pick<FramingModel, 'preset' | 'site'>;

const placeOf = (model: Where): { code: CodeId; weather: Weather | null } => {
  const code = model.site?.code ?? usualCode(model.preset);
  return { code, weather: weatherAt(code, model.site?.place) };
};

/** Slabs of the same stuff in every thickness there is, thin ones first. */
export const thicknesses = (materials: readonly Material[], like: Material | undefined): SlabMaterial[] =>
  !like
    ? []
    : materials
        .filter((m): m is SlabMaterial => m.kind === 'slab' && stuffOf(m) === stuffOf(like))
        .sort((a, b) => a.thickness - b.thickness);

const MOST = 4; // boards on each other

/** The fewest boards on each other that come to at least so many mm, and of those the thinnest. */
export function boardsFor(materials: readonly Material[], like: Material | undefined, need: number): Coat[] {
  if (need <= 1) return [];
  const all = thicknesses(materials, like);
  if (!all.length) return [];
  let best: readonly SlabMaterial[] = Array.from({ length: MOST }, () => all.at(-1)!);
  const sum = (l: readonly SlabMaterial[]) => l.reduce((s, m) => s + m.thickness, 0);
  const seek = (picked: readonly SlabMaterial[], from: number) => {
    if (sum(picked) >= need - 1) {
      const [a, b] = [picked.length, best.length];
      if (sum(best) < need - 1 || a < b || (a === b && sum(picked) < sum(best))) best = picked;
      return;
    }
    if (picked.length < MOST) all.forEach((m, i) => i >= from && seek([...picked, m], i));
  };
  seek([], 0);
  return [...best].sort((a, b) => b.thickness - a.thickness).map((m) => ({ material: m.id }));
}

/** A gap for air behind what is seen, as deep as its battens. */
const gap = (batten: string): Coat => ({ material: null, batten });

/** What keeps wind and rain off a wall and lets it breathe. */
export const ventedFace = (s: Pick<ShellDefaults, 'windproof' | 'furring' | 'cladding'>): Coat[] => [
  { material: s.windproof },
  gap(s.furring),
  { material: s.cladding },
];

/** Foundation of a warm house. How far its boards go out is told by the frost of the place. */
export function usualBase(model: Where, kind: BaseKind): BaseSpec {
  const preset = presetOf(model.preset);
  const { shell: s, materials, units } = preset;
  const round = roundFor(units);
  const { weather } = placeOf(model);
  const frost = weather && frostBoards(weather);
  const of = (id: string) => materials.find((m) => m.id === id);
  const pick = (need: number): string | null => boardsFor(materials, of(s.skirt), need)[0]?.material ?? null;
  const edges = thicknesses(materials, of(s.skirt));
  const stem = of(s.stem);
  const block = stem?.kind === 'block' ? s.stemWidth : 200;
  return {
    kind,
    plinth: round(kind === 'swedish' ? 300 : 500),
    concrete: s.concrete,
    slab: 100,
    foam: s.foam,
    foamLayers: 2,
    edge: (frost && edges.find((m) => m.thickness >= frost.edge * 0.95)?.id) ?? edges.at(-1)?.id ?? null,
    skirt: frost?.out === 0 ? null : pick(Math.max(50, frost?.along ?? 0)),
    skirtWidth: round(frost ? Math.max(600, frost.out) : 1000),
    ribWidth: 400,
    cushion: s.cushion,
    cushionDepth: 200,
    film: s.film,
    textile: s.textile,
    mesh: s.mesh,
    meshStep: 200,
    bars: s.bars,
    pipe: s.pipe,
    pipeStep: 150,
    drain: s.drain,
    stem: s.stem,
    stemWidth: block,
    footingWidth: Math.max(500, block + 200),
    footingHeight: 200,
    depth: round(600),
  };
}

export const HOUSE_FEET = ['swedish', 'finnish', 'joists', 'none'] as const;
export type HouseFoot = (typeof HOUSE_FEET)[number];
/** What a house stands on, as it was chosen. */
export const footOf = (h: Pick<HouseChoice, 'base' | 'joist'>): HouseFoot => h.base?.kind ?? (h.joist ? 'joists' : 'none');

/** A house with everything that keeps it warm and dry; how thick, `fitted` finds out. */
export function warmHouse(model: Where, find: Find, wall: WallKind = 'frame', foot: HouseFoot = 'swedish'): HouseChoice {
  const preset = presetOf(model.preset);
  const { shell: s, defaults: d } = preset;
  const { code, weather } = placeOf(model);
  const bare = usualHouse(model);
  // where summers are damp and warm, a tight film on the room side would hold water in
  const isHot = weather !== null && isHotAndDamp(code, weather);
  const film: Coat[] = isHot ? [] : [{ material: weather && isTooWarmForFilm(code, weather) ? s.smart : s.vapour }];
  const inside: Coat[] = [...film, ...(film.length ? [gap(s.furring)] : []), { material: s.lining }];
  const vented = ventedFace(s);
  const coats: Pick<HouseChoice, 'outside' | 'inside' | 'sheathing' | 'insulation'> =
    wall === 'frame'
      ? { sheathing: d.sheathing, insulation: fillFor(model, find, d.stud), outside: vented, inside }
      : wall === 'timber'
        ? { sheathing: null, insulation: null, outside: [{ material: s.firm }, ...vented], inside: [] }
        : {
            sheathing: null,
            insulation: null,
            outside: [{ material: s.render, thickness: 10 }],
            inside: [{ material: s.plaster, thickness: 15 }],
          };
  const joists = foot === 'joists';
  return {
    ...bare,
    fit: true,
    ...coats,
    wall,
    ...(wall === 'timber' && { log: s.log }),
    ...(wall === 'masonry' && { block: s.block, thick: s.thick, lintel: s.lintel, ring: 200, concrete: s.concrete }),
    window: s.window,
    door: s.door,
    joist: joists ? d.joist : null,
    subfloor: joists ? d.sheathing : null,
    floorFill: joists ? fillFor(model, find, d.joist) : null,
    under: joists ? [{ material: isHot ? s.vapour : s.windproof }] : [],
    over: joists ? [...film, { material: s.floor }] : [],
    base: foot === 'swedish' || foot === 'finnish' ? usualBase(model, foot) : null,
    ceiling: {
      joist: d.joist,
      spacing: d.joistSpacing,
      // poured between the joists and over them, without a seam
      fill: s.loose,
      below: inside,
      above: [{ material: s.loose, thickness: 200 }],
    },
  };
}
/** The thickest insulation of the preset that a stick has room for. */
export function fillFor(model: Pick<FramingModel, 'preset'>, find: Find, stick: string): string {
  const p = presetOf(model.preset);
  const m = find(stick);
  const deep = m?.kind === 'stick' ? m.height : 0;
  const all = thicknesses(p.materials, find(p.defaults.insulation)).filter((x) => x.thickness <= deep + 5);
  return all.at(-1)?.id ?? p.defaults.insulation;
}

/** Layers under the rafters of a warm roof; the attic is part of the rooms then. */
export function warmRoof(model: Where): { readonly inside: readonly Coat[]; readonly insulation: string } {
  const { shell: s, defaults: d } = presetOf(model.preset);
  return { inside: [{ material: s.thin }, { material: s.vapour }, gap(s.furring), { material: s.lining }], insulation: d.insulation };
}

export function usualLoop(model: Pick<FramingModel, 'preset'>, kind: LoopKind = 'holes'): Omit<LoopSpec, 'origin'> {
  const { shell } = presetOf(model.preset);
  return { kind, pipe: shell.loop, holes: 1, deep: 100_000, apart: 6000, length: 20_000, width: 10_000, step: 1000, depth: 1500 };
}

import { BANK, DCA6, DECKING, METAL_TILE, PRACTICE, SDPWS, sheetNails, SP516, SP71, type Ref } from '@buildkit/norms';
import type { CoatingId } from '@buildkit/physics';
import { dist, dot, sub, unit, type Vec3 } from '@buildkit/geometry/vec3';
import { boundsOf, cutLength, isUpright, itemPoints, memberLength } from '../model/geometry';
import { presetOf, usualCode } from '../materials/presets';
import { cutMark, type LengthUnits } from '../materials/units';
import { panelThickness, type Localized, type Material, type StickMaterial } from '../materials/materials';
import type { FramingModel, Item, Member, Panel, Role } from '../model/model';
import type { Fixed } from '../joints';
import { earthworkOf, standsOf } from '../model/stands';
import { FASTENER_RATES } from '../order/takeoff';
import { loopOf } from '../heat/report';
import { protectionOf, yardOf, type Protection } from '../protect';
import { coatSteps } from './coats';
import type { LoopSpec } from '../generate/loop';
import { sorter, STEP_KINDS, type StepKind } from './steps';

export { STEP_KINDS, type StepKind };

/**
 * How to build a model, step by step, from the ground up: what goes in at each step, what it is
 * fastened with, and the sizes to keep. The order and the checks between the steps are those of the
 * guides in the library: DCA 6 for posts and beams, SP 31-105 for walls and roofs. The app words it.
 */

/** Pieces to have at hand, alike ones together; `length` in mm to cut to. */
export interface StepPiece {
  readonly material?: string;
  readonly part?: string;
  /** Of what goes on ducts, mm. */
  readonly d?: number;
  readonly d2?: number;
  readonly length?: number;
  /** What the cutting map calls it, and what is written on it. */
  readonly mark?: string;
  /** How it is bought besides its size, for treated wood. */
  readonly yard?: Localized;
  /** Paint or preservative, in cans of so many litres. */
  readonly coat?: CoatingId;
  readonly litres?: number;
  readonly count: number;
}

export interface Step {
  readonly kind: StepKind;
  /** What is put up in this step. */
  readonly ids: readonly string[];
  /** What is worked on without being put up: wood that is treated or painted. */
  readonly on?: readonly string[];
  readonly pieces: readonly StepPiece[];
  /** Joints made in this step: between its own parts, and to those already there. */
  readonly joints: readonly Fixed[];
  /** Sizes to keep, mm, and counts; what is not known is left out. */
  readonly facts: Facts;
  readonly refs: readonly Ref[];
}
export interface Facts {
  /** Between centres, mm. */
  readonly spacing?: number;
  readonly count?: number;
  /** From corner to corner of what is set out or framed: both have to be the same. */
  readonly diagonal?: number;
  /** Level of the top, and the least and the most of a length or a depth. */
  readonly top?: number;
  readonly least?: number;
  readonly most?: number;
  readonly pitch?: number;
  /** m³ of soil. */
  readonly cut?: number;
  readonly fill?: number;
  /** Nails of sheets at their edges and between, mm; screws per m². */
  readonly edges?: number;
  readonly middle?: number;
  readonly perArea?: number;
  readonly nail?: number;
  /** Studs side by side where wall sheets meet: given only when one is not enough. */
  readonly twin?: number;
  /** Between boards of a terrace, and from them to a wall; how high each step of its stairs is. */
  readonly gap?: number;
  readonly wall?: number;
  readonly rise?: number;
  /** Boards of a terrace held by clips: given only when there are any. */
  readonly clips?: number;
  /** Brackets on the top rail of a container: given only when there are any. */
  readonly brackets?: number;
  /** Sticks joined end to end on a support. */
  readonly spliced?: number;
  /** Along the middle of a wide house: posts, joists that end at the beam or the girder, boards of the girder, ties in two pieces. */
  readonly posts?: number;
  readonly hung?: number;
  readonly girder?: number;
  readonly halved?: number;
  /** Posts taller than this need braces: given only when there are any. */
  readonly braceOver?: number;
  /** How far the diagonals of a slope may differ; sag and lap of a membrane. */
  readonly slack?: number;
  readonly sag?: number;
  readonly lap?: number;
  /** Laps at the ends of rolls; layers something is rammed in; concrete round bars. */
  readonly ends?: number;
  readonly layer?: number;
  /** Slabs in all, and the side of a hole for them, mm. */
  readonly slabs?: number;
  readonly side?: number;
  readonly cover?: number;
  /** Ducts with a fan, whose valves are to be set: given only then. */
  readonly fans?: number;
  /** How thick, and m in all. */
  readonly thick?: number;
  readonly metres?: number;
  /** Of holes for pipes, from the ground, mm. */
  readonly deep?: number;
  /** Pipes of a heated floor are tried at so many bar for so many hours. */
  readonly bar?: number;
  readonly hours?: number;
  /** Every which row of blocks gets bars; how far a lintel lies on the wall. */
  readonly row?: number;
  readonly bears?: number;
  /** mm that a wall goes down as it dries. */
  readonly settles?: number;
  /** m² to treat or paint, in so many coats, hours apart, and hours until rain and hands do no harm. */
  readonly area?: number;
  readonly coats?: number;
  readonly apart?: number;
  readonly dry?: number;
  /** °C at least, and kg of water to a kg of dry wood at most. */
  readonly cold?: number;
  readonly wet?: number;
  /** Coats of primer and on cut ends; pieces that come treated; boards that are painted before they go up. */
  readonly primed?: number;
  readonly sealed?: number;
  readonly yard?: number;
  readonly boards?: number;
  /** Years until the side in the sun, and the others, are painted again. */
  readonly sun?: number;
  readonly shade?: number;
}

type Find = (id: string) => Material | undefined;

/** Beams and posts that a floor or walls stand on: they come first. */
function beneath(items: readonly Item[], stepOf: (i: Item) => StepKind, find: Find): Set<string> {
  const bounds = (i: Item) => boundsOf([...itemPoints(i, find)]);
  const [house, frame] = [
    items.filter((i) => ['floor', 'walls'].includes(stepOf(i))),
    items.filter((i) => ['posts', 'beams'].includes(stepOf(i))),
  ];
  const [box, ...boxes] = house.flatMap((i) => bounds(i) ?? []);
  if (!box) return new Set();
  const all = boxes.reduce((p, q) => ({ min: { ...p.min, z: Math.min(p.min.z, q.min.z) }, max: p.max }), box);
  return new Set(frame.flatMap((i) => ((bounds(i)?.max.z ?? Infinity) <= all.min.z + ON ? [i.id] : [])));
}
const ON = 20; // mm that sticks may cut into each other

/** Roof sheets go under the membrane when they lie right on the rafters, and on the battens otherwise. */
function sheetsFirst(steps: ReadonlyMap<StepKind, readonly Item[]>): boolean {
  const lowest = (kind: StepKind) =>
    Math.min(...(steps.get(kind) ?? []).flatMap((i) => (i.kind === 'panel' ? [...itemPoints(i, () => undefined)].map((p) => p.z) : [])));
  return lowest('sheathing') < lowest('membrane');
}
const SHEETS_FIRST = STEP_KINDS.filter((k) => k !== 'sheathing').flatMap((k): StepKind[] => (k === 'membrane' ? ['sheathing', k] : [k]));

/** The steps of building a model; none for an empty one. `marks` are those of the cutting map, by stick. */
export function guideOf(model: FramingModel, find: Find, joints: readonly Fixed[], marks: ReadonlyMap<string, string> = new Map()): Step[] {
  const { units } = presetOf(model.preset);
  const stepOf = sorter(model, find);
  // short posts on a beam wait for that beam
  const raised = new Set(
    joints.flatMap(({ joint: { kind, first, second, dir } }) => {
      const upper = dir.z > 0 ? second : first;
      return kind === 'beam' && upper?.role === 'post' && stepOf(upper) === 'posts' ? [upper.id] : [];
    }),
  );
  const under = beneath(model.items, stepOf, find);
  const byStep = new Map<StepKind, Item[]>();
  const place = new Map<string, StepKind>();
  for (const i of model.items) {
    const kind = under.has(i.id) ? 'base' : raised.has(i.id) ? 'beams' : stepOf(i);
    byStep.set(kind, [...(byStep.get(kind) ?? []), i]);
    place.set(i.id, kind);
  }
  const kinds = sheetsFirst(byStep) ? SHEETS_FIRST : STEP_KINDS;
  const order = (kind: StepKind) => kinds.indexOf(kind);
  const jointsOf = new Map<StepKind, Fixed[]>();
  for (const f of joints) {
    const [a, b] = [f.joint.first, f.joint.second].map((m) => (m ? place.get(m.id)! : 'level')) as [StepKind, StepKind];
    const kind = order(a) > order(b) ? a : b;
    jointsOf.set(kind, [...(jointsOf.get(kind) ?? []), f]);
  }

  const wood = model.protect ? protectionOf(model, find) : null;
  const coated = new Map((wood ? coatSteps(wood) : []).map((s) => [s.kind, s]));
  const stands = standsOf(model, find);
  const code = model.site?.code ?? usualCode(model.preset);
  const groundwork = PRACTICE.groundwork.value;
  const { bar, hours } = groundwork;
  /** How much walls of timbers go down as they dry. */
  const settling = (timbers: readonly Item[] = []): Facts => {
    const box = boundsOf(timbers.flatMap((i) => [...itemPoints(i, find)]));
    return box ? { settles: Math.round((((box.max.z - box.min.z) / 1000) * SP516.settles.value) / 10) * 10 } : {};
  };
  const facts = (kind: StepKind, items: readonly Item[]): { facts: Facts; refs: Ref[] } => {
    const sticks = items.filter((i): i is Member => i.kind === 'member');
    const role = (...roles: Role[]) => sticks.filter((m) => roles.includes(m.role));
    const top = () => Math.round(boundsOf(items.flatMap((i) => [...itemPoints(i, find)]))?.max.z ?? 0);
    const panels = (r: Role) => items.filter((i): i is Panel => i.kind === 'panel' && i.role === r);
    const thickOf = (p: Panel) => panelThickness(p, find(p.material) as Exclude<Material, StickMaterial>);
    const nails = sheetNails(code);
    const sheets = items.some((i) => i.kind === 'panel' && find(i.material)?.kind === 'sheet');
    const nailed = sheets ? { edges: nails.edges, middle: nails.middle, nail: nails.length } : {};
    switch (kind) {
      case 'piles': {
        const own = stands.filter((s) => s.kind === 'pile');
        const heads = own.map((s) => s.above + s.ground);
        const depths = own.map((s) => Math.round(s.depth));
        const isEven = heads.length > 0 && Math.max(...heads) - Math.min(...heads) < 5;
        return { facts: { count: own.length, least: Math.min(...depths), most: Math.max(...depths), ...(isEven && { top: Math.round(heads[0]!) }) }, refs: [{ doc: 'sp24', clause: '7.2.10' }] }; // prettier-ignore
      }
      case 'box':
        return { facts: { count: items.length }, refs: [] };
      case 'floor':
        return { facts: { ...spacingFact(role('joist')), ...middleFact(role, 'girder'), ...nailed }, refs: sheets ? [nails.ref] : [] };
      case 'walls': {
        // the verdict counts on these nails in what braces the walls
        const braces = panels('sheathing').filter((p) => thickOf(p) >= SDPWS.sheathed.value.least);
        const edges = Math.min(nails.edges, ...braces.flatMap((p) => p.nails ?? []));
        const strong = braces.length > 0 && { edges, nail: SDPWS.sheathed.value.nail[1], ...(edges <= SDPWS.joined.value && { twin: 2 }) };
        return {
          facts: { ...spacingFact(role('stud')), top: top(), ...diagonalFact(items, find), ...nailed, ...strong },
          refs: [...(sheets ? [nails.ref] : []), ...(strong ? [{ doc: 'sdpws', clause: SDPWS.joined.clause } as const] : [])],
        };
      }
      case 'posts': {
        const lengths = role('post').map((m) => Math.round(cut(m, find)));
        return {
          facts: {
            count: lengths.length,
            least: Math.min(...lengths),
            most: Math.max(...lengths),
            ...(Math.max(...lengths) > DCA6.brace.value.from && { braceOver: DCA6.brace.value.from }),
          },
          refs: [{ doc: 'dca6', clause: 'F 8A, F 10' }],
        };
      }
      case 'base':
      case 'beams':
        return { facts: spliced(sticks), refs: [{ doc: 'dca6', clause: 'F 4, F 8A' }] };
      case 'rafters': {
        const pitch = role('rafter').map((m) => (Math.asin(Math.abs(unit(sub(m.end, m.start))?.z ?? 0)) * 180) / Math.PI);
        return {
          facts: {
            ...spacingFact(role('rafter')),
            ...halvedFact(role('tie')),
            ...(pitch.length && { pitch: Math.round(Math.max(...pitch) * 10) / 10, slack: METAL_TILE.diagonals.value }),
          },
          refs: [{ doc: 'metalTile', clause: METAL_TILE.diagonals.clause }],
        };
      }
      case 'loop': {
        const { probes, deep } = holesOf(model);
        const metres = Math.round(sticks.reduce((s, m) => s + memberLength(m), 0) / 1000);
        return { facts: { ...(probes ? { count: probes, deep } : { ...spacingFact(role('pipe')), metres }), bar, hours }, refs: [] }; // prettier-ignore
      }
      case 'bed': {
        const thick = Math.max(0, ...panels('cushion').map((p) => thickOf(p)));
        return { facts: { ...(thick && { thick }), layer: groundwork.layer }, refs: [] };
      }
      case 'footing':
        return { facts: { top: top(), cover: groundwork.cover, ...diagonalFact(items, find) }, refs: [] };
      case 'stem':
        return { facts: { top: top() }, refs: [] };
      case 'boards':
        return { facts: { lap: SP71.vapour.value.side }, refs: [] };
      case 'slab':
        return {
          facts: { ...spacingFact(role('rebar')), cover: groundwork.cover, ...(role('pipe').length > 0 && { bar, hours }), top: Math.round(Math.max(...panels('slab').map((p) => p.points[0]!.z + thickOf(p)), 0)), ...diagonalFact(items, find) }, // prettier-ignore
          refs: [],
        };
      case 'blocks':
        return {
          facts: { row: PRACTICE.blocks.value.bars, bears: PRACTICE.blocks.value.lintel, top: top(), ...diagonalFact(items, find) },
          refs: [{ doc: 'sp15', clause: '9.7' }],
        };
      case 'timbers': {
        return { facts: { ...settling(items), ...diagonalFact(items, find) }, refs: [{ doc: 'sp516', clause: '5.2.5, 5.2.15, 5.3.1' }] }; // prettier-ignore
      }
      case 'ceiling':
        return {
          facts: {
            ...spacingFact(role('joist')),
            ...middleFact(role, 'posts'),
            ...(role('post').length > 0 && settling(byStep.get('timbers'))),
          },
          refs: [],
        };
      case 'vents':
        return { facts: { count: items.length }, refs: [] };
      case 'ducts': {
        const metres = Math.round(role('duct').reduce((s, m) => s + memberLength(m), 0) / 1000);
        const valves = items.filter((i) => i.kind === 'part' && (i.part === 'valve-in' || i.part === 'valve-out')).length;
        const fans = items.some((i) => i.kind === 'part' && (i.part === 'duct-fan' || i.part === 'air-unit')) ? 1 : 0;
        return { facts: { metres, count: valves, ...(fans && { fans }) }, refs: [] };
      }
      case 'windows':
        return { facts: { count: items.length }, refs: [] };
      case 'pads': {
        const slabs = role('pile').reduce((s, m) => s + memberLength(m) / (find(m.material) as StickMaterial).stock[0]!, 0);
        const beds = panels('cushion');
        const side = Math.max(0, ...beds.map((p) => dist(p.points[0]!, p.points[1]!)));
        const thick = Math.max(0, ...beds.map((p) => thickOf(p)));
        return { facts: { count: role('pile').length, slabs: Math.round(slabs), ...(beds.length && { side, thick }), layer: groundwork.layer }, refs: [] }; // prettier-ignore
      }
      case 'deckFrame':
        return { facts: { ...spacingFact(role('joist')), ...hungFact(role('joist'), role('beam')), ...spliced(role('beam')) }, refs: [{ doc: 'dca6', clause: 'F 4, F 8A' }] }; // prettier-ignore
      case 'decking': {
        const boards = role('decking');
        const { gap, by } = (find(boards[0]!.material) as StickMaterial).deck ?? {};
        return {
          facts: { gap: gapOf(boards, find) ?? gap?.[0] ?? 0, wall: DECKING.gaps.value.wall, ...(by === 'clips' && { clips: 1 }) },
          refs: by === 'clips' ? [{ doc: 'decking', clause: DECKING.gaps.clause }] : [],
        };
      }
      case 'stairs':
        return { facts: stepsFact(role('step'), find), refs: [] };
      case 'railing':
        return { facts: { top: top() }, refs: [] };
      case 'vapour': {
        const { side, end } = SP71.vapour.value;
        return { facts: { lap: side, ends: end }, refs: [{ doc: 'sp71', clause: SP71.vapour.clause }] };
      }
      case 'mounts': {
        const brackets = items.filter((i) => i.kind === 'part' && i.part === 'rail-bracket').length;
        return { facts: brackets ? { brackets } : {}, refs: [] };
      }
      case 'battens':
        return { facts: spacingFact(sticks), refs: [] };
      case 'membrane':
        return { facts: METAL_TILE.membrane.value, refs: [{ doc: 'metalTile', clause: METAL_TILE.membrane.clause }] };
      case 'counter':
      case 'fascia':
        return { facts: {}, refs: [] };
      case 'sheathing':
        return { facts: nailed, refs: sheets ? [nails.ref] : [] };
      case 'covering':
        return items.some((i) => i.kind === 'panel' && find(i.material)?.kind === 'cover')
          ? { facts: { perArea: FASTENER_RATES.roofScrews }, refs: [{ doc: 'metalTile', clause: METAL_TILE.screws.clause }] }
          : { facts: {}, refs: [] };
      default:
        return { facts: {}, refs: [] };
    }
  };

  const before: Step[] = [];
  const soil = earthworkOf(model);
  if (soil)
    before.push({
      ...EMPTY,
      kind: 'level',
      facts: { cut: soil.cut, fill: soil.fill, top: Math.round(model.land!.pad!.level) },
      refs: [{ doc: 'ibc2024', clause: BANK.clause }],
    });
  if (stands.length > 2) before.push({ ...EMPTY, kind: 'setout', facts: { count: stands.length, ...diagonal(stands.map((s) => s.at)) } });
  const steps = kinds.flatMap((kind): Step[] => {
    const items = byStep.get(kind);
    if (!items) return coated.has(kind) ? [coated.get(kind)!] : [];
    const pieces = piecesOf(items, find, units, wood, marks);
    return [{ kind, ids: items.map((i) => i.id), pieces, joints: jointsOf.get(kind) ?? [], ...facts(kind, items) }];
  });
  return [...before, ...steps];
}
/** Of a beam or a girder along the middle, with the joists that end at it. */
function middleFact(role: (...r: Role[]) => readonly Member[], what: 'posts' | 'girder'): Facts {
  const beams = role('beam');
  if (!beams.length) return {};
  const isAt = (p: Vec3) =>
    beams.some((m) => {
      const way = unit(sub(m.end, m.start))!;
      return Math.abs(dot(sub(p, m.start), acrossOf(way))) < BY_BEAM && Math.abs(dot(sub(p, m.start), way)) < memberLength(m) + BY_BEAM;
    });
  const lies = unit(sub(beams[0]!.end, beams[0]!.start))!;
  const crosses = (m: Member) => Math.abs(dot(unit(sub(m.end, m.start))!, lies)) < 0.5;
  const hung = role('joist').filter((m) => crosses(m) && (isAt(m.start) || isAt(m.end))).length;
  return { [what]: what === 'posts' ? role('post').length : beams.length, ...(hung && { hung }) };
}
const BY_BEAM = 200; // mm from the middle of a board of a beam to the end of a joist at it, at most
/** Ties that are pieced together: a third piece goes over the joint of two. */
function halvedFact(ties: readonly Member[]): Facts {
  const longest = Math.max(0, ...ties.map(memberLength));
  const pieces = ties.filter((m) => memberLength(m) < longest / 2).length;
  return pieces > 0 ? { halved: pieces } : {};
}

const EMPTY = { ids: [], pieces: [], joints: [], refs: [] } as const;

const cut = (m: Member, find: Find): number => {
  const mat = find(m.material);
  return mat?.kind === 'stick' ? cutLength(m, mat) : 0;
};

function piecesOf(
  items: readonly Item[],
  find: Find,
  units: LengthUnits,
  wood: Protection | null,
  marks: ReadonlyMap<string, string>,
): StepPiece[] {
  const rows = new Map<string, StepPiece>();
  const add = (p: Omit<StepPiece, 'count'>) => {
    const key = `${p.material ?? p.part}@${p.length ?? 0}@${p.d ?? 0}/${p.d2 ?? 0}@${p.yard?.en ?? ''}@${p.mark ?? ''}`;
    rows.set(key, { ...p, count: (rows.get(key)?.count ?? 0) + 1 });
  };
  for (const i of items) {
    const yard = wood && yardOf(wood, i.id);
    const as = yard ? { yard } : {};
    const mark = marks.get(i.id);
    if (i.kind === 'member') add({ material: i.material, length: cutMark(cut(i, find), units), ...(mark && { mark }), ...as });
    else if (i.kind === 'panel') add({ material: i.material, ...as });
    else if (i.kind === 'part') add({ part: i.part, ...(i.d ? { d: i.d, ...(i.d2 && { d2: i.d2 }) } : i.length && { length: i.length }) });
  }
  return [...rows.values()].sort((a, b) => (a.material ?? '').localeCompare(b.material ?? '') || (b.length ?? 0) - (a.length ?? 0));
}

/** The usual way between neighbours that lie or stand side by side: the one most of them keep. */
export function spacingOf(sticks: readonly Member[]): number | null {
  const ways = new Map<number, number>();
  const lines = new Map<string, [across: number, up: number][]>();
  for (const m of sticks) {
    const dir = unit(sub(m.end, m.start));
    if (!dir) continue;
    // studs stand in lines along walls; the rest is measured square to itself: along the slope for battens
    const axes: Vec3[] = isUpright(m) ? [{ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }] : [acrossOf(dir)]; // prettier-ignore
    for (const [n, a] of axes.entries()) {
      const b = axes[1 - n];
      const key = b ? `${n}/${Math.round(dot(m.start, b) / 20)}` : [a.x, a.y].map((v) => v.toFixed(2)).join();
      lines.set(key, [...(lines.get(key) ?? []), [dot(m.start, a), Math.abs(dir.z) < 0.02 ? m.start.z : 0]]);
    }
  }
  for (const at of lines.values()) {
    const sorted = at.sort((p, q) => p[0] - q[0]);
    sorted.slice(1).forEach((v, i) => {
      const gap = Math.round(Math.hypot(v[0] - sorted[i]![0], v[1] - sorted[i]![1])); // up the slope
      if (gap > 60) ways.set(gap, (ways.get(gap) ?? 0) + 1);
    });
  }
  const best = [...ways].reduce<[number, number] | null>((p, q) => (!p || q[1] > p[1] ? q : p), null);
  return best?.[0] ?? null;
}
/** Level, and square to a stick. */
const acrossOf = (dir: Vec3): Vec3 => {
  const flat = Math.hypot(dir.x, dir.y);
  const [x, y] = [-dir.y / flat, dir.x / flat];
  return x < -1e-9 || (Math.abs(x) < 1e-9 && y < 0) ? { x: -x, y: -y, z: 0 } : { x, y, z: 0 };
};
const spacingFact = (sticks: readonly Member[]): Facts => {
  const spacing = spacingOf(sticks);
  return spacing ? { spacing } : {};
};

/** Joists of a terrace that end at the side of a beam of their height. */
function hungFact(joists: readonly Member[], beams: readonly Member[]): Facts {
  const top = (list: readonly Member[]) => Math.max(...list.map((m) => m.start.z));
  if (!beams.length || !joists.length || top(joists) - top(beams) > SIDE) return {};
  return { hung: joists.length };
}
const SIDE = 60; // mm that the middles of a beam and a joist beside it differ in height at most

/** What is between boards that lie side by side, mm. */
function gapOf(boards: readonly Member[], find: Find): number | null {
  const [first] = boards;
  const dir = first && unit(sub(first.end, first.start));
  const mat = first && find(first.material);
  if (!dir || mat?.kind !== 'stick') return null;
  const across = acrossOf(dir);
  const at = boards
    .filter((m) => Math.abs(dot(unit(sub(m.end, m.start)) ?? dir, across)) < 0.1)
    .map((m) => dot(m.start, across))
    .sort((a, b) => a - b);
  const gaps = at.slice(1).flatMap((v, i) => (v - at[i]! > mat.height ? [v - at[i]! - mat.height] : []));
  return gaps.length ? Math.round(Math.min(...gaps)) : null;
}
/** Of stairs: how many treads one over the other, and how high each step is. */
function stepsFact(list: readonly Member[], find: Find): Facts {
  const treads = list.filter((m) => Math.abs(m.end.z - m.start.z) < 1 && find(m.material)?.kind === 'stick');
  const levels = [...new Set(treads.map((m) => Math.round(m.start.z)))].sort((a, b) => a - b);
  const rises = levels.slice(1).map((z, i) => z - levels[i]!);
  return { count: levels.length + 1, ...(rises.length && { rise: Math.min(...rises) }) };
}

/** From corner to corner of the rectangle round some places; nothing when they are in a line. */
function diagonal(at: readonly { readonly x: number; readonly y: number }[]): Facts {
  const side = (k: 'x' | 'y') => Math.max(...at.map((p) => p[k])) - Math.min(...at.map((p) => p[k]));
  const [x, y] = [side('x'), side('y')];
  return x > 100 && y > 100 ? { diagonal: Math.round(Math.hypot(x, y)) } : {};
}
/** The same of a house; of several only when they are alike. */
function diagonalFact(items: readonly Item[], find: Find): Facts {
  const houses = new Map<string | undefined, Item[]>();
  for (const i of items) houses.set(i.group, [...(houses.get(i.group) ?? []), i]);
  const [first, ...more] = [...houses.values()].map((h) => diagonal(h.flatMap((i) => [...itemPoints(i, find)])));
  return first && more.every((d) => d.diagonal === first.diagonal) ? first : {};
}

/** How many sticks go on in a line where another one ends; nothing when there are none. */
function spliced(sticks: readonly Member[]): Facts {
  const n = sticks.filter((m) =>
    sticks.some((o) => o !== m && Math.hypot(o.start.x - m.end.x, o.start.y - m.end.y, o.start.z - m.end.z) < 5),
  ).length;
  return n ? { spliced: n } : {};
}

/** Holes for a heat pump, as they were asked for. */
function holesOf(model: FramingModel): { probes: number; deep: number } {
  const w = loopOf(model)?.made.with as LoopSpec | undefined;
  return w?.kind === 'holes' ? { probes: w.holes, deep: w.deep } : { probes: 0, deep: 0 };
}

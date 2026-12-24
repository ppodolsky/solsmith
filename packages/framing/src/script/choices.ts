import { ScriptError, type Json } from '@buildkit/script';
import type { Coat } from '../generate/coats';
import { SIDES } from '../generate/region';
import { LOOP_KINDS } from '../generate/loop';
import type { PlacedAs } from '../generate/place';
import { turnBy } from '../materials/parts';
import { usualBase, warmHouse } from '../generate/pies';
import { WALL_KINDS, type HouseSpec } from '../generate/walls';
import { AIR_WAYS, type FramingModel, type Made } from '../model/model';
import { DUCT_ROOMS } from '../generate/ducts';
import { ductChoiceIn } from './duct-choice';
import { finder, materialIn, numberOf, oneOf, optionsOf, pointIn, textOf, type Given } from './read';

/** What can be chosen about each thing that is made as a whole, and how a script says it. */

/** What of a choice differs from the usual one: all a command has to say. */
export const difference = (usual: object, choice: object): Choice =>
  Object.fromEntries(Object.entries(choice).filter(([k, v]) => JSON.stringify((usual as Choice)[k]) !== JSON.stringify(v)));

/** Choices about each thing that is made as a whole, and which of them are materials. */
export const CHOICES: Readonly<Record<Made['by'], { readonly names: readonly string[]; readonly materials: readonly string[] }>> = {
  roof: {
    names: ['place', 'shape', 'pitch', 'raise', 'fall', 'canopySpan', 'inset', 'eaves', 'sides', 'right', 'rafter', 'rafterSpacing', 'rafterRun', 'beam', 'post', 'postSpacing', 'mountBy', 'longPost', 'pilesApart', 'piles', 'ridge', 'tie', 'counterBatten', 'batten', 'battenSpacing', 'sheathing', 'membrane', 'insulation', 'inside', 'fascia', 'covering', 'ground'], // prettier-ignore
    materials: ['rafter', 'beam', 'post', 'longPost', 'ridge', 'tie', 'counterBatten', 'batten', 'sheathing', 'membrane', 'insulation', 'fascia', 'covering'], // prettier-ignore
  },
  house: {
    names: ['place', 'length', 'width', 'height', 'wall', 'stud', 'studSpacing', 'plate', 'topPlates', 'header', 'log', 'block', 'thick', 'lintel', 'ring', 'concrete', 'openings', 'window', 'door', 'sheathing', 'nailing', 'insulation', 'outside', 'inside', 'joist', 'joistSpacing', 'subfloor', 'floorFill', 'under', 'over', 'base', 'ceiling', 'middle', 'beam', 'beams', 'post', 'girders', 'bay', 'rims', 'fit', 'at'], // prettier-ignore
    materials: ['stud', 'plate', 'header', 'log', 'block', 'lintel', 'concrete', 'window', 'door', 'sheathing', 'insulation', 'joist', 'subfloor', 'floorFill', 'beam', 'post'], // prettier-ignore
  },
  piles: { names: ['place', 'material', 'length', 'cap', 'columns', 'rows', 'stepX', 'stepY', 'at'], materials: ['material'] },
  terrace: {
    names: ['place', 'length', 'outline', 'sides', 'startGap', 'endGap', 'width', 'height', 'decking', 'joist', 'joistSpacing', 'beam', 'plies', 'beams', 'bay', 'piles', 'pilesApart', 'onPosts', 'trimmers', 'frame', 'railing', 'steps', 'railPost', 'railBar', 'railCap', 'stringer', 'tread', 'at'], // prettier-ignore
    materials: ['decking', 'joist', 'beam', 'railPost', 'railBar', 'railCap', 'stringer', 'tread'],
  },
  ducts: { names: ['place', 'kind', 'route', 'end', 'outlets', 'vents'], materials: [] },
  loop: { names: ['place', 'kind', 'pipe', 'holes', 'deep', 'apart', 'length', 'width', 'step', 'depth', 'at'], materials: ['pipe'] },
};
const SAFETY_SAYS =
  'safety?: how strong it has to be, 1 to 3: sizes that are not said here are the cheapest whose every check uses at most 1/safety of what the code allows; 1 is what the code asks. Left out, that of the project, see site(). null: usual sizes, whatever they bear';
const PLACE_SAYS =
  ', place?: where it stands when not as it is made, { mirror?: true: front to back, turn?: quarter turns, shift?: [x, y, z] }, seen from what it is on; mirror(), turn() and move() set it, null puts it back';
export const TAKES = {
  roof: `shape?: "mono" | "gable" | "canopy", pitch?, raise?: how much higher than it could lie, eaves?, sides?, right?: overhang on the right when not as on the left, rafter?, rafterSpacing?, beam?, post?, postSpacing?, canopySpan?, fall?: "back": down away from a canopy, or to the front of the base without one | "front": the other way, covering?, sheathing?, batten?, battenSpacing?, tie?, ridge?, piles?: { material, length, cap }, mountBy?: "top" | "posts", pilesApart?: from piles under a container to those of posts beside it at least, in widths of the wider one, 3 as a rule, 0: at its corners whatever is there, insulation?, inside?: layers under the rafters, ${  SAFETY_SAYS  }${PLACE_SAYS}`, // prettier-ignore
  house: `length?, width?, height?, at?, openings?, window?, door?, wall?: "frame" | "timber" | "masonry", stud?, studSpacing?, plate?, topPlates?, header?, log?, block?, thick?, lintel?, ring?, sheathing?, nailing?: between nails at the edges of its sheets, 50 to 150, insulation?, outside?, inside?: layers from the wall on, joist?, joistSpacing?, subfloor?, floorFill?, under?, over?, base?: { kind: "swedish" | "finnish", plinth, slab, foam, foamLayers, … } | null, ceiling?: { joist, spacing, fill, below, above } | null, middle?: true for what bears a wide house where boards do not reach across: a beam on posts along its middle, over a girder on its own piles; beam?, beams?, girders?, rims?: boards side by side of the beam, the girder and round the floor, post?, bay?: between posts and piles along the house at most, fit?: insulation as thick as the code asks, ${  SAFETY_SAYS  }${PLACE_SAYS}`, // prettier-ignore
  piles: `columns?, rows?, stepX?, stepY?, at?, material?, length?, cap?, ${SAFETY_SAYS}${PLACE_SAYS}`,
  terrace: `sides?: ["front", "back", "left", "right"], startGap?, endGap?: how far short of the corners it begins and ends, so that it takes a part of a side: anticlockwise from above, along the front it begins on the left; below zero past the corner, width?, length?, outline?: [[x, y], …] with square corners, from \`at\`, height?: of its boards over the ground, null: level with the doorstep, at?, decking?, joist?, joistSpacing?, beam?, plies?: boards side by side in a beam, beams?: lines of them, bay?: between piles at most, piles?: { material, length, cap }, or slabs on the ground instead: { material: "ru-pad-400x50" }, for a low deck held to nothing, pilesApart?: from pile to pile at least, in widths of the wider one, 3 as a rule, onPosts?: true: beams lie against posts that stand there, like those of a roof, and need no piles beside them, trimmers?: joists side by side at an opening, frame?: "stacked" | "level": joists on the beams or between them, railing?: true | false | null: as the code asks, steps?: the same, or the side they are on, railPost?, railBar?, railCap?, stringer?, tread?, ${  SAFETY_SAYS  }${PLACE_SAYS}`, // prettier-ignore
  ducts: `kind?: ${AIR_WAYS.map((a) => `"${a}"`).join(' | ')}, route?: main ducts under the "ceiling" or in a cold "attic", end?: "left" | "right": where the unit is, outlets?: [{ room: ${DUCT_ROOMS.map((r) => `"${r}"`).join(' | ')}, way: "in" | "out", x, y, flow, d? }], vents?: [{ side, along, up: over the floor to its middle, d, d2?: height of a grille }]${PLACE_SAYS}`, // prettier-ignore
  loop: `kind?: "holes" | "field", holes?, deep?, apart?, length?, width?, step?, depth?, pipe?, at?${PLACE_SAYS}`,
};

export type Choice = Readonly<Record<string, unknown>>;

const COATS = ['outside', 'inside', 'under', 'over', 'below', 'above'];
/** Layers: a material, or { material, thickness, batten, spacing, run }; a null material is a gap for air. */
function coatsIn(model: FramingModel, v: Json | undefined, what: string): Coat[] {
  if (!Array.isArray(v)) throw new ScriptError(`${what} is a list of layers: { material, thickness?, batten?, spacing? }`);
  return (v as readonly Json[]).map((x): Coat => {
    if (typeof x === 'string') return { material: materialIn(model, x) };
    const o = optionsOf(x, ['material', 'thickness', 'batten', 'spacing', 'run']);
    return {
      material: o.material == null ? null : materialIn(model, o.material),
      ...(o.thickness != null && { thickness: numberOf(o.thickness, 'thickness') }),
      ...(o.batten != null && { batten: materialIn(model, o.batten) }),
      ...(o.spacing != null && { spacing: numberOf(o.spacing, 'spacing') }),
      ...(o.run != null && { run: oneOf<'up' | 'level'>(o.run, ['up', 'level'], 'run') }),
    };
  });
}
/** A choice inside a choice, with what is said of it over what was there. */
function nested(model: FramingModel, v: Json, before: object): Choice {
  const said = optionsOf(v, Object.keys(before));
  const read = ([k, x]: [string, Json | undefined]): [string, unknown] => {
    const usual = (before as Choice)[k];
    if (COATS.includes(k)) return [k, coatsIn(model, x, k)];
    if (x === null) return [k, null];
    if (typeof usual === 'number') return [k, numberOf(x, k)];
    if (typeof usual === 'boolean' && typeof x !== 'boolean') throw new ScriptError(`${k} is true or false`);
    return [k, k === 'kind' ? x : typeof x === 'string' ? materialIn(model, x) : x];
  };
  return { ...before, ...Object.fromEntries(Object.entries(said).map(read)) };
}

/** An outline by its corners. */
function pointsIn(v: Json | undefined): readonly (readonly [number, number])[] {
  if (!Array.isArray(v)) throw new ScriptError('outline is a list of its corners: [[0, 0], [4000, 0], …]');
  return (v as readonly Json[]).map((p) => {
    const [x, y] = Array.isArray(p) ? (p as readonly Json[]) : [];
    return [numberOf(x, 'x of a corner'), numberOf(y, 'y of a corner')];
  });
}

/** Where it stands when not as it is made; null puts it back there. */
function placementIn(v: Json): PlacedAs | undefined {
  if (v === null) return undefined;
  const { mirror, turn, shift } = optionsOf(v, ['mirror', 'turn', 'shift']);
  if (mirror !== undefined && typeof mirror !== 'boolean') throw new ScriptError('mirror is true or false');
  return {
    ...(mirror && { mirror }),
    ...(turn !== undefined && { turn: turnBy(0, numberOf(turn, 'quarter turns')) }),
    ...(shift !== undefined && { shift: isPoint(shift) ? pointIn([shift.x!, shift.y!, shift.z!], 'shift') : pointIn(shift, 'shift') }),
  };
}
const isPoint = (v: Json): v is Readonly<Record<string, Json>> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** What was chosen before with what is said now, as the generators take it. */
export function chosen(model: FramingModel, by: Made['by'], before: Choice, said: Given): Choice {
  const { materials } = CHOICES[by];
  const read = (k: string, v: Json | undefined): unknown => {
    if (materials.includes(k) && v !== null) return materialIn(model, v);
    if (k === 'piles' && v !== null) {
      const o = optionsOf(v, ['material', 'length', 'cap']);
      const old = before.piles as Given | null;
      return {
        material: materialIn(model, o.material ?? old?.material),
        length: numberOf(o.length ?? old?.length, 'length of piles'),
        cap: o.cap === null ? null : numberOf(o.cap ?? old?.cap ?? 0, 'cap') || null,
      };
    }
    if (by === 'terrace' && v !== null) {
      if (k === 'sides') {
        const list = Array.isArray(v) ? (v as readonly Json[]) : [v ?? null];
        return SIDES.filter((s) => list.map((x) => oneOf(x, SIDES, 'sides')).includes(s));
      }
      if (k === 'outline') return pointsIn(v);
      if (k === 'frame') return oneOf(v, ['stacked', 'level'], 'frame');
      if (k === 'height') return numberOf(v, 'height');
      if (k === 'steps' && typeof v !== 'boolean') return oneOf(v, SIDES, 'steps');
      if (k === 'railing' && typeof v !== 'boolean') throw new ScriptError('railing is true, false or null: as the code asks');
    }
    if (by === 'ducts') return ductChoiceIn(k, v);
    if (k === 'openings') {
      if (!Array.isArray(v)) throw new ScriptError('openings go in a list');
      return v.map((x, i) => {
        const o = optionsOf(x as Json, ['id', 'wall', 'kind', 'offset', 'width', 'height', 'sill']);
        return {
          id: textOf(o.id, 'id', `o${i + 1}`),
          wall: oneOf(o.wall, ['front', 'right', 'back', 'left'], 'wall'),
          kind: oneOf(o.kind, ['door', 'window'], 'kind'),
          offset: numberOf(o.offset, 'offset'),
          width: numberOf(o.width, 'width'),
          height: numberOf(o.height, 'height'),
          sill: numberOf(o.sill, 'sill', 0),
        };
      });
    }
    if (COATS.includes(k)) return coatsIn(model, v, k);
    if (k === 'wall') return oneOf(v, WALL_KINDS, 'wall');
    if (k === 'base' && v != null) {
      const { kind } = v as { kind?: Json };
      const old = before.base as HouseSpec['base'];
      const base = kind === undefined ? undefined : oneOf(kind, ['swedish', 'finnish'], 'kind');
      return nested(model, v, old && (!base || old.kind === base) ? old : usualBase(model, base ?? 'swedish'));
    }
    if (k === 'ceiling' && v != null)
      return nested(model, v, (before.ceiling as object | null | undefined) ?? warmHouse(model, finder(model)).ceiling!);
    if (k === 'kind') return oneOf(v, LOOP_KINDS, 'kind');
    const usual = before[k];
    if (v !== null && usual != null && typeof v !== typeof usual) throw new ScriptError(`${k} has to be a ${typeof usual}`);
    return v;
  };
  const { at, place, ...rest } = said;
  const { place: there, ...others } = before;
  const now = place === undefined ? there : placementIn(place);
  return {
    ...others,
    ...(now !== undefined && { place: now }),
    ...Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, read(k, v)])),
    ...(at === undefined ? {} : { origin: pointIn(at, 'at') }),
  };
}

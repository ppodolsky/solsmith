import { SP2, SP28, type Ref } from '@buildkit/norms';
import { COATINGS, type CoatingId } from '@buildkit/physics';
import type { CoatNeed } from '../protect/amounts';
import { isForRooms } from '../protect/needs';
import { FASTENERS_FOR_TREATED, type Guarded, type Protection } from '../protect/report';
import type { Facts, Step, StepPiece } from './guide';

/**
 * The steps of protecting wood: a preservative goes on while every side can still be reached, a finish
 * once nothing more is cut or nailed outside, and the rooms come last.
 */

const FIRST: readonly CoatingId[] = ['antiseptic', 'fire', 'ends'];
/** What only gets something else ready to be painted. */
const UNDER: readonly CoatingId[] = ['ends', 'primer'];

const STEPS = [
  { kind: 'treat', takes: (id: CoatingId) => FIRST.includes(id), has: (g: Guarded) => g.base !== 'none' },
  { kind: 'coatOut', takes: (id: CoatingId) => !FIRST.includes(id) && !isForRooms(id), has: (g: Guarded) => g.out !== null },
  { kind: 'coatIn', takes: isForRooms, has: (g: Guarded) => g.in !== null },
] as const;

/** Steps to put between the others; none when the wood is not treated. */
export function coatSteps(p: Protection): Step[] {
  if (!p.on) return [];
  const all = [...p.pieces.values()];
  return STEPS.flatMap(({ kind, takes, has }): Step[] => {
    const on = all.filter(has);
    if (!on.length) return [];
    const coats = p.coats.filter((c) => takes(c.id));
    const facts: Facts = { ...howOf(coats), ...(kind === 'treat' && beforehand(p, on)), ...(kind === 'coatOut' && yearsOf(p)) };
    return [{ kind, ids: [], on: on.map((g) => g.id), pieces: coats.flatMap(cansAsPieces), joints: [], facts, refs: refsOf(kind, p, on) }];
  });
}

const cansAsPieces = (c: CoatNeed): StepPiece[] => c.cans.map(({ litres, count }) => ({ coat: c.id, litres, count }));

/** How the main coats go on; of several products what suits them all. */
function howOf(coats: readonly CoatNeed[]): Facts {
  const main = coats.filter((c) => !UNDER.includes(c.id));
  if (!main.length) return {};
  const of = main.map((c) => COATINGS[c.id].value);
  return {
    area: main.reduce((s, c) => s + c.area, 0),
    coats: Math.max(...of.map((c) => c.coats)),
    apart: Math.max(...of.map((c) => c.between)),
    dry: Math.max(...of.map((c) => c.ready)),
    cold: Math.max(...of.map((c) => c.cold)),
    wet: Math.min(...of.map((c) => c.wet)),
    ...(coats.some((c) => c.id === 'primer') && { primed: COATINGS.primer.value.coats }),
  };
}

/** Wood that comes treated, ends to seal, and boards whose tongues and backs are out of reach later. */
function beforehand(p: Protection, on: readonly Guarded[]): Facts {
  const yard = on.filter((g) => g.base === 'pressure').length;
  const boards = [...p.pieces.values()].filter((g) => g.role === 'cladding' && g.out).length;
  return {
    ...(yard && { yard }),
    ...(p.coats.some((c) => c.id === 'ends') && { sealed: COATINGS.ends.value.coats }),
    ...(boards && { boards }),
  };
}

/** Years until the side the sun comes at, and the others, are done again. */
function yearsOf(p: Protection): Facts {
  const least = (...sides: readonly ('sun' | 'shade' | 'flat')[]) =>
    Math.min(...p.renewals.flatMap((r) => sides.flatMap((side) => r[side] ?? [])));
  const [sunny, shady] = [least('sun', 'flat'), least('shade')];
  if (!Number.isFinite(sunny) && !Number.isFinite(shady)) return {};
  return { sun: Number.isFinite(sunny) ? sunny : shady, shade: Number.isFinite(shady) ? shady : sunny };
}

function refsOf(kind: 'treat' | 'coatOut' | 'coatIn', p: Protection, on: readonly Guarded[]): Ref[] {
  if (kind !== 'treat') return [];
  const asked = new Map(on.flatMap((g) => (g.asked ? [[`${g.asked.doc} ${g.asked.clause}`, g.asked] as const] : [])));
  return [
    ...asked.values(),
    ...(p.code === 'ru' && p.coats.some((c) => c.id === 'antiseptic') ? [{ doc: 'sp28', clause: SP28.brushed.clause } as const] : []),
    ...(p.coats.some((c) => c.id === 'fire') ? [{ doc: 'sp2', clause: SP2.free.clause } as const] : []),
    ...(on.some((g) => g.base === 'pressure') ? [FASTENERS_FOR_TREATED] : []),
  ];
}

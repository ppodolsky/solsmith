import type { Flat } from '@buildkit/geometry';
import type { Cutouts } from '../joints/cutout';
import type { Material, StickMaterial } from '../materials/materials';
import { presetOf } from '../materials/presets';
import type { LengthUnits } from '../materials/units';
import type { FramingModel, Member } from '../model/model';
import { tipToTip, type Bin, type Piece } from '../order/packing';
import type { StickTakeoff, Takeoff } from '../order/takeoff';
import { angleOf, blankOutline, endsAt, isRegular, markOf, type Blank } from './blank';
import { kindsOf, letterOf, type PieceKind } from './kinds';
import { AS_IS, flippedSlants, type Flip } from './flips';

/**
 * Where to saw every stick that is bought. All lines are measured along the near edge from one end, so
 * that errors do not add up, and they are on marks of the tape. Every piece comes out as long as it is
 * drawn or a hair longer, never shorter.
 */

/** A line across a stick. */
export interface SawLine {
  /** Along the near edge from the end that is measured from, mm. */
  readonly at: number;
  /** Degrees from square; above nothing when the far edge is sawn further along than the near one. */
  readonly angle: number;
  /** The piece ends here and the blade goes beyond the line, or it begins here and the blade goes before it. */
  readonly side: 'beyond' | 'before';
}
/** A piece where it is cut out of its stick. */
export interface PlacedPiece {
  readonly kind: PieceKind;
  /** Its first tip, mm from the end that is measured from. */
  readonly from: number;
  /** From tip to tip, with the hair that it is longer. */
  readonly length: number;
  /** How its drawing is flipped here. */
  readonly flip: Pick<Flip, 'along' | 'up'>;
}
/** Sticks that are sawn the same way. */
export interface SawnStick {
  readonly key: string;
  readonly stock: number;
  readonly pieces: readonly PlacedPiece[];
  readonly lines: readonly SawLine[];
  /** What is left over in one piece, mm. */
  readonly rest: number;
  /** There is room to saw a crooked end off first; otherwise the end it is measured from has to be square as it comes. */
  readonly isTrimmed: boolean;
  /** For each of these sticks the things of the model that come out of it, in the order of `pieces`. */
  readonly ids: readonly (readonly string[])[];
}
export interface SawPlan {
  readonly material: StickMaterial;
  readonly kinds: readonly PieceKind[];
  readonly sticks: readonly SawnStick[];
  /** Offcuts and saw cuts as a share of what is bought, 0–1. */
  readonly waste: number;
}

/** Enough to saw a crooked end off, mm: own estimate, a blade needs wood on both sides. */
export const TRIM = 10;

/** The cutting map of what is bought; piles and coils come whole. `asked` is sawn out for joints. */
export function sawPlans(
  model: Pick<FramingModel, 'items' | 'settings' | 'preset'>,
  find: (id: string) => Material | undefined,
  sticks: Takeoff['sticks'],
  asked: Cutouts,
): SawPlan[] {
  const { units } = presetOf(model.preset);
  const by = new Map<string, Member[]>();
  for (const i of model.items) if (i.kind === 'member') by.set(i.material, [...(by.get(i.material) ?? []), i]);
  return sticks
    .filter((s) => !s.material.pile && !s.material.coil)
    .map((s, n) => {
      const list = (by.get(s.material.id) ?? []).filter((m) => find(m.material) !== undefined);
      const kinds = kindsOf(list, s.material, letterOf(n), asked, units);
      return { material: s.material, kinds, sticks: sawnSticks(s, kinds, model.settings, units), waste: s.waste };
    });
}

/** The mark of every stick of a model. */
export const marksOf = (plans: readonly SawPlan[]): ReadonlyMap<string, string> =>
  new Map(plans.flatMap((p) => p.kinds.flatMap((k) => k.ids.map((id) => [id, k.mark] as const))));

/** Pieces of one length and with the same ends take each other's place, so that sticks come out alike. */
function sawnSticks(
  { material, packing }: StickTakeoff,
  kinds: readonly PieceKind[],
  s: { readonly kerf: number; readonly trim?: number },
  units: LengthUnits,
): SawnStick[] {
  const endsOf = (length: number, [a, b]: Blank['slants']) => `${length} ${a} ${b}`;
  const kindOf = new Map(kinds.flatMap((k) => k.ids.map((id) => [id, k] as const)));
  const placeOf = ({ id }: Piece) => {
    const { blank } = kindOf.get(id)!;
    return endsOf(blank.length, blank.slants);
  };
  const cut = new Set(packing.bins.flatMap((b) => b.pieces.map((p) => p.id)));
  const waiting = new Map<string, { readonly id: string; readonly kind: PieceKind }[]>();
  for (const kind of kinds) {
    const key = endsOf(kind.blank.length, kind.blank.slants);
    waiting.set(key, [...(waiting.get(key) ?? []), ...kind.ids.filter((id) => cut.has(id)).map((id) => ({ id, kind }))]);
  }
  const alike = new Map<string, Bin[]>();
  for (const b of packing.bins) {
    const key = [b.stock, ...b.pieces.map(placeOf)].join('|');
    alike.set(key, [...(alike.get(key) ?? []), b]);
  }
  const out = new Map<string, { readonly stick: Omit<SawnStick, 'ids'>; readonly ids: string[][] }>();
  for (const bin of [...alike.values()].flat()) {
    const taken = bin.pieces.map((p) => waiting.get(placeOf(p))!.shift()!);
    const flips = bin.flips ?? bin.pieces.map(() => AS_IS);
    const key = [bin.stock, ...taken.map(({ kind }, i) => `${kind.key}${flips[i]!.along ? '↔' : ''}${flips[i]!.up ? '↕' : ''}`)].join(
      ' | ',
    );
    const same = out.get(key);
    const ids = taken.map((t) => t.id);
    if (same) same.ids.push(ids);
    else {
      const pieces = taken.map(({ kind }, i) => ({ kind, flip: flips[i]! }));
      out.set(key, { stick: { key, stock: bin.stock, ...lined(pieces, bin.stock, material.height, s, units) }, ids: [ids] });
    }
  }
  return [...out.values()].map(({ stick, ids }) => ({ ...stick, ids }));
}

type Waiting = readonly Pick<PlacedPiece, 'kind' | 'flip'>[];
/**
 * Lines on marks. A stick that is too full for that gets finer marks, and one that is full to the last
 * hair the places as they are: then a line is off by no more than half of what is shown.
 */
function lined(
  pieces: Waiting,
  stock: number,
  high: number,
  s: { readonly kerf: number; readonly trim?: number },
  units: LengthUnits,
): Omit<SawnStick, 'key' | 'stock' | 'ids'> {
  const mark = markOf(units);
  const trim = s.trim ?? TRIM;
  const fine = [1, 2, units === 'mm' ? 10 : 4].map((n) => mark / n);
  const ways = [
    { trim, step: mark, isAnyOrder: true },
    ...(s.trim ? fine.map((step) => ({ trim, step, isAnyOrder: false })) : []),
    { trim: 0, step: mark, isAnyOrder: true },
    ...fine.map((step) => ({ trim: 0, step, isAnyOrder: false })),
  ];
  for (const w of ways) {
    const laid = laidOut(pieces, high, s.kerf, w.step, w.isAnyOrder);
    const rest = stock - w.trim - laid.end;
    if (rest >= -1e-6) return result(laid, rest, w.trim > 0, high, s.kerf);
  }
  const laid = laidOut(pieces, high, s.kerf, 0, false);
  return result(laid, Math.max(0, stock - laid.end), false, high, s.kerf);
}

interface Laid {
  readonly pieces: readonly PlacedPiece[];
  /** Whether each begins with a line of its own, not with the cut of the one before. */
  readonly own: readonly boolean[];
  readonly end: number;
}
function laidOut(waiting: Waiting, high: number, kerf: number, step: number, isAnyOrder: boolean): Laid {
  const upTo = (v: number) => (step ? Math.ceil(v / step - 1e-4) * step : v);
  const [pieces, own]: [PlacedPiece[], boolean[]] = [[], []];
  let [tip, last, isLastOpen] = [0, 0, false];
  for (const { kind, flip } of waiting) {
    const { length } = kind.blank;
    const slants = flippedSlants(kind.blank.slants, flip);
    const [near0, near1] = endsAt({ length, slants }, high, -high / 2);
    const isFirst = !pieces.length;
    // others keep clear of a piece so short that its cuts cross
    const isOpen = !isRegular(kind.blank, high);
    const start = isOpen ? 0 : slants[0];
    const isShared = !isOpen && !isLastOpen && slants[0] === (isFirst ? 0 : last);
    const least = isFirst ? 0 : tip + tipToTip(last, start, kerf, high, isAnyOrder);
    const from = isShared ? least : upTo(least + near0) - near0;
    const longer = upTo(from + near1) - near1 - from;
    pieces.push({ kind, flip, from, length: length + Math.max(0, longer) });
    own.push(!isShared);
    tip = from + length + Math.max(0, longer);
    last = isOpen ? 0 : slants[1];
    isLastOpen = isOpen;
  }
  return { pieces, own, end: tip };
}

function result(
  { pieces, own, end }: Laid,
  rest: number,
  isTrimmed: boolean,
  high: number,
  kerf: number,
): Omit<SawnStick, 'key' | 'stock' | 'ids'> {
  const lines = pieces.flatMap((p, i): SawLine[] => {
    const slants = flippedSlants(p.kind.blank.slants, p.flip);
    const [near0, near1] = endsAt({ length: p.length, slants }, high, -high / 2);
    const isAtEnd = i === pieces.length - 1 && slants[1] === 0 && rest < WHOLE;
    return [
      ...(own[i] ? [{ at: p.from + near0, angle: angleOf(slants[0]), side: 'before' as const }] : []),
      ...(isAtEnd ? [] : [{ at: p.from + near1, angle: angleOf(slants[1]), side: 'beyond' as const }]),
    ];
  });
  return { pieces, lines, rest: end && rest > kerf ? rest - kerf : 0, isTrimmed };
}
/** Nobody saws off less, mm. */
const WHOLE = 0.5;

/** The larger face of a piece as it lies in its stick, before anything is sawn out of it. */
export function placedOutline(p: PlacedPiece, high: number): Flat[] {
  const blank = { length: p.length, slants: flippedSlants(p.kind.blank.slants, p.flip) };
  return blankOutline(blank, high).map(([x, u]): Flat => [x + p.from, u]);
}

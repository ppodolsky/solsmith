import { IRC_WOOD, PRACTICE, type CodeId, type Ref } from '@buildkit/norms';
import { RENEWAL, type CoatingId, type UseClass } from '@buildkit/physics';
import { codeOf } from '../heat/report';
import { panelFrame } from '../model/geometry';
import { isWood, stuffOf, type Localized, type Material } from '../materials/materials';
import type { FramingModel, Item, Role } from '../model/model';
import { coatNeed, layerOf, type CoatNeed } from './amounts';
import { asks, gradeOf, needOf, usualNeed, type Need, type Piece } from './needs';
import { placesOf, WHYS, type Place, type Why } from './place';
import { DEFAULT_PROTECT, suits, type ProtectPlan, type TreatmentId } from './plan';

/** One piece of wood: where it is, and what it gets. */
export interface Guarded extends Need {
  readonly id: string;
  readonly role: Role;
  readonly place: Place;
  /** The clause that wants it protected. */
  readonly asked: Ref | null;
  /** Chosen for this piece, not worked out. */
  readonly own?: TreatmentId;
}
/** Pieces alike in where they are and what they get. */
export interface GuardGroup extends Need {
  readonly why: Why;
  readonly use: UseClass;
  /** How wood treated under pressure for it is called at the yard. */
  readonly grade: Localized;
  /** The clause that wants it for any of them. */
  readonly asked: Ref | null;
  readonly own: boolean;
  readonly roles: readonly Role[];
  readonly ids: readonly string[];
  /** mm from the ground to the lowest of them. */
  readonly above: number;
}
/** `bare`: the code wants it protected, and it is not; `unsuited`: what was chosen for it does not last there, or is not for rooms; `low`: boards of a wall too near the ground for any treatment. */
export interface WoodProblem {
  readonly kind: 'bare' | 'unsuited' | 'low';
  readonly ids: readonly string[];
  readonly why: Why;
  readonly ref: Ref | null;
}
/** Years until a coat outside is renewed; only the sides there are. */
export interface RenewalOf {
  readonly id: keyof typeof RENEWAL;
  readonly sun?: number;
  readonly shade?: number;
  readonly flat?: number;
}
export interface Protection {
  /** Whether the wood is treated; when not, everything here is what it would take. */
  readonly on: boolean;
  readonly code: CodeId;
  readonly plan: ProtectPlan;
  readonly pieces: ReadonlyMap<string, Guarded>;
  readonly groups: readonly GuardGroup[];
  readonly coats: readonly CoatNeed[];
  readonly renewals: readonly RenewalOf[];
  readonly problems: readonly WoodProblem[];
}

type Find = (id: string) => Material | undefined;

/** Sticks of wood, and boards of it; plywood and OSB are made for their place by the glue in them. */
export const isGuarded = (i: Item, find: Find): boolean => {
  if (i.kind !== 'member' && i.kind !== 'panel') return false;
  const mat = find(i.material);
  if (!mat) return false;
  return mat.kind === 'stick' ? isWood(mat) : mat.kind === 'sheet' && stuffOf(mat) === 'softwood';
};

export function protectionOf(model: FramingModel, find: Find): Protection {
  const code = codeOf(model);
  const plan = model.protect ?? DEFAULT_PROTECT;
  const wood = model.items.filter((i) => isGuarded(i, find));
  const places = placesOf(model, find, wood);
  const decked = new Set(model.items.flatMap((i) => (i.kind === 'member' && i.role === 'decking' ? [i.group] : [])));
  const pieces = new Map(
    wood.flatMap((i): [string, Guarded][] => {
      const place = places.get(i.id);
      if (!place || i.kind === 'box' || i.kind === 'part') return [];
      const piece: Piece = {
        role: i.role,
        place,
        boards: i.kind === 'panel',
        level: i.kind === 'panel' && panelFrame(i).side.z > 0.9,
        ...onDeck(i, decked.has(i.group), find(i.material)!),
      };
      const own = plan.own?.[i.id];
      const need = needOf(usualNeed(code, piece, plan), own);
      return [[i.id, { id: i.id, role: i.role, place, asked: asks(code, piece), ...need, ...(own && { own }) }]];
    }),
  );
  const all = [...pieces.values()];
  return {
    on: model.protect !== undefined,
    code,
    plan,
    pieces,
    groups: groupsOf(all, code),
    coats: coatsOf(wood, pieces, code, find),
    renewals: renewalsOf(all),
    problems: problemsOf(all, model.protect !== undefined),
  };
}

/** What a part of a terrace is besides its role. */
function onDeck(i: Item, isDecked: boolean, mat: Material): Partial<Pick<Piece, 'role' | 'deck' | 'lasts'>> {
  if (!isDecked || i.kind !== 'member') return {};
  const lasts = mat.kind === 'stick' ? mat.deck?.lasts : undefined;
  const deck = WALKED.includes(i.role) ? 'top' : HIDDEN.includes(i.role) ? 'frame' : undefined;
  // the board across the ends of joists is one of the frame
  return { ...(i.role === 'fascia' && { role: 'joist' as const }), ...(deck && { deck }), ...(lasts && { lasts }) };
}
const WALKED: readonly Role[] = ['decking', 'step'];
const HIDDEN: readonly Role[] = ['joist', 'beam'];

function problemsOf(all: readonly Guarded[], on: boolean): WoodProblem[] {
  const found = new Map<string, WoodProblem & { ids: string[] }>();
  const put = (kind: WoodProblem['kind'], g: Guarded) => {
    const key = `${kind} ${g.place.why} ${g.asked?.clause}`;
    const old = found.get(key);
    if (old) old.ids.push(g.id);
    else found.set(key, { kind, ids: [g.id], why: g.place.why, ref: g.asked });
  };
  for (const g of all) {
    if ((g.role === 'cladding' || g.role === 'furring') && g.place.above < PRACTICE.clear.value) put('low', g);
    else if (g.asked && (!on || g.base === 'none')) put('bare', g);
    else if (on && g.own && !fits(g, g.own)) put('unsuited', g);
  }
  return [...found.values()].sort((a, b) => WHYS.indexOf(a.why) - WHYS.indexOf(b.why));
}
/** A log is in the rain outside and in a dry room inside: what is for rooms is judged there. */
const fits = ({ place, in: inside }: Guarded, own: TreatmentId): boolean =>
  suits(own, inside === own && place.areas.in > 0 ? '1' : place.use);

function groupsOf(all: readonly Guarded[], code: CodeId): GuardGroup[] {
  const groups = new Map<string, Guarded[]>();
  for (const g of all) {
    const key = [g.place.why, g.base, g.out, g.in, g.own ? 'own' : ''].join('|');
    groups.set(key, [...(groups.get(key) ?? []), g]);
  }
  return [...groups.values()]
    .map((list): GuardGroup => {
      const { base, out, in: inside, own, place } = list[0]!;
      return {
        base,
        out,
        in: inside,
        asked: list.find((g) => g.asked)?.asked ?? null,
        own: own !== undefined,
        why: place.why,
        use: place.use,
        grade: gradeOf(code, place.use),
        roles: [...new Set(list.map((g) => g.role))],
        ids: list.map((g) => g.id),
        above: Math.min(...list.map((g) => g.place.above)),
      };
    })
    .sort((a, b) => WHYS.indexOf(a.why) - WHYS.indexOf(b.why) || b.ids.length - a.ids.length);
}

/** In the order they go on. */
const ORDER: readonly CoatingId[] = ['antiseptic', 'fire', 'ends', 'primer', 'stain', 'paint', 'oil', 'tar', 'varnish', 'white', 'floorOil', 'floorLacquer']; // prettier-ignore

function coatsOf(wood: readonly Item[], pieces: ReadonlyMap<string, Guarded>, code: CodeId, find: Find): CoatNeed[] {
  const sums = new Map<CoatingId, { area: number; layered: number }>();
  const put = (id: CoatingId, area: number, planed: boolean) => {
    const old = sums.get(id) ?? { area: 0, layered: 0 };
    if (area > 0) sums.set(id, { area: old.area + area, layered: old.layered + area * layerOf(id, code, planed) });
  };
  for (const i of wood) {
    const g = pieces.get(i.id);
    if (!g || i.kind === 'box' || i.kind === 'part') continue;
    const mat = find(i.material)!;
    const { areas, use } = g.place;
    const isBoards = mat.kind === 'sheet';
    // sawn timber is what Russian yards sell; boards for walls are planed everywhere
    const planed = isBoards || code !== 'ru';
    // boards are treated all round, with their edges, and profiles have more to paint than the wall they cover
    const round = isBoards ? 1 + mat.thickness / mat.width : 1;
    const seen = isBoards ? PRACTICE.grooves.value : 1;
    if (g.base === 'antiseptic' || g.base === 'fire') put(g.base, areas.all * round, planed);
    if (g.base === 'pressure' || (g.base !== 'none' && use.startsWith('3'))) put('ends', areas.ends, planed);
    if (g.out === 'paint') put('primer', areas.out * seen, planed);
    if (g.out) put(g.out, areas.out * seen, planed);
    if (g.in) put(g.in, areas.in * seen, planed);
  }
  return ORDER.flatMap((id) => {
    const sum = sums.get(id);
    return sum ? [coatNeed(id, code, sum.area, sum.layered)] : [];
  });
}

function renewalsOf(all: readonly Guarded[]): RenewalOf[] {
  return (Object.keys(RENEWAL) as (keyof typeof RENEWAL)[]).flatMap((id) => {
    const seen = all.filter((g) => g.out === id);
    const years = RENEWAL[id].value;
    const has = (side: keyof typeof years) => seen.some((g) => g.place.sides[side]);
    if (!has('sun') && !has('shade') && !has('flat')) return [];
    return [
      {
        id,
        ...(has('sun') && { sun: years.sun }),
        ...(has('shade') && { shade: years.shade }),
        ...(has('flat') && { flat: years.flat }),
      },
    ];
  });
}

/** What metal may touch wood with copper in it. */
export const FASTENERS_FOR_TREATED: Ref = { doc: 'ircWood', clause: IRC_WOOD.metal.clause };

import { holeIn, type HoleState } from '@buildkit/norms';
import type { Material } from '../materials/materials';
import type { FramingModel, Item, Member, Part, Role } from '../model/model';
import { boundsOf } from '../model/geometry';
import { passes } from '../model/pass';
import { quarter } from '../materials/parts';
import { add, scale, vec, type Vec3 } from '@buildkit/geometry/vec3';

/** What ducts and vents go through: nothing is crossed without a word. */
type Find = (id: string) => Material | undefined;
export const THROUGH = ['wall', 'ceiling', 'roof', 'stud', 'joist', 'rafter', 'beam', 'post', 'other'] as const;
export type Through = (typeof THROUGH)[number];
export interface HoleNeeded {
  /** The duct or the vent, and the stick; none of a wall, which is made of many things. */
  readonly id: string;
  readonly stick?: string;
  readonly through: Through;
  readonly d: number;
  readonly state: HoleState;
}

const STICK: Readonly<Partial<Record<Role, Through>>> = {
  stud: 'stud',
  joist: 'joist',
  rafter: 'rafter',
  beam: 'beam',
  header: 'beam',
  ridge: 'beam',
  tie: 'beam',
  plate: 'other',
  sill: 'other',
  post: 'post',
  pile: 'post',
};

/** Surfaces a duct goes through are a wall, a ceiling or a roof: several layers of one are one hole. */
function surfaceOf(i: Item, roofs: ReadonlySet<string>): Through | null {
  if (i.kind === 'member') return i.role === 'course' ? 'wall' : null;
  if (i.kind !== 'panel') return null;
  if (i.group !== undefined && roofs.has(i.group)) return 'roof';
  const { min, max } = boundsOf(i.points)!;
  return max.z - min.z > 300 ? 'wall' : 'ceiling';
}

export function holesOf(model: Pick<FramingModel, 'items' | 'groups'>, own: readonly Item[], find: Find): readonly HoleNeeded[] {
  const roofs = new Set(model.groups.flatMap((g) => (g.made?.by === 'roof' ? [g.id] : [])));
  const others = model.items.filter((i) => (i.kind === 'member' && i.role !== 'duct') || i.kind === 'panel');
  const ways = own.flatMap((i): Way[] => {
    if (i.kind === 'member' && i.role === 'duct') {
      const m = find(i.material);
      return m?.kind === 'stick' ? [{ i, a: i.start, b: i.end, d: m.width }] : [];
    }
    return i.kind === 'part' && (i.part === 'wall-vent' || i.part === 'grille') ? [wayOf(i)] : [];
  });
  return ways.flatMap(({ i, a, b, d }): HoleNeeded[] => {
    const met = others.filter((o) => passes(o, a, b, o.kind === 'member' && o.role !== 'course' ? d / 2 : 0, find));
    const surfaces = [...new Set(met.flatMap((o) => surfaceOf(o, roofs) ?? []))];
    const sticks = met.filter((o): o is Member => o.kind === 'member' && !!STICK[o.role]);
    return [
      ...surfaces.map((through) => ({ id: i.id, through, d, state: 'ok' }) as const),
      ...sticks.map((s): HoleNeeded => {
        const through = STICK[s.role]!;
        const what = through === 'stud' ? 'stud' : through === 'joist' || through === 'rafter' ? 'joist' : 'other';
        const mat = find(s.material);
        return { id: i.id, stick: s.id, through, d, state: holeIn(what, d, mat?.kind === 'stick' ? mat.height : 0) };
      }),
    ];
  });
}
interface Way {
  readonly i: Item;
  readonly a: Vec3;
  readonly b: Vec3;
  readonly d: number;
}
const DEEPEST = 700; // mm of any wall a grille goes through
function wayOf(p: Part): Way {
  const back = scale(quarter(vec(0, 1, 0), p.turn), -(p.length ?? DEEPEST));
  return { i: p, a: p.at, b: add(p.at, back), d: p.d2 ? Math.min(p.d ?? 0, p.d2) : (p.d ?? 125) };
}

import type { Bar, BarRole, Block, Bodies, Post } from '@buildkit/physics';
import { boundsOf, isUpright, memberFrame, memberLength } from '../model/geometry';
import { groundOf } from '../model/ground';
import { panelThickness, substanceOf, type Material, type StickMaterial } from '../materials/materials';
import type { FramingModel, Member, Panel, Role } from '../model/model';
import { itemMass } from '../materials/weight';
import { RAIL } from './assumed';
import { solidsOf } from './solid';

/** A model as bodies that press on each other, for `@buildkit/physics`. */
export type Find = (id: string) => Material | undefined;
type Part = Pick<FramingModel, 'items'>;

/** Roles of sticks on which something may lie have no entry: they are bearers. */
const ROLE: Readonly<Partial<Record<Role, BarRole>>> = {
  batten: 'batten',
  plate: 'plate',
  ridge: 'ridge',
  counterBatten: 'other',
  fascia: 'other',
  insulation: 'other',
  tie: 'other',
  rafter: 'other',
};
/** Shorter uprights are packing and cleats: they are beside the beams, not under them. */
const LEAST_POST = 1000; // mm

export interface Stick {
  readonly m: Member;
  readonly mat: StickMaterial;
}
/** Sticks that bear nothing of the building: what walls are lined on, and what lies in concrete and in the ground. */
const IDLE: readonly Role[] = ['furring', 'course', 'rebar', 'pipe', 'probe'];
/** What lies on a terrace and stands on it: it bears people, and is checked by itself. */
const ON_DECKS: readonly Role[] = ['decking', 'rail', 'step'];
/** Every stick of a known material that has a length and bears something. */
export const sticksOf = (model: Part, find: Find): readonly Stick[] =>
  model.items.flatMap((m) => {
    const mat = m.kind === 'member' && !IDLE.includes(m.role) && memberLength(m) >= 1 ? find(m.material) : undefined;
    return m.kind === 'member' && mat?.kind === 'stick' ? [{ m, mat }] : [];
  });

export function barOf({ m, mat }: Stick): Bar {
  const [a, b] = m.start.z <= m.end.z ? [m.start, m.end] : [m.end, m.start];
  const run = Math.hypot(b.x - a.x, b.y - a.y);
  const length = memberLength(m);
  const f = memberFrame(m);
  const turned = Math.abs(f.up.z) < Math.abs(f.side.z);
  return {
    id: m.id,
    role: ROLE[m.role] ?? 'bearer',
    substance: substanceOf(mat),
    length,
    at: a,
    dir: { x: (b.x - a.x) / run, y: (b.y - a.y) / run },
    run,
    slope: (b.z - a.z) / run,
    cos: run / length,
    width: turned ? mat.height : mat.width,
    height: turned ? mat.width : mat.height,
    turned,
  };
}

function postOf({ m, mat }: Stick, find: Find): Post {
  const [head, foot] = m.end.z > m.start.z ? [m.end, m.start] : [m.start, m.end];
  return {
    id: m.id,
    role: m.role === 'pile' || m.role === 'stud' ? m.role : 'post',
    substance: substanceOf(mat),
    length: memberLength(m),
    head,
    foot,
    width: mat.width,
    depth: mat.height,
    seat: m.cap ?? Math.max(mat.width, mat.height),
    kg: Object.values(itemMass(m, find)).reduce((a, b) => a + b, 0),
  };
}

/** The sticks of a model that are not upright and `fits` picks. */
export const barsOf = (model: Part, find: Find, fits: (m: Member) => boolean): Bar[] =>
  sticksOf(model, find)
    .filter((s) => !isUpright(s.m) && fits(s.m))
    .map(barOf);

/** Concrete that lies: its points are those of the underside. */
function slabOf(p: Panel, find: Find): NonNullable<Bodies['slabs']> {
  const [b, m] = [boundsOf(p.points), find(p.material)];
  if (!b || !m || m.kind === 'stick' || m.kind === 'unit' || b.max.z - b.min.z > 1) return [];
  return [{ min: b.min, max: { ...b.max, z: b.max.z + panelThickness(p, m) } }];
}

/** `floors`: joists hang between rims, and `strips` are what lies on a foundation all along. */
export function bodiesOf(model: Pick<FramingModel, 'items' | 'land'>, find: Find, floors?: Bodies['floors']): Bodies {
  const sticks = sticksOf(model, find);
  return {
    bars: [...sticks.filter((s) => !isUpright(s.m) && !ON_DECKS.includes(s.m.role)).map(barOf), ...solidsOf(model, find).map((s) => s.bar)],
    posts: sticks
      .filter(({ m }) => isUpright(m) && !ON_DECKS.includes(m.role) && (m.role !== 'stick' || memberLength(m) >= LEAST_POST))
      .map((s) => postOf(s, find)),
    blocks: model.items.flatMap((i): Block[] => {
      if (i.kind !== 'box') return [];
      const { origin: o, size } = i;
      return [{ id: i.id, min: o, max: { x: o.x + size.x, y: o.y + size.y, z: o.z + size.z }, rail: RAIL }];
    }),
    slabs: model.items.flatMap((i) => (i.kind === 'panel' && i.role === 'slab' ? slabOf(i, find) : [])),
    ground: groundOf(model),
    ...(floors && { floors }),
  };
}

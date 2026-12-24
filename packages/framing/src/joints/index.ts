import { gradeOf, type CodeId } from '@buildkit/norms';
import type { Judged } from '../strength';
import type { FramingModel } from '../model/model';
import type { Material } from '../materials/materials';
import { fixed, type Fastener, type Fixed, type Fixing, type JointForces } from './fixing';
import { JOINT_KINDS, jointsOf, type Joint, type JointKind } from './touch';
import { usualCode } from '../materials/presets';

/** How the sticks of a model are fastened to each other: found from where they touch, by the tables of the code and the forces. */
export { JOINT_KINDS, jointsOf, type Joint, type JointKind } from './touch';
export { CUTOUT_KINDS, ownCutouts, type Cutout, type CutoutKind, type Cutouts } from './cutout';
export {
  BOLT, fastenerSize, FIXERS, isSold, isToed, NAILS_SOLD, SCREW_SIZES, SCREWS_SOLD, STRAP, WAYS,
  type Fastener, type Fixed, type Fixer, type Fixing, type JointForces, type JointSpec, type JointSpecs, type JointState } from './fixing'; // prettier-ignore
export { bestEye, drawing, placement, placementSolid, type JointDrawing, type Placed, type Placement } from './place';

const PULLS: Readonly<Record<string, readonly JointKind[]>> = {
  screws: ['rafter'],
  battens: ['batten', 'counter'],
  straps: ['beam'],
  clamps: ['cleat'],
};
/** What the checks of the roofs found that joints have to take: the worst place counts for all of a kind. */
export function forcesOf(judged: readonly Judged[]): JointForces {
  const out: Partial<Record<JointKind, number>> = {};
  const more = (kind: JointKind, force: number) => (out[kind] = Math.max(out[kind] ?? 0, force));
  for (const { v } of judged) {
    v?.needs.forEach((n) => {
      PULLS[n.kind]?.forEach((k) => more(k, n.up));
      if (n.kind === 'ties') (['tie', 'splice'] as const).forEach((k) => more(k, n.down));
    });
    if (v?.pileUp) more('pile', v.pileUp);
  }
  return out;
}

/** Every joint of a model with what fastens it. Those with steel in them are left out. */
export function fixedJoints(
  model: Pick<FramingModel, 'items' | 'joints'>,
  find: (id: string) => Material | undefined,
  on: { readonly code: CodeId; readonly grade: string },
  forces: JointForces = {},
): Fixed[] {
  const joints = jointsOf(model, find);
  // what every batten pulls with adds up on the counter-batten under them
  const crossings = new Map<string, number>();
  for (const { kind, second } of joints) if (kind === 'batten' && second) crossings.set(second.id, (crossings.get(second.id) ?? 0) + 1);
  const forceOn = ({ kind, first }: Joint): number | null => {
    const force = forces[kind];
    return force === undefined ? null : kind === 'counter' ? force * Math.max(1, crossings.get(first.id) ?? 0) : force;
  };
  return joints.flatMap((j) => fixed(j, model.joints ?? {}, forceOn(j), { ...on, find }) ?? []);
}

/** The joints of a project under the code of its site, or that of its sizes until it has one. */
export function jointsUnder(
  model: Pick<FramingModel, 'items' | 'joints' | 'site' | 'preset'>,
  find: (id: string) => Material | undefined,
  judged: readonly Judged[] = [],
): Fixed[] {
  const code = model.site?.code ?? usualCode(model.preset);
  return fixedJoints(model, find, { code, grade: gradeOf(code, model.site?.timber) }, forcesOf(judged));
}

/** Joints made the same way, together. */
export interface JointRow {
  readonly kind: JointKind;
  readonly fixing: Fixing;
  readonly joints: readonly Fixed[];
}
const ORDER = new Map(JOINT_KINDS.map((k, i) => [k, i]));
export function jointRows(all: readonly Fixed[]): JointRow[] {
  const rows = new Map<string, Fixed[]>();
  for (const f of all) {
    const { by, d, length, count, every } = f.fixing;
    const key = [f.joint.kind, by, d, length, every ?? count, f.state].join();
    rows.set(key, [...(rows.get(key) ?? []), f]);
  }
  return [...rows.values()]
    .map((joints) => ({ kind: joints[0]!.joint.kind, fixing: joints[0]!.fixing, joints }))
    .sort((a, b) => ORDER.get(a.kind)! - ORDER.get(b.kind)! || b.joints.length - a.joints.length);
}

/** What to buy for all joints, mm. */
export interface FixingCount {
  readonly what: Fastener;
  readonly d: number;
  readonly length: number;
  readonly count: number;
}
const WHAT = { screws: 'screw', nails: 'nail', bolts: 'bolt', straps: 'bolt', clips: 'clip' } as const;
export function countFixings(all: readonly Fixed[]): FixingCount[] {
  const rows = new Map<string, FixingCount>();
  const add = (what: FixingCount['what'], d: number, length: number, count: number) => {
    const key = `${what}-${d}x${length}`;
    rows.set(key, { what, d, length, count: (rows.get(key)?.count ?? 0) + count });
  };
  for (const { fixing: f } of all) {
    add(WHAT[f.by], f.d, f.length, f.by === 'straps' ? 2 * f.count : f.count);
    if (f.by === 'straps') add('strap', 0, 0, 2);
  }
  return [...rows.values()].sort((a, b) => a.what.localeCompare(b.what) || a.d - b.d || a.length - b.length);
}

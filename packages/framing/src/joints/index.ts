import { gradeOf } from '@buildkit/norms';
import type { Judged } from '../strength';
import type { FramingModel } from '../model/model';
import { fixed, type Fastener, type Fixed, type Fixing, type JointForces, type JointSpecs } from './fixing';
import { connectorOf } from '../materials/connectors';
import type { On } from './connect';
import { KEEPING } from './side';
import type { Cutout } from './cutout';
import { JOINT_KINDS, jointsOf, type Joint, type JointKind } from './touch';
import { usualCode } from '../materials/presets';

/** How the sticks of a model are fastened to each other: found from where they touch, by the tables of the code and the forces. */
export { JOINT_KINDS, jointsOf, type Joint, type JointKind } from './touch';
export { CUTOUT_KINDS, ownCutouts, type Cutout, type CutoutKind } from './cutout';
export type { Cut } from './cut';
export { CONNECTED, fitting } from './connect';
export {
  BOLT, fastenerSize, FIXERS, isSold, isToed, NAILS_SOLD, SCREW_SIZES, SCREWS_SOLD, STRAP, WAYS,
  type Fastener, type Fixed, type Fixer, type Fixing, type JointForces, type JointSpec, type JointSpecs, type JointState } from './fixing'; // prettier-ignore
export { bestEye, drawing, placement, placementSolid, type JointDrawing, type Placed, type Placement } from './place';

const PULLS: Readonly<Record<string, readonly JointKind[]>> = {
  screws: ['rafter'],
  battens: ['batten', 'counter'],
  straps: ['beam'],
  clamps: ['cleat'],
  sides: ['side'],
};
/** Held as well whichever way they are pressed, so the greater force counts. */
const BOTH: ReadonlySet<string> = new Set(['sides']);
/** What the checks of the roofs found that joints have to take: the worst place counts for all of a kind. */
export function forcesOf(judged: readonly Judged[]): JointForces {
  const out: Partial<Record<JointKind, number>> = {};
  const more = (kind: JointKind, force: number) => (out[kind] = Math.max(out[kind] ?? 0, force));
  for (const { v } of judged) {
    v?.needs.forEach((n) => {
      PULLS[n.kind]?.forEach((k) => more(k, BOTH.has(n.kind) ? Math.max(n.down, n.up) : n.up));
      if (n.kind === 'hangers') more('hung', n.down);
      if (n.kind === 'ties') (['tie', 'splice'] as const).forEach((k) => more(k, n.down));
    });
    if (v?.pileUp) more('pile', v.pileUp);
  }
  return out;
}

/** How much of the worst rafter the checks found to be used: what a seat may take from it. */
function rafterUsed(judged: readonly Judged[]): On['used'] {
  const checks = judged.flatMap(({ v }) => v?.parts.flatMap((p) => (p.kind === 'rafter' ? p.checks : [])) ?? []);
  const worst = (kind: 'bending' | 'shear') => {
    const uses = checks.flatMap((c) => (c.kind === kind ? [c.use] : []));
    return uses.length ? Math.max(...uses) : null;
  };
  return { bent: worst('bending'), sheared: worst('shear') };
}

/** Joints that were found with what fastens them: apart from finding them, for trying one way after another. */
export function fixAll(joints: readonly Joint[], specs: JointSpecs, on: On, forces: JointForces = {}): Fixed[] {
  // what every batten pulls with adds up on the counter-batten under them
  const crossings = new Map<string, number>();
  for (const { kind, second } of joints) if (kind === 'batten' && second) crossings.set(second.id, (crossings.get(second.id) ?? 0) + 1);
  const forceOn = ({ kind, first, plies = 1 }: Joint): number | null => {
    const force = forces[kind];
    if (force === undefined) return null;
    if (kind === 'counter') return force * Math.max(1, crossings.get(first.id) ?? 0);
    // joists side by side bring as much each
    return kind === 'hung' ? force * plies : force;
  };
  return joints.flatMap((j) => fixed(j, specs, forceOn(j), on) ?? []);
}

/** Every joint of a model with what fastens it. Those with steel in them are left out. */
export const fixedJoints = (
  model: Pick<FramingModel, 'items' | 'joints'>,
  find: On['find'],
  on: Omit<On, 'find'>,
  forces: JointForces = {},
): Fixed[] => fixAll(jointsOf(model, find), model.joints ?? {}, { ...on, find }, forces);

/** By what the joints of a project are judged: the code of its site, or that of its sizes until it has one. */
export function jointsBy(
  model: Pick<FramingModel, 'site' | 'preset'>,
  find: On['find'],
  judged: readonly Judged[] = [],
): { readonly on: On; readonly forces: JointForces } {
  const code = model.site?.code ?? usualCode(model.preset);
  return { on: { code, grade: gradeOf(code, model.site?.timber), find, used: rafterUsed(judged) }, forces: forcesOf(judged) };
}
export function jointsUnder(
  model: Pick<FramingModel, 'items' | 'joints' | 'site' | 'preset'>,
  find: On['find'],
  judged: readonly Judged[] = [],
): Fixed[] {
  const { on, forces } = jointsBy(model, find, judged);
  return fixAll(jointsOf(model, find), model.joints ?? {}, on, forces);
}

/** What the joints want sawn out of every stick, by its id: only what is really to be cut. */
export function cutoutsFor(all: readonly Fixed[]): ReadonlyMap<string, readonly Cutout[]> {
  const out = new Map<string, Cutout[]>();
  for (const { cut } of all) if (cut?.isMade) for (const { id, cutout } of cut.sawn) out.set(id, [...(out.get(id) ?? []), cutout]);
  return out;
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
    const { by, part, d, length, count, every } = f.fixing;
    const key = [f.joint.kind, by, part, d, length, every ?? count, f.state].join();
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
  /** Which connector. */
  readonly part?: string;
}
const WHAT = { screws: 'screw', nails: 'nail', bolts: 'bolt', straps: 'bolt', clips: 'clip' } as const;
export function countFixings(all: readonly Fixed[]): FixingCount[] {
  const rows = new Map<string, FixingCount>();
  const add = (what: FixingCount['what'], d: number, length: number, count: number, part?: string) => {
    const key = `${what}-${part ?? `${d}x${length}`}`;
    rows.set(key, { what, d, length, count: (rows.get(key)?.count ?? 0) + count, ...(part && { part }) });
  };
  for (const { fixing: f, block } of all) {
    if (f.by === 'connector') {
      const c = connectorOf(f.part)!;
      add('connector', 0, 0, f.count, c.id);
      add(c.nails.what, c.nails.d, c.nails.length, f.count * (c.nails.count[0] + c.nails.count[1]));
      continue;
    }
    if (f.by === 'block') {
      add('bolt', f.d, f.length, f.count + KEEPING);
      if (block) add('block', Math.round(block.thick), block.long, 1);
      continue;
    }
    add(WHAT[f.by], f.d, f.length, f.by === 'straps' ? 2 * f.count : f.count);
    if (f.by === 'straps') add('strap', 0, 0, 2);
  }
  return [...rows.values()].sort((a, b) => a.what.localeCompare(b.what) || a.d - b.d || a.length - b.length);
}

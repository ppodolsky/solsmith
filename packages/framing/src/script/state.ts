import type { Verb } from '@buildkit/script';
import type { FramingModel } from '../model/model';
import type { PlanSheet } from '../model/plan';

/** A project as scripts and the history see it. */
export interface Project {
  readonly name: string;
  readonly model: FramingModel;
}
export type Verbs = Readonly<Record<string, Verb<Project>>>;

/** Groups that no item belongs to any more are dropped; the link to a 2D drawing stays while there is anything on either side. */
export function prune(m: FramingModel): FramingModel {
  const used = new Set(m.items.map((i) => i.group));
  const drawn = ({ piles, boxes }: PlanSheet) => Object.keys(piles).length + Object.keys(boxes).length > 0;
  const keep = ({ id, plan }: FramingModel['groups'][number]) => used.has(id) || (!!plan && (m.items.length > 0 || drawn(plan.last)));
  const kept = m.groups.every(keep) ? m : { ...m, groups: m.groups.filter(keep) };
  return forgetting(kept);
}
/** Without what was chosen for pieces that are gone. */
function forgetting(m: FramingModel): FramingModel {
  const own = m.protect?.own;
  if (!own) return m;
  const ids = new Set(m.items.map((i) => i.id));
  const left = Object.entries(own).filter(([id]) => ids.has(id));
  if (left.length === Object.keys(own).length) return m;
  const { own: _, ...plan } = m.protect!;
  return { ...m, protect: { ...plan, ...(left.length && { own: Object.fromEntries(left) }) } };
}
/** The project with another part of its model. */
export const change = (p: Project, patch: Partial<FramingModel>): Project => ({ ...p, model: prune({ ...p.model, ...patch }) });

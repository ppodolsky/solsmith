import type { Verb } from '@buildkit/script';
import type { FramingModel } from '../model';

/** A project as scripts and the history see it. */
export interface Project {
  readonly name: string;
  readonly model: FramingModel;
}
export type Verbs = Readonly<Record<string, Verb<Project>>>;

/** Groups that no item belongs to any more are dropped; the link to a 2D drawing stays while there is anything. */
export function prune(m: FramingModel): FramingModel {
  const used = new Set(m.items.map((i) => i.group));
  const keep = (g: FramingModel['groups'][number]) => used.has(g.id) || (!!g.plan && m.items.length > 0);
  return m.groups.every(keep) ? m : { ...m, groups: m.groups.filter(keep) };
}
/** The project with another part of its model. */
export const change = (p: Project, patch: Partial<FramingModel>): Project => ({ ...p, model: prune({ ...p.model, ...patch }) });

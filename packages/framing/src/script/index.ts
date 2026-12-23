import { manual, Timeline, type Language } from '@buildkit/script';
import { readModel } from '../file';
import { QUERIES } from './queries';
import type { Project } from './state';
import { VERBS } from './verbs';

export { difference } from './build';
export { usualCode } from './project';
export { things, whatOf } from './read';
export type { Project } from './state';
export { act, type VerbName } from './verbs';

/** Everything that can be done to a building project, and asked about it. */
export const BUILDING: Language<Project> = { verbs: VERBS, queries: QUERIES };

/** History of a project. */
export const projectHistory = () => new Timeline<Project>(BUILDING);
/** A project out of a stored log. */
export const readProject = (raw: unknown): Project => {
  const { name, model } = raw as Partial<Project>;
  return { name: typeof name === 'string' ? name : '', model: readModel(model) };
};

const ABOUT = `Solsmith is a simulator of a building site: things of wood and steel in their real sizes, on a piece of land, under a building code.
Lengths are in mm, angles in degrees; x goes right, y goes away from you, z goes up. A point is [x, y, z].
"What" picks things: an id, a role such as "rafter", "beam", "post", "pile", "batten", "covering", "container", the name of a group, a material, "all", { role, group, material }, or a list of these.
Look before you change: project() tells what there is, find() and box() where it is, check() whether it holds. After a change, check() again and mend what fails.`;

/** How to write scripts for a building project, for people and assistants. */
export const buildingManual = (): string => manual(BUILDING, ABOUT);

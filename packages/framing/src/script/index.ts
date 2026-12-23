import type { Language, Verb } from '@buildkit/script';
import { QUERIES } from './queries';
import type { Project } from './state';
import { VERBS, type VerbName } from './verbs';

export { difference } from './build';
export { usualCode } from './project';
export { things, whatOf } from './read';
export type { Project } from './state';
export { act, type VerbName } from './verbs';

/** Everything that can be done to a building project, and asked about it. */
export const BUILDING: Language<Project> & { readonly verbs: Readonly<Record<VerbName, Verb<Project>>> } = {
  verbs: VERBS,
  queries: QUERIES,
};

/** What there is to know before writing scripts for a building project. */
export const ABOUT_BUILDING = `Solsmith is a simulator of a building site: things of wood and steel in their real sizes, on a piece of land, under a building code.
Lengths are in mm, angles in degrees; x goes right, y goes away from you, z goes up. A point is [x, y, z].
"What" picks things: an id, a role such as "rafter", "beam", "post", "pile", "batten", "covering", "container", the name of a group, a material, "all", { role, group, material }, or a list of these.
Look before you change: project() tells what there is, find() and box() where it is, check() whether it holds. After a change, check() again and mend what fails.`;

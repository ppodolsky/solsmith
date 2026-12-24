import { FOOT, INCH, MPH, PSF } from '@buildkit/geometry/units';
import type { Language, Verb } from '@buildkit/script';
import { DESIGNS } from './build';
import { GROUND_QUERIES } from './ground';
import { OBJECT_QUERIES } from './objects';
import { PROTECT_QUERIES } from './protect';
import { QUERIES } from './queries';
import type { Project } from './state';
import { WARMTH_QUERIES } from './warmth';
import { VERBS, type VerbName } from './verbs';

export { difference, layersFrom, warmed } from './build';
export { known, placeFor } from './objects';
export { checked, things, whatOf } from './read';
export { commandInSi } from './project';
export { prune, type Project } from './state';
export { act, type VerbName } from './verbs';
export { sayDesign } from './cheapest';

/** Everything that can be done to a building project, and asked about it. */
export const BUILDING: Language<Project> & { readonly verbs: Readonly<Record<VerbName, Verb<Project>>> } = {
  verbs: VERBS,
  queries: { ...QUERIES, ...OBJECT_QUERIES, ...GROUND_QUERIES, ...WARMTH_QUERIES, ...PROTECT_QUERIES, ...DESIGNS },
};

/** What there is to know before writing scripts for a building project. */
export const ABOUT_BUILDING = `Solsmith is a simulator of a building site: things of wood and steel in their real sizes, on a piece of land, under a building code.
Everything is in SI units, also for the USA: lengths in mm, angles in degrees, forces in kN, pressures and snow in kPa, stresses in MPa, weights in kg, temperatures in °C (1 inch is ${INCH} mm, 1 ft is ${FOOT} mm, 1 psf is ${PSF.toFixed(5)} kPa, 1 mph is ${MPH} m/s); x goes right, y goes away from you, z goes up. A point is [x, y, z].
"What" picks things: an id, a role such as "rafter", "beam", "post", "pile", "batten", "covering", "container", the name of a group, a material, "all", { role, group, material }, or a list of these.
The ground is level at z 0 until a survey gives it a land; then z 0 is where that says, and fitToGround() brings piles and posts to it.
Look before you change: project() tells what there is, find() and box() where it is, check() whether it holds, heat() whether it is warm and dry once site() has a place, protection() whether its wood is. After a change, check() again and mend what fails. A roof made with cheapest: true comes out in the cheapest sizes that hold, once site({ code, snow, wind }) is said; designs() compares a few.`;

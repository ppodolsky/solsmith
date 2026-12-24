import { FOOT, INCH, MPH, PSF } from '@buildkit/geometry/units';
import type { Language, Verb } from '@buildkit/script';
import { DESIGNS } from './build';
import { reframed } from './made';
import { DUCT_QUERIES, relaid } from './ducts';
import { GROUND_QUERIES } from './ground';
import { JOINT_QUERIES } from './joints';
import { OBJECT_QUERIES } from './objects';
import { recipeVerbs } from './recipe';
import { PROTECT_QUERIES } from './protect';
import { QUERIES } from './queries';
import type { Project } from './state';
import { energyQueries } from './energy';
import { WARMTH_QUERIES } from './warmth';
import { VERBS, type VerbName } from './verbs';

export { layersFrom, warmed } from './build';
export { difference } from './choices';
export { changedByHand, reframed } from './made';
export { cheaper, wholeOf, type Cheaper, type Swap, type SwapSize } from './cheapen';
export { known, placeFor } from './objects';
export { pullsOf, type Pull, type Pulled } from './pull';
export { player, type Player, type Source } from './play';
export { changedInRecipe, recipeNamed, recipeVerbs, withoutRecipe } from './recipe';
export { checked, asPoint, things, whatOf } from './read';
export { commandNow } from './project';
export { prune, type Project } from './state';
export { act, type VerbName } from './verbs';
export { sayDesign } from './worked';

/** Everything that can be done to a building project, and asked about it. */
export const BUILDING: Language<Project> & { readonly verbs: Readonly<Record<VerbName, Verb<Project>>> } = {
  verbs: { ...VERBS, ...recipeVerbs<Project>(() => BUILDING, VERBS.remake) },
  queries: {
    ...QUERIES,
    ...JOINT_QUERIES,
    ...OBJECT_QUERIES,
    ...GROUND_QUERIES,
    ...WARMTH_QUERIES,
    ...DUCT_QUERIES,
    ...energyQueries(() => BUILDING),
    ...PROTECT_QUERIES,
    ...DESIGNS,
  },
  after: (before, now) => {
    const model = relaid(before.model, reframed(before.model, now.model));
    return model === now.model ? now : { ...now, model };
  },
};

/** What there is to know before writing scripts for a building project. */
export const ABOUT_BUILDING = `Solsmith is a simulator of a building site: things of wood and steel in their real sizes, on a piece of land, under a building code.
Everything is in SI units, also for the USA: lengths in mm, angles in degrees, forces in kN, pressures and snow in kPa, stresses in MPa, weights in kg, temperatures in °C (1 inch is ${INCH} mm, 1 ft is ${FOOT} mm, 1 psf is ${PSF.toFixed(5)} kPa, 1 mph is ${MPH} m/s); x goes right, y goes away from you, z goes up. A point is [x, y, z].
"What" picks things: an id, a role such as "rafter", "beam", "post", "pile", "batten", "covering", "container", the name of a group, a material, "all", { role, group, material }, or a list of these.
The ground is level at z 0 until a survey gives it a land; then z 0 is where that says, and fitToGround() brings piles and posts to it.
Look before you change: project() tells what there is, find() and box() where it is, check() whether it holds, heat() whether it is warm and dry and airflow() whether it has enough fresh air once site() has a place, bills() what it costs to run and improvements() what to make better first, protection() whether its wood is. After a change, check() again and mend what fails. Say where it stands first, site({ code, snow, wind, soil }), and for piles under a container what it weighs (cargo): then a roof, the frame of a house, a terrace and such piles come out in the cheapest sizes that hold there, all but those you say yourself. Until then they are the usual ones, and design.wants in the answer of the verb tells what is missing.
Their margin of safety says how strong they are to be: 1 is what the code asks and what you get, 1.25 a quarter stronger. site({ safety }) asks it of the whole project; roof({ safety: 1.5 }) of one thing, and the higher of the two counts. remake("Roof", { safety: 1.5 }) works it out again, safety: null gives the usual sizes whatever they bear. A generator, a script with questions that somebody saved, makes its things by name: make("Workbench", { Length: 2000 }), and remake("Workbench", { Length: 2400 }) makes them again; presets() tells which there are.
The design in the answer says what came out: { holds, safety, cost, … }, and problems when nothing on offer holds; designs() compares a few. cheapen("all") does the same for whatever is there already, drawn by hand or made, and says what it changed.`;
